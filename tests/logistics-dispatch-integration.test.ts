import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  GeoProviderError,
  GeoService,
  computeGeoDistance,
  computeGeoRadius,
  type GeoProvider,
} from "../server/src/modules/platform"
import {
  LogisticsAssignmentExpiryService,
  LogisticsAssignmentService,
  LogisticsDispatchService,
  LogisticsRequestPoolService,
} from "../server/src/modules/logistics"
import { OutboxHandlers, type OutboxEvent } from "../server/src/worker/outbox"
import { registerLogisticsDispatchHandlers } from "../server/src/worker/logistics-dispatch-handler"
import type { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"

/**
 * Geo-radius broadcast dispatch, assignment and expiry integration against
 * PostgreSQL 17 with every migration applied (EP-04-020). Skipped when no
 * test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_dispatch_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-dispatch-integration",
  correlationId: "corr-dispatch-integration",
}

interface Account {
  accountId: string
  userId: string
}

interface OrderRow {
  status: string
  rider_account_id: string | null
  dispatched_at: string | Date | null
}

interface AssignmentRow {
  id: string
  context_type: string
  context_id: string
  provider_account_id: string
  requester_account_id: string
  seller_account_id: string | null
  status: string
  offered_at: string | Date
  expires_at: string | Date | null
  accepted_at: string | Date | null
  cancelled_at: string | Date | null
}

interface OutboxRow {
  id: string
  event_type: string
  aggregate_type: string
  aggregate_id: string
  payload: Record<string, unknown>
  available_at: string | Date
}

let admin: Client
let db: Client
let pool: Pool
let storeId = ""
let productId = ""

let buyer: Account
let seller: Account
let outsider: Account
let pNear: Account
let pFar: Account
let pBusy: Account
let pPending: Account
let pTier0: Account
let pNoPayout: Account
let pOutOfArea: Account
let pOutOfRadius: Account
let pInactive: Account

const geoState = { outage: false }

const GEO_COORDINATES: Record<string, { latitude: number; longitude: number }> = {
  "Lagos, Lagos": { latitude: 6.45, longitude: 3.39 },
  "Lagos Island": { latitude: 6.45, longitude: 3.4 },
  "Lagos Mainland": { latitude: 6.47, longitude: 3.39 },
  "Lagos Outer": { latitude: 6.55, longitude: 3.39 },
  Abuja: { latitude: 9.0765, longitude: 7.3986 },
}

const geoProvider: GeoProvider = {
  provider: "fake",
  configured: true,
  async geocode(query: { address: string }) {
    if (geoState.outage) throw new GeoProviderError("UPSTREAM_UNAVAILABLE")
    const coordinate = GEO_COORDINATES[query.address]
    if (!coordinate) throw new GeoProviderError("INVALID_RESPONSE")
    return {
      results: [
        {
          formattedAddress: query.address,
          coordinate,
          placeId: null,
        },
      ],
    }
  },
  async distance(query: {
    from: { latitude: number; longitude: number }
    to: { latitude: number; longitude: number }
  }) {
    if (geoState.outage) throw new GeoProviderError("UPSTREAM_UNAVAILABLE")
    return { distanceMetres: computeGeoDistance(query).distanceMetres }
  },
  async radius(input: Parameters<typeof computeGeoRadius>[0]) {
    if (geoState.outage) throw new GeoProviderError("TIMEOUT")
    return computeGeoRadius(input)
  },
  async staticMap() {
    return {
      url: "https://geo.fake.invalid/dispatch-static-map.png",
      expiresAt: null,
    }
  },
}
const geoService = new GeoService(geoProvider)

const POD_CONFIRMATION_KEY = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD="

function apiConfig(offerTtlSeconds = 120): ApiConfig {
  return {
    dispatch: { radiusMetres: 5_000, offerTtlSeconds },
    podConfirmation: { key: POD_CONFIRMATION_KEY, keyId: "v1" },
  } as unknown as ApiConfig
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

function dispatchService(offerTtlSeconds = 120) {
  return new LogisticsDispatchService(
    adapterFor("hivorr_api"),
    geoService,
    apiConfig(offerTtlSeconds),
  )
}

function assignmentService() {
  return new LogisticsAssignmentService(adapterFor("hivorr_api"), geoService, apiConfig())
}

function expiryService() {
  return new LogisticsAssignmentExpiryService(adapterFor("hivorr_worker"))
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
    readonly kycTier?: string
    readonly status?: "active" | "suspended" | "closed"
    readonly activities?: readonly string[]
    readonly approvedLanes?: readonly string[]
  } = {},
): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier, status) values ($1, $2, $3) returning id",
    [`Dispatch ${label}`, options.kycTier ?? "tier_1", options.status ?? "active"],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `dispatch-${label}-${RUN}@example.test`],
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

async function seedPayout(account: Account, label: string) {
  const fingerprint = createHash("sha256")
    .update(`dispatch-payout-${label}-${account.accountId}-${RUN}`)
    .digest("hex")
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', 'Dispatch Provider', 'dispatch provider',
             decode(repeat('ab', 32), 'hex'), 'test-key', '1234',
             $2, 'verified', now())`,
    [account.accountId, fingerprint],
  )
}

async function seedProvider(
  label: string,
  options: {
    readonly kycTier?: string
    readonly status?: "active" | "suspended" | "closed"
    readonly activities?: readonly string[]
    readonly approvedLanes?: readonly string[]
    readonly payout?: boolean
    readonly serviceAreaText?: string
    readonly transportType?: string
    readonly availability?: string
  } = {},
): Promise<Account> {
  const account = await seedAccount(label, {
    kycTier: options.kycTier ?? "tier_1",
    status: options.status ?? "active",
    activities: ["logistics.provide", ...(options.activities ?? [])],
    approvedLanes: options.approvedLanes ?? ["identity", "logistics"],
  })
  if (options.payout !== false) await seedPayout(account, label)
  await db.query(
    `insert into logistics.provider_profiles
       (account_id, display_name, service_area_text, transport_type, availability)
     values ($1, $2, $3, $4, $5)`,
    [
      account.accountId,
      `Dispatch Provider ${label}`,
      options.serviceAreaText ?? "Lagos Island",
      options.transportType ?? "MOTORCYCLE",
      options.availability ?? "AVAILABLE",
    ],
  )
  return account
}

async function createReadyOrder(status: "READY_FOR_DISPATCH" | "ACCEPTED" = "READY_FOR_DISPATCH") {
  await db.query("begin")
  let orderId = ""
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address, delivery_distance_km, delivery_weight_kg,
          pickup_area, quoted_rider_payout)
       values ($1, $2, 25000.0000, 700.0000, 25700.0000, 'NGN', $3::jsonb,
               5.000, 1.500, 'Dispatch Store', 560.0000)
       returning id`,
      [
        buyer.accountId,
        storeId,
        JSON.stringify({
          recipientName: "Dispatch Buyer",
          phone: "+2348000000100",
          addressLine1: "1 Dispatch Way",
          city: "Lagos",
          state: "Lagos",
          country: "NG",
        }),
      ],
    )
    orderId = inserted.rows[0]!.id
    await db.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [orderId, productId],
    )
    await db.query("commit")
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
  await db.query("update market.orders set status = 'PAID' where id = $1", [orderId])
  if (status === "ACCEPTED") {
    await db.query("update market.orders set status = 'ACCEPTED' where id = $1", [orderId])
    return orderId
  }
  await db.query("update market.orders set status = 'ACCEPTED' where id = $1", [orderId])
  await db.query("update market.orders set status = 'READY_FOR_DISPATCH' where id = $1", [orderId])
  return orderId
}

async function createSubmittedErrand(): Promise<string> {
  const inserted = await db.query<{ id: string }>(
    `insert into errands.errand_requests
       (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
     values ($1, 'Dispatch sealed documents', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
     returning id`,
    [buyer.accountId],
  )
  const errandId = inserted.rows[0]!.id
  await db.query(
    `update errands.errand_requests
        set status = 'SUBMITTED',
            distance_km = 5.000,
            quoted_fee_amount = 700.0000,
            quoted_rider_payout = 560.0000
      where id = $1`,
    [errandId],
  )
  return errandId
}

async function assignmentsFor(contextType: string, contextId: string) {
  const result = await db.query<AssignmentRow>(
    `select id, context_type, context_id, provider_account_id, requester_account_id,
            seller_account_id, status, offered_at, expires_at, accepted_at, cancelled_at
       from logistics.assignments
      where context_type = $1 and context_id = $2
      order by provider_account_id asc`,
    [contextType, contextId],
  )
  return result.rows
}

async function insertOffer(input: {
  readonly contextType?: "order" | "errand"
  readonly contextId: string
  readonly providerAccountId: string
  readonly requesterAccountId: string
  readonly sellerAccountId: string | null
  readonly offeredAt?: string
  readonly expiresAt?: string
}): Promise<string> {
  const result = await db.query<{ id: string }>(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, expires_at)
     values ($1, $2, $3, $4, $5, 'OFFERED',
             coalesce($6::timestamptz, now()),
             coalesce($7::timestamptz, now() + interval '2 minutes'))
     returning id`,
    [
      input.contextType ?? "order",
      input.contextId,
      input.providerAccountId,
      input.requesterAccountId,
      input.sellerAccountId,
      input.offeredAt ?? null,
      input.expiresAt ?? null,
    ],
  )
  return result.rows[0]!.id
}

async function outboxForContext(contextId: string) {
  const result = await db.query<OutboxRow>(
    `select id, event_type, aggregate_type, aggregate_id, payload, available_at
       from platform.outbox
      where payload->>'contextId' = $1
      order by occurred_at asc, id asc`,
    [contextId],
  )
  return result.rows
}

async function auditCount(action: string, targetId: string) {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function auditRows(action: string, targetId: string) {
  const result = await db.query<{
    actor_type: string
    actor_id: string | null
    capability: string | null
    before_summary: Record<string, unknown> | null
    after_summary: Record<string, unknown> | null
  }>(
    `select actor_type, actor_id, capability, before_summary, after_summary
       from platform.audit_log
      where action = $1 and target_id = $2
      order by occurred_at asc, id asc`,
    [action, targetId],
  )
  return result.rows
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

let orderOneId = ""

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

  buyer = await seedProvider("buyer", {
    activities: ["market.buy", "errands.request"],
    serviceAreaText: "Lagos Island",
    transportType: "MOTORCYCLE",
  })
  seller = await seedAccount("seller", {
    activities: ["market.sell"],
    approvedLanes: ["identity", "seller"],
  })
  outsider = await seedAccount("outsider", {
    activities: ["market.buy"],
    approvedLanes: ["identity"],
  })
  pNear = await seedProvider("near", {
    serviceAreaText: "Lagos Island",
    transportType: "MOTORCYCLE",
  })
  pFar = await seedProvider("far", {
    serviceAreaText: "Lagos Mainland",
    transportType: "CAR",
  })
  pBusy = await seedProvider("busy", {
    serviceAreaText: "Lagos Island",
    availability: "BUSY",
  })
  pPending = await seedProvider("pending", {
    approvedLanes: ["identity"],
  })
  pTier0 = await seedProvider("tier0", {
    kycTier: "tier_0",
  })
  pNoPayout = await seedProvider("no-payout", {
    payout: false,
  })
  pOutOfArea = await seedProvider("out-of-area", {
    serviceAreaText: "Abuja",
  })
  pOutOfRadius = await seedProvider("out-of-radius", {
    serviceAreaText: "Lagos Outer",
  })
  pInactive = await seedProvider("inactive", {
    status: "suspended",
  })

  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, 'Dispatch Store', 'Synthetic dispatch store')
     returning id`,
    [seller.accountId],
  )
  storeId = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, 'Dispatch Parcel', 'Synthetic dispatch product', $3,
             25000.0000, 'NGN', 1.500, 'DISPATCH-001', 'PUBLISHED', now())
     returning id`,
    [storeId, seller.accountId, "01900000-0000-7000-8000-00000000c003"],
  )
  productId = product.rows[0]!.id
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("geo-radius broadcast dispatch and assignment", () => {
  it("broadcasts deterministic eligible offers, exclusions, audit and outbox", async () => {
    orderOneId = await createReadyOrder()
    const service = dispatchService()
    const broadcast = await service.broadcast({
      ...actorFor(buyer),
      contextType: "order",
      contextId: orderOneId,
    })
    expect(broadcast.summary).toMatchObject({
      dispatchVersion: "ep04-v1",
      contextType: "order",
      contextId: orderOneId,
      rankedCount: 2,
      excludedCount: 8,
      offeredCount: 2,
    })
    const offeredAt = Date.parse(toIso((await assignmentsFor("order", orderOneId))[0]!.offered_at))
    expect(Date.parse(broadcast.summary.offerExpiresAt) - offeredAt).toBe(120_000)
    expect(broadcast.result.ranked.map((entry) => entry.providerAccountId)).toEqual([
      pNear.accountId,
      pFar.accountId,
    ])
    expect(broadcast.result.ranked.map((entry) => entry.rank)).toEqual([1, 2])
    expect(broadcast.result.ranked[0]!.distanceMetres).toBeLessThan(
      broadcast.result.ranked[1]!.distanceMetres,
    )

    const exclusions = new Map(
      broadcast.result.excluded.map((entry) => [entry.providerAccountId, entry.exclusionReasons]),
    )
    expect(exclusions.get(buyer.accountId)).toEqual(["SELF_REQUEST"])
    expect(exclusions.get(pBusy.accountId)).toEqual(["PROVIDER_UNAVAILABLE"])
    expect(exclusions.get(pPending.accountId)).toEqual(["LOGISTICS_NOT_APPROVED"])
    expect(exclusions.get(pTier0.accountId)).toEqual(["KYC_REQUIRED"])
    expect(exclusions.get(pNoPayout.accountId)).toEqual(["PAYOUT_DESTINATION_REQUIRED"])
    expect(exclusions.get(pOutOfArea.accountId)).toEqual(["SERVICE_AREA_MISMATCH", "OUT_OF_RADIUS"])
    expect(exclusions.get(pOutOfRadius.accountId)).toEqual(["OUT_OF_RADIUS"])
    expect(exclusions.get(pInactive.accountId)).toEqual(["ACCOUNT_INACTIVE"])

    const offers = await assignmentsFor("order", orderOneId)
    expect(offers.map((offer) => offer.provider_account_id)).toEqual([
      pNear.accountId,
      pFar.accountId,
    ])
    for (const offer of offers) {
      expect(offer).toMatchObject({
        context_type: "order",
        context_id: orderOneId,
        requester_account_id: buyer.accountId,
        seller_account_id: seller.accountId,
        status: "OFFERED",
        accepted_at: null,
        cancelled_at: null,
      })
      expect(Date.parse(toIso(offer.expires_at!)) - Date.parse(toIso(offer.offered_at))).toBe(
        120_000,
      )
    }

    const outbox = await outboxForContext(orderOneId)
    expect(outbox.map((event) => event.event_type).sort()).toEqual([
      "logistics.dispatch_offered",
      "logistics.dispatch_timeout_scheduled",
    ])
    const offeredEvent = outbox.find((event) => event.event_type === "logistics.dispatch_offered")!
    const timeoutEvent = outbox.find(
      (event) => event.event_type === "logistics.dispatch_timeout_scheduled",
    )!
    expect(offeredEvent.payload).toMatchObject({
      contextType: "order",
      contextId: orderOneId,
      dispatchVersion: "ep04-v1",
      rankedProviderAccountIds: [pNear.accountId, pFar.accountId],
      rankedCount: 2,
      excludedCount: 8,
      offeredCount: 2,
    })
    expect(offeredEvent.payload.offerExpiresAt).toBe(broadcast.summary.offerExpiresAt)
    expect(timeoutEvent.payload).toMatchObject({
      contextType: "order",
      contextId: orderOneId,
      offerExpiresAt: broadcast.summary.offerExpiresAt,
    })
    expect(toIso(timeoutEvent.available_at)).toBe(String(timeoutEvent.payload.offerExpiresAt))

    const audits = await auditRows("logistics.dispatch_offered", orderOneId)
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({
      actor_type: "user",
      actor_id: buyer.userId,
      capability: null,
    })
    expect(audits[0]!.after_summary).toMatchObject({
      contextType: "order",
      dispatchVersion: "ep04-v1",
      rankedCount: 2,
      excludedCount: 8,
      offeredCount: 2,
    })
    expect(JSON.stringify(audits)).not.toContain("Lagos Island")
    expect(JSON.stringify(audits)).not.toContain("Abuja")
    expect(JSON.stringify(audits)).not.toContain(pNear.accountId)

    const replay = await service.broadcast({
      ...actorFor(buyer),
      contextType: "order",
      contextId: orderOneId,
    })
    expect(replay.summary).toMatchObject({
      rankedCount: 2,
      excludedCount: 8,
      offeredCount: 0,
      offerExpiresAt: broadcast.summary.offerExpiresAt,
    })
    expect(await assignmentsFor("order", orderOneId)).toHaveLength(2)
    expect(await auditCount("logistics.dispatch_offered", orderOneId)).toBe(1)
    expect((await outboxForContext(orderOneId)).length).toBe(2)

    await expectFailure(
      service.broadcast({
        ...actorFor(outsider),
        contextType: "order",
        contextId: orderOneId,
      }),
      "NOT_FOUND",
      404,
    )

    const notReadyOrder = await createReadyOrder("ACCEPTED")
    await expectFailure(
      service.broadcast({
        ...actorFor(buyer),
        contextType: "order",
        contextId: notReadyOrder,
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    expect(await assignmentsFor("order", notReadyOrder)).toEqual([])
  })

  it("enforces assignment visibility, idempotent accept, single winner metadata and competing cancellation", async () => {
    const initialOffers = await assignmentsFor("order", orderOneId)
    const nearOffer = initialOffers.find((offer) => offer.provider_account_id === pNear.accountId)!
    const farOffer = initialOffers.find((offer) => offer.provider_account_id === pFar.accountId)!
    const service = assignmentService()

    const nearMine = await service.listMine(actorFor(pNear))
    expect(nearMine.map((assignment) => assignment.id)).toContain(nearOffer.id)
    expect(nearMine[0]).toMatchObject({
      contextType: "order",
      contextId: orderOneId,
      providerAccountId: pNear.accountId,
      status: "OFFERED",
    })
    const farMine = await service.listMine(actorFor(pFar))
    expect(farMine.map((assignment) => assignment.id)).toContain(farOffer.id)

    await expectFailure(
      service.getAssignment({ ...actorFor(pNear), assignmentId: farOffer.id }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      service.getAssignment({ ...actorFor(outsider), assignmentId: nearOffer.id }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      service.accept({ ...actorFor(outsider), assignmentId: nearOffer.id }),
      "NOT_FOUND",
      404,
    )

    const accepted = await service.accept({
      ...actorFor(pNear),
      assignmentId: nearOffer.id,
    })
    expect(accepted).toMatchObject({
      id: nearOffer.id,
      status: "ACCEPTED",
      providerAccountId: pNear.accountId,
      contextType: "order",
      contextId: orderOneId,
    })
    expect(accepted.acceptedAt).not.toBeNull()
    expect(accepted.cancelledAt).toBeNull()

    const order = await db.query<OrderRow>(
      "select status, rider_account_id, dispatched_at from market.orders where id = $1",
      [orderOneId],
    )
    expect(order.rows[0]).toMatchObject({
      status: "DISPATCHED",
      rider_account_id: pNear.accountId,
    })
    expect(order.rows[0]!.dispatched_at).not.toBeNull()
    const orderEvents = await db.query<{ status: string; actor_account_id: string }>(
      `select status, actor_account_id from market.order_events
        where order_id = $1 and status = 'DISPATCHED'`,
      [orderOneId],
    )
    expect(orderEvents.rows).toEqual([{ status: "DISPATCHED", actor_account_id: pNear.accountId }])

    const afterAccept = await assignmentsFor("order", orderOneId)
    const acceptedNear = afterAccept.find((offer) => offer.id === nearOffer.id)!
    const cancelledFar = afterAccept.find((offer) => offer.id === farOffer.id)!
    expect(acceptedNear.status).toBe("ACCEPTED")
    expect(toIso(acceptedNear.accepted_at!)).toBe(accepted.acceptedAt)
    expect(cancelledFar.status).toBe("CANCELLED")
    expect(cancelledFar.cancelled_at).not.toBeNull()

    const outbox = await outboxForContext(orderOneId)
    const acceptedEvent = outbox.find(
      (event) => event.event_type === "logistics.assignment_accepted",
    )
    expect(acceptedEvent?.payload).toMatchObject({
      assignmentId: nearOffer.id,
      contextType: "order",
      contextId: orderOneId,
      providerAccountId: pNear.accountId,
    })
    const cancelledEvent = outbox.find(
      (event) => event.event_type === "logistics.assignment_cancelled",
    )
    expect(cancelledEvent?.payload).toMatchObject({
      assignmentId: farOffer.id,
      contextType: "order",
      contextId: orderOneId,
      providerAccountId: pFar.accountId,
      reason: "ANOTHER_PROVIDER_ACCEPTED",
    })
    const acceptedAudits = await auditRows("logistics.assignment_accepted", nearOffer.id)
    expect(acceptedAudits).toHaveLength(1)
    expect(acceptedAudits[0]).toMatchObject({
      actor_type: "user",
      actor_id: pNear.userId,
      capability: "logistics.assignment.accept",
    })
    expect(acceptedAudits[0]!.before_summary).toEqual({ status: "OFFERED" })
    expect(acceptedAudits[0]!.after_summary).toMatchObject({
      status: "ACCEPTED",
      contextType: "order",
      contextId: orderOneId,
    })
    const cancelledAudits = await auditRows("logistics.assignment_cancelled", farOffer.id)
    expect(cancelledAudits).toHaveLength(1)
    expect(cancelledAudits[0]).toMatchObject({
      actor_type: "user",
      actor_id: pNear.userId,
      capability: "logistics.assignment.accept",
    })

    // Idempotent replay by the winning provider.
    const replay = await service.accept({ ...actorFor(pNear), assignmentId: nearOffer.id })
    expect(replay).toEqual(accepted)
    expect(await auditCount("logistics.assignment_accepted", nearOffer.id)).toBe(1)
    expect(await auditCount("logistics.assignment_cancelled", farOffer.id)).toBe(1)
    expect(
      (
        await db.query<{ count: number }>(
          `select count(*)::int as count from market.order_events
            where order_id = $1 and status = 'DISPATCHED'`,
          [orderOneId],
        )
      ).rows[0]!.count,
    ).toBe(1)
    expect((await outboxForContext(orderOneId)).length).toBe(outbox.length)

    // The cancelled competing provider gets a stable conflict and no events.
    await expectFailure(
      service.accept({ ...actorFor(pFar), assignmentId: farOffer.id }),
      "ASSIGNMENT_ALREADY_ACCEPTED",
      409,
    )
    expect((await outboxForContext(orderOneId)).length).toBe(outbox.length)
    expect(await auditCount("logistics.assignment_accepted", farOffer.id)).toBe(0)

    // An active assignment excludes the provider from later broadcasts.
    const orderThree = await createReadyOrder()
    const rebroadcast = await dispatchService().broadcast({
      ...actorFor(buyer),
      contextType: "order",
      contextId: orderThree,
    })
    expect(
      rebroadcast.result.excluded.find((entry) => entry.providerAccountId === pNear.accountId)
        ?.exclusionReasons,
    ).toContain("ALREADY_ASSIGNED")
    const orderThreeOffers = await assignmentsFor("order", orderThree)
    expect(orderThreeOffers.map((offer) => offer.provider_account_id)).toEqual([pFar.accountId])
  })

  it("allows exactly one of two concurrent provider acceptances to win", async () => {
    const concurrentA = await seedProvider("concurrent-a", {
      serviceAreaText: "Lagos Island",
      transportType: "MOTORCYCLE",
    })
    const concurrentB = await seedProvider("concurrent-b", {
      serviceAreaText: "Lagos Mainland",
      transportType: "CAR",
    })
    const orderId = await createReadyOrder()
    await dispatchService().broadcast({
      ...actorFor(buyer),
      contextType: "order",
      contextId: orderId,
    })
    const offers = await assignmentsFor("order", orderId)
    const offerA = offers.find((offer) => offer.provider_account_id === concurrentA.accountId)!
    const offerB = offers.find((offer) => offer.provider_account_id === concurrentB.accountId)!
    expect(offerA.status).toBe("OFFERED")
    expect(offerB.status).toBe("OFFERED")

    const service = assignmentService()
    const settled = await Promise.allSettled([
      service.accept({ ...actorFor(concurrentA), assignmentId: offerA.id }),
      service.accept({ ...actorFor(concurrentB), assignmentId: offerB.id }),
    ])
    const fulfilled = settled.filter((entry) => entry.status === "fulfilled")
    const rejected = settled.filter((entry) => entry.status === "rejected")
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "ASSIGNMENT_ALREADY_ACCEPTED",
      statusCode: 409,
    })
    const winner =
      settled[0].status === "fulfilled"
        ? { account: concurrentA, offer: offerA }
        : { account: concurrentB, offer: offerB }
    expect((fulfilled[0] as PromiseFulfilledResult<{ status: string }>).value.status).toBe(
      "ACCEPTED",
    )

    const finalOffers = await assignmentsFor("order", orderId)
    expect(finalOffers.filter((offer) => offer.status === "ACCEPTED")).toHaveLength(1)
    expect(finalOffers.find((offer) => offer.status === "ACCEPTED")?.provider_account_id).toBe(
      winner.account.accountId,
    )
    expect(finalOffers.filter((offer) => offer.status === "CANCELLED")).toHaveLength(
      finalOffers.length - 1,
    )
    expect(finalOffers.filter((offer) => offer.status === "OFFERED")).toEqual([])

    const order = await db.query<OrderRow>(
      "select status, rider_account_id from market.orders where id = $1",
      [orderId],
    )
    expect(order.rows[0]).toMatchObject({
      status: "DISPATCHED",
      rider_account_id: winner.account.accountId,
    })
    const dispatchedEvents = await db.query<{ count: number }>(
      `select count(*)::int as count from market.order_events
        where order_id = $1 and status = 'DISPATCHED'`,
      [orderId],
    )
    expect(dispatchedEvents.rows[0]!.count).toBe(1)
    const outbox = await outboxForContext(orderId)
    expect(
      outbox.filter((event) => event.event_type === "logistics.assignment_accepted"),
    ).toHaveLength(1)
    expect(
      outbox.find((event) => event.event_type === "logistics.assignment_accepted")?.payload,
    ).toMatchObject({
      assignmentId: winner.offer.id,
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      providerAccountId: winner.account.accountId,
    })
    expect(
      outbox.filter((event) => event.event_type === "logistics.assignment_cancelled"),
    ).toHaveLength(finalOffers.length - 1)
  })

  it("broadcasts submitted errands and links the winning provider on acceptance", async () => {
    const errandNear = await seedProvider("errand-near", {
      serviceAreaText: "Lagos Island",
    })
    const errandFar = await seedProvider("errand-far", {
      serviceAreaText: "Lagos Mainland",
    })
    const errandId = await createSubmittedErrand()
    const broadcast = await dispatchService().broadcast({
      ...actorFor(buyer),
      contextType: "errand",
      contextId: errandId,
    })
    expect(broadcast.summary).toMatchObject({
      contextType: "errand",
      contextId: errandId,
    })
    expect(broadcast.summary.rankedCount).toBeGreaterThanOrEqual(2)
    expect(broadcast.result.ranked.map((entry) => entry.providerAccountId)).toEqual(
      expect.arrayContaining([errandNear.accountId, errandFar.accountId]),
    )

    const offers = await assignmentsFor("errand", errandId)
    expect(offers.every((offer) => offer.seller_account_id === null)).toBe(true)
    expect(offers.every((offer) => offer.requester_account_id === buyer.accountId)).toBe(true)
    expect(offers.some((offer) => offer.provider_account_id === buyer.accountId)).toBe(false)
    const nearOffer = offers.find((offer) => offer.provider_account_id === errandNear.accountId)!
    expect(nearOffer.status).toBe("OFFERED")

    const service = assignmentService()
    const accepted = await service.accept({
      ...actorFor(errandNear),
      assignmentId: nearOffer.id,
    })
    expect(accepted).toMatchObject({
      id: nearOffer.id,
      status: "ACCEPTED",
      contextType: "errand",
      contextId: errandId,
      providerAccountId: errandNear.accountId,
    })
    const errand = await db.query<{
      status: string
      assigned_provider_account_id: string
    }>("select status, assigned_provider_account_id from errands.errand_requests where id = $1", [
      errandId,
    ])
    expect(errand.rows[0]).toEqual({
      status: "ASSIGNED",
      assigned_provider_account_id: errandNear.accountId,
    })
    const errandEvents = await db.query<{ status: string; actor_account_id: string }>(
      `select status, actor_account_id from errands.errand_events
        where errand_id = $1 and status = 'ASSIGNED'`,
      [errandId],
    )
    expect(errandEvents.rows).toEqual([
      { status: "ASSIGNED", actor_account_id: errandNear.accountId },
    ])
    const finalOffers = await assignmentsFor("errand", errandId)
    expect(finalOffers.filter((offer) => offer.status === "ACCEPTED")).toHaveLength(1)
    expect(finalOffers.filter((offer) => offer.status === "CANCELLED")).toHaveLength(
      finalOffers.length - 1,
    )
    const outbox = await outboxForContext(errandId)
    expect(outbox.map((event) => event.event_type)).toEqual(
      expect.arrayContaining([
        "logistics.dispatch_offered",
        "logistics.dispatch_timeout_scheduled",
        "logistics.assignment_accepted",
        "logistics.assignment_cancelled",
      ]),
    )
    expect(await auditCount("logistics.assignment_accepted", nearOffer.id)).toBe(1)

    const acceptedCountBefore = await auditCount("logistics.assignment_accepted", nearOffer.id)
    const replay = await service.accept({
      ...actorFor(errandNear),
      assignmentId: nearOffer.id,
    })
    expect(replay).toEqual(accepted)
    expect(await auditCount("logistics.assignment_accepted", nearOffer.id)).toBe(
      acceptedCountBefore,
    )
    expect((await outboxForContext(errandId)).length).toBe(outbox.length)
  })

  it("fails closed on geo outage while existing requests stay readable", async () => {
    const orderId = await createReadyOrder()
    geoState.outage = true
    try {
      await expectFailure(
        dispatchService().broadcast({
          ...actorFor(buyer),
          contextType: "order",
          contextId: orderId,
        }),
        "GEO_PROVIDER_UNAVAILABLE",
        503,
      )
      expect(await assignmentsFor("order", orderId)).toEqual([])
      expect(await outboxForContext(orderId)).toEqual([])
      expect(await auditCount("logistics.dispatch_offered", orderId)).toBe(0)

      const poolPage = await poolService().browse({
        ...actorFor(pFar),
        limit: 10,
      })
      expect(poolPage.data.length).toBeGreaterThan(0)
    } finally {
      geoState.outage = false
    }
  })

  it("expires offers idempotently through the worker handler with a reassignment hint", async () => {
    const orderId = await createReadyOrder()
    const broadcast = await dispatchService().broadcast({
      ...actorFor(buyer),
      contextType: "order",
      contextId: orderId,
    })
    const offers = await assignmentsFor("order", orderId)
    expect(offers.length).toBeGreaterThanOrEqual(2)

    const scheduled = await db.query<{
      id: string
      event_type: string
      aggregate_type: string
      aggregate_id: string
      payload: Record<string, unknown>
      occurred_at: string | Date
    }>(
      `select id, event_type, aggregate_type, aggregate_id, payload, occurred_at
         from platform.outbox
        where event_type = 'logistics.dispatch_timeout_scheduled'
          and aggregate_id = $1`,
      [orderId],
    )
    expect(scheduled.rows).toHaveLength(1)
    const row = scheduled.rows[0]!
    expect(row.payload).toEqual({
      contextType: "order",
      contextId: orderId,
      offerExpiresAt: broadcast.summary.offerExpiresAt,
    })
    const event: OutboxEvent = {
      id: row.id,
      eventType: row.event_type,
      aggregateType: row.aggregate_type,
      aggregateId: row.aggregate_id,
      payload: row.payload,
      occurredAt: toIso(row.occurred_at),
      attempts: 0,
    }
    const expiry = expiryService()
    const dispatcher = { handle: async () => undefined } as unknown as NotificationDispatcher
    const handlers = registerLogisticsDispatchHandlers(
      new OutboxHandlers(),
      dispatcher,
      expiry,
      "test",
    )
    const handler = handlers.get("logistics.dispatch_timeout_scheduled")!
    const handlerContext = { signal: new AbortController().signal, attempt: 1 }
    await handler(event, handlerContext)

    const expiredOffers = await assignmentsFor("order", orderId)
    expect(expiredOffers.every((offer) => offer.status === "EXPIRED")).toBe(true)
    const outbox = await outboxForContext(orderId)
    expect(
      outbox.filter((event) => event.event_type === "logistics.assignment_expired"),
    ).toHaveLength(offers.length)
    expect(
      outbox.filter((event) => event.event_type === "logistics.dispatch_reassignment_hint"),
    ).toHaveLength(1)
    const hintEvent = outbox.find(
      (event) => event.event_type === "logistics.dispatch_reassignment_hint",
    )!
    expect(hintEvent.payload).toMatchObject({
      contextType: "order",
      contextId: orderId,
      expiredCount: offers.length,
      offerExpiresAt: broadcast.summary.offerExpiresAt,
    })
    for (const offer of offers) {
      const expiredAudits = await auditRows("logistics.assignment_expired", offer.id)
      expect(expiredAudits).toHaveLength(1)
      expect(expiredAudits[0]).toMatchObject({
        actor_type: "system",
        actor_id: "00000000-0000-0000-0000-000000000000",
        capability: null,
      })
      expect(expiredAudits[0]!.after_summary).toMatchObject({
        status: "EXPIRED",
        contextType: "order",
        contextId: orderId,
      })
    }
    const hintAudits = await auditRows("logistics.dispatch_reassignment_hint", orderId)
    expect(hintAudits).toHaveLength(1)
    expect(hintAudits[0]).toMatchObject({
      actor_type: "system",
      capability: null,
    })
    expect(hintAudits[0]!.after_summary).toMatchObject({
      contextType: "order",
      contextId: orderId,
      expiredCount: offers.length,
      hint: "REASSIGNMENT_REQUIRED",
    })

    // Replaying the scheduled event after expiry is a no-op.
    await handler(event, handlerContext)
    expect(await outboxForContext(orderId)).toHaveLength(outbox.length)
    expect(await auditRows("logistics.dispatch_reassignment_hint", orderId)).toHaveLength(1)
    for (const offer of offers) {
      expect(await auditCount("logistics.assignment_expired", offer.id)).toBe(1)
    }
  })

  it("expires a due offer during accept and rejects acceptance deterministically", async () => {
    const expiryProvider = await seedProvider("expiry-provider", {
      serviceAreaText: "Lagos Island",
    })
    const orderId = await createReadyOrder()
    const offerId = await insertOffer({
      contextId: orderId,
      providerAccountId: expiryProvider.accountId,
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      offeredAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    })
    const service = assignmentService()
    await expectFailure(
      service.accept({ ...actorFor(expiryProvider), assignmentId: offerId }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const offer = (await assignmentsFor("order", orderId)).find((entry) => entry.id === offerId)!
    expect(offer.status).toBe("EXPIRED")
    const outbox = await outboxForContext(orderId)
    expect(outbox.map((event) => event.event_type).sort()).toEqual([
      "logistics.assignment_expired",
      "logistics.dispatch_reassignment_hint",
    ])
    expect(await auditCount("logistics.assignment_expired", offerId)).toBe(1)
    expect(await auditCount("logistics.dispatch_reassignment_hint", orderId)).toBe(1)
    expect(await auditCount("logistics.assignment_accepted", offerId)).toBe(0)

    await expectFailure(
      service.accept({ ...actorFor(expiryProvider), assignmentId: offerId }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    expect((await outboxForContext(orderId)).length).toBe(outbox.length)
    expect(await auditCount("logistics.assignment_expired", offerId)).toBe(1)
  })

  it("denies unapproved, KYC-ineligible, payout-less and self-dealing providers", async () => {
    const orderId = await createReadyOrder()
    const pendingOfferId = await insertOffer({
      contextId: orderId,
      providerAccountId: pPending.accountId,
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
    })
    const tier0OfferId = await insertOffer({
      contextId: orderId,
      providerAccountId: pTier0.accountId,
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
    })
    const noPayoutOfferId = await insertOffer({
      contextId: orderId,
      providerAccountId: pNoPayout.accountId,
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
    })
    const service = assignmentService()

    await expectFailure(service.listMine(actorFor(pPending)), "VERIFICATION_REQUIRED", 403)
    await expectFailure(service.listMine(actorFor(pTier0)), "KYC_REQUIRED", 403)
    await expect(service.listMine(actorFor(pNoPayout))).resolves.toEqual([
      expect.objectContaining({ id: noPayoutOfferId, status: "OFFERED" }),
    ])
    await expectFailure(
      service.getAssignment({ ...actorFor(pPending), assignmentId: pendingOfferId }),
      "VERIFICATION_REQUIRED",
      403,
    )
    await expectFailure(
      service.getAssignment({ ...actorFor(pTier0), assignmentId: tier0OfferId }),
      "KYC_REQUIRED",
      403,
    )
    await expectFailure(
      service.getAssignment({
        ...actorFor(pPending),
        assignmentId: (await assignmentsFor("order", orderOneId))[0]!.id,
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      service.accept({ ...actorFor(pPending), assignmentId: pendingOfferId }),
      "VERIFICATION_REQUIRED",
      403,
    )
    await expectFailure(
      service.accept({ ...actorFor(pTier0), assignmentId: tier0OfferId }),
      "KYC_REQUIRED",
      403,
    )
    await expectFailure(
      service.accept({ ...actorFor(pNoPayout), assignmentId: noPayoutOfferId }),
      "PAYOUT_ACCOUNT_REQUIRED",
      403,
    )

    const unchanged = await assignmentsFor("order", orderId)
    expect(unchanged.map((offer) => offer.status)).toEqual(["OFFERED", "OFFERED", "OFFERED"])
    expect(await outboxForContext(orderId)).toEqual([])
    expect(await auditCount("logistics.assignment_accepted", pendingOfferId)).toBe(0)
    expect(await auditCount("logistics.assignment_accepted", tier0OfferId)).toBe(0)
    expect(await auditCount("logistics.assignment_accepted", noPayoutOfferId)).toBe(0)

    const selfOrder = await createReadyOrder()
    let selfOfferRejected = false
    try {
      await insertOffer({
        contextId: selfOrder,
        providerAccountId: buyer.accountId,
        requesterAccountId: buyer.accountId,
        sellerAccountId: seller.accountId,
      })
    } catch (error) {
      selfOfferRejected = (error as { code?: string }).code === "23514"
    }
    expect(selfOfferRejected).toBe(true)
    expect(await assignmentsFor("order", selfOrder)).toEqual([])
  })

  it("paginates own assignments with a stable cursor and allows G0-09 continuation without offers", async () => {
    const service = assignmentService()
    const cancelledIds: string[] = []
    for (let index = 0; index < 3; index += 1) {
      const offerId = await insertOffer({
        contextId: `01900000-0000-7000-8000-00000000c39${index}`,
        providerAccountId: pNear.accountId,
        requesterAccountId: buyer.accountId,
        sellerAccountId: seller.accountId,
        offeredAt: `2026-12-23T10:0${index}:00.000Z`,
      })
      await db.query("update logistics.assignments set status = 'CANCELLED' where id = $1", [
        offerId,
      ])
      cancelledIds.push(offerId)
    }

    const seen: string[] = []
    let cursor: string | undefined
    for (let page = 0; page < 20; page += 1) {
      const rows = await service.listMine({
        ...actorFor(pNear),
        status: "CANCELLED",
        limit: 1,
        ...(cursor ? { cursor } : {}),
      })
      if (rows.length === 0) break
      seen.push(rows[0]!.id)
      cursor = rows[0]!.id
    }
    expect(new Set(seen).size).toBe(seen.length)
    for (const id of cancelledIds) expect(seen).toContain(id)
    await expectFailure(
      service.listMine({ ...actorFor(pNear), cursor: "not-a-uuid" }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      service.listMine({
        ...actorFor(pNear),
        cursor: "01900000-0000-7000-8000-000000000000",
      }),
      "VALIDATION_FAILED",
      400,
    )

    const continuationId = await insertOffer({
      contextId: "01900000-0000-7000-8000-00000000c399",
      providerAccountId: pNoPayout.accountId,
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      offeredAt: "2026-12-23T09:00:00.000Z",
    })
    await db.query("update logistics.assignments set status = 'CANCELLED' where id = $1", [
      continuationId,
    ])
    const offeredId = await insertOffer({
      contextId: "01900000-0000-7000-8000-00000000c398",
      providerAccountId: pNoPayout.accountId,
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
    })
    await db.query(
      `update profile.activity_activations
          set state = 'INACTIVE'
        where account_id = $1 and activity_id = 'logistics.provide'`,
      [pNoPayout.accountId],
    )
    const continued = await service.listMine(actorFor(pNoPayout))
    expect(continued.map((assignment) => assignment.id)).toContain(continuationId)
    expect(continued.map((assignment) => assignment.id)).not.toContain(offeredId)
    expect(continued.every((assignment) => assignment.status !== "OFFERED")).toBe(true)
    await expectFailure(
      service.listMine({ ...actorFor(pNoPayout), status: "OFFERED" }),
      "ACTIVITY_INACTIVE",
      403,
    )
    await expect(
      service.getAssignment({ ...actorFor(pNoPayout), assignmentId: continuationId }),
    ).resolves.toMatchObject({ id: continuationId, status: "CANCELLED" })
    await expectFailure(
      service.getAssignment({ ...actorFor(pNoPayout), assignmentId: offeredId }),
      "ACTIVITY_INACTIVE",
      403,
    )
  })
})
