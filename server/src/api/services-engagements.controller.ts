import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { requestFingerprint, requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { createEngagementRequest } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesEngagementsService, entityEtag } from "../modules/services"

/**
 * Engagement and contract API (EP-03-020).
 *
 * A Client hires from an accepted application; the server derives parties,
 * amount, currency, milestone schedule and immutable terms snapshot. Reads and
 * mutations are participant-only and non-parties receive not-found semantics.
 * Creation requires an Idempotency-Key header and replays the original result.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("services/engagements")
@Audience("app")
export class ServicesEngagementsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.engagements")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesEngagementsService)
    private readonly engagements: ServicesEngagementsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post()
  @HttpCode(201)
  async create(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(createEngagementRequest, body)
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint("POST", "/v1/services/engagements", body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.engagements.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      applicationId: input.applicationId,
      releaseArrangement: input.releaseArrangement,
      milestones: input.milestones,
      idempotencyKey,
      requestHash,
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Get()
  async listMine(@Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.engagements.listMine({
      accountId: session.accountId,
      userId: session.userId,
    })
  }

  @Get(":id")
  async detail(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.engagements.getDetail({
      accountId: session.accountId,
      userId: session.userId,
      id,
    })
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
    const view = await this.engagements.cancel({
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
      throw new ApiError("RATE_LIMITED", "Too many engagement requests. Try again later.", 429, {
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
