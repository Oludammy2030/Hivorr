import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { ObjectStorage } from "../server/src/integrations/storage"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  CancellationRefundService,
  EscrowService,
  FinanceEarningsService,
  LedgerService,
  SplitSettlementService,
  WalletService,
} from "../server/src/modules/finance"
import { ErrandsRatingsService, ErrandsService } from "../server/src/modules/errands"
import {
  MarketAnalyticsService,
  MarketOrdersService,
  MarketRatingsService,
  MarketSellerOrdersService,
} from "../server/src/modules/market"
import { LogisticsRiderPerformanceService } from "../server/src/modules/logistics"
import { CommerceDisputeAdminService, CommerceDisputeService } from "../server/src/modules/admin"

/**
 * Real PostgreSQL 17 integration for EP-04-034: party-only dispute open/read,
 * held-escrow enforcement, private evidence scanning/signed audited reads,
 * procedural/dual-control governance, atomic full release/full refund/partial
 * split execution, rollback atomicity and the open-dispute auto-release block.
 * Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 45_000 })
const databaseName = `hivorr_commerce_dispute_test_${Date.now()}`
const RUN = Date.now()

const baseContext = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-commerce-dispute",
  correlationId: "corr-commerce-dispute",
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
let requesterAdmin: Account
let approverAdmin: Account
let noPermAdmin: Account
let storeId: string
let productId: string
let idSequence = 0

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

const storage = {
  provider: "fake",
  configured: true,
  presignUpload: ({
    key,
    contentType,
    expiresIn,
  }: {
    key: string
    contentType: string
    expiresIn: number
  }) => ({
    url: `https://storage.example.test/upload/${encodeURIComponent(key)}`,
    headers: { "content-type": contentType },
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
  }),
  presignDownload: ({ key, expiresIn }: { key: string; expiresIn: number }) => ({
    url: `https://storage.example.test/read/${encodeURIComponent(key)}`,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
  }),
  head: vi.fn(),
  openRead: vi.fn(),
  remove: vi.fn(),
} as unknown as ObjectStorage

function makeServices(role: "hivorr_api" | "hivorr_worker" = "hivorr_api") {
  const database = adapterFor(role)
  const ledger = new LedgerService(database)
  const escrow = new EscrowService(database)
  const wallet = new WalletService(database)
  const split = new SplitSettlementService(database, ledger, escrow, wallet)
  const refunds = new CancellationRefundService(database, ledger, escrow, split)
  const orders = new MarketOrdersService(database, undefined, split, refunds)
  const sellerOrders = new MarketSellerOrdersService(database, refunds)
  const errands = new ErrandsService(database, undefined, split, refunds)
  const disputes = new CommerceDisputeService(
    database,
    new CommerceDisputeAdminService(),
    refunds,
    split,
    escrow,
    orders,
    errands,
    storage,
  )
  return {
    database,
    ledger,
    escrow,
    wallet,
    split,
    refunds,
    orders,
    sellerOrders,
    errands,
    disputes,
  }
}

function actorFor(account: Account, audience: "app" | "control" = "app") {
  return {
    accountId: account.accountId,
    userId: account.userId,
    context: audience === "control" ? controlContext : baseContext,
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

function addMoney(base: string, delta: string): string {
  const minor = parseMinor(base) + parseMinor(delta)
  const whole = minor / 10_000n
  const fraction = (minor % 10_000n).toString().padStart(4, "0")
  return `${whole}.${fraction}`
}

async function seedAccount(
  label: string,
  options: {
    readonly kycTier?: string
    readonly activities?: readonly string[]
    readonly lanes?: readonly string[]
  } = {},
): Promise<Account> {
  const account = await db.query<{ id: string }>(
    `insert into identity.accounts (legal_name, kyc_tier, status)
     values ($1, $2, 'active')
     returning id`,
    [`Dispute ${label}`, options.kycTier ?? "tier_1"],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email)
     values ($1, $2)
     returning id`,
    [accountId, `dispute-${label}-${RUN}@example.test`],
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
    .update(`dispute-payout-${label}-${account.accountId}-${RUN}`)
    .digest("hex")
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', $2, $2,
             decode(repeat('cd', 32), 'hex'), 'test-key', '4321', $3,
             'verified', now())`,
    [account.accountId, `Dispute ${label}`, fingerprint],
  )
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  idSequence += 1
  const reference = `DSP-DEP-${RUN}-${idSequence}`.slice(0, 64)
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
      [reference, `dispute-seed-${RUN}-${idSequence}`],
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

async function seedOrder(status: "PENDING_PAYMENT" | "PAID" = "PENDING_PAYMENT") {
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address, delivery_distance_km, delivery_weight_kg,
          pickup_area, quoted_rider_payout)
       values ($1, $2, 25000.0000, 700.0000, 25700.0000, 'NGN', $3::jsonb,
              5.000, 1.500, 'Dispute Store', 560.0000)
       returning id`,
      [buyer.accountId, storeId, JSON.stringify(deliveryAddress)],
    )
    const orderId = inserted.rows[0]!.id
    await db.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [orderId, productId],
    )
    if (status === "PAID") {
      await db.query("update market.orders set status = 'PAID' where id = $1", [orderId])
    }
    await db.query("set constraints all immediate")
    await db.query("commit")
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

async function seedErrand(delivered = false): Promise<string> {
  const inserted = await db.query<{ id: string }>(
    `insert into errands.errand_requests
       (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
     values ($1, 'Dispute settlement errand', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
     returning id`,
    [buyer.accountId],
  )
  const errandId = inserted.rows[0]!.id
  await db.query(
    `insert into errands.errand_request_details
       (errand_id, requester_account_id, description, pickup_address, dropoff_address)
     values ($1, $2, 'Synthetic dispute errand', $3::jsonb, $4::jsonb)`,
    [errandId, buyer.accountId, JSON.stringify(deliveryAddress), JSON.stringify(deliveryAddress)],
  )
  await db.query(
    `update errands.errand_requests
        set status = 'SUBMITTED', distance_km = 5.000,
            quoted_fee_amount = 700.0000, quoted_rider_payout = 560.0000
      where id = $1`,
    [errandId],
  )
  await db.query(
    `update errands.errand_requests
        set status = 'ASSIGNED', assigned_provider_account_id = $2
      where id = $1 and status = 'SUBMITTED'`,
    [errandId, rider.accountId],
  )
  await db.query("update errands.errand_requests set status = 'IN_PROGRESS' where id = $1", [
    errandId,
  ])
  if (delivered) {
    await db.query("update errands.errand_requests set status = 'DELIVERED' where id = $1", [
      errandId,
    ])
  }
  return errandId
}

async function fundOrder(orderId: string) {
  return makeServices().orders.fundOrder({
    ...actorFor(buyer),
    orderId,
    idempotencyKey: nextKey("order-fund"),
    requestHash: nextKey("order-fund-hash"),
  })
}

async function fundErrand(errandId: string) {
  return makeServices().errands.fundErrand({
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
    seller_payout: string | null
    rider_payout: string | null
    platform_fee: string | null
    release_trigger: string | null
    release_entry_id: string | null
  }>(
    `select id, status, buyer_payment::text as buyer_payment,
            seller_payout::text as seller_payout, rider_payout::text as rider_payout,
            platform_fee::text as platform_fee, release_trigger, release_entry_id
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

async function permissionGrant(userId: string, permissionKey: string): Promise<void> {
  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
     values ($1, $2, 'platform', 'commerce dispute integration probe')`,
    [userId, permissionKey],
  )
}

async function workerQuery<T extends Record<string, unknown>>(
  text: string,
  values: readonly unknown[] = [],
): Promise<T[]> {
  const connection = await pool.connect()
  try {
    await connection.query("begin")
    await connection.query("set local role hivorr_worker")
    const result = await connection.query<T>(text, values as unknown[])
    await connection.query("commit")
    return result.rows
  } catch (error) {
    await connection.query("rollback").catch(() => undefined)
    throw error
  } finally {
    connection.release()
  }
}

async function openOrderDispute(orderId: string, opener: Account = buyer) {
  return makeServices().disputes.openDispute({
    ...actorFor(opener),
    activityId: "market.buy",
    activityRef: orderId,
    reason: "Goods arrived damaged and not as described",
  })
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
  requesterAdmin = await seedAccount("requester-admin")
  approverAdmin = await seedAccount("approver-admin")
  noPermAdmin = await seedAccount("no-perm-admin")
  await seedPayoutAccount(seller, "seller")
  await seedPayoutAccount(rider, "rider")
  await permissionGrant(requesterAdmin.userId, "admin.dispute.resolve")
  await permissionGrant(requesterAdmin.userId, "admin.approval.decide")
  await permissionGrant(requesterAdmin.userId, "admin.case.approve")
  await permissionGrant(requesterAdmin.userId, "admin.case.read")
  await permissionGrant(requesterAdmin.userId, "admin.evidence.read")
  await permissionGrant(approverAdmin.userId, "admin.approval.decide")
  await permissionGrant(approverAdmin.userId, "admin.case.approve")
  await seedDeposit(buyer.accountId, "3000000.0000")

  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, 'Dispute Store', 'Synthetic dispute integration store')
     returning id`,
    [seller.accountId],
  )
  storeId = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, 'Dispute Basket', 'Synthetic dispute product', $3,
             25000.0000, 'NGN', 1.500, 'DISPUTE-001', 'PUBLISHED', now())
     returning id`,
    [storeId, seller.accountId, "01900000-0000-7000-8000-00000000c034"],
  )
  productId = product.rows[0]!.id
  await db.query(
    `insert into market.delivery_fee_configurations
       (id, currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
        rider_share_bps, effective_from)
     values ('01900000-0000-7000-8000-000000000f21', 'NGN', 500.0000, 3.000,
             100.0000, 5.000, 50.0000, 8000, '2020-01-01T00:00:00.000Z')`,
  )
  await db.query(
    `insert into market.seller_commission_configurations
       (id, seller_commission_bps, currency, effective_from)
     values ('01900000-0000-7000-8000-000000000f22', 500, 'NGN', '2020-01-01T00:00:00.000Z')`,
  )
  await db.query(
    `insert into logistics.provider_profiles
       (account_id, display_name, service_area_text, transport_type, availability)
     values ($1, 'Dispute Rider', 'Lagos Island', 'MOTORCYCLE', 'AVAILABLE')`,
    [rider.accountId],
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

describeIntegration("EP-04 commerce and errand dispute integration", () => {
  it("opens party-only order/errand disputes while escrow is held and rejects non-parties/duplicates", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    const opened = await openOrderDispute(order.orderId, buyer)
    expect(opened).toMatchObject({
      activityId: "market.buy",
      activityRef: order.orderId,
      status: "OPENED",
      disputedAmount: "25700.0000",
      outcome: null,
      resolvedAt: null,
    })
    expect(opened.caseStatus).toBeTruthy()
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("disputed")
    const orderRow = await db.query<{ status: string }>(
      "select status from market.orders where id = $1",
      [order.orderId],
    )
    expect(orderRow.rows[0]?.status).toBe("DISPUTED")
    expect(await countAudits("commerce.dispute_opened", opened.id)).toBe(1)
    const openEvent = await outboxFor(opened.id, "dispute.opened")
    expect(openEvent).toHaveLength(1)
    expect(openEvent[0]?.payload).toMatchObject({
      disputeId: opened.id,
      activityId: "market.buy",
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      riderAccountId: rider.accountId,
    })
    expect(
      (
        await db.query<{ open: boolean }>(
          "select admin.activity_has_open_dispute($1, $2) as open",
          ["market.buy", order.orderId],
        )
      ).rows[0]?.open,
    ).toBe(true)

    const sellerRead = await makeServices().disputes.getPartyDispute({
      ...actorFor(seller),
      disputeId: opened.id,
    })
    expect(sellerRead.id).toBe(opened.id)
    const riderRead = await makeServices().disputes.getPartyDispute({
      ...actorFor(rider),
      disputeId: opened.id,
    })
    expect(riderRead.id).toBe(opened.id)
    const sellerList = await makeServices().disputes.listPartyDisputes({
      ...actorFor(seller),
      activityId: "market.buy",
      activityRef: order.orderId,
    })
    expect(sellerList.map((item) => item.id)).toEqual([opened.id])

    await expect(
      makeServices().disputes.getPartyDispute({
        ...actorFor(outsider),
        disputeId: opened.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      makeServices().disputes.listPartyDisputes({
        ...actorFor(outsider),
        activityId: "market.buy",
        activityRef: order.orderId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(openOrderDispute(order.orderId, outsider)).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    await expect(openOrderDispute(order.orderId, seller)).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })

    const unfunded = await seedOrder()
    await db.query("update market.orders set status = 'PAID' where id = $1", [unfunded.orderId])
    await expect(openOrderDispute(unfunded.orderId, buyer)).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
      statusCode: 409,
    })

    // Assigned rider can open an errand dispute; requester can read it.
    const errandId = await seedErrand()
    await fundErrand(errandId)
    const errandDispute = await makeServices().disputes.openDispute({
      ...actorFor(rider),
      activityId: "errands.request",
      activityRef: errandId,
      reason: "Requester address was unsafe to approach",
    })
    expect(errandDispute).toMatchObject({
      activityId: "errands.request",
      activityRef: errandId,
      openedByAccountId: rider.accountId,
      respondentAccountId: buyer.accountId,
      status: "OPENED",
    })
    const errandRow = await db.query<{ status: string }>(
      "select status from errands.errand_requests where id = $1",
      [errandId],
    )
    expect(errandRow.rows[0]?.status).toBe("DISPUTED")
    expect(await escrowStateFor("errands.request", errandId)).toBe("disputed")
    const requesterRead = await makeServices().disputes.getPartyDispute({
      ...actorFor(buyer),
      disputeId: errandDispute.id,
    })
    expect(requesterRead.id).toBe(errandDispute.id)
  })

  it("keeps dispute evidence private, scanned by the worker, signed-read and audited", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    const dispute = await openOrderDispute(order.orderId, buyer)

    const uploaded = await makeServices().disputes.beginEvidenceUpload({
      ...actorFor(buyer),
      disputeId: dispute.id,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
    })
    expect(uploaded.scanState).toBe("PENDING")
    expect(uploaded.evidenceId).toMatch(/^[0-9a-f-]{36}$/i)
    expect(uploaded.uploadUrl).toContain("storage.example.test")

    const link = await db.query<{
      storage_key: string
      retention_class: string
      source: string
      status: string
    }>(
      `select storage_key, retention_class, source, status
         from admin.case_evidence where id = $1`,
      [uploaded.evidenceId],
    )
    expect(link.rows[0]).toMatchObject({
      retention_class: "retain_and_hold",
      source: "dispute_evidence",
      status: "active",
    })
    expect(link.rows[0]?.storage_key).toContain(`commerce/disputes/${dispute.id}/`)
    const caseEvidence = await db.query<{
      id: string
      file_name: string
      classification: string
    }>(
      `select id, file_name, classification
         from admin.list_case_evidence($1::uuid, $2::uuid)`,
      [requesterAdmin.userId, dispute.caseId],
    )
    expect(caseEvidence.rows).toEqual([
      expect.objectContaining({
        id: uploaded.evidenceId,
        classification: "sensitive",
      }),
    ])

    await expect(
      makeServices().disputes.beginEvidenceUpload({
        ...actorFor(outsider),
        disputeId: dispute.id,
        contentType: "image/jpeg",
        sizeBytes: 2048,
        sha256: "b".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      makeServices().disputes.listEvidence({
        ...actorFor(outsider),
        disputeId: dispute.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const sellerMetadata = await makeServices().disputes.listEvidence({
      ...actorFor(seller),
      disputeId: dispute.id,
    })
    expect(sellerMetadata).toEqual([
      expect.objectContaining({
        evidenceId: uploaded.evidenceId,
        contentType: "image/jpeg",
        sizeBytes: 2048,
        scanState: "PENDING",
      }),
    ])
    expect(JSON.stringify(sellerMetadata)).not.toMatch(
      /commerce\/disputes|storage\.example|https?:/,
    )
    await expect(
      makeServices().disputes.signedEvidenceRead({
        ...actorFor(buyer),
        disputeId: dispute.id,
        evidenceId: uploaded.evidenceId,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const claimed = await workerQuery<{
      id: string
      object_key: string
      attempts: number
    }>(
      "select id, object_key, attempts from admin.claim_dispute_evidence_for_scan('worker-a', 10, 60000)",
    )
    const claim = claimed.find((row) => row.id === uploaded.evidenceId)
    expect(claim).toBeDefined()
    expect(claim?.object_key).toBe(link.rows[0]?.storage_key)
    await workerQuery("select admin.record_dispute_evidence_scan($1::uuid, $2, $3, $4)", [
      uploaded.evidenceId,
      "worker-a",
      "CLEAN",
      "stream: OK",
    ])

    const clean = await makeServices().disputes.listEvidence({
      ...actorFor(buyer),
      disputeId: dispute.id,
    })
    expect(clean[0]?.scanState).toBe("CLEAN")
    const read = await makeServices().disputes.signedEvidenceRead({
      ...actorFor(seller),
      disputeId: dispute.id,
      evidenceId: uploaded.evidenceId,
    })
    expect(read.url).toContain("storage.example.test/read/")
    expect(await countAudits("commerce.dispute_evidence_upload_granted", uploaded.evidenceId)).toBe(
      1,
    )
    expect(await countAudits("commerce.dispute_evidence_read_granted", uploaded.evidenceId)).toBe(1)
    const readAudit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'commerce.dispute_evidence_read_granted' and target_id = $1`,
      [uploaded.evidenceId],
    )
    expect(JSON.stringify(readAudit.rows[0]?.after_summary)).not.toMatch(
      /commerce\/disputes|storage\.example|https?:/,
    )
    await expect(
      makeServices().disputes.signedEvidenceRead({
        ...actorFor(outsider),
        disputeId: dispute.id,
        evidenceId: uploaded.evidenceId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    await expect(
      db.query("delete from admin.dispute_evidence where evidence_id = $1", [uploaded.evidenceId]),
    ).rejects.toThrow(/dispute_evidence_retained/)
  })

  it("enforces procedural statuses and dual-control request/self-decision rules", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    const dispute = await openOrderDispute(order.orderId, buyer)
    const service = makeServices().disputes

    await expect(
      service.changeStatus({
        ...actorFor(noPermAdmin, "control"),
        disputeId: dispute.id,
        status: "UNDER_REVIEW",
        reason: "Triage the dispute formally",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    const moved = await service.changeStatus({
      ...actorFor(requesterAdmin, "control"),
      disputeId: dispute.id,
      status: "UNDER_REVIEW",
      reason: "Triage the dispute formally",
    })
    expect(moved.status).toBe("UNDER_REVIEW")
    const same = await service.changeStatus({
      ...actorFor(requesterAdmin, "control"),
      disputeId: dispute.id,
      status: "UNDER_REVIEW",
      reason: "Idempotent procedural refresh",
    })
    expect(same.status).toBe("UNDER_REVIEW")
    await expect(
      service.changeStatus({
        ...actorFor(requesterAdmin, "control"),
        disputeId: dispute.id,
        status: "OPENED",
        reason: "Not a valid reverse transition",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const list = await service.listControlDisputes({
      ...actorFor(requesterAdmin, "control"),
      activityId: "market.buy",
      activityRef: order.orderId,
    })
    expect(list.map((row) => row.id)).toEqual([dispute.id])
    await expect(
      service.getControlDispute({
        ...actorFor(noPermAdmin, "control"),
        disputeId: dispute.id,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    await expect(
      service.requestOutcome({
        ...actorFor(buyer),
        disputeId: dispute.id,
        outcome: "FULL_RELEASE",
        reason: "Party attempting direct refund authority",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      service.requestOutcome({
        ...actorFor(noPermAdmin, "control"),
        disputeId: dispute.id,
        outcome: "FULL_RELEASE",
        reason: "Unauthorised control operator",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const request = await service.requestOutcome({
      ...actorFor(requesterAdmin, "control"),
      disputeId: dispute.id,
      outcome: "FULL_RELEASE",
      reason: "Verified evidence supports full release",
    })
    expect(request).toMatchObject({ status: "pending", targetType: "commerce_dispute" })
    const storedRequest = await db.query<{
      action_type: string
      target_type: string
      target_id: string
      amount: string
      payload: Record<string, unknown>
    }>(
      `select action_type, target_type, target_id, amount::text as amount, payload
         from admin.approval_requests where id = $1`,
      [request.id],
    )
    expect(storedRequest.rows[0]).toMatchObject({
      action_type: "commerce.dispute_outcome",
      target_type: "commerce_dispute",
      target_id: dispute.id,
      amount: "25700.0000",
    })
    expect(storedRequest.rows[0]?.payload).toMatchObject({
      outcome: "FULL_RELEASE",
      releaseAmount: 25700,
      refundAmount: 0,
    })
    const approvalStep = await db.query<{ required_permission: string; status: string }>(
      `select required_permission, status from admin.approval_steps
        where request_id = $1`,
      [request.id],
    )
    expect(approvalStep.rows[0]).toEqual({
      required_permission: "admin.approval.decide",
      status: "pending",
    })
    await expect(
      service.requestOutcome({
        ...actorFor(requesterAdmin, "control"),
        disputeId: dispute.id,
        outcome: "FULL_REFUND",
        reason: "Second pending request attempt",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      service.decideOutcome({
        ...actorFor(requesterAdmin, "control"),
        disputeId: dispute.id,
        requestId: request.id,
        decision: "approve",
        reason: "Requester trying to self-decide",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const rejected = await service.decideOutcome({
      ...actorFor(approverAdmin, "control"),
      disputeId: dispute.id,
      requestId: request.id,
      decision: "reject",
      reason: "Evidence is not yet sufficient",
    })
    expect(rejected).toMatchObject({
      requestId: request.id,
      requestStatus: "rejected",
      decision: "reject",
    })
    expect(rejected.dispute).toMatchObject({ outcome: null, resolvedAt: null })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("disputed")
    expect((await settlementFor("market.buy", order.orderId)).status).toBe("funded")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(0)
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(0)
    expect(await countAudits("commerce.dispute_outcome_rejected", dispute.id)).toBe(1)
    const rejection = await db.query<{ decision: string; reason: string }>(
      `select decision, reason from admin.approval_decisions where request_id = $1`,
      [request.id],
    )
    expect(rejection.rows[0]).toEqual({
      decision: "reject",
      reason: "Evidence is not yet sufficient",
    })
    const caseEvents = await db.query<{ event_type: string }>(
      `select event_type from admin.list_case_events($1::uuid, $2::uuid)`,
      [requesterAdmin.userId, dispute.caseId],
    )
    expect(caseEvents.rows.map((row) => row.event_type)).toEqual(
      expect.arrayContaining([
        "created",
        "dispute_opened",
        "decision_requested",
        "decision_rejected",
      ]),
    )
  })

  it("executes an approved full release atomically once and updates order/escrow/settlement", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    const dispute = await openOrderDispute(order.orderId, buyer)
    const service = makeServices().disputes
    const sellerBefore = await walletAvailable(seller.accountId)
    const riderBefore = await walletAvailable(rider.accountId)
    const request = await service.requestOutcome({
      ...actorFor(requesterAdmin, "control"),
      disputeId: dispute.id,
      outcome: "FULL_RELEASE",
      reason: "Verified delivery supports full release",
    })
    const decision = await service.decideOutcome({
      ...actorFor(approverAdmin, "control"),
      disputeId: dispute.id,
      requestId: request.id,
      decision: "approve",
      reason: "Second operator approves full release",
    })
    expect(decision).toMatchObject({
      requestStatus: "approved",
      decision: "approve",
      dispute: {
        outcome: "FULL_RELEASE",
        releaseAmount: "25700.0000",
        refundAmount: "0.0000",
      },
    })
    expect(decision.dispute.resolvedAt).not.toBeNull()
    const orderRow = await db.query<{ status: string; completed_at: string | null }>(
      "select status, completed_at::text as completed_at from market.orders where id = $1",
      [order.orderId],
    )
    expect(orderRow.rows[0]?.status).toBe("COMPLETED")
    expect(orderRow.rows[0]?.completed_at).not.toBeNull()
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({
      status: "released",
      release_trigger: "DUAL_CONTROL_OUTCOME",
      seller_payout: "23750.0000",
      rider_payout: "560.0000",
      platform_fee: "1390.0000",
    })
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("released")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(1)
    expect(await walletAvailable(seller.accountId)).toBe(addMoney(sellerBefore, "23750.0000"))
    expect(await walletAvailable(rider.accountId)).toBe(addMoney(riderBefore, "560.0000"))
    const earnings = new FinanceEarningsService(
      makeServices().database,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    )
    const sellerEarnings = await earnings.listSellerEarnings({
      accountId: seller.accountId,
      userId: seller.userId,
    })
    expect(sellerEarnings.entries[0]).toMatchObject({
      orderId: order.orderId,
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      sellerPayout: "23750.0000",
    })
    const riderEarnings = await earnings.listRiderEarnings({
      accountId: rider.accountId,
      userId: rider.userId,
    })
    expect(riderEarnings.entries[0]).toMatchObject({
      activityRef: order.orderId,
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      riderPayout: "560.0000",
    })
    expect(await countAudits("commerce.dispute_resolved", dispute.id)).toBe(1)
    expect(
      (
        await db.query<{ status: string; outcome: string }>(
          "select status, outcome from admin.cases where id = $1",
          [dispute.caseId],
        )
      ).rows[0],
    ).toMatchObject({ status: "DECIDED", outcome: "FULL_RELEASE" })
    const releasedEvent = await outboxFor(order.orderId, "escrow.split_released")
    expect(releasedEvent[0]?.payload).toMatchObject({
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
      approvalRequestId: request.id,
    })
    const updatedEvent = await outboxFor(dispute.id, "dispute.updated")
    expect(updatedEvent.at(-1)?.payload).toMatchObject({
      decision: "approve",
      outcome: "FULL_RELEASE",
      requestId: request.id,
    })
    const caseEvents = await db.query<{ event_type: string }>(
      `select event_type from admin.list_case_events($1::uuid, $2::uuid)`,
      [requesterAdmin.userId, dispute.caseId],
    )
    expect(caseEvents.rows.map((row) => row.event_type)).toEqual(
      expect.arrayContaining([
        "created",
        "dispute_opened",
        "decision_requested",
        "decision_recorded",
      ]),
    )
    await expect(
      service.decideOutcome({
        ...actorFor(approverAdmin, "control"),
        disputeId: dispute.id,
        requestId: request.id,
        decision: "approve",
        reason: "Duplicate approval must not post again",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    await expect(
      service.requestOutcome({
        ...actorFor(requesterAdmin, "control"),
        disputeId: dispute.id,
        outcome: "FULL_REFUND",
        reason: "Resolved dispute cannot request again",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(1)
    expect(
      (
        await db.query<{ open: boolean }>(
          "select admin.activity_has_open_dispute($1, $2) as open",
          ["market.buy", order.orderId],
        )
      ).rows[0]?.open,
    ).toBe(false)
    await expectLedgerBalanced()
  })

  it("executes an approved full refund on an errand and a partial split on an order", async () => {
    const service = makeServices().disputes

    // Errand full refund through requester-opened dispute.
    const errandId = await seedErrand()
    await fundErrand(errandId)
    const errandDispute = await makeServices().disputes.openDispute({
      ...actorFor(buyer),
      activityId: "errands.request",
      activityRef: errandId,
      reason: "Rider did not complete the errand as agreed",
    })
    const buyerBeforeRefund = await walletAvailable(buyer.accountId)
    const sellerBeforeRefund = await walletAvailable(seller.accountId)
    const riderBeforeRefund = await walletAvailable(rider.accountId)
    const refundRequest = await service.requestOutcome({
      ...actorFor(requesterAdmin, "control"),
      disputeId: errandDispute.id,
      outcome: "FULL_REFUND",
      reason: "Full refund approved after evidence review",
    })
    const refunded = await service.decideOutcome({
      ...actorFor(approverAdmin, "control"),
      disputeId: errandDispute.id,
      requestId: refundRequest.id,
      decision: "approve",
      reason: "Second operator approves full refund",
    })
    expect(refunded.dispute).toMatchObject({
      outcome: "FULL_REFUND",
      releaseAmount: "0.0000",
      refundAmount: "700.0000",
    })
    const errandRow = await db.query<{ status: string; refund_route: string }>(
      "select status, refund_route from errands.errand_requests where id = $1",
      [errandId],
    )
    expect(errandRow.rows[0]).toMatchObject({ status: "REFUNDED", refund_route: "FULL_REFUND" })
    expect(await escrowStateFor("errands.request", errandId)).toBe("refunded")
    expect((await settlementFor("errands.request", errandId)).status).toBe("refunded")
    expect(await countEntries(`ERR-REF-${errandId}`)).toBe(1)
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(buyerBeforeRefund, "700.0000"))
    expect(await walletAvailable(seller.accountId)).toBe(sellerBeforeRefund)
    expect(await walletAvailable(rider.accountId)).toBe(riderBeforeRefund)
    const errandRefund = await db.query<{
      source: string
      outcome: string
      buyer_refund: string
      approval_request_id: string
    }>(
      `select source, outcome, buyer_refund::text as buyer_refund, approval_request_id
         from finance.split_refunds
        where activity_id = 'errands.request' and activity_ref = $1`,
      [errandId],
    )
    expect(errandRefund.rows[0]).toMatchObject({
      source: "DUAL_CONTROL",
      outcome: "FULL_REFUND",
      buyer_refund: "700.0000",
      approval_request_id: refundRequest.id,
    })

    // Order partial split/refund.
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    const orderDispute = await openOrderDispute(order.orderId, buyer)
    const buyerBeforePartial = await walletAvailable(buyer.accountId)
    const sellerBeforePartial = await walletAvailable(seller.accountId)
    const riderBeforePartial = await walletAvailable(rider.accountId)
    const partialRequest = await service.requestOutcome({
      ...actorFor(requesterAdmin, "control"),
      disputeId: orderDispute.id,
      outcome: "PARTIAL_REFUND",
      buyerRefund: "5700.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
      reason: "Partial compensation while keeping the delivered items",
    })
    await expect(
      service.requestOutcome({
        ...actorFor(requesterAdmin, "control"),
        disputeId: orderDispute.id,
        outcome: "PARTIAL_REFUND",
        buyerRefund: "5700.0000",
        sellerPayout: "15001.0000",
        riderPayout: "4000.0000",
        platformFee: "1000.0000",
        reason: "Unconserved partial split must be refused",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    const database = makeServices().database
    const earnings = new FinanceEarningsService(
      database,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    )
    const analytics = new MarketAnalyticsService(database, earnings)
    const performance = new LogisticsRiderPerformanceService(
      database,
      earnings,
      new MarketRatingsService(database),
      new ErrandsRatingsService(database),
    )
    const analyticsNow = Date.now()
    const analyticsPeriod = {
      from: new Date(analyticsNow - 12 * 60 * 60 * 1000).toISOString(),
      to: new Date(analyticsNow + 60 * 60 * 1000).toISOString(),
    }
    const merchantBefore = await analytics.getMerchantSalesAnalytics({
      ...actorFor(seller),
      ...analyticsPeriod,
    })
    const riderBefore = await performance.getRiderPerformance({
      ...actorFor(rider),
      ...analyticsPeriod,
    })
    const sellerEarningsBefore = await earnings.listSellerEarnings({ ...actorFor(seller) })
    const riderEarningsBefore = await earnings.listRiderEarnings({ ...actorFor(rider) })
    const partial = await service.decideOutcome({
      ...actorFor(approverAdmin, "control"),
      disputeId: orderDispute.id,
      requestId: partialRequest.id,
      decision: "approve",
      reason: "Second operator approves the partial split",
    })
    expect(partial.dispute).toMatchObject({
      outcome: "PARTIAL_REFUND",
      releaseAmount: "20000.0000",
      refundAmount: "5700.0000",
    })
    expect((await settlementFor("market.buy", order.orderId)).status).toBe("partially_refunded")
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("released")
    const orderRow = await db.query<{ status: string }>(
      "select status from market.orders where id = $1",
      [order.orderId],
    )
    expect(orderRow.rows[0]?.status).toBe("COMPLETED")
    expect(await walletAvailable(buyer.accountId)).toBe(addMoney(buyerBeforePartial, "5700.0000"))
    expect(await walletAvailable(seller.accountId)).toBe(
      addMoney(sellerBeforePartial, "15000.0000"),
    )
    expect(await walletAvailable(rider.accountId)).toBe(addMoney(riderBeforePartial, "4000.0000"))
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    const heldRefund = await db.query<{
      source: string
      split_state: string
      outcome: string
      seller_payout: string
      rider_payout: string
      platform_fee: string
      release_entry_id: string
    }>(
      `select source, split_state, outcome, seller_payout::text as seller_payout,
              rider_payout::text as rider_payout, platform_fee::text as platform_fee,
              release_entry_id
         from finance.split_refunds
        where activity_id = 'market.buy' and activity_ref = $1`,
      [order.orderId],
    )
    expect(heldRefund.rows[0]).toMatchObject({
      source: "DUAL_CONTROL",
      split_state: "held",
      outcome: "PARTIAL_REFUND",
      seller_payout: "15000.0000",
      rider_payout: "4000.0000",
      platform_fee: "1000.0000",
    })
    const releaseEntryId = heldRefund.rows[0]!.release_entry_id
    expect(await settlementFor("market.buy", order.orderId)).toMatchObject({
      status: "partially_refunded",
      release_trigger: "DUAL_CONTROL_OUTCOME",
      release_entry_id: releaseEntryId,
    })

    // G4-003: partial-refund payouts appear in seller/rider earnings and
    // analytics on the realized net-of-refund basis, reconciled to the release
    // entry's wallet postings.
    const releaseLegs = await db.query<{ owner_id: string; amount: string }>(
      `select la.owner_id::text as owner_id, sum(p.amount)::text as amount
         from finance.postings p
         join finance.ledger_accounts la on la.id = p.ledger_account_id
        where p.entry_id = $1
          and p.direction = 'debit'
          and la.kind = 'user_wallet'
          and la.owner_type = 'account'
        group by la.owner_id`,
      [releaseEntryId],
    )
    expect(Object.fromEntries(releaseLegs.rows.map((row) => [row.owner_id, row.amount]))).toEqual({
      [seller.accountId]: "15000.0000",
      [rider.accountId]: "4000.0000",
    })

    const sellerOrderEarnings = await earnings.getSellerOrderEarnings({
      ...actorFor(seller),
      orderId: order.orderId,
    })
    expect(sellerOrderEarnings).toMatchObject({
      settlementId: (await settlementFor("market.buy", order.orderId)).id,
      orderId: order.orderId,
      ledgerEntryId: releaseEntryId,
      currency: "NGN",
      itemSubtotal: "15000.0000",
      sellerCommissionBps: null,
      sellerCommission: "0.0000",
      sellerPayout: "15000.0000",
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
    })
    const riderOrderEarnings = await earnings.getRiderActivityEarnings({
      ...actorFor(rider),
      activityRef: order.orderId,
    })
    expect(riderOrderEarnings).toMatchObject({
      settlementId: sellerOrderEarnings.settlementId,
      activityId: "market.buy",
      activityRef: order.orderId,
      ledgerEntryId: releaseEntryId,
      currency: "NGN",
      deliveryFee: "5000.0000",
      riderShareBps: null,
      riderPayout: "4000.0000",
      platformDeliveryMargin: "1000.0000",
      releaseTrigger: "DUAL_CONTROL_OUTCOME",
    })
    const sellerList = await earnings.listSellerEarnings({ ...actorFor(seller) })
    expect(sellerList.entries).toHaveLength(sellerEarningsBefore.entries.length + 1)
    expect(
      sellerList.entries.find((entry) => entry.settlementId === sellerOrderEarnings.settlementId),
    ).toEqual(sellerOrderEarnings)
    expect(sellerList.summary.gross).toBe(
      addMoney(sellerEarningsBefore.summary.gross, "15000.0000"),
    )
    expect(sellerList.summary.fee).toBe(sellerEarningsBefore.summary.fee)
    expect(sellerList.summary.net).toBe(addMoney(sellerEarningsBefore.summary.net, "15000.0000"))
    const riderList = await earnings.listRiderEarnings({ ...actorFor(rider) })
    expect(riderList.entries).toHaveLength(riderEarningsBefore.entries.length + 1)
    expect(
      riderList.entries.find((entry) => entry.settlementId === riderOrderEarnings.settlementId),
    ).toEqual(riderOrderEarnings)
    expect(riderList.summary.gross).toBe(addMoney(riderEarningsBefore.summary.gross, "5000.0000"))
    expect(riderList.summary.fee).toBe(addMoney(riderEarningsBefore.summary.fee, "1000.0000"))
    expect(riderList.summary.net).toBe(addMoney(riderEarningsBefore.summary.net, "4000.0000"))

    const merchantAfter = await analytics.getMerchantSalesAnalytics({
      ...actorFor(seller),
      ...analyticsPeriod,
    })
    // Merchant analytics uses the same realized net-of-refund basis as the
    // seller earnings summary: partial gross = payout + commission (commission
    // is zero), fees = recorded commission (zero), net = payout.
    expect(merchantAfter.grossSales).toBe(addMoney(merchantBefore.grossSales, "15000.0000"))
    expect(merchantAfter.sellerFees).toBe(merchantBefore.sellerFees)
    expect(merchantAfter.netPayout).toBe(addMoney(merchantBefore.netPayout, "15000.0000"))
    // Best-seller gross remains the original immutable order-item snapshot
    // (25,000.00) for the reportable order, so it exceeds realized gross here.
    const bestBefore = merchantBefore.bestSellers.find((item) => item.productId === productId)
    const bestAfter = merchantAfter.bestSellers.find((item) => item.productId === productId)
    expect(bestAfter?.unitsSold).toBe((bestBefore?.unitsSold ?? 0) + 1)
    expect(bestAfter?.grossSales).toBe(addMoney(bestBefore?.grossSales ?? "0.0000", "25000.0000"))

    const riderAfter = await performance.getRiderPerformance({
      ...actorFor(rider),
      ...analyticsPeriod,
    })
    expect(riderAfter.totalEarnings).toBe(addMoney(riderBefore.totalEarnings, "4000.0000"))
    expect(riderAfter.completedDeliveries).toBe(riderBefore.completedDeliveries)

    // A schema-permitted partial row with a NULL trigger must still fail closed
    // (NULL cannot bypass the analytics validity predicate).
    const partialSettlementId = sellerOrderEarnings.settlementId
    await db.query("set session_replication_role = 'replica'")
    try {
      await db.query(
        `update finance.split_settlements
            set release_trigger = null
          where id = $1`,
        [partialSettlementId],
      )
    } finally {
      await db.query("set session_replication_role = 'origin'")
    }
    try {
      await expect(earnings.listSellerEarnings({ ...actorFor(seller) })).rejects.toMatchObject({
        code: "INTERNAL_ERROR",
        statusCode: 500,
      })
      await expect(
        analytics.getMerchantSalesAnalytics({ ...actorFor(seller), ...analyticsPeriod }),
      ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
      await expect(
        performance.getRiderPerformance({ ...actorFor(rider), ...analyticsPeriod }),
      ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
    } finally {
      await db.query("set session_replication_role = 'replica'")
      try {
        await db.query(
          `update finance.split_settlements
              set release_trigger = 'DUAL_CONTROL_OUTCOME'
            where id = $1`,
          [partialSettlementId],
        )
      } finally {
        await db.query("set session_replication_role = 'origin'")
      }
    }
    await expectLedgerBalanced()
  })

  it("fails closed when a released settlement carries a refund record", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    const dispute = await openOrderDispute(order.orderId, buyer)
    const service = makeServices().disputes
    const request = await service.requestOutcome({
      ...actorFor(requesterAdmin, "control"),
      disputeId: dispute.id,
      outcome: "FULL_RELEASE",
      reason: "Release approved before malformed refund test",
    })
    await service.decideOutcome({
      ...actorFor(approverAdmin, "control"),
      disputeId: dispute.id,
      requestId: request.id,
      decision: "approve",
      reason: "Second operator approves release",
    })
    const settlement = await db.query<{
      id: string
      status: string
      funding_entry_id: string
    }>(
      `select id, status, funding_entry_id
         from finance.split_settlements
        where activity_id = 'market.buy' and activity_ref = $1`,
      [order.orderId],
    )
    expect(settlement.rows[0]?.status).toBe("released")
    const settlementId = settlement.rows[0]!.id

    const database = makeServices().database
    const earnings = new FinanceEarningsService(
      database,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    )
    const analytics = new MarketAnalyticsService(database, earnings)
    const performance = new LogisticsRiderPerformanceService(
      database,
      earnings,
      new MarketRatingsService(database),
      new ErrandsRatingsService(database),
    )
    const now = Date.now()
    const period = {
      from: new Date(now - 12 * 60 * 60 * 1000).toISOString(),
      to: new Date(now + 60 * 60 * 1000).toISOString(),
    }

    await db.query(
      `insert into finance.split_refunds
         (settlement_id, activity_id, activity_ref, currency, source, split_state, outcome,
          buyer_refund, seller_payout, rider_payout, platform_fee,
          seller_reversal, rider_reversal, platform_reversal,
          refund_entry_id, release_entry_id, reversal_entry_id,
          approval_request_id, reason, created_by_user_id)
       values ($1, 'market.buy', $2, 'NGN', 'DUAL_CONTROL', 'held', 'FULL_REFUND',
               1.0000, 0, 0, 0, 0, 0, 0, $3, null, null, $4,
               'Injected malformed refund record for analytics guard', $5)`,
      [
        settlementId,
        order.orderId,
        settlement.rows[0]!.funding_entry_id,
        request.id,
        requesterAdmin.userId,
      ],
    )
    try {
      await expect(earnings.listSellerEarnings({ ...actorFor(seller) })).rejects.toMatchObject({
        code: "INTERNAL_ERROR",
        statusCode: 500,
      })
      await expect(earnings.listRiderEarnings({ ...actorFor(rider) })).rejects.toMatchObject({
        code: "INTERNAL_ERROR",
        statusCode: 500,
      })
      await expect(
        analytics.getMerchantSalesAnalytics({ ...actorFor(seller), ...period }),
      ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
      await expect(
        performance.getRiderPerformance({ ...actorFor(rider), ...period }),
      ).rejects.toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 })
    } finally {
      await db.query("set session_replication_role = 'replica'")
      try {
        await db.query("delete from finance.split_refunds where settlement_id = $1", [settlementId])
      } finally {
        await db.query("set session_replication_role = 'origin'")
      }
    }
    await expect(
      analytics.getMerchantSalesAnalytics({ ...actorFor(seller), ...period }),
    ).resolves.toMatchObject({ currency: "NGN" })
    await expect(
      performance.getRiderPerformance({ ...actorFor(rider), ...period }),
    ).resolves.toMatchObject({ currency: "NGN" })
    await expectLedgerBalanced()
  })

  it("rolls back the approval and all state on outcome execution failure, then succeeds on retry", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    const dispute = await openOrderDispute(order.orderId, buyer)
    const service = makeServices().disputes
    const request = await service.requestOutcome({
      ...actorFor(requesterAdmin, "control"),
      disputeId: dispute.id,
      outcome: "FULL_RELEASE",
      reason: "Release approved subject to payee eligibility",
    })

    await db.query("update identity.accounts set kyc_tier = 'tier_0' where id = $1", [
      rider.accountId,
    ])
    await expect(
      service.decideOutcome({
        ...actorFor(approverAdmin, "control"),
        disputeId: dispute.id,
        requestId: request.id,
        decision: "approve",
        reason: "Attempted approval with ineligible rider",
      }),
    ).rejects.toMatchObject({ code: "PAYEE_NOT_ELIGIBLE", statusCode: 409 })

    const approval = await db.query<{ status: string }>(
      "select status from admin.approval_requests where id = $1",
      [request.id],
    )
    expect(approval.rows[0]?.status).toBe("pending")
    const disputeRow = await db.query<{ outcome: string | null; resolved_at: string | null }>(
      "select outcome, resolved_at::text as resolved_at from admin.disputes where id = $1",
      [dispute.id],
    )
    expect(disputeRow.rows[0]).toMatchObject({ outcome: null, resolved_at: null })
    expect((await settlementFor("market.buy", order.orderId)).status).toBe("funded")
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("disputed")
    const orderRow = await db.query<{ status: string }>(
      "select status from market.orders where id = $1",
      [order.orderId],
    )
    expect(orderRow.rows[0]?.status).toBe("DISPUTED")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(0)
    expect(await countAudits("commerce.dispute_resolved", dispute.id)).toBe(0)

    await db.query("update identity.accounts set kyc_tier = 'tier_1' where id = $1", [
      rider.accountId,
    ])
    const retried = await service.decideOutcome({
      ...actorFor(approverAdmin, "control"),
      disputeId: dispute.id,
      requestId: request.id,
      decision: "approve",
      reason: "Retry after rider eligibility is restored",
    })
    expect(retried.requestStatus).toBe("approved")
    expect(retried.dispute.outcome).toBe("FULL_RELEASE")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(1)
  })

  it("allows only one concurrent outcome decision and posts once", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    const dispute = await openOrderDispute(order.orderId, buyer)
    const service = makeServices().disputes
    const request = await service.requestOutcome({
      ...actorFor(requesterAdmin, "control"),
      disputeId: dispute.id,
      outcome: "FULL_REFUND",
      reason: "Concurrent decision safety check",
    })
    const results = await Promise.allSettled([
      service.decideOutcome({
        ...actorFor(approverAdmin, "control"),
        disputeId: dispute.id,
        requestId: request.id,
        decision: "approve",
        reason: "Concurrent approver one",
      }),
      service.decideOutcome({
        ...actorFor(approverAdmin, "control"),
        disputeId: dispute.id,
        requestId: request.id,
        decision: "reject",
        reason: "Concurrent approver two",
      }),
    ])
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1)
    expect(await countEntries(`ORD-REF-${order.orderId}`)).toBe(1)
    expect(await escrowStateFor("market.buy", order.orderId)).toBe("refunded")
  })

  it("keeps an open dispute blocking the 48-hour auto-release claim", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId)
    await transitionOrderToDelivered(order.orderId)
    await db.query(
      "update market.orders set delivered_at = now() - interval '49 hours' where id = $1",
      [order.orderId],
    )
    const caseRow = await db.query<{ id: string }>(
      `insert into admin.cases (reference, case_type, title)
       values ($1, 'dispute', 'Auto-release dispute block probe')
       returning id`,
      [nextKey("DISPUTE-CASE")],
    )
    await db.query(
      `insert into admin.disputes
         (reference, case_id, activity_id, activity_ref, opened_by_account_id,
          respondent_account_id, currency, claimed_amount, opened_by_user_id)
       values ($1, $2, 'market.buy', $3, $4, $5, 'NGN', 25700.0000, $6)`,
      [
        nextKey("DISPUTE"),
        caseRow.rows[0]!.id,
        order.orderId,
        buyer.accountId,
        seller.accountId,
        buyer.userId,
      ],
    )
    const claimed = await workerQuery<{ activity_ref: string }>(
      "select activity_ref from finance.claim_due_auto_releases('worker-dispute-block', 10, 60000)",
    )
    expect(claimed.map((row) => row.activity_ref)).not.toContain(order.orderId)
    expect((await settlementFor("market.buy", order.orderId)).status).toBe("funded")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(0)
  })
})
