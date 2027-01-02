import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  createReviewRequest,
  createReviewResponseRequest,
  moderateReviewRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesReviewsService } from "../modules/services"

/**
 * Double-blind review, response, rating summary and moderation API (EP-03-022).
 *
 * Parties review only completed engagements within the 14-day window; the
 * counterparty review stays hidden until both submit or the window closes.
 * Reviews are immutable and responses are single-use and immutable. Moderation
 * is a control-portal action requiring admin.dispute.resolve.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller()
export class ServicesReviewsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.reviews")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesReviewsService) private readonly reviews: ServicesReviewsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("services/engagements/:id/reviews")
  @Audience("app")
  async listEngagementReviews(@Param("id") engagementId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.reviews.listEngagementReviews({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
    })
  }

  @Post("services/engagements/:id/reviews")
  @HttpCode(201)
  @Audience("app")
  async submitReview(
    @Param("id") engagementId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createReviewRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.reviews.submitReview({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      rating: input.rating,
      comment: input.comment,
    })
  }

  @Post("services/reviews/:reviewId/response")
  @HttpCode(201)
  @Audience("app")
  async postReviewResponse(
    @Param("reviewId") reviewId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createReviewResponseRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.reviews.postReviewResponse({
      accountId: session.accountId,
      userId: session.userId,
      context,
      reviewId,
      body: input.body,
    })
  }

  @Get("services/ratings/:accountId")
  @Audience("app")
  async getRatingSummary(
    @Param("accountId") revieweeAccountId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.reviews.getRatingSummary({
      accountId: session.accountId,
      userId: session.userId,
      context,
      revieweeAccountId,
    })
  }

  @Post("control/services/reviews/:reviewId/moderation")
  @HttpCode(200)
  @Audience("control")
  async moderateReview(
    @Param("reviewId") reviewId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(moderateReviewRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.reviews.moderateReview({
      accountId: session.accountId,
      userId: session.userId,
      context,
      reviewId,
      reason: input.reason,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many review requests. Try again later.", 429, {
        "retry-after": String(result.retryAfterSeconds),
      })
    }
  }

  private async loadSession(request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    return { session, context }
  }
}
