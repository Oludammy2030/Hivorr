import {
  ACTIVITY_ACTIVATION_STATES,
  ACTIVITY_IDS,
  CAPABILITY_IDS,
  ENVIRONMENT_IDS,
  KYC_TIERS,
  MODULE_IDS,
  PAYOUT_STATES,
  PORTAL_IDS,
  activityIdSchema,
  apiErrorBodySchema,
  applicationSchema,
  appointmentSchema,
  availabilityWindowSchema,
  currencyCodeSchema,
  deliverableDetailSchema,
  engagementDetailSchema,
  engagementReviewsSchema,
  engagementSchema,
  errandEventSchema,
  errandLifecycleSchema,
  errandPageSchema,
  errandReleaseEligibilitySchema,
  errandRequestSchema,
  errandReviewSchema,
  escrowStatementSchema,
  milestoneWorkflowSchema,
  ratingSummarySchema,
  reviewDetailSchema,
  reviewResponseSchema,
  reviewSchema,
  evidenceDocKindSchema,
  evidenceScanStateSchema,
  kycTierSchema,
  laneStatusSchema,
  moneyAmountSchema,
  messageAttachmentReadSchema,
  messageAttachmentSchema,
  messageAttachmentUploadSchema,
  messageReadStateSchema,
  messageSchema,
  messageThreadSchema,
  notificationPageSchema,
  notificationSchema,
  portfolioItemSchema,
  portfolioMediaUploadSchema,
  cartSchema,
  checkoutSummarySchema,
  fulfilmentSchema,
  inventorySchema,
  orderDetailSchema,
  orderEventSchema,
  orderInvoiceSchema,
  orderSchema,
  sellerOrderDetailSchema,
  deliveryFeeConfigurationRecordSchema,
  sellerCommissionConfigurationRecordSchema,
  feeConfigurationRegistrySchema,
  sellerEarningsEntrySchema,
  sellerEarningsViewSchema,
  riderEarningsEntrySchema,
  riderEarningsViewSchema,
  earningsWithdrawalEligibilitySchema,
  splitSettlementSchema,
  splitRefundViewSchema,
  splitRefundRequestViewSchema,
  splitRefundDecisionViewSchema,
  SPLIT_SETTLEMENT_ACTIVITIES,
  productMediaSchema,
  productMediaUploadSchema,
  productSchema,
  publicProductSchema,
  publicStoreSchema,
  publicJobSchema,
  publicPortfolioItemSchema,
  publicServiceListingSchema,
  serviceListingSchema,
  storeSchema,
  jobSchema,
  taxonomyAttributeSchema,
  taxonomyAttributeTypeSchema,
  taxonomyKindSchema,
  taxonomyLevelSchema,
  taxonomyNodeSchema,
  taxonomyRegistrySchema,
  servicesEngagementEarningsViewSchema,
  servicesWithdrawalEligibilitySchema,
  servicesEarningsViewSchema,
  serviceDisputeSchema,
  serviceEvidenceMetadataSchema,
  commerceDisputeSchema,
  commerceDisputeEvidenceMetadataSchema,
  commerceDisputeEvidenceUploadSchema,
  commerceDisputeEvidenceReadSchema,
  commerceDisputeOutcomeRequestViewSchema,
  commerceDisputeOutcomeDecisionViewSchema,
  commerceRatingSchema,
  commerceRatingDetailSchema,
  commerceRatingResponseSchema,
  commerceRatingsViewSchema,
  marketRatingSummarySchema,
  errandRatingSummarySchema,
  walletBalanceViewSchema,
  walletStatementEntrySchema,
  providerProfileSchema,
  requestPoolPageSchema,
  dispatchBroadcastSchema,
  assignmentSchema,
  deliverySchema,
  trackingEventSchema,
  trackingStreamContextTypeSchema,
  trackingStreamEventSchema,
  trackingStreamQuerySchema,
  proofOfDeliveryViewSchema,
  deliveryConfirmationCodeViewSchema,
} from "@hivorr/shared"
import { z } from "zod"

import { ogbonInvestigationReportSchema } from "../modules/security/investigation"
import { oyeReviewSchema } from "../modules/security/review"
import {
  createSecurityIncidentSchema,
  securityIncidentClassificationSchema,
  securityIncidentSeveritySchema,
  securityIncidentStateSchema,
  transitionSecurityIncidentSchema,
} from "../modules/security/workflow"

/**
 * The HTTP contract, expressed once in zod.
 *
 * Controllers validate with these schemas and the OpenAPI generator converts
 * them to JSON Schema. There is no second hand-written contract.
 *
 * Requests are strict: unknown fields are rejected (SEC-23). Responses are
 * open: an added response field is not a breaking change for a client.
 */

export const portalSchema = z.enum(PORTAL_IDS)
export const environmentSchema = z.enum(ENVIRONMENT_IDS)
export const deploymentEnvironmentSchema = z.enum(["development", "test", "staging", "production"])
export const capabilitySchema = z.enum(CAPABILITY_IDS)

export const errorResponse = apiErrorBodySchema

// --- Requests ---------------------------------------------------------------

export const registerRequest = z.strictObject({
  email: z.string().min(3).max(254),
  password: z.string().min(12).max(128),
  displayName: z.string().min(1).max(80).optional(),
})

export const signInRequest = z.strictObject({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(128),
})

export const mfaVerifyRequest = z.strictObject({
  challengeToken: z.string().min(20).max(200),
  code: z.string().min(6).max(20),
})

export const totpConfirmRequest = z.strictObject({
  factorId: z.string().min(1).max(64),
  code: z.string().min(6).max(20),
})

export const codeRequest = z.strictObject({
  code: z.string().min(6).max(20),
})

export const passwordResetRequest = z.strictObject({
  email: z.string().min(3).max(254),
})

export const passwordResetCompleteRequest = z.strictObject({
  token: z.string().min(20).max(200),
  password: z.string().min(12).max(128),
})

export const emailVerificationCompleteRequest = z.strictObject({
  token: z.string().min(20).max(200),
})

export const GRANT_TYPE_VALUES = ["admin", "staff", "partner", "platform_engineering"] as const

export const createGrantRequest = z.strictObject({
  email: z.string().min(3).max(254),
  grantType: z.enum(GRANT_TYPE_VALUES),
  scope: z.string().min(1).max(80),
  departmentKey: z.string().min(1).max(64).optional(),
  reason: z.string().min(3).max(500).optional(),
  expiresAt: z
    .string()
    .min(1)
    .max(40)
    .refine((value) => !Number.isNaN(Date.parse(value)), "invalid date")
    .optional(),
})

export const setGrantDepartmentRequest = z.strictObject({
  departmentKey: z.string().min(1).max(64),
  reason: z.string().min(3).max(500).optional(),
})

export const revokeGrantRequest = z.strictObject({
  reason: z.string().min(3).max(500).optional(),
})

export const ROLE_SCOPE_VALUES = ["platform", "department", "organisation"] as const

export const assignRoleRequest = z.strictObject({
  email: z.string().min(3).max(254),
  roleKey: z.string().min(1).max(64),
  scopeType: z.enum(ROLE_SCOPE_VALUES),
  scopeId: z.string().uuid().optional(),
  expiresAt: z
    .string()
    .min(1)
    .max(40)
    .refine((value) => !Number.isNaN(Date.parse(value)), "invalid date")
    .optional(),
  reason: z.string().min(3).max(500).optional(),
})

export const roleReasonRequest = z.strictObject({
  reason: z.string().min(3).max(500).optional(),
})

export const createAccessDenialRequest = z.strictObject({
  email: z.string().min(3).max(254),
  permissionKey: z.string().min(1).max(128),
  scopeType: z.enum(ROLE_SCOPE_VALUES),
  scopeId: z.string().uuid().optional(),
  expiresAt: z
    .string()
    .min(1)
    .max(40)
    .refine((value) => !Number.isNaN(Date.parse(value)), "invalid date")
    .optional(),
  reason: z.string().min(3).max(500).optional(),
})

export const accountReasonRequest = z.strictObject({
  reason: z.string().min(3).max(500).optional(),
})

export const addAccountNoteRequest = z.strictObject({
  body: z.string().min(3).max(2000),
})

export const createApprovalRequest = z.strictObject({
  actionType: z.string().min(3).max(64),
  targetType: z.string().min(2).max(32),
  targetId: z.string().min(1).max(64),
  reason: z.string().min(3).max(500).optional(),
})

export const decideApprovalRequest = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().min(3).max(500).optional(),
})

export const caseDecisionRequest = z.strictObject({
  outcome: z.string().min(3).max(500),
  reason: z.string().min(3).max(500).optional(),
})

export const createPartnerRequest = z.strictObject({
  legalName: z.string().min(2).max(200),
  tradingName: z.string().min(1).max(200).optional(),
  category: z.string().min(1).max(80).optional(),
  country: z.string().min(1).max(80).optional(),
  reason: z.string().min(3).max(500).optional(),
})

export const partnerStatusRequest = z.strictObject({
  status: z.enum(["active", "suspended", "terminated"]),
  reason: z.string().min(3).max(500).optional(),
})

export const addPartnerRepresentativeRequest = z.strictObject({
  email: z.string().min(3).max(254),
  role: z.enum(["owner", "admin", "member", "viewer"]),
  reason: z.string().min(3).max(500).optional(),
})

export const CASE_TYPE_VALUES = [
  "support",
  "complaint",
  "dispute",
  "investigation",
  "incident",
  "verification_review",
  "financial_exception",
  "security_incident",
  "staff_conduct",
  "partner_conduct",
] as const

export const createCaseRequest = z.strictObject({
  caseType: z.enum(CASE_TYPE_VALUES),
  title: z.string().min(3).max(200),
  description: z.string().max(4000).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  severity: z.enum(["low", "medium", "high", "critical"]),
  queueKey: z.string().min(1).max(64).optional(),
  reason: z.string().min(3).max(500).optional(),
})

export const caseNoteRequest = z.strictObject({
  summary: z.string().min(3).max(2000),
})

export const assignCaseRequest = z.strictObject({
  email: z.string().min(3).max(254).optional(),
  queueKey: z.string().min(1).max(64).optional(),
})

