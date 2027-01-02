import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  applicationReviewDecisionRequest,
  createJobRequest,
  jobSearchQuerySchema,
  updateJobRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesApplicationsService, ServicesJobsService, entityEtag } from "../modules/services"

/**
 * Client job posting, lifecycle and application review (EP-03-012).
 *
 * The owning client account always comes from the session. Personal jobs use
 * `services.job.post`; business-backed jobs use `services.job.post.business`
 * (active Hire + approved business lane + authorised representative
 * membership) and reference the account's own business profile. Application
 * lists and review decisions are owner-only and return not-found to everyone
 * else.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("services/jobs")
@Audience("app")
export class ServicesJobsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.jobs")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesJobsService) private readonly jobs: ServicesJobsService,
    @Inject(ServicesApplicationsService)
    private readonly applications: ServicesApplicationsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async search(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const query = parseQuery(jobSearchQuerySchema, request.query)
    return this.jobs.search({
      accountId: session.accountId,
      userId: session.userId,
      context,
      query,
    })
  }

  @Get("mine")
  async listMine(@Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.jobs.listMine({
      accountId: session.accountId,
      userId: session.userId,
    })
  }

  @Get(":id")
  async detail(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.jobs.getDetail({
      accountId: session.accountId,
      userId: session.userId,
      id,
    })
  }

  @Post()
  @HttpCode(201)
  async create(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(createJobRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.jobs.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      businessId: input.businessId,
      title: input.title,
      description: input.description,
      professionId: input.professionId,
      budgetAmount: input.budgetAmount,
      currency: input.currency,
      locationText: input.locationText,
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updateJobRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.jobs.update({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ...input,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/publish")
  @HttpCode(200)
  async publish(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.jobs.publish({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/pause")
  @HttpCode(200)
  async pause(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.jobs.pause({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/resume")
  @HttpCode(200)
  async resume(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.jobs.resume({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/close")
  @HttpCode(200)
  async close(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.jobs.close({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/cancel")
  @HttpCode(200)
  async cancel(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.jobs.cancel({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Get(":id/applications")
  async listApplications(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.applications.listForJob({
      accountId: session.accountId,
      userId: session.userId,
      context,
      jobId: id,
    })
  }

  @Get(":id/applications/:applicationId")
  async getApplication(
    @Param("id") id: string,
    @Param("applicationId") applicationId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.applications.getForJob({
      accountId: session.accountId,
      userId: session.userId,
      context,
      jobId: id,
      applicationId,
    })
  }

  @Post(":id/applications/:applicationId/decision")
  @HttpCode(200)
  async decideApplication(
    @Param("id") id: string,
    @Param("applicationId") applicationId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(applicationReviewDecisionRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.applications.decide({
      accountId: session.accountId,
      userId: session.userId,
      context,
      jobId: id,
      applicationId,
      decision: input.decision,
      reason: input.reason,
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many job requests. Try again later.", 429, {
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
