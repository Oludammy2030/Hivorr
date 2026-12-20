import { z } from "zod"

import { disputeStatusSchema, escrowStateSchema, moneyAmountSchema } from "./finance.js"
import { evidenceScanStateSchema, kycTierSchema } from "./verification.js"

/** G0-01 (2026-12-20): services use NGN only; no mixed currency or FX. */
export const SERVICES_LAUNCH_CURRENCY = "NGN" as const

export const servicesCurrencySchema = z.literal(SERVICES_LAUNCH_CURRENCY)

export type ServicesCurrency = z.infer<typeof servicesCurrencySchema>

/**
 * Professional services vocabulary and contracts (EP-03).
 *
 * One vocabulary across the API, the worker and every client. State lists are
 * the approved domain vocabulary; transition rules live in the service layer
 * and the database, not here. Requests are strict: unknown fields, client
 * supplied parties/status/amounts and ranking or eligibility authority are
 * rejected. No policy default (fee rate, release outcome, review scale) is
 * encoded in this module.
 */
export const SERVICE_LISTING_STATUSES = ["DRAFT", "PUBLISHED", "PAUSED", "ARCHIVED"] as const

export type ServiceListingStatus = (typeof SERVICE_LISTING_STATUSES)[number]

export const PORTFOLIO_ITEM_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const

export type PortfolioItemStatus = (typeof PORTFOLIO_ITEM_STATUSES)[number]

/** Public portfolio media limits (EP-03-024). Only public-media image types. */
export const PORTFOLIO_MEDIA_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const

export type PortfolioMediaContentType = (typeof PORTFOLIO_MEDIA_CONTENT_TYPES)[number]

export const PORTFOLIO_MEDIA_MAX_BYTES = 10 * 1024 * 1024

export const JOB_STATUSES = ["DRAFT", "OPEN", "PAUSED", "CLOSED", "CANCELLED"] as const

export type JobStatus = (typeof JOB_STATUSES)[number]

export const APPLICATION_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "SHORTLISTED",
  "REJECTED",
  "WITHDRAWN",
  "ACCEPTED",
] as const

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

export const APPLICATION_REVIEW_DECISIONS = ["SHORTLIST", "REJECT", "ACCEPT"] as const

export type ApplicationReviewDecision = (typeof APPLICATION_REVIEW_DECISIONS)[number]

export const ENGAGEMENT_STATUSES = [
  "PENDING_FUNDING",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
  "DISPUTED",
] as const

export type EngagementStatus = (typeof ENGAGEMENT_STATUSES)[number]

export const MILESTONE_STATUSES = [
  "PENDING_FUNDING",
  "FUNDED",
  "SUBMITTED",
  "REVISION_REQUESTED",
  "APPROVED",
  "REJECTED",
  "RELEASED",
  "REFUNDED",
  "CANCELLED",
  "DISPUTED",
  "PARTIALLY_RELEASED",
] as const

export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number]

export const MILESTONE_CLIENT_DECISIONS = ["approve", "reject", "request_revision"] as const

export type MilestoneClientDecision = (typeof MILESTONE_CLIENT_DECISIONS)[number]

export const DELIVERABLE_STATUSES = ["SUBMITTED", "ACCEPTED", "REJECTED", "SUPERSEDED"] as const

export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number]

export const APPOINTMENT_STATUSES = ["SCHEDULED", "RESCHEDULED", "CANCELLED", "COMPLETED"] as const

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

/** G0-06 (2026-12-20): appointment scheduling and advisory availability rules. */
export const APPOINTMENT_REMINDER_LEAD_HOURS = 24
export const APPOINTMENT_NOTE_MAX_LENGTH = 1000
export const APPOINTMENT_REASON_MIN_LENGTH = 3
export const APPOINTMENT_REASON_MAX_LENGTH = 1000
export const AVAILABILITY_DAY_MIN = 1
export const AVAILABILITY_DAY_MAX = 7
export const LOCAL_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Review visibility states (G0-04, decided 2026-12-20): a review starts
 * `SUBMITTED` and is hidden from the counterparty until both parties submit or
 * the 14-day window closes, then revealed together; moderation may hide a
 * revealed or submitted review with a reason. Reviews are immutable.
 */
export const REVIEW_STATUSES = ["SUBMITTED", "REVEALED", "MODERATED"] as const

export type ReviewStatus = (typeof REVIEW_STATUSES)[number]

