import type { CommerceNotificationEventType, NotificationEventType } from "@hivorr/shared"

/**
 * EP-04 commerce, errand, logistics, settlement and rating notification
 * catalogue (EP-04-043).
 *
 * Recipient fields are fixed per event type and are read only from the
 * server-written outbox payload. The notification service never accepts a
 * recipient from a client request, and no event type can address an arbitrary
 * account field. Templates are static PII-free copy keyed by the event type
 * (see `messaging.notification_templates`); content never interpolates
 * addresses, contact details, evidence, tokens or provider errors.
 */
export const COMMERCE_NOTIFICATION_RECIPIENT_FIELDS: Readonly<
  Record<CommerceNotificationEventType, readonly string[]>
> = {
  // Market orders and invoices (buyer, seller, assigned rider where present).
  "market.order_placed": ["buyerAccountId", "sellerAccountId"],
  "market.order_paid": ["buyerAccountId", "sellerAccountId"],
  "market.order_accepted": ["buyerAccountId", "sellerAccountId"],
  "market.order_ready_for_dispatch": ["buyerAccountId", "sellerAccountId"],
  "market.order_dispatched": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "market.order_delivered": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "market.order_completed": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "market.order_cancelled": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "market.invoice_issued": ["buyerAccountId", "sellerAccountId"],

  // Errand lifecycle (requester, assigned provider where present).
  "errand.draft_created": ["requesterAccountId"],
  "errand.draft_updated": ["requesterAccountId"],
  "errand.submitted": ["requesterAccountId"],
  "errand.assigned": ["requesterAccountId", "assignedProviderAccountId"],
  "errand.progressed": ["requesterAccountId", "assignedProviderAccountId"],
  "errand.delivered": ["requesterAccountId", "assignedProviderAccountId"],
  "errand.cancelled": ["requesterAccountId", "assignedProviderAccountId"],
  "errand.completed": ["requesterAccountId", "assignedProviderAccountId"],

  // Dispatch, assignment and delivery lifecycle.
  "logistics.dispatch_offered": [],
  "logistics.assignment_accepted": ["requesterAccountId", "sellerAccountId", "providerAccountId"],
  "logistics.assignment_started": ["requesterAccountId", "providerAccountId"],
  "logistics.assignment_completed": ["requesterAccountId", "providerAccountId"],
  "logistics.assignment_cancelled": ["providerAccountId"],
  "logistics.assignment_expired": ["providerAccountId"],
  "logistics.delivery_progressed": ["requesterAccountId", "providerAccountId"],
  "logistics.delivery_completed": ["requesterAccountId", "providerAccountId"],

  // Split settlement, cancellation, refund, reversal and payout events.
  "escrow.split_funded": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "escrow.split_released": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "escrow.split_funding_denied": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "escrow.split_release_denied": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "escrow.split_refund_requested": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "escrow.split_refund_rejected": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "escrow.split_refunded": ["buyerAccountId", "sellerAccountId", "riderAccountId"],
  "escrow.split_reversed": ["buyerAccountId", "sellerAccountId", "riderAccountId"],

  // Commerce/errand ratings (D-04-09 double-blind reveal semantics).
  "commerce.rating_submitted": ["raterAccountId"],
  "commerce.rating_revealed": ["raterAccountId", "targetAccountId"],
  "commerce.rating_response_posted": ["raterAccountId"],
  "commerce.rating_moderated": ["raterAccountId", "targetAccountId"],
}

/**
 * Server-generated recipient arrays for broadcast events. Each listed payload
 * field must be an array of account UUIDs; invalid entries fail closed.
 */
export const COMMERCE_NOTIFICATION_RECIPIENT_ARRAY_FIELDS: Readonly<
  Partial<Record<NotificationEventType, readonly string[]>>
> = {
  "logistics.dispatch_offered": ["offeredProviderAccountIds"],
}

export const MAXIMUM_NOTIFICATION_ARRAY_RECIPIENTS = 500

/** Outbox events in the logistics family that are internal worker signals. */
export const INTERNAL_LOGISTICS_OUTBOX_EVENT_TYPES = [
  "logistics.dispatch_timeout_scheduled",
  "logistics.dispatch_reassignment_hint",
] as const
