import type { PoolClient } from "pg"
import {
  commerceRatingOutboxEventTypeSchema,
  errandOutboxEventTypeSchema,
  logisticsOutboxEventTypeSchema,
  marketOutboxEventTypeSchema,
  notificationEventTypeSchema,
  splitSettlementOutboxEventTypeSchema,
  type CommerceRatingOutboxEventType,
  type ErrandOutboxEventType,
  type LogisticsOutboxEventType,
  type MarketOutboxEventType,
  type NotificationEventType,
  type SplitSettlementOutboxEventType,
} from "@hivorr/shared"

/**
 * Transactional outbox writer (EP-03-021).
 *
 * The platform module owns `platform.outbox`. Other modules write events
 * through this helper with the client that holds their transaction, so the
 * event commits or rolls back with the state change it describes. EP-04 adds
 * the declared errand, logistics dispatch/assignment, market order and split
 * settlement domain event vocabularies; their notification handlers/templates
 * are registered by the worker family handlers (EP-04-043), while the dispatch
 * timeout event is consumed by the worker's idempotent expiry handler.
 */
export type OutboxEventType =
  | NotificationEventType
  | CommerceRatingOutboxEventType
  | ErrandOutboxEventType
  | LogisticsOutboxEventType
  | MarketOutboxEventType
  | SplitSettlementOutboxEventType

function parseOutboxEventType(eventType: OutboxEventType): OutboxEventType {
  const notification = notificationEventTypeSchema.safeParse(eventType)
  if (notification.success) return notification.data
  const commerceRating = commerceRatingOutboxEventTypeSchema.safeParse(eventType)
  if (commerceRating.success) return commerceRating.data
  const errand = errandOutboxEventTypeSchema.safeParse(eventType)
  if (errand.success) return errand.data
  const logistics = logisticsOutboxEventTypeSchema.safeParse(eventType)
  if (logistics.success) return logistics.data
  const market = marketOutboxEventTypeSchema.safeParse(eventType)
  if (market.success) return market.data
  const split = splitSettlementOutboxEventTypeSchema.safeParse(eventType)
  if (split.success) return split.data
  throw new Error("Unsupported outbox event type.")
}

export interface OutboxEntryInput {
  readonly eventType: OutboxEventType
  readonly aggregateType: string
  readonly aggregateId: string
  readonly payload: Readonly<Record<string, unknown>>
  /** When the event becomes claimable; defaults to now() when omitted. */
  readonly availableAt?: string | undefined
}

export interface AppendOutboxOptions {
  /**
   * Use the narrow security-definer function instead of a direct table insert.
   * The worker role may not insert outbox rows directly; a scheduled system
   * action (EP-03-030 auto-release) records its event through this path.
   */
  readonly viaFunction?: boolean | undefined
}

export interface SupersedeOutboxInput {
  readonly eventType: OutboxEventType
  readonly aggregateType: string
  readonly aggregateId: string
}

export async function appendOutbox(
  client: PoolClient,
  input: OutboxEntryInput,
  options: AppendOutboxOptions = {},
): Promise<string> {
  const eventType = parseOutboxEventType(input.eventType)
  const payload = JSON.stringify(input.payload)
  if (options.viaFunction) {
    const result = await client.query<{ id: string }>(
      "select platform.append_outbox_event($1, $2, $3, $4::jsonb) as id",
      [eventType, input.aggregateType, input.aggregateId, payload],
    )
    const id = result.rows[0]?.id
    if (!id) throw new Error("The outbox event could not be recorded.")
    return id
  }
  const result = await client.query<{ id: string }>(
    `insert into platform.outbox (event_type, aggregate_type, aggregate_id, payload, available_at)
     values ($1, $2, $3, $4::jsonb, coalesce($5::timestamptz, now()))
     returning id`,
    [eventType, input.aggregateType, input.aggregateId, payload, input.availableAt ?? null],
  )
  const id = result.rows[0]?.id
  if (!id) throw new Error("The outbox event could not be recorded.")
  return id
}

/**
 * Replaces the pending (unprocessed, unsuperseded) event for an aggregate or
 * inserts one when none is pending. Used by appointment rescheduling so one
 * scheduled reminder follows the current start time instead of leaving a
 * stale reminder queued.
 */
export async function replacePendingOutbox(
  client: PoolClient,
  input: OutboxEntryInput & { readonly availableAt: string },
): Promise<{ readonly id: string; readonly replaced: boolean }> {
  const eventType = parseOutboxEventType(input.eventType)
  const payload = JSON.stringify(input.payload)
  const updated = await client.query<{ id: string }>(
    `update platform.outbox
        set payload = $4::jsonb,
            available_at = $5::timestamptz
      where id = (
        select id
          from platform.outbox
         where event_type = $1
           and aggregate_type = $2
           and aggregate_id = $3
           and processed_at is null
           and dead_lettered_at is null
           and superseded_at is null
         order by occurred_at desc, id desc
         limit 1
         for update
      )
      returning id`,
    [eventType, input.aggregateType, input.aggregateId, payload, input.availableAt],
  )
  const id = updated.rows[0]?.id
  if (id) return { id, replaced: true }
  const insertedId = await appendOutbox(client, input)
  return { id: insertedId, replaced: false }
}

/**
 * Marks a pending event as superseded so the worker will never claim it. The
 * row is retained for inspection; nothing is deleted.
 */
export async function supersedePendingOutbox(
  client: PoolClient,
  input: SupersedeOutboxInput,
): Promise<number> {
  const eventType = parseOutboxEventType(input.eventType)
  const result = await client.query(
    `update platform.outbox
        set superseded_at = now()
      where event_type = $1
        and aggregate_type = $2
        and aggregate_id = $3
        and processed_at is null
        and dead_lettered_at is null
        and superseded_at is null`,
    [eventType, input.aggregateType, input.aggregateId],
  )
  return result.rowCount ?? 0
}
