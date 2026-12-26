import { LOGISTICS_OUTBOX_EVENT_TYPES } from "@hivorr/shared"
import { describe, expect, it, vi } from "vitest"

import type { LogisticsAssignmentExpiryService } from "../server/src/modules/logistics"
import { registerLogisticsDispatchHandlers } from "../server/src/worker/logistics-dispatch-handler"
import type { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"
import {
  OutboxHandlers,
  type OutboxEvent,
  type OutboxHandlerContext,
} from "../server/src/worker/outbox"

const CONTEXT_ID = "01900000-0000-7000-8000-00000000d101"
const EXPIRES_AT = "2026-12-23T00:02:00.000Z"

const handlerContext: OutboxHandlerContext = {
  signal: new AbortController().signal,
  attempt: 1,
}

function outboxEvent(
  eventType: string,
  payload: unknown = {
    contextType: "order",
    contextId: CONTEXT_ID,
    offerExpiresAt: EXPIRES_AT,
  },
): OutboxEvent {
  return {
    id: "01900000-0000-7000-8000-000000000901",
    eventType,
    aggregateType: "dispatch",
    aggregateId: CONTEXT_ID,
    payload,
    occurredAt: "2026-12-23T00:00:00.000Z",
    attempts: 0,
  }
}

function dispatcherStub(handled: string[]): NotificationDispatcher {
  return {
    handle: async (event: OutboxEvent) => {
      handled.push(event.eventType)
    },
  } as unknown as NotificationDispatcher
}

describe("logistics dispatch outbox handlers", () => {
  it("registers every logistics event, routes user-facing events to the dispatcher and keeps internal signals non-notifying", async () => {
    const handled: string[] = []
    const expiry = {
      expireScheduled: vi.fn(async () => ({ expired: 2 })),
    } as unknown as LogisticsAssignmentExpiryService
    const handlers = registerLogisticsDispatchHandlers(
      new OutboxHandlers(),
      dispatcherStub(handled),
      expiry,
      "test",
    )
    expect(handlers.types()).toEqual([...LOGISTICS_OUTBOX_EVENT_TYPES].sort())

    for (const eventType of LOGISTICS_OUTBOX_EVENT_TYPES) {
      if (eventType === "logistics.dispatch_timeout_scheduled") continue
      const handler = handlers.get(eventType)
      expect(handler, eventType).toBeDefined()
      await expect(handler!(outboxEvent(eventType, {}), handlerContext)).resolves.toBeUndefined()
    }
    expect(handled).toEqual(
      LOGISTICS_OUTBOX_EVENT_TYPES.filter(
        (eventType) =>
          eventType !== "logistics.dispatch_timeout_scheduled" &&
          eventType !== "logistics.dispatch_reassignment_hint",
      ),
    )
    expect(handled).not.toContain("logistics.dispatch_reassignment_hint")
    expect(expiry.expireScheduled).not.toHaveBeenCalled()
  })

  it("routes the scheduled timeout to idempotent expiry with the event payload", async () => {
    const handled: string[] = []
    const expiry = {
      expireScheduled: vi.fn(async () => ({ expired: 2 })),
    } as unknown as LogisticsAssignmentExpiryService
    const handlers = registerLogisticsDispatchHandlers(
      new OutboxHandlers(),
      dispatcherStub(handled),
      expiry,
      "staging",
    )
    const handler = handlers.get("logistics.dispatch_timeout_scheduled")
    expect(handler).toBeDefined()
    await handler!(outboxEvent("logistics.dispatch_timeout_scheduled"), handlerContext)
    expect(expiry.expireScheduled).toHaveBeenCalledTimes(1)
    expect(expiry.expireScheduled).toHaveBeenCalledWith({
      contextType: "order",
      contextId: CONTEXT_ID,
      offerExpiresAt: EXPIRES_AT,
      environment: "staging",
    })
    expect(handled).toEqual([])
  })

  it("rejects malformed timeout payloads without invoking expiry", async () => {
    const expiry = {
      expireScheduled: vi.fn(async () => ({ expired: 2 })),
    } as unknown as LogisticsAssignmentExpiryService
    const handlers = registerLogisticsDispatchHandlers(
      new OutboxHandlers(),
      dispatcherStub([]),
      expiry,
      "test",
    )
    const handler = handlers.get("logistics.dispatch_timeout_scheduled")!
    for (const payload of [
      null,
      {},
      { contextType: "order", contextId: CONTEXT_ID },
      { contextType: "delivery", contextId: CONTEXT_ID, offerExpiresAt: EXPIRES_AT },
      { contextType: "order", contextId: "bad-id", offerExpiresAt: EXPIRES_AT },
      { contextType: "order", contextId: CONTEXT_ID, offerExpiresAt: "not-a-date" },
      {
        contextType: "order",
        contextId: CONTEXT_ID,
        offerExpiresAt: EXPIRES_AT,
        rankedProviderAccountIds: ["01900000-0000-7000-8000-000000000003"],
      },
    ]) {
      await expect(
        handler(outboxEvent("logistics.dispatch_timeout_scheduled", payload), handlerContext),
      ).rejects.toThrow("invalid logistics.dispatch_timeout_scheduled payload")
    }
    expect(expiry.expireScheduled).not.toHaveBeenCalled()
  })

  it("propagates expiry failures so the worker retries with backoff", async () => {
    const expiry = {
      expireScheduled: vi.fn(async () => {
        throw new Error("database temporarily unavailable")
      }),
    } as unknown as LogisticsAssignmentExpiryService
    const handlers = registerLogisticsDispatchHandlers(
      new OutboxHandlers(),
      dispatcherStub([]),
      expiry,
      "test",
    )
    const handler = handlers.get("logistics.dispatch_timeout_scheduled")!
    await expect(
      handler(outboxEvent("logistics.dispatch_timeout_scheduled"), handlerContext),
    ).rejects.toThrow("database temporarily unavailable")
  })
})
