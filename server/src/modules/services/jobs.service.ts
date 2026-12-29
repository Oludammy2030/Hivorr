import { Inject, Injectable } from "@nestjs/common"
import type { JobSearchQuery, JobStatus } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { listActiveAccountIds, loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import { getBusinessForAccount, listAccountServiceEligibility } from "../profile"
import type { ServicesActor } from "./actor"
import { assertServicesCurrency } from "./currency"
import { canTransitionJob } from "./domain/jobs"
import { assertIfMatch } from "./etag"
import { capabilityDenied, mapServicesError } from "./errors"
import { prepare, rank } from "./ranking"
import { paginateRanked, parseRankingCursor } from "./search-cursor"

export interface JobView {
  readonly id: string
  readonly clientAccountId: string
  readonly businessId: string | null
  readonly title: string
  readonly description: string
  readonly professionId: string | null
  readonly budgetAmount: string
  readonly currency: string
  readonly locationText: string | null
  readonly status: JobStatus
  readonly publishedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

/** Public discovery projection: no client account or business profile field. */
export interface PublicJobView {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly professionId: string | null
  readonly budgetAmount: string
  readonly currency: string
  readonly locationText: string | null
  readonly status: JobStatus
  readonly publishedAt: string | null
}

export interface JobPage {
  readonly data: readonly PublicJobView[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

export interface CreateJobInput extends ServicesActor {
  readonly businessId?: string | undefined
  readonly title: string
  readonly description: string
  readonly professionId?: string | null | undefined
  readonly budgetAmount: string
  readonly currency: string
  readonly locationText?: string | undefined
}

export interface UpdateJobInput extends ServicesActor {
  readonly id: string
  readonly title?: string | undefined
  readonly description?: string | undefined
  readonly professionId?: string | null | undefined
  readonly budgetAmount?: string | undefined
  readonly currency?: string | undefined
  readonly locationText?: string | undefined
  readonly ifMatch?: string | undefined
}

export interface JobActionInput extends ServicesActor {
  readonly id: string
  readonly ifMatch?: string | undefined
}

export interface SearchJobsInput extends ServicesActor {
  readonly query: JobSearchQuery
}

export const JOB_AUDIT_ACTIONS = {
  created: "services.job_created",
  updated: "services.job_updated",
  published: "services.job_published",
  paused: "services.job_paused",
  resumed: "services.job_resumed",
  closed: "services.job_closed",
  cancelled: "services.job_cancelled",
} as const

const PERSONAL_JOB_MESSAGES = {
  activity: "Activate Hire before posting or managing a job.",
  forbidden: "You do not have permission to post or manage this job.",
}

const BUSINESS_JOB_MESSAGES = {
  activity: "Activate Hire before posting or managing a business-backed job.",
  verification:
    "The business verification lane must be approved before posting or managing a business-backed job.",
  representative: "An authorised representative membership is required for a business-backed job.",
  forbidden: "You do not have permission to post or manage this business-backed job.",
}

const JOB_COLUMNS = `
  id, client_account_id, business_id, title, description, profession_id,
  budget_amount, currency, location_text, status, published_at, created_at, updated_at`

interface JobRow {
  id: string
  client_account_id: string
  business_id: string | null
  title: string
  description: string
  profession_id: string | null
  budget_amount: string
  currency: string
  location_text: string | null
  status: JobStatus
  published_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface SearchJobRow {
  id: string
  client_account_id: string
  title: string
  description: string
  profession_id: string | null
  budget_amount: string
  currency: string
  location_text: string | null
  status: JobStatus
  published_at: string | Date | null
  published_at_key: string | null
  revealed_rating: string | number | null
  completed_engagements: number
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

function toJobView(row: JobRow): JobView {
  return {
    id: row.id,
    clientAccountId: row.client_account_id,
    businessId: row.business_id,
    title: row.title,
    description: row.description,
    professionId: row.profession_id,
    budgetAmount: row.budget_amount,
    currency: row.currency,
    locationText: row.location_text,
    status: row.status,
    publishedAt: toIso(row.published_at),
    createdAt: toIso(row.created_at) ?? "",
    updatedAt: toIso(row.updated_at) ?? "",
  }
}

function toPublicJobView(row: SearchJobRow | JobRow): PublicJobView {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    professionId: row.profession_id,
    budgetAmount: row.budget_amount,
    currency: row.currency,
    locationText: row.location_text,
    status: row.status,
    publishedAt: toIso(row.published_at),
  }
}

@Injectable()
export class ServicesJobsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async create(input: CreateJobInput): Promise<JobView> {
    assertServicesCurrency(input.currency)
    const title = requiredText(input.title, "title", 3, 160)
    const description = requiredText(input.description, "description", 1, 8000)
    const locationText =
      input.locationText === undefined
        ? null
        : requiredText(input.locationText, "locationText", 1, 200)

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          const businessBacked = input.businessId !== undefined
          const capability = this.assertPostCapability(access, businessBacked)

          if (businessBacked) {
            const business = await getBusinessForAccount(transaction.client, input.accountId)
            if (
              !business ||
              business.accountId !== input.accountId ||
              business.id !== input.businessId
            ) {
              throw new ApiError("NOT_FOUND", "The business profile was not found.", 404)
            }
          }

          const inserted = await transaction.query<JobRow>(
            `insert into services.jobs
               (client_account_id, business_id, title, description, profession_id,
                budget_amount, currency, location_text)
             values ($1, $2, $3, $4, $5, $6, $7, $8)
             returning ${JOB_COLUMNS}`,
            [
              input.accountId,
              input.businessId ?? null,
              title,
              description,
              input.professionId ?? null,
              input.budgetAmount,
              input.currency,
              locationText,
            ],
          )
          const row = inserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The job could not be created.", 500)

          await this.audit(transaction, input, JOB_AUDIT_ACTIONS.created, row.id, undefined, {
            status: row.status,
            title: row.title,
            currency: row.currency,
            budgetAmount: row.budget_amount,
            businessBacked,
            authority: capability,
          })
          return toJobView(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async update(input: UpdateJobInput): Promise<JobView> {
    if (input.currency !== undefined) assertServicesCurrency(input.currency)
    const title = input.title === undefined ? undefined : requiredText(input.title, "title", 3, 160)
    const description =
      input.description === undefined
        ? undefined
        : requiredText(input.description, "description", 1, 8000)
    const locationText =
      input.locationText === undefined
        ? undefined
        : requiredText(input.locationText, "locationText", 1, 200)

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await transaction.query<JobRow>(
            `select ${JOB_COLUMNS}
               from services.jobs
              where id = $1 and client_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The job was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at) ?? "",
            "The job changed since it was read.",
          )
          if (row.status === "CLOSED" || row.status === "CANCELLED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "A closed or cancelled job cannot be edited.",
              409,
            )
          }

          const access = await this.loadAccess(transaction, input)
          this.assertPostCapability(access, row.business_id !== null)

          const assignments: string[] = []
          const values: unknown[] = []
          const setField = (column: string, value: unknown): void => {
            values.push(value)
            assignments.push(`${column} = $${values.length + 2}`)
          }
          if (title !== undefined) setField("title", title)
          if (description !== undefined) setField("description", description)
          if (input.professionId !== undefined) setField("profession_id", input.professionId)
          if (input.budgetAmount !== undefined) setField("budget_amount", input.budgetAmount)
          if (input.currency !== undefined) setField("currency", input.currency)
          if (locationText !== undefined) setField("location_text", locationText)

          if (assignments.length === 0) return toJobView(row)

          const updated = await transaction.query<JobRow>(
            `update services.jobs
                set ${assignments.join(", ")}
              where id = $1 and client_account_id = $2
              returning ${JOB_COLUMNS}`,
            [input.id, input.accountId, ...values],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The job was not found.", 404)

          await this.audit(
            transaction,
            input,
            JOB_AUDIT_ACTIONS.updated,
            next.id,
            {
              title: row.title,
              description: row.description,
              professionId: row.profession_id,
              budgetAmount: row.budget_amount,
              currency: row.currency,
              locationText: row.location_text,
            },
            {
              title: next.title,
              description: next.description,
              professionId: next.profession_id,
              budgetAmount: next.budget_amount,
              currency: next.currency,
              locationText: next.location_text,
            },
          )
          return toJobView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async publish(input: JobActionInput): Promise<JobView> {
    return this.transition(input, "OPEN", JOB_AUDIT_ACTIONS.published)
  }

  async pause(input: JobActionInput): Promise<JobView> {
    return this.transition(input, "PAUSED", JOB_AUDIT_ACTIONS.paused)
  }

  async resume(input: JobActionInput): Promise<JobView> {
    return this.transition(input, "OPEN", JOB_AUDIT_ACTIONS.resumed)
  }

  async close(input: JobActionInput): Promise<JobView> {
    return this.transition(input, "CLOSED", JOB_AUDIT_ACTIONS.closed)
  }

  async cancel(input: JobActionInput): Promise<JobView> {
    return this.transition(input, "CANCELLED", JOB_AUDIT_ACTIONS.cancelled)
  }

  async listMine(input: {
    readonly accountId: string
    readonly userId: string
  }): Promise<readonly JobView[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<JobRow>(
            `select ${JOB_COLUMNS}
               from services.jobs
              where client_account_id = $1
              order by updated_at desc, id desc
              limit 100`,
            [input.accountId],
          )
          return rows.rows.map(toJobView)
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
  }): Promise<JobView | PublicJobView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<JobRow>(
            `select ${JOB_COLUMNS}
               from services.jobs
              where id = $1`,
            [input.id],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The job was not found.", 404)
          if (row.client_account_id === input.accountId) return toJobView(row)
          if (row.status === "OPEN") return toPublicJobView(row)
          throw new ApiError("NOT_FOUND", "The job was not found.", 404)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async search(input: SearchJobsInput): Promise<JobPage> {
    const query = input.query
    const limit = query.limit ?? 20
    const cursor = query.cursor ? parseRankingCursor(query.cursor) : null
    const text = query.q?.trim() || null

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          // Server-loaded candidates for the pure `ep03-v1` engine. Public
          // status and free-text search narrow in SQL before the bounded window;
          // eligibility, location matching, self and unpublished exclusions and
          // ordering are decided by the engine. The candidate window is bounded
          // by the ranking contract (500).
          const rows = await transaction.query<SearchJobRow>(
            `select j.id, j.client_account_id, j.title, j.description,
                    j.profession_id, j.budget_amount, j.currency, j.location_text,
                    j.status, j.published_at,
                    to_char(
                      j.published_at at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
                    ) as published_at_key,
                    (
                      select avg(r.rating)::numeric(5, 2)
                        from services.reviews r
                       where r.reviewee_account_id = j.client_account_id
                         and r.status = 'REVEALED'
                    ) as revealed_rating,
                    services.public_completed_client_engagement_count(
                      j.client_account_id
                    ) as completed_engagements
               from services.jobs j
              where j.status = 'OPEN'
                and (
                  $1::text is null
                  or strpos(lower(j.title), lower($1)) > 0
                  or strpos(lower(j.description), lower($1)) > 0
                )
              order by j.published_at desc nulls last, j.id asc
              limit 500`,
            [text],
          )
          if (rows.rows.length === 0) {
            return { data: [], page: { hasMore: false, nextCursor: null } }
          }

          const accountIds = [...new Set(rows.rows.map((row) => row.client_account_id))]
          const activeAccounts = await listActiveAccountIds(transaction.client, accountIds)
          const eligibility = await listAccountServiceEligibility(transaction.client, accountIds)
          const now = new Date().toISOString()

          const records = rows.rows.map((row) => {
            const profile = eligibility.get(row.client_account_id)
            return {
              id: row.id,
              ownerAccountId: row.client_account_id,
              activityId: "services.hire",
              accountActive: activeAccounts.has(row.client_account_id),
              activityActive: profile?.hireActive === true,
              identityApproved: profile?.identityApproved === true,
              tradeApproved: profile?.tradeApproved === true,
              published: row.status === "OPEN",
              professionId: row.profession_id,
              skills: [],
              locationText: row.location_text,
              available: row.status === "OPEN",
              revealedRating: row.revealed_rating === null ? null : Number(row.revealed_rating),
              completedEngagements: Number(row.completed_engagements),
              recencyAt:
                row.published_at_key ?? toIso(row.published_at) ?? "1970-01-01T00:00:00.000Z",
              expiresAt: null,
            }
          })

          const prepared = prepare(
            "jobs",
            input.accountId,
            now,
            { professionId: query.professionId, locationText: query.locationText },
            records,
          )
          const ranked = rank({ kind: "jobs", candidates: prepared.eligible })
          const rowById = new Map(rows.rows.map((row) => [row.id, row]))
          const inputById = new Map(prepared.eligible.map((item) => [item.id, item]))
          const ordered = ranked.items.flatMap((item) => {
            const row = rowById.get(item.id)
            const inputItem = inputById.get(item.id)
            return row && inputItem ? [{ row, input: inputItem }] : []
          })
          const page = paginateRanked(ordered, limit, cursor)
          return {
            data: page.data.map(toPublicJobView),
            page: page.page,
          }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async transition(
    input: JobActionInput,
    target: JobStatus,
    action: string,
  ): Promise<JobView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await transaction.query<JobRow>(
            `select ${JOB_COLUMNS}
               from services.jobs
              where id = $1 and client_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The job was not found.", 404)
          assertIfMatch(
            input.ifMatch,
            toIso(row.updated_at) ?? "",
            "The job changed since it was read.",
          )
          if (row.status === target) return toJobView(row)
          if (!canTransitionJob(row.status, target)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              `A job cannot move from ${row.status} to ${target}.`,
              409,
            )
          }

          const access = await this.loadAccess(transaction, input)
          const capability = this.assertPostCapability(access, row.business_id !== null)

          const updated = await transaction.query<JobRow>(
            `update services.jobs
                set status = $3,
                    published_at = case
                      when $3 = 'OPEN' then coalesce(published_at, now())
                      else published_at
                    end
              where id = $1 and client_account_id = $2
              returning ${JOB_COLUMNS}`,
            [input.id, input.accountId, target],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The job was not found.", 404)

          await this.audit(
            transaction,
            input,
            action,
            next.id,
            { status: row.status },
            { status: next.status, publishedAt: toIso(next.published_at), authority: capability },
          )
          return toJobView(next)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private assertPostCapability(access: AccessContext, businessBacked: boolean): string {
    const capability = businessBacked ? "services.job.post.business" : "services.job.post"
    const decision = evaluateCapability(access, capability)
    if (!decision.allowed) {
      capabilityDenied(decision, businessBacked ? BUSINESS_JOB_MESSAGES : PERSONAL_JOB_MESSAGES)
    }
    return capability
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
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "service_job",
      targetId,
      ...(beforeSummary ? { beforeSummary } : {}),
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
    })
  }
}
