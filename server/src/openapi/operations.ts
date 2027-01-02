import type { PortalId } from "@hivorr/shared"
import type { z } from "zod"

import {
  accountActionResponse,
  accountNoteListResponse,
  accountNoteViewResponse,
  accountReasonRequest,
  accountTimelineListResponse,
  activityListResponse,
  moduleHubListResponse,
  approvalRequestListResponse,
  approvalRequestViewResponse,
  addPartnerRepresentativeRequest,
  createPartnerRequest,
  partnerOrganisationListResponse,
  partnerOrganisationResponse,
  partnerRepresentativeListResponse,
  partnerRepresentativeResponse,
  partnerStatusRequest,
  ownPartnerOrganisationListResponse,
  assignCaseRequest,
  caseEventListResponse,
  caseEventViewResponse,
  caseListResponse,
  caseNoteRequest,
  caseStatusRequest,
  caseViewResponse,
  createCaseRequest,
  addEvidenceRequest,
  evidenceAccessRequest,
  evidenceAccessResponse,
  evidenceListResponse,
  evidenceViewResponse,
  supersedeEvidenceRequest,
  verificationDecisionRequest,
  verificationOverrideRequest,
  verificationReviewDetailResponse,
  verificationReviewListResponse,
  verificationReviewResponse,
  taxonomyRegistryResponse,
  taxonomyNodeView,
  taxonomyAttributeView,
  createTaxonomyNodeRequest,
  updateTaxonomyNodeRequest,
  createTaxonomyAttributeRequest,
  updateTaxonomyAttributeRequest,
  activityViewSchema,
  accessDenialListResponse,
  accessDenialViewResponse,
  assignRoleRequest,
  createAccessDenialRequest,
  auditEntryListResponse,
  codeRequest,
  createGrantRequest,
  controlAuthorityResponse,
  createApprovalRequest,
  decideApprovalRequest,
  caseDecisionRequest,
  departmentListResponse,
  emailVerificationCompleteRequest,
  grantListResponse,
  grantViewResponse,
  healthResponse,
  mfaChallengeResponse,
  mfaEnrollmentResponse,
  mfaVerifyRequest,
  ownGrantsResponse,
  passwordResetCompleteRequest,
  passwordResetRequest,
  setGrantDepartmentRequest,
  readinessResponse,
  recoveryCodesResponse,
  registerRequest,
  registrationResponse,
  revokedSessionsResponse,
  sessionListResponse,
  sessionResponse,
  currentSessionResponse,
  acceptStaffInviteRequest,
  addAccountNoteRequest,
  acceptStaffInviteResponse,
  attachStaffProfileRequest,
  attachStaffProfileResponse,
  createStaffInviteRequest,
  createStaffInviteResponse,
  setStaffDepartmentRequest,
  setStaffDepartmentResponse,
  signInRequest,
  assignableStaffListResponse,
  roleAssignmentListResponse,
  roleAssignmentViewResponse,
  roleListResponse,
  roleReasonRequest,
  roleScopeTargetListResponse,
  staffListResponse,
  staffInviteDetailsResponse,
  staffReasonRequest,
  staffStatusResponse,
  totpConfirmRequest,
  userListResponse,
  assignKycTierRequest,
  kycTierResponse,
  paymentProviderSettingRequest,
  paymentProviderSettingResponse,
  webhookAcceptedResponse,
  collectionAccountResponse,
  collectionAccountOrNullResponse,
  bindPayoutAccountRequest,
  disablePayoutAccountRequest,
  payoutAccountListResponse,
  payoutAccountViewResponse,
  walletBalanceListResponse,
  walletStatementListResponse,
  laneStatusResponse,
  evidenceUploadRequest,
  evidenceUploadResponse,
  evidenceReadResponse,
  startVerificationRequest,
  payoutRequestListResponse,
  payoutRequestViewResponse,
  withdrawRequest,
  reconciliationReportResponse,
  reconciliationRunListResponse,
  splitSettlementListResponse,
  splitSettlementResponse,
  splitRefundRequestViewResponse,
  splitRefundDecisionViewResponse,
  requestSplitRefundRequest,
  decideSplitRefundRequest,
  commerceDisputeResponse,
  commerceDisputeListResponse,
  commerceDisputeEvidenceUploadResponse,
  commerceDisputeEvidenceListResponse,
  commerceDisputeEvidenceReadResponse,
  commerceDisputeOutcomeRequestResponse,
  commerceDisputeOutcomeDecisionResponse,
  openCommerceDisputeRequest,
  commerceDisputeEvidenceUploadRequest,
  changeCommerceDisputeStatusRequest,
  requestCommerceDisputeOutcomeRequest,
  decideCommerceDisputeOutcomeRequest,
  commerceRatingResponse,
  commerceRatingDetailResponse,
  commerceRatingResponseCreatedResponse,
  commerceRatingsViewResponse,
  marketRatingSummaryResponse,
  errandRatingSummaryResponse,
  createCommerceRatingRequest,
  createCommerceRatingResponseRequest,
  moderateCommerceRatingRequest,
  deliveryFeeConfigurationRecordResponse,
  sellerCommissionConfigurationRecordResponse,
  feeConfigurationRegistryResponse,
  createDeliveryFeeConfigurationRequest,
  createSellerCommissionConfigurationRequest,
  sellerEarningsEntryResponse,
  sellerEarningsViewResponse,
  riderEarningsEntryResponse,
  riderEarningsViewResponse,
  earningsWithdrawalEligibilityResponse,
  financialTraceResponse,
  merchantSalesSummaryResponse,
  riderPerformanceSummaryResponse,
  createServiceListingRequest,
  publicServiceListingDetailSchema,
  serviceListingListResponse,
  serviceListingPageResponse,
  serviceListingSchema,
  updateServiceListingRequest,
  applicationListResponse,
  applicationReviewDecisionRequest,
  applicationSchema,
  appointmentListResponse,
  appointmentResponse,
  availabilityWindowListResponse,
  availabilityWindowResponse,
  cancelAppointmentRequest,
  clientMilestoneDecisionRequest,
  createApplicationRequest,
  createAppointmentRequest,
  createAvailabilityWindowRequest,
  createEngagementRequest,
  createJobRequest,
  createMessageAttachmentRequest,
  createMessageThreadRequest,
  createPortfolioItemRequest,
  createReviewRequest,
  createReviewResponseRequest,
  changeServiceDisputeStatusRequest,
  decideServiceDisputeOutcomeRequest,
  deliverableDetailResponse,
  engagementDetailResponse,
  engagementListResponse,
  engagementReviewsResponse,
  engagementSchema,
  escrowStatementResponse,
  fundEngagementRequest,
  jobDetailResponse,
  jobListResponse,
  jobSchema,
  milestoneListResponse,
  milestoneWorkflowResponse,
  moderateReviewRequest,
  markThreadReadRequest,
  messageAttachmentListResponse,
  messageAttachmentReadResponse,
  messageAttachmentUploadResponse,
  messageListResponse,
  messageReadStateResponse,
  messageResponse,
  messageThreadListResponse,
  messageThreadResponse,
  notificationPageResponse,
  notificationResponse,
  openServiceDisputeRequest,
  portfolioItemListResponse,
  portfolioItemResponse,
  portfolioMediaUploadRequest,
  portfolioMediaUploadResponse,
  publicJobPageResponse,
  publicPortfolioItemListResponse,
  publicPortfolioItemResponse,
  ratingSummaryResponse,
  releaseMilestoneRequest,
  rescheduleAppointmentRequest,
  resolveServiceDisputeRequest,
  reviewDetailResponse,
  reviewModerationResponse,
  reviewResponsePostedResponse,
  sendMessageRequest,
  serviceDisputeEvidenceListResponse,
  serviceDisputeListResponse,
  serviceDisputeOutcomeDecisionResponse,
  serviceDisputeResponse,
  serviceEvidenceUploadRequest,
  servicesEarningsViewResponse,
  servicesEngagementEarningsViewResponse,
  servicesWithdrawalEligibilityResponse,
  submitDeliverableRequest,
  updateApplicationRequest,
  updateAvailabilityWindowRequest,
  updateJobRequest,
  updatePortfolioItemRequest,
  updateProviderAvailabilityRequest,
  upsertProviderProfileRequest,
  addCartItemRequest,
  addProductMediaRequest,
  adjustInventoryRequest,
  cancelErrandRequest,
  confirmErrandCompletionRequest,
  createErrandRequest,
  fundErrandRequest,
  errandEventListResponse,
  errandLifecycleResponse,
  errandPageResponse,
  errandResponse,
  errandReviewResponse,
  submitErrandRequest,
  updateErrandDraftRequest,
  cancelOrderRequest,
  confirmOrderRequest,
  fundOrderRequest,
  cartOrNullResponse,
  cartResponse,
  checkoutRequest,
  checkoutSummaryResponse,
  createProductRequest,
  createStoreRequest,
  inventoryResponse,
  myProviderProfileResponse,
  myStoreResponse,
  orderDetailResponse,
  orderEventListResponse,
  orderInvoiceResponse,
  orderPageResponse,
  placeOrderRequest,
  sellerOrderActionRequest,
  sellerOrderDetailResponse,
  productListResponse,
  providerProfileResponse,
  requestPoolResponse,
  dispatchBroadcastResponse,
  assignmentResponse,
  assignmentListResponse,
  createDispatchRequest,
  acceptAssignmentRequest,
  deliveryResponse,
  trackingEventListResponse,
  trackingStreamResponse,
  proofOfDeliveryViewResponse,
  deliveryConfirmationCodeResponse,
  progressDeliveryRequest,
  completeDeliveryStopRequest,
  completeDeliveryRequest,
  proofOfDeliveryUploadRequest,
  productMediaResponse,
  productMediaUploadRequest,
  productMediaUploadResponse,
  productResponse,
  publicProductPageResponse,
  publicProductResponse,
  publicStorePageResponse,
  publicStoreResponse,
  storeResponse,
  updateCartItemRequest,
  updateProductRequest,
  updateStoreRequest,
  engineeringOverviewResponse,
  engineeringDecisionViewResponse,
  createEngineeringDecisionRequest,
  decideEngineeringDecisionRequest,
  securityEventListResponse,
  securityEvidenceListResponse,
  securityEvidenceViewResponse,
  securityDefenseRuleListResponse,
  securityDefenseActionListResponse,
  registerInvestigationRequest,
  submitInvestigationReportRequest,
  investigationRunViewResponse,
  investigationRunListResponse,
  investigationReportViewResponse,
  investigationReportListResponse,
  submitOyeReviewRequest,
  investigationReviewViewResponse,
  investigationReviewListResponse,
  createSecurityIncidentRequest,
  transitionSecurityIncidentRequest,
  securityIncidentViewResponse,
  securityIncidentListResponse,
  securityIncidentTransitionListResponse,
  remediationIssueRequestViewResponse,
  remediationIssueRequestListResponse,
  remediationIssueRequestDetailResponse,
  registerSecurityEvidenceRequest,
  securityEvidenceUploadRequest,
  securityEvidenceUploadResponse,
  supersedeSecurityEvidenceRequest,
} from "../contracts/schemas"

export type ApiAudience = PortalId | "public"
export type ApiMethod = "get" | "post" | "patch" | "delete"

export interface ApiSuccessResponse {
  readonly status: number
  readonly description: string
  readonly schema?: z.ZodType
  readonly contentType?: "application/json" | "text/event-stream"
}

export interface ApiOperation {
  readonly id: string
  readonly method: ApiMethod
  readonly path: string
  readonly summary: string
  readonly tag:
    | "health"
    | "auth"
    | "grants"
    | "activities"
    | "hub"
    | "audit"
    | "users"
    | "staff"
    | "roles"
    | "partners"
    | "cases"
    | "taxonomy"
    | "wallet"
    | "verification"
    | "payments"
    | "finance"
    | "services"
    | "market"
    | "errands"
    | "logistics"
    | "messaging"
    | "notifications"
    | "disputes"
    | "ratings"
    | "security"
  readonly audience: readonly ApiAudience[]
  readonly request?: {
    readonly schema: z.ZodType
    readonly description: string
    /** Defaults to true; an optional body must never be a breaking addition. */
    readonly required?: boolean
  }
  readonly success: readonly ApiSuccessResponse[]
  /** Non-2xx statuses the client should treat as a normal response. */
  readonly expected?: readonly number[]
  readonly pathParams?: readonly string[]
  /** Required query parameters, declared in the published contract. */
  readonly queryParams?: readonly string[]
  /**
   * Required request headers, declared in the published contract and sent by
   * the generated client. `Idempotency-Key` is the only one today; the server
   * already refuses these requests without it, so the contract was incomplete
   * until it was declared.
   */
  readonly requiredHeaders?: readonly string[]
  /** Optional request headers, declared in the published contract. */
  readonly optionalHeaders?: readonly string[]
  /**
   * Optional query parameters, declared in the published contract. The client
   * sends one only when the caller provides a value; the server treats a
   * missing one as unfiltered or defaulted, never as an error.
   */
  readonly optionalQueryParams?: readonly string[]
}

const ALL_PORTALS: readonly ApiAudience[] = ["app", "control", "staff", "partner"]

/**
 * Every implemented API endpoint. `tests/openapi-route-coverage.test.ts`
 * compares this list with the Nest controller metadata, so an endpoint cannot
 * exist without a contract or a contract without an endpoint.
 */
