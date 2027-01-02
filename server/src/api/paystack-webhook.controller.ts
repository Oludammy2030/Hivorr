import { Controller, HttpCode, Inject, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError, rateLimited } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { DepositPostingService } from "../modules/finance"

/**
 * Public webhook intake limit (G4-009 Wave C, EP-02 M-03). Applied per caller
 * IP before signature verification or provider work. The limiter uses the
 * shared store configured by the API bootstrap (EP-02 M-02) and keys on the
 * resolved request peer; a proxy chain that exposes X-Forwarded-For must still
 * configure trusted-proxy handling on the adapter.
 */
export const PAYSTACK_WEBHOOK_RATE_LIMIT = { windowMs: 60_000, max: 120 } as const

/**
 * Paystack webhook intake (EP-02-044).
 *
 * Public route, authenticated by the `x-paystack-signature` HMAC over the raw
 * body. After the signature is verified the exact raw bytes are durably
 * enqueued; the worker verifies the transaction with Paystack and posts, so a
 * valid signature alone is not enough to credit a wallet and provider latency
 * is not on the acknowledgement path.
 */
@Controller("webhooks")
@Audience("public")
export class PaystackWebhookController {
  private readonly limiter = new FixedWindowRateLimiter("rate:paystack.webhook")

  constructor(
    @Inject(DepositPostingService)
    private readonly deposits: DepositPostingService,
  ) {}

  @Post("paystack")
  @HttpCode(200)
  async handle(@Req() request: FastifyRequest) {
    const caller = request.ip || request.socket?.remoteAddress || "unknown"
    const limit = await this.limiter.check(
      `paystack-webhook:${caller}`,
      PAYSTACK_WEBHOOK_RATE_LIMIT,
    )
    if (!limit.allowed) {
      throw rateLimited(
        limit.retryAfterSeconds,
        "Too many Paystack webhook requests. Try again later.",
      )
    }
    const rawBody = (request as FastifyRequest & { rawBody?: Buffer }).rawBody
    if (!rawBody) {
      throw new ApiError("VALIDATION_FAILED", "The webhook body is missing.", 400)
    }
    const header = request.headers["x-paystack-signature"]
    const signature = Array.isArray(header) ? header[0] : header
    if (!signature) {
      throw new ApiError("UNAUTHENTICATED", "The webhook signature is missing.", 401)
    }
    return this.deposits.acceptPaystackWebhook(rawBody, signature)
  }
}
