import { Inject, Injectable } from "@nestjs/common"
import {
  errandEventSchema,
  errandLifecycleSchema,
  moneyAmountSchema,
  type ErrandEvent,
  type ErrandLifecycle,
  type ErrandStatus,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { EP04_AUTO_RELEASE_WINDOW_MS } from "../../domain/ep04-split"
import { appendAudit, appendOutbox } from "../platform"
import type { ErrandActor } from "./actor"
import { evaluateErrandReleaseEligibility, isUuid } from "./domain/errands"
import { mapErrandError } from "./errors"

/**
 * Errand lifecycle orchestration over delivery progress/completion
 * (EP-04-023).
 *
 * The errands module remains the owner of the errand lifecycle. Delivery
 * transitions call these transaction helpers so the errand status, append-only
 * history, audit and outbox advance atomically with the delivery event. The
 * participant projection is minimal (no exact address/contact/description) and
 * computes D-04-06 release eligibility without moving money (release execution
 * belongs to EP-04-030/033).
 */
export const ERRAND_LIFECYCLE_AUDIT_ACTIONS = {
  assigned: "errands.request_assigned",
  progressed: "errands.request_progressed",
  delivered: "errands.request_delivered",
} as const

export const ERRAND_LIFECYCLE_OUTBOX_EVENTS = {
  assigned: "errand.assigned",
  progressed: "errand.progressed",
  delivered: "errand.delivered",
} as const

interface LifecycleRow {
  id: string
  status: ErrandStatus
  title: string
  pickup_area: string
  dropoff_area: string
  weight_kg: string | number
  distance_km: string | number | null
  quoted_fee_amount: string | number | null
  quoted_rider_payout: string | number | null
  currency: string
  refund_route: "NOT_REQUIRED" | "FULL_REFUND" | "DISPUTE_ONLY" | null
  submitted_at: string | Date | null
  delivered_at: string | Date | null
  confirmed_at: string | Date | null
  completed_at: string | Date | null
  cancelled_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface LifecycleEventRow {
  id: string
  errand_id: string
  status: ErrandStatus
  summary: string
  occurred_at: string | Date
}

interface ProgressRow {
  id: string
  requester_account_id: string
  status: ErrandStatus
  previous_status: ErrandStatus
  transitioned: boolean
  updated_at: string | Date
}

interface CompletionRow extends ProgressRow {
  delivered_at: string | Date | null
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function moneyTextNullable(value: string | number | null): string | null {
  if (value === null) return null
  const text = String(value)
  return moneyAmountSchema.safeParse(text).success ? text : Number(text).toFixed(4)
}

function measureText(value: string | number): string {
  return String(value)
}

function measureTextNullable(value: string | number | null): string | null {
  return value === null ? null : measureText(value)
}

function normaliseErrandId(value: string): string {
  const trimmed = value.trim()
  if (!isUuid(trimmed)) {
    throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
  }
  return trimmed
}

function toLifecycleEvent(row: LifecycleEventRow): ErrandEvent {
  return errandEventSchema.parse({
    id: row.id,
    errandId: row.errand_id,
    status: row.status,
    summary: row.summary,
    occurredAt: toIso(row.occurred_at),
  })
}

export interface ErrandLifecycleReadInput extends ErrandActor {
  readonly errandId: string
}

export interface ErrandDeliveryLifecycleInput {
  readonly errandId: string
  readonly actor: ErrandActor
  readonly capability?: string | undefined
  readonly deliveryId?: string | undefined
}

export interface ErrandLifecycleTransitionResult {
  readonly changed: boolean
  readonly status: ErrandStatus
  readonly deliveryId?: string | undefined
}

@Injectable()
export class ErrandsLifecycleService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Requester or assigned rider lifecycle projection with status history. */
  async getLifecycle(input: ErrandLifecycleReadInput): Promise<ErrandLifecycle> {
    const errandId = normaliseErrandId(input.errandId)
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<LifecycleRow>(
            `select id, status, title, pickup_area, dropoff_area, weight_kg,
                    distance_km, quoted_fee_amount, quoted_rider_payout, currency,
                    refund_route, submitted_at, delivered_at, confirmed_at,
                    completed_at, cancelled_at, created_at, updated_at
               from errands.errand_participant_lifecycle($1::uuid)`,
            [errandId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The errand was not found.", 404)
          const events = await transaction.query<LifecycleEventRow>(
            `select id, errand_id, status, summary, occurred_at
               from errands.errand_participant_events($1::uuid)`,
            [errandId],
          )
          const clock = await transaction.query<{ at: string | Date }>("select now() as at")
          const nowRaw = clock.rows[0]?.at
          const now = nowRaw ? toIso(nowRaw) : new Date().toISOString()
          const deliveredAt = toIsoNullable(row.delivered_at)
          const confirmedAt = toIsoNullable(row.confirmed_at)
          return errandLifecycleSchema.parse({
            errandId: row.id,
            status: row.status,
            title: row.title,
            pickupArea: row.pickup_area,
            dropoffArea: row.dropoff_area,
            weightKg: measureText(row.weight_kg),
            distanceKm: measureTextNullable(row.distance_km),
            quotedFeeAmount: moneyTextNullable(row.quoted_fee_amount),
            quotedRiderPayout: moneyTextNullable(row.quoted_rider_payout),
            currency: row.currency,
            refundRoute: row.refund_route,
            submittedAt: toIsoNullable(row.submitted_at),
            deliveredAt,
            confirmedAt,
            completedAt: toIsoNullable(row.completed_at),
            cancelledAt: toIsoNullable(row.cancelled_at),
            createdAt: toIso(row.created_at),
            updatedAt: toIso(row.updated_at),
            releaseEligibility: evaluateErrandReleaseEligibility({
              status: row.status,
              deliveredAt,
              confirmedAt,
              now,
            }),
            events: events.rows.map(toLifecycleEvent),
          })
        },
      )
    } catch (error) {
      mapErrandError(error)
    }
  }
}

/**
 * Records errand assignment side effects after the owning SQL assignment
 * transition succeeded: audit and outbox only (the SQL function owns the
 * errand status/event update). Called inside the acceptance transaction.
 */
export async function recordErrandAssignedSideEffects(
  transaction: TransactionContext,
  input: {
    readonly errandId: string
    readonly requesterAccountId: string
    readonly providerAccountId: string
    readonly actor: ErrandActor
    readonly capability?: string | undefined
  },
): Promise<void> {
  await appendAudit(transaction.client, {
    actorType: "user",
    actorId: input.actor.userId,
    actorAudience: input.actor.context.audience,
    environment: input.actor.context.environment,
    action: ERRAND_LIFECYCLE_AUDIT_ACTIONS.assigned,
    targetType: "errand_request",
    targetId: input.errandId,
    beforeSummary: { status: "SUBMITTED" },
    afterSummary: { status: "ASSIGNED", previousStatus: "SUBMITTED" },
    ip: input.actor.context.ip,
    userAgent: input.actor.context.userAgent,
    correlationId: input.actor.context.correlationId,
    ...(input.capability === undefined ? {} : { capability: input.capability }),
  })
  await appendOutbox(transaction.client, {
    eventType: ERRAND_LIFECYCLE_OUTBOX_EVENTS.assigned,
    aggregateType: "errand_request",
    aggregateId: input.errandId,
    payload: {
      errandId: input.errandId,
      requesterAccountId: input.requesterAccountId,
      assignedProviderAccountId: input.providerAccountId,
      status: "ASSIGNED",
    },
  })
}

/**
 * Advances an errand ASSIGNED -> IN_PROGRESS in the delivery progress
 * transaction. Idempotent when already IN_PROGRESS; audit/outbox are written
 * only on the real transition. The database function verifies the caller is
 * the assigned provider.
 */
export async function recordErrandDeliveryProgress(
  transaction: TransactionContext,
  input: ErrandDeliveryLifecycleInput,
): Promise<ErrandLifecycleTransitionResult> {
  try {
    const result = await transaction.query<ProgressRow>(
      `select id, requester_account_id, status, previous_status, transitioned, updated_at
         from errands.record_delivery_progress($1::uuid, $2::uuid)`,
      [input.errandId, input.actor.accountId],
    )
    const row = result.rows[0]
    if (!row) {
      throw new ApiError("INTERNAL_ERROR", "The errand lifecycle transition failed.", 500)
    }
    if (!row.transitioned) {
      return {
        changed: false,
        status: row.status,
        ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
      }
    }
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.actor.userId,
      actorAudience: input.actor.context.audience,
      environment: input.actor.context.environment,
      action: ERRAND_LIFECYCLE_AUDIT_ACTIONS.progressed,
      targetType: "errand_request",
      targetId: input.errandId,
      beforeSummary: { status: row.previous_status },
      afterSummary: {
        status: row.status,
        previousStatus: row.previous_status,
        ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
      },
      ip: input.actor.context.ip,
      userAgent: input.actor.context.userAgent,
      correlationId: input.actor.context.correlationId,
      ...(input.capability === undefined ? {} : { capability: input.capability }),
    })
    await appendOutbox(transaction.client, {
      eventType: ERRAND_LIFECYCLE_OUTBOX_EVENTS.progressed,
      aggregateType: "errand_request",
      aggregateId: input.errandId,
      payload: {
        errandId: input.errandId,
        requesterAccountId: row.requester_account_id,
        assignedProviderAccountId: input.actor.accountId,
        status: row.status,
        previousStatus: row.previous_status,
        ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
      },
    })
    return {
      changed: true,
      status: row.status,
      ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
    }
  } catch (error) {
    mapErrandError(error)
  }
}

