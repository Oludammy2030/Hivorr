import { Inject, Injectable, Optional } from "@nestjs/common"
import {
  PROOF_OF_DELIVERY_MAX_FILES,
  deliveryConfirmationCodeViewSchema,
  deliveryLegSchema,
  deliverySchema,
  deliveryStopSchema,
  trackingEventSchema,
  type AssignmentContextType,
  type Delivery,
  type DeliveryConfirmationCodeView,
  type DeliveryLeg,
  type DeliveryProgressAction,
  type DeliveryStatus,
  type DeliveryStop,
  type TrackingEvent,
  type TrackingEventType,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { IDEMPOTENCY_KEY_TTL_MS } from "../../common/idempotency"
import { API_CONFIG, type ApiConfig } from "../../config"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { evaluateCapability, type AccessContext } from "../../domain/capabilities"
import { recordErrandDeliveryCompleted, recordErrandDeliveryProgress } from "../errands"
import { loadAccessContext } from "../identity"
import { recordOrderDeliveryCompleted } from "../market"
import { appendAudit, appendOutbox, claimIdempotency, completeIdempotency } from "../platform"
import type { LogisticsActor } from "./actor"
import {
  normaliseDeliveryStopLabel,
  normaliseProofNote,
  parseTrackingEventCursor,
  progressActionTarget,
} from "./domain/delivery"
import { isUuid } from "./domain/logistics"
import { mapLogisticsError } from "./errors"
import {
  PodConfirmationConfigurationError,
  assertPodConfirmationKey,
  derivePodConfirmationCode,
  hashPodConfirmationCode,
  verifyPodConfirmationCode,
} from "./pod-confirmation"
import { TRACKING_STREAM_NOTIFIER, type TrackingStreamNotifier } from "./tracking-stream.service"

export const LOGISTICS_DELIVERY_AUDIT_ACTIONS = {
  progressed: "logistics.delivery_progressed",
  stopCompleted: "logistics.delivery_stop_completed",
  completed: "logistics.delivery_completed",
  confirmationCodeViewed: "logistics.delivery_confirmation_code_viewed",
} as const

export const LOGISTICS_DELIVERY_IDEMPOTENCY_SCOPES = {
  progress: "logistics.delivery.progress",
  completeStop: "logistics.delivery.stop_complete",
  complete: "logistics.delivery.complete",
} as const

const CONFIRMATION_CODE_REFUSAL_MESSAGE = "The confirmation code could not be verified."
const ACTIVE_DELIVERY_STATUSES: readonly DeliveryStatus[] = [
  "ASSIGNED",
  "PICKED_UP",
  "IN_TRANSIT",
  "ARRIVED",
]

export const LOGISTICS_ASSIGNMENT_AUDIT_ACTIONS = {
  started: "logistics.assignment_started",
  completed: "logistics.assignment_completed",
} as const

const DELIVERY_COLUMNS = `id, assignment_id, context_type, context_id,
  requester_account_id, provider_account_id, status, proof_note,
  proof_recorded_at, proof_recorded_by_account_id, completed_at, created_at, updated_at`
const STOP_COLUMNS = `id, delivery_id, sequence, label, status, completed_at`
const LEG_COLUMNS = `id, delivery_id, sequence, status, started_at, completed_at`
const EVENT_COLUMNS = `id, delivery_id, context_type, context_id, sequence,
  event_type, delivery_status, stop_sequence, occurred_at`

const RIDER_ONLY_MESSAGE = "Only the assigned rider can update this delivery."

interface DeliveryRow {
  id: string
  assignment_id: string
  context_type: AssignmentContextType
  context_id: string
  requester_account_id: string
  provider_account_id: string
  status: DeliveryStatus
  proof_note: string | null
  proof_recorded_at: string | Date | null
  proof_recorded_by_account_id: string | null
  completed_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

interface DeliveryStopRow {
  id: string
  delivery_id: string
  sequence: number
  label: string
  status: DeliveryStop["status"]
  completed_at: string | Date | null
}

interface DeliveryLegRow {
  id: string
  delivery_id: string
  sequence: number
  status: DeliveryLeg["status"]
  started_at: string | Date | null
  completed_at: string | Date | null
}

interface TrackingEventRow {
  id: string
  delivery_id: string
  context_type: AssignmentContextType
  context_id: string
  sequence: number
  event_type: TrackingEventType
  delivery_status: DeliveryStatus
  stop_sequence: number | null
  occurred_at: string | Date
}

interface EvidenceSelectionRow {
  id: string
  scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
  content_type: string
}

interface ConfirmationStateRow {
  code_hash: string
  key_id: string
  failed_attempts: number
  locked_until: string | Date | null
  used_at: string | Date | null
  invalidated_at: string | Date | null
  is_locked: boolean
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

function toDeliveryStop(row: DeliveryStopRow): DeliveryStop {
  return deliveryStopSchema.parse({
    id: row.id,
    deliveryId: row.delivery_id,
    sequence: row.sequence,
    label: row.label,
    status: row.status,
    completedAt: toIsoNullable(row.completed_at),
  })
}

function toDeliveryLeg(row: DeliveryLegRow): DeliveryLeg {
  return deliveryLegSchema.parse({
    id: row.id,
    deliveryId: row.delivery_id,
    sequence: row.sequence,
    status: row.status,
    startedAt: toIsoNullable(row.started_at),
    completedAt: toIsoNullable(row.completed_at),
  })
}

function toTrackingEvent(row: TrackingEventRow): TrackingEvent {
  return trackingEventSchema.parse({
    id: row.id,
    contextType: row.context_type,
    contextId: row.context_id,
    deliveryId: row.delivery_id,
    sequence: row.sequence,
    eventType: row.event_type,
    deliveryStatus: row.delivery_status,
    stopSequence: row.stop_sequence,
    occurredAt: toIso(row.occurred_at),
  })
}

function deliveryNotFound(): never {
  throw new ApiError("NOT_FOUND", "The delivery was not found.", 404)
}

function stopNotFound(): never {
  throw new ApiError("NOT_FOUND", "The delivery stop was not found.", 404)
}

function invalidTransition(message: string): never {
  throw new ApiError("INVALID_STATE_TRANSITION", message, 409)
}

/**
 * Creates the one delivery, its ordered default pickup/drop-off stops, initial
 * leg and initial append-only tracking event inside the assignment acceptance
 * transaction. Stops carry only safe request area labels; exact addresses and
 * contact details are never copied.
 */
export async function createDeliveryForAcceptedAssignment(
  transaction: TransactionContext,
  input: {
    readonly assignmentId: string
    readonly contextType: AssignmentContextType
    readonly contextId: string
    readonly requesterAccountId: string
    readonly providerAccountId: string
    readonly pickupArea?: string | null | undefined
    readonly dropoffArea?: string | null | undefined
    readonly podConfirmation: {
      readonly key: string | undefined
      readonly keyId: string
    }
  },
): Promise<string> {
  try {
    assertPodConfirmationKey(input.podConfirmation.key)
  } catch (error) {
    if (error instanceof PodConfirmationConfigurationError) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Delivery confirmation is not configured.", 503)
    }
    throw error
  }
  const inserted = await transaction.query<{ id: string }>(
    `insert into logistics.deliveries
       (assignment_id, context_type, context_id, requester_account_id, provider_account_id)
     values ($1, $2, $3, $4, $5)
     returning id`,
    [
      input.assignmentId,
      input.contextType,
      input.contextId,
      input.requesterAccountId,
      input.providerAccountId,
    ],
  )
  const deliveryId = inserted.rows[0]?.id
  if (!deliveryId) {
    throw new ApiError("INTERNAL_ERROR", "The delivery could not be created.", 500)
  }
  const pickupLabel = normaliseDeliveryStopLabel(input.pickupArea, "Pickup")
  const dropoffLabel = normaliseDeliveryStopLabel(input.dropoffArea, "Drop-off")
  await transaction.query(
    `insert into logistics.delivery_stops (delivery_id, sequence, label)
     values ($1, 1, $2), ($1, 2, $3)`,
    [deliveryId, pickupLabel, dropoffLabel],
  )
  await transaction.query(
    `insert into logistics.delivery_legs (delivery_id, sequence) values ($1, 1)`,
    [deliveryId],
  )
  await transaction.query(
    `insert into logistics.delivery_events
       (delivery_id, context_type, context_id, sequence, event_type,
        delivery_status, stop_sequence)
     values ($1, $2, $3, 1, 'DELIVERY_STATUS_CHANGED', 'ASSIGNED', null)`,
    [deliveryId, input.contextType, input.contextId],
  )
  const confirmationCode = derivePodConfirmationCode(input.podConfirmation.key, deliveryId)
  const codeHash = hashPodConfirmationCode(input.podConfirmation.key, deliveryId, confirmationCode)
  await transaction.query(
    `insert into logistics.delivery_confirmation_codes (delivery_id, code_hash, key_id)
     values ($1, $2, $3)
     on conflict (delivery_id) do nothing`,
    [deliveryId, codeHash, input.podConfirmation.keyId],
  )
  return deliveryId
}

export interface DeliveryReadInput extends LogisticsActor {
  readonly deliveryId: string
}

export interface DeliveryByAssignmentInput extends LogisticsActor {
  readonly assignmentId: string
}

export interface ProgressDeliveryInput extends LogisticsActor {
  readonly deliveryId: string
  readonly action: DeliveryProgressAction
  readonly stopId?: string | undefined
  readonly idempotencyKey?: string | undefined
  readonly requestHash?: string | undefined
}

export interface CompleteStopInput extends LogisticsActor {
  readonly deliveryId: string
  readonly stopId: string
  readonly idempotencyKey?: string | undefined
  readonly requestHash?: string | undefined
}

export interface CompleteDeliveryInput extends LogisticsActor {
  readonly deliveryId: string
  readonly note?: string | undefined
  readonly evidenceIds?: readonly string[] | undefined
  readonly confirmationCode: string
  readonly idempotencyKey?: string | undefined
  readonly requestHash?: string | undefined
}

export interface ListDeliveryEventsInput extends LogisticsActor {
  readonly deliveryId: string
  readonly cursor?: string | undefined
  readonly limit?: number | undefined
}

export interface RecipientConfirmationCodeInput extends LogisticsActor {
  readonly deliveryId: string
}

type CompleteOutcome =
  | { readonly kind: "completed"; readonly delivery: Delivery }
  | { readonly kind: "refused" }

@Injectable()
export class LogisticsDeliveryService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Optional()
    @Inject(TRACKING_STREAM_NOTIFIER)
    private readonly trackingNotifier?: TrackingStreamNotifier,
    @Optional()
    @Inject(API_CONFIG)
    private readonly config?: ApiConfig,
  ) {}

  async getByAssignment(input: DeliveryByAssignmentInput): Promise<Delivery> {
    const assignmentId = input.assignmentId.trim()
    if (!isUuid(assignmentId)) deliveryNotFound()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DeliveryRow>(
            `select ${DELIVERY_COLUMNS}
               from logistics.deliveries
              where assignment_id = $1
                and (requester_account_id = $2 or provider_account_id = $2)`,
            [assignmentId, input.accountId],
          )
          const row = result.rows[0]
          if (!row) return deliveryNotFound()
          return this.loadDeliveryView(transaction, row)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async getById(input: DeliveryReadInput): Promise<Delivery> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const row = await this.loadParticipantDelivery(
            transaction,
            deliveryId,
            input.accountId,
            false,
          )
          if (!row) return deliveryNotFound()
          return this.loadDeliveryView(transaction, row)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async progress(input: ProgressDeliveryInput): Promise<Delivery> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    try {
      const result = await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const idempotency = this.idempotencyTarget(
            input,
            LOGISTICS_DELIVERY_IDEMPOTENCY_SCOPES.progress,
          )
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
              return claim.responseBody as Delivery
            }
          }
          const delivery = await this.progressInTransaction(transaction, input, deliveryId)
          if (idempotency) {
            await completeIdempotency(transaction.client, {
              key: idempotency.key,
              responseStatus: 200,
              responseBody: delivery,
            })
          }
          return delivery
        },
      )
      this.trackingNotifier?.notify(result.contextType, result.contextId)
      return result
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async completeStop(input: CompleteStopInput): Promise<Delivery> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    const stopId = input.stopId.trim()
    if (!isUuid(stopId)) stopNotFound()
    try {
      const result = await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const idempotency = this.idempotencyTarget(
            input,
            LOGISTICS_DELIVERY_IDEMPOTENCY_SCOPES.completeStop,
          )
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
              return claim.responseBody as Delivery
            }
          }
          const delivery = await this.completeStopInTransaction(
            transaction,
            input,
            deliveryId,
            stopId,
          )
          if (idempotency) {
            await completeIdempotency(transaction.client, {
              key: idempotency.key,
              responseStatus: 200,
              responseBody: delivery,
            })
          }
          return delivery
        },
      )
      this.trackingNotifier?.notify(result.contextType, result.contextId)
      return result
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async complete(input: CompleteDeliveryInput): Promise<Delivery> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    try {
      const outcome = await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => this.completeInTransaction(transaction, input, deliveryId),
      )
      if (outcome.kind === "refused") {
        throw new ApiError("VALIDATION_FAILED", CONFIRMATION_CODE_REFUSAL_MESSAGE, 400)
      }
      this.trackingNotifier?.notify(outcome.delivery.contextType, outcome.delivery.contextId)
      return outcome.delivery
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  /**
   * Recipient-only D-04-11 code view. The buyer/requester is the only account
   * that can read the code; the assigned rider and all others receive not-found
   * and the rider API never returns it. Terminal deliveries return null.
   */
  async getRecipientConfirmationCode(
    input: RecipientConfirmationCodeInput,
  ): Promise<DeliveryConfirmationCodeView> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    try {
      const pod = this.requirePodConfirmation()
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DeliveryRow>(
            `select ${DELIVERY_COLUMNS}
               from logistics.deliveries
              where id = $1 and requester_account_id = $2`,
            [deliveryId, input.accountId],
          )
          const row = result.rows[0]
          if (!row) return deliveryNotFound()
          let code: string | null = null
          if (ACTIVE_DELIVERY_STATUSES.includes(row.status)) {
            const stored = await transaction.query<{
              key_id: string
              used_at: string | Date | null
              invalidated_at: string | Date | null
            }>(
              `select key_id, used_at, invalidated_at
                 from logistics.delivery_confirmation_codes
                where delivery_id = $1`,
              [deliveryId],
            )
            const confirmation = stored.rows[0]
            if (confirmation !== undefined && confirmation.key_id !== pod.keyId) {
              throw new ApiError(
                "SERVICE_UNAVAILABLE",
                "Delivery confirmation is not configured.",
                503,
              )
            }
            if (
              confirmation === undefined ||
              (confirmation.used_at === null && confirmation.invalidated_at === null)
            ) {
              code = derivePodConfirmationCode(pod.key, row.id)
            }
          }
          await this.audit(
            transaction,
            input,
            LOGISTICS_DELIVERY_AUDIT_ACTIONS.confirmationCodeViewed,
            row.id,
            {},
            { status: row.status, codeAvailable: code !== null },
            undefined,
          )
          return deliveryConfirmationCodeViewSchema.parse({
            deliveryId: row.id,
            code,
          })
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  async listEvents(input: ListDeliveryEventsInput): Promise<readonly TrackingEvent[]> {
    const deliveryId = input.deliveryId.trim()
    if (!isUuid(deliveryId)) deliveryNotFound()
    const limit = input.limit ?? 50
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError("VALIDATION_FAILED", "The pagination limit is invalid.", 400)
    }
    try {
      const cursorId = parseTrackingEventCursor(input.cursor)
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const delivery = await this.loadParticipantDelivery(
            transaction,
            deliveryId,
            input.accountId,
            false,
          )
          if (!delivery) return deliveryNotFound()
          let afterSequence: number | null = null
          if (cursorId !== null) {
            const cursor = await transaction.query<{ sequence: number }>(
              `select sequence
                 from logistics.delivery_events
                where id = $1 and delivery_id = $2`,
              [cursorId, deliveryId],
            )
            const sequence = cursor.rows[0]?.sequence
            if (sequence === undefined) {
              throw new ApiError("VALIDATION_FAILED", "The tracking event cursor is invalid.", 400)
            }
            afterSequence = sequence
          }
          const result = await transaction.query<TrackingEventRow>(
            `select ${EVENT_COLUMNS}
               from logistics.delivery_events
              where delivery_id = $1
                and ($2::int is null or sequence > $2::int)
              order by sequence asc
              limit $3`,
            [deliveryId, afterSequence, limit],
          )
          return result.rows.map(toTrackingEvent)
        },
      )
    } catch (error) {
      mapLogisticsError(error)
    }
  }

  private async progressInTransaction(
    transaction: TransactionContext,
    input: ProgressDeliveryInput,
    deliveryId: string,
  ): Promise<Delivery> {
    const participant = await this.loadParticipantDelivery(
      transaction,
      deliveryId,
      input.accountId,
      false,
    )
    if (!participant) return deliveryNotFound()
    if (participant.provider_account_id !== input.accountId) {
      throw new ApiError("FORBIDDEN", RIDER_ONLY_MESSAGE, 403)
    }
    const capability = await this.assertRiderCapability(
      transaction,
      input,
      "logistics.delivery.progress",
    )
    const current = await this.lockRiderDelivery(transaction, deliveryId, input.accountId)
    if (
      current.status === "DELIVERED" ||
      current.status === "FAILED" ||
      current.status === "CANCELLED"
    ) {
      invalidTransition("This delivery is already closed.")
    }
    const stops = await this.loadStops(transaction, deliveryId)
    const legs = await this.loadLegs(transaction, deliveryId)
    const target = progressActionTarget(input.action)
    const stopId = input.stopId === undefined ? undefined : input.stopId.trim()
    let stopSequence: number | null = null
    let stopIdChanged: string | null = null

    switch (input.action) {
      case "PICK_UP": {
        if (stopId !== undefined) {
          throw new ApiError(
            "VALIDATION_FAILED",
            "A stop id is not valid for the pick-up action.",
            400,
          )
        }
        if (current.status !== "ASSIGNED") {
          invalidTransition("The delivery must be assigned before pick-up.")
        }
        const pickupStop = stops[0]
        if (!pickupStop) {
          throw new ApiError("INTERNAL_ERROR", "The delivery has no stops.", 500)
        }
        if (pickupStop.status !== "PENDING") {
          invalidTransition("The pickup stop cannot be marked arrived from its current state.")
        }
        await this.updateDeliveryStatus(transaction, deliveryId, input.accountId, "PICKED_UP")
        await this.updateStopStatus(transaction, pickupStop.id, input.accountId, "ARRIVED")
        await this.markAssignmentLifecycle(
          transaction,
          current,
          "ACCEPTED",
          "IN_PROGRESS",
          input,
          capability,
        )
        if (current.context_type === "errand") {
          await recordErrandDeliveryProgress(transaction, {
            errandId: current.context_id,
            actor: input,
            capability,
            deliveryId,
          })
        }
        stopSequence = pickupStop.sequence
        stopIdChanged = pickupStop.id
        break
      }
      case "START_TRANSIT": {
        if (stopId !== undefined) {
          throw new ApiError(
            "VALIDATION_FAILED",
            "A stop id is not valid for the start-transit action.",
            400,
          )
        }
        if (current.status === "PICKED_UP") {
          const pickupStop = stops[0]
          if (!pickupStop || pickupStop.status !== "COMPLETED") {
            invalidTransition("Complete the pickup stop before starting transit.")
          }
        } else if (current.status === "ARRIVED") {
          const nextStop = stops.find((stop) => stop.status !== "COMPLETED")
          if (!nextStop) {
            invalidTransition("All delivery stops are already complete.")
          }
          if (nextStop.status !== "PENDING") {
            invalidTransition("Complete the arrived stop before starting transit.")
          }
        } else {
          invalidTransition("The delivery cannot start transit from its current state.")
        }
        const activeLeg = legs.find((leg) => leg.status === "IN_PROGRESS")
        if (!activeLeg) {
          const pendingLeg = legs.find((leg) => leg.status === "PENDING")
          if (!pendingLeg) {
            invalidTransition("No delivery leg is available to start.")
          }
          await this.updateLegStatus(transaction, pendingLeg.id, input.accountId, "IN_PROGRESS")
        }
        await this.updateDeliveryStatus(transaction, deliveryId, input.accountId, "IN_TRANSIT")
        break
      }
      case "ARRIVE": {
        if (current.status !== "IN_TRANSIT") {
          invalidTransition("The delivery must be in transit before arriving.")
        }
        const remaining = stops.filter((stop) => stop.status !== "COMPLETED")
        const nextStop = remaining[0]
        if (!nextStop) {
          invalidTransition("All delivery stops are already complete.")
        }
        if (nextStop.status !== "PENDING") {
          invalidTransition("The next stop cannot be marked arrived from its current state.")
        }
        let arrivingStop = nextStop
        if (stopId !== undefined) {
          if (!isUuid(stopId)) stopNotFound()
          const selected = stops.find((stop) => stop.id === stopId)
          if (!selected) return stopNotFound()
          if (selected.sequence > nextStop.sequence && selected.status === "PENDING") {
            throw new ApiError(
              "DELIVERY_STOP_OUT_OF_ORDER",
              "Earlier delivery stops must be completed first.",
              409,
            )
          }
          if (selected.id !== nextStop.id) {
            if (selected.status === "PENDING" || selected.status === "ARRIVED") {
              throw new ApiError(
                "DELIVERY_STOP_OUT_OF_ORDER",
                "Earlier delivery stops must be completed first.",
                409,
              )
            }
            invalidTransition("The stop cannot be marked arrived from its current state.")
          }
          if (selected.status !== "PENDING") {
            invalidTransition("The stop cannot be marked arrived from its current state.")
          }
          arrivingStop = selected
        }
        await this.updateStopStatus(transaction, arrivingStop.id, input.accountId, "ARRIVED")
        await this.updateDeliveryStatus(transaction, deliveryId, input.accountId, "ARRIVED")
        stopSequence = arrivingStop.sequence
        stopIdChanged = arrivingStop.id
        break
      }
      default:
        throw new ApiError("VALIDATION_FAILED", "The delivery progress action is invalid.", 400)
    }

    const event = await this.appendTrackingEvent(transaction, {
      deliveryId,
      contextType: current.context_type,
      contextId: current.context_id,
      eventType: "DELIVERY_PROGRESS",
      deliveryStatus: target,
      stopSequence,
    })
    await this.audit(
      transaction,
      input,
      LOGISTICS_DELIVERY_AUDIT_ACTIONS.progressed,
      deliveryId,
      { status: current.status },
      {
        status: target,
        action: input.action,
        contextType: current.context_type,
        contextId: current.context_id,
        eventSequence: event.sequence,
        ...(stopSequence === null ? {} : { stopSequence }),
        ...(stopIdChanged === null ? {} : { stopId: stopIdChanged }),
      },
      capability,
    )
    await appendOutbox(transaction.client, {
      eventType: "logistics.delivery_progressed",
      aggregateType: "logistics_delivery",
      aggregateId: deliveryId,
      payload: {
        deliveryId,
        assignmentId: current.assignment_id,
        contextType: current.context_type,
        contextId: current.context_id,
        requesterAccountId: current.requester_account_id,
        providerAccountId: current.provider_account_id,
        status: target,
        action: input.action,
        eventSequence: event.sequence,
        stopSequence,
        occurredAt: event.occurredAt,
      },
    })
    const updated = await this.lockRiderDelivery(transaction, deliveryId, input.accountId)
    return this.loadDeliveryView(transaction, updated)
  }

  private async completeStopInTransaction(
    transaction: TransactionContext,
    input: CompleteStopInput,
    deliveryId: string,
    stopId: string,
  ): Promise<Delivery> {
    const participant = await this.loadParticipantDelivery(
      transaction,
      deliveryId,
      input.accountId,
      false,
    )
    if (!participant) return deliveryNotFound()
    if (participant.provider_account_id !== input.accountId) {
      throw new ApiError("FORBIDDEN", RIDER_ONLY_MESSAGE, 403)
    }
    const capability = await this.assertRiderCapability(
      transaction,
      input,
      "logistics.delivery.progress",
    )
    const current = await this.lockRiderDelivery(transaction, deliveryId, input.accountId)
    if (
      current.status === "DELIVERED" ||
      current.status === "FAILED" ||
      current.status === "CANCELLED"
    ) {
      invalidTransition("This delivery is already closed.")
    }
    if (!["PICKED_UP", "IN_TRANSIT", "ARRIVED"].includes(current.status)) {
      invalidTransition("The delivery is not in a state where a stop can be completed.")
    }
    const stops = await this.loadStops(transaction, deliveryId)
    const target = stops.find((stop) => stop.id === stopId)
    if (!target) return stopNotFound()
    const nextStop = stops.find((stop) => stop.status !== "COMPLETED")
    if (!nextStop) {
      invalidTransition("All delivery stops are already complete.")
    }
    if (target.id !== nextStop.id) {
      if (target.sequence > nextStop.sequence) {
        throw new ApiError(
          "DELIVERY_STOP_OUT_OF_ORDER",
          "Earlier delivery stops must be completed first.",
          409,
        )
      }
      invalidTransition("This delivery stop is no longer current.")
    }
    if (target.status !== "ARRIVED") {
      invalidTransition("The stop must be arrived before it can be completed.")
    }
    await this.updateStopStatus(transaction, target.id, input.accountId, "COMPLETED")
    const event = await this.appendTrackingEvent(transaction, {
      deliveryId,
      contextType: current.context_type,
      contextId: current.context_id,
      eventType: "STOP_COMPLETED",
      deliveryStatus: current.status,
      stopSequence: target.sequence,
    })
    await this.audit(
      transaction,
      input,
      LOGISTICS_DELIVERY_AUDIT_ACTIONS.stopCompleted,
      deliveryId,
      { stopId: target.id, stopSequence: target.sequence, status: "ARRIVED" },
      {
        stopId: target.id,
        stopSequence: target.sequence,
        status: "COMPLETED",
        deliveryStatus: current.status,
        eventSequence: event.sequence,
      },
      capability,
    )
    await appendOutbox(transaction.client, {
      eventType: "logistics.delivery_progressed",
      aggregateType: "logistics_delivery",
      aggregateId: deliveryId,
      payload: {
        deliveryId,
        assignmentId: current.assignment_id,
        contextType: current.context_type,
        contextId: current.context_id,
        requesterAccountId: current.requester_account_id,
        providerAccountId: current.provider_account_id,
        status: current.status,
        action: "STOP_COMPLETED",
        eventSequence: event.sequence,
        stopSequence: target.sequence,
        occurredAt: event.occurredAt,
      },
    })
    const updated = await this.lockRiderDelivery(transaction, deliveryId, input.accountId)
    return this.loadDeliveryView(transaction, updated)
  }

  private async completeInTransaction(
    transaction: TransactionContext,
    input: CompleteDeliveryInput,
    deliveryId: string,
  ): Promise<CompleteOutcome> {
    const idempotency = this.idempotencyTarget(
      input,
      LOGISTICS_DELIVERY_IDEMPOTENCY_SCOPES.complete,
    )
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
        if (claim.responseStatus >= 400) return { kind: "refused" }
        return { kind: "completed", delivery: claim.responseBody as Delivery }
      }
    }
    const pod = this.requirePodConfirmation()
    const participant = await this.loadParticipantDelivery(
      transaction,
      deliveryId,
      input.accountId,
      false,
    )
    if (!participant) return deliveryNotFound()
    if (participant.provider_account_id !== input.accountId) {
      throw new ApiError("FORBIDDEN", RIDER_ONLY_MESSAGE, 403)
    }
    const capability = await this.assertRiderCapability(
      transaction,
      input,
      "logistics.delivery.complete",
    )
    const note = normaliseProofNote(input.note)
    const uniqueEvidenceIds = [...new Set(input.evidenceIds ?? [])]
    if (uniqueEvidenceIds.length !== (input.evidenceIds ?? []).length) {
      throw new ApiError("VALIDATION_FAILED", "Evidence ids must be unique.", 400)
    }
    const current = await this.lockRiderDelivery(transaction, deliveryId, input.accountId)
    if (
      current.status === "DELIVERED" ||
      current.status === "FAILED" ||
      current.status === "CANCELLED"
    ) {
      invalidTransition("This delivery is already closed.")
    }
    if (current.status !== "ARRIVED") {
      invalidTransition("The delivery must arrive before it can be completed.")
    }
    const stops = await this.loadStops(transaction, deliveryId)
    if (stops.some((stop) => stop.status !== "COMPLETED")) {
      invalidTransition("All delivery stops must be completed before completing the delivery.")
    }

    const allEvidence = await transaction.query<EvidenceSelectionRow>(
      `select id, scan_state, content_type
         from logistics.delivery_evidence
        where delivery_id = $1
          and content_type in ('image/jpeg', 'image/png')
        order by uploaded_at asc, id asc`,
      [deliveryId],
    )
    const evidenceById = new Map(allEvidence.rows.map((row) => [row.id, row]))
    let selectedEvidence: EvidenceSelectionRow[]
    if (uniqueEvidenceIds.length > 0) {
      selectedEvidence = []
      for (const evidenceId of uniqueEvidenceIds) {
        if (!isUuid(evidenceId)) {
          throw new ApiError("NOT_FOUND", "Proof of delivery evidence was not found.", 404)
        }
        const row = evidenceById.get(evidenceId)
        if (!row) {
          throw new ApiError("NOT_FOUND", "Proof of delivery evidence was not found.", 404)
        }
        if (row.scan_state !== "CLEAN") {
          invalidTransition("Proof of delivery photos must be scanned clean before completion.")
        }
        selectedEvidence.push(row)
      }
    } else {
      selectedEvidence = allEvidence.rows.filter((row) => row.scan_state === "CLEAN")
    }
    if (selectedEvidence.length === 0) {
      invalidTransition(
        "At least one CLEAN JPEG or PNG proof-of-delivery photo is required before completion.",
      )
    }
    if (selectedEvidence.length > PROOF_OF_DELIVERY_MAX_FILES) {
      throw new ApiError(
        "VALIDATION_FAILED",
        `At most ${PROOF_OF_DELIVERY_MAX_FILES} proof-of-delivery photos are allowed per delivery.`,
        400,
      )
    }

    const expectedCode = derivePodConfirmationCode(pod.key, deliveryId)
    const expectedHash = hashPodConfirmationCode(pod.key, deliveryId, expectedCode)
    // Legacy active deliveries lazily initialize the one confirmation state
    // from the deterministic keyed hash; existing rows are never rewritten.
    await transaction.query(
      `insert into logistics.delivery_confirmation_codes (delivery_id, code_hash, key_id)
       values ($1, $2, $3)
       on conflict (delivery_id) do nothing`,
      [deliveryId, expectedHash, pod.keyId],
    )
    const confirmationResult = await transaction.query<ConfirmationStateRow>(
      `select code_hash, key_id, failed_attempts, locked_until, used_at, invalidated_at,
              (locked_until is not null and locked_until > now()) as is_locked
         from logistics.delivery_confirmation_codes
        where delivery_id = $1
        for update`,
      [deliveryId],
    )
    const confirmation = confirmationResult.rows[0]
    if (!confirmation) {
      invalidTransition("The delivery confirmation state is unavailable.")
    }
    if (confirmation.key_id !== pod.keyId) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Delivery confirmation is not configured.", 503)
    }
    if (confirmation.used_at !== null || confirmation.invalidated_at !== null) {
      invalidTransition("This delivery confirmation code is no longer available.")
    }
    const verified =
      !confirmation.is_locked &&
      verifyPodConfirmationCode(
        pod.key,
        deliveryId,
        input.confirmationCode.trim(),
        confirmation.code_hash,
      )
    if (!verified) {
      if (!confirmation.is_locked) {
        const nextAttempts =
          confirmation.failed_attempts >= 5 ? 1 : confirmation.failed_attempts + 1
        await transaction.query(
          `update logistics.delivery_confirmation_codes
              set failed_attempts = $2,
                  locked_until = case
                    when $2 >= 5 then now() + interval '15 minutes'
                    else null
                  end
            where delivery_id = $1
              and used_at is null
              and invalidated_at is null`,
          [deliveryId, nextAttempts],
        )
      }
      if (idempotency) {
        await completeIdempotency(transaction.client, {
          key: idempotency.key,
          responseStatus: 400,
          responseBody: {
            code: "VALIDATION_FAILED",
            message: CONFIRMATION_CODE_REFUSAL_MESSAGE,
          },
        })
      }
      return { kind: "refused" }
    }

    const consumed = await transaction.query(
      `update logistics.delivery_confirmation_codes
          set used_at = now(),
              failed_attempts = 0,
              locked_until = null
        where delivery_id = $1
          and used_at is null
          and invalidated_at is null
          and (locked_until is null or locked_until <= now())`,
      [deliveryId],
    )
    if ((consumed.rowCount ?? 0) !== 1) {
      invalidTransition("This delivery confirmation code is no longer available.")
    }

    const activeLeg = await transaction.query<{ id: string }>(
      `update logistics.delivery_legs
          set status = 'COMPLETED'
        where delivery_id = $1 and status = 'IN_PROGRESS'
        returning id`,
      [deliveryId],
    )
    if ((activeLeg.rowCount ?? 0) < 1) {
      invalidTransition("No active delivery leg is available to complete.")
    }
    const updated = await transaction.query<DeliveryRow>(
      `update logistics.deliveries
          set status = 'DELIVERED',
              proof_note = $2
        where id = $1
        returning ${DELIVERY_COLUMNS}`,
      [deliveryId, note],
    )
    const delivered = updated.rows[0]
    if (!delivered) return deliveryNotFound()
    await this.markAssignmentLifecycle(
      transaction,
      delivered,
      "IN_PROGRESS",
      "COMPLETED",
      input,
      capability,
    )
    if (delivered.context_type === "errand") {
      await recordErrandDeliveryCompleted(transaction, {
        errandId: delivered.context_id,
        actor: input,
        capability,
        deliveryId,
      })
    } else if (delivered.context_type === "order") {
      await recordOrderDeliveryCompleted(transaction, {
        orderId: delivered.context_id,
        actor: input,
        capability,
        deliveryId,
      })
    }
    const completedAt = toIso(delivered.completed_at!)
    const event = await this.appendTrackingEvent(transaction, {
      deliveryId,
      contextType: delivered.context_type,
      contextId: delivered.context_id,
      eventType: "DELIVERY_COMPLETED",
      deliveryStatus: "DELIVERED",
      stopSequence: null,
    })
    await this.audit(
      transaction,
      input,
      LOGISTICS_DELIVERY_AUDIT_ACTIONS.completed,
      deliveryId,
      { status: "ARRIVED" },
      {
        status: "DELIVERED",
        contextType: delivered.context_type,
        contextId: delivered.context_id,
        completedAt,
        completedStops: stops.length,
        proofEvidenceCount: selectedEvidence.length,
        hasNote: note !== null,
        eventSequence: event.sequence,
      },
      capability,
    )
    await appendOutbox(transaction.client, {
      eventType: "logistics.delivery_completed",
      aggregateType: "logistics_delivery",
      aggregateId: deliveryId,
      payload: {
        deliveryId,
        assignmentId: delivered.assignment_id,
        contextType: delivered.context_type,
        contextId: delivered.context_id,
        requesterAccountId: delivered.requester_account_id,
        providerAccountId: delivered.provider_account_id,
        completedAt,
        completedStops: stops.length,
        proofEvidenceCount: selectedEvidence.length,
        proofEvidenceIds: selectedEvidence.map((entry) => entry.id),
      },
    })
    const delivery = await this.loadDeliveryView(transaction, delivered)
    if (idempotency) {
      await completeIdempotency(transaction.client, {
        key: idempotency.key,
        responseStatus: 200,
        responseBody: delivery,
      })
    }
    return { kind: "completed", delivery }
  }

  private idempotencyTarget(
    input: {
      readonly accountId: string
      readonly idempotencyKey?: string | undefined
      readonly requestHash?: string | undefined
    },
    scope: string,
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
      key: `${scope}:${input.accountId}:${input.idempotencyKey}`,
      scope,
      requestHash: input.requestHash,
    }
  }

  private requirePodConfirmation(): { readonly key: string; readonly keyId: string } {
    const config = this.config?.podConfirmation
    if (!config?.key) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Delivery confirmation is not configured.", 503)
    }
    try {
      assertPodConfirmationKey(config.key)
    } catch (error) {
      if (error instanceof PodConfirmationConfigurationError) {
        throw new ApiError("SERVICE_UNAVAILABLE", "Delivery confirmation is not configured.", 503)
      }
      throw error
    }
    return { key: config.key, keyId: config.keyId }
  }

  private async loadParticipantDelivery(
    transaction: TransactionContext,
    deliveryId: string,
    accountId: string,
    forUpdate: boolean,
  ): Promise<DeliveryRow | null> {
    const result = await transaction.query<DeliveryRow>(
      `select ${DELIVERY_COLUMNS}
         from logistics.deliveries
        where id = $1
          and (requester_account_id = $2 or provider_account_id = $2)${forUpdate ? " for update" : ""}`,
      [deliveryId, accountId],
    )
    return result.rows[0] ?? null
  }

  private async lockRiderDelivery(
    transaction: TransactionContext,
    deliveryId: string,
    providerAccountId: string,
  ): Promise<DeliveryRow> {
    const result = await transaction.query<DeliveryRow>(
      `select ${DELIVERY_COLUMNS}
         from logistics.deliveries
        where id = $1 and provider_account_id = $2
        for update`,
      [deliveryId, providerAccountId],
    )
    const row = result.rows[0]
    if (!row) return deliveryNotFound()
    return row
  }

  private async loadStops(
    transaction: TransactionContext,
    deliveryId: string,
  ): Promise<DeliveryStop[]> {
    const result = await transaction.query<DeliveryStopRow>(
      `select ${STOP_COLUMNS}
         from logistics.delivery_stops
        where delivery_id = $1
        order by sequence asc, id asc`,
      [deliveryId],
    )
    return result.rows.map(toDeliveryStop)
  }

  private async loadLegs(
    transaction: TransactionContext,
    deliveryId: string,
  ): Promise<DeliveryLeg[]> {
    const result = await transaction.query<DeliveryLegRow>(
      `select ${LEG_COLUMNS}
         from logistics.delivery_legs
        where delivery_id = $1
        order by sequence asc, id asc`,
      [deliveryId],
    )
    return result.rows.map(toDeliveryLeg)
  }

  private async loadDeliveryView(
    transaction: TransactionContext,
    row: DeliveryRow,
  ): Promise<Delivery> {
    const stops = await this.loadStops(transaction, row.id)
    const legs = await this.loadLegs(transaction, row.id)
    return deliverySchema.parse({
      id: row.id,
      assignmentId: row.assignment_id,
      contextType: row.context_type,
      contextId: row.context_id,
      status: row.status,
      stops,
      legs,
      completedAt: toIsoNullable(row.completed_at),
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
    })
  }

  /**
   * Advances the accepted assignment to IN_PROGRESS on the first rider
   * progress (PICK_UP) and to COMPLETED on delivery completion, keeping the
   * provider's active-assignment availability accurate. Audit and outbox are
   * written in the same transaction as the delivery transition.
   */
  private async markAssignmentLifecycle(
    transaction: TransactionContext,
    delivery: DeliveryRow,
    from: "ACCEPTED" | "IN_PROGRESS",
    to: "IN_PROGRESS" | "COMPLETED",
    input: LogisticsActor,
    capability: string | undefined,
  ): Promise<void> {
    const updated = await transaction.query<{
      id: string
      started_at: string | Date | null
      completed_at: string | Date | null
    }>(
      `update logistics.assignments
          set status = $3
        where id = $1 and status = $2
        returning id, started_at, completed_at`,
      [delivery.assignment_id, from, to],
    )
    const row = updated.rows[0]
    if (!row) invalidTransition("The delivery assignment is not in the expected state.")
    const started = to === "IN_PROGRESS"
    const action = started
      ? LOGISTICS_ASSIGNMENT_AUDIT_ACTIONS.started
      : LOGISTICS_ASSIGNMENT_AUDIT_ACTIONS.completed
    const timestamp = toIsoNullable(started ? row.started_at : row.completed_at)
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "logistics_assignment",
      targetId: delivery.assignment_id,
      beforeSummary: { status: from },
      afterSummary: {
        status: to,
        contextType: delivery.context_type,
        contextId: delivery.context_id,
        ...(timestamp === null ? {} : { timestamp }),
      },
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(capability === undefined ? {} : { capability }),
    })
    await appendOutbox(transaction.client, {
      eventType: started ? "logistics.assignment_started" : "logistics.assignment_completed",
      aggregateType: "logistics_assignment",
      aggregateId: delivery.assignment_id,
      payload: {
        assignmentId: delivery.assignment_id,
        contextType: delivery.context_type,
        contextId: delivery.context_id,
        requesterAccountId: delivery.requester_account_id,
        providerAccountId: delivery.provider_account_id,
        status: to,
        ...(timestamp === null
          ? {}
          : started
            ? { startedAt: timestamp }
            : { completedAt: timestamp }),
      },
    })
  }

  private async updateDeliveryStatus(
    transaction: TransactionContext,
    deliveryId: string,
    providerAccountId: string,
    status: DeliveryStatus,
  ): Promise<void> {
    const updated = await transaction.query<{ id: string }>(
      `update logistics.deliveries
          set status = $3
        where id = $1 and provider_account_id = $2
        returning id`,
      [deliveryId, providerAccountId, status],
    )
    if ((updated.rowCount ?? 0) < 1) deliveryNotFound()
  }

  private async updateStopStatus(
    transaction: TransactionContext,
    stopId: string,
    providerAccountId: string,
    status: "ARRIVED" | "COMPLETED",
  ): Promise<void> {
    const updated = await transaction.query<{ id: string }>(
      `update logistics.delivery_stops s
          set status = $2
        where s.id = $1
          and exists (
            select 1 from logistics.deliveries d
             where d.id = s.delivery_id and d.provider_account_id = $3
          )
        returning s.id`,
      [stopId, status, providerAccountId],
    )
    if ((updated.rowCount ?? 0) < 1) return stopNotFound()
  }

  private async updateLegStatus(
    transaction: TransactionContext,
    legId: string,
    providerAccountId: string,
    status: "IN_PROGRESS",
  ): Promise<void> {
    const updated = await transaction.query<{ id: string }>(
      `update logistics.delivery_legs l
          set status = $2
        where l.id = $1
          and exists (
            select 1 from logistics.deliveries d
             where d.id = l.delivery_id and d.provider_account_id = $3
          )
        returning l.id`,
      [legId, status, providerAccountId],
    )
    if ((updated.rowCount ?? 0) < 1) {
      invalidTransition("The delivery leg could not be started.")
    }
  }

  private async appendTrackingEvent(
    transaction: TransactionContext,
    input: {
      readonly deliveryId: string
      readonly contextType: AssignmentContextType
      readonly contextId: string
      readonly eventType: TrackingEventType
      readonly deliveryStatus: DeliveryStatus
      readonly stopSequence: number | null
    },
  ): Promise<TrackingEvent> {
    const next = await transaction.query<{ next: number }>(
      `select coalesce(max(sequence), 0)::int + 1 as next
         from logistics.delivery_events
        where delivery_id = $1`,
      [input.deliveryId],
    )
    const sequence = next.rows[0]?.next ?? 1
    const inserted = await transaction.query<TrackingEventRow>(
      `insert into logistics.delivery_events
         (delivery_id, context_type, context_id, sequence, event_type,
          delivery_status, stop_sequence)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning ${EVENT_COLUMNS}`,
      [
        input.deliveryId,
        input.contextType,
        input.contextId,
        sequence,
        input.eventType,
        input.deliveryStatus,
        input.stopSequence,
      ],
    )
    const row = inserted.rows[0]
    if (!row) throw new ApiError("INTERNAL_ERROR", "The tracking event could not be recorded.", 500)
    return toTrackingEvent(row)
  }

  private async assertRiderCapability(
    transaction: TransactionContext,
    input: LogisticsActor,
    capability: "logistics.delivery.progress" | "logistics.delivery.complete",
  ): Promise<string | undefined> {
    const access = await loadAccessContext(transaction.client, {
      accountId: input.accountId,
      userId: input.userId,
      audience: input.context.audience,
      environment: input.context.environment,
    })
    const decision = evaluateCapability(access, capability)
    if (decision.allowed) return capability
    if (decision.reason === "ACTIVITY_INACTIVE") {
      const lanesAccess: AccessContext = {
        ...access,
        activities: [...(access.activities ?? []), "logistics.provide"],
      }
      const laneDecision = evaluateCapability(lanesAccess, capability)
      if (laneDecision.allowed) return undefined
      if (laneDecision.reason === "VERIFICATION_REQUIRED") {
        throw new ApiError(
          "VERIFICATION_REQUIRED",
          "Identity and logistics verification must be approved to progress this delivery.",
          403,
        )
      }
      throw new ApiError("FORBIDDEN", "You do not have permission to progress this delivery.", 403)
    }
    if (decision.reason === "VERIFICATION_REQUIRED") {
      throw new ApiError(
        "VERIFICATION_REQUIRED",
        "Identity and logistics verification must be approved to progress this delivery.",
        403,
      )
    }
    throw new ApiError("FORBIDDEN", "You do not have permission to progress this delivery.", 403)
  }

  private async audit(
    transaction: TransactionContext,
    input: LogisticsActor,
    action: string,
    deliveryId: string,
    beforeSummary: Record<string, unknown>,
    afterSummary: Record<string, unknown>,
    capability: string | undefined,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.userId,
      actorAudience: input.context.audience,
      environment: input.context.environment,
      action,
      targetType: "logistics_delivery",
      targetId: deliveryId,
      beforeSummary,
      afterSummary,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      correlationId: input.context.correlationId,
      ...(capability === undefined ? {} : { capability }),
    })
  }
}
