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
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { createApplicationRequest, updateApplicationRequest } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesApplicationsService, entityEtag } from "../modules/services"

/**
 * Professional job applications (EP-03-012).
 *
 * Drafting and editing a draft require an active Offer activity; submission
 * requires `services.job.apply` (active Offer + approved identity and trade
 * lanes). The professional account always comes from the session; another
 * account's application returns not-found.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("services")
@Audience("app")
export class ServicesApplicationsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.applications")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesApplicationsService)
    private readonly applications: ServicesApplicationsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post("jobs/:id/applications")
  @HttpCode(201)
  async createForJob(
    @Param("id") jobId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(createApplicationRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.applications.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      jobId,
      coverNote: input.coverNote,
      proposedAmount: input.proposedAmount,
      currency: input.currency,
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Get("applications/mine")
  async listMine(@Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.applications.listMine({
      accountId: session.accountId,
      userId: session.userId,
    })
  }

  @Get("applications/:id")
  async getOwn(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.applications.getOwn({
      accountId: session.accountId,
      userId: session.userId,
      id,
    })
  }

  @Patch("applications/:id")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updateApplicationRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.applications.update({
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

  @Post("applications/:id/submit")
  @HttpCode(200)
  async submit(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.applications.submit({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post("applications/:id/withdraw")
  @HttpCode(200)
  async withdraw(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.applications.withdraw({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many application requests. Try again later.", 429, {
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
