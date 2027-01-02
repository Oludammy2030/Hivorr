import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
} from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { addCartItemRequest, checkoutRequest, updateCartItemRequest } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketCartService, MarketCheckoutService } from "../modules/market"

/**
 * Per-account buyer cart and checkout summary API (EP-04-012).
 *
 * Cart ownership and item prices/totals are server-derived from current
 * published products; clients never supply price, fee, distance or total
 * fields. Cart mutations require active `market.buy` (`market.cart.manage`);
 * checkout quoting requires `market.order.place` and a configured fee and
 * distance path. No money moves here.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller("market/cart")
@Audience("app")
export class MarketCartController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.cart")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketCartService) private readonly cart: MarketCartService,
    @Inject(MarketCheckoutService) private readonly checkout: MarketCheckoutService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async getCart(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.cart.getCart({
      accountId: session.accountId,
      userId: session.userId,
      context,
    })
  }

  @Post("items")
  @HttpCode(201)
  async addItem(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(addCartItemRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.cart.addItem({
      accountId: session.accountId,
      userId: session.userId,
      context,
      productId: input.productId,
      quantity: input.quantity,
    })
  }

  @Patch("items/:itemId")
  async updateItem(
    @Param("itemId") itemId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(updateCartItemRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.cart.updateItem({
      accountId: session.accountId,
      userId: session.userId,
      context,
      itemId,
      quantity: input.quantity,
    })
  }

  @Delete("items/:itemId")
  @HttpCode(200)
  async removeItem(@Param("itemId") itemId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.cart.removeItem({
      accountId: session.accountId,
      userId: session.userId,
      context,
      itemId,
    })
  }

  @Post("checkout")
  @HttpCode(200)
  async checkoutSummary(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(checkoutRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.checkout.getSummary({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryAddress: input.deliveryAddress,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many cart requests. Try again later.", 429, {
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
