import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  changeServiceDisputeStatusRequest,
  decideServiceDisputeOutcomeRequest,
  openServiceDisputeRequest,
  resolveServiceDisputeRequest,
  serviceEvidenceUploadRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesDisputesService } from "../modules/services"

/**
 * Services dispute API (EP-03-032, BD-D03 decided 2026-12-20).
 *
 * Parties open/read their engagement disputes and manage private evidence;
 * non-parties receive not-found semantics. Control operators move procedural
 * status, request a BD-D03 outcome and a second operator approves or rejects it
 * on the existing approval spine. Money moves only after dual-control approval.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller()
export class ServicesDisputesController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.disputes")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesDisputesService) private readonly disputes: ServicesDisputesService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post("services/engagements/:id/disputes")
  @HttpCode(201)
  @Audience("app")
  async openDispute(
    @Param("id") engagementId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(openServiceDisputeRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.openDispute({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      milestoneId: input.milestoneId,
      reason: input.reason,
    })
  }

  @Get("services/engagements/:id/disputes")
  @Audience("app")
  async listEngagementDisputes(@Param("id") engagementId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.listEngagementDisputes({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
    })
  }

  @Get("services/disputes/:id")
  @Audience("app")
  async getDispute(@Param("id") disputeId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.disputes.getDispute({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
    })
  }

  @Post("services/disputes/:id/evidence")
  @HttpCode(201)
  @Audience("app")
  async uploadEvidence(
    @Param("id") disputeId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(serviceEvidenceUploadRequest, body)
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

  @Get("services/disputes/:id/evidence")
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

  @Get("services/disputes/:id/evidence/:evidenceId/read")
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

  @Get("control/services/disputes/:id")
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

  @Post("control/services/disputes/:id/status")
  @HttpCode(200)
  @Audience("control")
  async changeStatus(
    @Param("id") disputeId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(changeServiceDisputeStatusRequest, body)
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

  @Post("control/services/disputes/:id/outcomes")
  @HttpCode(201)
  @Audience("control")
  async requestOutcome(
    @Param("id") disputeId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(resolveServiceDisputeRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.disputes.requestOutcome({
      accountId: session.accountId,
      userId: session.userId,
      context,
      disputeId,
      outcome: input.outcome,
      releaseAmount: input.releaseAmount,
      refundAmount: input.refundAmount,
      reason: input.reason,
    })
  }

  @Post("control/services/disputes/:id/outcomes/:requestId/decide")
  @HttpCode(200)
  @Audience("control")
  async decideOutcome(
    @Param("id") disputeId: string,
    @Param("requestId") requestId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(decideServiceDisputeOutcomeRequest, body)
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
