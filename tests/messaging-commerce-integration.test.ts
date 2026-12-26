import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { DisputeService } from "../server/src/modules/admin"
import { EvidenceService } from "../server/src/modules/admin/evidence.service"
import { createDeliveryForAcceptedAssignment } from "../server/src/modules/logistics/delivery.service"
import { MessagingService } from "../server/src/modules/messaging"

/**
 * Order, errand and delivery messaging integration (EP-04-042) against
 * PostgreSQL 17 with every migration applied. Skipped when no test database
 * is configured, the same gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_messaging_commerce_test_${Date.now()}`
const RUN = Date.now()
const SHA256 = "c".repeat(64)

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-commerce-messaging",
  correlationId: "corr-commerce-messaging",
}

const deliveryAddress = {
  recipientName: "Commerce Recipient",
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

interface Fixtures {
  buyer: Account
  sellerA: Account
  sellerB: Account
  riderOne: Account
  riderTwo: Account
  requester: Account
  outsider: Account
  storeAId: string
  productAId: string
  storeBId: string
  productBId: string
  orderAId: string
  orderBId: string
  orderAttachmentId: string
  errandOneId: string
  errandTwoId: string
  orderBDeliveryId: string
  errandTwoDeliveryId: string
}

let admin: Client
let db: Client
let pool: Pool
let database: DatabaseService
let messaging: MessagingService
let fixtures: Fixtures

const uploadCalls: Record<string, unknown>[] = []
const downloadCalls: Record<string, unknown>[] = []
const storage = {
  provider: "fake",
  configured: true,
  presignUpload(input: Record<string, unknown>) {
    uploadCalls.push(input)
    return {
      url: `https://storage.test/private-upload/${uploadCalls.length}`,
      expiresAt: "2026-12-23T10:10:00.000Z",
      headers: { "content-type": String(input.contentType) },
    }
  },
  presignDownload(input: Record<string, unknown>) {
    downloadCalls.push(input)
    return {
      url: `https://storage.test/private-read/${downloadCalls.length}`,
      expiresAt: "2026-12-23T10:05:00.000Z",
    }
  },
} as unknown as ObjectStorage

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

async function seedAccount(label: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    `insert into identity.accounts (legal_name, kyc_tier, status)
     values ($1, 'tier_1', 'active') returning id`,
    [`Commerce ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `commerce-messaging-${label}-${RUN}@example.test`],
  )
  const userId = user.rows[0]!.id
  await db.query(
    "insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')",
    [userId, accountId],
  )
  return { accountId, userId }
}

async function seedStoreProduct(
  seller: Account,
  label: string,
): Promise<{ storeId: string; productId: string }> {
  const store = await db.query<{ id: string }>(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, $2, 'Synthetic messaging commerce store') returning id`,
    [seller.accountId, `Messaging ${label} Store`],
  )
  const storeId = store.rows[0]!.id
  const product = await db.query<{ id: string }>(
    `insert into market.products
       (store_id, seller_account_id, title, description, category_id,
        price_amount, currency, weight_kg, sku, status, published_at)
     values ($1, $2, $3, 'Synthetic messaging commerce product', $4,
             25000.0000, 'NGN', 1.500, $5, 'PUBLISHED', now())
     returning id`,
    [
      storeId,
      seller.accountId,
      `Messaging ${label} Product`,
      "01900000-0000-7000-8000-00000000c033",
      `MSG-${label}-${RUN}`.slice(0, 80),
    ],
  )
  return { storeId, productId: product.rows[0]!.id }
}

async function seedOrder(buyer: Account, storeId: string, productId: string): Promise<string> {
  await db.query("begin")
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address, delivery_distance_km, delivery_weight_kg,
          pickup_area, quoted_rider_payout)
       values ($1, $2, 25000.0000, 700.0000, 25700.0000, 'NGN', $3::jsonb,
               5.000, 1.500, 'Messaging Storefront', 560.0000)
       returning id`,
      [buyer.accountId, storeId, JSON.stringify(deliveryAddress)],
    )
    const orderId = inserted.rows[0]!.id
    await db.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [orderId, productId],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
    return orderId
  } catch (error) {
    await db.query("rollback").catch(() => undefined)
    throw error
  }
}

async function advanceOrderToDispatched(orderId: string, rider: Account): Promise<void> {
  for (const status of ["PAID", "ACCEPTED", "READY_FOR_DISPATCH"]) {
    await db.query("update market.orders set status = $2 where id = $1", [orderId, status])
  }
  await db.query(
    "update market.orders set status = 'DISPATCHED', rider_account_id = $2 where id = $1",
    [orderId, rider.accountId],
  )
}

async function seedErrand(requester: Account, label: string): Promise<string> {
  await db.query("begin")
  let errandId: string
  try {
    const inserted = await db.query<{ id: string }>(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, $2, 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
       returning id`,
      [requester.accountId, `Messaging errand ${label}`],
    )
    errandId = inserted.rows[0]!.id
    await db.query(
      `insert into errands.errand_request_details
         (errand_id, requester_account_id, description, pickup_address, dropoff_address)
       values ($1, $2, 'Synthetic messaging errand', $3::jsonb, $4::jsonb)`,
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
  return errandId
}

async function assignErrandDirect(errandId: string, rider: Account): Promise<void> {
  await db.query(
    `update errands.errand_requests
        set status = 'ASSIGNED', assigned_provider_account_id = $2
      where id = $1`,
    [errandId, rider.accountId],
  )
}

async function createAcceptedDelivery(input: {
  readonly contextType: "order" | "errand"
  readonly contextId: string
  readonly requester: Account
  readonly seller: Account | null
  readonly provider: Account
}): Promise<string> {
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
      input.requester.accountId,
      input.seller?.accountId ?? null,
    ],
  )
  const assignmentId = inserted.rows[0]!.id
  await database.withTransaction(
    { identity: { accountId: input.provider.accountId, userId: input.provider.userId } },
    async (transaction) => {
      await transaction.query(
        "update logistics.assignments set status = 'ACCEPTED' where id = $1",
        [assignmentId],
      )
    },
  )
  let deliveryId = ""
  await database.withTransaction(
    { identity: { accountId: input.provider.accountId, userId: input.provider.userId } },
    async (transaction) => {
      deliveryId = await createDeliveryForAcceptedAssignment(transaction, {
        assignmentId,
        contextType: input.contextType,
        contextId: input.contextId,
        requesterAccountId: input.requester.accountId,
        providerAccountId: input.provider.accountId,
        pickupArea: "Lagos, Lagos",
        dropoffArea: "Abuja, FCT",
        podConfirmation: {
          key: "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD=",
          keyId: "v1",
        },
      })
    },
  )
  return deliveryId
}

async function participantIds(threadId: string): Promise<string[]> {
  const result = await db.query<{ account_id: string }>(
    `select account_id from messaging.thread_participants
      where thread_id = $1 order by account_id`,
    [threadId],
  )
  return result.rows.map((row) => row.account_id)
}

async function auditCount(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function auditsForTarget(targetId: string) {
  const result = await db.query<{
    action: string
    before_summary: Record<string, unknown> | null
    after_summary: Record<string, unknown> | null
  }>(
    `select action, before_summary, after_summary from platform.audit_log
      where target_id = $1 order by occurred_at asc, id asc`,
    [targetId],
  )
  return result.rows
}

async function messageOutbox(messageId: string) {
  const result = await db.query<{ payload: Record<string, unknown> }>(
    `select payload from platform.outbox
      where event_type = 'message.received' and aggregate_id = $1
      order by id asc`,
    [messageId],
  )
  return result.rows.map((row) => row.payload)
}

async function rlsVisibility(
  account: Account,
  threadId: string,
  messageId: string,
): Promise<{ threads: number; messages: number; attachments: number }> {
  return database.withTransaction(
    { identity: { accountId: account.accountId, userId: account.userId } },
    async (transaction) => {
      const threads = await transaction.query<{ count: number }>(
        "select count(*)::int as count from messaging.threads where id = $1",
        [threadId],
      )
      const messages = await transaction.query<{ count: number }>(
        "select count(*)::int as count from messaging.messages where thread_id = $1",
        [threadId],
      )
      const attachments = await transaction.query<{ count: number }>(
        "select count(*)::int as count from messaging.message_attachments where message_id = $1",
        [messageId],
      )
      return {
        threads: threads.rows[0]!.count,
        messages: messages.rows[0]!.count,
        attachments: attachments.rows[0]!.count,
      }
    },
  )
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
  database = adapterFor("hivorr_api")
  messaging = new MessagingService(
    database,
    new DisputeService(database, new EvidenceService(database)),
    storage,
  )

  const buyer = await seedAccount("buyer")
  const sellerA = await seedAccount("seller-a")
  const sellerB = await seedAccount("seller-b")
  const riderOne = await seedAccount("rider-one")
  const riderTwo = await seedAccount("rider-two")
  const requester = await seedAccount("requester")
  const outsider = await seedAccount("outsider")
  const storeA = await seedStoreProduct(sellerA, "A")
  const storeB = await seedStoreProduct(sellerB, "B")

  const orderAId = await seedOrder(buyer, storeA.storeId, storeA.productId)
  const orderBId = await seedOrder(buyer, storeB.storeId, storeB.productId)
  const orderAttachmentId = await seedOrder(buyer, storeA.storeId, storeA.productId)
  const errandOneId = await seedErrand(requester, "one")
  const errandTwoId = await seedErrand(requester, "two")
  await assignErrandDirect(errandTwoId, riderTwo)
  const orderBDeliveryId = await createAcceptedDelivery({
    contextType: "order",
    contextId: orderBId,
    requester: buyer,
    seller: sellerB,
    provider: riderOne,
  })
  const errandTwoDeliveryId = await createAcceptedDelivery({
    contextType: "errand",
    contextId: errandTwoId,
    requester,
    seller: null,
    provider: riderTwo,
  })

  fixtures = {
    buyer,
    sellerA,
    sellerB,
    riderOne,
    riderTwo,
    requester,
    outsider,
    storeAId: storeA.storeId,
    productAId: storeA.productId,
    storeBId: storeB.storeId,
    productBId: storeB.productId,
    orderAId,
    orderBId,
    orderAttachmentId,
    errandOneId,
    errandTwoId,
    orderBDeliveryId,
    errandTwoDeliveryId,
  }
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("EP-04 order, errand and delivery messaging", () => {
  it("opens a three-party order thread, refreshes participants after assignment changes and denies stale access", async () => {
    const created = await messaging.createThread({
      ...actorFor(fixtures.buyer),
      contextType: "order",
      contextId: fixtures.orderAId,
    })
    expect(created).toMatchObject({
      contextType: "order",
      contextId: fixtures.orderAId,
    })
    expect(await participantIds(created.id)).toEqual(
      [fixtures.buyer.accountId, fixtures.sellerA.accountId].sort(),
    )
    expect(await auditCount("messaging.thread_created", created.id)).toBe(1)

    await expect(
      messaging.createThread({
        ...actorFor(fixtures.riderOne),
        contextType: "order",
        contextId: fixtures.orderAId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      messaging.getThread({ ...actorFor(fixtures.riderOne), threadId: created.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const replay = await messaging.createThread({
      ...actorFor(fixtures.sellerA),
      contextType: "order",
      contextId: fixtures.orderAId,
    })
    expect(replay.id).toBe(created.id)
    expect(await auditCount("messaging.thread_created", created.id)).toBe(1)

    await advanceOrderToDispatched(fixtures.orderAId, fixtures.riderOne)
    const asNewRider = await messaging.getThread({
      ...actorFor(fixtures.riderOne),
      threadId: created.id,
    })
    expect(asNewRider.id).toBe(created.id)
    expect(await participantIds(created.id)).toEqual(
      [fixtures.buyer.accountId, fixtures.sellerA.accountId, fixtures.riderOne.accountId].sort(),
    )
    expect(await auditCount("messaging.thread_participants_synced", created.id)).toBe(1)
    const syncAudits = await auditsForTarget(created.id)
    expect(
      syncAudits.find((row) => row.action === "messaging.thread_participants_synced"),
    ).toMatchObject({
      before_summary: { participantCount: 2 },
      after_summary: { participantCount: 3 },
    })

    const sendKey = `commerce-order-message-${RUN}`.slice(0, 80)
    const message = await messaging.sendMessage({
      ...actorFor(fixtures.buyer),
      threadId: created.id,
      body: "  Order coordination note  ",
      idempotencyKey: sendKey,
      requestHash: "commerce-order-hash-1",
    })
    expect(message).toMatchObject({
      threadId: created.id,
      senderAccountId: fixtures.buyer.accountId,
      body: "Order coordination note",
    })
    expect(await auditCount("messaging.message_sent", message.id)).toBe(1)
    const outbox = await messageOutbox(message.id)
    expect(outbox).toHaveLength(2)
    expect(outbox.map((payload) => payload.recipientAccountId).sort()).toEqual(
      [fixtures.sellerA.accountId, fixtures.riderOne.accountId].sort(),
    )
    expect(outbox.every((payload) => payload.messageId === message.id)).toBe(true)
    expect(JSON.stringify(outbox)).not.toContain("Order coordination note")

    const replayMessage = await messaging.sendMessage({
      ...actorFor(fixtures.buyer),
      threadId: created.id,
      body: "Order coordination note",
      idempotencyKey: sendKey,
      requestHash: "commerce-order-hash-1",
    })
    expect(replayMessage.id).toBe(message.id)
    await expect(
      messaging.sendMessage({
        ...actorFor(fixtures.buyer),
        threadId: created.id,
        body: "Different coordination note",
        idempotencyKey: sendKey,
        requestHash: "commerce-order-hash-2",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    const storedMessages = await db.query<{ count: number }>(
      "select count(*)::int as count from messaging.messages where thread_id = $1",
      [created.id],
    )
    expect(storedMessages.rows[0]!.count).toBe(1)
    expect(await messageOutbox(message.id)).toHaveLength(2)

    expect(
      (
        await messaging.listMessages({
          ...actorFor(fixtures.riderOne),
          threadId: created.id,
        })
      ).map((item) => item.body),
    ).toEqual(["Order coordination note"])

    const initialRead = await messaging.getReadState({
      ...actorFor(fixtures.riderOne),
      threadId: created.id,
    })
    expect(initialRead).toEqual({
      threadId: created.id,
      accountId: fixtures.riderOne.accountId,
      lastReadMessageId: null,
      lastReadAt: null,
    })
    const markedRead = await messaging.markThreadRead({
      ...actorFor(fixtures.riderOne),
      threadId: created.id,
      lastReadMessageId: message.id,
    })
    expect(markedRead).toMatchObject({
      threadId: created.id,
      accountId: fixtures.riderOne.accountId,
      lastReadMessageId: message.id,
    })
    expect(await auditCount("messaging.thread_read_marked", created.id)).toBe(1)
    await expect(
      messaging.getReadState({
        ...actorFor(fixtures.outsider),
        threadId: created.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    await db.query("update market.orders set rider_account_id = $2 where id = $1", [
      fixtures.orderAId,
      fixtures.riderTwo.accountId,
    ])
    const replacementRider = await messaging.listMessages({
      ...actorFor(fixtures.riderTwo),
      threadId: created.id,
    })
    expect(replacementRider.map((item) => item.body)).toEqual(["Order coordination note"])
    expect(await participantIds(created.id)).toEqual(
      [fixtures.buyer.accountId, fixtures.sellerA.accountId, fixtures.riderTwo.accountId].sort(),
    )
    expect(await auditCount("messaging.thread_participants_synced", created.id)).toBe(2)

    await expect(
      messaging.getThread({ ...actorFor(fixtures.riderOne), threadId: created.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      messaging.listMessages({ ...actorFor(fixtures.riderOne), threadId: created.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      messaging.sendMessage({
        ...actorFor(fixtures.riderOne),
        threadId: created.id,
        body: "Stale rider message",
        idempotencyKey: `stale-rider-message-${RUN}`.slice(0, 80),
        requestHash: "stale-rider-hash",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      messaging.listAttachments({ ...actorFor(fixtures.riderOne), messageId: message.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    const oldRiderThreads = await messaging.listThreads(actorFor(fixtures.riderOne))
    expect(oldRiderThreads.map((thread) => thread.id)).not.toContain(created.id)
    const oldRiderRls = await rlsVisibility(fixtures.riderOne, created.id, message.id)
    expect(oldRiderRls).toEqual({ threads: 0, messages: 0, attachments: 0 })
    const newRiderRls = await rlsVisibility(fixtures.riderTwo, created.id, message.id)
    expect(newRiderRls).toEqual({ threads: 1, messages: 1, attachments: 0 })

    const reply = await messaging.sendMessage({
      ...actorFor(fixtures.riderTwo),
      threadId: created.id,
      body: "Replacement rider on the way",
      idempotencyKey: `replacement-rider-message-${RUN}`.slice(0, 80),
      requestHash: "replacement-rider-hash",
    })
    const replyOutbox = await messageOutbox(reply.id)
    expect(replyOutbox.map((payload) => payload.recipientAccountId).sort()).toEqual(
      [fixtures.buyer.accountId, fixtures.sellerA.accountId].sort(),
    )

    await expect(
      messaging.createThread({
        ...actorFor(fixtures.outsider),
        contextType: "order",
        contextId: fixtures.orderAId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      messaging.getThread({ ...actorFor(fixtures.outsider), threadId: created.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("keeps order, errand and delivery contexts isolated and derives delivery participants including the seller", async () => {
    const orderThread = await messaging.createThread({
      ...actorFor(fixtures.buyer),
      contextType: "order",
      contextId: fixtures.orderBId,
    })
    const orderMessage = await messaging.sendMessage({
      ...actorFor(fixtures.buyer),
      threadId: orderThread.id,
      body: "Order B only",
      idempotencyKey: `commerce-order-b-message-${RUN}`.slice(0, 80),
      requestHash: "commerce-order-b-hash",
    })

    await expect(
      messaging.createThread({
        ...actorFor(fixtures.requester),
        contextType: "errand",
        contextId: fixtures.errandOneId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    await assignErrandDirect(fixtures.errandOneId, fixtures.riderOne)
    const errandThread = await messaging.createThread({
      ...actorFor(fixtures.requester),
      contextType: "errand",
      contextId: fixtures.errandOneId,
    })
    expect(errandThread).toMatchObject({
      contextType: "errand",
      contextId: fixtures.errandOneId,
    })
    expect(await participantIds(errandThread.id)).toEqual(
      [fixtures.requester.accountId, fixtures.riderOne.accountId].sort(),
    )
    const errandMessage = await messaging.sendMessage({
      ...actorFor(fixtures.requester),
      threadId: errandThread.id,
      body: "Errand coordination",
      idempotencyKey: `commerce-errand-message-${RUN}`.slice(0, 80),
      requestHash: "commerce-errand-hash",
    })
    const errandOutbox = await messageOutbox(errandMessage.id)
    expect(errandOutbox).toHaveLength(1)
    expect(errandOutbox[0]?.recipientAccountId).toBe(fixtures.riderOne.accountId)
    expect(
      (
        await messaging.listMessages({
          ...actorFor(fixtures.riderOne),
          threadId: errandThread.id,
        })
      ).map((item) => item.body),
    ).toEqual(["Errand coordination"])
    await expect(
      messaging.getThread({
        ...actorFor(fixtures.sellerA),
        threadId: errandThread.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const errandDeliveryThread = await messaging.createThread({
      ...actorFor(fixtures.requester),
      contextType: "delivery",
      contextId: fixtures.errandTwoDeliveryId,
    })
    expect(await participantIds(errandDeliveryThread.id)).toEqual(
      [fixtures.requester.accountId, fixtures.riderTwo.accountId].sort(),
    )
    await expect(
      messaging.getThread({
        ...actorFor(fixtures.riderOne),
        threadId: errandDeliveryThread.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const orderDeliveryThread = await messaging.createThread({
      ...actorFor(fixtures.sellerB),
      contextType: "delivery",
      contextId: fixtures.orderBDeliveryId,
    })
    expect(orderDeliveryThread).toMatchObject({
      contextType: "delivery",
      contextId: fixtures.orderBDeliveryId,
    })
    expect(await participantIds(orderDeliveryThread.id)).toEqual(
      [fixtures.buyer.accountId, fixtures.sellerB.accountId, fixtures.riderOne.accountId].sort(),
    )
    for (const participant of [fixtures.buyer, fixtures.sellerB, fixtures.riderOne]) {
      await expect(
        messaging.getThread({
          ...actorFor(participant),
          threadId: orderDeliveryThread.id,
        }),
      ).resolves.toMatchObject({ id: orderDeliveryThread.id })
    }
    await expect(
      messaging.getThread({
        ...actorFor(fixtures.sellerA),
        threadId: orderDeliveryThread.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      messaging.listMessages({
        ...actorFor(fixtures.outsider),
        threadId: orderDeliveryThread.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const deliveryMessage = await messaging.sendMessage({
      ...actorFor(fixtures.buyer),
      threadId: orderDeliveryThread.id,
      body: "Delivery coordination",
      idempotencyKey: `commerce-delivery-message-${RUN}`.slice(0, 80),
      requestHash: "commerce-delivery-hash",
    })
    const deliveryOutbox = await messageOutbox(deliveryMessage.id)
    expect(deliveryOutbox.map((payload) => payload.recipientAccountId).sort()).toEqual(
      [fixtures.sellerB.accountId, fixtures.riderOne.accountId].sort(),
    )

    expect(
      (
        await messaging.listMessages({
          ...actorFor(fixtures.sellerB),
          threadId: orderThread.id,
        })
      ).map((item) => item.body),
    ).toEqual(["Order B only"])
    await expect(
      messaging.getThread({
        ...actorFor(fixtures.sellerA),
        threadId: orderThread.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(
      (
        await messaging.listMessages({
          ...actorFor(fixtures.buyer),
          threadId: orderDeliveryThread.id,
        })
      ).map((item) => item.body),
    ).toEqual(["Delivery coordination"])
    expect(
      (
        await messaging.listMessages({
          ...actorFor(fixtures.buyer),
          threadId: orderThread.id,
        })
      ).map((item) => item.body),
    ).toEqual(["Order B only"])
    expect(
      (
        await messaging.listMessages({
          ...actorFor(fixtures.requester),
          threadId: errandThread.id,
        })
      ).map((item) => item.body),
    ).toEqual(["Errand coordination"])

    for (const mismatch of [
      {
        ...actorFor(fixtures.buyer),
        contextType: "order" as const,
        contextId: fixtures.errandOneId,
      },
      {
        ...actorFor(fixtures.requester),
        contextType: "errand" as const,
        contextId: fixtures.orderBId,
      },
      {
        ...actorFor(fixtures.buyer),
        contextType: "delivery" as const,
        contextId: fixtures.orderBId,
      },
    ]) {
      await expect(messaging.createThread(mismatch)).rejects.toMatchObject({
        code: "NOT_FOUND",
        statusCode: 404,
      })
    }
    expect(orderMessage.id).not.toBe(deliveryMessage.id)
  })

  it("reuses private-documents attachment scanning, signed reads and audit in a commerce thread", async () => {
    const thread = await messaging.createThread({
      ...actorFor(fixtures.buyer),
      contextType: "order",
      contextId: fixtures.orderAttachmentId,
    })
    const message = await messaging.sendMessage({
      ...actorFor(fixtures.buyer),
      threadId: thread.id,
      body: "Please see attached document",
      idempotencyKey: `commerce-attachment-message-${RUN}`.slice(0, 80),
      requestHash: "commerce-attachment-hash",
    })

    const upload = await messaging.beginAttachmentUpload({
      ...actorFor(fixtures.buyer),
      messageId: message.id,
      fileName: "  delivery-notes.pdf  ",
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: SHA256,
    })
    expect(upload).toMatchObject({
      uploadUrl: "https://storage.test/private-upload/1",
      headers: { "content-type": "application/pdf" },
      scanState: "PENDING",
    })
    expect(uploadCalls).toHaveLength(1)
    expect(String(uploadCalls[0]?.key)).toMatch(
      new RegExp(`^messaging/${thread.id}/${message.id}/[0-9a-f-]{36}$`),
    )
    const stored = await db.query<{
      bucket: string
      object_key: string
      file_name: string
      scan_state: string
    }>(
      `select bucket, object_key, file_name, scan_state
         from messaging.message_attachments where id = $1`,
      [upload.attachmentId],
    )
    expect(stored.rows[0]).toMatchObject({
      bucket: "private-documents",
      file_name: "delivery-notes.pdf",
      scan_state: "PENDING",
    })
    expect(await auditCount("messaging.attachment_upload_granted", upload.attachmentId)).toBe(1)

    const metadata = await messaging.listAttachments({
      ...actorFor(fixtures.sellerA),
      messageId: message.id,
    })
    expect(metadata).toHaveLength(1)
    expect(metadata[0]).not.toHaveProperty("objectKey")
    expect(metadata[0]).not.toHaveProperty("bucket")
    expect(metadata[0]).toMatchObject({
      fileName: "delivery-notes.pdf",
      contentType: "application/pdf",
      scanState: "PENDING",
    })
    expect(JSON.stringify(metadata)).not.toContain("messaging/")
    expect(JSON.stringify(metadata)).not.toContain("https://")

    await expect(
      messaging.signedAttachmentRead({
        ...actorFor(fixtures.sellerA),
        messageId: message.id,
        attachmentId: upload.attachmentId,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(downloadCalls).toHaveLength(0)

    await expect(
      messaging.beginAttachmentUpload({
        ...actorFor(fixtures.sellerA),
        messageId: message.id,
        fileName: "other.pdf",
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: SHA256,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    await expect(
      messaging.listAttachments({
        ...actorFor(fixtures.outsider),
        messageId: message.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      messaging.signedAttachmentRead({
        ...actorFor(fixtures.outsider),
        messageId: message.id,
        attachmentId: upload.attachmentId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const claimed = await db.query<{ id: string }>(
      "select id from messaging.claim_attachments_for_scan($1, 10, 60000)",
      ["commerce-messaging-probe"],
    )
    expect(claimed.rows.map((row) => row.id)).toContain(upload.attachmentId)
    const scanned = await db.query<{ state: string }>(
      "select messaging.record_attachment_scan($1, $2, 'CLEAN', 'integration') as state",
      [upload.attachmentId, "commerce-messaging-probe"],
    )
    expect(scanned.rows[0]?.state).toBe("CLEAN")

    const signed = await messaging.signedAttachmentRead({
      ...actorFor(fixtures.sellerA),
      messageId: message.id,
      attachmentId: upload.attachmentId,
    })
    expect(signed).toEqual({
      url: "https://storage.test/private-read/1",
      expiresAt: "2026-12-23T10:05:00.000Z",
    })
    expect(downloadCalls).toHaveLength(1)
    expect(downloadCalls[0]).toMatchObject({
      expiresIn: 300,
      contentType: "application/pdf",
      contentDisposition: 'attachment; filename="delivery-notes.pdf"',
    })
    expect(await auditCount("messaging.attachment_read_granted", upload.attachmentId)).toBe(1)
    const attachmentAudits = await auditsForTarget(upload.attachmentId)
    expect(JSON.stringify(attachmentAudits)).not.toContain("messaging/")
    expect(JSON.stringify(attachmentAudits)).not.toContain("delivery-notes.pdf")
    expect(JSON.stringify(attachmentAudits)).not.toContain(SHA256)
  })
})
