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
import { requestFingerprint, requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  cancelErrandRequest,
  confirmErrandCompletionRequest,
  createErrandRequest,
  errandListQuerySchema,
  fundErrandRequest,
  submitErrandRequest,
  updateErrandDraftRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ErrandsService, entityEtag } from "../modules/errands"

/**
 * Errand requester workflow API (EP-04-014).
 *
 * Requester identity always comes from the session. Addresses, exact contact
 * details and draft content are owner-scoped; provider pool reads stay in the
 * errands public interface consumed by EP-04-015, never this requester API.
 * Fees/distance are server-computed at review/submit; no client price, fee,
 * distance, status, assignment or release field is accepted. Cancellation is
 * permitted before provider assignment only and records the D-04-06 route
 * without moving money.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("errands")
@Audience("app")
export class ErrandsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:errands")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ErrandsService) private readonly errands: ErrandsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post()
  @HttpCode(201)
  async create(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(createErrandRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const errand = await this.errands.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      title: input.title,
      description: input.description,
      pickupAddress: input.pickupAddress,
      dropoffAddress: input.dropoffAddress,
      weightKg: input.weightKg,
    })
    reply.header("etag", entityEtag(errand.updatedAt))
    return errand
  }

  @Get()
  async listMine(@Req() request: FastifyRequest) {
    const query = parseQuery(errandListQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.errands.listMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
      status: query.status,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Get(":id")
  async getDetail(
    @Param("id") errandId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const errand = await this.errands.getDetail({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
    })
    reply.header("etag", entityEtag(errand.updatedAt))
    return errand
  }

  @Get(":id/review")
  async review(@Param("id") errandId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.errands.review({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
    })
  }

  @Patch(":id")
  async updateDraft(
    @Param("id") errandId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updateErrandDraftRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const errand = await this.errands.updateDraft({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
      ...input,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(errand.updatedAt))
    return errand
  }

  @Post(":id/submit")
  @HttpCode(200)
  async submit(
    @Param("id") errandId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    parseBody(submitErrandRequest, body ?? {})
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const errand = await this.errands.submit({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(errand.updatedAt))
    return errand
  }

  @Post(":id/cancel")
  @HttpCode(200)
  async cancel(
    @Param("id") errandId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(cancelErrandRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const errand = await this.errands.cancel({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
      reason: input.reason,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(errand.updatedAt))
    return errand
  }

  @Post(":id/confirm")
  @HttpCode(200)
  async confirmCompletion(
    @Param("id") errandId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    parseBody(confirmErrandCompletionRequest, body ?? {})
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const errand = await this.errands.confirmCompletion({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(errand.updatedAt))
    return errand
  }

  @Post(":id/fund")
  @HttpCode(201)
  async fundErrand(
    @Param("id") errandId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(fundErrandRequest, body ?? {})
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint("POST", `/v1/errands/${errandId}/fund`, input)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.errands.fundErrand({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
      idempotencyKey,
      requestHash,
    })
  }

  @Get(":id/settlement")
  async getSettlement(@Param("id") errandId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.errands.getSettlement({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
    })
  }

  @Get(":id/events")
  async listEvents(@Param("id") errandId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.errands.listEvents({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many errand requests. Try again later.", 429, {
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
