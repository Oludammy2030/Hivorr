import type { PortalId } from "@hivorr/shared"
import type { z } from "zod"

import {
  accountActionResponse,
  accountNoteListResponse,
  accountNoteViewResponse,
  accountReasonRequest,
  accountTimelineListResponse,
  activityListResponse,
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
  financialTraceResponse,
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
} from "../contracts/schemas"

export type ApiAudience = PortalId | "public"
export type ApiMethod = "get" | "post" | "patch" | "delete"

export interface ApiSuccessResponse {
  readonly status: number
  readonly description: string
  readonly schema?: z.ZodType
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
    | "messaging"
    | "notifications"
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
          "One inbox across activities: only threads where the caller is a participant, newest activity first; non-participants never see a thread; rate limited",
        schema: messageThreadListResponse,
      },
    ],
    expected: [429],
  },
  {
    id: "createMessagingThread",
    method: "post",
    path: "/v1/messaging/threads",
    summary: "Open or return the context-scoped thread for a job, engagement, milestone or dispute",
    tag: "messaging",
    audience: ["app"],
    request: {
      schema: createMessageThreadRequest,
      description:
        "Context type and context id only; participants are derived server-side and never accepted from the client",
    },
    success: [
      {
        status: 201,
        description:
          "The context thread with exactly two derived participants; existing thread is returned for the same context; non-parties receive not-found; audit emitted; rate limited",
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
          "The sent message; participant-only; replay with the same Idempotency-Key and body returns the original message; same key with a different body conflicts; audit and message.received outbox emitted; rate limited",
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
]