export const API_OPERATIONS: readonly ApiOperation[] = [
  {
    id: "health",
    method: "get",
    path: "/v1/health",
    summary: "Liveness probe",
    tag: "health",
    audience: ["public"],
    success: [
      {
        status: 200,
        description: "The API process is alive",
        schema: healthResponse,
      },
    ],
  },
  {
    id: "healthLive",
    method: "get",
    path: "/v1/health/live",
    summary: "Liveness probe alias",
    tag: "health",
    audience: ["public"],
    success: [
      {
        status: 200,
        description: "The API process is alive",
        schema: healthResponse,
      },
    ],
  },
  {
    id: "healthReady",
    method: "get",
    path: "/v1/health/ready",
    summary: "Readiness probe",
    tag: "health",
    audience: ["public"],
    success: [
      {
        status: 200,
        description: "The pool answers and the database carries an applied migration history",
        schema: readinessResponse,
      },
      {
        status: 503,
        description:
          "Not ready: the database is unreachable, the check timed out, or no migration has ever been applied",
        schema: readinessResponse,
      },
    ],
    expected: [503],
  },
  {
    id: "register",
    method: "post",
    path: "/v1/auth/register",
    summary: "Register an account and its owner membership",
    tag: "auth",
    audience: ALL_PORTALS,
    request: { schema: registerRequest, description: "Account details" },
    success: [
      {
        status: 201,
        description: "The account was created",
        schema: registrationResponse,
      },
    ],
  },
  {
    id: "requestPasswordReset",
    method: "post",
    path: "/v1/auth/password-reset/request",
    summary: "Request a password reset token",
    tag: "auth",
    audience: ALL_PORTALS,
    request: {
      schema: passwordResetRequest,
      description: "The account email",
    },
    success: [
      {
        status: 202,
        description: "Accepted; a message is sent only when the account exists",
      },
    ],
  },
  {
    id: "completePasswordReset",
    method: "post",
    path: "/v1/auth/password-reset/complete",
    summary: "Complete a password reset and revoke every session",
    tag: "auth",
    audience: ALL_PORTALS,
    request: {
      schema: passwordResetCompleteRequest,
      description: "The single-use token and the new password",
    },
    success: [
      {
        status: 204,
        description: "The password changed and sessions were revoked",
      },
    ],
  },
  {
    id: "requestEmailVerification",
    method: "post",
    path: "/v1/auth/email-verification/request",
    summary: "Issue an email verification token for the current user",
    tag: "auth",
    audience: ALL_PORTALS,
    success: [
      {
        status: 202,
        description: "The token was issued and captured for delivery",
      },
    ],
  },
  {
    id: "completeEmailVerification",
    method: "post",
    path: "/v1/auth/email-verification/complete",
    summary: "Verify the email with a single-use token",
    tag: "auth",
    audience: ALL_PORTALS,
    request: {
      schema: emailVerificationCompleteRequest,
      description: "The single-use verification token",
    },
    success: [{ status: 204, description: "The email address is verified" }],
  },
  {
    id: "signIn",
    method: "post",
    path: "/v1/auth/sign-in",
    summary: "Sign in; returns a session or an MFA challenge",
    tag: "auth",
    audience: ALL_PORTALS,
    request: { schema: signInRequest, description: "Credentials" },
    success: [
      {
        status: 200,
        description: "A session was issued in host-only cookies",
        schema: sessionResponse,
      },
      {
        status: 202,
        description: "A second factor is required",
        schema: mfaChallengeResponse,
      },
    ],
  },
  {
    id: "verifyMfa",
    method: "post",
    path: "/v1/auth/mfa/verify",
    summary: "Complete an MFA challenge",
    tag: "auth",
    audience: ALL_PORTALS,
    request: { schema: mfaVerifyRequest, description: "Challenge and code" },
    success: [
      {
        status: 200,
        description: "The session is now MFA-satisfied",
        schema: sessionResponse,
      },
    ],
  },
  {
    id: "enrollTotp",
    method: "post",
    path: "/v1/auth/mfa/totp/enroll",
    summary: "Begin TOTP enrolment",
    tag: "auth",
    audience: ["app"],
    success: [
      {
        status: 201,
        description: "A TOTP secret and provisioning URI",
        schema: mfaEnrollmentResponse,
      },
    ],
  },
  {
    id: "confirmTotp",
    method: "post",
    path: "/v1/auth/mfa/totp/confirm",
    summary: "Confirm TOTP enrolment and receive recovery codes",
    tag: "auth",
    audience: ["app"],
    request: { schema: totpConfirmRequest, description: "Factor and code" },
    success: [
      {
        status: 200,
        description: "Recovery codes, shown once",
        schema: recoveryCodesResponse,
      },
    ],
  },
  {
    id: "stepUp",
    method: "post",
    path: "/v1/auth/mfa/step-up",
    summary: "Raise an existing session to MFA-satisfied",
    tag: "auth",
    audience: ALL_PORTALS,
    request: { schema: codeRequest, description: "TOTP or recovery code" },
    success: [
      {
        status: 200,
        description: "The session is now MFA-satisfied",
        schema: sessionResponse,
      },
    ],
  },
  {
    id: "refresh",
    method: "post",
    path: "/v1/auth/refresh",
    summary: "Rotate the refresh token and issue a new access token",
    tag: "auth",
    audience: ALL_PORTALS,
    success: [
      {
        status: 200,
        description: "A rotated session",
        schema: sessionResponse,
      },
    ],
  },
  {
    id: "session",
    method: "get",
    path: "/v1/session",
    summary: "Read the current session, account, activities and capabilities",
    tag: "auth",
    audience: ALL_PORTALS,
    success: [
      {
        status: 200,
        description:
          "The current session with account, activities and presentation-only capabilities",
        schema: currentSessionResponse,
      },
    ],
  },
  {
    id: "listSessions",
    method: "get",
    path: "/v1/auth/sessions",
    summary: "List the account's sessions",
    tag: "auth",
    audience: ALL_PORTALS,
    success: [
      {
        status: 200,
        description: "Every session for the account",
        schema: sessionListResponse,
      },
    ],
  },
  {
    id: "revokeSession",
    method: "delete",
    path: "/v1/auth/sessions/{id}",
    summary: "Revoke one session",
    tag: "auth",
    audience: ALL_PORTALS,
    pathParams: ["id"],
    success: [{ status: 204, description: "The session was revoked" }],
  },
  {
    id: "revokeOtherSessions",
    method: "delete",
    path: "/v1/auth/sessions",
    summary: "Revoke every other session",
    tag: "auth",
    audience: ALL_PORTALS,
    success: [
      {
        status: 200,
        description: "How many sessions were revoked",
        schema: revokedSessionsResponse,
      },
    ],
  },
  {
    id: "signOut",
    method: "post",
    path: "/v1/auth/sign-out",
    summary: "Sign out and clear the session cookies",
    tag: "auth",
    audience: ALL_PORTALS,
    success: [{ status: 204, description: "The session was ended" }],
  },
  {
    id: "listActivities",
    method: "get",
    path: "/v1/activities",
    summary: "List the six activities and their activation states",
    tag: "activities",
    audience: ["app"],
    success: [
      {
        status: 200,
        description: "All six activities, with INACTIVE when not activated",
        schema: activityListResponse,
      },
    ],
  },
  {
    id: "activateActivity",
    method: "post",
    path: "/v1/activities/{id}/activate",
    summary: "Activate one activity for the current account",
    tag: "activities",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "The activity is active",
        schema: activityViewSchema,
      },
    ],
  },
  {
    id: "deactivateActivity",
    method: "post",
    path: "/v1/activities/{id}/deactivate",
    summary: "Deactivate one activity, retaining its history",
    tag: "activities",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "The activity is inactive; the row is retained",
        schema: activityViewSchema,
      },
    ],
  },
  {
    id: "listHubModules",
    method: "get",
    path: "/v1/hub/modules",
    summary: "List released top-level modules and the caller's computed availability",
    tag: "hub",
    audience: ["app"],
    success: [
      {
        status: 200,
        description: "Released modules visible to the caller; unreleased modules are omitted",
        schema: moduleHubListResponse,
      },
    ],
  },
  {
    id: "listAudit",
    method: "get",
    path: "/v1/control/audit",
    summary: "Read recent audit entries",
    tag: "audit",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "A bounded, filtered page of audit entries for a caller holding admin.audit.read; the read is itself audited; the next cursor is returned in x-next-cursor",
        schema: auditEntryListResponse,
      },
    ],
  },
  {
    id: "listUsers",
    method: "get",
    path: "/v1/control/users",
    summary: "List user accounts",
    tag: "users",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "A bounded page of users for a caller holding admin.user.read; supports q, status and cursor filters; the next cursor is returned in x-next-cursor",
        schema: userListResponse,
      },
    ],
  },
  {
    id: "controlAuthority",
    method: "get",
    path: "/v1/control/authority",
    summary: "Read the caller's effective control-portal authority",
    tag: "grants",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "Grants, governance roles, effective permissions and presentation-only capabilities",
        schema: controlAuthorityResponse,
      },
    ],
  },
  {
    id: "ownGrants",
    method: "get",
    path: "/v1/grants",
    summary: "Read the caller's grants and capabilities",
    tag: "grants",
    audience: ALL_PORTALS,
    success: [
      {
        status: 200,
        description: "The caller's grants and presentation-only capabilities",
        schema: ownGrantsResponse,
      },
    ],
  },
  {
    id: "listGrants",
    method: "get",
    path: "/v1/control/grants",
    summary: "List grants in the environment",
    tag: "grants",
    audience: ["control"],
    success: [{ status: 200, description: "Grant records", schema: grantListResponse }],
  },
  {
    id: "createGrant",
    method: "post",
    path: "/v1/control/grants",
    summary: "Create a grant",
    tag: "grants",
    audience: ["control"],
    request: { schema: createGrantRequest, description: "Grant details" },
    success: [
      {
        status: 201,
        description: "The created grant",
        schema: grantViewResponse,
      },
    ],
  },
  {
    id: "revokeGrant",
    method: "post",
    path: "/v1/control/grants/{id}/revoke",
    summary: "Revoke a grant",
    tag: "grants",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "The revoked grant",
        schema: grantViewResponse,
      },
    ],
  },
  {
    id: "listDepartments",
    method: "get",
    path: "/v1/control/departments",
    summary: "List the departments that own grants",
    tag: "grants",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "Active departments for a caller holding admin.grant.read or admin.grant.manage",
        schema: departmentListResponse,
      },
    ],
  },
  {
    id: "setGrantDepartment",
    method: "patch",
    path: "/v1/control/grants/{id}/department",
    summary: "Record the department that owns a grant",
    tag: "grants",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: setGrantDepartmentRequest,
      description: "Department and reason",
    },
    success: [
      {
        status: 200,
        description: "The grant with its recorded department",
        schema: grantViewResponse,
      },
    ],
  },
  {
    id: "listStaff",
    method: "get",
    path: "/v1/control/staff",
    summary: "List staff records",
    tag: "staff",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "Staff directory for a caller holding admin.user.read; supports q and status filters",
        schema: staffListResponse,
      },
    ],
  },
  {
    id: "createStaffInvite",
    method: "post",
    path: "/v1/control/staff/invites",
    summary: "Invite a staff member",
    tag: "staff",
    audience: ["control"],
    request: {
      schema: createStaffInviteRequest,
      description: "Email, optional department and job title, and a reason",
    },
    success: [
      {
        status: 201,
        description: "The pending invitation and its single-use token",
        schema: createStaffInviteResponse,
      },
    ],
  },
  {
    id: "attachStaffProfile",
    method: "post",
    path: "/v1/control/staff/attach",
    summary: "Attach a staff profile to an existing account",
    tag: "staff",
    audience: ["control"],
    request: {
      schema: attachStaffProfileRequest,
      description: "Email of an existing account, optional department and job title, and a reason",
    },
    success: [
      {
        status: 201,
        description: "The created staff profile for the existing account",
        schema: attachStaffProfileResponse,
      },
    ],
  },
  {
    id: "suspendStaff",
    method: "post",
    path: "/v1/control/staff/{userId}/suspend",
    summary: "Suspend a staff member and revoke their sessions",
    tag: "staff",
    audience: ["control"],
    pathParams: ["userId"],
    request: {
      schema: staffReasonRequest,
      description: "Reason",
    },
    success: [
      {
        status: 200,
        description: "The new engagement status and revocation counts",
        schema: staffStatusResponse,
      },
    ],
  },
  {
    id: "reactivateStaff",
    method: "post",
    path: "/v1/control/staff/{userId}/reactivate",
    summary: "Reactivate a staff member",
    tag: "staff",
    audience: ["control"],
    pathParams: ["userId"],
    request: {
      schema: staffReasonRequest,
      description: "Reason",
    },
    success: [
      {
        status: 200,
        description: "The new engagement status",
        schema: staffStatusResponse,
      },
    ],
  },
  {
    id: "offboardStaff",
    method: "post",
    path: "/v1/control/staff/{userId}/offboard",
    summary: "Offboard a staff member and revoke access immediately",
    tag: "staff",
    audience: ["control"],
    pathParams: ["userId"],
    request: {
      schema: staffReasonRequest,
      description: "Reason",
    },
    success: [
      {
        status: 200,
        description: "The offboarded status, revoked sessions and revoked grants",
        schema: staffStatusResponse,
      },
    ],
  },
  {
    id: "setStaffDepartment",
    method: "patch",
    path: "/v1/control/staff/{userId}/department",
    summary: "Assign a staff member to a department",
    tag: "staff",
    audience: ["control"],
    pathParams: ["userId"],
    request: {
      schema: setStaffDepartmentRequest,
      description: "Department key and reason",
    },
    success: [
      {
        status: 200,
        description: "The staff member and the new department",
        schema: setStaffDepartmentResponse,
      },
    ],
  },
  {
    id: "staffInviteDetails",
    method: "get",
    path: "/v1/auth/staff-invite",
    summary: "Read a pending staff invitation",
    tag: "staff",
    audience: ["app"],
    queryParams: ["token"],
    success: [
      {
        status: 200,
        description: "The official address the invitation reserves, so the page can show it",
        schema: staffInviteDetailsResponse,
      },
    ],
  },
  {
    id: "acceptStaffInvite",
    method: "post",
    path: "/v1/auth/staff-invite/accept",
    summary: "Accept a staff invitation",
    tag: "staff",
    audience: ["app"],
    request: {
      schema: acceptStaffInviteRequest,
      description: "Invitation token, new password and optional display name",
    },
    success: [
      {
        status: 201,
        description: "The account created for the invitation",
        schema: acceptStaffInviteResponse,
      },
    ],
  },
  {
    id: "listRoles",
    method: "get",
    path: "/v1/control/roles",
    summary: "List the governance role catalogue",
    tag: "roles",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "Seeded roles with their permission keys and active assignment count, for a caller holding admin.role.read or admin.role.manage",
        schema: roleListResponse,
      },
    ],
  },
  {
    id: "listRoleAssignments",
    method: "get",
    path: "/v1/control/role-assignments",
    summary: "List role assignments",
    tag: "roles",
    audience: ["control"],
    success: [
      {
        status: 200,
        description: "Every role assignment with its holder, scope and lifecycle",
        schema: roleAssignmentListResponse,
      },
    ],
  },
  {
    id: "listRoleScopeTargets",
    method: "get",
    path: "/v1/control/roles/scope-targets",
    summary: "List the targets a role assignment may use",
    tag: "roles",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "Active departments or partner organisations for the requested scope type; pass type=department or type=organisation",
        schema: roleScopeTargetListResponse,
      },
    ],
  },
  {
    id: "listAssignableStaff",
    method: "get",
    path: "/v1/control/roles/assignable-staff",
    summary: "List the staff who may receive a governance role",
    tag: "roles",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "Active staff with an accepted engagement for a caller holding admin.role.manage",
        schema: assignableStaffListResponse,
      },
    ],
  },
  {
    id: "assignRole",
    method: "post",
    path: "/v1/control/role-assignments",
    summary: "Assign a seeded role",
    tag: "roles",
    audience: ["control"],
    request: {
      schema: assignRoleRequest,
      description: "Holder, role, scope, optional expiry and reason",
    },
    success: [
      {
        status: 201,
        description: "The created role assignment",
        schema: roleAssignmentViewResponse,
      },
    ],
  },
  {
    id: "revokeRole",
    method: "post",
    path: "/v1/control/role-assignments/{id}/revoke",
    summary: "Revoke a role assignment",
    tag: "roles",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: roleReasonRequest,
      description: "Reason for the revocation",
    },
    success: [
      {
        status: 200,
        description: "The revoked role assignment",
        schema: roleAssignmentViewResponse,
      },
    ],
  },
  {
    id: "listAccessDenials",
    method: "get",
    path: "/v1/control/denials",
    summary: "List access denials",
    tag: "roles",
    audience: ["control"],
    success: [
      {
        status: 200,
        description: "Every access denial with its target, permission, scope, reason and lifecycle",
        schema: accessDenialListResponse,
      },
    ],
  },
  {
    id: "createAccessDenial",
    method: "post",
    path: "/v1/control/denials",
    summary: "Deny a governance permission for one person",
    tag: "roles",
    audience: ["control"],
    request: {
      schema: createAccessDenialRequest,
      description: "Holder, permission, scope, optional expiry and the reason for the denial",
    },
    success: [
      {
        status: 201,
        description: "The created access denial",
        schema: accessDenialViewResponse,
      },
    ],
  },
  {
    id: "revokeAccessDenial",
    method: "post",
    path: "/v1/control/denials/{id}/revoke",
    summary: "Lift an access denial",
    tag: "roles",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: roleReasonRequest,
      description: "Reason for lifting the denial",
    },
    success: [
      {
        status: 200,
        description: "The revoked access denial",
        schema: accessDenialViewResponse,
      },
    ],
  },
  {
    id: "suspendAccount",
    method: "post",
    path: "/v1/control/users/{id}/suspend",
    summary: "Suspend an account and revoke its sessions",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: accountReasonRequest, description: "Reason" },
    success: [
      {
        status: 200,
        description: "The account status and what was revoked",
        schema: accountActionResponse,
      },
    ],
  },
  {
    id: "reactivateAccount",
    method: "post",
    path: "/v1/control/users/{id}/reactivate",
    summary: "Reactivate a suspended account",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: accountReasonRequest, description: "Reason" },
    success: [
      {
        status: 200,
        description: "The account status",
        schema: accountActionResponse,
      },
    ],
  },
  {
    id: "closeAccount",
    method: "post",
    path: "/v1/control/users/{id}/close",
    summary: "Close an account (deprecated: use approvals)",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: accountReasonRequest, description: "Reason" },
    success: [
      {
        status: 200,
        description:
          "Deprecated. Closure now requires an approval request; this route answers 409 APPROVAL_REQUIRED.",
        schema: accountActionResponse,
      },
    ],
    expected: [409],
  },
  {
    id: "revokeUserSessions",
    method: "post",
    path: "/v1/control/users/{id}/revoke-sessions",
    summary: "Revoke every active session for an account",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: accountReasonRequest, description: "Reason" },
    success: [
      {
        status: 200,
        description: "The number of sessions revoked",
        schema: accountActionResponse,
      },
    ],
  },
  {
    id: "listAccountNotes",
    method: "get",
    path: "/v1/control/users/{id}/notes",
    summary: "List the operator notes for an account",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "Notes, newest first",
        schema: accountNoteListResponse,
      },
    ],
  },
  {
    id: "addAccountNote",
    method: "post",
    path: "/v1/control/users/{id}/notes",
    summary: "Add an operator note to an account",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: addAccountNoteRequest, description: "Note body" },
    success: [
      {
        status: 201,
        description: "The created note",
        schema: accountNoteViewResponse,
      },
    ],
  },
  {
    id: "accountTimeline",
    method: "get",
    path: "/v1/control/users/{id}/timeline",
    summary: "Read the recent audit timeline for an account",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "The fifty most recent audit entries for this account",
        schema: accountTimelineListResponse,
      },
    ],
  },
  {
    id: "listApprovals",
    method: "get",
    path: "/v1/control/approvals",
    summary: "List approval requests",
    tag: "users",
    audience: ["control"],
    success: [
      {
        status: 200,
        description: "Pending requests first, then recent decisions",
        schema: approvalRequestListResponse,
      },
    ],
  },
  {
    id: "createApproval",
    method: "post",
    path: "/v1/control/approvals",
    summary: "Request a sensitive action",
    tag: "users",
    audience: ["control"],
    request: {
      schema: createApprovalRequest,
      description: "Action, target and reason",
    },
    success: [
      {
        status: 201,
        description: "The pending request",
        schema: approvalRequestViewResponse,
      },
    ],
  },
  {
    id: "decideApproval",
    method: "post",
    path: "/v1/control/approvals/{id}/decide",
    summary: "Approve or reject a request",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: decideApprovalRequest,
      description: "Decision and reason",
    },
    success: [
      {
        status: 200,
        description: "The decided request",
        schema: approvalRequestViewResponse,
      },
    ],
  },
  {
    id: "requestCaseDecision",
    method: "post",
    path: "/v1/control/cases/{id}/decision",
    summary: "Request a case decision from a second administrator",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: caseDecisionRequest,
      description: "Outcome and reason for the decision request",
    },
    success: [
      {
        status: 201,
        description: "The pending approval request for the decision",
        schema: approvalRequestViewResponse,
      },
    ],
  },
  {
    id: "listVerificationQueue",
    method: "get",
    path: "/v1/control/verification",
    summary: "List the verification review queue",
    tag: "cases",
    audience: ["control"],
    success: [
      {
        status: 200,
        description: "Verification cases with their lane, decision state and evidence count",
        schema: verificationReviewListResponse,
      },
    ],
  },
  {
    id: "getVerificationReviewDetail",
    method: "get",
    path: "/v1/control/verification/{id}",
    summary: "Read one verification review case with applicant, submission and evidence metadata",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The verification case, its review state, applicant and submission context and evidence metadata without object keys; requires admin.verification.review and refuses other case types as not found",
        schema: verificationReviewDetailResponse,
      },
    ],
    expected: [404],
  },
  {
    id: "readReviewVerificationEvidence",
    method: "get",
    path: "/v1/control/verification/{id}/evidence/{evidenceId}/read",
    summary: "Issue a short-lived signed inline view for one clean submitted evidence file",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id", "evidenceId"],
    success: [
      {
        status: 200,
        description:
          "A short-lived signed GET bound to an explicit allowlisted content type and inline disposition for in-portal review; issuing it writes an audit record; non-verification cases, foreign or manual-case evidence are not found and non-clean scan states conflict",
        schema: evidenceReadResponse,
      },
    ],
    expected: [404, 409],
  },
  {
    id: "requestVerificationOverride",
    method: "post",
    path: "/v1/control/verification/{id}/override",
    summary: "Request a second-operator verification override",
    tag: "verification",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: verificationOverrideRequest,
      description: "The requested lane state and the reason",
    },
    success: [
      {
        status: 201,
        description: "A pending approval request; the requester can never approve it",
        schema: approvalRequestViewResponse,
      },
    ],
  },
  {
    id: "recordVerificationDecision",
    method: "post",
    path: "/v1/control/verification/{id}/decision",
    summary: "Record a verification decision",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: verificationDecisionRequest,
      description: "Approve, reject or request information with a reason",
    },
    success: [
      {
        status: 200,
        description: "The review with its new decision state",
        schema: verificationReviewResponse,
      },
    ],
  },
  {
    id: "listPartners",
    method: "get",
    path: "/v1/control/partners",
    summary: "List partner organisations",
    tag: "partners",
    audience: ["control"],
    success: [
      {
        status: 200,
        description: "Active partners first, with representative and agreement counts",
        schema: partnerOrganisationListResponse,
      },
    ],
  },
  {
    id: "createPartner",
    method: "post",
    path: "/v1/control/partners",
    summary: "Register a partner organisation",
    tag: "partners",
    audience: ["control"],
    request: {
      schema: createPartnerRequest,
      description: "Legal name, optional trading name, category and country",
    },
    success: [
      {
        status: 201,
        description: "The registered organisation in applicant state",
        schema: partnerOrganisationResponse,
      },
    ],
  },
  {
    id: "setPartnerStatus",
    method: "post",
    path: "/v1/control/partners/{id}/status",
    summary: "Activate, suspend or terminate a partner",
    tag: "partners",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: partnerStatusRequest, description: "Status and reason" },
    success: [
      {
        status: 200,
        description: "The organisation with its new status",
        schema: partnerOrganisationResponse,
      },
    ],
  },
  {
    id: "listPartnerRepresentatives",
    method: "get",
    path: "/v1/control/partners/{id}/representatives",
    summary: "List the representatives of a partner",
    tag: "partners",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "Active representatives first",
        schema: partnerRepresentativeListResponse,
      },
    ],
  },
  {
    id: "addPartnerRepresentative",
    method: "post",
    path: "/v1/control/partners/{id}/representatives",
    summary: "Authorise an existing account to act for a partner",
    tag: "partners",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: addPartnerRepresentativeRequest,
      description: "Account email, representative role and reason",
    },
    success: [
      {
        status: 201,
        description: "The representative link",
        schema: partnerRepresentativeResponse,
      },
    ],
  },
  {
    id: "partnerOrganisations",
    method: "get",
    path: "/v1/partner/organisations",
    summary: "List the organisations the signed-in partner represents",
    tag: "partners",
    audience: ["partner"],
    success: [
      {
        status: 200,
        description:
          "Organisations derived from the caller's active representative links; no organisation id is accepted",
        schema: ownPartnerOrganisationListResponse,
      },
    ],
  },
  {
    id: "listCases",
    method: "get",
    path: "/v1/control/cases",
    summary: "List cases",
    tag: "cases",
    audience: ["control"],
    success: [
      {
        status: 200,
        description: "Open cases first; supports status, type and q filters",
        schema: caseListResponse,
      },
    ],
  },
  {
    id: "createCase",
    method: "post",
    path: "/v1/control/cases",
    summary: "Open a case",
    tag: "cases",
    audience: ["control"],
    request: {
      schema: createCaseRequest,
      description: "Type, title, priority, severity and reason",
    },
    success: [
      {
        status: 201,
        description: "The created case and its first timeline event",
        schema: caseViewResponse,
      },
    ],
  },
  {
    id: "listCaseEvents",
    method: "get",
    path: "/v1/control/cases/{id}/events",
    summary: "Read the append-only case timeline",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "Events in chronological order",
        schema: caseEventListResponse,
      },
    ],
  },
  {
    id: "addCaseEvent",
    method: "post",
    path: "/v1/control/cases/{id}/events",
    summary: "Append a note to a case",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: caseNoteRequest, description: "Note text" },
    success: [
      {
        status: 201,
        description: "The appended event",
        schema: caseEventViewResponse,
      },
    ],
  },
  {
    id: "assignCase",
    method: "post",
    path: "/v1/control/cases/{id}/assign",
    summary: "Assign a case to an account or queue",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: assignCaseRequest,
      description: "Assignee email and/or queue key",
    },
    success: [
      {
        status: 200,
        description: "The case with its new assignee",
        schema: caseViewResponse,
      },
    ],
  },
  {
    id: "setCaseStatus",
    method: "post",
    path: "/v1/control/cases/{id}/status",
    summary: "Move a case to another status",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    request: { schema: caseStatusRequest, description: "Status and reason" },
    success: [
      {
        status: 200,
        description: "The case with its new status",
        schema: caseViewResponse,
      },
    ],
  },
  {
    id: "listCaseEvidence",
    method: "get",
    path: "/v1/control/cases/{id}/evidence",
    summary: "List the evidence metadata for a case",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "Active evidence first; originals are never edited",
        schema: evidenceListResponse,
      },
    ],
  },
  {
    id: "addCaseEvidence",
    method: "post",
    path: "/v1/control/cases/{id}/evidence",
    summary: "Register evidence metadata for a case",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: addEvidenceRequest,
      description: "Storage key, file name and optional hash; the object lives in private storage",
    },
    success: [
      {
        status: 201,
        description: "The evidence metadata record",
        schema: evidenceViewResponse,
      },
    ],
  },
  {
    id: "accessCaseEvidence",
    method: "post",
    path: "/v1/control/cases/{id}/evidence/{evidenceId}/access",
    summary: "Record an evidence access on the case timeline",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id", "evidenceId"],
    request: {
      schema: evidenceAccessRequest,
      description: "Why the evidence was accessed",
    },
    success: [
      {
        status: 200,
        description: "The access was recorded on the timeline",
        schema: evidenceAccessResponse,
      },
    ],
  },
  {
    id: "supersedeCaseEvidence",
    method: "post",
    path: "/v1/control/evidence/{id}/supersede",
    summary: "Mark evidence superseded by a replacement",
    tag: "cases",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: supersedeEvidenceRequest,
      description: "Replacement evidence id and reason",
    },
    success: [
      {
        status: 200,
        description: "The replacement evidence carrying the supersede link",
        schema: evidenceViewResponse,
      },
    ],
  },
  {
    id: "listActiveTaxonomy",
    method: "get",
    path: "/v1/taxonomy",
    summary: "Read active taxonomy nodes and attributes",
    tag: "taxonomy",
    audience: ["app", "control", "staff", "partner"],
    optionalQueryParams: ["taxonomy", "level"],
    success: [
      {
        status: 200,
        description: "Active nodes effective now, optionally filtered by taxonomy and level",
        schema: taxonomyRegistryResponse,
      },
    ],
  },
  {
    id: "listTaxonomy",
    method: "get",
    path: "/v1/control/taxonomy",
    summary: "List taxonomy nodes and attribute definitions",
    tag: "taxonomy",
    audience: ["control"],
    optionalQueryParams: ["taxonomy"],
    success: [
      {
        status: 200,
        description: "The selected taxonomy registry",
        schema: taxonomyRegistryResponse,
      },
    ],
  },
  {
    id: "createTaxonomyNode",
    method: "post",
    path: "/v1/control/taxonomy/nodes",
    summary: "Add a taxonomy node",
    tag: "taxonomy",
    audience: ["control"],
    request: {
      schema: createTaxonomyNodeRequest,
      description: "Taxonomy, level, parent, slug, name and reason",
    },
    success: [
      {
        status: 201,
        description: "The created node with its version and effective date",
        schema: taxonomyNodeView,
      },
    ],
  },
  {
    id: "updateTaxonomyNode",
    method: "patch",
    path: "/v1/control/taxonomy/nodes/{id}",
    summary: "Update a taxonomy node",
    tag: "taxonomy",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: updateTaxonomyNodeRequest,
      description: "Name, description, version, effective window and reason",
    },
    success: [
      {
        status: 200,
        description: "The updated node",
        schema: taxonomyNodeView,
      },
    ],
  },
  {
    id: "createTaxonomyAttribute",
    method: "post",
    path: "/v1/control/taxonomy/attributes",
    summary: "Add a typed taxonomy attribute",
    tag: "taxonomy",
    audience: ["control"],
    request: {
      schema: createTaxonomyAttributeRequest,
      description: "Node, key, label, type, enum values and reason",
    },
    success: [
      {
        status: 201,
        description: "The created attribute definition",
        schema: taxonomyAttributeView,
      },
    ],
  },
  {
    id: "updateTaxonomyAttribute",
    method: "patch",
    path: "/v1/control/taxonomy/attributes/{id}",
    summary: "Update a typed taxonomy attribute",
    tag: "taxonomy",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: updateTaxonomyAttributeRequest,
      description: "Label, type, enum values and reason",
    },
    success: [
      {
        status: 200,
        description: "The updated attribute definition",
        schema: taxonomyAttributeView,
      },
    ],
  },
  {
    id: "listPayouts",
    method: "get",
    path: "/v1/wallet/payouts",
    summary: "List the caller's payout requests",
    tag: "wallet",
    audience: ["app"],
    success: [
      {
        status: 200,
        description: "The caller's payout requests",
        schema: payoutRequestListResponse,
      },
    ],
  },
  {
    id: "cancelPayout",
    method: "post",
    path: "/v1/wallet/payouts/{id}/cancel",
    summary: "Cancel the caller's requested payout before execution",
    tag: "wallet",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The cancelled payout request, or the current CANCELLED/EXPIRED request on an idempotent repeat; only a REQUESTED payout can be cancelled",
        schema: payoutRequestViewResponse,
      },
    ],
    expected: [400, 404, 409],
  },
  {
    id: "getWalletBalance",
    method: "get",
    path: "/v1/wallet/balance",
    summary: "Read the caller's derived wallet balances",
    tag: "wallet",
    audience: ["app"],
    success: [
      {
        status: 200,
        description: "The caller's wallet balances by currency",
        schema: walletBalanceListResponse,
      },
    ],
  },
  {
    id: "getWalletStatement",
    method: "get",
    path: "/v1/wallet/statement",
    summary: "Read the caller's wallet statement",
    tag: "wallet",
    audience: ["app"],
    optionalQueryParams: ["currency", "activityId", "before", "beforeId", "limit"],
    success: [
      {
        status: 200,
        description:
          "The caller's own ledger postings, newest first; optional currency and activityId filters and a before/beforeId keyset cursor with a limit of 1-100",
        schema: walletStatementListResponse,
      },
    ],
  },
  {
    id: "getVerificationLane",
    method: "get",
    path: "/v1/verification/{lane}/status",
    summary: "Read one verification lane's state",
    tag: "verification",
    audience: ["app"],
    pathParams: ["lane"],
    success: [
      {
        status: 200,
        description: "The caller's own lane state, whether an attempt is open, and the reason code",
        schema: laneStatusResponse,
      },
    ],
  },
  {
    id: "createVerificationEvidence",
    method: "post",
    path: "/v1/verification/{lane}/evidence",
    summary: "Record an evidence reference and issue an upload URL",
    tag: "verification",
    audience: ["app"],
    pathParams: ["lane"],
    request: {
      schema: evidenceUploadRequest,
      description:
        "Declared content type, size in bytes and SHA-256; the bytes go to the signed URL",
    },
    success: [
      {
        status: 201,
        description:
          "A pending evidence reference and a short-lived pre-signed PUT; refused when storage is unconfigured or the attempt is not a draft",
        schema: evidenceUploadResponse,
      },
    ],
  },
  {
    id: "readVerificationEvidence",
    method: "get",
    path: "/v1/verification/{lane}/evidence/{id}",
    summary: "Issue a short-lived signed read for one evidence file",
    tag: "verification",
    audience: ["app"],
    pathParams: ["lane", "id"],
    success: [
      {
        status: 200,
        description:
          "A short-lived signed GET; issuing it writes an audit record, and another account's evidence is not found",
        schema: evidenceReadResponse,
      },
    ],
  },
  {
    id: "startVerificationLane",
    method: "post",
    path: "/v1/verification/{lane}/start",
    summary: "Start or restart a verification attempt",
    tag: "verification",
    audience: ["app"],
    pathParams: ["lane"],
    request: {
      schema: startVerificationRequest,
      description:
        "The requested KYC tier; required on the kyc lane and refused on every other lane",
      required: false,
    },
    success: [
      {
        status: 200,
        description:
          "A draft attempt is open; refused while another attempt is open or the lane is approved; rate limited",
        schema: laneStatusResponse,
      },
    ],
  },
  {
    id: "submitVerificationLane",
    method: "post",
    path: "/v1/verification/{lane}/submit",
    summary: "Submit a draft verification attempt",
    tag: "verification",
    audience: ["app"],
    pathParams: ["lane"],
    requiredHeaders: ["Idempotency-Key"],
    success: [
      {
        status: 200,
        description:
          "The attempt is submitted and the lane follows; requires at least one usable evidence reference and an Idempotency-Key header; rate limited",
        schema: laneStatusResponse,
      },
    ],
  },
  {
    id: "withdrawVerificationLane",
    method: "post",
    path: "/v1/verification/{lane}/withdraw",
    summary: "Withdraw a submitted verification attempt",
    tag: "verification",
    audience: ["app"],
    pathParams: ["lane"],
    success: [
      {
        status: 200,
        description:
          "The submitted attempt returns to draft; refused while under review; rate limited",
        schema: laneStatusResponse,
      },
    ],
  },
  {
    id: "listPayoutAccounts",
    method: "get",
    path: "/v1/wallet/payout-accounts",
    summary: "List the caller's payout destinations",
    tag: "wallet",
    audience: ["app"],
    success: [
      {
        status: 200,
        description: "The caller's payout destinations",
        schema: payoutAccountListResponse,
      },
    ],
  },
  {
    id: "bindPayoutAccount",
    method: "post",
    path: "/v1/wallet/payout-accounts",
    summary: "Bind a verified payout destination",
    tag: "wallet",
    audience: ["app"],
    request: {
      schema: bindPayoutAccountRequest,
      description: "Bank code, bank name, account number and optional reason",
    },
    success: [
      {
        status: 201,
        description: "The bound destination, last four only; rate limited",
        schema: payoutAccountViewResponse,
      },
    ],
  },
  {
    id: "disablePayoutAccount",
    method: "post",
    path: "/v1/wallet/payout-accounts/{id}/disable",
    summary: "Disable a payout destination",
    tag: "wallet",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: disablePayoutAccountRequest,
      description: "Reason for disabling the destination",
    },
    success: [
      {
        status: 200,
        description: "The disabled destination",
        schema: payoutAccountViewResponse,
      },
    ],
  },
  {
    id: "getCollectionAccount",
    method: "get",
    path: "/v1/wallet/collection-account",
    summary: "Read the caller's dedicated collection account",
    tag: "wallet",
    audience: ["app"],
    success: [
      {
        status: 200,
        description: "The collection account, or null when none exists",
        schema: collectionAccountOrNullResponse,
      },
    ],
  },
  {
    id: "createCollectionAccount",
    method: "post",
    path: "/v1/wallet/collection-account",
    summary: "Create the caller's dedicated collection account",
    tag: "wallet",
    audience: ["app"],
    success: [
      {
        status: 201,
        description: "The created collection account; rate limited",
        schema: collectionAccountResponse,
      },
    ],
  },
  {
    id: "requestWithdrawal",
    method: "post",
    path: "/v1/wallet/withdrawals",
    summary: "Withdraw the caller's funds to a verified payout destination",
    tag: "wallet",
    audience: ["app"],
    request: {
      schema: withdrawRequest,
      description: "Destination, amount and currency",
    },
    requiredHeaders: ["Idempotency-Key"],
    success: [
      {
        status: 201,
        description: "The payout request and its current execution state; rate limited",
        schema: payoutRequestViewResponse,
      },
    ],
  },
  {
    id: "assignKycTier",
    method: "post",
    path: "/v1/control/accounts/{id}/kyc-tier",
    summary: "Assign the account's KYC tier",
    tag: "users",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: assignKycTierRequest,
      description: "Tier and reason",
    },
    success: [
      {
        status: 200,
        description: "The updated tier",
        schema: kycTierResponse,
      },
    ],
  },
  {
    id: "getPaymentProvider",
    method: "get",
    path: "/v1/control/payments/provider",
    summary: "Read the active payment provider and configured modes",
    tag: "payments",
    audience: ["control"],
    success: [
      {
        status: 200,
        description: "The active provider, mode and configured secrets",
        schema: paymentProviderSettingResponse,
      },
    ],
  },
  {
    id: "setPaymentProvider",
    method: "post",
    path: "/v1/control/payments/provider",
    summary: "Switch the active payment provider and mode",
    tag: "payments",
    audience: ["control"],
    request: {
      schema: paymentProviderSettingRequest,
      description: "Provider, mode and reason",
    },
    success: [
      {
        status: 200,
        description: "The updated provider setting",
        schema: paymentProviderSettingResponse,
      },
    ],
  },
  {
    id: "paystackWebhook",
    method: "post",
    path: "/v1/webhooks/paystack",
    summary: "Receive a signed Paystack webhook",
    tag: "payments",
    audience: ["public"],
    success: [
      {
        status: 200,
        description: "The event was accepted or ignored",
        schema: webhookAcceptedResponse,
      },
    ],
  },
  {
    id: "listSellerEarnings",
    method: "get",
    path: "/v1/market/earnings",
    summary: "Read the caller's seller earnings statement",
    tag: "market",
    audience: ["app"],
    optionalQueryParams: ["from", "to", "before", "beforeId", "limit"],
    success: [
      {
        status: 200,
        description:
          "Caller-scoped seller earnings per released order split, newest first: item subtotal (gross), seller commission (fee) and seller payout (net) derived from the release wallet posting and immutable split allocation, with a summary and strict from/to period and before/beforeId keyset cursor validation; non-owner earnings are never returned; rate limited",
        schema: sellerEarningsViewResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "getSellerWithdrawalEligibility",
    method: "get",
    path: "/v1/market/earnings/withdrawal-eligibility",
    summary: "Project whether the caller's seller earnings can be withdrawn",
    tag: "market",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "Server-derived withdrawal eligibility projection from the caller's active seller lane/identity verification/KYC tier_1+/verified payout destination, financial hold, withdrawable NGN balance and configured withdrawal limit; reasons list safe codes only; rate limited",
        schema: earningsWithdrawalEligibilityResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "withdrawSellerEarnings",
    method: "post",
    path: "/v1/market/earnings/withdrawals",
    summary: "Withdraw the caller's seller earnings through the EP-02 payout path",
    tag: "market",
    audience: ["app"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: withdrawRequest,
      description: "Verified payout destination id, NGN amount and currency only",
    },
    success: [
      {
        status: 201,
        description:
          "The existing EP-02 payout request and current execution state after seller-lane, identity, KYC, payout destination, hold, limit, balance and idempotency checks; replay of the same key does not withdraw twice; rate limited",
        schema: payoutRequestViewResponse,
      },
    ],
    expected: [400, 403, 409, 429],
  },
  {
    id: "getSellerOrderEarnings",
    method: "get",
    path: "/v1/market/earnings/{orderId}",
    summary: "Read one order's seller earnings",
    tag: "market",
    audience: ["app"],
    pathParams: ["orderId"],
    success: [
      {
        status: 200,
        description:
          "Caller-owned released order's seller earnings derived from the release posting/split allocation; missing or foreign orders return not-found; rate limited",
        schema: sellerEarningsEntryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "listRiderEarnings",
    method: "get",
    path: "/v1/logistics/earnings",
    summary: "Read the caller's rider earnings statement",
    tag: "logistics",
    audience: ["app"],
    optionalQueryParams: ["from", "to", "before", "beforeId", "limit"],
    success: [
      {
        status: 200,
        description:
          "Caller-scoped rider earnings per released order/errand split, newest first: delivery/errand fee (gross), platform delivery margin (fee) and rider payout (net) derived from the release wallet posting and immutable split allocation, with a summary and strict from/to period and before/beforeId keyset cursor validation; non-owner earnings are never returned; rate limited",
        schema: riderEarningsViewResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "getRiderWithdrawalEligibility",
    method: "get",
    path: "/v1/logistics/earnings/withdrawal-eligibility",
    summary: "Project whether the caller's rider earnings can be withdrawn",
    tag: "logistics",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "Server-derived withdrawal eligibility projection from the caller's active logistics lane/identity and logistics verification/KYC tier_1+/verified payout destination, financial hold, withdrawable NGN balance and configured withdrawal limit; reasons list safe codes only; rate limited",
        schema: earningsWithdrawalEligibilityResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "withdrawRiderEarnings",
    method: "post",
    path: "/v1/logistics/earnings/withdrawals",
    summary: "Withdraw the caller's rider earnings through the EP-02 payout path",
    tag: "logistics",
    audience: ["app"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: withdrawRequest,
      description: "Verified payout destination id, NGN amount and currency only",
    },
    success: [
      {
        status: 201,
        description:
          "The existing EP-02 payout request and current execution state after logistics-lane, identity, KYC, payout destination, hold, limit, balance and idempotency checks; replay of the same key does not withdraw twice; rate limited",
        schema: payoutRequestViewResponse,
      },
    ],
    expected: [400, 403, 409, 429],
  },
  {
    id: "getRiderActivityEarnings",
    method: "get",
    path: "/v1/logistics/earnings/{activityRef}",
    summary: "Read one order or errand's rider earnings",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["activityRef"],
    success: [
      {
        status: 200,
        description:
          "Caller-owned released order/errand rider earnings derived from the release posting/split allocation; missing or foreign activities return not-found; rate limited",
        schema: riderEarningsEntryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "listReconciliationRuns",
    method: "get",
    path: "/v1/control/finance/reconciliation",
    summary: "Read reconciliation runs and their differences",
    tag: "finance",
    audience: ["control"],
    optionalQueryParams: ["provider", "status", "currency", "cursor"],
    success: [
      {
        status: 200,
        description:
          "A bounded page of provider-versus-ledger runs for a caller holding admin.report.read; each run carries its period, both totals, the generated difference, its owner and difference count; the read is itself audited and the next cursor is returned in x-next-cursor",
        schema: reconciliationRunListResponse,
      },
    ],
  },
  {
    id: "getReconciliationReport",
    method: "get",
    path: "/v1/control/finance/reconciliation/{id}",
    summary: "Read one reconciliation report with every difference",
    tag: "finance",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "One run and its difference rows for a caller holding admin.report.read; each difference keeps its provider reference, journal entry, both amounts, the generated difference and its resolution",
        schema: reconciliationReportResponse,
      },
    ],
    expected: [404],
  },
  {
    id: "listSplitSettlementReconciliation",
    method: "get",
    path: "/v1/control/finance/reconciliation/split-settlements",
    summary: "Read split settlement reconciliation from linked ledger postings",
    tag: "finance",
    audience: ["control"],
    optionalQueryParams: ["activityId", "activityRef", "limit"],
    success: [
      {
        status: 200,
        description:
          "Bounded split settlement reconciliation rows for a caller holding admin.report.read; each row shows escrow in, held, released, refunded, seller payout, rider payout and platform fee derived from the linked funding/release ledger postings; optional activityId/activityRef filters; the read is audited",
        schema: splitSettlementListResponse,
      },
    ],
    expected: [400, 403],
  },
  {
    id: "requestSplitRefund",
    method: "post",
    path: "/v1/control/finance/split-settlements/{id}/refunds",
    summary: "Request a dual-control split refund or released-split reversal",
    tag: "finance",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: requestSplitRefundRequest,
      description:
        "Refund/reversal outcome and reason. Full refund and full reversal amounts are server-derived; a partial refund supplies the four conserved NGN amounts. Requires admin.dispute.resolve; a second operator must decide.",
    },
    success: [
      {
        status: 201,
        description:
          "Pending dual-control refund/reversal request recorded on the existing approval spine with the server-validated outcome amounts; no money has moved",
        schema: splitRefundRequestViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "decideSplitRefund",
    method: "post",
    path: "/v1/control/finance/split-refunds/{id}/decide",
    summary: "Approve or reject a dual-control split refund or reversal",
    tag: "finance",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: decideSplitRefundRequest,
      description:
        "Second-operator decision with reason. Approval executes the atomic ledger/escrow outcome in the same transaction; rejection moves no money; self-decision is refused.",
    },
    success: [
      {
        status: 200,
        description:
          "Decision recorded; on approval the held refund/released reversal is executed atomically with linked ledger entries and the settlement/escrow state update, and the refund record is returned; rejection returns a null refund",
        schema: splitRefundDecisionViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listFeeConfigurations",
    method: "get",
    path: "/v1/control/finance/fee-configurations",
    summary: "List effective-dated NGN fee and seller-commission configuration history",
    tag: "finance",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "Delivery/errand fee and seller-commission configuration rows (NGN only) with their effective windows, reason and creator for a caller holding admin.configuration.read; unseeded and fail-closed, with no default rate or effective date returned when none is configured",
        schema: feeConfigurationRegistryResponse,
      },
    ],
    expected: [403],
  },
  {
    id: "createDeliveryFeeConfiguration",
    method: "post",
    path: "/v1/control/finance/fee-configurations/delivery-fee",
    summary: "Append an effective-dated NGN delivery/errand fee configuration row",
    tag: "finance",
    audience: ["control"],
    request: {
      schema: createDeliveryFeeConfigurationRequest,
      description:
        "NGN delivery/errand fee parameters (baseFee, includedKm, perKmFee, includedKg, perKgFee), riderShareBps, effective window and reason only; currency, actor, split and fee totals are server-derived and rejected",
    },
    success: [
      {
        status: 201,
        description:
          "The appended delivery/errand fee configuration row with its audit metadata; requires admin.configuration.write, a reason and a non-overlapping half-open effective window; audit is committed with the row; no rate is defaulted or seeded",
        schema: deliveryFeeConfigurationRecordResponse,
      },
    ],
    expected: [400, 403, 409],
  },
  {
    id: "createSellerCommissionConfiguration",
    method: "post",
    path: "/v1/control/finance/fee-configurations/seller-commission",
    summary: "Append an effective-dated NGN seller commission schedule row",
    tag: "finance",
    audience: ["control"],
    request: {
      schema: createSellerCommissionConfigurationRequest,
      description:
        "sellerCommissionBps (0..10000), effective window and reason only; currency, actor and split amounts are server-derived and rejected",
    },
    success: [
      {
        status: 201,
        description:
          "The appended seller commission schedule row with its audit metadata; requires admin.configuration.write, a reason and a non-overlapping half-open effective window; 0 bps launch and later 500 bps periods are explicit rows, never code defaults; audit is committed with the row",
        schema: sellerCommissionConfigurationRecordResponse,
      },
    ],
    expected: [400, 403, 409],
  },
  {
    id: "getFinancialTrace",
    method: "get",
    path: "/v1/control/finance/trace/{correlationId}",
    summary: "Trace one action to its ledger, provider and reconciliation effects",
    tag: "finance",
    audience: ["control"],
    pathParams: ["correlationId"],
    success: [
      {
        status: 200,
        description:
          "One correlation id across the audit events, journal entries, postings, provider references and reconciliation differences it produced, for a caller holding admin.report.read; an empty section is evidence that the link does not exist, and the read is itself audited",
        schema: financialTraceResponse,
      },
    ],
    expected: [400],
  },
  {
    id: "searchServiceListings",
    method: "get",
    path: "/v1/services/listings",
    summary: "Search published service listings with deterministic cursor pagination",
    tag: "services",
    audience: ["app"],
    optionalQueryParams: ["q", "professionId", "skills", "cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "A page of public listing projections ordered by the pure ep03-v1 deterministic engine (exact profession match, availability, revealed rating, completed engagements, recency, id); excludes unpublished listings, inactive/unapproved profiles and the caller's own listings; q searches title, description and skills, skills is a comma-separated normalised filter; unknown query fields such as score, weight or eligibility are rejected; rate limited",
        schema: serviceListingPageResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "listMyServiceListings",
    method: "get",
    path: "/v1/services/listings/mine",
    summary: "List the caller's own service listings, including drafts",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "The caller's listings, newest updated first; drafts remain private to the owner",
        schema: serviceListingListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "getPublicServiceListing",
    method: "get",
    path: "/v1/services/listings/{id}",
    summary: "Read one published service listing with its published portfolio projection",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The public listing projection and up to twenty published portfolio items; drafts, paused and archived listings are not found and no private account, legal, evidence or payout field is returned",
        schema: publicServiceListingDetailSchema,
      },
    ],
    expected: [404],
  },
  {
    id: "createServiceListing",
    method: "post",
    path: "/v1/services/listings",
    summary: "Create a private service listing draft",
    tag: "services",
    audience: ["app"],
    request: {
      schema: createServiceListingRequest,
      description:
        "Title, description, optional profession and skills, NGN rate; drafts are allowed before verification but require an active Offer services activity",
    },
    success: [
      {
        status: 201,
        description:
          "The created draft with its ETag; the owning account comes from the session; NGN only at launch (G0-01); rate limited",
        schema: serviceListingSchema,
      },
    ],
    expected: [403, 429],
  },
  {
    id: "updateServiceListing",
    method: "patch",
    path: "/v1/services/listings/{id}",
    summary: "Edit a service listing owned by the caller",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: updateServiceListingRequest,
      description:
        "Any editable listing field; currency must be NGN; an optional If-Match header carrying the ETag from a prior response refuses a stale write with 409",
    },
    success: [
      {
        status: 200,
        description:
          "The updated listing with its new ETag; another account's listing is not found; archived listings conflict; rate limited",
        schema: serviceListingSchema,
      },
    ],
    expected: [404, 409, 429],
  },
  {
    id: "publishServiceListing",
    method: "post",
    path: "/v1/services/listings/{id}/publish",
    summary: "Publish a service listing",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The published listing with its ETag; requires active Offer services plus approved identity and trade lanes (services.service.publish); another account's listing is not found; archived listings conflict; optional If-Match; rate limited",
        schema: serviceListingSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "pauseServiceListing",
    method: "post",
    path: "/v1/services/listings/{id}/pause",
    summary: "Pause a published service listing",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The paused listing with its ETag; only a published listing can be paused; another account's listing is not found; optional If-Match; rate limited",
        schema: serviceListingSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "archiveServiceListing",
    method: "post",
    path: "/v1/services/listings/{id}/archive",
    summary: "Archive a service listing",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The archived listing with its ETag; an archived listing is no longer discoverable; another account's listing is not found; optional If-Match; rate limited",
        schema: serviceListingSchema,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "listMyPortfolioItems",
    method: "get",
    path: "/v1/services/portfolio",
    summary: "List the caller's own portfolio items, including drafts and archived",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "Owner-only portfolio items newest updated first; private account, evidence, contract and message data is never present; rate limited",
        schema: portfolioItemListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "createPortfolioItem",
    method: "post",
    path: "/v1/services/portfolio",
    summary: "Create a private portfolio draft with self-authored metadata",
    tag: "services",
    audience: ["app"],
    request: {
      schema: createPortfolioItemRequest,
      description:
        "Self-authored title, optional description/profession and an optional owned public-media key; status, owner and timestamps are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "The created DRAFT with its ETag; requires active Offer; media keys must be owned public-media portfolio paths; audit emitted; rate limited",
        schema: portfolioItemResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "beginPortfolioMediaUpload",
    method: "post",
    path: "/v1/services/portfolio/media-upload",
    summary: "Validate a public portfolio image and issue a pre-signed public-media PUT",
    tag: "services",
    audience: ["app"],
    request: {
      schema: portfolioMediaUploadRequest,
      description:
        "Declared JPEG, PNG or WebP image up to 10 MiB; object key, bucket and ownership are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "A pre-signed PUT for the public-media bucket under the caller's owned portfolio prefix, with media key and optional CDN public URL; disallowed type or size is refused before signing; storage unconfigured returns 503; audit emitted; rate limited",
        schema: portfolioMediaUploadResponse,
      },
    ],
    expected: [400, 403, 429, 503],
  },
  {
    id: "listPublicPortfolioForProfessional",
    method: "get",
    path: "/v1/services/portfolio/public/professionals/{accountId}",
    summary: "Read a professional's published portfolio projection",
    tag: "services",
    audience: ["app"],
    pathParams: ["accountId"],
    success: [
      {
        status: 200,
        description:
          "Up to twenty published portfolio items in the explicit public allowlist; drafts and archived items are never returned and no account, evidence, contract or message field is projected; rate limited",
        schema: publicPortfolioItemListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getPublicPortfolioItem",
    method: "get",
    path: "/v1/services/portfolio/public/{id}",
    summary: "Read one published portfolio item projection",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The explicit public allowlist for a PUBLISHED portfolio item; drafts and archived items are not found; rate limited",
        schema: publicPortfolioItemResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getMyPortfolioItem",
    method: "get",
    path: "/v1/services/portfolio/{id}",
    summary: "Read one private portfolio item owned by the caller",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Owner-only private portfolio item including draft or archived state; non-owners receive not-found; rate limited",
        schema: portfolioItemResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "updatePortfolioItem",
    method: "patch",
    path: "/v1/services/portfolio/{id}",
    summary: "Edit a portfolio item owned by the caller",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: updatePortfolioItemRequest,
      description:
        "Any editable self-authored field and owned public-media key; archived items cannot be edited; optional If-Match refuses a stale write with 409",
    },
    success: [
      {
        status: 200,
        description:
          "The updated portfolio item with its ETag; requires active Offer and ownership; audit emitted; non-owners and archived items are refused; rate limited",
        schema: portfolioItemResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "publishPortfolioItem",
    method: "post",
    path: "/v1/services/portfolio/{id}/publish",
    summary: "Publish an owned portfolio item through the recorded publication gate",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The published portfolio item; requires services.service.publish (active Offer + approved identity and trade); archived items cannot be published; optional If-Match; audit emitted; rate limited",
        schema: portfolioItemResponse,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "unpublishPortfolioItem",
    method: "post",
    path: "/v1/services/portfolio/{id}/unpublish",
    summary: "Return a published portfolio item to draft",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The unpublished DRAFT portfolio item; requires active Offer and ownership; archived items cannot be unpublished; optional If-Match; audit emitted; rate limited",
        schema: portfolioItemResponse,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "archivePortfolioItem",
    method: "post",
    path: "/v1/services/portfolio/{id}/archive",
    summary: "Archive a portfolio item owned by the caller",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The archived portfolio item; ARCHIVED is terminal and no longer projected publicly; requires active Offer and ownership; optional If-Match; audit emitted; rate limited",
        schema: portfolioItemResponse,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "listMessagingThreads",
    method: "get",
    path: "/v1/messaging/threads",
    summary: "List the caller's context-scoped messaging threads across activities",
    tag: "messaging",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "One inbox across activities: only threads where the caller is a current participant, newest activity first; commerce thread participants are re-derived from order/errand/delivery records so assignment changes refresh access; non-participants never see a thread; rate limited",
        schema: messageThreadListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "createMessagingThread",
    method: "post",
    path: "/v1/messaging/threads",
    summary:
      "Open or return the context-scoped thread for a job, engagement, milestone, dispute, order, errand or delivery",
    tag: "messaging",
    audience: ["app"],
    request: {
      schema: createMessageThreadRequest,
      description:
        "Context type and context id only; participants are derived server-side from owning records and never accepted from the client",
    },
    success: [
      {
        status: 201,
        description:
          "The context thread with server-derived participants (two for existing contexts; two or three for order/errand/delivery from buyer/requester, seller and assigned rider); existing thread is returned and stale participants are refreshed in-transaction; non-parties receive not-found; audit emitted including participant sync; rate limited",
        schema: messageThreadResponse,
      },
    ],
    expected: [400, 404, 409, 429],
  },
  {
    id: "getMessagingThread",
    method: "get",
    path: "/v1/messaging/threads/{threadId}",
    summary: "Read one participant messaging thread",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["threadId"],
    success: [
      {
        status: 200,
        description:
          "Participant-only thread metadata; non-participants receive not-found; rate limited",
        schema: messageThreadResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "listMessagingMessages",
    method: "get",
    path: "/v1/messaging/threads/{threadId}/messages",
    summary: "List messages in a participant thread",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["threadId"],
    success: [
      {
        status: 200,
        description:
          "Participant-only message history oldest first; non-participants receive not-found; message bodies are never logged or audited; rate limited",
        schema: messageListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "sendMessagingMessage",
    method: "post",
    path: "/v1/messaging/threads/{threadId}/messages",
    summary: "Send a message into a participant thread with idempotency",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["threadId"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: sendMessageRequest,
      description: "Message body only; sender is derived from the session",
    },
    success: [
      {
        status: 201,
        description:
          "The sent message; participant-only with commerce participants re-derived at send time; replay with the same Idempotency-Key and body returns the original message; same key with a different body conflicts; message body is not audited or outboxed; one message.received outbox event per other participant; audit emitted; rate limited",
        schema: messageResponse,
      },
    ],
    expected: [400, 404, 409, 429],
  },
  {
    id: "getMessagingReadState",
    method: "get",
    path: "/v1/messaging/threads/{threadId}/read",
    summary: "Read the caller's read marker for a participant thread",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["threadId"],
    success: [
      {
        status: 200,
        description:
          "The caller's read marker, or nulls when unread; non-participants receive not-found; rate limited",
        schema: messageReadStateResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "markMessagingThreadRead",
    method: "post",
    path: "/v1/messaging/threads/{threadId}/read",
    summary: "Advance the caller's read marker to a message in the thread",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["threadId"],
    request: {
      schema: markThreadReadRequest,
      description: "Message id in the same thread; the account comes from the session",
    },
    success: [
      {
        status: 200,
        description:
          "The updated read marker; participant-only; message must belong to the thread; audit emitted; rate limited",
        schema: messageReadStateResponse,
      },
    ],
    expected: [400, 404, 429],
  },
  {
    id: "beginMessagingAttachmentUpload",
    method: "post",
    path: "/v1/messaging/messages/{messageId}/attachments",
    summary: "Validate a private attachment and issue a pre-signed private-documents PUT",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["messageId"],
    request: {
      schema: createMessageAttachmentRequest,
      description:
        "Declared PDF, JPEG or PNG up to 25 MiB with file name and SHA-256; object key and bucket are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "A PENDING private attachment reference and pre-signed upload; only the message sender in a participant thread may attach; disallowed type/size refused before signing; storage unconfigured returns 503; audit emitted; rate limited",
        schema: messageAttachmentUploadResponse,
      },
    ],
    expected: [400, 403, 404, 429, 503],
  },
  {
    id: "listMessagingAttachments",
    method: "get",
    path: "/v1/messaging/messages/{messageId}/attachments",
    summary: "List private attachment metadata for a participant message",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["messageId"],
    success: [
      {
        status: 200,
        description:
          "Participant-only attachment metadata without object keys or URLs; non-participants receive not-found; rate limited",
        schema: messageAttachmentListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "readMessagingAttachment",
    method: "get",
    path: "/v1/messaging/messages/{messageId}/attachments/{attachmentId}/read",
    summary: "Issue a short-lived signed read for a clean private attachment",
    tag: "messaging",
    audience: ["app"],
    pathParams: ["messageId", "attachmentId"],
    success: [
      {
        status: 200,
        description:
          "A short-lived signed GET for a participant; attachment must be scanned CLEAN; issuing it writes an audit record; non-participants and unknown attachments receive not-found; pending/infected/failed return conflict; storage unconfigured returns 503; rate limited",
        schema: messageAttachmentReadResponse,
      },
    ],
    expected: [404, 409, 429, 503],
  },
  {
    id: "listNotifications",
    method: "get",
    path: "/v1/notifications",
    summary: "List the caller's own notifications with cursor pagination",
    tag: "notifications",
    audience: ["app"],
    optionalQueryParams: ["limit", "cursor"],
    success: [
      {
        status: 200,
        description:
          "A cursor-paginated page of notifications addressed to the session account, newest first; content is rendered server-side from versioned templates and never includes another account's notifications; unknown query fields are rejected; rate limited",
        schema: notificationPageResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "markNotificationRead",
    method: "post",
    path: "/v1/notifications/{notificationId}/read",
    summary: "Mark one of the caller's notifications read",
    tag: "notifications",
    audience: ["app"],
    pathParams: ["notificationId"],
    success: [
      {
        status: 200,
        description:
          "The notification with readAt set; owner-only and idempotent when already read; another account's or unknown notification returns not-found; first read emits audit; rate limited",
        schema: notificationResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "searchJobs",
    method: "get",
    path: "/v1/services/jobs",
    summary: "Search open job posts with deterministic cursor pagination",
    tag: "services",
    audience: ["app"],
    optionalQueryParams: ["q", "professionId", "locationText", "cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "A page of public job projections ordered by the pure ep03-v1 deterministic engine; only OPEN jobs from active accounts with active Hire are returned and the caller's own jobs are excluded; q searches title and description, locationText matches recorded location text; unknown ranking-authority query fields are rejected; rate limited",
        schema: publicJobPageResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "listMyJobs",
    method: "get",
    path: "/v1/services/jobs/mine",
    summary: "List the caller's own jobs, including drafts",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "The caller's jobs, newest updated first; drafts and closed jobs remain private to the owner",
        schema: jobListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "getJob",
    method: "get",
    path: "/v1/services/jobs/{id}",
    summary: "Read a job post",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The owner reads the full job in any state; another authenticated account reads the public projection only while the job is OPEN; drafts, paused, closed and cancelled jobs are not found to others",
        schema: jobDetailResponse,
      },
    ],
    expected: [404],
  },
  {
    id: "createJob",
    method: "post",
    path: "/v1/services/jobs",
    summary: "Create a private job draft",
    tag: "services",
    audience: ["app"],
    request: {
      schema: createJobRequest,
      description:
        "Title, description, optional profession and location, NGN budget and optional businessId; personal jobs require active Hire, business-backed jobs require approved business lane and representative membership",
    },
    success: [
      {
        status: 201,
        description:
          "The created draft with its ETag; the client account comes from the session; NGN only at launch; rate limited",
        schema: jobSchema,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "updateJob",
    method: "patch",
    path: "/v1/services/jobs/{id}",
    summary: "Edit a job owned by the caller",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: updateJobRequest,
      description:
        "Any editable job field; currency must be NGN; an optional If-Match header carrying the ETag from a prior response refuses a stale write with 409",
    },
    success: [
      {
        status: 200,
        description:
          "The updated job with its new ETag; another account's job is not found; closed or cancelled jobs conflict; rate limited",
        schema: jobSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "publishJob",
    method: "post",
    path: "/v1/services/jobs/{id}/publish",
    summary: "Publish a draft job",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The open job with its ETag; requires active Hire (and approved business lane plus representative membership for business-backed jobs); another account's job is not found; optional If-Match; rate limited",
        schema: jobSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "pauseJob",
    method: "post",
    path: "/v1/services/jobs/{id}/pause",
    summary: "Pause an open job",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The paused job with its ETag; only an open job can be paused; another account's job is not found; optional If-Match; rate limited",
        schema: jobSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "resumeJob",
    method: "post",
    path: "/v1/services/jobs/{id}/resume",
    summary: "Resume a paused job",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The reopened job with its ETag; only a paused job can be resumed; another account's job is not found; optional If-Match; rate limited",
        schema: jobSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "closeJob",
    method: "post",
    path: "/v1/services/jobs/{id}/close",
    summary: "Close an open or paused job",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The closed job with its ETag; another account's job is not found; optional If-Match; rate limited",
        schema: jobSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "cancelJob",
    method: "post",
    path: "/v1/services/jobs/{id}/cancel",
    summary: "Cancel a draft, open or paused job",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The cancelled job with its ETag; another account's job is not found; optional If-Match; rate limited",
        schema: jobSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "createApplication",
    method: "post",
    path: "/v1/services/jobs/{id}/applications",
    summary: "Create a draft application to an open job",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: createApplicationRequest,
      description:
        "Cover note and optional NGN proposed amount with currency; drafting requires active Offer and is allowed before identity/trade approval",
    },
    success: [
      {
        status: 201,
        description:
          "The draft application with its ETag; the professional account comes from the session; own job is refused as self-dealing; another account's draft or closed job is not found; rate limited",
        schema: applicationSchema,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listJobApplications",
    method: "get",
    path: "/v1/services/jobs/{id}/applications",
    summary: "List the applications to a job for its owner",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Applications to the caller's own job in submission order; requires active Hire and the services.application.review capability; non-owners receive not-found",
        schema: applicationListResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "getJobApplication",
    method: "get",
    path: "/v1/services/jobs/{id}/applications/{applicationId}",
    summary: "Read one application to a job for its owner",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "applicationId"],
    success: [
      {
        status: 200,
        description:
          "One application to the caller's own job; non-owners and other jobs' applications receive not-found",
        schema: applicationSchema,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "decideJobApplication",
    method: "post",
    path: "/v1/services/jobs/{id}/applications/{applicationId}/decision",
    summary: "Shortlist, reject or accept an application",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "applicationId"],
    request: {
      schema: applicationReviewDecisionRequest,
      description: "Decision (SHORTLIST, REJECT, ACCEPT) and optional reason",
    },
    success: [
      {
        status: 200,
        description:
          "The application in its new state with its ETag; requires active Hire and the services.application.review capability; accepting ends at ACCEPTED, hiring is EP-03-020; non-owners receive not-found; illegal transitions conflict; rate limited",
        schema: applicationSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "listMyApplications",
    method: "get",
    path: "/v1/services/applications/mine",
    summary: "List the caller's own job applications",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description: "The caller's applications, newest first",
        schema: applicationListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "getOwnApplication",
    method: "get",
    path: "/v1/services/applications/{id}",
    summary: "Read one of the caller's own job applications",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description: "The caller's own application; another account's application is not found",
        schema: applicationSchema,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "updateApplication",
    method: "patch",
    path: "/v1/services/applications/{id}",
    summary: "Edit a draft application owned by the caller",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: updateApplicationRequest,
      description:
        "Cover note and/or proposed amount with currency; an optional If-Match header refuses a stale write with 409",
    },
    success: [
      {
        status: 200,
        description:
          "The updated draft with its ETag; requires active Offer; non-draft applications conflict; another account's application is not found; rate limited",
        schema: applicationSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "submitApplication",
    method: "post",
    path: "/v1/services/applications/{id}/submit",
    summary: "Submit a draft application",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The submitted application with its ETag; requires active Offer plus approved identity and trade lanes (services.job.apply); the job must still be open; optional If-Match; rate limited",
        schema: applicationSchema,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "withdrawApplication",
    method: "post",
    path: "/v1/services/applications/{id}/withdraw",
    summary: "Withdraw a submitted or shortlisted application",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The withdrawn application with its ETag; only a submitted or shortlisted application can be withdrawn; optional If-Match; rate limited",
        schema: applicationSchema,
      },
    ],
    expected: [404, 409, 429],
  },
  {
    id: "createEngagement",
    method: "post",
    path: "/v1/services/engagements",
    summary: "Hire a professional from an accepted application",
    tag: "services",
    audience: ["app"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: createEngagementRequest,
      description:
        "Accepted application id, release arrangement and optional milestone schedule; the server derives parties, amount, currency and immutable terms snapshot",
    },
    success: [
      {
        status: 201,
        description:
          "The engagement contract, immutable terms snapshot and initial milestone schedule with its ETag; only the job owner client can hire; self-engagement is refused; non-accepted applications conflict; replay with the same Idempotency-Key returns the original result; rate limited",
        schema: engagementDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listMyEngagements",
    method: "get",
    path: "/v1/services/engagements",
    summary: "List the caller's engagements",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "Engagements where the caller is the client or the professional, newest updated first",
        schema: engagementListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "getEngagement",
    method: "get",
    path: "/v1/services/engagements/{id}",
    summary: "Read one engagement contract and its milestone schedule",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The participant's engagement with immutable terms snapshot and milestones; a non-party receives not-found",
        schema: engagementDetailResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "cancelEngagement",
    method: "post",
    path: "/v1/services/engagements/{id}/cancel",
    summary: "Cancel an unfunded engagement",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The cancelled engagement with its ETag; only a PENDING_FUNDING engagement can be cancelled here; participant-only; optional If-Match; rate limited",
        schema: engagementSchema,
      },
    ],
    expected: [404, 409, 429],
  },
  {
    id: "listMilestones",
    method: "get",
    path: "/v1/services/engagements/{id}/milestones",
    summary: "List an engagement's milestones, deliverables and release eligibility",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only milestone workflow views with deliverables, private evidence metadata and server-derived BD-D03 release eligibility; non-participants receive not-found",
        schema: milestoneListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getMilestone",
    method: "get",
    path: "/v1/services/engagements/{id}/milestones/{milestoneId}",
    summary: "Read one milestone with deliverables, evidence metadata and release eligibility",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "milestoneId"],
    success: [
      {
        status: 200,
        description:
          "Participant-only milestone workflow view; no object keys or private evidence URLs are projected; non-participants receive not-found",
        schema: milestoneWorkflowResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "submitDeliverable",
    method: "post",
    path: "/v1/services/engagements/{id}/milestones/{milestoneId}/deliverables",
    summary: "Submit proof-of-work for a funded or revision-requested milestone",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "milestoneId"],
    request: {
      schema: submitDeliverableRequest,
      description:
        "Description and up to ten private clean evidence reference ids owned by the provider",
    },
    success: [
      {
        status: 201,
        description:
          "The submitted deliverable with private evidence metadata; only the engagement professional can submit; requires active Offer plus approved identity and trade lanes; evidence must be scanned clean; non-participants receive not-found; audit and outbox emitted; rate limited",
        schema: deliverableDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "decideMilestone",
    method: "post",
    path: "/v1/services/engagements/{id}/milestones/{milestoneId}/decision",
    summary: "Approve, reject or request revision on a submitted milestone",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "milestoneId"],
    request: {
      schema: clientMilestoneDecisionRequest,
      description: "Client decision (approve, reject, request_revision) and optional reason",
    },
    success: [
      {
        status: 200,
        description:
          "The updated milestone workflow with server-derived BD-D03 release eligibility; only the engagement client can decide; release execution remains EP-03-030; non-participants receive not-found; audit and outbox emitted; rate limited",
        schema: milestoneWorkflowResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "uploadServiceEvidence",
    method: "post",
    path: "/v1/services/engagements/{id}/evidence",
    summary: "Record private delivery evidence metadata and issue a signed upload URL",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: serviceEvidenceUploadRequest,
      description:
        "Declared content type, size in bytes and SHA-256; the bytes go to the signed URL",
    },
    success: [
      {
        status: 201,
        description:
          "A pending private evidence reference and a short-lived pre-signed PUT; only the engagement professional can upload; refused when storage is unconfigured; rate limited",
        schema: evidenceUploadResponse,
      },
    ],
    expected: [400, 403, 404, 429, 503],
  },
  {
    id: "readServiceEvidence",
    method: "get",
    path: "/v1/services/engagements/{id}/evidence/{evidenceId}/read",
    summary: "Issue a short-lived signed read for one private delivery evidence file",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "evidenceId"],
    success: [
      {
        status: 200,
        description:
          "A short-lived signed GET; issuing it writes an audit record; the professional may read their own reference and the client may read only clean evidence linked to a deliverable of the engagement; non-participants receive not-found; refused when storage is unconfigured; rate limited",
        schema: evidenceReadResponse,
      },
    ],
    expected: [404, 409, 429, 503],
  },
  {
    id: "listEngagementAppointments",
    method: "get",
    path: "/v1/services/engagements/{id}/appointments",
    summary: "List the participants' appointments for one engagement",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only appointment list for the engagement with UTC timestamps and IANA timezone; non-participants receive not-found; no map, geo or dispatch fields; rate limited",
        schema: appointmentListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "createAppointment",
    method: "post",
    path: "/v1/services/engagements/{id}/appointments",
    summary: "Create a participant appointment within an engagement",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: createAppointmentRequest,
      description:
        "UTC timestamps, required IANA timezone and optional note; parties, status and overlap authority are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "The scheduled appointment; either engagement participant may create; start must precede end; timezone must be IANA; no overlapping active appointment for either participant; audit and one 24-hour appointment.reminder outbox event emitted in-transaction; non-participants receive not-found; rate limited",
        schema: appointmentResponse,
      },
    ],
    expected: [400, 404, 409, 429],
  },
  {
    id: "getAppointment",
    method: "get",
    path: "/v1/services/appointments/{appointmentId}",
    summary: "Read one participant appointment",
    tag: "services",
    audience: ["app"],
    pathParams: ["appointmentId"],
    success: [
      {
        status: 200,
        description:
          "Participant-only appointment with UTC timestamps and IANA timezone; non-participants receive not-found; rate limited",
        schema: appointmentResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "rescheduleAppointment",
    method: "post",
    path: "/v1/services/appointments/{appointmentId}/reschedule",
    summary: "Reschedule an active participant appointment with a reason",
    tag: "services",
    audience: ["app"],
    pathParams: ["appointmentId"],
    request: {
      schema: rescheduleAppointmentRequest,
      description:
        "New UTC start/end, required IANA timezone and required reason; no reschedule cap or fee is invented",
    },
    success: [
      {
        status: 200,
        description:
          "The rescheduled appointment; only SCHEDULED or RESCHEDULED appointments may change; either engagement participant may act; reason required; overlap checked for both participants; audit emitted and the pending reminder moved to 24 hours before the new start; non-participants receive not-found; rate limited",
        schema: appointmentResponse,
      },
    ],
    expected: [400, 404, 409, 429],
  },
  {
    id: "cancelAppointment",
    method: "post",
    path: "/v1/services/appointments/{appointmentId}/cancel",
    summary: "Cancel an active participant appointment with a reason",
    tag: "services",
    audience: ["app"],
    pathParams: ["appointmentId"],
    request: {
      schema: cancelAppointmentRequest,
      description: "Required cancellation reason; no cancellation fee is invented",
    },
    success: [
      {
        status: 200,
        description:
          "The cancelled appointment; only SCHEDULED or RESCHEDULED appointments may change; either engagement participant may act; reason required; audit emitted and the pending reminder superseded; non-participants receive not-found; rate limited",
        schema: appointmentResponse,
      },
    ],
    expected: [400, 404, 409, 429],
  },
  {
    id: "listAvailability",
    method: "get",
    path: "/v1/services/availability",
    summary: "List the caller's advisory professional availability windows",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "Caller-owned advisory IANA-local availability windows; owner-only RLS; never dispatches, matches or blocks scheduling; rate limited",
        schema: availabilityWindowListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "createAvailabilityWindow",
    method: "post",
    path: "/v1/services/availability",
    summary: "Create an advisory professional availability window",
    tag: "services",
    audience: ["app"],
    request: {
      schema: createAvailabilityWindowRequest,
      description:
        "ISO weekday 1–7, HH:mm local start/end with end after start, and required IANA timezone; owner is server-derived",
    },
    success: [
      {
        status: 201,
        description:
          "The advisory availability window owned by the caller; audit emitted; never dispatches, matches or blocks scheduling; rate limited",
        schema: availabilityWindowResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "updateAvailabilityWindow",
    method: "patch",
    path: "/v1/services/availability/{windowId}",
    summary: "Update or deactivate one of the caller's availability windows",
    tag: "services",
    audience: ["app"],
    pathParams: ["windowId"],
    request: {
      schema: updateAvailabilityWindowRequest,
      description:
        "Any subset of weekday, HH:mm times, IANA timezone and active flag; non-owners receive not-found; windows are never hard-deleted",
    },
    success: [
      {
        status: 200,
        description:
          "The updated advisory availability window; owner-only; validation and audit emitted in-transaction; non-owners receive not-found; rate limited",
        schema: availabilityWindowResponse,
      },
    ],
    expected: [400, 404, 429],
  },
  {
    id: "listEngagementReviews",
    method: "get",
    path: "/v1/services/engagements/{id}/reviews",
    summary: "Read a completed engagement's double-blind review state",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only review state with the caller's own review, the counterparty review only after reveal, the 14-day window and canSubmit; due reveals are computed server-side and audited; non-participants receive not-found; rate limited",
        schema: engagementReviewsResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "submitReview",
    method: "post",
    path: "/v1/services/engagements/{id}/reviews",
    summary: "Submit a review for a completed engagement within its 14-day window",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: createReviewRequest,
      description:
        "Integer rating 1–5 and optional comment; text cannot carry private evidence references or storage links",
    },
    success: [
      {
        status: 201,
        description:
          "The submitted review; one review per party per completed engagement; hidden from the counterparty until both submit or the window closes; immutable after submission; audit and outbox emitted; non-participants receive not-found; rate limited",
        schema: reviewDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "postReviewResponse",
    method: "post",
    path: "/v1/services/reviews/{reviewId}/response",
    summary: "Post the single immutable response to a revealed review",
    tag: "services",
    audience: ["app"],
    pathParams: ["reviewId"],
    request: {
      schema: createReviewResponseRequest,
      description:
        "Response body; the reviewed party may respond once after the review is revealed; text cannot carry private evidence references",
    },
    success: [
      {
        status: 201,
        description:
          "The immutable response; only the reviewed party to a revealed review can respond; hidden or moderated reviews are not found; duplicate responses conflict; audit and outbox emitted; rate limited",
        schema: reviewResponsePostedResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getRatingSummary",
    method: "get",
    path: "/v1/services/ratings/{accountId}",
    summary: "Read a server-computed aggregate rating for one account",
    tag: "services",
    audience: ["app"],
    pathParams: ["accountId"],
    success: [
      {
        status: 200,
        description:
          "Revealed, non-moderated review count and two-decimal average for the account, computed server-side; zero count and null average when none exist; due reveals are evaluated before aggregation; rate limited",
        schema: ratingSummaryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "moderateReview",
    method: "post",
    path: "/v1/control/services/reviews/{reviewId}/moderation",
    summary: "Hide a review through moderation with a reason and audit",
    tag: "services",
    audience: ["control"],
    pathParams: ["reviewId"],
    request: {
      schema: moderateReviewRequest,
      description: "Moderation reason recorded in the audit trail",
    },
    success: [
      {
        status: 200,
        description:
          "The moderated review; requires admin.dispute.resolve in the control portal; content stays immutable, moderation hides the review from aggregates and public/counterparty views; repeated moderation is a no-op; audit and outbox emitted; rate limited",
        schema: reviewModerationResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "fundEngagement",
    method: "post",
    path: "/v1/services/engagements/{id}/fund",
    summary: "Fund pending milestones from the client's wallet into escrow",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: fundEngagementRequest,
      description:
        "Optional milestoneId to fund one milestone; amount, currency and payer are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "The ledger-derived escrow statement after funding; requires active Hire and KYC tier_1+ (services.engagement.fund), no financial hold and sufficient available balance; only the engagement client can fund; balanced escrow_hold postings and escrow.funded outbox emitted; replay with the same Idempotency-Key returns the original result; rate limited",
        schema: escrowStatementResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "releaseMilestone",
    method: "post",
    path: "/v1/services/engagements/{id}/milestones/{milestoneId}/release",
    summary: "Release one BD-D03-eligible milestone from escrow to the professional",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "milestoneId"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: releaseMilestoneRequest,
      description:
        "Empty body; release authority is server-computed from milestone state and BD-D03",
    },
    success: [
      {
        status: 200,
        description:
          "The ledger-derived escrow statement after release; only the engagement client can trigger a release; the milestone must be client-accepted or past the 7-day auto-release window with no open dispute and a held escrow; balanced escrow_release postings, escrow state released, milestone RELEASED, escrow.released outbox and engagement completion when all milestones are released; replay with the same Idempotency-Key returns the original result; rate limited",
        schema: escrowStatementResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getEscrowStatement",
    method: "get",
    path: "/v1/services/engagements/{id}/escrow",
    summary: "Read the participant escrow and reconciliation statement",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only ledger-derived statement showing escrow in, held, released, refunded and platform fee per milestone and in total; non-participants receive not-found; rate limited",
        schema: escrowStatementResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getServicesEarnings",
    method: "get",
    path: "/v1/services/earnings",
    summary: "Read the caller's server-computed services earnings",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "Caller-only ledger-backed earnings entries with a server-computed gross, fee and net summary; no client calculation; rate limited",
        schema: servicesEarningsViewResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "getServicesEngagementEarnings",
    method: "get",
    path: "/v1/services/engagements/{id}/earnings",
    summary: "Read the professional's server-computed earnings for one engagement",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Professional-only per-engagement earnings showing the server-computed gross, fee and net summary and milestone entries derived from release ledger postings; clients, outsiders and unknown engagements receive not-found; rate limited",
        schema: servicesEngagementEarningsViewResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getServicesWithdrawalEligibility",
    method: "get",
    path: "/v1/services/earnings/withdrawal-eligibility",
    summary: "Read the caller's server-side withdrawal eligibility projection",
    tag: "services",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "Caller-only withdrawal eligibility from KYC tier, verified bound payout destination and financial hold; amount-level limits and balance remain enforced by the shared EP-02 withdrawal path; rate limited",
        schema: servicesWithdrawalEligibilityResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "openServiceDispute",
    method: "post",
    path: "/v1/services/engagements/{id}/disputes",
    summary: "Open a services dispute while the milestone escrow is held",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: openServiceDisputeRequest,
      description:
        "Optional milestoneId on a multi-milestone engagement and the dispute reason; amounts, parties and escrow are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "The opened services dispute linked to an admin case on the existing spine; only an engagement party can open; requires active engagement and full held escrow; milestone moves to DISPUTED and escrow held to disputed; audit and dispute.opened outbox emitted; rate limited",
        schema: serviceDisputeResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listServiceDisputes",
    method: "get",
    path: "/v1/services/engagements/{id}/disputes",
    summary: "List the party's disputes for one engagement",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Party-only list of services disputes for the engagement; non-participants receive not-found; rate limited",
        schema: serviceDisputeListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getServiceDispute",
    method: "get",
    path: "/v1/services/disputes/{id}",
    summary: "Read one party-visible services dispute",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Party-only services dispute view with procedural status, BD-D03 outcome fields and linkage; non-parties receive not-found; rate limited",
        schema: serviceDisputeResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "uploadServiceDisputeEvidence",
    method: "post",
    path: "/v1/services/disputes/{id}/evidence",
    summary: "Record private dispute evidence metadata and issue a signed upload URL",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: serviceEvidenceUploadRequest,
      description: "Declared private evidence file; bytes go directly to the signed upload URL",
    },
    success: [
      {
        status: 201,
        description:
          "A pending private evidence reference linked to the dispute and admin case; party-only; unresolved disputes only; refused when storage is unconfigured; audit emitted; rate limited",
        schema: evidenceUploadResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "listServiceDisputeEvidence",
    method: "get",
    path: "/v1/services/disputes/{id}/evidence",
    summary: "List metadata for a services dispute's private evidence",
    tag: "services",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Party-only evidence metadata without object keys or URLs; non-parties receive not-found; rate limited",
        schema: serviceDisputeEvidenceListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "readServiceDisputeEvidence",
    method: "get",
    path: "/v1/services/disputes/{id}/evidence/{evidenceId}/read",
    summary: "Issue a short-lived signed read for clean dispute evidence",
    tag: "services",
    audience: ["app"],
    pathParams: ["id", "evidenceId"],
    success: [
      {
        status: 200,
        description:
          "A short-lived signed GET for a party to the dispute; evidence must be scanned CLEAN; issuing it writes an audit record; non-parties and unknown evidence receive not-found; rate limited",
        schema: evidenceReadResponse,
      },
    ],
    expected: [404, 409, 429, 503],
  },
  {
    id: "getControlServiceDispute",
    method: "get",
    path: "/v1/control/services/disputes/{id}",
    summary: "Read one services dispute in the control portal",
    tag: "services",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The services dispute with its admin case state, procedural status and BD-D03 outcome; requires admin.case.read or admin.dispute.resolve; rate limited",
        schema: serviceDisputeResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "changeServiceDisputeStatus",
    method: "post",
    path: "/v1/control/services/disputes/{id}/status",
    summary: "Move a services dispute through procedural statuses",
    tag: "services",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: changeServiceDisputeStatusRequest,
      description: "One of OPENED/UNDER_REVIEW/AWAITING_EVIDENCE and a reason",
    },
    success: [
      {
        status: 200,
        description:
          "The updated procedural services dispute; requires admin.dispute.resolve; no resolved status exists; repeated same status is a no-op; audit and dispute.updated outbox emitted when changed; rate limited",
        schema: serviceDisputeResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "requestServiceDisputeOutcome",
    method: "post",
    path: "/v1/control/services/disputes/{id}/outcomes",
    summary: "Request a BD-D03 dispute outcome for dual control",
    tag: "services",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: resolveServiceDisputeRequest,
      description:
        "BD-D03 outcome (full release, full refund or partial split) and reason; amounts are validated against the disputed amount",
    },
    success: [
      {
        status: 201,
        description:
          "A pending approval request on the existing approval spine; requires admin.dispute.resolve; the requester can never approve it; no money moves until a second operator approves; audit and dispute.updated outbox emitted; rate limited",
        schema: approvalRequestViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "decideServiceDisputeOutcome",
    method: "post",
    path: "/v1/control/services/disputes/{id}/outcomes/{requestId}/decide",
    summary: "Approve or reject a services dispute outcome request as a second operator",
    tag: "services",
    audience: ["control"],
    pathParams: ["id", "requestId"],
    request: {
      schema: decideServiceDisputeOutcomeRequest,
      description: "Approve or reject with a reason",
    },
    success: [
      {
        status: 200,
        description:
          "The decided outcome; requires admin.approval.decide and admin.case.approve; self-decision is refused; approval posts the approved release/refund ledger entries, moves escrow and milestone, records earnings for the released portion, completes or cancels the engagement when all milestones are terminal, audits and emits outbox; rejection moves no money; rate limited",
        schema: serviceDisputeOutcomeDecisionResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "openOrderDispute",
    method: "post",
    path: "/v1/market/orders/{id}/disputes",
    summary: "Open a party dispute on an order while escrow is held",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: openCommerceDisputeRequest,
      description: "Dispute reason only; parties, amounts and escrow are server-derived",
    },
    success: [
      {
        status: 201,
        description:
          "The opened commerce dispute linked to an admin case; only the buyer, seller or assigned rider can open; requires a funded held escrow, moves order to DISPUTED and escrow held -> disputed; duplicate opens conflict; audit and dispute.opened outbox emitted; rate limited",
        schema: commerceDisputeResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listOrderDisputes",
    method: "get",
    path: "/v1/market/orders/{id}/disputes",
    summary: "List party-visible disputes for one order",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Party-only list of disputes for the order; non-parties and unknown orders receive not-found; rate limited",
        schema: commerceDisputeListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "openErrandDispute",
    method: "post",
    path: "/v1/errands/{id}/disputes",
    summary: "Open a party dispute on an errand while escrow is held",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: openCommerceDisputeRequest,
      description: "Dispute reason only; parties, amounts and escrow are server-derived",
    },
    success: [
      {
        status: 201,
        description:
          "The opened errand dispute linked to an admin case; only the requester or assigned rider can open; requires a funded held escrow, moves errand to DISPUTED and escrow held -> disputed; duplicate opens conflict; audit and dispute.opened outbox emitted; rate limited",
        schema: commerceDisputeResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listErrandDisputes",
    method: "get",
    path: "/v1/errands/{id}/disputes",
    summary: "List party-visible disputes for one errand",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Party-only list of disputes for the errand; non-parties and unknown errands receive not-found; rate limited",
        schema: commerceDisputeListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getCommerceDispute",
    method: "get",
    path: "/v1/disputes/{id}",
    summary: "Read one party-visible commerce or errand dispute",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Party-only dispute with procedural status, D-04-06 outcome fields and case/delivery linkage; non-parties receive not-found; rate limited",
        schema: commerceDisputeResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "uploadCommerceDisputeEvidence",
    method: "post",
    path: "/v1/disputes/{id}/evidence",
    summary: "Record private dispute evidence metadata and issue a signed upload URL",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: commerceDisputeEvidenceUploadRequest,
      description:
        "Declared private evidence file (PDF/JPEG/PNG, bounded bytes, SHA-256); bytes go directly to the signed upload URL",
    },
    success: [
      {
        status: 201,
        description:
          "A pending private-documents evidence reference linked to the dispute and admin case under retain-and-hold; party-only and unresolved disputes only; audit and dispute.updated outbox emitted; refused when storage is unconfigured; rate limited",
        schema: commerceDisputeEvidenceUploadResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "listCommerceDisputeEvidence",
    method: "get",
    path: "/v1/disputes/{id}/evidence",
    summary: "List metadata for a commerce or errand dispute's private evidence",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Party-only evidence metadata with scan state; never object keys or URLs; non-parties receive not-found; rate limited",
        schema: commerceDisputeEvidenceListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "readCommerceDisputeEvidence",
    method: "get",
    path: "/v1/disputes/{id}/evidence/{evidenceId}/read",
    summary: "Issue a short-lived signed read for clean commerce/errand dispute evidence",
    tag: "disputes",
    audience: ["app"],
    pathParams: ["id", "evidenceId"],
    success: [
      {
        status: 200,
        description:
          "A short-lived signed GET for a party to the dispute; evidence must be scanned CLEAN; issuing it writes an audit record; non-parties and unknown evidence receive not-found; rate limited",
        schema: commerceDisputeEvidenceReadResponse,
      },
    ],
    expected: [404, 409, 429, 503],
  },
  {
    id: "listControlCommerceDisputes",
    method: "get",
    path: "/v1/control/disputes",
    summary: "List commerce and errand disputes in the control portal",
    tag: "disputes",
    audience: ["control"],
    optionalQueryParams: ["activityId", "activityRef", "status", "limit"],
    success: [
      {
        status: 200,
        description:
          "Scoped commerce/errand disputes with admin case state, procedural status and outcome fields; requires admin.case.read or admin.dispute.resolve; optional activityId/activityRef/status filters; rate limited",
        schema: commerceDisputeListResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "getControlCommerceDispute",
    method: "get",
    path: "/v1/control/disputes/{id}",
    summary: "Read one commerce or errand dispute in the control portal",
    tag: "disputes",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The commerce/errand dispute with its admin case state, procedural status, delivery linkage and approved outcome; requires admin.case.read or admin.dispute.resolve; rate limited",
        schema: commerceDisputeResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "changeCommerceDisputeStatus",
    method: "post",
    path: "/v1/control/disputes/{id}/status",
    summary: "Move a commerce/errand dispute through procedural statuses",
    tag: "disputes",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: changeCommerceDisputeStatusRequest,
      description: "One of OPENED/UNDER_REVIEW/AWAITING_EVIDENCE and a reason",
    },
    success: [
      {
        status: 200,
        description:
          "The updated procedural commerce/errand dispute; requires admin.dispute.resolve; no resolved status exists; repeated same status is a no-op; audit and dispute.updated outbox emitted when changed; rate limited",
        schema: commerceDisputeResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "requestCommerceDisputeOutcome",
    method: "post",
    path: "/v1/control/disputes/{id}/outcomes",
    summary: "Request a D-04-06 commerce/errand outcome for dual control",
    tag: "disputes",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: requestCommerceDisputeOutcomeRequest,
      description:
        "Outcome (FULL_RELEASE, FULL_REFUND or PARTIAL_REFUND), reason and, for a partial refund only, the four conserved payout/refund legs; full-outcome amounts are server-derived",
    },
    success: [
      {
        status: 201,
        description:
          "A pending approval request on the existing approval spine; requires admin.dispute.resolve; the requester can never approve it; no money moves until a second operator approves; audit and dispute.updated outbox emitted; rate limited",
        schema: commerceDisputeOutcomeRequestResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "decideCommerceDisputeOutcome",
    method: "post",
    path: "/v1/control/disputes/{id}/outcomes/{requestId}/decide",
    summary: "Approve or reject a commerce/errand dispute outcome as a second operator",
    tag: "disputes",
    audience: ["control"],
    pathParams: ["id", "requestId"],
    request: {
      schema: decideCommerceDisputeOutcomeRequest,
      description: "Approve or reject with a reason",
    },
    success: [
      {
        status: 200,
        description:
          "The decided outcome; requires admin.approval.decide and admin.case.approve; self-decision is refused; approval executes the atomic full release, full refund or partial split across ledger/escrow/settlement/order or errand and audit/outbox; rejection moves no money; rate limited",
        schema: commerceDisputeOutcomeDecisionResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listOrderRatings",
    method: "get",
    path: "/v1/market/orders/{id}/ratings",
    summary: "Read party-visible double-blind rating state for an order",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Order party's own ratings, revealed received ratings, 14-day window state and remaining target roles; non-parties receive not-found; rate limited",
        schema: commerceRatingsViewResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "submitOrderRating",
    method: "post",
    path: "/v1/market/orders/{id}/ratings",
    summary: "Submit a party rating for a completed order",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: createCommerceRatingRequest,
      description:
        "Target role (buyer↔seller, buyer↔rider allowed), integer rating 1–5 and optional public-safe comment; private references/PII, amounts and account ids are rejected",
    },
    success: [
      {
        status: 201,
        description:
          "The immutable submitted rating detail; completed order within the 14-day window and one rating per rater per target role; pair reveal executes when both sides submit; audit and commerce.rating outbox emitted; rate limited",
        schema: commerceRatingDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "respondToOrderRating",
    method: "post",
    path: "/v1/market/ratings/{ratingId}/response",
    summary: "Post one immutable response to a revealed order rating",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["ratingId"],
    request: {
      schema: createCommerceRatingResponseRequest,
      description: "Public-safe response body; private references/PII rejected",
    },
    success: [
      {
        status: 201,
        description:
          "The immutable response from the reviewed party to a revealed rating; one per rating; audit and outbox emitted; rate limited",
        schema: commerceRatingResponseCreatedResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getMarketRatingSummary",
    method: "get",
    path: "/v1/market/ratings/{accountId}",
    summary: "Read server-computed order rating aggregates for an account",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["accountId"],
    success: [
      {
        status: 200,
        description:
          "Server-computed seller/rider/buyer aggregates over revealed, non-moderated order ratings only; no individual rating rows, private data or ranking input; rate limited",
        schema: marketRatingSummaryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "moderateOrderRating",
    method: "post",
    path: "/v1/control/market/ratings/{ratingId}/moderation",
    summary: "Moderate an order rating with a reason",
    tag: "ratings",
    audience: ["control"],
    pathParams: ["ratingId"],
    request: {
      schema: moderateCommerceRatingRequest,
      description: "Moderation reason recorded in audit; required admin.dispute.resolve",
    },
    success: [
      {
        status: 200,
        description:
          "The moderated rating (hidden from aggregates and counterparty projections); content remains immutable; repeated moderation is a no-op; audit and outbox emitted when changed; rate limited",
        schema: commerceRatingResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listErrandRatings",
    method: "get",
    path: "/v1/errands/{id}/ratings",
    summary: "Read party-visible double-blind rating state for an errand",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Requester or assigned rider's own ratings, revealed received ratings, 14-day window state and remaining target roles; non-parties receive not-found; rate limited",
        schema: commerceRatingsViewResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "submitErrandRating",
    method: "post",
    path: "/v1/errands/{id}/ratings",
    summary: "Submit a party rating for a completed errand",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: createCommerceRatingRequest,
      description:
        "Target role (requester↔rider), integer rating 1–5 and optional public-safe comment; private references/PII, amounts and account ids are rejected",
    },
    success: [
      {
        status: 201,
        description:
          "The immutable submitted rating detail; completed errand within the 14-day window and one rating per rater per target role; pair reveal executes when both sides submit; audit and commerce.rating outbox emitted; rate limited",
        schema: commerceRatingDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "respondToErrandRating",
    method: "post",
    path: "/v1/errands/ratings/{ratingId}/response",
    summary: "Post one immutable response to a revealed errand rating",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["ratingId"],
    request: {
      schema: createCommerceRatingResponseRequest,
      description: "Public-safe response body; private references/PII rejected",
    },
    success: [
      {
        status: 201,
        description:
          "The immutable response from the reviewed party to a revealed rating; one per rating; audit and outbox emitted; rate limited",
        schema: commerceRatingResponseCreatedResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getErrandRatingSummary",
    method: "get",
    path: "/v1/errands/ratings/{accountId}",
    summary: "Read server-computed errand rating aggregates for an account",
    tag: "ratings",
    audience: ["app"],
    pathParams: ["accountId"],
    success: [
      {
        status: 200,
        description:
          "Server-computed requester/rider aggregates over revealed, non-moderated errand ratings only; no individual rating rows, private data or ranking input; rate limited",
        schema: errandRatingSummaryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "moderateErrandRating",
    method: "post",
    path: "/v1/control/errands/ratings/{ratingId}/moderation",
    summary: "Moderate an errand rating with a reason",
    tag: "ratings",
    audience: ["control"],
    pathParams: ["ratingId"],
    request: {
      schema: moderateCommerceRatingRequest,
      description: "Moderation reason recorded in audit; required admin.dispute.resolve",
    },
    success: [
      {
        status: 200,
        description:
          "The moderated errand rating (hidden from aggregates and counterparty projections); content remains immutable; repeated moderation is a no-op; audit and outbox emitted when changed; rate limited",
        schema: commerceRatingResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getMyStore",
    method: "get",
    path: "/v1/market/stores/mine",
    summary: "Read the caller's seller store, or null when none exists",
    tag: "market",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "The caller's owned store with its ETag and owner-only pickup address when configured, or null before store creation; drafts and store changes require ownership; rate limited",
        schema: myStoreResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "createStore",
    method: "post",
    path: "/v1/market/stores",
    summary: "Create the caller's seller storefront profile",
    tag: "market",
    audience: ["app"],
    request: {
      schema: createStoreRequest,
      description:
        "Store name, optional public description/category, optional business profile id and optional owner-only pickup address used server-side for delivery distance (never projected publicly); the owner comes from the session; drafts are allowed before seller-lane approval",
    },
    success: [
      {
        status: 201,
        description:
          "The created ACTIVE store with its ETag; requires active market.sell; a business-backed store requires approved business verification, an authorised representative membership and the caller's own business profile; legal name is never projected publicly; audit emitted; rate limited",
        schema: storeResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getStore",
    method: "get",
    path: "/v1/market/stores/{id}",
    summary: "Read one store owned by the caller",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The owner's full store view with its ETag and owner-only pickup address when configured; non-owners receive not-found; rate limited",
        schema: storeResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "updateStore",
    method: "patch",
    path: "/v1/market/stores/{id}",
    summary: "Update an owned storefront profile",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: updateStoreRequest,
      description:
        "Store name, public description, category or owner-only pickup address only; owner, status and business linkage are not client-writable; the pickup address is never projected publicly",
    },
    success: [
      {
        status: 200,
        description:
          "The updated store with its new ETag; requires active market.sell and ownership; optional If-Match; audit emitted; rate limited",
        schema: storeResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listMyProducts",
    method: "get",
    path: "/v1/market/products/mine",
    summary: "List the caller's products, including drafts and archived records",
    tag: "market",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "The caller's up to 100 products newest updated first with their media; drafts remain private to the owner; rate limited",
        schema: productListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "createProduct",
    method: "post",
    path: "/v1/market/products",
    summary: "Create a private product draft with validated taxonomy binding",
    tag: "market",
    audience: ["app"],
    request: {
      schema: createProductRequest,
      description:
        "Title, description, NGN price, weight, optional SKU and taxonomy binding (category, optional subcategory/product type, attributes); seller, store, status and timestamps come from the session and server",
    },
    success: [
      {
        status: 201,
        description:
          "The created DRAFT with its ETag and empty inventory row; requires active market.sell, an owned store and a valid active product taxonomy binding; drafts are allowed before seller-lane approval; audit emitted; rate limited",
        schema: productResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "beginProductMediaUpload",
    method: "post",
    path: "/v1/market/products/media-upload",
    summary: "Validate a public product image and issue a pre-signed public-media PUT",
    tag: "market",
    audience: ["app"],
    request: {
      schema: productMediaUploadRequest,
      description:
        "Allowlisted image content type and declared size only; the bucket, key and URL are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "A pre-signed PUT under the caller's owned public-media/products prefix with mediaKey, expiry and optional CDN URL; requires active market.sell; the upload is registered as owned by the account; unsupported type/size returns 400 and unconfigured storage 503; audit emitted; rate limited",
        schema: productMediaUploadResponse,
      },
    ],
    expected: [400, 403, 429, 503],
  },
  {
    id: "getMyProduct",
    method: "get",
    path: "/v1/market/products/{id}",
    summary: "Read one product owned by the caller, including drafts",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The owner's full product view with media and ETag; drafts are private and non-owners receive not-found; rate limited",
        schema: productResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "updateProduct",
    method: "patch",
    path: "/v1/market/products/{id}",
    summary: "Edit an owned product draft or published product record",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: updateProductRequest,
      description:
        "Partial public product fields and optional taxonomy binding; seller, store, status, stock and timestamps are not client-writable",
    },
    success: [
      {
        status: 200,
        description:
          "The updated product with its new ETag; requires active market.sell and ownership; editing a non-draft product also requires the approved seller-lane capability; optional If-Match; archived products conflict; taxonomy binding is revalidated; audit emitted; rate limited",
        schema: productResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "publishProduct",
    method: "post",
    path: "/v1/market/products/{id}/publish",
    summary: "Publish an owned draft or paused product after seller-lane approval",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The PUBLISHED product with server-stamped publishedAt and ETag; requires active market.sell and an APPROVED seller verification lane, an ACTIVE store and a valid taxonomy binding; optional If-Match; archived products conflict; audit emitted with capability; rate limited",
        schema: productResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "pauseProduct",
    method: "post",
    path: "/v1/market/products/{id}/pause",
    summary: "Pause a published product so it leaves public discovery",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The PAUSED product with its ETag; requires active market.sell and an APPROVED seller verification lane; optional If-Match; only a published product can be paused; audit emitted; rate limited",
        schema: productResponse,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "unpublishProduct",
    method: "post",
    path: "/v1/market/products/{id}/unpublish",
    summary: "Unpublish a published or paused product back to draft",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The DRAFT product with its ETag; requires active market.sell and an APPROVED seller verification lane; optional If-Match; archived products conflict; audit emitted; rate limited",
        schema: productResponse,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "archiveProduct",
    method: "post",
    path: "/v1/market/products/{id}/archive",
    summary: "Archive an owned product; ARCHIVED is terminal",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The ARCHIVED product with its ETag, no longer publicly discoverable; requires active market.sell and ownership; optional If-Match; audit emitted; rate limited",
        schema: productResponse,
      },
    ],
    expected: [403, 404, 409, 429],
  },
  {
    id: "addProductMedia",
    method: "post",
    path: "/v1/market/products/{id}/media",
    summary: "Attach an owned registered public-media upload key to a product",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: addProductMediaRequest,
      description:
        "Owned public-media/products key from the upload registry and optional free position 0-20; block, bucket and URL references are rejected",
    },
    success: [
      {
        status: 201,
        description:
          "The attached product media row with the bumped product ETag; requires active market.sell and product ownership, or the seller-lane capability when the product is not a draft; maximum 10 media per product; private-documents keys and keys owned by another account are refused; audit emitted; rate limited",
        schema: productMediaResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getProductInventory",
    method: "get",
    path: "/v1/market/products/{id}/inventory",
    summary: "Read the owner-visible inventory record for an owned product",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Available and reserved non-negative quantities for the owned product with ETag; non-owners receive not-found; rate limited",
        schema: inventoryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "adjustProductInventory",
    method: "post",
    path: "/v1/market/products/{id}/inventory/adjust",
    summary: "Adjust available stock for an owned product after seller-lane approval",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: adjustInventoryRequest,
      description:
        "Signed quantity delta and an approved adjustment reason only; reserved stock, prices and totals are server-owned",
    },
    success: [
      {
        status: 200,
        description:
          "The updated inventory with ETag; requires active market.sell and an APPROVED seller verification lane and ownership; stock may never go below zero; archived products conflict; audit records before/after quantities and reason; rate limited",
        schema: inventoryResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "browseCatalogueProducts",
    method: "get",
    path: "/v1/market/catalogue/products",
    summary: "Browse published products with deterministic cursor pagination",
    tag: "market",
    audience: ["app"],
    optionalQueryParams: [
      "q",
      "storeId",
      "categoryId",
      "subcategoryId",
      "productTypeId",
      "cursor",
      "limit",
    ],
    success: [
      {
        status: 200,
        description:
          "A page of explicit public product projections from ACTIVE stores ordered by publish time descending then id ascending; excludes drafts/paused/archived products and inactive stores; exposes only allowlisted fields and safe public-media keys; plain server-side substring search with opaque cursor; unknown ranking/placement fields are rejected; rate limited",
        schema: publicProductPageResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "getPublicProduct",
    method: "get",
    path: "/v1/market/catalogue/products/{id}",
    summary: "Read one published product public projection",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The explicit public allowlist for a PUBLISHED product in an ACTIVE store; drafts, paused/archived products and inactive stores are not found; no owner, legal, private or internal stock fields are returned; rate limited",
        schema: publicProductResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "browseCatalogueStores",
    method: "get",
    path: "/v1/market/catalogue/stores",
    summary: "Browse active storefronts with deterministic cursor pagination",
    tag: "market",
    audience: ["app"],
    optionalQueryParams: ["q", "categoryId", "cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "A page of public storefront projections from ACTIVE stores ordered by id descending; no owner account, business profile, legal name or private contact field is returned; plain server-side substring search with opaque cursor; unknown ranking fields are rejected; rate limited",
        schema: publicStorePageResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "getPublicStore",
    method: "get",
    path: "/v1/market/catalogue/stores/{id}",
    summary: "Read one active storefront public projection",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The explicit public storefront allowlist for an ACTIVE store; inactive, closed and unknown stores are not found; no owner, business or legal name is returned; rate limited",
        schema: publicStoreResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getMyCart",
    method: "get",
    path: "/v1/market/cart",
    summary: "Read the caller's active cart with server-derived totals",
    tag: "market",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "The buyer's active cart with current public product prices, safe media key, quantities and server-computed item subtotal, or null when no active cart exists; owner-only by account and RLS; rate limited",
        schema: cartOrNullResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "addCartItem",
    method: "post",
    path: "/v1/market/cart/items",
    summary: "Add a published product to the caller's active cart",
    tag: "market",
    audience: ["app"],
    request: {
      schema: addCartItemRequest,
      description:
        "Published product id and quantity only; price, store, totals and currency are server-derived",
    },
    success: [
      {
        status: 201,
        description:
          "The updated cart; requires active market.buy; creates the active cart lazily; a cart carries one store, at most 50 lines and quantity 1-99; own-store products are refused (SELF_DEALING_FORBIDDEN); prices are current product prices; audit emitted; rate limited",
        schema: cartResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "updateCartItem",
    method: "patch",
    path: "/v1/market/cart/items/{itemId}",
    summary: "Change the quantity of an item in the caller's active cart",
    tag: "market",
    audience: ["app"],
    pathParams: ["itemId"],
    request: {
      schema: updateCartItemRequest,
      description: "Quantity 1-99 only; price and totals stay server-derived",
    },
    success: [
      {
        status: 200,
        description:
          "The updated cart; requires active market.buy and ownership of the active cart; non-owners and unknown items receive not-found; current product price is re-derived; audit emitted; rate limited",
        schema: cartResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "removeCartItem",
    method: "delete",
    path: "/v1/market/cart/items/{itemId}",
    summary: "Remove an item from the caller's active cart",
    tag: "market",
    audience: ["app"],
    pathParams: ["itemId"],
    success: [
      {
        status: 200,
        description:
          "The updated cart; removing the last item clears the cart store binding; requires active market.buy and cart ownership; unknown/foreign items receive not-found; audit emitted; rate limited",
        schema: cartResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "checkoutSummary",
    method: "post",
    path: "/v1/market/cart/checkout",
    summary: "Compute the server-side checkout summary for the caller's cart and delivery address",
    tag: "market",
    audience: ["app"],
    request: {
      schema: checkoutRequest,
      description:
        "Delivery address only; no price, fee, distance, weight, subtotal or total fields are accepted",
    },
    success: [
      {
        status: 200,
        description:
          "The server-computed checkout summary (items, itemSubtotal, deliveryFee, buyerPayment, NGN) using current published prices/stock and effective-dated fee/commission configuration via the ep04-v1 pure engine; requires active market.buy and KYC tier_1+ (market.order.place); missing/ambiguous configuration denies with CONFIGURATION_MISSING; unavailable server distance fails closed (GEO_PROVIDER_UNAVAILABLE); no money moves; rate limited",
        schema: checkoutSummaryResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "placeOrder",
    method: "post",
    path: "/v1/market/orders",
    summary: "Place an idempotent order from the caller's active cart",
    tag: "market",
    audience: ["app"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: placeOrderRequest,
      description:
        "Delivery address only; totals, fees, seller, status and item snapshots are server-derived",
    },
    success: [
      {
        status: 201,
        description:
          "The created buyer-only order detail with immutable order-item snapshots, initial PENDING_PAYMENT status and an append-only order event; cart is marked CHECKED_OUT atomically; no ledger/escrow movement; replay of the same Idempotency-Key and body returns the original order without a second side effect; same key with different body conflicts; self-purchase (SELF_DEALING_FORBIDDEN), unavailable cart lines, insufficient stock and missing configuration are refused; audit emitted; rate limited",
        schema: orderDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "listMyOrders",
    method: "get",
    path: "/v1/market/orders",
    summary: "List the caller's own orders with deterministic cursor pagination",
    tag: "market",
    audience: ["app"],
    optionalQueryParams: ["status", "cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "A page of the buyer's own order summaries newest placed first with opaque cursor; excludes delivery address and items; non-buyers never see another account's orders; rate limited",
        schema: orderPageResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "getMyOrder",
    method: "get",
    path: "/v1/market/orders/{id}",
    summary: "Read one buyer-owned order detail with items and delivery address",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The buyer's own order detail including participant-scoped delivery address and order-item snapshots with ETag; sellers, riders and other accounts receive not-found in this buyer flow; rate limited",
        schema: orderDetailResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "listMyOrderEvents",
    method: "get",
    path: "/v1/market/orders/{id}/events",
    summary: "List append-only status history for a buyer-owned order",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The buyer-owned order's append-only order events oldest first; non-buyers receive not-found; rate limited",
        schema: orderEventListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "cancelMyOrder",
    method: "post",
    path: "/v1/market/orders/{id}/cancel",
    summary: "Cancel a buyer-owned order before dispatch",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: cancelOrderRequest,
      description: "Cancellation reason only; refunds are never client-calculated",
    },
    success: [
      {
        status: 200,
        description:
          "The CANCELLED order detail with ETag and an append-only cancellation event; requires active market.buy and ownership; D-04-06 pre-dispatch cancellation path; exact G0-10 boundary refinement remains with later cancellation/refund tasks; no refund ledger posting is executed here (EP-04-030/033); post-dispatch orders return CANCELLATION_NOT_PERMITTED; audit emitted; rate limited",
        schema: orderDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "fundOrder",
    method: "post",
    path: "/v1/market/orders/{id}/fund",
    summary: "Fund a buyer-owned order into EP-02 escrow",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: fundOrderRequest,
      description:
        "Empty body; payer, amount, currency, split and payee are server-derived from the order snapshot",
    },
    success: [
      {
        status: 201,
        description:
          "The ledger-derived split settlement statement after funding; requires active market.buy and KYC tier_1+ (market.order.place) with open-obligation continuation, no financial hold and sufficient available balance; only the buyer can fund a PENDING_PAYMENT order; balanced escrow_hold postings, escrow held and escrow.split_funded outbox emitted; replay with the same Idempotency-Key returns the original statement; missing/ambiguous configuration or an ineligible known payee denies with no posting; rate limited",
        schema: splitSettlementResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "confirmOrder",
    method: "post",
    path: "/v1/market/orders/{id}/confirm",
    summary: "Confirm a delivered buyer-owned order and release its split",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    optionalHeaders: ["If-Match"],
    request: {
      schema: confirmOrderRequest,
      description: "Empty body; release authority, split, payees and amounts are server-owned",
    },
    success: [
      {
        status: 200,
        description:
          "The COMPLETED order detail with ETag; only the buyer can confirm a DELIVERED order; balanced escrow_release postings split seller payout, rider payout and platform fee atomically, escrow released, escrow.split_released outbox and market.order_completed emitted; an open dispute, ineligible payee, missing/ambiguous configuration or unfunded order denies with no posting; replay on COMPLETED is idempotent; rate limited",
        schema: orderDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getOrderSettlement",
    method: "get",
    path: "/v1/market/orders/{id}/settlement",
    summary: "Read the participant ledger-derived order settlement statement",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only (buyer, seller or assigned rider) ledger-derived statement showing escrow in, held, released, refunded, seller payout, rider payout and platform fee from linked postings; non-participants and unfunded orders receive not-found; rate limited",
        schema: splitSettlementResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "listSellerOrders",
    method: "get",
    path: "/v1/market/seller/orders",
    summary: "List incoming orders for the seller's own store",
    tag: "market",
    audience: ["app"],
    optionalQueryParams: ["status", "cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "A page of the seller's own incoming order summaries newest placed first with opaque cursor; excludes delivery address and items; requires active market.sell + approved seller lane (market.order.fulfil) with open-obligation continuation while the activity is inactive; non-owner data never appears; rate limited",
        schema: orderPageResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "getSellerOrder",
    method: "get",
    path: "/v1/market/seller/orders/{id}",
    summary: "Read one seller-owned order with items, fulfilment and invoice",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The seller-participant order detail with immutable item snapshots, fulfilment status/timestamps, issued invoice (or null), participant-scoped delivery address and ETag; requires selling-store ownership and seller-lane capability; non-owners and other accounts receive not-found; rate limited",
        schema: sellerOrderDetailResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "listSellerOrderEvents",
    method: "get",
    path: "/v1/market/seller/orders/{id}/events",
    summary: "List append-only status history for a seller-owned order",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The seller-owned order's append-only order events oldest first; non-owners receive not-found; rate limited",
        schema: orderEventListResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "acceptSellerOrder",
    method: "post",
    path: "/v1/market/seller/orders/{id}/accept",
    summary: "Accept a paid seller-owned order and reserve stock atomically",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    optionalHeaders: ["If-Match"],
    request: {
      schema: sellerOrderActionRequest,
      description: "Empty body; order status, totals and stock changes are server-owned",
    },
    success: [
      {
        status: 200,
        description:
          "The accepted order detail with fulfilment ACCEPTED and ETag; requires active market.sell + approved seller lane and an ACTIVE own store; only a PAID order can be accepted; stock is conditionally reserved (available -> reserved) with stable CONFLICT on insufficient stock; replay on an already ACCEPTED order is idempotent; unknown fields/status/stock authority rejected; audit/outbox emitted; no money moves; rate limited",
        schema: sellerOrderDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "markSellerOrderReady",
    method: "post",
    path: "/v1/market/seller/orders/{id}/ready",
    summary: "Mark an accepted seller-owned order ready for rider dispatch",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    optionalHeaders: ["If-Match"],
    request: {
      schema: sellerOrderActionRequest,
      description: "Empty body; dispatch assignment remains owned by logistics rider acceptance",
    },
    success: [
      {
        status: 200,
        description:
          "The READY_FOR_DISPATCH order detail with fulfilment READY_FOR_DISPATCH, committed stock and ETag; only an ACCEPTED order with an accepted fulfilment can be marked ready; open obligations remain actionable after Sell activity deactivation (approved seller lane required); emits the dispatch-ready outbox signal for the existing EP-04-020 broadcast path; the seller cannot create or fabricate a rider assignment; audit/outbox emitted; rate limited",
        schema: sellerOrderDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "cancelSellerOrder",
    method: "post",
    path: "/v1/market/seller/orders/{id}/cancel",
    summary: "Cancel a seller-owned order before dispatch with full-refund route and stock release",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    optionalHeaders: ["If-Match"],
    request: {
      schema: cancelOrderRequest,
      description: "Cancellation reason only; refund route and stock release are server-owned",
    },
    success: [
      {
        status: 200,
        description:
          "The CANCELLED order detail with ETag, CANCELLED fulfilment (when present), released stock and an append-only cancellation event; only pre-dispatch PAID/ACCEPTED/READY_FOR_DISPATCH orders can be cancelled; records the D-04-06 FULL_REFUND obligation without posting money (EP-04-030/033) and releases reserved/committed stock idempotently; post-dispatch orders return CANCELLATION_NOT_PERMITTED and route to dispute; audit/outbox emitted; rate limited",
        schema: sellerOrderDetailResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getSellerOrderInvoice",
    method: "get",
    path: "/v1/market/seller/orders/{id}/invoice",
    summary: "Read the immutable server-generated invoice for a seller-owned order",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The immutable server-generated order invoice with reference, NGN item subtotal, delivery fee and buyer payment matching the order snapshot and ETag; requires active market.sell + approved seller lane (market.invoice.issue) and own-store order; non-owners/no invoice receive not-found; rate limited",
        schema: orderInvoiceResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "issueSellerOrderInvoice",
    method: "post",
    path: "/v1/market/seller/orders/{id}/invoice",
    summary: "Issue an idempotent immutable invoice/reference for a seller-owned order",
    tag: "market",
    audience: ["app"],
    pathParams: ["id"],
    optionalHeaders: ["If-Match"],
    request: {
      schema: sellerOrderActionRequest,
      description: "Empty body; reference and totals are server-generated from the order snapshot",
    },
    success: [
      {
        status: 200,
        description:
          "The issued immutable order invoice and order invoiceReference with ETag; requires active market.sell + approved seller lane (market.invoice.issue) and own-store paid order; reference is deterministic server-generated (INV-<order UUID hex>), totals come only from the server order snapshot (NGN); repeated issue returns the original invoice without a second audit/outbox event; append-only invoice and immutable invoiceReference enforced in the database; no ledger posting; audit/outbox emitted; rate limited",
        schema: orderInvoiceResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "createErrand",
    method: "post",
    path: "/v1/errands",
    summary: "Create an errand draft for the caller",
    tag: "errands",
    audience: ["app"],
    request: {
      schema: createErrandRequest,
      description:
        "Title, description, pickup/drop-off addresses and weight only; status, owner, fee, distance and assignment are server-derived",
    },
    success: [
      {
        status: 201,
        description:
          "The owner-scoped errand draft in DRAFT status with safe pickup/drop-off areas derived server-side; requires active errands.request (errands.request.create); no fee/distance quoted until review/submit; audit and outbox emitted; rate limited",
        schema: errandResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "listMyErrands",
    method: "get",
    path: "/v1/errands",
    summary: "List the caller's own errands with deterministic cursor pagination",
    tag: "errands",
    audience: ["app"],
    optionalQueryParams: ["status", "cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "A page of the requester's own errand summaries newest first with opaque cursor; summaries omit exact addresses, contact details and descriptions; non-owners never see another account's errands; rate limited",
        schema: errandPageResponse,
      },
    ],
    expected: [400, 429],
  },
  {
    id: "getMyErrand",
    method: "get",
    path: "/v1/errands/{id}",
    summary: "Read one requester-owned errand detail",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The requester-owned errand detail with participant-scoped addresses, server quote fields and ETag; another account receives not-found; rate limited",
        schema: errandResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "reviewMyErrand",
    method: "get",
    path: "/v1/errands/{id}/review",
    summary: "Compute the server-side review and fee quote for an errand draft",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Server-computed review summary with geodesic distance, delivery fee and rider payout from the platform GeoProvider and effective-dated configuration via the ep04-v1 pure engine; owner-only draft only; unknown fields/client authority rejected; missing configuration denies CONFIGURATION_MISSING; geo failure fails closed GEO_PROVIDER_UNAVAILABLE; no mutation; rate limited",
        schema: errandReviewResponse,
      },
    ],
    expected: [404, 409, 429, 503],
  },
  {
    id: "updateErrandDraft",
    method: "patch",
    path: "/v1/errands/{id}",
    summary: "Edit a requester-owned errand draft",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: updateErrandDraftRequest,
      description:
        "Only optional title, description, pickup/drop-off addresses and weight; status, owner, fee, distance and assignment are server-owned",
    },
    success: [
      {
        status: 200,
        description:
          "The updated DRAFT errand detail with ETag; owner-only with optional If-Match; non-drafts and assigned/completed requests refuse editing; requires active errands.request; audit and outbox emitted; rate limited",
        schema: errandResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "submitErrand",
    method: "post",
    path: "/v1/errands/{id}/submit",
    summary: "Submit a reviewed errand draft into the shared request pool",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: submitErrandRequest,
      description: "Empty body; status, quote and pool visibility are server-owned",
    },
    success: [
      {
        status: 200,
        description:
          "The SUBMITTED errand detail with server-computed distance, delivery fee, rider payout and ETag; requires active errands.request and ownership; replay on an already SUBMITTED errand returns it idempotently; missing configuration denies CONFIGURATION_MISSING and geo failure fails closed; audit/event/outbox emitted; rate limited",
        schema: errandResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "cancelErrand",
    method: "post",
    path: "/v1/errands/{id}/cancel",
    summary: "Cancel a requester-owned errand before provider assignment",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: cancelErrandRequest,
      description:
        "Cancellation reason only; refund route is server-recorded and no client refund/status field is accepted",
    },
    success: [
      {
        status: 200,
        description:
          "The CANCELLED errand detail with ETag, reason and append-only event; DRAFT records NOT_REQUIRED and SUBMITTED records FULL_REFUND route under D-04-06 (no money moves; EP-04-033 executes); assigned/in-progress/delivered/completed requests return CANCELLATION_NOT_PERMITTED; owner-only; audit/outbox emitted; rate limited",
        schema: errandResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "confirmErrandCompletion",
    method: "post",
    path: "/v1/errands/{id}/confirm",
    summary: "Confirm completion of a delivered requester-owned errand",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: confirmErrandCompletionRequest,
      description: "Empty body; completion confirmation is server-recorded",
    },
    success: [
      {
        status: 200,
        description:
          "The COMPLETED errand detail with ETag and immediate release route recorded under D-04-06; owner-only; only DELIVERED can be confirmed; no ledger/payout posting is executed here (EP-04-030/033); audit/event/outbox emitted; rate limited",
        schema: errandResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "fundErrand",
    method: "post",
    path: "/v1/errands/{id}/fund",
    summary: "Fund a requester-owned errand quote into EP-02 escrow",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: fundErrandRequest,
      description:
        "Empty body; payer, quoted fee, currency, split and payee are server-derived from the errand snapshot",
    },
    success: [
      {
        status: 201,
        description:
          "The ledger-derived split settlement statement after funding; requires active errands.request with open-obligation continuation, no financial hold and sufficient available balance; only the requester can fund a SUBMITTED/ASSIGNED/IN_PROGRESS/DELIVERED errand; balanced escrow_hold postings, escrow held and escrow.split_funded outbox emitted; replay with the same Idempotency-Key returns the original statement; missing/ambiguous configuration or an ineligible known rider denies with no posting; rate limited",
        schema: splitSettlementResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getErrandSettlement",
    method: "get",
    path: "/v1/errands/{id}/settlement",
    summary: "Read the participant ledger-derived errand settlement statement",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only (requester or assigned rider) ledger-derived statement showing escrow in, held, released, refunded, rider payout and platform fee from linked postings; non-participants and unfunded errands receive not-found; rate limited",
        schema: splitSettlementResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "listMyErrandEvents",
    method: "get",
    path: "/v1/errands/{id}/events",
    summary: "List append-only status history for a requester-owned errand",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The requester-owned errand's append-only events oldest first; no exact address/contact details; non-owners receive not-found; rate limited",
        schema: errandEventListResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getErrandLifecycle",
    method: "get",
    path: "/v1/errands/{id}/lifecycle",
    summary: "Read an errand participant's lifecycle, status history and release eligibility",
    tag: "errands",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only minimal errand lifecycle for the requester or assigned rider/provider: status, safe areas/weight/quote, timestamps, D-04-06 release eligibility (AWAITING_COMPLETION/AWAITING_WINDOW with 48-hour autoReleaseAt/AUTO_RELEASE_DUE after delivery completion, or CONFIRMED immediate on requester confirmation; dispute blocks it) and append-only status history; never exact addresses, contacts, description or cancellation reason; non-participants and unknown ids receive not-found; no money moves (release execution belongs to EP-04-030/033); rate limited",
        schema: errandLifecycleResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getMyProviderProfile",
    method: "get",
    path: "/v1/logistics/provider/profile",
    summary: "Read the caller's own logistics provider profile",
    tag: "logistics",
    audience: ["app"],
    success: [
      {
        status: 200,
        description:
          "The caller's own provider profile with ETag, or null when no profile has been created; requires an active logistics.provide activity; account identity is session-derived and non-owner data is never addressable; rate limited",
        schema: myProviderProfileResponse,
      },
    ],
    expected: [403, 429],
  },
  {
    id: "createProviderProfile",
    method: "post",
    path: "/v1/logistics/provider/profile",
    summary: "Create the caller's logistics provider profile",
    tag: "logistics",
    audience: ["app"],
    request: {
      schema: upsertProviderProfileRequest,
      description:
        "Display name, service area label, transport type and availability only; account, active status, lanes, KYC, eligibility, score and payout fields are server-owned",
    },
    success: [
      {
        status: 201,
        description:
          "The created owner-scoped provider profile with server-owned active status, ETag and an append-only initial availability event; requires active logistics.provide; one profile per account; audit emitted in-transaction; rate limited",
        schema: providerProfileResponse,
      },
    ],
    expected: [400, 403, 409, 429],
  },
  {
    id: "updateProviderProfile",
    method: "patch",
    path: "/v1/logistics/provider/profile",
    summary: "Update the caller's logistics provider profile",
    tag: "logistics",
    audience: ["app"],
    optionalHeaders: ["If-Match"],
    request: {
      schema: upsertProviderProfileRequest,
      description:
        "Full profile fields only; account, active status, lanes, KYC, eligibility and payout fields are rejected",
    },
    success: [
      {
        status: 200,
        description:
          "The updated provider profile with ETag and optional If-Match; owner-only null profile returns not-found; availability changes append a status event; requires active logistics.provide; audit emitted in-transaction; rate limited",
        schema: providerProfileResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "updateProviderAvailability",
    method: "patch",
    path: "/v1/logistics/provider/profile/availability",
    summary: "Update the caller's provider availability state",
    tag: "logistics",
    audience: ["app"],
    optionalHeaders: ["If-Match"],
    request: {
      schema: updateProviderAvailabilityRequest,
      description:
        "Availability only; status, account, lane, KYC, eligibility and payout fields are server-owned",
    },
    success: [
      {
        status: 200,
        description:
          "The provider profile with updated availability, ETag and append-only availability event; idempotent on the same state; owner-only; requires active logistics.provide; audit emitted in-transaction; rate limited",
        schema: providerProfileResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "browseRequestPool",
    method: "get",
    path: "/v1/logistics/request-pool",
    summary: "Browse the shared logistics request pool as an eligible provider",
    tag: "logistics",
    audience: ["app"],
    optionalQueryParams: ["kind", "cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "A deterministic cursor page of pool-safe delivery and errand requests ordered by createdAt ascending then id; requires active logistics.provide (matrix logistics.pool.browse) plus approved identity and logistics lanes and KYC tier_1+; excludes the viewer's own requests and assigned/cancelled/completed requests; exposes only allowlisted fields with no contact details, exact addresses, account identifiers or coordinates; missing eligibility returns a denial without dispatch data; rate limited",
        schema: requestPoolResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "broadcastDispatch",
    method: "post",
    path: "/v1/logistics/dispatch",
    summary: "Broadcast a ready order or submitted errand to eligible providers",
    tag: "logistics",
    audience: ["app"],
    request: {
      schema: createDispatchRequest,
      description:
        "Request context type and id only; radius, candidate/provider identity, eligibility, distance, fee, priority and ranking fields are server-owned or rejected",
    },
    success: [
      {
        status: 200,
        description:
          "The owner-safe deterministic ep04-v1 broadcast summary (ranked/excluded/offered counts and offer expiry) without ranked provider identifiers or exact addresses; requires the caller to own a dispatch-eligible order/errand; unapproved or unavailable providers are excluded; geo outage fails closed (GEO_PROVIDER_UNAVAILABLE) and no eligible provider returns DISPATCH_UNAVAILABLE; offers/audit/outbox are recorded in-transaction; rate limited",
        schema: dispatchBroadcastResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "listMyAssignments",
    method: "get",
    path: "/v1/logistics/assignments",
    summary: "List dispatch offers and assignments addressed to the caller",
    tag: "logistics",
    audience: ["app"],
    optionalQueryParams: ["status", "limit", "cursor"],
    success: [
      {
        status: 200,
        description:
          "Assignments offered or assigned to the authenticated provider only, newest offer first; cursor is the last returned assignment id for stable pagination; requires active logistics.provide plus approved identity/logistics lanes and KYC tier_1+ for offers/pool visibility, while G0-09 continuation returns only the caller's own non-offered assignments with approved lanes after activity deactivation; non-participants see nothing; rate limited",
        schema: assignmentListResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "getMyAssignment",
    method: "get",
    path: "/v1/logistics/assignments/{id}",
    summary: "Read one dispatch offer or assignment addressed to the caller",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The authenticated provider's own assignment with server timestamps; assignments addressed to another account return not-found; requires provider pool visibility; rate limited",
        schema: assignmentResponse,
      },
    ],
    expected: [403, 404, 429],
  },
  {
    id: "acceptAssignment",
    method: "post",
    path: "/v1/logistics/assignments/{id}/accept",
    summary: "Accept a dispatch offer as the addressed eligible provider",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: acceptAssignmentRequest,
      description:
        "Empty body; provider identity, eligibility, payout destination, request state and timestamps are server-owned and rejected if supplied",
    },
    success: [
      {
        status: 200,
        description:
          "The accepted assignment after revalidating logistics.assignment.accept eligibility, radius/service-area/transport and request state in one transaction; requires Idempotency-Key and replays the original response for the same key and body while same key with a different body conflicts; concurrent acceptance yields exactly one winner and the other receives ASSIGNMENT_ALREADY_ACCEPTED; replay by the same provider is idempotent; competing offers are cancelled; self-accept and non-participants are denied; audit/outbox emitted in-transaction; geo outage fails closed; rate limited",
        schema: assignmentResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "getDeliveryByAssignment",
    method: "get",
    path: "/v1/logistics/deliveries/assignment/{assignmentId}",
    summary: "Read the delivery for one assigned order or errand as a participant",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["assignmentId"],
    success: [
      {
        status: 200,
        description:
          "The one delivery for the accepted assignment with staged status, ordered safe-label stops, legs and timestamps; only the buyer/requester and assigned rider may read; non-participants receive not-found; no exact addresses, contacts or coordinates; rate limited",
        schema: deliveryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getDelivery",
    method: "get",
    path: "/v1/logistics/deliveries/{id}",
    summary: "Read one delivery as the buyer/requester or assigned rider",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The participant-scoped delivery with ordered stops, legs and server timestamps; non-participants receive not-found; no exact address/contact data; rate limited",
        schema: deliveryResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "getDeliveryConfirmationCode",
    method: "get",
    path: "/v1/logistics/deliveries/{id}/confirmation-code",
    summary: "Read the recipient-only proof-of-delivery confirmation code",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "The D-04-11 6-digit confirmation code for the buyer/requester while the delivery is active and unused; terminal deliveries return null; the assigned rider and all other accounts receive not-found; Cache-Control no-store; the code is never returned in delivery/event/proof projections, audit, outbox or notifications; issuing the view is audited without the code; requires configured confirmation key; rate limited",
        schema: deliveryConfirmationCodeResponse,
      },
    ],
    expected: [404, 429, 503],
  },
  {
    id: "progressDelivery",
    method: "post",
    path: "/v1/logistics/deliveries/{id}/progress",
    summary: "Progress a delivery through staged rider-only actions",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: progressDeliveryRequest,
      description:
        "One approved progress action (PICK_UP, START_TRANSIT, ARRIVE) and optional stop selector only; status, timestamps, rider, stops, proof and money fields are server-owned or rejected",
    },
    success: [
      {
        status: 200,
        description:
          "The updated delivery after the assigned rider's legal staged transition; requires Idempotency-Key and replays the original delivery for the same key and body while same key with a different body conflicts; arrival marks the next ordered stop ARRIVED and out-of-order stops are refused with DELIVERY_STOP_OUT_OF_ORDER; active logistics.provide (G0-09 open-obligation continuation allowed) plus approved identity/logistics lanes required; audit and outbox emitted in-transaction; non-rider participant is forbidden and non-participants receive not-found; rate limited",
        schema: deliveryResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "completeDeliveryStop",
    method: "post",
    path: "/v1/logistics/deliveries/{id}/stops/complete",
    summary: "Complete the next ordered delivery stop as the assigned rider",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: completeDeliveryStopRequest,
      description:
        "The delivery stop id to complete only; status, timestamps, stop ordering and actor are server-controlled",
    },
    success: [
      {
        status: 200,
        description:
          "The updated delivery with the current ordered stop marked COMPLETED after it was ARRIVED; requires Idempotency-Key and replays the original delivery for the same key and body; completing a later stop first fails with DELIVERY_STOP_OUT_OF_ORDER; rider-only; audit and outbox emitted in-transaction; non-participants receive not-found; rate limited",
        schema: deliveryResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "completeDelivery",
    method: "post",
    path: "/v1/logistics/deliveries/{id}/complete",
    summary: "Complete an arrived delivery with private proof and recipient confirmation code",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    requiredHeaders: ["Idempotency-Key"],
    request: {
      schema: completeDeliveryRequest,
      description:
        "Recipient-supplied 6-digit confirmationCode, optional proof note and optional unique CLEAN proof photo ids (1-5 JPEG/PNG) only; completion timestamp, rider, status, timing, release authority, code hash and scan state are server-owned and rejected",
    },
    success: [
      {
        status: 200,
        description:
          "The delivery marked DELIVERED with completion timestamp feeding later 48-hour release eligibility; requires Idempotency-Key and replays the original response for the same key and body while same key with a different body conflicts; requires ARRIVED status, every ordered stop COMPLETED, at least one CLEAN JPEG/PNG private proof photo (1-5, selected ids must all be CLEAN) and the recipient-supplied confirmation code verified against the stored keyed hash; wrong, locked or malformed codes return a generic VALIDATION_FAILED refusal with no attempt/secret disclosure; five failed attempts commit a 15-minute lock; pending/infected/failed evidence and legacy PDF evidence are refused; the code is consumed and invalidated on completion/failure/cancellation; audit and outbox emit no code or hash; no ledger/payout posting; rider-only; rate limited",
        schema: deliveryResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "listDeliveryEvents",
    method: "get",
    path: "/v1/logistics/deliveries/{id}/events",
    summary: "List append-only delivery tracking events as a participant",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    optionalQueryParams: ["cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "Participant-only append-only tracking events in increasing sequence order (minimised status/stop-sequence payload, no exact address/contact/coordinates); cursor is the last returned event id; non-participants receive not-found; rate limited",
        schema: trackingEventListResponse,
      },
    ],
    expected: [400, 404, 429],
  },
  {
    id: "uploadProofOfDelivery",
    method: "post",
    path: "/v1/logistics/deliveries/{id}/proof-of-delivery",
    summary: "Record private proof-of-delivery metadata and issue a signed upload URL",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    request: {
      schema: proofOfDeliveryUploadRequest,
      description:
        "Declared private photo contentType (image/jpeg or image/png), sizeBytes and sha256 only; bucket, object key, URL, scan state, uploader and bytes are server-owned or rejected",
    },
    success: [
      {
        status: 201,
        description:
          "A PENDING private-documents photo reference and a short-lived pre-signed PUT plus declared metadata; JPEG/PNG only, 1-5 active/clean photos per delivery with a hard 15-attempt lifetime upload cap per delivery (D-04-11; failed/infected rows are retained without consuming a slot); assigned rider only (active complete capability with G0-09 continuation and approved identity/logistics lanes); refused when storage is unconfigured; object key/bucket/URL never stored in the response payload or audit; rate limited",
        schema: evidenceUploadResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429, 503],
  },
  {
    id: "getProofOfDelivery",
    method: "get",
    path: "/v1/logistics/deliveries/{id}/proof-of-delivery",
    summary: "Read proof-of-delivery metadata as a participant",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Participant-only proof-of-delivery metadata (optional note, up to fifteen retained JPEG/PNG upload-attempt metadata entries with scan states and recorded timestamp; at most five active/clean photo slots; failed/infected retained rows do not consume slots); never object keys, bucket URLs, plaintext codes, hashes or file bytes; non-participants receive not-found; rate limited",
        schema: proofOfDeliveryViewResponse,
      },
    ],
    expected: [404, 429],
  },
  {
    id: "readProofOfDelivery",
    method: "get",
    path: "/v1/logistics/deliveries/{id}/proof-of-delivery/{evidenceId}/read",
    summary: "Issue a short-lived signed read for clean private proof-of-delivery evidence",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["id", "evidenceId"],
    success: [
      {
        status: 200,
        description:
          "A short-lived signed private-documents GET for a participant (buyer/requester or assigned rider) bound to the stored content type and attachment disposition; issuing it writes an audit row without URL or key; evidence that is not scanned CLEAN conflicts and non-participants or foreign evidence receive not-found; refused when storage is unconfigured; rate limited",
        schema: evidenceReadResponse,
      },
    ],
    expected: [403, 404, 409, 429, 503],
  },
  {
    id: "openTrackingStream",
    method: "get",
    path: "/v1/logistics/tracking/stream/{contextType}/{contextId}",
    summary: "Open a participant-authorised SSE tracking stream for an order, errand or delivery",
    tag: "logistics",
    audience: ["app"],
    pathParams: ["contextType", "contextId"],
    optionalQueryParams: ["cursor"],
    optionalHeaders: ["Last-Event-ID"],
    success: [
      {
        status: 200,
        description:
          "Server-Sent Events stream (text/event-stream): initial `: connected` comment, optional `: heartbeat` comments and `event: tracking` frames whose `id` is the tracking event UUID and whose JSON `data` is the strict allowlisted TrackingEvent (id, contextType, contextId, deliveryId, sequence, eventType, deliveryStatus, stopSequence, occurredAt only; no labels/addresses/contacts/coordinates or PII). Cursor (`cursor` query or standard Last-Event-ID header, agreeing when both are present) is validated inside the requested context and replayed from the append-only delivery event store with no gaps/duplicates; in-memory wake hints never replace the database replay. Participant authorisation derives buyer/requester and assigned rider/provider from the order/errand/delivery records; non-participants receive not-found before the stream opens. Bounded heartbeat/poll/timeout, event-count/frame-size and per-account/IP connection and open-rate limits apply; stream open is audited as logistics.tracking_stream_opened; no separate realtime stack or vendor is used; rate limited",
        schema: trackingStreamResponse,
        contentType: "text/event-stream",
      },
    ],
    expected: [400, 404, 429],
  },
  {
    id: "getMerchantSalesAnalytics",
    method: "get",
    path: "/v1/market/analytics",
    summary: "Read seller-only merchant sales analytics for the caller's store",
    tag: "market",
    audience: ["app"],
    queryParams: ["from", "to"],
    optionalQueryParams: ["cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "Caller-owned store sales summary for the bounded UTC period: per-status order counts and total orders from own-store orders placed in the period; gross sales (item subtotal), seller fees and net payout reconciled to released seller split allocations and wallet ledger postings; deterministic best-seller page (units sold, gross sales, snapshot title) from released orders' order items with an opaque keyset cursor; strict period/cursor/limit validation; no other-account data, address/contact PII, client calculation, ranking or AI; rate limited",
        schema: merchantSalesSummaryResponse,
      },
    ],
    expected: [400, 404, 429],
  },
  {
    id: "getRiderPerformance",
    method: "get",
    path: "/v1/logistics/performance",
    summary: "Read caller-only rider performance and completed-delivery metrics",
    tag: "logistics",
    audience: ["app"],
    queryParams: ["from", "to"],
    optionalQueryParams: ["cursor", "limit"],
    success: [
      {
        status: 200,
        description:
          "Caller-owned rider performance for the bounded UTC period: completed delivered deliveries and on-time deliveries/rate from recorded assignment-acceptance and delivery-completion timestamps using the documented 24-hour delivery SLA rule (no ETA/AI); current lifetime rating count and average combined exactly from D-04-09 revealed non-moderated order/errand rider ratings; period total earnings reconciled to released rider split allocations and wallet ledger postings; deterministic completed-delivery breakdown with an opaque keyset cursor (no addresses/contacts/proof metadata/other-account data); strict period/cursor/limit validation; caller with no provider profile receives not-found; rate limited",
        schema: riderPerformanceSummaryResponse,
      },
    ],
    expected: [400, 404, 429],
  },
  {
    id: "getEngineeringOverview",
    method: "get",
    path: "/v1/control/engineering/overview",
    summary: "Read the read-only engineering inventory, advisories and monitoring health",
    tag: "audit",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "A read-only snapshot for a caller holding admin.engineering.read: component installations, latest registry release observations, advisory matches, bounded decision/evidence records, bounded read-only GitHub release/deployment evidence, source health, recent sync runs and job leases. updateAvailable is null when the state is unknown; decisions and release evidence are informational only and expose no installation, deployment or automated update action",
        schema: engineeringOverviewResponse,
      },
    ],
    expected: [403, 429],
  },
  {
    id: "requestEngineeringDecision",
    method: "post",
    path: "/v1/control/engineering/decisions",
    summary: "Request an engineering update decision or risk acceptance",
    tag: "audit",
    audience: ["control"],
    request: {
      schema: createEngineeringDecisionRequest,
      description:
        "Action type, current component version, optional target version/advisory code and rationale",
    },
    success: [
      {
        status: 201,
        description:
          "A pending engineering decision bound to the existing maker-checker approval engine; requires admin.engineering.request, captures a server-side evidence snapshot and does not install or deploy anything",
        schema: engineeringDecisionViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "decideEngineeringDecision",
    method: "post",
    path: "/v1/control/engineering/decisions/{approvalRequestId}/decide",
    summary: "Approve or reject an engineering decision request",
    tag: "audit",
    audience: ["control"],
    pathParams: ["approvalRequestId"],
    request: {
      schema: decideEngineeringDecisionRequest,
      description: "Decision and reason; the approver must be a different administrator",
    },
    success: [
      {
        status: 200,
        description:
          "The decided engineering decision. Requires admin.approval.decide and admin.engineering.decide; self-decision is refused; the record is a governance decision only, never a deployment or installation",
        schema: engineeringDecisionViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listSecurityEvents",
    method: "get",
    path: "/v1/control/security/events",
    summary: "Read bounded recent security events",
    tag: "security",
    audience: ["control"],
    optionalQueryParams: ["limit", "cursor", "source", "category", "severity", "correlationId"],
    success: [
      {
        status: 200,
        description:
          "A bounded, newest-first page of minimised security events for a caller holding admin.security.read with an opaque cursor for continuation; support and public callers are refused; the read is audited in platform.audit_log",
        schema: securityEventListResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "listSecurityDefenseRules",
    method: "get",
    path: "/v1/control/security/defense/rules",
    summary: "Read the approved deterministic defensive rule catalogue",
    tag: "security",
    audience: ["control"],
    success: [
      {
        status: 200,
        description:
          "The append-only approved deterministic rule catalogue for a caller holding admin.security.read; rules are activation-priority ordered, read-only and carry no execution side effect",
        schema: securityDefenseRuleListResponse,
      },
    ],
    expected: [403, 429],
  },
  {
    id: "listSecurityDefenseActions",
    method: "get",
    path: "/v1/control/security/defense/actions",
    summary: "Read bounded recent deterministic defensive action decisions",
    tag: "security",
    audience: ["control"],
    optionalQueryParams: ["limit", "cursor", "ruleKey"],
    success: [
      {
        status: 200,
        description:
          "Bounded newest-first deterministic defensive action audit with opaque cursor continuation for a caller holding admin.security.read; no raw network identifier or secret is exposed and non-observed results remain truthfully unknown pending an approved enforcement adapter",
        schema: securityDefenseActionListResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "listSecurityInvestigations",
    method: "get",
    path: "/v1/control/security/investigations",
    summary: "Read bounded registered ỌGBỌ́N investigation runs",
    tag: "security",
    audience: ["control"],
    optionalQueryParams: ["limit", "cursor", "status"],
    success: [
      {
        status: 200,
        description:
          "Bounded newest-first registered deterministic ỌGBỌ́N (ogbon) investigation runs with opaque cursor continuation for a caller holding admin.security.read; provider state is truthfully reported and no AI execution is performed",
        schema: investigationRunListResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "registerSecurityInvestigation",
    method: "post",
    path: "/v1/control/security/investigations",
    summary: "Register an evidence-linked ỌGBỌ́N investigation run",
    tag: "security",
    audience: ["control"],
    request: {
      schema: registerInvestigationRequest,
      description: "Existing event ids, active clean evidence ids, optional case id and reason",
    },
    success: [
      {
        status: 201,
        description:
          "A registered ogbon investigation run linked to validated existing events/active clean evidence; requires admin.security.investigate; provider is truthfully not_configured when no approved AI provider is configured and no external AI call is made",
        schema: investigationRunViewResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "getSecurityInvestigation",
    method: "get",
    path: "/v1/control/security/investigations/{id}",
    summary: "Read one registered ỌGBỌ́N investigation run",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "One registered ogbon investigation run with read-only tool policy, truthful provider state and latest report version; requires admin.security.read and is audited",
        schema: investigationRunViewResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "listSecurityInvestigationReports",
    method: "get",
    path: "/v1/control/security/investigations/{id}/reports",
    summary: "Read immutable validated report versions for an investigation",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Bounded newest-first validated ỌGBỌ́N investigation report versions with evidence references, report digest and supersede history; requires admin.security.read and is audited",
        schema: investigationReportListResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "submitSecurityInvestigationReport",
    method: "post",
    path: "/v1/control/security/investigations/{id}/reports",
    summary: "Validate and store an immutable ỌGBỌ́N investigation report version",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: submitInvestigationReportRequest,
      description:
        "Structured investigation report separating facts, hypotheses, unknowns and attacker-objective assessment with evidence references",
    },
    success: [
      {
        status: 201,
        description:
          "A new immutable validated report version linked to active clean evidence already registered on the run, with canonical SHA-256 digest and supersede history; requires admin.security.investigate and never executes AI or actions",
        schema: investigationReportViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listSecurityInvestigationReviews",
    method: "get",
    path: "/v1/control/security/investigations/{id}/reviews",
    summary: "Read immutable independent ÒYE review records for an investigation",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Bounded newest-first immutable ÒYE (oye) independent review records with decisions, evidence references, review digest, bounded round and escalation state for a caller holding admin.security.read; read-only and audited; no AI execution is performed",
        schema: investigationReviewListResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "submitSecurityOyeReview",
    method: "post",
    path: "/v1/control/security/investigations/{id}/reviews",
    summary: "Validate and append an immutable ÒYE independent review",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: submitOyeReviewRequest,
      description:
        "Reviewed report version and structured independent review with exact ACCEPTED / NEEDS REVISION / REJECTED decision, attacker-assessment review, validated findings, challenges, missing evidence, required corrections and residual risks",
    },
    success: [
      {
        status: 201,
        description:
          "A new immutable ÒYE independent review record linked to the latest validated report version and active clean run evidence, with an exact evidence set covered by the canonical SHA-256 review digest, bounded round and deterministic escalation; requires both admin.security.review and admin.security.read, separation from the report submitter and run registrant, rejects stale reports, blocks further report versions after a terminal ACCEPTED/REJECTED decision and never executes AI or actions",
        schema: investigationReviewViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listSecurityIncidents",
    method: "get",
    path: "/v1/control/security/incidents",
    summary: "Read bounded security incident records with deterministic workflow state",
    tag: "security",
    audience: ["control"],
    optionalQueryParams: ["limit", "cursor", "state"],
    success: [
      {
        status: 200,
        description:
          "Bounded newest-first security-owned incident records with candidate and validated classification/severity, linked event/evidence/case/run references, current lifecycle state and cycle for a caller holding admin.security.read; audited and rate limited",
        schema: securityIncidentListResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "createSecurityIncident",
    method: "post",
    path: "/v1/control/security/incidents",
    summary: "Create a security incident in DETECTED state",
    tag: "security",
    audience: ["control"],
    request: {
      schema: createSecurityIncidentRequest,
      description:
        "Existing security event ids, optional active clean evidence ids, optional case/run ids, candidate classification/severity and reason; no AI or external instruction is accepted",
    },
    success: [
      {
        status: 201,
        description:
          "A new security-owned incident in DETECTED state with appended NULL -> DETECTED transition; requires both admin.security.workflow and admin.security.read; validates references; never invokes AI, notification or external systems",
        schema: securityIncidentViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "getSecurityIncident",
    method: "get",
    path: "/v1/control/security/incidents/{id}",
    summary: "Read one security incident record",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "One security incident with candidate and separately recorded validated values, linked references, current state and cycle; requires admin.security.read; audited and rate limited",
        schema: securityIncidentViewResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "listSecurityIncidentTransitions",
    method: "get",
    path: "/v1/control/security/incidents/{id}/transitions",
    summary: "Read paginated append-only workflow transition history for an incident",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    optionalQueryParams: ["limit", "cursor"],
    success: [
      {
        status: 200,
        description:
          "Paginated ordered append-only transition history with from/to state, actor, reason, linked report/review references, verification reference and correlation id; requires admin.security.read; audited and rate limited",
        schema: securityIncidentTransitionListResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "transitionSecurityIncident",
    method: "post",
    path: "/v1/control/security/incidents/{id}/transitions",
    summary: "Apply one allowed deterministic security incident state transition",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: transitionSecurityIncidentRequest,
      description:
        "Target lifecycle state, reason, optional report/review/run references, evidence references for evidence preservation, verification reference for remediation/resolution/closure and optional validated classification/severity; invalid transitions, stale/reused reports or reviews and manual override of review-derived transitions are rejected",
    },
    success: [
      {
        status: 200,
        description:
          "The updated incident with one appended immutable transition row. Manual workflow transitions require admin.security.workflow and admin.security.read; investigation report completion requires admin.security.investigate; review-decision transitions require admin.security.review and bind to the latest validated report and OYE review decision. The 3-round bound is enforced, rejection/exhaustion requires human escalation, closure/reopen preserves history and no AI, notification or external state advances the incident.",
        schema: securityIncidentViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "requestSecurityRemediationIssue",
    method: "post",
    path: "/v1/control/security/incidents/{id}/remediation-issues",
    summary: "Request a deterministic GitHub remediation issue for an accepted incident finding",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 201,
        description:
          "An idempotent durable remediation issue request with a deterministic screened payload bound to the accepted report/review; requires admin.security.remediation and admin.security.read; audited and rate limited; no synchronous GitHub call is made (the restricted worker creates/links the issue)",
        schema: remediationIssueRequestViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listSecurityRemediationIssues",
    method: "get",
    path: "/v1/control/security/incidents/{id}/remediation-issues",
    summary: "Read remediation issue requests and linked GitHub status for an incident",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "Newest-first bounded remediation issue requests with attempts/status/error visibility and linked GitHub issue references; requires admin.security.read; audited and rate limited",
        schema: remediationIssueRequestListResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "getSecurityRemediationIssue",
    method: "get",
    path: "/v1/control/security/remediation-issues/{issueId}",
    summary: "Read one remediation issue request with its immutable attempt history",
    tag: "security",
    audience: ["control"],
    pathParams: ["issueId"],
    success: [
      {
        status: 200,
        description:
          "One remediation issue request and bounded append-only attempt history; requires admin.security.read; audited and rate limited",
        schema: remediationIssueRequestDetailResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "retrySecurityRemediationIssue",
    method: "post",
    path: "/v1/control/security/remediation-issues/{issueId}/retry",
    summary:
      "Requeue a pending or failed remediation issue request for another bounded worker attempt",
    tag: "security",
    audience: ["control"],
    pathParams: ["issueId"],
    success: [
      {
        status: 200,
        description:
          "The requeued remediation issue request; only pending/failed requests can be retried; prior attempts are preserved; requires admin.security.remediation and admin.security.read; audited and rate limited; no synchronous GitHub call is made",
        schema: remediationIssueRequestViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
  {
    id: "listSecurityEvidence",
    method: "get",
    path: "/v1/control/security/evidence",
    summary: "Read bounded security evidence metadata",
    tag: "security",
    audience: ["control"],
    optionalQueryParams: ["limit", "cursor", "status"],
    success: [
      {
        status: 200,
        description:
          "Bounded private R2 evidence metadata with an opaque cursor for continuation for a caller holding admin.security.read; storage keys are omitted; scan and supersede state are reported truthfully; every returned record gets an append-only metadata_read access entry and the read is audited",
        schema: securityEvidenceListResponse,
      },
    ],
    expected: [400, 403, 429],
  },
  {
    id: "getSecurityEvidence",
    method: "get",
    path: "/v1/control/security/evidence/{id}",
    summary: "Read one security evidence metadata record",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    success: [
      {
        status: 200,
        description:
          "One security evidence metadata record for a caller holding admin.security.read; records an append-only security.evidence_access metadata_read row and a platform.audit_log entry; no object bytes are returned",
        schema: securityEvidenceViewResponse,
      },
    ],
    expected: [400, 403, 404, 429],
  },
  {
    id: "registerSecurityEvidence",
    method: "post",
    path: "/v1/control/security/evidence",
    summary: "Register private security evidence metadata",
    tag: "security",
    audience: ["control"],
    request: {
      schema: registerSecurityEvidenceRequest,
      description:
        "Private security/ storage key, file metadata, SHA-256 digest, classification, retention class, legal hold, optional source references and reason",
    },
    success: [
      {
        status: 201,
        description:
          "New quarantined security evidence metadata awaiting ClamAV scanning; requires admin.security.manage; the original metadata is immutable, the MIME type must be in the security evidence allowlist and no delete path exists",
        schema: securityEvidenceViewResponse,
      },
    ],
    expected: [400, 403, 409, 429],
  },
  {
    id: "beginSecurityEvidenceUpload",
    method: "post",
    path: "/v1/control/security/evidence/upload",
    summary: "Create security evidence metadata and issue a private upload URL",
    tag: "security",
    audience: ["control"],
    request: {
      schema: securityEvidenceUploadRequest,
      description:
        "File metadata, approved MIME type, SHA-256 digest, classification, retention class, legal hold, optional source references and reason",
    },
    success: [
      {
        status: 201,
        description:
          "New quarantined metadata plus a short-lived private R2 pre-signed PUT URL bound to the generated security/ key and declared content type; requires admin.security.manage and configured private storage; the API never handles evidence bytes",
        schema: securityEvidenceUploadResponse,
      },
    ],
    expected: [400, 403, 409, 429, 503],
  },
  {
    id: "supersedeSecurityEvidence",
    method: "post",
    path: "/v1/control/security/evidence/{id}/supersede",
    summary: "Mark security evidence superseded by a clean replacement",
    tag: "security",
    audience: ["control"],
    pathParams: ["id"],
    request: {
      schema: supersedeSecurityEvidenceRequest,
      description: "Clean replacement evidence id and reason",
    },
    success: [
      {
        status: 200,
        description:
          "The clean active replacement carrying the supersede link; an active or quarantined original is retained as superseded; requires admin.security.manage",
        schema: securityEvidenceViewResponse,
      },
    ],
    expected: [400, 403, 404, 409, 429],
  },
]
