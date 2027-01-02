import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { sellerOrderActionRequest } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MarketInvoicesService, entityEtag } from "../modules/market"

/**
 * Seller invoice issuance and reads (EP-04-024).
 *
 * Requires active `market.sell` + approved seller lane and the owning store
 * (`market.invoice.issue`); non-owners receive not-found. The reference and
 * invoice rows are server-generated from the immutable order snapshot, NGN
 * totals only, append-only and immutable after issue; repeated issuance is
 * idempotent and moves no money.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

function ifMatchHeader(request: FastifyRequest): string | undefined {
  const value = request.headers["if-match"]
  return Array.isArray(value) ? value[0] : value
}

@Controller("market/seller")
@Audience("app")
export class MarketInvoicesController {
  private readonly limiter = new FixedWindowRateLimiter("rate:market.invoices")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MarketInvoicesService) private readonly invoices: MarketInvoicesService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("orders/:id/invoice")
  async getInvoice(
    @Param("id") orderId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const invoice = await this.invoices.getInvoice({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
    })
    reply.header("etag", entityEtag(invoice.issuedAt))
    return invoice
  }

  @Post("orders/:id/invoice")
  @HttpCode(200)
  async issueInvoice(
    @Param("id") orderId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    parseBody(sellerOrderActionRequest, body ?? {})
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    const invoice = await this.invoices.issue({
      accountId: session.accountId,
      userId: session.userId,
      context,
      orderId,
      ifMatch: ifMatchHeader(request),
    })
    reply.header("etag", entityEtag(invoice.issuedAt))
    return invoice
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many invoice requests. Try again later.", 429, {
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
