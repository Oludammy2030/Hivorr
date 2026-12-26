import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext } from "../server/src/db/transaction"
import type { ObjectStorage } from "../server/src/integrations/storage"
import type { DisputeService } from "../server/src/modules/admin"
import { resolveCommerceMessagingContextInTransaction } from "../server/src/modules/messaging"
import {
  MESSAGING_AUDIT_ACTIONS,
  MessagingService,
} from "../server/src/modules/messaging/messaging.service"

const BUYER_ID = "11111111-1111-4111-8111-111111111111"
const BUYER_USER_ID = "11111111-1111-4111-8111-111111111112"
const SELLER_ID = "22222222-2222-4222-8222-222222222222"
const SELLER_USER_ID = "22222222-2222-4222-8222-222222222223"
const RIDER_ID = "33333333-3333-4333-8333-333333333333"
const RIDER_USER_ID = "33333333-3333-4333-8333-333333333334"
const RIDER_TWO_ID = "44444444-4444-4444-8444-444444444444"
const RIDER_TWO_USER_ID = "44444444-4444-4444-8444-444444444445"
const REQUESTER_ID = "55555555-5555-4555-8555-555555555555"
const REQUESTER_USER_ID = "55555555-5555-4555-8555-555555555556"
const OUTSIDER_ID = "66666666-6666-4666-8666-666666666666"
const OUTSIDER_USER_ID = "66666666-6666-4666-8666-666666666667"

const ORDER_ID = "01900000-0000-7000-8000-000000000101"
const ERRAND_ID = "01900000-0000-7000-8000-000000000102"
const DELIVERY_ORDER_ID = "01900000-0000-7000-8000-000000000103"
const DELIVERY_ORDER_CONTEXT_ID = "01900000-0000-7000-8000-000000000104"
const DELIVERY_ERRAND_ID = "01900000-0000-7000-8000-000000000105"
const DELIVERY_ERRAND_CONTEXT_ID = "01900000-0000-7000-8000-000000000106"
const CONTEXT_ID = "01900000-0000-7000-8000-000000000107"
const NOW = "2026-12-23T10:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-commerce",
  correlationId: "corr-commerce",
}

const buyer = { accountId: BUYER_ID, userId: BUYER_USER_ID, context }
const seller = { accountId: SELLER_ID, userId: SELLER_USER_ID, context }
const rider = { accountId: RIDER_ID, userId: RIDER_USER_ID, context }
const riderTwo = { accountId: RIDER_TWO_ID, userId: RIDER_TWO_USER_ID, context }
const requester = { accountId: REQUESTER_ID, userId: REQUESTER_USER_ID, context }
const outsider = { accountId: OUTSIDER_ID, userId: OUTSIDER_USER_ID, context }

interface OrderContext {
  buyer: string
  seller: string
  rider: string | null
}

interface ErrandContext {
  requester: string
  provider: string | null
}

interface DeliveryContext {
  context_type: "order" | "errand"
  context_id: string
  requester: string
  provider: string
}

interface ThreadRecord {
  id: string
  context_type: "job" | "engagement" | "milestone" | "dispute" | "order" | "errand" | "delivery"
  context_id: string
  created_at: Date | string
  updated_at: Date | string
}

interface MessageRecord {
  id: string
  thread_id: string
  sender_account_id: string
  body: string
  created_at: Date | string
}

function uniqueSorted(values: readonly (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => typeof value === "string"))].sort()
}

