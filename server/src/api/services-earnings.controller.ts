import { Controller, Get, Inject, Param, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { API_CONFIG, type ApiConfig } from "../config"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesFeesService } from "../modules/services"

/**
 * Services earnings read API (EP-03-031, EP-03-033).
 *
 * Returns only the caller's ledger-backed earnings projection and
 * server-computed gross/fee/net summaries, plus the server-side withdrawal
 * eligibility projection. No client calculation is accepted and no other
 * professional's earnings are visible. Withdrawal itself remains the EP-02
 * shared wallet path.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
} as const

@Controller()
export class ServicesEarningsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.earnings")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesFeesService) private readonly fees: ServicesFeesService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("services/earnings")
  @Audience("app")
  async getEarnings(@Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.fees.getEarningsView({
      accountId: session.accountId,
      userId: session.userId,
    })
  }

  @Get("services/earnings/withdrawal-eligibility")
  @Audience("app")
  async getWithdrawalEligibility(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.fees.getWithdrawalEligibility({
      accountId: session.accountId,
      userId: session.userId,
      tier: session.kycTier,
      environment: context.environment,
    })
  }

  @Get("services/engagements/:id/earnings")
  @Audience("app")
  async getEngagementEarnings(@Param("id") engagementId: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.fees.getEngagementEarnings({
      accountId: session.accountId,
      userId: session.userId,
      engagementId,
    })
  }

  private async limit(userId: string): Promise<void> {
    const result = await this.limiter.check(`${userId}:read`, LIMITS.read)
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many earnings requests. Try again later.", 429, {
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
