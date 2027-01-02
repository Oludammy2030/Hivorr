import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  cancelOrderRequest,
  orderListQuerySchema,
  sellerOrderActionRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketSellerOrdersService, entityEtag } from "../modules/market"

/**
 * Seller order operations API (EP-04-024).
 *
 * App-audience session identity only; the owning seller store is derived from
 * the order and enforced inside the service/RLS. Reads and pre-dispatch
 * actions require active `market.sell` + approved seller lane (open
 * obligations remain actionable after activity deactivation); non-owners and
 * other accounts receive not-found. Sellers never create rider assignments:
 * dispatch happens through the existing EP-04-020 rider acceptance path.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("market/seller/orders")
@Audience("app")
export class MarketSellerOrdersController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.seller-orders")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketSellerOrdersService) private readonly orders: MarketSellerOrdersService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async listMine(@Req() request: FastifyRequest) {
    const query = parseQuery(orderListQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.orders.listMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
      status: query.status,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Get(":id")
  async getOrder(
    @Param("id") orderId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const order = await this.orders.getOrder({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
    })
    reply.header("etag", entityEtag(order.updatedAt))
    return order
  }

  @Get(":id/events")
  async listEvents(@Param("id") orderId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.orders.listEvents({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
    })
  }

  @Post(":id/accept")
  @HttpCode(200)
  async accept(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    parseBody(sellerOrderActionRequest, body ?? {})
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const order = await this.orders.accept({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(order.updatedAt))
    return order
  }

  @Post(":id/ready")
  @HttpCode(200)
  async markReady(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    parseBody(sellerOrderActionRequest, body ?? {})
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const order = await this.orders.markReady({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(order.updatedAt))
    return order
  }

  @Post(":id/cancel")
  @HttpCode(200)
  async cancel(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(cancelOrderRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const order = await this.orders.cancel({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
      reason: input.reason,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(order.updatedAt))
    return order
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many seller order requests. Try again later.", 429, {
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
