import { Inject, Injectable } from "@nestjs/common"
import {
  SERVICES_LAUNCH_CURRENCY,
  type EnvironmentId,
  type PortalId,
  type ServiceListingSearchQuery,
  type ServiceListingStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { listActiveAccountIds, loadAccessContext } from "../identity"
import { appendAudit } from "../platform"
import { listAccountServiceEligibility } from "../profile"
import { publicPortfolioMediaKey } from "./domain/portfolio"
import { prepare, rank } from "./ranking"
import { paginateRanked, parseRankingCursor } from "./search-cursor"

export interface ServiceListingContext {
  readonly audience: PortalId
  readonly environment: EnvironmentId
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
}

export interface ServiceListingActor {
  readonly accountId: string
  readonly userId: string
  readonly context: ServiceListingContext
}

export interface ServiceListingView {
  readonly id: string
  readonly professionalAccountId: string
  readonly title: string
  readonly description: string
  readonly professionId: string | null
  readonly skills: readonly string[]
  readonly rateAmount: string
  readonly currency: string
  readonly status: ServiceListingStatus
  readonly publishedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PublicServiceListingView {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly professionId: string | null
  readonly skills: readonly string[]
  readonly rateAmount: string
  readonly currency: string
  readonly status: ServiceListingStatus
  readonly publishedAt: string | null
}

export interface PublicPortfolioItemView {
  readonly id: string
  readonly title: string
  readonly description: string | null
  readonly mediaKey: string | null
  readonly professionId: string | null
  readonly status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
}

export interface PublicServiceListingDetailView extends PublicServiceListingView {
  readonly portfolio: readonly PublicPortfolioItemView[]
}

export interface ServiceListingPage {
  readonly data: readonly PublicServiceListingView[]
  readonly page: {
    readonly hasMore: boolean
    readonly nextCursor: string | null
  }
}

export interface CreateServiceListingInput extends ServiceListingActor {
  readonly title: string
  readonly description: string
  readonly professionId?: string | null | undefined
  readonly skills?: readonly string[] | undefined
  readonly rateAmount: string
  readonly currency: string
}

export interface UpdateServiceListingInput extends ServiceListingActor {
  readonly id: string
  readonly title?: string | undefined
  readonly description?: string | undefined
  readonly professionId?: string | null | undefined
  readonly skills?: readonly string[] | undefined
  readonly rateAmount?: string | undefined
  readonly currency?: string | undefined
  readonly ifMatch?: string | undefined
}

export interface ListingActionInput extends ServiceListingActor {
  readonly id: string
  readonly ifMatch?: string | undefined
}

export interface SearchServiceListingsInput extends ServiceListingActor {
  readonly query: ServiceListingSearchQuery
}

interface ListingRow {
  id: string
  professional_account_id: string
  title: string
  description: string
  profession_id: string | null
  skills: string[] | null
  rate_amount: string
  currency: string
  status: ServiceListingStatus
  published_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface PortfolioRow {
  id: string
  title: string
  description: string | null
  media_key: string | null
  profession_id: string | null
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
}

interface SearchRow extends ListingRow {
  published_at_key: string | null
  revealed_rating: string | number | null
  completed_engagements: number
}

/** Declared audit actions for listing mutations (EP-03-011). */
export const SERVICE_LISTING_AUDIT_ACTIONS = {
  created: "services.listing_created",
  updated: "services.listing_updated",
  published: "services.listing_published",
  paused: "services.listing_paused",
  archived: "services.listing_archived",
} as const

const LISTING_COLUMNS = `
  id, professional_account_id, title, description, profession_id, skills,
  rate_amount, currency, status, published_at, created_at, updated_at`

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : value
}

function toView(row: ListingRow): ServiceListingView {
  return {
    id: row.id,
    professionalAccountId: row.professional_account_id,
    title: row.title,
    description: row.description,
    professionId: row.profession_id,
    skills: row.skills ?? [],
    rateAmount: row.rate_amount,
    currency: row.currency,
    status: row.status,
    publishedAt: toIso(row.published_at),
    createdAt: toIso(row.created_at) ?? "",
    updatedAt: toIso(row.updated_at) ?? "",
  }
}

function toPublicView(row: ListingRow): PublicServiceListingView {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    professionId: row.profession_id,
    skills: row.skills ?? [],
    rateAmount: row.rate_amount,
    currency: row.currency,
    status: row.status,
    publishedAt: toIso(row.published_at),
  }
}

function toPublicPortfolioItem(row: PortfolioRow): PublicPortfolioItemView {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    mediaKey: publicPortfolioMediaKey(row.media_key),
    professionId: row.profession_id,
    status: row.status,
  }
}

