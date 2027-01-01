import { Controller, Get, Inject, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { API_CONFIG, type ApiConfig } from "../config"
import { DatabaseService } from "../db/database.service"
import {
  IdentityService,
  accessToken,
  loadAccessContext,
  requestContext,
} from "../modules/identity"
import { ModuleRegistryService } from "../modules/platform"

/**
 * Central Module Hub availability endpoint (FND-001).
 *
 * Returns only released modules the caller may see, with server-computed
 * availability. Module availability is not authorisation: every module route
 * and action re-checks capability, eligibility and ownership server-side.
 * Unreleased modules are seeded hidden and are omitted from this response.
 */
@Controller("hub/modules")
@Audience("app")
export class HubModulesController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ModuleRegistryService) private readonly modules: ModuleRegistryService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async list(@Req() request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    return this.database.withTransaction(
      {
        identity: {
          accountId: session.accountId,
          userId: session.userId,
        },
      },
      async (transaction) => {
        const access = await loadAccessContext(transaction.client, {
          accountId: session.accountId,
          userId: session.userId,
          audience: context.audience,
          environment: context.environment,
        })
        return this.modules.listForAccess(access, transaction.client)
      },
    )
  }
}
