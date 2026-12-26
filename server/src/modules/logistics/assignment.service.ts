import { Inject, Injectable } from "@nestjs/common"
import {
  assignmentSchema,
  dispatchTimeoutScheduledPayloadSchema,
  type Assignment,
  type AssignmentStatus,
  type DispatchExclusionReason,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { IDEMPOTENCY_KEY_TTL_MS } from "../../common/idempotency"
import { API_CONFIG, type ApiConfig } from "../../config"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { evaluateDispatchCandidate } from "../../domain/ep04-dispatch"
import { assignErrandProvider } from "../errands"
import { SYSTEM_ACTOR_ID, hasVerifiedPayoutDestinationInTransaction } from "../finance"
import { loadAccessContext } from "../identity"
import { assignOrderRider } from "../market"
import {
  appendAudit,
  appendOutbox,
  claimIdempotency,
  completeIdempotency,
  GeoService,
} from "../platform"
import type { LogisticsActor } from "./actor"
import {
  evaluateDispatchCandidates,
  loadDispatchRequestContext,
  type DispatchRequestContext,
} from "./dispatch-evaluation"
import {
  cancelCompetingDispatchOffers,
  contextHasActiveAssignment,
  expireDueDispatchOffers,
} from "./dispatch-store"
import { isKnownAssignmentStatus, isUuid } from "./domain/logistics"
import { assertProviderPoolVisibility } from "./provider-visibility"
import { LOGISTICS_DISPATCH_AUDIT_ACTIONS } from "./dispatch.service"
import { createDeliveryForAcceptedAssignment } from "./delivery.service"
import { mapLogisticsError } from "./errors"

const ASSIGNMENT_COLUMNS = `id, context_type, context_id, provider_account_id,
  requester_account_id, seller_account_id, status, offered_at, accepted_at, started_at,
  completed_at, cancelled_at, expires_at, created_at, updated_at`

interface AssignmentRow {
  id: string
  context_type: "order" | "errand"
  context_id: string
  provider_account_id: string
  requester_account_id: string
  seller_account_id: string | null
  status: AssignmentStatus
  offered_at: string | Date
  accepted_at: string | Date | null
  started_at: string | Date | null
  completed_at: string | Date | null
  cancelled_at: string | Date | null
  expires_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function toAssignment(row: AssignmentRow): Assignment {
  return assignmentSchema.parse({
    id: row.id,
    contextType: row.context_type,
    contextId: row.context_id,
    providerAccountId: row.provider_account_id,
    status: row.status,
    offeredAt: toIso(row.offered_at),
    acceptedAt: toIsoNullable(row.accepted_at),
    startedAt: toIsoNullable(row.started_at),
    completedAt: toIsoNullable(row.completed_at),
    cancelledAt: toIsoNullable(row.cancelled_at),
    expiresAt: toIsoNullable(row.expires_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  })
}

export interface AssignmentActionInput extends LogisticsActor {
  readonly assignmentId: string
  readonly idempotencyKey?: string | undefined
  readonly requestHash?: string | undefined
}

export interface ListAssignmentsInput extends LogisticsActor {
  readonly status?: AssignmentStatus | undefined
  readonly limit?: number | undefined
  readonly cursor?: string | undefined
}

/**
 * G0-09 continuation predicate: approved identity/logistics lanes keep existing
 * obligations operable after Provide logistics deactivation; new offers remain
 * blocked. Mirrors the delivery continuation gate.
 */
function canContinueObligations(access: AccessContext): boolean {
  const laneAccess: AccessContext = {
    ...access,
    activities: [...(access.activities ?? []), "logistics.provide"],
  }
  return evaluateCapability(laneAccess, "logistics.delivery.progress").allowed
}

export interface ExpireScheduledOffersInput {
  readonly contextType: string
  readonly contextId: string
  readonly offerExpiresAt: string
  readonly environment: string
}

type AcceptRefusalCode = "ASSIGNMENT_ALREADY_ACCEPTED" | "INVALID_STATE_TRANSITION" | "CONFLICT"

type AcceptOutcome =
  | { readonly kind: "assignment"; readonly assignment: Assignment }
  | { readonly kind: "expired" }
  | { readonly kind: "already_assigned" }
  | {
      readonly kind: "replayed_refusal"
      readonly code: AcceptRefusalCode
      readonly message: string
    }

const ASSIGNMENT_ALREADY_ACCEPTED_MESSAGE =
  "Another provider took this assignment before your acceptance arrived. Nothing was moved."
const ASSIGNMENT_ACCEPT_IDEMPOTENCY_SCOPE = "logistics.assignment.accept"

/**
 * Provider assignment reads and concurrency-safe acceptance (EP-04-020).
 *
 * Offers are created by the deterministic broadcast service. Acceptance
 * revalidates `logistics.assignment.accept` (activity + identity/logistics
 * lanes + KYC tier_1+ + verified payout destination), geo/radius and provider
 * profile eligibility inside the transaction, promotes exactly one offer via
 * partial unique indexes, links/crosses the request state through the owning
 * module's security-definer function, cancels competing offers and emits
 * audit/outbox atomically. Replays by the accepting provider are idempotent.
 */
@Injectable()
export class LogisticsAssignmentService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(GeoService) private readonly geo: GeoService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async listMine(input: ListAssignmentsInput): Promise<readonly Assignment[]> {
    const limit = input.limit ?? 20
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError("VALIDATION_FAILED", "The pagination limit is invalid.", 400)
    }
    if (input.status !== undefined && !isKnownAssignmentStatus(input.status)) {
      throw new ApiError("VALIDATION_FAILED", "The assignment status filter is invalid.", 400)
    }
    let cursorId: string | null = null
    if (input.cursor !== undefined) {
      const trimmed = input.cursor.trim()
      if (!isUuid(trimmed)) {
        throw new ApiError("VALIDATION_FAILED", "The pagination cursor is invalid.", 400)
      }
      cursorId = trimmed
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const access = await this.loadAccess(transaction, input)
          let continuation = false
          try {
            assertProviderPoolVisibility(access)
          } catch (error) {
            if (!(error instanceof ApiError) || error.code !== "ACTIVITY_INACTIVE") throw error
            if (!canContinueObligations(access) || input.status === "OFFERED") throw error
            continuation = true
          }
          let cursorOfferedAt: string | null = null
          if (cursorId !== null) {
            const cursor = await transaction.query<{ offered_at: string | Date }>(
              `select offered_at
                 from logistics.assignments
                where id = $1 and provider_account_id = $2`,
              [cursorId, input.accountId],
            )
            const cursorRow = cursor.rows[0]
            if (!cursorRow) {
              throw new ApiError("VALIDATION_FAILED", "The pagination cursor is invalid.", 400)
            }
            cursorOfferedAt = toIso(cursorRow.offered_at)
          }
          const result = await transaction.query<AssignmentRow>(
            `select ${ASSIGNMENT_COLUMNS}
               from logistics.assignments
              where provider_account_id = $1
                and ($2::text is null or status = $2)
                and ($6::boolean = false or status <> 'OFFERED')
                and ($4::timestamptz is null or (offered_at, id) < ($4::timestamptz, $5::uuid))
              order by offered_at desc, id desc
              limit $3`,
            [input.accountId, input.status ?? null, limit, cursorOfferedAt, cursorId, continuation],
          )
          return result.rows.map(toAssignment)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async getAssignment(input: AssignmentActionInput): Promise<Assignment> {
    const assignmentId = input.assignmentId.trim()
    if (!isUuid(assignmentId)) {
      throw new ApiError("NOT_FOUND", "The assignment was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadOwnedAssignment(
            transaction,
            assignmentId,
            input.accountId,
            false,
          )
          if (!row) throw new ApiError("NOT_FOUND", "The assignment was not found.", 404)
          const access = await this.loadAccess(transaction, input)
          try {
            assertProviderPoolVisibility(access)
          } catch (error) {
            if (!(error instanceof ApiError) || error.code !== "ACTIVITY_INACTIVE") throw error
            if (!canContinueObligations(access) || row.status === "OFFERED") throw error
          }
          return toAssignment(row)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async accept(input: AssignmentActionInput): Promise<Assignment> {
    const assignmentId = input.assignmentId.trim()
    if (!isUuid(assignmentId)) {
      throw new ApiError("NOT_FOUND", "The assignment was not found.", 404)
    }
    try {
      const outcome = await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => this.acceptInTransaction(transaction, input, assignmentId),
      )
      if (outcome.kind === "expired") {
        throw new ApiError("INVALID_STATE_TRANSITION", "This dispatch offer has expired.", 409)
      }
      if (outcome.kind === "already_assigned") {
        throw new ApiError("ASSIGNMENT_ALREADY_ACCEPTED", ASSIGNMENT_ALREADY_ACCEPTED_MESSAGE, 409)
      }
      if (outcome.kind === "replayed_refusal") {
        throw new ApiError(outcome.code, outcome.message, 409)
      }
      return outcome.assignment
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  private async acceptInTransaction(
    transaction: TransactionContext,
    input: AssignmentActionInput,
    assignmentId: string,
  ): Promise<AcceptOutcome> {
    const idempotency = this.idempotencyTarget(input)
    if (idempotency) {
      const claim = await claimIdempotency(transaction.client, {
        key: idempotency.key,
        scope: idempotency.scope,
        requestHash: idempotency.requestHash,
        expiresAt: new Date(Date.now() + IDEMPOTENCY_KEY_TTL_MS).toISOString(),
      })
      if (claim.status === "conflict") {
        throw new ApiError(
          "CONFLICT",
          "That idempotency key was used for a different request.",
          409,
        )
      }
      if (claim.status === "replay") {
        if (claim.responseStatus >= 400) {
          const body = (claim.responseBody ?? {}) as { code?: string; message?: string }
          const code: AcceptRefusalCode =
            body.code === "ASSIGNMENT_ALREADY_ACCEPTED" || body.code === "INVALID_STATE_TRANSITION"
              ? body.code
              : "CONFLICT"
          return {
            kind: "replayed_refusal",
            code,
            message: body.message ?? "That dispatch offer can no longer be accepted.",
          }
        }
        return { kind: "assignment", assignment: claim.responseBody as Assignment }
      }
    }
    const initial = await this.loadOwnedAssignment(
      transaction,
      assignmentId,
      input.accountId,
      false,
    )
    if (!initial) throw new ApiError("NOT_FOUND", "The assignment was not found.", 404)

    // Serialize acceptances for one order/errand so competing providers queue
    // deterministically instead of deadlocking on each other's offer rows and
    // the partial unique active-assignment index.
    await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `logistics.assignment:${initial.context_type}:${initial.context_id}`,
    ])

    const current = await this.loadOwnedAssignment(transaction, assignmentId, input.accountId, true)
    if (!current) throw new ApiError("NOT_FOUND", "The assignment was not found.", 404)

    if (
      current.status === "ACCEPTED" ||
      current.status === "IN_PROGRESS" ||
      current.status === "COMPLETED"
    ) {
      const assignment = toAssignment(current)
      if (idempotency) {
        await completeIdempotency(transaction.client, {
          key: idempotency.key,
          responseStatus: 200,
          responseBody: assignment,
        })
      }
      return { kind: "assignment", assignment }
    }

    const contextActive = await contextHasActiveAssignment(
      transaction,
      current.context_type,
      current.context_id,
    )
    if (current.status === "CANCELLED" || current.status === "EXPIRED") {
      if (contextActive) {
        if (idempotency) {
          await completeIdempotency(transaction.client, {
            key: idempotency.key,
            responseStatus: 409,
            responseBody: {
              code: "ASSIGNMENT_ALREADY_ACCEPTED",
              message: ASSIGNMENT_ALREADY_ACCEPTED_MESSAGE,
            },
          })
        }
        return { kind: "already_assigned" }
      }
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        current.status === "EXPIRED"
          ? "This dispatch offer has expired."
          : "This dispatch offer was cancelled.",
        409,
      )
    }

    if (contextActive) {
      if (idempotency) {
        await completeIdempotency(transaction.client, {
          key: idempotency.key,
          responseStatus: 409,
          responseBody: {
            code: "ASSIGNMENT_ALREADY_ACCEPTED",
            message: ASSIGNMENT_ALREADY_ACCEPTED_MESSAGE,
          },
        })
      }
      return { kind: "already_assigned" }
    }

    const access = await this.loadAccess(transaction, input)
    const payoutVerified = await hasVerifiedPayoutDestinationInTransaction(
      transaction,
      input.accountId,
    )
    this.assertAcceptCapability(access, payoutVerified)

    const request = await loadDispatchRequestContext(
      transaction,
      current.context_type,
      current.context_id,
    )
    if (!request) throw new ApiError("NOT_FOUND", "The request was not found.", 404)

    const now = await this.databaseNow(transaction)
    if (current.expires_at !== null && Date.parse(toIso(current.expires_at)) <= now.getTime()) {
      await expireOffersInTransaction(transaction, {
        environment: input.context.environment,
        contextType: current.context_type,
        contextId: current.context_id,
        dueAt: toIso(now),
        limit: 500,
      })
      const activeAfter = await contextHasActiveAssignment(
        transaction,
        current.context_type,
        current.context_id,
      )
      if (activeAfter) {
        if (idempotency) {
          await completeIdempotency(transaction.client, {
            key: idempotency.key,
            responseStatus: 409,
            responseBody: {
              code: "ASSIGNMENT_ALREADY_ACCEPTED",
              message: ASSIGNMENT_ALREADY_ACCEPTED_MESSAGE,
            },
          })
        }
        return { kind: "already_assigned" }
      }
      if (idempotency) {
        await completeIdempotency(transaction.client, {
          key: idempotency.key,
          responseStatus: 409,
          responseBody: {
            code: "INVALID_STATE_TRANSITION",
            message: "This dispatch offer has expired.",
          },
        })
      }
      return { kind: "expired" }
    }

    const evaluation = await evaluateDispatchCandidates(
      transaction,
      this.geo,
      { radiusMetres: this.config.dispatch.radiusMetres },
      request,
      { onlyProviderAccountId: input.accountId },
    )
    const candidate = evaluation.candidates[0]
    if (!candidate) {
      throw new ApiError("INTERNAL_ERROR", "The dispatch candidate is missing.", 500)
    }
    const decision = evaluateDispatchCandidate(candidate)
    if (!decision.eligible) this.throwEligibilityDenied(decision.exclusionReasons, request)

    const updated = await transaction.query<AssignmentRow>(
      `update logistics.assignments
          set status = 'ACCEPTED'
        where id = $1 and provider_account_id = $2 and status = 'OFFERED'
        returning ${ASSIGNMENT_COLUMNS}`,
      [current.id, input.accountId],
    )
    const accepted = updated.rows[0]
    if (!accepted) {
      const activeNow = await contextHasActiveAssignment(
        transaction,
        current.context_type,
        current.context_id,
      )
      if (activeNow) {
        if (idempotency) {
          await completeIdempotency(transaction.client, {
            key: idempotency.key,
            responseStatus: 409,
            responseBody: {
              code: "ASSIGNMENT_ALREADY_ACCEPTED",
              message: ASSIGNMENT_ALREADY_ACCEPTED_MESSAGE,
            },
          })
        }
        return { kind: "already_assigned" }
      }
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "This dispatch offer can no longer be accepted.",
        409,
      )
    }

    if (current.context_type === "order") {
      await assignOrderRider(transaction, {
        orderId: current.context_id,
        providerAccountId: input.accountId,
        actor: input,
        capability: "logistics.assignment.accept",
      })
    } else {
      await assignErrandProvider(transaction, {
        errandId: current.context_id,
        providerAccountId: input.accountId,
        actor: input,
        capability: "logistics.assignment.accept",
        requesterAccountId: accepted.requester_account_id,
      })
    }

    await createDeliveryForAcceptedAssignment(transaction, {
      assignmentId: accepted.id,
      contextType: accepted.context_type,
      contextId: accepted.context_id,
      requesterAccountId: accepted.requester_account_id,
      providerAccountId: accepted.provider_account_id,
      pickupArea: request.pickupArea,
      dropoffArea: request.dropoffArea,
      podConfirmation: this.config.podConfirmation,
    })

    const competing = await cancelCompetingDispatchOffers(transaction, accepted.id)
    const acceptedAt = toIso(accepted.accepted_at ?? accepted.updated_at)
    await this.auditUserAssignment(
      transaction,
      input,
      LOGISTICS_DISPATCH_AUDIT_ACTIONS.assignmentAccepted,
      accepted.id,
      { status: "OFFERED" },
      {
        status: "ACCEPTED",
        contextType: accepted.context_type,
        contextId: accepted.context_id,
        acceptedAt,
        expiresAt: toIsoNullable(accepted.expires_at),
      },
      "logistics.assignment.accept",
    )
    await appendOutbox(transaction.client, {
      eventType: "logistics.assignment_accepted",
      aggregateType: "logistics_assignment",
      aggregateId: accepted.id,
      payload: {
        assignmentId: accepted.id,
        contextType: accepted.context_type,
        contextId: accepted.context_id,
        requesterAccountId: accepted.requester_account_id,
        sellerAccountId: accepted.seller_account_id,
        providerAccountId: accepted.provider_account_id,
        acceptedAt,
      },
    })

    for (const offer of competing) {
      await this.auditUserAssignment(
        transaction,
        input,
        LOGISTICS_DISPATCH_AUDIT_ACTIONS.assignmentCancelled,
        offer.id,
        { status: "OFFERED" },
        {
          status: "CANCELLED",
          contextType: offer.contextType,
          contextId: offer.contextId,
          reason: "ANOTHER_PROVIDER_ACCEPTED",
          cancelledAt: offer.cancelledAt,
        },
        "logistics.assignment.accept",
      )
      await appendOutbox(transaction.client, {
        eventType: "logistics.assignment_cancelled",
        aggregateType: "logistics_assignment",
        aggregateId: offer.id,
        payload: {
          assignmentId: offer.id,
          contextType: offer.contextType,
          contextId: offer.contextId,
          providerAccountId: offer.providerAccountId,
          reason: "ANOTHER_PROVIDER_ACCEPTED",
          cancelledAt: offer.cancelledAt,
        },
      })
    }

    const assignment = toAssignment(accepted)
    if (idempotency) {
      await completeIdempotency(transaction.client, {
        key: idempotency.key,
        responseStatus: 200,
        responseBody: assignment,
      })
    }
    return { kind: "assignment", assignment }
  }

  private idempotencyTarget(
    input: AssignmentActionInput,
  ): { readonly key: string; readonly scope: string; readonly requestHash: string } | null {
    if (!input.idempotencyKey) return null
    if (!input.requestHash) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "An idempotency request fingerprint is required.",
        400,
      )
    }
    return {
      key: `${ASSIGNMENT_ACCEPT_IDEMPOTENCY_SCOPE}:${input.accountId}:${input.idempotencyKey}`,
      scope: ASSIGNMENT_ACCEPT_IDEMPOTENCY_SCOPE,
      requestHash: input.requestHash,
    }
  }

  private assertAcceptCapability(access: AccessContext, payoutVerified: boolean): string {
    const decision = evaluateCapability(
      { ...access, payoutAccountBound: payoutVerified },
      "logistics.assignment.accept",
    )
    if (decision.allowed) return "logistics.assignment.accept"
    switch (decision.reason) {
      case "ACTIVITY_INACTIVE":
        throw new ApiError(
          "ACTIVITY_INACTIVE",
          "Activate Provide logistics before accepting a dispatch.",
          403,
        )
      case "VERIFICATION_REQUIRED":
        throw new ApiError(
          "VERIFICATION_REQUIRED",
          "Identity and logistics verification must be approved to accept a dispatch.",
          403,
        )
      case "KYC_REQUIRED":
        throw new ApiError(
          "KYC_REQUIRED",
          "KYC tier 1 or above is required to accept a dispatch.",
          403,
        )
      case "PAYOUT_ACCOUNT_REQUIRED":
        throw new ApiError(
          "PAYOUT_ACCOUNT_REQUIRED",
          "A verified payout destination is required before accepting a dispatch.",
          403,
        )
      default:
        throw new ApiError("FORBIDDEN", "You do not have permission to accept a dispatch.", 403)
    }
  }

  private throwEligibilityDenied(
    reasons: readonly DispatchExclusionReason[],
    request: DispatchRequestContext,
  ): never {
    for (const reason of reasons) {
      switch (reason) {
        case "REQUEST_NOT_ELIGIBLE":
          if (request.assignedProviderAccountId !== null) {
            throw new ApiError(
              "ASSIGNMENT_ALREADY_ACCEPTED",
              ASSIGNMENT_ALREADY_ACCEPTED_MESSAGE,
              409,
            )
          }
          throw new ApiError(
            "INVALID_STATE_TRANSITION",
            "This request is not eligible for dispatch.",
            409,
          )
        case "SELF_REQUEST":
          throw new ApiError("SELF_DEALING_FORBIDDEN", "You cannot accept your own request.", 403)
        case "ALREADY_ASSIGNED":
          throw new ApiError("CONFLICT", "The provider already has an active assignment.", 409)
        case "ACCOUNT_INACTIVE":
          throw new ApiError("FORBIDDEN", "The provider account is not active.", 403)
        case "ACTIVITY_INACTIVE":
          throw new ApiError(
            "ACTIVITY_INACTIVE",
            "Activate Provide logistics before accepting a dispatch.",
            403,
          )
        case "IDENTITY_NOT_APPROVED":
        case "LOGISTICS_NOT_APPROVED":
          throw new ApiError(
            "VERIFICATION_REQUIRED",
            "Identity and logistics verification must be approved to accept a dispatch.",
            403,
          )
        case "KYC_REQUIRED":
          throw new ApiError(
            "KYC_REQUIRED",
            "KYC tier 1 or above is required to accept a dispatch.",
            403,
          )
        case "PAYOUT_DESTINATION_REQUIRED":
          throw new ApiError(
            "PAYOUT_ACCOUNT_REQUIRED",
            "A verified payout destination is required before accepting a dispatch.",
            403,
          )
        case "PROVIDER_INACTIVE":
          throw new ApiError(
            "FORBIDDEN",
            "An active provider profile is required to accept a dispatch.",
            403,
          )
        case "PROVIDER_UNAVAILABLE":
          throw new ApiError(
            "FORBIDDEN",
            "Set your availability to AVAILABLE before accepting a dispatch.",
            403,
          )
        case "SERVICE_AREA_MISMATCH":
          throw new ApiError(
            "FORBIDDEN",
            "This request is outside your provider service area.",
            403,
          )
        case "TRANSPORT_MISMATCH":
          throw new ApiError(
            "FORBIDDEN",
            "Your provider transport type cannot serve this request.",
            403,
          )
        case "OUT_OF_RADIUS":
          throw new ApiError("FORBIDDEN", "This request is outside the dispatch radius.", 403)
        default:
          throw new ApiError("FORBIDDEN", "The provider is not eligible for this dispatch.", 403)
      }
    }
    throw new ApiError("FORBIDDEN", "The provider is not eligible for this dispatch.", 403)
  }

  private async loadOwnedAssignment(
    transaction: TransactionContext,
    assignmentId: string,
    accountId: string,
    forUpdate: boolean,
  ): Promise<AssignmentRow | null> {
    const result = await transaction.query<AssignmentRow>(
      `select ${ASSIGNMENT_COLUMNS}
         from logistics.assignments
        where id = $1 and provider_account_id = $2${forUpdate ? " for update" : ""}`,
      [assignmentId, accountId],
    )
    return result.rows[0] ?? null
  }

  private async databaseNow(transaction: TransactionContext): Promise<Date> {
    const clock = await transaction.query<{ at: string | Date }>("select now() as at")
    const raw = clock.rows[0]?.at
    if (!raw) throw new ApiError("INTERNAL_ERROR", "The dispatch clock could not be resolved.", 500)
    return new Date(toIso(raw))
  }

  private async auditUserAssignment(
    transaction: TransactionContext,
    input: AssignmentActionInput,
    action: string,
    assignmentId: string,
    beforeSummary: Record<string, unknown>,
    afterSummary: Record<string, unknown>,
    capability: string,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "logistics_assignment",
      targetId: assignmentId,
      beforeSummary,
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      capability,
    })
  }

  private async loadAccess(
    transaction: TransactionContext,
    input: LogisticsActor,
  ): Promise<AccessContext> {
    return loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
  }
}