/**
 * Advances an errand IN_PROGRESS -> DELIVERED in the delivery completion
 * transaction, including the server delivered_at timestamp (set by the errand
 * trigger) and the D-04-06 48-hour auto-release eligibility instant. Audit and
 * outbox are written only on the real transition.
 */
export async function recordErrandDeliveryCompleted(
  transaction: TransactionContext,
  input: ErrandDeliveryLifecycleInput,
): Promise<ErrandLifecycleTransitionResult> {
  try {
    const result = await transaction.query<CompletionRow>(
      `select id, requester_account_id, status, previous_status, transitioned,
              delivered_at, updated_at
         from errands.record_delivery_completion($1::uuid, $2::uuid)`,
      [input.errandId, input.actor.accountId],
    )
    const row = result.rows[0]
    if (!row) {
      throw new ApiError("INTERNAL_ERROR", "The errand lifecycle transition failed.", 500)
    }
    if (row.delivered_at === null) {
      throw new ApiError("INTERNAL_ERROR", "The errand delivered timestamp is missing.", 500)
    }
    const deliveredAt = toIso(row.delivered_at)
    const autoReleaseAt = new Date(
      Date.parse(deliveredAt) + EP04_AUTO_RELEASE_WINDOW_MS,
    ).toISOString()
    if (!row.transitioned) {
      return {
        changed: false,
        status: row.status,
        ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
      }
    }
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.actor.userId,
      actorAudience: input.actor.context.audience,
      environment: input.actor.context.environment,
      action: ERRAND_LIFECYCLE_AUDIT_ACTIONS.delivered,
      targetType: "errand_request",
      targetId: input.errandId,
      beforeSummary: { status: row.previous_status },
      afterSummary: {
        status: row.status,
        previousStatus: row.previous_status,
        deliveredAt,
        autoReleaseAt,
        releaseRule: "D-04-06_48_HOUR",
        moneyMoved: false,
        ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
      },
      ip: input.actor.context.ip,
      userAgent: input.actor.context.userAgent,
      correlationId: input.actor.context.correlationId,
      ...(input.capability === undefined ? {} : { capability: input.capability }),
    })
    await appendOutbox(transaction.client, {
      eventType: ERRAND_LIFECYCLE_OUTBOX_EVENTS.delivered,
      aggregateType: "errand_request",
      aggregateId: input.errandId,
      payload: {
        errandId: input.errandId,
        requesterAccountId: row.requester_account_id,
        assignedProviderAccountId: input.actor.accountId,
        status: row.status,
        previousStatus: row.previous_status,
        deliveredAt,
        autoReleaseAt,
        ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
      },
    })
    return {
      changed: true,
      status: row.status,
      ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
    }
  } catch (error) {
    mapErrandError(error)
  }
}
