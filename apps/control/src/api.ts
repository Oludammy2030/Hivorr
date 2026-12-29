/**
 * Minimal same-origin client for the identity API.
 *
 * The browser never holds a token: the API sets host-only cookies, and the
 * edge proxy forwards them. `credentials: "same-origin"` is explicit so a
 * future refactor cannot silently drop them.
 */

export interface Session {
  readonly sessionId: string
  readonly accountId: string
  readonly userId: string
  readonly email: string
  readonly audience: "app" | "control" | "staff" | "partner"
  readonly environment: "staging" | "production"
  readonly expiresAt: string
  readonly idleExpiresAt: string
}

export interface MfaChallenge {
  readonly mfaRequired: true
  readonly challengeToken: string
  readonly expiresAt: string
}

export interface Grant {
  readonly id: string
  readonly userId: string
  readonly email: string | null
  readonly userName: string | null
  readonly grantType: string
  readonly scope: string
  readonly environment: string
  readonly grantedBy: string | null
  readonly expiresAt: string | null
  readonly revokedAt: string | null
  readonly createdAt: string
  readonly departmentKey: string | null
  readonly departmentName: string | null
}

export interface Department {
  readonly key: string
  readonly name: string
}

export interface Role {
  readonly key: string
  readonly name: string
  readonly description: string | null
  readonly system: boolean
  readonly permissions: readonly string[]
  readonly activeAssignments: number
}

export interface RoleAssignment {
  readonly id: string
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly roleKey: string
  readonly roleName: string
  readonly scopeType: string
  readonly scopeId: string | null
  readonly expiresAt: string | null
  readonly revokedAt: string | null
  readonly createdAt: string
  readonly grantedBy: string | null
  readonly reason: string | null
}

export interface RoleScopeTarget {
  readonly id: string
  readonly name: string
}

export interface AssignableStaff {
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly departmentKey: string | null
  readonly departmentName: string | null
}

export type RoleScopeType = "platform" | "department" | "organisation"

export interface AssignRoleInput {
  readonly email: string
  readonly roleKey: string
  readonly scopeType: RoleScopeType
  readonly scopeId?: string
  readonly expiresAt?: string
  readonly reason: string
}

export interface AccessDenial {
  readonly id: string
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly permissionKey: string
  readonly scopeType: string | null
  readonly scopeId: string | null
  readonly reason: string
  readonly expiresAt: string | null
  readonly createdAt: string
  readonly createdBy: string | null
  readonly revokedAt: string | null
  readonly revokedReason: string | null
}

export interface CreateDenialInput {
  readonly email: string
  readonly permissionKey: string
  readonly scopeType: RoleScopeType
  readonly scopeId?: string
  readonly expiresAt?: string
  readonly reason: string
}

export interface OwnGrants {
  readonly grants: readonly Grant[]
  readonly capabilities: readonly string[]
}

export interface ControlAuthority extends OwnGrants {
  readonly roles: readonly string[]
  readonly permissions: readonly string[]
  readonly deniedPermissions: readonly string[]
}

export interface AuditEntry {
  readonly id: string
  readonly occurredAt: string
  readonly actorType: string
  readonly actorId: string | null
  readonly actorAudience: string | null
  readonly environment: string
  readonly action: string
  readonly targetType: string | null
  readonly targetId: string | null
  readonly correlationId: string | null
  readonly sessionId: string | null
  readonly reason: string | null
  readonly approvalReference: string | null
  readonly actorDisplayName: string | null
  readonly actorEmail: string | null
  readonly actorRoleKeys: readonly string[]
  readonly actorRoleScopes: readonly AuditActorRoleScope[]
  readonly capability: string | null
}

export interface AuditActorRoleScope {
  readonly roleKey: string
  readonly scopeType: string | null
  readonly scopeId: string | null
}

export interface AuditPage {
  readonly items: readonly AuditEntry[]
  readonly nextCursor: string | null
}

export interface UserSummary {
  readonly id: string
  readonly accountId: string
  readonly email: string
  readonly displayName: string | null
  readonly status: string
  readonly emailVerified: boolean
  readonly confirmedFactors: number
  readonly createdAt: string
}

export interface AccountAction {
  readonly userId: string
  readonly status: string
  readonly sessionsRevoked: number
  readonly grantsRevoked: number
  readonly rolesRevoked: number
}

