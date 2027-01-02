import { Controller, Get, Inject, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { riderPerformanceQuerySchema } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { LogisticsRiderPerformanceService } from "../modules/logistics"

/**
 * Caller-only rider performance API (EP-04-041).
 *
 * The rider account is derived from the session; no target rider selector is
 * accepted. Completed-delivery counts/on-time rate derive from server-recorded
 * timestamps, earnings from released ledger postings, and ratings from the
 * D-04-09 revealed non-moderated aggregates. Period and delivery cursor inputs
 * are strictly validated; no address/contact/PII is returned.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
} as const

@Controller("logistics/performance")
@Audience("app")
export class LogisticsPerformanceController {
  private readonly limiter = new FixedWindowRateLimiter("rate:logistics.performance")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LogisticsRiderPerformanceService)
    private readonly performance: LogisticsRiderPerformanceService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async getRiderPerformance(@Req() request: FastifyRequest) {
    const query = parseQuery(riderPerformanceQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.performance.getRiderPerformance({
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
      throw new ApiError("RATE_LIMITED", "Too many performance requests. Try again later.", 429, {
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
