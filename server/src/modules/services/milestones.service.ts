import { Inject, Injectable } from "@nestjs/common"
import type {
  DeliverableStatus,
  EngagementStatus,
  EvidenceScanState,
  MilestoneClientDecision,
  MilestoneReleaseEligibility,
  MilestoneStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit, appendOutbox } from "../platform"
import type { ServicesActor } from "./actor"
import {
  canTransitionDeliverable,
  decisionDeliverableStatus,
  decisionMilestoneStatus,
} from "./domain/deliverables"
import { canTransitionMilestone, evaluateMilestoneReleaseEligibility } from "./domain/milestones"
import { capabilityDenied, mapServicesError } from "./errors"

export interface ServiceEvidenceMetadataView {
  readonly evidenceId: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly scanState: EvidenceScanState
}

export interface DeliverableDetailView {
  readonly id: string
  readonly milestoneId: string
  readonly submittedByAccountId: string
  readonly description: string
  readonly evidenceIds: readonly string[]
  readonly status: DeliverableStatus
  readonly submittedAt: string
  readonly reviewedAt: string | null
  readonly evidence: readonly ServiceEvidenceMetadataView[]
}

export interface MilestoneWorkflowView {
  readonly id: string
  readonly engagementId: string
  readonly sequence: number
  readonly title: string
  readonly description: string | null
  readonly amount: string
  readonly currency: string
  readonly status: MilestoneStatus
  readonly dueAt: string | null
  readonly submittedAt: string | null
  readonly approvedAt: string | null
  readonly releasedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
  readonly deliverables: readonly DeliverableDetailView[]
  readonly releaseEligibility: MilestoneReleaseEligibility
}

export interface SubmitDeliverableInput extends ServicesActor {
  readonly engagementId: string
  readonly milestoneId: string
  readonly description: string
  readonly evidenceIds: readonly string[]
}

export interface DecideMilestoneInput extends ServicesActor {
  readonly engagementId: string
  readonly milestoneId: string
  readonly decision: MilestoneClientDecision
  readonly reason?: string | undefined
}

export const MILESTONE_WORKFLOW_AUDIT_ACTIONS = {
  deliverableSubmitted: "services.deliverable_submitted",
  deliverableReviewed: "services.deliverable_reviewed",
  milestoneStatusChanged: "services.milestone_status_changed",
} as const

const DELIVER_MESSAGES = {
  activity: "Activate Offer services before submitting a deliverable.",
  verification: "Identity and trade verification must be approved before submitting a deliverable.",
  forbidden: "You do not have permission to submit this deliverable.",
}

const ENGAGEMENT_COLUMNS = `id, client_account_id, professional_account_id, status`

const MILESTONE_COLUMNS = `
  id, engagement_id, sequence, title, description, amount, currency, status,
  due_at, submitted_at, approved_at, released_at, created_at, updated_at`

const DELIVERABLE_COLUMNS = `
  id, milestone_id, submitted_by_account_id, description, status,
  submitted_at, reviewed_at, created_at, updated_at`

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
  status: EngagementStatus
}

