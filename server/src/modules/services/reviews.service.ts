import { Inject, Injectable } from "@nestjs/common"
import type {
  EngagementStatus,
  RatingSummary,
  Review,
  ReviewDetail,
  ReviewResponse,
  ReviewStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability } from "../../domain/capabilities"
import { loadAdminAuthority, withPlatformAuthority } from "../admin"
import { loadAccessContext } from "../identity"
import { appendAudit, appendOutbox } from "../platform"
import type { ServicesActor } from "./actor"
import {
  isReviewWindowOpen,
  isValidReviewRating,
  normaliseModerationReason,
  normaliseReviewComment,
  normaliseReviewResponseBody,
} from "./domain/reviews"
import { mapServicesError } from "./errors"

export interface EngagementReviewsInput extends ServicesActor {
  readonly engagementId: string
}

export interface SubmitReviewInput extends ServicesActor {
  readonly engagementId: string
  readonly rating: number
  readonly comment?: string | undefined
}

export interface PostReviewResponseInput extends ServicesActor {
  readonly reviewId: string
  readonly body: string
}

export interface RatingSummaryInput extends ServicesActor {
  readonly revieweeAccountId: string
}

export interface ModerateReviewInput extends ServicesActor {
  readonly reviewId: string
  readonly reason: string
}

export interface EngagementReviewsView {
  readonly engagementId: string
  readonly engagementStatus: EngagementStatus
  readonly completedAt: string | null
  readonly reviewWindowClosesAt: string | null
  readonly windowOpen: boolean
  readonly canSubmit: boolean
  readonly myReview: ReviewDetail | null
  readonly counterpartyReview: ReviewDetail | null
}

export const REVIEW_AUDIT_ACTIONS = {
  submitted: "services.review_submitted",
  revealed: "services.review_revealed",
  responsePosted: "services.review_response_posted",
  moderated: "services.review_moderated",
} as const

const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const REVIEW_SELECT = `
  select r.id, r.engagement_id, r.reviewer_account_id, r.reviewee_account_id,
         r.rating, r.comment, r.status, r.created_at, r.revealed_at,
         r.moderated_at, r.moderation_reason,
         rr.id as response_id, rr.review_id as response_review_id,
         rr.responder_account_id as response_responder_account_id,
         rr.body as response_body, rr.created_at as response_created_at
    from services.reviews r
    left join services.review_responses rr on rr.review_id = r.id`

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
  status: EngagementStatus
  completed_at: string | Date | null
  review_window_closes_at: string | Date | null
}

interface ReviewRow {
  id: string
  engagement_id: string
  reviewer_account_id: string
  reviewee_account_id: string
  rating: number | string
  comment: string | null
  status: ReviewStatus
  created_at: string | Date
  revealed_at: string | Date | null
  moderated_at: string | Date | null
  moderation_reason: string | null
  response_id: string | null
  response_review_id: string | null
  response_responder_account_id: string | null
  response_body: string | null
  response_created_at: string | Date | null
}

interface RevealRow {
  review_id: string
  engagement_id: string
  reviewer_account_id: string
  reviewee_account_id: string
  revealed_at: string | Date
  trigger_reason: string
}

interface ResponseRow {
  id: string
  review_id: string
  responder_account_id: string
  body: string
  created_at: string | Date
}

interface ModerationRow {
  id: string
  engagement_id: string
  reviewer_account_id: string
  reviewee_account_id: string
  rating: number | string
  comment: string | null
  status: ReviewStatus
  created_at: string | Date
  revealed_at: string | Date | null
  moderated_at: string | Date | null
  moderation_reason: string | null
  previous_status: ReviewStatus
  changed: boolean
}

interface RatingRow {
  reviewee_account_id: string
  review_count: number | string
  rating_average: number | string | null
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null
  return value instanceof Date ? value.toISOString() : value
}

function toReview(row: {
  id: string
  engagement_id: string
  reviewer_account_id: string
  reviewee_account_id: string
  rating: number | string
  comment: string | null
  status: ReviewStatus
  created_at: string | Date
  revealed_at: string | Date | null
  moderated_at: string | Date | null
  moderation_reason: string | null
}): Review {
  return {
    id: row.id,
    engagementId: row.engagement_id,
    reviewerAccountId: row.reviewer_account_id,
    revieweeAccountId: row.reviewee_account_id,
    rating: Number(row.rating),
    comment: row.comment,
    status: row.status,
    createdAt: toIso(row.created_at) ?? "",
    revealedAt: toIso(row.revealed_at),
    moderatedAt: toIso(row.moderated_at),
    moderationReason: row.moderation_reason,
  }
}

