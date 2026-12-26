import { Controller, Get, Inject, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { requireCapability } from "../common/errors"
import { API_CONFIG, type ApiConfig } from "../config"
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
 * Engineering Update Management Phase 1 read-only surface.
 *
 * The capability is checked inside the transaction before the service reads.
 * RLS repeats the check in PostgreSQL. No mutation, approval or deployment
 * action is exposed here.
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
}
