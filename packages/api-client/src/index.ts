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

export type SessionResponse = { "sessionId": string; "accountId": string; "userId": string; "email": string; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "expiresAt": string; "idleExpiresAt": string; "account": { "id": string; "email": string; "displayName": string | null; "status": string }; "activities": ({ "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "ACTIVE" | "RESTRICTED" | "SUSPENDED" })[]; "capabilities": ("session.read" | "profile.read.self" | "profile.update.self" | "activity.activate" | "activity.deactivate" | "market.catalog.browse" | "market.cart.manage" | "market.order.place" | "market.order.cancel" | "market.order.dispute" | "services.job.post" | "services.job.post.business" | "services.application.review" | "services.engagement.fund" | "services.job.apply" | "services.service.publish" | "services.engagement.deliver" | "services.earnings.receive" | "errands.request.create" | "errands.request.cancel" | "errands.request.track" | "market.product.draft" | "market.product.publish" | "market.inventory.manage" | "market.order.fulfil" | "market.invoice.issue" | "market.earnings.receive" | "logistics.pool.browse" | "logistics.assignment.accept" | "logistics.delivery.progress" | "logistics.delivery.complete" | "logistics.earnings.receive" | "business.create" | "business.verification.submit" | "business.update" | "wallet.read" | "wallet.withdraw" | "wallet.payout_account.bind" | "wallet.convert" | "messaging.thread.read" | "messaging.message.send" | "notification.read" | "admin.verification.review" | "admin.payment.review" | "admin.dispute.resolve" | "admin.account.suspend" | "admin.configuration.write" | "admin.configuration.read" | "admin.audit.read" | "admin.grant.read" | "admin.grant.manage" | "admin.user.read" | "admin.user.manage" | "admin.role.read" | "admin.role.manage" | "admin.case.read" | "admin.case.assign" | "admin.case.investigate" | "admin.case.recommend" | "admin.case.approve" | "admin.evidence.read" | "admin.report.read" | "admin.report.export" | "admin.partner.read" | "admin.partner.manage" | "staff.support.handle" | "partner.referral.read" | "platform.engineering.access")[]; "kycTier": "tier_0" | "tier_1" | "tier_2" | "tier_3" }

export type ListSessionsResponse = ({ "sessionId": string; "current": boolean; "audience": "app" | "control" | "staff" | "partner"; "environment": "production" | "staging"; "deviceName": string | null; "createdAt": string; "lastSeenAt": string; "idleExpiresAt": string; "expiresAt": string; "mfaSatisfied": boolean })[]

export type RevokeOtherSessionsResponse = { "revoked": number }

export type RevokeSessionResponse = void

export type SignOutResponse = void

export type ListActivitiesResponse = ({ "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "INACTIVE" | "ACTIVE" | "RESTRICTED" | "SUSPENDED" })[]

export type ActivateActivityResponse = { "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "INACTIVE" | "ACTIVE" | "RESTRICTED" | "SUSPENDED" }

export type DeactivateActivityResponse = { "id": "market.buy" | "services.hire" | "errands.request" | "market.sell" | "services.offer" | "logistics.provide"; "state": "INACTIVE" | "ACTIVE" | "RESTRICTED" | "SUSPENDED" }

export type ListAuditResponse = ({ "id": string; "occurredAt": string; "actorType": string; "actorId": string | null; "actorAudience": string | null; "environment": string; "action": string; "targetType": string | null; "targetId": string | null; "beforeSummary": { [key: string]: unknown } | null; "afterSummary": { [key: string]: unknown } | null; "correlationId": string | null; "sessionId"?: string | null; "reason"?: string | null; "approvalReference"?: string | null; "actorDisplayName"?: string | null; "actorEmail"?: string | null; "actorRoleKeys"?: (string)[]; "actorRoleScopes"?: ({ "roleKey": string; "scopeType"?: string | null; "scopeId"?: string | null })[]; "capability"?: string | null })[]

export type ListUsersResponse = ({ "id": string; "accountId": string; "email": string; "displayName": string | null; "status": string; "emailVerified": boolean; "confirmedFactors": number; "createdAt": string })[]

export type ControlAuthorityResponse = { "grants": ({ "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null })[]; "roles": (string)[]; "permissions": (string)[]; "deniedPermissions": (string)[]; "capabilities": ("session.read" | "profile.read.self" | "profile.update.self" | "activity.activate" | "activity.deactivate" | "market.catalog.browse" | "market.cart.manage" | "market.order.place" | "market.order.cancel" | "market.order.dispute" | "services.job.post" | "services.job.post.business" | "services.application.review" | "services.engagement.fund" | "services.job.apply" | "services.service.publish" | "services.engagement.deliver" | "services.earnings.receive" | "errands.request.create" | "errands.request.cancel" | "errands.request.track" | "market.product.draft" | "market.product.publish" | "market.inventory.manage" | "market.order.fulfil" | "market.invoice.issue" | "market.earnings.receive" | "logistics.pool.browse" | "logistics.assignment.accept" | "logistics.delivery.progress" | "logistics.delivery.complete" | "logistics.earnings.receive" | "business.create" | "business.verification.submit" | "business.update" | "wallet.read" | "wallet.withdraw" | "wallet.payout_account.bind" | "wallet.convert" | "messaging.thread.read" | "messaging.message.send" | "notification.read" | "admin.verification.review" | "admin.payment.review" | "admin.dispute.resolve" | "admin.account.suspend" | "admin.configuration.write" | "admin.configuration.read" | "admin.audit.read" | "admin.grant.read" | "admin.grant.manage" | "admin.user.read" | "admin.user.manage" | "admin.role.read" | "admin.role.manage" | "admin.case.read" | "admin.case.assign" | "admin.case.investigate" | "admin.case.recommend" | "admin.case.approve" | "admin.evidence.read" | "admin.report.read" | "admin.report.export" | "admin.partner.read" | "admin.partner.manage" | "staff.support.handle" | "partner.referral.read" | "platform.engineering.access")[] }

export type OwnGrantsResponse = { "grants": ({ "id": string; "userId": string; "email": string | null; "userName"?: string | null; "grantType": string; "scope": string; "environment": "production" | "staging"; "grantedBy": string | null; "expiresAt": string | null; "revokedAt": string | null; "createdAt": string; "departmentKey"?: string | null; "departmentName"?: string | null })[]; "capabilities": ("session.read" | "profile.read.self" | "profile.update.self" | "activity.activate" | "activity.deactivate" | "market.catalog.browse" | "market.cart.manage" | "market.order.place" | "market.order.cancel" | "market.order.dispute" | "services.job.post" | "services.job.post.business" | "services.application.review" | "services.engagement.fund" | "services.job.apply" | "services.service.publish" | "services.engagement.deliver" | "services.earnings.receive" | "errands.request.create" | "errands.request.cancel" | "errands.request.track" | "market.product.draft" | "market.product.publish" | "market.inventory.manage" | "market.order.fulfil" | "market.invoice.issue" | "market.earnings.receive" | "logistics.pool.browse" | "logistics.assignment.accept" | "logistics.delivery.progress" | "logistics.delivery.complete" | "logistics.earnings.receive" | "business.create" | "business.verification.submit" | "business.update" | "wallet.read" | "wallet.withdraw" | "wallet.payout_account.bind" | "wallet.convert" | "messaging.thread.read" | "messaging.message.send" | "notification.read" | "admin.verification.review" | "admin.payment.review" | "admin.dispute.resolve" | "admin.account.suspend" | "admin.configuration.write" | "admin.configuration.read" | "admin.audit.read" | "admin.grant.read" | "admin.grant.manage" | "admin.user.read" | "admin.user.manage" | "admin.role.read" | "admin.role.manage" | "admin.case.read" | "admin.case.assign" | "admin.case.investigate" | "admin.case.recommend" | "admin.case.approve" | "admin.evidence.read" | "admin.report.read" | "admin.report.export" | "admin.partner.read" | "admin.partner.manage" | "staff.support.handle" | "partner.referral.read" | "platform.engineering.access")[] }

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

export type CloseAccountResponse = { "userId": string; "status": string; "sessionsRevoked": number; "grantsRevoked": number; "rolesRevoked": number } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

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

export type GetVerificationReviewDetailResponse = { "caseId": string; "reference": string; "title": string; "description"?: string | null; "lane": string; "reviewStatus": string; "caseStatus": string; "priority": string; "severity": string; "outcome"?: string | null; "closureReason"?: string | null; "assigneeName"?: string | null; "assigneeEmail"?: string | null; "createdAt": string; "closedAt"?: string | null; "decidedAt"?: string | null; "decisionReason"?: string | null; "decidedByName"?: string | null; "decidedByEmail"?: string | null; "submission"?: { "id": string; "state": string; "reasonCode"?: string | null; "submittedAt"?: string | null; "decidedAt"?: string | null; "frozenAt"?: string | null; "requestedKycTier"?: string | null } | null; "applicant"?: { "accountId": string; "accountStatus": string; "legalName"?: string | null; "displayName"?: string | null; "locale"?: string | null; "timezone"?: string | null; "currentKycTier": string; "userDisplayName"?: string | null; "email"?: string | null; "phone"?: string | null; "userStatus"?: string | null; "emailVerifiedAt"?: string | null; "phoneVerifiedAt"?: string | null; "business"?: { "tradingName": string; "legalName": string; "registrationNumber": string; "jurisdiction"?: string | null } | null } | null; "evidence": ({ "id": string; "source": "submission" | "case"; "docKind"?: string | null; "fileName"?: string | null; "contentType"?: string | null; "sizeBytes"?: number | null; "sha256"?: string | null; "scanState"?: string | null; "evidenceStatus"?: string | null; "uploadedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadReviewVerificationEvidenceResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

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

export type ListPayoutsResponse = ({ "id": string; "reference": string; "payoutAccountId": string; "accountNumberLast4": string; "amount": string; "currency": string; "status": "REQUESTED" | "APPROVED" | "RESERVED" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED"; "provider": string | null; "providerReference": string | null; "failureCode": string | null; "createdAt": string; "completedAt": string | null })[]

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

export type RequestWithdrawalResponse = { "id": string; "reference": string; "payoutAccountId": string; "accountNumberLast4": string; "amount": string; "currency": string; "status": "REQUESTED" | "APPROVED" | "RESERVED" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED"; "provider": string | null; "providerReference": string | null; "failureCode": string | null; "createdAt": string; "completedAt": string | null }

export type AssignKycTierRequest = { "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "reason": string }

export type AssignKycTierResponse = { "accountId": string; "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "updatedAt": string }

export type GetPaymentProviderResponse = { "provider": "vfd" | "paystack"; "mode": "test" | "live"; "updatedAt": string; "configured": { "vfd": { "test": boolean; "live": boolean }; "paystack": { "test": boolean; "live": boolean } } }

export type SetPaymentProviderRequest = { "provider": "vfd" | "paystack"; "mode": "test" | "live"; "reason": string }

export type SetPaymentProviderResponse = { "provider": "vfd" | "paystack"; "mode": "test" | "live"; "updatedAt": string; "configured": { "vfd": { "test": boolean; "live": boolean }; "paystack": { "test": boolean; "live": boolean } } }

export type PaystackWebhookResponse = { "accepted": boolean; "posted": boolean; "reason"?: string }

export type ListReconciliationRunsResponse = ({ "id": string; "provider": string; "periodStart": string; "periodEnd": string; "currency": string; "providerTotal": string; "ledgerTotal": string; "difference": string; "status": "running" | "matched" | "mismatch" | "resolved"; "ownerUserId": string | null; "ownerDisplayName": string | null; "notes": string | null; "createdAt": string; "completedAt": string | null; "itemCount": number })[]

export type GetReconciliationReportResponse = { "run": { "id": string; "provider": string; "periodStart": string; "periodEnd": string; "currency": string; "providerTotal": string; "ledgerTotal": string; "difference": string; "status": "running" | "matched" | "mismatch" | "resolved"; "ownerUserId": string | null; "ownerDisplayName": string | null; "notes": string | null; "createdAt": string; "completedAt": string | null; "itemCount": number }; "items": ({ "id": string; "providerReference": string | null; "journalEntryId": string | null; "itemType": string; "providerAmount": string | null; "ledgerAmount": string | null; "difference": string; "resolution": string | null; "createdAt": string; "resolvedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetFinancialTraceResponse = { "correlationId": string; "audit": ({ "id": string; "occurredAt": string; "actorType": string; "actorId": string | null; "action": string; "targetType": string | null; "targetId": string | null; "beforeSummary": { [key: string]: unknown } | null; "afterSummary": { [key: string]: unknown } | null; "reason": string | null; "capability": string | null })[]; "entries": ({ "id": string; "kind": string; "reference": string; "currency": string; "activityId": string | null; "createdBy": string | null; "reversesEntryId": string | null; "createdAt": string })[]; "postings": ({ "id": string; "entryId": string; "ledgerAccountId": string; "direction": string; "amount": string; "currency": string; "createdAt": string })[]; "providerReferences": ({ "id": string; "provider": string; "providerReference": string; "direction": string; "status": string; "amount": string; "currency": string; "journalEntryId": string | null; "createdAt": string })[]; "reconciliationItems": ({ "id": string; "runId": string; "providerReference": string | null; "journalEntryId": string | null; "itemType": string; "providerAmount": string | null; "ledgerAmount": string | null; "difference": string; "resolution": string | null; "resolvedAt": string | null; "createdAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SearchServiceListingsResponse = { "data": ({ "id": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateServiceListingRequest = { "title": string; "description": string; "professionId"?: string | null; "skills"?: (string)[]; "rateAmount": string; "currency": "NGN" }

export type CreateServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyServiceListingsResponse = ({ "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetPublicServiceListingResponse = { "id": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "portfolio": ({ "id": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateServiceListingRequest = { "title"?: string; "description"?: string; "professionId"?: string | null; "skills"?: (string)[]; "rateAmount"?: string; "currency"?: "NGN" }

export type UpdateServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PublishServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PauseServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ArchiveServiceListingResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string; "professionId": string | null; "skills": (string)[]; "rateAmount": string; "currency": "NGN"; "status": "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyPortfolioItemsResponse = ({ "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreatePortfolioItemRequest = { "title": string; "description"?: string | null; "mediaKey"?: string | null; "professionId"?: string | null }

export type CreatePortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BeginPortfolioMediaUploadRequest = { "contentType": "image/jpeg" | "image/png" | "image/webp"; "sizeBytes": number }

export type BeginPortfolioMediaUploadResponse = { "mediaKey": string; "bucket": "public-media"; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "publicUrl": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListPublicPortfolioForProfessionalResponse = ({ "id": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED" })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetPublicPortfolioItemResponse = { "id": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMyPortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdatePortfolioItemRequest = { "title"?: string; "description"?: string | null; "mediaKey"?: string | null; "professionId"?: string | null }

export type UpdatePortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PublishPortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UnpublishPortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ArchivePortfolioItemResponse = { "id": string; "professionalAccountId": string; "title": string; "description": string | null; "mediaKey": string | null; "professionId": string | null; "status": "DRAFT" | "PUBLISHED" | "ARCHIVED"; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMessagingThreadsResponse = ({ "id": string; "contextType": "job" | "engagement" | "milestone" | "dispute"; "contextId": string; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateMessagingThreadRequest = { "contextType": "job" | "engagement" | "milestone" | "dispute"; "contextId": string }

export type CreateMessagingThreadResponse = { "id": string; "contextType": "job" | "engagement" | "milestone" | "dispute"; "contextId": string; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMessagingThreadResponse = { "id": string; "contextType": "job" | "engagement" | "milestone" | "dispute"; "contextId": string; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMessagingMessagesResponse = ({ "id": string; "threadId": string; "senderAccountId": string; "body": string; "createdAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SendMessagingMessageRequest = { "body": string }

export type SendMessagingMessageResponse = { "id": string; "threadId": string; "senderAccountId": string; "body": string; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMessagingReadStateResponse = { "threadId": string; "accountId": string; "lastReadMessageId": string | null; "lastReadAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type MarkMessagingThreadReadRequest = { "lastReadMessageId": string }

export type MarkMessagingThreadReadResponse = { "threadId": string; "accountId": string; "lastReadMessageId": string | null; "lastReadAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMessagingAttachmentsResponse = ({ "id": string; "messageId": string; "fileName": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED"; "createdAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type BeginMessagingAttachmentUploadRequest = { "fileName": string; "contentType": string; "sizeBytes": number; "sha256": string }

export type BeginMessagingAttachmentUploadResponse = { "attachmentId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadMessagingAttachmentResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListNotificationsResponse = { "data": ({ "id": string; "recipientAccountId": string; "eventType": "job.application_submitted" | "application.decided" | "engagement.created" | "milestone.submitted" | "milestone.decided" | "escrow.funded" | "escrow.released" | "escrow.refunded" | "review.submitted" | "review.revealed" | "review.response_posted" | "review.moderated" | "dispute.opened" | "dispute.updated" | "message.received" | "appointment.reminder"; "templateKey": string; "templateVersion": number; "title": string; "body": string; "readAt": string | null; "createdAt": string })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type MarkNotificationReadResponse = { "id": string; "recipientAccountId": string; "eventType": "job.application_submitted" | "application.decided" | "engagement.created" | "milestone.submitted" | "milestone.decided" | "escrow.funded" | "escrow.released" | "escrow.refunded" | "review.submitted" | "review.revealed" | "review.response_posted" | "review.moderated" | "dispute.opened" | "dispute.updated" | "message.received" | "appointment.reminder"; "templateKey": string; "templateVersion": number; "title": string; "body": string; "readAt": string | null; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SearchJobsResponse = { "data": ({ "id": string; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null })[]; "page": { "hasMore": boolean; "nextCursor": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateJobRequest = { "businessId"?: string; "title": string; "description": string; "professionId"?: string | null; "budgetAmount": string; "currency": "NGN"; "locationText"?: string }

export type CreateJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyJobsResponse = ({ "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "id": string; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateJobRequest = { "title"?: string; "description"?: string; "professionId"?: string | null; "budgetAmount"?: string; "currency"?: "NGN"; "locationText"?: string }

export type UpdateJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PublishJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PauseJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ResumeJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CloseJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelJobResponse = { "id": string; "clientAccountId": string; "businessId": string | null; "title": string; "description": string; "professionId": string | null; "budgetAmount": string; "currency": "NGN"; "locationText": string | null; "status": "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"; "publishedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListJobApplicationsResponse = ({ "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateApplicationRequest = { "coverNote": string; "proposedAmount"?: string; "currency"?: "NGN" }

export type CreateApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetJobApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideJobApplicationRequest = { "decision": "SHORTLIST" | "REJECT" | "ACCEPT"; "reason"?: string }

export type DecideJobApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyApplicationsResponse = ({ "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetOwnApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateApplicationRequest = { "coverNote"?: string; "proposedAmount"?: string | null; "currency"?: "NGN" | null }

export type UpdateApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type WithdrawApplicationResponse = { "id": string; "jobId": string; "professionalAccountId": string; "coverNote": string; "proposedAmount": string | null; "currency": "NGN" | null; "status": "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"; "submittedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMyEngagementsResponse = ({ "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateEngagementRequest = { "applicationId": string; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones"?: ({ "title": string; "description"?: string; "amount": string; "dueAt"?: string })[] }

export type CreateEngagementResponse = { "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string; "milestones": ({ "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetEngagementResponse = { "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string; "milestones": ({ "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelEngagementResponse = { "id": string; "jobId": string; "applicationId": string; "clientAccountId": string; "professionalAccountId": string; "title": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "status": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "termsReference": string; "termsVersion": number; "termsSnapshot": { "version": number; "title": string; "description": string; "clientAccountId": string; "professionalAccountId": string; "jobId": string; "applicationId": string; "totalAmount": string; "currency": "NGN"; "releaseArrangement": "daily" | "weekly" | "monthly" | "milestone" | "completion"; "milestones": ({ "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "dueAt": string | null })[] }; "completedAt": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListMilestonesResponse = ({ "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string; "deliverables": ({ "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] })[]; "releaseEligibility": { "eligible": boolean; "reasonCode": "CLIENT_ACCEPTED" | "AUTO_RELEASE_WINDOW_ELAPSED" | "AWAITING_CLIENT_DECISION" | "AUTO_RELEASE_WINDOW_OPEN" | "DISPUTED" | "ENGAGEMENT_NOT_ACTIVE" | "REVISION_REQUESTED" | "REJECTED" | "NOT_FUNDED" | "NOT_SUBMITTED" | "ALREADY_TERMINAL" | "CANCELLED"; "autoReleaseAt": string | null } })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetMilestoneResponse = { "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string; "deliverables": ({ "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] })[]; "releaseEligibility": { "eligible": boolean; "reasonCode": "CLIENT_ACCEPTED" | "AUTO_RELEASE_WINDOW_ELAPSED" | "AWAITING_CLIENT_DECISION" | "AUTO_RELEASE_WINDOW_OPEN" | "DISPUTED" | "ENGAGEMENT_NOT_ACTIVE" | "REVISION_REQUESTED" | "REJECTED" | "NOT_FUNDED" | "NOT_SUBMITTED" | "ALREADY_TERMINAL" | "CANCELLED"; "autoReleaseAt": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitDeliverableRequest = { "description": string; "evidenceIds": (string)[] }

export type SubmitDeliverableResponse = { "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideMilestoneRequest = { "decision": "approve" | "reject" | "request_revision"; "reason"?: string }

export type DecideMilestoneResponse = { "id": string; "engagementId": string; "sequence": number; "title": string; "description": string | null; "amount": string; "currency": "NGN"; "status": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "dueAt": string | null; "submittedAt": string | null; "approvedAt": string | null; "releasedAt": string | null; "createdAt": string; "updatedAt": string; "deliverables": ({ "id": string; "milestoneId": string; "submittedByAccountId": string; "description": string; "evidenceIds": (string)[]; "status": "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"; "submittedAt": string; "reviewedAt": string | null; "evidence": ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] })[]; "releaseEligibility": { "eligible": boolean; "reasonCode": "CLIENT_ACCEPTED" | "AUTO_RELEASE_WINDOW_ELAPSED" | "AWAITING_CLIENT_DECISION" | "AUTO_RELEASE_WINDOW_OPEN" | "DISPUTED" | "ENGAGEMENT_NOT_ACTIVE" | "REVISION_REQUESTED" | "REJECTED" | "NOT_FUNDED" | "NOT_SUBMITTED" | "ALREADY_TERMINAL" | "CANCELLED"; "autoReleaseAt": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UploadServiceEvidenceRequest = { "contentType": string; "sizeBytes": number; "sha256": string }

export type UploadServiceEvidenceResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadServiceEvidenceResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListEngagementAppointmentsResponse = ({ "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateAppointmentRequest = { "startsAt": string; "endsAt": string; "timezone": string; "note"?: string }

export type CreateAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RescheduleAppointmentRequest = { "startsAt": string; "endsAt": string; "timezone": string; "reason": string }

export type RescheduleAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CancelAppointmentRequest = { "reason": string }

export type CancelAppointmentResponse = { "id": string; "engagementId": string; "startsAt": string; "endsAt": string; "timezone": string; "status": "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"; "note": string | null; "rescheduleReason": string | null; "cancelReason": string | null; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListAvailabilityResponse = ({ "id": string; "professionalAccountId": string; "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string; "active": boolean; "createdAt": string; "updatedAt": string })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type CreateAvailabilityWindowRequest = { "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string }

export type CreateAvailabilityWindowResponse = { "id": string; "professionalAccountId": string; "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string; "active": boolean; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UpdateAvailabilityWindowRequest = { "dayOfWeek"?: number; "localStartTime"?: string; "localEndTime"?: string; "timezone"?: string; "active"?: boolean }

export type UpdateAvailabilityWindowResponse = { "id": string; "professionalAccountId": string; "dayOfWeek": number; "localStartTime": string; "localEndTime": string; "timezone": string; "active": boolean; "createdAt": string; "updatedAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListEngagementReviewsResponse = { "engagementId": string; "engagementStatus": "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"; "completedAt": string | null; "reviewWindowClosesAt": string | null; "windowOpen": boolean; "canSubmit": boolean; "myReview": { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | null; "counterpartyReview": { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type SubmitReviewRequest = { "rating": number; "comment"?: string }

export type SubmitReviewResponse = { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null; "response": { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type PostReviewResponseRequest = { "body": string }

export type PostReviewResponseResponse = { "id": string; "reviewId": string; "responderAccountId": string; "body": string; "createdAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetRatingSummaryResponse = { "accountId": string; "reviewCount": number; "ratingAverage": number | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ModerateReviewRequest = { "reason": string }

export type ModerateReviewResponse = { "id": string; "engagementId": string; "reviewerAccountId": string; "revieweeAccountId": string; "rating": number; "comment": string | null; "status": "SUBMITTED" | "REVEALED" | "MODERATED"; "createdAt": string; "revealedAt": string | null; "moderatedAt": string | null; "moderationReason": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type FundEngagementRequest = { "milestoneId"?: string }

export type FundEngagementResponse = { "engagementId": string; "currency": "NGN"; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "milestones": ({ "milestoneId": string; "sequence": number; "title": string; "amount": string; "currency": "NGN"; "milestoneStatus": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "escrowId": string | null; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled" | null; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "releasedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReleaseMilestoneRequest = Record<string, unknown>

export type ReleaseMilestoneResponse = { "engagementId": string; "currency": "NGN"; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "milestones": ({ "milestoneId": string; "sequence": number; "title": string; "amount": string; "currency": "NGN"; "milestoneStatus": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "escrowId": string | null; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled" | null; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "releasedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetEscrowStatementResponse = { "engagementId": string; "currency": "NGN"; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "milestones": ({ "milestoneId": string; "sequence": number; "title": string; "amount": string; "currency": "NGN"; "milestoneStatus": "PENDING_FUNDING" | "FUNDED" | "SUBMITTED" | "REVISION_REQUESTED" | "APPROVED" | "REJECTED" | "RELEASED" | "REFUNDED" | "CANCELLED" | "DISPUTED" | "PARTIALLY_RELEASED"; "escrowId": string | null; "escrowState": "held" | "released" | "refunded" | "disputed" | "cancelled" | null; "escrowIn": string; "held": string; "released": string; "refunded": string; "platformFee": string; "releasedAt": string | null })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServicesEarningsResponse = { "summary": { "currency": "NGN"; "gross": string; "fee": string; "net": string }; "entries": ({ "id": string; "engagementId": string; "milestoneId": string | null; "ledgerEntryId": string | null; "currency": "NGN"; "gross": string; "fee": string; "net": string; "activityId": "services.offer"; "occurredAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServicesEngagementEarningsResponse = { "engagementId": string; "summary": { "currency": "NGN"; "gross": string; "fee": string; "net": string }; "entries": ({ "id": string; "engagementId": string; "milestoneId": string | null; "ledgerEntryId": string | null; "currency": "NGN"; "gross": string; "fee": string; "net": string; "activityId": "services.offer"; "occurredAt": string })[] } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServicesWithdrawalEligibilityResponse = { "eligible": boolean; "tier": "tier_0" | "tier_1" | "tier_2" | "tier_3"; "payoutAccountRequired": boolean; "reasonCode": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListServiceDisputesResponse = ({ "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type OpenServiceDisputeRequest = { "milestoneId"?: string; "reason": string }

export type OpenServiceDisputeResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetServiceDisputeResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ListServiceDisputeEvidenceResponse = ({ "evidenceId": string; "contentType": string; "sizeBytes": number; "sha256": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" })[] | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type UploadServiceDisputeEvidenceRequest = { "contentType": string; "sizeBytes": number; "sha256": string }

export type UploadServiceDisputeEvidenceResponse = { "evidenceId": string; "uploadUrl": string; "headers": { [key: string]: string }; "expiresAt": string; "scanState": "PENDING" | "CLEAN" | "INFECTED" | "FAILED" } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ReadServiceDisputeEvidenceResponse = { "url": string; "expiresAt": string } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type GetControlServiceDisputeResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type ChangeServiceDisputeStatusRequest = { "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "reason": string }

export type ChangeServiceDisputeStatusResponse = { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type RequestServiceDisputeOutcomeRequest = { "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND"; "releaseAmount"?: string; "refundAmount"?: string; "reason": string }

export type RequestServiceDisputeOutcomeResponse = { "id": string; "reference": string; "actionType": string; "targetType": string; "targetId": string; "status": string; "reason": string; "requesterUserId": string; "requesterName"?: string | null; "requesterEmail"?: string | null; "createdAt": string; "decidedAt"?: string | null } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export type DecideServiceDisputeOutcomeRequest = { "decision": "approve" | "reject"; "reason": string }

export type DecideServiceDisputeOutcomeResponse = { "requestId": string; "requestReference": string; "requestStatus": "approved" | "rejected"; "decision": "approve" | "reject"; "dispute": { "id": string; "engagementId": string; "milestoneId": string | null; "escrowId": string | null; "openedByAccountId": string; "respondentAccountId": string; "status": "OPENED" | "UNDER_REVIEW" | "AWAITING_EVIDENCE"; "outcome": "RELEASE_TO_PROVIDER" | "REFUND_TO_CLIENT" | "PARTIAL_RELEASE_REFUND" | null; "releaseAmount": string | null; "refundAmount": string | null; "currency": "NGN"; "disputedAmount": string; "createdAt": string; "updatedAt": string; "resolvedAt": string | null } } | { "error": { "code": "UNAUTHENTICATED" | "FORBIDDEN" | "ACTIVITY_INACTIVE" | "VALIDATION_FAILED" | "VERIFICATION_REQUIRED" | "KYC_REQUIRED" | "PAYOUT_ACCOUNT_REQUIRED" | "INSUFFICIENT_FUNDS" | "LIMIT_EXCEEDED" | "DUPLICATE_REQUEST" | "PROVIDER_ERROR" | "SELF_DEALING_FORBIDDEN" | "REPRESENTATIVE_REQUIRED" | "INVALID_STATE_TRANSITION" | "RELEASE_NOT_PERMITTED" | "CONFIGURATION_MISSING" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "SERVICE_UNAVAILABLE" | "INTERNAL_ERROR"; "message": string; "correlationId"?: string } }

export function createHivorrClient(options: HivorrClientOptions) {
  const fetchImpl = options.fetch ?? globalThis.fetch
  const baseUrl = options.baseUrl.replace(/\/+$/, "")
  const credentials = options.credentials ?? "include"

  async function request<T>(
    method: HttpMethod,
    path: string,
    body: unknown,
    expected: readonly number[],
    headers?: Record<string, string>,
  ): Promise<T> {
    const requestHeaders: Record<string, string> = {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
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
  }
}
