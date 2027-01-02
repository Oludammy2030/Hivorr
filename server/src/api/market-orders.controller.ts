import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { requestFingerprint, requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  cancelOrderRequest,
  confirmOrderRequest,
  fundOrderRequest,
  orderListQuerySchema,
  placeOrderRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketOrdersService, entityEtag } from "../modules/market"

/**
 * Buyer order placement and order reads (EP-04-012).
 *
 * Order placement requires `Idempotency-Key` and `market.order.place` (active
 * Buy + KYC floor). Totals and the order-item snapshot are server-derived from
 * current product prices/stock and effective-dated fee configuration; order
 * placement records no ledger entries and moves no money. Only the buyer reads
 * their own orders; cancellation covers the D-04-06 pre-dispatch refund route
 * without executing refund postings (EP-04-033). Address data is participant-
 * scoped and never returned in lists or logs.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("market/orders")
@Audience("app")
export class MarketOrdersController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.orders")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketOrdersService) private readonly orders: MarketOrdersService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post()
  @HttpCode(201)
  async placeOrder(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseBody(placeOrderRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const idempotencyKey = requireIdempotencyKey(request)
    const order = await this.orders.placeOrder({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryAddress: input.deliveryAddress,
      idempotencyKey,
      requestHash: requestFingerprint("POST", "/v1/market/orders", input),
    })
    reply.header("etag", entityEtag(order.updatedAt))
    return order
  }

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
  async getMyOrder(
    @Param("id") orderId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const order = await this.orders.getDetail({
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

  @Post(":id/fund")
  @HttpCode(201)
  async fundOrder(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(fundOrderRequest, body ?? {})
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint("POST", `/v1/market/orders/${orderId}/fund`, input)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.orders.fundOrder({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
      idempotencyKey,
      requestHash,
    })
  }

  @Post(":id/confirm")
  @HttpCode(200)
  async confirmOrder(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    parseBody(confirmOrderRequest, body ?? {})
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const order = await this.orders.confirmOrder({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(order.updatedAt))
    return order
  }

  @Get(":id/settlement")
  async getOrderSettlement(@Param("id") orderId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.orders.getOrderSettlement({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
    })
  }

  @Post(":id/cancel")
  @HttpCode(200)
  async cancelOrder(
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
      throw new ApiError("RATE_LIMITED", "Too many order requests. Try again later.", 429, {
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