export const caseStatusRequest = z.strictObject({
  status: z.enum([
    "TRIAGED",
    "OPEN",
    "INVESTIGATING",
    "PENDING_INFORMATION",
    "ESCALATED",
    "REVIEW",
    "DECIDED",
    "ACTION_PENDING",
    "CLOSED",
    "REOPENED",
    "ARCHIVED",
  ]),
  reason: z.string().min(3).max(500).optional(),
})

export const addEvidenceRequest = z.strictObject({
  storageKey: z.string().min(3).max(512),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(128).optional(),
  sizeBytes: z.number().int().min(0).optional(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/, "expected a lowercase SHA-256 hex digest")
    .optional(),
  classification: z.enum(["standard", "sensitive", "critical"]).optional(),
  reason: z.string().min(3).max(500).optional(),
})

export const evidenceAccessRequest = z.strictObject({
  purpose: z.string().min(1).max(200).optional(),
})

export const supersedeEvidenceRequest = z.strictObject({
  replacementId: z.string().min(1).max(64),
  reason: z.string().min(3).max(500).optional(),
})

export const verificationDecisionRequest = z.strictObject({
  decision: z.enum(["approve", "reject", "request_information"]),
  reason: z.string().min(3).max(500).optional(),
})

// --- Responses --------------------------------------------------------------

export const registrationResponse = z.object({
  accountId: z.string(),
  userId: z.string(),
  email: z.string(),
})

export const sessionResponse = z.object({
  sessionId: z.string(),
  accountId: z.string(),
  userId: z.string(),
  email: z.string(),
  audience: portalSchema,
  environment: environmentSchema,
  expiresAt: z.string(),
  idleExpiresAt: z.string(),
})

export const sessionActivitySchema = z.object({
  id: z.enum(ACTIVITY_IDS),
  state: z.enum(ACTIVITY_ACTIVATION_STATES),
})

export const persistedActivationStateSchema = z.enum(["INACTIVE", ...ACTIVITY_ACTIVATION_STATES])

export const activityViewSchema = z.object({
  id: activityIdSchema,
  state: persistedActivationStateSchema,
})

export const activityListResponse = z.array(activityViewSchema)

export const moduleHubEntrySchema = z.object({
  id: z.enum(MODULE_IDS),
  displayName: z.string(),
  description: z.string(),
  iconToken: z.string(),
  accentToken: z.string(),
  routeBase: z.string(),
  availability: z.enum(["available", "needs_activation", "ineligible", "hidden"]),
  surface: z.enum(["hub", "contextual_only", "both"]),
  ordering: z.number().int().nonnegative(),
})

export const moduleHubListResponse = z.array(moduleHubEntrySchema)

export const auditEntrySchema = z.object({
  id: z.string(),
  occurredAt: z.string(),
  actorType: z.string(),
  actorId: z.string().nullable(),
  actorAudience: z.string().nullable(),
  environment: z.string(),
  action: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  beforeSummary: z.record(z.string(), z.unknown()).nullable(),
  afterSummary: z.record(z.string(), z.unknown()).nullable(),
  correlationId: z.string().nullable(),
  sessionId: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  approvalReference: z.string().nullable().optional(),
  actorDisplayName: z.string().nullable().optional(),
  actorEmail: z.string().nullable().optional(),
  actorRoleKeys: z.array(z.string()).optional(),
  actorRoleScopes: z
    .array(
      z.object({
        roleKey: z.string(),
        scopeType: z.string().nullable().optional(),
        scopeId: z.string().nullable().optional(),
      }),
    )
    .optional(),
  capability: z.string().nullable().optional(),
})

export const auditEntryListResponse = z.array(auditEntrySchema)

export const currentSessionResponse = sessionResponse.extend({
  account: z.object({
    id: z.string(),
    email: z.string(),
    displayName: z.string().nullable(),
    status: z.string(),
  }),
  activities: z.array(sessionActivitySchema),
  capabilities: z.array(capabilitySchema),
  kycTier: z.enum(KYC_TIERS),
})

export const mfaChallengeResponse = z.object({
  mfaRequired: z.literal(true),
  challengeToken: z.string(),
  expiresAt: z.string(),
})

export const signInResponse = z.union([sessionResponse, mfaChallengeResponse])

export const mfaEnrollmentResponse = z.object({
  factorId: z.string(),
  secret: z.string(),
  otpauthUri: z.string(),
})

export const recoveryCodesResponse = z.object({
  recoveryCodes: z.array(z.string()),
})

export const sessionSummaryResponse = z.object({
  sessionId: z.string(),
  current: z.boolean(),
  audience: portalSchema,
  environment: environmentSchema,
  deviceName: z.string().nullable(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  idleExpiresAt: z.string(),
  expiresAt: z.string(),
  mfaSatisfied: z.boolean(),
})

export const sessionListResponse = z.array(sessionSummaryResponse)

export const revokedSessionsResponse = z.object({
  revoked: z.number().int(),
})

export const grantViewResponse = z.object({
  id: z.string(),
  userId: z.string(),
  email: z.string().nullable(),
  userName: z.string().nullable().optional(),
  grantType: z.string(),
  scope: z.string(),
  environment: environmentSchema,
  grantedBy: z.string().nullable(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
  departmentKey: z.string().nullable().optional(),
  departmentName: z.string().nullable().optional(),
})

export const grantListResponse = z.array(grantViewResponse)

export const departmentViewResponse = z.object({
  key: z.string(),
  name: z.string(),
})

export const departmentListResponse = z.array(departmentViewResponse)

export const roleViewResponse = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  system: z.boolean(),
  permissions: z.array(z.string()).optional(),
  activeAssignments: z.number().int().optional(),
})

export const roleListResponse = z.array(roleViewResponse)

export const accessDenialViewResponse = z.object({
  id: z.string(),
  userId: z.string(),
  email: z.string(),
  displayName: z.string().nullable().optional(),
  permissionKey: z.string(),
  scopeType: z.string().nullable().optional(),
  scopeId: z.string().nullable().optional(),
  reason: z.string(),
  expiresAt: z.string().nullable().optional(),
  createdAt: z.string(),
  createdBy: z.string().nullable().optional(),
  revokedAt: z.string().nullable().optional(),
  revokedReason: z.string().nullable().optional(),
})

export const accessDenialListResponse = z.array(accessDenialViewResponse)

export const roleAssignmentViewResponse = z.object({
  id: z.string(),
  userId: z.string(),
  email: z.string(),
  displayName: z.string().nullable().optional(),
  roleKey: z.string(),
  roleName: z.string(),
  scopeType: z.string(),
  scopeId: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  revokedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  grantedBy: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
})

export const roleAssignmentListResponse = z.array(roleAssignmentViewResponse)

export const roleScopeTargetResponse = z.object({
  id: z.string(),
  name: z.string(),
})

export const roleScopeTargetListResponse = z.array(roleScopeTargetResponse)

export const accountActionResponse = z.object({
  userId: z.string(),
  status: z.string(),
  sessionsRevoked: z.number().int(),
  grantsRevoked: z.number().int(),
  rolesRevoked: z.number().int(),
})

export const accountNoteViewResponse = z.object({
  id: z.string(),
  body: z.string(),
  authorName: z.string().nullable().optional(),
  authorEmail: z.string().nullable().optional(),
  createdAt: z.string(),
})

export const accountNoteListResponse = z.array(accountNoteViewResponse)

export const accountTimelineEntryResponse = z.object({
  occurredAt: z.string(),
  action: z.string(),
  reason: z.string().nullable().optional(),
  actorName: z.string().nullable().optional(),
  actorEmail: z.string().nullable().optional(),
})

export const accountTimelineListResponse = z.array(accountTimelineEntryResponse)

export const approvalRequestViewResponse = z.object({
  id: z.string(),
  reference: z.string(),
  actionType: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  status: z.string(),
  reason: z.string(),
  requesterUserId: z.string(),
  requesterName: z.string().nullable().optional(),
  requesterEmail: z.string().nullable().optional(),
  createdAt: z.string(),
  decidedAt: z.string().nullable().optional(),
})

export const approvalRequestListResponse = z.array(approvalRequestViewResponse)

/** A second operator must approve a verification override. */
export const verificationOverrideRequest = z.strictObject({
  requestedState: z.enum(["APPROVED", "REJECTED"]),
  reason: z.string().min(5).max(1000),
})