function harness() {
  const orders = new Map<string, OrderContext>()
  const errands = new Map<string, ErrandContext>()
  const deliveries = new Map<string, DeliveryContext>()
  const threads = new Map<string, ThreadRecord>()
  const participants = new Map<string, string[]>()
  const messages = new Map<string, MessageRecord>()
  const idempotency = new Map<
    string,
    { request_hash: string; response_status: number | null; response_body: unknown }
  >()
  const audits: unknown[][] = []
  const outbox: unknown[][] = []
  let threadSequence = 0
  let messageSequence = 0
  let activeAccountId: string | null = null

  const derive = (contextType: string, contextId: string): string[] | null => {
    if (contextType === "order") {
      const order = orders.get(contextId)
      if (!order) return null
      return uniqueSorted([order.buyer, order.seller, order.rider])
    }
    if (contextType === "errand") {
      const errand = errands.get(contextId)
      if (!errand) return null
      return uniqueSorted([errand.requester, errand.provider])
    }
    if (contextType === "delivery") {
      const delivery = deliveries.get(contextId)
      if (!delivery) return null
      const seller =
        delivery.context_type === "order" ? (orders.get(delivery.context_id)?.seller ?? null) : null
      return uniqueSorted([delivery.requester, delivery.provider, seller])
    }
    return null
  }

  const syncThread = (threadId: string) => {
    const thread = threads.get(threadId)
    if (!thread) return []
    if (!["order", "errand", "delivery"].includes(thread.context_type)) return []
    const current = derive(thread.context_type, thread.context_id)
    if (!current || current.length < 2 || current.length > 3) return []
    if (!activeAccountId || !current.includes(activeAccountId)) return []
    const stored = [...(participants.get(threadId) ?? [])].sort()
    const previousCount = stored.length
    const changed = JSON.stringify(stored) !== JSON.stringify(current)
    if (changed) participants.set(threadId, [...current])
    return [
      {
        ...thread,
        participants_changed: changed,
        previous_participant_count: previousCount,
        participant_count: current.length,
      },
    ]
  }

  function transactionFor(accountId: string): TransactionContext {
    activeAccountId = accountId
    const query = async (text: string, values: readonly unknown[] = []) => {
      if (text.includes("from market.order_dispatch_context")) {
        const order = orders.get(String(values[0]))
        if (!order) return { rows: [], rowCount: 0 }
        return {
          rows: [
            {
              id: String(values[0]),
              buyer_account_id: order.buyer,
              seller_account_id: order.seller,
              status: "DISPATCHED",
              rider_account_id: order.rider,
              pickup_area: "Lagos",
              dropoff_area: "Abuja",
              location_area: "Lagos, Lagos",
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("from errands.errand_dispatch_context")) {
        const errand = errands.get(String(values[0]))
        if (!errand) return { rows: [], rowCount: 0 }
        return {
          rows: [
            {
              id: String(values[0]),
              requester_account_id: errand.requester,
              status: "SUBMITTED",
              assigned_provider_account_id: errand.provider,
              pickup_area: "Lagos",
              dropoff_area: "Abuja",
              location_area: "Lagos, Lagos",
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("from logistics.delivery_messaging_context")) {
        const delivery = deliveries.get(String(values[0]))
        if (!delivery) return { rows: [], rowCount: 0 }
        return {
          rows: [
            {
              id: String(values[0]),
              context_type: delivery.context_type,
              context_id: delivery.context_id,
              requester_account_id: delivery.requester,
              provider_account_id: delivery.provider,
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("from messaging.claim_commerce_thread")) {
        const contextType = String(values[0])
        const contextId = String(values[1])
        const createdBy = String(values[2])
        const current = derive(contextType, contextId)
        if (
          createdBy !== activeAccountId ||
          !current ||
          current.length < 2 ||
          current.length > 3 ||
          !current.includes(createdBy)
        ) {
          return { rows: [], rowCount: 0 }
        }
        let thread = [...threads.values()].find(
          (row) => row.context_type === contextType && row.context_id === contextId,
        )
        if (!thread) {
          threadSequence += 1
          thread = {
            id: `01900000-0000-7000-8000-${String(800 + threadSequence).padStart(12, "0")}`,
            context_type: contextType as ThreadRecord["context_type"],
            context_id: contextId,
            created_at: new Date(NOW),
            updated_at: new Date(NOW),
          }
          threads.set(thread.id, thread)
          participants.set(thread.id, [...current])
          return {
            rows: [
              {
                ...thread,
                created: true,
                participants_changed: false,
                previous_participant_count: 0,
                participant_count: current.length,
              },
            ],
            rowCount: 1,
          }
        }
        const stored = [...(participants.get(thread.id) ?? [])].sort()
        const changed = JSON.stringify(stored) !== JSON.stringify(current)
        if (changed) participants.set(thread.id, [...current])
        return {
          rows: [
            {
              ...thread,
              created: false,
              participants_changed: changed,
              previous_participant_count: stored.length,
              participant_count: current.length,
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("from messaging.sync_commerce_thread_participants")) {
        const rows = syncThread(String(values[0]))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("from messaging.sync_commerce_message_participants")) {
        const message = messages.get(String(values[0]))
        if (!message) return { rows: [], rowCount: 0 }
        const rows = syncThread(message.thread_id)
        return { rows, rowCount: rows.length }
      }
      if (text.includes("from messaging.commerce_threads_for_current_account")) {
        const rows = [...threads.values()]
          .filter((thread) => ["order", "errand", "delivery"].includes(thread.context_type))
          .sort((left, right) => {
            const byUpdated =
              Date.parse(new Date(right.updated_at).toISOString()) -
              Date.parse(new Date(left.updated_at).toISOString())
            return byUpdated !== 0 ? byUpdated : right.id.localeCompare(left.id)
          })
          .flatMap((thread) => syncThread(thread.id))
        return { rows, rowCount: rows.length }
      }
      if (
        text.includes("from messaging.threads t") &&
        text.includes("join messaging.thread_participants p") &&
        text.includes("where p.account_id = $1")
      ) {
        const accountId = String(values[0])
        const rows = [...threads.values()]
          .filter((thread) => (participants.get(thread.id) ?? []).includes(accountId))
          .sort((left, right) => right.id.localeCompare(left.id))
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }
      if (
        text.includes("from messaging.threads t") &&
        text.includes("join messaging.thread_participants p") &&
        text.includes("where t.id = $1 and p.account_id = $2")
      ) {
        const thread = threads.get(String(values[0]))
        if (!thread || !(participants.get(thread.id) ?? []).includes(String(values[1]))) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [{ ...thread }], rowCount: 1 }
      }
      if (
        text.includes("from messaging.messages m") &&
        text.includes("join messaging.threads t") &&
        text.includes("where m.id = $1 and p.account_id = $2")
      ) {
        const message = messages.get(String(values[0]))
        const accountId = String(values[1])
        if (!message || !(participants.get(message.thread_id) ?? []).includes(accountId)) {
          return { rows: [], rowCount: 0 }
        }
        const thread = threads.get(message.thread_id)
        return {
          rows: [
            {
              ...message,
              context_type: thread?.context_type ?? "order",
              context_id: thread?.context_id ?? ORDER_ID,
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("from messaging.messages m") && text.includes("where m.thread_id = $1")) {
        const rows = [...messages.values()]
          .filter((message) => message.thread_id === String(values[0]))
          .sort(
            (left, right) =>
              left.created_at.toString().localeCompare(right.created_at.toString()) ||
              left.id.localeCompare(right.id),
          )
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }
      if (text.includes("insert into messaging.messages")) {
        messageSequence += 1
        const row: MessageRecord = {
          id: `01900000-0000-7000-8000-${String(900 + messageSequence).padStart(12, "0")}`,
          thread_id: String(values[0]),
          sender_account_id: String(values[1]),
          body: String(values[2]),
          created_at: new Date(NOW),
        }
        messages.set(row.id, row)
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (text.includes("update messaging.threads set updated_at")) {
        const thread = threads.get(String(values[0]))
        if (thread) thread.updated_at = new Date(Date.parse(NOW) + messageSequence * 1000)
        return { rows: [], rowCount: thread ? 1 : 0 }
      }
      if (
        text.includes("from messaging.thread_participants") &&
        text.includes("where thread_id = $1 and account_id <> $2")
      ) {
        const rows = (participants.get(String(values[0])) ?? [])
          .filter((accountId) => accountId !== String(values[1]))
          .sort()
          .map((accountId) => ({ account_id: accountId }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("insert into platform.audit_log")) {
        audits.push([...values])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("insert into platform.outbox")) {
        outbox.push([...values])
        return { rows: [{ id: `outbox-${outbox.length}` }], rowCount: 1 }
      }
      if (text.includes("insert into platform.idempotency_keys")) {
        const key = String(values[0])
        if (!idempotency.has(key)) {
          idempotency.set(key, {
            request_hash: String(values[2]),
            response_status: null,
            response_body: null,
          })
          return { rows: [], rowCount: 1 }
        }
        return { rows: [], rowCount: 0 }
      }
      if (text.includes("from platform.idempotency_keys")) {
        const row = idempotency.get(String(values[0]))
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (text.includes("update platform.idempotency_keys")) {
        const row = idempotency.get(String(values[0]))
        if (row) {
          row.response_status = Number(values[1])
          row.response_body = JSON.parse(String(values[2]))
        }
        return { rows: [], rowCount: row ? 1 : 0 }
      }
      return { rows: [], rowCount: 0 }
    }
    return {
      client: { query } as unknown as TransactionContext["client"],
      query,
      async setIdentity(identity) {
        activeAccountId = identity.accountId
      },
    } as TransactionContext
  }

  const database = {
    async withTransaction<T>(
      options: { readonly identity?: { readonly accountId: string; readonly userId: string } },
      work: (transaction: TransactionContext) => Promise<T>,
    ): Promise<T> {
      return work(transactionFor(options.identity?.accountId ?? ""))
    },
  } as unknown as DatabaseService

  const storage = {
    provider: "fake",
    configured: false,
  } as unknown as ObjectStorage
  const adminDisputes = {
    async getPartyServicesDisputeInTransaction() {
      return null
    },
  } as unknown as DisputeService

  return {
    service: new MessagingService(database, adminDisputes, storage),
    transaction: (accountId: string) => transactionFor(accountId),
    orders,
    errands,
    deliveries,
    threads,
    participants,
    messages,
    audits,
    outbox,
  }
}

describe("EP-04-042 commerce context derivation adapters", () => {
  it("derives order, errand and delivery participants from owning module context reads", async () => {
    const h = harness()
    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: null })
    h.errands.set(ERRAND_ID, { requester: REQUESTER_ID, provider: null })
    h.deliveries.set(DELIVERY_ORDER_ID, {
      context_type: "order",
      context_id: DELIVERY_ORDER_CONTEXT_ID,
      requester: BUYER_ID,
      provider: RIDER_ID,
    })
    h.orders.set(DELIVERY_ORDER_CONTEXT_ID, {
      buyer: BUYER_ID,
      seller: SELLER_ID,
      rider: RIDER_ID,
    })
    h.deliveries.set(DELIVERY_ERRAND_ID, {
      context_type: "errand",
      context_id: DELIVERY_ERRAND_CONTEXT_ID,
      requester: REQUESTER_ID,
      provider: RIDER_TWO_ID,
    })

    const orderTwoParty = await resolveCommerceMessagingContextInTransaction(
      h.transaction(BUYER_ID),
      { contextType: "order", contextId: ORDER_ID, accountId: BUYER_ID },
    )
    expect([...(orderTwoParty?.participants ?? [])].sort()).toEqual([BUYER_ID, SELLER_ID].sort())
    expect(
      await resolveCommerceMessagingContextInTransaction(h.transaction(OUTSIDER_ID), {
        contextType: "order",
        contextId: ORDER_ID,
        accountId: OUTSIDER_ID,
      }),
    ).toBeNull()

    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: RIDER_ID })
    const orderThreeParty = await resolveCommerceMessagingContextInTransaction(
      h.transaction(RIDER_ID),
      { contextType: "order", contextId: ORDER_ID, accountId: RIDER_ID },
    )
    expect([...(orderThreeParty?.participants ?? [])].sort()).toEqual(
      [BUYER_ID, SELLER_ID, RIDER_ID].sort(),
    )

    expect(
      await resolveCommerceMessagingContextInTransaction(h.transaction(REQUESTER_ID), {
        contextType: "errand",
        contextId: ERRAND_ID,
        accountId: REQUESTER_ID,
      }),
    ).toBeNull()
    h.errands.set(ERRAND_ID, { requester: REQUESTER_ID, provider: RIDER_ID })
    const errand = await resolveCommerceMessagingContextInTransaction(h.transaction(RIDER_ID), {
      contextType: "errand",
      contextId: ERRAND_ID,
      accountId: RIDER_ID,
    })
    expect([...(errand?.participants ?? [])].sort()).toEqual([REQUESTER_ID, RIDER_ID].sort())
    expect(
      await resolveCommerceMessagingContextInTransaction(h.transaction(OUTSIDER_ID), {
        contextType: "errand",
        contextId: ERRAND_ID,
        accountId: OUTSIDER_ID,
      }),
    ).toBeNull()

    const orderDelivery = await resolveCommerceMessagingContextInTransaction(
      h.transaction(SELLER_ID),
      { contextType: "delivery", contextId: DELIVERY_ORDER_ID, accountId: SELLER_ID },
    )
    expect(orderDelivery).toMatchObject({
      contextType: "delivery",
      contextId: DELIVERY_ORDER_ID,
      participants: [BUYER_ID, SELLER_ID, RIDER_ID].sort(),
    })
    expect(
      await resolveCommerceMessagingContextInTransaction(h.transaction(OUTSIDER_ID), {
        contextType: "delivery",
        contextId: DELIVERY_ORDER_ID,
        accountId: OUTSIDER_ID,
      }),
    ).toBeNull()
    const errandDelivery = await resolveCommerceMessagingContextInTransaction(
      h.transaction(REQUESTER_ID),
      { contextType: "delivery", contextId: DELIVERY_ERRAND_ID, accountId: REQUESTER_ID },
    )
    expect([...(errandDelivery?.participants ?? [])].sort()).toEqual(
      [REQUESTER_ID, RIDER_TWO_ID].sort(),
    )
  })
})

describe("EP-04-042 commerce messaging service", () => {
  it("claims a commerce thread, refreshes participants after assignment changes and audits refresh", async () => {
    const h = harness()
    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: null })
    const created = await h.service.createThread({
      ...buyer,
      contextType: "order",
      contextId: ORDER_ID,
    })
    expect(created).toMatchObject({ contextType: "order", contextId: ORDER_ID })
    expect(h.participants.get(created.id)).toEqual([BUYER_ID, SELLER_ID].sort())
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.threadCreated)

    await expect(
      h.service.createThread({ ...rider, contextType: "order", contextId: ORDER_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(h.service.getThread({ ...rider, threadId: created.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: RIDER_ID })
    await expect(h.service.getThread({ ...rider, threadId: created.id })).resolves.toMatchObject({
      id: created.id,
    })
    expect(h.participants.get(created.id)).toEqual([BUYER_ID, SELLER_ID, RIDER_ID].sort())
    expect(h.audits).toHaveLength(2)
    expect(h.audits[1]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.threadParticipantsSynced)

    const replay = await h.service.createThread({
      ...seller,
      contextType: "order",
      contextId: ORDER_ID,
    })
    expect(replay.id).toBe(created.id)
    expect(h.audits).toHaveLength(2)

    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: RIDER_TWO_ID })
    const refreshed = await h.service.createThread({
      ...riderTwo,
      contextType: "order",
      contextId: ORDER_ID,
    })
    expect(refreshed.id).toBe(created.id)
    expect(h.participants.get(created.id)).toEqual([BUYER_ID, SELLER_ID, RIDER_TWO_ID].sort())
    expect(h.audits).toHaveLength(3)
    expect(h.audits[2]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.threadParticipantsSynced)
    await expect(h.service.getThread({ ...rider, threadId: created.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
  })

  it("lists only current commerce participants, including newly assigned ones and excluding stale ones", async () => {
    const h = harness()
    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: RIDER_ID })
    const created = await h.service.createThread({
      ...buyer,
      contextType: "order",
      contextId: ORDER_ID,
    })
    expect((await h.service.listThreads(buyer)).map((thread) => thread.id)).toEqual([created.id])
    expect((await h.service.listThreads(outsider)).map((thread) => thread.id)).not.toContain(
      created.id,
    )

    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: RIDER_TWO_ID })
    const asOldRider = await h.service.listThreads(rider)
    expect(asOldRider).toEqual([])
    expect(h.participants.get(created.id)).toEqual([BUYER_ID, SELLER_ID, RIDER_ID].sort())
    const asNewRider = await h.service.listThreads(riderTwo)
    expect(asNewRider.map((thread) => thread.id)).toEqual([created.id])
    expect(h.participants.get(created.id)).toEqual([BUYER_ID, SELLER_ID, RIDER_TWO_ID].sort())
    expect(
      h.audits.some((row) => row[4] === MESSAGING_AUDIT_ACTIONS.threadParticipantsSynced),
    ).toBe(true)
  })

  it("sends idempotently to every other participant, emits body-free outbox events and denies stale replay", async () => {
    const h = harness()
    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: RIDER_ID })
    const created = await h.service.createThread({
      ...buyer,
      contextType: "order",
      contextId: ORDER_ID,
    })
    h.audits.length = 0
    const input = {
      ...buyer,
      threadId: created.id,
      body: "  Three-party update  ",
      idempotencyKey: "commerce-unit-message-0001",
      requestHash: "commerce-unit-hash-1",
    }
    const sent = await h.service.sendMessage(input)
    expect(sent).toMatchObject({
      threadId: created.id,
      senderAccountId: BUYER_ID,
      body: "Three-party update",
    })
    expect(h.messages.size).toBe(1)
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.messageSent)
    expect(h.outbox).toHaveLength(2)
    expect(
      h.outbox.map((row) => JSON.parse(String(row[3])).recipientAccountId as string).sort(),
    ).toEqual([SELLER_ID, RIDER_ID].sort())
    expect(JSON.stringify(h.audits)).not.toContain("Three-party update")
    expect(JSON.stringify(h.outbox)).not.toContain("Three-party update")

    const replay = await h.service.sendMessage(input)
    expect(replay).toEqual(sent)
    expect(h.messages.size).toBe(1)
    expect(h.audits).toHaveLength(1)
    expect(h.outbox).toHaveLength(2)
    await expect(
      h.service.sendMessage({
        ...input,
        body: "Changed body",
        requestHash: "commerce-unit-hash-2",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    await expect(
      h.service.sendMessage({
        ...outsider,
        threadId: created.id,
        body: "Outsider message",
        idempotencyKey: "commerce-unit-outsider-0001",
        requestHash: "commerce-unit-outsider-hash",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const riderSend = await h.service.sendMessage({
      ...rider,
      threadId: created.id,
      body: "Rider reply",
      idempotencyKey: "commerce-unit-rider-0001",
      requestHash: "commerce-unit-rider-hash",
    })
    h.orders.set(ORDER_ID, { buyer: BUYER_ID, seller: SELLER_ID, rider: RIDER_TWO_ID })
    await expect(
      h.service.sendMessage({
        ...buyer,
        threadId: created.id,
        body: "Refresh participants",
        idempotencyKey: "commerce-unit-refresh-0001",
        requestHash: "commerce-unit-refresh-hash",
      }),
    ).resolves.toMatchObject({ threadId: created.id, body: "Refresh participants" })
    expect(h.participants.get(created.id)).toEqual([BUYER_ID, SELLER_ID, RIDER_TWO_ID].sort())
    await expect(
      h.service.sendMessage({
        ...rider,
        threadId: created.id,
        body: "Rider reply",
        idempotencyKey: "commerce-unit-rider-0001",
        requestHash: "commerce-unit-rider-hash",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(riderSend.id).toBeDefined()
    expect(
      (await h.service.listMessages({ ...riderTwo, threadId: created.id })).map(
        (message) => message.body,
      ),
    ).toEqual(["Three-party update", "Rider reply", "Refresh participants"])
  })

  it("requires both parties for errand threads and accepts delivery contexts", async () => {
    const h = harness()
    h.errands.set(ERRAND_ID, { requester: REQUESTER_ID, provider: null })
    await expect(
      h.service.createThread({
        ...requester,
        contextType: "errand",
        contextId: ERRAND_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    h.errands.set(ERRAND_ID, { requester: REQUESTER_ID, provider: RIDER_ID })
    const errand = await h.service.createThread({
      ...requester,
      contextType: "errand",
      contextId: ERRAND_ID,
    })
    expect(h.participants.get(errand.id)).toEqual([REQUESTER_ID, RIDER_ID].sort())

    h.orders.set(DELIVERY_ORDER_CONTEXT_ID, {
      buyer: BUYER_ID,
      seller: SELLER_ID,
      rider: RIDER_ID,
    })
    h.deliveries.set(DELIVERY_ORDER_ID, {
      context_type: "order",
      context_id: DELIVERY_ORDER_CONTEXT_ID,
      requester: BUYER_ID,
      provider: RIDER_ID,
    })
    const delivery = await h.service.createThread({
      ...seller,
      contextType: "delivery",
      contextId: DELIVERY_ORDER_ID,
    })
    expect(delivery).toMatchObject({
      contextType: "delivery",
      contextId: DELIVERY_ORDER_ID,
    })
    expect(h.participants.get(delivery.id)).toEqual([BUYER_ID, SELLER_ID, RIDER_ID].sort())
    await expect(
      h.service.createThread({
        ...outsider,
        contextType: "delivery",
        contextId: DELIVERY_ORDER_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.createThread({
        ...buyer,
        contextType: "errand",
        contextId: CONTEXT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})
