import { Controller, Get, Inject, Param, Query, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError, requireCapability } from "../common/errors"
import { parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import { splitSettlementReconciliationQuerySchema } from "../contracts/schemas"
import { DatabaseService } from "../db/database.service"
import { computeCapabilities } from "../domain/capabilities"
import {
  IdentityService,
  accessToken,
  loadAccessContext,
  requestContext,
} from "../modules/identity"
import {
  RECONCILIATION_RUN_PAGE_SIZE,
  RECONCILIATION_RUN_STATUSES,
  listReconciliationItems,
  listReconciliationRuns,
  listSplitSettlementReconciliation,
  type ReconciliationRunStatus,
} from "../modules/finance"
import { appendAudit } from "../modules/platform"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PROVIDER_PATTERN = /^[a-z][a-z0-9_-]{1,39}$/
const CURRENCY_PATTERN = /^[A-Z]{3}$/

function parseCursor(value: string | undefined): {
  readonly before: string | null
  readonly beforeId: string | null
} {
  const cursor = (value ?? "").trim()
  if (!cursor) return { before: null, beforeId: null }
  const separator = cursor.indexOf("|")
  if (separator <= 0) {
    throw new ApiError("VALIDATION_FAILED", "The cursor is not valid.", 400)
  }
  const before = cursor.slice(0, separator)
  const beforeId = cursor.slice(separator + 1)
  if (Number.isNaN(Date.parse(before)) || !UUID_PATTERN.test(beforeId)) {
    throw new ApiError("VALIDATION_FAILED", "The cursor is not valid.", 400)
  }
  return { before: new Date(before).toISOString(), beforeId }
}

function optionalProvider(value: string | undefined): string | null {
  const provider = (value ?? "").trim()
  if (!provider) return null
  if (!PROVIDER_PATTERN.test(provider)) {
    throw new ApiError("VALIDATION_FAILED", "The provider filter is not valid.", 400)
  }
  return provider
}

function optionalStatus(value: string | undefined): ReconciliationRunStatus | null {
  const status = (value ?? "").trim()
  if (!status) return null
  if (!(RECONCILIATION_RUN_STATUSES as readonly string[]).includes(status)) {
    throw new ApiError("VALIDATION_FAILED", "The status filter is not valid.", 400)
  }
  return status as ReconciliationRunStatus
}

function optionalCurrency(value: string | undefined): string | null {
  const currency = (value ?? "").trim().toUpperCase()
  if (!currency) return null
  if (!CURRENCY_PATTERN.test(currency)) {
    throw new ApiError("VALIDATION_FAILED", "The currency filter is not valid.", 400)
  }
  return currency
}

function runId(value: string): string {
  const trimmed = value.trim()
  if (!UUID_PATTERN.test(trimmed)) {
    throw new ApiError("NOT_FOUND", "That reconciliation run does not exist.", 404)
  }
  return trimmed
}

/**
 * Reconciliation report read (EP-02-055).
 *
 * The report is the run's evidence: period, provider total, ledger total, the
 * generated difference and every difference row with its owner and resolution.
 * `admin.report.read` is required at the controller edge and again inside the
 * security-definer read functions. The read is audited.
 */
@Controller("control/finance/reconciliation")
@Audience("control")
export class ReconciliationController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get()
  async list(
    @Query("provider") provider: string | undefined,
    @Query("status") status: string | undefined,
    @Query("currency") currency: string | undefined,
    @Query("cursor") cursor: string | undefined,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const page = parseCursor(cursor)
    const filters = {
      provider: optionalProvider(provider),
      status: optionalStatus(status),
      currency: optionalCurrency(currency),
    }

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

        const result = await listReconciliationRuns(transaction.client, session.userId, {
          limit: RECONCILIATION_RUN_PAGE_SIZE,
          provider: filters.provider,
          status: filters.status,
          currency: filters.currency,
          before: page.before,
          beforeId: page.beforeId,
        })

        await appendAudit(transaction.client, {
          actorType: "admin",
          actorId: session.userId,
          actorAudience: context.audience,
          environment: context.environment,
          action: "finance.reconciliation_report_read",
          targetType: "reconciliation_run",
          targetId: "period",
          capability: "admin.report.read",
          afterSummary: {
            ...filters,
            count: result.items.length,
            cursor: page.before !== null,
          },
          ip: context.ip,
          userAgent: context.userAgent,
          correlationId: context.correlationId,
          sessionId: session.sessionId,
        })

        if (result.nextCursor) {
          reply.header("x-next-cursor", result.nextCursor)
        }

        return result.items
      },
    )
  }

  @Get("split-settlements")
  async splitSettlements(@Req() request: FastifyRequest) {
    const query = parseQuery(splitSettlementReconciliationQuerySchema, request.query)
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

        const result = await listSplitSettlementReconciliation(transaction.client, session.userId, {
          activityId: query.activityId ?? null,
          activityRef: query.activityRef ?? null,
          limit: query.limit,
        })

        await appendAudit(transaction.client, {
          actorType: "admin",
          actorId: session.userId,
          actorAudience: context.audience,
          environment: context.environment,
          action: "finance.reconciliation_report_read",
          targetType: "reconciliation_run",
          targetId: "split_settlements",
          capability: "admin.report.read",
          afterSummary: {
            activityId: query.activityId ?? null,
            activityRef: query.activityRef ?? null,
            count: result.items.length,
          },
          ip: context.ip,
          userAgent: context.userAgent,
          correlationId: context.correlationId,
          sessionId: session.sessionId,
        })

        return result.items
      },
    )
  }

  @Get(":id")
  async detail(@Param("id") id: string, @Req() request: FastifyRequest) {
    const identifier = runId(id)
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

        const runs = await listReconciliationRuns(transaction.client, session.userId, {
          limit: 1,
          runId: identifier,
        })
        const run = runs.items[0]
        if (!run) {
          throw new ApiError("NOT_FOUND", "That reconciliation run does not exist.", 404)
        }

        const result = await listReconciliationItems(transaction.client, session.userId, identifier)

        await appendAudit(transaction.client, {
          actorType: "admin",
          actorId: session.userId,
          actorAudience: context.audience,
          environment: context.environment,
          action: "finance.reconciliation_report_read",
          targetType: "reconciliation_run",
          targetId: run.id,
          capability: "admin.report.read",
          afterSummary: {
            status: run.status,
            itemCount: result.items.length,
          },
          ip: context.ip,
          userAgent: context.userAgent,
          correlationId: context.correlationId,
          sessionId: session.sessionId,
        })

        return { run, items: result.items }
      },
    )
  }
}
