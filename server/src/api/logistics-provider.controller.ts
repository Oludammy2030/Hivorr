import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  updateProviderAvailabilityRequest,
  upsertProviderProfileRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { LogisticsProviderService, entityEtag } from "../modules/logistics"

/**
 * Owner-managed logistics provider profile API (EP-04-015).
 *
 * Every operation requires an active `logistics.provide` activity and derives
 * the owning account from the session; client input cannot set account,
 * active status, lanes, KYC or eligibility. Profile management is allowed
 * before verification approval (drafts-stage supply profile), while the shared
 * request pool adds identity/logistics-lane + KYC checks and acceptance adds a
 * verified payout destination (EP-04-020).
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("logistics/provider")
@Audience("app")
export class LogisticsProviderController {
  private readonly limiter = new FixedWindowRateLimiter("rate:logistics.provider")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LogisticsProviderService) private readonly provider: LogisticsProviderService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("profile")
  async getProfile(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const profile = await this.provider.getProfile({
      accountId: session.accountId,
      userId: session.userId,
      context,
    })
    if (profile) reply.header("etag", entityEtag(profile.updatedAt))
    return profile
  }

  @Post("profile")
  @HttpCode(201)
  async createProfile(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(upsertProviderProfileRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const profile = await this.provider.createProfile({
      accountId: session.accountId,
      userId: session.userId,
      context,
      displayName: input.displayName,
      serviceAreaText: input.serviceAreaText,
      transportType: input.transportType,
      availability: input.availability,
    })
    reply.header("etag", entityEtag(profile.updatedAt))
    return profile
  }

  @Patch("profile")
  @HttpCode(200)
  async updateProfile(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(upsertProviderProfileRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const profile = await this.provider.updateProfile({
      accountId: session.accountId,
      userId: session.userId,
      context,
      displayName: input.displayName,
      serviceAreaText: input.serviceAreaText,
      transportType: input.transportType,
      availability: input.availability,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(profile.updatedAt))
    return profile
  }

  @Patch("profile/availability")
  @HttpCode(200)
  async updateAvailability(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updateProviderAvailabilityRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const profile = await this.provider.updateAvailability({
      accountId: session.accountId,
      userId: session.userId,
      context,
      availability: input.availability,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(profile.updatedAt))
    return profile
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many logistics requests. Try again later.", 429, {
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
