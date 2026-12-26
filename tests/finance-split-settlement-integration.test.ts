import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  EscrowService,
  LedgerService,
  SplitSettlementService,
  WalletService,
  listSplitSettlementReconciliation,
} from "../server/src/modules/finance"
import type { GeoService } from "../server/src/modules/platform"
import { ErrandsService, type ErrandStatus } from "../server/src/modules/errands"
import {
  MarketOrdersService,
  recordOrderDeliveryCompleted,
  type MarketCheckoutService,
} from "../server/src/modules/market"

/**
 * Multi-party escrow funding and split settlement integration (EP-04-030)
 * against PostgreSQL 17 with every migration applied. Skipped when no test
 * database is configured, the same gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_split_settlement_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-split-integration",
  correlationId: "corr-split-integration",
}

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
let adminAccount: Account
let storeId: string
let productId: string
let depositSequence = 0
let buyerDepositTotal = 500_000_0000n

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

function splitService(database: DatabaseService): SplitSettlementService {
  return new SplitSettlementService(
    database,
    new LedgerService(database),
    new EscrowService(database),
    new WalletService(database),
  )
}

function ordersService() {
  const database = adapterFor("hivorr_api")
  return new MarketOrdersService(
    database,
    {} as unknown as MarketCheckoutService,
    splitService(database),
  )
}

function errandsService() {
  const database = adapterFor("hivorr_api")
  return new ErrandsService(database, {} as unknown as GeoService, splitService(database))
}

function actorFor(account: Account) {
  return { accountId: account.accountId, userId: account.userId, context }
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
    [`Split ${label}`, options.kycTier ?? "tier_1", options.status ?? "active"],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email)
     values ($1, $2)
     returning id`,
    [accountId, `split-${label}-${RUN}@example.test`],
  )
  const userId = user.rows[0]!.id
  await db.query(
    "insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')",
    [userId, accountId],
  )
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
  if (options.activities?.includes("market.buy")) {
    await db.query("insert into profile.profiles (account_id, display_name) values ($1, $2)", [
      accountId,
      `Split ${label}`,
    ])
  }
  return { accountId, userId }
}

async function seedPayoutAccount(account: Account, label: string): Promise<void> {
  const fingerprint = createHash("sha256")
    .update(`split-payout-${label}-${account.accountId}-${RUN}`)
    .digest("hex")
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', $2, $2,
             decode(repeat('cd', 32), 'hex'), 'test-key', '4321', $3,
             'verified', now())`,
    [account.accountId, `Split ${label}`, fingerprint],
  )
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  depositSequence += 1
  const reference = `SPLIT-DEP-${RUN}-${depositSequence}`.slice(0, 64)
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
      [reference, `split-seed-${RUN}-${depositSequence}`],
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

async function seedOrder(status: "PENDING_PAYMENT" | "PAID" | "DELIVERED" = "PENDING_PAYMENT") {
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address, delivery_distance_km, delivery_weight_kg,
          pickup_area, quoted_rider_payout)
       values ($1, $2, 25000.0000, 700.0000, 25700.0000, 'NGN', $3::jsonb,
               5.000, 1.500, 'Split Store', 560.0000)
       returning id`,
      [buyer.accountId, storeId, JSON.stringify(deliveryAddress)],
    )
    const orderId = inserted.rows[0]!.id
    await db.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [orderId, productId],
    )
    await db.query("commit")
    if (status === "PAID" || status === "DELIVERED") {
      await transitionOrder(orderId, "PAID")
    }
    if (status === "DELIVERED") {
      await transitionOrderToDelivered(orderId)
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
  options: { readonly assignedRider?: Account | null; readonly delivered?: boolean } = {},
): Promise<string> {
  await db.query("begin")
  let errandId: string
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, 'Split settlement errand', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
       returning id`,
      [requester.accountId],
    )
    errandId = inserted.rows[0]!.id
    await db.query(
      `insert into errands.errand_request_details
         (errand_id, requester_account_id, description, pickup_address, dropoff_address)
       values ($1, $2, 'Synthetic split settlement errand', $3::jsonb, $4::jsonb)`,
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
  await db.query(
    `update errands.errand_requests
        set status = 'SUBMITTED', distance_km = 5.000,
            quoted_fee_amount = 700.0000, quoted_rider_payout = 560.0000
      where id = $1`,
    [errandId],
  )
  if (options.assignedRider) {
    await transitionErrand(errandId, "ASSIGNED", options.assignedRider.accountId)
    await transitionErrand(errandId, "IN_PROGRESS")
    if (options.delivered) {
      await transitionErrand(errandId, "DELIVERED")
    }
  }
  return errandId
}

async function transitionErrand(
  errandId: string,
  status: ErrandStatus,
  providerAccountId?: string,
): Promise<void> {
  if (status === "ASSIGNED") {
    await db.query(
      `update errands.errand_requests
          set status = 'ASSIGNED', assigned_provider_account_id = $2
        where id = $1 and status = 'SUBMITTED'`,
      [errandId, providerAccountId],
    )
    return
  }
  await db.query("update errands.errand_requests set status = $2 where id = $1", [errandId, status])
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

async function fundOrder(orderId: string, key: string, requestHash = key) {
  return ordersService().fundOrder({
    ...actorFor(buyer),
    orderId,
    idempotencyKey: key,
    requestHash,
  })
}

async function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  await expect(promise).rejects.toMatchObject({ code, statusCode })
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
  pool = new Pool({ connectionString: url.toString(), max: 12 })

  buyer = await seedAccount("buyer", {
    activities: ["market.buy", "errands.request"],
  })
  seller = await seedAccount("seller", {
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  rider = await seedAccount("rider", {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  outsider = await seedAccount("outsider", { activities: ["market.buy"] })
  adminAccount = await seedAccount("admin", {})
  await seedPayoutAccount(seller, "seller")
  await seedPayoutAccount(rider, "rider")
  await db.query(
    `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
     values ($1, 'admin.report.read', 'platform', 'split settlement integration probe')`,
    [adminAccount.userId],
  )
  await seedDeposit(buyer.accountId, "500000.0000")

  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, 'Split Store', 'Synthetic split settlement store')
     returning id`,
    [seller.accountId],
  )
  storeId = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, 'Split Basket', 'Synthetic split settlement product', $3,
             25000.0000, 'NGN', 1.500, 'SPLIT-001', 'PUBLISHED', now())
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
})

describeIntegration("EP-04 multi-party escrow funding and split settlement", () => {
  it("funds an order once, replays idempotently and denies duplicate funding", async () => {
    const order = await seedOrder()
    const beforeWallet = await walletAvailable(buyer.accountId)
    const view = await fundOrder(order.orderId, "order-fund-key-0001", "hash-fund-1")
    expect(view).toMatchObject({
      activityId: "market.buy",
      activityRef: order.orderId,
      status: "funded",
      escrowState: "held",
      currency: "NGN",
      itemSubtotal: "25000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "25700.0000",
      escrowIn: "25700.0000",
      held: "25700.0000",
      released: "0.0000",
      refunded: "0.0000",
      sellerPayout: "0.0000",
      riderPayout: "0.0000",
      platformFee: "0.0000",
      releaseTrigger: null,
      releasedAt: null,
    })
    expect(view.sellerCommissionBps).toBeNull()
    expect(beforeWallet).toBe("500000.0000")
    expect(await walletAvailable(buyer.accountId)).toBe("474300.0000")

    const storedOrder = await db.query<{ status: string; paid_at: Date | null }>(
      "select status, paid_at from market.orders where id = $1",
      [order.orderId],
    )
    expect(storedOrder.rows[0]).toMatchObject({ status: "PAID" })
    expect(storedOrder.rows[0]!.paid_at).not.toBeNull()
    const escrow = await db.query<{ state: string }>(
      `select state from finance.escrow_accounts
        where activity_id = 'market.buy' and activity_ref = $1`,
      [order.orderId],
    )
    expect(escrow.rows[0]?.state).toBe("held")
    expect(await countEntries(`ORD-FUND-${order.orderId}`)).toBe(1)
    expect(await countAudits("market.order_funded", order.orderId)).toBe(1)
    expect(await outboxFor(order.orderId, "escrow.split_funded")).toHaveLength(1)
    expect(
      (
        await db.query<{ count: number }>(
          `select count(*)::int as count from market.order_events
          where order_id = $1 and status = 'PAID'`,
          [order.orderId],
        )
      ).rows[0]!.count,
    ).toBe(1)
    const paidOutbox = await outboxFor(order.orderId, "market.order_paid")
    expect(paidOutbox).toHaveLength(1)
    expect(paidOutbox[0]!.payload).toMatchObject({
      orderId: order.orderId,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      storeId,
      status: "PAID",
    })

    const replay = await fundOrder(order.orderId, "order-fund-key-0001", "hash-fund-1")
    expect(replay).toEqual(view)
    expect(await countEntries(`ORD-FUND-${order.orderId}`)).toBe(1)
    expect(await countAudits("market.order_funded", order.orderId)).toBe(1)
    expect(await outboxFor(order.orderId, "escrow.split_funded")).toHaveLength(1)
    expect(await outboxFor(order.orderId, "market.order_paid")).toHaveLength(1)

    await expectFailure(
      fundOrder(order.orderId, "order-fund-key-0001", "different-hash"),
      "CONFLICT",
      409,
    )
    await expectFailure(
      ordersService().fundOrder({
        ...actorFor(outsider),
        orderId: order.orderId,
        idempotencyKey: "outsider-fund-key-0001",
        requestHash: "outsider-fund",
      }),
      "NOT_FOUND",
      404,
    )
  })

  it("releases the order split atomically on confirmation, persists reconciliation and is replay-safe", async () => {
    const allOrders = await db.query<{ id: string; status: string }>(
      `select id, status from market.orders where buyer_account_id = $1 and store_id = $2
        order by created_at asc`,
      [buyer.accountId, storeId],
    )
    const fundedOrder = allOrders.rows.find((row) => row.status === "PAID")
    expect(fundedOrder).toBeDefined()
    const orderId = fundedOrder!.id
    await transitionOrderToDelivered(orderId)
    const delivered = await db.query<{ status: string; delivered_at: Date | null }>(
      "select status, delivered_at from market.orders where id = $1",
      [orderId],
    )
    expect(delivered.rows[0]!.status).toBe("DELIVERED")
    expect(delivered.rows[0]!.delivered_at).not.toBeNull()

    const sellerBefore = await walletAvailable(seller.accountId)
    const riderBefore = await walletAvailable(rider.accountId)
    const confirmed = await ordersService().confirmOrder({
      ...actorFor(buyer),
      orderId,
    })
    expect(confirmed).toMatchObject({
      id: orderId,
      status: "COMPLETED",
      riderAccountId: rider.accountId,
    })
    expect(confirmed.completedAt).not.toBeNull()

    const view = await ordersService().getOrderSettlement({
      ...actorFor(buyer),
      orderId,
    })
    expect(view).toMatchObject({
      status: "released",
      escrowState: "released",
      escrowIn: "25700.0000",
      held: "0.0000",
      released: "25700.0000",
      refunded: "0.0000",
      sellerCommissionBps: 500,
      sellerCommission: "1250.0000",
      sellerPayout: "23750.0000",
      riderShareBps: 8000,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
      platformFee: "1390.0000",
      releaseTrigger: "CONFIRMED",
    })
    expect(view.releaseEntryId).not.toBeNull()
    expect(view.releasedAt).not.toBeNull()

    expect(await walletAvailable(seller.accountId)).toBe("23750.0000")
    expect(await walletAvailable(rider.accountId)).toBe("560.0000")
    expect(sellerBefore).toBe("0.0000")
    expect(riderBefore).toBe("0.0000")
    expect(await walletAvailable(buyer.accountId)).toBe("474300.0000")
    const feeRevenue = await db.query<{ balance: string }>(
      `select coalesce(sum(case p.direction when 'debit' then p.amount else -p.amount end), 0)::numeric(20,4)::text as balance
         from finance.postings p
         join finance.ledger_accounts la on la.id = p.ledger_account_id
        where la.kind = 'fee_revenue' and la.owner_type = 'platform' and la.currency = 'NGN'`,
    )
    expect(feeRevenue.rows[0]!.balance).toBe("1390.0000")

    const escrow = await db.query<{ state: string; resolved_at: Date | null }>(
      `select state, resolved_at from finance.escrow_accounts
        where activity_id = 'market.buy' and activity_ref = $1`,
      [orderId],
    )
    expect(escrow.rows[0]!.state).toBe("released")
    expect(escrow.rows[0]!.resolved_at).not.toBeNull()
    const heldAfter = await db.query<{ held: string }>(
      `select coalesce(sum(case p.direction when 'debit' then p.amount else -p.amount end), 0)::numeric(20,4)::text as held
         from finance.postings p
        where p.ledger_account_id = (
          select ledger_account_id from finance.escrow_accounts
           where activity_id = 'market.buy' and activity_ref = $1
        )`,
      [orderId],
    )
    expect(heldAfter.rows[0]!.held).toBe("0.0000")

    expect(await countEntries(`ORD-REL-${orderId}`)).toBe(1)
    const releaseEntry = await db.query<{
      id: string
    }>("select id from finance.journal_entries where reference = $1", [`ORD-REL-${orderId}`])
    const releaseBalances = await db.query<{ debit: string; credit: string; count: number }>(
      `select coalesce(sum(case direction when 'debit' then amount else 0 end), 0)::numeric(20,4)::text as debit,
              coalesce(sum(case direction when 'credit' then amount else 0 end), 0)::numeric(20,4)::text as credit,
              count(*)::int as count
         from finance.postings where entry_id = $1`,
      [releaseEntry.rows[0]!.id],
    )
    expect(releaseBalances.rows[0]).toEqual({ debit: "25700.0000", credit: "25700.0000", count: 4 })

    const storedSplit = await db.query<{
      status: string
      seller_payout: string
      rider_payout: string
      platform_fee: string
      release_trigger: string
      release_entry_id: string
    }>(
      `select status, seller_payout::text as seller_payout, rider_payout::text as rider_payout,
              platform_fee::text as platform_fee, release_trigger, release_entry_id
         from finance.split_settlements where activity_ref = $1`,
      [orderId],
    )
    expect(storedSplit.rows[0]).toMatchObject({
      status: "released",
      seller_payout: "23750.0000",
      rider_payout: "560.0000",
      platform_fee: "1390.0000",
      release_trigger: "CONFIRMED",
      release_entry_id: releaseEntry.rows[0]!.id,
    })
    expect(await countAudits("market.order_completed", orderId)).toBe(1)
    const releasedOutbox = await outboxFor(orderId, "escrow.split_released")
    expect(releasedOutbox).toHaveLength(1)
    expect(releasedOutbox[0]!.payload).toMatchObject({
      activityId: "market.buy",
      activityRef: orderId,
      buyerPayment: "25700.0000",
      sellerPayout: "23750.0000",
      riderPayout: "560.0000",
      platformFee: "1390.0000",
      releaseTrigger: "CONFIRMED",
    })
    expect(await outboxFor(orderId, "market.order_completed")).toHaveLength(1)

    const sellerView = await ordersService().getOrderSettlement({
      ...actorFor(seller),
      orderId,
    })
    expect(sellerView).toEqual(view)
    const riderView = await ordersService().getOrderSettlement({
      ...actorFor(rider),
      orderId,
    })
    expect(riderView).toEqual(view)
    await expectFailure(
      ordersService().getOrderSettlement({ ...actorFor(outsider), orderId }),
      "NOT_FOUND",
      404,
    )

    const report = await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: adminAccount.accountId, userId: adminAccount.userId } },
      async (transaction) =>
        listSplitSettlementReconciliation(transaction.client, adminAccount.userId, {
          activityId: "market.buy",
          activityRef: orderId,
        }),
    )
    expect(report.items).toEqual([view])
    await expect(
      db.query(
        `select * from finance.list_split_settlement_reconciliation($1, 'market.buy', $2, 10)`,
        [outsider.userId, orderId],
      ),
    ).rejects.toMatchObject({ code: "42501" })

    const replay = await ordersService().confirmOrder({
      ...actorFor(buyer),
      orderId,
    })
    expect(replay).toEqual(confirmed)
    expect(await countEntries(`ORD-REL-${orderId}`)).toBe(1)
    expect(await countAudits("market.order_completed", orderId)).toBe(1)
    expect(await outboxFor(orderId, "escrow.split_released")).toHaveLength(1)
  })

  it("prevents double release under concurrent confirmations in real PostgreSQL", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId, "concurrent-fund-key-0001", "concurrent-fund")
    await transitionOrderToDelivered(order.orderId)
    const [first, second] = await Promise.all([
      ordersService().confirmOrder({ ...actorFor(buyer), orderId: order.orderId }),
      ordersService().confirmOrder({ ...actorFor(buyer), orderId: order.orderId }),
    ])
    expect(first.status).toBe("COMPLETED")
    expect(second.status).toBe("COMPLETED")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(1)
    expect(await countAudits("market.order_completed", order.orderId)).toBe(1)
    expect(await outboxFor(order.orderId, "escrow.split_released")).toHaveLength(1)
    const sellerBalance = await walletAvailable(seller.accountId)
    expect(sellerBalance).toBe("47500.0000")
  })

  it("denies release and funding for an ineligible payee, records denial atomically and allows retry", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId, "deny-fund-key-0001", "deny-fund")
    await transitionOrderToDelivered(order.orderId)
    const releaseEntriesBefore = await countEntries(`ORD-REL-${order.orderId}`)
    await db.query("update identity.accounts set kyc_tier = 'tier_0' where id = $1", [
      seller.accountId,
    ])
    await expectFailure(
      ordersService().confirmOrder({ ...actorFor(buyer), orderId: order.orderId }),
      "PAYEE_NOT_ELIGIBLE",
      409,
    )
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(releaseEntriesBefore)
    expect(await countAudits("market.order_release_denied", order.orderId)).toBe(1)
    const denialOutbox = await outboxFor(order.orderId, "escrow.split_release_denied")
    expect(denialOutbox).toHaveLength(1)
    expect(denialOutbox[0]!.payload).toMatchObject({
      activityId: "market.buy",
      phase: "release",
      reasonCode: "PAYEE_NOT_ELIGIBLE",
      payeeRoles: ["seller"],
    })
    expect(JSON.stringify(denialOutbox[0]!.payload)).toContain("KYC_REQUIRED")
    const stillDelivered = await db.query<{ status: string }>(
      "select status from market.orders where id = $1",
      [order.orderId],
    )
    expect(stillDelivered.rows[0]!.status).toBe("DELIVERED")
    const escrowHeld = await db.query<{ state: string }>(
      `select state from finance.escrow_accounts where activity_ref = $1`,
      [order.orderId],
    )
    expect(escrowHeld.rows[0]!.state).toBe("held")

    await db.query("update identity.accounts set kyc_tier = 'tier_1' where id = $1", [
      seller.accountId,
    ])
    const confirmed = await ordersService().confirmOrder({
      ...actorFor(buyer),
      orderId: order.orderId,
    })
    expect(confirmed.status).toBe("COMPLETED")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(1)
    expect(await countAudits("market.order_release_denied", order.orderId)).toBe(1)

    const unfundedOrder = await seedOrder()
    await db.query("update identity.accounts set status = 'suspended' where id = $1", [
      seller.accountId,
    ])
    await expectFailure(
      fundOrder(unfundedOrder.orderId, "deny-fund-key-0002", "deny-fund-2"),
      "PAYEE_NOT_ELIGIBLE",
      409,
    )
    expect(await countEntries(`ORD-FUND-${unfundedOrder.orderId}`)).toBe(0)
    expect(await countAudits("market.order_funding_denied", unfundedOrder.orderId)).toBe(1)
    expect(await outboxFor(unfundedOrder.orderId, "escrow.split_funding_denied")).toHaveLength(1)
    await db.query("update identity.accounts set status = 'active' where id = $1", [
      seller.accountId,
    ])
  })

  it("denies release on missing configuration without posting and recovers when configured", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId, "config-fund-key-0001", "config-fund")
    await transitionOrderToDelivered(order.orderId)
    await db.query(
      `update market.delivery_fee_configurations
          set effective_to = '2020-01-02T00:00:00.000Z'
        where id = '01900000-0000-7000-8000-000000000f11'`,
    )
    try {
      await expectFailure(
        ordersService().confirmOrder({ ...actorFor(buyer), orderId: order.orderId }),
        "CONFIGURATION_MISSING",
        409,
      )
      expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(0)
      expect(await countAudits("market.order_release_denied", order.orderId)).toBe(1)
      const denial = await outboxFor(order.orderId, "escrow.split_release_denied")
      expect(denial).toHaveLength(1)
      expect(denial[0]!.payload).toMatchObject({ reasonCode: "CONFIGURATION_MISSING" })
      const escrow = await db.query<{ state: string }>(
        `select state from finance.escrow_accounts where activity_ref = $1`,
        [order.orderId],
      )
      expect(escrow.rows[0]!.state).toBe("held")
    } finally {
      await db.query(
        `update market.delivery_fee_configurations
            set effective_to = null
          where id = '01900000-0000-7000-8000-000000000f11'`,
      )
    }
    const confirmed = await ordersService().confirmOrder({
      ...actorFor(buyer),
      orderId: order.orderId,
    })
    expect(confirmed.status).toBe("COMPLETED")
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(1)
  })

  it("blocks release on an open admin dispute with no posting", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId, "dispute-fund-key-0001", "dispute-fund")
    await transitionOrderToDelivered(order.orderId)
    const disputeCase = await db.query<{ id: string }>(
      `insert into admin.cases (reference, case_type, title)
       values ($1, 'dispute', 'Split settlement dispute probe')
       returning id`,
      [`SPLIT-DISPUTE-${RUN}`],
    )
    await db.query(
      `insert into admin.disputes
         (reference, case_id, activity_id, activity_ref, opened_by_account_id,
          respondent_account_id, currency, claimed_amount, opened_by_user_id)
       values ($1, $2, 'market.buy', $3, $4, $5, 'NGN', 25700.0000, $6)`,
      [
        `SPLIT-DISPUTE-REF-${RUN}`,
        disputeCase.rows[0]!.id,
        order.orderId,
        buyer.accountId,
        seller.accountId,
        buyer.userId,
      ],
    )
    await expectFailure(
      ordersService().confirmOrder({ ...actorFor(buyer), orderId: order.orderId }),
      "RELEASE_NOT_PERMITTED",
      409,
    )
    expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(0)
    const denial = await outboxFor(order.orderId, "escrow.split_release_denied")
    expect(denial).toHaveLength(1)
    expect(denial[0]!.payload).toMatchObject({ reasonCode: "DISPUTE_OPEN" })
    const orderRow = await db.query<{ status: string }>(
      "select status from market.orders where id = $1",
      [order.orderId],
    )
    expect(orderRow.rows[0]!.status).toBe("DELIVERED")
  })

  it("fails closed without releasing when the open-dispute lookup errors", async () => {
    const order = await seedOrder()
    await fundOrder(order.orderId, "dispute-error-fund-key-0001", "dispute-error-fund")
    await transitionOrderToDelivered(order.orderId)
    await db.query(
      "revoke execute on function admin.activity_has_open_dispute(text, uuid) from hivorr_api",
    )
    try {
      await expect(
        ordersService().confirmOrder({ ...actorFor(buyer), orderId: order.orderId }),
      ).rejects.toBeDefined()
      expect(await countEntries(`ORD-REL-${order.orderId}`)).toBe(0)
      const orderRow = await db.query<{ status: string }>(
        "select status from market.orders where id = $1",
        [order.orderId],
      )
      expect(orderRow.rows[0]!.status).toBe("DELIVERED")
    } finally {
      await db.query(
        "grant execute on function admin.activity_has_open_dispute(text, uuid) to hivorr_api",
      )
    }
  })

  it("funds and releases errands, supports auto-release, participant statements and legacy unfunded confirmation", async () => {
    const errandId = await seedErrand(buyer, { assignedRider: null })
    const funded = await errandsService().fundErrand({
      ...actorFor(buyer),
      errandId,
      idempotencyKey: "errand-fund-key-0001",
      requestHash: "errand-fund",
    })
    expect(funded).toMatchObject({
      activityId: "errands.request",
      activityRef: errandId,
      status: "funded",
      escrowState: "held",
      itemSubtotal: "0.0000",
      deliveryFee: "700.0000",
      buyerPayment: "700.0000",
      escrowIn: "700.0000",
      held: "700.0000",
    })
    await transitionErrand(errandId, "ASSIGNED", rider.accountId)
    await transitionErrand(errandId, "IN_PROGRESS")
    await transitionErrand(errandId, "DELIVERED")
    const vague = await errandsService().confirmCompletion({
      ...actorFor(buyer),
      errandId,
    })
    expect(vague.status).toBe("COMPLETED")
    const statement = await errandsService().getSettlement({
      ...actorFor(buyer),
      errandId,
    })
    expect(statement).toMatchObject({
      status: "released",
      escrowState: "released",
      itemSubtotal: "0.0000",
      sellerCommissionBps: null,
      sellerCommission: "0.0000",
      sellerPayout: "0.0000",
      riderShareBps: 8000,
      riderPayout: "560.0000",
      platformDeliveryMargin: "140.0000",
      platformFee: "140.0000",
      buyerPayment: "700.0000",
      releaseTrigger: "CONFIRMED",
    })
    const riderStatement = await errandsService().getSettlement({
      ...actorFor(rider),
      errandId,
    })
    expect(riderStatement).toEqual(statement)
    await expectFailure(
      errandsService().getSettlement({ ...actorFor(outsider), errandId }),
      "NOT_FOUND",
      404,
    )
    expect(await countEntries(`ERR-REL-${errandId}`)).toBe(1)
    const completedAudit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'errands.request_completed' and target_id = $1`,
      [errandId],
    )
    expect(completedAudit.rows[0]!.after_summary).toMatchObject({
      status: "COMPLETED",
      moneyMoved: true,
      settlementId: statement.id,
      riderPayout: "560.0000",
      platformFee: "140.0000",
    })
    const completedOutbox = await outboxFor(errandId, "errand.completed")
    expect(completedOutbox[0]!.payload).toMatchObject({
      moneyMoved: true,
      settlementId: statement.id,
      releaseTrigger: "CONFIRMED",
    })
    const report = await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: adminAccount.accountId, userId: adminAccount.userId } },
      async (transaction) =>
        listSplitSettlementReconciliation(transaction.client, adminAccount.userId, {
          activityId: "errands.request",
          activityRef: errandId,
        }),
    )
    expect(report.items[0]).toEqual(statement)

    // 48-hour auto-release seam: before the window no posting; at/after due releases once.
    const autoId = await seedErrand(buyer, { assignedRider: rider, delivered: true })
    await errandsService().fundErrand({
      ...actorFor(buyer),
      errandId: autoId,
      idempotencyKey: "errand-auto-fund-0001",
      requestHash: "errand-auto-fund",
    })
    const beforeDue = await errandsService().releaseErrandAsSystem({
      errandId: autoId,
      requesterAccountId: buyer.accountId,
      environment: "test",
    })
    expect(beforeDue).toEqual({ released: false, reasonCode: "AWAITING_WINDOW" })
    expect(await countEntries(`ERR-REL-${autoId}`)).toBe(0)
    await db.query(
      `update errands.errand_requests
          set delivered_at = delivered_at - interval '49 hours'
        where id = $1`,
      [autoId],
    )
    const released = await errandsService().releaseErrandAsSystem({
      errandId: autoId,
      requesterAccountId: buyer.accountId,
      environment: "test",
    })
    expect(released).toEqual({ released: true, reasonCode: "AUTO_RELEASE_DUE" })
    const autoStatement = await errandsService().getSettlement({
      ...actorFor(buyer),
      errandId: autoId,
    })
    expect(autoStatement.releaseTrigger).toBe("AUTO_RELEASE_DUE")
    expect(await countEntries(`ERR-REL-${autoId}`)).toBe(1)
    const autoErrand = await db.query<{ status: string }>(
      "select status from errands.errand_requests where id = $1",
      [autoId],
    )
    expect(autoErrand.rows[0]!.status).toBe("DELIVERED")
    const confirmedLater = await errandsService().confirmCompletion({
      ...actorFor(buyer),
      errandId: autoId,
    })
    expect(confirmedLater.status).toBe("COMPLETED")
    expect(await countEntries(`ERR-REL-${autoId}`)).toBe(1)

    // Legacy unfunded confirmation remains backward compatible and moves no money.
    const legacyId = await seedErrand(buyer, { assignedRider: rider, delivered: true })
    const ledgerBefore = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    const legacy = await errandsService().confirmCompletion({
      ...actorFor(buyer),
      errandId: legacyId,
    })
    expect(legacy.status).toBe("COMPLETED")
    const ledgerAfter = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    expect(ledgerAfter.rows[0]!.count).toBe(ledgerBefore.rows[0]!.count)
    const legacyAudit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'errands.request_completed' and target_id = $1`,
      [legacyId],
    )
    expect(legacyAudit.rows[0]!.after_summary).toMatchObject({ moneyMoved: false })
  })

  it("links order delivery completion to the order/fulfilment lifecycle idempotently", async () => {
    const order = await seedOrder("PAID")
    await transitionOrder(order.orderId, "ACCEPTED")
    await transitionOrder(order.orderId, "READY_FOR_DISPATCH")
    const fulfilment = await db.query<{ id: string }>(
      "insert into market.fulfilments (order_id) values ($1) returning id",
      [order.orderId],
    )
    await db.query("update market.fulfilments set status = 'ACCEPTED' where id = $1", [
      fulfilment.rows[0]!.id,
    ])
    await db.query("update market.fulfilments set status = 'READY_FOR_DISPATCH' where id = $1", [
      fulfilment.rows[0]!.id,
    ])
    await transitionOrder(order.orderId, "DISPATCHED")
    await db.query("update market.fulfilments set status = 'DISPATCHED' where id = $1", [
      fulfilment.rows[0]!.id,
    ])
    const actor = actorFor(rider)
    const applied = await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: rider.accountId, userId: rider.userId } },
      (transaction) =>
        recordOrderDeliveryCompleted(transaction, {
          orderId: order.orderId,
          actor,
          capability: "logistics.delivery.complete",
          deliveryId: "01900000-0000-7000-8000-00000000d777",
        }),
    )
    expect(applied).toMatchObject({
      changed: true,
      status: "DELIVERED",
      deliveryId: "01900000-0000-7000-8000-00000000d777",
    })
    const storedOrder = await db.query<{ status: string; delivered_at: Date | null }>(
      "select status, delivered_at from market.orders where id = $1",
      [order.orderId],
    )
    expect(storedOrder.rows[0]!.status).toBe("DELIVERED")
    expect(storedOrder.rows[0]!.delivered_at).not.toBeNull()
    const storedFulfilment = await db.query<{ status: string; delivered_at: Date | null }>(
      "select status, delivered_at from market.fulfilments where id = $1",
      [fulfilment.rows[0]!.id],
    )
    expect(storedFulfilment.rows[0]!.status).toBe("DELIVERED")
    expect(storedFulfilment.rows[0]!.delivered_at).not.toBeNull()
    expect(await countAudits("market.order_delivered", order.orderId)).toBe(1)
    const deliveredOutbox = await outboxFor(order.orderId, "market.order_delivered")
    expect(deliveredOutbox).toHaveLength(1)
    expect(deliveredOutbox[0]!.payload).toMatchObject({
      orderId: order.orderId,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      riderAccountId: rider.accountId,
    })
    const replay = await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: rider.accountId, userId: rider.userId } },
      (transaction) =>
        recordOrderDeliveryCompleted(transaction, {
          orderId: order.orderId,
          actor,
        }),
    )
    expect(replay).toMatchObject({ changed: false, status: "DELIVERED" })
    expect(await countAudits("market.order_delivered", order.orderId)).toBe(1)
    expect(await outboxFor(order.orderId, "market.order_delivered")).toHaveLength(1)
    void buyerDepositTotal
  })
})
