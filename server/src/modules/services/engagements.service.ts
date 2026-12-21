import { createHash } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import type {
  EngagementMilestoneTerm,
  EngagementStatus,
  EngagementTermsSnapshot,
  MilestoneStatus,
  ReleaseArrangement,
  ServicesCurrency,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { appendAudit, claimIdempotency, completeIdempotency } from "../platform"
import type { ServicesActor } from "./actor"
import { assertServicesCurrency } from "./currency"
import { canTransitionEngagement } from "./domain/engagements"
import { assertIfMatch } from "./etag"
import { mapServicesError } from "./errors"

export interface EngagementView {
  readonly id: string
  readonly jobId: string
  readonly applicationId: string
  readonly clientAccountId: string
  readonly professionalAccountId: string
  readonly title: string
  readonly totalAmount: string
  readonly currency: string
  readonly releaseArrangement: ReleaseArrangement
  readonly status: EngagementStatus
  readonly termsReference: string
  readonly termsVersion: number
  readonly termsSnapshot: EngagementTermsSnapshot
  readonly completedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface MilestoneView {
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
}

export interface EngagementDetailView extends EngagementView {
  readonly milestones: readonly MilestoneView[]
}

export interface CreateEngagementMilestoneInput {
  readonly title: string
  readonly description?: string | undefined
  readonly amount: string
  readonly dueAt?: string | undefined
}

export interface CreateEngagementInput extends ServicesActor {
  readonly applicationId: string
  readonly releaseArrangement: ReleaseArrangement
  readonly milestones?: readonly CreateEngagementMilestoneInput[] | undefined
  readonly idempotencyKey: string
  readonly requestHash: string
}

export interface EngagementActionInput extends ServicesActor {
  readonly id: string
  readonly ifMatch?: string | undefined
}

export interface EngagementTransitionInput extends EngagementActionInput {
  readonly target: EngagementStatus
  readonly reason?: string | undefined
}

export const ENGAGEMENT_AUDIT_ACTIONS = {
  created: "services.engagement_created",
  statusChanged: "services.engagement_status_changed",
} as const

const IDEMPOTENCY_SCOPE = "services.engagement.create"
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1_000

const ENGAGEMENT_COLUMNS = `
  id, job_id, application_id, client_account_id, professional_account_id, title,
  total_amount, currency, release_arrangement, status, terms_reference,
  terms_version, terms_snapshot, completed_at, created_at, updated_at`

const MILESTONE_COLUMNS = `
  id, engagement_id, sequence, title, description, amount, currency, status,
  due_at, submitted_at, approved_at, released_at, created_at, updated_at`

interface EngagementRow {
  id: string
  job_id: string
  application_id: string
  client_account_id: string
  professional_account_id: string
  title: string
  total_amount: string
  currency: string
  release_arrangement: ReleaseArrangement
  status: EngagementStatus
  terms_reference: string
  terms_version: number
  terms_snapshot: unknown
  completed_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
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

interface AcceptedApplicationRow {
  application_id: string
  job_id: string
  professional_account_id: string
  proposed_amount: string | null
  application_currency: string | null
  application_status: string
  client_account_id: string
  job_title: string
  job_description: string
  job_budget_amount: string
  job_currency: string
}

interface MilestoneTerm {
  readonly sequence: number
  readonly title: string
  readonly description: string | null
  readonly amount: string
  readonly currency: ServicesCurrency
  readonly dueAt: string | null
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

/** Parse a decimal money string into 1e-4 units for exact sum comparison. */
function parseAmountUnits(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(value)
  if (!match) throw new ApiError("VALIDATION_FAILED", "The amount is invalid.", 400)
  const whole = BigInt(match[1]!)
  const fraction = (match[2] ?? "").padEnd(4, "0")
  return whole * 10_000n + BigInt(fraction)
}

function parseSnapshot(value: unknown): EngagementTermsSnapshot {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as EngagementTermsSnapshot
    } catch {
      throw new Error("The stored engagement terms snapshot is not valid JSON.")
    }
  }
  return value as EngagementTermsSnapshot
}

function toEngagementView(row: EngagementRow): EngagementView {
  return {
    id: row.id,
    jobId: row.job_id,
    applicationId: row.application_id,
    clientAccountId: row.client_account_id,
    professionalAccountId: row.professional_account_id,
    title: row.title,
    totalAmount: row.total_amount,
    currency: row.currency,
    releaseArrangement: row.release_arrangement,
    status: row.status,
    termsReference: row.terms_reference,
    termsVersion: row.terms_version,
    termsSnapshot: parseSnapshot(row.terms_snapshot),
    completedAt: toIso(row.completed_at),
    createdAt: toIso(row.created_at) ?? "",
    updatedAt: toIso(row.updated_at) ?? "",
  }
}

function toMilestoneView(row: MilestoneRow): MilestoneView {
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

function toDetail(row: EngagementRow, milestones: readonly MilestoneRow[]): EngagementDetailView {
  return {
    ...toEngagementView(row),
    milestones: milestones.map(toMilestoneView),
  }
}

function normaliseMilestones(
  input: readonly CreateEngagementMilestoneInput[] | undefined,
  fallbackTitle: string,
  totalAmount: string,
  currency: ServicesCurrency,
): MilestoneTerm[] {
  const totalUnits = parseAmountUnits(totalAmount)
  if (totalUnits <= 0n) {
    throw new ApiError("VALIDATION_FAILED", "The engagement total must be positive.", 400)
  }

  if (!input || input.length === 0) {
    return [
      {
        sequence: 1,
        title: fallbackTitle,
        description: null,
        amount: totalAmount,
        currency,
        dueAt: null,
      },
    ]
  }

  if (input.length > 20) {
    throw new ApiError("VALIDATION_FAILED", "An engagement can have at most 20 milestones.", 400)
  }

  let sum = 0n
  const terms: MilestoneTerm[] = []
  input.forEach((milestone, index) => {
    const title = requiredText(milestone.title, "milestone title", 1, 160)
    const description =
      milestone.description === undefined
        ? null
        : requiredText(milestone.description, "milestone description", 1, 4000)
    const amountUnits = parseAmountUnits(milestone.amount)
    if (amountUnits <= 0n) {
      throw new ApiError("VALIDATION_FAILED", "A milestone amount must be positive.", 400)
    }
    let dueAt: string | null = null
    if (milestone.dueAt !== undefined) {
      const parsed = Date.parse(milestone.dueAt)
      if (Number.isNaN(parsed)) {
        throw new ApiError("VALIDATION_FAILED", "A milestone due date is invalid.", 400)
      }
      dueAt = new Date(parsed).toISOString()
    }
    sum += amountUnits
    terms.push({
      sequence: index + 1,
      title,
      description,
      amount: milestone.amount,
      currency,
      dueAt,
    })
  })

  if (sum !== totalUnits) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "Milestone amounts must sum to the engagement total.",
      400,
    )
  }
  return terms
}

@Injectable()
export class ServicesEngagementsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async create(input: CreateEngagementInput): Promise<EngagementDetailView> {
    const idempotencyKey = `${IDEMPOTENCY_SCOPE}:${input.accountId}:${input.idempotencyKey}`

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const claim = await claimIdempotency(transaction.client, {
            key: idempotencyKey,
            scope: IDEMPOTENCY_SCOPE,
            requestHash: input.requestHash,
            expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS).toISOString(),
          })
          if (claim.status === "conflict") {
            throw new ApiError(
              "CONFLICT",
              "That idempotency key was used for a different request.",
              409,
            )
          }
          if (claim.status === "replay") {
            return claim.responseBody as EngagementDetailView
          }

          const application = await transaction.query<AcceptedApplicationRow>(
            `select a.id as application_id, a.job_id, a.professional_account_id,
                    a.proposed_amount, a.currency as application_currency,
                    a.status as application_status,
                    j.client_account_id, j.title as job_title,
                    j.description as job_description,
                    j.budget_amount as job_budget_amount,
                    j.currency as job_currency
               from services.applications a
               join services.jobs j on j.id = a.job_id
              where a.id = $1`,
            [input.applicationId],
          )
          const app = application.rows[0]
          if (!app || app.client_account_id !== input.accountId) {
            throw new ApiError("NOT_FOUND", "The application was not found.", 404)
          }
          if (app.professional_account_id === input.accountId) {
            throw new ApiError("SELF_DEALING_FORBIDDEN", "An account cannot hire itself.", 403)
          }
          if (app.application_status !== "ACCEPTED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only an accepted application can be hired.",
              409,
            )
          }

          const totalAmount = app.proposed_amount ?? app.job_budget_amount
          const currency = app.application_currency ?? app.job_currency
          assertServicesCurrency(currency)
          const title = requiredText(app.job_title, "title", 3, 160)
          const description = requiredText(app.job_description, "description", 1, 8000)
          const milestoneTerms = normaliseMilestones(input.milestones, title, totalAmount, currency)

          const existing = await transaction.query<EngagementRow>(
            `select ${ENGAGEMENT_COLUMNS}
               from services.engagements
              where application_id = $1`,
            [input.applicationId],
          )
          if (existing.rows[0]) {
            const detail = await this.loadDetail(transaction, existing.rows[0])
            await completeIdempotency(transaction.client, {
              key: idempotencyKey,
              responseStatus: 201,
              responseBody: detail,
            })
            return detail
          }

          const termsVersion = 1
          const snapshot: EngagementTermsSnapshot = {
            version: termsVersion,
            title,
            description,
            clientAccountId: input.accountId,
            professionalAccountId: app.professional_account_id,
            jobId: app.job_id,
            applicationId: app.application_id,
            totalAmount,
            currency,
            releaseArrangement: input.releaseArrangement,
            milestones: milestoneTerms.map((milestone): EngagementMilestoneTerm => ({
              sequence: milestone.sequence,
              title: milestone.title,
              description: milestone.description,
              amount: milestone.amount,
              currency: milestone.currency,
              dueAt: milestone.dueAt,
            })),
          }
          const termsReference = `ep03-terms-v1:${createHash("sha256")
            .update(JSON.stringify(snapshot))
            .digest("hex")}`

          const inserted = await transaction.query<EngagementRow>(
            `insert into services.engagements
               (job_id, application_id, client_account_id, professional_account_id,
                title, total_amount, currency, release_arrangement, terms_reference,
                terms_version, terms_snapshot)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
             returning ${ENGAGEMENT_COLUMNS}`,
            [
              app.job_id,
              app.application_id,
              input.accountId,
              app.professional_account_id,
              title,
              totalAmount,
              currency,
              input.releaseArrangement,
              termsReference,
              termsVersion,
              JSON.stringify(snapshot),
            ],
          )
          const row = inserted.rows[0]
          if (!row) {
            throw new ApiError("INTERNAL_ERROR", "The engagement could not be created.", 500)
          }

          const milestones: MilestoneRow[] = []
          for (const milestone of milestoneTerms) {
            const createdMilestone = await transaction.query<MilestoneRow>(
              `insert into services.milestones
                 (engagement_id, sequence, title, description, amount, currency, due_at)
               values ($1, $2, $3, $4, $5, $6, $7)
               returning ${MILESTONE_COLUMNS}`,
              [
                row.id,
                milestone.sequence,
                milestone.title,
                milestone.description,
                milestone.amount,
                milestone.currency,
                milestone.dueAt,
              ],
            )
            const milestoneRow = createdMilestone.rows[0]
            if (!milestoneRow) {
              throw new ApiError("INTERNAL_ERROR", "A milestone could not be created.", 500)
            }
            milestones.push(milestoneRow)
          }

          await this.audit(
            transaction,
            input,
            ENGAGEMENT_AUDIT_ACTIONS.created,
            row.id,
            undefined,
            {
              status: row.status,
              jobId: row.job_id,
              applicationId: row.application_id,
              professionalAccountId: row.professional_account_id,
              totalAmount: row.total_amount,
              currency: row.currency,
              releaseArrangement: row.release_arrangement,
              termsReference: row.terms_reference,
              termsVersion: row.terms_version,
              milestoneCount: milestones.length,
            },
          )

          const detail = toDetail(row, milestones)
          await completeIdempotency(transaction.client, {
            key: idempotencyKey,
            responseStatus: 201,
            responseBody: detail,
          })
          return detail
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async listMine(input: {
    readonly accountId: string
    readonly userId: string
  }): Promise<readonly EngagementView[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<EngagementRow>(
            `select ${ENGAGEMENT_COLUMNS}
               from services.engagements
              where client_account_id = $1 or professional_account_id = $1
              order by updated_at desc, id desc
              limit 100`,
            [input.accountId],
          )
          return rows.rows.map(toEngagementView)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async getDetail(input: {
    readonly accountId: string
    readonly userId: string
    readonly id: string
  }): Promise<EngagementDetailView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<EngagementRow>(
            `select ${ENGAGEMENT_COLUMNS}
               from services.engagements
              where id = $1
                and (client_account_id = $2 or professional_account_id = $2)`,
            [input.id, input.accountId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
          return this.loadDetail(transaction, row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Cancel an unfunded engagement. Funded cancellation flows through later tasks. */
  async cancel(input: EngagementActionInput): Promise<EngagementView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.lockParticipantEngagement(transaction, input)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at) ?? "",
            "The engagement changed since it was read.",
          )
          if (row.status === "CANCELLED") return toEngagementView(row)
          if (row.status !== "PENDING_FUNDING") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only an unfunded engagement can be cancelled.",
              409,
            )
          }
          return this.applyStatus(transaction, input, row, "CANCELLED")
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /**
   * Participant state transition entry point for the approved engagement state
   * machine. Later tasks (funding, milestones, disputes) call this after their
   * own invariants; no generic transition endpoint is exposed.
   */
  async transition(input: EngagementTransitionInput): Promise<EngagementView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.lockParticipantEngagement(transaction, input)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at) ?? "",
            "The engagement changed since it was read.",
          )
          if (row.status === input.target) return toEngagementView(row)
          if (!canTransitionEngagement(row.status, input.target)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              `An engagement cannot move from ${row.status} to ${input.target}.`,
              409,
            )
          }
          return this.applyStatus(transaction, input, row, input.target, input.reason)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async applyStatus(
    transaction: TransactionContext,
    input: ServicesActor,
    row: EngagementRow,
    target: EngagementStatus,
    reason?: string,
  ): Promise<EngagementView> {
    const updated = await transaction.query<EngagementRow>(
      `update services.engagements
          set status = $2
        where id = $1
        returning ${ENGAGEMENT_COLUMNS}`,
      [row.id, target],
    )
    const next = updated.rows[0]
    if (!next) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)

    await this.audit(
      transaction,
      input,
      ENGAGEMENT_AUDIT_ACTIONS.statusChanged,
      next.id,
      { status: row.status },
      {
        status: next.status,
        ...(next.completed_at ? { completedAt: toIso(next.completed_at) } : {}),
        ...(reason ? { reason } : {}),
      },
      reason,
    )
    return toEngagementView(next)
  }

  private async lockParticipantEngagement(
    transaction: TransactionContext,
    input: { readonly id: string; readonly accountId: string },
  ): Promise<EngagementRow> {
    const result = await transaction.query<EngagementRow>(
      `select ${ENGAGEMENT_COLUMNS}
         from services.engagements
        where id = $1
          and (client_account_id = $2 or professional_account_id = $2)
        for update`,
      [input.id, input.accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    return row
  }

  private async loadDetail(
    transaction: TransactionContext,
    row: EngagementRow,
  ): Promise<EngagementDetailView> {
    const milestones = await transaction.query<MilestoneRow>(
      `select ${MILESTONE_COLUMNS}
         from services.milestones
        where engagement_id = $1
        order by sequence asc, id asc`,
      [row.id],
    )
    return toDetail(row, milestones.rows)
  }

  private async audit(
    transaction: TransactionContext,
    input: ServicesActor,
    action: string,
    targetId: string,
    beforeSummary: Readonly<Record<string, unknown>> | undefined,
    afterSummary: Readonly<Record<string, unknown>>,
    reason?: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "service_engagement",
      targetId,
      ...(beforeSummary ? { beforeSummary } : {}),
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(reason ? { reason } : {}),
    })
  }
}
