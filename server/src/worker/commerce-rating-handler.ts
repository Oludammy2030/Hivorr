import { COMMERCE_RATING_OUTBOX_EVENT_TYPES } from "@hivorr/shared"

import type { NotificationDispatcher } from "./notification-dispatcher"
import type { OutboxHandler, OutboxHandlers } from "./outbox"

/**
 * Commerce and errand rating notification outbox handlers (EP-04-040,
 * EP-04-043).
 *
 * Rating submit, pair reveal, response and moderation events are written
 * transactionally with the rating state change and routed to the shared
 * notification dispatcher. Recipient mapping follows the D-04-09 double-blind
 * reveal rule: submit confirms only to the rater, reveal and moderation
 * address both parties, and a response addresses the rating author.
 */
export function registerCommerceRatingHandlers(
  handlers: OutboxHandlers,
  dispatcher: NotificationDispatcher,
): OutboxHandlers {
  const handler: OutboxHandler = (event, context) => dispatcher.handle(event, context)
  for (const eventType of COMMERCE_RATING_OUTBOX_EVENT_TYPES) {
    handlers.register(eventType, handler)
  }
  return handlers
}