/** The client declares the file; the bytes never pass through the API. */
export const evidenceUploadRequest = z.strictObject({
  contentType: z.string().min(3).max(120),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(25 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  /** What the document proves; defaults to supporting outside the kyc lane. */
  docKind: evidenceDocKindSchema.optional(),
})

export const evidenceUploadResponse = z.object({
  evidenceId: z.string().uuid(),
  uploadUrl: z.string().url(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string(),
  scanState: evidenceScanStateSchema,
})

export const evidenceReadResponse = z.object({
  url: z.string().url(),
  expiresAt: z.string(),
})

export const partnerOrganisationResponse = z.object({
  id: z.string(),
  legalName: z.string(),
  tradingName: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  status: z.string(),
  representatives: z.number().int().optional(),
  agreements: z.number().int().optional(),
  createdAt: z.string(),
})

export const partnerOrganisationListResponse = z.array(partnerOrganisationResponse)

export const partnerRepresentativeResponse = z.object({
  id: z.string(),
  userId: z.string(),
  email: z.string(),
  displayName: z.string().nullable().optional(),
  role: z.string(),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable().optional(),
})

export const partnerRepresentativeListResponse = z.array(partnerRepresentativeResponse)

export const ownPartnerOrganisationResponse = z.object({
  organisationId: z.string(),
  legalName: z.string(),
  tradingName: z.string().nullable().optional(),
  status: z.string(),
  role: z.string(),
  effectiveFrom: z.string(),
})

export const ownPartnerOrganisationListResponse = z.array(ownPartnerOrganisationResponse)

export const caseViewResponse = z.object({
  id: z.string(),
  reference: z.string(),
  caseType: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  priority: z.string(),
  severity: z.string(),
  status: z.string(),
  queueKey: z.string().nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  assigneeName: z.string().nullable().optional(),
  assigneeEmail: z.string().nullable().optional(),
  departmentName: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  closedAt: z.string().nullable().optional(),
})

export const caseListResponse = z.array(caseViewResponse)

export const caseEventViewResponse = z.object({
  id: z.string(),
  eventType: z.string(),
  summary: z.string(),
  actorName: z.string().nullable().optional(),
  actorEmail: z.string().nullable().optional(),
  occurredAt: z.string(),
})

export const caseEventListResponse = z.array(caseEventViewResponse)

export const evidenceViewResponse = z.object({
  id: z.string(),
  fileName: z.string(),
  mimeType: z.string().nullable().optional(),
  sizeBytes: z.number().int().nullable().optional(),
  sha256: z.string().nullable().optional(),
  classification: z.string(),
  status: z.string(),
  supersedesId: z.string().nullable().optional(),
  uploadedByName: z.string().nullable().optional(),
  uploadedByEmail: z.string().nullable().optional(),
  uploadedAt: z.string(),
})

export const evidenceListResponse = z.array(evidenceViewResponse)

export const evidenceAccessResponse = z.object({
  recorded: z.boolean(),
})

export const verificationReviewResponse = z.object({
  caseId: z.string(),
  reference: z.string(),
  title: z.string(),
  lane: z.string(),
  reviewStatus: z.string(),
  caseStatus: z.string(),
  priority: z.string(),
  subjectType: z.string().nullable().optional(),
  subjectId: z.string().nullable().optional(),
  assigneeEmail: z.string().nullable().optional(),
  evidenceCount: z.number().int().optional(),
  createdAt: z.string(),
})

export const verificationReviewListResponse = z.array(verificationReviewResponse)

/** The lane attempt attached to a verification review case. */
export const verificationSubmissionResponse = z.object({
  id: z.string(),
  state: z.string(),
  reasonCode: z.string().nullable().optional(),
  submittedAt: z.string().nullable().optional(),
  decidedAt: z.string().nullable().optional(),
  frozenAt: z.string().nullable().optional(),
  requestedKycTier: z.string().nullable().optional(),
})

export const verificationBusinessResponse = z.object({
  tradingName: z.string(),
  legalName: z.string(),
  registrationNumber: z.string(),
  jurisdiction: z.string().nullable().optional(),
})

/** Applicant context shown beside the submission; no object keys or secrets. */
export const verificationApplicantResponse = z.object({
  accountId: z.string(),
  accountStatus: z.string(),
  legalName: z.string().nullable().optional(),
  displayName: z.string().nullable().optional(),
  locale: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
  currentKycTier: z.string(),
  userDisplayName: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  userStatus: z.string().nullable().optional(),
  emailVerifiedAt: z.string().nullable().optional(),
  phoneVerifiedAt: z.string().nullable().optional(),
  business: verificationBusinessResponse.nullable().optional(),
})

/** One evidence reference: submission metadata or a read-only case record. */
export const verificationEvidenceItemResponse = z.object({
  id: z.string(),
  source: z.enum(["submission", "case"]),
  docKind: z.string().nullable().optional(),
  fileName: z.string().nullable().optional(),
  contentType: z.string().nullable().optional(),
  sizeBytes: z.number().int().nullable().optional(),
  sha256: z.string().nullable().optional(),
  scanState: z.string().nullable().optional(),
  evidenceStatus: z.string().nullable().optional(),
  uploadedAt: z.string(),
})

export const verificationReviewDetailResponse = z.object({
  caseId: z.string(),
  reference: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  lane: z.string(),
  reviewStatus: z.string(),
  caseStatus: z.string(),
  priority: z.string(),
  severity: z.string(),
  outcome: z.string().nullable().optional(),
  closureReason: z.string().nullable().optional(),
  assigneeName: z.string().nullable().optional(),
  assigneeEmail: z.string().nullable().optional(),
  createdAt: z.string(),
  closedAt: z.string().nullable().optional(),
  decidedAt: z.string().nullable().optional(),
  decisionReason: z.string().nullable().optional(),
  decidedByName: z.string().nullable().optional(),
  decidedByEmail: z.string().nullable().optional(),
  submission: verificationSubmissionResponse.nullable().optional(),
  applicant: verificationApplicantResponse.nullable().optional(),
  evidence: z.array(verificationEvidenceItemResponse),
})

export const assignableStaffResponse = z.object({
  userId: z.string(),
  email: z.string(),
  displayName: z.string().nullable().optional(),
  departmentKey: z.string().nullable().optional(),
  departmentName: z.string().nullable().optional(),
})

export const assignableStaffListResponse = z.array(assignableStaffResponse)

export const userSummaryResponse = z.object({
  id: z.string(),
  accountId: z.string(),
  email: z.string(),
  displayName: z.string().nullable(),
  status: z.string(),
  emailVerified: z.boolean(),
  confirmedFactors: z.number().int(),
  createdAt: z.string(),
})

export const userListResponse = z.array(userSummaryResponse)

export const staffViewResponse = z.object({
  id: z.string(),
  userId: z.string(),
  email: z.string(),
  displayName: z.string().nullable(),
  jobTitle: z.string().nullable(),
  departmentKey: z.string().nullable(),
  departmentName: z.string().nullable(),
  engagementStatus: z.string(),
  startedOn: z.string().nullable(),
  endedOn: z.string().nullable(),
  confirmedFactors: z.number().int(),
  createdAt: z.string(),
})

export const staffListResponse = z.array(staffViewResponse)

export const createStaffInviteRequest = z.strictObject({
  /** Official company address that becomes the account. */
  email: z.string().min(3).max(254),
  /** Personal address the invitation is delivered to. Defaults to `email`. */
  deliveryEmail: z.string().min(3).max(254).optional(),
  departmentKey: z.string().min(1).max(64).optional(),
  jobTitle: z.string().max(120).optional(),
  reason: z.string().min(5).max(500),
})

export const createStaffInviteResponse = z.object({
  id: z.string(),
  email: z.string(),
  /** Always returned by this API; optional so an added field is not a break. */
  deliveryEmail: z.string().optional(),
  departmentKey: z.string().nullable(),
  expiresAt: z.string(),
  token: z.string(),
  emailSent: z.boolean().optional(),
})

export const staffReasonRequest = z.strictObject({
  reason: z.string().min(5).max(500),
})

export const staffStatusResponse = z.object({
  userId: z.string(),
  engagementStatus: z.string(),
  sessionsRevoked: z.number().int(),
  grantsRevoked: z.number().int(),
  permissionGrantsRevoked: z.number().int().optional(),
})

export const setStaffDepartmentRequest = z.strictObject({
  departmentKey: z.string().min(1).max(64),
  reason: z.string().min(5).max(500),
})

export const setStaffDepartmentResponse = z.object({
  userId: z.string(),
  departmentKey: z.string().nullable(),
})

export const attachStaffProfileRequest = z.strictObject({
  email: z.string().min(3).max(254),
  departmentKey: z.string().min(1).max(64).optional(),
  jobTitle: z.string().max(120).optional(),
  reason: z.string().min(5).max(500),
})

export const attachStaffProfileResponse = z.object({
  userId: z.string(),
  staffProfileId: z.string(),
  email: z.string(),
  departmentKey: z.string().nullable(),
})

export const acceptStaffInviteRequest = z.strictObject({
  token: z.string().min(20).max(200),
  password: z.string().min(12).max(128),
  displayName: z.string().min(1).max(80).optional(),
})

export const acceptStaffInviteResponse = z.object({
  email: z.string(),
})

/** Why the invitation page can show the official address before registration. */
export const staffInviteDetailsResponse = z.object({
  email: z.string(),
  jobTitle: z.string().nullable(),
  departmentKey: z.string().nullable(),
  expiresAt: z.string(),
})

export const ownGrantsResponse = z.object({
  grants: grantListResponse,
  capabilities: z.array(capabilitySchema),
})

export const controlAuthorityResponse = z.object({
  grants: grantListResponse,
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
  deniedPermissions: z.array(z.string()),
  capabilities: z.array(capabilitySchema),
})

export { taxonomyAttributeTypeSchema, taxonomyKindSchema, taxonomyLevelSchema }

export const taxonomyNodeView = taxonomyNodeSchema

export const taxonomyAttributeView = taxonomyAttributeSchema

export const taxonomyRegistryResponse = taxonomyRegistrySchema

export const createTaxonomyNodeRequest = z.strictObject({
  taxonomy: taxonomyKindSchema,
  level: taxonomyLevelSchema,
  parentId: z.string().uuid().nullable().optional(),
  slug: z.string().min(1).max(80),
  name: z.string().min(1).max(160),
  description: z.string().max(2000).optional(),
  version: z.number().int().positive().optional(),
  effectiveFrom: z.string().datetime().optional(),
  reason: z.string().min(5).max(500),
})

export const updateTaxonomyNodeRequest = z.strictObject({
  name: z.string().min(1).max(160),
  description: z.string().max(2000).optional(),
  version: z.number().int().positive().optional(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().nullable().optional(),
  isActive: z.boolean().optional(),
  reason: z.string().min(5).max(500),
})

export const createTaxonomyAttributeRequest = z
  .strictObject({
    nodeId: z.string().uuid(),
    key: z.string().min(1).max(64),
    label: z.string().min(1).max(120),
    dataType: taxonomyAttributeTypeSchema,
    isRequired: z.boolean().optional(),
    enumValues: z.array(z.string().min(1).max(80)).max(100).nullable().optional(),
    unit: z.string().max(40).optional(),
    sortOrder: z.number().int().nonnegative().optional(),
    reason: z.string().min(5).max(500),
  })
  .superRefine((value, context) => {
    if (value.dataType === "enum" && (!value.enumValues || value.enumValues.length === 0)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["enumValues"],
        message: "An enum attribute needs at least one value.",
      })
    }
  })

export const updateTaxonomyAttributeRequest = z
  .strictObject({
    label: z.string().min(1).max(120),
    dataType: taxonomyAttributeTypeSchema,
    isRequired: z.boolean().optional(),
    enumValues: z.array(z.string().min(1).max(80)).max(100).nullable().optional(),
    unit: z.string().max(40).optional(),
    sortOrder: z.number().int().nonnegative().optional(),
    reason: z.string().min(5).max(500),
  })
  .superRefine((value, context) => {
    if (value.dataType === "enum" && (!value.enumValues || value.enumValues.length === 0)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["enumValues"],
        message: "An enum attribute needs at least one value.",
      })
    }
  })

