import {
  API_ERROR_CODES,
  APPLICATION_STATUSES,
  APPOINTMENT_STATUSES,
  DELIVERABLE_STATUSES,
  ENGAGEMENT_STATUSES,
  JOB_STATUSES,
  MILESTONE_RELEASE_ELIGIBILITY_REASONS,
  MILESTONE_STATUSES,
  MESSAGE_THREAD_CONTEXTS,
  MESSAGING_E2E_ENCRYPTION_CLAIMED,
  MESSAGING_ENCRYPTION_SCOPE,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_DELIVERY_STATUSES,
  PORTFOLIO_ITEM_STATUSES,
  RANKING_ORDER,
  RANKING_VERSION,
  RELEASE_ARRANGEMENTS,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
  REVIEW_STATUSES,
  REVIEW_WINDOW_DAYS,
  SERVICE_DISPUTE_OUTCOMES,
  SERVICE_LISTING_STATUSES,
  SERVICES_LAUNCH_CURRENCY,
  apiErrorBodySchema,
  appointmentSchema,
  applicationReviewDecisionRequest,
  applicationSchema,
  availabilityWindowSchema,
  cancelAppointmentRequest,
  changeServiceDisputeStatusRequest,
  clientMilestoneDecisionRequest,
  createAppointmentRequest,
  createApplicationRequest,
  createAvailabilityWindowRequest,
  createEngagementRequest,
  createJobRequest,
  createMessageAttachmentRequest,
  createMessageThreadRequest,
  createMilestoneRequest,
  createPortfolioItemRequest,
  createReviewRequest,
  createReviewResponseRequest,
  createServiceListingRequest,
  decideServiceDisputeOutcomeRequest,
  deliverableDetailSchema,
  deliverableSchema,
  engagementDetailSchema,
  engagementReviewsSchema,
  engagementSchema,
  engagementTermsSnapshotSchema,
  escrowMilestoneViewSchema,
  escrowStatementSchema,
  fundEngagementRequest,
  jobSchema,
  jobSearchQuerySchema,
  markThreadReadRequest,
  messageAttachmentReadSchema,
  messageAttachmentSchema,
  messageAttachmentUploadSchema,
  messageSchema,
  messageThreadSchema,
  milestoneReleaseEligibilitySchema,
  milestoneSchema,
  milestoneWorkflowSchema,
  moderateReviewRequest,
  notificationListQuerySchema,
  notificationPageSchema,
  notificationSchema,
  openServiceDisputeRequest,
  portfolioItemSchema,
  portfolioMediaUploadRequest,
  portfolioMediaUploadSchema,
  publicJobSchema,
  publicPortfolioItemSchema,
  publicServiceListingDetailSchema,
  publicServiceListingSchema,
  rankingInputSchema,
  rankingQuerySchema,
  rankingResultSchema,
  ratingSummarySchema,
  releaseMilestoneRequest,
  rescheduleAppointmentRequest,
  resolveServiceDisputeRequest,
  reviewDetailSchema,
  reviewResponseSchema,
  reviewSchema,
  sendMessageRequest,
  serviceDisputeSchema,
  serviceEvidenceMetadataSchema,
  serviceEvidenceUploadRequest,
  serviceFeeConfigurationSchema,
  serviceListingSchema,
  serviceListingSearchQuerySchema,
  servicesEarningsEntrySchema,
  servicesEngagementEarningsViewSchema,
  servicesEarningsViewSchema,
  servicesWithdrawalEligibilitySchema,
  submitDeliverableRequest,
  updateApplicationRequest,
  updateAvailabilityWindowRequest,
  updateJobRequest,
  updatePortfolioItemRequest,
  updateServiceListingRequest,
} from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import { buildDocument } from "../server/src/openapi/build"
import {
  CAPABILITY_RULES,
  evaluateCapability,
  type AccessContext,
} from "../server/src/domain/capabilities"

const ID = "018f7f5e-7c4a-7c2b-9a1f-2c3d4e5f6a7b"
const ID2 = "018f7f5e-7c4a-7c2b-9a1f-2c3d4e5f6a7c"
const AT = "2026-12-20T00:00:00.000Z"

const appBase: AccessContext = {
  authenticated: true,
  audience: "app",
  environment: "staging",
  grants: [],
}

