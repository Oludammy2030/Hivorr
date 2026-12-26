import type { LogisticsAssignmentExpiryService } from "../modules/logistics"
import { registerCommerceRatingHandlers } from "./commerce-rating-handler"
import { registerErrandLifecycleHandlers } from "./errand-lifecycle-handler"
import { registerFinanceSplitHandlers } from "./finance-split-handler"
import { registerLogisticsDispatchHandlers } from "./logistics-dispatch-handler"
import { registerMarketOrderHandlers } from "./market-order-handler"
import {
  registerNotificationHandlers,
  type NotificationDispatcher,
} from "./notification-dispatcher"
import { OutboxHandlers } from "./outbox"

/**
 * Builds the worker's outbox handler registry.
 *
 * EP-03 service notifications and EP-04 commerce, errand, logistics,
 * settlement and rating notifications are registered through the shared
 * notification dispatcher; the internal logistics timeout/reassignment
 * signals are registered by the logistics handler. Duplicate registrations
 * throw, so the shared event vocabularies must remain disjoint per family.
 */
export function createHandlerRegistry(
  dispatcher: NotificationDispatcher,
  expiry: LogisticsAssignmentExpiryService,
  environment: string,
): OutboxHandlers {
  const handlers = registerNotificationHandlers(new OutboxHandlers(), dispatcher)
  registerErrandLifecycleHandlers(handlers, dispatcher)
  registerMarketOrderHandlers(handlers, dispatcher)
  registerCommerceRatingHandlers(handlers, dispatcher)
  registerFinanceSplitHandlers(handlers, dispatcher)
  return registerLogisticsDispatchHandlers(handlers, dispatcher, expiry, environment)
}
