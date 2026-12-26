import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  CancellationRefundService,
  EscrowService,
  LedgerService,
  SplitSettlementService,
  WalletService,
} from "../server/src/modules/finance"
import type { GeoService } from "../server/src/modules/platform"
import { ErrandsService } from "../server/src/modules/errands"
import {
  MarketOrdersService,
  MarketSellerOrdersService,
  type MarketCheckoutService,
} from "../server/src/modules/market"
import { AutoReleaseRepository } from "../server/src/worker/auto-release-repository"
import { AutoReleaseWorker } from "../server/src/worker/auto-release-worker"

/**
 * Real PostgreSQL 17 integration for EP-04-033: pre-dispatch cancellation
 * refunds, post-dispatch dispute-only refusal, dual-control partial/full held
 * refunds and released split reversals, ledger balance/concurrency, and the
 * starvation-resistant 48-hour auto-release worker. Skipped when no test
 * database is configured, like the other integration suites.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 30_000 })
const databaseName = `hivorr_refund_test_${Date.now()}`
const RUN = Date.now()

const baseContext = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-refund-integration",
  correlationId: "corr-refund-integration",
}
const controlContext = { ...baseContext, audience: "control" as const }

const deliveryAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let buyer: Account
let seller: Account
let rider: Account
let outsider: Account
let adminRequester: Account
let adminApprover: Account
let adminNoperm: Account
let storeId: string
let productId: string
let idSequence = 0
let buyerDepositTotal = 0n

function adapterFor(role: "hivorr_api" | "hivorr_worker" = "hivorr_api") {
  return {
    withTransaction: async <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const connection = await pool.connect()
      try {
        await connection.query("begin")
        await connection.query(`set local role ${role}`)
        if (options.identity) {
          await connection.query("select platform.set_identity_context($1, $2)", [
            options.identity.accountId,
            options.identity.userId,
          ])
        }
        const transaction: TransactionContext = {
          client: connection,
          async query(text, values) {
            return connection.query(text, values as unknown[] | undefined)
          },
          async setIdentity(identity) {
            await connection.query("select platform.set_identity_context($1, $2)", [
              identity.accountId,
              identity.userId,
            ])
          },
        }
        const result = await work(transaction)
        await connection.query("commit")
        return result
      } catch (error) {
        await connection.query("rollback").catch(() => undefined)
        throw error
      } finally {
        connection.release()
      }
    },
  } as unknown as DatabaseService
}

function financeHarness(role: "hivorr_api" | "hivorr_worker" = "hivorr_api") {
  const database = adapterFor(role)
  const ledger = new LedgerService(database)
  const escrow = new EscrowService(database)
  const wallet = new WalletService(database)
  const split = new SplitSettlementService(database, ledger, escrow, wallet)
  const refunds = new CancellationRefundService(database, ledger, escrow, split)
  return { database, ledger, escrow, wallet, split, refunds }
}

function ordersService(role: "hivorr_api" | "hivorr_worker" = "hivorr_api") {
  const f = financeHarness(role)
  return new MarketOrdersService(
    f.database,
    {} as unknown as MarketCheckoutService,
    f.split,
    f.refunds,
  )
}

function sellerOrdersService() {
  const f = financeHarness()
  return new MarketSellerOrdersService(f.database, f.refunds)
}

function errandsService(role: "hivorr_api" | "hivorr_worker" = "hivorr_api") {
  const f = financeHarness(role)
  return new ErrandsService(f.database, {} as unknown as GeoService, f.split, f.refunds)
}

function actorFor(account: Account, audience: "app" | "control" = "app") {
  return {
    accountId: account.accountId,
    userId: account.userId,
    context: audience === "control" ? controlContext : baseContext,
  }
}

function splitActorFor(account: Account, audience: "app" | "control" = "app") {
  const context = audience === "control" ? controlContext : baseContext
  return {
    accountId: account.accountId,
    userId: account.userId,
    audience: context.audience,
    environment: context.environment,
    ip: context.ip,
    userAgent: context.userAgent,
    correlationId: context.correlationId,
  }
}

function nextKey(label: string): string {
  idSequence += 1
  return `${label}-${RUN}-${idSequence}`
}

function parseMinor(value: string): bigint {
  const [whole = "0", fraction = ""] = value.split(".")
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0"))
}

function formatMinor(minor: bigint): string {
  const sign = minor < 0n ? "-" : ""
  const absolute = minor < 0n ? -minor : minor
  const whole = absolute / 10_000n
  const fraction = (absolute % 10_000n).toString().padStart(4, "0")
  return `${sign}${whole}.${fraction}`
}

function addMoney(base: string, delta: string): string {
  return formatMinor(parseMinor(base) + parseMinor(delta))
}

async function seedAccount(
  label: string,
  options: {
    readonly kycTier?: string
    readonly status?: string
    readonly activities?: readonly string[]
    readonly lanes?: readonly string[]
  } = {},
): Promise<Account> {
  const account = await db.query<{ id: string }>(
    `insert into identity.accounts (legal_name, kyc_tier, status)
     values ($1, $2, $3)
     returning id`,
    [`Refund ${label}`, options.kycTier ?? "tier_1", options.status ?? "active"],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email)
     values ($1, $2)
     returning id`,
    [accountId, `refund-${label}-${RUN}@example.test`],
  )
  const userId = user.rows[0]!.id
  for (const activity of options.activities ?? []) {
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, $2, 'ACTIVE')`,
      [accountId, activity],
    )
  }
  for (const lane of options.lanes ?? []) {
    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'APPROVED')`,
      [accountId, lane],
    )
  }
  return { accountId, userId }
}

async function seedPayoutAccount(account: Account, label: string): Promise<void> {
  const fingerprint = createHash("sha256")
    .update(`refund-payout-${label}-${account.accountId}-${RUN}`)
    .digest("hex")
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', $2, $2,
             decode(repeat('cd', 32), 'hex'), 'test-key', '4321', $3,
             'verified', now())`,
    [account.accountId, `Refund ${label}`, fingerprint],
  )
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  idSequence += 1
  const reference = `REF-DEP-${RUN}-${idSequence}`.slice(0, 64)
  await db.query("begin")
  try {
    const wallet = await db.query<{ id: string }>(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('user_wallet', 'account', $1, 'NGN')
       on conflict do nothing
       returning id`,
      [accountId],
    )
    let walletId = wallet.rows[0]?.id
    if (!walletId) {
      walletId = (
        await db.query<{ id: string }>(
          `select id from finance.ledger_accounts
            where kind = 'user_wallet' and owner_type = 'account'
              and owner_id = $1 and currency = 'NGN'`,
          [accountId],
        )
      ).rows[0]!.id
    }
    const clearing = await db.query<{ id: string }>(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('platform_clearing', 'platform', null, 'NGN')
       on conflict do nothing
       returning id`,
    )
    let clearingId = clearing.rows[0]?.id
    if (!clearingId) {
      clearingId = (
        await db.query<{ id: string }>(
          `select id from finance.ledger_accounts
            where kind = 'platform_clearing' and owner_type = 'platform' and currency = 'NGN'`,
        )
      ).rows[0]!.id
    }
    const entry = await db.query<{ id: string }>(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('deposit', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [reference, `refund-seed-${RUN}-${idSequence}`],
    )
    await db.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', $3::numeric, 'NGN', 'market.buy'),
              ($1, $4, 'credit', $3::numeric, 'NGN', 'market.buy')`,
      [entry.rows[0]!.id, walletId, amount, clearingId],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
  } catch (error) {
    await db.query("rollback")
    throw error
  }
}

async function seedOrder(
  status: "PENDING_PAYMENT" | "PAID" = "PENDING_PAYMENT",
): Promise<{ orderId: string }> {
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address, delivery_distance_km, delivery_weight_kg,
          pickup_area, quoted_rider_payout)
       values ($1, $2, 25000.0000, 700.0000, 25700.0000, 'NGN', $3::jsonb,
               5.000, 1.500, 'Refund Store', 560.0000)
       returning id`,
      [buyer.accountId, storeId, JSON.stringify(deliveryAddress)],
    )
    const orderId = inserted.rows[0]!.id
    await db.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [orderId, productId],
    )
    await db.query("commit")
    if (status === "PAID") {
      await db.query("update market.orders set status = 'PAID' where id = $1", [orderId])
    }
    return { orderId }
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
}

async function transitionOrder(orderId: string, status: string): Promise<void> {
  if (status === "DISPATCHED") {
    await db.query(
      `update market.orders
          set status = 'DISPATCHED', rider_account_id = $2
        where id = $1 and status = 'READY_FOR_DISPATCH'`,
      [orderId, rider.accountId],
    )
    return
  }
  await db.query("update market.orders set status = $2 where id = $1 and status = $3", [
    orderId,
    status,
    status === "ACCEPTED"
      ? "PAID"
      : status === "READY_FOR_DISPATCH"
        ? "ACCEPTED"
        : status === "DELIVERED"
          ? "DISPATCHED"
          : "PENDING_PAYMENT",
  ])
}

async function transitionOrderToDelivered(orderId: string): Promise<void> {
  await transitionOrder(orderId, "ACCEPTED")
  await transitionOrder(orderId, "READY_FOR_DISPATCH")
  await transitionOrder(orderId, "DISPATCHED")
  await transitionOrder(orderId, "DELIVERED")
}

async function seedErrand(
  requester: Account,
  options: {
    readonly assignedRider?: Account | null
    readonly delivered?: boolean
    readonly draft?: boolean
  } = {},
): Promise<string> {
  await db.query("begin")
  let errandId: string
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, 'Refund settlement errand', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
       returning id`,
      [requester.accountId],
    )
    errandId = inserted.rows[0]!.id
    await db.query(
      `insert into errands.errand_request_details
         (errand_id, requester_account_id, description, pickup_address, dropoff_address)
       values ($1, $2, 'Synthetic refund errand', $3::jsonb, $4::jsonb)`,
      [
        errandId,
        requester.accountId,
        JSON.stringify(deliveryAddress),
        JSON.stringify(deliveryAddress),
      ],
    )
    await db.query("commit")
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
  if (options.draft) return errandId
  await db.query(
    `update errands.errand_requests
        set status = 'SUBMITTED', distance_km = 5.000,
            quoted_fee_amount = 700.0000, quoted_rider_payout = 560.0000
      where id = $1`,
    [errandId],
  )
  if (options.assignedRider) {
    await db.query(
      `update errands.errand_requests
          set status = 'ASSIGNED', assigned_provider_account_id = $2
        where id = $1 and status = 'SUBMITTED'`,
      [errandId, options.assignedRider.accountId],
    )
    await db.query("update errands.errand_requests set status = 'IN_PROGRESS' where id = $1", [
      errandId,
    ])
    if (options.delivered) {
      await db.query("update errands.errand_requests set status = 'DELIVERED' where id = $1", [
        errandId,
      ])
    }
  }
  return errandId
}

async function fundOrder(orderId: string) {
  return ordersService().fundOrder({
    ...actorFor(buyer),
    orderId,
    idempotencyKey: nextKey("order-fund"),
    requestHash: nextKey("order-fund-hash"),
  })
}

async function fundErrand(errandId: string) {
  return errandsService().fundErrand({
    ...actorFor(buyer),
    errandId,
    idempotencyKey: nextKey("errand-fund"),
    requestHash: nextKey("errand-fund-hash"),
  })
}

async function walletAvailable(accountId: string): Promise<string> {
  const result = await db.query<{ available: string }>(
    `select coalesce(available, 0)::numeric(20,4)::text as available
       from finance.wallet_balances
      where account_id = $1 and currency = 'NGN'`,
    [accountId],
  )
  return result.rows[0]?.available ?? "0.0000"
}

async function feeRevenueTotal(): Promise<string> {
  const result = await db.query<{ total: string }>(
    `select coalesce(sum(case p.direction when 'debit' then p.amount else -p.amount end), 0)
              ::numeric(20,4)::text as total
       from finance.postings p
       join finance.ledger_accounts la on la.id = p.ledger_account_id
      where la.kind = 'fee_revenue' and la.owner_type = 'platform' and la.currency = 'NGN'`,
  )
  return result.rows[0]?.total ?? "0.0000"
}

async function countEntries(reference: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    "select count(*)::int as count from finance.journal_entries where reference = $1",
    [reference],
  )
  return result.rows[0]!.count
}

async function countAudits(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function outboxFor(aggregateId: string, eventType?: string) {
  const result = await db.query<{
    event_type: string
    aggregate_type: string
    aggregate_id: string
    payload: Record<string, unknown>
  }>(
    `select event_type, aggregate_type, aggregate_id, payload
       from platform.outbox
      where aggregate_id = $1
        and ($2::text is null or event_type = $2)
      order by occurred_at asc, id asc`,
    [aggregateId, eventType ?? null],
  )
  return result.rows
}

async function settlementFor(activityId: string, activityRef: string) {
  const result = await db.query<{
    id: string
    status: string
    buyer_payment: string
    auto_release_attempts: number
    auto_release_next_attempt_at: Date | null
    auto_release_last_reason: string | null
    auto_release_lease_owner: string | null
    release_entry_id: string | null
  }>(
    `select id, status, buyer_payment::text as buyer_payment,
            auto_release_attempts, auto_release_next_attempt_at,
            auto_release_last_reason, auto_release_lease_owner, release_entry_id
       from finance.split_settlements
      where activity_id = $1 and activity_ref = $2`,
    [activityId, activityRef],
  )
  return result.rows[0]!
}

async function escrowStateFor(activityId: string, activityRef: string): Promise<string | null> {
  const result = await db.query<{ state: string }>(
    `select state from finance.escrow_accounts
      where activity_id = $1 and activity_ref = $2`,
    [activityId, activityRef],
  )
  return result.rows[0]?.state ?? null
}

async function expectLedgerBalanced(): Promise<void> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count
       from (
         select entry_id
           from finance.postings
          group by entry_id
         having sum(case direction when 'debit' then amount else -amount end) <> 0
       ) unbalanced`,
  )
  expect(result.rows[0]!.count).toBe(0)
}

async function seedOpenDispute(
  activityId: string,
  activityRef: string,
  amount: string,
): Promise<void> {
  const disputeCase = await db.query<{ id: string }>(
    `insert into admin.cases (reference, case_type, title)
     values ($1, 'dispute', 'Refund integration dispute probe')
     returning id`,
    [nextKey("REFUND-CASE")],
  )
  await db.query(
    `insert into admin.disputes
       (reference, case_id, activity_id, activity_ref, opened_by_account_id,
        respondent_account_id, currency, claimed_amount, opened_by_user_id)
     values ($1, $2, $3, $4, $5, $6, 'NGN', $7::numeric, $8)`,
    [
      nextKey("REFUND-DISPUTE"),
      disputeCase.rows[0]!.id,
      activityId,
      activityRef,
      buyer.accountId,
      seller.accountId,
      amount,
      buyer.userId,
    ],
  )
}

async function permissionGrant(userId: string, permissionKey: string): Promise<void> {
  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
     values ($1, $2, 'platform', 'refund integration probe')`,
    [userId, permissionKey],
  )
}

function workerQueryRepository(workerId: string, leaseMs = 60_000): AutoReleaseRepository {
  const workerDb = adapterFor("hivorr_worker")
  const queryPool = {
    query: (text: string, values?: readonly unknown[]) =>
      workerDb.withTransaction({}, (transaction) => transaction.query(text, values)),
  } as unknown as Pool
  return new AutoReleaseRepository(queryPool, workerId, leaseMs)
}

function workerRunner() {
  const orders = ordersService("hivorr_worker")
  const errands = errandsService("hivorr_worker")
  return {
    releaseDue: (input: {
      readonly activityId: "market.buy" | "errands.request"
      readonly activityRef: string
      readonly buyerAccountId: string
      readonly environment: string
    }) =>
      input.activityId === "market.buy"
        ? orders.releaseOrderAsSystem({
            orderId: input.activityRef,
            buyerAccountId: input.buyerAccountId,
            environment: input.environment,
          })
        : errands.releaseErrandAsSystem({
            errandId: input.activityRef,
            requesterAccountId: input.buyerAccountId,
            environment: input.environment,
          }),
  }
}

const silentLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

beforeAll(async () => {
  admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)
  const url = new URL(baseUrl!)
  url.pathname = `/${databaseName}`
  db = new Client({ connectionString: url.toString() })
  await db.connect()
  const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
  for (const file of readdirSync(migrationsDirectory)
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
  }
  await db.query("grant hivorr_api to postgres with set true")
  await db.query("grant hivorr_worker to postgres with set true")
  pool = new Pool({ connectionString: url.toString(), max: 16 })

  buyer = await seedAccount("buyer", { activities: ["market.buy", "errands.request"] })
  seller = await seedAccount("seller", {
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  rider = await seedAccount("rider", {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  outsider = await seedAccount("outsider", { activities: ["market.buy"] })
  adminRequester = await seedAccount("admin-requester", {})
  adminApprover = await seedAccount("admin-approver", {})
  adminNoperm = await seedAccount("admin-noperm", {})
  await seedPayoutAccount(seller, "seller")
  await seedPayoutAccount(rider, "rider")
  await permissionGrant(adminRequester.userId, "admin.dispute.resolve")
  await permissionGrant(adminRequester.userId, "admin.approval.decide")
  await permissionGrant(adminRequester.userId, "admin.case.approve")
  await permissionGrant(adminApprover.userId, "admin.approval.decide")
  await permissionGrant(adminApprover.userId, "admin.case.approve")

  await seedDeposit(buyer.accountId, "500000.0000")
  buyerDepositTotal += 500_000_0000n

  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, 'Refund Store', 'Synthetic refund integration store')
     returning id`,
    [seller.accountId],
  )
  storeId = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, 'Refund Basket', 'Synthetic refund product', $3,
             25000.0000, 'NGN', 1.500, 'REFUND-001', 'PUBLISHED', now())
     returning id`,
    [storeId, seller.accountId, "01900000-0000-7000-8000-00000000c033"],
  )
  productId = product.rows[0]!.id
  await db.query(
    `insert into market.delivery_fee_configurations
       (id, currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
        rider_share_bps, effective_from)
     values ('01900000-0000-7000-8000-000000000f11', 'NGN', 500.0000, 3.000,
             100.0000, 5.000, 50.0000, 8000, '2020-01-01T00:00:00.000Z')`,
  )
  await db.query(
    `insert into market.seller_commission_configurations
       (id, seller_commission_bps, currency, effective_from)
     values ('01900000-0000-7000-8000-000000000f12', 500, 'NGN', '2020-01-01T00:00:00.000Z')`,
  )
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("EP-04 cancellation, refund/reversal and auto-release integration", () => {
  it("refunds a funded order in full on buyer pre-dispatch cancellation and replays safely", async () => {
    const order = await seedOrder()
    const funded = await fundOrder(order.orderId)
    expect(funded).toMatchObject({
      status: "funded",
      escrowState: "held",
      buyerPayment: "25700.0000",
    })
    const balanceAfterFunding = await walletAvailable(buyer.accountId)
    const sellerBefore = await walletAvailable(seller.accountId)
    const riderBefore = await walletAvailable(rider.accountId)

    const cancelled = await ordersService().cancel({
      ...actorFor(buyer),
      orderId: order.orderId,
      reason: "Changed my mind before dispatch",
    })
    expect(cancelled.status).toBe("CANCELLED")
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(balanceAfterFunding, "25700.0000"))
    expect(await walletAvailable(seller.accountId)).toBe(sellerBefore)
    expect(await walletAvailable(rider.accountId)).toBe(riderBefore)
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({
      status: "refunded",
    })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("cancelled")
    const refundRow = await db.query<{
      source: string
      outcome: string
      buyer_refund: string
      approval_request_id: string | null
    }>(
      `select source, outcome, buyer_refund::text as buyer_refund, approval_request_id
         from finance.split_refunds
        where activity_id = 'market.buy' and activity_ref = $1`,
      [order.orderId],
    )
    expect(refundRow.rows[0]).toMatchObject({
      source: "PRE_DISPATCH_CANCELLATION",
      outcome: "FULL_REFUND",
      buyer_refund: "25700.0000",
      approval_request_id: null,
    })
    const audit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'market.order_cancelled' and target_id = $1`,
      [order.orderId],
    )
    expect(audit.rows[0]?.after_summary).toMatchObject({
      cancelledBy: "buyer",
      refundRoute: "FULL_REFUND",
      refundedAmount: "25700.0000",
      settlementStatus: "refunded",
    })
    expect((await outboxFor(order.orderId, "escrow.split_refunded")).length).toBe(1)

    const replay = await ordersService().cancel({
      ...actorFor(buyer),
      orderId: order.orderId,
      reason: "Replay same cancellation",
    })
    expect(replay.status).toBe("CANCELLED")
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from finance.split_refunds where activity_ref = $1",
          [order.orderId],
        )
      ).rows[0]!.count,
    ).toBe(1)
    expect(await countAudits("market.order_cancelled", order.orderId)).toBe(1)
    await expectLedgerBalanced()
  })

  it("refunds the buyer on seller pre-dispatch cancellation while restoring seller identity", async () => {
    const balanceBeforeFunding = await walletAvailable(buyer.accountId)
    const order = await seedOrder()
    await fundOrder(order.orderId)
    const buyerBefore = await walletAvailable(buyer.accountId)
    const sellerBefore = await walletAvailable(seller.accountId)
    const cancelled = await sellerOrdersService().cancel({
      ...actorFor(seller),
      orderId: order.orderId,
      reason: "Cannot fulfil this order",
    })
    expect(cancelled.status).toBe("CANCELLED")
    expect(cancelled.items).toHaveLength(1)
    expect(await walletAvailable(buyer.accountId)).toBe(balanceBeforeFunding)
    expect(await walletAvailable(seller.accountId)).toBe(sellerBefore)
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({
      status: "refunded",
    })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("cancelled")
    const audit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'market.order_cancelled' and target_id = $1`,
      [order.orderId],
    )
    expect(audit.rows[0]?.after_summary).toMatchObject({
      cancelledBy: "seller",
      refundRoute: "FULL_REFUND",
      refundedAmount: "25700.0000",
    })
    expect(await walletAvailable(buyer.accountId)).not.toBe(buyerBefore)
    expect((await outboxFor(order.orderId, "escrow.split_refunded")).length).toBe(1)
    await expectLedgerBalanced()
  })

  it("refunds a funded submitted errand in full, leaves draft cancellation unfunded and refuses assigned errands", async () => {
    const errandId = await seedErrand(buyer, { assignedRider: null })
    await fundErrand(errandId)
    const balanceAfterFunding = await walletAvailable(buyer.accountId)
    const cancelled = await errandsService().cancel({
      ...actorFor(buyer),
      errandId,
      reason: "No longer needed before assignment",
    })
    expect(cancelled).toMatchObject({ status: "CANCELLED", refundRoute: "FULL_REFUND" })
    expect(await countEntries(`ERR-REF-${errandId}`)).toBe(1)
    expect(await settlementFor("errands.request", errandId)).toMatchObject({
      status: "refunded",
    })
    expect(await escrowStateFor("errands.request", errandId)).toBe("cancelled")
    expect(await walletAvailable(rider.accountId)).toBe("0.0000")
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(balanceAfterFunding, "700.0000"))
    const refundRow = await db.query<{ source: string; buyer_refund: string }>(
      `select source, buyer_refund::text as buyer_refund
         from finance.split_refunds
        where activity_id = 'errands.request' and activity_ref = $1`,
      [errandId],
    )
    expect(refundRow.rows[0]).toMatchObject({
      source: "PRE_DISPATCH_CANCELLATION",
      buyer_refund: "700.0000",
    })

    const draftId = await seedErrand(buyer, { draft: true })
    const entriesBefore = (
      await db.query<{ count: number }>(
        "select count(*)::int as count from finance.journal_entries",
      )
    ).rows[0]!.count
    const draft = await errandsService().cancel({
      ...actorFor(buyer),
      errandId: draftId,
      reason: "Discard draft",
    })
    expect(draft).toMatchObject({ status: "CANCELLED", refundRoute: "NOT_REQUIRED" })
    const entriesAfterDraft = (
      await db.query<{ count: number }>(
        "select count(*)::int as count from finance.journal_entries",
      )
    ).rows[0]!.count
    expect(entriesAfterDraft).toBe(entriesBefore)

    const assignedId = await seedErrand(buyer, { assignedRider: rider })
    await fundErrand(assignedId)
    const buyerBeforeAssigned = await walletAvailable(buyer.accountId)
    const entriesBeforeAssigned = (
      await db.query<{ count: number }>(
        "select count(*)::int as count from finance.journal_entries",
      )
    ).rows[0]!.count
    await expect(
      errandsService().cancel({
        ...actorFor(buyer),
        errandId: assignedId,
        reason: "Try to cancel after assignment",
      }),
    ).rejects.toMatchObject({ code: "CANCELLATION_NOT_PERMITTED", statusCode: 409 })
    expect(await walletAvailable(buyer.accountId)).toBe(buyerBeforeAssigned)
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from finance.journal_entries",
        )
      ).rows[0]!.count,
    ).toBe(entriesBeforeAssigned)
    await expectLedgerBalanced()
  })

  it("refuses post-dispatch order and post-assignment errand cancellation without postings", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrder(order.orderId, "ACCEPTED")
    await transitionOrder(order.orderId, "READY_FOR_DISPATCH")
    await transitionOrder(order.orderId, "DISPATCHED")
    const buyerBefore = await walletAvailable(buyer.accountId)
    const ledgerBefore = (
      await db.query<{ count: number }>(
        "select count(*)::int as count from finance.journal_entries",
      )
    ).rows[0]!.count
    await expect(
      ordersService().cancel({
        ...actorFor(buyer),
        orderId: order.orderId,
        reason: "Too late after dispatch",
      }),
    ).rejects.toMatchObject({ code: "CANCELLATION_NOT_PERMITTED", statusCode: 409 })
    await expect(
      sellerOrdersService().cancel({
        ...actorFor(seller),
        orderId: order.orderId,
        reason: "Too late after dispatch",
      }),
    ).rejects.toMatchObject({ code: "CANCELLATION_NOT_PERMITTED", statusCode: 409 })
    expect(await walletAvailable(buyer.accountId)).toBe(buyerBefore)
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from finance.journal_entries",
        )
      ).rows[0]!.count,
    ).toBe(ledgerBefore)
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from finance.split_refunds where activity_ref = $1",
          [order.orderId],
        )
      ).rows[0]!.count,
    ).toBe(0)
  })

  it("runs dual-control held full refunds with permission, self-decision, reject, approve and replay rules", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    const settlement = await settlementFor("market.buy", order.orderId)
    const buyerBefore = await walletAvailable(buyer.accountId)
    const entriesBefore = (
      await db.query<{ count: number }>(
        "select count(*)::int as count from finance.journal_entries",
      )
    ).rows[0]!.count
    const refunds = financeHarness().refunds

    await expect(
      refunds.requestSplitRefund({
        actor: splitActorFor(adminNoperm, "control"),
        settlementId: settlement.id,
        outcome: "FULL_REFUND",
        reason: "Unauthorized request",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      refunds.requestSplitRefund({
        actor: splitActorFor(adminApprover, "control"),
        settlementId: settlement.id,
        outcome: "FULL_REFUND",
        reason: "Requester lacks dispute permission",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const pending = await refunds.requestSplitRefund({
      actor: splitActorFor(adminRequester, "control"),
      settlementId: settlement.id,
      outcome: "FULL_REFUND",
      reason: "Synthetic full refund request",
    })
    expect(pending).toMatchObject({
      status: "pending",
      outcome: "FULL_REFUND",
      buyerRefund: "25700.0000",
      sellerPayout: "0.0000",
      riderPayout: "0.0000",
      platformFee: "0.0000",
      settlementId: settlement.id,
    })
    expect(await walletAvailable(buyer.accountId)).toBe(buyerBefore)
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from finance.journal_entries",
        )
      ).rows[0]!.count,
    ).toBe(entriesBefore)
    expect(await countAudits("finance.split_refund_requested", settlement.id)).toBe(1)
    expect((await outboxFor(order.orderId, "escrow.split_refund_requested")).length).toBe(1)

    await expect(
      refunds.requestSplitRefund({
        actor: splitActorFor(adminRequester, "control"),
        settlementId: settlement.id,
        outcome: "FULL_REFUND",
        reason: "Duplicate pending request",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    await expect(
      refunds.decideSplitRefund({
        actor: splitActorFor(adminRequester, "control"),
        requestId: pending.id,
        decision: "approve",
        reason: "Self decision must be refused",
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
      message: expect.stringContaining("cannot decide your own"),
    })
    await expect(
      refunds.decideSplitRefund({
        actor: splitActorFor(adminNoperm, "control"),
        requestId: pending.id,
        decision: "approve",
        reason: "No approval permission",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const rejected = await refunds.decideSplitRefund({
      actor: splitActorFor(adminApprover, "control"),
      requestId: pending.id,
      decision: "reject",
      reason: "Synthetic rejection reason",
    })
    expect(rejected).toMatchObject({
      requestStatus: "rejected",
      decision: "reject",
      settlementStatus: "funded",
      refund: null,
    })
    expect(await walletAvailable(buyer.accountId)).toBe(buyerBefore)
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({ status: "funded" })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("held")
    expect(await countAudits("finance.split_refund_rejected", settlement.id)).toBe(1)
    expect((await outboxFor(order.orderId, "escrow.split_refund_rejected")).length).toBe(1)

    const secondPending = await refunds.requestSplitRefund({
      actor: splitActorFor(adminRequester, "control"),
      settlementId: settlement.id,
      outcome: "FULL_REFUND",
      reason: "Second synthetic full refund request",
    })
    const approved = await refunds.decideSplitRefund({
      actor: splitActorFor(adminApprover, "control"),
      requestId: secondPending.id,
      decision: "approve",
      reason: "Second operator approves synthetic refund",
    })
    expect(approved).toMatchObject({
      requestStatus: "approved",
      decision: "approve",
      settlementStatus: "refunded",
      refund: {
        source: "DUAL_CONTROL",
        splitState: "held",
        outcome: "FULL_REFUND",
        buyerRefund: "25700.0000",
        approvalRequestId: secondPending.id,
      },
    })
    expect(approved.refund?.reversalEntryId).toBeNull()
    expect(approved.refund?.releaseEntryId).toBeNull()
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(buyerBefore, "25700.0000"))
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({
      status: "refunded",
    })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("refunded")
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    expect(await countAudits("finance.split_refunded", settlement.id)).toBe(1)
    expect((await outboxFor(order.orderId, "escrow.split_refunded")).length).toBe(1)

    await expect(
      refunds.decideSplitRefund({
        actor: splitActorFor(adminApprover, "control"),
        requestId: secondPending.id,
        decision: "approve",
        reason: "Replay approval must conflict",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      refunds.requestSplitRefund({
        actor: splitActorFor(adminRequester, "control"),
        settlementId: settlement.id,
        outcome: "FULL_REFUND",
        reason: "Already refunded request",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(buyerBefore, "25700.0000"))
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    await expectLedgerBalanced()
  })

  it("executes a dual-control partial held refund with mirrored payout legs and payee eligibility recheck", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    const settlement = await settlementFor("market.buy", order.orderId)
    const buyerBefore = await walletAvailable(buyer.accountId)
    const sellerBefore = await walletAvailable(seller.accountId)
    const riderBefore = await walletAvailable(rider.accountId)
    const feeBefore = await feeRevenueTotal()
    const refunds = financeHarness().refunds

    await expect(
      refunds.requestSplitRefund({
        actor: splitActorFor(adminRequester, "control"),
        settlementId: settlement.id,
        outcome: "PARTIAL_REFUND",
        buyerRefund: "5700.0000",
        sellerPayout: "15000.0000",
        riderPayout: "4000.0000",
        platformFee: "1001.0000",
        reason: "Unbalanced synthetic partial refund",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const pending = await refunds.requestSplitRefund({
      actor: splitActorFor(adminRequester, "control"),
      settlementId: settlement.id,
      outcome: "PARTIAL_REFUND",
      buyerRefund: "5700.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
      reason: "Synthetic partial outcome",
    })
    expect(pending).toMatchObject({
      status: "pending",
      outcome: "PARTIAL_REFUND",
      splitState: "held",
      buyerRefund: "5700.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
    })
    const approved = await refunds.decideSplitRefund({
      actor: splitActorFor(adminApprover, "control"),
      requestId: pending.id,
      decision: "approve",
      reason: "Second operator approves synthetic partial outcome",
    })
    expect(approved).toMatchObject({
      requestStatus: "approved",
      settlementStatus: "partially_refunded",
      outcome: "PARTIAL_REFUND",
      refund: {
        outcome: "PARTIAL_REFUND",
        buyerRefund: "5700.0000",
        sellerPayout: "15000.0000",
        riderPayout: "4000.0000",
        platformFee: "1000.0000",
      },
    })
    expect(approved.refund?.releaseEntryId).not.toBeNull()
    expect(approved.refund?.refundEntryId).not.toBeNull()
    expect(approved.refund?.reversalEntryId).toBeNull()
    expect(await countEntries(`ORD-OUT-${order.orderId}`)).toBe(1)
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({
      status: "partially_refunded",
    })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("released")
    expect(await walletAvailable(seller.accountId)).toBe(addMoney(sellerBefore, "15000.0000"))
    expect(await walletAvailable(rider.accountId)).toBe(addMoney(riderBefore, "4000.0000"))
    expect(await feeRevenueTotal()).toBe(addMoney(feeBefore, "1000.0000"))
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(buyerBefore, "5700.0000"))

    const statement = await ordersService().getOrderSettlement({
      ...actorFor(buyer),
      orderId: order.orderId,
    })
    expect(statement).toMatchObject({
      status: "partially_refunded",
      escrowState: "released",
      released: "20000.0000",
      refunded: "5700.0000",
      held: "0.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
    })

    // Payee eligibility is re-checked at execution; a downgrade fails closed
    // and rolls back the decision so the same request can be approved later.
    const gatedOrder = await seedOrder()
    await fundOrder(gatedOrder.orderId)
    await transitionOrderToDelivered(gatedOrder.orderId)
    const gatedSettlement = await settlementFor("market.buy", gatedOrder.orderId)
    const gatedPending = await refunds.requestSplitRefund({
      actor: splitActorFor(adminRequester, "control"),
      settlementId: gatedSettlement.id,
      outcome: "PARTIAL_REFUND",
      buyerRefund: "5700.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
      reason: "Synthetic gated partial outcome",
    })
    await db.query("update identity.accounts set kyc_tier = 'tier_0' where id = $1", [
      seller.accountId,
    ])
    await expect(
      refunds.decideSplitRefund({
        actor: splitActorFor(adminApprover, "control"),
        requestId: gatedPending.id,
        decision: "approve",
        reason: "Must fail closed for tier_0 seller",
      }),
    ).rejects.toMatchObject({ code: "PAYEE_NOT_ELIGIBLE", statusCode: 409 })
    expect(await settlementFor("market.buy", gatedOrder.orderId)).toMatchObject({
      status: "funded",
    })
    expect(await escrowStateFor("market.buy", gatedOrder.orderId)).toBe("held")
    expect(await countEntries(`ORD-OUT-${gatedOrder.orderId}`)).toBe(0)
    expect(await countEntries(`ORD-REF-${gatedOrder.orderId}`)).toBe(0)
    const stillPending = await db.query<{ status: string }>(
      "select status from admin.approval_requests where id = $1",
      [gatedPending.id],
    )
    expect(stillPending.rows[0]?.status).toBe("pending")
    await db.query("update identity.accounts set kyc_tier = 'tier_1' where id = $1", [
      seller.accountId,
    ])
    const recovered = await refunds.decideSplitRefund({
      actor: splitActorFor(adminApprover, "control"),
      requestId: gatedPending.id,
      decision: "approve",
      reason: "Eligibility restored; approve gated outcome",
    })
    expect(recovered.settlementStatus).toBe("partially_refunded")
    expect(await settlementFor("market.buy", gatedOrder.orderId)).toMatchObject({
      status: "partially_refunded",
    })
    await expectLedgerBalanced()
  })

  it("atomically reverses a released split under dual control and refuses a second reversal", async () => {
    const buyerBeforeFunding = await walletAvailable(buyer.accountId)
    const sellerBefore = await walletAvailable(seller.accountId)
    const riderBefore = await walletAvailable(rider.accountId)
    const feeBefore = await feeRevenueTotal()
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    const confirmed = await ordersService().confirmOrder({
      ...actorFor(buyer),
      orderId: order.orderId,
    })
    expect(confirmed.status).toBe("COMPLETED")
    const settlement = await settlementFor("market.buy", order.orderId)
    expect(settlement.status).toBe("released")
    const releaseEntryId = settlement.release_entry_id!
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(buyerBeforeFunding, "-25700.0000"))
    expect(await walletAvailable(seller.accountId)).toBe(addMoney(sellerBefore, "23750.0000"))
    expect(await walletAvailable(rider.accountId)).toBe(addMoney(riderBefore, "560.0000"))
    expect(await feeRevenueTotal()).toBe(addMoney(feeBefore, "1390.0000"))

    const refunds = financeHarness().refunds
    const pending = await refunds.requestSplitRefund({
      actor: splitActorFor(adminRequester, "control"),
      settlementId: settlement.id,
      outcome: "FULL_REVERSAL",
      reason: "Synthetic full reversal of released split",
    })
    expect(pending).toMatchObject({
      status: "pending",
      outcome: "FULL_REVERSAL",
      splitState: "released",
      buyerRefund: "25700.0000",
      sellerReversal: "23750.0000",
      riderReversal: "560.0000",
      platformReversal: "1390.0000",
    })
    const approved = await refunds.decideSplitRefund({
      actor: splitActorFor(adminApprover, "control"),
      requestId: pending.id,
      decision: "approve",
      reason: "Second operator approves synthetic reversal",
    })
    expect(approved).toMatchObject({
      requestStatus: "approved",
      settlementStatus: "refunded",
      outcome: "FULL_REVERSAL",
      refund: {
        splitState: "released",
        outcome: "FULL_REVERSAL",
        buyerRefund: "25700.0000",
        sellerReversal: "23750.0000",
        riderReversal: "560.0000",
        platformReversal: "1390.0000",
      },
    })
    expect(approved.refund?.reversalEntryId).not.toBeNull()
    expect(approved.refund?.releaseEntryId).toBeNull()
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(1)
    expect(await countEntries(`ORD-REV-${order.orderId}`)).toBe(1)
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    const reversal = await db.query<{
      kind: string
      reverses_entry_id: string | null
    }>(
      `select kind, reverses_entry_id
         from finance.journal_entries
        where reference = $1`,
      [`ORD-REV-${order.orderId}`],
    )
    expect(reversal.rows[0]).toMatchObject({
      kind: "reversal",
      reverses_entry_id: releaseEntryId,
    })
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({
      status: "refunded",
    })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("released")
    expect(await walletAvailable(buyer.accountId)).toBe(buyerBeforeFunding)
    expect(await walletAvailable(seller.accountId)).toBe(sellerBefore)
    expect(await walletAvailable(rider.accountId)).toBe(riderBefore)
    expect(await feeRevenueTotal()).toBe(feeBefore)
    const statement = await ordersService().getOrderSettlement({
      ...actorFor(buyer),
      orderId: order.orderId,
    })
    expect(statement).toMatchObject({
      status: "refunded",
      escrowState: "released",
      released: "25700.0000",
      refunded: "25700.0000",
      held: "0.0000",
    })
    const refundRow = await db.query<{ reversal_entry_id: string | null; outcome: string }>(
      `select reversal_entry_id, outcome from finance.split_refunds
        where settlement_id = $1`,
      [settlement.id],
    )
    expect(refundRow.rows[0]).toMatchObject({
      outcome: "FULL_REVERSAL",
      reversal_entry_id: approved.refund?.reversalEntryId,
    })
    expect((await outboxFor(order.orderId, "escrow.split_reversed")).length).toBe(1)

    await expect(
      refunds.requestSplitRefund({
        actor: splitActorFor(adminRequester, "control"),
        settlementId: settlement.id,
        outcome: "FULL_REVERSAL",
        reason: "Second reversal must conflict",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(await countEntries(`ORD-REV-${order.orderId}`)).toBe(1)
    await expectLedgerBalanced()
  })

  it("prevents double refund under concurrent cancellation and verifies ledger balance", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    const buyerBefore = await walletAvailable(buyer.accountId)
    const results = await Promise.allSettled([
      ordersService().cancel({
        ...actorFor(buyer),
        orderId: order.orderId,
        reason: "Concurrent cancellation A",
      }),
      ordersService().cancel({
        ...actorFor(buyer),
        orderId: order.orderId,
        reason: "Concurrent cancellation B",
      }),
    ])
    for (const result of results) {
      if (result.status === "fulfilled") {
        expect(result.value.status).toBe("CANCELLED")
      } else {
        expect(result.reason).toMatchObject({
          code: expect.stringMatching(/CONFLICT|CANCELLATION_NOT_PERMITTED|NOT_FOUND/),
        })
      }
    }
    expect(results.some((result) => result.status === "fulfilled")).toBe(true)
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from finance.split_refunds where activity_ref = $1",
          [order.orderId],
        )
      ).rows[0]!.count,
    ).toBe(1)
    expect(await countAudits("market.order_cancelled", order.orderId)).toBe(1)
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(buyerBefore, "25700.0000"))
    await expectLedgerBalanced()
    void outsider
    void buyerDepositTotal
  })

  it("runs the 48-hour auto-release worker with dispute block, lease/backoff and starvation resistance", async () => {
    const runner = workerRunner()
    const worker = (workerId: string, batchSize = 10, retryBaseMs = 60_000) =>
      new AutoReleaseWorker(workerQueryRepository(workerId, 60_000), runner, {
        intervalMs: 60_000,
        batchSize,
        retryBaseMs,
        environment: "test",
        logger: silentLogger,
      })

    // Before the window: not claimed, no release.
    const early = await seedOrder()
    await fundOrder(early.orderId)
    await transitionOrderToDelivered(early.orderId)
    await db.query(
      "update market.orders set delivered_at = now() - interval '47 hours' where id = $1",
      [early.orderId],
    )
    const earlyTick = await worker("worker-early").runOnce()
    expect(earlyTick.released).toBe(0)
    expect(await countEntries(`ORD-REL-${early.orderId}`)).toBe(0)
    expect(await settlementFor("market.buy", early.orderId)).toMatchObject({ status: "funded" })

    // Open dispute blocks an otherwise due released/funded delivered order.
    const disputed = await seedOrder()
    await fundOrder(disputed.orderId)
    await transitionOrderToDelivered(disputed.orderId)
    await db.query(
      "update market.orders set delivered_at = now() - interval '49 hours' where id = $1",
      [disputed.orderId],
    )
    await seedOpenDispute("market.buy", disputed.orderId, "25700.0000")
    await worker("worker-dispute").runOnce()
    expect(await countEntries(`ORD-REL-${disputed.orderId}`)).toBe(0)
    expect(await settlementFor("market.buy", disputed.orderId)).toMatchObject({
      status: "funded",
      auto_release_attempts: 0,
    })
    expect(await escrowStateFor("market.buy", disputed.orderId)).toBe("held")

    // Due order and errand release through hivorr_worker under the 48h window.
    const dueOrder = await seedOrder()
    await fundOrder(dueOrder.orderId)
    await transitionOrderToDelivered(dueOrder.orderId)
    await db.query(
      "update market.orders set delivered_at = now() - interval '48 hours 1 minute' where id = $1",
      [dueOrder.orderId],
    )
    const dueErrand = await seedErrand(buyer, { assignedRider: rider, delivered: true })
    await fundErrand(dueErrand)
    await db.query(
      "update errands.errand_requests set delivered_at = now() - interval '49 hours' where id = $1",
      [dueErrand],
    )
    const sellerBefore = await walletAvailable(seller.accountId)
    const riderBefore = await walletAvailable(rider.accountId)
    const releaseTick = await worker("worker-release").runOnce()
    expect(releaseTick.released).toBe(2)
    expect(await countEntries(`ORD-REL-${dueOrder.orderId}`)).toBe(1)
    expect(await countEntries(`ERR-REL-${dueErrand}`)).toBe(1)
    expect(await settlementFor("market.buy", dueOrder.orderId)).toMatchObject({
      status: "released",
    })
    expect(await settlementFor("errands.request", dueErrand)).toMatchObject({
      status: "released",
    })
    expect(await countAudits("market.order_auto_released", dueOrder.orderId)).toBe(1)
    expect(await countAudits("errands.request_auto_released", dueErrand)).toBe(1)
    expect((await outboxFor(dueOrder.orderId, "escrow.split_released"))[0]?.payload).toMatchObject({
      releaseTrigger: "AUTO_RELEASE_DUE",
    })
    expect((await outboxFor(dueErrand, "escrow.split_released"))[0]?.payload).toMatchObject({
      releaseTrigger: "AUTO_RELEASE_DUE",
    })

    // Starvation: three persistently failing errands are older than one
    // eligible order; batchSize=2 must still reach the eligible row on tick 2.
    const failingRider = await seedAccount("failing-rider", {
      activities: ["logistics.provide"],
      lanes: ["identity", "logistics"],
    })
    await seedPayoutAccount(failingRider, "failing-rider")
    const failingErrands: string[] = []
    for (let index = 0; index < 3; index += 1) {
      const errandId = await seedErrand(buyer, {
        assignedRider: failingRider,
        delivered: true,
      })
      await fundErrand(errandId)
      await db.query(
        `update errands.errand_requests
            set delivered_at = now() - make_interval(hours => $2)
          where id = $1`,
        [errandId, 80 - index],
      )
      failingErrands.push(errandId)
    }
    await db.query("update identity.accounts set kyc_tier = 'tier_0' where id = $1", [
      failingRider.accountId,
    ])
    const eligible = await seedOrder()
    await fundOrder(eligible.orderId)
    await transitionOrderToDelivered(eligible.orderId)
    await db.query(
      "update market.orders set delivered_at = now() - interval '50 hours' where id = $1",
      [eligible.orderId],
    )
    const starveWorker = worker("worker-starve", 2, 60_000)
    const tickOne = await starveWorker.runOnce()
    expect(tickOne).toMatchObject({ claimed: 2, released: 0, failed: 2 })
    expect(await countEntries(`ORD-REL-${eligible.orderId}`)).toBe(0)
    for (const errandId of failingErrands.slice(0, 2)) {
      const row = await settlementFor("errands.request", errandId)
      expect(row.auto_release_attempts).toBe(1)
      expect(row.auto_release_next_attempt_at).not.toBeNull()
      expect(row.auto_release_last_reason).toBe("PAYEE_NOT_ELIGIBLE")
      expect(await countEntries(`ERR-REL-${errandId}`)).toBe(0)
    }
    const tickTwo = await starveWorker.runOnce()
    expect(tickTwo).toMatchObject({ claimed: 2, released: 1, failed: 1 })
    expect(await countEntries(`ORD-REL-${eligible.orderId}`)).toBe(1)
    expect(await settlementFor("market.buy", eligible.orderId)).toMatchObject({
      status: "released",
    })

    // Lease lifecycle: live lease is not reclaimed, wrong worker cannot finish,
    // and an expired lease is reclaimed with incremented attempt count.
    const leaseOrder = await seedOrder()
    await fundOrder(leaseOrder.orderId)
    await transitionOrderToDelivered(leaseOrder.orderId)
    await db.query(
      "update market.orders set delivered_at = now() - interval '51 hours' where id = $1",
      [leaseOrder.orderId],
    )
    const leaseRow = await settlementFor("market.buy", leaseOrder.orderId)
    const claimA = await workerQueryRepository("worker-lease-a", 60_000).claim(10)
    expect(claimA.map((row) => row.activityRef)).toContain(leaseOrder.orderId)
    expect(
      (
        await db.query<{ auto_release_lease_owner: string | null; auto_release_attempts: number }>(
          `select auto_release_lease_owner, auto_release_attempts
             from finance.split_settlements where id = $1`,
          [leaseRow.id],
        )
      ).rows[0],
    ).toMatchObject({ auto_release_lease_owner: "worker-lease-a", auto_release_attempts: 1 })
    const claimBWhileLive = await workerQueryRepository("worker-lease-b", 60_000).claim(10)
    expect(claimBWhileLive.map((row) => row.activityRef)).not.toContain(leaseOrder.orderId)
    expect(
      await workerQueryRepository("worker-lease-b", 60_000).finish({
        activityId: "market.buy",
        activityRef: leaseOrder.orderId,
        succeeded: true,
        reasonCode: "AUTO_RELEASE_DUE",
        retryBaseMs: 60_000,
      }),
    ).toBe(false)
    await db.query(
      `update finance.split_settlements
          set auto_release_lease_until = now() - interval '1 minute'
        where id = $1`,
      [leaseRow.id],
    )
    const claimBExpired = await workerQueryRepository("worker-lease-b", 60_000).claim(10)
    expect(claimBExpired.map((row) => row.activityRef)).toContain(leaseOrder.orderId)
    expect(
      (
        await db.query<{ auto_release_attempts: number }>(
          "select auto_release_attempts from finance.split_settlements where id = $1",
          [leaseRow.id],
        )
      ).rows[0]?.auto_release_attempts,
    ).toBe(2)
    expect(
      await workerQueryRepository("worker-lease-b", 60_000).finish({
        activityId: "market.buy",
        activityRef: leaseOrder.orderId,
        succeeded: true,
        reasonCode: "AUTO_RELEASE_DUE",
        retryBaseMs: 60_000,
      }),
    ).toBe(true)

    // Concurrent workers produce one release posting for the same row.
    const raceOrder = await seedOrder()
    await fundOrder(raceOrder.orderId)
    await transitionOrderToDelivered(raceOrder.orderId)
    await db.query(
      "update market.orders set delivered_at = now() - interval '52 hours' where id = $1",
      [raceOrder.orderId],
    )
    await Promise.all([
      worker("worker-race-a", 10).runOnce(),
      worker("worker-race-b", 10).runOnce(),
    ])
    expect(await countEntries(`ORD-REL-${raceOrder.orderId}`)).toBe(1)
    expect(await settlementFor("market.buy", raceOrder.orderId)).toMatchObject({
      status: "released",
    })
    expect(await walletAvailable(seller.accountId)).not.toBe(sellerBefore)
    expect(await walletAvailable(rider.accountId)).not.toBe(riderBefore)
    await expectLedgerBalanced()
  })
})