export const REVIEW_RATING_MIN = 1
export const REVIEW_RATING_MAX = 5
export const REVIEW_WINDOW_DAYS = 14
export const REVIEW_COMMENT_MAX_LENGTH = 2000
export const REVIEW_RESPONSE_MAX_LENGTH = 2000
export const REVIEW_MODERATION_REASON_MAX_LENGTH = 1000

/** Release arrangements recorded by the founder on 2026-11-21. */
export const RELEASE_ARRANGEMENTS = [
  "daily",
  "weekly",
  "monthly",
  "milestone",
  "completion",
] as const

export type ReleaseArrangement = (typeof RELEASE_ARRANGEMENTS)[number]

/** Dispute outcomes decided under BD-D03 on 2026-12-20. */
export const SERVICE_DISPUTE_OUTCOMES = [
  "RELEASE_TO_PROVIDER",
  "REFUND_TO_CLIENT",
  "PARTIAL_RELEASE_REFUND",
] as const

export type ServiceDisputeOutcome = (typeof SERVICE_DISPUTE_OUTCOMES)[number]

export const serviceListingStatusSchema = z.enum(SERVICE_LISTING_STATUSES)
export const portfolioItemStatusSchema = z.enum(PORTFOLIO_ITEM_STATUSES)
export const portfolioMediaContentTypeSchema = z.enum(PORTFOLIO_MEDIA_CONTENT_TYPES)
export const jobStatusSchema = z.enum(JOB_STATUSES)
export const applicationStatusSchema = z.enum(APPLICATION_STATUSES)
export const applicationReviewDecisionSchema = z.enum(APPLICATION_REVIEW_DECISIONS)
export const engagementStatusSchema = z.enum(ENGAGEMENT_STATUSES)
export const milestoneStatusSchema = z.enum(MILESTONE_STATUSES)
export const milestoneClientDecisionSchema = z.enum(MILESTONE_CLIENT_DECISIONS)
export const deliverableStatusSchema = z.enum(DELIVERABLE_STATUSES)
export const appointmentStatusSchema = z.enum(APPOINTMENT_STATUSES)
export const reviewStatusSchema = z.enum(REVIEW_STATUSES)
export const releaseArrangementSchema = z.enum(RELEASE_ARRANGEMENTS)
export const serviceDisputeOutcomeSchema = z.enum(SERVICE_DISPUTE_OUTCOMES)

// --- Service listings and portfolio -----------------------------------------

