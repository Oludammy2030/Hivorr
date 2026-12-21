import { Inject, Injectable } from "@nestjs/common"
import type { Dispute, DisputeStatus } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import type { RequestContext } from "../identity"
import { appendAudit } from "../platform"
import { EvidenceService, type EvidenceView } from "./evidence.service"

/**
 * Typed dispute record (EP-02-036).
 *
 * The table belongs to the admin module, matching the schema ownership in the
 * database rules and ARCHITECTURE §9.13. Reads and writes go through the
 * permission-checked `admin.*` functions; the API role has no table grant.
 *
 * Statuses are procedural only. There is no resolved, refunded or closed state
 * and no method that moves money: those outcomes are BD-D03.
 */
export interface OpenDisputeInput {
  readonly accountId: string
  readonly userId: string
  readonly caseId: string
  readonly activityId: string
  readonly activityRef: string
  readonly openedByAccountId: string
  readonly respondentAccountId?: string | null
  readonly currency: string
  readonly claimedAmount: string | number
  readonly escrowId?: string | null
  readonly reason: string
  readonly context: RequestContext
}

export interface DisputeStatusInput {
  readonly accountId: string
  readonly userId: string
  readonly disputeId: string
  readonly status: string
  readonly reason: string
  readonly context: RequestContext
}

export interface DisputeEvidenceAccessInput {
  readonly accountId: string
  readonly userId: string
  readonly disputeId: string
  readonly evidenceId: string
  readonly purpose: string
  readonly context: RequestContext
}

/**
 * Services dispute view on the admin spine. The admin module owns the case,
 * dispute, evidence and approval rows; the services module owns milestone and
 * escrow execution.
 */
export interface ServicesDisputeView {
  readonly id: string
  readonly reference: string
  readonly caseId: string
  readonly caseReference: string
  readonly caseStatus: string
  readonly engagementId: string
  readonly milestoneId: string
  readonly escrowId: string
  readonly openedByAccountId: string
  readonly respondentAccountId: string
  readonly currency: string
  readonly disputedAmount: string
  readonly status: DisputeStatus
  readonly outcome: string | null
  readonly releaseAmount: string | null
  readonly refundAmount: string | null
  readonly createdAt: string
  readonly updatedAt: string
  readonly resolvedAt: string | null
}

export interface ServicesDisputeOutcomeRequestView {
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

export interface ServicesDisputeOutcomeDecision {
  readonly approved: boolean
  readonly decision: "approve" | "reject"
  readonly request: {
    readonly id: string
    readonly reference: string
    readonly status: string
  }
  readonly dispute: ServicesDisputeView
  readonly clientAccountId: string
  readonly professionalAccountId: string
}

interface DisputeRow {
  id: string
  reference: string
  case_id: string
  case_reference: string
  case_status: string
  escrow_id: string | null
  activity_id: string
  activity_ref: string
  opened_by_account_id: string
  respondent_account_id: string | null
  currency: string
  claimed_amount: string | number
  status: string
  created_at: string
  updated_at: string
}

interface ServicesDisputeRow {
  id: string
  reference: string
  case_id: string
  case_reference: string
  case_status: string
  engagement_id: string
  milestone_id: string
  escrow_id: string
  opened_by_account_id: string
  respondent_account_id: string
  currency: string
  claimed_amount: string | number
  status: string
  outcome: string | null
  release_amount: string | number | null
  refund_amount: string | number | null
  created_at: string | Date
  updated_at: string | Date
  resolved_at: string | Date | null
  previous_status?: string | null
  changed?: boolean | null
}

interface ServicesDisputeOutcomeRequestRow {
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
  created_at: string | Date
  decided_at: string | Date | null
}

interface ServicesDisputeOutcomeDecisionRow {
  request_id: string
  request_reference: string
  request_status: string
  decision: string
  outcome: string | null
  release_amount: string | number | null
  refund_amount: string | number | null
  dispute_id: string
  dispute_reference: string
  case_id: string
  case_reference: string
  case_status: string
  engagement_id: string
  milestone_id: string
  escrow_id: string
  opened_by_account_id: string
  respondent_account_id: string
  currency: string
  disputed_amount: string | number
  dispute_status: string
  resolved_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
  client_account_id: string
  professional_account_id: string
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : value
}

function toServicesDispute(row: ServicesDisputeRow): ServicesDisputeView {
  return {
    id: row.id,
    reference: row.reference,
    caseId: row.case_id,
    caseReference: row.case_reference,
    caseStatus: row.case_status,
    engagementId: row.engagement_id,
    milestoneId: row.milestone_id,
    escrowId: row.escrow_id,
    openedByAccountId: row.opened_by_account_id,
    respondentAccountId: row.respondent_account_id,
    currency: row.currency,
    disputedAmount: String(row.claimed_amount),
    status: row.status as DisputeStatus,
    outcome: row.outcome,
    releaseAmount: row.release_amount === null ? null : String(row.release_amount),
    refundAmount: row.refund_amount === null ? null : String(row.refund_amount),
    createdAt: toIso(row.created_at) ?? "",
    updatedAt: toIso(row.updated_at) ?? "",
    resolvedAt: toIso(row.resolved_at),
  }
}

function toServicesDisputeOutcomeRequest(
  row: ServicesDisputeOutcomeRequestRow,
): ServicesDisputeOutcomeRequestView {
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
    createdAt: toIso(row.created_at) ?? "",
    decidedAt: toIso(row.decided_at),
  }
}

