import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import {
  COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES,
  commerceDisputeEvidenceMetadataSchema,
  commerceDisputeEvidenceReadSchema,
  commerceDisputeEvidenceUploadSchema,
  commerceDisputeOutcomeDecisionViewSchema,
  commerceDisputeOutcomeRequestViewSchema,
  commerceDisputeSchema,
  type CommerceDispute,
  type CommerceDisputeActivity,
  type CommerceDisputeEvidenceMetadata,
  type CommerceDisputeEvidenceRead,
  type CommerceDisputeEvidenceUpload,
  type CommerceDisputeOutcome,
  type CommerceDisputeOutcomeDecisionView,
  type CommerceDisputeOutcomeRequestView,
  type DisputeStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  CommerceDisputeValidationError,
  normaliseCommerceDisputeOutcome,
  outcomeActivityStatus,
} from "../../domain/commerce-dispute"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import { ErrandsService } from "../errands"
import {
  CancellationRefundService,
  EscrowService,
  SplitSettlementService,
  type SplitActor,
} from "../finance"
import {
  loadDeliveryFeeConfigurations,
  loadSellerCommissionConfigurations,
  MarketOrdersService,
} from "../market"
import { appendAudit, appendOutbox } from "../platform"
import { EVIDENCE_CONTENT_TYPES, isAllowedEvidenceContentType } from "../profile"
import {
  CommerceDisputeAdminService,
  type CommerceDisputeOutcomeDecision,
  type CommerceDisputeView,
} from "./commerce-dispute-admin.service"

/**
 * Commerce and errand dispute orchestration (EP-04-034, D-04-06/D-04-10).
 *
 * Coordinates the existing admin case/dispute/evidence/approval spine with
 * the owning market/errands status transitions and finance settlement
 * execution inside one transaction. Party membership, held-escrow eligibility,
 * procedural statuses, self-decision refusal and approval permissions are
 * enforced again in the database functions; the services never post direct
 * client refunds and every mutation emits in-transaction audit/outbox.
 */
export const COMMERCE_DISPUTE_AUDIT_ACTIONS = {
  opened: "commerce.dispute_opened",
  statusChanged: "commerce.dispute_status_changed",
  evidenceUploadGranted: "commerce.dispute_evidence_upload_granted",
  evidenceReadGranted: "commerce.dispute_evidence_read_granted",
  outcomeRequested: "commerce.dispute_outcome_requested",
  outcomeRejected: "commerce.dispute_outcome_rejected",
  resolved: "commerce.dispute_resolved",
} as const

export const COMMERCE_DISPUTE_EVIDENCE_UPLOAD_TTL_SECONDS = 600
export const COMMERCE_DISPUTE_EVIDENCE_READ_TTL_SECONDS = 300

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CONTENT_TYPE_PATTERN = /^[a-z0-9][a-z0-9.+-]{0,60}\/[a-z0-9][a-z0-9.+-]{0,60}$/i
const SHA256_PATTERN = /^[a-f0-9]{64}$/
const PRIVATE_REFERENCE =
  /private-documents|X-Amz-(?:Signature|Credential|Security-Token|Algorithm)/i

export interface CommerceDisputeContext {
  readonly audience: string
  readonly environment: string
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
}

export interface CommerceDisputeActor {
  readonly accountId: string
  readonly userId: string
  readonly context: CommerceDisputeContext
}

export interface OpenCommerceDisputeInput extends CommerceDisputeActor {
  readonly activityId: CommerceDisputeActivity
  readonly activityRef: string
  readonly reason: string
}

export interface PartyCommerceDisputeListInput extends CommerceDisputeActor {
  readonly activityId: CommerceDisputeActivity
  readonly activityRef: string
}

export interface CommerceDisputeReadInput extends CommerceDisputeActor {
  readonly disputeId: string
}

export interface ControlCommerceDisputeListInput extends CommerceDisputeActor {
  readonly activityId?: CommerceDisputeActivity | undefined
  readonly activityRef?: string | undefined
  readonly status?: DisputeStatus | undefined
  readonly limit?: number | undefined
}