export interface AccountNote {
  readonly id: string
  readonly body: string
  readonly authorName: string | null
  readonly authorEmail: string | null
  readonly createdAt: string
}

export interface AccountTimelineEntry {
  readonly occurredAt: string
  readonly action: string
  readonly reason: string | null
  readonly actorName: string | null
  readonly actorEmail: string | null
}

export interface ApprovalRequest {
  readonly id: string
  readonly reference: string
  readonly actionType: string
  readonly targetType: string
  readonly targetId: string
  readonly status: string
  readonly reason: string
  readonly requesterUserId: string
  readonly requesterName: string | null
  readonly requesterEmail: string | null
  readonly createdAt: string
  readonly decidedAt: string | null
}

export interface PartnerOrganisation {
  readonly id: string
  readonly legalName: string
  readonly tradingName: string | null
  readonly category: string | null
  readonly country: string | null
  readonly status: string
  readonly representatives: number
  readonly agreements: number
  readonly createdAt: string
}

export interface PartnerRepresentative {
  readonly id: string
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly role: string
  readonly effectiveFrom: string
  readonly effectiveTo: string | null
}

export interface CaseSummary {
  readonly id: string
  readonly reference: string
  readonly caseType: string
  readonly title: string
  readonly description: string | null
  readonly priority: string
  readonly severity: string
  readonly status: string
  readonly queueKey: string | null
  readonly assigneeId: string | null
  readonly assigneeName: string | null
  readonly assigneeEmail: string | null
  readonly departmentName: string | null
  readonly createdAt: string
  readonly updatedAt: string
  readonly closedAt: string | null
}

export interface CaseEvent {
  readonly id: string
  readonly eventType: string
  readonly summary: string
  readonly actorName: string | null
  readonly actorEmail: string | null
  readonly occurredAt: string
}

export interface CaseEvidence {
  readonly id: string
  readonly fileName: string
  readonly mimeType: string | null
  readonly sizeBytes: number | null
  readonly sha256: string | null
  readonly classification: string
  readonly status: string
  readonly supersedesId: string | null
  readonly uploadedByName: string | null
  readonly uploadedByEmail: string | null
  readonly uploadedAt: string
}

export interface VerificationReview {
  readonly caseId: string
  readonly reference: string
  readonly title: string
  readonly lane: string
  readonly reviewStatus: string
  readonly caseStatus: string
  readonly priority: string
  readonly subjectType: string | null
  readonly subjectId: string | null
  readonly assigneeEmail: string | null
  readonly evidenceCount: number
  readonly createdAt: string
}

export type VerificationDecision = "approve" | "reject" | "request_information"

export interface VerificationSubmission {
  readonly id: string
  readonly state: string
  readonly reasonCode: string | null
  readonly submittedAt: string | null
  readonly decidedAt: string | null
  readonly frozenAt: string | null
  readonly requestedKycTier: string | null
}

export interface VerificationBusiness {
  readonly tradingName: string
  readonly legalName: string
  readonly registrationNumber: string
  readonly jurisdiction: string | null
}

export interface VerificationApplicant {
  readonly accountId: string
  readonly accountStatus: string
  readonly legalName: string | null
  readonly displayName: string | null
  readonly locale: string | null
  readonly timezone: string | null
  readonly currentKycTier: string
  readonly userDisplayName: string | null
  readonly email: string | null
  readonly phone: string | null
  readonly userStatus: string | null
  readonly emailVerifiedAt: string | null
  readonly phoneVerifiedAt: string | null
  readonly business: VerificationBusiness | null
}

export interface VerificationEvidenceItem {
  readonly id: string
  readonly source: "submission" | "case"
  readonly docKind: string | null
  readonly fileName: string | null
  readonly contentType: string | null
  readonly sizeBytes: number | null
  readonly sha256: string | null
  readonly scanState: string | null
  readonly evidenceStatus: string | null
  readonly uploadedAt: string
}

