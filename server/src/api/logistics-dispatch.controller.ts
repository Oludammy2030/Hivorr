import { Body, Controller, HttpCode, Inject, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { createDispatchRequest } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { LogisticsDispatchService } from "../modules/logistics"

/**
 * Owner-triggered geo-radius broadcast dispatch API (EP-04-020).
 *
 * The caller must own the ready Buy order or submitted errand; provider
 * identity/candidates, radius, ordering, eligibility and fees are all
 * server-derived. The response is the owner-safe broadcast summary and never
 * exposes ranked provider account identifiers or private request addresses.
 */
const LIMITS = {
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller("logistics/dispatch")
@Audience("app")
export class LogisticsDispatchController {
  private readonly limiter = new FixedWindowRateLimiter("rate:logistics.dispatch")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LogisticsDispatchService) private readonly dispatch: LogisticsDispatchService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post()
  @HttpCode(200)
  async broadcast(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(createDispatchRequest, body)
    const { session, context } = await this.loadSession(request)
    const limited = await this.limiter.check(`${session.userId}:write`, LIMITS.write)
    if (!limited.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many dispatch requests. Try again later.", 429, {
        "retry-after": String(limited.retryAfterSeconds),
      })
    }
    const result = await this.dispatch.broadcast({
      accountId: session.accountId,
      userId: session.userId,
      context,
      contextType: input.contextType,
      contextId: input.contextId,
    })
    return result.summary
  }

  private async loadSession(request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    return { session, context }
  }
}