export interface CommerceDisputeEvidenceUploadInput extends CommerceDisputeActor {
  readonly disputeId: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

export interface CommerceDisputeEvidenceReadInput extends CommerceDisputeActor {
  readonly disputeId: string
  readonly evidenceId: string
}

export interface ChangeCommerceDisputeStatusInput extends CommerceDisputeActor {
  readonly disputeId: string
  readonly status: DisputeStatus
  readonly reason: string
}

export interface RequestCommerceDisputeOutcomeInput extends CommerceDisputeActor {
  readonly disputeId: string
  readonly outcome: CommerceDisputeOutcome
  readonly buyerRefund?: string | undefined
  readonly sellerPayout?: string | undefined
  readonly riderPayout?: string | undefined
  readonly platformFee?: string | undefined
  readonly reason: string
}

export interface DecideCommerceDisputeOutcomeInput extends CommerceDisputeActor {
  readonly disputeId: string
  readonly requestId: string
  readonly decision: "approve" | "reject"
  readonly reason: string
}

function toPublicDispute(view: CommerceDisputeView): CommerceDispute {
  return commerceDisputeSchema.parse({
    id: view.id,
    reference: view.reference,
    caseId: view.caseId,
    caseReference: view.caseReference,
    caseStatus: view.caseStatus,
    activityId: view.activityId,
    activityRef: view.activityRef,
    escrowId: view.escrowId,
    deliveryId: view.deliveryId,
    openedByAccountId: view.openedByAccountId,
    respondentAccountId: view.respondentAccountId,
    currency: view.currency,
    disputedAmount: view.disputedAmount,
    status: view.status,
    outcome: view.outcome,
    releaseAmount: view.releaseAmount,
    refundAmount: view.refundAmount,
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    resolvedAt: view.resolvedAt,
  })
}

function normaliseReason(value: string, label: string, max: number): string {
  const reason = value.trim()
  if (reason.length < 5 || reason.length > max) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `${label} must be between 5 and ${max} characters.`,
      400,
    )
  }
  if (PRIVATE_REFERENCE.test(reason)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `${label} must not contain private evidence references or signed links.`,
      400,
    )
  }
  return reason
}

function validateEvidenceFile(input: {
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}): { readonly contentType: string; readonly sizeBytes: number; readonly sha256: string } {
  const contentType = input.contentType.trim().toLowerCase()
  if (!CONTENT_TYPE_PATTERN.test(contentType)) {
    throw new ApiError("VALIDATION_FAILED", "The evidence content type is not a media type.", 400)
  }
  if (!isAllowedEvidenceContentType(contentType)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `Evidence must be ${EVIDENCE_CONTENT_TYPES.join(", ")}.`,
      400,
    )
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES
  ) {
    throw new ApiError(
      "VALIDATION_FAILED",
      `An evidence file must be between 1 byte and ${COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES}.`,
      400,
    )
  }
  if (!SHA256_PATTERN.test(input.sha256)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "The evidence SHA-256 must be 64 lowercase hex characters.",
      400,
    )
  }
  return { contentType, sizeBytes: input.sizeBytes, sha256: input.sha256 }
}

function splitActorFor(actor: CommerceDisputeActor, accountId: string): SplitActor {
  return {
    accountId,
    userId: actor.userId,
    audience: actor.context.audience,
    environment: actor.context.environment,
    ip: actor.context.ip,
    userAgent: actor.context.userAgent,
    correlationId: actor.context.correlationId,
  }
}

