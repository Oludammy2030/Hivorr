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
]
