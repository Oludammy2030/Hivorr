import { z } from "zod"

import {
  distanceKmSchema,
  moneyAmountSchema,
  ngnCurrencySchema,
  weightKgSchema,
} from "./finance.js"
import { evidenceScanStateSchema } from "./verification.js"

/**
 * Logistics (`logistics`) vocabulary and contracts (EP-04).
 *
 * The shared request pool serves delivery and errand requests under separate
 * `logistics.provide` and `errands.request` namespaces (D-04-02). Requests
 * are strict: dispatch ordering, eligibility, distance, fee, payout and
 * assignment state are server-controlled and never supplied by a client.
 */
export const PROVIDER_TRANSPORT_TYPES = [
  "MOTORCYCLE",
  "BICYCLE",
  "CAR",
  "VAN",
  "TRUCK",
  "OTHER",
] as const

export type ProviderTransportType = (typeof PROVIDER_TRANSPORT_TYPES)[number]

export const PROVIDER_AVAILABILITY_STATES = ["AVAILABLE", "BUSY", "OFFLINE"] as const

export type ProviderAvailabilityState = (typeof PROVIDER_AVAILABILITY_STATES)[number]

export const providerTransportTypeSchema = z.enum(PROVIDER_TRANSPORT_TYPES)
export const providerAvailabilityStateSchema = z.enum(PROVIDER_AVAILABILITY_STATES)

