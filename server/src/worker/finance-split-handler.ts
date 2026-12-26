import { SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES } from "@hivorr/shared"

import type { NotificationDispatcher } from "./notification-dispatcher"
import type { OutboxHandler, OutboxHandlers } from "./outbox"

/**
 * Split settlement notification outbox handlers (EP-04-030, EP-04-043).
 *
 * Funding, release, denial, refund request/decision, refund and reversal
 * events are written transactionally with their state/ledger effects and
 * routed to the shared notification dispatcher. Recipients are the recorded
 * buyer, seller and rider parties; copy is state-neutral and never claims a
 * payout/refund before the server-recorded state (D-04-06).
 */
export function registerFinanceSplitHandlers(
  handlers: OutboxHandlers,
  dispatcher: NotificationDispatcher,
): OutboxHandlers {
  const handler: OutboxHandler = (event, context) => dispatcher.handle(event, context)
  for (const eventType of SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES) {
    handlers.register(eventType, handler)
  }
  return handlers
}
