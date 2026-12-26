import { SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { registerFinanceSplitHandlers } from "../server/src/worker/finance-split-handler"
import type { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"
import { OutboxHandlers, type OutboxEvent } from "../server/src/worker/outbox"

describe("split settlement outbox notification routing", () => {
  it("routes every split settlement event to the notification dispatcher", async () => {
    const handled: string[] = []
    const dispatcher = {
      handle: async (event: OutboxEvent) => {
        handled.push(event.eventType)
      },
    } as unknown as NotificationDispatcher
    const handlers = registerFinanceSplitHandlers(new OutboxHandlers(), dispatcher)
    expect(handlers.types()).toEqual([...SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES].sort())
    const event: OutboxEvent = {
      id: "01900000-0000-7000-8000-00000000f901",
      eventType: "escrow.split_funded",
      aggregateType: "market_order",
      aggregateId: "01900000-0000-7000-8000-000000000701",
      payload: { activityId: "market.buy" },
      occurredAt: "2026-12-23T00:00:00.000Z",
      attempts: 0,
    }
    for (const eventType of SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES) {
      const handler = handlers.get(eventType)
      expect(handler, eventType).toBeTypeOf("function")
      await expect(
        handler!({ ...event, eventType }, { signal: new AbortController().signal, attempt: 1 }),
      ).resolves.toBeUndefined()
    }
    expect(handled).toEqual([...SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES])
  })
})