export const serviceListingSchema = z.strictObject({
  id: z.string().uuid(),
  professionalAccountId: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(4000),
  professionId: z.string().uuid().nullable(),
  skills: z.array(z.string().min(1).max(80)).max(50),
  rateAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  status: serviceListingStatusSchema,
  publishedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type ServiceListing = z.infer<typeof serviceListingSchema>

/** Public discovery projection: no account, private, payout or evidence fields. */
export const publicServiceListingSchema = z.strictObject({
  id: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(4000),
  professionId: z.string().uuid().nullable(),
  skills: z.array(z.string().min(1).max(80)).max(50),
  rateAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  status: serviceListingStatusSchema,
  publishedAt: z.string().datetime().nullable(),
})

export type PublicServiceListing = z.infer<typeof publicServiceListingSchema>

/** Strict discovery query. Unknown fields (score, weight, eligibility) fail. */
export const serviceListingSearchQuerySchema = z.strictObject({
  q: z.string().min(1).max(120).optional(),
  professionId: z.string().uuid().optional(),
  skills: z.string().min(1).max(500).optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type ServiceListingSearchQuery = z.infer<typeof serviceListingSearchQuerySchema>

export const createServiceListingRequest = z.strictObject({
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(4000),
  professionId: z.string().uuid().nullable().optional(),
  skills: z.array(z.string().min(1).max(80)).max(50).optional(),
  rateAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
})

export type CreateServiceListingRequest = z.infer<typeof createServiceListingRequest>

export const updateServiceListingRequest = z.strictObject({
  title: z.string().min(3).max(160).optional(),
  description: z.string().min(1).max(4000).optional(),
  professionId: z.string().uuid().nullable().optional(),
  skills: z.array(z.string().min(1).max(80)).max(50).optional(),
  rateAmount: moneyAmountSchema.optional(),
  currency: servicesCurrencySchema.optional(),
})

export type UpdateServiceListingRequest = z.infer<typeof updateServiceListingRequest>

export const portfolioItemSchema = z.strictObject({
  id: z.string().uuid(),
  professionalAccountId: z.string().uuid(),
  title: z.string().min(1).max(160),
  description: z.string().max(2000).nullable(),
  mediaKey: z.string().min(1).max(512).nullable(),
  professionId: z.string().uuid().nullable(),
  status: portfolioItemStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type PortfolioItem = z.infer<typeof portfolioItemSchema>

export const publicPortfolioItemSchema = z.strictObject({
  id: z.string().uuid(),
  title: z.string().min(1).max(160),
  description: z.string().max(2000).nullable(),
  mediaKey: z.string().min(1).max(512).nullable(),
  professionId: z.string().uuid().nullable(),
  status: portfolioItemStatusSchema,
})

export type PublicPortfolioItem = z.infer<typeof publicPortfolioItemSchema>

/** Public detail projection: the listing plus its published portfolio items. */
export const publicServiceListingDetailSchema = z.strictObject({
  ...publicServiceListingSchema.shape,
  portfolio: z.array(publicPortfolioItemSchema).max(20),
})

export type PublicServiceListingDetail = z.infer<typeof publicServiceListingDetailSchema>

export const createPortfolioItemRequest = z.strictObject({
  title: z.string().min(1).max(160),
  description: z.string().max(2000).nullable().optional(),
  mediaKey: z.string().min(1).max(512).nullable().optional(),
  professionId: z.string().uuid().nullable().optional(),
})

export type CreatePortfolioItemRequest = z.infer<typeof createPortfolioItemRequest>

export const updatePortfolioItemRequest = z.strictObject({
  title: z.string().min(1).max(160).optional(),
  description: z.string().max(2000).nullable().optional(),
  mediaKey: z.string().min(1).max(512).nullable().optional(),
  professionId: z.string().uuid().nullable().optional(),
})

export type UpdatePortfolioItemRequest = z.infer<typeof updatePortfolioItemRequest>

export const portfolioMediaUploadRequest = z.strictObject({
  contentType: portfolioMediaContentTypeSchema,
  sizeBytes: z.number().int().min(1).max(PORTFOLIO_MEDIA_MAX_BYTES),
})

export type PortfolioMediaUploadRequest = z.infer<typeof portfolioMediaUploadRequest>

/** Pre-signed public-media upload; ownership and bucket are server-owned. */
export const portfolioMediaUploadSchema = z.strictObject({
  mediaKey: z.string().min(1).max(512),
  bucket: z.literal("public-media"),
  uploadUrl: z.string().min(1),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string().datetime(),
  publicUrl: z.string().min(1).nullable(),
})

export type PortfolioMediaUpload = z.infer<typeof portfolioMediaUploadSchema>

// --- Jobs and applications --------------------------------------------------

export const jobSchema = z.strictObject({
  id: z.string().uuid(),
  clientAccountId: z.string().uuid(),
  businessId: z.string().uuid().nullable(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(8000),
  professionId: z.string().uuid().nullable(),
  budgetAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  locationText: z.string().max(200).nullable(),
  status: jobStatusSchema,
  publishedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Job = z.infer<typeof jobSchema>

/** Public discovery projection: no client account, business or internal fields. */
export const publicJobSchema = z.strictObject({
  id: z.string().uuid(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(8000),
  professionId: z.string().uuid().nullable(),
  budgetAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  locationText: z.string().max(200).nullable(),
  status: jobStatusSchema,
  publishedAt: z.string().datetime().nullable(),
})

export type PublicJob = z.infer<typeof publicJobSchema>

export const createJobRequest = z.strictObject({
  businessId: z.string().uuid().optional(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(8000),
  professionId: z.string().uuid().nullable().optional(),
  budgetAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  locationText: z.string().min(1).max(200).optional(),
})

export type CreateJobRequest = z.infer<typeof createJobRequest>

export const updateJobRequest = z.strictObject({
  title: z.string().min(3).max(160).optional(),
  description: z.string().min(1).max(8000).optional(),
  professionId: z.string().uuid().nullable().optional(),
  budgetAmount: moneyAmountSchema.optional(),
  currency: servicesCurrencySchema.optional(),
  locationText: z.string().min(1).max(200).optional(),
})

export type UpdateJobRequest = z.infer<typeof updateJobRequest>

/** Strict job discovery query. Unknown ranking-authority fields fail. */
export const jobSearchQuerySchema = z.strictObject({
  q: z.string().min(1).max(120).optional(),
  professionId: z.string().uuid().optional(),
  locationText: z.string().min(1).max(200).optional(),
  cursor: z.string().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type JobSearchQuery = z.infer<typeof jobSearchQuerySchema>

export const applicationSchema = z.strictObject({
  id: z.string().uuid(),
  jobId: z.string().uuid(),
  professionalAccountId: z.string().uuid(),
  coverNote: z.string().max(4000),
  proposedAmount: moneyAmountSchema.nullable(),
  currency: servicesCurrencySchema.nullable(),
  status: applicationStatusSchema,
  submittedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Application = z.infer<typeof applicationSchema>

export const createApplicationRequest = z
  .strictObject({
    coverNote: z.string().min(1).max(4000),
    proposedAmount: moneyAmountSchema.optional(),
    currency: servicesCurrencySchema.optional(),
  })
  .superRefine((value, context) => {
    if ((value.proposedAmount === undefined) !== (value.currency === undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["proposedAmount"],
        message: "proposedAmount and currency must be provided together.",
      })
    }
  })

export type CreateApplicationRequest = z.infer<typeof createApplicationRequest>

export const updateApplicationRequest = z
  .strictObject({
    coverNote: z.string().min(1).max(4000).optional(),
    proposedAmount: moneyAmountSchema.nullable().optional(),
    currency: servicesCurrencySchema.nullable().optional(),
  })
  .superRefine((value, context) => {
    const hasAmount = value.proposedAmount !== undefined
    const hasCurrency = value.currency !== undefined
    if (hasAmount !== hasCurrency) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["proposedAmount"],
        message: "proposedAmount and currency must be provided together.",
      })
      return
    }
    if (hasAmount && (value.proposedAmount === null) !== (value.currency === null)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["proposedAmount"],
        message: "proposedAmount and currency must both be set or both be cleared.",
      })
    }
  })

export type UpdateApplicationRequest = z.infer<typeof updateApplicationRequest>

export const applicationReviewDecisionRequest = z.strictObject({
  decision: applicationReviewDecisionSchema,
  reason: z.string().min(3).max(1000).optional(),
})

export type ApplicationReviewDecisionRequest = z.infer<typeof applicationReviewDecisionRequest>

// --- Engagements, milestones and deliverables -------------------------------

export const engagementMilestoneTermSchema = z.strictObject({
  sequence: z.number().int().positive(),
  title: z.string().min(1).max(160),
  description: z.string().max(4000).nullable(),
  amount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  dueAt: z.string().datetime().nullable(),
})

export type EngagementMilestoneTerm = z.infer<typeof engagementMilestoneTermSchema>

/** Immutable versioned snapshot of the agreed contract terms (EP-03-020). */
export const engagementTermsSnapshotSchema = z.strictObject({
  version: z.number().int().positive(),
  title: z.string().min(3).max(160),
  description: z.string().min(1).max(8000),
  clientAccountId: z.string().uuid(),
  professionalAccountId: z.string().uuid(),
  jobId: z.string().uuid(),
  applicationId: z.string().uuid(),
  totalAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  releaseArrangement: releaseArrangementSchema,
  milestones: z.array(engagementMilestoneTermSchema).min(1).max(20),
})

export type EngagementTermsSnapshot = z.infer<typeof engagementTermsSnapshotSchema>

export const engagementSchema = z.strictObject({
  id: z.string().uuid(),
  jobId: z.string().uuid(),
  applicationId: z.string().uuid(),
  clientAccountId: z.string().uuid(),
  professionalAccountId: z.string().uuid(),
  title: z.string().min(3).max(160),
  totalAmount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  releaseArrangement: releaseArrangementSchema,
  status: engagementStatusSchema,
  termsReference: z.string().min(1).max(120),
  termsVersion: z.number().int().positive(),
  termsSnapshot: engagementTermsSnapshotSchema,
  completedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Engagement = z.infer<typeof engagementSchema>

/** The server derives parties, job, amount and currency from the application. */
export const createEngagementMilestoneRequest = z.strictObject({
  title: z.string().min(1).max(160),
  description: z.string().max(4000).optional(),
  amount: moneyAmountSchema,
  dueAt: z.string().datetime().optional(),
})

export type CreateEngagementMilestoneRequest = z.infer<typeof createEngagementMilestoneRequest>

export const createEngagementRequest = z.strictObject({
  applicationId: z.string().uuid(),
  releaseArrangement: releaseArrangementSchema,
  /** Omit for a simple engagement: one milestone covering the full amount. */
  milestones: z.array(createEngagementMilestoneRequest).min(1).max(20).optional(),
})

export type CreateEngagementRequest = z.infer<typeof createEngagementRequest>

export const milestoneSchema = z.strictObject({
  id: z.string().uuid(),
  engagementId: z.string().uuid(),
  sequence: z.number().int().positive(),
  title: z.string().min(1).max(160),
  description: z.string().max(4000).nullable(),
  amount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  status: milestoneStatusSchema,
  dueAt: z.string().datetime().nullable(),
  submittedAt: z.string().datetime().nullable(),
  approvedAt: z.string().datetime().nullable(),
  releasedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Milestone = z.infer<typeof milestoneSchema>

/** BD-D03 release eligibility outcomes (computed server-side; never client-supplied). */
export const MILESTONE_RELEASE_ELIGIBILITY_REASONS = [
  "CLIENT_ACCEPTED",
  "AUTO_RELEASE_WINDOW_ELAPSED",
  "AWAITING_CLIENT_DECISION",
  "AUTO_RELEASE_WINDOW_OPEN",
  "DISPUTED",
  "ENGAGEMENT_NOT_ACTIVE",
  "REVISION_REQUESTED",
  "REJECTED",
  "NOT_FUNDED",
  "NOT_SUBMITTED",
  "ALREADY_TERMINAL",
  "CANCELLED",
] as const

export type MilestoneReleaseEligibilityReason =
  (typeof MILESTONE_RELEASE_ELIGIBILITY_REASONS)[number]

export const milestoneReleaseEligibilityReasonSchema = z.enum(MILESTONE_RELEASE_ELIGIBILITY_REASONS)

export const milestoneReleaseEligibilitySchema = z.strictObject({
  eligible: z.boolean(),
  reasonCode: milestoneReleaseEligibilityReasonSchema,
  autoReleaseAt: z.string().datetime().nullable(),
})

export type MilestoneReleaseEligibility = z.infer<typeof milestoneReleaseEligibilitySchema>

/** Participant-only engagement detail with the created milestone schedule. */
export const engagementDetailSchema = z.strictObject({
  ...engagementSchema.shape,
  milestones: z.array(milestoneSchema),
})

export type EngagementDetail = z.infer<typeof engagementDetailSchema>

export const createMilestoneRequest = z.strictObject({
  title: z.string().min(1).max(160),
  description: z.string().max(4000).optional(),
  amount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  dueAt: z.string().datetime().optional(),
})

export type CreateMilestoneRequest = z.infer<typeof createMilestoneRequest>

export const deliverableSchema = z.strictObject({
  id: z.string().uuid(),
  milestoneId: z.string().uuid(),
  submittedByAccountId: z.string().uuid(),
  description: z.string().min(1).max(4000),
  evidenceIds: z.array(z.string().uuid()).max(10),
  status: deliverableStatusSchema,
  submittedAt: z.string().datetime(),
  reviewedAt: z.string().datetime().nullable(),
})

export type Deliverable = z.infer<typeof deliverableSchema>

/** Private evidence metadata; object keys and URLs are never projected. */
export const serviceEvidenceMetadataSchema = z.strictObject({
  evidenceId: z.string().uuid(),
  contentType: z.string().min(3).max(120),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(25 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  scanState: evidenceScanStateSchema,
})

export type ServiceEvidenceMetadata = z.infer<typeof serviceEvidenceMetadataSchema>

export const deliverableDetailSchema = z.strictObject({
  ...deliverableSchema.shape,
  evidence: z.array(serviceEvidenceMetadataSchema),
})

export type DeliverableDetail = z.infer<typeof deliverableDetailSchema>

export const submitDeliverableRequest = z.strictObject({
  description: z.string().min(1).max(4000),
  evidenceIds: z.array(z.string().uuid()).max(10),
})

export type SubmitDeliverableRequest = z.infer<typeof submitDeliverableRequest>

export const clientMilestoneDecisionRequest = z.strictObject({
  decision: milestoneClientDecisionSchema,
  reason: z.string().min(3).max(1000).optional(),
})

export type ClientMilestoneDecisionRequest = z.infer<typeof clientMilestoneDecisionRequest>

/** Declared private delivery evidence file; bytes go to the signed URL. */
export const serviceEvidenceUploadRequest = z.strictObject({
  contentType: z.string().min(3).max(120),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(25 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
})

export type ServiceEvidenceUploadRequest = z.infer<typeof serviceEvidenceUploadRequest>

export const milestoneWorkflowSchema = z.strictObject({
  ...milestoneSchema.shape,
  deliverables: z.array(deliverableDetailSchema),
  releaseEligibility: milestoneReleaseEligibilitySchema,
})

export type MilestoneWorkflow = z.infer<typeof milestoneWorkflowSchema>

// --- Escrow funding, release and reconciliation statement -------------------

/** Optional milestone selector; amount, currency and payer are server-owned. */
export const fundEngagementRequest = z.strictObject({
  milestoneId: z.string().uuid().optional(),
})

export type FundEngagementRequest = z.infer<typeof fundEngagementRequest>

/** Empty body; a release request carries no client-supplied amount or state. */
export const releaseMilestoneRequest = z.strictObject({})

export type ReleaseMilestoneRequest = z.infer<typeof releaseMilestoneRequest>

export const escrowMilestoneViewSchema = z.strictObject({
  milestoneId: z.string().uuid(),
  sequence: z.number().int().positive(),
  title: z.string().min(1).max(160),
  amount: moneyAmountSchema,
  currency: servicesCurrencySchema,
  milestoneStatus: milestoneStatusSchema,
  escrowId: z.string().uuid().nullable(),
  escrowState: escrowStateSchema.nullable(),
  escrowIn: moneyAmountSchema,
  held: moneyAmountSchema,
  released: moneyAmountSchema,
  refunded: moneyAmountSchema,
  platformFee: moneyAmountSchema,
  releasedAt: z.string().datetime().nullable(),
})

export type EscrowMilestoneView = z.infer<typeof escrowMilestoneViewSchema>

/**
 * Server-computed escrow statement derived from ledger postings. `platformFee`
 * is the fee handoff slot for EP-03-031; it stays zero until fee postings exist.
 */
export const escrowStatementSchema = z.strictObject({
  engagementId: z.string().uuid(),
  currency: servicesCurrencySchema,
  escrowIn: moneyAmountSchema,
  held: moneyAmountSchema,
  released: moneyAmountSchema,
  refunded: moneyAmountSchema,
  platformFee: moneyAmountSchema,
  milestones: z.array(escrowMilestoneViewSchema),
})

export type EscrowStatement = z.infer<typeof escrowStatementSchema>

// --- Reviews and appointments -----------------------------------------------

export const reviewSchema = z.strictObject({
  id: z.string().uuid(),
  engagementId: z.string().uuid(),
  reviewerAccountId: z.string().uuid(),
  revieweeAccountId: z.string().uuid(),
  /** G0-04: integer rating 1–5 (matches the prototype's 5-star display). */
  rating: z.number().int().min(REVIEW_RATING_MIN).max(REVIEW_RATING_MAX),
  comment: z.string().max(REVIEW_COMMENT_MAX_LENGTH).nullable(),
  status: reviewStatusSchema,
  createdAt: z.string().datetime(),
  revealedAt: z.string().datetime().nullable(),
  moderatedAt: z.string().datetime().nullable(),
  moderationReason: z.string().max(REVIEW_MODERATION_REASON_MAX_LENGTH).nullable(),
})

export type Review = z.infer<typeof reviewSchema>

/** One immutable response by the reviewed party to a revealed review (G0-04). */
export const reviewResponseSchema = z.strictObject({
  id: z.string().uuid(),
  reviewId: z.string().uuid(),
  responderAccountId: z.string().uuid(),
  body: z.string().min(1).max(REVIEW_RESPONSE_MAX_LENGTH),
  createdAt: z.string().datetime(),
})

export type ReviewResponse = z.infer<typeof reviewResponseSchema>

export const reviewDetailSchema = z.strictObject({
  ...reviewSchema.shape,
  response: reviewResponseSchema.nullable(),
})

export type ReviewDetail = z.infer<typeof reviewDetailSchema>

/**
 * Participant view of an engagement's double-blind review state. The
 * counterparty review is projected only once `REVEALED`; a hidden or moderated
 * review is never returned to the counterparty.
 */
export const engagementReviewsSchema = z.strictObject({
  engagementId: z.string().uuid(),
  engagementStatus: engagementStatusSchema,
  completedAt: z.string().datetime().nullable(),
  reviewWindowClosesAt: z.string().datetime().nullable(),
  windowOpen: z.boolean(),
  canSubmit: z.boolean(),
  myReview: reviewDetailSchema.nullable(),
  counterpartyReview: reviewDetailSchema.nullable(),
})

export type EngagementReviews = z.infer<typeof engagementReviewsSchema>

export const createReviewRequest = z.strictObject({
  rating: z.number().int().min(REVIEW_RATING_MIN).max(REVIEW_RATING_MAX),
  comment: z.string().max(REVIEW_COMMENT_MAX_LENGTH).optional(),
})

export type CreateReviewRequest = z.infer<typeof createReviewRequest>

export const createReviewResponseRequest = z.strictObject({
  body: z.string().min(1).max(REVIEW_RESPONSE_MAX_LENGTH),
})

export type CreateReviewResponseRequest = z.infer<typeof createReviewResponseRequest>

export const moderateReviewRequest = z.strictObject({
  reason: z.string().min(1).max(REVIEW_MODERATION_REASON_MAX_LENGTH),
})

export type ModerateReviewRequest = z.infer<typeof moderateReviewRequest>

/** Server-computed aggregate over revealed, non-moderated reviews only. */
export const ratingSummarySchema = z.strictObject({
  accountId: z.string().uuid(),
  reviewCount: z.number().int().nonnegative(),
  ratingAverage: z.number().min(REVIEW_RATING_MIN).max(REVIEW_RATING_MAX).nullable(),
})

export type RatingSummary = z.infer<typeof ratingSummarySchema>

export const appointmentSchema = z.strictObject({
  id: z.string().uuid(),
  engagementId: z.string().uuid(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  timezone: z.string().min(1).max(64),
  status: appointmentStatusSchema,
  note: z.string().max(APPOINTMENT_NOTE_MAX_LENGTH).nullable(),
  rescheduleReason: z
    .string()
    .min(APPOINTMENT_REASON_MIN_LENGTH)
    .max(APPOINTMENT_REASON_MAX_LENGTH)
    .nullable(),
  cancelReason: z
    .string()
    .min(APPOINTMENT_REASON_MIN_LENGTH)
    .max(APPOINTMENT_REASON_MAX_LENGTH)
    .nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Appointment = z.infer<typeof appointmentSchema>

export const createAppointmentRequest = z.strictObject({
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  timezone: z.string().min(1).max(64),
  note: z.string().max(APPOINTMENT_NOTE_MAX_LENGTH).optional(),
})

export type CreateAppointmentRequest = z.infer<typeof createAppointmentRequest>

export const rescheduleAppointmentRequest = z.strictObject({
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  timezone: z.string().min(1).max(64),
  reason: z.string().min(APPOINTMENT_REASON_MIN_LENGTH).max(APPOINTMENT_REASON_MAX_LENGTH),
})

export type RescheduleAppointmentRequest = z.infer<typeof rescheduleAppointmentRequest>

export const cancelAppointmentRequest = z.strictObject({
  reason: z.string().min(APPOINTMENT_REASON_MIN_LENGTH).max(APPOINTMENT_REASON_MAX_LENGTH),
})

export type CancelAppointmentRequest = z.infer<typeof cancelAppointmentRequest>

/**
 * Advisory professional availability window in IANA-local day/time terms
 * (G0-06). `dayOfWeek` is ISO 8601: 1 = Monday … 7 = Sunday. Windows are
 * advisory only; they never dispatch, match or block scheduling.
 */
export const availabilityWindowSchema = z.strictObject({
  id: z.string().uuid(),
  professionalAccountId: z.string().uuid(),
  dayOfWeek: z.number().int().min(AVAILABILITY_DAY_MIN).max(AVAILABILITY_DAY_MAX),
  localStartTime: z.string().regex(LOCAL_TIME_PATTERN),
  localEndTime: z.string().regex(LOCAL_TIME_PATTERN),
  timezone: z.string().min(1).max(64),
  active: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type AvailabilityWindow = z.infer<typeof availabilityWindowSchema>

export const createAvailabilityWindowRequest = z.strictObject({
  dayOfWeek: z.number().int().min(AVAILABILITY_DAY_MIN).max(AVAILABILITY_DAY_MAX),
  localStartTime: z.string().regex(LOCAL_TIME_PATTERN),
  localEndTime: z.string().regex(LOCAL_TIME_PATTERN),
  timezone: z.string().min(1).max(64),
})

export type CreateAvailabilityWindowRequest = z.infer<typeof createAvailabilityWindowRequest>

export const updateAvailabilityWindowRequest = z.strictObject({
  dayOfWeek: z.number().int().min(AVAILABILITY_DAY_MIN).max(AVAILABILITY_DAY_MAX).optional(),
  localStartTime: z.string().regex(LOCAL_TIME_PATTERN).optional(),
  localEndTime: z.string().regex(LOCAL_TIME_PATTERN).optional(),
  timezone: z.string().min(1).max(64).optional(),
  active: z.boolean().optional(),
})

export type UpdateAvailabilityWindowRequest = z.infer<typeof updateAvailabilityWindowRequest>

// --- Services disputes ------------------------------------------------------

export const serviceDisputeSchema = z.strictObject({
  id: z.string().uuid(),
  engagementId: z.string().uuid(),
  milestoneId: z.string().uuid().nullable(),
  escrowId: z.string().uuid().nullable(),
  openedByAccountId: z.string().uuid(),
  respondentAccountId: z.string().uuid(),
  status: disputeStatusSchema,
  outcome: serviceDisputeOutcomeSchema.nullable(),
  releaseAmount: moneyAmountSchema.nullable(),
  refundAmount: moneyAmountSchema.nullable(),
  currency: servicesCurrencySchema,
  disputedAmount: moneyAmountSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  resolvedAt: z.string().datetime().nullable(),
})

export type ServiceDispute = z.infer<typeof serviceDisputeSchema>

export const openServiceDisputeRequest = z.strictObject({
  milestoneId: z.string().uuid().optional(),
  reason: z.string().min(5).max(2000),
})

export type OpenServiceDisputeRequest = z.infer<typeof openServiceDisputeRequest>

export const resolveServiceDisputeRequest = z.strictObject({
  outcome: serviceDisputeOutcomeSchema,
  releaseAmount: moneyAmountSchema.optional(),
  refundAmount: moneyAmountSchema.optional(),
  reason: z.string().min(5).max(1000),
})

export type ResolveServiceDisputeRequest = z.infer<typeof resolveServiceDisputeRequest>

export const changeServiceDisputeStatusRequest = z.strictObject({
  status: disputeStatusSchema,
  reason: z.string().min(5).max(1000),
})

export type ChangeServiceDisputeStatusRequest = z.infer<typeof changeServiceDisputeStatusRequest>

export const decideServiceDisputeOutcomeRequest = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().min(5).max(1000),
})

export type DecideServiceDisputeOutcomeRequest = z.infer<typeof decideServiceDisputeOutcomeRequest>

// --- Fees and earnings ------------------------------------------------------

/**
 * Effective-dated fee configuration (BD-D02). `rateBps` is basis points
 * (100 = 1%); no rate is hard-coded and a missing row denies the fee step.
 */
export const serviceFeeConfigurationSchema = z.strictObject({
  id: z.string().uuid(),
  rateBps: z.number().int().min(0).max(10000),
  currency: servicesCurrencySchema,
  effectiveFrom: z.string().datetime(),
  effectiveTo: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
})

export type ServiceFeeConfiguration = z.infer<typeof serviceFeeConfigurationSchema>

/** Server-computed gross, fee and net derived from ledger postings. */
export const servicesEarningsEntrySchema = z.strictObject({
  id: z.string().uuid(),
  engagementId: z.string().uuid(),
  milestoneId: z.string().uuid().nullable(),
  ledgerEntryId: z.string().uuid().nullable(),
  currency: servicesCurrencySchema,
  gross: moneyAmountSchema,
  fee: moneyAmountSchema,
  net: moneyAmountSchema,
  activityId: z.literal("services.offer"),
  occurredAt: z.string().datetime(),
})

export type ServicesEarningsEntry = z.infer<typeof servicesEarningsEntrySchema>

export const servicesEarningsSummarySchema = z.strictObject({
  currency: servicesCurrencySchema,
  gross: moneyAmountSchema,
  fee: moneyAmountSchema,
  net: moneyAmountSchema,
})

export type ServicesEarningsSummary = z.infer<typeof servicesEarningsSummarySchema>

export const servicesEarningsViewSchema = z.strictObject({
  summary: servicesEarningsSummarySchema,
  entries: z.array(servicesEarningsEntrySchema),
})

export type ServicesEarningsView = z.infer<typeof servicesEarningsViewSchema>

/** Per-engagement earnings: server-computed summary and milestone entries. */
export const servicesEngagementEarningsViewSchema = z.strictObject({
  engagementId: z.string().uuid(),
  summary: servicesEarningsSummarySchema,
  entries: z.array(servicesEarningsEntrySchema),
})

export type ServicesEngagementEarningsView = z.infer<typeof servicesEngagementEarningsViewSchema>

export const servicesWithdrawalEligibilitySchema = z.strictObject({
  eligible: z.boolean(),
  tier: kycTierSchema,
  payoutAccountRequired: z.boolean(),
  reasonCode: z.string().max(64).nullable(),
})

export type ServicesWithdrawalEligibility = z.infer<typeof servicesWithdrawalEligibilitySchema>

export function isServiceListingStatus(value: string): value is ServiceListingStatus {
  return (SERVICE_LISTING_STATUSES as readonly string[]).includes(value)
}

export function isJobStatus(value: string): value is JobStatus {
  return (JOB_STATUSES as readonly string[]).includes(value)
}

export function isApplicationStatus(value: string): value is ApplicationStatus {
  return (APPLICATION_STATUSES as readonly string[]).includes(value)
}

export function isMilestoneStatus(value: string): value is MilestoneStatus {
  return (MILESTONE_STATUSES as readonly string[]).includes(value)
}
