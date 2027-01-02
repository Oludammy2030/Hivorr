import { Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { notificationListQuerySchema } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { NotificationsService } from "../modules/messaging"

/**
 * Own-notification feed API (EP-03-041).
 *
 * The account always comes from the session; a caller can only list and mark
 * read notifications addressed to that account. The cursor is the approved
 * pagination seam for the notification feed (no realtime stack is added).
 * Notification content is rendered server-side from versioned templates; the
 * API returns it only to its owner and never logs it.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller("notifications")
@Audience("app")
export class NotificationsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:notifications")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async list(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    const query = parseQuery(notificationListQuerySchema, request.query)
    return this.notifications.listNotifications({
      accountId: session.accountId,
      userId: session.userId,
      context,
      limit: query.limit,
      cursor: query.cursor,
    })
  }

  @Post(":notificationId/read")
  @HttpCode(200)
  async markRead(@Param("notificationId") notificationId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.notifications.markRead({
      accountId: session.accountId,
      userId: session.userId,
      context,
      notificationId,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many notification requests. Try again later.", 429, {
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