export interface VerificationReviewDetail {
  readonly caseId: string
  readonly reference: string
  readonly title: string
  readonly description: string | null
  readonly lane: string
  readonly reviewStatus: string
  readonly caseStatus: string
  readonly priority: string
  readonly severity: string
  readonly outcome: string | null
  readonly closureReason: string | null
  readonly assigneeName: string | null
  readonly assigneeEmail: string | null
  readonly createdAt: string
  readonly closedAt: string | null
  readonly decidedAt: string | null
  readonly decisionReason: string | null
  readonly decidedByName: string | null
  readonly decidedByEmail: string | null
  readonly submission: VerificationSubmission | null
  readonly applicant: VerificationApplicant | null
  readonly evidence: readonly VerificationEvidenceItem[]
}

export interface VerificationEvidenceRead {
  readonly url: string
  readonly expiresAt: string
}

export interface UserList {
  readonly items: readonly UserSummary[]
  readonly nextCursor: string | null
}

export interface StaffMember {
  readonly id: string
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly jobTitle: string | null
  readonly departmentKey: string | null
  readonly departmentName: string | null
  readonly engagementStatus: string
  readonly startedOn: string | null
  readonly endedOn: string | null
  readonly confirmedFactors: number
  readonly createdAt: string
}

export interface StaffInvite {
  readonly id: string
  /** Official company address that becomes the account. */
  readonly email: string
  /** Personal address the invitation was delivered to. */
  readonly deliveryEmail?: string
  readonly departmentKey: string | null
  readonly expiresAt: string
  readonly token: string
  readonly emailSent?: boolean
}

export interface StaffStatusResult {
  readonly userId: string
  readonly engagementStatus: string
  readonly sessionsRevoked: number
  readonly grantsRevoked: number
  readonly permissionGrantsRevoked?: number
}

export interface AttachedStaffProfile {
  readonly userId: string
  readonly staffProfileId: string
  readonly email: string
  readonly departmentKey: string | null
}

export interface StaffDepartmentResult {
  readonly userId: string
  readonly departmentKey: string | null
}

