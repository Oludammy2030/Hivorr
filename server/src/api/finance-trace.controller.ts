import { Controller, Get, Inject, Param, Req } from "@nestjs/common"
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
import { readFinancialTrace } from "../modules/finance"
import { appendAudit } from "../modules/platform"

/**
 * Financial trace (EP-02-056).
 *
 * One correlation id returns the action and everything it caused: the audit
 * events, the journal entry, its postings, the provider reference and any
 * reconciliation difference. `admin.report.read` is required at the controller
 * edge and again inside the security-definer function.
 *
 * The trace is a governed read: it exposes ledger and provider detail, so the
 * read itself is audited with the correlation id it looked up.
 */
@Controller("control/finance/trace")
@Audience("control")
export class FinanceTraceController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get(":correlationId")
  async detail(@Param("correlationId") correlationId: string, @Req() request: FastifyRequest) {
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
        requireCapability(computeCapabilities(access), "admin.report.read")

        const trace = await readFinancialTrace(transaction.client, session.userId, correlationId)

        await appendAudit(transaction.client, {
          actorType: "admin",
          actorId: session.userId,
          actorAudience: context.audience,
          environment: context.environment,
          action: "finance.trace_read",
          targetType: "correlation",
          targetId: trace.correlationId,
          capability: "admin.report.read",
          afterSummary: {
            audit: trace.audit.length,
            entries: trace.entries.length,
            postings: trace.postings.length,
            providerReferences: trace.providerReferences.length,
            reconciliationItems: trace.reconciliationItems.length,
          },
          ip: context.ip,
          userAgent: context.userAgent,
          correlationId: context.correlationId,
          sessionId: session.sessionId,
        })

        return trace
      },
    )
  }
}