@Injectable()
export class CommerceDisputeService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CommerceDisputeAdminService)
    private readonly adminDisputes: CommerceDisputeAdminService,
    @Inject(CancellationRefundService)
    private readonly cancellationRefund: CancellationRefundService,
    @Inject(SplitSettlementService)
    private readonly splitSettlement: SplitSettlementService,
    @Inject(EscrowService)
    private readonly escrow: EscrowService,
    @Inject(MarketOrdersService)
    private readonly marketOrders: MarketOrdersService,
    @Inject(ErrandsService)
    private readonly errands: ErrandsService,
    @Inject(OBJECT_STORAGE)
    private readonly storage: ObjectStorage,
  ) {}

  /** Party-only open of an order/errand dispute while funded escrow is held. */
  async openDispute(input: OpenCommerceDisputeInput): Promise<CommerceDispute> {
    const activityRef = input.activityRef.trim()
    if (!UUID_PATTERN.test(activityRef)) {
      throw new ApiError("NOT_FOUND", "The order or errand was not found.", 404)
    }
    const reason = normaliseReason(input.reason, "A dispute reason", 2000)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const opened = await this.adminDisputes.openPartyCommerceDisputeInTransaction(
            transaction,
            {
              actorUserId: input.userId,
              activityId: input.activityId,
              activityRef,
              reason,
            },
          )
          if (!opened.buyerAccountId) {
            throw new ApiError("INTERNAL_ERROR", "The dispute party linkage is incomplete.", 500)
          }

          // Finance/escrow and activity RLS are satisfied by the buyer/requester
          // party; the actual opener is retained for event/audit attribution.
          await transaction.setIdentity({
            accountId: opened.buyerAccountId,
            userId: input.userId,
          })
          if (opened.activityId === "market.buy") {
            await this.marketOrders.markOrderDisputedInTransaction(transaction, {
              orderId: opened.activityRef,
              actorAccountId: input.accountId,
              actorUserId: input.userId,
            })
          } else {
            await this.errands.markErrandDisputedInTransaction(transaction, {
              errandId: opened.activityRef,
              requesterAccountId: opened.buyerAccountId,
              actorAccountId: input.accountId,
              actorUserId: input.userId,
            })
          }

          const escrow = await this.escrow.findActivityEscrowInTransaction(
            transaction,
            opened.activityId,
            opened.activityRef,
            opened.currency,
          )
          if (!escrow || escrow.id !== opened.escrowId || escrow.state !== "held") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The escrow reservation is not held for this dispute.",
              409,
            )
          }
          await this.escrow.transitionInTransaction(
            transaction,
            { escrowId: escrow.id, toState: "disputed", reason: "dispute_opened" },
            splitActorFor(input, opened.buyerAccountId),
          )

          await this.audit(transaction, input, {
            action: COMMERCE_DISPUTE_AUDIT_ACTIONS.opened,
            targetType: "commerce_dispute",
            targetId: opened.id,
            afterSummary: {
              status: opened.status,
              activityId: opened.activityId,
              activityRef: opened.activityRef,
              caseId: opened.caseId,
              escrowId: opened.escrowId,
              deliveryId: opened.deliveryId,
              currency: opened.currency,
              disputedAmount: opened.disputedAmount,
              openedByAccountId: opened.openedByAccountId,
              respondentAccountId: opened.respondentAccountId,
              buyerAccountId: opened.buyerAccountId,
              sellerAccountId: opened.sellerAccountId,
              riderAccountId: opened.riderAccountId,
            },
            reason,
          })

          await appendOutbox(transaction.client, {
            eventType: "dispute.opened",
            aggregateType: "commerce_dispute",
            aggregateId: opened.id,
            payload: {
              disputeId: opened.id,
              reference: opened.reference,
              caseId: opened.caseId,
              activityId: opened.activityId,
              activityRef: opened.activityRef,
              status: opened.status,
              outcome: null,
              currency: opened.currency,
              disputedAmount: opened.disputedAmount,
              escrowId: opened.escrowId,
              deliveryId: opened.deliveryId,
              openedByAccountId: opened.openedByAccountId,
              respondentAccountId: opened.respondentAccountId,
              buyerAccountId: opened.buyerAccountId,
              sellerAccountId: opened.sellerAccountId,
              riderAccountId: opened.riderAccountId,
            },
          })

          return toPublicDispute(opened)
        },
      )
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw error instanceof Error ? error : new Error("The dispute could not be opened.")
    }
  }

  /** Party-only list for one order/errand; non-parties receive not-found. */
  async listPartyDisputes(
    input: PartyCommerceDisputeListInput,
  ): Promise<readonly CommerceDispute[]> {
    const activityRef = input.activityRef.trim()
    if (!UUID_PATTERN.test(activityRef)) {
      throw new ApiError("NOT_FOUND", "The order or errand was not found.", 404)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const rows = await this.adminDisputes.listPartyCommerceDisputesInTransaction(transaction, {
          actorUserId: input.userId,
          activityId: input.activityId,
          activityRef,
        })
        return rows.map(toPublicDispute)
      },
    )
  }

  /** Party-only read; non-parties receive not-found. */
  async getPartyDispute(input: CommerceDisputeReadInput): Promise<CommerceDispute> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const view = await this.adminDisputes.getPartyCommerceDisputeInTransaction(transaction, {
          actorUserId: input.userId,
          disputeId,
        })
        if (!view) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
        return toPublicDispute(view)
      },
    )
  }

  /** Control-portal read of one commerce/errand dispute. */
  async getControlDispute(input: CommerceDisputeReadInput): Promise<CommerceDispute> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const view = await this.adminDisputes.getCommerceDisputeInTransaction(transaction, {
          actorUserId: input.userId,
          disputeId,
        })
        if (!view) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
        return toPublicDispute(view)
      },
    )
  }

  /** Control-portal filtered list of commerce/errand disputes. */
  async listControlDisputes(
    input: ControlCommerceDisputeListInput,
  ): Promise<readonly CommerceDispute[]> {
    if (input.activityRef !== undefined && !UUID_PATTERN.test(input.activityRef.trim())) {
      throw new ApiError("VALIDATION_FAILED", "The activity reference is not valid.", 400)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const rows = await this.adminDisputes.listCommerceDisputesInTransaction(transaction, {
          actorUserId: input.userId,
          activityId: input.activityId,
          activityRef: input.activityRef?.trim(),
          status: input.status,
          limit: input.limit,
        })
        return rows.map(toPublicDispute)
      },
    )
  }

  /** Control procedural status change; no resolved status exists. */
  async changeStatus(input: ChangeCommerceDisputeStatusInput): Promise<CommerceDispute> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    const reason = normaliseReason(input.reason, "A status reason", 1000)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const result = await this.adminDisputes.setCommerceDisputeStatusInTransaction(transaction, {
          actorUserId: input.userId,
          disputeId,
          status: input.status,
          reason,
        })
        if (!result.changed) return toPublicDispute(result.dispute)
        await this.audit(transaction, input, {
          action: COMMERCE_DISPUTE_AUDIT_ACTIONS.statusChanged,
          targetType: "commerce_dispute",
          targetId: result.dispute.id,
          beforeSummary: { status: result.previousStatus },
          afterSummary: {
            status: result.dispute.status,
            activityId: result.dispute.activityId,
            activityRef: result.dispute.activityRef,
            caseId: result.dispute.caseId,
          },
          reason,
          capability: "admin.dispute.resolve",
        })
        await appendOutbox(transaction.client, {
          eventType: "dispute.updated",
          aggregateType: "commerce_dispute",
          aggregateId: result.dispute.id,
          payload: {
            disputeId: result.dispute.id,
            activityId: result.dispute.activityId,
            activityRef: result.dispute.activityRef,
            status: result.dispute.status,
            outcome: result.dispute.outcome,
            openedByAccountId: result.dispute.openedByAccountId,
            respondentAccountId: result.dispute.respondentAccountId,
            caseId: result.dispute.caseId,
          },
        })
        return toPublicDispute(result.dispute)
      },
    )
  }

  /** Party-only private evidence upload metadata and signed PUT URL. */
  async beginEvidenceUpload(
    input: CommerceDisputeEvidenceUploadInput,
  ): Promise<CommerceDisputeEvidenceUpload> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    const file = validateEvidenceFile(input)
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const dispute = await this.adminDisputes.getPartyCommerceDisputeInTransaction(transaction, {
          actorUserId: input.userId,
          disputeId,
        })
        if (!dispute) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
        if (dispute.outcome !== null || dispute.resolvedAt !== null) {
          throw new ApiError("CONFLICT", "The dispute is already resolved.", 409)
        }

        const objectKey = `commerce/disputes/${disputeId}/${input.accountId}/${randomUUID()}`
        const linked = await this.adminDisputes.addPartyCommerceDisputeEvidenceInTransaction(
          transaction,
          {
            actorUserId: input.userId,
            disputeId,
            storageKey: objectKey,
            fileName: `dispute-evidence-${randomUUID()}`,
            mimeType: file.contentType,
            sizeBytes: file.sizeBytes,
            sha256: file.sha256,
          },
        )
        const upload = this.storage.presignUpload({
          key: objectKey,
          contentType: file.contentType,
          expiresIn: COMMERCE_DISPUTE_EVIDENCE_UPLOAD_TTL_SECONDS,
        })

        await this.audit(transaction, input, {
          action: COMMERCE_DISPUTE_AUDIT_ACTIONS.evidenceUploadGranted,
          targetType: "commerce_dispute_evidence",
          targetId: linked.id,
          afterSummary: {
            disputeId,
            activityId: dispute.activityId,
            activityRef: dispute.activityRef,
            contentType: file.contentType,
            sizeBytes: file.sizeBytes,
            scanState: "PENDING",
          },
        })
        await appendOutbox(transaction.client, {
          eventType: "dispute.updated",
          aggregateType: "commerce_dispute",
          aggregateId: disputeId,
          payload: {
            disputeId,
            activityId: dispute.activityId,
            activityRef: dispute.activityRef,
            status: dispute.status,
            outcome: dispute.outcome,
            evidenceAdded: true,
            evidenceId: linked.id,
            scanState: "PENDING",
            openedByAccountId: dispute.openedByAccountId,
            respondentAccountId: dispute.respondentAccountId,
            caseId: dispute.caseId,
          },
        })

        return commerceDisputeEvidenceUploadSchema.parse({
          evidenceId: linked.id,
          uploadUrl: upload.url,
          headers: upload.headers,
          expiresAt: upload.expiresAt,
          scanState: "PENDING",
        })
      },
    )
  }

  /** Party-only metadata list; never returns object keys or URLs. */
  async listEvidence(
    input: CommerceDisputeReadInput,
  ): Promise<readonly CommerceDisputeEvidenceMetadata[]> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const dispute = await this.adminDisputes.getPartyCommerceDisputeInTransaction(transaction, {
          actorUserId: input.userId,
          disputeId,
        })
        if (!dispute) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
        const rows = await this.adminDisputes.listPartyCommerceDisputeEvidenceInTransaction(
          transaction,
          { disputeId },
        )
        return rows.map((row) => commerceDisputeEvidenceMetadataSchema.parse(row))
      },
    )
  }

  /** Party-only signed, audited read of clean private dispute evidence. */
  async signedEvidenceRead(
    input: CommerceDisputeEvidenceReadInput,
  ): Promise<CommerceDisputeEvidenceRead> {
    const disputeId = input.disputeId.trim()
    const evidenceId = input.evidenceId.trim()
    if (!UUID_PATTERN.test(disputeId) || !UUID_PATTERN.test(evidenceId)) {
      throw new ApiError("NOT_FOUND", "That evidence reference was not found.", 404)
    }
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
    }
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const dispute = await this.adminDisputes.getPartyCommerceDisputeInTransaction(transaction, {
          actorUserId: input.userId,
          disputeId,
        })
        if (!dispute) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
        const row = await this.adminDisputes.readPartyCommerceDisputeEvidenceInTransaction(
          transaction,
          { disputeId, evidenceId },
        )
        if (!row) throw new ApiError("NOT_FOUND", "That evidence reference was not found.", 404)
        if (row.scanState !== "CLEAN") {
          throw new ApiError("CONFLICT", "Evidence is not available until its scan is clean.", 409)
        }
        const download = this.storage.presignDownload({
          key: row.objectKey,
          expiresIn: COMMERCE_DISPUTE_EVIDENCE_READ_TTL_SECONDS,
        })
        await this.audit(transaction, input, {
          action: COMMERCE_DISPUTE_AUDIT_ACTIONS.evidenceReadGranted,
          targetType: "commerce_dispute_evidence",
          targetId: evidenceId,
          afterSummary: {
            disputeId,
            activityId: dispute.activityId,
            activityRef: dispute.activityRef,
            scanState: "CLEAN",
          },
        })
        return commerceDisputeEvidenceReadSchema.parse({
          url: download.url,
          expiresAt: download.expiresAt,
        })
      },
    )
  }

  /** Control request for a dual-control commerce/errand outcome. */
  async requestOutcome(
    input: RequestCommerceDisputeOutcomeInput,
  ): Promise<CommerceDisputeOutcomeRequestView> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    const reason = normaliseReason(input.reason, "An outcome reason", 1000)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const view = await this.adminDisputes.getCommerceDisputeInTransaction(transaction, {
          actorUserId: input.userId,
          disputeId,
        })
        if (!view) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
        if (view.outcome !== null || view.resolvedAt !== null) {
          throw new ApiError("CONFLICT", "The dispute is already resolved.", 409)
        }
        let split
        try {
          split = normaliseCommerceDisputeOutcome({
            activityId: view.activityId,
            outcome: input.outcome,
            disputedAmount: view.disputedAmount,
            buyerRefund: input.buyerRefund,
            sellerPayout: input.sellerPayout,
            riderPayout: input.riderPayout,
            platformFee: input.platformFee,
          })
        } catch (error) {
          if (error instanceof CommerceDisputeValidationError) {
            throw new ApiError("VALIDATION_FAILED", error.message, 400)
          }
          throw error
        }

        const request = await this.adminDisputes.requestCommerceDisputeOutcomeInTransaction(
          transaction,
          {
            actorUserId: input.userId,
            disputeId,
            outcome: split.outcome,
            buyerRefund: input.outcome === "PARTIAL_REFUND" ? split.buyerRefund : null,
            sellerPayout: input.outcome === "PARTIAL_REFUND" ? split.sellerPayout : null,
            riderPayout: input.outcome === "PARTIAL_REFUND" ? split.riderPayout : null,
            platformFee: input.outcome === "PARTIAL_REFUND" ? split.platformFee : null,
            reason,
          },
        )

        await this.audit(transaction, input, {
          action: COMMERCE_DISPUTE_AUDIT_ACTIONS.outcomeRequested,
          targetType: "commerce_dispute",
          targetId: view.id,
          beforeSummary: { status: view.status, outcome: null },
          afterSummary: {
            requestId: request.id,
            reference: request.reference,
            status: request.status,
            outcome: split.outcome,
            releaseAmount: split.releaseAmount,
            refundAmount: split.refundAmount,
            buyerRefund: split.buyerRefund,
            sellerPayout: split.sellerPayout,
            riderPayout: split.riderPayout,
            platformFee: split.platformFee,
            activityId: view.activityId,
            activityRef: view.activityRef,
            caseId: view.caseId,
          },
          reason,
          capability: "admin.dispute.resolve",
        })
        await appendOutbox(transaction.client, {
          eventType: "dispute.updated",
          aggregateType: "commerce_dispute",
          aggregateId: view.id,
          payload: {
            disputeId: view.id,
            activityId: view.activityId,
            activityRef: view.activityRef,
            status: view.status,
            outcome: null,
            outcomeRequested: true,
            requestId: request.id,
            requestedOutcome: split.outcome,
            releaseAmount: split.releaseAmount,
            refundAmount: split.refundAmount,
            openedByAccountId: view.openedByAccountId,
            respondentAccountId: view.respondentAccountId,
            caseId: view.caseId,
          },
        })

        return commerceDisputeOutcomeRequestViewSchema.parse({
          id: request.id,
          reference: request.reference,
          actionType: request.actionType,
          targetType: request.targetType,
          targetId: request.targetId,
          status: request.status,
          reason: request.reason,
          requesterUserId: request.requesterUserId,
          requesterName: request.requesterName,
          requesterEmail: request.requesterEmail,
          createdAt: request.createdAt,
          decidedAt: request.decidedAt,
        })
      },
    )
  }

  /** Second-operator decision; approval executes the atomic outcome. */
  async decideOutcome(
    input: DecideCommerceDisputeOutcomeInput,
  ): Promise<CommerceDisputeOutcomeDecisionView> {
    const disputeId = input.disputeId.trim()
    const requestId = input.requestId.trim()
    if (!UUID_PATTERN.test(disputeId) || !UUID_PATTERN.test(requestId)) {
      throw new ApiError("NOT_FOUND", "The dispute outcome request was not found.", 404)
    }
    const reason = normaliseReason(input.reason, "A decision reason", 1000)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const decision = await this.adminDisputes.decideCommerceDisputeOutcomeInTransaction(
          transaction,
          {
            actorUserId: input.userId,
            requestId,
            decision: input.decision,
            reason,
          },
        )
        if (decision.dispute.id !== disputeId) {
          throw new ApiError("NOT_FOUND", "The dispute outcome request was not found.", 404)
        }

        if (!decision.approved) {
          await this.audit(transaction, input, {
            action: COMMERCE_DISPUTE_AUDIT_ACTIONS.outcomeRejected,
            targetType: "commerce_dispute",
            targetId: decision.dispute.id,
            beforeSummary: { status: decision.dispute.status, outcome: null },
            afterSummary: {
              requestId: decision.request.id,
              reference: decision.request.reference,
              decision: "reject",
              requestedOutcome: decision.requestedOutcome,
              activityId: decision.dispute.activityId,
              activityRef: decision.dispute.activityRef,
              caseId: decision.dispute.caseId,
            },
            reason,
            capability: "admin.case.approve",
          })
          await appendOutbox(transaction.client, {
            eventType: "dispute.updated",
            aggregateType: "commerce_dispute",
            aggregateId: decision.dispute.id,
            payload: {
              disputeId: decision.dispute.id,
              activityId: decision.dispute.activityId,
              activityRef: decision.dispute.activityRef,
              status: decision.dispute.status,
              outcome: null,
              outcomeRequested: false,
              requestId: decision.request.id,
              decision: "reject",
              openedByAccountId: decision.dispute.openedByAccountId,
              respondentAccountId: decision.dispute.respondentAccountId,
              buyerAccountId: decision.buyerAccountId,
              sellerAccountId: decision.sellerAccountId,
              riderAccountId: decision.riderAccountId,
              caseId: decision.dispute.caseId,
            },
          })
          return commerceDisputeOutcomeDecisionViewSchema.parse({
            requestId: decision.request.id,
            requestReference: decision.request.reference,
            requestStatus: "rejected",
            decision: "reject",
            dispute: toPublicDispute(decision.dispute),
          })
        }

        return this.executeApprovedOutcome(transaction, input, decision, reason)
      },
    )
  }

  private async executeApprovedOutcome(
    transaction: TransactionContext,
    input: DecideCommerceDisputeOutcomeInput,
    decision: CommerceDisputeOutcomeDecision,
    reason: string,
  ): Promise<CommerceDisputeOutcomeDecisionView> {
    const dispute = decision.dispute
    if (
      decision.outcome === null ||
      decision.outcome !== decision.requestedOutcome ||
      dispute.outcome !== decision.outcome ||
      dispute.resolvedAt === null
    ) {
      throw new ApiError("INTERNAL_ERROR", "The approved dispute outcome is incomplete.", 500)
    }
    if (!decision.buyerAccountId) {
      throw new ApiError("INTERNAL_ERROR", "The dispute buyer account is missing.", 500)
    }
    const outcome = decision.outcome
    const resolution = outcomeActivityStatus(outcome)

    // Finance and owning-activity RLS are satisfied by the buyer/requester
    // party; the approving control user remains the audit actor.
    await transaction.setIdentity({
      accountId: decision.buyerAccountId,
      userId: input.userId,
    })
    const clock = await transaction.query<{ at: string | Date }>("select now() as at")
    const atRaw = clock.rows[0]?.at
    if (!atRaw) {
      throw new ApiError("INTERNAL_ERROR", "The outcome clock could not be resolved.", 500)
    }
    const at = atRaw instanceof Date ? atRaw.toISOString() : atRaw
    const actor = splitActorFor(input, decision.buyerAccountId)

    let financeSummary: Record<string, unknown> = {}
    if (outcome === "FULL_RELEASE") {
      const feeConfigurations = await loadDeliveryFeeConfigurations(transaction)
      const commissionConfigurations =
        dispute.activityId === "market.buy"
          ? await loadSellerCommissionConfigurations(transaction)
          : []
      const settlement = await this.splitSettlement.releaseApprovedFullOutcomeInTransaction(
        transaction,
        {
          activityId: dispute.activityId,
          activityRef: dispute.activityRef,
          riderAccountId: decision.riderAccountId,
          feeConfigurations,
          commissionConfigurations,
          approvalRequestId: decision.request.id,
          approvalReference: decision.request.reference,
          at,
          actor,
        },
      )
      financeSummary = {
        settlementId: settlement.id,
        settlementStatus: settlement.status,
        releaseEntryId: settlement.releaseEntryId,
        releaseTrigger: settlement.releaseTrigger,
        sellerPayout: settlement.sellerPayout,
        riderPayout: settlement.riderPayout,
        platformFee: settlement.platformFee,
        currency: settlement.currency,
      }
    } else {
      const refund = await this.cancellationRefund.executeApprovedOutcomeInTransaction(
        transaction,
        {
          actor,
          settlementId: decision.settlementId,
          buyerAccountId: decision.buyerAccountId,
          riderAccountId: decision.riderAccountId,
          outcome,
          buyerRefund: outcome === "FULL_REFUND" ? decision.refundAmount : decision.buyerRefund,
          sellerPayout: outcome === "FULL_REFUND" ? "0.0000" : decision.sellerPayout,
          riderPayout: outcome === "FULL_REFUND" ? "0.0000" : decision.riderPayout,
          platformFee: outcome === "FULL_REFUND" ? "0.0000" : decision.platformFee,
          sellerReversal: "0.0000",
          riderReversal: "0.0000",
          platformReversal: "0.0000",
          approvalRequestId: decision.request.id,
          approvalReference: decision.request.reference,
          reason,
        },
      )
      financeSummary = {
        settlementId: decision.settlementId,
        settlementStatus: refund.settlementStatus,
        refundId: refund.refund.id,
        refundEntryId: refund.refund.refundEntryId,
        releaseEntryId: refund.refund.releaseEntryId,
        outcome: refund.refund.outcome,
        buyerRefund: refund.refund.buyerRefund,
        sellerPayout: refund.refund.sellerPayout,
        riderPayout: refund.refund.riderPayout,
        platformFee: refund.refund.platformFee,
      }
    }

    await transaction.setIdentity({
      accountId: decision.buyerAccountId,
      userId: input.userId,
    })
    if (dispute.activityId === "market.buy") {
      await this.marketOrders.resolveOrderDisputeInTransaction(transaction, {
        orderId: dispute.activityRef,
        resolution,
        outcome,
        actorAccountId: input.accountId,
        actorUserId: input.userId,
      })
    } else {
      await this.errands.resolveErrandDisputeInTransaction(transaction, {
        errandId: dispute.activityRef,
        requesterAccountId: decision.buyerAccountId,
        resolution,
        outcome,
        actorAccountId: input.accountId,
        actorUserId: input.userId,
      })
    }

    await this.audit(transaction, input, {
      action: COMMERCE_DISPUTE_AUDIT_ACTIONS.resolved,
      targetType: "commerce_dispute",
      targetId: dispute.id,
      beforeSummary: { status: dispute.status, outcome: null },
      afterSummary: {
        outcome,
        releaseAmount: decision.releaseAmount,
        refundAmount: decision.refundAmount,
        resolvedAt: dispute.resolvedAt,
        activityId: dispute.activityId,
        activityRef: dispute.activityRef,
        activityStatus: resolution,
        caseId: dispute.caseId,
        requestId: decision.request.id,
        reference: decision.request.reference,
        ...financeSummary,
      },
      reason,
      capability: "admin.case.approve",
    })
    await appendOutbox(transaction.client, {
      eventType: "dispute.updated",
      aggregateType: "commerce_dispute",
      aggregateId: dispute.id,
      payload: {
        disputeId: dispute.id,
        activityId: dispute.activityId,
        activityRef: dispute.activityRef,
        status: dispute.status,
        outcome,
        releaseAmount: decision.releaseAmount,
        refundAmount: decision.refundAmount,
        resolvedAt: dispute.resolvedAt,
        activityStatus: resolution,
        requestId: decision.request.id,
        decision: "approve",
        openedByAccountId: dispute.openedByAccountId,
        respondentAccountId: dispute.respondentAccountId,
        buyerAccountId: decision.buyerAccountId,
        sellerAccountId: decision.sellerAccountId,
        riderAccountId: decision.riderAccountId,
        caseId: dispute.caseId,
        ...financeSummary,
      },
    })

    return commerceDisputeOutcomeDecisionViewSchema.parse({
      requestId: decision.request.id,
      requestReference: decision.request.reference,
      requestStatus: "approved",
      decision: "approve",
      dispute: toPublicDispute(dispute),
    })
  }

  private async audit(
    transaction: TransactionContext,
    input: CommerceDisputeActor,
    entry: {
      readonly action: string
      readonly targetType: string
      readonly targetId: string
      readonly beforeSummary?: Record<string, unknown> | undefined
      readonly afterSummary: Record<string, unknown>
      readonly reason?: string | undefined
      readonly capability?: string | undefined
    },
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      ...(entry.beforeSummary ? { beforeSummary: entry.beforeSummary } : {}),
      afterSummary: entry.afterSummary,
      ...(entry.reason ? { reason: entry.reason } : {}),
      ...(entry.capability ? { capability: entry.capability } : {}),
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
    })
  }
}
