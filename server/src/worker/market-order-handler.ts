import { MARKET_OUTBOX_EVENT_TYPES } from "@hivorr/shared"

import type { NotificationDispatcher } from "./notification-dispatcher"
import type { OutboxHandler, OutboxHandlers } from "./outbox"

/**
 * Market order notification outbox handlers (EP-04-024, EP-04-043).
 *
 * Order placement, payment, seller acceptance, dispatch, delivery, completion,
 * cancellation and invoice issuance write transactional outbox events in the
 * same transaction as the state change. This handler routes every market event
 * to the shared notification dispatcher, which derives recipients from the
 * server-written payload, renders versioned PII-free templates and records
 * idempotent channel attempts. Domain services never call a provider directly.
 */
export function registerMarketOrderHandlers(
  handlers: OutboxHandlers,
  dispatcher: NotificationDispatcher,
): OutboxHandlers {
  const handler: OutboxHandler = (event, context) => dispatcher.handle(event, context)
  for (const eventType of MARKET_OUTBOX_EVENT_TYPES) {
    handlers.register(eventType, handler)
  }
  return handlers
}
