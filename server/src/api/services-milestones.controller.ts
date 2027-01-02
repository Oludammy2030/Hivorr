import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  clientMilestoneDecisionRequest,
  serviceEvidenceUploadRequest,
  submitDeliverableRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesEvidenceService, ServicesMilestonesService } from "../modules/services"

/**
 * Milestone, deliverable and private delivery-evidence API (EP-03-021).
 *
 * Only the engagement professional submits deliverables and uploads delivery
 * evidence; only the engagement client approves, rejects or requests revision.
 * Non-participants receive not-found. Release eligibility is server-derived
 * from BD-D03 and never accepted from a client; release execution is EP-03-030.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller("services/engagements")
@Audience("app")
export class ServicesMilestonesController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.milestones")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesMilestonesService)
    private readonly milestones: ServicesMilestonesService,
    @Inject(ServicesEvidenceService)
    private readonly evidence: ServicesEvidenceService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get(":id/milestones")
  async list(@Param("id") engagementId: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.milestones.listMilestones({
      accountId: session.accountId,
      userId: session.userId,
      engagementId,
    })
  }

  @Get(":id/milestones/:milestoneId")
  async detail(
    @Param("id") engagementId: string,
    @Param("milestoneId") milestoneId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.milestones.getMilestone({
      accountId: session.accountId,
      userId: session.userId,
      engagementId,
      milestoneId,
    })
  }

  @Post(":id/milestones/:milestoneId/deliverables")
  @HttpCode(201)
  async submitDeliverable(
    @Param("id") engagementId: string,
    @Param("milestoneId") milestoneId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(submitDeliverableRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.milestones.submitDeliverable({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      milestoneId,
      description: input.description,
      evidenceIds: input.evidenceIds,
    })
  }

  @Post(":id/milestones/:milestoneId/decision")
  @HttpCode(200)
  async decideMilestone(
    @Param("id") engagementId: string,
    @Param("milestoneId") milestoneId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(clientMilestoneDecisionRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.milestones.decideMilestone({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      milestoneId,
      decision: input.decision,
      reason: input.reason,
    })
  }

  @Post(":id/evidence")
  @HttpCode(201)
  async uploadEvidence(
    @Param("id") engagementId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(serviceEvidenceUploadRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.evidence.beginUpload({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
    })
  }

  @Get(":id/evidence/:evidenceId/read")
  async readEvidence(
    @Param("id") engagementId: string,
    @Param("evidenceId") evidenceId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.evidence.signedRead({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      evidenceId,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many milestone requests. Try again later.", 429, {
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
