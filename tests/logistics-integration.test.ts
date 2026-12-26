import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  MarketCartService,
  MarketCheckoutService,
  MarketOrdersService,
  type MarketDistanceProvider,
} from "../server/src/modules/market"
import { ErrandsService } from "../server/src/modules/errands"
import {
  LogisticsProviderService,
  LogisticsRequestPoolService,
} from "../server/src/modules/logistics"
import { staticGeo } from "./helpers/errands-harness"

/**
 * Logistics provider profile and shared request pool integration against
 * PostgreSQL 17 with every migration applied (EP-04-015). Skipped when no
 * test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_logistics_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-logistics-integration",
}

const STORE_ID = "01900000-0000-7000-8000-00000000c001"
const PRODUCT_ID = "01900000-0000-7000-8000-00000000c002"
const CATEGORY_ID = "01900000-0000-7000-8000-00000000c003"

const deliveryAddress = {
  recipientName: "Amara Diallo",
  phone: "+2348000000000",
  addressLine1: "12 Marina Road",
  city: "Lagos",
  state: "Lagos",
  country: "NG" as const,
}

const errandPickup = {
  recipientName: "Tunde Bakare",
  phone: "+2348000000001",
  addressLine1: "15 Adeola Odeku Street",
  city: "Lagos",
  state: "Lagos",
  country: "NG" as const,
}

const errandDropoff = {
  recipientName: "Ngozi Eze",
  phone: "+2348000000002",
  addressLine1: "22 Gimbiya Street",
  city: "Abuja",
  state: "FCT",
  country: "NG" as const,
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
let provider: Account
let pendingProvider: Account
let tierZeroProvider: Account
let inactiveProvider: Account
let noPayoutProvider: Account

const distanceProvider: MarketDistanceProvider = {
  async resolveDistance() {
    return { distanceKm: "5.000" }
  },
}

function adapterFor(role: "hivorr_api" | "hivorr_worker") {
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

function marketServices() {
  const database = adapterFor("hivorr_api")
  const cart = new MarketCartService(database)
  const checkout = new MarketCheckoutService(database, cart, distanceProvider)
  const orders = new MarketOrdersService(database, checkout)
  return { cart, checkout, orders }
}

function errandsService() {
  return new ErrandsService(adapterFor("hivorr_api"), staticGeo(5_000).service)
}

function providerService() {
  return new LogisticsProviderService(adapterFor("hivorr_api"))
}

function poolService() {
  return new LogisticsRequestPoolService(adapterFor("hivorr_api"))
}

function actorFor(account: Account) {
  return { accountId: account.accountId, userId: account.userId, context }
}

async function seedAccount(
  label: string,
  options: {
    readonly kycTier?: "tier_0" | "tier_1"
    readonly activities?: readonly string[]
    readonly approvedLanes?: readonly string[]
  } = {},
): Promise<Account> {
  const email = `logistics-${label}-${RUN}@example.test`
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier) values ($1, $2) returning id",
    [`Logistics ${label}`, options.kycTier ?? "tier_1"],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, email],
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
  for (const lane of options.approvedLanes ?? []) {
    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'APPROVED')`,
      [accountId, lane],
    )
  }
  return { accountId, userId }
}

async function countAudits(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function transitionOrderToReady(orderId: string): Promise<void> {
  await db.query("update market.orders set status = 'PAID' where id = $1", [orderId])
  await db.query("update market.orders set status = 'ACCEPTED' where id = $1", [orderId])
  await db.query("update market.orders set status = 'READY_FOR_DISPATCH' where id = $1", [orderId])
}

let buyerOrderId = ""
let buyerOrderUpdatedAt = ""
let buyerErrandId = ""
let providerOwnOrderId = ""
let providerOwnErrandId = ""
let providerProfileId = ""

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

  buyer = await seedAccount("Buyer", {
    activities: ["market.buy", "errands.request"],
  })
  seller = await seedAccount("Seller", {
    activities: ["market.sell"],
    approvedLanes: ["identity", "seller"],
  })
  provider = await seedAccount("Provider", {
    activities: ["logistics.provide", "errands.request", "market.buy"],
    approvedLanes: ["identity", "logistics"],
  })
  pendingProvider = await seedAccount("Pending", {
    activities: ["logistics.provide"],
  })
  tierZeroProvider = await seedAccount("TierZero", {
    kycTier: "tier_0",
    activities: ["logistics.provide"],
    approvedLanes: ["identity", "logistics"],
  })
  inactiveProvider = await seedAccount("Inactive", {
    activities: [],
    approvedLanes: ["identity", "logistics"],
  })
  noPayoutProvider = await seedAccount("NoPayout", {
    activities: ["logistics.provide"],
    approvedLanes: ["identity", "logistics"],
  })

  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', 'Logistics Provider', 'logistics provider',
             decode(repeat('ab', 32), 'hex'), 'test-key', '1234',
             repeat('a', 64), 'verified', now())`,
    [provider.accountId],
  )

  await db.query(
    `insert into market.delivery_fee_configurations
       (id, currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
        rider_share_bps, effective_from)
     values ('01900000-0000-7000-8000-00000000c101', 'NGN', 500.0000, 3.000,
             100.0000, 5.000, 50.0000, 8000, '2026-01-01T00:00:00.000Z')`,
  )
  await db.query(
    `insert into market.seller_commission_configurations
       (id, seller_commission_bps, currency, effective_from)
     values ('01900000-0000-7000-8000-00000000c102', 0, 'NGN', '2026-01-01T00:00:00.000Z')`,
  )
  await db.query(
    `insert into market.stores (id, owner_account_id, name, description)
     values ($1, $2, 'Order Store', 'Synthetic logistics store')`,
    [STORE_ID, seller.accountId],
  )
  await db.query(
    `insert into market.products
       (id, store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, $3, 'Indigo Basket', 'Handwoven storage basket', $4,
             25000.0000, 'NGN', 1.500, 'ZURI-LOG-001', 'PUBLISHED', now())`,
    [PRODUCT_ID, STORE_ID, seller.accountId, CATEGORY_ID],
  )
  await db.query(
    `insert into market.inventory (product_id, store_id, available_quantity)
     select id, store_id, 20 from market.products where id = $1`,
    [PRODUCT_ID],
  )

  pool = new Pool({ connectionString: url.toString(), max: 8 })
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("logistics provider and shared request pool integration", () => {
  it("creates a provider profile with availability history and in-transaction audit", async () => {
    const service = providerService()
    const providerActor = actorFor(provider)
    await expect(service.getProfile(providerActor)).resolves.toBeNull()

    const created = await service.createProfile({
      ...providerActor,
      displayName: "  Kemi Adisa  ",
      serviceAreaText: "Lagos Island",
      transportType: "MOTORCYCLE",
      availability: "AVAILABLE",
    })
    providerProfileId = created.id
    expect(created).toMatchObject({
      accountId: provider.accountId,
      displayName: "Kemi Adisa",
      serviceAreaText: "Lagos Island",
      transportType: "MOTORCYCLE",
      availability: "AVAILABLE",
      active: true,
    })
    const storedProfile = await db.query<{
      account_id: string
      active: boolean
      display_name: string
    }>("select account_id, active, display_name from logistics.provider_profiles where id = $1", [
      created.id,
    ])
    expect(storedProfile.rows[0]).toEqual({
      account_id: provider.accountId,
      active: true,
      display_name: "Kemi Adisa",
    })

    const busy = await service.updateAvailability({
      ...providerActor,
      availability: "BUSY",
      ifMatch: `"${created.updatedAt}"`,
    })
    expect(busy.availability).toBe("BUSY")
    const backAvailable = await service.updateProfile({
      ...providerActor,
      displayName: "Kemi Adeyemi",
      serviceAreaText: "Lagos Mainland",
      transportType: "CAR",
      availability: "AVAILABLE",
      ifMatch: `"${busy.updatedAt}"`,
    })
    expect(backAvailable).toMatchObject({
      displayName: "Kemi Adeyemi",
      serviceAreaText: "Lagos Mainland",
      transportType: "CAR",
      availability: "AVAILABLE",
      active: true,
    })

    const events = await db.query<{
      availability: string
      previous_availability: string | null
      provider_account_id: string
      actor_account_id: string
    }>(
      `select availability, previous_availability, provider_account_id, actor_account_id
         from logistics.provider_availability_events
        where provider_profile_id = $1
        order by occurred_at asc, id asc`,
      [created.id],
    )
    expect(events.rows).toEqual([
      {
        availability: "AVAILABLE",
        previous_availability: null,
        provider_account_id: provider.accountId,
        actor_account_id: provider.accountId,
      },
      {
        availability: "BUSY",
        previous_availability: "AVAILABLE",
        provider_account_id: provider.accountId,
        actor_account_id: provider.accountId,
      },
      {
        availability: "AVAILABLE",
        previous_availability: "BUSY",
        provider_account_id: provider.accountId,
        actor_account_id: provider.accountId,
      },
    ])

    expect(await countAudits("logistics.provider_profile_created", created.id)).toBe(1)
    expect(await countAudits("logistics.provider_availability_updated", created.id)).toBe(1)
    expect(await countAudits("logistics.provider_profile_updated", created.id)).toBe(1)
    const auditRows = await db.query<{
      action: string
      capability: string | null
      before_summary: Record<string, unknown> | null
      after_summary: Record<string, unknown> | null
      actor_id: string | null
    }>(
      `select action, capability, before_summary, after_summary, actor_id
         from platform.audit_log
        where target_type = 'provider_profile' and target_id = $1
        order by occurred_at asc, id asc`,
      [created.id],
    )
    expect(auditRows.rows).toHaveLength(3)
    for (const row of auditRows.rows) {
      expect(row.actor_id).toBe(provider.userId)
      expect(row.capability).toBe("logistics.pool.browse")
      expect(row.after_summary).toMatchObject({ active: true, hasServiceArea: true })
    }
    expect(JSON.stringify(auditRows.rows)).not.toContain("Lagos Island")
    expect(JSON.stringify(auditRows.rows)).not.toContain("Lagos Mainland")

    // Client-owned object fields are rejected at the HTTP boundary by the
    // strict shared request schema (covered by logistics-api tests); the
    // service uses only the session-derived trusted actor account.
  })

  it("places a Buy order with snapshot quote fields and projects it with errands safely", async () => {
    const { cart, orders } = marketServices()
    await cart.addItem({
      ...actorFor(buyer),
      productId: PRODUCT_ID,
      quantity: 2,
    })
    const buyerOrder = await orders.placeOrder({
      ...actorFor(buyer),
      deliveryAddress,
      idempotencyKey: "logistics-order-buyer-0001",
      requestHash: "logistics-order-buyer-hash",
    })
    buyerOrderId = buyerOrder.id
    buyerOrderUpdatedAt = buyerOrder.updatedAt
    expect(buyerOrder).toMatchObject({
      status: "PENDING_PAYMENT",
      itemSubtotal: "50000.0000",
      deliveryFee: "700.0000",
      buyerPayment: "50700.0000",
      currency: "NGN",
    })
    const snapshot = await db.query<{
      delivery_distance_km: string
      delivery_weight_kg: string
      pickup_area: string
      delivery_fee: string
      quoted_rider_payout: string
    }>(
      `select delivery_distance_km::text, delivery_weight_kg::text, pickup_area,
              delivery_fee::text, quoted_rider_payout::text
         from market.orders where id = $1`,
      [buyerOrderId],
    )
    expect(snapshot.rows[0]).toEqual({
      delivery_distance_km: "5.000",
      delivery_weight_kg: "3.000",
      pickup_area: "Order Store",
      delivery_fee: "700.0000",
      quoted_rider_payout: "560.0000",
    })
    await transitionOrderToReady(buyerOrderId)

    // The provider's own Buy order must never appear in its pool.
    await cart.addItem({ ...actorFor(provider), productId: PRODUCT_ID, quantity: 1 })
    const ownOrder = await orders.placeOrder({
      ...actorFor(provider),
      deliveryAddress: { ...deliveryAddress, addressLine1: "9 Private Street" },
      idempotencyKey: "logistics-order-provider-own-0001",
      requestHash: "logistics-order-provider-own-hash",
    })
    providerOwnOrderId = ownOrder.id
    await transitionOrderToReady(providerOwnOrderId)

    const errands = errandsService()
    const draft = await errands.create({
      ...actorFor(buyer),
      title: "Pick up sealed documents",
      description: "Collect the sealed envelope from reception and deliver it.",
      pickupAddress: errandPickup,
      dropoffAddress: errandDropoff,
      weightKg: "1.500",
    })
    const submitted = await errands.submit({ ...actorFor(buyer), errandId: draft.id })
    buyerErrandId = submitted.id
    expect(submitted).toMatchObject({
      status: "SUBMITTED",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      distanceKm: "5.000",
    })

    // Provider's own errand must never appear in its pool either.
    const ownErrandDraft = await errands.create({
      ...actorFor(provider),
      title: "Provider own request",
      description: "This request is owned by the provider account.",
      pickupAddress: errandPickup,
      dropoffAddress: errandDropoff,
      weightKg: "2.000",
    })
    const ownErrand = await errands.submit({
      ...actorFor(provider),
      errandId: ownErrandDraft.id,
    })
    providerOwnErrandId = ownErrand.id

    const pool = poolService()
    const page = await pool.browse({ ...actorFor(provider), limit: 10 })
    expect(page.data).toHaveLength(2)
    expect(new Set(page.data.map((item) => `${item.kind}:${item.id}`))).toEqual(
      new Set([`delivery:${buyerOrderId}`, `errand:${buyerErrandId}`]),
    )
    const deliveryItem = page.data.find((item) => item.kind === "delivery")
    expect(deliveryItem).toEqual({
      id: buyerOrderId,
      kind: "delivery",
      pickupArea: "Order Store",
      dropoffArea: "Lagos, Lagos",
      itemSummary: "2x Indigo Basket",
      weightKg: "3.000",
      distanceKm: "5.000",
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      expiresAt: null,
      createdAt: expect.any(String),
    })
    const errandItem = page.data.find((item) => item.kind === "errand")
    expect(errandItem).toEqual({
      id: buyerErrandId,
      kind: "errand",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Abuja, FCT",
      itemSummary: "Pick up sealed documents",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
      expiresAt: null,
      createdAt: expect.any(String),
    })
    const serialized = JSON.stringify(page)
    for (const privateValue of [
      deliveryAddress.addressLine1,
      deliveryAddress.phone,
      deliveryAddress.recipientName,
      "9 Private Street",
      errandPickup.addressLine1,
      errandPickup.phone,
      errandPickup.recipientName,
      errandDropoff.addressLine1,
      "Collect the sealed envelope",
      buyer.accountId,
      seller.accountId,
      providerOwnOrderId,
      providerOwnErrandId,
      "Provider own request",
    ]) {
      expect(serialized).not.toContain(privateValue)
    }

    const firstPage = await pool.browse({ ...actorFor(provider), limit: 1 })
    expect(firstPage.data).toHaveLength(1)
    expect(firstPage.page.hasMore).toBe(true)
    expect(firstPage.page.nextCursor).not.toBeNull()
    const secondPage = await pool.browse({
      ...actorFor(provider),
      limit: 1,
      cursor: firstPage.page.nextCursor!,
    })
    expect(secondPage.data).toHaveLength(1)
    expect(secondPage.page).toEqual({ hasMore: false, nextCursor: null })
    expect(
      new Set([...firstPage.data, ...secondPage.data].map((item) => `${item.kind}:${item.id}`)),
    ).toEqual(new Set([`delivery:${buyerOrderId}`, `errand:${buyerErrandId}`]))

    const errandsOnly = await pool.browse({ ...actorFor(provider), kind: "errand", limit: 10 })
    expect(errandsOnly.data.map((item) => `${item.kind}:${item.id}`)).toEqual([
      `errand:${buyerErrandId}`,
    ])
    const deliveryOnly = await pool.browse({ ...actorFor(provider), kind: "delivery", limit: 10 })
    expect(deliveryOnly.data.map((item) => `${item.kind}:${item.id}`)).toEqual([
      `delivery:${buyerOrderId}`,
    ])
    expect(buyerOrderUpdatedAt).toBeTruthy()
  })

  it("denies unapproved, unverified, tier_0 and inactive providers and checks payout acceptance eligibility", async () => {
    const pool = poolService()
    await expect(pool.browse({ ...actorFor(pendingProvider), limit: 10 })).rejects.toMatchObject({
      code: "VERIFICATION_REQUIRED",
      statusCode: 403,
    })
    await expect(pool.browse({ ...actorFor(tierZeroProvider), limit: 10 })).rejects.toMatchObject({
      code: "KYC_REQUIRED",
      statusCode: 403,
    })
    await expect(pool.browse({ ...actorFor(inactiveProvider), limit: 10 })).rejects.toMatchObject({
      code: "ACTIVITY_INACTIVE",
      statusCode: 403,
    })

    // Provider without a payout destination can browse the pool but is not
    // acceptance-eligible yet; tier_0 is denied before any earnings/acceptance.
    const visible = await pool.browse({ ...actorFor(noPayoutProvider), limit: 10 })
    // This provider is unrelated to all four requests (two Buy orders and two
    // errands): visibility does not require the payout destination, acceptance does.
    expect(visible.data).toHaveLength(4)
    const service = providerService()
    await expect(service.getAcceptanceEligibility(actorFor(noPayoutProvider))).resolves.toEqual({
      eligible: false,
      exclusionReasons: ["PAYOUT_DESTINATION_REQUIRED"],
    })
    await expect(service.getAcceptanceEligibility(actorFor(tierZeroProvider))).resolves.toEqual({
      eligible: false,
      exclusionReasons: ["KYC_REQUIRED", "PAYOUT_DESTINATION_REQUIRED"],
    })
    await expect(service.getAcceptanceEligibility(actorFor(provider))).resolves.toEqual({
      eligible: true,
      exclusionReasons: [],
    })

    const notFound = await pool
      .browse({
        ...actorFor(pendingProvider),
        limit: 10,
      })
      .catch((error) => error)
    expect(notFound).toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
  })

  it("enforces owner-only RLS and append-only/retain constraints on logistics tables", async () => {
    const connection = await pool.connect()
    try {
      await connection.query("begin")
      await connection.query("set local role hivorr_api")
      await connection.query("select platform.set_identity_context($1, $2)", [
        pendingProvider.accountId,
        pendingProvider.userId,
      ])
      const hidden = await connection.query(
        "select count(*)::int as count from logistics.provider_profiles where id = $1",
        [providerProfileId],
      )
      expect(hidden.rows[0].count).toBe(0)
      const hiddenUpdate = await connection.query(
        "update logistics.provider_profiles set display_name = 'Hijack' where id = $1",
        [providerProfileId],
      )
      expect(hiddenUpdate.rowCount).toBe(0)
      const hiddenEvents = await connection.query(
        "select count(*)::int as count from logistics.provider_availability_events",
      )
      expect(hiddenEvents.rows[0].count).toBe(0)
      await connection.query("rollback")

      await connection.query("reset role")
      await connection.query("begin")
      let eventUpdateRejected = false
      await connection.query("savepoint logistics_event_append_guard")
      try {
        await connection.query(
          "update logistics.provider_availability_events set availability = 'OFFLINE' where provider_profile_id = $1",
          [providerProfileId],
        )
      } catch (error) {
        eventUpdateRejected =
          (error as { code?: string }).code === "42501" &&
          String((error as Error).message).includes("logistics_record_append_only")
        await connection.query("rollback to savepoint logistics_event_append_guard")
      }
      expect(eventUpdateRejected).toBe(true)

      let profileDeleteRejected = false
      await connection.query("savepoint logistics_profile_retain_guard")
      try {
        await connection.query("delete from logistics.provider_profiles where id = $1", [
          providerProfileId,
        ])
      } catch (error) {
        profileDeleteRejected =
          (error as { code?: string }).code === "42501" &&
          String((error as Error).message).includes("logistics_record_retained")
        await connection.query("rollback to savepoint logistics_profile_retain_guard")
      }
      expect(profileDeleteRejected).toBe(true)
      await connection.query("rollback")
    } finally {
      connection.release()
    }
  })
})
