import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import {
  LogisticsDeliveryService,
  LogisticsTrackingStreamService,
  type TrackingStreamItem,
} from "../server/src/modules/logistics"
import { createDeliveryForAcceptedAssignment } from "../server/src/modules/logistics/delivery.service"

/**
 * Participant-only tracking stream integration against PostgreSQL 17 with all
 * migrations applied (EP-04-022). Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_tracking_stream_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-tracking-stream-integration",
  correlationId: "corr-tracking-stream-integration",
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
let riderTwo: Account
let outsider: Account
let storeId = ""
let productId = ""
let streamService: LogisticsTrackingStreamService

const streamOptions = {
  pollIntervalMs: 25,
  heartbeatIntervalMs: 200,
  maxDurationMs: 1_000,
  maxEventsPerConnection: 30,
  replayBatchSize: 2,
  maxConnectionsPerAccount: 6,
  maxConnectionsPerIp: 30,
  maxConnectionsGlobal: 60,
  openRateWindowMs: 60_000,
  maxOpensPerAccount: 100,
  maxOpensPerIp: 100,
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

function actorFor(account: Account) {
  return { accountId: account.accountId, userId: account.userId, context }
}

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

function nextWithTimeout<T>(
  iterator: AsyncIterator<T>,
  timeoutMs = 1_500,
): Promise<IteratorResult<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("timed out waiting for stream item")),
      timeoutMs,
    )
    iterator.next().then(
      (result) => {
        clearTimeout(timer)
        resolve(result)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function takeEvents(
  iterator: AsyncIterator<TrackingStreamItem>,
  count: number,
  timeoutMs = 1_500,
) {
  const events: {
    readonly id: string
    readonly sequence: number
    readonly [key: string]: unknown
  }[] = []
  while (events.length < count) {
    const result = await nextWithTimeout(iterator, timeoutMs)
    if (result.done) throw new Error("stream ended before expected events arrived")
    if (result.value.kind === "event") events.push(result.value.event)
  }
  return events
}

async function seedAccount(
  label: string,
  options: { readonly activities?: readonly string[]; readonly lanes?: readonly string[] } = {},
): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier, status) values ($1, 'tier_1', 'active') returning id",
    [`Tracking ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `tracking-${label}-${RUN}@example.test`],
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

async function createOrder(): Promise<string> {
  await db.query("begin")
  let orderId = ""
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address, delivery_distance_km, delivery_weight_kg,
          pickup_area, quoted_rider_payout)
       values ($1, $2, 25000.0000, 700.0000, 25700.0000, 'NGN', $3::jsonb,
               5.000, 1.500, 'Tracking Store', 560.0000)
       returning id`,
      [
        buyer.accountId,
        storeId,
        JSON.stringify({
          recipientName: "Tracking Buyer",
          phone: "+23480000001010",
          addressLine1: "10 Secret Tracking Way",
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
  await db.query("update market.orders set status = 'ACCEPTED' where id = $1", [orderId])
  await db.query("update market.orders set status = 'READY_FOR_DISPATCH' where id = $1", [orderId])
  return orderId
}

async function createSubmittedErrand(): Promise<string> {
  const inserted = await db.query<{ id: string }>(
    `insert into errands.errand_requests
       (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
     values ($1, 'Tracking sealed documents', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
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

async function acceptAssignmentAndCreateDelivery(input: {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly sellerAccountId: string | null
  readonly provider: Account
  readonly pickupArea: string
  readonly dropoffArea: string
}): Promise<{ assignmentId: string; deliveryId: string }> {
  const inserted = await db.query<{ id: string }>(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, expires_at)
     values ($1, $2, $3, $4, $5, 'OFFERED', now(), now() + interval '10 minutes')
     returning id`,
    [
      input.contextType,
      input.contextId,
      input.provider.accountId,
      buyer.accountId,
      input.sellerAccountId,
    ],
  )
  const assignmentId = inserted.rows[0]!.id
  await adapterFor("hivorr_api").withTransaction(
    { identity: { accountId: input.provider.accountId, userId: input.provider.userId } },
    async (transaction) => {
      await transaction.query(
        "update logistics.assignments set status = 'ACCEPTED' where id = $1",
        [assignmentId],
      )
    },
  )
  let deliveryId = ""
  await adapterFor("hivorr_api").withTransaction(
    { identity: { accountId: input.provider.accountId, userId: input.provider.userId } },
    async (transaction) => {
      deliveryId = await createDeliveryForAcceptedAssignment(transaction, {
        assignmentId,
        contextType: input.contextType,
        contextId: input.contextId,
        requesterAccountId: buyer.accountId,
        providerAccountId: input.provider.accountId,
        pickupArea: input.pickupArea,
        dropoffArea: input.dropoffArea,
        podConfirmation: {
          key: "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD=",
          keyId: "v1",
        },
      })
    },
  )
  return { assignmentId, deliveryId }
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
  riderTwo = await seedAccount("rider-two", {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  outsider = await seedAccount("outsider", { activities: ["market.buy"] })

  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, 'Tracking Store', 'Synthetic tracking store')
     returning id`,
    [seller.accountId],
  )
  storeId = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, 'Tracking Parcel', 'Synthetic tracking product', $3,
             25000.0000, 'NGN', 1.500, 'TRACK-001', 'PUBLISHED', now())
     returning id`,
    [storeId, seller.accountId, "01900000-0000-7000-8000-00000000c003"],
  )
  productId = product.rows[0]!.id
  streamService = new LogisticsTrackingStreamService(adapterFor("hivorr_api"), streamOptions)
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("participant-only tracking stream integration", () => {
  it("replays, tails and resumes real delivery events with participant-only access, audit and redaction", async () => {
    const orderId = await createOrder()
    await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: rider.accountId, userId: rider.userId } },
      async (transaction) => {
        await transaction.query("select * from market.assign_order_rider($1::uuid, $2::uuid)", [
          orderId,
          rider.accountId,
        ])
      },
    )
    const orderDelivery = await acceptAssignmentAndCreateDelivery({
      contextType: "order",
      contextId: orderId,
      sellerAccountId: seller.accountId,
      provider: rider,
      pickupArea: "Lagos Storefront",
      dropoffArea: "Lagos, Lagos",
    })
    const deliveryService = new LogisticsDeliveryService(adapterFor("hivorr_api"), streamService, {
      podConfirmation: {
        key: "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD=",
        keyId: "v1",
      },
    } as unknown as ApiConfig)
    const initial = await deliveryService.getById({
      ...actorFor(rider),
      deliveryId: orderDelivery.deliveryId,
    })
    const stopOneId = initial.stops[0]!.id
    const stopTwoId = initial.stops[1]!.id
    await deliveryService.progress({
      ...actorFor(rider),
      deliveryId: orderDelivery.deliveryId,
      action: "PICK_UP",
    })
    await deliveryService.completeStop({
      ...actorFor(rider),
      deliveryId: orderDelivery.deliveryId,
      stopId: stopOneId,
    })
    await deliveryService.progress({
      ...actorFor(rider),
      deliveryId: orderDelivery.deliveryId,
      action: "START_TRANSIT",
    })
    await deliveryService.progress({
      ...actorFor(rider),
      deliveryId: orderDelivery.deliveryId,
      action: "ARRIVE",
      stopId: stopTwoId,
    })

    const orderStream = await streamService.open({
      ...actorFor(buyer),
      contextType: "order",
      contextId: orderId,
    })
    const orderIterator = orderStream.items()[Symbol.asyncIterator]()
    const replayed = await takeEvents(orderIterator, 5)
    expect(replayed.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5])
    expect(replayed.map((event) => event.eventType)).toEqual([
      "DELIVERY_STATUS_CHANGED",
      "DELIVERY_PROGRESS",
      "STOP_COMPLETED",
      "DELIVERY_PROGRESS",
      "DELIVERY_PROGRESS",
    ])
    expect(replayed.map((event) => event.deliveryStatus)).toEqual([
      "ASSIGNED",
      "PICKED_UP",
      "PICKED_UP",
      "IN_TRANSIT",
      "ARRIVED",
    ])
    expect(Object.keys(replayed[0]!).sort()).toEqual(
      [
        "id",
        "contextType",
        "contextId",
        "deliveryId",
        "sequence",
        "eventType",
        "deliveryStatus",
        "stopSequence",
        "occurredAt",
      ].sort(),
    )
    expect(JSON.stringify(replayed)).not.toContain("Lagos Storefront")
    expect(JSON.stringify(replayed)).not.toContain("Secret Tracking Way")
    expect(JSON.stringify(replayed)).not.toContain("Private Way")

    // Real append after the stream has caught up: delivery service notifier wakes
    // the stream, whose next frame is replayed from the database event store.
    await deliveryService.completeStop({
      ...actorFor(rider),
      deliveryId: orderDelivery.deliveryId,
      stopId: stopTwoId,
    })
    const liveEvent = await takeEvents(orderIterator, 1, 800)
    expect(liveEvent[0]).toMatchObject({
      contextType: "order",
      contextId: orderId,
      sequence: 6,
      eventType: "STOP_COMPLETED",
      stopSequence: 2,
      deliveryStatus: "ARRIVED",
    })
    const allOrderEvents = [...replayed, ...liveEvent]
    orderStream.close()
    await orderIterator.return?.(undefined)

    const resumed = await streamService.open({
      ...actorFor(rider),
      contextType: "order",
      contextId: orderId,
      cursor: allOrderEvents[2]!.id,
    })
    const resumedIterator = resumed.items()[Symbol.asyncIterator]()
    const afterCursor = await takeEvents(resumedIterator, 3)
    expect(afterCursor.map((event) => event.id)).toEqual(
      allOrderEvents.slice(3).map((event) => event.id),
    )
    expect(afterCursor.map((event) => event.sequence)).toEqual([4, 5, 6])
    resumed.close()
    await resumedIterator.return?.(undefined)

    const deliveryStream = await streamService.open({
      ...actorFor(buyer),
      contextType: "delivery",
      contextId: orderDelivery.deliveryId,
    })
    const deliveryIterator = deliveryStream.items()[Symbol.asyncIterator]()
    const deliveryEvents = await takeEvents(deliveryIterator, 6)
    expect(deliveryEvents.every((event) => event.deliveryId === orderDelivery.deliveryId)).toBe(
      true,
    )
    expect(deliveryEvents.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6])
    deliveryStream.close()
    await deliveryIterator.return?.(undefined)

    const errandId = await createSubmittedErrand()
    await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: riderTwo.accountId, userId: riderTwo.userId } },
      async (transaction) => {
        await transaction.query(
          "select * from errands.assign_errand_provider($1::uuid, $2::uuid)",
          [errandId, riderTwo.accountId],
        )
      },
    )
    const errandDelivery = await acceptAssignmentAndCreateDelivery({
      contextType: "errand",
      contextId: errandId,
      sellerAccountId: null,
      provider: riderTwo,
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Abuja, FCT",
    })
    await deliveryService.progress({
      ...actorFor(riderTwo),
      deliveryId: errandDelivery.deliveryId,
      action: "PICK_UP",
    })
    const errandStream = await streamService.open({
      ...actorFor(buyer),
      contextType: "errand",
      contextId: errandId,
    })
    const errandIterator = errandStream.items()[Symbol.asyncIterator]()
    const errandEvents = await takeEvents(errandIterator, 2)
    expect(errandEvents.map((event) => event.sequence)).toEqual([1, 2])
    expect(errandEvents.every((event) => event.contextType === "errand")).toBe(true)
    errandStream.close()
    await errandIterator.return?.(undefined)

    const errandProviderStream = await streamService.open({
      ...actorFor(riderTwo),
      contextType: "errand",
      contextId: errandId,
    })
    const errandProviderIterator = errandProviderStream.items()[Symbol.asyncIterator]()
    const errandProviderEvents = await takeEvents(errandProviderIterator, 2)
    expect(errandProviderEvents.map((event) => event.sequence)).toEqual([1, 2])
    errandProviderStream.close()
    await errandProviderIterator.return?.(undefined)

    await expectFailure(
      streamService.open({
        ...actorFor(buyer),
        contextType: "order",
        contextId: orderId,
        cursor: errandEvents[0]!.id,
      }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      streamService.open({
        ...actorFor(buyer),
        contextType: "errand",
        contextId: errandId,
        cursor: allOrderEvents[0]!.id,
      }),
      "VALIDATION_FAILED",
      400,
    )

    for (const attempt of [
      { actor: outsider, type: "order" as const, id: orderId },
      { actor: seller, type: "order" as const, id: orderId },
      { actor: outsider, type: "errand" as const, id: errandId },
      { actor: seller, type: "errand" as const, id: errandId },
      { actor: outsider, type: "delivery" as const, id: orderDelivery.deliveryId },
      { actor: buyer, type: "order" as const, id: "01900000-0000-7000-8000-000000000000" },
    ]) {
      await expectFailure(
        streamService.open({
          ...actorFor(attempt.actor),
          contextType: attempt.type,
          contextId: attempt.id,
        }),
        "NOT_FOUND",
        404,
      )
    }

    const audits = await db.query<{
      action: string
      target_type: string
      target_id: string
      after_summary: Record<string, unknown>
    }>(
      `select action, target_type, target_id, after_summary
         from platform.audit_log
        where action = 'logistics.tracking_stream_opened'
        order by occurred_at asc`,
    )
    expect(audits.rowCount).toBeGreaterThanOrEqual(5)
    expect(
      audits.rows.some(
        (row) =>
          row.target_type === "logistics_tracking_context" &&
          row.target_id === orderId &&
          row.after_summary.contextType === "order" &&
          row.after_summary.resumed === false,
      ),
    ).toBe(true)
    expect(
      audits.rows.some(
        (row) =>
          row.target_type === "logistics_tracking_context" &&
          row.target_id === orderId &&
          row.after_summary.resumed === true,
      ),
    ).toBe(true)
    const serializedAudit = JSON.stringify(audits.rows)
    expect(serializedAudit).not.toContain("Secret Tracking Way")
    expect(serializedAudit).not.toContain("Lagos Storefront")
    expect(serializedAudit).not.toContain("Private Shop Label")

    // RLS remains the second line: another account sees no delivery events.
    const outsiderCount = await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: outsider.accountId, userId: outsider.userId } },
      async (transaction) => {
        const result = await transaction.query<{ count: number }>(
          "select count(*)::int as count from logistics.delivery_events",
        )
        return result.rows[0]!.count
      },
    )
    expect(outsiderCount).toBe(0)
    expect(streamService.activeConnectionCount).toBe(0)
  })
})
