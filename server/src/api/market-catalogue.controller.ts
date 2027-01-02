import { Controller, Get, Inject, Param, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { catalogueProductQuerySchema, catalogueStoreQuerySchema } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketCatalogueService } from "../modules/market"

/**
 * Public Local Market catalogue discovery API (EP-04-011).
 *
 * Signed-in accounts browse ACTIVE storefronts and PUBLISHED products only.
 * Projections are explicit allowlists: no owner account, business/legal name,
 * private contact data, internal stock counts or non-public media keys. Search
 * is plain server-side substring matching with deterministic opaque cursors; no
 * ranking score, AI, paid placement or client sort authority is accepted.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
} as const

@Controller("market/catalogue")
@Audience("app")
export class MarketCatalogueController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.catalogue")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketCatalogueService) private readonly catalogue: MarketCatalogueService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("products")
  async browseProducts(@Req() request: FastifyRequest) {
    const query = parseQuery(catalogueProductQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.catalogue.browseProducts({
      accountId: session.accountId,
      userId: session.userId,
      context,
      query,
    })
  }

  @Get("products/:id")
  async getPublicProduct(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.catalogue.getPublicProduct({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
    })
  }

  @Get("stores")
  async browseStores(@Req() request: FastifyRequest) {
    const query = parseQuery(catalogueStoreQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.catalogue.browseStores({
      accountId: session.accountId,
      userId: session.userId,
      context,
      query,
    })
  }

  @Get("stores/:id")
  async getPublicStore(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.catalogue.getPublicStore({
      accountId: session.accountId,
      userId: session.userId,
      context,
      id,
    })
  }

  private async limit(userId: string): Promise<void> {
    const result = await this.limiter.check(`${userId}:read`, LIMITS.read)
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many catalogue requests. Try again later.", 429, {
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
