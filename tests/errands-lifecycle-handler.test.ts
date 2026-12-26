import { ERRAND_OUTBOX_EVENT_TYPES } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { registerErrandLifecycleHandlers } from "../server/src/worker/errand-lifecycle-handler"
import type { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"
import { OutboxHandlers, type OutboxEvent } from "../server/src/worker/outbox"

describe("errand lifecycle outbox notification routing", () => {
  it("routes every errand outbox event to the notification dispatcher", async () => {
    const handled: string[] = []
    const dispatcher = {
      handle: async (event: OutboxEvent) => {
        handled.push(event.eventType)
      },
    } as unknown as NotificationDispatcher
    const handlers = registerErrandLifecycleHandlers(new OutboxHandlers(), dispatcher)
    expect(handlers.types()).toEqual([...ERRAND_OUTBOX_EVENT_TYPES].sort())
    const event: OutboxEvent = {
      id: "01900000-0000-7000-8000-00000000f901",
      eventType: "errand.delivered",
      aggregateType: "errand_request",
      aggregateId: "01900000-0000-7000-8000-00000000e001",
      payload: { errandId: "01900000-0000-7000-8000-00000000e001" },
      occurredAt: "2026-12-23T00:00:00.000Z",
      attempts: 0,
    }
    for (const eventType of ERRAND_OUTBOX_EVENT_TYPES) {
      const handler = handlers.get(eventType)
      expect(handler, eventType).toBeTypeOf("function")
      await expect(
        handler!({ ...event, eventType }, { signal: new AbortController().signal, attempt: 1 }),
      ).resolves.toBeUndefined()
    }
    expect(handled).toEqual([...ERRAND_OUTBOX_EVENT_TYPES])
  })
})