function toDispute(row: DisputeRow): Dispute {
  return {
    id: row.id,
    reference: row.reference,
    caseId: row.case_id,
    caseReference: row.case_reference,
    caseStatus: row.case_status,
    escrowId: row.escrow_id,
    activityId: row.activity_id as Dispute["activityId"],
    activityRef: row.activity_ref,
    openedByAccountId: row.opened_by_account_id,
    respondentAccountId: row.respondent_account_id,
    currency: row.currency,
    claimedAmount: String(row.claimed_amount),
    status: row.status as DisputeStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function messageOf(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined
}

function mapDisputeError(error: unknown): never {
  const message = messageOf(error)
  if (message?.includes("dispute_status_transition_invalid")) {
    throw new ApiError("VALIDATION_FAILED", "That dispute status transition is not defined.", 400)
  }
  if (message?.includes("approval_self_decision_forbidden")) {
    throw new ApiError("FORBIDDEN", "You cannot decide your own approval request.", 403)
  }
  if (message?.includes("approval_action_permission_required")) {
    throw new ApiError(
      "FORBIDDEN",
      "You do not have permission to approve this dispute outcome.",
      403,
    )
  }
  if (message?.includes("dispute_already_resolved")) {
    throw new ApiError("CONFLICT", "The dispute is already resolved.", 409)
  }
  switch (codeOf(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to work this dispute.", 403)
    case "P0002":
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The dispute request is not valid.", 400)
    case "23505":
      throw new ApiError("CONFLICT", "A dispute already exists for this case.", 409)
    case "23514":
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The dispute is not in a valid state for this action.",
        409,
      )
    case "23503":
      throw new ApiError(
        "VALIDATION_FAILED",
        "The case, account, escrow or staff member does not exist.",
        400,
      )
    default:
      throw error instanceof Error ? error : new Error("The dispute operation failed.")
  }
}

@Injectable()
export class DisputeService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(EvidenceService) private readonly evidence: EvidenceService,
  ) {}

  async open(input: OpenDisputeInput): Promise<Dispute> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DisputeRow>(
            `select * from admin.open_dispute(
               $1, $2, $3, $4, $5, $6, $7, $8, $9, $10
             )`,
            [
              input.userId,
              input.caseId,
              input.activityId,
              input.activityRef,
              input.openedByAccountId,
              input.respondentAccountId ?? null,
              input.currency,
              input.claimedAmount,
              input.escrowId ?? null,
              input.reason,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The dispute insert returned no row.")
          const dispute = toDispute(row)

          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "admin.dispute_opened",
            targetType: "dispute",
            targetId: dispute.id,
            afterSummary: {
              reference: dispute.reference,
              caseId: dispute.caseId,
              activityId: dispute.activityId,
              currency: dispute.currency,
              claimedAmount: dispute.claimedAmount,
              status: dispute.status,
            },
            reason: input.reason,
            capability: "admin.dispute.resolve",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return dispute
        },
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  async list(input: { accountId: string; userId: string; caseId?: string }): Promise<Dispute[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DisputeRow>(
            "select * from admin.list_disputes($1, $2)",
            [input.userId, input.caseId ?? null],
          )
          return result.rows.map(toDispute)
        },
      )
    } catch (error) {
      mapDisputeError(error)
    }
  }

  async get(input: { accountId: string; userId: string; disputeId: string }): Promise<Dispute> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DisputeRow>(
            "select * from admin.dispute_view($1, $2)",
            [input.userId, input.disputeId],
          )
          const row = result.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
          }
          return toDispute(row)
        },
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  async setStatus(input: DisputeStatusInput): Promise<Dispute> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DisputeRow>(
            "select * from admin.set_dispute_status($1, $2, $3, $4)",
            [input.userId, input.disputeId, input.status, input.reason],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The dispute update returned no row.")
          const dispute = toDispute(row)

          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "admin.dispute_status_changed",
            targetType: "dispute",
            targetId: dispute.id,
            afterSummary: {
              reference: dispute.reference,
              status: dispute.status,
            },
            reason: input.reason,
            capability: "admin.dispute.resolve",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return dispute
        },
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Evidence metadata for the dispute's case, read through CP-017. */
  async listEvidence(input: {
    accountId: string
    userId: string
    disputeId: string
  }): Promise<readonly EvidenceView[]> {
    const dispute = await this.get(input)
    return this.evidence.list({
      accountId: input.accountId,
      userId: input.userId,
      caseId: dispute.caseId,
    })
  }

  /** Party-only services dispute open on the admin spine. */
  async openPartyServicesDisputeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly engagementId: string
      readonly milestoneId: string
      readonly reason: string
    },
  ): Promise<ServicesDisputeView> {
    try {
      const result = await transaction.query<ServicesDisputeRow>(
        `select * from admin.open_party_services_dispute($1, $2, $3, $4)`,
        [input.actorUserId, input.engagementId, input.milestoneId, input.reason],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The services dispute insert returned no row.")
      return toServicesDispute(row)
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Party-only services dispute read; non-parties receive null. */
  async getPartyServicesDisputeInTransaction(
    transaction: TransactionContext,
    input: { readonly actorUserId: string; readonly disputeId: string },
  ): Promise<ServicesDisputeView | null> {
    try {
      const result = await transaction.query<ServicesDisputeRow>(
        `select * from admin.party_services_dispute_view($1, $2)`,
        [input.actorUserId, input.disputeId],
      )
      const row = result.rows[0]
      return row ? toServicesDispute(row) : null
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Party-only list of services disputes for one engagement. */
  async listPartyServicesDisputesInTransaction(
    transaction: TransactionContext,
    input: { readonly actorUserId: string; readonly engagementId: string },
  ): Promise<readonly ServicesDisputeView[]> {
    try {
      const result = await transaction.query<ServicesDisputeRow>(
        `select * from admin.list_party_services_disputes($1, $2)`,
        [input.actorUserId, input.engagementId],
      )
      return result.rows.map(toServicesDispute)
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Control-portal read of one services dispute. */
  async getServicesDisputeInTransaction(
    transaction: TransactionContext,
    input: { readonly actorUserId: string; readonly disputeId: string },
  ): Promise<ServicesDisputeView | null> {
    try {
      const result = await transaction.query<ServicesDisputeRow>(
        `select * from admin.services_dispute_view($1, $2)`,
        [input.actorUserId, input.disputeId],
      )
      const row = result.rows[0]
      return row ? toServicesDispute(row) : null
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Procedural services dispute status change on the admin spine. */
  async setServicesDisputeStatusInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly disputeId: string
      readonly status: string
      readonly reason: string
    },
  ): Promise<{
    readonly dispute: ServicesDisputeView
    readonly previousStatus: string
    readonly changed: boolean
  }> {
    try {
      const result = await transaction.query<ServicesDisputeRow>(
        `select * from admin.set_services_dispute_status($1, $2, $3, $4)`,
        [input.actorUserId, input.disputeId, input.status, input.reason],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The services dispute update returned no row.")
      return {
        dispute: toServicesDispute(row),
        previousStatus: row.previous_status ?? row.status,
        changed: row.changed === true,
      }
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Requests a BD-D03 services dispute outcome for dual control. */
  async requestServicesDisputeOutcomeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly disputeId: string
      readonly outcome: string
      readonly releaseAmount: string
      readonly refundAmount: string
      readonly reason: string
    },
  ): Promise<ServicesDisputeOutcomeRequestView> {
    try {
      const result = await transaction.query<ServicesDisputeOutcomeRequestRow>(
        `select * from admin.request_service_dispute_outcome(
           $1, $2, $3, $4::numeric, $5::numeric, $6
         )`,
        [
          input.actorUserId,
          input.disputeId,
          input.outcome,
          input.releaseAmount,
          input.refundAmount,
          input.reason,
        ],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The services dispute outcome request returned no row.")
      return toServicesDisputeOutcomeRequest(row)
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Second-operator decision on a services dispute outcome request. */
  async decideServicesDisputeOutcomeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly requestId: string
      readonly decision: string
      readonly reason: string
      readonly context: RequestContext
    },
  ): Promise<ServicesDisputeOutcomeDecision> {
    try {
      const result = await transaction.query<ServicesDisputeOutcomeDecisionRow>(
        `select * from admin.decide_service_dispute_outcome($1, $2, $3, $4)`,
        [input.actorUserId, input.requestId, input.decision, input.reason],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The services dispute outcome decision returned no row.")
      const dispute: ServicesDisputeView = {
        id: row.dispute_id,
        reference: row.dispute_reference,
        caseId: row.case_id,
        caseReference: row.case_reference,
        caseStatus: row.case_status,
        engagementId: row.engagement_id,
        milestoneId: row.milestone_id,
        escrowId: row.escrow_id,
        openedByAccountId: row.opened_by_account_id,
        respondentAccountId: row.respondent_account_id,
        currency: row.currency,
        disputedAmount: String(row.disputed_amount),
        status: row.dispute_status as DisputeStatus,
        outcome: row.outcome,
        releaseAmount: row.release_amount === null ? null : String(row.release_amount),
        refundAmount: row.refund_amount === null ? null : String(row.refund_amount),
        createdAt: toIso(row.created_at) ?? "",
        updatedAt: toIso(row.updated_at) ?? "",
        resolvedAt: toIso(row.resolved_at),
      }
      const approved = row.request_status === "approved"
      const decision: ServicesDisputeOutcomeDecision = {
        approved,
        decision: row.decision === "approve" ? "approve" : "reject",
        request: {
          id: row.request_id,
          reference: row.request_reference,
          status: row.request_status,
        },
        dispute,
        clientAccountId: row.client_account_id,
        professionalAccountId: row.professional_account_id,
      }

      await appendAudit(transaction.client, {
        actorType: "admin",
        actorId: input.actorUserId,
        actorAudience: input.context.audience,
        environment: input.context.environment,
        action: approved ? "approval.approved" : "approval.rejected",
        targetType: "service_dispute",
        targetId: dispute.id,
        afterSummary: {
          requestId: decision.request.id,
          reference: decision.request.reference,
          decision: decision.decision,
          status: decision.request.status,
          ...(approved
            ? {
                outcome: dispute.outcome,
                releaseAmount: dispute.releaseAmount,
                refundAmount: dispute.refundAmount,
              }
            : {}),
        },
        reason: input.reason,
        capability: "admin.approval.decide",
        ip: input.context.ip,
        userAgent: input.context.userAgent,
        correlationId: input.context.correlationId,
      })

      return decision
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /** Party-only evidence metadata linkage on the dispute's admin case. */
  async addPartyDisputeEvidenceInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly disputeId: string
      readonly storageKey: string
      readonly fileName: string
      readonly mimeType: string
      readonly sizeBytes: number
      readonly sha256: string
    },
  ): Promise<string> {
    try {
      const result = await transaction.query<{ id: string }>(
        `select id from admin.add_party_dispute_evidence(
           $1, $2, $3, $4, $5, $6::bigint, $7
         )`,
        [
          input.actorUserId,
          input.disputeId,
          input.storageKey,
          input.fileName,
          input.mimeType,
          input.sizeBytes,
          input.sha256,
        ],
      )
      const id = result.rows[0]?.id
      if (!id) throw new Error("The dispute evidence linkage returned no row.")
      return id
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }

  /**
   * Records that a staff member accessed one evidence item through this dispute.
   * The object URL is not issued here; signed access remains `EP-02-012`.
   */
  async recordEvidenceAccess(input: DisputeEvidenceAccessInput): Promise<void> {
    try {
      await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await transaction.query("select admin.record_dispute_evidence_access($1, $2, $3, $4)", [
            input.userId,
            input.disputeId,
            input.evidenceId,
            input.purpose,
          ])
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "admin.dispute_evidence_accessed",
            targetType: "case_evidence",
            targetId: input.evidenceId,
            afterSummary: { disputeId: input.disputeId },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
        },
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      mapDisputeError(error)
    }
  }
}