export const providerProfileSchema = z.strictObject({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  displayName: z.string().min(2).max(120),
  serviceAreaText: z.string().min(2).max(200),
  transportType: providerTransportTypeSchema,
  availability: providerAvailabilityStateSchema,
  active: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type ProviderProfile = z.infer<typeof providerProfileSchema>

/** Owner-managed profile fields only; account, lane and KYC are server-owned. */
export const upsertProviderProfileRequest = z.strictObject({
  displayName: z.string().min(2).max(120),
  serviceAreaText: z.string().min(2).max(200),
  transportType: providerTransportTypeSchema,
  availability: providerAvailabilityStateSchema,
})

export type UpsertProviderProfileRequest = z.infer<typeof upsertProviderProfileRequest>

export const updateProviderAvailabilityRequest = z.strictObject({
  availability: providerAvailabilityStateSchema,
})

export type UpdateProviderAvailabilityRequest = z.infer<typeof updateProviderAvailabilityRequest>

// --- Shared request pool ----------------------------------------------------

export const SHARED_REQUEST_POOL_KINDS = ["delivery", "errand"] as const

export type SharedRequestPoolKind = (typeof SHARED_REQUEST_POOL_KINDS)[number]

export const sharedRequestPoolKindSchema = z.enum(SHARED_REQUEST_POOL_KINDS)

/**
 * Provider-facing pool projection. Contains no buyer/requester contact details
 * or exact addresses (G0-05 baseline); values are server-computed (NGN only).
 */
export const sharedRequestPoolItemSchema = z.strictObject({
  id: z.string().uuid(),
  kind: sharedRequestPoolKindSchema,
  pickupArea: z.string().min(1).max(160),
  dropoffArea: z.string().min(1).max(160),
  itemSummary: z.string().min(1).max(200),
  weightKg: weightKgSchema,
  distanceKm: distanceKmSchema,
  quotedDeliveryFee: moneyAmountSchema,
  quotedRiderPayout: moneyAmountSchema,
  currency: ngnCurrencySchema,
  expiresAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
})

export type SharedRequestPoolItem = z.infer<typeof sharedRequestPoolItemSchema>

export const requestPoolQuerySchema = z.strictObject({
  kind: sharedRequestPoolKindSchema.optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type RequestPoolQuery = z.infer<typeof requestPoolQuerySchema>

export const requestPoolPageSchema = z.strictObject({
  data: z.array(sharedRequestPoolItemSchema),
  page: z.strictObject({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export type RequestPoolPage = z.infer<typeof requestPoolPageSchema>

// --- Deterministic dispatch inputs -----------------------------------------

export const DISPATCH_SPEC_VERSION = "ep04-v1" as const

export const DISPATCH_EXCLUSION_REASONS = [
  "REQUEST_NOT_ELIGIBLE",
  "SELF_REQUEST",
  "ALREADY_ASSIGNED",
  "ACCOUNT_INACTIVE",
  "ACTIVITY_INACTIVE",
  "IDENTITY_NOT_APPROVED",
  "LOGISTICS_NOT_APPROVED",
  "KYC_REQUIRED",
  "PAYOUT_DESTINATION_REQUIRED",
  "PROVIDER_INACTIVE",
  "PROVIDER_UNAVAILABLE",
  "SERVICE_AREA_MISMATCH",
  "TRANSPORT_MISMATCH",
  "OUT_OF_RADIUS",
] as const

export type DispatchExclusionReason = (typeof DISPATCH_EXCLUSION_REASONS)[number]

export const dispatchExclusionReasonSchema = z.enum(DISPATCH_EXCLUSION_REASONS)

/**
 * Pure dispatch eligibility input, loaded server-side only. No client score,
 * weight, rank, boost, paid placement or ordering field is accepted.
 */
export const dispatchCandidateInputSchema = z.strictObject({
  providerAccountId: z.string().uuid(),
  distanceMetres: z.number().int().nonnegative(),
  withinRadius: z.boolean(),
  serviceAreaMatch: z.boolean(),
  transportMatch: z.boolean(),
  providerProfileActive: z.boolean(),
  providerAvailable: z.boolean(),
  accountActive: z.boolean(),
  activityActive: z.boolean(),
  identityApproved: z.boolean(),
  logisticsApproved: z.boolean(),
  kycEligible: z.boolean(),
  payoutDestinationVerified: z.boolean(),
  hasActiveAssignment: z.boolean(),
  isRequesterAccount: z.boolean(),
  requestEligible: z.boolean(),
})

export type DispatchCandidateInput = z.infer<typeof dispatchCandidateInputSchema>

/** Strict pure-engine input; rejects unknown or client-authority fields. */
export const dispatchEngineInputSchema = z.strictObject({
  candidates: z.array(dispatchCandidateInputSchema).max(500),
})

export type DispatchEngineInput = z.infer<typeof dispatchEngineInputSchema>

export const dispatchEligibilityDecisionSchema = z.strictObject({
  providerAccountId: z.string().uuid(),
  eligible: z.boolean(),
  exclusionReasons: z.array(dispatchExclusionReasonSchema),
})

export type DispatchEligibilityDecision = z.infer<typeof dispatchEligibilityDecisionSchema>

export const dispatchRankedCandidateSchema = z.strictObject({
  providerAccountId: z.string().uuid(),
  rank: z.number().int().positive(),
  distanceMetres: z.number().int().nonnegative(),
})

export type DispatchRankedCandidate = z.infer<typeof dispatchRankedCandidateSchema>

export const dispatchResultSchema = z.strictObject({
  dispatchVersion: z.literal(DISPATCH_SPEC_VERSION),
  ranked: z.array(dispatchRankedCandidateSchema),
  excluded: z.array(dispatchEligibilityDecisionSchema),
})

export type DispatchResult = z.infer<typeof dispatchResultSchema>

// --- Assignments ------------------------------------------------------------

export const ASSIGNMENT_CONTEXT_TYPES = ["order", "errand"] as const

export type AssignmentContextType = (typeof ASSIGNMENT_CONTEXT_TYPES)[number]

export const ASSIGNMENT_STATUSES = [
  "OFFERED",
  "ACCEPTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
] as const

export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number]

export const assignmentContextTypeSchema = z.enum(ASSIGNMENT_CONTEXT_TYPES)
export const assignmentStatusSchema = z.enum(ASSIGNMENT_STATUSES)

export const assignmentSchema = z.strictObject({
  id: z.string().uuid(),
  contextType: assignmentContextTypeSchema,
  contextId: z.string().uuid(),
  providerAccountId: z.string().uuid(),
  status: assignmentStatusSchema,
  offeredAt: z.string().datetime(),
  acceptedAt: z.string().datetime().nullable(),
  startedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  expiresAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Assignment = z.infer<typeof assignmentSchema>

/** Empty body: provider identity, eligibility and timestamp are server-owned. */
export const acceptAssignmentRequest = z.strictObject({})

export type AcceptAssignmentRequest = z.infer<typeof acceptAssignmentRequest>

/** Strict dispatch trigger for the caller's own ready order or submitted errand. */
export const createDispatchRequest = z.strictObject({
  contextType: assignmentContextTypeSchema,
  contextId: z.string().uuid(),
})

export type CreateDispatchRequest = z.infer<typeof createDispatchRequest>

/**
 * Owner-facing broadcast result. Does not expose the ranked provider account
 * identifiers; those remain server/outbox-only for provider notifications.
 */
export const dispatchBroadcastSchema = z.strictObject({
  dispatchVersion: z.literal(DISPATCH_SPEC_VERSION),
  contextType: assignmentContextTypeSchema,
  contextId: z.string().uuid(),
  rankedCount: z.number().int().nonnegative(),
  excludedCount: z.number().int().nonnegative(),
  offeredCount: z.number().int().nonnegative(),
  offerExpiresAt: z.string().datetime(),
})

export type DispatchBroadcast = z.infer<typeof dispatchBroadcastSchema>

export const assignmentListQuerySchema = z.strictObject({
  status: assignmentStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().trim().min(1).max(128).optional(),
})

export type AssignmentListQuery = z.infer<typeof assignmentListQuerySchema>

/**
 * Transactional outbox vocabulary for logistics dispatch/assignment events
 * (EP-04-020). Timeout events are scheduled with `available_at = expiresAt`
 * and consumed by the worker handler; provider notifications/templates remain
 * EP-04-043.
 */
export const LOGISTICS_OUTBOX_EVENT_TYPES = [
  "logistics.dispatch_offered",
  "logistics.dispatch_timeout_scheduled",
  "logistics.assignment_accepted",
  "logistics.assignment_started",
  "logistics.assignment_completed",
  "logistics.assignment_cancelled",
  "logistics.assignment_expired",
  "logistics.dispatch_reassignment_hint",
  "logistics.delivery_progressed",
  "logistics.delivery_completed",
] as const

export type LogisticsOutboxEventType = (typeof LOGISTICS_OUTBOX_EVENT_TYPES)[number]

export const logisticsOutboxEventTypeSchema = z.enum(LOGISTICS_OUTBOX_EVENT_TYPES)

/** Strict payload consumed by the scheduled dispatch-timeout worker handler. */
export const dispatchTimeoutScheduledPayloadSchema = z.strictObject({
  contextType: assignmentContextTypeSchema,
  contextId: z.string().uuid(),
  offerExpiresAt: z.string().datetime(),
})

export type DispatchTimeoutScheduledPayload = z.infer<typeof dispatchTimeoutScheduledPayloadSchema>

// --- Delivery, stops, tracking and proof of delivery ------------------------

export const DELIVERY_STATUSES = [
  "ASSIGNED",
  "PICKED_UP",
  "IN_TRANSIT",
  "ARRIVED",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
] as const

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number]

export const DELIVERY_LEG_STATUSES = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const

export type DeliveryLegStatus = (typeof DELIVERY_LEG_STATUSES)[number]

export const DELIVERY_STOP_STATUSES = [
  "PENDING",
  "ARRIVED",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const

export type DeliveryStopStatus = (typeof DELIVERY_STOP_STATUSES)[number]

export const DELIVERY_PROGRESS_ACTIONS = ["PICK_UP", "START_TRANSIT", "ARRIVE"] as const

export type DeliveryProgressAction = (typeof DELIVERY_PROGRESS_ACTIONS)[number]

export const TRACKING_EVENT_TYPES = [
  "DELIVERY_STATUS_CHANGED",
  "DELIVERY_PROGRESS",
  "STOP_COMPLETED",
  "DELIVERY_COMPLETED",
  "DELIVERY_FAILED",
  "ASSIGNMENT_CANCELLED",
] as const

export type TrackingEventType = (typeof TRACKING_EVENT_TYPES)[number]

export const deliveryStatusSchema = z.enum(DELIVERY_STATUSES)
export const deliveryLegStatusSchema = z.enum(DELIVERY_LEG_STATUSES)
export const deliveryStopStatusSchema = z.enum(DELIVERY_STOP_STATUSES)
export const deliveryProgressActionSchema = z.enum(DELIVERY_PROGRESS_ACTIONS)
export const trackingEventTypeSchema = z.enum(TRACKING_EVENT_TYPES)

export const deliveryLegSchema = z.strictObject({
  id: z.string().uuid(),
  deliveryId: z.string().uuid(),
  sequence: z.number().int().positive(),
  status: deliveryLegStatusSchema,
  startedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
})

export type DeliveryLeg = z.infer<typeof deliveryLegSchema>

/** Ordered multi-stop stop (G0-04): label is an area/label, not a private address. */
export const deliveryStopSchema = z.strictObject({
  id: z.string().uuid(),
  deliveryId: z.string().uuid(),
  sequence: z.number().int().positive(),
  label: z.string().min(1).max(160),
  status: deliveryStopStatusSchema,
  completedAt: z.string().datetime().nullable(),
})

export type DeliveryStop = z.infer<typeof deliveryStopSchema>

export const deliverySchema = z.strictObject({
  id: z.string().uuid(),
  assignmentId: z.string().uuid(),
  contextType: assignmentContextTypeSchema,
  contextId: z.string().uuid(),
  status: deliveryStatusSchema,
  stops: z.array(deliveryStopSchema).min(1).max(20),
  legs: z.array(deliveryLegSchema).min(1).max(20),
  completedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Delivery = z.infer<typeof deliverySchema>

export const progressDeliveryRequest = z.strictObject({
  action: deliveryProgressActionSchema,
  stopId: z.string().uuid().optional(),
})

export type ProgressDeliveryRequest = z.infer<typeof progressDeliveryRequest>

export const completeDeliveryStopRequest = z.strictObject({
  stopId: z.string().uuid(),
})

export type CompleteDeliveryStopRequest = z.infer<typeof completeDeliveryStopRequest>

/**
 * Completion request (D-04-11). The recipient-supplied single-use 6-digit
 * confirmation code is required with 1–5 CLEAN JPEG/PNG proof photos; the
 * server verifies the code with a keyed hash and never returns it to the rider.
 */
export const completeDeliveryRequest = z.strictObject({
  note: z.string().max(1000).optional(),
  evidenceIds: z.array(z.string().uuid()).min(1).max(5).optional(),
  confirmationCode: z.string().regex(/^\d{6}$/),
})

export type CompleteDeliveryRequest = z.infer<typeof completeDeliveryRequest>

export const PROOF_OF_DELIVERY_MAX_BYTES = 25 * 1024 * 1024
export const PROOF_OF_DELIVERY_MAX_FILES = 5
/** Hard lifetime upload-attempt cap per delivery; failed/infected rows stay retained but do not consume a photo slot. */
export const PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS = 15
export const PROOF_OF_DELIVERY_PHOTO_CONTENT_TYPES = ["image/jpeg", "image/png"] as const

export type ProofOfDeliveryPhotoContentType = (typeof PROOF_OF_DELIVERY_PHOTO_CONTENT_TYPES)[number]

export const proofOfDeliveryUploadRequest = z.strictObject({
  contentType: z.enum(PROOF_OF_DELIVERY_PHOTO_CONTENT_TYPES),
  sizeBytes: z.number().int().positive().max(PROOF_OF_DELIVERY_MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
})

export type ProofOfDeliveryUploadRequest = z.infer<typeof proofOfDeliveryUploadRequest>

/** Private evidence metadata only: no object key, bucket or public URL. */
export const proofOfDeliveryEvidenceSchema = z.strictObject({
  evidenceId: z.string().uuid(),
  contentType: z.enum(PROOF_OF_DELIVERY_PHOTO_CONTENT_TYPES),
  sizeBytes: z.number().int().positive().max(PROOF_OF_DELIVERY_MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  scanState: evidenceScanStateSchema,
})

export type ProofOfDeliveryEvidence = z.infer<typeof proofOfDeliveryEvidenceSchema>

export const proofOfDeliveryViewSchema = z.strictObject({
  deliveryId: z.string().uuid(),
  note: z.string().max(1000).nullable(),
  // Retained upload-attempt metadata can exceed the five active/clean photo
  // slots because FAILED/INFECTED rows are kept for audit/retention.
  evidence: z.array(proofOfDeliveryEvidenceSchema).max(PROOF_OF_DELIVERY_MAX_UPLOAD_ATTEMPTS),
  recordedAt: z.string().datetime().nullable(),
})

export type ProofOfDeliveryView = z.infer<typeof proofOfDeliveryViewSchema>

/**
 * Recipient-only confirmation-code view (D-04-11). The code is returned only
 * to the buyer/requester while the delivery is active and unused; the rider
 * API never returns it. Null means the code is no longer available (terminal
 * delivery or invalidated code).
 */
export const deliveryConfirmationCodeViewSchema = z.strictObject({
  deliveryId: z.string().uuid(),
  code: z
    .string()
    .regex(/^\d{6}$/)
    .nullable(),
})

export type DeliveryConfirmationCodeView = z.infer<typeof deliveryConfirmationCodeViewSchema>

export const trackingEventSchema = z.strictObject({
  id: z.string().uuid(),
  contextType: assignmentContextTypeSchema,
  contextId: z.string().uuid(),
  deliveryId: z.string().uuid(),
  sequence: z.number().int().positive(),
  eventType: trackingEventTypeSchema,
  deliveryStatus: deliveryStatusSchema,
  stopSequence: z.number().int().positive().nullable(),
  occurredAt: z.string().datetime(),
})

export type TrackingEvent = z.infer<typeof trackingEventSchema>

export const trackingEventListQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type TrackingEventListQuery = z.infer<typeof trackingEventListQuerySchema>

// --- Participant-only real-time tracking stream (SSE) -----------------------

export const TRACKING_STREAM_CONTEXT_TYPES = ["order", "errand", "delivery"] as const

export type TrackingStreamContextType = (typeof TRACKING_STREAM_CONTEXT_TYPES)[number]

export const trackingStreamContextTypeSchema = z.enum(TRACKING_STREAM_CONTEXT_TYPES)

/**
 * The stream cursor is the last received tracking event id (also sent as the
 * standard SSE Last-Event-ID header on reconnect). It is server-validated
 * against the requested order/errand/delivery scope before the stream opens.
 */
export const trackingStreamQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(1024).optional(),
})

export type TrackingStreamQuery = z.infer<typeof trackingStreamQuerySchema>

export const TRACKING_STREAM_EVENT_NAME = "tracking" as const
export const TRACKING_STREAM_LAST_EVENT_ID_HEADER = "Last-Event-ID" as const
export const TRACKING_STREAM_CONNECTED_FRAME = ": connected\n\n" as const
export const TRACKING_STREAM_HEARTBEAT_FRAME = ": heartbeat\n\n" as const
export const TRACKING_STREAM_MAX_FRAME_BYTES = 4096

/** One SSE tracking event payload: the strict allowlisted tracking event. */
export const trackingStreamEventSchema = trackingEventSchema

export type TrackingStreamEvent = TrackingEvent

// --- Rider performance ------------------------------------------------------

export const riderPerformanceQuerySchema = z.strictObject({
  from: z.string().datetime(),
  to: z.string().datetime(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type RiderPerformanceQuery = z.infer<typeof riderPerformanceQuerySchema>

/** One completed delivery in the caller-rider performance breakdown (no address/contact/PII). */
export const riderCompletedDeliverySchema = z.strictObject({
  deliveryId: z.string().uuid(),
  contextType: z.enum(["order", "errand"]),
  contextId: z.string().uuid(),
  acceptedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
  onTime: z.boolean(),
})

export type RiderCompletedDelivery = z.infer<typeof riderCompletedDeliverySchema>

/** Server-derived rider performance; rating aggregate follows D-04-09. */
export const riderPerformanceSummarySchema = z.strictObject({
  riderAccountId: z.string().uuid(),
  from: z.string().datetime(),
  to: z.string().datetime(),
  currency: ngnCurrencySchema,
  completedDeliveries: z.number().int().nonnegative(),
  onTimeDeliveries: z.number().int().nonnegative(),
  onTimeRate: z.number().min(0).max(1).nullable(),
  ratingCount: z.number().int().nonnegative(),
  ratingAverage: z.number().nonnegative().nullable(),
  totalEarnings: moneyAmountSchema,
  deliveries: z.array(riderCompletedDeliverySchema).max(100),
  nextCursor: z.string().min(1).max(1024).nullable(),
})

export type RiderPerformanceSummary = z.infer<typeof riderPerformanceSummarySchema>

export function isAssignmentStatus(value: string): value is AssignmentStatus {
  return (ASSIGNMENT_STATUSES as readonly string[]).includes(value)
}
