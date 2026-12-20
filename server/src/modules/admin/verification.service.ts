import { Inject, Injectable } from "@nestjs/common"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { RequestContext } from "../identity"
import { appendAudit } from "../platform"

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
      throw new ApiError(
        "CONFLICT",
        "A verification decision needs at least one active evidence record.",
        409,
      )
    case "23505":
      throw new ApiError("CONFLICT", "A request for this case is already pending.", 409)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The verification decision is not valid.", 400)
    default:
      throw error instanceof Error ? error : new Error("The verification operation failed.")
  }
}

@Injectable()
export class VerificationService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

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