function toReviewDetail(row: ReviewRow): ReviewDetail {
  const response: ReviewResponse | null =
    row.response_id !== null &&
    row.response_review_id !== null &&
    row.response_responder_account_id !== null &&
    row.response_body !== null &&
    row.response_created_at !== null
      ? {
          id: row.response_id,
          reviewId: row.response_review_id,
          responderAccountId: row.response_responder_account_id,
          body: row.response_body,
          createdAt: toIso(row.response_created_at) ?? "",
        }
      : null
  return { ...toReview(row), response }
}

function toResponse(row: ResponseRow): ReviewResponse {
  return {
    id: row.id,
    reviewId: row.review_id,
    responderAccountId: row.responder_account_id,
    body: row.body,
    createdAt: toIso(row.created_at) ?? "",
  }
}

@Injectable()
export class ServicesReviewsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listEngagementReviews(input: EngagementReviewsInput): Promise<EngagementReviewsView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            input.engagementId,
            input.accountId,
            false,
          )
          await this.revealDueReviews(transaction, input, input.engagementId)

          const result = await transaction.query<ReviewRow>(
            `${REVIEW_SELECT}
              where r.engagement_id = $1
              order by r.created_at asc, r.id asc`,
            [input.engagementId],
          )
          const reviews = result.rows.map(toReviewDetail)
          const myReview =
            reviews.find((review) => review.reviewerAccountId === input.accountId) ?? null
          const counterpartyReview =
            reviews.find(
              (review) =>
                review.reviewerAccountId !== input.accountId && review.status === "REVEALED",
            ) ?? null
          const now = new Date().toISOString()
          const windowOpen = isReviewWindowOpen({
            completedAt: toIso(engagement.completed_at),
            reviewWindowClosesAt: toIso(engagement.review_window_closes_at),
            now,
          })
          return {
            engagementId: engagement.id,
            engagementStatus: engagement.status,
            completedAt: toIso(engagement.completed_at),
            reviewWindowClosesAt: toIso(engagement.review_window_closes_at),
            windowOpen,
            canSubmit: engagement.status === "COMPLETED" && windowOpen && myReview === null,
            myReview,
            counterpartyReview,
          }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async submitReview(input: SubmitReviewInput): Promise<ReviewDetail> {
    if (!isValidReviewRating(input.rating)) {
      throw new ApiError("VALIDATION_FAILED", "A rating must be an integer from 1 to 5.", 400)
    }
    const commentValidation = normaliseReviewComment(input.comment)
    if (!commentValidation.ok) {
      throw new ApiError("VALIDATION_FAILED", commentValidation.message, 400)
    }
    const comment = commentValidation.value

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            input.engagementId,
            input.accountId,
            true,
          )
          if (engagement.status !== "COMPLETED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a completed engagement can be reviewed.",
              409,
            )
          }
          const now = new Date().toISOString()
          if (
            !isReviewWindowOpen({
              completedAt: toIso(engagement.completed_at),
              reviewWindowClosesAt: toIso(engagement.review_window_closes_at),
              now,
            })
          ) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "The review window for this engagement has closed.",
              409,
            )
          }

          const existing = await transaction.query<{ id: string }>(
            `select id
               from services.reviews
              where engagement_id = $1 and reviewer_account_id = $2`,
            [input.engagementId, input.accountId],
          )
          if (existing.rows[0]) {
            throw new ApiError(
              "CONFLICT",
              "You have already submitted a review for this engagement.",
              409,
            )
          }

          const revieweeAccountId =
            engagement.client_account_id === input.accountId
              ? engagement.professional_account_id
              : engagement.client_account_id

          const inserted = await transaction.query<{ id: string }>(
            `insert into services.reviews
               (engagement_id, reviewer_account_id, reviewee_account_id, rating, comment)
             values ($1, $2, $3, $4, $5)
             returning id`,
            [input.engagementId, input.accountId, revieweeAccountId, input.rating, comment],
          )
          const reviewId = inserted.rows[0]?.id
          if (!reviewId) {
            throw new ApiError("INTERNAL_ERROR", "The review could not be created.", 500)
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: REVIEW_AUDIT_ACTIONS.submitted,
            targetType: "service_review",
            targetId: reviewId,
            afterSummary: {
              engagementId: input.engagementId,
              revieweeAccountId,
              rating: input.rating,
              hasComment: comment !== null,
              status: "SUBMITTED",
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          await appendOutbox(transaction.client, {
            eventType: "review.submitted",
            aggregateType: "review",
            aggregateId: reviewId,
            payload: {
              reviewId,
              engagementId: input.engagementId,
              reviewerAccountId: input.accountId,
              revieweeAccountId,
              rating: input.rating,
              status: "SUBMITTED",
            },
          })

          await this.revealDueReviews(transaction, input, input.engagementId)

          const detail = await this.loadReviewDetail(transaction, reviewId)
          return detail
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async postReviewResponse(input: PostReviewResponseInput): Promise<ReviewResponse> {
    const bodyValidation = normaliseReviewResponseBody(input.body)
    if (!bodyValidation.ok) {
      throw new ApiError("VALIDATION_FAILED", bodyValidation.message, 400)
    }
    const body = bodyValidation.value
    if (!UUID_PATTERN.test(input.reviewId)) {
      throw new ApiError("NOT_FOUND", "The review was not found.", 404)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const reviewResult = await transaction.query<ReviewRow>(
            `${REVIEW_SELECT}
              where r.id = $1`,
            [input.reviewId],
          )
          const review = reviewResult.rows[0]
          if (!review) {
            throw new ApiError("NOT_FOUND", "The review was not found.", 404)
          }
          const engagement = await transaction.query<{ id: string }>(
            `select id
               from services.engagements
              where id = $1
                and (client_account_id = $2 or professional_account_id = $2)`,
            [review.engagement_id, input.accountId],
          )
          if (!engagement.rows[0]) {
            throw new ApiError("NOT_FOUND", "The review was not found.", 404)
          }
          if (review.reviewee_account_id !== input.accountId) {
            throw new ApiError(
              "FORBIDDEN",
              "Only the reviewed party can respond to this review.",
              403,
            )
          }
          if (review.status !== "REVEALED") {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a revealed review can be answered.",
              409,
            )
          }

          const existing = await transaction.query<{ id: string }>(
            "select id from services.review_responses where review_id = $1",
            [review.id],
          )
          if (existing.rows[0]) {
            throw new ApiError(
              "CONFLICT",
              "A response has already been posted for this review.",
              409,
            )
          }

          const inserted = await transaction.query<ResponseRow>(
            `insert into services.review_responses (review_id, responder_account_id, body)
             values ($1, $2, $3)
             returning id, review_id, responder_account_id, body, created_at`,
            [review.id, input.accountId, body],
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
            action: REVIEW_AUDIT_ACTIONS.responsePosted,
            targetType: "service_review_response",
            targetId: response.id,
            afterSummary: {
              reviewId: review.id,
              engagementId: review.engagement_id,
              bodyLength: body.length,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          await appendOutbox(transaction.client, {
            eventType: "review.response_posted",
            aggregateType: "review_response",
            aggregateId: response.id,
            payload: {
              responseId: response.id,
              reviewId: review.id,
              engagementId: review.engagement_id,
              responderAccountId: input.accountId,
              reviewerAccountId: review.reviewer_account_id,
            },
          })

          return toResponse(response)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async getRatingSummary(input: RatingSummaryInput): Promise<RatingSummary> {
    if (!UUID_PATTERN.test(input.revieweeAccountId)) {
      throw new ApiError("NOT_FOUND", "The rating summary was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.revealDueReviews(transaction, input, null)
          const result = await transaction.query<RatingRow>(
            `select reviewee_account_id, review_count, rating_average
               from services.public_rating_summary(array[$1::uuid])`,
            [input.revieweeAccountId],
          )
          const row = result.rows[0]
          return {
            accountId: input.revieweeAccountId,
            reviewCount: row ? Number(row.review_count) : 0,
            ratingAverage: row && row.rating_average !== null ? Number(row.rating_average) : null,
          }
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  async moderateReview(input: ModerateReviewInput): Promise<Review> {
    const reasonValidation = normaliseModerationReason(input.reason)
    if (!reasonValidation.ok) {
      throw new ApiError("VALIDATION_FAILED", reasonValidation.message, 400)
    }
    const reason = reasonValidation.value
    if (!UUID_PATTERN.test(input.reviewId)) {
      throw new ApiError("NOT_FOUND", "The review was not found.", 404)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await loadAccessContext(transaction.client, {
            accountId: input.accountId,
            userId: input.userId,
            audience: input.context.audience,
            environment: input.context.environment,
          })
          const authority = await loadAdminAuthority(transaction.client, input.userId)
          const decision = evaluateCapability(
            withPlatformAuthority(access, authority),
            "admin.dispute.resolve",
          )
          if (!decision.allowed) {
            throw new ApiError("FORBIDDEN", "You do not have permission to moderate reviews.", 403)
          }

          const result = await transaction.query<ModerationRow>(
            `select id, engagement_id, reviewer_account_id, reviewee_account_id,
                    rating, comment, status, created_at, revealed_at, moderated_at,
                    moderation_reason, previous_status, changed
               from services.moderate_review($1, $2, $3)`,
            [input.userId, input.reviewId, reason],
          )
          const row = result.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The review was not found.", 404)
          }

          if (row.changed) {
            await appendAudit(transaction.client, {
              actorType: "user",
              actorId: input.userId,
              actorAudience: input.context.audience,
              environment: input.context.environment,
              action: REVIEW_AUDIT_ACTIONS.moderated,
              targetType: "service_review",
              targetId: row.id,
              beforeSummary: { status: row.previous_status },
              afterSummary: {
                status: row.status,
                engagementId: row.engagement_id,
                revieweeAccountId: row.reviewee_account_id,
                rating: Number(row.rating),
              },
              reason,
              capability: "admin.dispute.resolve",
              ip: input.context.ip,
              userAgent: input.context.userAgent,
              correlationId: input.context.correlationId,
            })

            await appendOutbox(transaction.client, {
              eventType: "review.moderated",
              aggregateType: "review",
              aggregateId: row.id,
              payload: {
                reviewId: row.id,
                engagementId: row.engagement_id,
                reviewerAccountId: row.reviewer_account_id,
                revieweeAccountId: row.reviewee_account_id,
                status: row.status,
              },
            })
          }

          return toReview(row)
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
    forUpdate: boolean,
  ): Promise<EngagementRow> {
    const result = await transaction.query<EngagementRow>(
      `select id, client_account_id, professional_account_id, status,
              completed_at, review_window_closes_at
         from services.engagements
        where id = $1
          and (client_account_id = $2 or professional_account_id = $2)${forUpdate ? "\n        for update" : ""}`,
      [engagementId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    return row
  }

  private async loadReviewDetail(
    transaction: TransactionContext,
    reviewId: string,
  ): Promise<ReviewDetail> {
    const result = await transaction.query<ReviewRow>(
      `${REVIEW_SELECT}
        where r.id = $1`,
      [reviewId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The review was not found.", 404)
    return toReviewDetail(row)
  }

  private async revealDueReviews(
    transaction: TransactionContext,
    input: ServicesActor,
    engagementId: string | null,
  ): Promise<void> {
    const result = await transaction.query<RevealRow>(
      `select review_id, engagement_id, reviewer_account_id, reviewee_account_id,
              revealed_at, trigger_reason
         from services.reveal_due_reviews($1::uuid)`,
      [engagementId],
    )
    for (const row of result.rows) {
      const revealedAt = toIso(row.revealed_at) ?? new Date().toISOString()
      await appendAudit(transaction.client, {
        actorType: "system",
        actorId: SYSTEM_ACTOR_ID,
        actorAudience: "system",
        environment: input.context.environment,
        action: REVIEW_AUDIT_ACTIONS.revealed,
        targetType: "service_review",
        targetId: row.review_id,
        beforeSummary: { status: "SUBMITTED" },
        afterSummary: {
          status: "REVEALED",
          engagementId: row.engagement_id,
          triggerReason: row.trigger_reason,
          revealedAt,
        },
        correlationId: input.context.correlationId,
      })
      await appendOutbox(transaction.client, {
        eventType: "review.revealed",
        aggregateType: "review",
        aggregateId: row.review_id,
        payload: {
          reviewId: row.review_id,
          engagementId: row.engagement_id,
          reviewerAccountId: row.reviewer_account_id,
          revieweeAccountId: row.reviewee_account_id,
          triggerReason: row.trigger_reason,
          revealedAt,
        },
      })
    }
  }
}
