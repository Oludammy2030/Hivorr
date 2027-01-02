// AUTO-GENERATED from openapi/openapi.json by server/src/openapi/client.ts.
// Do not edit by hand. Run `pnpm openapi:generate`.

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    correlationId?: string
  }
}

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string
  readonly correlationId?: string

  constructor(status: number, body: ApiErrorBody) {
    super(body.error.message)
    this.name = "ApiClientError"
    this.status = status
    this.code = body.error.code
    if (body.error.correlationId) this.correlationId = body.error.correlationId
  }
}

export interface HivorrClientOptions {
  readonly baseUrl: string
  readonly fetch?: typeof globalThis.fetch
  readonly credentials?: RequestCredentials
}

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"

function queryString(values: Record<string, string | undefined> | undefined): string {
  if (values === undefined) return ""
  const parts: string[] = []
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    }
  }
  return parts.length === 0 ? "" : `?${parts.join("&")}`
}

export type HealthResponse = { "status": "ok"; "service": "hivorr-api"; "version": "v1"; "environment": "development" | "test" | "staging" | "production"; "releaseSha": string | null; "releaseDigest": string | null; "time": string }

export type HealthLiveResponse = { "status": "ok"; "service": "hivorr-api"; "version": "v1"; "environment": "development" | "test" | "staging" | "production"; "releaseSha": string | null; "releaseDigest": string | null; "time": string }

export type HealthReadyResponse = { "status": "ready" | "not_ready"; "service": "hivorr-api"; "environment"?: string; "releaseSha"?: string | null; "time"?: string; "checks": { "configuration": "ok"; "database": "ok" | "unavailable" } }

export type RegisterRequest = { "email": string; "password": string; "displayName"?: string }

export type RegisterResponse = { "accountId": string; "userId": string; "email": string }

export type RequestPasswordResetRequest = { "email": string }

export type RequestPasswordResetResponse = void

export type CompletePasswordResetRequest = { "token": string; "password": string }

export type CompletePasswordResetResponse = void

export type RequestEmailVerificationResponse = void

export type CompleteEmailVerificationRequest = { "token": string }

export type CompleteEmailVerificationResponse = void

export type SignInRequest = { "email": string; "password": string }

export type SignInResponse = { "sessionId": string; "accountId": string; "userId": string; "email": string; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "expiresAt": string; "idleExpiresAt": string } | { "mfaRequired": true; "challengeToken": string; "expiresAt": string }

export type VerifyMfaRequest = { "challengeToken": string; "code": string }

export type VerifyMfaResponse = { "sessionId": string; "accountId": string; "userId": string; "email": string; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "expiresAt": string; "idleExpiresAt": string }

export type EnrollTotpResponse = { "factorId": string; "secret": string; "otpauthUri": string }

export type ConfirmTotpRequest = { "factorId": string; "code": string }

export type ConfirmTotpResponse = { "recoveryCodes": (string)[] }

export type StepUpRequest = { "code": string }

export type StepUpResponse = { "sessionId": string; "accountId": string; "userId": string; "email": string; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "expiresAt": string; "idleExpiresAt": string }

export type RefreshResponse = { "sessionId": string; "accountId": string; "userId": string; "email": string; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "expiresAt": string; "idleExpiresAt": string }