export interface CreateGrantInput {
  readonly email: string
  readonly grantType: string
  readonly scope: string
  readonly departmentKey: string
  readonly reason: string
  readonly expiresAt?: string
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly retryAfterSeconds: number,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

interface ApiErrorDetail {
  code?: string
  message?: string
}

export interface PaymentProviderModes {
  readonly test: boolean
  readonly live: boolean
}

export interface PaymentProviderSetting {
  readonly provider: "vfd" | "paystack"
  readonly mode: "test" | "live"
  readonly updatedAt: string
  readonly configured: {
    readonly vfd: PaymentProviderModes
    readonly paystack: PaymentProviderModes
  }
}

export interface SetPaymentProviderInput {
  readonly provider: "vfd" | "paystack"
  readonly mode: "test" | "live"
  readonly reason: string
}

export interface EngineeringComponentView {
  readonly componentId: string
  readonly componentKey: string
  readonly name: string
  readonly category: string
  readonly ownerName: string
  readonly criticality: string
  readonly exposure: string
  readonly lifecycleStatus: string
  readonly environment: string | null
  readonly ecosystem: string | null
  readonly installedVersion: string | null
  readonly latestVersion: string | null
  readonly updateAvailable: boolean | null
  readonly releaseUrl: string | null
  readonly notesUrl: string | null
  readonly advisoryCount: number
  readonly lastSeenAt: string | null
  readonly latestFetchedAt: string | null
}

export interface EngineeringAdvisoryView {
  readonly id: string
  readonly componentName: string
  readonly environment: string | null
  readonly installedVersion: string
  readonly advisoryId: string
  readonly summary: string
  readonly severity: string
  readonly matchStatus: "affected" | "withdrawn" | "unknown"
  readonly affectedRange: string | null
  readonly fixedVersion: string | null
  readonly withdrawnAt: string | null
  readonly references: readonly string[]
  readonly fetchedAt: string
  readonly lastSeenAt: string
}

export interface EngineeringDecisionEvidence {
  readonly component: {
    readonly id: string
    readonly key: string
    readonly name: string
    readonly category: string
    readonly criticality: string
    readonly lifecycleStatus: string
  }
  readonly installed: {
    readonly version: string
    readonly environments: readonly string[]
  }
  readonly latestRelease: {
    readonly version: string
    readonly channel: string
    readonly releaseUrl: string | null
    readonly fetchedAt: string | null
  } | null
  readonly advisory: {
    readonly id: string
    readonly severity: string
    readonly summary: string
    readonly withdrawnAt: string | null
    readonly fixedVersion: string | null
  } | null
  readonly capturedAt: string
}

export interface EngineeringDecisionView {
  readonly id: string
  readonly approvalRequestId: string
  readonly reference: string
  readonly actionType: "engineering.update_decision" | "engineering.risk_acceptance"
  readonly componentId: string
  readonly componentName: string
  readonly componentKey: string
  readonly installedVersion: string
  readonly targetVersion: string | null
  readonly advisoryId: string | null
  readonly advisoryCode: string | null
  readonly status: "pending" | "approved" | "rejected"
  readonly rationale: string
  readonly requesterUserId: string
  readonly requesterName: string | null
  readonly requesterEmail: string | null
  readonly requestedAt: string
  readonly decidedAt: string | null
  readonly deciderName: string | null
  readonly decisionReason: string | null
  readonly evidence: EngineeringDecisionEvidence
}

export interface EngineeringDecisionInput {
  readonly actionType: "engineering.update_decision" | "engineering.risk_acceptance"
  readonly componentId: string
  readonly installedVersion: string
  readonly targetVersion?: string
  readonly advisoryCode?: string
  readonly rationale: string
}

export interface EngineeringReleaseEvidenceView {
  readonly id: string
  readonly repository: string
  readonly releaseSha: string
  readonly environment: "staging" | "production" | "release"
  readonly evidenceType:
    | "staging_verification"
    | "release_candidate"
    | "founder_approval"
    | "production_deployment"
  readonly sourceId: string
  readonly fingerprint: string
  readonly status: string
  readonly title: string
  readonly summary: string
  readonly url: string | null
  readonly occurredAt: string
  readonly capturedAt: string
  readonly payload: Readonly<Record<string, unknown>>
}

export interface EngineeringOverview {
  readonly generatedAt: string
  readonly advisoryTotal: number
  readonly summary: {
    readonly totalComponents: number
    readonly installedComponents: number
    readonly componentsWithUpdates: number
    readonly componentsWithUnknownUpdateState: number
    readonly componentsWithAdvisories: number
    readonly criticalOrHighAdvisories: number
    readonly unhealthySources: number
  }
  readonly components: readonly EngineeringComponentView[]
  readonly advisories: readonly EngineeringAdvisoryView[]
  readonly decisions: readonly EngineeringDecisionView[]
  readonly releaseEvidence?: readonly EngineeringReleaseEvidenceView[]
  readonly sources: readonly {
    readonly source: string
    readonly status: string
    readonly lastAttemptAt: string | null
    readonly lastSuccessAt: string | null
    readonly lastErrorCode: string | null
    readonly consecutiveFailures: number
  }[]
  readonly recentRuns: readonly {
    readonly id: string
    readonly source: string
    readonly status: string
    readonly startedAt: string
    readonly finishedAt: string | null
    readonly recordsObserved: number
    readonly errorCode: string | null
  }[]
  readonly leases: readonly {
    readonly jobKey: string
    readonly nextRunAt: string
    readonly leaseOwner: string | null
    readonly leaseUntil: string | null
    readonly lastRunAt: string | null
    readonly lastStatus: string | null
    readonly lastErrorCode: string | null
  }[]
}

interface ApiErrorBody {
  error?: ApiErrorDetail
}

interface ApiResponse<T> {
  body: T
  response: Response
}

interface Page<T> {
  items: T
  nextCursor: string | null
}

async function requestResponse<T>(path: string, init?: RequestInit): Promise<ApiResponse<T>> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  })

  if (response.status === 204) {
    return { body: undefined as T, response }
  }

  const body = (await response.json().catch(() => null)) as (T & ApiErrorBody) | null

  if (!response.ok) {
    throw new ApiError(
      body?.error?.message ?? "The request could not be completed.",
      body?.error?.code ?? "UNKNOWN",
      response.status,
      Number(response.headers.get("retry-after") ?? 0),
    )
  }

  return { body: body as T, response }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { body } = await requestResponse<T>(path, init)
  return body
}

async function requestPage<T>(path: string, init?: RequestInit): Promise<Page<T>> {
  const { body, response } = await requestResponse<T>(path, init)
  return {
    items: body,
    nextCursor: response.headers.get("x-next-cursor"),
  }
}

