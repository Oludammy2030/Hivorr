import { Injectable } from "@nestjs/common"
import type {
  CommerceDisputeActivity,
  CommerceDisputeOutcome,
  DisputeStatus,
  EvidenceScanState,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import type { TransactionContext } from "../../db/transaction"

/**
 * Commerce/errand dispute wrappers over the admin database functions
 * (EP-04-034).
 *
 * The admin schema owns the cases, disputes, evidence metadata and approval
 * rows. Every operation is a narrow `admin.*` security-definer function with
 * pinned `search_path`; the API role holds no table grants. Reads derive party
 * membership from the order/errand/delivery records inside the function, so
 * non-parties receive no rows and no detail is exposed across governance
 * boundaries.
 */
export interface CommerceDisputeView {
  readonly id: string
  readonly reference: string
  readonly caseId: string
  readonly caseReference: string
  readonly caseStatus: string
  readonly activityId: CommerceDisputeActivity
  readonly activityRef: string
  readonly escrowId: string | null
  readonly deliveryId: string | null
  readonly openedByAccountId: string
  readonly respondentAccountId: string | null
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

export interface CommerceDisputePartyView extends CommerceDisputeView {
  readonly buyerAccountId: string
  readonly sellerAccountId: string | null
  readonly riderAccountId: string | null
}

export interface CommerceDisputeEvidenceView {
  readonly evidenceId: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly scanState: EvidenceScanState
  readonly uploadedAt: string
}

export interface CommerceDisputeEvidenceReadRow {
  readonly ownerAccountId: string
  readonly objectKey: string
  readonly scanState: EvidenceScanState
  readonly contentType: string
}

export interface CommerceDisputeOutcomeRequestView {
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
  readonly outcome: CommerceDisputeOutcome
  readonly buyerRefund: string
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
  readonly releaseAmount: string
  readonly refundAmount: string
}

export interface CommerceDisputeOutcomeDecision {
  readonly approved: boolean
  readonly decision: "approve" | "reject"
  readonly request: {
    readonly id: string
    readonly reference: string
    readonly status: string
  }
  readonly requestedOutcome: CommerceDisputeOutcome
  readonly outcome: CommerceDisputeOutcome | null
  readonly buyerRefund: string
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
  readonly releaseAmount: string
  readonly refundAmount: string
  readonly dispute: CommerceDisputeView
  readonly buyerAccountId: string
  readonly sellerAccountId: string | null
  readonly riderAccountId: string | null
  readonly settlementId: string
  readonly requestReason: string
}

interface DisputeRow {
  id: string
  reference: string
  case_id: string
  case_reference: string
  case_status: string
  activity_id: string
  activity_ref: string
  escrow_id: string | null
  delivery_id: string | null
  opened_by_account_id: string
  respondent_account_id: string | null
  currency: string
  claimed_amount: string | number
  status: string
  outcome: string | null
  release_amount: string | number | null
  refund_amount: string | number | null
  created_at: string | Date
  updated_at: string | Date
  resolved_at: string | Date | null
  buyer_account_id?: string | null
  seller_account_id?: string | null
  rider_account_id?: string | null
  previous_status?: string | null
  changed?: boolean | null
}

interface EvidenceLinkRow {
  id: string
  file_name: string
  mime_type: string | null
  size_bytes: string | number | null
  sha256: string | null
  classification: string
  status: string
  uploaded_at: string | Date
}

interface EvidenceMetadataRow {
  evidence_id: string
  content_type: string | null
  size_bytes: string | number | null
  sha256: string | null
  scan_state: string
  uploaded_at: string | Date
}

interface EvidenceReadResultRow {
  owner_account_id: string | null
  object_key: string
  scan_state: string
  content_type: string | null
}

interface OutcomeRequestRow {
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
  outcome: string
  buyer_refund: string | number
  seller_payout: string | number
  rider_payout: string | number
  platform_fee: string | number
  release_amount: string | number
  refund_amount: string | number
}

interface OutcomeDecisionRow {
  request_id: string
  request_reference: string
  request_status: string
  decision: string
  requested_outcome: string
  outcome: string | null
  buyer_refund: string | number
  seller_payout: string | number
  rider_payout: string | number
  platform_fee: string | number
  release_amount: string | number
  refund_amount: string | number
  dispute_id: string
  dispute_reference: string
  dispute_status: string
  dispute_resolved_at: string | Date | null
  case_id: string
  case_reference: string
  case_status: string
  activity_id: string
  activity_ref: string
  escrow_id: string | null
  delivery_id: string | null
  opened_by_account_id: string
  respondent_account_id: string | null
  currency: string
  disputed_amount: string | number
  dispute_created_at: string | Date
  dispute_updated_at: string | Date
  buyer_account_id: string | null
  seller_account_id: string | null
  rider_account_id: string | null
  requested_by_user_id: string
  request_reason: string
  decided_at: string | Date | null
  settlement_id: string
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function numericText(value: string | number | null): string | null {
  return value === null ? null : String(value)
}

function toView(row: DisputeRow): CommerceDisputeView {
  return {
    id: row.id,
    reference: row.reference,
    caseId: row.case_id,
    caseReference: row.case_reference,
    caseStatus: row.case_status,
    activityId: row.activity_id as CommerceDisputeActivity,
    activityRef: row.activity_ref,
    escrowId: row.escrow_id,
    deliveryId: row.delivery_id,
    openedByAccountId: row.opened_by_account_id,
    respondentAccountId: row.respondent_account_id,
    currency: row.currency,
    disputedAmount: String(row.claimed_amount),
    status: row.status as DisputeStatus,
    outcome: row.outcome,
    releaseAmount: numericText(row.release_amount),
    refundAmount: numericText(row.refund_amount),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    resolvedAt: toIsoNullable(row.resolved_at),
  }
}

function toOutcomeRequest(row: OutcomeRequestRow): CommerceDisputeOutcomeRequestView {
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
    createdAt: toIso(row.created_at),
    decidedAt: toIsoNullable(row.decided_at),
    outcome: row.outcome as CommerceDisputeOutcome,
    buyerRefund: String(row.buyer_refund),
    sellerPayout: String(row.seller_payout),
    riderPayout: String(row.rider_payout),
    platformFee: String(row.platform_fee),
    releaseAmount: String(row.release_amount),
    refundAmount: String(row.refund_amount),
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
  return error instanceof Error ? error.message : ""
}

function mapAdminDisputeError(error: unknown): never {
  if (error instanceof ApiError) throw error
  const message = messageOf(error)
  if (message.includes("approval_self_decision_forbidden")) {
    throw new ApiError(
      "FORBIDDEN",
      "You cannot decide your own commerce dispute outcome request.",
      403,
    )
  }
  if (message.includes("commerce_dispute_activity_not_found")) {
    throw new ApiError("NOT_FOUND", "The order or errand was not found.", 404)
  }
  if (message.includes("dispute_already_open")) {
    throw new ApiError("CONFLICT", "A dispute is already open for this activity.", 409)
  }
  if (message.includes("approval_already_pending")) {
    throw new ApiError("CONFLICT", "A dispute outcome request is already pending.", 409)
  }
  if (message.includes("dispute_already_resolved")) {
    throw new ApiError("CONFLICT", "The dispute is already resolved.", 409)
  }
  if (message.includes("approval_already_decided")) {
    throw new ApiError("CONFLICT", "The dispute outcome request was already decided.", 409)
  }
  switch (codeOf(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to work this dispute.", 403)
    case "P0002":
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The dispute request is not valid.", 400)
    case "23505":
      throw new ApiError("CONFLICT", "The dispute conflicts with an existing record.", 409)
    case "23514":
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The dispute is not in a valid state for this action.",
        409,
      )
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The dispute identifier is not valid.", 400)
    case "23503":
      throw new ApiError(
        "VALIDATION_FAILED",
        "The referenced account, case or record does not exist.",
        400,
      )
    default:
      throw error instanceof Error ? error : new Error("The dispute operation failed.")
  }
}

@Injectable()
export class CommerceDisputeAdminService {
  async openPartyCommerceDisputeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly activityId: CommerceDisputeActivity
      readonly activityRef: string
      readonly reason: string
    },
  ): Promise<CommerceDisputePartyView> {
    try {
      const result = await transaction.query<DisputeRow>(
        `select * from admin.open_party_commerce_dispute($1::uuid, $2, $3::uuid, $4)`,
        [input.actorUserId, input.activityId, input.activityRef, input.reason],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The commerce dispute insert returned no row.")
      return {
        ...toView(row),
        buyerAccountId: row.buyer_account_id ?? "",
        sellerAccountId: row.seller_account_id ?? null,
        riderAccountId: row.rider_account_id ?? null,
      }
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async getPartyCommerceDisputeInTransaction(
    transaction: TransactionContext,
    input: { readonly actorUserId: string; readonly disputeId: string },
  ): Promise<CommerceDisputeView | null> {
    try {
      const result = await transaction.query<DisputeRow>(
        `select * from admin.party_commerce_dispute_view($1::uuid, $2::uuid)`,
        [input.actorUserId, input.disputeId],
      )
      return result.rows[0] ? toView(result.rows[0]) : null
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async listPartyCommerceDisputesInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly activityId: CommerceDisputeActivity
      readonly activityRef: string
    },
  ): Promise<readonly CommerceDisputeView[]> {
    try {
      const result = await transaction.query<DisputeRow>(
        `select * from admin.list_party_commerce_disputes($1::uuid, $2, $3::uuid)`,
        [input.actorUserId, input.activityId, input.activityRef],
      )
      return result.rows.map(toView)
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async getCommerceDisputeInTransaction(
    transaction: TransactionContext,
    input: { readonly actorUserId: string; readonly disputeId: string },
  ): Promise<CommerceDisputeView | null> {
    try {
      const result = await transaction.query<DisputeRow>(
        `select * from admin.commerce_dispute_view($1::uuid, $2::uuid)`,
        [input.actorUserId, input.disputeId],
      )
      return result.rows[0] ? toView(result.rows[0]) : null
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async listCommerceDisputesInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly activityId?: string | undefined
      readonly activityRef?: string | undefined
      readonly status?: string | undefined
      readonly limit?: number | undefined
    },
  ): Promise<readonly CommerceDisputeView[]> {
    try {
      const result = await transaction.query<DisputeRow>(
        `select * from admin.list_commerce_disputes($1::uuid, $2, $3::uuid, $4, $5::integer)`,
        [
          input.actorUserId,
          input.activityId ?? null,
          input.activityRef ?? null,
          input.status ?? null,
          input.limit ?? 100,
        ],
      )
      return result.rows.map(toView)
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async setCommerceDisputeStatusInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly disputeId: string
      readonly status: DisputeStatus
      readonly reason: string
    },
  ): Promise<{
    readonly dispute: CommerceDisputeView
    readonly previousStatus: string
    readonly changed: boolean
  }> {
    try {
      const result = await transaction.query<DisputeRow>(
        `select * from admin.set_commerce_dispute_status($1::uuid, $2::uuid, $3, $4)`,
        [input.actorUserId, input.disputeId, input.status, input.reason],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The commerce dispute update returned no row.")
      return {
        dispute: toView(row),
        previousStatus: row.previous_status ?? row.status,
        changed: row.changed === true,
      }
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async addPartyCommerceDisputeEvidenceInTransaction(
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
  ): Promise<{
    readonly id: string
    readonly fileName: string
    readonly mimeType: string | null
    readonly sizeBytes: number | null
    readonly sha256: string | null
    readonly classification: string
    readonly status: string
    readonly uploadedAt: string
  }> {
    try {
      const result = await transaction.query<EvidenceLinkRow>(
        `select * from admin.add_party_commerce_dispute_evidence(
           $1::uuid, $2::uuid, $3, $4, $5, $6::bigint, $7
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
      const row = result.rows[0]
      if (!row) throw new Error("The commerce dispute evidence linkage returned no row.")
      return {
        id: row.id,
        fileName: row.file_name,
        mimeType: row.mime_type,
        sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
        sha256: row.sha256,
        classification: row.classification,
        status: row.status,
        uploadedAt: toIso(row.uploaded_at),
      }
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async listPartyCommerceDisputeEvidenceInTransaction(
    transaction: TransactionContext,
    input: { readonly disputeId: string },
  ): Promise<readonly CommerceDisputeEvidenceView[]> {
    try {
      const result = await transaction.query<EvidenceMetadataRow>(
        `select evidence_id, content_type, size_bytes, sha256, scan_state, uploaded_at
           from admin.party_commerce_dispute_evidence_metadata($1::uuid)`,
        [input.disputeId],
      )
      return result.rows.map((row) => ({
        evidenceId: row.evidence_id,
        contentType: row.content_type ?? "application/octet-stream",
        sizeBytes: Number(row.size_bytes ?? 0),
        sha256: row.sha256 ?? "",
        scanState: row.scan_state as EvidenceScanState,
        uploadedAt: toIso(row.uploaded_at),
      }))
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async readPartyCommerceDisputeEvidenceInTransaction(
    transaction: TransactionContext,
    input: { readonly disputeId: string; readonly evidenceId: string },
  ): Promise<CommerceDisputeEvidenceReadRow | null> {
    try {
      const result = await transaction.query<EvidenceReadResultRow>(
        `select owner_account_id, object_key, scan_state, content_type
           from admin.party_commerce_dispute_evidence_read($1::uuid, $2::uuid)`,
        [input.disputeId, input.evidenceId],
      )
      const row = result.rows[0]
      if (!row) return null
      return {
        ownerAccountId: row.owner_account_id ?? "",
        objectKey: row.object_key,
        scanState: row.scan_state as EvidenceScanState,
        contentType: row.content_type ?? "application/octet-stream",
      }
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async requestCommerceDisputeOutcomeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly disputeId: string
      readonly outcome: CommerceDisputeOutcome
      readonly buyerRefund?: string | null | undefined
      readonly sellerPayout?: string | null | undefined
      readonly riderPayout?: string | null | undefined
      readonly platformFee?: string | null | undefined
      readonly reason: string
    },
  ): Promise<CommerceDisputeOutcomeRequestView> {
    try {
      const result = await transaction.query<OutcomeRequestRow>(
        `select * from admin.request_commerce_dispute_outcome(
           $1::uuid, $2::uuid, $3, $4::numeric, $5::numeric, $6::numeric, $7::numeric, $8
         )`,
        [
          input.actorUserId,
          input.disputeId,
          input.outcome,
          input.buyerRefund ?? null,
          input.sellerPayout ?? null,
          input.riderPayout ?? null,
          input.platformFee ?? null,
          input.reason,
        ],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The commerce dispute outcome request returned no row.")
      return toOutcomeRequest(row)
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }

  async decideCommerceDisputeOutcomeInTransaction(
    transaction: TransactionContext,
    input: {
      readonly actorUserId: string
      readonly requestId: string
      readonly decision: string
      readonly reason: string
    },
  ): Promise<CommerceDisputeOutcomeDecision> {
    try {
      const result = await transaction.query<OutcomeDecisionRow>(
        `select * from admin.decide_commerce_dispute_outcome($1::uuid, $2::uuid, $3, $4)`,
        [input.actorUserId, input.requestId, input.decision, input.reason],
      )
      const row = result.rows[0]
      if (!row) throw new Error("The commerce dispute outcome decision returned no row.")
      const dispute: CommerceDisputeView = {
        id: row.dispute_id,
        reference: row.dispute_reference,
        caseId: row.case_id,
        caseReference: row.case_reference,
        caseStatus: row.case_status,
        activityId: row.activity_id as CommerceDisputeActivity,
        activityRef: row.activity_ref,
        escrowId: row.escrow_id,
        deliveryId: row.delivery_id,
        openedByAccountId: row.opened_by_account_id,
        respondentAccountId: row.respondent_account_id,
        currency: row.currency,
        disputedAmount: String(row.disputed_amount),
        status: row.dispute_status as DisputeStatus,
        outcome: row.outcome,
        releaseAmount: numericText(row.release_amount),
        refundAmount: numericText(row.refund_amount),
        createdAt: toIso(row.dispute_created_at),
        updatedAt: toIso(row.dispute_updated_at),
        resolvedAt: toIsoNullable(row.dispute_resolved_at),
      }
      return {
        approved: row.request_status === "approved",
        decision: row.decision === "approve" ? "approve" : "reject",
        request: {
          id: row.request_id,
          reference: row.request_reference,
          status: row.request_status,
        },
        requestedOutcome: row.requested_outcome as CommerceDisputeOutcome,
        outcome: row.outcome as CommerceDisputeOutcome | null,
        buyerRefund: String(row.buyer_refund),
        sellerPayout: String(row.seller_payout),
        riderPayout: String(row.rider_payout),
        platformFee: String(row.platform_fee),
        releaseAmount: String(row.release_amount),
        refundAmount: String(row.refund_amount),
        dispute,
        buyerAccountId: row.buyer_account_id ?? "",
        sellerAccountId: row.seller_account_id,
        riderAccountId: row.rider_account_id,
        settlementId: row.settlement_id,
        requestReason: row.request_reason,
      }
    } catch (error) {
      mapAdminDisputeError(error)
    }
  }
}
