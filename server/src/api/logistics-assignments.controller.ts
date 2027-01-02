import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { requestFingerprint, requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { acceptAssignmentRequest, assignmentListQuerySchema } from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { LogisticsAssignmentService } from "../modules/logistics"

/**
 * Provider assignment read/acceptance API (EP-04-020).
 *
 * Provider identity always comes from the session; an assignment is only
 * addressable by the provider it was offered to (non-participants receive
 * not-found). Acceptance revalidates eligibility inside the transaction and is
 * idempotent and concurrency-safe: exactly one provider can hold a request.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller("logistics/assignments")
@Audience("app")
export class LogisticsAssignmentsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:logistics.assignments")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LogisticsAssignmentService) private readonly assignments: LogisticsAssignmentService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async listMine(@Req() request: FastifyRequest) {
    const query = parseQuery(assignmentListQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.assignments.listMine({
      accountId: session.accountId,
      userId: session.userId,
      context,
      status: query.status,
      limit: query.limit,
      cursor: query.cursor,
    })
  }

  @Get(":id")
  async getAssignment(@Param("id") assignmentId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.assignments.getAssignment({
      accountId: session.accountId,
      userId: session.userId,
      context,
      assignmentId,
    })
  }

  @Post(":id/accept")
  @HttpCode(200)
  async accept(
    @Param("id") assignmentId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(acceptAssignmentRequest, body ?? {})
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint(request.method, request.url, input)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.assignments.accept({
      accountId: session.accountId,
      userId: session.userId,
      context,
      assignmentId,
      idempotencyKey,
      requestHash,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many assignment requests. Try again later.", 429, {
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