import type { TaxonomyAttribute, TaxonomyNode, TaxonomyRegistry } from "@hivorr/shared"

export type { TaxonomyAttribute, TaxonomyNode, TaxonomyRegistry } from "@hivorr/shared"
export const api = {
  session: () => request<Session>("/session"),
  signIn: (email: string, password: string) =>
    request<Session | MfaChallenge>("/auth/sign-in", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  verifyMfa: (challengeToken: string, code: string) =>
    request<Session>("/auth/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ challengeToken, code }),
    }),
  signOut: () =>
    request<void>("/auth/sign-out", {
      method: "POST",
    }),
  ownGrants: () => request<OwnGrants>("/grants"),
  authority: () => request<ControlAuthority>("/control/authority"),
  listUsers: (query: string, status: string, cursor?: string | null) => {
    const params = new URLSearchParams()
    if (query.trim()) params.set("q", query.trim())
    if (status.trim()) params.set("status", status.trim())
    if (cursor) params.set("cursor", cursor)
    const suffix = params.toString()
    return requestPage<readonly UserSummary[]>(`/control/users${suffix ? `?${suffix}` : ""}`)
  },
  suspendUser: (id: string, reason: string) =>
    request<AccountAction>(`/control/users/${encodeURIComponent(id)}/suspend`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  reactivateUser: (id: string, reason: string) =>
    request<AccountAction>(`/control/users/${encodeURIComponent(id)}/reactivate`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  revokeUserSessions: (id: string, reason: string) =>
    request<AccountAction>(`/control/users/${encodeURIComponent(id)}/revoke-sessions`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  listUserNotes: (id: string) =>
    request<readonly AccountNote[]>(`/control/users/${encodeURIComponent(id)}/notes`),
  addUserNote: (id: string, body: string) =>
    request<AccountNote>(`/control/users/${encodeURIComponent(id)}/notes`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),
  userTimeline: (id: string) =>
    request<readonly AccountTimelineEntry[]>(`/control/users/${encodeURIComponent(id)}/timeline`),
  listApprovals: () => request<readonly ApprovalRequest[]>("/control/approvals"),
  requestApproval: (input: {
    actionType: string
    targetType: string
    targetId: string
    reason: string
  }) =>
    request<ApprovalRequest>("/control/approvals", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  decideApproval: (id: string, decision: "approve" | "reject", reason: string) =>
    request<ApprovalRequest>(`/control/approvals/${encodeURIComponent(id)}/decide`, {
      method: "POST",
      body: JSON.stringify({ decision, reason }),
    }),
  listPartners: () => request<readonly PartnerOrganisation[]>("/control/partners"),
  createPartner: (input: {
    legalName: string
    tradingName?: string
    category?: string
    country?: string
    reason: string
  }) =>
    request<PartnerOrganisation>("/control/partners", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  setPartnerStatus: (id: string, status: string, reason: string) =>
    request<PartnerOrganisation>(`/control/partners/${encodeURIComponent(id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status, reason }),
    }),
  listPartnerRepresentatives: (id: string) =>
    request<readonly PartnerRepresentative[]>(
      `/control/partners/${encodeURIComponent(id)}/representatives`,
    ),
  addPartnerRepresentative: (id: string, email: string, role: string, reason: string) =>
    request<PartnerRepresentative>(`/control/partners/${encodeURIComponent(id)}/representatives`, {
      method: "POST",
      body: JSON.stringify({ email, role, reason }),
    }),
  listCases: (status: string, caseType: string, query: string) => {
    const params = new URLSearchParams()
    if (status.trim()) params.set("status", status.trim())
    if (caseType.trim()) params.set("type", caseType.trim())
    if (query.trim()) params.set("q", query.trim())
    const suffix = params.toString()
    return request<readonly CaseSummary[]>(`/control/cases${suffix ? `?${suffix}` : ""}`)
  },
  createCase: (input: {
    caseType: string
    title: string
    description?: string
    priority: string
    severity: string
    queueKey?: string
    reason: string
  }) =>
    request<CaseSummary>("/control/cases", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  listCaseEvents: (id: string) =>
    request<readonly CaseEvent[]>(`/control/cases/${encodeURIComponent(id)}/events`),
  addCaseEvent: (id: string, summary: string) =>
    request<CaseEvent>(`/control/cases/${encodeURIComponent(id)}/events`, {
      method: "POST",
      body: JSON.stringify({ summary }),
    }),
  assignCase: (id: string, email: string, queueKey: string) =>
    request<CaseSummary>(`/control/cases/${encodeURIComponent(id)}/assign`, {
      method: "POST",
      body: JSON.stringify({
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(queueKey.trim() ? { queueKey: queueKey.trim() } : {}),
      }),
    }),
  setCaseStatus: (id: string, status: string, reason: string) =>
    request<CaseSummary>(`/control/cases/${encodeURIComponent(id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status, reason }),
    }),
  listCaseEvidence: (id: string) =>
    request<readonly CaseEvidence[]>(`/control/cases/${encodeURIComponent(id)}/evidence`),
  addCaseEvidence: (
    id: string,
    input: {
      storageKey: string
      fileName: string
      mimeType?: string
      sizeBytes?: number
      sha256?: string
      classification?: string
      reason: string
    },
  ) =>
    request<CaseEvidence>(`/control/cases/${encodeURIComponent(id)}/evidence`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  recordEvidenceAccess: (caseId: string, evidenceId: string, purpose: string) =>
    request<{ recorded: boolean }>(
      `/control/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/access`,
      { method: "POST", body: JSON.stringify({ purpose }) },
    ),
  supersedeEvidence: (evidenceId: string, replacementId: string, reason: string) =>
    request<CaseEvidence>(`/control/evidence/${encodeURIComponent(evidenceId)}/supersede`, {
      method: "POST",
      body: JSON.stringify({ replacementId, reason }),
    }),
  requestCaseDecision: (id: string, outcome: string, reason: string) =>
    request<ApprovalRequest>(`/control/cases/${encodeURIComponent(id)}/decision`, {
      method: "POST",
      body: JSON.stringify({ outcome, reason }),
    }),
  listVerification: (status: string) => {
    const suffix = status.trim() ? `?status=${encodeURIComponent(status.trim())}` : ""
    return request<readonly VerificationReview[]>(`/control/verification${suffix}`)
  },
  getVerificationDetail: (caseId: string) =>
    request<VerificationReviewDetail>(`/control/verification/${encodeURIComponent(caseId)}`),
  readVerificationEvidence: (caseId: string, evidenceId: string) =>
    request<VerificationEvidenceRead>(
      `/control/verification/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/read`,
    ),
  decideVerification: (caseId: string, decision: VerificationDecision, reason: string) =>
    request<VerificationReview>(`/control/verification/${encodeURIComponent(caseId)}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, reason }),
    }),
  listGrants: () => request<readonly Grant[]>("/control/grants"),
  listDepartments: () => request<readonly Department[]>("/control/departments"),
  createGrant: (input: CreateGrantInput) =>
    request<Grant>("/control/grants", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  setGrantDepartment: (id: string, departmentKey: string, reason: string) =>
    request<Grant>(`/control/grants/${encodeURIComponent(id)}/department`, {
      method: "PATCH",
      body: JSON.stringify({ departmentKey, reason }),
    }),
  listRoles: () => request<readonly Role[]>("/control/roles"),
  listRoleAssignments: () => request<readonly RoleAssignment[]>("/control/role-assignments"),
  listRoleScopeTargets: (scopeType: RoleScopeType) =>
    request<readonly RoleScopeTarget[]>(
      `/control/roles/scope-targets?type=${encodeURIComponent(scopeType)}`,
    ),
  listAssignableStaff: () => request<readonly AssignableStaff[]>("/control/roles/assignable-staff"),
  assignRole: (input: AssignRoleInput) =>
    request<RoleAssignment>("/control/role-assignments", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  revokeRole: (id: string, reason: string) =>
    request<RoleAssignment>(`/control/role-assignments/${encodeURIComponent(id)}/revoke`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  revokeGrant: (id: string, reason: string) =>
    request<Grant>(`/control/grants/${encodeURIComponent(id)}/revoke`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  listDenials: () => request<readonly AccessDenial[]>("/control/denials"),
  createDenial: (input: CreateDenialInput) =>
    request<AccessDenial>("/control/denials", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  revokeDenial: (id: string, reason: string) =>
    request<AccessDenial>(`/control/denials/${encodeURIComponent(id)}/revoke`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  listAudit: (cursor?: string | null) => {
    const params = new URLSearchParams()
    if (cursor) params.set("cursor", cursor)
    const suffix = params.toString()
    return requestPage<readonly AuditEntry[]>(`/control/audit${suffix ? `?${suffix}` : ""}`)
  },
  listStaff: (query: string, status: string) => {
    const params = new URLSearchParams()
    if (query.trim()) params.set("q", query.trim())
    if (status.trim()) params.set("status", status.trim())
    const suffix = params.toString()
    return request<readonly StaffMember[]>(`/control/staff${suffix ? `?${suffix}` : ""}`)
  },
  inviteStaff: (input: {
    email: string
    deliveryEmail?: string
    departmentKey?: string
    jobTitle?: string
    reason: string
  }) =>
    request<StaffInvite>("/control/staff/invites", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  attachStaffProfile: (input: {
    email: string
    departmentKey?: string
    jobTitle?: string
    reason: string
  }) =>
    request<AttachedStaffProfile>("/control/staff/attach", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  setStaffStatus: (userId: string, action: "suspend" | "reactivate" | "offboard", reason: string) =>
    request<StaffStatusResult>(`/control/staff/${encodeURIComponent(userId)}/${action}`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  setStaffDepartment: (userId: string, departmentKey: string, reason: string) =>
    request<StaffDepartmentResult>(`/control/staff/${encodeURIComponent(userId)}/department`, {
      method: "PATCH",
      body: JSON.stringify({ departmentKey, reason }),
    }),
  listTaxonomy: (taxonomy?: "profession" | "product") => {
    const suffix = taxonomy ? `?taxonomy=${taxonomy}` : ""
    return request<TaxonomyRegistry>(`/control/taxonomy${suffix}`)
  },
  createTaxonomyNode: (input: {
    taxonomy: "profession" | "product"
    level: string
    parentId?: string | null
    slug: string
    name: string
    description?: string
    version?: number
    effectiveFrom?: string
    reason: string
  }) =>
    request<TaxonomyNode>("/control/taxonomy/nodes", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateTaxonomyNode: (
    id: string,
    input: {
      name: string
      description?: string
      version?: number
      effectiveFrom?: string
      effectiveTo?: string | null
      isActive?: boolean
      reason: string
    },
  ) =>
    request<TaxonomyNode>(`/control/taxonomy/nodes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  createTaxonomyAttribute: (input: {
    nodeId: string
    key: string
    label: string
    dataType: string
    isRequired?: boolean
    enumValues?: readonly string[] | null
    unit?: string
    sortOrder?: number
    reason: string
  }) =>
    request<TaxonomyAttribute>("/control/taxonomy/attributes", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateTaxonomyAttribute: (
    id: string,
    input: {
      label: string
      dataType: string
      isRequired?: boolean
      enumValues?: readonly string[] | null
      unit?: string
      sortOrder?: number
      reason: string
    },
  ) =>
    request<TaxonomyAttribute>(`/control/taxonomy/attributes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  getPaymentProvider: () => request<PaymentProviderSetting>("/control/payments/provider"),
  setPaymentProvider: (input: SetPaymentProviderInput) =>
    request<PaymentProviderSetting>("/control/payments/provider", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  engineeringOverview: () => request<EngineeringOverview>("/control/engineering/overview"),
  requestEngineeringDecision: (input: EngineeringDecisionInput) =>
    request<EngineeringDecisionView>("/control/engineering/decisions", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  decideEngineeringDecision: (id: string, decision: "approve" | "reject", reason: string) =>
    request<EngineeringDecisionView>(
      `/control/engineering/decisions/${encodeURIComponent(id)}/decide`,
      {
        method: "POST",
        body: JSON.stringify({ decision, reason }),
      },
    ),
}

export function isMfaChallenge(result: Session | MfaChallenge): result is MfaChallenge {
  return "mfaRequired" in result
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429 && error.retryAfterSeconds > 0) {
      return `${error.message} Try again in ${error.retryAfterSeconds} seconds.`
    }
    return error.message
  }
  return "Something went wrong. Please try again."
}
