import type { CapabilityId } from "@hivorr/shared"
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { parseBody } from "../common/validation"
import { requireCapability } from "../common/errors"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  createEngineeringDecisionRequest,
  decideEngineeringDecisionRequest,
} from "../contracts/schemas"
import { DatabaseService } from "../db/database.service"
import { computeCapabilities } from "../domain/capabilities"
import {
  IdentityService,
  accessToken,
  loadAccessContext,
  requestContext,
} from "../modules/identity"
import { loadAdminAuthority, withPlatformAuthority } from "../modules/admin"
import { EngineeringService } from "../modules/engineering"
import { appendAudit } from "../modules/platform"

/**
 * Engineering Update Management surface.
 *
 * The capability is checked inside the transaction before every operation and
 * repeated by RLS/definer functions in PostgreSQL. Phase 2 decisions are
 * governance records bound to the existing approval engine; they never install,
 * deploy or approve a release.
 */
@Controller("control/engineering")
@Audience("control")
export class EngineeringController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(EngineeringService) private readonly engineering: EngineeringService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  private async authorize(request: FastifyRequest, capability: CapabilityId) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    const identity = { accountId: session.accountId, userId: session.userId }
    await this.database.withTransaction({ identity }, async (transaction) => {
      const access = await loadAccessContext(transaction.client, {
        ...identity,
        audience: context.audience,
        environment: context.environment,
      })
      const authority = await loadAdminAuthority(transaction.client, session.userId)
      requireCapability(computeCapabilities(withPlatformAuthority(access, authority)), capability)
    })
    return { context, session, identity }
  }

  @Get("overview")
  async overview(@Req() request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    const identity = { accountId: session.accountId, userId: session.userId }

    await this.database.withTransaction({ identity }, async (transaction) => {
      const access = await loadAccessContext(transaction.client, {
        ...identity,
        audience: context.audience,
        environment: context.environment,
      })
      const authority = await loadAdminAuthority(transaction.client, session.userId)
      requireCapability(
        computeCapabilities(withPlatformAuthority(access, authority)),
        "admin.engineering.read",
      )
      await appendAudit(transaction.client, {
        actorType: "admin",
        actorId: session.userId,
        actorAudience: context.audience,
        environment: context.environment,
        action: "engineering.overview_read",
        targetType: "engineering",
        targetId: "overview",
        afterSummary: { capability: "admin.engineering.read" },
        capability: "admin.engineering.read",
        ip: context.ip,
        userAgent: context.userAgent,
        correlationId: context.correlationId,
      })
    })

    return this.engineering.overview(identity)
  }

  @Post("decisions")
  @HttpCode(201)
  async requestDecision(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.engineering.request")
    const input = parseBody(createEngineeringDecisionRequest, body)
    return this.engineering.requestDecision({
      ...identity,
      actionType: input.actionType,
      componentId: input.componentId,
      installedVersion: input.installedVersion,
      targetVersion: input.targetVersion,
      advisoryCode: input.advisoryCode,
      rationale: input.rationale,
      context,
    })
  }

  @Post("decisions/:approvalRequestId/decide")
  @HttpCode(200)
  async decideDecision(
    @Param("approvalRequestId") approvalRequestId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const { context, identity } = await this.authorize(request, "admin.engineering.decide")
    const input = parseBody(decideEngineeringDecisionRequest, body)
    return this.engineering.decideDecision({
      ...identity,
      approvalRequestId,
      decision: input.decision,
      reason: input.reason,
      context,
    })
  }
}
