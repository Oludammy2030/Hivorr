import { Inject, Injectable } from "@nestjs/common"
import {
  commerceRatingDetailSchema,
  commerceRatingResponseSchema,
  commerceRatingSchema,
  commerceRatingsViewSchema,
  marketRatingSummarySchema,
  type CommerceRatingDetail,
  type CommerceRatingResponse,
  type CommerceRatingsView,
  type CommerceRatingStatus,
  type MarketRatingSummary,
  type OrderStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  COMMERCE_RATING_AUDIT_ACTIONS,
  CommerceRatingValidationError,
  availableOrderRatingRoles,
  commerceRatingWindowClosesAt,
  isCommerceRatingWindowOpen,
  isValidCommerceRating,
  normaliseCommerceRatingComment,
  normaliseCommerceRatingModerationReason,
  normaliseCommerceRatingResponseBody,
  resolveOrderRatingTarget,
} from "../../domain/commerce-ratings"
import { appendAudit, appendOutbox } from "../platform"
import type { MarketActor } from "./actor"
import { mapMarketError } from "./errors"

/**
 * Order buyer/seller/rider ratings (EP-04-040, D-04-09).
 *
 * Reuses the EP-03 double-blind pattern on module-owned `market.order_ratings`
 * / `market.order_rating_responses` tables: buyer↔seller and buyer↔rider only,
 * completed orders within the 14-day window, one rating per rater per target
 * role, pair-specific reveal when both sides submit or the window closes,
 * immutable submitted content/response, moderation with reason/audit and
 * server-computed aggregates from revealed non-moderated ratings only.
 * Ratings never feed dispatch, matching, search or ranking.
 */
export interface OrderRatingsInput extends MarketActor {
  readonly orderId: string
}

export interface SubmitOrderRatingInput extends MarketActor {
  readonly orderId: string
  readonly targetRole: string
  readonly rating: number
  readonly comment?: string | undefined
}

export interface PostOrderRatingResponseInput extends MarketActor {
  readonly ratingId: string
  readonly body: string
}

export interface MarketRatingSummaryInput extends MarketActor {
  readonly targetAccountId: string
}

export interface RiderRatingStats {
  readonly ratingCount: number
  readonly ratingSum: number
}

export interface ModerateOrderRatingInput extends MarketActor {
  readonly ratingId: string
  readonly reason: string
}

interface OrderPartiesRow {
  id: string
  buyer_account_id: string
  seller_account_id: string
  rider_account_id: string | null
  status: OrderStatus
  completed_at: string | Date | null
  at: string | Date
}

interface RatingDetailRow {
  id: string
  order_id: string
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
  order_id: string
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
  order_id: string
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
  select r.id, r.order_id, r.rater_account_id, r.rater_role,
         r.target_account_id, r.target_role, r.rating, r.comment,
         r.status, r.created_at, r.revealed_at, r.moderated_at,
         r.moderation_reason,
         rr.id as response_id, rr.rating_id as response_rating_id,
         rr.responder_account_id as response_responder_account_id,
         rr.body as response_body, rr.created_at as response_created_at
    from market.order_ratings r
    left join market.order_rating_responses rr on rr.rating_id = r.id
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
    contextType: "order",
    contextId: row.order_id,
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
    contextType: "order",
    contextId: row.order_id,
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
  role: "seller" | "rider" | "buyer",
): { readonly ratingCount: number; readonly ratingAverage: number | null } {
  const row = rows.find((entry) => entry.target_role === role)
  if (!row) return { ratingCount: 0, ratingAverage: null }
  return {
    ratingCount: Number(row.rating_count),
    ratingAverage: row.rating_average === null ? null : Number(row.rating_average),
  }
}

