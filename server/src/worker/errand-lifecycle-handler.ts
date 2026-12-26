import { ERRAND_OUTBOX_EVENT_TYPES } from "@hivorr/shared"

import type { NotificationDispatcher } from "./notification-dispatcher"
import type { OutboxHandler, OutboxHandlers } from "./outbox"

/**
 * Errand lifecycle notification outbox handlers (EP-04-023, EP-04-043).
 *
 * Errand draft, submission, assignment, progress, delivery, cancellation and
 * completion events are written transactionally with the state change and
 * routed to the shared notification dispatcher for versioned, idempotent,
 * PII-free delivery. Domain services never call a provider directly.
 */
export function registerErrandLifecycleHandlers(
  handlers: OutboxHandlers,
  dispatcher: NotificationDispatcher,
): OutboxHandlers {
  const handler: OutboxHandler = (event, context) => dispatcher.handle(event, context)
  for (const eventType of ERRAND_OUTBOX_EVENT_TYPES) {
    handlers.register(eventType, handler)
  }
  return handlers
}
