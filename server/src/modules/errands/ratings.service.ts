import { Inject, Injectable } from "@nestjs/common"
import {
  commerceRatingDetailSchema,
  commerceRatingResponseSchema,
  commerceRatingSchema,
  commerceRatingsViewSchema,
  errandRatingSummarySchema,
  type CommerceRatingDetail,
  type CommerceRatingResponse,
  type CommerceRatingsView,
  type CommerceRatingStatus,
  type ErrandRatingSummary,
  type ErrandStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  COMMERCE_RATING_AUDIT_ACTIONS,
  CommerceRatingValidationError,
  availableErrandRatingRoles,
  commerceRatingWindowClosesAt,
  isCommerceRatingWindowOpen,
  isValidCommerceRating,
  normaliseCommerceRatingComment,
  normaliseCommerceRatingModerationReason,
  normaliseCommerceRatingResponseBody,
  resolveErrandRatingTarget,
} from "../../domain/commerce-ratings"
import { appendAudit, appendOutbox } from "../platform"
import type { ErrandActor } from "./actor"
import { mapErrandError } from "./errors"

/**
 * Errand requester/rider ratings (EP-04-040, D-04-09).
 *
 * Mirrors the market order rating flow on module-owned `errands.errand_ratings`
 * / `errands.errand_rating_responses` tables: requester↔rider only, completed
 * errands within 14 days, one rating per rater per target role, pair-specific
 * double-blind reveal, immutable ratings and one response, audited moderation
 * and server-computed aggregates over revealed non-moderated ratings only.
 */
export interface ErrandRatingsInput extends ErrandActor {
  readonly errandId: string
}

export interface SubmitErrandRatingInput extends ErrandActor {
  readonly errandId: string
  readonly targetRole: string
  readonly rating: number
  readonly comment?: string | undefined
}

export interface PostErrandRatingResponseInput extends ErrandActor {
  readonly ratingId: string
  readonly body: string
}

export interface ErrandRatingSummaryInput extends ErrandActor {
  readonly targetAccountId: string
}

export interface ErrandRiderRatingStats {
  readonly ratingCount: number
  readonly ratingSum: number
}

export interface ModerateErrandRatingInput extends ErrandActor {
  readonly ratingId: string
  readonly reason: string
}

interface ErrandPartiesRow {
  id: string
  requester_account_id: string
  assigned_provider_account_id: string | null
  status: ErrandStatus
  completed_at: string | Date | null
  at: string | Date
}

interface RatingDetailRow {
  id: string
  errand_id: string
  rater_account_id: string
  rater_role: string
  target_account_id: string
  target_role: string
  rating: number | string
  comment: string | null
  status: CommerceRatingStatus
  created_at: string | Date
  revealed_at: string | Date | null
  moderated_at: string | Date | null
  moderation_reason: string | null
  response_id: string | null
  response_rating_id: string | null
  response_responder_account_id: string | null
  response_body: string | null
  response_created_at: string | Date | null
}

interface RatingModerationRow {
  id: string
  errand_id: string
  rater_account_id: string
  rater_role: string
  target_account_id: string
  target_role: string
  rating: number | string
  comment: string | null
  status: CommerceRatingStatus
  created_at: string | Date
  revealed_at: string | Date | null
  moderated_at: string | Date | null
  moderation_reason: string | null
  previous_status: CommerceRatingStatus
  changed: boolean
}

interface RatingRevealRow {
  rating_id: string
  errand_id: string
  rater_account_id: string
  rater_role: string
  target_account_id: string
  target_role: string
  revealed_at: string | Date
  trigger_reason: string
}

interface RatingResponseRow {
  id: string
  rating_id: string
  responder_account_id: string
  body: string
  created_at: string | Date
}

interface SummaryRow {
  target_account_id: string
  target_role: string
  rating_count: number | string
  rating_average: number | string | null
}

const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const RATING_SELECT = `
  select r.id, r.errand_id, r.rater_account_id, r.rater_role,
         r.target_account_id, r.target_role, r.rating, r.comment,
         r.status, r.created_at, r.revealed_at, r.moderated_at,
         r.moderation_reason,
         rr.id as response_id, rr.rating_id as response_rating_id,
         rr.responder_account_id as response_responder_account_id,
         rr.body as response_body, rr.created_at as response_created_at
    from errands.errand_ratings r
    left join errands.errand_rating_responses rr on rr.rating_id = r.id
`

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function toResponse(row: {
  id: string
  rating_id: string
  responder_account_id: string
  body: string
  created_at: string | Date
}): CommerceRatingResponse {
  return commerceRatingResponseSchema.parse({
    id: row.id,
    ratingId: row.rating_id,
    responderAccountId: row.responder_account_id,
    body: row.body,
    createdAt: toIso(row.created_at),
  })
}