export const payoutRequestViewResponse = z.object({
  id: z.string().uuid(),
  reference: z.string(),
  payoutAccountId: z.string().uuid(),
  accountNumberLast4: z.string(),
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
  status: z.enum(PAYOUT_STATES),
  provider: z.string().nullable(),
  providerReference: z.string().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  expiresAt: z.string(),
})

export const payoutRequestListResponse = z.array(payoutRequestViewResponse)

export const collectionAccountResponse = z.object({
  id: z.string().uuid(),
  provider: z.string(),
  reference: z.string(),
  accountNumber: z.string(),
  accountName: z.string(),
  bankName: z.string().nullable(),
  currency: z.string(),
  status: z.string(),
})

export const collectionAccountOrNullResponse = collectionAccountResponse.nullable()

export const withdrawRequest = z.strictObject({
  payoutAccountId: z.string().uuid(),
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
})

export const bindPayoutAccountRequest = z.strictObject({
  bankCode: z.string().regex(/^[0-9]{3,10}$/),
  bankName: z.string().min(1).max(120),
  accountNumber: z.string().regex(/^[0-9]{10}$/),
  reason: z.string().min(5).max(500).optional(),
})

export const disablePayoutAccountRequest = z.strictObject({
  reason: z.string().min(5).max(500),
})

export const payoutAccountViewResponse = z.object({
  id: z.string().uuid(),
  bankCode: z.string(),
  bankName: z.string(),
  accountName: z.string(),
  accountNumberMasked: z.string(),
  state: z.enum(["pending", "verified", "rejected", "disabled"]),
  boundAt: z.string().nullable(),
  createdAt: z.string(),
})

export const payoutAccountListResponse = z.array(payoutAccountViewResponse)

export const walletBalanceListResponse = z.array(walletBalanceViewSchema)

export const walletStatementListResponse = z.array(walletStatementEntrySchema)

export const laneStatusResponse = laneStatusSchema

/** Only the kyc lane carries a tier request. */
export const startVerificationRequest = z.strictObject({
  requestedTier: kycTierSchema.optional(),
})

export const assignKycTierRequest = z.strictObject({
  tier: z.enum(KYC_TIERS),
  reason: z.string().min(5).max(500),
})

export const kycTierResponse = z.object({
  accountId: z.string().uuid(),
  tier: z.enum(KYC_TIERS),
  updatedAt: z.string(),
})

export const paymentProviderSettingRequest = z.strictObject({
  provider: z.enum(["vfd", "paystack"]),
  mode: z.enum(["test", "live"]),
  reason: z.string().min(5).max(500),
})

export const paymentProviderSettingResponse = z.object({
  provider: z.enum(["vfd", "paystack"]),
  mode: z.enum(["test", "live"]),
  updatedAt: z.string(),
  configured: z.object({
    vfd: z.object({ test: z.boolean(), live: z.boolean() }),
    paystack: z.object({ test: z.boolean(), live: z.boolean() }),
  }),
})

/**
 * A difference may be negative, so it cannot use `moneyAmountSchema`, which
 * rejects a leading sign. Totals stay unsigned.
 */
export const signedMoneyAmountSchema = z.string().regex(/^-?(0|[1-9]\d{0,19})(\.\d{1,4})?$/)

export const reconciliationRunStatusSchema = z.enum(["running", "matched", "mismatch", "resolved"])

export const reconciliationRunViewResponse = z.object({
  id: z.string().uuid(),
  provider: z.string(),
  periodStart: z.string(),
  periodEnd: z.string(),
  currency: currencyCodeSchema,
  providerTotal: moneyAmountSchema,
  ledgerTotal: moneyAmountSchema,
  /** providerTotal − ledgerTotal; negative when the ledger exceeds the provider. */
  difference: signedMoneyAmountSchema,
  status: reconciliationRunStatusSchema,
  ownerUserId: z.string().uuid().nullable(),
  ownerDisplayName: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  itemCount: z.number().int().min(0),
})

export const reconciliationRunListResponse = z.array(reconciliationRunViewResponse)

