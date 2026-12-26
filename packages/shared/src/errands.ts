import { z } from "zod"

import {
  distanceKmSchema,
  moneyAmountSchema,
  ngnCurrencySchema,
  weightKgSchema,
} from "./finance.js"
import { postalAddressSchema } from "./geo.js"

/**
 * Errands (`errands`) vocabulary and requester contracts (EP-04).
 *
 * Errand requests live on the shared logistics request pool (D-04-02) while
 * `errands.request` remains a separate capability namespace. Requests are
 * strict: status, requester, fee, distance and assignment are server-owned.
 */
export const ERRAND_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "ASSIGNED",
  "IN_PROGRESS",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
  "DISPUTED",
  "REFUNDED",
] as const

export type ErrandStatus = (typeof ERRAND_STATUSES)[number]

export const errandStatusSchema = z.enum(ERRAND_STATUSES)

/**
 * D-04-06 cancellation route. `FULL_REFUND` records the obligation for the
 * later cancellation/refund task (EP-04-033); this task never posts money.
 */
export const ERRAND_REFUND_ROUTES = ["NOT_REQUIRED", "FULL_REFUND", "DISPUTE_ONLY"] as const

export type ErrandRefundRoute = (typeof ERRAND_REFUND_ROUTES)[number]

export const errandRefundRouteSchema = z.enum(ERRAND_REFUND_ROUTES)

/**
 * Transactional outbox event vocabulary for errand mutations (EP-04-014).
 * Notification templates/handlers for these events belong to EP-04-043.
 */
export const ERRAND_OUTBOX_EVENT_TYPES = [
  "errand.draft_created",
  "errand.draft_updated",
  "errand.submitted",
  "errand.assigned",
  "errand.progressed",
  "errand.delivered",
  "errand.cancelled",
  "errand.completed",
] as const

export type ErrandOutboxEventType = (typeof ERRAND_OUTBOX_EVENT_TYPES)[number]

export const errandOutboxEventTypeSchema = z.enum(ERRAND_OUTBOX_EVENT_TYPES)

/** Requester-owned view; full addresses are participant-scoped only. */
export const errandRequestSchema = z.strictObject({
  id: z.string().uuid(),
  requesterAccountId: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(2000),
  pickupAddress: postalAddressSchema,
  dropoffAddress: postalAddressSchema,
  weightKg: weightKgSchema,
  status: errandStatusSchema,
  quotedFeeAmount: moneyAmountSchema.nullable(),
  currency: ngnCurrencySchema,
  assignedProviderAccountId: z.string().uuid().nullable(),
  submittedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  /** Server-computed geodesic distance; additive requester view refinement. */
  distanceKm: distanceKmSchema.nullable().optional(),
  /** Server-computed rider share; additive requester view refinement. */
  quotedRiderPayout: moneyAmountSchema.nullable().optional(),
  /** D-04-06 cancellation route when cancelled. */
  refundRoute: errandRefundRouteSchema.nullable().optional(),
  cancelledAt: z.string().datetime().nullable().optional(),
})

export type ErrandRequest = z.infer<typeof errandRequestSchema>