function toRatingDetail(row: RatingDetailRow): CommerceRatingDetail {
  const response =
    row.response_id !== null &&
    row.response_rating_id !== null &&
    row.response_responder_account_id !== null &&
    row.response_body !== null &&
    row.response_created_at !== null
      ? toResponse({
          id: row.response_id,
          rating_id: row.response_rating_id,
          responder_account_id: row.response_responder_account_id,
          body: row.response_body,
          created_at: row.response_created_at,
        })
      : null
  return commerceRatingDetailSchema.parse({
    id: row.id,
    contextType: "errand",
    contextId: row.errand_id,
    raterAccountId: row.rater_account_id,
    raterRole: row.rater_role,
    targetAccountId: row.target_account_id,
    targetRole: row.target_role,
    rating: Number(row.rating),
    comment: row.comment,
    status: row.status,
    createdAt: toIso(row.created_at),
    revealedAt: toIsoNullable(row.revealed_at),
    moderatedAt: toIsoNullable(row.moderated_at),
    moderationReason: row.moderation_reason,
    response,
  })
}

function toRating(row: RatingModerationRow): ReturnType<typeof commerceRatingSchema.parse> {
  return commerceRatingSchema.parse({
    id: row.id,
    contextType: "errand",
    contextId: row.errand_id,
    raterAccountId: row.rater_account_id,
    raterRole: row.rater_role,
    targetAccountId: row.target_account_id,
    targetRole: row.target_role,
    rating: Number(row.rating),
    comment: row.comment,
    status: row.status,
    createdAt: toIso(row.created_at),
    revealedAt: toIsoNullable(row.revealed_at),
    moderatedAt: toIsoNullable(row.moderated_at),
    moderationReason: row.moderation_reason,
  })
}

function aggregateOf(
  rows: readonly SummaryRow[],
  role: "requester" | "rider",
): { readonly ratingCount: number; readonly ratingAverage: number | null } {
  const row = rows.find((entry) => entry.target_role === role)
  if (!row) return { ratingCount: 0, ratingAverage: null }
  return {
    ratingCount: Number(row.rating_count),
    ratingAverage: row.rating_average === null ? null : Number(row.rating_average),
  }
}

