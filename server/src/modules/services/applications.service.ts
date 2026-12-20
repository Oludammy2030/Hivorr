import { Inject, Injectable } from "@nestjs/common"
import type { ApplicationReviewDecision, ApplicationStatus } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import type { ServicesActor } from "./actor"
import { assertServicesCurrency } from "./currency"
import { canTransitionApplication, decisionToStatus } from "./domain/applications"
import { assertIfMatch } from "./etag"
import { capabilityDenied, mapServicesError } from "./errors"

export interface ApplicationView {
  readonly id: string
  readonly jobId: string
  readonly professionalAccountId: string
  readonly coverNote: string
  readonly proposedAmount: string | null
  readonly currency: string | null
  readonly status: ApplicationStatus
  readonly submittedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CreateApplicationInput extends ServicesActor {
  readonly jobId: string
  readonly coverNote: string
  readonly proposedAmount?: string | undefined
  readonly currency?: string | undefined
}

export interface UpdateApplicationInput extends ServicesActor {
  readonly id: string
  readonly coverNote?: string | undefined
  readonly proposedAmount?: string | null | undefined
  readonly currency?: string | null | undefined
  readonly ifMatch?: string | undefined
}

export interface ApplicationActionInput extends ServicesActor {
  readonly id: string
  readonly ifMatch?: string | undefined
}

export interface ReviewApplicationInput extends ServicesActor {
  readonly jobId: string
  readonly applicationId: string
  readonly decision: ApplicationReviewDecision
  readonly reason?: string | undefined
}

export interface ListJobApplicationsInput extends ServicesActor {
  readonly jobId: string
}

export interface GetJobApplicationInput extends ServicesActor {
  readonly jobId: string
  readonly applicationId: string
}

export const APPLICATION_AUDIT_ACTIONS = {
  created: "services.application_created",
  updated: "services.application_updated",
  submitted: "services.application_submitted",
  withdrawn: "services.application_withdrawn",
  reviewed: "services.application_reviewed",
} as const

const APPLICATION_COLUMNS = `
  id, job_id, professional_account_id, cover_note, proposed_amount, currency,
  status, submitted_at, created_at, updated_at`

const SUBMIT_MESSAGES = {
  activity: "Activate Offer services before submitting an application.",
  verification:
    "Identity and trade verification must be approved before submitting an application.",
  forbidden: "You do not have permission to submit this application.",
}

const REVIEW_MESSAGES = {
  activity: "Activate Hire before reviewing applications.",
  forbidden: "You do not have permission to review applications for this job.",
}

interface ApplicationRow {
  id: string
  job_id: string
  professional_account_id: string
  cover_note: string
  proposed_amount: string | null
  currency: string | null
  status: ApplicationStatus
  submitted_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface JobCheckRow {
  id: string
  client_account_id: string
  status: string
}

interface JobStatusRow {
  status: string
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

function toView(row: ApplicationRow): ApplicationView {
  return {
    id: row.id,
    jobId: row.job_id,
    professionalAccountId: row.professional_account_id,
    coverNote: row.cover_note,
    proposedAmount: row.proposed_amount,
    currency: row.currency,
    status: row.status,
    submittedAt: toIso(row.submitted_at),
    createdAt: toIso(row.created_at) ?? "",
    updatedAt: toIso(row.updated_at) ?? "",
  }
}

function assertCreateAmountPair(input: {
  readonly proposedAmount?: string | undefined
  readonly currency?: string | undefined
}): void {
  if ((input.proposedAmount === undefined) !== (input.currency === undefined)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "proposedAmount and currency must be provided together.",
      400,
    )
  }
  if (input.currency !== undefined) assertServicesCurrency(input.currency)
}

function assertUpdateAmountPair(input: {
  readonly proposedAmount?: string | null | undefined
  readonly currency?: string | null | undefined
}): void {
  const hasAmount = input.proposedAmount !== undefined
  const hasCurrency = input.currency !== undefined
  if (hasAmount !== hasCurrency) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "proposedAmount and currency must be provided together.",
      400,
    )
  }
  if (hasAmount && (input.proposedAmount === null) !== (input.currency === null)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "proposedAmount and currency must both be set or both be cleared.",
      400,
    )
  }
  if (input.currency !== undefined && input.currency !== null) {
    assertServicesCurrency(input.currency)
  }
}

function assertOfferActivity(access: AccessContext): void {
  if (!(access.activities ?? []).includes("services.offer")) {
    throw new ApiError(
      "ACTIVITY_INACTIVE",
      "Activate Offer services before drafting an application.",
      403,
    )
  }
}