/** List projection: no exact street/contact details. */
export const errandSummarySchema = z.strictObject({
  id: z.string().uuid(),
  title: z.string().min(3).max(160),
  status: errandStatusSchema,
  pickupArea: z.string().min(1).max(160),
  dropoffArea: z.string().min(1).max(160),
  weightKg: weightKgSchema,
  quotedFeeAmount: moneyAmountSchema.nullable(),
  currency: ngnCurrencySchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type ErrandSummary = z.infer<typeof errandSummarySchema>

export const errandPageSchema = z.strictObject({
  data: z.array(errandSummarySchema),
  page: z.strictObject({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export type ErrandPage = z.infer<typeof errandPageSchema>

export const errandEventSchema = z.strictObject({
  id: z.string().uuid(),
  errandId: z.string().uuid(),
  status: errandStatusSchema,
  summary: z.string().min(1).max(500),
  occurredAt: z.string().datetime(),
})

export type ErrandEvent = z.infer<typeof errandEventSchema>

/**
 * D-04-06 errand release timing vocabulary. The requester confirmation route
 * is immediate; otherwise the server-completed delivery time opens a 48-hour
 * auto-release window unless a dispute is open. Release execution belongs to
 * EP-04-030/033.
 */
export const ERRAND_RELEASE_REASON_CODES = [
  "AWAITING_COMPLETION",
  "AWAITING_WINDOW",
  "AUTO_RELEASE_DUE",
  "CONFIRMED",
  "DISPUTE_OPEN",
  "CANCELLED",
  "INVALID_TIMESTAMP",
] as const

export type ErrandReleaseReasonCode = (typeof ERRAND_RELEASE_REASON_CODES)[number]

export const errandReleaseReasonCodeSchema = z.enum(ERRAND_RELEASE_REASON_CODES)

export const errandReleaseEligibilitySchema = z.strictObject({
  eligible: z.boolean(),
  reasonCode: errandReleaseReasonCodeSchema,
  autoReleaseAt: z.string().datetime().nullable(),
})

export type ErrandReleaseEligibility = z.infer<typeof errandReleaseEligibilitySchema>

/**
 * Minimal participant-safe lifecycle projection for the requester or assigned
 * provider: no exact address, contact, description, cancellation reason or
 * account identifiers. Includes append-only status history and computed
 * release eligibility.
 */
export const errandLifecycleSchema = z.strictObject({
  errandId: z.string().uuid(),
  status: errandStatusSchema,
  title: z.string().min(3).max(160),
  pickupArea: z.string().min(1).max(160),
  dropoffArea: z.string().min(1).max(160),
  weightKg: weightKgSchema,
  distanceKm: distanceKmSchema.nullable(),
  quotedFeeAmount: moneyAmountSchema.nullable(),
  quotedRiderPayout: moneyAmountSchema.nullable(),
  currency: ngnCurrencySchema,
  refundRoute: errandRefundRouteSchema.nullable(),
  submittedAt: z.string().datetime().nullable(),
  deliveredAt: z.string().datetime().nullable(),
  confirmedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  releaseEligibility: errandReleaseEligibilitySchema,
  events: z.array(errandEventSchema),
})

export type ErrandLifecycle = z.infer<typeof errandLifecycleSchema>

/**
 * Server-returned draft review/quote preview. Contains no client authority:
 * distance and fees are computed from server-loaded addresses/configuration;
 * addresses/contact are not repeated here.
 */
export const errandReviewSchema = z.strictObject({
  errandId: z.string().uuid(),
  status: errandStatusSchema,
  title: z.string().min(3).max(160),
  pickupArea: z.string().min(1).max(160),
  dropoffArea: z.string().min(1).max(160),
  weightKg: weightKgSchema,
  distanceKm: distanceKmSchema,
  quotedFeeAmount: moneyAmountSchema,
  quotedRiderPayout: moneyAmountSchema,
  currency: ngnCurrencySchema,
})

export type ErrandReview = z.infer<typeof errandReviewSchema>

export const createErrandRequest = z.strictObject({
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(2000),
  pickupAddress: postalAddressSchema,
  dropoffAddress: postalAddressSchema,
  weightKg: weightKgSchema,
})

export type CreateErrandRequest = z.infer<typeof createErrandRequest>

export const updateErrandDraftRequest = z.strictObject({
  title: z.string().min(3).max(160).optional(),
  description: z.string().min(1).max(2000).optional(),
  pickupAddress: postalAddressSchema.optional(),
  dropoffAddress: postalAddressSchema.optional(),
  weightKg: weightKgSchema.optional(),
})

export type UpdateErrandDraftRequest = z.infer<typeof updateErrandDraftRequest>

/** Submit the reviewed draft into the matchable shared request pool. */
export const submitErrandRequest = z.strictObject({})

export type SubmitErrandRequest = z.infer<typeof submitErrandRequest>

export const cancelErrandRequest = z.strictObject({
  reason: z.string().min(3).max(1000),
})

export type CancelErrandRequest = z.infer<typeof cancelErrandRequest>

/** Requester confirmation of an errand; money release follows D-04-06. */
export const confirmErrandCompletionRequest = z.strictObject({})

export type ConfirmErrandCompletionRequest = z.infer<typeof confirmErrandCompletionRequest>

/** Errand funding takes no client fields: fee, payer and split are server-owned. */
export const fundErrandRequest = z.strictObject({})

export type FundErrandRequest = z.infer<typeof fundErrandRequest>

export const errandListQuerySchema = z.strictObject({
  status: errandStatusSchema.optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type ErrandListQuery = z.infer<typeof errandListQuerySchema>

export function isErrandStatus(value: string): value is ErrandStatus {
  return (ERRAND_STATUSES as readonly string[]).includes(value)
}
