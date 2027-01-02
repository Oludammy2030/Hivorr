import { Controller, Get, Inject, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { merchantAnalyticsQuerySchema } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketAnalyticsService } from "../modules/market"

/**
 * Seller-only merchant sales analytics API (EP-04-041).
 *
 * The session account owns the reported store; store/account selectors are
 * rejected by the strict query contract. Period and best-seller cursor inputs
 * are server-validated, and all revenue/fee/net/best-seller figures are
 * computed server-side from order records and released ledger postings.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
} as const

@Controller("market/analytics")
@Audience("app")
export class MarketAnalyticsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.analytics")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketAnalyticsService) private readonly analytics: MarketAnalyticsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async getMerchantAnalytics(@Req() request: FastifyRequest) {
    const query = parseQuery(merchantAnalyticsQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.analytics.getMerchantSalesAnalytics({
      accountId: session.accountId,
      userId: session.userId,
      context,
      from: query.from,
      to: query.to,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many analytics requests. Try again later.", 429, {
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
