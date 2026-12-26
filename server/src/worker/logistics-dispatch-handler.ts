import { LOGISTICS_OUTBOX_EVENT_TYPES, dispatchTimeoutScheduledPayloadSchema } from "@hivorr/shared"

import type { LogisticsAssignmentExpiryService } from "../modules/logistics"
import type { NotificationDispatcher } from "./notification-dispatcher"
import type { OutboxHandlers, OutboxHandler } from "./outbox"

/**
 * Logistics dispatch, assignment and delivery outbox handlers (EP-04-020/021,
 * EP-04-043).
 *
 * `logistics.dispatch_timeout_scheduled` remains an internal worker signal
 * that runs idempotent offer expiry. `logistics.dispatch_reassignment_hint` is
 * a dispatch-operations signal with no user recipient and is acknowledged
 * without notification. Every user-facing logistics event (offers, assignment
 * acceptance/start/completion/cancel/expiry and delivery progress/completion)
 * is routed to the shared notification dispatcher for versioned, idempotent,
 * PII-free delivery.
 */
export function registerLogisticsDispatchHandlers(
  handlers: OutboxHandlers,
  dispatcher: NotificationDispatcher,
  expiry: LogisticsAssignmentExpiryService,
  environment: string,
): OutboxHandlers {
  const timeoutHandler: OutboxHandler = async (event) => {
    const payload = dispatchTimeoutScheduledPayloadSchema.safeParse(event.payload)
    if (!payload.success) {
      throw new Error("invalid logistics.dispatch_timeout_scheduled payload")
    }
    await expiry.expireScheduled({
      contextType: payload.data.contextType,
      contextId: payload.data.contextId,
      offerExpiresAt: payload.data.offerExpiresAt,
      environment,
    })
  }
  handlers.register("logistics.dispatch_timeout_scheduled", timeoutHandler)

  const internalAck: OutboxHandler = async () => undefined
  handlers.register("logistics.dispatch_reassignment_hint", internalAck)

  const notificationHandler: OutboxHandler = (event, context) => dispatcher.handle(event, context)
  for (const eventType of LOGISTICS_OUTBOX_EVENT_TYPES) {
    if (
      eventType === "logistics.dispatch_timeout_scheduled" ||
      eventType === "logistics.dispatch_reassignment_hint"
    ) {
      continue
    }
    handlers.register(eventType, notificationHandler)
  }
  return handlers
}
