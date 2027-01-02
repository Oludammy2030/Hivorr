import { Controller, Get, Inject, Param, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { API_CONFIG, type ApiConfig } from "../config"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ErrandsLifecycleService } from "../modules/errands"

/**
 * Participant errand lifecycle and release-eligibility read API (EP-04-023).
 *
 * The requester and the assigned rider are the only participants; the service
 * derives participation inside the transaction and non-participants receive
 * not-found. The projection is minimal (no exact address/contact/description)
 * and includes append-only status history and D-04-06 release eligibility
 * (immediate on requester confirmation or 48-hour auto-release window after
 * delivery completion when no dispute is open). No money moves here.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
} as const

@Controller("errands")
@Audience("app")
export class ErrandsLifecycleController {
  private readonly limiter = new FixedWindowRateLimiter("rate:errands.lifecycle")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ErrandsLifecycleService) private readonly lifecycle: ErrandsLifecycleService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get(":id/lifecycle")
  async getLifecycle(@Param("id") errandId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId)
    return this.lifecycle.getLifecycle({
      accountId: session.accountId,
      userId: session.userId,
      context,
      errandId,
    })
  }

  private async limit(userId: string): Promise<void> {
    const result = await this.limiter.check(`${userId}:read`, LIMITS.read)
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
