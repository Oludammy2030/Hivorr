import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  changeCommerceDisputeStatusRequest,
  commerceDisputeEvidenceUploadRequest,
  decideCommerceDisputeOutcomeRequest,
  listCommerceDisputesQuerySchema,
  openCommerceDisputeRequest,
  requestCommerceDisputeOutcomeRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { CommerceDisputeService } from "../modules/admin"

/**
 * Commerce and errand dispute API (EP-04-034, D-04-06/D-04-10).
 *
 * Parties open/read their order or errand dispute and its private evidence;
 * non-parties receive not-found. Control operators read on the existing admin
 * spine, move procedural statuses, and request/decide dual-control outcomes
 * limited to full release, full refund or a conserved partial refund.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller()
export class CommerceDisputesController {
  private readonly limiter = new FixedWindowRateLimiter("rate:commerce.disputes")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CommerceDisputeService) private readonly disputes: CommerceDisputeService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post("market/orders/:id/disputes")
  @HttpCode(201)
  @Audience("app")
  async openOrderDispute(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(openCommerceDisputeRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.openDispute({
      accountId: session.accountId,
      userId: session.userId,
      context,
      activityId: "market.buy",
      activityRef: orderId,
      reason: input.reason,
    })
  }

  @Get("market/orders/:id/disputes")
  @Audience("app")
  async listOrderDisputes(@Param("id") orderId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.listPartyDisputes({
      accountId: session.accountId,
      userId: session.userId,
      context,
      activityId: "market.buy",
      activityRef: orderId,
    })
  }

  @Post("errands/:id/disputes")
  @HttpCode(201)
  @Audience("app")
  async openErrandDispute(
    @Param("id") errandId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(openCommerceDisputeRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.openDispute({
      accountId: session.accountId,
      userId: session.userId,
      context,
      activityId: "errands.request",
      activityRef: errandId,
      reason: input.reason,
    })
  }

  @Get("errands/:id/disputes")
  @Audience("app")
  async listErrandDisputes(@Param("id") errandId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.listPartyDisputes({
      accountId: session.accountId,
      userId: session.userId,
      context,
      activityId: "errands.request",
      activityRef: errandId,
    })
  }

  @Get("disputes/:id")
  @Audience("app")
  async getDispute(@Param("id") disputeId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.getPartyDispute({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
    })
  }

  @Post("disputes/:id/evidence")
  @HttpCode(201)
  @Audience("app")
  async uploadEvidence(
    @Param("id") disputeId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(commerceDisputeEvidenceUploadRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.beginEvidenceUpload({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
    })
  }

  @Get("disputes/:id/evidence")
  @Audience("app")
  async listEvidence(@Param("id") disputeId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.listEvidence({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
    })
  }

  @Get("disputes/:id/evidence/:evidenceId/read")
  @Audience("app")
  async readEvidence(
    @Param("id") disputeId: string,
    @Param("evidenceId") evidenceId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.signedEvidenceRead({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
      evidenceId,
    })
  }

  @Get("control/disputes")
  @Audience("control")
  async listControlDisputes(@Query() query: unknown, @Req() request: FastifyRequest) {
    const input = parseQuery(listCommerceDisputesQuerySchema, query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.listControlDisputes({
      accountId: session.accountId,
      userId: session.userId,
      context,
      activityId: input.activityId,
      activityRef: input.activityRef,
      status: input.status,
      limit: input.limit,
    })
  }

  @Get("control/disputes/:id")
  @Audience("control")
  async getControlDispute(@Param("id") disputeId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.getControlDispute({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
    })
  }

  @Post("control/disputes/:id/status")
  @HttpCode(200)
  @Audience("control")
  async changeStatus(
    @Param("id") disputeId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(changeCommerceDisputeStatusRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.changeStatus({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
      status: input.status,
      reason: input.reason,
    })
  }

  @Post("control/disputes/:id/outcomes")
  @HttpCode(201)
  @Audience("control")
  async requestOutcome(
    @Param("id") disputeId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(requestCommerceDisputeOutcomeRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.requestOutcome({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
      outcome: input.outcome,
      buyerRefund: input.buyerRefund,
      sellerPayout: input.sellerPayout,
      riderPayout: input.riderPayout,
      platformFee: input.platformFee,
      reason: input.reason,
    })
  }

  @Post("control/disputes/:id/outcomes/:requestId/decide")
  @HttpCode(200)
  @Audience("control")
  async decideOutcome(
    @Param("id") disputeId: string,
    @Param("requestId") requestId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(decideCommerceDisputeOutcomeRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.decideOutcome({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
      requestId,
      decision: input.decision,
      reason: input.reason,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many dispute requests. Try again later.", 429, {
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
