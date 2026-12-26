import { describe, expect, it } from "vitest"

import type { TrackingStreamOptions } from "../server/src/modules/logistics"
import {
  DELIVERY_ID,
  ERRAND_CONTEXT_ID,
  ORDER_CONTEXT_ID,
  OUTSIDER_ACCOUNT_ID,
  PROVIDER_ACCOUNT_ID,
  REQUESTER_ACCOUNT_ID,
  SECOND_DELIVERY_ID,
  createTrackingStreamHarness,
  outsiderActor,
  requesterActor,
  riderActor,
  sellerActor,
} from "./helpers/tracking-stream-harness"

const FAST_OPTIONS: Partial<TrackingStreamOptions> = {
  pollIntervalMs: 15,
  heartbeatIntervalMs: 25,
  maxDurationMs: 200,
  maxEventsPerConnection: 50,
  replayBatchSize: 10,
  maxConnectionsPerAccount: 8,
  maxConnectionsPerIp: 20,
  maxConnectionsGlobal: 40,
  openRateWindowMs: 60_000,
  maxOpensPerAccount: 100,
  maxOpensPerIp: 100,
}

function harness(overrides: Partial<TrackingStreamOptions> = {}) {
  return createTrackingStreamHarness({ options: { ...FAST_OPTIONS, ...overrides } })
}

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