function normaliseSkills(skills: readonly string[] | undefined): string[] {
  if (!skills) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const skill of skills) {
    const trimmed = skill.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
  }
  return result
}

function assertCurrency(currency: string): void {
  if (currency !== SERVICES_LAUNCH_CURRENCY) {
    throw new ApiError("VALIDATION_FAILED", "Services use NGN only at launch.", 400)
  }
}

function assertOfferActivity(access: AccessContext): void {
  if (!(access.activities ?? []).includes("services.offer")) {
    throw new ApiError(
      "ACTIVITY_INACTIVE",
      "Activate Offer services before creating or managing a service listing.",
      403,
    )
  }
}

function requirePublishCapability(access: AccessContext): void {
  const decision = evaluateCapability(access, "services.service.publish")
  if (decision.allowed) return
  if (decision.reason === "ACTIVITY_INACTIVE") {
    throw new ApiError("ACTIVITY_INACTIVE", "Activate Offer services before publishing.", 403)
  }
  if (decision.reason === "VERIFICATION_REQUIRED") {
    throw new ApiError(
      "VERIFICATION_REQUIRED",
      "Identity and trade verification must be approved before publishing a service.",
      403,
    )
  }
  if (decision.reason === "KYC_REQUIRED") {
    throw new ApiError("KYC_REQUIRED", "A verified KYC tier is required to publish.", 403)
  }
  throw new ApiError("FORBIDDEN", "You do not have permission to publish this listing.", 403)
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function mapListingError(error: unknown): never {
  if (error instanceof ApiError) throw error
  switch (errorCode(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to change this listing.", 403)
    case "23514":
      throw new ApiError("CONFLICT", "The listing change is not valid for its current state.", 409)
    case "23505":
      throw new ApiError("CONFLICT", "That listing conflicts with an existing record.", 409)
    case "23503":
      throw new ApiError("VALIDATION_FAILED", "A referenced record does not exist.", 400)
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The request contains an invalid identifier.", 400)
    default:
      throw error instanceof Error ? error : new Error("The service listing operation failed.")
  }
}

function parseSkills(value: string | undefined): string[] | null {
  if (!value) return null
  const tokens = value
    .split(",")
    .map((token) => token.trim().toLowerCase().replace(/\s+/g, " "))
    .filter(Boolean)
  return tokens.length > 0 ? [...new Set(tokens)] : null
}

export function listingEtag(updatedAt: string): string {
  return `"${updatedAt}"`
}

/**
 * Optimistic concurrency (ARCHITECTURE.md §9.9). The check runs after the row
 * is locked in the transaction, so a stale writer cannot overwrite a change
 * that committed after it read the listing.
 */
function assertIfMatch(ifMatch: string | undefined, updatedAt: string): void {
  if (ifMatch === undefined) return
  const value = ifMatch.trim()
  if (!value || value === "*") return
  const tags = value.split(",").map((part) => part.trim().replace(/^W\//, ""))
  if (!tags.includes(listingEtag(updatedAt))) {
    throw new ApiError("CONFLICT", "The listing changed since it was read.", 409)
  }
}

@Injectable()
export class ServicesListingService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async create(input: CreateServiceListingInput): Promise<ServiceListingView> {
    assertCurrency(input.currency)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)

          const inserted = await transaction.query<ListingRow>(
            `insert into services.service_listings
               (professional_account_id, title, description, profession_id, skills,
                rate_amount, currency)
             values ($1, $2, $3, $4, $5, $6, $7)
             returning ${LISTING_COLUMNS}`,
            [
              input.accountId,
              input.title.trim(),
              input.description.trim(),
              input.professionId ?? null,
              normaliseSkills(input.skills),
              input.rateAmount,
              input.currency,
            ],
          )
          const row = inserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The listing could not be created.", 500)

          await this.audit(
            transaction,
            input,
            SERVICE_LISTING_AUDIT_ACTIONS.created,
            row.id,
            undefined,
            {
              status: row.status,
              title: row.title,
              currency: row.currency,
              rateAmount: row.rate_amount,
            },
          )
          return toView(row)
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  async update(input: UpdateServiceListingInput): Promise<ServiceListingView> {
    if (input.currency !== undefined) assertCurrency(input.currency)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)

          const current = await transaction.query<ListingRow>(
            `select ${LISTING_COLUMNS}
               from services.service_listings
              where id = $1 and professional_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)
          if (row.status === "PUBLISHED") requirePublishCapability(access)
          assertIfMatch(input.ifMatch, toIso(row.updated_at) ?? "")
          if (row.status === "ARCHIVED") {
            throw new ApiError("CONFLICT", "An archived listing cannot be edited.", 409)
          }

          const assignments: string[] = []
          const values: unknown[] = []
          const setField = (column: string, value: unknown): void => {
            values.push(value)
            assignments.push(`${column} = $${values.length + 2}`)
          }
          if (input.title !== undefined) setField("title", input.title.trim())
          if (input.description !== undefined) setField("description", input.description.trim())
          if (input.professionId !== undefined) setField("profession_id", input.professionId)
          if (input.skills !== undefined) setField("skills", normaliseSkills(input.skills))
          if (input.rateAmount !== undefined) setField("rate_amount", input.rateAmount)
          if (input.currency !== undefined) setField("currency", input.currency)

          if (assignments.length === 0) return toView(row)

          const updated = await transaction.query<ListingRow>(
            `update services.service_listings
                set ${assignments.join(", ")}
              where id = $1 and professional_account_id = $2
              returning ${LISTING_COLUMNS}`,
            [input.id, input.accountId, ...values],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)

          await this.audit(
            transaction,
            input,
            SERVICE_LISTING_AUDIT_ACTIONS.updated,
            next.id,
            {
              title: row.title,
              description: row.description,
              professionId: row.profession_id,
              rateAmount: row.rate_amount,
              currency: row.currency,
            },
            {
              title: next.title,
              description: next.description,
              professionId: next.profession_id,
              rateAmount: next.rate_amount,
              currency: next.currency,
            },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  async publish(input: ListingActionInput): Promise<ServiceListingView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          requirePublishCapability(access)

          const current = await transaction.query<ListingRow>(
            `select ${LISTING_COLUMNS}
               from services.service_listings
              where id = $1 and professional_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)
          assertIfMatch(input.ifMatch, toIso(row.updated_at) ?? "")
          if (row.status === "PUBLISHED") return toView(row)
          if (row.status === "ARCHIVED") {
            throw new ApiError("CONFLICT", "An archived listing cannot be published.", 409)
          }

          const updated = await transaction.query<ListingRow>(
            `update services.service_listings
                set status = 'PUBLISHED',
                    published_at = coalesce(published_at, now())
              where id = $1 and professional_account_id = $2
              returning ${LISTING_COLUMNS}`,
            [input.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)

          await this.audit(
            transaction,
            input,
            SERVICE_LISTING_AUDIT_ACTIONS.published,
            next.id,
            { status: row.status },
            { status: next.status, publishedAt: toIso(next.published_at) },
            "services.service.publish",
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  async pause(input: ListingActionInput): Promise<ServiceListingView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)

          const current = await transaction.query<ListingRow>(
            `select ${LISTING_COLUMNS}
               from services.service_listings
              where id = $1 and professional_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)
          assertIfMatch(input.ifMatch, toIso(row.updated_at) ?? "")
          if (row.status === "PAUSED") return toView(row)
          if (row.status !== "PUBLISHED") {
            throw new ApiError("CONFLICT", "Only a published listing can be paused.", 409)
          }

          const updated = await transaction.query<ListingRow>(
            `update services.service_listings
                set status = 'PAUSED'
              where id = $1 and professional_account_id = $2
              returning ${LISTING_COLUMNS}`,
            [input.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)

          await this.audit(
            transaction,
            input,
            SERVICE_LISTING_AUDIT_ACTIONS.paused,
            next.id,
            { status: row.status },
            { status: next.status },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  async archive(input: ListingActionInput): Promise<ServiceListingView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          assertOfferActivity(access)

          const current = await transaction.query<ListingRow>(
            `select ${LISTING_COLUMNS}
               from services.service_listings
              where id = $1 and professional_account_id = $2
              for update`,
            [input.id, input.accountId],
          )
          const row = current.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)
          assertIfMatch(input.ifMatch, toIso(row.updated_at) ?? "")
          if (row.status === "ARCHIVED") return toView(row)

          const updated = await transaction.query<ListingRow>(
            `update services.service_listings
                set status = 'ARCHIVED'
              where id = $1 and professional_account_id = $2
              returning ${LISTING_COLUMNS}`,
            [input.id, input.accountId],
          )
          const next = updated.rows[0]
          if (!next) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)

          await this.audit(
            transaction,
            input,
            SERVICE_LISTING_AUDIT_ACTIONS.archived,
            next.id,
            { status: row.status },
            { status: next.status },
          )
          return toView(next)
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  async listMine(input: {
    readonly accountId: string
    readonly userId: string
  }): Promise<readonly ServiceListingView[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const rows = await transaction.query<ListingRow>(
            `select ${LISTING_COLUMNS}
               from services.service_listings
              where professional_account_id = $1
              order by updated_at desc, id desc
              limit 100`,
            [input.accountId],
          )
          return rows.rows.map(toView)
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  async getPublicDetail(input: {
    readonly accountId: string
    readonly userId: string
    readonly id: string
  }): Promise<PublicServiceListingDetailView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const listing = await transaction.query<ListingRow>(
            `select ${LISTING_COLUMNS}
               from services.service_listings
              where id = $1 and status = 'PUBLISHED'`,
            [input.id],
          )
          const row = listing.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The service listing was not found.", 404)

          const portfolio = await transaction.query<PortfolioRow>(
            `select id, title, description, media_key, profession_id, status
               from services.portfolio_items
              where professional_account_id = $1 and status = 'PUBLISHED'
              order by created_at desc, id asc
              limit 20`,
            [row.professional_account_id],
          )
          return {
            ...toPublicView(row),
            portfolio: portfolio.rows.map(toPublicPortfolioItem),
          }
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  async search(input: SearchServiceListingsInput): Promise<ServiceListingPage> {
    const query = input.query
    const limit = query.limit ?? 20
    const cursor = query.cursor ? parseRankingCursor(query.cursor) : null
    const skills = parseSkills(query.skills)
    const text = query.q?.trim() || null

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          // Server-loaded candidates for the pure `ep03-v1` engine. The query
          // narrows by public status and free-text before the bounded window;
          // eligibility, match filters, self/unpublished exclusions and
          // ordering are decided by the engine. The candidate window is bounded
          // by the ranking contract (500).
          const rows = await transaction.query<SearchRow>(
            `select ${LISTING_COLUMNS},
                    to_char(
                      l.published_at at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
                    ) as published_at_key,
                    (
                      select avg(r.rating)::numeric(5, 2)
                        from services.reviews r
                       where r.reviewee_account_id = l.professional_account_id
                         and r.status = 'REVEALED'
                    ) as revealed_rating,
                    services.public_completed_engagement_count(
                      l.professional_account_id
                    ) as completed_engagements
               from services.service_listings l
              where l.status = 'PUBLISHED'
                and (
                  $1::text is null
                  or strpos(lower(l.title), lower($1)) > 0
                  or strpos(lower(l.description), lower($1)) > 0
                  or exists (
                    select 1 from unnest(l.skills) s
                     where strpos(lower(s), lower($1)) > 0
                  )
                )
              order by l.published_at desc nulls last, l.id asc
              limit 500`,
            [text],
          )
          if (rows.rows.length === 0) {
            return { data: [], page: { hasMore: false, nextCursor: null } }
          }

          const accountIds = [...new Set(rows.rows.map((row) => row.professional_account_id))]
          const activeAccounts = await listActiveAccountIds(transaction.client, accountIds)
          const eligibility = await listAccountServiceEligibility(transaction.client, accountIds)
          const now = new Date().toISOString()

          const records = rows.rows.map((row) => {
            const profile = eligibility.get(row.professional_account_id)
            return {
              id: row.id,
              ownerAccountId: row.professional_account_id,
              activityId: "services.offer",
              accountActive: activeAccounts.has(row.professional_account_id),
              activityActive: profile?.offerActive === true,
              identityApproved: profile?.identityApproved === true,
              tradeApproved: profile?.tradeApproved === true,
              published: row.status === "PUBLISHED",
              professionId: row.profession_id,
              skills: row.skills ?? [],
              locationText: null,
              available: row.status === "PUBLISHED",
              revealedRating: row.revealed_rating === null ? null : Number(row.revealed_rating),
              completedEngagements: Number(row.completed_engagements),
              recencyAt:
                row.published_at_key ??
                toIso(row.published_at) ??
                toIso(row.updated_at) ??
                "1970-01-01T00:00:00.000Z",
              expiresAt: null,
            }
          })

          const prepared = prepare(
            "services",
            input.accountId,
            now,
            { professionId: query.professionId, skills: skills ?? undefined },
            records,
          )
          const ranked = rank({ kind: "services", candidates: prepared.eligible })
          const rowById = new Map(rows.rows.map((row) => [row.id, row]))
          const inputById = new Map(prepared.eligible.map((item) => [item.id, item]))
          const ordered = ranked.items.flatMap((item) => {
            const row = rowById.get(item.id)
            const inputItem = inputById.get(item.id)
            return row && inputItem ? [{ row, input: inputItem }] : []
          })
          const page = paginateRanked(ordered, limit, cursor)
          return {
            data: page.data.map(toPublicView),
            page: page.page,
          }
        },
      )
    } catch (error) {
      mapListingError(error)
    }
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: ServiceListingActor,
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
    input: ServiceListingActor,
    action: string,
    targetId: string,
    beforeSummary: Readonly<Record<string, unknown>> | undefined,
    afterSummary: Readonly<Record<string, unknown>>,
    capability?: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "service_listing",
      targetId,
      ...(beforeSummary ? { beforeSummary } : {}),
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(capability ? { capability } : {}),
    })
  }
}