@Injectable()
export class ErrandsRatingsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listErrandRatings(input: ErrandRatingsInput): Promise<CommerceRatingsView> {
    const errandId = input.errandId.trim()
    if (!UUID_PATTERN.test(errandId)) {
      throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const errand = await this.loadPartyErrand(transaction, errandId, input.accountId)
          await this.revealDueErrandRatings(transaction, input, errandId)
          const rows = await transaction.query<RatingDetailRow>(
            `${RATING_SELECT}
              where r.errand_id = $1
                and (
                  r.rater_account_id = $2
                  or (r.target_account_id = $2 and r.status = 'REVEALED')
                )
              order by r.created_at asc, r.id asc`,
            [errandId, input.accountId],
          )
          const details = rows.rows.map(toRatingDetail)
          const myRatings = details.filter((rating) => rating.raterAccountId === input.accountId)
          const receivedRatings = details.filter(
            (rating) => rating.targetAccountId === input.accountId && rating.status === "REVEALED",
          )
          const completedAt = toIsoNullable(errand.completed_at)
          const windowOpen =
            errand.status === "COMPLETED" &&
            completedAt !== null &&
            isCommerceRatingWindowOpen({ completedAt, now: toIso(errand.at) })
          const availableTargetRoles = windowOpen
            ? availableErrandRatingRoles({
                accountId: input.accountId,
                requesterAccountId: errand.requester_account_id,
                assignedProviderAccountId: errand.assigned_provider_account_id,
                existingTargetRoles: myRatings.map((rating) => rating.targetRole),
              })
            : []
          return commerceRatingsViewSchema.parse({
            contextType: "errand",
            contextId: errand.id,
            contextStatus: errand.status,
            completedAt,
            ratingWindowClosesAt: commerceRatingWindowClosesAt(completedAt),
            windowOpen,
            canSubmit: availableTargetRoles.length > 0,
            availableTargetRoles: [...availableTargetRoles],
            myRatings,
            receivedRatings,
          })
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async submitErrandRating(input: SubmitErrandRatingInput): Promise<CommerceRatingDetail> {
    if (!isValidCommerceRating(input.rating)) {
      throw new ApiError("VALIDATION_FAILED", "A rating must be an integer from 1 to 5.", 400)
    }
    const commentValidation = normaliseCommerceRatingComment(input.comment)
    if (!commentValidation.ok) {
      throw new ApiError("VALIDATION_FAILED", commentValidation.message, 400)
    }
    const comment = commentValidation.value
    const errandId = input.errandId.trim()
    if (!UUID_PATTERN.test(errandId)) {
      throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const errand = await this.loadPartyErrand(transaction, errandId, input.accountId)
          if (errand.status !== "COMPLETED" || errand.completed_at === null) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a completed errand can be rated.",
              409,
            )
          }
          const completedAt = toIso(errand.completed_at)
          if (!isCommerceRatingWindowOpen({ completedAt, now: toIso(errand.at) })) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The rating window for this errand has closed.",
              409,
            )
          }

          let target: ReturnType<typeof resolveErrandRatingTarget>
          try {
            target = resolveErrandRatingTarget({
              accountId: input.accountId,
              requesterAccountId: errand.requester_account_id,
              assignedProviderAccountId: errand.assigned_provider_account_id,
              targetRole: input.targetRole,
            })
          } catch (error) {
            if (error instanceof CommerceRatingValidationError) {
              throw new ApiError("VALIDATION_FAILED", error.message, 400)
            }
            throw error
          }

          const existing = await transaction.query<{ id: string }>(
            `select id from errands.errand_ratings
              where errand_id = $1 and rater_account_id = $2 and target_role = $3`,
            [errand.id, input.accountId, input.targetRole],
          )
          if (existing.rows[0]) {
            throw new ApiError(
              "CONFLICT",
              "You have already submitted a rating for this role on this errand.",
              409,
            )
          }

          const inserted = await transaction.query<{ id: string }>(
            `insert into errands.errand_ratings
               (errand_id, rater_account_id, target_account_id, target_role, rating, comment)
             values ($1, $2, $3, $4, $5, $6)
             returning id`,
            [
              errand.id,
              input.accountId,
              target.targetAccountId,
              input.targetRole,
              input.rating,
              comment,
            ],
          )
          const ratingId = inserted.rows[0]?.id
          if (!ratingId) {
            throw new ApiError("INTERNAL_ERROR", "The rating could not be created.", 500)
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: COMMERCE_RATING_AUDIT_ACTIONS.submitted,
            targetType: "commerce_rating",
            targetId: ratingId,
            afterSummary: {
              contextType: "errand",
              contextId: errand.id,
              raterRole: target.raterRole,
              targetRole: input.targetRole,
              targetAccountId: target.targetAccountId,
              rating: input.rating,
              hasComment: comment !== null,
              status: "SUBMITTED",
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          await appendOutbox(transaction.client, {
            eventType: "commerce.rating_submitted",
            aggregateType: "commerce_rating",
            aggregateId: ratingId,
            payload: {
              ratingId,
              contextType: "errand",
              contextId: errand.id,
              raterAccountId: input.accountId,
              raterRole: target.raterRole,
              targetAccountId: target.targetAccountId,
              targetRole: input.targetRole,
              rating: input.rating,
              status: "SUBMITTED",
            },
          })

          await this.revealDueErrandRatings(transaction, input, errand.id)
          return await this.loadErrandRatingDetail(transaction, ratingId, input.accountId)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async postErrandRatingResponse(
    input: PostErrandRatingResponseInput,
  ): Promise<CommerceRatingResponse> {
    const bodyValidation = normaliseCommerceRatingResponseBody(input.body)
    if (!bodyValidation.ok) {
      throw new ApiError("VALIDATION_FAILED", bodyValidation.message, 400)
    }
    const body = bodyValidation.value
    const ratingId = input.ratingId.trim()
    if (!UUID_PATTERN.test(ratingId)) {
      throw new ApiError("NOT_FOUND", "The rating was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<RatingDetailRow>(
            `${RATING_SELECT}
              where r.id = $1
                and (
                  r.rater_account_id = $2
                  or r.target_account_id = $2
                  or exists (
                    select 1 from errands.errand_requests e
                     where e.id = r.errand_id
                       and (
                         e.requester_account_id = $2
                         or e.assigned_provider_account_id = $2
                       )
                  )
                )`,
            [ratingId, input.accountId],
          )
          const rating = result.rows[0]
          if (!rating) {
            throw new ApiError("NOT_FOUND", "The rating was not found.", 404)
          }
          if (rating.target_account_id !== input.accountId) {
            throw new ApiError("FORBIDDEN", "Only the rated party can respond to this rating.", 403)
          }
          if (rating.status !== "REVEALED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a revealed rating can be answered.",
              409,
            )
          }
          if (rating.response_id !== null) {
            throw new ApiError(
              "CONFLICT",
              "A response has already been posted for this rating.",
              409,
            )
          }

          const inserted = await transaction.query<RatingResponseRow>(
            `insert into errands.errand_rating_responses
               (rating_id, responder_account_id, body)
             values ($1, $2, $3)
             returning id, rating_id, responder_account_id, body, created_at`,
            [rating.id, input.accountId, body],
          )
          const response = inserted.rows[0]
          if (!response) {
            throw new ApiError("INTERNAL_ERROR", "The response could not be created.", 500)
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: COMMERCE_RATING_AUDIT_ACTIONS.responsePosted,
            targetType: "commerce_rating_response",
            targetId: response.id,
            afterSummary: {
              ratingId: rating.id,
              contextType: "errand",
              contextId: rating.errand_id,
              responderAccountId: input.accountId,
              bodyLength: body.length,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          await appendOutbox(transaction.client, {
            eventType: "commerce.rating_response_posted",
            aggregateType: "commerce_rating_response",
            aggregateId: response.id,
            payload: {
              responseId: response.id,
              ratingId: rating.id,
              contextType: "errand",
              contextId: rating.errand_id,
              raterAccountId: rating.rater_account_id,
              targetAccountId: rating.target_account_id,
              responderAccountId: input.accountId,
            },
          })
          return toResponse(response)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async getErrandRatingSummary(input: ErrandRatingSummaryInput): Promise<ErrandRatingSummary> {
    const accountId = input.targetAccountId.trim()
    if (!UUID_PATTERN.test(accountId)) {
      throw new ApiError("NOT_FOUND", "The rating summary was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.revealDueErrandRatings(transaction, input, null)
          const result = await transaction.query<SummaryRow>(
            `select target_account_id, target_role, rating_count, rating_average
               from errands.public_errand_rating_summary(array[$1::uuid])`,
            [accountId],
          )
          return errandRatingSummarySchema.parse({
            accountId,
            asRequester: aggregateOf(result.rows, "requester"),
            asRider: aggregateOf(result.rows, "rider"),
          })
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  /**
   * Exact count and integer rating sum of revealed, non-moderated errand
   * ratings where this account was the rated rider.
   */
  async getRiderRatingStats(
    input: ErrandActor & { readonly riderAccountId: string },
  ): Promise<ErrandRiderRatingStats> {
    const riderAccountId = input.riderAccountId.trim()
    if (riderAccountId !== input.accountId || !UUID_PATTERN.test(riderAccountId)) {
      throw new ApiError("NOT_FOUND", "The rider rating aggregate was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.revealDueErrandRatings(transaction, input, null)
          const result = await transaction.query<{
            rating_count: number | string
            rating_sum: string
          }>(
            `select count(*)::int as rating_count,
                    coalesce(sum(rating), 0)::bigint::text as rating_sum
               from errands.errand_ratings
              where target_account_id = $1::uuid
                and target_role = 'rider'
                and status = 'REVEALED'`,
            [riderAccountId],
          )
          const row = result.rows[0]
          return {
            ratingCount: Number(row?.rating_count ?? 0),
            ratingSum: Number(row?.rating_sum ?? "0"),
          }
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  async moderateErrandRating(
    input: ModerateErrandRatingInput,
  ): Promise<ReturnType<typeof commerceRatingSchema.parse>> {
    const reasonValidation = normaliseCommerceRatingModerationReason(input.reason)
    if (!reasonValidation.ok) {
      throw new ApiError("VALIDATION_FAILED", reasonValidation.message, 400)
    }
    const reason = reasonValidation.value
    const ratingId = input.ratingId.trim()
    if (!UUID_PATTERN.test(ratingId)) {
      throw new ApiError("NOT_FOUND", "The rating was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<RatingModerationRow>(
            `select id, errand_id, rater_account_id, rater_role, target_account_id,
                    target_role, rating, comment, status, created_at, revealed_at,
                    moderated_at, moderation_reason, previous_status, changed
               from errands.moderate_errand_rating($1, $2, $3)`,
            [input.userId, ratingId, reason],
          )
          const row = result.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The rating was not found.", 404)
          }
          if (row.changed) {
            await appendAudit(transaction.client, {
              actorType: "user",
              actorId: input.userId,
              actorAudience: input.context.audience,
              environment: input.context.environment,
              action: COMMERCE_RATING_AUDIT_ACTIONS.moderated,
              targetType: "commerce_rating",
              targetId: row.id,
              beforeSummary: { status: row.previous_status },
              afterSummary: {
                status: row.status,
                contextType: "errand",
                contextId: row.errand_id,
                raterRole: row.rater_role,
                targetRole: row.target_role,
                rating: Number(row.rating),
              },
              reason,
              capability: "admin.dispute.resolve",
              ip: input.context.ip,
              userAgent: input.context.userAgent,
              correlationId: input.context.correlationId,
            })
            await appendOutbox(transaction.client, {
              eventType: "commerce.rating_moderated",
              aggregateType: "commerce_rating",
              aggregateId: row.id,
              payload: {
                ratingId: row.id,
                contextType: "errand",
                contextId: row.errand_id,
                raterAccountId: row.rater_account_id,
                raterRole: row.rater_role,
                targetAccountId: row.target_account_id,
                targetRole: row.target_role,
                status: row.status,
              },
            })
          }
          return toRating(row)
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }

  private async loadPartyErrand(
    transaction: TransactionContext,
    errandId: string,
    accountId: string,
  ): Promise<ErrandPartiesRow> {
    const result = await transaction.query<ErrandPartiesRow>(
      `select id, requester_account_id, assigned_provider_account_id,
              status, completed_at, now() as at
         from errands.errand_rating_context($1::uuid)
        where requester_account_id = $2
           or assigned_provider_account_id = $2`,
      [errandId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
    return row
  }

  private async loadErrandRatingDetail(
    transaction: TransactionContext,
    ratingId: string,
    accountId: string,
  ): Promise<CommerceRatingDetail> {
    const result = await transaction.query<RatingDetailRow>(
      `${RATING_SELECT}
        where r.id = $1
          and (r.rater_account_id = $2 or r.target_account_id = $2)`,
      [ratingId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The rating was not found.", 404)
    return toRatingDetail(row)
  }

  private async revealDueErrandRatings(
    transaction: TransactionContext,
    input: ErrandActor,
    errandId: string | null,
  ): Promise<void> {
    const result =
      errandId === null
        ? await transaction.query<RatingRevealRow>(
            `select rating_id, errand_id, rater_account_id, rater_role,
                    target_account_id, target_role, revealed_at, trigger_reason
               from errands.reveal_all_due_errand_ratings()`,
          )
        : await transaction.query<RatingRevealRow>(
            `select rating_id, errand_id, rater_account_id, rater_role,
                    target_account_id, target_role, revealed_at, trigger_reason
               from errands.reveal_due_errand_ratings($1::uuid)`,
            [errandId],
          )
    for (const row of result.rows) {
      const revealedAt = toIso(row.revealed_at)
      await appendAudit(transaction.client, {
        actorType: "system",
        actorId: SYSTEM_ACTOR_ID,
        actorAudience: "system",
        environment: input.context.environment,
        action: COMMERCE_RATING_AUDIT_ACTIONS.revealed,
        targetType: "commerce_rating",
        targetId: row.rating_id,
        beforeSummary: { status: "SUBMITTED" },
        afterSummary: {
          status: "REVEALED",
          contextType: "errand",
          contextId: row.errand_id,
          raterRole: row.rater_role,
          targetRole: row.target_role,
          triggerReason: row.trigger_reason,
          revealedAt,
        },
        correlationId: input.context.correlationId,
      })
      await appendOutbox(transaction.client, {
        eventType: "commerce.rating_revealed",
        aggregateType: "commerce_rating",
        aggregateId: row.rating_id,
        payload: {
          ratingId: row.rating_id,
          contextType: "errand",
          contextId: row.errand_id,
          raterAccountId: row.rater_account_id,
          raterRole: row.rater_role,
          targetAccountId: row.target_account_id,
          targetRole: row.target_role,
          triggerReason: row.trigger_reason,
          revealedAt,
        },
      })
    }
  }
}