function nextWithTimeout<T>(
  iterator: AsyncIterator<T>,
  timeoutMs = 500,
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

async function takeEvents<T extends { readonly kind: string }>(
  iterator: AsyncIterator<T>,
  count: number,
) {
  const events: unknown[] = []
  while (events.length < count) {
    const result = await nextWithTimeout(iterator)
    if (result.done) throw new Error("stream ended before expected events arrived")
    if (result.value.kind === "event") {
      events.push((result.value as T & { readonly event: unknown }).event)
    }
  }
  return events
}

async function collectItems<T extends { readonly kind: string }>(
  session: { items(signal?: AbortSignal): AsyncGenerator<T, void, void> },
  signal?: AbortSignal,
) {
  const items: T[] = []
  for await (const item of session.items(signal)) items.push(item)
  return items
}

describe("logistics tracking stream service — participants and scopes", () => {
  it("allows only buyer/requester and assigned rider/provider participants and audits allowed opens", async () => {
    const h = harness()
    h.seedOrder()
    h.seedErrand()
    h.seedDelivery()
    h.seedOrder({ id: "01900000-0000-7000-8000-00000000d499", assignedProviderAccountId: null })

    for (const actor of [requesterActor, riderActor]) {
      const session = await h.service.open({
        ...actor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
      })
      expect(session.scope).toMatchObject({
        scopeKind: "context",
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
        deliveryId: null,
      })
      session.close()
      expect(session.isClosed).toBe(true)
    }
    expect(h.service.activeConnectionCount).toBe(0)

    await expectFailure(
      h.service.open({ ...sellerActor, contextType: "order", contextId: ORDER_CONTEXT_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.service.open({ ...outsiderActor, contextType: "order", contextId: ORDER_CONTEXT_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.service.open({
        ...riderActor,
        contextType: "order",
        contextId: "01900000-0000-7000-8000-00000000d499",
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: "not-a-uuid",
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.service.open({
        ...requesterActor,
        contextType: "seller" as never,
        contextId: ORDER_CONTEXT_ID,
      }),
      "VALIDATION_FAILED",
      400,
    )
    const unassignedBuyer = await h.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: "01900000-0000-7000-8000-00000000d499",
    })
    unassignedBuyer.close()

    for (const actor of [requesterActor, riderActor]) {
      const session = await h.service.open({
        ...actor,
        contextType: "errand",
        contextId: ERRAND_CONTEXT_ID,
      })
      expect(session.scope).toMatchObject({ contextType: "errand", contextId: ERRAND_CONTEXT_ID })
      session.close()
    }
    await expectFailure(
      h.service.open({ ...outsiderActor, contextType: "errand", contextId: ERRAND_CONTEXT_ID }),
      "NOT_FOUND",
      404,
    )

    for (const actor of [requesterActor, riderActor]) {
      const session = await h.service.open({
        ...actor,
        contextType: "delivery",
        contextId: DELIVERY_ID,
      })
      expect(session.scope).toMatchObject({
        scopeKind: "delivery",
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
        deliveryId: DELIVERY_ID,
      })
      session.close()
    }
    await expectFailure(
      h.service.open({ ...outsiderActor, contextType: "delivery", contextId: DELIVERY_ID }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.service.open({
        ...sellerActor,
        contextType: "delivery",
        contextId: DELIVERY_ID,
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      h.service.open({
        ...requesterActor,
        contextType: "delivery",
        contextId: "01900000-0000-7000-8000-00000000e499",
      }),
      "NOT_FOUND",
      404,
    )

    expect(h.audits).toHaveLength(7)
    for (const audit of h.audits) {
      expect(audit[4]).toBe("logistics.tracking_stream_opened")
      expect(audit[5]).toBe("logistics_tracking_context")
    }
    const serialized = JSON.stringify(h.audits)
    expect(serialized).not.toContain("Private Way")
    expect(serialized).not.toContain("Private Shop Label")
    expect(serialized).not.toContain("Lagos Storefront")
    expect(OUTSIDER_ACCOUNT_ID).not.toBe(REQUESTER_ACCOUNT_ID)
  })
})

describe("logistics tracking stream service — replay, cursor and isolation", () => {
  it("replays strictly by scope, resumes after cursor without duplicates/gaps and rejects invalid or foreign cursors", async () => {
    const h = harness()
    h.seedOrder()
    h.seedErrand()
    h.seedDelivery()
    h.seedDelivery({ id: SECOND_DELIVERY_ID, context_type: "order", context_id: ORDER_CONTEXT_ID })
    const e1 = h.addEvent({
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
    })
    const e2 = h.addEvent({
      sequence: 2,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "PICKED_UP",
      stopSequence: 1,
    })
    const e3 = h.addEvent({
      sequence: 3,
      eventType: "STOP_COMPLETED",
      deliveryStatus: "PICKED_UP",
      stopSequence: 1,
    })
    const second = h.addEvent({
      deliveryId: SECOND_DELIVERY_ID,
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
    })
    const errandDeliveryId = h.seedDelivery({
      id: "01900000-0000-7000-8000-00000000e403",
      context_type: "errand",
      context_id: ERRAND_CONTEXT_ID,
    })
    const errandEvent = h.addEvent({
      deliveryId: errandDeliveryId,
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
    })

    const full = await h.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const fullIterator = full.items()[Symbol.asyncIterator]()
    const replayed = await takeEvents(fullIterator, 4)
    expect((replayed as { id: string }[]).map((event) => event.id)).toEqual([
      e1.id,
      e2.id,
      e3.id,
      second.id,
    ])
    expect(replayed[1]).toEqual({
      id: e2.id,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
      deliveryId: DELIVERY_ID,
      sequence: 2,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "PICKED_UP",
      stopSequence: 1,
      occurredAt: e2.occurred_at.toISOString(),
    })
    expect(Object.keys(replayed[0] as object).sort()).toEqual(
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
    const serializedReplay = JSON.stringify(replayed)
    expect(serializedReplay).not.toContain("Private Way")
    expect(serializedReplay).not.toContain("Private Shop Label")
    expect(serializedReplay).not.toContain("Lagos Storefront")
    full.close()
    await fullIterator.return?.(undefined)
    expect(h.service.activeConnectionCount).toBe(0)

    const resumed = await h.service.open({
      ...riderActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
      lastEventId: e2.id,
    })
    const resumedIterator = resumed.items()[Symbol.asyncIterator]()
    const afterCursor = await takeEvents(resumedIterator, 2)
    expect((afterCursor as { id: string }[]).map((event) => event.id)).toEqual([e3.id, second.id])
    resumed.close()
    await resumedIterator.return?.(undefined)

    const queryAndHeader = await h.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
      cursor: e1.id,
      lastEventId: e1.id,
    })
    const queryHeaderIterator = queryAndHeader.items()[Symbol.asyncIterator]()
    const [nextAfterQueryHeader] = await takeEvents(queryHeaderIterator, 1)
    expect(nextAfterQueryHeader).toMatchObject({ id: e2.id, sequence: 2 })
    queryAndHeader.close()
    await queryHeaderIterator.return?.(undefined)

    await expectFailure(
      h.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
        cursor: "not-a-cursor",
      }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
        cursor: "01900000-0000-7000-8000-000000000000",
      }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
        cursor: errandEvent.id,
      }),
      "VALIDATION_FAILED",
      400,
    )
    await expectFailure(
      h.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
        cursor: e1.id,
        lastEventId: e2.id,
      }),
      "VALIDATION_FAILED",
      400,
    )

    const noMore = harness({
      heartbeatIntervalMs: 1_000,
      maxDurationMs: 25,
      pollIntervalMs: 500,
    })
    noMore.seedOrder()
    noMore.seedDelivery()
    const only = noMore.addEvent({
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
    })
    const atCursor = await noMore.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
      cursor: only.id,
    })
    const atCursorItems = await collectItems(atCursor)
    expect(atCursorItems.filter((item) => item.kind === "event")).toEqual([])

    const deliveryStream = await h.service.open({
      ...requesterActor,
      contextType: "delivery",
      contextId: DELIVERY_ID,
      cursor: e1.id,
    })
    const deliveryIterator = deliveryStream.items()[Symbol.asyncIterator]()
    const deliveryEvents = await takeEvents(deliveryIterator, 2)
    expect((deliveryEvents as { deliveryId: string }[]).map((event) => event.deliveryId)).toEqual([
      DELIVERY_ID,
      DELIVERY_ID,
    ])
    expect((deliveryEvents as { id: string }[]).map((event) => event.id)).toEqual([e2.id, e3.id])
    deliveryStream.close()
    await deliveryIterator.return?.(undefined)
    expect(h.service.activeConnectionCount).toBe(0)

    const errandStream = await h.service.open({
      ...requesterActor,
      contextType: "errand",
      contextId: ERRAND_CONTEXT_ID,
    })
    const errandIterator = errandStream.items()[Symbol.asyncIterator]()
    const [errandOnly] = await takeEvents(errandIterator, 1)
    expect(errandOnly).toMatchObject({ id: errandEvent.id, contextType: "errand" })
    errandStream.close()
    await errandIterator.return?.(undefined)

    expect(REQUESTER_ACCOUNT_ID).not.toBe(PROVIDER_ACCOUNT_ID)
  })
})

