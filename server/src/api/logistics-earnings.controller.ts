import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { earningsListQuerySchema, withdrawRequest } from "../contracts/schemas"
import { FinanceEarningsService } from "../modules/finance"
import { IdentityService, accessToken, requestContext } from "../modules/identity"

/**
 * Rider earnings read API and KYC-gated withdrawal integration (EP-04-032).
 *
 * The caller sees only rider earnings attributed to its own account for released
 * order and errand splits, derived from the release wallet posting and recorded
 * split allocation. Withdrawal delegates to the existing EP-02 payout
 * request/execution path after the logistics lane, identity, KYC and payout
 * destination gates; no client amount, split, balance or party field is trusted.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  withdraw: { windowMs: 15 * 60_000, max: 10 },
} as const

@Controller("logistics/earnings")
@Audience("app")
export class LogisticsEarningsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:logistics.earnings")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(FinanceEarningsService) private readonly earnings: FinanceEarningsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async list(@Req() request: FastifyRequest) {
    const query = parseQuery(earningsListQuerySchema, request.query)
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.earnings.listRiderEarnings({
      accountId: session.accountId,
      userId: session.userId,
      from: query.from,
      to: query.to,
      before: query.before,
      beforeId: query.beforeId,
      limit: query.limit,
    })
  }

  @Get("withdrawal-eligibility")
  async eligibility(@Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.earnings.getRiderWithdrawalEligibility({
      accountId: session.accountId,
      userId: session.userId,
    })
  }

  @Post("withdrawals")
  @HttpCode(201)
  async withdraw(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(withdrawRequest, body)
    const idempotencyKey = requireIdempotencyKey(request)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "withdraw")
    return this.earnings.withdrawRiderEarnings({
      accountId: session.accountId,
      userId: session.userId,
      tier: session.kycTier,
      payoutAccountId: input.payoutAccountId,
      amount: input.amount,
      currency: input.currency,
      idempotencyKey,
      context,
    })
  }

  @Get(":activityRef")
  async detail(@Param("activityRef") activityRef: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.earnings.getRiderActivityEarnings({
      accountId: session.accountId,
      userId: session.userId,
      activityRef,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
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
