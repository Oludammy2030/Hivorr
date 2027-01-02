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
import {
  createPortfolioItemRequest,
  portfolioMediaUploadRequest,
  updatePortfolioItemRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesPortfolioService, entityEtag } from "../modules/services"

/**
 * Portfolio and public-media API (EP-03-024).
 *
 * Owners manage private drafts and published items; publication requires the
 * `services.service.publish` capability (active Offer + approved identity and
 * trade). Media is uploaded only to the public-media bucket under the caller's
 * owned prefix. Public routes return an explicit allowlist with no account,
 * evidence, contract or message data.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("services/portfolio")
@Audience("app")
export class ServicesPortfolioController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.portfolio")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesPortfolioService) private readonly portfolio: ServicesPortfolioService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async listMine(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.portfolio.listMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
    })
  }

  @Post()
  @HttpCode(201)
  async create(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(createPortfolioItemRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.portfolio.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      title: input.title,
      description: input.description,
      mediaKey: input.mediaKey,
      professionId: input.professionId,
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post("media-upload")
  @HttpCode(201)
  async beginMediaUpload(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(portfolioMediaUploadRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.portfolio.beginMediaUpload({
      accountId: session.accountId,
      userId: session.userId,
      context,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    })
  }

  @Get("public/professionals/:accountId")
  async listPublicForProfessional(
    @Param("accountId") professionalAccountId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.portfolio.listPublicForProfessional({
      accountId: session.accountId,
      userId: session.userId,
      context,
      professionalAccountId,
    })
  }

  @Get("public/:id")
  async getPublicItem(@Param("id") portfolioItemId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.portfolio.getPublicItem({
      accountId: session.accountId,
      userId: session.userId,
      context,
      portfolioItemId,
    })
  }

  @Get(":id")
  async getMine(@Param("id") portfolioItemId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.portfolio.getMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
      portfolioItemId,
    })
  }

  @Patch(":id")
  async update(
    @Param("id") portfolioItemId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updatePortfolioItemRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.portfolio.update({
      accountId: session.accountId,
      userId: session.userId,
      context,
      portfolioItemId,
      title: input.title,
      description: input.description,
      mediaKey: input.mediaKey,
      professionId: input.professionId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/publish")
  @HttpCode(200)
  async publish(
    @Param("id") portfolioItemId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.portfolio.publish({
      accountId: session.accountId,
      userId: session.userId,
      context,
      portfolioItemId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/unpublish")
  @HttpCode(200)
  async unpublish(
    @Param("id") portfolioItemId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.portfolio.unpublish({
      accountId: session.accountId,
      userId: session.userId,
      context,
      portfolioItemId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  @Post(":id/archive")
  @HttpCode(200)
  async archive(
    @Param("id") portfolioItemId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.portfolio.archive({
      accountId: session.accountId,
      userId: session.userId,
      context,
      portfolioItemId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(view.updatedAt))
    return view
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many portfolio requests. Try again later.", 429, {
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