describe("logistics tracking stream service — live tail and limits", () => {
  it("tails live events via bounded wake hints and still polls the database when a wake is missed", async () => {
    const h = harness({
      pollIntervalMs: 5_000,
      heartbeatIntervalMs: 5_000,
      maxDurationMs: 5_000,
    })
    h.seedOrder()
    h.seedDelivery()
    const first = h.addEvent({
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
    })
    const session = await h.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const iterator = session.items()[Symbol.asyncIterator]()
    expect((await takeEvents(iterator, 1))[0]).toMatchObject({ id: first.id })
    const pendingHint = nextWithTimeout(iterator, 1_000)
    await new Promise((resolve) => setTimeout(resolve, 10))
    const hinted = h.appendEvent({
      sequence: 2,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "PICKED_UP",
      stopSequence: 1,
    })
    const started = Date.now()
    const afterHintResult = await pendingHint
    expect(afterHintResult.done).toBe(false)
    const afterHint = afterHintResult.value
    expect(afterHint.kind === "event" ? afterHint.event : null).toMatchObject({
      id: hinted.id,
      sequence: 2,
    })
    expect(Date.now() - started).toBeLessThan(1_000)
    session.close()
    await iterator.return?.(undefined)
    expect(h.service.activeConnectionCount).toBe(0)

    const poll = harness({
      pollIntervalMs: 20,
      heartbeatIntervalMs: 5_000,
      maxDurationMs: 2_000,
    })
    poll.seedOrder()
    poll.seedDelivery()
    poll.addEvent({
      sequence: 1,
      eventType: "DELIVERY_STATUS_CHANGED",
      deliveryStatus: "ASSIGNED",
    })
    const polledSession = await poll.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const polledIterator = polledSession.items()[Symbol.asyncIterator]()
    await takeEvents(polledIterator, 1)
    const polled = poll.addEvent({
      sequence: 2,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: "PICKED_UP",
    })
    const [afterPoll] = await takeEvents(polledIterator, 1)
    expect(afterPoll).toMatchObject({ id: polled.id, sequence: 2 })
    polledSession.close()
    await polledIterator.return?.(undefined)
    expect(poll.service.activeConnectionCount).toBe(0)
  })

  it("emits heartbeats, times out connections, caps streamed events and cleans up on disconnect", async () => {
    const beats = harness({
      pollIntervalMs: 100,
      heartbeatIntervalMs: 12,
      maxDurationMs: 55,
    })
    beats.seedOrder()
    beats.seedDelivery()
    const beatSession = await beats.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const beatItems = await collectItems(beatSession)
    expect(beatItems.filter((item) => item.kind === "heartbeat").length).toBeGreaterThanOrEqual(1)
    expect(beatItems.filter((item) => item.kind === "event")).toEqual([])

    const duration = harness({
      pollIntervalMs: 1_000,
      heartbeatIntervalMs: 1_000,
      maxDurationMs: 25,
    })
    duration.seedOrder()
    duration.seedDelivery()
    const durationSession = await duration.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const started = Date.now()
    const durationItems = await collectItems(durationSession)
    expect(durationItems).toEqual([])
    expect(Date.now() - started).toBeLessThan(500)

    const capped = harness({
      pollIntervalMs: 1_000,
      heartbeatIntervalMs: 1_000,
      maxDurationMs: 5_000,
      maxEventsPerConnection: 2,
    })
    capped.seedOrder()
    capped.seedDelivery()
    capped.addEvent({ sequence: 1, deliveryStatus: "ASSIGNED" })
    capped.addEvent({ sequence: 2, deliveryStatus: "PICKED_UP" })
    const third = capped.addEvent({ sequence: 3, deliveryStatus: "IN_TRANSIT" })
    const cappedSession = await capped.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const cappedItems = await collectItems(cappedSession)
    const cappedEvents = cappedItems.filter(
      (item): item is { readonly kind: "event"; readonly event: { readonly sequence: number } } =>
        item.kind === "event",
    )
    expect(cappedEvents.map((item) => item.event.sequence)).toEqual([1, 2])
    expect(JSON.stringify(cappedItems)).not.toContain(third.id)
    expect(capped.service.activeConnectionCount).toBe(0)

    const aborted = harness({
      pollIntervalMs: 1_000,
      heartbeatIntervalMs: 1_000,
      maxDurationMs: 5_000,
    })
    aborted.seedOrder()
    aborted.seedDelivery()
    aborted.addEvent({ sequence: 1, deliveryStatus: "ASSIGNED" })
    aborted.addEvent({ sequence: 2, deliveryStatus: "PICKED_UP" })
    const abortController = new AbortController()
    const abortSession = await aborted.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const abortIterator = abortSession.items(abortController.signal)[Symbol.asyncIterator]()
    await takeEvents(abortIterator, 1)
    abortController.abort()
    const afterAbort = await nextWithTimeout(abortIterator)
    expect(afterAbort.done).toBe(true)
    expect(aborted.service.activeConnectionCount).toBe(0)

    const closing = harness({
      pollIntervalMs: 1_000,
      heartbeatIntervalMs: 1_000,
      maxDurationMs: 5_000,
    })
    closing.seedOrder()
    closing.seedDelivery()
    closing.addEvent({ sequence: 1, deliveryStatus: "ASSIGNED" })
    const closeSession = await closing.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const closeIterator = closeSession.items()[Symbol.asyncIterator]()
    await takeEvents(closeIterator, 1)
    const pending = nextWithTimeout(closeIterator, 1_000)
    closeSession.close()
    const closedResult = await pending
    expect(closedResult.done).toBe(true)
    expect(closing.service.activeConnectionCount).toBe(0)
  })

  it("enforces per-account/IP open rate limits and account/IP/global connection caps", async () => {
    const accountLimited = harness({ maxOpensPerAccount: 2, maxOpensPerIp: 100 })
    accountLimited.seedOrder()
    accountLimited.seedDelivery()
    for (let index = 0; index < 2; index += 1) {
      const session = await accountLimited.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
      })
      session.close()
    }
    await expect(
      accountLimited.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })

    const ipLimited = harness({ maxOpensPerAccount: 100, maxOpensPerIp: 2 })
    ipLimited.seedOrder()
    ipLimited.seedDelivery()
    for (const actor of [requesterActor, requesterActor]) {
      const session = await ipLimited.service.open({
        ...actor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
      })
      session.close()
    }
    await expectFailure(
      ipLimited.service.open({
        ...riderActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
      }),
      "RATE_LIMITED",
      429,
    )

    const accountConnections = harness({
      maxConnectionsPerAccount: 1,
      maxConnectionsPerIp: 10,
      maxConnectionsGlobal: 10,
    })
    accountConnections.seedOrder()
    accountConnections.seedDelivery()
    const first = await accountConnections.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    await expectFailure(
      accountConnections.service.open({
        ...requesterActor,
        contextType: "order",
        contextId: ORDER_CONTEXT_ID,
      }),
      "RATE_LIMITED",
      429,
    )
    first.close()
    const reopened = await accountConnections.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    reopened.close()

    const ipConnections = harness({
      maxConnectionsPerAccount: 5,
      maxConnectionsPerIp: 2,
      maxConnectionsGlobal: 10,
    })
    ipConnections.seedOrder()
    ipConnections.seedErrand({ id: ERRAND_CONTEXT_ID, ownerAccountId: OUTSIDER_ACCOUNT_ID })
    ipConnections.seedDelivery()
    const ipOne = await ipConnections.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const ipTwo = await ipConnections.service.open({
      ...riderActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    await expectFailure(
      ipConnections.service.open({
        ...outsiderActor,
        contextType: "errand",
        contextId: ERRAND_CONTEXT_ID,
      }),
      "RATE_LIMITED",
      429,
    )
    ipOne.close()
    ipTwo.close()

    const globalConnections = harness({
      maxConnectionsPerAccount: 5,
      maxConnectionsPerIp: 5,
      maxConnectionsGlobal: 2,
    })
    globalConnections.seedOrder()
    globalConnections.seedErrand({ id: ERRAND_CONTEXT_ID, ownerAccountId: OUTSIDER_ACCOUNT_ID })
    globalConnections.seedDelivery()
    const g1 = await globalConnections.service.open({
      ...requesterActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    const g2 = await globalConnections.service.open({
      ...riderActor,
      contextType: "order",
      contextId: ORDER_CONTEXT_ID,
    })
    await expectFailure(
      globalConnections.service.open({
        ...outsiderActor,
        contextType: "errand",
        contextId: ERRAND_CONTEXT_ID,
      }),
      "RATE_LIMITED",
      429,
    )
    g1.close()
    g2.close()
    expect(globalConnections.service.activeConnectionCount).toBe(0)
  })
})
