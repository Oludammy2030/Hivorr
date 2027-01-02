import { Controller, Get, Inject, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { requestPoolQuerySchema } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { LogisticsRequestPoolService } from "../modules/logistics"

/**
 * Shared request-pool browse API (EP-04-015).
 *
 * Returns Buy delivery requests ready for dispatch and submitted errands in
 * one allowlisted projection. Capability `logistics.pool.browse` is
 * activity-only per the matrix; this endpoint's service additionally requires
 * approved identity/logistics lanes and KYC tier_1+ before any item is shown.
 * Client ranking, eligibility, distance, radius, fee or provider-authority
 * fields are rejected by the strict query schema.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
} as const

@Controller("logistics/request-pool")
@Audience("app")
export class LogisticsPoolController {
  private readonly limiter = new FixedWindowRateLimiter("rate:logistics.pool")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LogisticsRequestPoolService) private readonly pool: LogisticsRequestPoolService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async browse(@Req() request: FastifyRequest) {
    const query = parseQuery(requestPoolQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    const result = await this.limiter.check(`${session.userId}:read`, LIMITS.read)
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many request-pool requests. Try again later.", 429, {
        "retry-after": String(result.retryAfterSeconds),
      })
    }
    return this.pool.browse({
      accountId: session.accountId,
      userId: session.userId,
      context,
      kind: query.kind,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  private async loadSession(request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    return { session, context }
  }
}