@Injectable()
export class MarketRatingsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listOrderRatings(input: OrderRatingsInput): Promise<CommerceRatingsView> {
    const orderId = input.orderId.trim()
    if (!UUID_PATTERN.test(orderId)) {
      throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await this.loadPartyOrder(transaction, orderId, input.accountId, false)
          await this.revealDueOrderRatings(transaction, input, orderId)
          const rows = await transaction.query<RatingDetailRow>(
            `${RATING_SELECT}
              where r.order_id = $1
                and (
                  r.rater_account_id = $2
                  or (r.target_account_id = $2 and r.status = 'REVEALED')
                )
              order by r.created_at asc, r.id asc`,
            [orderId, input.accountId],
          )
          const details = rows.rows.map(toRatingDetail)
          const myRatings = details.filter((rating) => rating.raterAccountId === input.accountId)
          const receivedRatings = details.filter(
            (rating) => rating.targetAccountId === input.accountId && rating.status === "REVEALED",
          )
          const completedAt = toIsoNullable(order.completed_at)
          const now = toIso(order.at)
          const windowOpen =
            order.status === "COMPLETED" &&
            completedAt !== null &&
            isCommerceRatingWindowOpen({ completedAt, now })
          const availableTargetRoles = windowOpen
            ? availableOrderRatingRoles({
                accountId: input.accountId,
                buyerAccountId: order.buyer_account_id,
                sellerAccountId: order.seller_account_id,
                riderAccountId: order.rider_account_id,
                existingTargetRoles: myRatings.map((rating) => rating.targetRole),
              })
            : []
          return commerceRatingsViewSchema.parse({
            contextType: "order",
            contextId: order.id,
            contextStatus: order.status,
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
      mapMarketError(error)
    }
  }

  async submitOrderRating(input: SubmitOrderRatingInput): Promise<CommerceRatingDetail> {
    if (!isValidCommerceRating(input.rating)) {
      throw new ApiError("VALIDATION_FAILED", "A rating must be an integer from 1 to 5.", 400)
    }
    const commentValidation = normaliseCommerceRatingComment(input.comment)
    if (!commentValidation.ok) {
      throw new ApiError("VALIDATION_FAILED", commentValidation.message, 400)
    }
    const comment = commentValidation.value
    const orderId = input.orderId.trim()
    if (!UUID_PATTERN.test(orderId)) {
      throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const order = await this.loadPartyOrder(transaction, orderId, input.accountId, true)
          if (order.status !== "COMPLETED" || order.completed_at === null) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a completed order can be rated.",
              409,
            )
          }
          const completedAt = toIso(order.completed_at)
          if (!isCommerceRatingWindowOpen({ completedAt, now: toIso(order.at) })) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The rating window for this order has closed.",
              409,
            )
          }

          let target: ReturnType<typeof resolveOrderRatingTarget>
          try {
            target = resolveOrderRatingTarget({
              accountId: input.accountId,
              buyerAccountId: order.buyer_account_id,
              sellerAccountId: order.seller_account_id,
              riderAccountId: order.rider_account_id,
              targetRole: input.targetRole,
            })
          } catch (error) {
            if (error instanceof CommerceRatingValidationError) {
              throw new ApiError("VALIDATION_FAILED", error.message, 400)
            }
            throw error
          }

          const existing = await transaction.query<{ id: string }>(
            `select id from market.order_ratings
              where order_id = $1 and rater_account_id = $2 and target_role = $3`,
            [order.id, input.accountId, input.targetRole],
          )
          if (existing.rows[0]) {
            throw new ApiError(
              "CONFLICT",
              "You have already submitted a rating for this role on this order.",
              409,
            )
          }

          const inserted = await transaction.query<{ id: string }>(
            `insert into market.order_ratings
               (order_id, rater_account_id, target_account_id, target_role, rating, comment)
             values ($1, $2, $3, $4, $5, $6)
             returning id`,
            [
              order.id,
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
              contextType: "order",
              contextId: order.id,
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
              contextType: "order",
              contextId: order.id,
              raterAccountId: input.accountId,
              raterRole: target.raterRole,
              targetAccountId: target.targetAccountId,
              targetRole: input.targetRole,
              rating: input.rating,
              status: "SUBMITTED",
            },
          })

          await this.revealDueOrderRatings(transaction, input, order.id)
          return await this.loadOrderRatingDetail(transaction, ratingId, input.accountId)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async postOrderRatingResponse(
    input: PostOrderRatingResponseInput,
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
                    select 1 from market.orders o
                     where o.id = r.order_id
                       and (
                         o.buyer_account_id = $2
                         or o.seller_account_id = $2
                         or o.rider_account_id = $2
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
            `insert into market.order_rating_responses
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
              contextType: "order",
              contextId: rating.order_id,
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
              contextType: "order",
              contextId: rating.order_id,
              raterAccountId: rating.rater_account_id,
              targetAccountId: rating.target_account_id,
              responderAccountId: input.accountId,
            },
          })
          return toResponse(response)
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  async getMarketRatingSummary(input: MarketRatingSummaryInput): Promise<MarketRatingSummary> {
    const accountId = input.targetAccountId.trim()
    if (!UUID_PATTERN.test(accountId)) {
      throw new ApiError("NOT_FOUND", "The rating summary was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.revealDueOrderRatings(transaction, input, null)
          const result = await transaction.query<SummaryRow>(
            `select target_account_id, target_role, rating_count, rating_average
               from market.public_order_rating_summary(array[$1::uuid])`,
            [accountId],
          )
          return marketRatingSummarySchema.parse({
            accountId,
            asSeller: aggregateOf(result.rows, "seller"),
            asRider: aggregateOf(result.rows, "rider"),
            asBuyer: aggregateOf(result.rows, "buyer"),
          })
        },
      )
    } catch (error) {
      mapMarketError(error)
    }
  }

  /**
   * Exact count and integer rating sum of revealed, non-moderated ratings
   * where this account was the rated rider. Used by the rider performance
   * read model so combined order/errand averages are computed without client
   * calculation or rounded-average drift.
   */
  async getRiderRatingStats(
    input: MarketActor & { readonly riderAccountId: string },
  ): Promise<RiderRatingStats> {
    const riderAccountId = input.riderAccountId.trim()
    if (riderAccountId !== input.accountId || !UUID_PATTERN.test(riderAccountId)) {
      throw new ApiError("NOT_FOUND", "The rider rating aggregate was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.revealDueOrderRatings(transaction, input, null)
          const result = await transaction.query<{
            rating_count: number | string
            rating_sum: string
          }>(
            `select count(*)::int as rating_count,
                    coalesce(sum(rating), 0)::bigint::text as rating_sum
               from market.order_ratings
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
      mapMarketError(error)
    }
  }

  async moderateOrderRating(
    input: ModerateOrderRatingInput,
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
            `select id, order_id, rater_account_id, rater_role, target_account_id,
                    target_role, rating, comment, status, created_at, revealed_at,
                    moderated_at, moderation_reason, previous_status, changed
               from market.moderate_order_rating($1, $2, $3)`,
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
                contextType: "order",
                contextId: row.order_id,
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
                contextType: "order",
                contextId: row.order_id,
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
      mapMarketError(error)
    }
  }

  private async loadPartyOrder(
    transaction: TransactionContext,
    orderId: string,
    accountId: string,
    forUpdate: boolean,
  ): Promise<OrderPartiesRow> {
    const result = await transaction.query<OrderPartiesRow>(
      `select id, buyer_account_id, seller_account_id, rider_account_id,
              status, completed_at, now() as at
         from market.orders
        where id = $1
          and (
            buyer_account_id = $2
            or seller_account_id = $2
            or rider_account_id = $2
          )${forUpdate ? "\n        for update" : ""}`,
      [orderId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The order was not found.", 404)
    return row
  }

  private async loadOrderRatingDetail(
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

  private async revealDueOrderRatings(
    transaction: TransactionContext,
    input: MarketActor,
    orderId: string | null,
  ): Promise<void> {
    const result =
      orderId === null
        ? await transaction.query<RatingRevealRow>(
            `select rating_id, order_id, rater_account_id, rater_role,
                    target_account_id, target_role, revealed_at, trigger_reason
               from market.reveal_all_due_order_ratings()`,
          )
        : await transaction.query<RatingRevealRow>(
            `select rating_id, order_id, rater_account_id, rater_role,
                    target_account_id, target_role, revealed_at, trigger_reason
               from market.reveal_due_order_ratings($1::uuid)`,
            [orderId],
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
          contextType: "order",
          contextId: row.order_id,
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
          contextType: "order",
          contextId: row.order_id,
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
