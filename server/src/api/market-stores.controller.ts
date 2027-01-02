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
import { createStoreRequest, updateStoreRequest } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketStoresService, entityEtag } from "../modules/market"

/**
 * Seller storefront profile API (EP-04-011).
 *
 * The owning account always comes from the session. Seller draft/store profile
 * management requires an active `market.sell` activity; non-owners receive
 * not-found. Updates enforce an optional `If-Match` against the locked row and
 * every mutation writes its audit record in the same transaction.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("market/stores")
@Audience("app")
export class MarketStoresController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.stores")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketStoresService) private readonly stores: MarketStoresService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("mine")
  async getMine(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const store = await this.stores.getMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
    })
    if (store) reply.header("etag", entityEtag(store.updatedAt))
    return store
  }

  @Post()
  @HttpCode(201)
  async create(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(createStoreRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const store = await this.stores.create({
      accountId: session.accountId,
      userId: session.userId,
      context,
      name: input.name,
      description: input.description,
      categoryId: input.categoryId,
      businessId: input.businessId,
      pickupAddress: input.pickupAddress,
    })
    reply.header("etag", entityEtag(store.updatedAt))
    return store
  }

  @Get(":id")
  async getOwned(
    @Param("id") storeId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const store = await this.stores.getOwned({
      accountId: session.accountId,
      userId: session.userId,
      context,
      storeId,
    })
    reply.header("etag", entityEtag(store.updatedAt))
    return store
  }

  @Patch(":id")
  async update(
    @Param("id") storeId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(updateStoreRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const store = await this.stores.update({
      accountId: session.accountId,
      userId: session.userId,
      context,
      storeId,
      name: input.name,
      description: input.description,
      categoryId: input.categoryId,
      pickupAddress: input.pickupAddress,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(store.updatedAt))
    return store
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many store requests. Try again later.", 429, {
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