interface MilestoneRow {
  id: string
  engagement_id: string
  sequence: number
  title: string
  description: string | null
  amount: string
  currency: string
  status: MilestoneStatus
  due_at: string | Date | null
  submitted_at: string | Date | null
  approved_at: string | Date | null
  released_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface DeliverableRow {
  id: string
  milestone_id: string
  submitted_by_account_id: string
  description: string
  status: DeliverableStatus
  submitted_at: string | Date
  reviewed_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface EvidenceMetadataRow {
  evidence_id: string
  content_type: string
  size_bytes: string | number
  sha256: string
  scan_state: EvidenceScanState
}

interface EvidenceRow {
  id: string
  owner_account_id: string
  scan_state: EvidenceScanState
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : value
}

function requiredText(value: string, field: string, min: number, max: number): string {
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) {
    throw new ApiError("VALIDATION_FAILED", `The ${field} field is invalid.`, 400)
  }
  return trimmed
}

function toMilestoneBase(row: MilestoneRow) {
  return {
    id: row.id,
    engagementId: row.engagement_id,
    sequence: row.sequence,
    title: row.title,
    description: row.description,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    dueAt: toIso(row.due_at),
    submittedAt: toIso(row.submitted_at),
    approvedAt: toIso(row.approved_at),
    releasedAt: toIso(row.released_at),
    createdAt: toIso(row.created_at) ?? "",
    updatedAt: toIso(row.updated_at) ?? "",
  }
}

function toEvidenceMetadata(row: EvidenceMetadataRow): ServiceEvidenceMetadataView {
  return {
    evidenceId: row.evidence_id,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    scanState: row.scan_state,
  }
}

function toDeliverableDetail(
  row: DeliverableRow,
  metadata: readonly EvidenceMetadataRow[],
): DeliverableDetailView {
  const evidence = metadata.map(toEvidenceMetadata)
  return {
    id: row.id,
    milestoneId: row.milestone_id,
    submittedByAccountId: row.submitted_by_account_id,
    description: row.description,
    evidenceIds: evidence.map((entry) => entry.evidenceId),
    status: row.status,
    submittedAt: toIso(row.submitted_at) ?? "",
    reviewedAt: toIso(row.reviewed_at),
    evidence,
  }
}

@Injectable()
export class ServicesMilestonesService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listMilestones(input: {
    readonly accountId: string
    readonly userId: string
    readonly engagementId: string
  }): Promise<readonly MilestoneWorkflowView[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            input.engagementId,
            input.accountId,
          )
          const milestones = await transaction.query<MilestoneRow>(
            `select ${MILESTONE_COLUMNS}
               from services.milestones
              where engagement_id = $1
              order by sequence asc, id asc`,
            [input.engagementId],
          )
          const now = new Date().toISOString()
          const views: MilestoneWorkflowView[] = []
          for (const milestone of milestones.rows) {
            views.push(await this.buildWorkflow(transaction, engagement, milestone, now))
          }
          return views
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async getMilestone(input: {
    readonly accountId: string
    readonly userId: string
    readonly engagementId: string
    readonly milestoneId: string
  }): Promise<MilestoneWorkflowView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            input.engagementId,
            input.accountId,
          )
          const result = await transaction.query<MilestoneRow>(
            `select ${MILESTONE_COLUMNS}
               from services.milestones
              where id = $1 and engagement_id = $2`,
            [input.milestoneId, input.engagementId],
          )
          const milestone = result.rows[0]
          if (!milestone) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
          return this.buildWorkflow(transaction, engagement, milestone, new Date().toISOString())
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async submitDeliverable(input: SubmitDeliverableInput): Promise<DeliverableDetailView> {
    const description = requiredText(input.description, "description", 1, 4000)
    const uniqueEvidenceIds = [...new Set(input.evidenceIds)]
    if (uniqueEvidenceIds.length !== input.evidenceIds.length) {
      throw new ApiError("VALIDATION_FAILED", "Evidence ids must be unique.", 400)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            input.engagementId,
            input.accountId,
          )
          if (engagement.professional_account_id !== input.accountId) {
            throw new ApiError(
              "FORBIDDEN",
              "Only the engagement professional can submit a deliverable.",
              403,
            )
          }
          if (engagement.status !== "ACTIVE") {
            throw new ApiError("INVALID_STATE_TRANSITION", "The engagement is not active.", 409)
          }

          const access = await loadAccessContext(transaction.client, {
            accountId: input.accountId,
            userId: input.userId,
            audience: input.context.audience,
            environment: input.context.environment,
          })
          const decision = evaluateCapability(access, "services.engagement.deliver")
          if (!decision.allowed) capabilityDenied(decision, DELIVER_MESSAGES)

          const milestoneResult = await transaction.query<MilestoneRow>(
            `select ${MILESTONE_COLUMNS}
               from services.milestones
              where id = $1 and engagement_id = $2
              for update`,
            [input.milestoneId, input.engagementId],
          )
          const milestone = milestoneResult.rows[0]
          if (!milestone) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)
          if (
            (milestone.status !== "FUNDED" && milestone.status !== "REVISION_REQUESTED") ||
            !canTransitionMilestone(milestone.status, "SUBMITTED")
          ) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a funded or revision-requested milestone accepts a deliverable.",
              409,
            )
          }

          for (const evidenceId of uniqueEvidenceIds) {
            const evidenceResult = await transaction.query<EvidenceRow>(
              `select id, owner_account_id, scan_state
                 from services.evidence_references
                where id = $1`,
              [evidenceId],
            )
            const evidence = evidenceResult.rows[0]
            if (!evidence || evidence.owner_account_id !== input.accountId) {
              throw new ApiError("NOT_FOUND", "The evidence reference was not found.", 404)
            }
            if (evidence.scan_state !== "CLEAN") {
              throw new ApiError(
                "CONFLICT",
                "Evidence must be scanned clean before submission.",
                409,
              )
            }
          }

          const inserted = await transaction.query<DeliverableRow>(
            `insert into services.deliverables
               (milestone_id, submitted_by_account_id, description)
             values ($1, $2, $3)
             returning ${DELIVERABLE_COLUMNS}`,
            [input.milestoneId, input.accountId, description],
          )
          const deliverable = inserted.rows[0]
          if (!deliverable) {
            throw new ApiError("INTERNAL_ERROR", "The deliverable could not be created.", 500)
          }

          for (const evidenceId of uniqueEvidenceIds) {
            await transaction.query(
              `insert into services.deliverable_evidence (deliverable_id, evidence_id)
               values ($1, $2)`,
              [deliverable.id, evidenceId],
            )
          }

          const updatedMilestone = await transaction.query<MilestoneRow>(
            `update services.milestones
                set status = 'SUBMITTED',
                    submitted_at = now()
              where id = $1 and engagement_id = $2
              returning ${MILESTONE_COLUMNS}`,
            [input.milestoneId, input.engagementId],
          )
          const nextMilestone = updatedMilestone.rows[0]
          if (!nextMilestone) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)

          await this.audit(
            transaction,
            input,
            MILESTONE_WORKFLOW_AUDIT_ACTIONS.deliverableSubmitted,
            "service_deliverable",
            deliverable.id,
            { milestoneStatus: milestone.status },
            {
              status: deliverable.status,
              milestoneId: milestone.id,
              milestoneStatus: nextMilestone.status,
              evidenceCount: uniqueEvidenceIds.length,
              submittedAt: toIso(deliverable.submitted_at),
            },
            { capability: "services.engagement.deliver" },
          )
          await this.audit(
            transaction,
            input,
            MILESTONE_WORKFLOW_AUDIT_ACTIONS.milestoneStatusChanged,
            "service_milestone",
            milestone.id,
            { status: milestone.status },
            { status: nextMilestone.status, deliverableId: deliverable.id },
          )
          await appendOutbox(transaction.client, {
            eventType: "milestone.submitted",
            aggregateType: "milestone",
            aggregateId: milestone.id,
            payload: {
              engagementId: input.engagementId,
              milestoneId: milestone.id,
              deliverableId: deliverable.id,
              status: nextMilestone.status,
              submittedAt: toIso(deliverable.submitted_at),
              clientAccountId: engagement.client_account_id,
            },
          })

          const metadata = await this.evidenceMetadata(transaction, deliverable.id)
          return toDeliverableDetail(deliverable, metadata)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async decideMilestone(input: DecideMilestoneInput): Promise<MilestoneWorkflowView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            input.engagementId,
            input.accountId,
          )
          if (engagement.client_account_id !== input.accountId) {
            throw new ApiError(
              "FORBIDDEN",
              "Only the engagement client can decide a milestone.",
              403,
            )
          }
          if (engagement.status !== "ACTIVE") {
            throw new ApiError("INVALID_STATE_TRANSITION", "The engagement is not active.", 409)
          }

          const milestoneResult = await transaction.query<MilestoneRow>(
            `select ${MILESTONE_COLUMNS}
               from services.milestones
              where id = $1 and engagement_id = $2
              for update`,
            [input.milestoneId, input.engagementId],
          )
          const milestone = milestoneResult.rows[0]
          if (!milestone) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)

          const targetMilestone = decisionMilestoneStatus(input.decision)
          const targetDeliverable = decisionDeliverableStatus(input.decision)
          if (milestone.status === targetMilestone) {
            return this.buildWorkflow(transaction, engagement, milestone, new Date().toISOString())
          }
          if (milestone.status !== "SUBMITTED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a submitted milestone can be reviewed.",
              409,
            )
          }
          if (
            !canTransitionMilestone(milestone.status, targetMilestone) ||
            !canTransitionDeliverable("SUBMITTED", targetDeliverable)
          ) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "That milestone decision is not allowed.",
              409,
            )
          }

          const deliverableResult = await transaction.query<DeliverableRow>(
            `select ${DELIVERABLE_COLUMNS}
               from services.deliverables
              where milestone_id = $1 and status = 'SUBMITTED'
              order by submitted_at desc, id desc
              limit 1
              for update`,
            [milestone.id],
          )
          const deliverable = deliverableResult.rows[0]
          if (!deliverable) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "No submitted deliverable is awaiting review.",
              409,
            )
          }

          const updatedDeliverable = await transaction.query<DeliverableRow>(
            `update services.deliverables
                set status = $2
              where id = $1
              returning ${DELIVERABLE_COLUMNS}`,
            [deliverable.id, targetDeliverable],
          )
          const nextDeliverable = updatedDeliverable.rows[0]
          if (!nextDeliverable) {
            throw new ApiError("NOT_FOUND", "The deliverable was not found.", 404)
          }

          const updatedMilestone = await transaction.query<MilestoneRow>(
            `update services.milestones
                set status = $2
              where id = $1
              returning ${MILESTONE_COLUMNS}`,
            [milestone.id, targetMilestone],
          )
          const nextMilestone = updatedMilestone.rows[0]
          if (!nextMilestone) throw new ApiError("NOT_FOUND", "The milestone was not found.", 404)

          const afterDecision = {
            decision: input.decision,
            ...(input.reason ? { reason: input.reason } : {}),
          }
          await this.audit(
            transaction,
            input,
            MILESTONE_WORKFLOW_AUDIT_ACTIONS.milestoneStatusChanged,
            "service_milestone",
            milestone.id,
            { status: milestone.status },
            { status: nextMilestone.status, ...afterDecision },
            { reason: input.reason },
          )
          await this.audit(
            transaction,
            input,
            MILESTONE_WORKFLOW_AUDIT_ACTIONS.deliverableReviewed,
            "service_deliverable",
            deliverable.id,
            { status: deliverable.status },
            { status: nextDeliverable.status, ...afterDecision },
            { reason: input.reason },
          )
          await appendOutbox(transaction.client, {
            eventType: "milestone.decided",
            aggregateType: "milestone",
            aggregateId: milestone.id,
            payload: {
              engagementId: input.engagementId,
              milestoneId: milestone.id,
              deliverableId: deliverable.id,
              decision: input.decision,
              status: nextMilestone.status,
              deliverableStatus: nextDeliverable.status,
              professionalAccountId: engagement.professional_account_id,
            },
          })

          return this.buildWorkflow(
            transaction,
            engagement,
            nextMilestone,
            new Date().toISOString(),
          )
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async loadParticipantEngagement(
    transaction: TransactionContext,
    engagementId: string,
    accountId: string,
  ): Promise<EngagementRow> {
    const result = await transaction.query<EngagementRow>(
      `select ${ENGAGEMENT_COLUMNS}
         from services.engagements
        where id = $1
          and (client_account_id = $2 or professional_account_id = $2)`,
      [engagementId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    return row
  }

  private async buildWorkflow(
    transaction: TransactionContext,
    engagement: EngagementRow,
    milestone: MilestoneRow,
    now: string,
  ): Promise<MilestoneWorkflowView> {
    const deliverables = await transaction.query<DeliverableRow>(
      `select ${DELIVERABLE_COLUMNS}
         from services.deliverables
        where milestone_id = $1
        order by submitted_at asc, id asc`,
      [milestone.id],
    )
    const deliverableViews: DeliverableDetailView[] = []
    for (const deliverable of deliverables.rows) {
      const metadata = await this.evidenceMetadata(transaction, deliverable.id)
      deliverableViews.push(toDeliverableDetail(deliverable, metadata))
    }
    const releaseEligibility = evaluateMilestoneReleaseEligibility({
      milestoneStatus: milestone.status,
      engagementStatus: engagement.status,
      submittedAt: toIso(milestone.submitted_at),
      now,
    })
    return {
      ...toMilestoneBase(milestone),
      deliverables: deliverableViews,
      releaseEligibility,
    }
  }

  private async evidenceMetadata(
    transaction: TransactionContext,
    deliverableId: string,
  ): Promise<EvidenceMetadataRow[]> {
    const result = await transaction.query<EvidenceMetadataRow>(
      `select evidence_id, content_type, size_bytes, sha256, scan_state
         from services.deliverable_evidence_metadata($1)`,
      [deliverableId],
    )
    return result.rows
  }

  private async audit(
    transaction: TransactionContext,
    input: ServicesActor,
    action: string,
    targetType: string,
    targetId: string,
    beforeSummary: Readonly<Record<string, unknown>> | undefined,
    afterSummary: Readonly<Record<string, unknown>>,
    options: { capability?: string; reason?: string } = {},
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType,
      targetId,
      ...(beforeSummary ? { beforeSummary } : {}),
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(options.capability ? { capability: options.capability } : {}),
      ...(options.reason ? { reason: options.reason } : {}),
    })
  }
}
