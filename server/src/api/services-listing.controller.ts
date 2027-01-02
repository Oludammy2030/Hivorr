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
  createServiceListingRequest,
  serviceListingSearchQuerySchema,
  updateServiceListingRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesListingService, listingEtag } from "../modules/services"

/**
 * Professional service listings, discovery and search (EP-03-011).
 *
 * The owning account always comes from the session. Drafts are private to the
 * owner; discovery returns the public projection only and excludes the caller's
 * own listings (G0-11 no self-dealing). Mutations re-check the active Offer
 * activity and, for publish, the `services.service.publish` capability
 * (active Offer + approved identity and trade lanes) inside the transaction.
 *
 * `ETag` is returned on listing responses and an optional `If-Match` header on
 * updates and state changes is enforced against the locked row.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("services/listings")
@Audience("app")
export class ServicesListingController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.listing")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesListingService) private readonly listings: ServicesListingService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async search(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const query = parseQuery(serviceListingSearchQuerySchema, request.query)
    return this.listings.search({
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
    return this.listings.listMine({
      accountId: session.accountId,
      userId: session.userId,
    })
  }

  @Get(":id")
  async publicDetail(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { session } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.listings.getPublicDetail({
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
    const input = parseBody(createServiceListingRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.listings.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      title: input.title,
      description: input.description,
      professionId: input.professionId,
      skills: input.skills,
      rateAmount: input.rateAmount,
      currency: input.currency,
    })
    reply.header("etag", listingEtag(view.updatedAt))
    return view
  }

  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updateServiceListingRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.listings.update({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ...input,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", listingEtag(view.updatedAt))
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
    const view = await this.listings.publish({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", listingEtag(view.updatedAt))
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
    const view = await this.listings.pause({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", listingEtag(view.updatedAt))
    return view
  }

  @Post(":id/archive")
  @HttpCode(200)
  async archive(
    @Param("id") id: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const view = await this.listings.archive({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", listingEtag(view.updatedAt))
    return view
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many listing requests. Try again later.", 429, {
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