describe("EP-03 services contracts", () => {
  it("owns the approved services state vocabulary", () => {
    expect(SERVICE_LISTING_STATUSES).toEqual(["DRAFT", "PUBLISHED", "PAUSED", "ARCHIVED"])
    expect(PORTFOLIO_ITEM_STATUSES).toEqual(["DRAFT", "PUBLISHED", "ARCHIVED"])
    expect(JOB_STATUSES).toEqual(["DRAFT", "OPEN", "PAUSED", "CLOSED", "CANCELLED"])
    expect(APPLICATION_STATUSES).toContain("SUBMITTED")
    expect(APPLICATION_STATUSES).toContain("ACCEPTED")
    expect(ENGAGEMENT_STATUSES).toContain("ACTIVE")
    expect(MILESTONE_STATUSES).toContain("REVISION_REQUESTED")
    expect(MILESTONE_STATUSES).toContain("RELEASED")
    expect(DELIVERABLE_STATUSES).toContain("SUBMITTED")
    expect(APPOINTMENT_STATUSES).toContain("RESCHEDULED")
    expect(REVIEW_STATUSES).toEqual(["SUBMITTED", "REVEALED", "MODERATED"])
    expect(REVIEW_RATING_MIN).toBe(1)
    expect(REVIEW_RATING_MAX).toBe(5)
    expect(REVIEW_WINDOW_DAYS).toBe(14)
    expect(RELEASE_ARRANGEMENTS).toEqual(["daily", "weekly", "monthly", "milestone", "completion"])
    expect(SERVICE_DISPUTE_OUTCOMES).toEqual([
      "RELEASE_TO_PROVIDER",
      "REFUND_TO_CLIENT",
      "PARTIAL_RELEASE_REFUND",
    ])
  })

  it("rejects unknown fields and client-supplied authority on every request", () => {
    expect(
      createServiceListingRequest.safeParse({
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        rateAmount: "15000.0000",
        currency: "NGN",
      }).success,
    ).toBe(true)
    expect(
      createServiceListingRequest.safeParse({
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        rateAmount: "15000.0000",
        currency: "NGN",
        status: "PUBLISHED",
      }).success,
    ).toBe(false)
    expect(
      createServiceListingRequest.safeParse({
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        rateAmount: "15000.0000",
        currency: "NGN",
        professionalAccountId: ID,
      }).success,
    ).toBe(false)
    expect(updateServiceListingRequest.safeParse({ rankingScore: 99 }).success).toBe(false)
    expect(createPortfolioItemRequest.safeParse({ title: "Bathroom refit" }).success).toBe(true)
    expect(
      createPortfolioItemRequest.safeParse({ title: "Bathroom refit", status: "PUBLISHED" })
        .success,
    ).toBe(false)
    expect(
      updatePortfolioItemRequest.safeParse({
        title: "Kitchen refit",
        description: null,
        mediaKey: null,
      }).success,
    ).toBe(true)
    expect(updatePortfolioItemRequest.safeParse({ status: "PUBLISHED" }).success).toBe(false)
    expect(
      portfolioMediaUploadRequest.safeParse({ contentType: "image/jpeg", sizeBytes: 2048 }).success,
    ).toBe(true)
    expect(
      portfolioMediaUploadRequest.safeParse({ contentType: "image/svg+xml", sizeBytes: 2048 })
        .success,
    ).toBe(false)
    expect(
      portfolioMediaUploadRequest.safeParse({ contentType: "image/jpeg", sizeBytes: 0 }).success,
    ).toBe(false)
    expect(
      portfolioMediaUploadRequest.safeParse({
        contentType: "image/jpeg",
        sizeBytes: 2048,
        bucket: "public-media",
      }).success,
    ).toBe(false)
    expect(
      portfolioMediaUploadSchema.safeParse({
        mediaKey: "public-media/portfolio/account/upload.jpg",
        bucket: "public-media",
        uploadUrl: "https://storage.test/upload",
        headers: { "content-type": "image/jpeg" },
        expiresAt: AT,
        publicUrl: null,
      }).success,
    ).toBe(true)
    expect(
      portfolioMediaUploadSchema.safeParse({
        mediaKey: "private-documents/x.jpg",
        bucket: "private-documents",
        uploadUrl: "https://storage.test/upload",
        headers: {},
        expiresAt: AT,
        publicUrl: null,
      }).success,
    ).toBe(false)

    expect(
      createJobRequest.safeParse({
        title: "Fix sink",
        description: "Leaking",
        budgetAmount: "5000.0000",
        currency: "NGN",
      }).success,
    ).toBe(true)
    expect(
      createJobRequest.safeParse({
        title: "Fix sink",
        description: "Leaking",
        budgetAmount: "5000.0000",
        currency: "NGN",
        status: "OPEN",
      }).success,
    ).toBe(false)
    expect(updateJobRequest.safeParse({ clientAccountId: ID }).success).toBe(false)

    expect(createApplicationRequest.safeParse({ coverNote: "I can do this" }).success).toBe(true)
    expect(
      createApplicationRequest.safeParse({ coverNote: "I can do this", professionalAccountId: ID })
        .success,
    ).toBe(false)
    expect(
      createApplicationRequest.safeParse({ coverNote: "I can do this", jobId: ID }).success,
    ).toBe(false)
    expect(applicationReviewDecisionRequest.safeParse({ decision: "ACCEPT" }).success).toBe(true)
    expect(
      applicationReviewDecisionRequest.safeParse({ decision: "ACCEPT", status: "ACCEPTED" })
        .success,
    ).toBe(false)

    expect(
      createEngagementRequest.safeParse({
        applicationId: ID,
        releaseArrangement: "milestone",
      }).success,
    ).toBe(true)
    expect(createEngagementRequest.safeParse({ applicationId: ID }).success).toBe(false)
    expect(
      createEngagementRequest.safeParse({
        applicationId: ID,
        releaseArrangement: "milestone",
        milestones: [{ title: "Full repair", amount: "5000.0000" }],
      }).success,
    ).toBe(true)
    expect(
      createEngagementRequest.safeParse({
        applicationId: ID,
        releaseArrangement: "milestone",
        milestones: [{ title: "Full repair", amount: "5000.0000", currency: "NGN" }],
      }).success,
    ).toBe(false)
    expect(
      createEngagementRequest.safeParse({
        applicationId: ID,
        releaseArrangement: "milestone",
        clientAccountId: ID2,
      }).success,
    ).toBe(false)
    expect(
      createEngagementRequest.safeParse({
        applicationId: ID,
        releaseArrangement: "milestone",
        totalAmount: "1.0000",
      }).success,
    ).toBe(false)
    expect(
      createEngagementRequest.safeParse({
        applicationId: ID,
        releaseArrangement: "milestone",
        professionalAccountId: ID2,
      }).success,
    ).toBe(false)

    expect(
      createMilestoneRequest.safeParse({
        title: "Inspection",
        amount: "5000.0000",
        currency: "NGN",
      }).success,
    ).toBe(true)
    expect(
      createMilestoneRequest.safeParse({
        title: "Inspection",
        amount: "5000.0000",
        currency: "NGN",
        status: "RELEASED",
      }).success,
    ).toBe(false)
    expect(
      submitDeliverableRequest.safeParse({ description: "Done", evidenceIds: [ID] }).success,
    ).toBe(true)
    expect(
      submitDeliverableRequest.safeParse({
        description: "Done",
        evidenceIds: [],
        releaseFunds: true,
      }).success,
    ).toBe(false)
    expect(clientMilestoneDecisionRequest.safeParse({ decision: "approve" }).success).toBe(true)
    expect(
      clientMilestoneDecisionRequest.safeParse({ decision: "approve", releaseNow: true }).success,
    ).toBe(false)

    expect(createReviewRequest.safeParse({ rating: 4, comment: "Good work" }).success).toBe(true)
    expect(createReviewRequest.safeParse({ rating: 6 }).success).toBe(false)
    expect(createReviewRequest.safeParse({ rating: 0 }).success).toBe(false)
    expect(createReviewRequest.safeParse({ rating: 4.5 }).success).toBe(false)
    expect(createReviewRequest.safeParse({ rating: 4, reviewerAccountId: ID }).success).toBe(false)
    expect(createReviewRequest.safeParse({ rating: 4, revieweeAccountId: ID }).success).toBe(false)
    expect(createReviewResponseRequest.safeParse({ body: "Thank you" }).success).toBe(true)
    expect(
      createReviewResponseRequest.safeParse({ body: "Thank you", responderAccountId: ID }).success,
    ).toBe(false)
    expect(moderateReviewRequest.safeParse({ reason: "Policy breach" }).success).toBe(true)
    expect(
      moderateReviewRequest.safeParse({ reason: "Policy breach", status: "MODERATED" }).success,
    ).toBe(false)

    expect(fundEngagementRequest.safeParse({}).success).toBe(true)
    expect(fundEngagementRequest.safeParse({ milestoneId: ID }).success).toBe(true)
    for (const field of ["amount", "currency", "payerAccountId", "status", "escrowId"]) {
      expect(
        fundEngagementRequest.safeParse({ milestoneId: ID, [field]: "client-value" }).success,
        field,
      ).toBe(false)
    }
    expect(releaseMilestoneRequest.safeParse({}).success).toBe(true)
    expect(releaseMilestoneRequest.safeParse({ amount: "1.0000" }).success).toBe(false)
    expect(releaseMilestoneRequest.safeParse({ status: "RELEASED" }).success).toBe(false)
    expect(
      createAppointmentRequest.safeParse({ startsAt: AT, endsAt: AT, timezone: "Africa/Lagos" })
        .success,
    ).toBe(true)
    expect(
      createAppointmentRequest.safeParse({
        startsAt: AT,
        endsAt: AT,
        timezone: "Africa/Lagos",
        status: "COMPLETED",
      }).success,
    ).toBe(false)
    expect(
      rescheduleAppointmentRequest.safeParse({
        startsAt: AT,
        endsAt: AT,
        timezone: "Africa/Lagos",
        reason: "Client asked to move",
      }).success,
    ).toBe(true)
    expect(
      rescheduleAppointmentRequest.safeParse({
        startsAt: AT,
        endsAt: AT,
        timezone: "Africa/Lagos",
      }).success,
    ).toBe(false)
    expect(
      rescheduleAppointmentRequest.safeParse({
        startsAt: AT,
        endsAt: AT,
        timezone: "Africa/Lagos",
        reason: "Client asked to move",
        status: "CANCELLED",
      }).success,
    ).toBe(false)
    expect(cancelAppointmentRequest.safeParse({ reason: "Client asked" }).success).toBe(true)
    expect(cancelAppointmentRequest.safeParse({}).success).toBe(false)
    expect(
      cancelAppointmentRequest.safeParse({ reason: "Client asked", cancelledBy: ID }).success,
    ).toBe(false)
    expect(
      createAvailabilityWindowRequest.safeParse({
        dayOfWeek: 1,
        localStartTime: "09:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
      }).success,
    ).toBe(true)
    expect(
      createAvailabilityWindowRequest.safeParse({
        dayOfWeek: 0,
        localStartTime: "09:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
      }).success,
    ).toBe(false)
    expect(
      createAvailabilityWindowRequest.safeParse({
        dayOfWeek: 1,
        localStartTime: "9:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
      }).success,
    ).toBe(false)
    expect(
      createAvailabilityWindowRequest.safeParse({
        dayOfWeek: 1,
        localStartTime: "09:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
        professionalAccountId: ID,
      }).success,
    ).toBe(false)
    expect(updateAvailabilityWindowRequest.safeParse({ active: false }).success).toBe(true)
    expect(updateAvailabilityWindowRequest.safeParse({ professionalAccountId: ID }).success).toBe(
      false,
    )
    expect(
      availabilityWindowSchema.safeParse({
        id: ID,
        professionalAccountId: ID2,
        dayOfWeek: 1,
        localStartTime: "09:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
        active: true,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)

    expect(openServiceDisputeRequest.safeParse({ reason: "Work not delivered" }).success).toBe(true)
    expect(
      openServiceDisputeRequest.safeParse({ reason: "Work not delivered", openedByAccountId: ID })
        .success,
    ).toBe(false)
    expect(
      resolveServiceDisputeRequest.safeParse({
        outcome: "PARTIAL_RELEASE_REFUND",
        releaseAmount: "1000.0000",
        refundAmount: "500.0000",
        reason: "Agreed split",
      }).success,
    ).toBe(true)
    expect(
      resolveServiceDisputeRequest.safeParse({
        outcome: "RELEASE_TO_PROVIDER",
        reason: "Approved",
        status: "CLOSED",
      }).success,
    ).toBe(false)
    expect(
      changeServiceDisputeStatusRequest.safeParse({
        status: "UNDER_REVIEW",
        reason: "Review has started",
      }).success,
    ).toBe(true)
    expect(
      changeServiceDisputeStatusRequest.safeParse({
        status: "RESOLVED",
        reason: "Not a procedural status",
      }).success,
    ).toBe(false)
    expect(
      decideServiceDisputeOutcomeRequest.safeParse({
        decision: "approve",
        reason: "Independently reviewed",
      }).success,
    ).toBe(true)
    expect(
      decideServiceDisputeOutcomeRequest.safeParse({
        decision: "approve",
        reason: "Independently reviewed",
        outcome: "REFUND_TO_CLIENT",
      }).success,
    ).toBe(false)
  })

  it("uses NGN only for services money fields (G0-01) and rejects mixed currency", () => {
    expect(SERVICES_LAUNCH_CURRENCY).toBe("NGN")
    expect(
      createServiceListingRequest.safeParse({
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        rateAmount: "15000.0000",
        currency: "USD",
      }).success,
    ).toBe(false)
    expect(updateServiceListingRequest.safeParse({ currency: "USD" }).success).toBe(false)
    expect(
      createJobRequest.safeParse({
        title: "Fix sink",
        description: "Leaking",
        budgetAmount: "5000.0000",
        currency: "USD",
      }).success,
    ).toBe(false)
    expect(
      createMilestoneRequest.safeParse({
        title: "Inspection",
        amount: "5000.0000",
        currency: "USD",
      }).success,
    ).toBe(false)
    expect(
      serviceListingSchema.safeParse({
        id: ID,
        professionalAccountId: ID2,
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        professionId: null,
        skills: [],
        rateAmount: "15000.0000",
        currency: "USD",
        status: "DRAFT",
        publishedAt: null,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(false)
  })

  it("defines public job projection, strict job discovery query and application draft contracts", () => {
    const job = {
      id: ID,
      title: "Fix sink",
      description: "Leaking pipe",
      professionId: ID2,
      budgetAmount: "5000.0000",
      currency: "NGN",
      locationText: "Lagos",
      status: "OPEN",
      publishedAt: AT,
    }
    expect(publicJobSchema.safeParse(job).success).toBe(true)
    expect(publicJobSchema.safeParse({ ...job, clientAccountId: ID2 }).success).toBe(false)
    expect(publicJobSchema.safeParse({ ...job, businessId: ID2 }).success).toBe(false)
    expect(publicJobSchema.safeParse({ ...job, currency: "USD" }).success).toBe(false)

    expect(
      jobSearchQuerySchema.safeParse({
        q: "sink",
        professionId: ID2,
        locationText: "Lagos",
        limit: "25",
      }),
    ).toMatchObject({ success: true, data: { limit: 25 } })
    for (const field of ["score", "weight", "eligibility", "rank", "order", "paidPlacement"]) {
      expect(jobSearchQuerySchema.safeParse({ [field]: 1 }).success, field).toBe(false)
    }
    expect(jobSearchQuerySchema.safeParse({ limit: 0 }).success).toBe(false)
    expect(jobSearchQuerySchema.safeParse({ limit: 101 }).success).toBe(false)

    expect(
      createApplicationRequest.safeParse({
        coverNote: "I can fix this",
        proposedAmount: "4500.0000",
        currency: "NGN",
      }).success,
    ).toBe(true)
    expect(
      createApplicationRequest.safeParse({ coverNote: "I can fix this", proposedAmount: "4500" })
        .success,
    ).toBe(false)
    expect(
      createApplicationRequest.safeParse({
        coverNote: "I can fix this",
        proposedAmount: "4500.0000",
        currency: "USD",
      }).success,
    ).toBe(false)
    expect(
      updateApplicationRequest.safeParse({ proposedAmount: null, currency: null }).success,
    ).toBe(true)
    expect(
      updateApplicationRequest.safeParse({ proposedAmount: null, currency: "NGN" }).success,
    ).toBe(false)
    expect(updateApplicationRequest.safeParse({ proposedAmount: "100.0000" }).success).toBe(false)
  })

  it("defines milestone workflow, release eligibility and private evidence contracts", () => {
    expect(MILESTONE_RELEASE_ELIGIBILITY_REASONS).toEqual(
      expect.arrayContaining([
        "CLIENT_ACCEPTED",
        "AUTO_RELEASE_WINDOW_ELAPSED",
        "AUTO_RELEASE_WINDOW_OPEN",
        "DISPUTED",
        "REVISION_REQUESTED",
        "NOT_FUNDED",
      ]),
    )
    expect(
      milestoneReleaseEligibilitySchema.safeParse({
        eligible: true,
        reasonCode: "CLIENT_ACCEPTED",
        autoReleaseAt: null,
      }).success,
    ).toBe(true)
    expect(
      milestoneReleaseEligibilitySchema.safeParse({
        eligible: false,
        reasonCode: "CLIENT_SUPPLIED",
        autoReleaseAt: null,
      }).success,
    ).toBe(false)

    const milestone = {
      id: ID,
      engagementId: ID2,
      sequence: 1,
      title: "Inspection",
      description: null,
      amount: "5000.0000",
      currency: "NGN",
      status: "SUBMITTED",
      dueAt: null,
      submittedAt: AT,
      approvedAt: null,
      releasedAt: null,
      createdAt: AT,
      updatedAt: AT,
    }
    const evidence = {
      evidenceId: ID2,
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
      scanState: "CLEAN",
    }
    expect(serviceEvidenceMetadataSchema.safeParse(evidence).success).toBe(true)
    expect(
      serviceEvidenceMetadataSchema.safeParse({ ...evidence, objectKey: "private/x.pdf" }).success,
    ).toBe(false)
    const deliverable = {
      id: ID,
      milestoneId: ID2,
      submittedByAccountId: ID,
      description: "Done",
      evidenceIds: [ID2],
      status: "SUBMITTED",
      submittedAt: AT,
      reviewedAt: null,
    }
    expect(
      deliverableDetailSchema.safeParse({ ...deliverable, evidence: [evidence] }).success,
    ).toBe(true)
    expect(
      milestoneWorkflowSchema.safeParse({
        ...milestone,
        deliverables: [{ ...deliverable, evidence: [evidence] }],
        releaseEligibility: {
          eligible: false,
          reasonCode: "AUTO_RELEASE_WINDOW_OPEN",
          autoReleaseAt: AT,
        },
      }).success,
    ).toBe(true)
    expect(
      milestoneWorkflowSchema.safeParse({
        ...milestone,
        deliverables: [],
        releaseEligibility: {
          eligible: false,
          reasonCode: "AUTO_RELEASE_WINDOW_OPEN",
          autoReleaseAt: AT,
        },
        releaseNow: true,
      }).success,
    ).toBe(false)
    expect(
      serviceEvidenceUploadRequest.safeParse({
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }).success,
    ).toBe(true)
    expect(
      serviceEvidenceUploadRequest.safeParse({
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
        objectKey: "private/x.pdf",
      }).success,
    ).toBe(false)
  })

  it("defines the public listing detail and strict discovery query contracts", () => {
    const listing = {
      id: ID,
      title: "Plumbing repair",
      description: "Fix a leaking sink",
      professionId: ID2,
      skills: ["plumbing"],
      rateAmount: "15000.0000",
      currency: "NGN",
      status: "PUBLISHED",
      publishedAt: AT,
    }
    expect(
      publicServiceListingDetailSchema.safeParse({
        ...listing,
        portfolio: [
          {
            id: ID2,
            title: "Bathroom refit",
            description: null,
            mediaKey: "public-media/portfolio/bath.jpg",
            professionId: ID2,
            status: "PUBLISHED",
          },
        ],
      }).success,
    ).toBe(true)
    expect(
      publicServiceListingDetailSchema.safeParse({
        ...listing,
        professionalAccountId: ID2,
        portfolio: [],
      }).success,
    ).toBe(false)
    expect(serviceListingSearchQuerySchema.safeParse({ q: "plumbing", limit: "25" })).toMatchObject(
      {
        success: true,
        data: { q: "plumbing", limit: 25 },
      },
    )
    for (const field of ["score", "weight", "eligibility", "rank", "order", "paidPlacement"]) {
      expect(serviceListingSearchQuerySchema.safeParse({ [field]: 1 }).success, field).toBe(false)
    }
    expect(serviceListingSearchQuerySchema.safeParse({ limit: 0 }).success).toBe(false)
    expect(serviceListingSearchQuerySchema.safeParse({ limit: 101 }).success).toBe(false)
    expect(serviceListingSearchQuerySchema.safeParse({ professionId: "not-a-uuid" }).success).toBe(
      false,
    )
  })

  it("keeps public projections free of private and authority fields", () => {
    expect(
      publicServiceListingSchema.safeParse({
        id: ID,
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        professionId: ID2,
        skills: ["plumbing"],
        rateAmount: "15000.0000",
        currency: "NGN",
        status: "PUBLISHED",
        publishedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      publicServiceListingSchema.safeParse({
        id: ID,
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        professionId: ID2,
        skills: [],
        rateAmount: "15000.0000",
        currency: "NGN",
        status: "PUBLISHED",
        publishedAt: AT,
        professionalAccountId: ID2,
      }).success,
    ).toBe(false)
    expect(
      publicPortfolioItemSchema.safeParse({
        id: ID,
        title: "Bathroom refit",
        description: null,
        mediaKey: "public-media/portfolio/1.jpg",
        professionId: ID2,
        status: "PUBLISHED",
        professionalAccountId: ID2,
      }).success,
    ).toBe(false)
    expect(
      servicesEarningsEntrySchema.safeParse({
        id: ID,
        engagementId: ID2,
        milestoneId: null,
        ledgerEntryId: ID,
        currency: "NGN",
        gross: "10000.0000",
        fee: "0.0000",
        net: "10000.0000",
        activityId: "services.offer",
        occurredAt: AT,
        balance: "10000.0000",
      }).success,
    ).toBe(false)
  })

  it("defines services views and the effective-dated fee configuration shape", () => {
    expect(
      serviceListingSchema.safeParse({
        id: ID,
        professionalAccountId: ID2,
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        professionId: null,
        skills: [],
        rateAmount: "15000.0000",
        currency: "NGN",
        status: "DRAFT",
        publishedAt: null,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      portfolioItemSchema.safeParse({
        id: ID,
        professionalAccountId: ID2,
        title: "Bathroom refit",
        description: null,
        mediaKey: null,
        professionId: null,
        status: "DRAFT",
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      jobSchema.safeParse({
        id: ID,
        clientAccountId: ID2,
        businessId: null,
        title: "Fix sink",
        description: "Leaking pipe",
        professionId: null,
        budgetAmount: "5000.0000",
        currency: "NGN",
        locationText: "Lagos",
        status: "OPEN",
        publishedAt: AT,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      applicationSchema.safeParse({
        id: ID,
        jobId: ID2,
        professionalAccountId: ID,
        coverNote: "I can do this",
        proposedAmount: null,
        currency: null,
        status: "SUBMITTED",
        submittedAt: AT,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    const engagementSnapshot = {
      version: 1,
      title: "Fix sink",
      description: "Leaking pipe",
      clientAccountId: ID2,
      professionalAccountId: ID,
      jobId: ID2,
      applicationId: ID,
      totalAmount: "5000.0000",
      currency: "NGN",
      releaseArrangement: "milestone",
      milestones: [
        {
          sequence: 1,
          title: "Inspection",
          description: null,
          amount: "5000.0000",
          currency: "NGN",
          dueAt: null,
        },
      ],
    }
    expect(engagementTermsSnapshotSchema.safeParse(engagementSnapshot).success).toBe(true)
    expect(
      engagementTermsSnapshotSchema.safeParse({ ...engagementSnapshot, currency: "USD" }).success,
    ).toBe(false)
    const engagementFixture = {
      id: ID,
      jobId: ID2,
      applicationId: ID,
      clientAccountId: ID2,
      professionalAccountId: ID,
      title: "Fix sink",
      totalAmount: "5000.0000",
      currency: "NGN",
      releaseArrangement: "milestone",
      status: "ACTIVE",
      termsReference: "terms-1",
      termsVersion: 1,
      termsSnapshot: engagementSnapshot,
      completedAt: null,
      createdAt: AT,
      updatedAt: AT,
    }
    expect(engagementSchema.safeParse(engagementFixture).success).toBe(true)
    expect(
      engagementSchema.safeParse({ ...engagementFixture, termsSnapshot: { version: 1 } }).success,
    ).toBe(false)
    expect(
      engagementDetailSchema.safeParse({
        ...engagementFixture,
        milestones: [
          {
            id: ID2,
            engagementId: ID,
            sequence: 1,
            title: "Inspection",
            description: null,
            amount: "5000.0000",
            currency: "NGN",
            status: "PENDING_FUNDING",
            dueAt: null,
            submittedAt: null,
            approvedAt: null,
            releasedAt: null,
            createdAt: AT,
            updatedAt: AT,
          },
        ],
      }).success,
    ).toBe(true)
    expect(
      milestoneSchema.safeParse({
        id: ID,
        engagementId: ID2,
        sequence: 1,
        title: "Inspection",
        description: null,
        amount: "5000.0000",
        currency: "NGN",
        status: "FUNDED",
        dueAt: null,
        submittedAt: null,
        approvedAt: null,
        releasedAt: null,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      deliverableSchema.safeParse({
        id: ID,
        milestoneId: ID2,
        submittedByAccountId: ID,
        description: "Done",
        evidenceIds: [ID2],
        status: "SUBMITTED",
        submittedAt: AT,
        reviewedAt: null,
      }).success,
    ).toBe(true)
    expect(
      reviewSchema.safeParse({
        id: ID,
        engagementId: ID2,
        reviewerAccountId: ID,
        revieweeAccountId: ID2,
        rating: 4,
        comment: "Good",
        status: "SUBMITTED",
        createdAt: AT,
        revealedAt: null,
        moderatedAt: null,
        moderationReason: null,
      }).success,
    ).toBe(true)
    expect(
      reviewSchema.safeParse({
        id: ID,
        engagementId: ID2,
        reviewerAccountId: ID,
        revieweeAccountId: ID2,
        rating: 6,
        comment: "Out of range",
        status: "SUBMITTED",
        createdAt: AT,
        revealedAt: null,
        moderatedAt: null,
        moderationReason: null,
      }).success,
    ).toBe(false)
    const reviewRecord = {
      id: ID,
      engagementId: ID2,
      reviewerAccountId: ID,
      revieweeAccountId: ID2,
      rating: 5,
      comment: "Excellent",
      status: "REVEALED",
      createdAt: AT,
      revealedAt: AT,
      moderatedAt: null,
      moderationReason: null,
    }
    const responseRecord = {
      id: ID2,
      reviewId: ID,
      responderAccountId: ID2,
      body: "Thank you",
      createdAt: AT,
    }
    expect(
      reviewDetailSchema.safeParse({ ...reviewRecord, response: responseRecord }).success,
    ).toBe(true)
    expect(
      reviewDetailSchema.safeParse({ ...reviewRecord, response: null, extra: true }).success,
    ).toBe(false)
    expect(reviewResponseSchema.safeParse(responseRecord).success).toBe(true)
    expect(
      engagementReviewsSchema.safeParse({
        engagementId: ID2,
        engagementStatus: "COMPLETED",
        completedAt: AT,
        reviewWindowClosesAt: AT,
        windowOpen: true,
        canSubmit: false,
        myReview: { ...reviewRecord, response: null },
        counterpartyReview: null,
      }).success,
    ).toBe(true)
    expect(
      ratingSummarySchema.safeParse({
        accountId: ID,
        reviewCount: 3,
        ratingAverage: 4.67,
      }).success,
    ).toBe(true)
    expect(
      ratingSummarySchema.safeParse({
        accountId: ID,
        reviewCount: 0,
        ratingAverage: null,
      }).success,
    ).toBe(true)
    const escrowMilestone = {
      milestoneId: ID2,
      sequence: 1,
      title: "Inspection",
      amount: "5000.0000",
      currency: "NGN",
      milestoneStatus: "FUNDED",
      escrowId: ID,
      escrowState: "held",
      escrowIn: "5000.0000",
      held: "5000.0000",
      released: "0.0000",
      refunded: "0.0000",
      platformFee: "0.0000",
      releasedAt: null,
    }
    expect(escrowMilestoneViewSchema.safeParse(escrowMilestone).success).toBe(true)
    expect(
      escrowStatementSchema.safeParse({
        engagementId: ID2,
        currency: "NGN",
        escrowIn: "5000.0000",
        held: "5000.0000",
        released: "0.0000",
        refunded: "0.0000",
        platformFee: "0.0000",
        milestones: [escrowMilestone],
      }).success,
    ).toBe(true)
    expect(
      escrowStatementSchema.safeParse({
        engagementId: ID2,
        currency: "NGN",
        escrowIn: "5000.0000",
        held: "5000.0000",
        released: "0.0000",
        refunded: "0.0000",
        platformFee: "0.0000",
        milestones: [escrowMilestone],
        releaseNow: true,
      }).success,
    ).toBe(false)
    expect(
      appointmentSchema.safeParse({
        id: ID,
        engagementId: ID2,
        startsAt: AT,
        endsAt: AT,
        timezone: "Africa/Lagos",
        status: "SCHEDULED",
        note: null,
        rescheduleReason: null,
        cancelReason: null,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      serviceDisputeSchema.safeParse({
        id: ID,
        engagementId: ID2,
        milestoneId: null,
        escrowId: null,
        openedByAccountId: ID,
        respondentAccountId: ID2,
        status: "OPENED",
        outcome: null,
        releaseAmount: null,
        refundAmount: null,
        currency: "NGN",
        disputedAmount: "5000.0000",
        createdAt: AT,
        updatedAt: AT,
        resolvedAt: null,
      }).success,
    ).toBe(true)
    expect(
      serviceFeeConfigurationSchema.safeParse({
        id: ID,
        rateBps: 800,
        currency: "NGN",
        effectiveFrom: AT,
        effectiveTo: null,
        createdAt: AT,
      }).success,
    ).toBe(true)
    expect(
      serviceFeeConfigurationSchema.safeParse({
        id: ID,
        rateBps: 10001,
        currency: "NGN",
        effectiveFrom: AT,
        effectiveTo: null,
        createdAt: AT,
      }).success,
    ).toBe(false)
    expect(
      servicesEarningsViewSchema.safeParse({
        summary: { currency: "NGN", gross: "10000.0000", fee: "800.0000", net: "9200.0000" },
        entries: [],
      }).success,
    ).toBe(true)
    expect(
      servicesEngagementEarningsViewSchema.safeParse({
        engagementId: ID,
        summary: { currency: "NGN", gross: "5000.0000", fee: "250.0000", net: "4750.0000" },
        entries: [],
      }).success,
    ).toBe(true)
    expect(
      servicesEngagementEarningsViewSchema.safeParse({
        engagementId: "not-a-uuid",
        summary: { currency: "NGN", gross: "0.0000", fee: "0.0000", net: "0.0000" },
        entries: [],
      }).success,
    ).toBe(false)
    expect(
      servicesWithdrawalEligibilitySchema.safeParse({
        eligible: true,
        tier: "tier_1",
        payoutAccountRequired: false,
        reasonCode: null,
      }).success,
    ).toBe(true)
    expect(
      servicesWithdrawalEligibilitySchema.safeParse({
        eligible: false,
        tier: "tier_0",
        payoutAccountRequired: true,
        reasonCode: "KYC_REQUIRED",
      }).success,
    ).toBe(true)
    expect(
      servicesWithdrawalEligibilitySchema.safeParse({
        eligible: false,
        tier: "tier_1",
        payoutAccountRequired: false,
        reasonCode: "FINANCIAL_HOLD",
      }).success,
    ).toBe(true)
    expect(
      servicesWithdrawalEligibilitySchema.safeParse({
        eligible: false,
        tier: "tier_9",
        payoutAccountRequired: true,
        reasonCode: null,
      }).success,
    ).toBe(false)
  })
})

describe("EP-03 messaging and ranking contracts", () => {
  it("scopes threads to a context and keeps attachments private", () => {
    expect(MESSAGE_THREAD_CONTEXTS).toEqual([
      "job",
      "engagement",
      "milestone",
      "dispute",
      "order",
      "errand",
      "delivery",
    ])
    expect(MESSAGING_ENCRYPTION_SCOPE).toBe("transport_and_storage_at_rest")
    expect(MESSAGING_E2E_ENCRYPTION_CLAIMED).toBe(false)
    expect(
      createMessageThreadRequest.safeParse({ contextType: "engagement", contextId: ID }).success,
    ).toBe(true)
    expect(
      createMessageThreadRequest.safeParse({
        contextType: "engagement",
        contextId: ID,
        participants: [ID2],
      }).success,
    ).toBe(false)
    expect(sendMessageRequest.safeParse({ body: "Hello" }).success).toBe(true)
    expect(sendMessageRequest.safeParse({ body: "Hello", senderAccountId: ID }).success).toBe(false)
    expect(
      createMessageAttachmentRequest.safeParse({
        fileName: "contract.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
        sha256: "a".repeat(64),
      }).success,
    ).toBe(true)
    expect(
      createMessageAttachmentRequest.safeParse({
        fileName: "contract.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
        sha256: "a".repeat(64),
        objectKey: "private-documents/x",
      }).success,
    ).toBe(false)
    expect(markThreadReadRequest.safeParse({ lastReadMessageId: ID }).success).toBe(true)
    expect(markThreadReadRequest.safeParse({ lastReadMessageId: ID, accountId: ID2 }).success).toBe(
      false,
    )
    expect(
      messageThreadSchema.safeParse({
        id: ID,
        contextType: "engagement",
        contextId: ID2,
        createdAt: AT,
        updatedAt: AT,
      }).success,
    ).toBe(true)
    expect(
      messageSchema.safeParse({
        id: ID,
        threadId: ID2,
        senderAccountId: ID,
        body: "Hello",
        createdAt: AT,
      }).success,
    ).toBe(true)
    expect(
      messageAttachmentUploadSchema.safeParse({
        attachmentId: ID,
        uploadUrl: "https://storage.test/upload",
        headers: { "content-type": "application/pdf" },
        expiresAt: AT,
        scanState: "PENDING",
      }).success,
    ).toBe(true)
    expect(
      messageAttachmentUploadSchema.safeParse({
        attachmentId: ID,
        uploadUrl: "https://storage.test/upload",
        headers: {},
        expiresAt: AT,
        scanState: "PENDING",
        objectKey: "messaging/x/y/z",
      }).success,
    ).toBe(false)
    expect(
      messageAttachmentReadSchema.safeParse({
        url: "https://storage.test/read",
        expiresAt: AT,
      }).success,
    ).toBe(true)
    expect(
      messageAttachmentSchema.safeParse({
        id: ID,
        messageId: ID2,
        fileName: "contract.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
        sha256: "a".repeat(64),
        scanState: "CLEAN",
        createdAt: AT,
        objectKey: "private-documents/x",
      }).success,
    ).toBe(false)
    expect(NOTIFICATION_CHANNELS).toEqual(["in_app", "email", "sms"])
    expect(NOTIFICATION_DELIVERY_STATUSES).toEqual(["PENDING", "SENT", "FAILED"])
    const notification = {
      id: ID,
      recipientAccountId: ID2,
      eventType: "milestone.submitted" as const,
      templateKey: "milestone.submitted",
      templateVersion: 1,
      title: "Deliverable submitted",
      body: "A deliverable is ready for review.",
      readAt: null,
      createdAt: AT,
    }
    expect(notificationSchema.safeParse(notification).success).toBe(true)
    expect(notificationListQuerySchema.safeParse({}).success).toBe(true)
    expect(notificationListQuerySchema.parse({ limit: "2", cursor: "abc" })).toMatchObject({
      limit: 2,
      cursor: "abc",
    })
    for (const query of [
      { limit: 0 },
      { limit: 101 },
      { limit: "two" },
      { cursor: "" },
      { status: "unread" },
    ]) {
      expect(notificationListQuerySchema.safeParse(query).success, JSON.stringify(query)).toBe(
        false,
      )
    }
    expect(
      notificationPageSchema.safeParse({
        data: [notification],
        page: { hasMore: true, nextCursor: "next" },
      }).success,
    ).toBe(true)
    expect(
      notificationPageSchema.safeParse({
        data: [notification],
        page: { hasMore: false, nextCursor: null },
        total: 1,
      }).success,
    ).toBe(false)
  })

  it("rejects client-supplied ranking authority and fixes the approved order", () => {
    expect(RANKING_VERSION).toBe("ep03-v1")
    expect(RANKING_ORDER).toEqual([
      "exactProfessionMatch",
      "available",
      "revealedRating",
      "completedEngagements",
      "recencyAt",
      "id",
    ])
    expect(rankingQuerySchema.safeParse({ kind: "services" }).success).toBe(true)
    expect(rankingQuerySchema.safeParse({ kind: "services", professionId: ID }).success).toBe(true)
    for (const field of ["score", "weight", "eligibility", "boost", "paidPlacement"]) {
      expect(rankingQuerySchema.safeParse({ kind: "services", [field]: 1 }).success, field).toBe(
        false,
      )
    }
    expect(
      rankingInputSchema.safeParse({
        id: ID,
        kind: "services",
        exactProfessionMatch: true,
        available: true,
        revealedRating: 4.5,
        completedEngagements: 3,
        recencyAt: AT,
      }).success,
    ).toBe(true)
    expect(
      rankingResultSchema.safeParse({
        rankingVersion: RANKING_VERSION,
        kind: "services",
        items: [{ id: ID, position: 1 }],
      }).success,
    ).toBe(true)
  })
})

describe("EP-03 capability rules and error semantics", () => {
  it("requires active activity, identity and trade for Offer-services writes", () => {
    const base: AccessContext = {
      ...appBase,
      activities: ["services.offer"],
      verification: { identity: "APPROVED", trade: "APPROVED" },
    }
    for (const capability of [
      "services.job.apply",
      "services.service.publish",
      "services.engagement.deliver",
    ] as const) {
      expect(evaluateCapability(base, capability)).toEqual({ allowed: true })
      expect(
        evaluateCapability(
          { ...base, verification: { identity: "APPROVED", trade: "SUBMITTED" } },
          capability,
        ),
      ).toEqual({ allowed: false, reason: "VERIFICATION_REQUIRED" })
      expect(
        evaluateCapability(
          { ...base, verification: { identity: "SUBMITTED", trade: "APPROVED" } },
          capability,
        ),
      ).toEqual({ allowed: false, reason: "VERIFICATION_REQUIRED" })
      expect(evaluateCapability({ ...base, activities: [] }, capability)).toEqual({
        allowed: false,
        reason: "ACTIVITY_INACTIVE",
      })
    }
    expect(
      evaluateCapability(
        { ...base, verification: { identity: "APPROVED", trade: "APPROVED" } },
        "services.earnings.receive",
      ),
    ).toEqual({ allowed: false, reason: "KYC_REQUIRED" })
    expect(
      evaluateCapability(
        {
          ...base,
          verification: { identity: "APPROVED", trade: "APPROVED" },
          kycTier: "tier_1",
        },
        "services.earnings.receive",
      ),
    ).toEqual({ allowed: true })
  })

  it("requires business approval and membership for business-backed jobs", () => {
    const context: AccessContext = {
      ...appBase,
      activities: ["services.hire"],
      verification: { business: "APPROVED" },
      member: true,
    }
    expect(evaluateCapability(context, "services.job.post.business")).toEqual({ allowed: true })
    expect(evaluateCapability({ ...context, member: false }, "services.job.post.business")).toEqual(
      {
        allowed: false,
        reason: "MEMBERSHIP_REQUIRED",
      },
    )
    expect(
      evaluateCapability({ ...context, verification: {} }, "services.job.post.business"),
    ).toEqual({ allowed: false, reason: "VERIFICATION_REQUIRED" })
    expect(CAPABILITY_RULES["services.job.apply"].verifications).toEqual(["identity", "trade"])
    expect(CAPABILITY_RULES["services.service.publish"].verifications).toEqual([
      "identity",
      "trade",
    ])
    expect(CAPABILITY_RULES["services.engagement.deliver"].verifications).toEqual([
      "identity",
      "trade",
    ])
    expect(CAPABILITY_RULES["services.earnings.receive"].verifications).toEqual([
      "identity",
      "trade",
    ])
  })

  it("adds stable error codes for services outcomes and rejects unknown codes", () => {
    for (const code of [
      "SELF_DEALING_FORBIDDEN",
      "REPRESENTATIVE_REQUIRED",
      "INVALID_STATE_TRANSITION",
      "RELEASE_NOT_PERMITTED",
      "CONFIGURATION_MISSING",
    ]) {
      expect(API_ERROR_CODES).toContain(code)
    }
    expect(new Set(API_ERROR_CODES).size).toBe(API_ERROR_CODES.length)
    expect(
      apiErrorBodySchema.safeParse({
        error: { code: "INVALID_STATE_TRANSITION", message: "Not allowed." },
      }).success,
    ).toBe(true)
    expect(
      apiErrorBodySchema.safeParse({
        error: { code: "NOT_A_REAL_CODE", message: "Nope." },
      }).success,
    ).toBe(false)
  })

  it("publishes the services, messaging and ranking schemas in OpenAPI", () => {
    const document = buildDocument()
    const schemas = (document.components?.schemas ?? {}) as Record<
      string,
      { additionalProperties?: unknown; enum?: unknown }
    >
    for (const name of [
      "ServiceListingStatus",
      "ServiceListing",
      "PublicServiceListing",
      "PublicServiceListingDetail",
      "PublicJob",
      "JobSearchQuery",
      "UpdateApplicationRequest",
      "JobStatus",
      "EngagementStatus",
      "EngagementDetail",
      "EngagementTermsSnapshot",
      "EngagementMilestoneTerm",
      "MilestoneStatus",
      "MilestoneWorkflow",
      "MilestoneReleaseEligibility",
      "MilestoneReleaseEligibilityReason",
      "DeliverableDetail",
      "ServiceEvidenceMetadata",
      "ServiceEvidenceUploadRequest",
      "ReviewStatus",
      "EngagementReviews",
      "ReviewDetail",
      "ReviewResponse",
      "RatingSummary",
      "EscrowMilestone",
      "EscrowStatement",
      "ServiceDisputeOutcome",
      "CreateServiceListingRequest",
      "CreateJobRequest",
      "CreateApplicationRequest",
      "CreateEngagementRequest",
      "CreateMilestoneRequest",
      "SubmitDeliverableRequest",
      "ClientMilestoneDecisionRequest",
      "CreateReviewRequest",
      "CreateReviewResponseRequest",
      "ModerateReviewRequest",
      "FundEngagementRequest",
      "ReleaseMilestoneRequest",
      "CreateAppointmentRequest",
      "RescheduleAppointmentRequest",
      "CancelAppointmentRequest",
      "AvailabilityWindow",
      "CreateAvailabilityWindowRequest",
      "UpdateAvailabilityWindowRequest",
      "UpdatePortfolioItemRequest",
      "PortfolioMediaUploadRequest",
      "PortfolioMediaUpload",
      "OpenServiceDisputeRequest",
      "ResolveServiceDisputeRequest",
      "ServiceFeeConfiguration",
      "ServicesEarningsEntry",
      "MessageThreadContext",
      "MessageAttachment",
      "MessageAttachmentUpload",
      "MessageAttachmentRead",
      "CreateMessageThreadRequest",
      "SendMessageRequest",
      "Notification",
      "RankingQuery",
      "RankingInput",
      "RankingResult",
    ]) {
      expect(schemas[name], name).toBeDefined()
    }
    for (const name of [
      "CreateServiceListingRequest",
      "UpdateServiceListingRequest",
      "CreateJobRequest",
      "UpdateJobRequest",
      "CreateApplicationRequest",
      "ApplicationReviewDecisionRequest",
      "CreateEngagementRequest",
      "CreateMilestoneRequest",
      "SubmitDeliverableRequest",
      "ClientMilestoneDecisionRequest",
      "CreateReviewRequest",
      "CreateReviewResponseRequest",
      "ModerateReviewRequest",
      "FundEngagementRequest",
      "ReleaseMilestoneRequest",
      "CreateAppointmentRequest",
      "RescheduleAppointmentRequest",
      "CancelAppointmentRequest",
      "CreateAvailabilityWindowRequest",
      "UpdateAvailabilityWindowRequest",
      "UpdatePortfolioItemRequest",
      "PortfolioMediaUploadRequest",
      "OpenServiceDisputeRequest",
      "ResolveServiceDisputeRequest",
      "CreateMessageThreadRequest",
      "SendMessageRequest",
      "CreateMessageAttachmentRequest",
      "MarkThreadReadRequest",
      "RankingQuery",
      "RankingInput",
    ]) {
      expect(schemas[name]?.additionalProperties, name).toBe(false)
    }
    expect(schemas.RankingQuery?.enum).toBeUndefined()
    expect(schemas.RankingQuery).toMatchObject({ type: "object" })
  })
})
