import { Inject, Injectable } from "@nestjs/common"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import type { RequestContext } from "../identity"
import { appendAudit } from "../platform"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REVIEW_VIEW_URL_TTL_SECONDS = 300

/**
 * Only the media types accepted at upload time can be served, and the
 * response type is the canonical lower-case form. The view filename is
 * generated here from the document kind and evidence UUID; no user-supplied
 * name or object key is used (SEC-31, AFS-FILE-04).
 */
const VIEW_EXTENSIONS: Readonly<Record<string, string>> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
}

function evidenceFileName(docKind: string | null, evidenceId: string, extension: string): string {
  const kind = docKind && /^[a-z][a-z_]{1,31}$/.test(docKind) ? docKind : "evidence"
  const id = UUID_PATTERN.test(evidenceId) ? evidenceId : "document"
  return `${kind}-${id}.${extension}`
}

export interface VerificationReviewView {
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

interface ReviewRow {
  case_id: string
  reference: string
  title: string
  lane: string
  review_status: string
  case_status: string
  priority: string
  subject_type: string | null
  subject_id: string | null
  assignee_email: string | null
  evidence_count: string | number
  created_at: string
}

/**
 * The audit action for each decision outcome. The decision row carries the
 * review status, and the audit list declares one action per outcome; an unknown
 * status is a defect rather than a new action nobody declared (EP-02-056).
 */
const DECISION_ACTIONS: Readonly<Record<string, string>> = {
  approved: "verification.approved",
  rejected: "verification.rejected",
  information_requested: "verification.information_requested",
}

function decisionAction(reviewStatus: string): string {
  const action = DECISION_ACTIONS[reviewStatus]
  if (!action) {
    throw new Error(`Unknown verification review status: ${reviewStatus}`)
  }
  return action
}

interface DecisionContextRow {
  review_status: string
  case_status: string
  submission_state: string | null
}

export interface VerificationSubmissionView {
  readonly id: string
  readonly state: string
  readonly reasonCode: string | null
  readonly submittedAt: string | null
  readonly decidedAt: string | null
  readonly frozenAt: string | null
  readonly requestedKycTier: string | null
}

export interface VerificationBusinessView {
  readonly tradingName: string
  readonly legalName: string
  readonly registrationNumber: string
  readonly jurisdiction: string | null
}

export interface VerificationApplicantView {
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
  readonly business: VerificationBusinessView | null
}

export interface VerificationEvidenceItemView {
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

export interface VerificationReviewDetailView {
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
  readonly submission: VerificationSubmissionView | null
  readonly applicant: VerificationApplicantView | null
  readonly evidence: readonly VerificationEvidenceItemView[]
}

export interface VerificationEvidenceReadView {
  readonly url: string
  readonly expiresAt: string
}

export interface VerificationOverrideView {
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

interface OverrideRow {
  id: string
  reference: string
  action_type: string
  target_type: string
  target_id: string
  status: string
  reason: string
  requester_user_id: string
  requester_name: string | null
  requester_email: string | null
  created_at: string
  decided_at: string | null
}

interface DetailRow {
  case_id: string
  reference: string
  title: string
  description: string | null
  case_status: string
  case_priority: string
  case_severity: string
  outcome: string | null
  closure_reason: string | null
  created_at: string
  closed_at: string | null
  assignee_name: string | null
  assignee_email: string | null
  lane: string
  review_status: string
  decided_at: string | null
  decision_reason: string | null
  decided_by_name: string | null
  decided_by_email: string | null
  submission_id: string | null
  submission_state: string | null
  submission_reason_code: string | null
  submitted_at: string | null
  submission_decided_at: string | null
  frozen_at: string | null
  requested_kyc_tier: string | null
  account_id: string | null
  account_status: string | null
  legal_name: string | null
  current_kyc_tier: string | null
  profile_display_name: string | null
  profile_locale: string | null
  profile_timezone: string | null
  applicant_email: string | null
  applicant_phone: string | null
  applicant_display_name: string | null
  applicant_user_status: string | null
  email_verified_at: string | null
  phone_verified_at: string | null
  business_trading_name: string | null
  business_legal_name: string | null
  business_registration_number: string | null
  business_jurisdiction: string | null
}

interface EvidenceRow {
  evidence_id: string
  source: string
  doc_kind: string | null
  file_name: string | null
  content_type: string | null
  size_bytes: string | number | null
  sha256: string | null
  scan_state: string | null
  evidence_status: string | null
  uploaded_at: string
}

interface EvidenceReadRow {
  evidence_id: string
  submission_id: string
  lane: string
  object_key: string
  content_type: string
  doc_kind: string
  scan_state: string
}

function toEvidenceView(row: EvidenceRow): VerificationEvidenceItemView {
  return {
    id: row.evidence_id,
    source: row.source === "case" ? "case" : "submission",
    docKind: row.doc_kind,
    fileName: row.file_name,
    contentType: row.content_type,
    sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
    sha256: row.sha256,
    scanState: row.scan_state,
    evidenceStatus: row.evidence_status,
    uploadedAt: row.uploaded_at,
  }
}

function toDetailView(
  row: DetailRow,
  evidence: readonly EvidenceRow[],
): VerificationReviewDetailView {
  const applicant: VerificationApplicantView | null =
    row.account_id === null
      ? null
      : {
          accountId: row.account_id,
          accountStatus: row.account_status ?? "unknown",
          legalName: row.legal_name,
          displayName: row.profile_display_name,
          locale: row.profile_locale,
          timezone: row.profile_timezone,
          currentKycTier: row.current_kyc_tier ?? "tier_0",
          userDisplayName: row.applicant_display_name,
          email: row.applicant_email,
          phone: row.applicant_phone,
          userStatus: row.applicant_user_status,
          emailVerifiedAt: row.email_verified_at,
          phoneVerifiedAt: row.phone_verified_at,
          business:
            row.business_trading_name === null &&
            row.business_legal_name === null &&
            row.business_registration_number === null
              ? null
              : {
                  tradingName: row.business_trading_name ?? "",
                  legalName: row.business_legal_name ?? "",
                  registrationNumber: row.business_registration_number ?? "",
                  jurisdiction: row.business_jurisdiction,
                },
        }
  const submission: VerificationSubmissionView | null =
    row.submission_id === null
      ? null
      : {
          id: row.submission_id,
          state: row.submission_state ?? "UNKNOWN",
          reasonCode: row.submission_reason_code,
          submittedAt: row.submitted_at,
          decidedAt: row.submission_decided_at,
          frozenAt: row.frozen_at,
          requestedKycTier: row.requested_kyc_tier,
        }
  return {
    caseId: row.case_id,
    reference: row.reference,
    title: row.title,
    description: row.description,
    lane: row.lane,
    reviewStatus: row.review_status,
    caseStatus: row.case_status,
    priority: row.case_priority,
    severity: row.case_severity,
    outcome: row.outcome,
    closureReason: row.closure_reason,
    assigneeName: row.assignee_name,
    assigneeEmail: row.assignee_email,
    createdAt: row.created_at,
    closedAt: row.closed_at,
    decidedAt: row.decided_at,
    decisionReason: row.decision_reason,
    decidedByName: row.decided_by_name,
    decidedByEmail: row.decided_by_email,
    submission,
    applicant,
    evidence: evidence.map(toEvidenceView),
  }
}

function toOverrideView(row: OverrideRow): VerificationOverrideView {
  return {
    id: row.id,
    reference: row.reference,
    actionType: row.action_type,
    targetType: row.target_type,
    targetId: row.target_id,
    status: row.status,
    reason: row.reason,
    requesterUserId: row.requester_user_id,
    requesterName: row.requester_name,
    requesterEmail: row.requester_email,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  }
}

function toView(row: ReviewRow): VerificationReviewView {
  return {
    caseId: row.case_id,
    reference: row.reference,
    title: row.title,
    lane: row.lane,
    reviewStatus: row.review_status,
    caseStatus: row.case_status,
    priority: row.priority,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    assigneeEmail: row.assignee_email,
    evidenceCount: Number(row.evidence_count),
    createdAt: row.created_at,
  }
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function messageOf(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const value = (error as { message?: unknown }).message
    return typeof value === "string" ? value : ""
  }
  return ""
}

function mapVerificationError(error: unknown): never {
  switch (codeOf(error)) {
    case "42501":
      throw new ApiError(
        "FORBIDDEN",
        "You do not have permission to review verification cases.",
        403,
      )
    case "P0002":
      throw new ApiError("NOT_FOUND", "The verification case was not found.", 404)
    case "23514":
      if (messageOf(error).includes("verification_submission_not_under_review")) {
        throw new ApiError(
          "CONFLICT",
          "This verification submission is no longer open for review.",
          409,
        )
      }
      if (messageOf(error).includes("verification_evidence_not_clean")) {
        throw new ApiError(
          "CONFLICT",
          "This evidence has not passed the malware scan and cannot be opened.",
          409,
        )
      }
      throw new ApiError(
        "CONFLICT",
        "A verification decision needs at least one active evidence record.",
        409,
      )
    case "23505":
      throw new ApiError("CONFLICT", "A request for this case is already pending.", 409)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The verification decision is not valid.", 400)
    case "22P02":
      throw new ApiError("NOT_FOUND", "The verification case was not found.", 404)
    default:
      throw error instanceof Error ? error : new Error("The verification operation failed.")
  }
}

@Injectable()
export class VerificationService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async queue(input: {
    accountId: string
    userId: string
    status: string
  }): Promise<readonly VerificationReviewView[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<ReviewRow>(
            "select * from admin.list_verification_queue($1, $2)",
            [input.userId, input.status],
          )
          return result.rows.map(toView)
        },
      )
    } catch (error) {
      mapVerificationError(error)
    }
  }

  /**
   * Read the queue case with its applicant, submission and evidence metadata.
   * No object key is returned; the function is capability-gated and refuses
   * non-verification cases as not found.
   */
  async detail(input: {
    accountId: string
    userId: string
    caseId: string
  }): Promise<VerificationReviewDetailView> {
    const caseId = input.caseId.trim()
    if (!UUID_PATTERN.test(caseId)) {
      throw new ApiError("NOT_FOUND", "The verification case was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DetailRow>(
            "select * from admin.verification_review_detail($1, $2)",
            [input.userId, caseId],
          )
          const row = result.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The verification case was not found.", 404)
          }
          const evidence = await transaction.query<EvidenceRow>(
            "select * from admin.verification_review_evidence($1, $2)",
            [input.userId, caseId],
          )
          return toDetailView(row, evidence.rows)
        },
      )
    } catch (error) {
      mapVerificationError(error)
    }
  }

  /**
   * Issue a short-lived signed GET to view one CLEAN submitted evidence row
   * that belongs to the case's lane submission, and audit the grant in the
   * same transaction. The response is signed inline with an explicit
   * allowlisted media type and a server-generated filename so the control
   * portal can render it beside the applicant details; this is the
   * founder-approved PDF-preview deviation from SEC-15 recorded in
   * `EP-02-VERIFICATION-DETAIL-IMPACT-NOTE.md` §5. The signed URL and object
   * key are never logged or audited.
   */
  async evidenceRead(input: {
    accountId: string
    userId: string
    caseId: string
    evidenceId: string
    context: RequestContext
  }): Promise<VerificationEvidenceReadView> {
    const caseId = input.caseId.trim()
    const evidenceId = input.evidenceId.trim()
    if (!UUID_PATTERN.test(caseId) || !UUID_PATTERN.test(evidenceId)) {
      throw new ApiError("NOT_FOUND", "The evidence was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<EvidenceReadRow>(
            "select * from admin.verification_review_evidence_read($1, $2, $3)",
            [input.userId, caseId, evidenceId],
          )
          const row = result.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The evidence was not found.", 404)
          }
          if (row.scan_state !== "CLEAN") {
            throw new ApiError(
              "CONFLICT",
              "This evidence has not passed the malware scan and cannot be opened.",
              409,
            )
          }
          const contentType = row.content_type.trim().toLowerCase()
          const extension = VIEW_EXTENSIONS[contentType]
          if (!extension) {
            throw new ApiError("CONFLICT", "This evidence type cannot be served.", 409)
          }
          if (!this.storage.configured) {
            throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
          }
          const view = this.storage.presignDownload({
            key: row.object_key,
            expiresIn: REVIEW_VIEW_URL_TTL_SECONDS,
            contentType,
            contentDisposition: `inline; filename="${evidenceFileName(
              row.doc_kind,
              row.evidence_id,
              extension,
            )}"`,
          })

          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "verification.review_evidence_read_granted",
            targetType: "verification_evidence",
            targetId: row.evidence_id,
            afterSummary: {
              caseId,
              submissionId: row.submission_id,
              lane: row.lane,
              docKind: row.doc_kind,
              contentType: row.content_type,
              scanState: row.scan_state,
              expiresAt: view.expiresAt,
            },
            capability: "admin.verification.review",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return { url: view.url, expiresAt: view.expiresAt }
        },
      )
    } catch (error) {
      mapVerificationError(error)
    }
  }

  async decide(input: {
    accountId: string
    userId: string
    caseId: string
    decision: string
    reason?: string
    context: RequestContext
  }): Promise<VerificationReviewView> {
    const reason = input.reason?.trim()
    if (!reason || reason.length < 5) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "A reason of at least five characters is required.",
        400,
      )
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          // The decision function locks the case and the submission. The prior
          // state is read here, in the same transaction, so the audit row says
          // what the decision changed instead of asserting it (EP-02-056).
          const prior = await transaction.query<DecisionContextRow>(
            "select * from admin.verification_decision_context($1, $2)",
            [input.userId, input.caseId],
          )
          const before = prior.rows[0]
          const result = await transaction.query<ReviewRow>(
            "select * from admin.record_verification_decision($1, $2, $3, $4)",
            [input.userId, input.caseId, input.decision, reason],
          )
          const row = result.rows[0]
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: decisionAction(row.review_status),
            targetType: "case",
            targetId: input.caseId,
            beforeSummary: {
              reviewStatus: before?.review_status ?? "not_reviewed",
              caseStatus: before?.case_status ?? null,
              submissionState: before?.submission_state ?? null,
            },
            afterSummary: {
              reference: row.reference,
              reviewStatus: row.review_status,
              caseStatus: row.case_status,
              evidenceCount: Number(row.evidence_count),
            },
            reason,
            capability: "admin.verification.review",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          return toView(row)
        },
      )
    } catch (error) {
      mapVerificationError(error)
    }
  }

  /**
   * Ask a second operator to override a decided lane. The requester can never
   * approve it; the approvals spine refuses a self-decision.
   */
  async requestOverride(input: {
    accountId: string
    userId: string
    caseId: string
    requestedState: string
    reason?: string
    context: RequestContext
  }): Promise<VerificationOverrideView> {
    const reason = input.reason?.trim()
    if (!reason || reason.length < 5) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "A reason of at least five characters is required.",
        400,
      )
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const prior = await transaction.query<DecisionContextRow>(
            "select * from admin.verification_decision_context($1, $2)",
            [input.userId, input.caseId],
          )
          const before = prior.rows[0]
          const result = await transaction.query<OverrideRow>(
            "select * from admin.request_verification_override($1, $2, $3, $4)",
            [input.userId, input.caseId, input.requestedState, reason],
          )
          const row = result.rows[0]
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "verification.override_requested",
            targetType: "case",
            targetId: input.caseId,
            beforeSummary: {
              reviewStatus: before?.review_status ?? "not_reviewed",
              caseStatus: before?.case_status ?? null,
            },
            afterSummary: { requestedState: input.requestedState },
            reason,
            capability: "admin.verification.review",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          return toOverrideView(row)
        },
      )
    } catch (error) {
      mapVerificationError(error)
    }
  }
}