export type SessionResponse = { "sessionId": string; "accountId": string; "userId": string; "email": string; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "expiresAt": string; "idleExpiresAt": string; "account": { "id": string; "email": string; "displayName": string | null; "status": string }; "activities": ({ "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "ACTIVE" | "RESTRICTED" | "SUSPENDED" })[]; "capabilities": ("session.read" | "profile.read.self" | "profile.update.self" | "activity.activate" | "activity.deactivate" | "market.catalog.browse" | "market.cart.manage" | "market.order.place" | "market.order.cancel" | "market.order.dispute" | "services.job.post" | "services.job.post.business" | "services.application.review" | "services.engagement.fund" | "services.job.apply" | "services.service.publish" | "services.engagement.deliver" | "services.earnings.receive" | "errands.request.create" | "errands.request.cancel" | "errands.request.track" | "market.product.draft" | "market.product.publish" | "market.inventory.manage" | "market.order.fulfil" | "market.invoice.issue" | "market.earnings.receive" | "logistics.pool.browse" | "logistics.assignment.accept" | "logistics.delivery.progress" | "logistics.delivery.complete" | "logistics.earnings.receive" | "business.create" | "business.verification.submit" | "business.update" | "wallet.read" | "wallet.withdraw" | "wallet.payout_account.bind" | "wallet.convert" | "messaging.thread.read" | "messaging.message.send" | "notification.read" | "admin.verification.review" | "admin.payment.review" | "admin.dispute.resolve" | "admin.account.suspend" | "admin.configuration.write" | "admin.configuration.read" | "admin.audit.read" | "admin.grant.read" | "admin.grant.manage" | "admin.user.read" | "admin.user.manage" | "admin.role.read" | "admin.role.manage" | "admin.case.read" | "admin.case.assign" | "admin.case.investigate" | "admin.case.recommend" | "admin.case.approve" | "admin.evidence.read" | "admin.report.read" | "admin.report.export" | "admin.engineering.read" | "admin.engineering.request" | "admin.engineering.decide" | "admin.security.read" | "admin.security.manage" | "admin.security.investigate" | "admin.security.review" | "admin.security.workflow" | "admin.security.remediation" | "admin.partner.read" | "admin.partner.manage" | "staff.support.handle" | "partner.referral.read" | "platform.engineering.access" | "lab.access" | "lab.project.read" | "lab.project.write" | "lab.asset.publish" | "lab.template.manage" | "grow.access" | "grow.research.run" | "grow.campaign.manage" | "grow.connection.manage")[]; "kycTier": "tier_0" | "tier_1" | "tier_2" | "tier_3" }

export type ListSessionsResponse = ({ "sessionId": string; "current": boolean; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "deviceName": string | null; "createdAt": string; "lastSeenAt": string; "idleExpiresAt": string; "expiresAt": string; "mfaSatisfied": boolean })[]

export type RevokeOtherSessionsResponse = { "revoked": number }

export type RevokeSessionResponse = void

export type SignOutResponse = void

export type ListActivitiesResponse = ({ "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "INACTIVE" | "ACTIVE" | "RESTRICTED" | "SUSPENDED" })[]

export type ActivateActivityResponse = { "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "INACTIVE" | "ACTIVE" | "RESTRICTED" | "SUSPENDED" }

export type DeactivateActivityResponse = { "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "INACTIVE" | "ACTIVE" | "RESTRICTED" | "SUSPENDED" }

export type ListHubModulesResponse = ({ "id": "lab" | "grow"; "displayName": string; "description": string; "iconToken": string; "accentToken": string; "routeBase": string; "availability": "available" | "needs_activation" | "ineligible" | "hidden"; "surface": "hub" | "contextual_only" | "both"; "ordering": number })[]

export type ListAuditResponse = ({ "id": string; "occurredAt": string; "actorType": string; "actorId": string | null; "actorAudience": string | null; "environment": string; "action": string; "targetType": string | null; "targetId": string | null; "beforeSummary": { [key: string]: unknown } | null; "afterSummary": { [key: string]: unknown } | null; "correlationId": string | null; "sessionId"?: string | null; "reason"?: string | null; "approvalReference"?: string | null; "actorDisplayName"?: string | null; "actorEmail"?: string | null; "actorRoleKeys"?: (string)[]; "actorRoleScopes"?: ({ "roleKey": string; "scopeType"?: string | null; "scopeId"?: string | null })[]; "capability"?: string | null })[]

export type ListUsersResponse = ({ "id": string; "accountId": string; "email": string; "displayName": string | null; "status": string; "emailVerified": boolean; "confirmedFactors": number; "createdAt": string })[]

export type ControlAuthorityResponse = { "grants": ({ "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null })[]; "roles": (string)[]; "permissions": (string)[]; "deniedPermissions": (string)[]; "capabilities": ("session.read" | "profile.read.self" | "profile.update.self" | "activity.activate" | "activity.deactivate" | "market.catalog.browse" | "market.cart.manage" | "market.order.place" | "market.order.cancel" | "market.order.dispute" | "services.job.post" | "services.job.post.business" | "services.application.review" | "services.engagement.fund" | "services.job.apply" | "services.service.publish" | "services.engagement.deliver" | "services.earnings.receive" | "errands.request.create" | "errands.request.cancel" | "errands.request.track" | "market.product.draft" | "market.product.publish" | "market.inventory.manage" | "market.order.fulfil" | "market.invoice.issue" | "market.earnings.receive" | "logistics.pool.browse" | "logistics.assignment.accept" | "logistics.delivery.progress" | "logistics.delivery.complete" | "logistics.earnings.receive" | "business.create" | "business.verification.submit" | "business.update" | "wallet.read" | "wallet.withdraw" | "wallet.payout_account.bind" | "wallet.convert" | "messaging.thread.read" | "messaging.message.send" | "notification.read" | "admin.verification.review" | "admin.payment.review" | "admin.dispute.resolve" | "admin.account.suspend" | "admin.configuration.write" | "admin.configuration.read" | "admin.audit.read" | "admin.grant.read" | "admin.grant.manage" | "admin.user.read" | "admin.user.manage" | "admin.role.read" | "admin.role.manage" | "admin.case.read" | "admin.case.assign" | "admin.case.investigate" | "admin.case.recommend" | "admin.case.approve" | "admin.evidence.read" | "admin.report.read" | "admin.report.export" | "admin.engineering.read" | "admin.engineering.request" | "admin.engineering.decide" | "admin.security.read" | "admin.security.manage" | "admin.security.investigate" | "admin.security.review" | "admin.security.workflow" | "admin.security.remediation" | "admin.partner.read" | "admin.partner.manage" | "staff.support.handle" | "partner.referral.read" | "platform.engineering.access" | "lab.access" | "lab.project.read" | "lab.project.write" | "lab.asset.publish" | "lab.template.manage" | "grow.access" | "grow.research.run" | "grow.campaign.manage" | "grow.connection.manage")[] }

export type OwnGrantsResponse = { "grants": ({ "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null })[]; "capabilities": ("session.read" | "profile.read.self" | "profile.update.self" | "activity.activate" | "activity.deactivate" | "market.catalog.browse" | "market.cart.manage" | "market.order.place" | "market.order.cancel" | "market.order.dispute" | "services.job.post" | "services.job.post.business" | "services.application.review" | "services.engagement.fund" | "services.job.apply" | "services.service.publish" | "services.engagement.deliver" | "services.earnings.receive" | "errands.request.create" | "errands.request.cancel" | "errands.request.track" | "market.product.draft" | "market.product.publish" | "market.inventory.manage" | "market.order.fulfil" | "market.invoice.issue" | "market.earnings.receive" | "logistics.pool.browse" | "logistics.assignment.accept" | "logistics.delivery.progress" | "logistics.delivery.complete" | "logistics.earnings.receive" | "business.create" | "business.verification.submit" | "business.update" | "wallet.read" | "wallet.withdraw" | "wallet.payout_account.bind" | "wallet.convert" | "messaging.thread.read" | "messaging.message.send" | "notification.read" | "admin.verification.review" | "admin.payment.review" | "admin.dispute.resolve" | "admin.account.suspend" | "admin.configuration.write" | "admin.configuration.read" | "admin.audit.read" | "admin.grant.read" | "admin.grant.manage" | "admin.user.read" | "admin.user.manage" | "admin.role.read" | "admin.role.manage" | "admin.case.read" | "admin.case.assign" | "admin.case.investigate" | "admin.case.recommend" | "admin.case.approve" | "admin.evidence.read" | "admin.report.read" | "admin.report.export" | "admin.engineering.read" | "admin.engineering.request" | "admin.engineering.decide" | "admin.security.read" | "admin.security.manage" | "admin.security.investigate" | "admin.security.review" | "admin.security.workflow" | "admin.security.remediation" | "admin.partner.read" | "admin.partner.manage" | "staff.support.handle" | "partner.referral.read" | "platform.engineering.access" | "lab.access" | "lab.project.read" | "lab.project.write" | "lab.asset.publish" | "lab.template.manage" | "grow.access" | "grow.research.run" | "grow.campaign.manage" | "grow.connection.manage")[] }

export type ListGrantsResponse = ({ "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null })[]

export type CreateGrantRequest = { "email": string; "grantType": "admin" | "staff" | "partner" | "platform_engineering"; "scope": string; "departmentKey"?: string; "reason"?: string; "expiresAt"?: string }

export type CreateGrantResponse = { "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null }

export type RevokeGrantResponse = { "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null }

export type ListDepartmentsResponse = ({ "key": string; "name": string })[]

export type SetGrantDepartmentRequest = { "departmentKey": string; "reason"?: string }

export type SetGrantDepartmentResponse = { "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null }

export type ListStaffResponse = ({ "id": string; "userId": string; "email": string; "displayName": string | null; "jobTitle": string | null; "departmentKey": string | null; "departmentName": string | null; "engagementStatus": string; "startedOn": string | null; "endedOn": string | null; "confirmedFactors": number; "createdAt": string })[]

export type CreateStaffInviteRequest = { "email": string; "deliveryEmail"?: string; "departmentKey"?: string; "jobTitle"?: string; "reason": string }

export type CreateStaffInviteResponse = { "id": string; "email": string; "deliveryEmail"?: string; "departmentKey": string | null; "expiresAt": string; "token": string; "emailSent"?: boolean }

export type AttachStaffProfileRequest = { "email": string; "departmentKey"?: string; "jobTitle"?: string; "reason": string }

export type AttachStaffProfileResponse = { "userId": string; "staffProfileId": string; "email": string; "departmentKey": string | null }

export type SuspendStaffRequest = { "reason": string }

export type SuspendStaffResponse = { "userId": string; "engagementStatus": string; "sessionsRevoked": number; "grantsRevoked": number; "permissionGrantsRevoked"?: number }

export type ReactivateStaffRequest = { "reason": string }

export type ReactivateStaffResponse = { "userId": string; "engagementStatus": string; "sessionsRevoked": number; "grantsRevoked": number; "permissionGrantsRevoked"?: number }

export type OffboardStaffRequest = { "reason": string }

export type OffboardStaffResponse = { "userId": string; "engagementStatus": string; "sessionsRevoked": number; "grantsRevoked": number; "permissionGrantsRevoked"?: number }

export type SetStaffDepartmentRequest = { "departmentKey": string; "reason": string }

export type SetStaffDepartmentResponse = { "userId": string; "departmentKey": string | null }

export type StaffInviteDetailsResponse = { "email": string; "jobTitle": string | null; "departmentKey": string | null; "expiresAt": string }

export type AcceptStaffInviteRequest = { "token": string; "password": string; "displayName"?: string }

export type AcceptStaffInviteResponse = { "email": string }

export type ListRolesResponse = ({ "key": string; "name": string; "description"?: string | null; "system": boolean; "permissions"?: (string)[]; "activeAssignments"?: number })[]

export type ListRoleAssignmentsResponse = ({ "id": string; "userId": string; "email": string; "displayName"?: string | null; "roleKey": string; "roleName": string; "scopeType": string; "scopeId"?: string | null; "expiresAt"?: string | null; "revokedAt"?: string | null; "createdAt": string; "grantedBy"?: string | null; "reason"?: string | null })[]

export type AssignRoleRequest = { "email": string; "roleKey": string; "scopeType": "platform" | "department" | "organisation"; "scopeId"?: string; "expiresAt"?: string; "reason"?: string }

export type AssignRoleResponse = { "id": string; "userId": string; "email": string; "displayName"?: string | null; "roleKey": string; "roleName": string; "scopeType": string; "scopeId"?: string | null; "expiresAt"?: string | null; "revokedAt"?: string | null; "createdAt": string; "grantedBy"?: string | null; "reason"?: string | null }

export type ListRoleScopeTargetsResponse = ({ "id": string; "name": string })[]

export type ListAssignableStaffResponse = ({ "userId": string; "email": string; "displayName"?: string | null; "departmentKey"?: string | null; "departmentName"?: string | null })[]

export type RevokeRoleRequest = { "reason"?: string }

export type RevokeRoleResponse = { "id": string; "userId": string; "email": string; "displayName"?: string | null; "roleKey": string; "roleName": string; "scopeType": string; "scopeId"?: string | null; "expiresAt"?: string | null; "revokedAt"?: string | null; "createdAt": string; "grantedBy"?: string | null; "reason"?: string | null }

export type ListAccessDenialsResponse = ({ "id": string; "userId": string; "email": string; "displayName"?: string | null; "permissionKey": string; "scopeType"?: string | null; "scopeId"?: string | null; "reason": string; "expiresAt"?: string | null; "createdAt": string; "createdBy"?: string | null; "revokedAt"?: string | null; "revokedReason"?: string | null })[]

export type CreateAccessDenialRequest = { "email": string; "permissionKey": string; "scopeType": "platform" | "department" | "organisation"; "scopeId"?: string; "expiresAt"?: string; "reason"?: string }

export type CreateAccessDenialResponse = { "id": string; "userId": string; "email": string; "displayName"?: string | null; "permissionKey": string; "scopeType"?: string | null; "scopeId"?: string | null; "reason": string; "expiresAt"?: string | null; "createdAt": string; "createdBy"?: string | null; "revokedAt"?: string | null; "revokedReason"?: string | null }

export type RevokeAccessDenialRequest = { "reason"?: string }

export type RevokeAccessDenialResponse = { "id": string; "userId": string; "email": string; "displayName"?: string | null; "permissionKey": string; "scopeType"?: string | null; "scopeId"?: string | null; "reason": string; "expiresAt"?: string | null; "createdAt": string; "createdBy"?: string | null; "revokedAt"?: string | null; "revokedReason"?: string | null }

export type SuspendAccountRequest = { "reason"?: string }

export type SuspendAccountResponse = { "userId": string; "status": string; "sessionsRevoked": number; "grantsRevoked": number; "rolesRevoked": number }

export type ReactivateAccountRequest = { "reason"?: string }

export type ReactivateAccountResponse = { "userId": string; "status": string; "sessionsRevoked": number; "grantsRevoked": number; "rolesRevoked": number }

export type CloseAccountRequest = { "reason"?: string }

export type CloseAccountResponse = { "userId": string; "status": string; "sessionsRevoked": number; "grantsRevoked": number; "rolesRevoked": number } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RevokeUserSessionsRequest = { "reason"?: string }

export type RevokeUserSessionsResponse = { "userId": string; "status": string; "sessionsRevoked": number; "grantsRevoked": number; "rolesRevoked": number }

export type ListAccountNotesResponse = ({ "id": string; "body": string; "authorName"?: string | null; "authorEmail"?: string | null; "createdAt": string })[]

export type AddAccountNoteRequest = { "body": string }

export type AddAccountNoteResponse = { "id": string; "body": string; "authorName"?: string | null; "authorEmail"?: string | null; "createdAt": string }

export type AccountTimelineResponse = ({ "occurredAt": string; "action": string; "reason"?: string | null; "actorName"?: string | null; "actorEmail"?: string | null })[]

export type ListApprovalsResponse = ({ "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName"?: string | null; "requesterEmail"?: string | null; "createdAt": string; "decidedAt"?: string | null })[]

export type CreateApprovalRequest = { "actionType": string; "targetType": string; "targetId": string; "reason"?: string }

export type CreateApprovalResponse = { "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName"?: string | null; "requesterEmail"?: string | null; "createdAt": string; "decidedAt"?: string | null }

export type DecideApprovalRequest = { "decision": "approve" | "reject"; "reason"?: string }

export type DecideApprovalResponse = { "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName"?: string | null; "requesterEmail"?: string | null; "createdAt": string; "decidedAt"?: string | null }

export type RequestCaseDecisionRequest = { "outcome": string; "reason"?: string }

export type RequestCaseDecisionResponse = { "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName"?: string | null; "requesterEmail"?: string | null; "createdAt": string; "decidedAt"?: string | null }

export type ListVerificationQueueResponse = ({ "caseId": string; "reference": string; "title": string; "lane": string; "reviewStatus": string; "caseStatus": string; "priority": string; "subjectType"?: string | null; "subjectId"?: string | null; "assigneeEmail"?: string | null; "evidenceCount"?: number; "createdAt": string })[]

export type GetVerificationReviewDetailResponse = { "caseId": string; "reference": string; "title": string; "description"?: string | null; "lane": string; "reviewStatus": string; "caseStatus": string; "priority": string; "severity": string; "outcome"?: string | null; "closureReason"?: string | null; "assigneeName"?: string | null; "assigneeEmail"?: string | null; "createdAt": string; "closedAt"?: string | null; "decidedAt"?: string | null; "decisionReason"?: string | null; "decidedByName"?: string | null; "decidedByEmail"?: string | null; "submission"?: { "id": string; "state": string; "reasonCode"?: string | null; "submittedAt"?: string | null; "decidedAt"?: string | null; "frozenAt"?: string | null; "requestedKycTier"?: string | null } | null; "applicant"?: { "accountId": string; "accountStatus": string; "legalName"?: string | null; "displayName"?: string | null; "locale"?: string | null; "timezone"?: string | null; "currentKycTier": string; "userDisplayName"?: string | null; "email"?: string | null; "phone"?: string | null; "userStatus"?: string | null; "emailVerifiedAt"?: string | null; "phoneVerifiedAt"?: string | null; "business"?: { "tradingName": string; "legalName": string; "registrationNumber": string; "jurisdiction"?: string | null } | null } | null; "evidence": ({ "id": string; "source": "submission" | "case"; "docKind"?: string | null; "fileName"?: string | null; "contentType"?: string | null; "sizeBytes"?: number | null; "sha256"?: string | null; "scanState"?: string | null; "evidenceStatus"?: string | null; "uploadedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadReviewVerificationEvidenceResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RequestVerificationOverrideRequest = { "requestedState": "APPROVED" | "REJECTED"; "reason": string }

export type RequestVerificationOverrideResponse = { "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName"?: string | null; "requesterEmail"?: string | null; "createdAt": string; "decidedAt"?: string | null }

export type RecordVerificationDecisionRequest = { "decision": "approve" | "reject" | "request_information"; "reason"?: string }

export type RecordVerificationDecisionResponse = { "caseId": string; "reference": string; "title": string; "lane": string; "reviewStatus": string; "caseStatus": string; "priority": string; "subjectType"?: string | null; "subjectId"?: string | null; "assigneeEmail"?: string | null; "evidenceCount"?: number; "createdAt": string }

export type ListPartnersResponse = ({ "id": string; "legalName": string; "tradingName"?: string | null; "category"?: string | null; "country"?: string | null; "status": string; "representatives"?: number; "agreements"?: number; "createdAt": string })[]

export type CreatePartnerRequest = { "legalName": string; "tradingName"?: string; "category"?: string; "country"?: string; "reason"?: string }

export type CreatePartnerResponse = { "id": string; "legalName": string; "tradingName"?: string | null; "category"?: string | null; "country"?: string | null; "status": string; "representatives"?: number; "agreements"?: number; "createdAt": string }

export type SetPartnerStatusRequest = { "status": "active" | "suspended" | "terminated"; "reason"?: string }

export type SetPartnerStatusResponse = { "id": string; "legalName": string; "tradingName"?: string | null; "category"?: string | null; "country"?: string | null; "status": string; "representatives"?: number; "agreements"?: number; "createdAt": string }

export type ListPartnerRepresentativesResponse = ({ "id": string; "userId": string; "email": string; "displayName"?: string | null; "role": string; "effectiveFrom": string; "effectiveTo"?: string | null })[]

export type AddPartnerRepresentativeRequest = { "email": string; "role": "owner" | "admin" | "member" | "viewer"; "reason"?: string }

export type AddPartnerRepresentativeResponse = { "id": string; "userId": string; "email": string; "displayName"?: string | null; "role": string; "effectiveFrom": string; "effectiveTo"?: string | null }

export type PartnerOrganisationsResponse = ({ "organisationId": string; "legalName": string; "tradingName"?: string | null; "status": string; "role": string; "effectiveFrom": string })[]

export type ListCasesResponse = ({ "id": string; "reference": string; "caseType": string; "title": string; "description"?: string | null; "priority": string; "severity": string; "status": string; "queueKey"?: string | null; "assigneeId"?: string | null; "assigneeName"?: string | null; "assigneeEmail"?: string | null; "departmentName"?: string | null; "createdAt": string; "updatedAt": string; "closedAt"?: string | null })[]

export type CreateCaseRequest = { "caseType": "support" | "complaint" | "dispute" | "investigation" | "incident" | "verification_review" | "financial_exception" | "security_incident" | "staff_conduct" | "partner_conduct"; "title": string; "description"?: string; "priority": "low" | "normal" | "high" | "urgent"; "severity": "low" | "medium" | "high" | "critical"; "queueKey"?: string; "reason"?: string }

export type CreateCaseResponse = { "id": string; "reference": string; "caseType": string; "title": string; "description"?: string | null; "priority": string; "severity": string; "status": string; "queueKey"?: string | null; "assigneeId"?: string | null; "assigneeName"?: string | null; "assigneeEmail"?: string | null; "departmentName"?: string | null; "createdAt": string; "updatedAt": string; "closedAt"?: string | null }

export type ListCaseEventsResponse = ({ "id": string; "eventType": string; "summary": string; "actorName"?: string | null; "actorEmail"?: string | null; "occurredAt": string })[]

export type AddCaseEventRequest = { "summary": string }

export type AddCaseEventResponse = { "id": string; "eventType": string; "summary": string; "actorName"?: string | null; "actorEmail"?: string | null; "occurredAt": string }

export type AssignCaseRequest = { "email"?: string; "queueKey"?: string }

export type AssignCaseResponse = { "id": string; "reference": string; "caseType": string; "title": string; "description"?: string | null; "priority": string; "severity": string; "status": string; "queueKey"?: string | null; "assigneeId"?: string | null; "assigneeName"?: string | null; "assigneeEmail"?: string | null; "departmentName"?: string | null; "createdAt": string; "updatedAt": string; "closedAt"?: string | null }

export type SetCaseStatusRequest = { "status": "TRIAGED" | "OPEN" | "INVESTIGATING" | "PENDING_INFORMATION" | "ESCALATED" | "REVIEW" | "DECIDED" | "ACTION_PENDING" | "CLOSED" | "REOPENED" | "ARCHIVED"; "reason"?: string }

export type SetCaseStatusResponse = { "id": string; "reference": string; "caseType": string; "title": string; "description"?: string | null; "priority": string; "severity": string; "status": string; "queueKey"?: string | null; "assigneeId"?: string | null; "assigneeName"?: string | null; "assigneeEmail"?: string | null; "departmentName"?: string | null; "createdAt": string; "updatedAt": string; "closedAt"?: string | null }

export type ListCaseEvidenceResponse = ({ "id": string; "fileName": string; "mimeType"?: string | null; "sizeBytes"?: number | null; "sha256"?: string | null; "classification": string; "status": string; "supersedesId"?: string | null; "uploadedByName"?: string | null; "uploadedByEmail"?: string | null; "uploadedAt": string })[]

export type AddCaseEvidenceRequest = { "storageKey": string; "fileName": string; "mimeType"?: string; "sizeBytes"?: number; "sha256"?: string; "classification"?: "standard" | "sensitive" | "critical"; "reason"?: string }

export type AddCaseEvidenceResponse = { "id": string; "fileName": string; "mimeType"?: string | null; "sizeBytes"?: number | null; "sha256"?: string | null; "classification": string; "status": string; "supersedesId"?: string | null; "uploadedByName"?: string | null; "uploadedByEmail"?: string | null; "uploadedAt": string }

export type AccessCaseEvidenceRequest = { "purpose"?: string }

export type AccessCaseEvidenceResponse = { "recorded": boolean }

export type SupersedeCaseEvidenceRequest = { "replacementId": string; "reason"?: string }

export type SupersedeCaseEvidenceResponse = { "id": string; "fileName": string; "mimeType"?: string | null; "sizeBytes"?: number | null; "sha256"?: string | null; "classification": string; "status": string; "supersedesId"?: string | null; "uploadedByName"?: string | null; "uploadedByEmail"?: string | null; "uploadedAt": string }

export type ListActiveTaxonomyResponse = { "nodes": ({ "id": string; "taxonomy": "profession" | "product"; "level": "industry" | "profession" | "vertical" | "category" | "subcategory" | "product_type"; "parentId": string | null; "slug": string; "name": string; "description": string | null; "version": number; "effectiveFrom": string; "effectiveTo": string | null; "isActive": boolean; "createdAt": string; "updatedAt": string })[]; "attributes": ({ "id": string; "nodeId": string; "key": string; "label": string; "dataType": "text" | "number" | "boolean" | "enum" | "date"; "isRequired": boolean; "enumValues": (string)[] | null; "unit": string | null; "sortOrder": number; "createdAt": string; "updatedAt": string })[] }

export type ListTaxonomyResponse = { "nodes": ({ "id": string; "taxonomy": "profession" | "product"; "level": "industry" | "profession" | "vertical" | "category" | "subcategory" | "product_type"; "parentId": string | null; "slug": string; "name": string; "description": string | null; "version": number; "effectiveFrom": string; "effectiveTo": string | null; "isActive": boolean; "createdAt": string; "updatedAt": string })[]; "attributes": ({ "id": string; "nodeId": string; "key": string; "label": string; "dataType": "text" | "number" | "boolean" | "enum" | "date"; "isRequired": boolean; "enumValues": (string)[] | null; "unit": string | null; "sortOrder": number; "createdAt": string; "updatedAt": string })[] }

export type CreateTaxonomyNodeRequest = { "taxonomy": "profession" | "product"; "level": "industry" | "profession" | "vertical" | "category" | "subcategory" | "product_type"; "parentId"?: string | null; "slug": string; "name": string; "description"?: string; "version"?: number; "effectiveFrom"?: string; "reason": string }

export type CreateTaxonomyNodeResponse = { "id": string; "taxonomy": "profession" | "product"; "level": "industry" | "profession" | "vertical" | "category" | "subcategory" | "product_type"; "parentId": string | null; "slug": string; "name": string; "description": string | null; "version": number; "effectiveFrom": string; "effectiveTo": string | null; "isActive": boolean; "createdAt": string; "updatedAt": string }

export type UpdateTaxonomyNodeRequest = { "name": string; "description"?: string; "version"?: number; "effectiveFrom"?: string; "effectiveTo"?: string | null; "isActive"?: boolean; "reason": string }

export type UpdateTaxonomyNodeResponse = { "id": string; "taxonomy": "profession" | "product"; "level": "industry" | "profession" | "vertical" | "category" | "subcategory" | "product_type"; "parentId": string | null; "slug": string; "name": string; "description": string | null; "version": number; "effectiveFrom": string; "effectiveTo": string | null; "isActive": boolean; "createdAt": string; "updatedAt": string }

export type CreateTaxonomyAttributeRequest = { "nodeId": string; "key": string; "label": string; "dataType": "text" | "number" | "boolean" | "enum" | "date"; "isRequired"?: boolean; "enumValues"?: (string)[] | null; "unit"?: string; "sortOrder"?: number; "reason": string }

export type CreateTaxonomyAttributeResponse = { "id": string; "nodeId": string; "key": string; "label": string; "dataType": "text" | "number" | "boolean" | "enum" | "date"; "isRequired": boolean; "enumValues": (string)[] | null; "unit": string | null; "sortOrder": number; "createdAt": string; "updatedAt": string }

export type UpdateTaxonomyAttributeRequest = { "label": string; "dataType": "text" | "number" | "boolean" | "enum" | "date"; "isRequired"?: boolean; "enumValues"?: (string)[] | null; "unit"?: string; "sortOrder"?: number; "reason": string }

export type UpdateTaxonomyAttributeResponse = { "id": string; "nodeId": string; "key": string; "label": string; "dataType": "text" | "number" | "boolean" | "enum" | "date"; "isRequired": boolean; "enumValues": (string)[] | null; "unit": string | null; "sortOrder": number; "createdAt": string; "updatedAt": string }

export type ListPayoutsResponse = ({ "id": string; "reference": string; "payoutAccountId": string; "accountNumberLast4": string; "amount": string; "currency": string; "status": "REQUESTED" | "APPROVED" | "RESERVED" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED" | "EXPIRED"; "provider": string | null; "providerReference": string | null; "failureCode": string | null; "createdAt": string; "completedAt": string | null; "expiresAt": string })[]

export type CancelPayoutResponse = { "id": string; "reference": string; "payoutAccountId": string; "accountNumberLast4": string; "amount": string; "currency": string; "status": "REQUESTED" | "APPROVED" | "RESERVED" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED" | "EXPIRED"; "provider": string | null; "providerReference": string | null; "failureCode": string | null; "createdAt": string; "completedAt": string | null; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetWalletBalanceResponse = ({ "currency": string; "total": string; "available": string; "pending": string; "withdrawable": string })[]

export type GetWalletStatementResponse = ({ "postingId": string; "entryId": string; "reference": string; "entryKind": "deposit" | "withdrawal" | "escrow_hold" | "escrow_release" | "escrow_refund" | "payout" | "payout_reversal" | "adjustment" | "reversal"; "currency": string; "direction": "debit" | "credit"; "amount": string; "signedAmount": string; "activityId": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide" | null; "occurredAt": string })[]

export type GetVerificationLaneResponse = { "lane": "identity" | "kyc" | "trade" | "seller" | "logistics" | "business"; "state": "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "EXPIRED"; "reasonCode": string | null; "hasActiveSubmission": boolean; "updatedAt": string; "evidence"?: { "total": number; "clean": number; "pending": number; "infected": number; "failed": number; "kinds"?: ({ "docKind": "id_document" | "address_proof" | "selfie" | "supporting"; "total": number; "clean": number; "pending": number; "infected": number; "failed": number })[] } }

export type CreateVerificationEvidenceRequest = { "contentType": string; "sizeBytes": number; "sha256": string; "docKind"?: "id_document" | "address_proof" | "selfie" | "supporting" }

export type CreateVerificationEvidenceResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" }

export type ReadVerificationEvidenceResponse = { "url": string; "expiresAt": string }

export type StartVerificationLaneRequest = { "requestedTier"?: "tier_0" | "tier_1" | "tier_2" | "tier_3" }

export type StartVerificationLaneResponse = { "lane": "identity" | "kyc" | "trade" | "seller" | "logistics" | "business"; "state": "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "EXPIRED"; "reasonCode": string | null; "hasActiveSubmission": boolean; "updatedAt": string; "evidence"?: { "total": number; "clean": number; "pending": number; "infected": number; "failed": number; "kinds"?: ({ "docKind": "id_document" | "address_proof" | "selfie" | "supporting"; "total": number; "clean": number; "pending": number; "infected": number; "failed": number })[] } }

export type SubmitVerificationLaneResponse = { "lane": "identity" | "kyc" | "trade" | "seller" | "logistics" | "business"; "state": "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "EXPIRED"; "reasonCode": string | null; "hasActiveSubmission": boolean; "updatedAt": string; "evidence"?: { "total": number; "clean": number; "pending": number; "infected": number; "failed": number; "kinds"?: ({ "docKind": "id_document" | "address_proof" | "selfie" | "supporting"; "total": number; "clean": number; "pending": number; "infected": number; "failed": number })[] } }

export type WithdrawVerificationLaneResponse = { "lane": "identity" | "kyc" | "trade" | "seller" | "logistics" | "business"; "state": "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "EXPIRED"; "reasonCode": string | null; "hasActiveSubmission": boolean; "updatedAt": string; "evidence"?: { "total": number; "clean": number; "pending": number; "infected": number; "failed": number; "kinds"?: ({ "docKind": "id_document" | "address_proof" | "selfie" | "supporting"; "total": number; "clean": number; "pending": number; "infected": number; "failed": number })[] } }

export type ListPayoutAccountsResponse = ({ "id": string; "bankCode": string; "bankName": string; "accountName": string; "accountNumberMasked": string; "state": "pending" | "verified" | "rejected" | "disabled"; "boundAt": string | null; "createdAt": string })[]

export type BindPayoutAccountRequest = { "bankCode": string; "bankName": string; "accountNumber": string; "reason"?: string }

export type BindPayoutAccountResponse = { "id": string; "bankCode": string; "bankName": string; "accountName": string; "accountNumberMasked": string; "state": "pending" | "verified" | "rejected" | "disabled"; "boundAt": string | null; "createdAt": string }

export type DisablePayoutAccountRequest = { "reason": string }

export type DisablePayoutAccountResponse = { "id": string; "bankCode": string; "bankName": string; "accountName": string; "accountNumberMasked": string; "state": "pending" | "verified" | "rejected" | "disabled"; "boundAt": string | null; "createdAt": string }

export type GetCollectionAccountResponse = { "id": string; "provider": string; "reference": string; "accountNumber": string; "accountName": string; "bankName": string | null; "currency": string; "status": string } | null

export type CreateCollectionAccountResponse = { "id": string; "provider": string; "reference": string; "accountNumber": string; "accountName": string; "bankName": string | null; "currency": string; "status": string }

export type RequestWithdrawalRequest = { "payoutAccountId": string; "amount": string; "currency": string }

export type RequestWithdrawalResponse = { "id": string; "reference": string; "payoutAccountId": string; "accountNumberLast4": string; "amount": string; "currency": string; "status": "REQUESTED" | "APPROVED" | "RESERVED" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED" | "EXPIRED"; "provider": string | null; "providerReference": string | null; "failureCode": string | null; "createdAt": string; "completedAt": string | null; "expiresAt": string }

export type AssignKycTierRequest = { "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "reason": string }

export type AssignKycTierResponse = { "accountId": string; "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "updatedAt": string }

export type GetPaymentProviderResponse = { "provider": "vfd" | "paystack"; "mode": "test" | "live"; "updatedAt": string; "configured": { "vfd": { "test": boolean; "live": boolean }; "paystack": { "test": boolean; "live": boolean } } }

export type SetPaymentProviderRequest = { "provider": "vfd" | "paystack"; "mode": "test" | "live"; "reason": string }

export type SetPaymentProviderResponse = { "provider": "vfd" | "paystack"; "mode": "test" | "live"; "updatedAt": string; "configured": { "vfd": { "test": boolean; "live": boolean }; "paystack": { "test": boolean; "live": boolean } } }

export type PaystackWebhookResponse = { "accepted": boolean; "posted": boolean; "reason"?: string }

export type ListSellerEarningsResponse = { "summary": { "currency": "NGN"; "gross": string; "fee": string; "net": string }; "entries": ({ "settlementId": string; "orderId": string; "ledgerEntryId": string; "currency": "NGN"; "itemSubtotal": string; "sellerCommissionBps": number | null; "sellerCommission": string; "sellerPayout": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME"; "releasedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSellerWithdrawalEligibilityResponse = { "role": "seller" | "rider"; "eligible": boolean; "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "accountActive": boolean; "activityActive": boolean; "identityApproved": boolean; "laneApproved": boolean; "payoutDestinationVerified": boolean; "payoutAccountRequired": boolean; "financialHold": boolean; "withdrawableBalance": string; "withdrawalLimitConfigured": boolean; "reasons": ("ACCOUNT_INACTIVE" | "ACTIVITY_INACTIVE" | "IDENTITY_NOT_APPROVED" | "LANE_NOT_APPROVED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_NOT_CONFIGURED")[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type WithdrawSellerEarningsRequest = { "payoutAccountId": string; "amount": string; "currency": string }

export type WithdrawSellerEarningsResponse = { "id": string; "reference": string; "payoutAccountId": string; "accountNumberLast4": string; "amount": string; "currency": string; "status": "REQUESTED" | "APPROVED" | "RESERVED" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED" | "EXPIRED"; "provider": string | null; "providerReference": string | null; "failureCode": string | null; "createdAt": string; "completedAt": string | null; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSellerOrderEarningsResponse = { "settlementId": string; "orderId": string; "ledgerEntryId": string; "currency": "NGN"; "itemSubtotal": string; "sellerCommissionBps": number | null; "sellerCommission": string; "sellerPayout": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME"; "releasedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListRiderEarningsResponse = { "summary": { "currency": "NGN"; "gross": string; "fee": string; "net": string }; "entries": ({ "settlementId": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "ledgerEntryId": string; "currency": "NGN"; "deliveryFee": string; "riderShareBps": number | null; "riderPayout": string; "platformDeliveryMargin": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME"; "releasedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetRiderWithdrawalEligibilityResponse = { "role": "seller" | "rider"; "eligible": boolean; "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "accountActive": boolean; "activityActive": boolean; "identityApproved": boolean; "laneApproved": boolean; "payoutDestinationVerified": boolean; "payoutAccountRequired": boolean; "financialHold": boolean; "withdrawableBalance": string; "withdrawalLimitConfigured": boolean; "reasons": ("ACCOUNT_INACTIVE" | "ACTIVITY_INACTIVE" | "IDENTITY_NOT_APPROVED" | "LANE_NOT_APPROVED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_NOT_CONFIGURED")[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type WithdrawRiderEarningsRequest = { "payoutAccountId": string; "amount": string; "currency": string }

export type WithdrawRiderEarningsResponse = { "id": string; "reference": string; "payoutAccountId": string; "accountNumberLast4": string; "amount": string; "currency": string; "status": "REQUESTED" | "APPROVED" | "RESERVED" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED" | "EXPIRED"; "provider": string | null; "providerReference": string | null; "failureCode": string | null; "createdAt": string; "completedAt": string | null; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetRiderActivityEarningsResponse = { "settlementId": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "ledgerEntryId": string; "currency": "NGN"; "deliveryFee": string; "riderShareBps": number | null; "riderPayout": string; "platformDeliveryMargin": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME"; "releasedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListReconciliationRunsResponse = ({ "id": string; "provider": string; "periodStart": string; "periodEnd": string; "currency": string; "providerTotal": string; "ledgerTotal": string; "difference": string; "status": "running" | "matched" | "mismatch" | "resolved"; "ownerUserId": string | null; "ownerDisplayName": string | null; "notes": string | null; "createdAt": string; "completedAt": string | null; "itemCount": number })[]

export type GetReconciliationReportResponse = { "run": { "id": string; "provider": string; "periodStart": string; "periodEnd": string; "currency": string; "providerTotal": string; "ledgerTotal": string; "difference": string; "status": "running" | "matched" | "mismatch" | "resolved"; "ownerUserId": string | null; "ownerDisplayName": string | null; "notes": string | null; "createdAt": string; "completedAt": string | null; "itemCount": number }; "items": ({ "id": string; "providerReference": string | null; "journalEntryId": string | null; "itemType": string; "providerAmount": string | null; "ledgerAmount": string | null; "difference": string; "resolution": string | null; "createdAt": string; "resolvedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSplitSettlementReconciliationResponse = ({ "id": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled"; "status": "funded" | "released" | "refunded" | "partially_refunded"; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "escrowIn": string; "held": string; "released": string; "refunded": string; "sellerCommissionBps": number | null; "sellerCommission": string; "sellerPayout": string; "riderShareBps": number | null; "riderPayout": string; "platformDeliveryMargin": string; "platformFee": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME" | null; "fundedAt": string; "releasedAt": string | null; "fundingEntryId": string; "releaseEntryId": string | null })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RequestSplitRefundRequest = { "outcome": "FULL_REFUND" | "PARTIAL_REFUND" | "FULL_REVERSAL"; "buyerRefund"?: string; "sellerPayout"?: string; "riderPayout"?: string; "platformFee"?: string; "reason": string }

export type RequestSplitRefundResponse = { "id": string; "reference": string; "status": "pending" | "approved" | "rejected" | "cancelled" | "expired"; "settlementId": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "currency": "NGN"; "splitState": "held" | "released"; "outcome": "FULL_REFUND" | "PARTIAL_REFUND" | "FULL_REVERSAL"; "buyerRefund": string; "sellerPayout": string; "riderPayout": string; "platformFee": string; "sellerReversal": string; "riderReversal": string; "platformReversal": string; "reason": string; "requesterUserId": string; "requesterName": string | null; "requesterEmail": string | null; "createdAt": string; "decidedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideSplitRefundRequest = { "decision": "approve" | "reject"; "reason": string }

export type DecideSplitRefundResponse = { "requestId": string; "requestReference": string; "requestStatus": "approved" | "rejected"; "decision": "approve" | "reject"; "settlementId": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "currency": "NGN"; "settlementStatus": "funded" | "released" | "refunded" | "partially_refunded"; "outcome": "FULL_REFUND" | "PARTIAL_REFUND" | "FULL_REVERSAL"; "refund": { "id": string; "settlementId": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "currency": "NGN"; "source": "PRE_DISPATCH_CANCELLATION" | "DUAL_CONTROL"; "splitState": "held" | "released"; "outcome": "FULL_REFUND" | "PARTIAL_REFUND" | "FULL_REVERSAL"; "buyerRefund": string; "sellerPayout": string; "riderPayout": string; "platformFee": string; "sellerReversal": string; "riderReversal": string; "platformReversal": string; "refundEntryId": string; "releaseEntryId": string | null; "reversalEntryId": string | null; "approvalRequestId": string | null; "reason": string; "createdAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListFeeConfigurationsResponse = { "deliveryFeeConfigurations": ({ "id": string; "currency": "NGN"; "baseFee": string; "includedKm": string; "perKmFee": string; "includedKg": string; "perKgFee": string; "riderShareBps": number; "effectiveFrom": string; "effectiveTo": string | null; "createdAt": string; "reason": string | null; "createdBy": string | null })[]; "sellerCommissionConfigurations": ({ "id": string; "sellerCommissionBps": number; "currency": "NGN"; "effectiveFrom": string; "effectiveTo": string | null; "createdAt": string; "reason": string | null; "createdBy": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateDeliveryFeeConfigurationRequest = { "baseFee": string; "includedKm": string; "perKmFee": string; "includedKg": string; "perKgFee": string; "riderShareBps": number; "effectiveFrom": string; "effectiveTo"?: string | null; "reason": string }

export type CreateDeliveryFeeConfigurationResponse = { "id": string; "currency": "NGN"; "baseFee": string; "includedKm": string; "perKmFee": string; "includedKg": string; "perKgFee": string; "riderShareBps": number; "effectiveFrom": string; "effectiveTo": string | null; "createdAt": string; "reason": string | null; "createdBy": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateSellerCommissionConfigurationRequest = { "sellerCommissionBps": number; "effectiveFrom": string; "effectiveTo"?: string | null; "reason": string }

export type CreateSellerCommissionConfigurationResponse = { "id": string; "sellerCommissionBps": number; "currency": "NGN"; "effectiveFrom": string; "effectiveTo": string | null; "createdAt": string; "reason": string | null; "createdBy": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetFinancialTraceResponse = { "correlationId": string; "audit": ({ "id": string; "occurredAt": string; "actorType": string; "actorId": string | null; "action": string; "targetType": string | null; "targetId": string | null; "beforeSummary": { [key: string]: unknown } | null; "afterSummary": { [key: string]: unknown } | null; "reason": string | null; "capability": string | null })[]; "entries": ({ "id": string; "kind": string; "reference": string; "currency": string; "activityId": string | null; "createdBy": string | null; "reversesEntryId": string | null; "createdAt": string })[]; "postings": ({ "id": string; "entryId": string; "ledgerAccountId": string; "direction": string; "amount": string; "currency": string; "createdAt": string })[]; "providerReferences": ({ "id": string; "provider": string; "providerReference": string; "direction": string; "status": string; "amount": string; "currency": string; "journalEntryId": string | null; "createdAt": string })[]; "reconciliationItems": ({ "id": string; "runId": string; "providerReference": string | null; "journalEntryId": string | null; "itemType": string; "providerAmount": string | null; "ledgerAmount": string | null; "difference": string; "resolution": string | null; "resolvedAt": string | null; "createdAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SearchServiceListingsResponse = { "data": ({ "id": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateServiceListingRequest = { "title": string; "description": string; "professionId"?: string | null; "skills"?: (string)[]; "rateAmount": string; "currency": "NGN" }

export type CreateServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyServiceListingsResponse = ({ "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetPublicServiceListingResponse = { "id": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "portfolio": ({ "id": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateServiceListingRequest = { "title"?: string; "description"?: string; "professionId"?: string | null; "skills"?: (string)[]; "rateAmount"?: string; "currency"?: "NGN" }

export type UpdateServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PublishServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PauseServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ArchiveServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyPortfolioItemsResponse = ({ "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreatePortfolioItemRequest = { "title": string; "description"?: string | null; "mediaKey"?: string | null; "professionId"?: string | null }

export type CreatePortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BeginPortfolioMediaUploadRequest = { "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number }

export type BeginPortfolioMediaUploadResponse = { "mediaKey": string; "bucket": "public-media"; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "publicUrl": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListPublicPortfolioForProfessionalResponse = ({ "id": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED" })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetPublicPortfolioItemResponse = { "id": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyPortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdatePortfolioItemRequest = { "title"?: string; "description"?: string | null; "mediaKey"?: string | null; "professionId"?: string | null }

export type UpdatePortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PublishPortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UnpublishPortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ArchivePortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMessagingThreadsResponse = ({ "id": string; "contextType": "job" | "engagement" | "milestone" | "dispute" | "order" | "errand" | "delivery"; "contextId": string; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateMessagingThreadRequest = { "contextType": "job" | "engagement" | "milestone" | "dispute" | "order" | "errand" | "delivery"; "contextId": string }

export type CreateMessagingThreadResponse = { "id": string; "contextType": "job" | "engagement" | "milestone" | "dispute" | "order" | "errand" | "delivery"; "contextId": string; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMessagingThreadResponse = { "id": string; "contextType": "job" | "engagement" | "milestone" | "dispute" | "order" | "errand" | "delivery"; "contextId": string; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMessagingMessagesResponse = ({ "id": string; "threadId": string; "senderAccountId": string; "body": string; "createdAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SendMessagingMessageRequest = { "body": string }

export type SendMessagingMessageResponse = { "id": string; "threadId": string; "senderAccountId": string; "body": string; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMessagingReadStateResponse = { "threadId": string; "accountId": string; "lastReadMessageId": string | null; "lastReadAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type MarkMessagingThreadReadRequest = { "lastReadMessageId": string }

export type MarkMessagingThreadReadResponse = { "threadId": string; "accountId": string; "lastReadMessageId": string | null; "lastReadAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMessagingAttachmentsResponse = ({ "id": string; "messageId": string; "fileName": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED"; "createdAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BeginMessagingAttachmentUploadRequest = { "fileName": string; "contentType": string; "sizeBytes": number; "sha256": string }

export type BeginMessagingAttachmentUploadResponse = { "attachmentId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadMessagingAttachmentResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListNotificationsResponse = { "data": ({ "id": string; "recipientAccountId": string; "eventType": "job.application_submitted" | "application.decided" | "engagement.created" | "milestone.submitted" | "milestone.decided" | "escrow.funded" | "escrow.released" | "escrow.refunded" | "review.submitted" | "review.revealed" | "review.response_posted" | "review.moderated" | "dispute.opened" | "dispute.updated" | "message.received" | "appointment.reminder" | "market.order_placed" | "market.order_paid" | "market.order_accepted" | "market.order_ready_for_dispatch" | "market.order_dispatched" | "market.order_delivered" | "market.order_completed" | "market.order_cancelled" | "market.invoice_issued" | "errand.draft_created" | "errand.draft_updated" | "errand.submitted" | "errand.assigned" | "errand.progressed" | "errand.delivered" | "errand.cancelled" | "errand.completed" | "logistics.dispatch_offered" | "logistics.assignment_accepted" | "logistics.assignment_started" | "logistics.assignment_completed" | "logistics.assignment_cancelled" | "logistics.assignment_expired" | "logistics.delivery_progressed" | "logistics.delivery_completed" | "escrow.split_funded" | "escrow.split_released" | "escrow.split_funding_denied" | "escrow.split_release_denied" | "escrow.split_refund_requested" | "escrow.split_refund_rejected" | "escrow.split_refunded" | "escrow.split_reversed" | "commerce.rating_submitted" | "commerce.rating_revealed" | "commerce.rating_response_posted" | "commerce.rating_moderated"; "templateKey": string; "templateVersion": number; "title": string; "body": string; "readAt": string | null; "createdAt": string })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type MarkNotificationReadResponse = { "id": string; "recipientAccountId": string; "eventType": "job.application_submitted" | "application.decided" | "engagement.created" | "milestone.submitted" | "milestone.decided" | "escrow.funded" | "escrow.released" | "escrow.refunded" | "review.submitted" | "review.revealed" | "review.response_posted" | "review.moderated" | "dispute.opened" | "dispute.updated" | "message.received" | "appointment.reminder" | "market.order_placed" | "market.order_paid" | "market.order_accepted" | "market.order_ready_for_dispatch" | "market.order_dispatched" | "market.order_delivered" | "market.order_completed" | "market.order_cancelled" | "market.invoice_issued" | "errand.draft_created" | "errand.draft_updated" | "errand.submitted" | "errand.assigned" | "errand.progressed" | "errand.delivered" | "errand.cancelled" | "errand.completed" | "logistics.dispatch_offered" | "logistics.assignment_accepted" | "logistics.assignment_started" | "logistics.assignment_completed" | "logistics.assignment_cancelled" | "logistics.assignment_expired" | "logistics.delivery_progressed" | "logistics.delivery_completed" | "escrow.split_funded" | "escrow.split_released" | "escrow.split_funding_denied" | "escrow.split_release_denied" | "escrow.split_refund_requested" | "escrow.split_refund_rejected" | "escrow.split_refunded" | "escrow.split_reversed" | "commerce.rating_submitted" | "commerce.rating_revealed" | "commerce.rating_response_posted" | "commerce.rating_moderated"; "templateKey": string; "templateVersion": number; "title": string; "body": string; "readAt": string | null; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SearchJobsResponse = { "data": ({ "id": string; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateJobRequest = { "businessId"?: string; "title": string; "description": string; "professionId"?: string | null; "budgetAmount": string; "currency": "NGN"; "locationText"?: string }

export type CreateJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyJobsResponse = ({ "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "id": string; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateJobRequest = { "title"?: string; "description"?: string; "professionId"?: string | null; "budgetAmount"?: string; "currency"?: "NGN"; "locationText"?: string }

export type UpdateJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PublishJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PauseJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ResumeJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CloseJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListJobApplicationsResponse = ({ "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateApplicationRequest = { "coverNote": string; "proposedAmount"?: string; "currency"?: "NGN" }

export type CreateApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetJobApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideJobApplicationRequest = { "decision": "SHORTLIST" | "REJECT" | "ACCEPT"; "reason"?: string }

export type DecideJobApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyApplicationsResponse = ({ "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetOwnApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateApplicationRequest = { "coverNote"?: string; "proposedAmount"?: string | null; "currency"?: "NGN" | null }

export type UpdateApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type WithdrawApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyEngagementsResponse = ({ "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateEngagementRequest = { "applicationId": string; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones"?: ({ "title": string; "description"?: string; "amount": string; "dueAt"?: string })[] }

export type CreateEngagementResponse = { "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string; "milestones": ({ "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetEngagementResponse = { "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string; "milestones": ({ "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelEngagementResponse = { "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMilestonesResponse = ({ "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string; "deliverables": ({ "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] })[]; "releaseEligibility": { "eligible": boolean; "reasonCode": "CLIENT_ACCEPTED" | "AUTO_RELEASE_WINDOW_ELAPSED" | "AWAITING_CLIENT_DECISION" | "AUTO_RELEASE_WINDOW_OPEN" | "DISPUTED" | "ENGAGEMENT_NOT_ACTIVE" | "REVISION_REQUESTED" | "REJECTED" | "NOT_FUNDED" | "NOT_SUBMITTED" | "ALREADY_TERMINAL" | "CANCELLED"; "autoReleaseAt": string | null } })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMilestoneResponse = { "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string; "deliverables": ({ "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] })[]; "releaseEligibility": { "eligible": boolean; "reasonCode": "CLIENT_ACCEPTED" | "AUTO_RELEASE_WINDOW_ELAPSED" | "AWAITING_CLIENT_DECISION" | "AUTO_RELEASE_WINDOW_OPEN" | "DISPUTED" | "ENGAGEMENT_NOT_ACTIVE" | "REVISION_REQUESTED" | "REJECTED" | "NOT_FUNDED" | "NOT_SUBMITTED" | "ALREADY_TERMINAL" | "CANCELLED"; "autoReleaseAt": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitDeliverableRequest = { "description": string; "evidenceIds": (string)[] }

export type SubmitDeliverableResponse = { "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideMilestoneRequest = { "decision": "approve" | "reject" | "request_revision"; "reason"?: string }

export type DecideMilestoneResponse = { "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string; "deliverables": ({ "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] })[]; "releaseEligibility": { "eligible": boolean; "reasonCode": "CLIENT_ACCEPTED" | "AUTO_RELEASE_WINDOW_ELAPSED" | "AWAITING_CLIENT_DECISION" | "AUTO_RELEASE_WINDOW_OPEN" | "DISPUTED" | "ENGAGEMENT_NOT_ACTIVE" | "REVISION_REQUESTED" | "REJECTED" | "NOT_FUNDED" | "NOT_SUBMITTED" | "ALREADY_TERMINAL" | "CANCELLED"; "autoReleaseAt": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UploadServiceEvidenceRequest = { "contentType": string; "sizeBytes": number; "sha256": string }

export type UploadServiceEvidenceResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadServiceEvidenceResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListEngagementAppointmentsResponse = ({ "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateAppointmentRequest = { "startsAt": string; "endsAt": string; "timezone": string; "note"?: string }

export type CreateAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RescheduleAppointmentRequest = { "startsAt": string; "endsAt": string; "timezone": string; "reason": string }

export type RescheduleAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelAppointmentRequest = { "reason": string }

export type CancelAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListAvailabilityResponse = ({ "id": string; "professionalAccountId": string; "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string; "active": boolean; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateAvailabilityWindowRequest = { "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string }

export type CreateAvailabilityWindowResponse = { "id": string; "professionalAccountId": string; "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string; "active": boolean; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateAvailabilityWindowRequest = { "dayOfWeek"?: number; "localStartTime"?: string; "localEndTime"?: string; "timezone"?: string; "active"?: boolean }

export type UpdateAvailabilityWindowResponse = { "id": string; "professionalAccountId": string; "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string; "active": boolean; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListEngagementReviewsResponse = { "engagementId": string; "engagementStatus": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "completedAt": string | null; "reviewWindowClosesAt": string | null; "windowOpen": boolean; "canSubmit": boolean; "myReview": { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | null; "counterpartyReview": { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitReviewRequest = { "rating": number; "comment"?: string }

export type SubmitReviewResponse = { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PostReviewResponseRequest = { "body": string }

export type PostReviewResponseResponse = { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetRatingSummaryResponse = { "accountId": string; "reviewCount": number; "ratingAverage": number | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ModerateReviewRequest = { "reason": string }

export type ModerateReviewResponse = { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type FundEngagementRequest = { "milestoneId"?: string }

export type FundEngagementResponse = { "engagementId": string; "currency": "NGN"; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "milestones": ({ "milestoneId": string; "sequence": number; "title": string; "amount": string; "currency": "NGN"; "milestoneStatus": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "escrowId": string | null; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled" | null; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "releasedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReleaseMilestoneRequest = Record<string, unknown>

export type ReleaseMilestoneResponse = { "engagementId": string; "currency": "NGN"; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "milestones": ({ "milestoneId": string; "sequence": number; "title": string; "amount": string; "currency": "NGN"; "milestoneStatus": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "escrowId": string | null; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled" | null; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "releasedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetEscrowStatementResponse = { "engagementId": string; "currency": "NGN"; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "milestones": ({ "milestoneId": string; "sequence": number; "title": string; "amount": string; "currency": "NGN"; "milestoneStatus": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "escrowId": string | null; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled" | null; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "releasedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServicesEarningsResponse = { "summary": { "currency": "NGN"; "gross": string; "fee": string; "net": string }; "entries": ({ "id": string; "engagementId": string; "milestoneId": string | null; "ledgerEntryId": string | null; "currency": "NGN"; "gross": string; "fee": string; "net": string; "activityId": "services.offer"; "occurredAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServicesEngagementEarningsResponse = { "engagementId": string; "summary": { "currency": "NGN"; "gross": string; "fee": string; "net": string }; "entries": ({ "id": string; "engagementId": string; "milestoneId": string | null; "ledgerEntryId": string | null; "currency": "NGN"; "gross": string; "fee": string; "net": string; "activityId": "services.offer"; "occurredAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServicesWithdrawalEligibilityResponse = { "eligible": boolean; "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "payoutAccountRequired": boolean; "reasonCode": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListServiceDisputesResponse = ({ "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type OpenServiceDisputeRequest = { "milestoneId"?: string; "reason": string }

export type OpenServiceDisputeResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServiceDisputeResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListServiceDisputeEvidenceResponse = ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UploadServiceDisputeEvidenceRequest = { "contentType": string; "sizeBytes": number; "sha256": string }

export type UploadServiceDisputeEvidenceResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadServiceDisputeEvidenceResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetControlServiceDisputeResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ChangeServiceDisputeStatusRequest = { "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "reason": string }

export type ChangeServiceDisputeStatusResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RequestServiceDisputeOutcomeRequest = { "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND"; "releaseAmount"?: string; "refundAmount"?: string; "reason": string }

export type RequestServiceDisputeOutcomeResponse = { "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName"?: string | null; "requesterEmail"?: string | null; "createdAt": string; "decidedAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideServiceDisputeOutcomeRequest = { "decision": "approve" | "reject"; "reason": string }

export type DecideServiceDisputeOutcomeResponse = { "requestId": string; "requestReference": string; "requestStatus": "approved" | "rejected"; "decision": "approve" | "reject"; "dispute": { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListOrderDisputesResponse = ({ "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type OpenOrderDisputeRequest = { "reason": string }

export type OpenOrderDisputeResponse = { "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListErrandDisputesResponse = ({ "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type OpenErrandDisputeRequest = { "reason": string }

export type OpenErrandDisputeResponse = { "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetCommerceDisputeResponse = { "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListCommerceDisputeEvidenceResponse = ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED"; "uploadedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UploadCommerceDisputeEvidenceRequest = { "contentType": string; "sizeBytes": number; "sha256": string }

export type UploadCommerceDisputeEvidenceResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadCommerceDisputeEvidenceResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListControlCommerceDisputesResponse = ({ "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetControlCommerceDisputeResponse = { "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ChangeCommerceDisputeStatusRequest = { "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "reason": string }

export type ChangeCommerceDisputeStatusResponse = { "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RequestCommerceDisputeOutcomeRequest = { "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND"; "buyerRefund"?: string; "sellerPayout"?: string; "riderPayout"?: string; "platformFee"?: string; "reason": string }

export type RequestCommerceDisputeOutcomeResponse = { "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName": string | null; "requesterEmail": string | null; "createdAt": string; "decidedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideCommerceDisputeOutcomeRequest = { "decision": "approve" | "reject"; "reason": string }

export type DecideCommerceDisputeOutcomeResponse = { "requestId": string; "requestReference": string; "requestStatus": "approved" | "rejected"; "decision": "approve" | "reject"; "dispute": { "id": string; "reference": string; "caseId": string; "caseReference": string; "caseStatus": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string | null; "deliveryId": string | null; "openedByAccountId": string; "respondentAccountId": string | null; "currency": string; "disputedAmount": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "FULL_RELEASE" | "FULL_REFUND" | "PARTIAL_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListOrderRatingsResponse = { "contextType": "order" | "errand"; "contextId": string; "contextStatus": string; "completedAt": string | null; "ratingWindowClosesAt": string | null; "windowOpen": boolean; "canSubmit": boolean; "availableTargetRoles": ("buyer" | "requester" | "seller" | "rider")[]; "myRatings": ({ "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | null })[]; "receivedRatings": ({ "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitOrderRatingRequest = { "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment"?: string }

export type SubmitOrderRatingResponse = { "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RespondToOrderRatingRequest = { "body": string }

export type RespondToOrderRatingResponse = { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMarketRatingSummaryResponse = { "accountId": string; "asSeller": { "ratingCount": number; "ratingAverage": number | null }; "asRider": { "ratingCount": number; "ratingAverage": number | null }; "asBuyer": { "ratingCount": number; "ratingAverage": number | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ModerateOrderRatingRequest = { "reason": string }

export type ModerateOrderRatingResponse = { "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListErrandRatingsResponse = { "contextType": "order" | "errand"; "contextId": string; "contextStatus": string; "completedAt": string | null; "ratingWindowClosesAt": string | null; "windowOpen": boolean; "canSubmit": boolean; "availableTargetRoles": ("buyer" | "requester" | "seller" | "rider")[]; "myRatings": ({ "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | null })[]; "receivedRatings": ({ "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitErrandRatingRequest = { "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment"?: string }

export type SubmitErrandRatingResponse = { "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RespondToErrandRatingRequest = { "body": string }

export type RespondToErrandRatingResponse = { "id": string; "ratingId": string; "responderAccountId": string; "body": string; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetErrandRatingSummaryResponse = { "accountId": string; "asRequester": { "ratingCount": number; "ratingAverage": number | null }; "asRider": { "ratingCount": number; "ratingAverage": number | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ModerateErrandRatingRequest = { "reason": string }

export type ModerateErrandRatingResponse = { "id": string; "contextType": "order" | "errand"; "contextId": string; "raterAccountId": string; "raterRole": "buyer" | "requester" | "seller" | "rider"; "targetAccountId": string; "targetRole": "buyer" | "requester" | "seller" | "rider"; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyStoreResponse = { "id": string; "ownerAccountId": string; "businessId": string | null; "name": string; "description": string | null; "categoryId": string | null; "status": "ACTIVE" | "SUSPENDED" | "CLOSED"; "pickupAddress"?: { "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } | null; "createdAt": string; "updatedAt": string } | null | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateStoreRequest = { "name": string; "description"?: string; "categoryId"?: string; "businessId"?: string; "pickupAddress"?: { "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } }

export type CreateStoreResponse = { "id": string; "ownerAccountId": string; "businessId": string | null; "name": string; "description": string | null; "categoryId": string | null; "status": "ACTIVE" | "SUSPENDED" | "CLOSED"; "pickupAddress"?: { "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetStoreResponse = { "id": string; "ownerAccountId": string; "businessId": string | null; "name": string; "description": string | null; "categoryId": string | null; "status": "ACTIVE" | "SUSPENDED" | "CLOSED"; "pickupAddress"?: { "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateStoreRequest = { "name"?: string; "description"?: string | null; "categoryId"?: string | null; "pickupAddress"?: { "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } }

export type UpdateStoreResponse = { "id": string; "ownerAccountId": string; "businessId": string | null; "name": string; "description": string | null; "categoryId": string | null; "status": "ACTIVE" | "SUSPENDED" | "CLOSED"; "pickupAddress"?: { "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyProductsResponse = ({ "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateProductRequest = { "title": string; "description": string; "categoryId": string; "subcategoryId"?: string; "productTypeId"?: string; "attributes"?: { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku"?: string }

export type CreateProductResponse = { "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BeginProductMediaUploadRequest = { "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number }

export type BeginProductMediaUploadResponse = { "mediaKey": string; "bucket": "public-media"; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "publicUrl": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyProductResponse = { "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateProductRequest = { "title"?: string; "description"?: string; "categoryId"?: string; "subcategoryId"?: string | null; "productTypeId"?: string | null; "attributes"?: { [key: string]: string | number | boolean }; "priceAmount"?: string; "currency"?: "NGN"; "weightKg"?: string; "sku"?: string | null }

export type UpdateProductResponse = { "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PublishProductResponse = { "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PauseProductResponse = { "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UnpublishProductResponse = { "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ArchiveProductResponse = { "id": string; "storeId": string; "sellerAccountId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "weightKg": string; "sku": string | null; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "media": ({ "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string })[]; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type AddProductMediaRequest = { "mediaKey": string; "position"?: number }

export type AddProductMediaResponse = { "id": string; "productId": string; "mediaKey": string; "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number; "position": number; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetProductInventoryResponse = { "productId": string; "storeId": string; "availableQuantity": number; "reservedQuantity": number; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type AdjustProductInventoryRequest = { "quantityDelta": number; "reason": "STOCK_RECEIVED" | "SALE" | "RESERVATION" | "RESERVATION_RELEASE" | "RETURN" | "CORRECTION" }

export type AdjustProductInventoryResponse = { "productId": string; "storeId": string; "availableQuantity": number; "reservedQuantity": number; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BrowseCatalogueProductsResponse = { "data": ({ "id": string; "storeId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "mediaKeys": (string)[]; "inStock": boolean; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetPublicProductResponse = { "id": string; "storeId": string; "title": string; "description": string; "categoryId": string; "subcategoryId": string | null; "productTypeId": string | null; "attributes": { [key: string]: string | number | boolean }; "priceAmount": string; "currency": "NGN"; "mediaKeys": (string)[]; "inStock": boolean; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BrowseCatalogueStoresResponse = { "data": ({ "id": string; "name": string; "description": string | null; "categoryId": string | null })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetPublicStoreResponse = { "id": string; "name": string; "description": string | null; "categoryId": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyCartResponse = { "id": string; "buyerAccountId": string; "storeId": string | null; "status": "ACTIVE" | "CHECKED_OUT" | "ABANDONED"; "items": ({ "id": string; "cartId": string; "productId": string; "storeId": string; "productTitle": string; "mediaKey": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "itemSubtotal": string; "currency": "NGN"; "createdAt": string; "updatedAt": string } | null | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type AddCartItemRequest = { "productId": string; "quantity": number }

export type AddCartItemResponse = { "id": string; "buyerAccountId": string; "storeId": string | null; "status": "ACTIVE" | "CHECKED_OUT" | "ABANDONED"; "items": ({ "id": string; "cartId": string; "productId": string; "storeId": string; "productTitle": string; "mediaKey": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "itemSubtotal": string; "currency": "NGN"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateCartItemRequest = { "quantity": number }

export type UpdateCartItemResponse = { "id": string; "buyerAccountId": string; "storeId": string | null; "status": "ACTIVE" | "CHECKED_OUT" | "ABANDONED"; "items": ({ "id": string; "cartId": string; "productId": string; "storeId": string; "productTitle": string; "mediaKey": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "itemSubtotal": string; "currency": "NGN"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RemoveCartItemResponse = { "id": string; "buyerAccountId": string; "storeId": string | null; "status": "ACTIVE" | "CHECKED_OUT" | "ABANDONED"; "items": ({ "id": string; "cartId": string; "productId": string; "storeId": string; "productTitle": string; "mediaKey": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "itemSubtotal": string; "currency": "NGN"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CheckoutSummaryRequest = { "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } }

export type CheckoutSummaryResponse = { "cartId": string; "storeId": string; "items": ({ "id": string; "cartId": string; "productId": string; "storeId": string; "productTitle": string; "mediaKey": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyOrdersResponse = { "data": ({ "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PlaceOrderRequest = { "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string } }

export type PlaceOrderResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyOrderResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyOrderEventsResponse = ({ "id": string; "orderId": string; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "summary": string; "occurredAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelMyOrderRequest = { "reason": string }

export type CancelMyOrderResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type FundOrderRequest = Record<string, unknown>

export type FundOrderResponse = { "id": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled"; "status": "funded" | "released" | "refunded" | "partially_refunded"; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "escrowIn": string; "held": string; "released": string; "refunded": string; "sellerCommissionBps": number | null; "sellerCommission": string; "sellerPayout": string; "riderShareBps": number | null; "riderPayout": string; "platformDeliveryMargin": string; "platformFee": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME" | null; "fundedAt": string; "releasedAt": string | null; "fundingEntryId": string; "releaseEntryId": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ConfirmOrderRequest = Record<string, unknown>

export type ConfirmOrderResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetOrderSettlementResponse = { "id": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled"; "status": "funded" | "released" | "refunded" | "partially_refunded"; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "escrowIn": string; "held": string; "released": string; "refunded": string; "sellerCommissionBps": number | null; "sellerCommission": string; "sellerPayout": string; "riderShareBps": number | null; "riderPayout": string; "platformDeliveryMargin": string; "platformFee": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME" | null; "fundedAt": string; "releasedAt": string | null; "fundingEntryId": string; "releaseEntryId": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSellerOrdersResponse = { "data": ({ "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSellerOrderResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "fulfilment": { "id": string; "orderId": string; "storeId": string; "status": "PENDING" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "CANCELLED"; "acceptedAt": string | null; "readyForDispatchAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string } | null; "invoice": { "id": string; "orderId": string; "storeId": string; "sellerAccountId": string; "reference": string; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "issuedAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSellerOrderEventsResponse = ({ "id": string; "orderId": string; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "summary": string; "occurredAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type AcceptSellerOrderRequest = Record<string, unknown>

export type AcceptSellerOrderResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "fulfilment": { "id": string; "orderId": string; "storeId": string; "status": "PENDING" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "CANCELLED"; "acceptedAt": string | null; "readyForDispatchAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string } | null; "invoice": { "id": string; "orderId": string; "storeId": string; "sellerAccountId": string; "reference": string; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "issuedAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type MarkSellerOrderReadyRequest = Record<string, unknown>

export type MarkSellerOrderReadyResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "fulfilment": { "id": string; "orderId": string; "storeId": string; "status": "PENDING" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "CANCELLED"; "acceptedAt": string | null; "readyForDispatchAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string } | null; "invoice": { "id": string; "orderId": string; "storeId": string; "sellerAccountId": string; "reference": string; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "issuedAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelSellerOrderRequest = { "reason": string }

export type CancelSellerOrderResponse = { "id": string; "buyerAccountId": string; "sellerAccountId": string; "storeId": string; "riderAccountId": string | null; "status": "PENDING_PAYMENT" | "PAID" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "currency": "NGN"; "invoiceReference": string | null; "placedAt": string; "paidAt": string | null; "acceptedAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "deliveryAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "items": ({ "id": string; "orderId": string; "productId": string; "storeId": string; "productTitle": string; "sku": string | null; "unitPriceAmount": string; "quantity": number; "lineSubtotalAmount": string; "currency": "NGN" })[]; "fulfilment": { "id": string; "orderId": string; "storeId": string; "status": "PENDING" | "ACCEPTED" | "READY_FOR_DISPATCH" | "DISPATCHED" | "DELIVERED" | "CANCELLED"; "acceptedAt": string | null; "readyForDispatchAt": string | null; "dispatchedAt": string | null; "deliveredAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string } | null; "invoice": { "id": string; "orderId": string; "storeId": string; "sellerAccountId": string; "reference": string; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "issuedAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSellerOrderInvoiceResponse = { "id": string; "orderId": string; "storeId": string; "sellerAccountId": string; "reference": string; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "issuedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type IssueSellerOrderInvoiceRequest = Record<string, unknown>

export type IssueSellerOrderInvoiceResponse = { "id": string; "orderId": string; "storeId": string; "sellerAccountId": string; "reference": string; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "issuedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyErrandsResponse = { "data": ({ "id": string; "title": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "pickupArea": string; "dropoffArea": string; "weightKg": string; "quotedFeeAmount": string | null; "currency": "NGN"; "createdAt": string; "updatedAt": string })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateErrandRequest = { "title": string; "description": string; "pickupAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg": string }

export type CreateErrandResponse = { "id": string; "requesterAccountId": string; "title": string; "description": string; "pickupAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "quotedFeeAmount": string | null; "currency": "NGN"; "assignedProviderAccountId": string | null; "submittedAt": string | null; "completedAt": string | null; "createdAt": string; "updatedAt": string; "distanceKm"?: string | null; "quotedRiderPayout"?: string | null; "refundRoute"?: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null; "cancelledAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyErrandResponse = { "id": string; "requesterAccountId": string; "title": string; "description": string; "pickupAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "quotedFeeAmount": string | null; "currency": "NGN"; "assignedProviderAccountId": string | null; "submittedAt": string | null; "completedAt": string | null; "createdAt": string; "updatedAt": string; "distanceKm"?: string | null; "quotedRiderPayout"?: string | null; "refundRoute"?: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null; "cancelledAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateErrandDraftRequest = { "title"?: string; "description"?: string; "pickupAddress"?: { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress"?: { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg"?: string }

export type UpdateErrandDraftResponse = { "id": string; "requesterAccountId": string; "title": string; "description": string; "pickupAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "quotedFeeAmount": string | null; "currency": "NGN"; "assignedProviderAccountId": string | null; "submittedAt": string | null; "completedAt": string | null; "createdAt": string; "updatedAt": string; "distanceKm"?: string | null; "quotedRiderPayout"?: string | null; "refundRoute"?: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null; "cancelledAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReviewMyErrandResponse = { "errandId": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "title": string; "pickupArea": string; "dropoffArea": string; "weightKg": string; "distanceKm": string; "quotedFeeAmount": string; "quotedRiderPayout": string; "currency": "NGN" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitErrandRequest = Record<string, unknown>

export type SubmitErrandResponse = { "id": string; "requesterAccountId": string; "title": string; "description": string; "pickupAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "quotedFeeAmount": string | null; "currency": "NGN"; "assignedProviderAccountId": string | null; "submittedAt": string | null; "completedAt": string | null; "createdAt": string; "updatedAt": string; "distanceKm"?: string | null; "quotedRiderPayout"?: string | null; "refundRoute"?: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null; "cancelledAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelErrandRequest = { "reason": string }

export type CancelErrandResponse = { "id": string; "requesterAccountId": string; "title": string; "description": string; "pickupAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "quotedFeeAmount": string | null; "currency": "NGN"; "assignedProviderAccountId": string | null; "submittedAt": string | null; "completedAt": string | null; "createdAt": string; "updatedAt": string; "distanceKm"?: string | null; "quotedRiderPayout"?: string | null; "refundRoute"?: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null; "cancelledAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ConfirmErrandCompletionRequest = Record<string, unknown>

export type ConfirmErrandCompletionResponse = { "id": string; "requesterAccountId": string; "title": string; "description": string; "pickupAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "dropoffAddress": { "recipientName": string; "phone": string; "addressLine1": string; "addressLine2"?: string; "city": string; "state": string; "country": string; "postalCode"?: string }; "weightKg": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "quotedFeeAmount": string | null; "currency": "NGN"; "assignedProviderAccountId": string | null; "submittedAt": string | null; "completedAt": string | null; "createdAt": string; "updatedAt": string; "distanceKm"?: string | null; "quotedRiderPayout"?: string | null; "refundRoute"?: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null; "cancelledAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type FundErrandRequest = Record<string, unknown>

export type FundErrandResponse = { "id": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled"; "status": "funded" | "released" | "refunded" | "partially_refunded"; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "escrowIn": string; "held": string; "released": string; "refunded": string; "sellerCommissionBps": number | null; "sellerCommission": string; "sellerPayout": string; "riderShareBps": number | null; "riderPayout": string; "platformDeliveryMargin": string; "platformFee": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME" | null; "fundedAt": string; "releasedAt": string | null; "fundingEntryId": string; "releaseEntryId": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetErrandSettlementResponse = { "id": string; "activityId": "market.buy" | "errands.request"; "activityRef": string; "escrowId": string; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled"; "status": "funded" | "released" | "refunded" | "partially_refunded"; "currency": "NGN"; "itemSubtotal": string; "deliveryFee": string; "buyerPayment": string; "escrowIn": string; "held": string; "released": string; "refunded": string; "sellerCommissionBps": number | null; "sellerCommission": string; "sellerPayout": string; "riderShareBps": number | null; "riderPayout": string; "platformDeliveryMargin": string; "platformFee": string; "releaseTrigger": "CONFIRMED" | "AUTO_RELEASE_DUE" | "DUAL_CONTROL_OUTCOME" | null; "fundedAt": string; "releasedAt": string | null; "fundingEntryId": string; "releaseEntryId": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyErrandEventsResponse = ({ "id": string; "errandId": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "summary": string; "occurredAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetErrandLifecycleResponse = { "errandId": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "title": string; "pickupArea": string; "dropoffArea": string; "weightKg": string; "distanceKm": string | null; "quotedFeeAmount": string | null; "quotedRiderPayout": string | null; "currency": "NGN"; "refundRoute": "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null; "submittedAt": string | null; "deliveredAt": string | null; "confirmedAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "createdAt": string; "updatedAt": string; "releaseEligibility": { "eligible": boolean; "reasonCode": "AWAITING_COMPLETION" | "AWAITING_WINDOW" | "AUTO_RELEASE_DUE" | "CONFIRMED" | "DISPUTE_OPEN" | "CANCELLED" | "INVALID_TIMESTAMP"; "autoReleaseAt": string | null }; "events": ({ "id": string; "errandId": string; "status": "DRAFT" | "SUBMITTED" | "ASSIGNED" | "IN_PROGRESS" | "DELIVERED" | "COMPLETED" | "CANCELLED" | "DISPUTED" | "REFUNDED"; "summary": string; "occurredAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyProviderProfileResponse = { "id": string; "accountId": string; "displayName": string; "serviceAreaText": string; "transportType": "MOTORCYCLE" | "BICYCLE" | "CAR" | "VAN" | "TRUCK" | "OTHER"; "availability": "AVAILABLE" | "BUSY" | "OFFLINE"; "active": boolean; "createdAt": string; "updatedAt": string } | null | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateProviderProfileRequest = { "displayName": string; "serviceAreaText": string; "transportType": "MOTORCYCLE" | "BICYCLE" | "CAR" | "VAN" | "TRUCK" | "OTHER"; "availability": "AVAILABLE" | "BUSY" | "OFFLINE" }

export type CreateProviderProfileResponse = { "id": string; "accountId": string; "displayName": string; "serviceAreaText": string; "transportType": "MOTORCYCLE" | "BICYCLE" | "CAR" | "VAN" | "TRUCK" | "OTHER"; "availability": "AVAILABLE" | "BUSY" | "OFFLINE"; "active": boolean; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateProviderProfileRequest = { "displayName": string; "serviceAreaText": string; "transportType": "MOTORCYCLE" | "BICYCLE" | "CAR" | "VAN" | "TRUCK" | "OTHER"; "availability": "AVAILABLE" | "BUSY" | "OFFLINE" }

export type UpdateProviderProfileResponse = { "id": string; "accountId": string; "displayName": string; "serviceAreaText": string; "transportType": "MOTORCYCLE" | "BICYCLE" | "CAR" | "VAN" | "TRUCK" | "OTHER"; "availability": "AVAILABLE" | "BUSY" | "OFFLINE"; "active": boolean; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateProviderAvailabilityRequest = { "availability": "AVAILABLE" | "BUSY" | "OFFLINE" }

export type UpdateProviderAvailabilityResponse = { "id": string; "accountId": string; "displayName": string; "serviceAreaText": string; "transportType": "MOTORCYCLE" | "BICYCLE" | "CAR" | "VAN" | "TRUCK" | "OTHER"; "availability": "AVAILABLE" | "BUSY" | "OFFLINE"; "active": boolean; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BrowseRequestPoolResponse = { "data": ({ "id": string; "kind": "delivery" | "errand"; "pickupArea": string; "dropoffArea": string; "itemSummary": string; "weightKg": string; "distanceKm": string; "quotedDeliveryFee": string; "quotedRiderPayout": string; "currency": "NGN"; "expiresAt": string | null; "createdAt": string })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BroadcastDispatchRequest = { "contextType": "order" | "errand"; "contextId": string }

export type BroadcastDispatchResponse = { "dispatchVersion": "ep04-v1"; "contextType": "order" | "errand"; "contextId": string; "rankedCount": number; "excludedCount": number; "offeredCount": number; "offerExpiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyAssignmentsResponse = ({ "id": string; "contextType": "order" | "errand"; "contextId": string; "providerAccountId": string; "status": "OFFERED" | "ACCEPTED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "EXPIRED"; "offeredAt": string; "acceptedAt": string | null; "startedAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "expiresAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyAssignmentResponse = { "id": string; "contextType": "order" | "errand"; "contextId": string; "providerAccountId": string; "status": "OFFERED" | "ACCEPTED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "EXPIRED"; "offeredAt": string; "acceptedAt": string | null; "startedAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "expiresAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type AcceptAssignmentRequest = Record<string, unknown>

export type AcceptAssignmentResponse = { "id": string; "contextType": "order" | "errand"; "contextId": string; "providerAccountId": string; "status": "OFFERED" | "ACCEPTED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "EXPIRED"; "offeredAt": string; "acceptedAt": string | null; "startedAt": string | null; "completedAt": string | null; "cancelledAt": string | null; "expiresAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetDeliveryByAssignmentResponse = { "id": string; "assignmentId": string; "contextType": "order" | "errand"; "contextId": string; "status": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stops": ({ "id": string; "deliveryId": string; "sequence": number; "label": string; "status": "PENDING" | "ARRIVED" | "COMPLETED" | "FAILED" | "CANCELLED"; "completedAt": string | null })[]; "legs": ({ "id": string; "deliveryId": string; "sequence": number; "status": "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED"; "startedAt": string | null; "completedAt": string | null })[]; "completedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetDeliveryResponse = { "id": string; "assignmentId": string; "contextType": "order" | "errand"; "contextId": string; "status": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stops": ({ "id": string; "deliveryId": string; "sequence": number; "label": string; "status": "PENDING" | "ARRIVED" | "COMPLETED" | "FAILED" | "CANCELLED"; "completedAt": string | null })[]; "legs": ({ "id": string; "deliveryId": string; "sequence": number; "status": "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED"; "startedAt": string | null; "completedAt": string | null })[]; "completedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetDeliveryConfirmationCodeResponse = { "deliveryId": string; "code": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ProgressDeliveryRequest = { "action": "PICK_UP" | "START_TRANSIT" | "ARRIVE"; "stopId"?: string }

export type ProgressDeliveryResponse = { "id": string; "assignmentId": string; "contextType": "order" | "errand"; "contextId": string; "status": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stops": ({ "id": string; "deliveryId": string; "sequence": number; "label": string; "status": "PENDING" | "ARRIVED" | "COMPLETED" | "FAILED" | "CANCELLED"; "completedAt": string | null })[]; "legs": ({ "id": string; "deliveryId": string; "sequence": number; "status": "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED"; "startedAt": string | null; "completedAt": string | null })[]; "completedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CompleteDeliveryStopRequest = { "stopId": string }

export type CompleteDeliveryStopResponse = { "id": string; "assignmentId": string; "contextType": "order" | "errand"; "contextId": string; "status": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stops": ({ "id": string; "deliveryId": string; "sequence": number; "label": string; "status": "PENDING" | "ARRIVED" | "COMPLETED" | "FAILED" | "CANCELLED"; "completedAt": string | null })[]; "legs": ({ "id": string; "deliveryId": string; "sequence": number; "status": "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED"; "startedAt": string | null; "completedAt": string | null })[]; "completedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CompleteDeliveryRequest = { "note"?: string; "evidenceIds"?: (string)[]; "confirmationCode": string }

export type CompleteDeliveryResponse = { "id": string; "assignmentId": string; "contextType": "order" | "errand"; "contextId": string; "status": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stops": ({ "id": string; "deliveryId": string; "sequence": number; "label": string; "status": "PENDING" | "ARRIVED" | "COMPLETED" | "FAILED" | "CANCELLED"; "completedAt": string | null })[]; "legs": ({ "id": string; "deliveryId": string; "sequence": number; "status": "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED"; "startedAt": string | null; "completedAt": string | null })[]; "completedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListDeliveryEventsResponse = ({ "id": string; "contextType": "order" | "errand"; "contextId": string; "deliveryId": string; "sequence": number; "eventType": "DELIVERY_STATUS_CHANGED" | "DELIVERY_PROGRESS" | "STOP_COMPLETED" | "DELIVERY_COMPLETED" | "DELIVERY_FAILED" | "ASSIGNMENT_CANCELLED"; "deliveryStatus": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stopSequence": number | null; "occurredAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetProofOfDeliveryResponse = { "deliveryId": string; "note": string | null; "evidence": ({ "evidenceId": string; "contentType": "image/jpeg" | "image/png"; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[]; "recordedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UploadProofOfDeliveryRequest = { "contentType": "image/jpeg" | "image/png"; "sizeBytes": number; "sha256": string }

export type UploadProofOfDeliveryResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadProofOfDeliveryResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type OpenTrackingStreamResponse = AsyncIterable<{ "id": string; "contextType": "order" | "errand"; "contextId": string; "deliveryId": string; "sequence": number; "eventType": "DELIVERY_STATUS_CHANGED" | "DELIVERY_PROGRESS" | "STOP_COMPLETED" | "DELIVERY_COMPLETED" | "DELIVERY_FAILED" | "ASSIGNMENT_CANCELLED"; "deliveryStatus": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stopSequence": number | null; "occurredAt": string }>

export type GetMerchantSalesAnalyticsResponse = { "storeId": string; "from": string; "to": string; "currency": "NGN"; "orderCount": number; "orderStatusCounts": { "PENDING_PAYMENT": number; "PAID": number; "ACCEPTED": number; "READY_FOR_DISPATCH": number; "DISPATCHED": number; "DELIVERED": number; "COMPLETED": number; "CANCELLED": number; "DISPUTED": number; "REFUNDED": number }; "grossSales": string; "sellerFees": string; "netPayout": string; "bestSellers": ({ "productId": string; "title": string; "unitsSold": number; "grossSales": string })[]; "nextCursor": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetRiderPerformanceResponse = { "riderAccountId": string; "from": string; "to": string; "currency": "NGN"; "completedDeliveries": number; "onTimeDeliveries": number; "onTimeRate": number | null; "ratingCount": number; "ratingAverage": number | null; "totalEarnings": string; "deliveries": ({ "deliveryId": string; "contextType": "order" | "errand"; "contextId": string; "acceptedAt": string; "completedAt": string; "onTime": boolean })[]; "nextCursor": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetEngineeringOverviewResponse = { "generatedAt": string; "advisoryTotal": number; "summary": { "totalComponents": number; "installedComponents": number; "componentsWithUpdates": number; "componentsWithUnknownUpdateState": number; "componentsWithAdvisories": number; "criticalOrHighAdvisories": number; "unhealthySources": number }; "components": ({ "componentId": string; "componentKey": string; "name": string; "category": "runtime" | "framework" | "library" | "database" | "storage" | "infrastructure" | "security_tool" | "observability" | "testing" | "external_service" | "unknown"; "ownerName": string; "criticality": "unknown" | "low" | "medium" | "high" | "critical"; "exposure": "unknown" | "internal" | "internet_facing"; "lifecycleStatus": "unknown" | "supported" | "approaching_eol" | "end_of_life" | "unsupported"; "environment": string | null; "ecosystem": string | null; "installedVersion": string | null; "latestVersion": string | null; "updateAvailable": boolean | null; "releaseUrl": string | null; "notesUrl": string | null; "advisoryCount": number; "lastSeenAt": string | null; "latestFetchedAt": string | null })[]; "advisories": ({ "id": string; "componentName": string; "environment": string | null; "installedVersion": string; "advisoryId": string; "summary": string; "severity": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "matchStatus": "affected" | "withdrawn" | "unknown"; "affectedRange": string | null; "fixedVersion": string | null; "withdrawnAt": string | null; "references": (string)[]; "fetchedAt": string; "lastSeenAt": string })[]; "decisions"?: ({ "id": string; "approvalRequestId": string; "reference": string; "actionType": "engineering.update_decision" | "engineering.risk_acceptance"; "componentId": string; "componentName": string; "componentKey": string; "installedVersion": string; "targetVersion": string | null; "advisoryId": string | null; "advisoryCode": string | null; "status": "pending" | "approved" | "rejected"; "rationale": string; "requesterUserId": string; "requesterName": string | null; "requesterEmail": string | null; "requestedAt": string; "decidedAt": string | null; "deciderName": string | null; "decisionReason": string | null; "evidence": { "component": { "id": string; "key": string; "name": string; "category": string; "criticality": string; "lifecycleStatus": string }; "installed": { "version": string; "environments": (string)[] }; "latestRelease": { "version": string; "channel": string; "releaseUrl": string | null; "fetchedAt": string | null } | null; "advisory": { "id": string; "severity": string; "summary": string; "withdrawnAt": string | null; "fixedVersion": string | null } | null; "capturedAt": string } })[]; "releaseEvidence"?: ({ "id": string; "repository": string; "releaseSha": string; "environment": "staging" | "production" | "release"; "evidenceType": "staging_verification" | "release_candidate" | "founder_approval" | "production_deployment"; "sourceId": string; "fingerprint": string; "status": string; "title": string; "summary": string; "url": string | null; "occurredAt": string; "capturedAt": string; "payload": { [key: string]: unknown } })[]; "sources": ({ "source": string; "status": "never_synced" | "healthy" | "degraded" | "failed"; "lastAttemptAt": string | null; "lastSuccessAt": string | null; "lastErrorCode": string | null; "consecutiveFailures": number })[]; "recentRuns": ({ "id": string; "source": string; "status": "running" | "succeeded" | "failed"; "startedAt": string; "finishedAt": string | null; "recordsObserved": number; "errorCode": string | null })[]; "leases": ({ "jobKey": string; "nextRunAt": string; "leaseOwner": string | null; "leaseUntil": string | null; "lastRunAt": string | null; "lastStatus": "succeeded" | "failed" | null; "lastErrorCode": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RequestEngineeringDecisionRequest = { "actionType": "engineering.update_decision" | "engineering.risk_acceptance"; "componentId": string; "installedVersion": string; "targetVersion"?: string; "advisoryCode"?: string; "rationale": string }

export type RequestEngineeringDecisionResponse = { "id": string; "approvalRequestId": string; "reference": string; "actionType": "engineering.update_decision" | "engineering.risk_acceptance"; "componentId": string; "componentName": string; "componentKey": string; "installedVersion": string; "targetVersion": string | null; "advisoryId": string | null; "advisoryCode": string | null; "status": "pending" | "approved" | "rejected"; "rationale": string; "requesterUserId": string; "requesterName": string | null; "requesterEmail": string | null; "requestedAt": string; "decidedAt": string | null; "deciderName": string | null; "decisionReason": string | null; "evidence": { "component": { "id": string; "key": string; "name": string; "category": string; "criticality": string; "lifecycleStatus": string }; "installed": { "version": string; "environments": (string)[] }; "latestRelease": { "version": string; "channel": string; "releaseUrl": string | null; "fetchedAt": string | null } | null; "advisory": { "id": string; "severity": string; "summary": string; "withdrawnAt": string | null; "fixedVersion": string | null } | null; "capturedAt": string } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideEngineeringDecisionRequest = { "decision": "approve" | "reject"; "reason": string }

export type DecideEngineeringDecisionResponse = { "id": string; "approvalRequestId": string; "reference": string; "actionType": "engineering.update_decision" | "engineering.risk_acceptance"; "componentId": string; "componentName": string; "componentKey": string; "installedVersion": string; "targetVersion": string | null; "advisoryId": string | null; "advisoryCode": string | null; "status": "pending" | "approved" | "rejected"; "rationale": string; "requesterUserId": string; "requesterName": string | null; "requesterEmail": string | null; "requestedAt": string; "decidedAt": string | null; "deciderName": string | null; "decisionReason": string | null; "evidence": { "component": { "id": string; "key": string; "name": string; "category": string; "criticality": string; "lifecycleStatus": string }; "installed": { "version": string; "environments": (string)[] }; "latestRelease": { "version": string; "channel": string; "releaseUrl": string | null; "fetchedAt": string | null } | null; "advisory": { "id": string; "severity": string; "summary": string; "withdrawnAt": string | null; "fixedVersion": string | null } | null; "capturedAt": string } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityEventsResponse = { "generatedAt": string; "limit": number; "nextCursor": string | null; "events": ({ "id": string; "eventSource": "api" | "worker" | "security_service" | "admin_audit" | "identity_auth"; "eventType": string; "category": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other"; "severity": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "classification": "internal" | "sensitive" | "restricted"; "requestMethod": "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS" | "OTHER" | null; "requestResource": string | null; "authResult": "authenticated" | "unauthenticated" | "denied" | "failed" | "not_applicable" | null; "ruleSource": string | null; "defensiveAction": "none" | "observed" | "rejected" | "rate_limited" | "blocked" | "quarantined"; "defensiveResult": "not_applicable" | "success" | "failure" | "unknown" | null; "networkIdentifierHash": string | null; "countryCode": string | null; "actorUserId": string | null; "correlationId": string | null; "evidenceRef": string | null; "occurredAt": string; "capturedAt": string; "metadata": { [key: string]: unknown } })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityDefenseRulesResponse = { "generatedAt": string; "rules": ({ "ruleKey": string; "name": string; "description": string; "category": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other"; "eventType": string | null; "minSeverity": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "action": "observed" | "rejected" | "rate_limited" | "blocked" | "quarantined"; "requiresApproval": boolean; "priority": number; "conditions": { [key: string]: unknown } })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityDefenseActionsResponse = { "generatedAt": string; "limit": number; "nextCursor": string | null; "actions": ({ "id": string; "ruleKey": string; "eventId": string; "action": "observed" | "rejected" | "rate_limited" | "blocked" | "quarantined"; "result": "not_applicable" | "success" | "failure" | "unknown"; "targetKind": "network_identifier" | "actor_user" | "resource" | "system"; "targetHash": string | null; "reason": string; "correlationId": string | null; "recordedByService": string; "metadata": { [key: string]: unknown }; "occurredAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityInvestigationsResponse = { "generatedAt": string; "limit": number; "nextCursor": string | null; "investigations": ({ "id": string; "agentIdentity": "ogbon"; "status": "registered" | "report_submitted"; "providerState": "not_configured" | "configured"; "eventIds": (string)[]; "evidenceIds": (string)[]; "sourceCaseId": string | null; "reason": string; "registeredBy": string; "registeredAt": string; "statusUpdatedAt": string; "latestReportVersion": number | null; "toolPolicy": ({ "toolKey": string; "description": string; "accessMode": "read_only" })[] })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RegisterSecurityInvestigationRequest = { "eventIds": (string)[]; "evidenceIds": (string)[]; "caseId"?: string | null; "reason": string }

export type RegisterSecurityInvestigationResponse = { "id": string; "agentIdentity": "ogbon"; "status": "registered" | "report_submitted"; "providerState": "not_configured" | "configured"; "eventIds": (string)[]; "evidenceIds": (string)[]; "sourceCaseId": string | null; "reason": string; "registeredBy": string; "registeredAt": string; "statusUpdatedAt": string; "latestReportVersion": number | null; "toolPolicy": ({ "toolKey": string; "description": string; "accessMode": "read_only" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSecurityInvestigationResponse = { "id": string; "agentIdentity": "ogbon"; "status": "registered" | "report_submitted"; "providerState": "not_configured" | "configured"; "eventIds": (string)[]; "evidenceIds": (string)[]; "sourceCaseId": string | null; "reason": string; "registeredBy": string; "registeredAt": string; "statusUpdatedAt": string; "latestReportVersion": number | null; "toolPolicy": ({ "toolKey": string; "description": string; "accessMode": "read_only" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityInvestigationReportsResponse = { "generatedAt": string; "investigationId": string; "reports": ({ "id": string; "runId": string; "version": number; "report": { "executiveSummary": string; "facts": ({ "statement": string; "evidenceRefs": (string)[] })[]; "hypotheses": ({ "statement": string; "confidence": "low" | "medium" | "high" | "unknown"; "evidenceRefs": (string)[] })[]; "unknowns": (string)[]; "attackerAssessment": { "assessedObjective": string; "assessedTarget": string; "likelyTechnique": string; "accessOrDataRetrievalSupported": "confirmed" | "suspected" | "not_supported" | "unknown"; "confidence": "low" | "medium" | "high" | "unknown"; "unknowns": (string)[] }; "defensiveAssessment": string; "impactAssessment": string; "rootCause": { "status": "confirmed" | "suspected" | "unknown"; "description": string }; "remediationRecommendations": (string)[]; "outstandingQuestions": (string)[]; "conclusion": string; "evidenceRefs": (string)[] }; "evidenceRefs": (string)[]; "reportDigest": string; "validationStatus": "validated"; "supersedesId": string | null; "submittedBy": string; "submittedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitSecurityInvestigationReportRequest = { "report": { "executiveSummary": string; "facts": ({ "statement": string; "evidenceRefs": (string)[] })[]; "hypotheses": ({ "statement": string; "confidence": "low" | "medium" | "high" | "unknown"; "evidenceRefs": (string)[] })[]; "unknowns": (string)[]; "attackerAssessment": { "assessedObjective": string; "assessedTarget": string; "likelyTechnique": string; "accessOrDataRetrievalSupported": "confirmed" | "suspected" | "not_supported" | "unknown"; "confidence": "low" | "medium" | "high" | "unknown"; "unknowns": (string)[] }; "defensiveAssessment": string; "impactAssessment": string; "rootCause": { "status": "confirmed" | "suspected" | "unknown"; "description": string }; "remediationRecommendations": (string)[]; "outstandingQuestions": (string)[]; "conclusion": string; "evidenceRefs": (string)[] } }

export type SubmitSecurityInvestigationReportResponse = { "id": string; "runId": string; "version": number; "report": { "executiveSummary": string; "facts": ({ "statement": string; "evidenceRefs": (string)[] })[]; "hypotheses": ({ "statement": string; "confidence": "low" | "medium" | "high" | "unknown"; "evidenceRefs": (string)[] })[]; "unknowns": (string)[]; "attackerAssessment": { "assessedObjective": string; "assessedTarget": string; "likelyTechnique": string; "accessOrDataRetrievalSupported": "confirmed" | "suspected" | "not_supported" | "unknown"; "confidence": "low" | "medium" | "high" | "unknown"; "unknowns": (string)[] }; "defensiveAssessment": string; "impactAssessment": string; "rootCause": { "status": "confirmed" | "suspected" | "unknown"; "description": string }; "remediationRecommendations": (string)[]; "outstandingQuestions": (string)[]; "conclusion": string; "evidenceRefs": (string)[] }; "evidenceRefs": (string)[]; "reportDigest": string; "validationStatus": "validated"; "supersedesId": string | null; "submittedBy": string; "submittedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityInvestigationReviewsResponse = { "generatedAt": string; "investigationId": string; "reviews": ({ "id": string; "runId": string; "reportId": string; "reviewRound": number; "reviewerIdentity": "oye"; "decision": "ACCEPTED" | "NEEDS REVISION" | "REJECTED"; "review": { "summary": string; "decision": "ACCEPTED" | "NEEDS REVISION" | "REJECTED"; "attackerAssessmentReview": { "assessment": "validated" | "challenged" | "insufficient_evidence"; "commentary": string; "evidenceRefs": (string)[] }; "validatedFindings": ({ "statement": string; "evidenceRefs": (string)[] })[]; "challengedConclusions": ({ "statement": string; "reason": string; "evidenceRefs": (string)[] })[]; "missingEvidence": (string)[]; "unsupportedConclusions": (string)[]; "additionalRisks": (string)[]; "remediationAssessment": string; "requiredCorrections": (string)[]; "residualRisks": (string)[]; "evidenceRefs": (string)[] }; "evidenceRefs": (string)[]; "reviewDigest": string; "escalationRequired": boolean; "validationStatus": "validated"; "submittedBy": string; "submittedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitSecurityOyeReviewRequest = { "reportId": string; "review": { "summary": string; "decision": "ACCEPTED" | "NEEDS REVISION" | "REJECTED"; "attackerAssessmentReview": { "assessment": "validated" | "challenged" | "insufficient_evidence"; "commentary": string; "evidenceRefs": (string)[] }; "validatedFindings": ({ "statement": string; "evidenceRefs": (string)[] })[]; "challengedConclusions": ({ "statement": string; "reason": string; "evidenceRefs": (string)[] })[]; "missingEvidence": (string)[]; "unsupportedConclusions": (string)[]; "additionalRisks": (string)[]; "remediationAssessment": string; "requiredCorrections": (string)[]; "residualRisks": (string)[]; "evidenceRefs": (string)[] } }

export type SubmitSecurityOyeReviewResponse = { "id": string; "runId": string; "reportId": string; "reviewRound": number; "reviewerIdentity": "oye"; "decision": "ACCEPTED" | "NEEDS REVISION" | "REJECTED"; "review": { "summary": string; "decision": "ACCEPTED" | "NEEDS REVISION" | "REJECTED"; "attackerAssessmentReview": { "assessment": "validated" | "challenged" | "insufficient_evidence"; "commentary": string; "evidenceRefs": (string)[] }; "validatedFindings": ({ "statement": string; "evidenceRefs": (string)[] })[]; "challengedConclusions": ({ "statement": string; "reason": string; "evidenceRefs": (string)[] })[]; "missingEvidence": (string)[]; "unsupportedConclusions": (string)[]; "additionalRisks": (string)[]; "remediationAssessment": string; "requiredCorrections": (string)[]; "residualRisks": (string)[]; "evidenceRefs": (string)[] }; "evidenceRefs": (string)[]; "reviewDigest": string; "escalationRequired": boolean; "validationStatus": "validated"; "submittedBy": string; "submittedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityIncidentsResponse = { "generatedAt": string; "limit": number; "nextCursor": string | null; "incidents": ({ "id": string; "incidentRef": string; "state": "DETECTED" | "EVIDENCE_PRESERVED" | "INVESTIGATION_INITIATED" | "PRIMARY_INVESTIGATION_COMPLETED" | "INDEPENDENT_REVIEW_INITIATED" | "REVIEW_ACCEPTED" | "REVIEW_NEEDS_REVISION" | "REVIEW_REJECTED" | "ESCALATED_TO_HUMAN" | "REMEDIATION_INITIATED" | "REMEDIATION_VERIFIED" | "INCIDENT_RESOLVED" | "INCIDENT_CLOSED" | "REOPENED"; "classificationCandidate": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other"; "severityCandidate": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "classificationValidated": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other" | null; "severityValidated": "critical" | "high" | "medium" | "low" | "informational" | "unknown" | null; "eventIds": (string)[]; "evidenceIds": (string)[]; "caseId": string | null; "runId": string | null; "reason": string; "cycle": number; "createdBy": string; "createdAt": string; "updatedBy": string; "updatedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateSecurityIncidentRequest = { "eventIds": (string)[]; "evidenceIds"?: (string)[]; "caseId"?: string | null; "runId"?: string | null; "classification": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other"; "severity": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "reason": string }

export type CreateSecurityIncidentResponse = { "id": string; "incidentRef": string; "state": "DETECTED" | "EVIDENCE_PRESERVED" | "INVESTIGATION_INITIATED" | "PRIMARY_INVESTIGATION_COMPLETED" | "INDEPENDENT_REVIEW_INITIATED" | "REVIEW_ACCEPTED" | "REVIEW_NEEDS_REVISION" | "REVIEW_REJECTED" | "ESCALATED_TO_HUMAN" | "REMEDIATION_INITIATED" | "REMEDIATION_VERIFIED" | "INCIDENT_RESOLVED" | "INCIDENT_CLOSED" | "REOPENED"; "classificationCandidate": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other"; "severityCandidate": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "classificationValidated": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other" | null; "severityValidated": "critical" | "high" | "medium" | "low" | "informational" | "unknown" | null; "eventIds": (string)[]; "evidenceIds": (string)[]; "caseId": string | null; "runId": string | null; "reason": string; "cycle": number; "createdBy": string; "createdAt": string; "updatedBy": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSecurityIncidentResponse = { "id": string; "incidentRef": string; "state": "DETECTED" | "EVIDENCE_PRESERVED" | "INVESTIGATION_INITIATED" | "PRIMARY_INVESTIGATION_COMPLETED" | "INDEPENDENT_REVIEW_INITIATED" | "REVIEW_ACCEPTED" | "REVIEW_NEEDS_REVISION" | "REVIEW_REJECTED" | "ESCALATED_TO_HUMAN" | "REMEDIATION_INITIATED" | "REMEDIATION_VERIFIED" | "INCIDENT_RESOLVED" | "INCIDENT_CLOSED" | "REOPENED"; "classificationCandidate": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other"; "severityCandidate": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "classificationValidated": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other" | null; "severityValidated": "critical" | "high" | "medium" | "low" | "informational" | "unknown" | null; "eventIds": (string)[]; "evidenceIds": (string)[]; "caseId": string | null; "runId": string | null; "reason": string; "cycle": number; "createdBy": string; "createdAt": string; "updatedBy": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityIncidentTransitionsResponse = { "generatedAt": string; "limit": number; "nextCursor": string | null; "incidentId": string; "transitions": ({ "id": string; "incidentId": string; "runId": string | null; "evidenceIds": (string)[]; "fromState": "DETECTED" | "EVIDENCE_PRESERVED" | "INVESTIGATION_INITIATED" | "PRIMARY_INVESTIGATION_COMPLETED" | "INDEPENDENT_REVIEW_INITIATED" | "REVIEW_ACCEPTED" | "REVIEW_NEEDS_REVISION" | "REVIEW_REJECTED" | "ESCALATED_TO_HUMAN" | "REMEDIATION_INITIATED" | "REMEDIATION_VERIFIED" | "INCIDENT_RESOLVED" | "INCIDENT_CLOSED" | "REOPENED" | null; "toState": "DETECTED" | "EVIDENCE_PRESERVED" | "INVESTIGATION_INITIATED" | "PRIMARY_INVESTIGATION_COMPLETED" | "INDEPENDENT_REVIEW_INITIATED" | "REVIEW_ACCEPTED" | "REVIEW_NEEDS_REVISION" | "REVIEW_REJECTED" | "ESCALATED_TO_HUMAN" | "REMEDIATION_INITIATED" | "REMEDIATION_VERIFIED" | "INCIDENT_RESOLVED" | "INCIDENT_CLOSED" | "REOPENED"; "actorType": "user" | "system"; "actorUserId": string | null; "reason": string; "reportId": string | null; "reviewId": string | null; "verificationReference": string | null; "validationResult": "accepted"; "correlationId": string | null; "createdAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type TransitionSecurityIncidentRequest = { "targetState": "DETECTED" | "EVIDENCE_PRESERVED" | "INVESTIGATION_INITIATED" | "PRIMARY_INVESTIGATION_COMPLETED" | "INDEPENDENT_REVIEW_INITIATED" | "REVIEW_ACCEPTED" | "REVIEW_NEEDS_REVISION" | "REVIEW_REJECTED" | "ESCALATED_TO_HUMAN" | "REMEDIATION_INITIATED" | "REMEDIATION_VERIFIED" | "INCIDENT_RESOLVED" | "INCIDENT_CLOSED" | "REOPENED"; "reason": string; "runId"?: string | null; "reportId"?: string | null; "reviewId"?: string | null; "evidenceIds"?: (string)[] | null; "verificationReference"?: string | null; "validatedClassification"?: "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other" | null; "validatedSeverity"?: "critical" | "high" | "medium" | "low" | "informational" | "unknown" | null }

export type TransitionSecurityIncidentResponse = { "id": string; "incidentRef": string; "state": "DETECTED" | "EVIDENCE_PRESERVED" | "INVESTIGATION_INITIATED" | "PRIMARY_INVESTIGATION_COMPLETED" | "INDEPENDENT_REVIEW_INITIATED" | "REVIEW_ACCEPTED" | "REVIEW_NEEDS_REVISION" | "REVIEW_REJECTED" | "ESCALATED_TO_HUMAN" | "REMEDIATION_INITIATED" | "REMEDIATION_VERIFIED" | "INCIDENT_RESOLVED" | "INCIDENT_CLOSED" | "REOPENED"; "classificationCandidate": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other"; "severityCandidate": "critical" | "high" | "medium" | "low" | "informational" | "unknown"; "classificationValidated": "authentication" | "authorization" | "api_abuse" | "malware" | "data_access" | "configuration" | "infrastructure" | "other" | null; "severityValidated": "critical" | "high" | "medium" | "low" | "informational" | "unknown" | null; "eventIds": (string)[]; "evidenceIds": (string)[]; "caseId": string | null; "runId": string | null; "reason": string; "cycle": number; "createdBy": string; "createdAt": string; "updatedBy": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityRemediationIssuesResponse = { "generatedAt": string; "incidentId": string; "requests": ({ "id": string; "incidentId": string; "reportId": string; "reviewId": string; "dedupeKey": string; "githubMarker": string; "title": string; "body": string; "payloadDigest": string; "status": "pending" | "claimed" | "created" | "linked_existing" | "failed"; "githubIssueNumber": number | null; "githubIssueUrl": string | null; "attempts": number; "lastErrorCode": string | null; "nextAttemptAt": string; "claimedBy": string | null; "claimedUntil": string | null; "createdBy": string; "createdAt": string; "updatedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RequestSecurityRemediationIssueResponse = { "id": string; "incidentId": string; "reportId": string; "reviewId": string; "dedupeKey": string; "githubMarker": string; "title": string; "body": string; "payloadDigest": string; "status": "pending" | "claimed" | "created" | "linked_existing" | "failed"; "githubIssueNumber": number | null; "githubIssueUrl": string | null; "attempts": number; "lastErrorCode": string | null; "nextAttemptAt": string; "claimedBy": string | null; "claimedUntil": string | null; "createdBy": string; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSecurityRemediationIssueResponse = { "request": { "id": string; "incidentId": string; "reportId": string; "reviewId": string; "dedupeKey": string; "githubMarker": string; "title": string; "body": string; "payloadDigest": string; "status": "pending" | "claimed" | "created" | "linked_existing" | "failed"; "githubIssueNumber": number | null; "githubIssueUrl": string | null; "attempts": number; "lastErrorCode": string | null; "nextAttemptAt": string; "claimedBy": string | null; "claimedUntil": string | null; "createdBy": string; "createdAt": string; "updatedAt": string }; "attempts": ({ "id": string; "requestId": string; "attempt": number; "outcome": "created" | "linked_existing" | "failed"; "githubIssueNumber": number | null; "githubIssueUrl": string | null; "errorCode": string | null; "actorKind": "user" | "worker"; "workerId": string | null; "recordedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RetrySecurityRemediationIssueResponse = { "id": string; "incidentId": string; "reportId": string; "reviewId": string; "dedupeKey": string; "githubMarker": string; "title": string; "body": string; "payloadDigest": string; "status": "pending" | "claimed" | "created" | "linked_existing" | "failed"; "githubIssueNumber": number | null; "githubIssueUrl": string | null; "attempts": number; "lastErrorCode": string | null; "nextAttemptAt": string; "claimedBy": string | null; "claimedUntil": string | null; "createdBy": string; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListSecurityEvidenceResponse = { "generatedAt": string; "limit": number; "nextCursor": string | null; "evidence": ({ "id": string; "fileName": string; "mimeType": string; "sizeBytes": number; "sha256": string; "classification": "internal" | "sensitive" | "restricted"; "retentionClass": "unset" | "standard" | "extended"; "legalHold": boolean; "status": "quarantined" | "active" | "superseded" | "released"; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED"; "scanDetail": string | null; "scanAttempts": number; "scannedAt": string | null; "supersedesId": string | null; "sourceEventId": string | null; "sourceCaseId": string | null; "registeredBy": string | null; "registeredByService": string | null; "registeredAt": string; "integrityDigestVersion": number })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RegisterSecurityEvidenceRequest = { "storageKey": string; "fileName": string; "mimeType": string; "sizeBytes": number; "sha256": string; "classification": "internal" | "sensitive" | "restricted"; "retentionClass"?: "unset" | "standard" | "extended"; "legalHold"?: boolean; "sourceEventId"?: string | null; "sourceCaseId"?: string | null; "reason": string }

export type RegisterSecurityEvidenceResponse = { "id": string; "fileName": string; "mimeType": string; "sizeBytes": number; "sha256": string; "classification": "internal" | "sensitive" | "restricted"; "retentionClass": "unset" | "standard" | "extended"; "legalHold": boolean; "status": "quarantined" | "active" | "superseded" | "released"; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED"; "scanDetail": string | null; "scanAttempts": number; "scannedAt": string | null; "supersedesId": string | null; "sourceEventId": string | null; "sourceCaseId": string | null; "registeredBy": string | null; "registeredByService": string | null; "registeredAt": string; "integrityDigestVersion": number } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetSecurityEvidenceResponse = { "id": string; "fileName": string; "mimeType": string; "sizeBytes": number; "sha256": string; "classification": "internal" | "sensitive" | "restricted"; "retentionClass": "unset" | "standard" | "extended"; "legalHold": boolean; "status": "quarantined" | "active" | "superseded" | "released"; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED"; "scanDetail": string | null; "scanAttempts": number; "scannedAt": string | null; "supersedesId": string | null; "sourceEventId": string | null; "sourceCaseId": string | null; "registeredBy": string | null; "registeredByService": string | null; "registeredAt": string; "integrityDigestVersion": number } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BeginSecurityEvidenceUploadRequest = { "fileName": string; "mimeType": string; "sizeBytes": number; "sha256": string; "classification": "internal" | "sensitive" | "restricted"; "retentionClass"?: "unset" | "standard" | "extended"; "legalHold"?: boolean; "sourceEventId"?: string | null; "sourceCaseId"?: string | null; "reason": string }

export type BeginSecurityEvidenceUploadResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SupersedeSecurityEvidenceRequest = { "replacementId": string; "reason": string }

export type SupersedeSecurityEvidenceResponse = { "id": string; "fileName": string; "mimeType": string; "sizeBytes": number; "sha256": string; "classification": "internal" | "sensitive" | "restricted"; "retentionClass": "unset" | "standard" | "extended"; "legalHold": boolean; "status": "quarantined" | "active" | "superseded" | "released"; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED"; "scanDetail": string | null; "scanAttempts": number; "scannedAt": string | null; "supersedesId": string | null; "sourceEventId": string | null; "sourceCaseId": string | null; "registeredBy": string | null; "registeredByService": string | null; "registeredAt": string; "integrityDigestVersion": number } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "GEO_PROVIDER_UNAVAILABLE" | "DISPATCH_UNAVAILABLE" | "ASSIGNMENT_ALREADY_ACCEPTED" | "PAYEE_NOT_ELIGIBLE" | "CANCELLATION_NOT_PERMITTED" | "DELIVERY_STOP_OUT_OF_ORDER" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export function createHivorrClient(options: HivorrClientOptions) {
  const fetchImpl = options.fetch ?? globalThis.fetch
  const baseUrl = options.baseUrl.replace(/\/+$/, "")
  const credentials = options.credentials ?? "include"

  async function request<T>(
    method: HttpMethod,
    path: string,
    body: unknown,
    expected: readonly number[],
    headers?: Record<string, string | undefined>,
  ): Promise<T> {
    const requestHeaders: Record<string, string> = {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...compactHeaders(headers),
    }
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      credentials,
      headers: Object.keys(requestHeaders).length > 0 ? requestHeaders : undefined,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })

    const text = await response.text()
    let parsed: unknown
    if (text) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = undefined
      }
    }

    if (!response.ok && !expected.includes(response.status)) {
      const envelope = parsed as ApiErrorBody | undefined
      const message =
        envelope?.error?.message ??
        `Hivorr API request failed with status ${response.status}`
      throw new ApiClientError(response.status, {
        error: {
          code: envelope?.error?.code ?? "INTERNAL_ERROR",
          message,
          ...(envelope?.error?.correlationId
            ? { correlationId: envelope.error.correlationId }
            : {}),
        },
      })
    }

    return parsed as T
  }

  function compactHeaders(headers?: Record<string, string | undefined>): Record<string, string> {
    const result: Record<string, string> = {}
    for (const [key, value] of Object.entries(headers ?? {})) {
      if (value !== undefined && value !== "") result[key] = value
    }
    return result
  }

  async function* streamEvents<T>(
    path: string,
    headers?: Record<string, string | undefined>,
  ): AsyncGenerator<T, void, void> {
    const requestHeaders = compactHeaders(headers)
    const response = await fetchImpl(baseUrl + path, {
      method: "GET",
      credentials,
      headers: Object.keys(requestHeaders).length > 0 ? requestHeaders : undefined,
    })
    if (!response.ok || !response.body) {
      const text = await response.text()
      let parsed: unknown
      if (text) {
        try {
          parsed = JSON.parse(text)
        } catch {
          parsed = undefined
        }
      }
      const envelope = parsed as ApiErrorBody | undefined
      const message =
        envelope?.error?.message ??
        "Hivorr API request failed with status " + response.status
      throw new ApiClientError(response.status, {
        error: {
          code: envelope?.error?.code ?? "INTERNAL_ERROR",
          message,
          ...(envelope?.error?.correlationId
            ? { correlationId: envelope.error.correlationId }
            : {}),
        },
      })
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    try {
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        buffer += decoder.decode(chunk.value, { stream: true })
        let boundary = buffer.indexOf("\n\n")
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          boundary = buffer.indexOf("\n\n")
          let eventName = "message"
          const dataLines: string[] = []
          for (const rawLine of frame.split("\n")) {
            const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine
            if (line.length === 0 || line.startsWith(":")) continue
            const colon = line.indexOf(":")
            const field = colon === -1 ? line : line.slice(0, colon)
            const rawValue = colon === -1 ? "" : line.slice(colon + 1)
            const value = rawValue.startsWith(" ") ? rawValue.slice(1) : rawValue
            if (field === "event") eventName = value
            else if (field === "data") dataLines.push(value)
          }
          if (dataLines.length === 0) continue
          if (eventName === "tracking") {
            yield JSON.parse(dataLines.join("\n")) as T
          } else if (eventName === "error") {
            let parsed: unknown
            try {
              parsed = JSON.parse(dataLines.join("\n"))
            } catch {
              parsed = undefined
            }
            const envelope = parsed as ApiErrorBody | undefined
            throw new ApiClientError(
              500,
              envelope ?? {
                error: {
                  code: "INTERNAL_ERROR",
                  message: "The tracking stream ended with an error.",
                },
              },
            )
          }
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined)
      reader.releaseLock()
    }
  }

  return {
    health: () =>
      request<HealthResponse>(
        "GET",
        "/v1/health",
        undefined,
        [200],
      ),
    healthLive: () =>
      request<HealthLiveResponse>(
        "GET",
        "/v1/health/live",
        undefined,
        [200],
      ),
    healthReady: () =>
      request<HealthReadyResponse>(
        "GET",
        "/v1/health/ready",
        undefined,
        [200, 503],
      ),
    register: (input: RegisterRequest) =>
      request<RegisterResponse>(
        "POST",
        "/v1/auth/register",
        input,
        [201],
      ),
    requestPasswordReset: (input: RequestPasswordResetRequest) =>
      request<RequestPasswordResetResponse>(
        "POST",
        "/v1/auth/password-reset/request",
        input,
        [202],
      ),
    completePasswordReset: (input: CompletePasswordResetRequest) =>
      request<CompletePasswordResetResponse>(
        "POST",
        "/v1/auth/password-reset/complete",
        input,
        [204],
      ),
    requestEmailVerification: () =>
      request<RequestEmailVerificationResponse>(
        "POST",
        "/v1/auth/email-verification/request",
        undefined,
        [202],
      ),
    completeEmailVerification: (input: CompleteEmailVerificationRequest) =>
      request<CompleteEmailVerificationResponse>(
        "POST",
        "/v1/auth/email-verification/complete",
        input,
        [204],
      ),
    signIn: (input: SignInRequest) =>
      request<SignInResponse>(
        "POST",
        "/v1/auth/sign-in",
        input,
        [200, 202],
      ),
    verifyMfa: (input: VerifyMfaRequest) =>
      request<VerifyMfaResponse>(
        "POST",
        "/v1/auth/mfa/verify",
        input,
        [200],
      ),
    enrollTotp: () =>
      request<EnrollTotpResponse>(
        "POST",
        "/v1/auth/mfa/totp/enroll",
        undefined,
        [201],
      ),
    confirmTotp: (input: ConfirmTotpRequest) =>
      request<ConfirmTotpResponse>(
        "POST",
        "/v1/auth/mfa/totp/confirm",
        input,
        [200],
      ),
    stepUp: (input: StepUpRequest) =>
      request<StepUpResponse>(
        "POST",
        "/v1/auth/mfa/step-up",
        input,
        [200],
      ),
    refresh: () =>
      request<RefreshResponse>(
        "POST",
        "/v1/auth/refresh",
        undefined,
        [200],
      ),
    session: () =>
      request<SessionResponse>(
        "GET",
        "/v1/session",
        undefined,
        [200],
      ),
    listSessions: () =>
      request<ListSessionsResponse>(
        "GET",
        "/v1/auth/sessions",
        undefined,
        [200],
      ),
    revokeOtherSessions: () =>
      request<RevokeOtherSessionsResponse>(
        "DELETE",
        "/v1/auth/sessions",
        undefined,
        [200],
      ),
    revokeSession: (params: { id: string }) =>
      request<RevokeSessionResponse>(
        "DELETE",
        `/v1/auth/sessions/${encodeURIComponent(params.id)}`,
        undefined,
        [204],
      ),
    signOut: () =>
      request<SignOutResponse>(
        "POST",
        "/v1/auth/sign-out",
        undefined,
        [204],
      ),
    listActivities: () =>
      request<ListActivitiesResponse>(
        "GET",
        "/v1/activities",
        undefined,
        [200],
      ),
    activateActivity: (params: { id: string }) =>
      request<ActivateActivityResponse>(
        "POST",
        `/v1/activities/${encodeURIComponent(params.id)}/activate`,
        undefined,
        [200],
      ),
    deactivateActivity: (params: { id: string }) =>
      request<DeactivateActivityResponse>(
        "POST",
        `/v1/activities/${encodeURIComponent(params.id)}/deactivate`,
        undefined,
        [200],
      ),
    listHubModules: () =>
      request<ListHubModulesResponse>(
        "GET",
        "/v1/hub/modules",
        undefined,
        [200],
      ),
    listAudit: () =>
      request<ListAuditResponse>(
        "GET",
        "/v1/control/audit",
        undefined,
        [200],
      ),
    listUsers: () =>
      request<ListUsersResponse>(
        "GET",
        "/v1/control/users",
        undefined,
        [200],
      ),
    controlAuthority: () =>
      request<ControlAuthorityResponse>(
        "GET",
        "/v1/control/authority",
        undefined,
        [200],
      ),
    ownGrants: () =>
      request<OwnGrantsResponse>(
        "GET",
        "/v1/grants",
        undefined,
        [200],
      ),
    listGrants: () =>
      request<ListGrantsResponse>(
        "GET",
        "/v1/control/grants",
        undefined,
        [200],
      ),
    createGrant: (input: CreateGrantRequest) =>
      request<CreateGrantResponse>(
        "POST",
        "/v1/control/grants",
        input,
        [201],
      ),
    revokeGrant: (params: { id: string }) =>
      request<RevokeGrantResponse>(
        "POST",
        `/v1/control/grants/${encodeURIComponent(params.id)}/revoke`,
        undefined,
        [200],
      ),
    listDepartments: () =>
      request<ListDepartmentsResponse>(
        "GET",
        "/v1/control/departments",
        undefined,
        [200],
      ),
    setGrantDepartment: (params: { id: string }, input: SetGrantDepartmentRequest) =>
      request<SetGrantDepartmentResponse>(
        "PATCH",
        `/v1/control/grants/${encodeURIComponent(params.id)}/department`,
        input,
        [200],
      ),
    listStaff: () =>
      request<ListStaffResponse>(
        "GET",
        "/v1/control/staff",
        undefined,
        [200],
      ),
    createStaffInvite: (input: CreateStaffInviteRequest) =>
      request<CreateStaffInviteResponse>(
        "POST",
        "/v1/control/staff/invites",
        input,
        [201],
      ),
    attachStaffProfile: (input: AttachStaffProfileRequest) =>
      request<AttachStaffProfileResponse>(
        "POST",
        "/v1/control/staff/attach",
        input,
        [201],
      ),
    suspendStaff: (params: { userId: string }, input: SuspendStaffRequest) =>
      request<SuspendStaffResponse>(
        "POST",
        `/v1/control/staff/${encodeURIComponent(params.userId)}/suspend`,
        input,
        [200],
      ),
    reactivateStaff: (params: { userId: string }, input: ReactivateStaffRequest) =>
      request<ReactivateStaffResponse>(
        "POST",
        `/v1/control/staff/${encodeURIComponent(params.userId)}/reactivate`,
        input,
        [200],
      ),
    offboardStaff: (params: { userId: string }, input: OffboardStaffRequest) =>
      request<OffboardStaffResponse>(
        "POST",
        `/v1/control/staff/${encodeURIComponent(params.userId)}/offboard`,
        input,
        [200],
      ),
    setStaffDepartment: (params: { userId: string }, input: SetStaffDepartmentRequest) =>
      request<SetStaffDepartmentResponse>(
        "PATCH",
        `/v1/control/staff/${encodeURIComponent(params.userId)}/department`,
        input,
        [200],
      ),
    staffInviteDetails: (query: { token: string }) =>
      request<StaffInviteDetailsResponse>(
        "GET",
        `/v1/auth/staff-invite${queryString(query)}`,
        undefined,
        [200],
      ),
    acceptStaffInvite: (input: AcceptStaffInviteRequest) =>
      request<AcceptStaffInviteResponse>(
        "POST",
        "/v1/auth/staff-invite/accept",
        input,
        [201],
      ),
    listRoles: () =>
      request<ListRolesResponse>(
        "GET",
        "/v1/control/roles",
        undefined,
        [200],
      ),
    listRoleAssignments: () =>
      request<ListRoleAssignmentsResponse>(
        "GET",
        "/v1/control/role-assignments",
        undefined,
        [200],
      ),
    assignRole: (input: AssignRoleRequest) =>
      request<AssignRoleResponse>(
        "POST",
        "/v1/control/role-assignments",
        input,
        [201],
      ),
    listRoleScopeTargets: () =>
      request<ListRoleScopeTargetsResponse>(
        "GET",
        "/v1/control/roles/scope-targets",
        undefined,
        [200],
      ),
    listAssignableStaff: () =>
      request<ListAssignableStaffResponse>(
        "GET",
        "/v1/control/roles/assignable-staff",
        undefined,
        [200],
      ),
    revokeRole: (params: { id: string }, input: RevokeRoleRequest) =>
      request<RevokeRoleResponse>(
        "POST",
        `/v1/control/role-assignments/${encodeURIComponent(params.id)}/revoke`,
        input,
        [200],
      ),
    listAccessDenials: () =>
      request<ListAccessDenialsResponse>(
        "GET",
        "/v1/control/denials",
        undefined,
        [200],
      ),
    createAccessDenial: (input: CreateAccessDenialRequest) =>
      request<CreateAccessDenialResponse>(
        "POST",
        "/v1/control/denials",
        input,
        [201],
      ),
    revokeAccessDenial: (params: { id: string }, input: RevokeAccessDenialRequest) =>
      request<RevokeAccessDenialResponse>(
        "POST",
        `/v1/control/denials/${encodeURIComponent(params.id)}/revoke`,
        input,
        [200],
      ),
    suspendAccount: (params: { id: string }, input: SuspendAccountRequest) =>
      request<SuspendAccountResponse>(
        "POST",
        `/v1/control/users/${encodeURIComponent(params.id)}/suspend`,
        input,
        [200],
      ),
    reactivateAccount: (params: { id: string }, input: ReactivateAccountRequest) =>
      request<ReactivateAccountResponse>(
        "POST",
        `/v1/control/users/${encodeURIComponent(params.id)}/reactivate`,
        input,
        [200],
      ),
    closeAccount: (params: { id: string }, input: CloseAccountRequest) =>
      request<CloseAccountResponse>(
        "POST",
        `/v1/control/users/${encodeURIComponent(params.id)}/close`,
        input,
        [200, 409],
      ),
    revokeUserSessions: (params: { id: string }, input: RevokeUserSessionsRequest) =>
      request<RevokeUserSessionsResponse>(
        "POST",
        `/v1/control/users/${encodeURIComponent(params.id)}/revoke-sessions`,
        input,
        [200],
      ),
    listAccountNotes: (params: { id: string }) =>
      request<ListAccountNotesResponse>(
        "GET",
        `/v1/control/users/${encodeURIComponent(params.id)}/notes`,
        undefined,
        [200],
      ),
    addAccountNote: (params: { id: string }, input: AddAccountNoteRequest) =>
      request<AddAccountNoteResponse>(
        "POST",
        `/v1/control/users/${encodeURIComponent(params.id)}/notes`,
        input,
        [201],
      ),
    accountTimeline: (params: { id: string }) =>
      request<AccountTimelineResponse>(
        "GET",
        `/v1/control/users/${encodeURIComponent(params.id)}/timeline`,
        undefined,
        [200],
      ),
    listApprovals: () =>
      request<ListApprovalsResponse>(
        "GET",
        "/v1/control/approvals",
        undefined,
        [200],
      ),
    createApproval: (input: CreateApprovalRequest) =>
      request<CreateApprovalResponse>(
        "POST",
        "/v1/control/approvals",
        input,
        [201],
      ),
    decideApproval: (params: { id: string }, input: DecideApprovalRequest) =>
      request<DecideApprovalResponse>(
        "POST",
        `/v1/control/approvals/${encodeURIComponent(params.id)}/decide`,
        input,
        [200],
      ),
    requestCaseDecision: (params: { id: string }, input: RequestCaseDecisionRequest) =>
      request<RequestCaseDecisionResponse>(
        "POST",
        `/v1/control/cases/${encodeURIComponent(params.id)}/decision`,
        input,
        [201],
      ),
    listVerificationQueue: () =>
      request<ListVerificationQueueResponse>(
        "GET",
        "/v1/control/verification",
        undefined,
        [200],
      ),
    getVerificationReviewDetail: (params: { id: string }) =>
      request<GetVerificationReviewDetailResponse>(
        "GET",
        `/v1/control/verification/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404],
      ),
    readReviewVerificationEvidence: (params: { id: string; evidenceId: string }) =>
      request<ReadReviewVerificationEvidenceResponse>(
        "GET",
        `/v1/control/verification/${encodeURIComponent(params.id)}/evidence/${encodeURIComponent(params.evidenceId)}/read`,
        undefined,
        [200, 404, 409],
      ),
    requestVerificationOverride: (params: { id: string }, input: RequestVerificationOverrideRequest) =>
      request<RequestVerificationOverrideResponse>(
        "POST",
        `/v1/control/verification/${encodeURIComponent(params.id)}/override`,
        input,
        [201],
      ),
    recordVerificationDecision: (params: { id: string }, input: RecordVerificationDecisionRequest) =>
      request<RecordVerificationDecisionResponse>(
        "POST",
        `/v1/control/verification/${encodeURIComponent(params.id)}/decision`,
        input,
        [200],
      ),
    listPartners: () =>
      request<ListPartnersResponse>(
        "GET",
        "/v1/control/partners",
        undefined,
        [200],
      ),
    createPartner: (input: CreatePartnerRequest) =>
      request<CreatePartnerResponse>(
        "POST",
        "/v1/control/partners",
        input,
        [201],
      ),
    setPartnerStatus: (params: { id: string }, input: SetPartnerStatusRequest) =>
      request<SetPartnerStatusResponse>(
        "POST",
        `/v1/control/partners/${encodeURIComponent(params.id)}/status`,
        input,
        [200],
      ),
    listPartnerRepresentatives: (params: { id: string }) =>
      request<ListPartnerRepresentativesResponse>(
        "GET",
        `/v1/control/partners/${encodeURIComponent(params.id)}/representatives`,
        undefined,
        [200],
      ),
    addPartnerRepresentative: (params: { id: string }, input: AddPartnerRepresentativeRequest) =>
      request<AddPartnerRepresentativeResponse>(
        "POST",
        `/v1/control/partners/${encodeURIComponent(params.id)}/representatives`,
        input,
        [201],
      ),
    partnerOrganisations: () =>
      request<PartnerOrganisationsResponse>(
        "GET",
        "/v1/partner/organisations",
        undefined,
        [200],
      ),
    listCases: () =>
      request<ListCasesResponse>(
        "GET",
        "/v1/control/cases",
        undefined,
        [200],
      ),
    createCase: (input: CreateCaseRequest) =>
      request<CreateCaseResponse>(
        "POST",
        "/v1/control/cases",
        input,
        [201],
      ),
    listCaseEvents: (params: { id: string }) =>
      request<ListCaseEventsResponse>(
        "GET",
        `/v1/control/cases/${encodeURIComponent(params.id)}/events`,
        undefined,
        [200],
      ),
    addCaseEvent: (params: { id: string }, input: AddCaseEventRequest) =>
      request<AddCaseEventResponse>(
        "POST",
        `/v1/control/cases/${encodeURIComponent(params.id)}/events`,
        input,
        [201],
      ),
    assignCase: (params: { id: string }, input: AssignCaseRequest) =>
      request<AssignCaseResponse>(
        "POST",
        `/v1/control/cases/${encodeURIComponent(params.id)}/assign`,
        input,
        [200],
      ),
    setCaseStatus: (params: { id: string }, input: SetCaseStatusRequest) =>
      request<SetCaseStatusResponse>(
        "POST",
        `/v1/control/cases/${encodeURIComponent(params.id)}/status`,
        input,
        [200],
      ),
    listCaseEvidence: (params: { id: string }) =>
      request<ListCaseEvidenceResponse>(
        "GET",
        `/v1/control/cases/${encodeURIComponent(params.id)}/evidence`,
        undefined,
        [200],
      ),
    addCaseEvidence: (params: { id: string }, input: AddCaseEvidenceRequest) =>
      request<AddCaseEvidenceResponse>(
        "POST",
        `/v1/control/cases/${encodeURIComponent(params.id)}/evidence`,
        input,
        [201],
      ),
    accessCaseEvidence: (params: { id: string; evidenceId: string }, input: AccessCaseEvidenceRequest) =>
      request<AccessCaseEvidenceResponse>(
        "POST",
        `/v1/control/cases/${encodeURIComponent(params.id)}/evidence/${encodeURIComponent(params.evidenceId)}/access`,
        input,
        [200],
      ),
    supersedeCaseEvidence: (params: { id: string }, input: SupersedeCaseEvidenceRequest) =>
      request<SupersedeCaseEvidenceResponse>(
        "POST",
        `/v1/control/evidence/${encodeURIComponent(params.id)}/supersede`,
        input,
        [200],
      ),
    listActiveTaxonomy: (query?: { taxonomy?: string; level?: string }) =>
      request<ListActiveTaxonomyResponse>(
        "GET",
        `/v1/taxonomy${queryString(query)}`,
        undefined,
        [200],
      ),
    listTaxonomy: (query?: { taxonomy?: string }) =>
      request<ListTaxonomyResponse>(
        "GET",
        `/v1/control/taxonomy${queryString(query)}`,
        undefined,
        [200],
      ),
    createTaxonomyNode: (input: CreateTaxonomyNodeRequest) =>
      request<CreateTaxonomyNodeResponse>(
        "POST",
        "/v1/control/taxonomy/nodes",
        input,
        [201],
      ),
    updateTaxonomyNode: (params: { id: string }, input: UpdateTaxonomyNodeRequest) =>
      request<UpdateTaxonomyNodeResponse>(
        "PATCH",
        `/v1/control/taxonomy/nodes/${encodeURIComponent(params.id)}`,
        input,
        [200],
      ),
    createTaxonomyAttribute: (input: CreateTaxonomyAttributeRequest) =>
      request<CreateTaxonomyAttributeResponse>(
        "POST",
        "/v1/control/taxonomy/attributes",
        input,
        [201],
      ),
    updateTaxonomyAttribute: (params: { id: string }, input: UpdateTaxonomyAttributeRequest) =>
      request<UpdateTaxonomyAttributeResponse>(
        "PATCH",
        `/v1/control/taxonomy/attributes/${encodeURIComponent(params.id)}`,
        input,
        [200],
      ),
    listPayouts: () =>
      request<ListPayoutsResponse>(
        "GET",
        "/v1/wallet/payouts",
        undefined,
        [200],
      ),
    cancelPayout: (params: { id: string }) =>
      request<CancelPayoutResponse>(
        "POST",
        `/v1/wallet/payouts/${encodeURIComponent(params.id)}/cancel`,
        undefined,
        [200, 400, 404, 409],
      ),
    getWalletBalance: () =>
      request<GetWalletBalanceResponse>(
        "GET",
        "/v1/wallet/balance",
        undefined,
        [200],
      ),
    getWalletStatement: (query?: { currency?: string; activityId?: string; before?: string; beforeId?: string; limit?: string }) =>
      request<GetWalletStatementResponse>(
        "GET",
        `/v1/wallet/statement${queryString(query)}`,
        undefined,
        [200],
      ),
    getVerificationLane: (params: { lane: string }) =>
      request<GetVerificationLaneResponse>(
        "GET",
        `/v1/verification/${encodeURIComponent(params.lane)}/status`,
        undefined,
        [200],
      ),
    createVerificationEvidence: (params: { lane: string }, input: CreateVerificationEvidenceRequest) =>
      request<CreateVerificationEvidenceResponse>(
        "POST",
        `/v1/verification/${encodeURIComponent(params.lane)}/evidence`,
        input,
        [201],
      ),
    readVerificationEvidence: (params: { lane: string; id: string }) =>
      request<ReadVerificationEvidenceResponse>(
        "GET",
        `/v1/verification/${encodeURIComponent(params.lane)}/evidence/${encodeURIComponent(params.id)}`,
        undefined,
        [200],
      ),
    startVerificationLane: (params: { lane: string }, input?: StartVerificationLaneRequest) =>
      request<StartVerificationLaneResponse>(
        "POST",
        `/v1/verification/${encodeURIComponent(params.lane)}/start`,
        input,
        [200],
      ),
    submitVerificationLane: (params: { lane: string }, headers: { "Idempotency-Key": string }) =>
      request<SubmitVerificationLaneResponse>(
        "POST",
        `/v1/verification/${encodeURIComponent(params.lane)}/submit`,
        undefined,
        [200],
        headers,
      ),
    withdrawVerificationLane: (params: { lane: string }) =>
      request<WithdrawVerificationLaneResponse>(
        "POST",
        `/v1/verification/${encodeURIComponent(params.lane)}/withdraw`,
        undefined,
        [200],
      ),
    listPayoutAccounts: () =>
      request<ListPayoutAccountsResponse>(
        "GET",
        "/v1/wallet/payout-accounts",
        undefined,
        [200],
      ),
    bindPayoutAccount: (input: BindPayoutAccountRequest) =>
      request<BindPayoutAccountResponse>(
        "POST",
        "/v1/wallet/payout-accounts",
        input,
        [201],
      ),
    disablePayoutAccount: (params: { id: string }, input: DisablePayoutAccountRequest) =>
      request<DisablePayoutAccountResponse>(
        "POST",
        `/v1/wallet/payout-accounts/${encodeURIComponent(params.id)}/disable`,
        input,
        [200],
      ),
    getCollectionAccount: () =>
      request<GetCollectionAccountResponse>(
        "GET",
        "/v1/wallet/collection-account",
        undefined,
        [200],
      ),
    createCollectionAccount: () =>
      request<CreateCollectionAccountResponse>(
        "POST",
        "/v1/wallet/collection-account",
        undefined,
        [201],
      ),
    requestWithdrawal: (input: RequestWithdrawalRequest, headers: { "Idempotency-Key": string }) =>
      request<RequestWithdrawalResponse>(
        "POST",
        "/v1/wallet/withdrawals",
        input,
        [201],
        headers,
      ),
    assignKycTier: (params: { id: string }, input: AssignKycTierRequest) =>
      request<AssignKycTierResponse>(
        "POST",
        `/v1/control/accounts/${encodeURIComponent(params.id)}/kyc-tier`,
        input,
        [200],
      ),
    getPaymentProvider: () =>
      request<GetPaymentProviderResponse>(
        "GET",
        "/v1/control/payments/provider",
        undefined,
        [200],
      ),
    setPaymentProvider: (input: SetPaymentProviderRequest) =>
      request<SetPaymentProviderResponse>(
        "POST",
        "/v1/control/payments/provider",
        input,
        [200],
      ),
    paystackWebhook: () =>
      request<PaystackWebhookResponse>(
        "POST",
        "/v1/webhooks/paystack",
        undefined,
        [200],
      ),
    listSellerEarnings: (query?: { from?: string; to?: string; before?: string; beforeId?: string; limit?: string }) =>
      request<ListSellerEarningsResponse>(
        "GET",
        `/v1/market/earnings${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    getSellerWithdrawalEligibility: () =>
      request<GetSellerWithdrawalEligibilityResponse>(
        "GET",
        "/v1/market/earnings/withdrawal-eligibility",
        undefined,
        [200, 400, 429],
      ),
    withdrawSellerEarnings: (input: WithdrawSellerEarningsRequest, headers: { "Idempotency-Key": string }) =>
      request<WithdrawSellerEarningsResponse>(
        "POST",
        "/v1/market/earnings/withdrawals",
        input,
        [201, 400, 403, 409, 429],
        headers,
      ),
    getSellerOrderEarnings: (params: { orderId: string }) =>
      request<GetSellerOrderEarningsResponse>(
        "GET",
        `/v1/market/earnings/${encodeURIComponent(params.orderId)}`,
        undefined,
        [200, 404, 429],
      ),
    listRiderEarnings: (query?: { from?: string; to?: string; before?: string; beforeId?: string; limit?: string }) =>
      request<ListRiderEarningsResponse>(
        "GET",
        `/v1/logistics/earnings${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    getRiderWithdrawalEligibility: () =>
      request<GetRiderWithdrawalEligibilityResponse>(
        "GET",
        "/v1/logistics/earnings/withdrawal-eligibility",
        undefined,
        [200, 400, 429],
      ),
    withdrawRiderEarnings: (input: WithdrawRiderEarningsRequest, headers: { "Idempotency-Key": string }) =>
      request<WithdrawRiderEarningsResponse>(
        "POST",
        "/v1/logistics/earnings/withdrawals",
        input,
        [201, 400, 403, 409, 429],
        headers,
      ),
    getRiderActivityEarnings: (params: { activityRef: string }) =>
      request<GetRiderActivityEarningsResponse>(
        "GET",
        `/v1/logistics/earnings/${encodeURIComponent(params.activityRef)}`,
        undefined,
        [200, 404, 429],
      ),
    listReconciliationRuns: (query?: { provider?: string; status?: string; currency?: string; cursor?: string }) =>
      request<ListReconciliationRunsResponse>(
        "GET",
        `/v1/control/finance/reconciliation${queryString(query)}`,
        undefined,
        [200],
      ),
    getReconciliationReport: (params: { id: string }) =>
      request<GetReconciliationReportResponse>(
        "GET",
        `/v1/control/finance/reconciliation/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404],
      ),
    listSplitSettlementReconciliation: (query?: { activityId?: string; activityRef?: string; limit?: string }) =>
      request<ListSplitSettlementReconciliationResponse>(
        "GET",
        `/v1/control/finance/reconciliation/split-settlements${queryString(query)}`,
        undefined,
        [200, 400, 403],
      ),
    requestSplitRefund: (params: { id: string }, input: RequestSplitRefundRequest) =>
      request<RequestSplitRefundResponse>(
        "POST",
        `/v1/control/finance/split-settlements/${encodeURIComponent(params.id)}/refunds`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    decideSplitRefund: (params: { id: string }, input: DecideSplitRefundRequest) =>
      request<DecideSplitRefundResponse>(
        "POST",
        `/v1/control/finance/split-refunds/${encodeURIComponent(params.id)}/decide`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    listFeeConfigurations: () =>
      request<ListFeeConfigurationsResponse>(
        "GET",
        "/v1/control/finance/fee-configurations",
        undefined,
        [200, 403],
      ),
    createDeliveryFeeConfiguration: (input: CreateDeliveryFeeConfigurationRequest) =>
      request<CreateDeliveryFeeConfigurationResponse>(
        "POST",
        "/v1/control/finance/fee-configurations/delivery-fee",
        input,
        [201, 400, 403, 409],
      ),
    createSellerCommissionConfiguration: (input: CreateSellerCommissionConfigurationRequest) =>
      request<CreateSellerCommissionConfigurationResponse>(
        "POST",
        "/v1/control/finance/fee-configurations/seller-commission",
        input,
        [201, 400, 403, 409],
      ),
    getFinancialTrace: (params: { correlationId: string }) =>
      request<GetFinancialTraceResponse>(
        "GET",
        `/v1/control/finance/trace/${encodeURIComponent(params.correlationId)}`,
        undefined,
        [200, 400],
      ),
    searchServiceListings: (query?: { q?: string; professionId?: string; skills?: string; cursor?: string; limit?: string }) =>
      request<SearchServiceListingsResponse>(
        "GET",
        `/v1/services/listings${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    createServiceListing: (input: CreateServiceListingRequest) =>
      request<CreateServiceListingResponse>(
        "POST",
        "/v1/services/listings",
        input,
        [201, 403, 429],
      ),
    listMyServiceListings: () =>
      request<ListMyServiceListingsResponse>(
        "GET",
        "/v1/services/listings/mine",
        undefined,
        [200, 429],
      ),
    getPublicServiceListing: (params: { id: string }) =>
      request<GetPublicServiceListingResponse>(
        "GET",
        `/v1/services/listings/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404],
      ),
    updateServiceListing: (params: { id: string }, input: UpdateServiceListingRequest) =>
      request<UpdateServiceListingResponse>(
        "PATCH",
        `/v1/services/listings/${encodeURIComponent(params.id)}`,
        input,
        [200, 404, 409, 429],
      ),
    publishServiceListing: (params: { id: string }) =>
      request<PublishServiceListingResponse>(
        "POST",
        `/v1/services/listings/${encodeURIComponent(params.id)}/publish`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    pauseServiceListing: (params: { id: string }) =>
      request<PauseServiceListingResponse>(
        "POST",
        `/v1/services/listings/${encodeURIComponent(params.id)}/pause`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    archiveServiceListing: (params: { id: string }) =>
      request<ArchiveServiceListingResponse>(
        "POST",
        `/v1/services/listings/${encodeURIComponent(params.id)}/archive`,
        undefined,
        [200, 403, 404, 429],
      ),
    listMyPortfolioItems: () =>
      request<ListMyPortfolioItemsResponse>(
        "GET",
        "/v1/services/portfolio",
        undefined,
        [200, 429],
      ),
    createPortfolioItem: (input: CreatePortfolioItemRequest) =>
      request<CreatePortfolioItemResponse>(
        "POST",
        "/v1/services/portfolio",
        input,
        [201, 400, 403, 429],
      ),
    beginPortfolioMediaUpload: (input: BeginPortfolioMediaUploadRequest) =>
      request<BeginPortfolioMediaUploadResponse>(
        "POST",
        "/v1/services/portfolio/media-upload",
        input,
        [201, 400, 403, 429, 503],
      ),
    listPublicPortfolioForProfessional: (params: { accountId: string }) =>
      request<ListPublicPortfolioForProfessionalResponse>(
        "GET",
        `/v1/services/portfolio/public/professionals/${encodeURIComponent(params.accountId)}`,
        undefined,
        [200, 404, 429],
      ),
    getPublicPortfolioItem: (params: { id: string }) =>
      request<GetPublicPortfolioItemResponse>(
        "GET",
        `/v1/services/portfolio/public/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    getMyPortfolioItem: (params: { id: string }) =>
      request<GetMyPortfolioItemResponse>(
        "GET",
        `/v1/services/portfolio/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    updatePortfolioItem: (params: { id: string }, input: UpdatePortfolioItemRequest) =>
      request<UpdatePortfolioItemResponse>(
        "PATCH",
        `/v1/services/portfolio/${encodeURIComponent(params.id)}`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    publishPortfolioItem: (params: { id: string }) =>
      request<PublishPortfolioItemResponse>(
        "POST",
        `/v1/services/portfolio/${encodeURIComponent(params.id)}/publish`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    unpublishPortfolioItem: (params: { id: string }) =>
      request<UnpublishPortfolioItemResponse>(
        "POST",
        `/v1/services/portfolio/${encodeURIComponent(params.id)}/unpublish`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    archivePortfolioItem: (params: { id: string }) =>
      request<ArchivePortfolioItemResponse>(
        "POST",
        `/v1/services/portfolio/${encodeURIComponent(params.id)}/archive`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    listMessagingThreads: () =>
      request<ListMessagingThreadsResponse>(
        "GET",
        "/v1/messaging/threads",
        undefined,
        [200, 429],
      ),
    createMessagingThread: (input: CreateMessagingThreadRequest) =>
      request<CreateMessagingThreadResponse>(
        "POST",
        "/v1/messaging/threads",
        input,
        [201, 400, 404, 409, 429],
      ),
    getMessagingThread: (params: { threadId: string }) =>
      request<GetMessagingThreadResponse>(
        "GET",
        `/v1/messaging/threads/${encodeURIComponent(params.threadId)}`,
        undefined,
        [200, 404, 429],
      ),
    listMessagingMessages: (params: { threadId: string }) =>
      request<ListMessagingMessagesResponse>(
        "GET",
        `/v1/messaging/threads/${encodeURIComponent(params.threadId)}/messages`,
        undefined,
        [200, 404, 429],
      ),
    sendMessagingMessage: (params: { threadId: string }, input: SendMessagingMessageRequest, headers: { "Idempotency-Key": string }) =>
      request<SendMessagingMessageResponse>(
        "POST",
        `/v1/messaging/threads/${encodeURIComponent(params.threadId)}/messages`,
        input,
        [201, 400, 404, 409, 429],
        headers,
      ),
    getMessagingReadState: (params: { threadId: string }) =>
      request<GetMessagingReadStateResponse>(
        "GET",
        `/v1/messaging/threads/${encodeURIComponent(params.threadId)}/read`,
        undefined,
        [200, 404, 429],
      ),
    markMessagingThreadRead: (params: { threadId: string }, input: MarkMessagingThreadReadRequest) =>
      request<MarkMessagingThreadReadResponse>(
        "POST",
        `/v1/messaging/threads/${encodeURIComponent(params.threadId)}/read`,
        input,
        [200, 400, 404, 429],
      ),
    listMessagingAttachments: (params: { messageId: string }) =>
      request<ListMessagingAttachmentsResponse>(
        "GET",
        `/v1/messaging/messages/${encodeURIComponent(params.messageId)}/attachments`,
        undefined,
        [200, 404, 429],
      ),
    beginMessagingAttachmentUpload: (params: { messageId: string }, input: BeginMessagingAttachmentUploadRequest) =>
      request<BeginMessagingAttachmentUploadResponse>(
        "POST",
        `/v1/messaging/messages/${encodeURIComponent(params.messageId)}/attachments`,
        input,
        [201, 400, 403, 404, 429, 503],
      ),
    readMessagingAttachment: (params: { messageId: string; attachmentId: string }) =>
      request<ReadMessagingAttachmentResponse>(
        "GET",
        `/v1/messaging/messages/${encodeURIComponent(params.messageId)}/attachments/${encodeURIComponent(params.attachmentId)}/read`,
        undefined,
        [200, 404, 409, 429, 503],
      ),
    listNotifications: (query?: { limit?: string; cursor?: string }) =>
      request<ListNotificationsResponse>(
        "GET",
        `/v1/notifications${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    markNotificationRead: (params: { notificationId: string }) =>
      request<MarkNotificationReadResponse>(
        "POST",
        `/v1/notifications/${encodeURIComponent(params.notificationId)}/read`,
        undefined,
        [200, 404, 429],
      ),
    searchJobs: (query?: { q?: string; professionId?: string; locationText?: string; cursor?: string; limit?: string }) =>
      request<SearchJobsResponse>(
        "GET",
        `/v1/services/jobs${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    createJob: (input: CreateJobRequest) =>
      request<CreateJobResponse>(
        "POST",
        "/v1/services/jobs",
        input,
        [201, 403, 404, 429],
      ),
    listMyJobs: () =>
      request<ListMyJobsResponse>(
        "GET",
        "/v1/services/jobs/mine",
        undefined,
        [200, 429],
      ),
    getJob: (params: { id: string }) =>
      request<GetJobResponse>(
        "GET",
        `/v1/services/jobs/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404],
      ),
    updateJob: (params: { id: string }, input: UpdateJobRequest) =>
      request<UpdateJobResponse>(
        "PATCH",
        `/v1/services/jobs/${encodeURIComponent(params.id)}`,
        input,
        [200, 403, 404, 409, 429],
      ),
    publishJob: (params: { id: string }) =>
      request<PublishJobResponse>(
        "POST",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/publish`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    pauseJob: (params: { id: string }) =>
      request<PauseJobResponse>(
        "POST",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/pause`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    resumeJob: (params: { id: string }) =>
      request<ResumeJobResponse>(
        "POST",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/resume`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    closeJob: (params: { id: string }) =>
      request<CloseJobResponse>(
        "POST",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/close`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    cancelJob: (params: { id: string }) =>
      request<CancelJobResponse>(
        "POST",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/cancel`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    listJobApplications: (params: { id: string }) =>
      request<ListJobApplicationsResponse>(
        "GET",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/applications`,
        undefined,
        [200, 403, 404, 429],
      ),
    createApplication: (params: { id: string }, input: CreateApplicationRequest) =>
      request<CreateApplicationResponse>(
        "POST",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/applications`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getJobApplication: (params: { id: string; applicationId: string }) =>
      request<GetJobApplicationResponse>(
        "GET",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/applications/${encodeURIComponent(params.applicationId)}`,
        undefined,
        [200, 403, 404, 429],
      ),
    decideJobApplication: (params: { id: string; applicationId: string }, input: DecideJobApplicationRequest) =>
      request<DecideJobApplicationResponse>(
        "POST",
        `/v1/services/jobs/${encodeURIComponent(params.id)}/applications/${encodeURIComponent(params.applicationId)}/decision`,
        input,
        [200, 403, 404, 409, 429],
      ),
    listMyApplications: () =>
      request<ListMyApplicationsResponse>(
        "GET",
        "/v1/services/applications/mine",
        undefined,
        [200, 429],
      ),
    getOwnApplication: (params: { id: string }) =>
      request<GetOwnApplicationResponse>(
        "GET",
        `/v1/services/applications/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    updateApplication: (params: { id: string }, input: UpdateApplicationRequest) =>
      request<UpdateApplicationResponse>(
        "PATCH",
        `/v1/services/applications/${encodeURIComponent(params.id)}`,
        input,
        [200, 403, 404, 409, 429],
      ),
    submitApplication: (params: { id: string }) =>
      request<SubmitApplicationResponse>(
        "POST",
        `/v1/services/applications/${encodeURIComponent(params.id)}/submit`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    withdrawApplication: (params: { id: string }) =>
      request<WithdrawApplicationResponse>(
        "POST",
        `/v1/services/applications/${encodeURIComponent(params.id)}/withdraw`,
        undefined,
        [200, 404, 409, 429],
      ),
    listMyEngagements: () =>
      request<ListMyEngagementsResponse>(
        "GET",
        "/v1/services/engagements",
        undefined,
        [200, 429],
      ),
    createEngagement: (input: CreateEngagementRequest, headers: { "Idempotency-Key": string }) =>
      request<CreateEngagementResponse>(
        "POST",
        "/v1/services/engagements",
        input,
        [201, 400, 403, 404, 409, 429],
        headers,
      ),
    getEngagement: (params: { id: string }) =>
      request<GetEngagementResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    cancelEngagement: (params: { id: string }) =>
      request<CancelEngagementResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/cancel`,
        undefined,
        [200, 404, 409, 429],
      ),
    listMilestones: (params: { id: string }) =>
      request<ListMilestonesResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/milestones`,
        undefined,
        [200, 404, 429],
      ),
    getMilestone: (params: { id: string; milestoneId: string }) =>
      request<GetMilestoneResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/milestones/${encodeURIComponent(params.milestoneId)}`,
        undefined,
        [200, 404, 429],
      ),
    submitDeliverable: (params: { id: string; milestoneId: string }, input: SubmitDeliverableRequest) =>
      request<SubmitDeliverableResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/milestones/${encodeURIComponent(params.milestoneId)}/deliverables`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    decideMilestone: (params: { id: string; milestoneId: string }, input: DecideMilestoneRequest) =>
      request<DecideMilestoneResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/milestones/${encodeURIComponent(params.milestoneId)}/decision`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    uploadServiceEvidence: (params: { id: string }, input: UploadServiceEvidenceRequest) =>
      request<UploadServiceEvidenceResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/evidence`,
        input,
        [201, 400, 403, 404, 429, 503],
      ),
    readServiceEvidence: (params: { id: string; evidenceId: string }) =>
      request<ReadServiceEvidenceResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/evidence/${encodeURIComponent(params.evidenceId)}/read`,
        undefined,
        [200, 404, 409, 429, 503],
      ),
    listEngagementAppointments: (params: { id: string }) =>
      request<ListEngagementAppointmentsResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/appointments`,
        undefined,
        [200, 404, 429],
      ),
    createAppointment: (params: { id: string }, input: CreateAppointmentRequest) =>
      request<CreateAppointmentResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/appointments`,
        input,
        [201, 400, 404, 409, 429],
      ),
    getAppointment: (params: { appointmentId: string }) =>
      request<GetAppointmentResponse>(
        "GET",
        `/v1/services/appointments/${encodeURIComponent(params.appointmentId)}`,
        undefined,
        [200, 404, 429],
      ),
    rescheduleAppointment: (params: { appointmentId: string }, input: RescheduleAppointmentRequest) =>
      request<RescheduleAppointmentResponse>(
        "POST",
        `/v1/services/appointments/${encodeURIComponent(params.appointmentId)}/reschedule`,
        input,
        [200, 400, 404, 409, 429],
      ),
    cancelAppointment: (params: { appointmentId: string }, input: CancelAppointmentRequest) =>
      request<CancelAppointmentResponse>(
        "POST",
        `/v1/services/appointments/${encodeURIComponent(params.appointmentId)}/cancel`,
        input,
        [200, 400, 404, 409, 429],
      ),
    listAvailability: () =>
      request<ListAvailabilityResponse>(
        "GET",
        "/v1/services/availability",
        undefined,
        [200, 429],
      ),
    createAvailabilityWindow: (input: CreateAvailabilityWindowRequest) =>
      request<CreateAvailabilityWindowResponse>(
        "POST",
        "/v1/services/availability",
        input,
        [201, 400, 429],
      ),
    updateAvailabilityWindow: (params: { windowId: string }, input: UpdateAvailabilityWindowRequest) =>
      request<UpdateAvailabilityWindowResponse>(
        "PATCH",
        `/v1/services/availability/${encodeURIComponent(params.windowId)}`,
        input,
        [200, 400, 404, 429],
      ),
    listEngagementReviews: (params: { id: string }) =>
      request<ListEngagementReviewsResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/reviews`,
        undefined,
        [200, 404, 429],
      ),
    submitReview: (params: { id: string }, input: SubmitReviewRequest) =>
      request<SubmitReviewResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/reviews`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    postReviewResponse: (params: { reviewId: string }, input: PostReviewResponseRequest) =>
      request<PostReviewResponseResponse>(
        "POST",
        `/v1/services/reviews/${encodeURIComponent(params.reviewId)}/response`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getRatingSummary: (params: { accountId: string }) =>
      request<GetRatingSummaryResponse>(
        "GET",
        `/v1/services/ratings/${encodeURIComponent(params.accountId)}`,
        undefined,
        [200, 404, 429],
      ),
    moderateReview: (params: { reviewId: string }, input: ModerateReviewRequest) =>
      request<ModerateReviewResponse>(
        "POST",
        `/v1/control/services/reviews/${encodeURIComponent(params.reviewId)}/moderation`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    fundEngagement: (params: { id: string }, input: FundEngagementRequest, headers: { "Idempotency-Key": string }) =>
      request<FundEngagementResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/fund`,
        input,
        [201, 400, 403, 404, 409, 429],
        headers,
      ),
    releaseMilestone: (params: { id: string; milestoneId: string }, input: ReleaseMilestoneRequest, headers: { "Idempotency-Key": string }) =>
      request<ReleaseMilestoneResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/milestones/${encodeURIComponent(params.milestoneId)}/release`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    getEscrowStatement: (params: { id: string }) =>
      request<GetEscrowStatementResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/escrow`,
        undefined,
        [200, 404, 429],
      ),
    getServicesEarnings: () =>
      request<GetServicesEarningsResponse>(
        "GET",
        "/v1/services/earnings",
        undefined,
        [200, 429],
      ),
    getServicesEngagementEarnings: (params: { id: string }) =>
      request<GetServicesEngagementEarningsResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/earnings`,
        undefined,
        [200, 404, 429],
      ),
    getServicesWithdrawalEligibility: () =>
      request<GetServicesWithdrawalEligibilityResponse>(
        "GET",
        "/v1/services/earnings/withdrawal-eligibility",
        undefined,
        [200, 429],
      ),
    listServiceDisputes: (params: { id: string }) =>
      request<ListServiceDisputesResponse>(
        "GET",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/disputes`,
        undefined,
        [200, 404, 429],
      ),
    openServiceDispute: (params: { id: string }, input: OpenServiceDisputeRequest) =>
      request<OpenServiceDisputeResponse>(
        "POST",
        `/v1/services/engagements/${encodeURIComponent(params.id)}/disputes`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getServiceDispute: (params: { id: string }) =>
      request<GetServiceDisputeResponse>(
        "GET",
        `/v1/services/disputes/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    listServiceDisputeEvidence: (params: { id: string }) =>
      request<ListServiceDisputeEvidenceResponse>(
        "GET",
        `/v1/services/disputes/${encodeURIComponent(params.id)}/evidence`,
        undefined,
        [200, 404, 429],
      ),
    uploadServiceDisputeEvidence: (params: { id: string }, input: UploadServiceDisputeEvidenceRequest) =>
      request<UploadServiceDisputeEvidenceResponse>(
        "POST",
        `/v1/services/disputes/${encodeURIComponent(params.id)}/evidence`,
        input,
        [201, 400, 403, 404, 409, 429, 503],
      ),
    readServiceDisputeEvidence: (params: { id: string; evidenceId: string }) =>
      request<ReadServiceDisputeEvidenceResponse>(
        "GET",
        `/v1/services/disputes/${encodeURIComponent(params.id)}/evidence/${encodeURIComponent(params.evidenceId)}/read`,
        undefined,
        [200, 404, 409, 429, 503],
      ),
    getControlServiceDispute: (params: { id: string }) =>
      request<GetControlServiceDisputeResponse>(
        "GET",
        `/v1/control/services/disputes/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 403, 404, 429],
      ),
    changeServiceDisputeStatus: (params: { id: string }, input: ChangeServiceDisputeStatusRequest) =>
      request<ChangeServiceDisputeStatusResponse>(
        "POST",
        `/v1/control/services/disputes/${encodeURIComponent(params.id)}/status`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    requestServiceDisputeOutcome: (params: { id: string }, input: RequestServiceDisputeOutcomeRequest) =>
      request<RequestServiceDisputeOutcomeResponse>(
        "POST",
        `/v1/control/services/disputes/${encodeURIComponent(params.id)}/outcomes`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    decideServiceDisputeOutcome: (params: { id: string; requestId: string }, input: DecideServiceDisputeOutcomeRequest) =>
      request<DecideServiceDisputeOutcomeResponse>(
        "POST",
        `/v1/control/services/disputes/${encodeURIComponent(params.id)}/outcomes/${encodeURIComponent(params.requestId)}/decide`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    listOrderDisputes: (params: { id: string }) =>
      request<ListOrderDisputesResponse>(
        "GET",
        `/v1/market/orders/${encodeURIComponent(params.id)}/disputes`,
        undefined,
        [200, 404, 429],
      ),
    openOrderDispute: (params: { id: string }, input: OpenOrderDisputeRequest) =>
      request<OpenOrderDisputeResponse>(
        "POST",
        `/v1/market/orders/${encodeURIComponent(params.id)}/disputes`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    listErrandDisputes: (params: { id: string }) =>
      request<ListErrandDisputesResponse>(
        "GET",
        `/v1/errands/${encodeURIComponent(params.id)}/disputes`,
        undefined,
        [200, 404, 429],
      ),
    openErrandDispute: (params: { id: string }, input: OpenErrandDisputeRequest) =>
      request<OpenErrandDisputeResponse>(
        "POST",
        `/v1/errands/${encodeURIComponent(params.id)}/disputes`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getCommerceDispute: (params: { id: string }) =>
      request<GetCommerceDisputeResponse>(
        "GET",
        `/v1/disputes/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    listCommerceDisputeEvidence: (params: { id: string }) =>
      request<ListCommerceDisputeEvidenceResponse>(
        "GET",
        `/v1/disputes/${encodeURIComponent(params.id)}/evidence`,
        undefined,
        [200, 404, 429],
      ),
    uploadCommerceDisputeEvidence: (params: { id: string }, input: UploadCommerceDisputeEvidenceRequest) =>
      request<UploadCommerceDisputeEvidenceResponse>(
        "POST",
        `/v1/disputes/${encodeURIComponent(params.id)}/evidence`,
        input,
        [201, 400, 403, 404, 409, 429, 503],
      ),
    readCommerceDisputeEvidence: (params: { id: string; evidenceId: string }) =>
      request<ReadCommerceDisputeEvidenceResponse>(
        "GET",
        `/v1/disputes/${encodeURIComponent(params.id)}/evidence/${encodeURIComponent(params.evidenceId)}/read`,
        undefined,
        [200, 404, 409, 429, 503],
      ),
    listControlCommerceDisputes: (query?: { activityId?: string; activityRef?: string; status?: string; limit?: string }) =>
      request<ListControlCommerceDisputesResponse>(
        "GET",
        `/v1/control/disputes${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    getControlCommerceDispute: (params: { id: string }) =>
      request<GetControlCommerceDisputeResponse>(
        "GET",
        `/v1/control/disputes/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 403, 404, 429],
      ),
    changeCommerceDisputeStatus: (params: { id: string }, input: ChangeCommerceDisputeStatusRequest) =>
      request<ChangeCommerceDisputeStatusResponse>(
        "POST",
        `/v1/control/disputes/${encodeURIComponent(params.id)}/status`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    requestCommerceDisputeOutcome: (params: { id: string }, input: RequestCommerceDisputeOutcomeRequest) =>
      request<RequestCommerceDisputeOutcomeResponse>(
        "POST",
        `/v1/control/disputes/${encodeURIComponent(params.id)}/outcomes`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    decideCommerceDisputeOutcome: (params: { id: string; requestId: string }, input: DecideCommerceDisputeOutcomeRequest) =>
      request<DecideCommerceDisputeOutcomeResponse>(
        "POST",
        `/v1/control/disputes/${encodeURIComponent(params.id)}/outcomes/${encodeURIComponent(params.requestId)}/decide`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    listOrderRatings: (params: { id: string }) =>
      request<ListOrderRatingsResponse>(
        "GET",
        `/v1/market/orders/${encodeURIComponent(params.id)}/ratings`,
        undefined,
        [200, 404, 429],
      ),
    submitOrderRating: (params: { id: string }, input: SubmitOrderRatingRequest) =>
      request<SubmitOrderRatingResponse>(
        "POST",
        `/v1/market/orders/${encodeURIComponent(params.id)}/ratings`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    respondToOrderRating: (params: { ratingId: string }, input: RespondToOrderRatingRequest) =>
      request<RespondToOrderRatingResponse>(
        "POST",
        `/v1/market/ratings/${encodeURIComponent(params.ratingId)}/response`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getMarketRatingSummary: (params: { accountId: string }) =>
      request<GetMarketRatingSummaryResponse>(
        "GET",
        `/v1/market/ratings/${encodeURIComponent(params.accountId)}`,
        undefined,
        [200, 404, 429],
      ),
    moderateOrderRating: (params: { ratingId: string }, input: ModerateOrderRatingRequest) =>
      request<ModerateOrderRatingResponse>(
        "POST",
        `/v1/control/market/ratings/${encodeURIComponent(params.ratingId)}/moderation`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    listErrandRatings: (params: { id: string }) =>
      request<ListErrandRatingsResponse>(
        "GET",
        `/v1/errands/${encodeURIComponent(params.id)}/ratings`,
        undefined,
        [200, 404, 429],
      ),
    submitErrandRating: (params: { id: string }, input: SubmitErrandRatingRequest) =>
      request<SubmitErrandRatingResponse>(
        "POST",
        `/v1/errands/${encodeURIComponent(params.id)}/ratings`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    respondToErrandRating: (params: { ratingId: string }, input: RespondToErrandRatingRequest) =>
      request<RespondToErrandRatingResponse>(
        "POST",
        `/v1/errands/ratings/${encodeURIComponent(params.ratingId)}/response`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getErrandRatingSummary: (params: { accountId: string }) =>
      request<GetErrandRatingSummaryResponse>(
        "GET",
        `/v1/errands/ratings/${encodeURIComponent(params.accountId)}`,
        undefined,
        [200, 404, 429],
      ),
    moderateErrandRating: (params: { ratingId: string }, input: ModerateErrandRatingRequest) =>
      request<ModerateErrandRatingResponse>(
        "POST",
        `/v1/control/errands/ratings/${encodeURIComponent(params.ratingId)}/moderation`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    getMyStore: () =>
      request<GetMyStoreResponse>(
        "GET",
        "/v1/market/stores/mine",
        undefined,
        [200, 429],
      ),
    createStore: (input: CreateStoreRequest) =>
      request<CreateStoreResponse>(
        "POST",
        "/v1/market/stores",
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getStore: (params: { id: string }) =>
      request<GetStoreResponse>(
        "GET",
        `/v1/market/stores/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    updateStore: (params: { id: string }, input: UpdateStoreRequest) =>
      request<UpdateStoreResponse>(
        "PATCH",
        `/v1/market/stores/${encodeURIComponent(params.id)}`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    listMyProducts: () =>
      request<ListMyProductsResponse>(
        "GET",
        "/v1/market/products/mine",
        undefined,
        [200, 429],
      ),
    createProduct: (input: CreateProductRequest) =>
      request<CreateProductResponse>(
        "POST",
        "/v1/market/products",
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    beginProductMediaUpload: (input: BeginProductMediaUploadRequest) =>
      request<BeginProductMediaUploadResponse>(
        "POST",
        "/v1/market/products/media-upload",
        input,
        [201, 400, 403, 429, 503],
      ),
    getMyProduct: (params: { id: string }) =>
      request<GetMyProductResponse>(
        "GET",
        `/v1/market/products/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    updateProduct: (params: { id: string }, input: UpdateProductRequest) =>
      request<UpdateProductResponse>(
        "PATCH",
        `/v1/market/products/${encodeURIComponent(params.id)}`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    publishProduct: (params: { id: string }) =>
      request<PublishProductResponse>(
        "POST",
        `/v1/market/products/${encodeURIComponent(params.id)}/publish`,
        undefined,
        [200, 400, 403, 404, 409, 429],
      ),
    pauseProduct: (params: { id: string }) =>
      request<PauseProductResponse>(
        "POST",
        `/v1/market/products/${encodeURIComponent(params.id)}/pause`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    unpublishProduct: (params: { id: string }) =>
      request<UnpublishProductResponse>(
        "POST",
        `/v1/market/products/${encodeURIComponent(params.id)}/unpublish`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    archiveProduct: (params: { id: string }) =>
      request<ArchiveProductResponse>(
        "POST",
        `/v1/market/products/${encodeURIComponent(params.id)}/archive`,
        undefined,
        [200, 403, 404, 409, 429],
      ),
    addProductMedia: (params: { id: string }, input: AddProductMediaRequest) =>
      request<AddProductMediaResponse>(
        "POST",
        `/v1/market/products/${encodeURIComponent(params.id)}/media`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getProductInventory: (params: { id: string }) =>
      request<GetProductInventoryResponse>(
        "GET",
        `/v1/market/products/${encodeURIComponent(params.id)}/inventory`,
        undefined,
        [200, 404, 429],
      ),
    adjustProductInventory: (params: { id: string }, input: AdjustProductInventoryRequest) =>
      request<AdjustProductInventoryResponse>(
        "POST",
        `/v1/market/products/${encodeURIComponent(params.id)}/inventory/adjust`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    browseCatalogueProducts: (query?: { q?: string; storeId?: string; categoryId?: string; subcategoryId?: string; productTypeId?: string; cursor?: string; limit?: string }) =>
      request<BrowseCatalogueProductsResponse>(
        "GET",
        `/v1/market/catalogue/products${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    getPublicProduct: (params: { id: string }) =>
      request<GetPublicProductResponse>(
        "GET",
        `/v1/market/catalogue/products/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    browseCatalogueStores: (query?: { q?: string; categoryId?: string; cursor?: string; limit?: string }) =>
      request<BrowseCatalogueStoresResponse>(
        "GET",
        `/v1/market/catalogue/stores${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    getPublicStore: (params: { id: string }) =>
      request<GetPublicStoreResponse>(
        "GET",
        `/v1/market/catalogue/stores/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    getMyCart: () =>
      request<GetMyCartResponse>(
        "GET",
        "/v1/market/cart",
        undefined,
        [200, 429],
      ),
    addCartItem: (input: AddCartItemRequest) =>
      request<AddCartItemResponse>(
        "POST",
        "/v1/market/cart/items",
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    updateCartItem: (params: { itemId: string }, input: UpdateCartItemRequest) =>
      request<UpdateCartItemResponse>(
        "PATCH",
        `/v1/market/cart/items/${encodeURIComponent(params.itemId)}`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    removeCartItem: (params: { itemId: string }) =>
      request<RemoveCartItemResponse>(
        "DELETE",
        `/v1/market/cart/items/${encodeURIComponent(params.itemId)}`,
        undefined,
        [200, 403, 404, 429],
      ),
    checkoutSummary: (input: CheckoutSummaryRequest) =>
      request<CheckoutSummaryResponse>(
        "POST",
        "/v1/market/cart/checkout",
        input,
        [200, 400, 403, 404, 409, 429, 503],
      ),
    listMyOrders: (query?: { status?: string; cursor?: string; limit?: string }) =>
      request<ListMyOrdersResponse>(
        "GET",
        `/v1/market/orders${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    placeOrder: (input: PlaceOrderRequest, headers: { "Idempotency-Key": string }) =>
      request<PlaceOrderResponse>(
        "POST",
        "/v1/market/orders",
        input,
        [201, 400, 403, 404, 409, 429, 503],
        headers,
      ),
    getMyOrder: (params: { id: string }) =>
      request<GetMyOrderResponse>(
        "GET",
        `/v1/market/orders/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    listMyOrderEvents: (params: { id: string }) =>
      request<ListMyOrderEventsResponse>(
        "GET",
        `/v1/market/orders/${encodeURIComponent(params.id)}/events`,
        undefined,
        [200, 404, 429],
      ),
    cancelMyOrder: (params: { id: string }, input: CancelMyOrderRequest) =>
      request<CancelMyOrderResponse>(
        "POST",
        `/v1/market/orders/${encodeURIComponent(params.id)}/cancel`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    fundOrder: (params: { id: string }, input: FundOrderRequest, headers: { "Idempotency-Key": string }) =>
      request<FundOrderResponse>(
        "POST",
        `/v1/market/orders/${encodeURIComponent(params.id)}/fund`,
        input,
        [201, 400, 403, 404, 409, 429],
        headers,
      ),
    confirmOrder: (params: { id: string }, input: ConfirmOrderRequest, headers?: { "If-Match"?: string }) =>
      request<ConfirmOrderResponse>(
        "POST",
        `/v1/market/orders/${encodeURIComponent(params.id)}/confirm`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    getOrderSettlement: (params: { id: string }) =>
      request<GetOrderSettlementResponse>(
        "GET",
        `/v1/market/orders/${encodeURIComponent(params.id)}/settlement`,
        undefined,
        [200, 404, 429],
      ),
    listSellerOrders: (query?: { status?: string; cursor?: string; limit?: string }) =>
      request<ListSellerOrdersResponse>(
        "GET",
        `/v1/market/seller/orders${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    getSellerOrder: (params: { id: string }) =>
      request<GetSellerOrderResponse>(
        "GET",
        `/v1/market/seller/orders/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 403, 404, 429],
      ),
    listSellerOrderEvents: (params: { id: string }) =>
      request<ListSellerOrderEventsResponse>(
        "GET",
        `/v1/market/seller/orders/${encodeURIComponent(params.id)}/events`,
        undefined,
        [200, 403, 404, 429],
      ),
    acceptSellerOrder: (params: { id: string }, input: AcceptSellerOrderRequest, headers?: { "If-Match"?: string }) =>
      request<AcceptSellerOrderResponse>(
        "POST",
        `/v1/market/seller/orders/${encodeURIComponent(params.id)}/accept`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    markSellerOrderReady: (params: { id: string }, input: MarkSellerOrderReadyRequest, headers?: { "If-Match"?: string }) =>
      request<MarkSellerOrderReadyResponse>(
        "POST",
        `/v1/market/seller/orders/${encodeURIComponent(params.id)}/ready`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    cancelSellerOrder: (params: { id: string }, input: CancelSellerOrderRequest, headers?: { "If-Match"?: string }) =>
      request<CancelSellerOrderResponse>(
        "POST",
        `/v1/market/seller/orders/${encodeURIComponent(params.id)}/cancel`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    getSellerOrderInvoice: (params: { id: string }) =>
      request<GetSellerOrderInvoiceResponse>(
        "GET",
        `/v1/market/seller/orders/${encodeURIComponent(params.id)}/invoice`,
        undefined,
        [200, 403, 404, 429],
      ),
    issueSellerOrderInvoice: (params: { id: string }, input: IssueSellerOrderInvoiceRequest, headers?: { "If-Match"?: string }) =>
      request<IssueSellerOrderInvoiceResponse>(
        "POST",
        `/v1/market/seller/orders/${encodeURIComponent(params.id)}/invoice`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    listMyErrands: (query?: { status?: string; cursor?: string; limit?: string }) =>
      request<ListMyErrandsResponse>(
        "GET",
        `/v1/errands${queryString(query)}`,
        undefined,
        [200, 400, 429],
      ),
    createErrand: (input: CreateErrandRequest) =>
      request<CreateErrandResponse>(
        "POST",
        "/v1/errands",
        input,
        [201, 400, 403, 429],
      ),
    getMyErrand: (params: { id: string }) =>
      request<GetMyErrandResponse>(
        "GET",
        `/v1/errands/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    updateErrandDraft: (params: { id: string }, input: UpdateErrandDraftRequest) =>
      request<UpdateErrandDraftResponse>(
        "PATCH",
        `/v1/errands/${encodeURIComponent(params.id)}`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    reviewMyErrand: (params: { id: string }) =>
      request<ReviewMyErrandResponse>(
        "GET",
        `/v1/errands/${encodeURIComponent(params.id)}/review`,
        undefined,
        [200, 404, 409, 429, 503],
      ),
    submitErrand: (params: { id: string }, input: SubmitErrandRequest) =>
      request<SubmitErrandResponse>(
        "POST",
        `/v1/errands/${encodeURIComponent(params.id)}/submit`,
        input,
        [200, 400, 403, 404, 409, 429, 503],
      ),
    cancelErrand: (params: { id: string }, input: CancelErrandRequest) =>
      request<CancelErrandResponse>(
        "POST",
        `/v1/errands/${encodeURIComponent(params.id)}/cancel`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    confirmErrandCompletion: (params: { id: string }, input: ConfirmErrandCompletionRequest) =>
      request<ConfirmErrandCompletionResponse>(
        "POST",
        `/v1/errands/${encodeURIComponent(params.id)}/confirm`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    fundErrand: (params: { id: string }, input: FundErrandRequest, headers: { "Idempotency-Key": string }) =>
      request<FundErrandResponse>(
        "POST",
        `/v1/errands/${encodeURIComponent(params.id)}/fund`,
        input,
        [201, 400, 403, 404, 409, 429],
        headers,
      ),
    getErrandSettlement: (params: { id: string }) =>
      request<GetErrandSettlementResponse>(
        "GET",
        `/v1/errands/${encodeURIComponent(params.id)}/settlement`,
        undefined,
        [200, 404, 429],
      ),
    listMyErrandEvents: (params: { id: string }) =>
      request<ListMyErrandEventsResponse>(
        "GET",
        `/v1/errands/${encodeURIComponent(params.id)}/events`,
        undefined,
        [200, 404, 429],
      ),
    getErrandLifecycle: (params: { id: string }) =>
      request<GetErrandLifecycleResponse>(
        "GET",
        `/v1/errands/${encodeURIComponent(params.id)}/lifecycle`,
        undefined,
        [200, 404, 429],
      ),
    getMyProviderProfile: () =>
      request<GetMyProviderProfileResponse>(
        "GET",
        "/v1/logistics/provider/profile",
        undefined,
        [200, 403, 429],
      ),
    createProviderProfile: (input: CreateProviderProfileRequest) =>
      request<CreateProviderProfileResponse>(
        "POST",
        "/v1/logistics/provider/profile",
        input,
        [201, 400, 403, 409, 429],
      ),
    updateProviderProfile: (input: UpdateProviderProfileRequest, headers?: { "If-Match"?: string }) =>
      request<UpdateProviderProfileResponse>(
        "PATCH",
        "/v1/logistics/provider/profile",
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    updateProviderAvailability: (input: UpdateProviderAvailabilityRequest, headers?: { "If-Match"?: string }) =>
      request<UpdateProviderAvailabilityResponse>(
        "PATCH",
        "/v1/logistics/provider/profile/availability",
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    browseRequestPool: (query?: { kind?: string; cursor?: string; limit?: string }) =>
      request<BrowseRequestPoolResponse>(
        "GET",
        `/v1/logistics/request-pool${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    broadcastDispatch: (input: BroadcastDispatchRequest) =>
      request<BroadcastDispatchResponse>(
        "POST",
        "/v1/logistics/dispatch",
        input,
        [200, 400, 403, 404, 409, 429, 503],
      ),
    listMyAssignments: (query?: { status?: string; limit?: string; cursor?: string }) =>
      request<ListMyAssignmentsResponse>(
        "GET",
        `/v1/logistics/assignments${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    getMyAssignment: (params: { id: string }) =>
      request<GetMyAssignmentResponse>(
        "GET",
        `/v1/logistics/assignments/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 403, 404, 429],
      ),
    acceptAssignment: (params: { id: string }, input: AcceptAssignmentRequest, headers: { "Idempotency-Key": string }) =>
      request<AcceptAssignmentResponse>(
        "POST",
        `/v1/logistics/assignments/${encodeURIComponent(params.id)}/accept`,
        input,
        [200, 400, 403, 404, 409, 429, 503],
        headers,
      ),
    getDeliveryByAssignment: (params: { assignmentId: string }) =>
      request<GetDeliveryByAssignmentResponse>(
        "GET",
        `/v1/logistics/deliveries/assignment/${encodeURIComponent(params.assignmentId)}`,
        undefined,
        [200, 404, 429],
      ),
    getDelivery: (params: { id: string }) =>
      request<GetDeliveryResponse>(
        "GET",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 404, 429],
      ),
    getDeliveryConfirmationCode: (params: { id: string }) =>
      request<GetDeliveryConfirmationCodeResponse>(
        "GET",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/confirmation-code`,
        undefined,
        [200, 404, 429, 503],
      ),
    progressDelivery: (params: { id: string }, input: ProgressDeliveryRequest, headers: { "Idempotency-Key": string }) =>
      request<ProgressDeliveryResponse>(
        "POST",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/progress`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    completeDeliveryStop: (params: { id: string }, input: CompleteDeliveryStopRequest, headers: { "Idempotency-Key": string }) =>
      request<CompleteDeliveryStopResponse>(
        "POST",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/stops/complete`,
        input,
        [200, 400, 403, 404, 409, 429],
        headers,
      ),
    completeDelivery: (params: { id: string }, input: CompleteDeliveryRequest, headers: { "Idempotency-Key": string }) =>
      request<CompleteDeliveryResponse>(
        "POST",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/complete`,
        input,
        [200, 400, 403, 404, 409, 429, 503],
        headers,
      ),
    listDeliveryEvents: (params: { id: string }, query?: { cursor?: string; limit?: string }) =>
      request<ListDeliveryEventsResponse>(
        "GET",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/events${queryString(query)}`,
        undefined,
        [200, 400, 404, 429],
      ),
    getProofOfDelivery: (params: { id: string }) =>
      request<GetProofOfDeliveryResponse>(
        "GET",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/proof-of-delivery`,
        undefined,
        [200, 404, 429],
      ),
    uploadProofOfDelivery: (params: { id: string }, input: UploadProofOfDeliveryRequest) =>
      request<UploadProofOfDeliveryResponse>(
        "POST",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/proof-of-delivery`,
        input,
        [201, 400, 403, 404, 409, 429, 503],
      ),
    readProofOfDelivery: (params: { id: string; evidenceId: string }) =>
      request<ReadProofOfDeliveryResponse>(
        "GET",
        `/v1/logistics/deliveries/${encodeURIComponent(params.id)}/proof-of-delivery/${encodeURIComponent(params.evidenceId)}/read`,
        undefined,
        [200, 403, 404, 409, 429, 503],
      ),
    openTrackingStream: (params: { contextType: string; contextId: string }, query?: { cursor?: string }, headers?: { "Last-Event-ID"?: string }) =>
      streamEvents<{ "id": string; "contextType": "order" | "errand"; "contextId": string; "deliveryId": string; "sequence": number; "eventType": "DELIVERY_STATUS_CHANGED" | "DELIVERY_PROGRESS" | "STOP_COMPLETED" | "DELIVERY_COMPLETED" | "DELIVERY_FAILED" | "ASSIGNMENT_CANCELLED"; "deliveryStatus": "ASSIGNED" | "PICKED_UP" | "IN_TRANSIT" | "ARRIVED" | "DELIVERED" | "FAILED" | "CANCELLED"; "stopSequence": number | null; "occurredAt": string }>(
        `/v1/logistics/tracking/stream/${encodeURIComponent(params.contextType)}/${encodeURIComponent(params.contextId)}${queryString(query)}`,
        headers,
      ),
    getMerchantSalesAnalytics: (query: { from: string; to: string; cursor?: string; limit?: string }) =>
      request<GetMerchantSalesAnalyticsResponse>(
        "GET",
        `/v1/market/analytics${queryString(query)}`,
        undefined,
        [200, 400, 404, 429],
      ),
    getRiderPerformance: (query: { from: string; to: string; cursor?: string; limit?: string }) =>
      request<GetRiderPerformanceResponse>(
        "GET",
        `/v1/logistics/performance${queryString(query)}`,
        undefined,
        [200, 400, 404, 429],
      ),
    getEngineeringOverview: () =>
      request<GetEngineeringOverviewResponse>(
        "GET",
        "/v1/control/engineering/overview",
        undefined,
        [200, 403, 429],
      ),
    requestEngineeringDecision: (input: RequestEngineeringDecisionRequest) =>
      request<RequestEngineeringDecisionResponse>(
        "POST",
        "/v1/control/engineering/decisions",
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    decideEngineeringDecision: (params: { approvalRequestId: string }, input: DecideEngineeringDecisionRequest) =>
      request<DecideEngineeringDecisionResponse>(
        "POST",
        `/v1/control/engineering/decisions/${encodeURIComponent(params.approvalRequestId)}/decide`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    listSecurityEvents: (query?: { limit?: string; cursor?: string; source?: string; category?: string; severity?: string; correlationId?: string }) =>
      request<ListSecurityEventsResponse>(
        "GET",
        `/v1/control/security/events${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    listSecurityDefenseRules: () =>
      request<ListSecurityDefenseRulesResponse>(
        "GET",
        "/v1/control/security/defense/rules",
        undefined,
        [200, 403, 429],
      ),
    listSecurityDefenseActions: (query?: { limit?: string; cursor?: string; ruleKey?: string }) =>
      request<ListSecurityDefenseActionsResponse>(
        "GET",
        `/v1/control/security/defense/actions${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    listSecurityInvestigations: (query?: { limit?: string; cursor?: string; status?: string }) =>
      request<ListSecurityInvestigationsResponse>(
        "GET",
        `/v1/control/security/investigations${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    registerSecurityInvestigation: (input: RegisterSecurityInvestigationRequest) =>
      request<RegisterSecurityInvestigationResponse>(
        "POST",
        "/v1/control/security/investigations",
        input,
        [201, 400, 403, 404, 429],
      ),
    getSecurityInvestigation: (params: { id: string }) =>
      request<GetSecurityInvestigationResponse>(
        "GET",
        `/v1/control/security/investigations/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    listSecurityInvestigationReports: (params: { id: string }) =>
      request<ListSecurityInvestigationReportsResponse>(
        "GET",
        `/v1/control/security/investigations/${encodeURIComponent(params.id)}/reports`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    submitSecurityInvestigationReport: (params: { id: string }, input: SubmitSecurityInvestigationReportRequest) =>
      request<SubmitSecurityInvestigationReportResponse>(
        "POST",
        `/v1/control/security/investigations/${encodeURIComponent(params.id)}/reports`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    listSecurityInvestigationReviews: (params: { id: string }) =>
      request<ListSecurityInvestigationReviewsResponse>(
        "GET",
        `/v1/control/security/investigations/${encodeURIComponent(params.id)}/reviews`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    submitSecurityOyeReview: (params: { id: string }, input: SubmitSecurityOyeReviewRequest) =>
      request<SubmitSecurityOyeReviewResponse>(
        "POST",
        `/v1/control/security/investigations/${encodeURIComponent(params.id)}/reviews`,
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    listSecurityIncidents: (query?: { limit?: string; cursor?: string; state?: string }) =>
      request<ListSecurityIncidentsResponse>(
        "GET",
        `/v1/control/security/incidents${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    createSecurityIncident: (input: CreateSecurityIncidentRequest) =>
      request<CreateSecurityIncidentResponse>(
        "POST",
        "/v1/control/security/incidents",
        input,
        [201, 400, 403, 404, 409, 429],
      ),
    getSecurityIncident: (params: { id: string }) =>
      request<GetSecurityIncidentResponse>(
        "GET",
        `/v1/control/security/incidents/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    listSecurityIncidentTransitions: (params: { id: string }, query?: { limit?: string; cursor?: string }) =>
      request<ListSecurityIncidentTransitionsResponse>(
        "GET",
        `/v1/control/security/incidents/${encodeURIComponent(params.id)}/transitions${queryString(query)}`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    transitionSecurityIncident: (params: { id: string }, input: TransitionSecurityIncidentRequest) =>
      request<TransitionSecurityIncidentResponse>(
        "POST",
        `/v1/control/security/incidents/${encodeURIComponent(params.id)}/transitions`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
    listSecurityRemediationIssues: (params: { id: string }) =>
      request<ListSecurityRemediationIssuesResponse>(
        "GET",
        `/v1/control/security/incidents/${encodeURIComponent(params.id)}/remediation-issues`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    requestSecurityRemediationIssue: (params: { id: string }) =>
      request<RequestSecurityRemediationIssueResponse>(
        "POST",
        `/v1/control/security/incidents/${encodeURIComponent(params.id)}/remediation-issues`,
        undefined,
        [201, 400, 403, 404, 409, 429],
      ),
    getSecurityRemediationIssue: (params: { issueId: string }) =>
      request<GetSecurityRemediationIssueResponse>(
        "GET",
        `/v1/control/security/remediation-issues/${encodeURIComponent(params.issueId)}`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    retrySecurityRemediationIssue: (params: { issueId: string }) =>
      request<RetrySecurityRemediationIssueResponse>(
        "POST",
        `/v1/control/security/remediation-issues/${encodeURIComponent(params.issueId)}/retry`,
        undefined,
        [200, 400, 403, 404, 409, 429],
      ),
    listSecurityEvidence: (query?: { limit?: string; cursor?: string; status?: string }) =>
      request<ListSecurityEvidenceResponse>(
        "GET",
        `/v1/control/security/evidence${queryString(query)}`,
        undefined,
        [200, 400, 403, 429],
      ),
    registerSecurityEvidence: (input: RegisterSecurityEvidenceRequest) =>
      request<RegisterSecurityEvidenceResponse>(
        "POST",
        "/v1/control/security/evidence",
        input,
        [201, 400, 403, 409, 429],
      ),
    getSecurityEvidence: (params: { id: string }) =>
      request<GetSecurityEvidenceResponse>(
        "GET",
        `/v1/control/security/evidence/${encodeURIComponent(params.id)}`,
        undefined,
        [200, 400, 403, 404, 429],
      ),
    beginSecurityEvidenceUpload: (input: BeginSecurityEvidenceUploadRequest) =>
      request<BeginSecurityEvidenceUploadResponse>(
        "POST",
        "/v1/control/security/evidence/upload",
        input,
        [201, 400, 403, 409, 429, 503],
      ),
    supersedeSecurityEvidence: (params: { id: string }, input: SupersedeSecurityEvidenceRequest) =>
      request<SupersedeSecurityEvidenceResponse>(
        "POST",
        `/v1/control/security/evidence/${encodeURIComponent(params.id)}/supersede`,
        input,
        [200, 400, 403, 404, 409, 429],
      ),
  }
}
