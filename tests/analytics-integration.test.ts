import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import {
  moneyToMinorUnits,
  type DeliveryFeeConfiguration,
  type SellerCommissionConfiguration,
} from "@hivorr/shared"
import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  EscrowService,
  FinanceEarningsService,
  LedgerService,
  SplitSettlementService,
  WalletService,
  type SplitActor,
} from "../server/src/modules/finance"
import { ErrandsRatingsService } from "../server/src/modules/errands"
import {
  LogisticsRiderPerformanceService,
  type RiderPerformanceInput,
} from "../server/src/modules/logistics"
import {
  MarketAnalyticsService,
  MarketRatingsService,
  type MerchantAnalyticsInput,
} from "../server/src/modules/market"

/**
 * Real PostgreSQL 17 integration for EP-04-041: seller-only merchant analytics
 * reconciled to released split settlements and wallet ledger postings, and
 * caller-only rider performance over recorded delivery/assignment timestamps,
 * released rider earnings and D-04-09 revealed rating aggregates. Skipped
 * when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 60_000 })
const databaseName = `hivorr_analytics_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-analytics-integration",
  correlationId: "corr-analytics-integration",
}

const FEE_CONFIG_ID = "01900000-0000-7000-8000-000000000f41"
const COMMISSION_CONFIG_ID = "01900000-0000-7000-8000-000000000f42"

const feeConfiguration: DeliveryFeeConfiguration = {
  id: FEE_CONFIG_ID,
  currency: "NGN",
  baseFee: "500.0000",
  includedKm: "3.000",
  perKmFee: "100.0000",
  includedKg: "5.000",
  perKgFee: "50.0000",
  riderShareBps: 8000,
  effectiveFrom: "2020-01-01T00:00:00.000Z",
  effectiveTo: null,
  createdAt: "2020-01-01T00:00:00.000Z",
}
const commissionConfiguration: SellerCommissionConfiguration = {
  id: COMMISSION_CONFIG_ID,
  sellerCommissionBps: 500,
  currency: "NGN",
  effectiveFrom: "2020-01-01T00:00:00.000Z",
  effectiveTo: null,
  createdAt: "2020-01-01T00:00:00.000Z",
}

interface Account {
  readonly accountId: string
  readonly userId: string
}

interface SplitActivity {
  readonly activityId: "market.buy" | "errands.request"
  readonly activityRef: string
  readonly buyerAccountId: string
  readonly sellerAccountId: string | null
  readonly riderAccountId: string | null
  readonly itemSubtotal: string
  readonly deliveryFee: string
  readonly buyerPayment: string
}

let admin: Client
let db: Client
let pool: Pool
let database: DatabaseService
let split: SplitSettlementService
let marketRatings: MarketRatingsService
let errandRatings: ErrandsRatingsService
let analytics: MarketAnalyticsService
let performance: LogisticsRiderPerformanceService

let buyer: Account
let seller: Account
let rider: Account
let otherSeller: Account
let otherRider: Account
let outsider: Account

let sellerStoreId: string
let otherStoreId: string
let productAId: string
let productBId: string
let order1Id: string
let order2Id: string
let errandId: string
let deliveryOrder1Id: string
let deliveryOrder2Id: string
let deliveryErrandId: string
let periodFrom: string
let periodTo: string
let depositSequence = 0

function adapterFor(role: "hivorr_api" | "hivorr_worker" = "hivorr_api"): DatabaseService {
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

function actorFor(account: Account) {
  return { accountId: account.accountId, userId: account.userId, context }
}

function splitActorFor(account: Account): SplitActor {
  return {
    accountId: account.accountId,
    userId: account.userId,
    audience: "app",
    environment: "test",
  }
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
    [`Analytics ${label}`, options.kycTier ?? "tier_1"],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    `insert into identity.users (account_id, email)
     values ($1, $2)
     returning id`,
    [accountId, `analytics-${label}-${RUN}@example.test`],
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
  return { accountId, userId }
}

async function seedPayoutAccount(account: Account, label: string): Promise<void> {
  const fingerprint = createHash("sha256")
    .update(`analytics-payout-${label}-${account.accountId}-${RUN}`)
    .digest("hex")
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', $2, $2,
             decode(repeat('ab', 32), 'hex'), 'test-key', '4321', $3,
             'verified', now())`,
    [account.accountId, `Analytics ${label}`, fingerprint],
  )
}

async function seedDeposit(accountId: string, amount: string): Promise<void> {
  depositSequence += 1
  const reference = `ANALYTICS-DEP-${RUN}-${depositSequence}`.slice(0, 64)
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
            where kind = 'platform_clearing' and owner_type = 'platform'
              and currency = 'NGN'`,
        )
      ).rows[0]!.id
    }
    const entry = await db.query<{ id: string }>(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('deposit', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [reference, `analytics-deposit-${RUN}-${depositSequence}`],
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
    await db.query("rollback").catch(() => undefined)
    throw error
  }
}

async function seedStoreProduct(
  owner: Account,
  label: string,
  price: string,
  sku: string,
): Promise<{ storeId: string; productId: string }> {
  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, $2, 'Synthetic analytics store')
     returning id`,
    [owner.accountId, `Analytics Store ${label}`],
  )
  const storeId = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, $3, 'Synthetic analytics product',
             '01900000-0000-7000-8000-00000000c040', $4::numeric,
             'NGN', 1.500, $5, 'PUBLISHED', now())
     returning id`,
    [storeId, owner.accountId, `Analytics Product ${label}`, price, sku],
  )
  return { storeId, productId: product.rows[0]!.id }
}

async function seedOrder(input: {
  readonly storeId: string
  readonly productId: string
  readonly quantity: number
  readonly subtotal: string
  readonly deliveryFee: string
  readonly state: "COMPLETED" | "PAID" | "CANCELLED"
  readonly riderAccountId?: string | null | undefined
}): Promise<string> {
  const minor =
    BigInt(moneyToMinorUnits(input.subtotal)!) + BigInt(moneyToMinorUnits(input.deliveryFee)!)
  const formattedPayment = `${minor / 10000n}.${(minor % 10000n).toString().padStart(4, "0")}`
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address)
       values ($1, $2, $3::numeric, $4::numeric, $5::numeric, 'NGN',
               '{"recipientName":"Analytics Buyer","phone":"+2348000000000","addressLine1":"12 Marina Road","city":"Lagos","state":"Lagos","country":"NG"}'::jsonb)
       returning id`,
      [buyer.accountId, input.storeId, input.subtotal, input.deliveryFee, formattedPayment],
    )
    const orderId = inserted.rows[0]!.id
    await db.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, $3)",
      [orderId, input.productId, input.quantity],
    )
    if (input.state === "CANCELLED") {
      await db.query("update market.orders set status = 'CANCELLED' where id = $1", [orderId])
    } else {
      const transitions =
        input.state === "PAID"
          ? ["PAID"]
          : ["PAID", "ACCEPTED", "READY_FOR_DISPATCH", "DISPATCHED", "DELIVERED", "COMPLETED"]
      for (const next of transitions) {
        if (next === "DISPATCHED") {
          await db.query(
            "update market.orders set status = 'DISPATCHED', rider_account_id = $2 where id = $1",
            [orderId, input.riderAccountId ?? rider.accountId],
          )
        } else {
          await db.query("update market.orders set status = $2 where id = $1", [orderId, next])
        }
      }
    }
    await db.query("commit")
    return orderId
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
}

async function seedCompletedErrand(): Promise<string> {
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, 'Analytics errand', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
       returning id`,
      [buyer.accountId],
    )
    const errandId = inserted.rows[0]!.id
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
        where id = $1`,
      [errandId, rider.accountId],
    )
    for (const next of ["IN_PROGRESS", "DELIVERED", "COMPLETED"]) {
      await db.query("update errands.errand_requests set status = $2 where id = $1", [
        errandId,
        next,
      ])
    }
    await db.query("commit")
    return errandId
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
}

async function seedCompletedDelivery(input: {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly sellerAccountId: string | null
  readonly acceptedAt: Date
  readonly completedAt: Date
}): Promise<string> {
  const assignment = await db.query<{ id: string }>(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, accepted_at, started_at,
        completed_at, cancelled_at, expires_at)
     values ($1, $2, $3, $4, $5, 'COMPLETED', $6, $7, $7, $8, null, null)
     returning id`,
    [
      input.contextType,
      input.contextId,
      rider.accountId,
      buyer.accountId,
      input.sellerAccountId,
      new Date(input.acceptedAt.getTime() - 10 * 60_000).toISOString(),
      input.acceptedAt.toISOString(),
      input.completedAt.toISOString(),
    ],
  )
  const assignmentId = assignment.rows[0]!.id
  const delivery = await db.query<{ id: string }>(
    `insert into logistics.deliveries
       (assignment_id, context_type, context_id, requester_account_id,
        provider_account_id, status, proof_note, proof_recorded_at,
        proof_recorded_by_account_id, completed_at, created_at, updated_at)
     values ($1, $2, $3, $4, $5, 'DELIVERED', null, $6, $5, $6, $6, $6)
     returning id`,
    [
      assignmentId,
      input.contextType,
      input.contextId,
      buyer.accountId,
      rider.accountId,
      input.completedAt.toISOString(),
    ],
  )
  return delivery.rows[0]!.id
}

async function fundAndRelease(activity: SplitActivity, at: string): Promise<void> {
  await database.withTransaction(
    { identity: { accountId: buyer.accountId, userId: buyer.userId } },
    async (transaction) =>
      split.fundInTransaction(transaction, {
        activity: { ...activity, currency: "NGN" },
        feeConfigurations: [feeConfiguration],
        commissionConfigurations: [commissionConfiguration],
        at,
        actor: splitActorFor(buyer),
      }),
  )
  await database.withTransaction(
    { identity: { accountId: buyer.accountId, userId: buyer.userId } },
    async (transaction) =>
      split.releaseInTransaction(transaction, {
        activity: { ...activity, currency: "NGN" },
        feeConfigurations: [feeConfiguration],
        commissionConfigurations: [commissionConfiguration],
        deliveredAt: at,
        confirmedAt: at,
        disputeOpen: false,
        at,
        actor: splitActorFor(buyer),
      }),
  )
}

async function merchant(account: Account, overrides: Partial<MerchantAnalyticsInput> = {}) {
  return analytics.getMerchantSalesAnalytics({
    ...actorFor(account),
    from: periodFrom,
    to: periodTo,
    ...overrides,
  })
}

async function riderPerformance(account: Account, overrides: Partial<RiderPerformanceInput> = {}) {
  return performance.getRiderPerformance({
    ...actorFor(account),
    from: periodFrom,
    to: periodTo,
    ...overrides,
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
  pool = new Pool({ connectionString: url.toString(), max: 16 })
  database = adapterFor()
  const ledger = new LedgerService(database)
  const escrow = new EscrowService(database)
  const wallet = new WalletService(database)
  split = new SplitSettlementService(database, ledger, escrow, wallet)

  buyer = await seedAccount("buyer", { activities: ["market.buy", "errands.request"] })
  seller = await seedAccount("seller", {
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  rider = await seedAccount("rider", {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  otherSeller = await seedAccount("other-seller", {
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  otherRider = await seedAccount("other-rider", {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  outsider = await seedAccount("outsider", { activities: ["market.buy"] })

  await seedPayoutAccount(seller, "seller")
  await seedPayoutAccount(rider, "rider")
  await seedDeposit(buyer.accountId, "1000000.0000")

  await db.query(
    `insert into market.delivery_fee_configurations
       (id, currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
        rider_share_bps, effective_from, reason)
     values ($1, 'NGN', 500.0000, 3.000, 100.0000, 5.000, 50.0000, 8000,
             '2020-01-01T00:00:00.000Z', 'Synthetic analytics integration fixture')`,
    [FEE_CONFIG_ID],
  )
  await db.query(
    `insert into market.seller_commission_configurations
       (id, seller_commission_bps, currency, effective_from, reason)
     values ($1, 500, 'NGN', '2020-01-01T00:00:00.000Z',
             'Synthetic analytics integration fixture')`,
    [COMMISSION_CONFIG_ID],
  )

  const sellerCatalogue = await seedStoreProduct(seller, "primary-a", "25000.0000", "ANA-A")
  sellerStoreId = sellerCatalogue.storeId
  productAId = sellerCatalogue.productId
  const productB = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, 'Analytics Product primary-b', 'Synthetic analytics product',
             '01900000-0000-7000-8000-00000000c040', 10000.0000, 'NGN', 0.500,
             'ANA-B', 'PUBLISHED', now())
     returning id`,
    [sellerStoreId, seller.accountId],
  )
  productBId = productB.rows[0]!.id
  const otherCatalogue = await seedStoreProduct(otherSeller, "other", "5000.0000", "ANA-OTHER")
  otherStoreId = otherCatalogue.storeId

  order1Id = await seedOrder({
    storeId: sellerStoreId,
    productId: productAId,
    quantity: 2,
    subtotal: "50000.0000",
    deliveryFee: "700.0000",
    state: "COMPLETED",
    riderAccountId: rider.accountId,
  })
  order2Id = await seedOrder({
    storeId: sellerStoreId,
    productId: productBId,
    quantity: 1,
    subtotal: "10000.0000",
    deliveryFee: "700.0000",
    state: "COMPLETED",
    riderAccountId: rider.accountId,
  })
  await seedOrder({
    storeId: sellerStoreId,
    productId: productAId,
    quantity: 1,
    subtotal: "25000.0000",
    deliveryFee: "700.0000",
    state: "PAID",
  })
  await seedOrder({
    storeId: sellerStoreId,
    productId: productBId,
    quantity: 1,
    subtotal: "10000.0000",
    deliveryFee: "700.0000",
    state: "CANCELLED",
  })
  await seedOrder({
    storeId: otherStoreId,
    productId: otherCatalogue.productId,
    quantity: 1,
    subtotal: "5000.0000",
    deliveryFee: "700.0000",
    state: "PAID",
  })
  errandId = await seedCompletedErrand()

  const at = new Date().toISOString()
  await fundAndRelease(
    {
      activityId: "market.buy",
      activityRef: order1Id,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      riderAccountId: rider.accountId,
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
    },
    at,
  )
  await fundAndRelease(
    {
      activityId: "market.buy",
      activityRef: order2Id,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      riderAccountId: rider.accountId,
      itemSubtotal: "10000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "10700.0000",
    },
    at,
  )
  await fundAndRelease(
    {
      activityId: "errands.request",
      activityRef: errandId,
      buyerAccountId: buyer.accountId,
      sellerAccountId: null,
      riderAccountId: rider.accountId,
      itemSubtotal: "0.0000",
      deliveryFee: "700.0000",
      buyerPayment: "700.0000",
    },
    at,
  )

  await db.query(
    `insert into logistics.provider_profiles
       (account_id, display_name, service_area_text, transport_type, availability)
     values ($1, 'Analytics Rider', 'Lagos Island', 'MOTORCYCLE', 'AVAILABLE'),
            ($2, 'Other Analytics Rider', 'Lagos Island', 'MOTORCYCLE', 'AVAILABLE')`,
    [rider.accountId, otherRider.accountId],
  )

  const now = Date.now()
  const hour = 60 * 60 * 1000
  const day = 24 * hour
  periodFrom = new Date(now - 12 * hour).toISOString()
  periodTo = new Date(now + hour).toISOString()
  await db.query("set session_replication_role = 'replica'")
  try {
    deliveryOrder1Id = await seedCompletedDelivery({
      contextType: "order",
      contextId: order1Id,
      sellerAccountId: seller.accountId,
      acceptedAt: new Date(now - 10 * hour),
      completedAt: new Date(now - 8 * hour),
    })
    deliveryOrder2Id = await seedCompletedDelivery({
      contextType: "order",
      contextId: order2Id,
      sellerAccountId: seller.accountId,
      acceptedAt: new Date(now - 30 * hour),
      completedAt: new Date(now - 5 * hour),
    })
    deliveryErrandId = await seedCompletedDelivery({
      contextType: "errand",
      contextId: errandId,
      sellerAccountId: null,
      acceptedAt: new Date(now - 3 * hour),
      completedAt: new Date(now - 2 * hour),
    })
    await seedCompletedDelivery({
      contextType: "order",
      contextId: "01900000-0000-7000-8000-00000000a999",
      sellerAccountId: seller.accountId,
      acceptedAt: new Date(now - 20 * day - 2 * hour),
      completedAt: new Date(now - 20 * day),
    })
  } finally {
    await db.query("set session_replication_role = 'origin'")
  }

  marketRatings = new MarketRatingsService(database)
  errandRatings = new ErrandsRatingsService(database)
  const earnings = new FinanceEarningsService(
    database,
    null as never,
    null as never,
    null as never,
    null as never,
  )
  analytics = new MarketAnalyticsService(database, earnings)
  performance = new LogisticsRiderPerformanceService(
    database,
    earnings,
    marketRatings,
    errandRatings,
  )

  await marketRatings.submitOrderRating({
    ...actorFor(buyer),
    orderId: order1Id,
    targetRole: "rider",
    rating: 5,
    comment: "Safe delivery",
  })
  await marketRatings.submitOrderRating({
    ...actorFor(rider),
    orderId: order1Id,
    targetRole: "buyer",
    rating: 4,
    comment: "Clear pickup notes",
  })
  await marketRatings.submitOrderRating({
    ...actorFor(buyer),
    orderId: order2Id,
    targetRole: "rider",
    rating: 4,
    comment: "Careful handling",
  })
  await marketRatings.submitOrderRating({
    ...actorFor(rider),
    orderId: order2Id,
    targetRole: "buyer",
    rating: 5,
    comment: "Ready on arrival",
  })
  await errandRatings.submitErrandRating({
    ...actorFor(buyer),
    errandId,
    targetRole: "rider",
    rating: 3,
    comment: "Delivered the envelope",
  })
  await errandRatings.submitErrandRating({
    ...actorFor(rider),
    errandId,
    targetRole: "requester",
    rating: 4,
    comment: "Clear instructions",
  })
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("EP-04-041 merchant analytics and rider performance integration", () => {
  it("derives seller-only merchant analytics from store orders and released ledger splits", async () => {
    const result = await merchant(seller)
    expect(result).toEqual({
      storeId: sellerStoreId,
      from: periodFrom,
      to: periodTo,
      currency: "NGN",
      orderCount: 4,
      orderStatusCounts: {
        PENDING_PAYMENT: 0,
        PAID: 1,
        ACCEPTED: 0,
        READY_FOR_DISPATCH: 0,
        DISPATCHED: 0,
        DELIVERED: 0,
        COMPLETED: 2,
        CANCELLED: 1,
        DISPUTED: 0,
        REFUNDED: 0,
      },
      grossSales: "60000.0000",
      sellerFees: "3000.0000",
      netPayout: "57000.0000",
      bestSellers: [
        {
          productId: productAId,
          title: "Analytics Product primary-a",
          unitsSold: 2,
          grossSales: "50000.0000",
        },
        {
          productId: productBId,
          title: "Analytics Product primary-b",
          unitsSold: 1,
          grossSales: "10000.0000",
        },
      ],
      nextCursor: null,
    })

    const serialised = JSON.stringify(result)
    expect(serialised).not.toContain(buyer.accountId)
    expect(serialised).not.toContain(seller.accountId)
    expect(serialised).not.toContain(rider.accountId)
    expect(serialised).not.toContain("Marina Road")
    expect(serialised).not.toContain("+2348000000000")
    expect(serialised).not.toContain("analytics-")

    const sellerLedger = await db.query<{ net: string }>(
      `select coalesce(sum(p.amount), 0)::numeric(20, 4)::text as net
         from finance.split_settlements ss
         join finance.postings p on p.entry_id = ss.release_entry_id
         join finance.ledger_accounts la on la.id = p.ledger_account_id
        where ss.status = 'released'
          and ss.activity_id = 'market.buy'
          and ss.seller_account_id = $1
          and p.direction = 'debit'
          and la.kind = 'user_wallet'
          and la.owner_id = $1
          and ss.released_at >= $2::timestamptz
          and ss.released_at < $3::timestamptz`,
      [seller.accountId, periodFrom, periodTo],
    )
    expect(sellerLedger.rows[0]!.net).toBe(result.netPayout)

    const firstPage = await merchant(seller, { limit: 1 })
    expect(firstPage.bestSellers).toEqual([result.bestSellers[0]])
    expect(firstPage.nextCursor).not.toBeNull()
    const secondPage = await merchant(seller, {
      limit: 1,
      cursor: firstPage.nextCursor!,
    })
    expect(secondPage.bestSellers).toEqual([result.bestSellers[1]])
    expect(secondPage.nextCursor).toBeNull()

    const other = await merchant(otherSeller)
    expect(other).toMatchObject({
      storeId: otherStoreId,
      orderCount: 1,
      orderStatusCounts: { PAID: 1, COMPLETED: 0 },
      grossSales: "0.0000",
      sellerFees: "0.0000",
      netPayout: "0.0000",
      bestSellers: [],
      nextCursor: null,
    })
    expect(other.storeId).not.toBe(sellerStoreId)

    const past = await merchant(seller, {
      from: "2020-01-01T00:00:00.000Z",
      to: "2020-02-01T00:00:00.000Z",
    })
    expect(past).toMatchObject({
      orderCount: 0,
      orderStatusCounts: {
        PENDING_PAYMENT: 0,
        PAID: 0,
        ACCEPTED: 0,
        READY_FOR_DISPATCH: 0,
        DISPATCHED: 0,
        DELIVERED: 0,
        COMPLETED: 0,
        CANCELLED: 0,
        DISPUTED: 0,
        REFUNDED: 0,
      },
      grossSales: "0.0000",
      sellerFees: "0.0000",
      netPayout: "0.0000",
      bestSellers: [],
      nextCursor: null,
    })

    for (const account of [buyer, outsider]) {
      await expect(merchant(account)).rejects.toMatchObject({
        code: "NOT_FOUND",
        statusCode: 404,
      })
    }
  })

  it("derives caller-only rider performance from recorded timestamps, ledger earnings and D-04-09 ratings", async () => {
    const result = await riderPerformance(rider)
    expect(result.riderAccountId).toBe(rider.accountId)
    expect(result).toMatchObject({
      from: periodFrom,
      to: periodTo,
      currency: "NGN",
      completedDeliveries: 3,
      onTimeDeliveries: 2,
      onTimeRate: 0.6667,
      ratingCount: 3,
      ratingAverage: 4,
      totalEarnings: "1680.0000",
      nextCursor: null,
    })
    expect(result.deliveries).toHaveLength(3)
    expect(result.deliveries.map((item) => item.deliveryId)).toEqual([
      deliveryErrandId,
      deliveryOrder2Id,
      deliveryOrder1Id,
    ])
    expect(result.deliveries).toEqual([
      expect.objectContaining({
        deliveryId: deliveryErrandId,
        contextType: "errand",
        contextId: errandId,
        onTime: true,
      }),
      expect.objectContaining({
        deliveryId: deliveryOrder2Id,
        contextType: "order",
        contextId: order2Id,
        onTime: false,
      }),
      expect.objectContaining({
        deliveryId: deliveryOrder1Id,
        contextType: "order",
        contextId: order1Id,
        onTime: true,
      }),
    ])
    const serialised = JSON.stringify(result)
    expect(serialised).not.toContain(buyer.accountId)
    expect(serialised).not.toContain(seller.accountId)
    expect(serialised).not.toContain("Marina Road")
    expect(serialised).not.toContain("+2348000000000")
    expect(serialised).not.toContain("proof")

    const riderLedger = await db.query<{ net: string }>(
      `select coalesce(sum(p.amount), 0)::numeric(20, 4)::text as net
         from finance.split_settlements ss
         join finance.postings p on p.entry_id = ss.release_entry_id
         join finance.ledger_accounts la on la.id = p.ledger_account_id
        where ss.status = 'released'
          and ss.rider_account_id = $1
          and p.direction = 'debit'
          and la.kind = 'user_wallet'
          and la.owner_id = $1
          and ss.released_at >= $2::timestamptz
          and ss.released_at < $3::timestamptz`,
      [rider.accountId, periodFrom, periodTo],
    )
    expect(riderLedger.rows[0]!.net).toBe(result.totalEarnings)

    const firstPage = await riderPerformance(rider, { limit: 2 })
    expect(firstPage.deliveries.map((item) => item.deliveryId)).toEqual([
      deliveryErrandId,
      deliveryOrder2Id,
    ])
    expect(firstPage.nextCursor).not.toBeNull()
    const secondPage = await riderPerformance(rider, {
      limit: 2,
      cursor: firstPage.nextCursor!,
    })
    expect(secondPage.deliveries.map((item) => item.deliveryId)).toEqual([deliveryOrder1Id])
    expect(secondPage.nextCursor).toBeNull()

    const other = await riderPerformance(otherRider)
    expect(other).toMatchObject({
      riderAccountId: otherRider.accountId,
      completedDeliveries: 0,
      onTimeDeliveries: 0,
      onTimeRate: null,
      ratingCount: 0,
      ratingAverage: null,
      totalEarnings: "0.0000",
      deliveries: [],
      nextCursor: null,
    })

    for (const account of [buyer, seller, outsider]) {
      await expect(riderPerformance(account)).rejects.toMatchObject({
        code: "NOT_FOUND",
        statusCode: 404,
      })
    }
  })

  it("rejects invalid periods, limits and cursors before querying analytics data", async () => {
    const invalidInputs = [
      { from: periodTo, to: periodFrom },
      { from: periodFrom, to: periodFrom },
      { from: "not-a-date", to: periodTo },
      {
        from: "2026-01-01T00:00:00.000Z",
        to: "2027-01-03T00:00:00.000Z",
      },
      { limit: 0 },
      { limit: 101 },
      { limit: 1.5 },
      { cursor: "not-a-valid-cursor" },
    ]
    for (const invalid of invalidInputs) {
      await expect(merchant(seller, invalid), JSON.stringify(invalid)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
      await expect(riderPerformance(rider, invalid), JSON.stringify(invalid)).rejects.toMatchObject(
        {
          code: "VALIDATION_FAILED",
          statusCode: 400,
        },
      )
    }
  })
})