interface ExpireOffersTransactionInput {
  readonly environment: string
  readonly contextType: string
  readonly contextId: string
  readonly dueAt: string
  readonly limit: number
}

/**
 * Expires every due OFFERED assignment for one request context, writing system
 * audit rows and outbox events (per expired offer plus one reassignment hint
 * when no active assignment remains) in the caller's transaction. Replayed
 * after the offers are no longer OFFERED it updates nothing and emits nothing.
 */
async function expireOffersInTransaction(
  transaction: TransactionContext,
  input: ExpireOffersTransactionInput,
): Promise<number> {
  const rows = await expireDueDispatchOffers(transaction, {
    contextType: input.contextType,
    contextId: input.contextId,
    dueAt: input.dueAt,
    limit: input.limit,
  })
  if (rows.length === 0) return 0

  for (const row of rows) {
    await appendAudit(transaction.client, {
      actorType: "system",
      actorId: SYSTEM_ACTOR_ID,
      actorAudience: "system",
      environment: input.environment,
      action: LOGISTICS_DISPATCH_AUDIT_ACTIONS.assignmentExpired,
      targetType: "logistics_assignment",
      targetId: row.id,
      beforeSummary: { status: "OFFERED" },
      afterSummary: {
        status: "EXPIRED",
        contextType: row.contextType,
        contextId: row.contextId,
        offerExpiresAt: row.expiresAt,
      },
    })
    await appendOutbox(
      transaction.client,
      {
        eventType: "logistics.assignment_expired",
        aggregateType: "logistics_assignment",
        aggregateId: row.id,
        payload: {
          assignmentId: row.id,
          contextType: row.contextType,
          contextId: row.contextId,
          providerAccountId: row.providerAccountId,
          expiresAt: row.expiresAt,
        },
      },
      { viaFunction: true },
    )
  }

  if (rows.some((row) => row.reassignmentHintNeeded)) {
    await appendAudit(transaction.client, {
      actorType: "system",
      actorId: SYSTEM_ACTOR_ID,
      actorAudience: "system",
      environment: input.environment,
      action: LOGISTICS_DISPATCH_AUDIT_ACTIONS.reassignmentHint,
      targetType: "dispatch",
      targetId: input.contextId,
      afterSummary: {
        contextType: input.contextType,
        contextId: input.contextId,
        expiredCount: rows.length,
        offerExpiresAt: input.dueAt,
        hint: "REASSIGNMENT_REQUIRED",
      },
    })
    await appendOutbox(
      transaction.client,
      {
        eventType: "logistics.dispatch_reassignment_hint",
        aggregateType: "dispatch",
        aggregateId: input.contextId,
        payload: {
          contextType: input.contextType,
          contextId: input.contextId,
          expiredCount: rows.length,
          offerExpiresAt: input.dueAt,
        },
      },
      { viaFunction: true },
    )
  }
  return rows.length
}

/**
 * Scheduled dispatch-offer expiry (EP-04-020 worker seam).
 *
 * Runs the narrow security-definer expiry function for one request context,
 * writes system audit rows and emits assignment-expired/reassignment-hint
 * outbox events in the same transaction. A replay after the offers are no
 * longer OFFERED returns zero rows and emits nothing (idempotent).
 */
@Injectable()
export class LogisticsAssignmentExpiryService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async expireScheduled(input: ExpireScheduledOffersInput): Promise<{ readonly expired: number }> {
    const parsed = dispatchTimeoutScheduledPayloadSchema.safeParse({
      contextType: input.contextType,
      contextId: input.contextId,
      offerExpiresAt: input.offerExpiresAt,
    })
    if (!parsed.success) {
      throw new ApiError("VALIDATION_FAILED", "The dispatch timeout payload is invalid.", 400)
    }
    try {
      return await this.database.withTransaction({}, async (transaction) => ({
        expired: await expireOffersInTransaction(transaction, {
          environment: input.environment,
          contextType: parsed.data.contextType,
          contextId: parsed.data.contextId,
          dueAt: parsed.data.offerExpiresAt,
          limit: 500,
        }),
      }))
    } catch (error) {
      mapLogisticsError(error)
    }
  }
}
