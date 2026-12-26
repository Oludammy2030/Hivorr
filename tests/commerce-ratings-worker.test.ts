import { COMMERCE_RATING_OUTBOX_EVENT_TYPES } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { registerCommerceRatingHandlers } from "../server/src/worker/commerce-rating-handler"
import type { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"
import { OutboxHandlers, type OutboxEvent } from "../server/src/worker/outbox"

describe("commerce rating outbox notification routing", () => {
  it("routes every commerce rating event to the notification dispatcher", async () => {
    const handled: string[] = []
    const dispatcher = {
      handle: async (event: OutboxEvent) => {
        handled.push(event.eventType)
      },
    } as unknown as NotificationDispatcher
    const handlers = registerCommerceRatingHandlers(new OutboxHandlers(), dispatcher)
    expect(handlers.types()).toEqual([...COMMERCE_RATING_OUTBOX_EVENT_TYPES].sort())
    const event: OutboxEvent = {
      id: "01900000-0000-7000-8000-00000000fa01",
      eventType: "commerce.rating_submitted",
      aggregateType: "commerce_rating",
      aggregateId: "01900000-0000-7000-8000-000000002001",
      payload: { ratingId: "01900000-0000-7000-8000-000000002001" },
      occurredAt: "2026-12-24T00:00:00.000Z",
      attempts: 0,
    }
    for (const eventType of COMMERCE_RATING_OUTBOX_EVENT_TYPES) {
      const handler = handlers.get(eventType)
      expect(handler, eventType).toBeTypeOf("function")
      await expect(
        handler!({ ...event, eventType }, { signal: new AbortController().signal, attempt: 1 }),
      ).resolves.toBeUndefined()
    }
    expect(handled).toEqual([...COMMERCE_RATING_OUTBOX_EVENT_TYPES])
  })
})
