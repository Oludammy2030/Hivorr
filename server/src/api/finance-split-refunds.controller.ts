import { Body, Controller, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { decideSplitRefundRequest, requestSplitRefundRequest } from "../contracts/schemas"
import { CancellationRefundService } from "../modules/finance"
import { IdentityService, accessToken, requestContext } from "../modules/identity"

/**
 * Dual-control split refund/reversal API (EP-04-033).
 *
 * Control-audience session identity only. One operator requests a held full or
 * partial refund or a released-split reversal; a different operator with the
 * approval permission approves or rejects it. Approval executes the atomic
 * ledger/escrow outcome in the same transaction; rejection moves no money.
 * Clients cannot supply a refund on buyer/seller/errand endpoints, and full
 * refund/reversal amounts are server-derived.
 */
const LIMITS = {
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller("control/finance")
export class FinanceSplitRefundsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:finance.split-refunds")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CancellationRefundService) private readonly refunds: CancellationRefundService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post("split-settlements/:id/refunds")
  @HttpCode(201)
  @Audience("control")
  async requestRefund(
    @Param("id") settlementId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(requestSplitRefundRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.refunds.requestSplitRefund({
      actor: {
        accountId: session.accountId,
        userId: session.userId,
        audience: context.audience,
        environment: context.environment,
        ip: context.ip,
        userAgent: context.userAgent,
        correlationId: context.correlationId,
      },
      settlementId,
      outcome: input.outcome,
      buyerRefund: input.buyerRefund,
      sellerPayout: input.sellerPayout,
      riderPayout: input.riderPayout,
      platformFee: input.platformFee,
      reason: input.reason,
    })
  }

  @Post("split-refunds/:id/decide")
  @HttpCode(200)
  @Audience("control")
  async decideRefund(
    @Param("id") requestId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(decideSplitRefundRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.refunds.decideSplitRefund({
      actor: {
        accountId: session.accountId,
        userId: session.userId,
        audience: context.audience,
        environment: context.environment,
        ip: context.ip,
        userAgent: context.userAgent,
        correlationId: context.correlationId,
      },
      requestId,
      decision: input.decision,
      reason: input.reason,
    })
  }

  private async limit(userId: string): Promise<void> {
    const result = await this.limiter.check(`${userId}:write`, LIMITS.write)
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many refund requests. Try again later.", 429, {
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
