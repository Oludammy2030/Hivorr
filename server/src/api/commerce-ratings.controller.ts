import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  createCommerceRatingRequest,
  createCommerceRatingResponseRequest,
  moderateCommerceRatingRequest,
} from "../contracts/schemas"
import { ErrandsRatingsService } from "../modules/errands"
import { MarketRatingsService } from "../modules/market"
import { IdentityService, accessToken, requestContext } from "../modules/identity"

/**
 * Commerce and errand ratings API (EP-04-040, D-04-09).
 *
 * Parties rate completed orders/errands within the 14-day window under the
 * pair matrix (buyer↔seller, buyer↔rider, requester↔rider), read visible
 * double-blind state, post one immutable response after reveal, and read
 * server-computed aggregates. Control operators moderate with a reason and
 * admin.dispute.resolve. No private evidence, contact or address data is
 * accepted in rating text; ratings have no dispatch or ranking effect.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller()
export class CommerceRatingsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:commerce.ratings")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketRatingsService) private readonly marketRatings: MarketRatingsService,
    @Inject(ErrandsRatingsService) private readonly errandRatings: ErrandsRatingsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("market/orders/:id/ratings")
  @Audience("app")
  async listOrderRatings(@Param("id") orderId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.marketRatings.listOrderRatings({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
    })
  }

  @Post("market/orders/:id/ratings")
  @HttpCode(201)
  @Audience("app")
  async submitOrderRating(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createCommerceRatingRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.marketRatings.submitOrderRating({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
      targetRole: input.targetRole,
      rating: input.rating,
      comment: input.comment,
    })
  }

  @Post("market/ratings/:ratingId/response")
  @HttpCode(201)
  @Audience("app")
  async respondToOrderRating(
    @Param("ratingId") ratingId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createCommerceRatingResponseRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.marketRatings.postOrderRatingResponse({
      accountId: session.accountId,
      userId: session.userId,
      context,
      ratingId,
      body: input.body,
    })
  }

  @Get("market/ratings/:accountId")
  @Audience("app")
  async getMarketRatingSummary(
    @Param("accountId") accountId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.marketRatings.getMarketRatingSummary({
      accountId: session.accountId,
      userId: session.userId,
      context,
      targetAccountId: accountId,
    })
  }

  @Post("control/market/ratings/:ratingId/moderation")
  @HttpCode(200)
  @Audience("control")
  async moderateOrderRating(
    @Param("ratingId") ratingId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(moderateCommerceRatingRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.marketRatings.moderateOrderRating({
      accountId: session.accountId,
      userId: session.userId,
      context,
      ratingId,
      reason: input.reason,
    })
  }

  @Get("errands/:id/ratings")
  @Audience("app")
  async listErrandRatings(@Param("id") errandId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.errandRatings.listErrandRatings({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
    })
  }

  @Post("errands/:id/ratings")
  @HttpCode(201)
  @Audience("app")
  async submitErrandRating(
    @Param("id") errandId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createCommerceRatingRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.errandRatings.submitErrandRating({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
      targetRole: input.targetRole,
      rating: input.rating,
      comment: input.comment,
    })
  }

  @Post("errands/ratings/:ratingId/response")
  @HttpCode(201)
  @Audience("app")
  async respondToErrandRating(
    @Param("ratingId") ratingId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createCommerceRatingResponseRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.errandRatings.postErrandRatingResponse({
      accountId: session.accountId,
      userId: session.userId,
      context,
      ratingId,
      body: input.body,
    })
  }

  @Get("errands/ratings/:accountId")
  @Audience("app")
  async getErrandRatingSummary(
    @Param("accountId") accountId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.errandRatings.getErrandRatingSummary({
      accountId: session.accountId,
      userId: session.userId,
      context,
      targetAccountId: accountId,
    })
  }

  @Post("control/errands/ratings/:ratingId/moderation")
  @HttpCode(200)
  @Audience("control")
  async moderateErrandRating(
    @Param("ratingId") ratingId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(moderateCommerceRatingRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.errandRatings.moderateErrandRating({
      accountId: session.accountId,
      userId: session.userId,
      context,
      ratingId,
      reason: input.reason,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many rating requests. Try again later.", 429, {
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