export const reconciliationItemViewResponse = z.object({
  id: z.string().uuid(),
  providerReference: z.string().nullable(),
  journalEntryId: z.string().uuid().nullable(),
  itemType: z.string(),
  providerAmount: moneyAmountSchema.nullable(),
  ledgerAmount: moneyAmountSchema.nullable(),
  difference: signedMoneyAmountSchema,
  resolution: z.string().nullable(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
})

export const reconciliationItemListResponse = z.array(reconciliationItemViewResponse)

export const reconciliationReportResponse = z.object({
  run: reconciliationRunViewResponse,
  items: reconciliationItemListResponse,
})

/**
 * One correlation id across the action and its effect (EP-02-056). Sections are
 * always present and may be empty; an empty section is evidence that the link
 * does not exist, not that the read failed.
 */
export const financialTraceAuditSchema = z.object({
  id: z.string().uuid(),
  occurredAt: z.string(),
  actorType: z.string(),
  actorId: z.string().uuid().nullable(),
  action: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  beforeSummary: z.record(z.string(), z.unknown()).nullable(),
  afterSummary: z.record(z.string(), z.unknown()).nullable(),
  reason: z.string().nullable(),
  capability: z.string().nullable(),
})

export const financialTraceEntrySchema = z.object({
  id: z.string().uuid(),
  kind: z.string(),
  reference: z.string(),
  currency: currencyCodeSchema,
  activityId: z.string().nullable(),
  createdBy: z.string().uuid().nullable(),
  reversesEntryId: z.string().uuid().nullable(),
  createdAt: z.string(),
})

export const financialTracePostingSchema = z.object({
  id: z.string().uuid(),
  entryId: z.string().uuid(),
  ledgerAccountId: z.string().uuid(),
  direction: z.string(),
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
  createdAt: z.string(),
})

export const financialTraceProviderReferenceSchema = z.object({
  id: z.string().uuid(),
  provider: z.string(),
  providerReference: z.string(),
  direction: z.string(),
  status: z.string(),
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
  journalEntryId: z.string().uuid().nullable(),
  createdAt: z.string(),
})

export const financialTraceReconciliationItemSchema = z.object({
  id: z.string().uuid(),
  runId: z.string().uuid(),
  providerReference: z.string().nullable(),
  journalEntryId: z.string().uuid().nullable(),
  itemType: z.string(),
  providerAmount: moneyAmountSchema.nullable(),
  ledgerAmount: moneyAmountSchema.nullable(),
  difference: signedMoneyAmountSchema,
  resolution: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
})

export const financialTraceResponse = z.object({
  correlationId: z.string(),
  audit: z.array(financialTraceAuditSchema),
  entries: z.array(financialTraceEntrySchema),
  postings: z.array(financialTracePostingSchema),
  providerReferences: z.array(financialTraceProviderReferenceSchema),
  reconciliationItems: z.array(financialTraceReconciliationItemSchema),
})

export const webhookAcceptedResponse = z.object({
  accepted: z.boolean(),
  posted: z.boolean(),
  reason: z.string().optional(),
})

export const healthResponse = z.object({
  status: z.literal("ok"),
  service: z.literal("hivorr-api"),
  version: z.literal("v1"),
  environment: deploymentEnvironmentSchema,
  releaseSha: z.string().nullable(),
  releaseDigest: z.string().nullable(),
  time: z.string(),
})

export const readinessResponse = z.object({
  status: z.enum(["ready", "not_ready"]),
  service: z.literal("hivorr-api"),
  environment: z.string().optional(),
  releaseSha: z.string().nullable().optional(),
  time: z.string().optional(),
  checks: z.object({
    configuration: z.literal("ok"),
    database: z.enum(["ok", "unavailable"]),
  }),
})

export const serviceListingListResponse = z.array(serviceListingSchema)

export const serviceListingPageResponse = z.object({
  data: z.array(publicServiceListingSchema),
  page: z.object({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export const jobListResponse = z.array(jobSchema)

export const jobDetailResponse = z.union([jobSchema, publicJobSchema])

export const publicJobPageResponse = z.object({
  data: z.array(publicJobSchema),
  page: z.object({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export const applicationListResponse = z.array(applicationSchema)

export const engagementListResponse = z.array(engagementSchema)

export const engagementDetailResponse = engagementDetailSchema

export const milestoneListResponse = z.array(milestoneWorkflowSchema)

export const milestoneWorkflowResponse = milestoneWorkflowSchema

export const deliverableDetailResponse = deliverableDetailSchema

export const engagementReviewsResponse = engagementReviewsSchema

export const reviewDetailResponse = reviewDetailSchema

export const reviewResponsePostedResponse = reviewResponseSchema

export const ratingSummaryResponse = ratingSummarySchema

export const reviewModerationResponse = reviewSchema

export const appointmentResponse = appointmentSchema

export const appointmentListResponse = z.array(appointmentSchema)

export const availabilityWindowResponse = availabilityWindowSchema

export const availabilityWindowListResponse = z.array(availabilityWindowSchema)

export const portfolioItemResponse = portfolioItemSchema

export const portfolioItemListResponse = z.array(portfolioItemSchema)

export const publicPortfolioItemResponse = publicPortfolioItemSchema

export const publicPortfolioItemListResponse = z.array(publicPortfolioItemSchema)

export const portfolioMediaUploadResponse = portfolioMediaUploadSchema

// --- EP-04 Local Market responses -------------------------------------------

export const myStoreResponse = storeSchema.nullable()

export const storeResponse = storeSchema

export const publicStoreResponse = publicStoreSchema

export const publicStorePageResponse = z.object({
  data: z.array(publicStoreSchema),
  page: z.object({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export const productResponse = productSchema

export const productListResponse = z.array(productSchema)

export const productMediaResponse = productMediaSchema

export const productMediaUploadResponse = productMediaUploadSchema

export const publicProductResponse = publicProductSchema

export const publicProductPageResponse = z.object({
  data: z.array(publicProductSchema),
  page: z.object({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export const inventoryResponse = inventorySchema

export const cartResponse = cartSchema

export const cartOrNullResponse = cartSchema.nullable()

export const checkoutSummaryResponse = checkoutSummarySchema

export const orderResponse = orderSchema

export const orderDetailResponse = orderDetailSchema

export const orderPageResponse = z.object({
  data: z.array(orderSchema),
  page: z.object({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export const orderEventListResponse = z.array(orderEventSchema)

export const orderInvoiceResponse = orderInvoiceSchema

export const fulfilmentResponse = fulfilmentSchema

export const sellerOrderDetailResponse = sellerOrderDetailSchema

export const splitSettlementResponse = splitSettlementSchema

export const splitSettlementListResponse = z.array(splitSettlementSchema)

export const splitRefundViewResponse = splitRefundViewSchema

export const splitRefundRequestViewResponse = splitRefundRequestViewSchema

export const splitRefundDecisionViewResponse = splitRefundDecisionViewSchema

export const deliveryFeeConfigurationRecordResponse = deliveryFeeConfigurationRecordSchema

export const sellerCommissionConfigurationRecordResponse = sellerCommissionConfigurationRecordSchema

export const feeConfigurationRegistryResponse = feeConfigurationRegistrySchema

export const sellerEarningsEntryResponse = sellerEarningsEntrySchema

export const sellerEarningsViewResponse = sellerEarningsViewSchema

export const riderEarningsEntryResponse = riderEarningsEntrySchema

export const riderEarningsViewResponse = riderEarningsViewSchema

export const earningsWithdrawalEligibilityResponse = earningsWithdrawalEligibilitySchema

export const earningsListQuerySchema = z
  .strictObject({
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    before: z.string().datetime().optional(),
    beforeId: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .superRefine((value, context) => {
    if ((value.before === undefined) !== (value.beforeId === undefined)) {
      context.addIssue({
        code: "custom",
        path: ["before"],
        message: "before and beforeId must be supplied together.",
      })
    }
    if (value.from !== undefined && value.to !== undefined) {
      const from = Date.parse(value.from)
      const to = Date.parse(value.to)
      if (Number.isFinite(from) && Number.isFinite(to) && to <= from) {
        context.addIssue({
          code: "custom",
          path: ["to"],
          message: "The period end must be later than its start.",
        })
      }
    }
  })

export const splitSettlementReconciliationQuerySchema = z.strictObject({
  activityId: z.enum(SPLIT_SETTLEMENT_ACTIVITIES).optional(),
  activityRef: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const errandResponse = errandRequestSchema

export const errandPageResponse = errandPageSchema

export const errandEventListResponse = z.array(errandEventSchema)

export const errandReviewResponse = errandReviewSchema

export const errandLifecycleResponse = errandLifecycleSchema

export const errandReleaseEligibilityResponse = errandReleaseEligibilitySchema

export const providerProfileResponse = providerProfileSchema

export const myProviderProfileResponse = providerProfileSchema.nullable()

export const requestPoolResponse = requestPoolPageSchema

export const dispatchBroadcastResponse = dispatchBroadcastSchema

export const assignmentResponse = assignmentSchema

export const assignmentListResponse = z.array(assignmentSchema)

export const deliveryResponse = deliverySchema

export const trackingEventListResponse = z.array(trackingEventSchema)

export const trackingStreamResponse = trackingStreamEventSchema

export const trackingStreamContextType = trackingStreamContextTypeSchema

export const trackingStreamQuery = trackingStreamQuerySchema

export const proofOfDeliveryViewResponse = proofOfDeliveryViewSchema

export const deliveryConfirmationCodeResponse = deliveryConfirmationCodeViewSchema

export const messageThreadListResponse = z.array(messageThreadSchema)

export const messageListResponse = z.array(messageSchema)

export const messageReadStateResponse = messageReadStateSchema

export const messageAttachmentListResponse = z.array(messageAttachmentSchema)

export const messageAttachmentUploadResponse = messageAttachmentUploadSchema

export const messageAttachmentReadResponse = messageAttachmentReadSchema

export const messageThreadResponse = messageThreadSchema

export const messageResponse = messageSchema

export const notificationPageResponse = notificationPageSchema

export const notificationResponse = notificationSchema

export const escrowStatementResponse = escrowStatementSchema

export const servicesEarningsViewResponse = servicesEarningsViewSchema

export const servicesEngagementEarningsViewResponse = servicesEngagementEarningsViewSchema

export const servicesWithdrawalEligibilityResponse = servicesWithdrawalEligibilitySchema

export const serviceDisputeResponse = serviceDisputeSchema

export const serviceDisputeListResponse = z.array(serviceDisputeSchema)

export const serviceDisputeEvidenceListResponse = z.array(serviceEvidenceMetadataSchema)

export const serviceDisputeOutcomeDecisionResponse = z.object({
  requestId: z.string().uuid(),
  requestReference: z.string(),
  requestStatus: z.enum(["approved", "rejected"]),
  decision: z.enum(["approve", "reject"]),
  dispute: serviceDisputeSchema,
})

export const commerceDisputeResponse = commerceDisputeSchema

export const commerceDisputeListResponse = z.array(commerceDisputeSchema)

export const commerceDisputeEvidenceListResponse = z.array(commerceDisputeEvidenceMetadataSchema)

export const commerceDisputeEvidenceUploadResponse = commerceDisputeEvidenceUploadSchema

export const commerceDisputeEvidenceReadResponse = commerceDisputeEvidenceReadSchema

export const commerceDisputeOutcomeRequestResponse = commerceDisputeOutcomeRequestViewSchema

export const commerceDisputeOutcomeDecisionResponse = commerceDisputeOutcomeDecisionViewSchema

export const commerceRatingResponse = commerceRatingSchema

export const commerceRatingDetailResponse = commerceRatingDetailSchema

export const commerceRatingResponseCreatedResponse = commerceRatingResponseSchema

export const commerceRatingsViewResponse = commerceRatingsViewSchema

export const marketRatingSummaryResponse = marketRatingSummarySchema

export const errandRatingSummaryResponse = errandRatingSummarySchema

/** EP-04-041 analytics response aliases. */
export {
  merchantSalesSummarySchema as merchantSalesSummaryResponse,
  riderPerformanceSummarySchema as riderPerformanceSummaryResponse,
} from "@hivorr/shared"

// --- EP-03 shared services, messaging and ranking contracts -----------------

export {
  APPOINTMENT_STATUSES,
  APPLICATION_REVIEW_DECISIONS,
  APPLICATION_STATUSES,
  DELIVERABLE_STATUSES,
  ENGAGEMENT_STATUSES,
  JOB_STATUSES,
  MILESTONE_CLIENT_DECISIONS,
  MILESTONE_RELEASE_ELIGIBILITY_REASONS,
  MILESTONE_STATUSES,
  MESSAGE_THREAD_CONTEXTS,
  MESSAGING_E2E_ENCRYPTION_CLAIMED,
  MESSAGING_ENCRYPTION_SCOPE,
  MESSAGE_ATTACHMENT_MAX_BYTES,
  MESSAGE_BODY_MAX_LENGTH,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_DELIVERY_STATUSES,
  NOTIFICATION_EVENT_TYPES,
  PORTFOLIO_ITEM_STATUSES,
  RANKING_KINDS,
  RELEASE_ARRANGEMENTS,
  REVIEW_STATUSES,
  SERVICE_DISPUTE_OUTCOMES,
  SERVICE_LISTING_STATUSES,
  appointmentSchema,
  appointmentStatusSchema,
  applicationReviewDecisionRequest,
  applicationReviewDecisionSchema,
  applicationSchema,
  applicationStatusSchema,
  availabilityWindowSchema,
  cancelAppointmentRequest,
  changeServiceDisputeStatusRequest,
  clientMilestoneDecisionRequest,
  createAppointmentRequest,
  createAvailabilityWindowRequest,
  createApplicationRequest,
  createEngagementMilestoneRequest,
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
  deliverableStatusSchema,
  engagementDetailSchema,
  engagementMilestoneTermSchema,
  engagementReviewsSchema,
  engagementSchema,
  engagementStatusSchema,
  engagementTermsSnapshotSchema,
  escrowMilestoneViewSchema,
  escrowStatementSchema,
  fundEngagementRequest,
  jobSchema,
  jobSearchQuerySchema,
  jobStatusSchema,
  markThreadReadRequest,
  messageAttachmentReadSchema,
  messageAttachmentSchema,
  messageAttachmentUploadSchema,
  messageReadStateSchema,
  messageSchema,
  messageThreadContextSchema,
  messageThreadSchema,
  milestoneClientDecisionSchema,
  milestoneReleaseEligibilityReasonSchema,
  milestoneReleaseEligibilitySchema,
  milestoneSchema,
  milestoneStatusSchema,
  milestoneWorkflowSchema,
  moderateReviewRequest,
  notificationChannelSchema,
  notificationDeliveryAttemptSchema,
  notificationDeliveryStatusSchema,
  notificationEventTypeSchema,
  notificationListQuerySchema,
  notificationPageSchema,
  notificationSchema,
  notificationTemplateSchema,
  openServiceDisputeRequest,
  portfolioItemSchema,
  portfolioItemStatusSchema,
  portfolioMediaContentTypeSchema,
  portfolioMediaUploadRequest,
  portfolioMediaUploadSchema,
  publicJobSchema,
  publicPortfolioItemSchema,
  publicServiceListingDetailSchema,
  publicServiceListingSchema,
  ratingSummarySchema,
  serviceListingSearchQuerySchema,
  servicesCurrencySchema,
  SERVICES_LAUNCH_CURRENCY,
  rankingExclusionReasonSchema,
  rankingInputSchema,
  rankingKindSchema,
  rankingQuerySchema,
  rankingResultSchema,
  rankingEngineInputSchema,
  releaseArrangementSchema,
  releaseMilestoneRequest,
  rescheduleAppointmentRequest,
  resolveServiceDisputeRequest,
  reviewDetailSchema,
  reviewResponseSchema,
  reviewSchema,
  reviewStatusSchema,
  sendMessageRequest,
  serviceDisputeOutcomeSchema,
  serviceDisputeSchema,
  serviceEvidenceMetadataSchema,
  serviceEvidenceUploadRequest,
  serviceFeeConfigurationSchema,
  serviceListingSchema,
  serviceListingStatusSchema,
  servicesEarningsEntrySchema,
  servicesEarningsSummarySchema,
  servicesEarningsViewSchema,
  servicesEngagementEarningsViewSchema,
  servicesWithdrawalEligibilitySchema,
  submitDeliverableRequest,
  threadParticipantSchema,
  updateApplicationRequest,
  updateAvailabilityWindowRequest,
  updateJobRequest,
  updatePortfolioItemRequest,
  updateServiceListingRequest,
  // EP-04 geo, commerce, errand, logistics and split contracts
  COMMERCE_DISPUTE_ACTIVITIES,
  COMMERCE_DISPUTE_OUTCOMES,
  commerceDisputeActivitySchema,
  commerceDisputeOutcomeSchema,
  commerceDisputeSchema,
  openCommerceDisputeRequest,
  commerceDisputeEvidenceUploadRequest,
  commerceDisputeEvidenceMetadataSchema,
  commerceDisputeEvidenceUploadSchema,
  commerceDisputeEvidenceReadSchema,
  changeCommerceDisputeStatusRequest,
  requestCommerceDisputeOutcomeRequest,
  decideCommerceDisputeOutcomeRequest,
  commerceDisputeOutcomeRequestViewSchema,
  commerceDisputeOutcomeDecisionViewSchema,
  listCommerceDisputesQuerySchema,
  COMMERCE_RATING_MIN,
  COMMERCE_RATING_MAX,
  COMMERCE_RATING_WINDOW_DAYS,
  COMMERCE_RATING_RESPONSE_MAX_LENGTH,
  COMMERCE_RATING_MODERATION_REASON_MAX_LENGTH,
  COMMERCE_RATING_OUTBOX_EVENT_TYPES,
  commerceRatingOutboxEventTypeSchema,
  commerceRatingSchema,
  commerceRatingResponseSchema,
  commerceRatingDetailSchema,
  commerceRatingsViewSchema,
  createCommerceRatingRequest,
  createCommerceRatingResponseRequest,
  moderateCommerceRatingRequest,
  commerceRatingAggregateSchema,
  marketRatingSummarySchema,
  errandRatingSummarySchema,
  GEO_PROVIDER_IDS,
  geoProviderIdSchema,
  geoCoordinateSchema,
  postalAddressSchema,
  geocodingQuerySchema,
  geocodingResultSchema,
  geocodingResponseSchema,
  geoDistanceQuerySchema,
  geoDistanceResultSchema,
  geoRadiusInputSchema,
  geoRadiusResultSchema,
  staticMapRequestSchema,
  staticMapResultSchema,
  NGN_CURRENCY,
  ngnCurrencySchema,
  distanceKmSchema,
  weightKgSchema,
  sellerCommissionConfigurationSchema,
  deliveryFeeConfigurationSchema,
  deliveryFeeConfigurationRecordSchema,
  sellerCommissionConfigurationRecordSchema,
  feeConfigurationRegistrySchema,
  createDeliveryFeeConfigurationRequest,
  createSellerCommissionConfigurationRequest,
  splitBreakdownSchema,
  STORE_STATUSES,
  PRODUCT_STATUSES,
  PRODUCT_MEDIA_CONTENT_TYPES,
  PRODUCT_MEDIA_MAX_BYTES,
  CART_STATUSES,
  ORDER_STATUSES,
  FULFILMENT_STATUSES,
  INVENTORY_ADJUSTMENT_REASONS,
  COMMERCE_RATING_ROLES,
  COMMERCE_RATING_CONTEXTS,
  COMMERCE_RATING_STATUSES,
  storeStatusSchema,
  productStatusSchema,
  productMediaContentTypeSchema,
  cartStatusSchema,
  orderStatusSchema,
  fulfilmentStatusSchema,
  inventoryAdjustmentReasonSchema,
  commerceRatingRoleSchema,
  commerceRatingContextSchema,
  commerceRatingStatusSchema,
  storePickupAddressSchema,
  storeSchema,
  publicStoreSchema,
  createStoreRequest,
  updateStoreRequest,
  catalogueStoreQuerySchema,
  catalogueProductQuerySchema,
  productAttributesSchema,
  productTaxonomyBindingSchema,
  productMediaSchema,
  productMediaUploadRequest,
  productMediaUploadSchema,
  addProductMediaRequest,
  productSchema,
  publicProductSchema,
  createProductRequest,
  updateProductRequest,
  inventorySchema,
  adjustInventoryRequest,
  cartItemSchema,
  cartSchema,
  addCartItemRequest,
  updateCartItemRequest,
  checkoutRequest,
  checkoutSummarySchema,
  placeOrderRequest,
  orderItemSchema,
  orderSchema,
  orderDetailSchema,
  orderEventSchema,
  orderListQuerySchema,
  cancelOrderRequest,
  confirmOrderRequest,
  fundOrderRequest,
  orderInvoiceSchema,
  fulfilmentSchema,
  sellerOrderDetailSchema,
  sellerOrderActionRequest,
  splitSettlementSchema,
  splitRefundViewSchema,
  splitRefundRequestViewSchema,
  splitRefundDecisionViewSchema,
  splitRefundSourceSchema,
  splitRefundOutcomeSchema,
  splitRefundSplitStateSchema,
  requestSplitRefundRequest,
  decideSplitRefundRequest,
  SPLIT_REFUND_SOURCES,
  SPLIT_REFUND_OUTCOMES,
  SPLIT_REFUND_SPLIT_STATES,
  SPLIT_SETTLEMENT_ACTIVITIES,
  MARKET_OUTBOX_EVENT_TYPES,
  marketOutboxEventTypeSchema,
  merchantAnalyticsQuerySchema,
  merchantBestSellerSchema,
  merchantOrderStatusCountsSchema,
  merchantSalesSummarySchema,
  ERRAND_STATUSES,
  ERRAND_REFUND_ROUTES,
  ERRAND_OUTBOX_EVENT_TYPES,
  errandStatusSchema,
  errandRefundRouteSchema,
  errandOutboxEventTypeSchema,
  errandRequestSchema,
  errandSummarySchema,
  errandPageSchema,
  errandEventSchema,
  errandReviewSchema,
  createErrandRequest,
  updateErrandDraftRequest,
  submitErrandRequest,
  cancelErrandRequest,
  confirmErrandCompletionRequest,
  fundErrandRequest,
  errandListQuerySchema,
  PROVIDER_TRANSPORT_TYPES,
  PROVIDER_AVAILABILITY_STATES,
  providerTransportTypeSchema,
  providerAvailabilityStateSchema,
  providerProfileSchema,
  upsertProviderProfileRequest,
  updateProviderAvailabilityRequest,
  SHARED_REQUEST_POOL_KINDS,
  sharedRequestPoolKindSchema,
  sharedRequestPoolItemSchema,
  requestPoolQuerySchema,
  requestPoolPageSchema,
  DISPATCH_SPEC_VERSION,
  DISPATCH_EXCLUSION_REASONS,
  dispatchExclusionReasonSchema,
  dispatchCandidateInputSchema,
  dispatchEngineInputSchema,
  dispatchEligibilityDecisionSchema,
  dispatchRankedCandidateSchema,
  dispatchResultSchema,
  ASSIGNMENT_CONTEXT_TYPES,
  ASSIGNMENT_STATUSES,
  assignmentContextTypeSchema,
  assignmentStatusSchema,
  assignmentSchema,
  acceptAssignmentRequest,
  createDispatchRequest,
  dispatchBroadcastSchema,
  assignmentListQuerySchema,
  DELIVERY_STATUSES,
  DELIVERY_LEG_STATUSES,
  DELIVERY_STOP_STATUSES,
  DELIVERY_PROGRESS_ACTIONS,
  TRACKING_EVENT_TYPES,
  deliveryStatusSchema,
  deliveryLegStatusSchema,
  deliveryStopStatusSchema,
  deliveryProgressActionSchema,
  trackingEventTypeSchema,
  deliveryLegSchema,
  deliveryStopSchema,
  deliverySchema,
  progressDeliveryRequest,
  completeDeliveryStopRequest,
  completeDeliveryRequest,
  PROOF_OF_DELIVERY_MAX_BYTES,
  proofOfDeliveryUploadRequest,
  proofOfDeliveryEvidenceSchema,
  proofOfDeliveryViewSchema,
  deliveryConfirmationCodeViewSchema,
  trackingEventSchema,
  trackingEventListQuerySchema,
  riderCompletedDeliverySchema,
  riderPerformanceQuerySchema,
  riderPerformanceSummarySchema,
} from "@hivorr/shared"

const engineeringSeveritySchema = z.enum([
  "critical",
  "high",
  "medium",
  "low",
  "informational",
  "unknown",
])

const engineeringCategorySchema = z.enum([
  "runtime",
  "framework",
  "library",
  "database",
  "storage",
  "infrastructure",
  "security_tool",
  "observability",
  "testing",
  "external_service",
  "unknown",
])

const engineeringDecisionEvidenceSchema = z.object({
  component: z.object({
    id: z.string(),
    key: z.string(),
    name: z.string(),
    category: z.string(),
    criticality: z.string(),
    lifecycleStatus: z.string(),
  }),
  installed: z.object({
    version: z.string(),
    environments: z.array(z.string()),
  }),
  latestRelease: z
    .object({
      version: z.string(),
      channel: z.string(),
      releaseUrl: z.string().nullable(),
      fetchedAt: z.string().nullable(),
    })
    .nullable(),
  advisory: z
    .object({
      id: z.string(),
      severity: z.string(),
      summary: z.string(),
      withdrawnAt: z.string().nullable(),
      fixedVersion: z.string().nullable(),
    })
    .nullable(),
  capturedAt: z.string(),
})

export const engineeringDecisionViewResponse = z.object({
  id: z.string(),
  approvalRequestId: z.string(),
  reference: z.string(),
  actionType: z.enum(["engineering.update_decision", "engineering.risk_acceptance"]),
  componentId: z.string(),
  componentName: z.string(),
  componentKey: z.string(),
  installedVersion: z.string(),
  targetVersion: z.string().nullable(),
  advisoryId: z.string().nullable(),
  advisoryCode: z.string().nullable(),
  status: z.enum(["pending", "approved", "rejected"]),
  rationale: z.string(),
  requesterUserId: z.string(),
  requesterName: z.string().nullable(),
  requesterEmail: z.string().nullable(),
  requestedAt: z.string(),
  decidedAt: z.string().nullable(),
  deciderName: z.string().nullable(),
  decisionReason: z.string().nullable(),
  evidence: engineeringDecisionEvidenceSchema,
})

export const createEngineeringDecisionRequest = z
  .strictObject({
    actionType: z.enum(["engineering.update_decision", "engineering.risk_acceptance"]),
    componentId: z.string().uuid(),
    installedVersion: z.string().min(1).max(200),
    targetVersion: z.string().min(1).max(200).optional(),
    advisoryCode: z.string().min(1).max(200).optional(),
    rationale: z.string().min(5).max(2000),
  })
  .superRefine((value, context) => {
    if (value.actionType === "engineering.update_decision") {
      if (value.targetVersion === undefined) {
        context.addIssue({
          code: "custom",
          path: ["targetVersion"],
          message: "A target version is required for an update decision.",
        })
      }
      if (value.advisoryCode !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["advisoryCode"],
          message: "An advisory cannot be attached to an update decision.",
        })
      }
    } else {
      if (value.advisoryCode === undefined) {
        context.addIssue({
          code: "custom",
          path: ["advisoryCode"],
          message: "An advisory is required for a risk acceptance.",
        })
      }
      if (value.targetVersion !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["targetVersion"],
          message: "A target version is not allowed for a risk acceptance.",
        })
      }
    }
  })

export const decideEngineeringDecisionRequest = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().min(5).max(2000),
})

export const engineeringReleaseEvidenceViewResponse = z.object({
  id: z.string(),
  repository: z.string(),
  releaseSha: z.string(),
  environment: z.enum(["staging", "production", "release"]),
  evidenceType: z.enum([
    "staging_verification",
    "release_candidate",
    "founder_approval",
    "production_deployment",
  ]),
  sourceId: z.string(),
  fingerprint: z.string(),
  status: z.string(),
  title: z.string(),
  summary: z.string(),
  url: z.string().nullable(),
  occurredAt: z.string(),
  capturedAt: z.string(),
  payload: z.record(z.string(), z.unknown()),
})

/**
 * Read-only Engineering Update Management snapshot for Phases 1-4:
 * inventory/advisory/source health, governance decisions and bounded read-only
 * GitHub release evidence. Decisions and release evidence are informational;
 * GitHub remains deployment authority and no install/deploy action is exposed.
 */
export const engineeringOverviewResponse = z.object({
  generatedAt: z.string(),
  advisoryTotal: z.number().int().nonnegative(),
  summary: z.object({
    totalComponents: z.number().int().nonnegative(),
    installedComponents: z.number().int().nonnegative(),
    componentsWithUpdates: z.number().int().nonnegative(),
    componentsWithUnknownUpdateState: z.number().int().nonnegative(),
    componentsWithAdvisories: z.number().int().nonnegative(),
    criticalOrHighAdvisories: z.number().int().nonnegative(),
    unhealthySources: z.number().int().nonnegative(),
  }),
  components: z.array(
    z.object({
      componentId: z.string(),
      componentKey: z.string(),
      name: z.string(),
      category: engineeringCategorySchema,
      ownerName: z.string(),
      criticality: z.enum(["unknown", "low", "medium", "high", "critical"]),
      exposure: z.enum(["unknown", "internal", "internet_facing"]),
      lifecycleStatus: z.enum([
        "unknown",
        "supported",
        "approaching_eol",
        "end_of_life",
        "unsupported",
      ]),
      environment: z.string().nullable(),
      ecosystem: z.string().nullable(),
      installedVersion: z.string().nullable(),
      latestVersion: z.string().nullable(),
      updateAvailable: z.boolean().nullable(),
      releaseUrl: z.string().nullable(),
      notesUrl: z.string().nullable(),
      advisoryCount: z.number().int().nonnegative(),
      lastSeenAt: z.string().nullable(),
      latestFetchedAt: z.string().nullable(),
    }),
  ),
  advisories: z.array(
    z.object({
      id: z.string(),
      componentName: z.string(),
      environment: z.string().nullable(),
      installedVersion: z.string(),
      advisoryId: z.string(),
      summary: z.string(),
      severity: engineeringSeveritySchema,
      matchStatus: z.enum(["affected", "withdrawn", "unknown"]),
      affectedRange: z.string().nullable(),
      fixedVersion: z.string().nullable(),
      withdrawnAt: z.string().nullable(),
      references: z.array(z.string()),
      fetchedAt: z.string(),
      lastSeenAt: z.string(),
    }),
  ),
  decisions: z.array(engineeringDecisionViewResponse).optional(),
  releaseEvidence: z.array(engineeringReleaseEvidenceViewResponse).max(200).optional(),
  sources: z.array(
    z.object({
      source: z.string(),
      status: z.enum(["never_synced", "healthy", "degraded", "failed"]),
      lastAttemptAt: z.string().nullable(),
      lastSuccessAt: z.string().nullable(),
      lastErrorCode: z.string().nullable(),
      consecutiveFailures: z.number().int().nonnegative(),
    }),
  ),
  recentRuns: z.array(
    z.object({
      id: z.string(),
      source: z.string(),
      status: z.enum(["running", "succeeded", "failed"]),
      startedAt: z.string(),
      finishedAt: z.string().nullable(),
      recordsObserved: z.number().int().nonnegative(),
      errorCode: z.string().nullable(),
    }),
  ),
  leases: z.array(
    z.object({
      jobKey: z.string(),
      nextRunAt: z.string(),
      leaseOwner: z.string().nullable(),
      leaseUntil: z.string().nullable(),
      lastRunAt: z.string().nullable(),
      lastStatus: z.enum(["succeeded", "failed"]).nullable(),
      lastErrorCode: z.string().nullable(),
    }),
  ),
})

// --- HSI Phase 2 security telemetry and evidence contracts -----------------

const securityEventSourceSchema = z.enum([
  "api",
  "worker",
  "security_service",
  "admin_audit",
  "identity_auth",
])

const securityEventCategorySchema = z.enum([
  "authentication",
  "authorization",
  "api_abuse",
  "malware",
  "data_access",
  "configuration",
  "infrastructure",
  "other",
])

const securitySeveritySchema = z.enum([
  "critical",
  "high",
  "medium",
  "low",
  "informational",
  "unknown",
])

const securityClassificationSchema = z.enum(["internal", "sensitive", "restricted"])

const securityRetentionClassSchema = z.enum(["unset", "standard", "extended"])

const securityEvidenceStatusSchema = z.enum(["quarantined", "active", "superseded", "released"])

const securityScanStateSchema = z.enum(["PENDING", "CLEAN", "INFECTED", "FAILED"])

const securityListLimitSchema = z.string().regex(/^\d+$/)

export const securityEventListQuerySchema = z.strictObject({
  limit: securityListLimitSchema.optional(),
  cursor: z.string().min(3).max(200).optional(),
  source: securityEventSourceSchema.optional(),
  category: securityEventCategorySchema.optional(),
  severity: securitySeveritySchema.optional(),
  correlationId: z.string().min(1).max(120).optional(),
})

export const securityEvidenceListQuerySchema = z.strictObject({
  limit: securityListLimitSchema.optional(),
  cursor: z.string().min(3).max(200).optional(),
  status: securityEvidenceStatusSchema.optional(),
})

export const securityEventViewResponse = z.object({
  id: z.string(),
  eventSource: securityEventSourceSchema,
  eventType: z.string(),
  category: securityEventCategorySchema,
  severity: securitySeveritySchema,
  classification: securityClassificationSchema,
  requestMethod: z
    .enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "OTHER"])
    .nullable(),
  requestResource: z.string().nullable(),
  authResult: z
    .enum(["authenticated", "unauthenticated", "denied", "failed", "not_applicable"])
    .nullable(),
  ruleSource: z.string().nullable(),
  defensiveAction: z.enum([
    "none",
    "observed",
    "rejected",
    "rate_limited",
    "blocked",
    "quarantined",
  ]),
  defensiveResult: z.enum(["not_applicable", "success", "failure", "unknown"]).nullable(),
  networkIdentifierHash: z.string().nullable(),
  countryCode: z.string().nullable(),
  actorUserId: z.string().nullable(),
  correlationId: z.string().nullable(),
  evidenceRef: z.string().nullable(),
  occurredAt: z.string(),
  capturedAt: z.string(),
  metadata: z.record(z.string(), z.unknown()),
})

export const securityEventListResponse = z.object({
  generatedAt: z.string(),
  limit: z.number().int().min(1).max(100),
  nextCursor: z.string().nullable(),
  events: z.array(securityEventViewResponse).max(100),
})

export const securityEvidenceViewResponse = z.object({
  id: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive(),
  sha256: z.string(),
  classification: securityClassificationSchema,
  retentionClass: securityRetentionClassSchema,
  legalHold: z.boolean(),
  status: securityEvidenceStatusSchema,
  scanState: securityScanStateSchema,
  scanDetail: z.string().nullable(),
  scanAttempts: z.number().int().nonnegative(),
  scannedAt: z.string().nullable(),
  supersedesId: z.string().nullable(),
  sourceEventId: z.string().nullable(),
  sourceCaseId: z.string().nullable(),
  registeredBy: z.string().nullable(),
  registeredByService: z.string().nullable(),
  registeredAt: z.string(),
  integrityDigestVersion: z.number().int().positive(),
})

export const securityEvidenceListResponse = z.object({
  generatedAt: z.string(),
  limit: z.number().int().min(1).max(100),
  nextCursor: z.string().nullable(),
  evidence: z.array(securityEvidenceViewResponse).max(100),
})

export const registerSecurityEvidenceRequest = z.strictObject({
  storageKey: z.string().min(3).max(500),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive().max(104857600),
  sha256: z.string().regex(/^[0-9a-fA-F]{64}$/),
  classification: securityClassificationSchema,
  retentionClass: securityRetentionClassSchema.optional(),
  legalHold: z.boolean().optional(),
  sourceEventId: z.string().uuid().nullable().optional(),
  sourceCaseId: z.string().uuid().nullable().optional(),
  reason: z.string().min(5).max(2000),
})

export const supersedeSecurityEvidenceRequest = z.strictObject({
  replacementId: z.string().uuid(),
  reason: z.string().min(5).max(2000),
})

export const securityEvidenceUploadRequest = z.strictObject({
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive().max(104857600),
  sha256: z.string().regex(/^[0-9a-fA-F]{64}$/),
  classification: securityClassificationSchema,
  retentionClass: securityRetentionClassSchema.optional(),
  legalHold: z.boolean().optional(),
  sourceEventId: z.string().uuid().nullable().optional(),
  sourceCaseId: z.string().uuid().nullable().optional(),
  reason: z.string().min(5).max(2000),
})

export const securityEvidenceUploadResponse = z.object({
  evidenceId: z.string(),
  uploadUrl: z.string(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string(),
  scanState: securityScanStateSchema,
})

const defensiveRuleActionSchema = z.enum([
  "observed",
  "rejected",
  "rate_limited",
  "blocked",
  "quarantined",
])

const defensiveResultSchema = z.enum(["not_applicable", "success", "failure", "unknown"])

export const securityDefensiveRuleViewResponse = z.object({
  ruleKey: z.string(),
  name: z.string(),
  description: z.string(),
  category: securityEventCategorySchema,
  eventType: z.string().nullable(),
  minSeverity: securitySeveritySchema,
  action: defensiveRuleActionSchema,
  requiresApproval: z.boolean(),
  priority: z.number().int().min(1).max(1000),
  conditions: z.record(z.string(), z.unknown()),
})

export const securityDefenseRuleListResponse = z.object({
  generatedAt: z.string(),
  rules: z.array(securityDefensiveRuleViewResponse).max(100),
})

export const securityDefenseActionListQuerySchema = z.strictObject({
  limit: securityListLimitSchema.optional(),
  cursor: z.string().min(3).max(200).optional(),
  ruleKey: z
    .string()
    .regex(/^[a-z][a-z0-9_.-]{2,99}$/)
    .optional(),
})

export const securityDefensiveActionViewResponse = z.object({
  id: z.string(),
  ruleKey: z.string(),
  eventId: z.string(),
  action: defensiveRuleActionSchema,
  result: defensiveResultSchema,
  targetKind: z.enum(["network_identifier", "actor_user", "resource", "system"]),
  targetHash: z.string().nullable(),
  reason: z.string(),
  correlationId: z.string().nullable(),
  recordedByService: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  occurredAt: z.string(),
})

export const securityDefenseActionListResponse = z.object({
  generatedAt: z.string(),
  limit: z.number().int().min(1).max(100),
  nextCursor: z.string().nullable(),
  actions: z.array(securityDefensiveActionViewResponse).max(100),
})

// --- HSI Phase 4 ỌGBỌ́N investigation foundation contracts ----------------

const investigationAgentIdentitySchema = z.literal("ogbon")
const investigationRunStatusSchema = z.enum(["registered", "report_submitted"])
const investigationProviderStateSchema = z.enum(["not_configured", "configured"])

export { ogbonInvestigationReportSchema }

export const ogbonToolPolicySchema = z.object({
  toolKey: z.string(),
  description: z.string(),
  accessMode: z.literal("read_only"),
})

export const registerInvestigationRequest = z.strictObject({
  eventIds: z.array(z.string().uuid()).min(1).max(20),
  evidenceIds: z.array(z.string().uuid()).min(1).max(100),
  caseId: z.string().uuid().nullable().optional(),
  reason: z.string().min(5).max(2000),
})

export const investigationListQuerySchema = z.strictObject({
  limit: securityListLimitSchema.optional(),
  cursor: z.string().min(3).max(200).optional(),
  status: investigationRunStatusSchema.optional(),
})

export const submitInvestigationReportRequest = z.strictObject({
  report: ogbonInvestigationReportSchema,
})

export const investigationRunViewResponse = z.object({
  id: z.string(),
  agentIdentity: investigationAgentIdentitySchema,
  status: investigationRunStatusSchema,
  providerState: investigationProviderStateSchema,
  eventIds: z.array(z.string()).max(20),
  evidenceIds: z.array(z.string()).max(100),
  sourceCaseId: z.string().nullable(),
  reason: z.string(),
  registeredBy: z.string(),
  registeredAt: z.string(),
  statusUpdatedAt: z.string(),
  latestReportVersion: z.number().int().positive().nullable(),
  toolPolicy: z.array(ogbonToolPolicySchema).max(20),
})

export const investigationRunListResponse = z.object({
  generatedAt: z.string(),
  limit: z.number().int().min(1).max(100),
  nextCursor: z.string().nullable(),
  investigations: z.array(investigationRunViewResponse).max(100),
})

export const investigationReportViewResponse = z.object({
  id: z.string(),
  runId: z.string(),
  version: z.number().int().min(1).max(100),
  report: ogbonInvestigationReportSchema,
  evidenceRefs: z.array(z.string()).max(100),
  reportDigest: z.string(),
  validationStatus: z.literal("validated"),
  supersedesId: z.string().nullable(),
  submittedBy: z.string(),
  submittedAt: z.string(),
})

export const investigationReportListResponse = z.object({
  generatedAt: z.string(),
  investigationId: z.string(),
  reports: z.array(investigationReportViewResponse).max(100),
})

// --- HSI Phase 5 ÒYE independent review foundation contracts ---------------

export { oyeReviewSchema }

const oyeReviewDecisionSchema = z.enum(["ACCEPTED", "NEEDS REVISION", "REJECTED"])

export const submitOyeReviewRequest = z.strictObject({
  reportId: z.string().uuid(),
  review: oyeReviewSchema,
})

export const investigationReviewViewResponse = z.object({
  id: z.string(),
  runId: z.string(),
  reportId: z.string(),
  reviewRound: z.number().int().min(1).max(3),
  reviewerIdentity: z.literal("oye"),
  decision: oyeReviewDecisionSchema,
  review: oyeReviewSchema,
  evidenceRefs: z.array(z.string()).max(100),
  reviewDigest: z.string(),
  escalationRequired: z.boolean(),
  validationStatus: z.literal("validated"),
  submittedBy: z.string(),
  submittedAt: z.string(),
})

export const investigationReviewListResponse = z.object({
  generatedAt: z.string(),
  investigationId: z.string(),
  reviews: z.array(investigationReviewViewResponse).max(100),
})

// --- HSI Phase 6 deterministic workflow and incident lifecycle contracts ----

export const createSecurityIncidentRequest = createSecurityIncidentSchema
export const transitionSecurityIncidentRequest = transitionSecurityIncidentSchema

export const securityIncidentListQuerySchema = z.strictObject({
  limit: securityListLimitSchema.optional(),
  cursor: z.string().min(3).max(200).optional(),
  state: securityIncidentStateSchema.optional(),
})

export const securityIncidentViewResponse = z.object({
  id: z.string(),
  incidentRef: z.string(),
  state: securityIncidentStateSchema,
  classificationCandidate: securityIncidentClassificationSchema,
  severityCandidate: securityIncidentSeveritySchema,
  classificationValidated: securityIncidentClassificationSchema.nullable(),
  severityValidated: securityIncidentSeveritySchema.nullable(),
  eventIds: z.array(z.string()).max(20),
  evidenceIds: z.array(z.string()).max(100),
  caseId: z.string().nullable(),
  runId: z.string().nullable(),
  reason: z.string(),
  cycle: z.number().int().min(1).max(100),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedBy: z.string(),
  updatedAt: z.string(),
})

export const securityIncidentListResponse = z.object({
  generatedAt: z.string(),
  limit: z.number().int().min(1).max(100),
  nextCursor: z.string().nullable(),
  incidents: z.array(securityIncidentViewResponse).max(100),
})

export const workflowTransitionViewResponse = z.object({
  id: z.string(),
  incidentId: z.string(),
  runId: z.string().nullable(),
  evidenceIds: z.array(z.string()).max(100),
  fromState: securityIncidentStateSchema.nullable(),
  toState: securityIncidentStateSchema,
  actorType: z.enum(["user", "system"]),
  actorUserId: z.string().nullable(),
  reason: z.string(),
  reportId: z.string().nullable(),
  reviewId: z.string().nullable(),
  verificationReference: z.string().nullable(),
  validationResult: z.literal("accepted"),
  correlationId: z.string().nullable(),
  createdAt: z.string(),
})

export const securityIncidentTransitionListQuerySchema = z.strictObject({
  limit: securityListLimitSchema.optional(),
  cursor: z.string().min(3).max(200).optional(),
})

export const securityIncidentTransitionListResponse = z.object({
  generatedAt: z.string(),
  limit: z.number().int().min(1).max(100),
  nextCursor: z.string().nullable(),
  incidentId: z.string(),
  transitions: z.array(workflowTransitionViewResponse).max(100),
})

// --- HSI Phase 7 GitHub remediation issue integration contracts ------------

export const remediationIssueRequestViewResponse = z.object({
  id: z.string(),
  incidentId: z.string(),
  reportId: z.string(),
  reviewId: z.string(),
  dedupeKey: z.string(),
  githubMarker: z.string(),
  title: z.string(),
  body: z.string(),
  payloadDigest: z.string(),
  status: z.enum(["pending", "claimed", "created", "linked_existing", "failed"]),
  githubIssueNumber: z.number().int().positive().nullable(),
  githubIssueUrl: z.string().nullable(),
  attempts: z.number().int().min(0).max(20),
  lastErrorCode: z.string().nullable(),
  nextAttemptAt: z.string(),
  claimedBy: z.string().nullable(),
  claimedUntil: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const remediationIssueAttemptViewResponse = z.object({
  id: z.string(),
  requestId: z.string(),
  attempt: z.number().int().min(1).max(20),
  outcome: z.enum(["created", "linked_existing", "failed"]),
  githubIssueNumber: z.number().int().positive().nullable(),
  githubIssueUrl: z.string().nullable(),
  errorCode: z.string().nullable(),
  actorKind: z.enum(["user", "worker"]),
  workerId: z.string().nullable(),
  recordedAt: z.string(),
})

export const remediationIssueRequestListResponse = z.object({
  generatedAt: z.string(),
  incidentId: z.string(),
  requests: z.array(remediationIssueRequestViewResponse).max(100),
})

export const remediationIssueRequestDetailResponse = z.object({
  request: remediationIssueRequestViewResponse,
  attempts: z.array(remediationIssueAttemptViewResponse).max(50),
})