function assertApplicationTransition(from: ApplicationStatus, to: ApplicationStatus): void {
  if (!canTransitionApplication(from, to)) {
    throw new ApiError(
      "INVALID_STATE_TRANSITION",
      `An application cannot move from ${from} to ${to}.`,
      409,
    )
  }
}

@Injectable()
export class ServicesApplicationsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async create(input: CreateApplicationInput): Promise<ApplicationView> {
    const coverNote = requiredText(input.coverNote, "coverNote", 1, 4000)
    assertCreateAmountPair(input)

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)

          const job = await transaction.query<JobCheckRow>(
            "select id, client_account_id, status from services.jobs where id = $1",
            [input.jobId],
          )
          const jobRow = job.rows[0]
          if (!jobRow) throw new ApiError("NOT_FOUND", "The job was not found.", 404)
          if (jobRow.client_account_id === input.accountId) {
            throw new ApiError("SELF_DEALING_FORBIDDEN", "You cannot apply to your own job.", 403)
          }
          if (jobRow.status !== "OPEN") {
            throw new ApiError("NOT_FOUND", "The job was not found.", 404)
          }

          const inserted = await transaction.query<ApplicationRow>(
            `insert into services.applications
               (job_id, professional_account_id, cover_note, proposed_amount, currency)
             values ($1, $2, $3, $4, $5)
             returning ${APPLICATION_COLUMNS}`,
            [
              input.jobId,
              input.accountId,
              coverNote,
              input.proposedAmount ?? null,
              input.currency ?? null,
            ],
          )
          const row = inserted.rows[0]
          if (!row) {
            throw new ApiError("INTERNAL_ERROR", "The application could not be created.", 500)
          }

          await this.audit(
            transaction,
            input,
            APPLICATION_AUDIT_ACTIONS.created,
            row.id,
            undefined,
            {
              jobId: row.job_id,
              status: row.status,
              proposedAmount: row.proposed_amount,
              currency: row.currency,
            },
          )
          return toView(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async update(input: UpdateApplicationInput): Promise<ApplicationView> {
    const coverNote =
      input.coverNote === undefined
        ? undefined
        : requiredText(input.coverNote, "coverNote", 1, 4000)
    assertUpdateAmountPair(input)

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)

          const current = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where id = $1 and professional_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The application was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at) ?? "",
            "The application changed since it was read.",
          )
          if (row.status !== "DRAFT") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a draft application can be edited.",
              409,
            )
          }
          const job = await transaction.query<JobStatusRow>(
            "select status from services.jobs where id = $1",
            [row.job_id],
          )
          if (job.rows[0]?.status !== "OPEN") {
            throw new ApiError("INVALID_STATE_TRANSITION", "The job is no longer open.", 409)
          }

          const assignments: string[] = []
          const values: unknown[] = []
          const setField = (column: string, value: unknown): void => {
            values.push(value)
            assignments.push(`${column} = $${values.length + 3}`)
          }
          if (coverNote !== undefined) setField("cover_note", coverNote)
          if (input.proposedAmount !== undefined) {
            setField("proposed_amount", input.proposedAmount)
            setField("currency", input.currency ?? null)
          }

          if (assignments.length === 0) return toView(row)

          const updated = await transaction.query<ApplicationRow>(
            `update services.applications
                set ${assignments.join(", ")}
              where id = $1 and professional_account_id = $2
              returning ${APPLICATION_COLUMNS}`,
            [input.id, input.accountId, ...values],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The application was not found.", 404)

          await this.audit(
            transaction,
            input,
            APPLICATION_AUDIT_ACTIONS.updated,
            next.id,
            {
              coverNote: row.cover_note,
              proposedAmount: row.proposed_amount,
              currency: row.currency,
            },
            {
              coverNote: next.cover_note,
              proposedAmount: next.proposed_amount,
              currency: next.currency,
            },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async submit(input: ApplicationActionInput): Promise<ApplicationView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where id = $1 and professional_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The application was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at) ?? "",
            "The application changed since it was read.",
          )
          if (row.status === "SUBMITTED") return toView(row)
          assertApplicationTransition(row.status, "SUBMITTED")

          const access = await this.loadAccess(transaction, input)
          const decision = evaluateCapability(access, "services.job.apply")
          if (!decision.allowed) capabilityDenied(decision, SUBMIT_MESSAGES)

          const job = await transaction.query<JobStatusRow>(
            "select status from services.jobs where id = $1",
            [row.job_id],
          )
          if (job.rows[0]?.status !== "OPEN") {
            throw new ApiError("INVALID_STATE_TRANSITION", "The job is no longer open.", 409)
          }

          const updated = await transaction.query<ApplicationRow>(
            `update services.applications
                set status = 'SUBMITTED'
              where id = $1 and professional_account_id = $2
              returning ${APPLICATION_COLUMNS}`,
            [input.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The application was not found.", 404)

          await this.audit(
            transaction,
            input,
            APPLICATION_AUDIT_ACTIONS.submitted,
            next.id,
            { status: row.status },
            { status: next.status, submittedAt: toIso(next.submitted_at) },
            "services.job.apply",
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async withdraw(input: ApplicationActionInput): Promise<ApplicationView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where id = $1 and professional_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The application was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at) ?? "",
            "The application changed since it was read.",
          )
          if (row.status === "WITHDRAWN") return toView(row)
          assertApplicationTransition(row.status, "WITHDRAWN")

          const updated = await transaction.query<ApplicationRow>(
            `update services.applications
                set status = 'WITHDRAWN'
              where id = $1 and professional_account_id = $2
              returning ${APPLICATION_COLUMNS}`,
            [input.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The application was not found.", 404)

          await this.audit(
            transaction,
            input,
            APPLICATION_AUDIT_ACTIONS.withdrawn,
            next.id,
            { status: row.status },
            { status: next.status },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async listMine(input: {
    readonly accountId: string
    readonly userId: string
  }): Promise<readonly ApplicationView[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where professional_account_id = $1
              order by created_at desc, id desc
              limit 100`,
            [input.accountId],
          )
          return rows.rows.map(toView)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async getOwn(input: {
    readonly accountId: string
    readonly userId: string
    readonly id: string
  }): Promise<ApplicationView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where id = $1 and professional_account_id = $2`,
            [input.id, input.accountId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The application was not found.", 404)
          return toView(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async listForJob(input: ListJobApplicationsInput): Promise<readonly ApplicationView[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.assertJobOwner(transaction, input, false)
          const access = await this.loadAccess(transaction, input)
          this.assertReviewCapability(access)

          const rows = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where job_id = $1
              order by created_at asc, id asc
              limit 100`,
            [input.jobId],
          )
          return rows.rows.map(toView)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async getForJob(input: GetJobApplicationInput): Promise<ApplicationView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.assertJobOwner(transaction, input, false)
          const access = await this.loadAccess(transaction, input)
          this.assertReviewCapability(access)

          const result = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where id = $1 and job_id = $2`,
            [input.applicationId, input.jobId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The application was not found.", 404)
          return toView(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async decide(input: ReviewApplicationInput): Promise<ApplicationView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.assertJobOwner(transaction, input, true)
          const access = await this.loadAccess(transaction, input)
          this.assertReviewCapability(access)

          const current = await transaction.query<ApplicationRow>(
            `select ${APPLICATION_COLUMNS}
               from services.applications
              where id = $1 and job_id = $2
              for update`,
            [input.applicationId, input.jobId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The application was not found.", 404)
          const target = decisionToStatus(input.decision)
          if (row.status === target) return toView(row)
          assertApplicationTransition(row.status, target)

          const updated = await transaction.query<ApplicationRow>(
            `update services.applications
                set status = $3
              where id = $1 and job_id = $2
              returning ${APPLICATION_COLUMNS}`,
            [input.applicationId, input.jobId, target],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The application was not found.", 404)

          await this.audit(
            transaction,
            input,
            APPLICATION_AUDIT_ACTIONS.reviewed,
            next.id,
            { status: row.status },
            {
              status: next.status,
              decision: input.decision,
              ...(input.reason ? { reason: input.reason } : {}),
            },
            "services.application.review",
            input.reason,
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async assertJobOwner(
    transaction: TransactionContext,
    input: { readonly jobId: string; readonly accountId: string },
    lock: boolean,
  ): Promise<void> {
    const result = await transaction.query<{ id: string }>(
      `select id
         from services.jobs
        where id = $1 and client_account_id = $2${lock ? " for update" : ""}`,
      [input.jobId, input.accountId],
    )
    if (!result.rows[0]) throw new ApiError("NOT_FOUND", "The job was not found.", 404)
  }

  private assertReviewCapability(access: AccessContext): void {
    const decision = evaluateCapability(access, "services.application.review")
    if (!decision.allowed) capabilityDenied(decision, REVIEW_MESSAGES)
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: ServicesActor,
  ): Promise<AccessContext> {
    return loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
  }

  private async audit(
    transaction: TransactionContext,
    input: ServicesActor,
    action: string,
    targetId: string,
    beforeSummary: Readonly<Record<string, unknown>> | undefined,
    afterSummary: Readonly<Record<string, unknown>>,
    capability?: string,
    reason?: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "service_application",
      targetId,
      ...(beforeSummary ? { beforeSummary } : {}),
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(capability ? { capability } : {}),
      ...(reason ? { reason } : {}),
    })
  }
}
