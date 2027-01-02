import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { requestFingerprint, requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { fundEngagementRequest, releaseMilestoneRequest } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesEscrowService } from "../modules/services"

/**
 * Services escrow funding, release and statement API (EP-03-030).
 *
 * Funding and release require an Idempotency-Key; the server derives payer,
 * amount and currency from the engagement and milestone. Only the engagement
 * client can fund or trigger a release. The statement is participant-only and
 * derived from ledger postings.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller()
export class ServicesEscrowController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.escrow")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesEscrowService) private readonly escrow: ServicesEscrowService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post("services/engagements/:id/fund")
  @HttpCode(201)
  @Audience("app")
  async fundEngagement(
    @Param("id") engagementId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(fundEngagementRequest, body ?? {})
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint(
      "POST",
      `/v1/services/engagements/${engagementId}/fund`,
      input,
    )
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.escrow.fundEngagement({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      milestoneId: input.milestoneId,
      idempotencyKey,
      requestHash,
    })
  }

  @Post("services/engagements/:id/milestones/:milestoneId/release")
  @HttpCode(200)
  @Audience("app")
  async releaseMilestone(
    @Param("id") engagementId: string,
    @Param("milestoneId") milestoneId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    parseBody(releaseMilestoneRequest, body ?? {})
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint(
      "POST",
      `/v1/services/engagements/${engagementId}/milestones/${milestoneId}/release`,
      {},
    )
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.escrow.releaseMilestone({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      milestoneId,
      idempotencyKey,
      requestHash,
    })
  }

  @Get("services/engagements/:id/escrow")
  @Audience("app")
  async getEscrowStatement(@Param("id") engagementId: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.escrow.getEscrowStatement({
      accountId: session.accountId,
      userId: session.userId,
      engagementId,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many escrow requests. Try again later.", 429, {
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
