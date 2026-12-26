import { Inject, Injectable } from "@nestjs/common"
import {
  dispatchBroadcastSchema,
  type AssignmentContextType,
  type DispatchBroadcast,
  type DispatchResult,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { API_CONFIG, type ApiConfig } from "../../config"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { appendAudit, appendOutbox, GeoService } from "../platform"
import type { LogisticsActor } from "./actor"
import { isAssignmentContextType, isRequestDispatchEligible, isUuid } from "./domain/logistics"
import { evaluateDispatchCandidates, loadDispatchRequestContext } from "./dispatch-evaluation"
import { mapLogisticsError } from "./errors"

export const LOGISTICS_DISPATCH_AUDIT_ACTIONS = {
  dispatchOffered: "logistics.dispatch_offered",
  assignmentAccepted: "logistics.assignment_accepted",
  assignmentCancelled: "logistics.assignment_cancelled",
  assignmentExpired: "logistics.assignment_expired",
  reassignmentHint: "logistics.dispatch_reassignment_hint",
} as const

export interface BroadcastDispatchInput extends LogisticsActor {
  readonly contextType: AssignmentContextType
  readonly contextId: string
}

export interface DispatchBroadcastResult {
  readonly result: DispatchResult
  /** Owner-safe summary; ranked provider account ids remain server/outbox-only. */
  readonly summary: DispatchBroadcast
}

interface InsertedOfferRow {
  id: string
}

/**
 * Deterministic geo-radius broadcast dispatch (EP-04-020).
 *
 * The request owner (buyer/requester) can trigger a broadcast for its own
 * dispatch-ready request. Candidates are evaluated entirely server-side with
 * platform `GeoService` and the `ep04-v1` pure engine; ranked eligible
 * providers receive OFFERED assignment rows with a server-owned expiry.
 * Unapproved/ineligible providers never receive an offer or dispatch details.
 * No direct provider/SMS/network call is made beyond the platform geo
 * provider; offer/accepted/cancelled/expired events go through the outbox.
 */
@Injectable()
export class LogisticsDispatchService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(GeoService) private readonly geo: GeoService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async broadcast(input: BroadcastDispatchInput): Promise<DispatchBroadcastResult> {
    if (!isAssignmentContextType(input.contextType)) {
      throw new ApiError("VALIDATION_FAILED", "The dispatch context type is invalid.", 400)
    }
    const contextId = input.contextId.trim()
    if (!isUuid(contextId)) {
      throw new ApiError("NOT_FOUND", "The request was not found.", 404)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const request = await loadDispatchRequestContext(
            transaction,
            input.contextType,
            contextId,
          )
          if (!request || request.ownerAccountId !== input.accountId) {
            throw new ApiError("NOT_FOUND", "The request was not found.", 404)
          }
          if (
            !isRequestDispatchEligible(
              request.contextType,
              request.status,
              request.assignedProviderAccountId,
            )
          ) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "This request is not eligible for dispatch.",
              409,
            )
          }

          const evaluation = await evaluateDispatchCandidates(
            transaction,
            this.geo,
            { radiusMetres: this.config.dispatch.radiusMetres },
            request,
          )
          const result = evaluation.result
          if (result.ranked.length === 0) {
            throw new ApiError(
              "DISPATCH_UNAVAILABLE",
              "No eligible provider is available for this request.",
              503,
            )
          }

          const clock = await transaction.query<{ at: string | Date }>("select now() as at")
          const nowRaw = clock.rows[0]?.at
          if (!nowRaw) {
            throw new ApiError("INTERNAL_ERROR", "The dispatch clock could not be resolved.", 500)
          }
          const offeredAt =
            nowRaw instanceof Date ? nowRaw.toISOString() : new Date(nowRaw).toISOString()
          const expiresAt = new Date(
            Date.parse(offeredAt) + this.config.dispatch.offerTtlSeconds * 1_000,
          ).toISOString()

          let offeredCount = 0
          const offeredProviderAccountIds: string[] = []
          for (const ranked of result.ranked) {
            const inserted = await transaction.query<InsertedOfferRow>(
              `insert into logistics.assignments
                 (context_type, context_id, provider_account_id, requester_account_id,
                  seller_account_id, status, offered_at, expires_at)
               values ($1, $2, $3, $4, $5, 'OFFERED', $6::timestamptz, $7::timestamptz)
               on conflict (context_type, context_id, provider_account_id)
                 where status = 'OFFERED'
                 do nothing
               returning id`,
              [
                request.contextType,
                request.contextId,
                ranked.providerAccountId,
                request.ownerAccountId,
                request.sellerAccountId,
                offeredAt,
                expiresAt,
              ],
            )
            if (inserted.rows[0]) {
              offeredCount += 1
              offeredProviderAccountIds.push(ranked.providerAccountId)
            }
          }

          let effectiveExpiresAt = expiresAt
          if (offeredCount === 0) {
            const existing = await transaction.query<{ expires_at: string | Date | null }>(
              `select max(expires_at) as expires_at
                 from logistics.assignments
                where context_type = $1 and context_id = $2 and status = 'OFFERED'`,
              [request.contextType, request.contextId],
            )
            const raw = existing.rows[0]?.expires_at
            if (raw) {
              effectiveExpiresAt =
                raw instanceof Date ? raw.toISOString() : new Date(raw).toISOString()
            }
          }

          if (offeredCount > 0) {
            await this.auditOffered(
              transaction,
              input,
              request.contextType,
              request.contextId,
              result,
              evaluation.candidates.length,
              offeredCount,
              expiresAt,
            )

            await appendOutbox(transaction.client, {
              eventType: "logistics.dispatch_offered",
              aggregateType: "dispatch",
              aggregateId: request.contextId,
              payload: {
                contextType: request.contextType,
                contextId: request.contextId,
                dispatchVersion: result.dispatchVersion,
                rankedProviderAccountIds: result.ranked.map((entry) => entry.providerAccountId),
                offeredProviderAccountIds,
                rankedCount: result.ranked.length,
                excludedCount: result.excluded.length,
                offeredCount,
                offerExpiresAt: expiresAt,
              },
            })
            await appendOutbox(transaction.client, {
              eventType: "logistics.dispatch_timeout_scheduled",
              aggregateType: "dispatch",
              aggregateId: request.contextId,
              payload: {
                contextType: request.contextType,
                contextId: request.contextId,
                offerExpiresAt: expiresAt,
              },
              availableAt: expiresAt,
            })
          }

          const summary = dispatchBroadcastSchema.parse({
            dispatchVersion: result.dispatchVersion,
            contextType: request.contextType,
            contextId: request.contextId,
            rankedCount: result.ranked.length,
            excludedCount: result.excluded.length,
            offeredCount,
            offerExpiresAt: effectiveExpiresAt,
          })
          return { result, summary }
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  private async auditOffered(
    transaction: TransactionContext,
    input: BroadcastDispatchInput,
    contextType: AssignmentContextType,
    contextId: string,
    result: DispatchResult,
    candidateCount: number,
    offeredCount: number,
    offerExpiresAt: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action: LOGISTICS_DISPATCH_AUDIT_ACTIONS.dispatchOffered,
      targetType: "dispatch",
      targetId: contextId,
      afterSummary: {
        contextType,
        dispatchVersion: result.dispatchVersion,
        candidateCount,
        rankedCount: result.ranked.length,
        excludedCount: result.excluded.length,
        offeredCount,
        offerExpiresAt,
      },
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
    })
  }
}
