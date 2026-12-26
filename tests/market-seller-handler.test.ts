import { MARKET_OUTBOX_EVENT_TYPES } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { registerMarketOrderHandlers } from "../server/src/worker/market-order-handler"
import type { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"
import { OutboxHandlers, type OutboxEvent } from "../server/src/worker/outbox"

describe("seller market order outbox notification routing", () => {
  it("routes every market outbox event to the notification dispatcher", async () => {
    const handled: string[] = []
    const dispatcher = {
      handle: async (event: OutboxEvent) => {
        handled.push(event.eventType)
      },
    } as unknown as NotificationDispatcher
    const handlers = registerMarketOrderHandlers(new OutboxHandlers(), dispatcher)
    expect(handlers.types()).toEqual([...MARKET_OUTBOX_EVENT_TYPES].sort())
    const event: OutboxEvent = {
      id: "01900000-0000-7000-8000-00000000f901",
      eventType: "market.order_accepted",
      aggregateType: "market_order",
      aggregateId: "01900000-0000-7000-8000-000000000701",
      payload: { orderId: "01900000-0000-7000-8000-000000000701" },
      occurredAt: "2026-12-23T00:00:00.000Z",
      attempts: 0,
    }
    for (const eventType of MARKET_OUTBOX_EVENT_TYPES) {
      const handler = handlers.get(eventType)
      expect(handler, eventType).toBeTypeOf("function")
      await expect(
        handler!({ ...event, eventType }, { signal: new AbortController().signal, attempt: 1 }),
      ).resolves.toBeUndefined()
    }
    expect(handled).toEqual([...MARKET_OUTBOX_EVENT_TYPES])
  })
})
