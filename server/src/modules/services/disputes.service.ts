import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import {
  serviceDisputeOutcomeSchema,
  SERVICES_LAUNCH_CURRENCY,
  type DisputeStatus,
  type EngagementStatus,
  type EvidenceScanState,
  type MilestoneStatus,
  type ServiceDispute,
  type ServiceDisputeOutcome,
  type ServiceEvidenceMetadata,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import {
  DisputeService,
  loadAdminAuthority,
  platformPermissions,
  type ServicesDisputeOutcomeDecision,
  type ServicesDisputeOutcomeRequestView,
  type ServicesDisputeView,
} from "../admin"
import { EscrowService, LedgerService, type LedgerPostingContext } from "../finance"
import { appendAudit, appendOutbox } from "../platform"
import type { ServicesActor } from "./actor"
import { assertServicesCurrency } from "./currency"
import {
  isDisputableMilestoneStatus,
  normaliseServiceDisputeOutcome,
  outcomeEscrowState,
  outcomeMilestoneStatus,
  ServiceDisputeValidationError,
} from "./domain/disputes"
import { mapServicesError } from "./errors"
import {
  SERVICE_EVIDENCE_READ_TTL_SECONDS,
  SERVICE_EVIDENCE_UPLOAD_TTL_SECONDS,
  validateServiceEvidenceFile,
  type ServiceEvidenceReadView,
  type ServiceEvidenceUploadView,
} from "./evidence.service"
import { ServicesFeesService } from "./fees.service"
import { buildFeeReleasePostings } from "./domain/fees"

export interface OpenServicesDisputeInput extends ServicesActor {
  readonly engagementId: string
  readonly milestoneId?: string | undefined
  readonly reason: string
}

export interface ServiceDisputeReadInput extends ServicesActor {
  readonly disputeId: string
}

export interface EngagementDisputesInput extends ServicesActor {
  readonly engagementId: string
}

export interface DisputeEvidenceUploadInput extends ServicesActor {
  readonly disputeId: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

export interface DisputeEvidenceListInput extends ServicesActor {
  readonly disputeId: string
}

export interface DisputeEvidenceReadInput extends ServicesActor {
  readonly disputeId: string
  readonly evidenceId: string
}

export interface ChangeDisputeStatusInput extends ServicesActor {
  readonly disputeId: string
  readonly status: DisputeStatus
  readonly reason: string
}

export interface RequestDisputeOutcomeInput extends ServicesActor {
  readonly disputeId: string
  readonly outcome: ServiceDisputeOutcome
  readonly releaseAmount?: string | undefined
  readonly refundAmount?: string | undefined
  readonly reason: string
}

export interface DecideDisputeOutcomeInput extends ServicesActor {
  readonly disputeId: string
  readonly requestId: string
  readonly decision: "approve" | "reject"
  readonly reason: string
}

export interface ServiceDisputeOutcomeDecisionView {
  readonly requestId: string
  readonly requestReference: string
  readonly requestStatus: "approved" | "rejected"
  readonly decision: "approve" | "reject"
  readonly dispute: ServiceDispute
}

export const DISPUTE_AUDIT_ACTIONS = {
  opened: "services.dispute_opened",
  statusChanged: "services.dispute_status_changed",
  outcomeRequested: "services.dispute_outcome_requested",
  resolved: "services.dispute_resolved",
  outcomeRejected: "services.dispute_outcome_rejected",
  evidenceUploadGranted: "services.dispute_evidence_upload_granted",
  evidenceReadGranted: "services.dispute_evidence_read_granted",
} as const

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TERMINAL_MILESTONE_STATUSES = new Set([
  "RELEASED",
  "REFUNDED",
  "CANCELLED",
  "PARTIALLY_RELEASED",
])

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
  status: EngagementStatus
  currency: string
}

interface MilestoneRow {
  id: string
  engagement_id: string
  sequence: number
  title: string
  amount: string
  currency: string
  status: MilestoneStatus
  released_at: string | Date | null
  fee_configuration_id: string | null
  fee_rate_bps: number | null
  fee_pinned_at: string | Date | null
}

interface DisputeEvidenceRow {
  evidence_id: string
  content_type: string
  size_bytes: string | number
  sha256: string
  scan_state: string
}

interface DisputeEvidenceReadRow {
  owner_account_id: string
  object_key: string
  content_type: string
  scan_state: EvidenceScanState
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function parseUnits(value: string): bigint {
  const trimmed = value.trim()
  if (!/^(0|[1-9]\d{0,19})(\.\d{1,4})?$/.test(trimmed)) {
    throw new Error(`Unreadable money amount: ${value}`)
  }
  const [whole = "0", fraction = ""] = trimmed.split(".")
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0"))
}

function toServiceDispute(view: ServicesDisputeView): ServiceDispute {
  if (view.currency !== SERVICES_LAUNCH_CURRENCY) {
    throw new ApiError("INTERNAL_ERROR", "A services dispute carries an unsupported currency.", 500)
  }
  let outcome: ServiceDisputeOutcome | null = null
  if (view.outcome !== null) {
    const parsed = serviceDisputeOutcomeSchema.safeParse(view.outcome)
    if (!parsed.success) {
      throw new ApiError("INTERNAL_ERROR", "A services dispute carries an unknown outcome.", 500)
    }
    outcome = parsed.data
  }
  return {
    id: view.id,
    engagementId: view.engagementId,
    milestoneId: view.milestoneId,
    escrowId: view.escrowId,
    openedByAccountId: view.openedByAccountId,
    respondentAccountId: view.respondentAccountId,
    status: view.status,
    outcome,
    releaseAmount: view.releaseAmount,
    refundAmount: view.refundAmount,
    currency: SERVICES_LAUNCH_CURRENCY,
    disputedAmount: view.disputedAmount,
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    resolvedAt: view.resolvedAt,
  }
}

@Injectable()
export class ServicesDisputesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(DisputeService) private readonly adminDisputes: DisputeService,
    @Inject(LedgerService) private readonly ledger: LedgerService,
    @Inject(EscrowService) private readonly escrow: EscrowService,
    @Inject(ServicesFeesService) private readonly fees: ServicesFeesService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /** Party-only open of a dispute while the milestone escrow is held. */
  async openDispute(input: OpenServicesDisputeInput): Promise<ServiceDispute> {
    const engagementId = input.engagementId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    const requestedMilestoneId = input.milestoneId?.trim()
    if (requestedMilestoneId !== undefined && !UUID_PATTERN.test(requestedMilestoneId)) {
      throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
    }
    const reason = input.reason.trim()
    if (reason.length < 5 || reason.length > 2000) {
      throw new ApiError("VALIDATION_FAILED", "A dispute reason must be 5 to 2000 characters.", 400)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const participant = await transaction.query<{ id: string }>(
            `select id
               from services.engagements
              where id = $1
                and (client_account_id = $2 or professional_account_id = $2)`,
            [engagementId, input.accountId],
          )
          if (!participant.rows[0]) {
            throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
          }

          let milestoneId = requestedMilestoneId
          if (milestoneId === undefined) {
            const milestones = await transaction.query<{ id: string }>(
              `select id from services.milestones
                where engagement_id = $1
                order by sequence asc, id asc`,
              [engagementId],
            )
            if (milestones.rows.length === 0) {
              throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
            }
            if (milestones.rows.length > 1) {
              throw new ApiError(
                "VALIDATION_FAILED",
                "Choose a milestone to dispute on this engagement.",
                400,
              )
            }
            milestoneId = milestones.rows[0]!.id
          }

          await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
            `services-release:${milestoneId}`,
          ])

          const engagementResult = await transaction.query<EngagementRow>(
            `select id, client_account_id, professional_account_id, status, currency
               from services.engagements
              where id = $1
              for update`,
            [engagementId],
          )
          const engagement = engagementResult.rows[0]
          if (
            !engagement ||
            (engagement.client_account_id !== input.accountId &&
              engagement.professional_account_id !== input.accountId)
          ) {
            throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
          }
          assertServicesCurrency(engagement.currency)
          if (engagement.status !== "ACTIVE") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only an active engagement can be disputed.",
              409,
            )
          }

          const milestoneResult = await transaction.query<MilestoneRow>(
            `select id, engagement_id, sequence, title, amount, currency, status, released_at,
                    fee_configuration_id, fee_rate_bps, fee_pinned_at
               from services.milestones
              where id = $1 and engagement_id = $2
              for update`,
            [milestoneId, engagementId],
          )
          const milestone = milestoneResult.rows[0]
          if (!milestone) {
            throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
          }
          if (milestone.currency !== engagement.currency) {
            throw new ApiError(
              "VALIDATION_FAILED",
              "The milestone currency differs from the engagement currency.",
              400,
            )
          }
          if (!isDisputableMilestoneStatus(milestone.status)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "This milestone cannot be disputed in its current state.",
              409,
            )
          }

          const summaries = await this.escrow.activitySummariesInTransaction(
            transaction,
            "services.hire",
            [milestone.id],
          )
          const summary = summaries[0]
          if (
            !summary ||
            summary.state !== "held" ||
            summary.currency !== milestone.currency ||
            parseUnits(summary.held) !== parseUnits(milestone.amount)
          ) {
            throw new ApiError(
              "RELEASE_NOT_PERMITTED",
              "A dispute can only be opened while the full milestone escrow is held.",
              409,
            )
          }

          const opened = await this.adminDisputes.openPartyServicesDisputeInTransaction(
            transaction,
            {
              actorUserId: input.userId,
              engagementId,
              milestoneId: milestone.id,
              reason,
            },
          )

          const updatedMilestone = await transaction.query<MilestoneRow>(
            `update services.milestones
                set status = 'DISPUTED'
              where id = $1 and engagement_id = $2
              returning id, engagement_id, sequence, title, amount, currency, status, released_at,
                        fee_configuration_id, fee_rate_bps, fee_pinned_at`,
            [milestone.id, engagementId],
          )
          if (!updatedMilestone.rows[0]) {
            throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
          }

          await this.escrow.applyDisputeTransitionInTransaction(
            transaction,
            {
              escrowId: summary.escrowId,
              activityId: "services.hire",
              activityRef: milestone.id,
              toState: "disputed",
              reason: "dispute_opened",
            },
            this.ledgerContext(input),
          )

          await this.audit(transaction, input, {
            action: DISPUTE_AUDIT_ACTIONS.opened,
            targetType: "service_dispute",
            targetId: opened.id,
            afterSummary: {
              status: opened.status,
              engagementId: opened.engagementId,
              milestoneId: opened.milestoneId,
              escrowId: opened.escrowId,
              currency: opened.currency,
              disputedAmount: opened.disputedAmount,
              openedByAccountId: opened.openedByAccountId,
              respondentAccountId: opened.respondentAccountId,
              caseId: opened.caseId,
            },
            reason,
          })

          await appendOutbox(transaction.client, {
            eventType: "dispute.opened",
            aggregateType: "service_dispute",
            aggregateId: opened.id,
            payload: {
              disputeId: opened.id,
              engagementId: opened.engagementId,
              milestoneId: opened.milestoneId,
              escrowId: opened.escrowId,
              openedByAccountId: opened.openedByAccountId,
              respondentAccountId: opened.respondentAccountId,
              status: opened.status,
              currency: opened.currency,
              disputedAmount: opened.disputedAmount,
            },
          })

          return toServiceDispute(opened)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Party-only dispute read; non-parties receive not-found. */
  async getDispute(input: ServiceDisputeReadInput): Promise<ServiceDispute> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const view = await this.adminDisputes.getPartyServicesDisputeInTransaction(transaction, {
            actorUserId: input.userId,
            disputeId,
          })
          if (!view) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
          return toServiceDispute(view)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Party-only list of disputes for one engagement. */
  async listEngagementDisputes(input: EngagementDisputesInput): Promise<readonly ServiceDispute[]> {
    const engagementId = input.engagementId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await transaction.query<{ id: string }>(
            `select id
               from services.engagements
              where id = $1
                and (client_account_id = $2 or professional_account_id = $2)`,
            [engagementId, input.accountId],
          )
          if (!engagement.rows[0]) {
            throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
          }
          const views = await this.adminDisputes.listPartyServicesDisputesInTransaction(
            transaction,
            { actorUserId: input.userId, engagementId },
          )
          return views.map(toServiceDispute)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Control-portal read of one services dispute. */
  async getControlDispute(input: ServiceDisputeReadInput): Promise<ServiceDispute> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const authority = await loadAdminAuthority(transaction.client, input.userId)
          const permissions = platformPermissions(authority)
          if (
            !permissions.includes("admin.case.read") &&
            !permissions.includes("admin.dispute.resolve")
          ) {
            throw new ApiError("FORBIDDEN", "You do not have permission to read disputes.", 403)
          }
          const view = await this.adminDisputes.getServicesDisputeInTransaction(transaction, {
            actorUserId: input.userId,
            disputeId,
          })
          if (!view) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
          return toServiceDispute(view)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Party-only private evidence upload metadata and signed PUT URL. */
  async beginEvidenceUpload(input: DisputeEvidenceUploadInput): Promise<ServiceEvidenceUploadView> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    const file = validateServiceEvidenceFile(input)
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const dispute = await this.adminDisputes.getPartyServicesDisputeInTransaction(
            transaction,
            { actorUserId: input.userId, disputeId },
          )
          if (!dispute) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
          if (dispute.resolvedAt !== null || dispute.outcome !== null) {
            throw new ApiError("CONFLICT", "The dispute is already resolved.", 409)
          }

          const objectKey = `services/disputes/${disputeId}/${input.accountId}/${randomUUID()}`
          const inserted = await transaction.query<{ id: string }>(
            `insert into services.evidence_references
               (owner_account_id, bucket, object_key, content_type, size_bytes, sha256)
             values ($1, 'private-documents', $2, $3, $4, $5)
             returning id`,
            [input.accountId, objectKey, file.contentType, file.sizeBytes, file.sha256],
          )
          const evidenceId = inserted.rows[0]?.id
          if (!evidenceId) {
            throw new ApiError(
              "INTERNAL_ERROR",
              "The evidence reference could not be created.",
              500,
            )
          }

          await transaction.query(
            `insert into services.dispute_evidence
               (dispute_id, engagement_id, evidence_id, added_by_account_id)
             values ($1, $2, $3, $4)`,
            [disputeId, dispute.engagementId, evidenceId, input.accountId],
          )

          await this.adminDisputes.addPartyDisputeEvidenceInTransaction(transaction, {
            actorUserId: input.userId,
            disputeId,
            storageKey: objectKey,
            fileName: `dispute-evidence-${evidenceId}`,
            mimeType: file.contentType,
            sizeBytes: file.sizeBytes,
            sha256: file.sha256,
          })

          const upload = this.storage.presignUpload({
            key: objectKey,
            contentType: file.contentType,
            expiresIn: SERVICE_EVIDENCE_UPLOAD_TTL_SECONDS,
          })

          await this.audit(transaction, input, {
            action: DISPUTE_AUDIT_ACTIONS.evidenceUploadGranted,
            targetType: "service_dispute_evidence",
            targetId: evidenceId,
            afterSummary: {
              disputeId,
              engagementId: dispute.engagementId,
              contentType: file.contentType,
              sizeBytes: file.sizeBytes,
              scanState: "PENDING",
            },
          })

          return {
            evidenceId,
            uploadUrl: upload.url,
            headers: upload.headers,
            expiresAt: upload.expiresAt,
            scanState: "PENDING" as const,
          }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Party-only metadata list for dispute evidence; no object keys or URLs. */
  async listEvidence(input: DisputeEvidenceListInput): Promise<readonly ServiceEvidenceMetadata[]> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const dispute = await this.adminDisputes.getPartyServicesDisputeInTransaction(
            transaction,
            { actorUserId: input.userId, disputeId },
          )
          if (!dispute) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
          const result = await transaction.query<DisputeEvidenceRow>(
            `select evidence_id, content_type, size_bytes, sha256, scan_state
               from services.dispute_evidence_metadata($1)`,
            [disputeId],
          )
          return result.rows.map((row) => ({
            evidenceId: row.evidence_id,
            contentType: row.content_type,
            sizeBytes: Number(row.size_bytes),
            sha256: row.sha256,
            scanState: row.scan_state as EvidenceScanState,
          }))
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Party-only signed, audited read of one clean dispute evidence object. */
  async signedEvidenceRead(input: DisputeEvidenceReadInput): Promise<ServiceEvidenceReadView> {
    const disputeId = input.disputeId.trim()
    const evidenceId = input.evidenceId.trim()
    if (!UUID_PATTERN.test(disputeId) || !UUID_PATTERN.test(evidenceId)) {
      throw new ApiError("NOT_FOUND", "That evidence reference was not found.", 404)
    }
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Evidence storage is not configured.", 503)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const dispute = await this.adminDisputes.getPartyServicesDisputeInTransaction(
            transaction,
            { actorUserId: input.userId, disputeId },
          )
          if (!dispute) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
          const result = await transaction.query<DisputeEvidenceReadRow>(
            `select owner_account_id, object_key, content_type, scan_state
               from services.dispute_evidence_read($1, $2)`,
            [disputeId, evidenceId],
          )
          const row = result.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "That evidence reference was not found.", 404)
          }
          if (row.scan_state !== "CLEAN") {
            throw new ApiError(
              "CONFLICT",
              "Evidence is not available until its scan is clean.",
              409,
            )
          }

          const download = this.storage.presignDownload({
            key: row.object_key,
            expiresIn: SERVICE_EVIDENCE_READ_TTL_SECONDS,
            contentType: row.content_type.trim().toLowerCase(),
            contentDisposition: "attachment",
          })

          await this.audit(transaction, input, {
            action: DISPUTE_AUDIT_ACTIONS.evidenceReadGranted,
            targetType: "service_dispute_evidence",
            targetId: evidenceId,
            afterSummary: {
              disputeId,
              engagementId: dispute.engagementId,
              scanState: row.scan_state,
            },
          })

          return { url: download.url, expiresAt: download.expiresAt }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Control procedural status change; no resolved status exists. */
  async changeStatus(input: ChangeDisputeStatusInput): Promise<ServiceDispute> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    const reason = input.reason.trim()
    if (reason.length < 5) {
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
          const authority = await loadAdminAuthority(transaction.client, input.userId)
          if (!platformPermissions(authority).includes("admin.dispute.resolve")) {
            throw new ApiError(
              "FORBIDDEN",
              "You do not have permission to change dispute status.",
              403,
            )
          }
          const result = await this.adminDisputes.setServicesDisputeStatusInTransaction(
            transaction,
            {
              actorUserId: input.userId,
              disputeId,
              status: input.status,
              reason,
            },
          )
          if (!result.changed) return toServiceDispute(result.dispute)

          await this.audit(transaction, input, {
            action: DISPUTE_AUDIT_ACTIONS.statusChanged,
            targetType: "service_dispute",
            targetId: result.dispute.id,
            beforeSummary: { status: result.previousStatus },
            afterSummary: {
              status: result.dispute.status,
              engagementId: result.dispute.engagementId,
              milestoneId: result.dispute.milestoneId,
              caseId: result.dispute.caseId,
            },
            reason,
            capability: "admin.dispute.resolve",
          })

          await appendOutbox(transaction.client, {
            eventType: "dispute.updated",
            aggregateType: "service_dispute",
            aggregateId: result.dispute.id,
            payload: {
              disputeId: result.dispute.id,
              engagementId: result.dispute.engagementId,
              milestoneId: result.dispute.milestoneId,
              status: result.dispute.status,
              outcome: result.dispute.outcome,
              updatedAt: result.dispute.updatedAt,
              openedByAccountId: result.dispute.openedByAccountId,
              respondentAccountId: result.dispute.respondentAccountId,
            },
          })

          return toServiceDispute(result.dispute)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Control request for a BD-D03 outcome; a second operator must decide. */
  async requestOutcome(
    input: RequestDisputeOutcomeInput,
  ): Promise<ServicesDisputeOutcomeRequestView> {
    const disputeId = input.disputeId.trim()
    if (!UUID_PATTERN.test(disputeId)) {
      throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
    }
    const reason = input.reason.trim()
    if (reason.length < 5) {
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
          const authority = await loadAdminAuthority(transaction.client, input.userId)
          if (!platformPermissions(authority).includes("admin.dispute.resolve")) {
            throw new ApiError(
              "FORBIDDEN",
              "You do not have permission to request a dispute outcome.",
              403,
            )
          }
          const view = await this.adminDisputes.getServicesDisputeInTransaction(transaction, {
            actorUserId: input.userId,
            disputeId,
          })
          if (!view) throw new ApiError("NOT_FOUND", "The dispute was not found.", 404)
          if (view.outcome !== null) {
            throw new ApiError("CONFLICT", "The dispute is already resolved.", 409)
          }
          assertServicesCurrency(view.currency)

          let split
          try {
            split = normaliseServiceDisputeOutcome({
              outcome: input.outcome,
              disputedAmount: view.disputedAmount,
              releaseAmount: input.releaseAmount,
              refundAmount: input.refundAmount,
            })
          } catch (error) {
            if (error instanceof ServiceDisputeValidationError) {
              throw new ApiError("VALIDATION_FAILED", error.message, 400)
            }
            throw error
          }

          const request = await this.adminDisputes.requestServicesDisputeOutcomeInTransaction(
            transaction,
            {
              actorUserId: input.userId,
              disputeId,
              outcome: split.outcome,
              releaseAmount: split.releaseAmount,
              refundAmount: split.refundAmount,
              reason,
            },
          )

          await this.audit(transaction, input, {
            action: DISPUTE_AUDIT_ACTIONS.outcomeRequested,
            targetType: "service_dispute",
            targetId: view.id,
            beforeSummary: { status: view.status, outcome: view.outcome },
            afterSummary: {
              requestId: request.id,
              reference: request.reference,
              outcome: split.outcome,
              releaseAmount: split.releaseAmount,
              refundAmount: split.refundAmount,
              status: request.status,
              engagementId: view.engagementId,
              milestoneId: view.milestoneId,
              caseId: view.caseId,
            },
            reason,
            capability: "admin.dispute.resolve",
          })

          await appendOutbox(transaction.client, {
            eventType: "dispute.updated",
            aggregateType: "service_dispute",
            aggregateId: view.id,
            payload: {
              disputeId: view.id,
              engagementId: view.engagementId,
              milestoneId: view.milestoneId,
              status: view.status,
              outcome: view.outcome,
              outcomeRequested: true,
              requestId: request.id,
              requestedOutcome: split.outcome,
              openedByAccountId: view.openedByAccountId,
              respondentAccountId: view.respondentAccountId,
            },
          })

          return request
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Second-operator decision on an outcome request; approval executes BD-D03. */
  async decideOutcome(
    input: DecideDisputeOutcomeInput,
  ): Promise<ServiceDisputeOutcomeDecisionView> {
    const disputeId = input.disputeId.trim()
    const requestId = input.requestId.trim()
    if (!UUID_PATTERN.test(disputeId) || !UUID_PATTERN.test(requestId)) {
      throw new ApiError("NOT_FOUND", "The dispute outcome request was not found.", 404)
    }
    const reason = input.reason.trim()
    if (reason.length < 5) {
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
          const authority = await loadAdminAuthority(transaction.client, input.userId)
          const permissions = platformPermissions(authority)
          if (
            !permissions.includes("admin.approval.decide") ||
            !permissions.includes("admin.case.approve")
          ) {
            throw new ApiError(
              "FORBIDDEN",
              "You do not have permission to decide this dispute outcome.",
              403,
            )
          }

          const decision = await this.adminDisputes.decideServicesDisputeOutcomeInTransaction(
            transaction,
            {
              actorUserId: input.userId,
              requestId,
              decision: input.decision,
              reason,
              context: input.context,
            },
          )
          if (decision.dispute.id !== disputeId) {
            throw new ApiError("NOT_FOUND", "The dispute outcome request was not found.", 404)
          }

          if (!decision.approved) {
            await this.audit(transaction, input, {
              action: DISPUTE_AUDIT_ACTIONS.outcomeRejected,
              targetType: "service_dispute",
              targetId: decision.dispute.id,
              beforeSummary: { status: decision.dispute.status, outcome: null },
              afterSummary: {
                requestId: decision.request.id,
                reference: decision.request.reference,
                decision: "reject",
                engagementId: decision.dispute.engagementId,
                milestoneId: decision.dispute.milestoneId,
                caseId: decision.dispute.caseId,
              },
              reason,
              capability: "admin.case.approve",
            })
            await appendOutbox(transaction.client, {
              eventType: "dispute.updated",
              aggregateType: "service_dispute",
              aggregateId: decision.dispute.id,
              payload: {
                disputeId: decision.dispute.id,
                engagementId: decision.dispute.engagementId,
                milestoneId: decision.dispute.milestoneId,
                status: decision.dispute.status,
                outcome: null,
                outcomeRequested: false,
                requestId: decision.request.id,
                decision: "reject",
                openedByAccountId: decision.dispute.openedByAccountId,
                respondentAccountId: decision.dispute.respondentAccountId,
              },
            })
            return {
              requestId: decision.request.id,
              requestReference: decision.request.reference,
              requestStatus: "rejected",
              decision: "reject",
              dispute: toServiceDispute(decision.dispute),
            }
          }

          return this.executeApprovedOutcome(transaction, input, decision, reason)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async executeApprovedOutcome(
    transaction: TransactionContext,
    input: DecideDisputeOutcomeInput,
    decision: ServicesDisputeOutcomeDecision,
    reason: string,
  ): Promise<ServiceDisputeOutcomeDecisionView> {
    const view = decision.dispute
    if (
      view.outcome === null ||
      view.releaseAmount === null ||
      view.refundAmount === null ||
      view.resolvedAt === null
    ) {
      throw new ApiError("INTERNAL_ERROR", "The approved dispute outcome is incomplete.", 500)
    }
    const parsedOutcome = serviceDisputeOutcomeSchema.safeParse(view.outcome)
    if (!parsedOutcome.success) {
      throw new ApiError("INTERNAL_ERROR", "The approved dispute outcome is unknown.", 500)
    }
    const outcome = parsedOutcome.data
    assertServicesCurrency(view.currency)
    const split = normaliseServiceDisputeOutcome({
      outcome,
      disputedAmount: view.disputedAmount,
      releaseAmount: view.releaseAmount,
      refundAmount: view.refundAmount,
    })

    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `services-release:${view.milestoneId}`,
    ])
    // Control operators are not engagement parties; switch the RLS identity to
    // the client account for the services/finance outcome writes while keeping
    // the approving control user for permission and audit attribution.
    await transaction.setIdentity({ accountId: decision.clientAccountId, userId: input.userId })

    const engagementResult = await transaction.query<EngagementRow>(
      `select id, client_account_id, professional_account_id, status, currency
         from services.engagements
        where id = $1
        for update`,
      [view.engagementId],
    )
    const engagement = engagementResult.rows[0]
    if (!engagement) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    assertServicesCurrency(engagement.currency)
    if (engagement.currency !== view.currency) {
      throw new ApiError(
        "CONFLICT",
        "The dispute currency differs from the engagement currency.",
        409,
      )
    }

    const milestoneResult = await transaction.query<MilestoneRow>(
      `select id, engagement_id, sequence, title, amount, currency, status, released_at,
              fee_configuration_id, fee_rate_bps, fee_pinned_at
         from services.milestones
        where id = $1 and engagement_id = $2
        for update`,
      [view.milestoneId, view.engagementId],
    )
    const milestone = milestoneResult.rows[0]
    if (!milestone) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
    if (milestone.status !== "DISPUTED") {
      throw new ApiError("INVALID_STATE_TRANSITION", "The milestone is not in dispute.", 409)
    }

    const reservation = await this.escrow.loadDisputeEscrowInTransaction(transaction, view.escrowId)
    if (
      !reservation ||
      reservation.state !== "disputed" ||
      reservation.activityId !== "services.hire" ||
      reservation.activityRef !== view.milestoneId ||
      reservation.currency !== view.currency
    ) {
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The escrow reservation is not disputed for this milestone.",
        409,
      )
    }
    const held = await this.escrow.escrowHeldAmountInTransaction(transaction, view.escrowId)
    const heldMinor = parseUnits(held)
    if (heldMinor !== split.releaseMinor + split.refundMinor) {
      throw new ApiError("CONFLICT", "The escrow balance does not match the approved outcome.", 409)
    }

    if (split.releaseMinor > 0n) {
      const hold = await transaction.query<{ hold: string | null }>(
        "select identity.account_financial_hold($1::uuid) as hold",
        [engagement.client_account_id],
      )
      if (hold.rows[0]?.hold) {
        throw new ApiError(
          "RELEASE_NOT_PERMITTED",
          "The client account has an active financial hold; release is blocked.",
          409,
        )
      }
    }

    const ledgerContext = this.ledgerContext(input)
    let releaseEntryId: string | null = null
    let refundEntryId: string | null = null
    let earningsEntryId: string | null = null
    let releasedFeeConfigurationId: string | null = null
    let releasedRateBps: number | null = null
    let releasedFeePinnedAt: string | null = null

    if (split.releaseMinor > 0n) {
      if (
        milestone.fee_configuration_id === null ||
        milestone.fee_rate_bps === null ||
        milestone.fee_pinned_at === null
      ) {
        throw new ApiError(
          "CONFIGURATION_MISSING",
          "The milestone has no pinned fee configuration; release is blocked.",
          409,
        )
      }
      const assessment = await this.fees.prepareReleaseProceedsInTransaction(transaction, {
        professionalAccountId: engagement.professional_account_id,
        currency: view.currency,
        gross: split.releaseAmount,
        feeConfigurationId: milestone.fee_configuration_id,
        pinnedRateBps: Number(milestone.fee_rate_bps),
        environment: input.context.environment,
      })
      const computation = assessment.computation
      releasedFeeConfigurationId = assessment.feeConfigurationId
      releasedRateBps = assessment.rateBps
      releasedFeePinnedAt = toIso(milestone.fee_pinned_at)
      const walletId = await this.ledger.ensureWalletAccountInTransaction(
        transaction,
        engagement.professional_account_id,
        view.currency,
      )
      const feeRevenueId =
        computation.feeMinor > 0n
          ? await this.ledger.ensureFeeRevenueAccountInTransaction(transaction, view.currency)
          : null
      const postings = buildFeeReleasePostings({
        currency: view.currency,
        computation,
        escrowAccountId: reservation.ledgerAccountId,
        professionalWalletAccountId: walletId,
        feeRevenueAccountId: feeRevenueId,
        activityId: "services.hire",
      })
      const entry = await this.ledger.postEntryInTransaction(
        transaction,
        {
          kind: "escrow_release",
          reference: `SVC-REL-${milestone.id}`,
          currency: view.currency,
          activityId: "services.hire",
          idempotencyKey: `services-release:${milestone.id}`,
          postings,
        },
        ledgerContext,
      )
      releaseEntryId = entry.id
      earningsEntryId = await this.fees.recordEarningsEntryInTransaction(transaction, {
        engagementId: engagement.id,
        milestoneId: milestone.id,
        professionalAccountId: engagement.professional_account_id,
        ledgerEntryId: entry.id,
        currency: view.currency,
        gross: computation.gross,
        fee: computation.fee,
        net: computation.net,
      })
      await this.audit(transaction, input, {
        action: "services.earnings_recorded",
        targetType: "service_earnings_entry",
        targetId: earningsEntryId,
        afterSummary: {
          engagementId: engagement.id,
          milestoneId: milestone.id,
          professionalAccountId: engagement.professional_account_id,
          ledgerEntryId: entry.id,
          currency: view.currency,
          gross: computation.gross,
          fee: computation.fee,
          net: computation.net,
          rateBps: assessment.rateBps,
          feeConfigurationId: assessment.feeConfigurationId,
          feePinnedAt: releasedFeePinnedAt,
          source: "dispute_outcome",
        },
      })
      await appendOutbox(transaction.client, {
        eventType: "escrow.released",
        aggregateType: "milestone",
        aggregateId: milestone.id,
        payload: {
          engagementId: engagement.id,
          milestoneId: milestone.id,
          escrowId: reservation.id,
          journalEntryId: entry.id,
          earningsEntryId,
          amount: computation.gross,
          fee: computation.fee,
          net: computation.net,
          rateBps: assessment.rateBps,
          feeConfigurationId: assessment.feeConfigurationId,
          feePinnedAt: releasedFeePinnedAt,
          currency: view.currency,
          clientAccountId: engagement.client_account_id,
          professionalAccountId: engagement.professional_account_id,
          triggerReason: `DISPUTE_${outcome}`,
        },
      })
    }

    if (split.refundMinor > 0n) {
      const clientWalletId = await this.ledger.ensureWalletAccountInTransaction(
        transaction,
        engagement.client_account_id,
        view.currency,
      )
      const entry = await this.ledger.postEntryInTransaction(
        transaction,
        {
          kind: "escrow_refund",
          reference: `SVC-REF-${milestone.id}`,
          currency: view.currency,
          activityId: "services.hire",
          idempotencyKey: `services-refund:${milestone.id}`,
          postings: [
            {
              accountId: clientWalletId,
              direction: "debit",
              amount: split.refundAmount,
              currency: view.currency,
              activityId: "services.hire",
            },
            {
              accountId: reservation.ledgerAccountId,
              direction: "credit",
              amount: split.refundAmount,
              currency: view.currency,
              activityId: "services.hire",
            },
          ],
        },
        ledgerContext,
      )
      refundEntryId = entry.id
      await appendOutbox(transaction.client, {
        eventType: "escrow.refunded",
        aggregateType: "milestone",
        aggregateId: milestone.id,
        payload: {
          engagementId: engagement.id,
          milestoneId: milestone.id,
          escrowId: reservation.id,
          journalEntryId: entry.id,
          amount: split.refundAmount,
          currency: view.currency,
          clientAccountId: engagement.client_account_id,
          triggerReason: `DISPUTE_${outcome}`,
        },
      })
    }

    const nextEscrowState = outcomeEscrowState(split.releaseMinor)
    await this.escrow.applyDisputeTransitionInTransaction(
      transaction,
      {
        escrowId: reservation.id,
        activityId: "services.hire",
        activityRef: milestone.id,
        toState: nextEscrowState,
        reason: `dispute_${outcome}`,
      },
      ledgerContext,
    )

    const nextMilestoneStatus = outcomeMilestoneStatus(outcome)
    const updatedMilestone = await transaction.query<MilestoneRow>(
      `update services.milestones
          set status = $2
        where id = $1 and engagement_id = $3
        returning id, engagement_id, sequence, title, amount, currency, status, released_at,
                  fee_configuration_id, fee_rate_bps, fee_pinned_at`,
      [milestone.id, nextMilestoneStatus, engagement.id],
    )
    if (!updatedMilestone.rows[0]) {
      throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
    }

    const siblingStatuses = await transaction.query<{ status: string }>(
      "select status from services.milestones where engagement_id = $1",
      [engagement.id],
    )
    const allTerminal =
      siblingStatuses.rows.length > 0 &&
      siblingStatuses.rows.every((row) => TERMINAL_MILESTONE_STATUSES.has(row.status))
    let nextEngagementStatus: EngagementStatus | null = null
    if (allTerminal && engagement.status === "ACTIVE") {
      const anyReleased = siblingStatuses.rows.some(
        (row) => row.status === "RELEASED" || row.status === "PARTIALLY_RELEASED",
      )
      nextEngagementStatus = anyReleased ? "COMPLETED" : "CANCELLED"
      const updatedEngagement = await transaction.query<EngagementRow>(
        `update services.engagements
            set status = $2
          where id = $1
          returning id, client_account_id, professional_account_id, status, currency`,
        [engagement.id, nextEngagementStatus],
      )
      if (updatedEngagement.rows[0]) {
        await this.audit(transaction, input, {
          action: "services.engagement_status_changed",
          targetType: "service_engagement",
          targetId: engagement.id,
          beforeSummary: { status: engagement.status },
          afterSummary: { status: nextEngagementStatus, reason: "dispute_resolved" },
        })
      }
    }

    await this.audit(transaction, input, {
      action: DISPUTE_AUDIT_ACTIONS.resolved,
      targetType: "service_dispute",
      targetId: view.id,
      beforeSummary: { status: view.status, outcome: null },
      afterSummary: {
        outcome,
        releaseAmount: split.releaseAmount,
        refundAmount: split.refundAmount,
        resolvedAt: view.resolvedAt,
        engagementId: view.engagementId,
        milestoneId: view.milestoneId,
        escrowId: view.escrowId,
        currency: view.currency,
        caseId: view.caseId,
        releaseEntryId,
        refundEntryId,
        earningsEntryId,
        feeConfigurationId: releasedFeeConfigurationId,
        rateBps: releasedRateBps,
        feePinnedAt: releasedFeePinnedAt,
        milestoneStatus: nextMilestoneStatus,
        engagementStatus: nextEngagementStatus ?? engagement.status,
      },
      reason,
      capability: "admin.case.approve",
    })

    await appendOutbox(transaction.client, {
      eventType: "dispute.updated",
      aggregateType: "service_dispute",
      aggregateId: view.id,
      payload: {
        disputeId: view.id,
        engagementId: view.engagementId,
        milestoneId: view.milestoneId,
        status: view.status,
        outcome,
        releaseAmount: split.releaseAmount,
        refundAmount: split.refundAmount,
        resolvedAt: view.resolvedAt,
        requestId: decision.request.id,
        decision: "approve",
        openedByAccountId: view.openedByAccountId,
        respondentAccountId: view.respondentAccountId,
      },
    })

    return {
      requestId: decision.request.id,
      requestReference: decision.request.reference,
      requestStatus: "approved",
      decision: "approve",
      dispute: toServiceDispute(view),
    }
  }

  private ledgerContext(input: ServicesActor): LedgerPostingContext {
    return {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
    }
  }

  private async audit(
    transaction: TransactionContext,
    input: ServicesActor,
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
