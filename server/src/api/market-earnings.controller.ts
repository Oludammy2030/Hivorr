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
 * Seller earnings read API and KYC-gated withdrawal integration (EP-04-032).
 *
 * The caller sees only seller earnings attributed to its own account, derived
 * from released split-settlement postings and allocations. Withdrawal delegates
 * to the existing EP-02 payout request/execution path after the seller lane,
 * identity, KYC and payout destination gates; no client amount, split, balance
 * or party field is trusted beyond the withdrawal request contract.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  withdraw: { windowMs: 15 * 60_000, max: 10 },
} as const

@Controller("market/earnings")
@Audience("app")
export class MarketEarningsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.earnings")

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
    return this.earnings.listSellerEarnings({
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
    return this.earnings.getSellerWithdrawalEligibility({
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
    return this.earnings.withdrawSellerEarnings({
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

  @Get(":orderId")
  async detail(@Param("orderId") orderId: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.earnings.getSellerOrderEarnings({
      accountId: session.accountId,
      userId: session.userId,
      orderId,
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
