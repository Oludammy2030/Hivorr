import { fulfilmentSchema, type Fulfilment, type FulfilmentStatus } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import type { TransactionContext } from "../../db/transaction"

/**
 * Seller fulfilment transaction helpers (EP-04-024).
 *
 * Fulfilment rows are created only by seller acceptance, start PENDING by
 * database trigger and move through the constrained state machine
 * (PENDING → ACCEPTED → READY_FOR_DISPATCH → DISPATCHED / pre-dispatch
 * CANCELLED). All helpers run inside the caller's transaction; the database
 * trigger re-checks every transition and stamps lifecycle timestamps.
 */
export const FULFILMENT_COLUMNS = `id, order_id, store_id, status, accepted_at,
  ready_for_dispatch_at, dispatched_at, delivered_at, cancelled_at,
  created_at, updated_at`

export interface FulfilmentRow {
  id: string
  order_id: string
  store_id: string
  status: FulfilmentStatus
  accepted_at: string | Date | null
  ready_for_dispatch_at: string | Date | null
  dispatched_at: string | Date | null
  delivered_at: string | Date | null
  cancelled_at: string | Date | null
  created_at: string | Date
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

export function toFulfilment(row: FulfilmentRow): Fulfilment {
  return fulfilmentSchema.parse({
    id: row.id,
    orderId: row.order_id,
    storeId: row.store_id,
    status: row.status,
    acceptedAt: toIsoNullable(row.accepted_at),
    readyForDispatchAt: toIsoNullable(row.ready_for_dispatch_at),
    dispatchedAt: toIsoNullable(row.dispatched_at),
    deliveredAt: toIsoNullable(row.delivered_at),
    cancelledAt: toIsoNullable(row.cancelled_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  })
}

export async function loadLatestFulfilment(
  transaction: TransactionContext,
  orderId: string,
): Promise<FulfilmentRow | null> {
  const result = await transaction.query<FulfilmentRow>(
    `select ${FULFILMENT_COLUMNS}
       from market.fulfilments
      where order_id = $1
      order by created_at desc, id desc
      limit 1`,
    [orderId],
  )
  return result.rows[0] ?? null
}

async function loadActiveFulfilment(
  transaction: TransactionContext,
  orderId: string,
  lock: boolean,
): Promise<FulfilmentRow | null> {
  const result = await transaction.query<FulfilmentRow>(
    `select ${FULFILMENT_COLUMNS}
       from market.fulfilments
      where order_id = $1
        and status in ('PENDING', 'ACCEPTED', 'READY_FOR_DISPATCH', 'DISPATCHED')
      order by created_at desc, id desc
      limit 1
      ${lock ? "for update" : ""}`,
    [orderId],
  )
  return result.rows[0] ?? null
}

/**
 * Creates the seller fulfilment for an accepted order and moves it
 * PENDING → ACCEPTED in the same transaction (the insert trigger requires the
 * initial PENDING state).
 */
export async function acceptOrderFulfilment(
  transaction: TransactionContext,
  orderId: string,
): Promise<FulfilmentRow> {
  const existing = await loadActiveFulfilment(transaction, orderId, true)
  if (existing) {
    if (existing.status === "ACCEPTED") return existing
    if (existing.status !== "PENDING") {
      throw new ApiError(
        "INVALID_STATE_TRANSITION",
        "The order fulfilment is not in the expected state.",
        409,
      )
    }
    const updated = await transaction.query<FulfilmentRow>(
      `update market.fulfilments
          set status = 'ACCEPTED'
        where id = $1 and status = 'PENDING'
        returning ${FULFILMENT_COLUMNS}`,
      [existing.id],
    )
    const row = updated.rows[0]
    if (!row) throw new ApiError("CONFLICT", "The order fulfilment changed.", 409)
    return row
  }

  const inserted = await transaction.query<FulfilmentRow>(
    `insert into market.fulfilments (order_id)
     values ($1)
     returning ${FULFILMENT_COLUMNS}`,
    [orderId],
  )
  const pending = inserted.rows[0]
  if (!pending) throw new ApiError("INTERNAL_ERROR", "The fulfilment could not be created.", 500)
  const updated = await transaction.query<FulfilmentRow>(
    `update market.fulfilments
        set status = 'ACCEPTED'
      where id = $1 and status = 'PENDING'
      returning ${FULFILMENT_COLUMNS}`,
    [pending.id],
  )
  const row = updated.rows[0]
  if (!row) throw new ApiError("CONFLICT", "The order fulfilment changed.", 409)
  return row
}

export async function markOrderFulfilmentReady(
  transaction: TransactionContext,
  orderId: string,
): Promise<FulfilmentRow> {
  const active = await loadActiveFulfilment(transaction, orderId, true)
  if (!active) {
    throw new ApiError("INVALID_STATE_TRANSITION", "The order has no active fulfilment.", 409)
  }
  if (active.status === "READY_FOR_DISPATCH") return active
  if (active.status !== "ACCEPTED") {
    throw new ApiError(
      "INVALID_STATE_TRANSITION",
      "Only an accepted fulfilment can be marked ready for dispatch.",
      409,
    )
  }
  const updated = await transaction.query<FulfilmentRow>(
    `update market.fulfilments
        set status = 'READY_FOR_DISPATCH'
      where id = $1 and status = 'ACCEPTED'
      returning ${FULFILMENT_COLUMNS}`,
    [active.id],
  )
  const row = updated.rows[0]
  if (!row) throw new ApiError("CONFLICT", "The order fulfilment changed.", 409)
  return row
}

export async function cancelOrderFulfilment(
  transaction: TransactionContext,
  orderId: string,
): Promise<FulfilmentRow | null> {
  const active = await loadActiveFulfilment(transaction, orderId, true)
  if (!active) return loadLatestFulfilment(transaction, orderId)
  if (active.status === "CANCELLED") return active
  if (active.status === "DISPATCHED") {
    throw new ApiError(
      "CANCELLATION_NOT_PERMITTED",
      "A dispatched fulfilment cannot be cancelled directly; use the dispute route.",
      409,
    )
  }
  const updated = await transaction.query<FulfilmentRow>(
    `update market.fulfilments
        set status = 'CANCELLED'
      where id = $1
        and status in ('PENDING', 'ACCEPTED', 'READY_FOR_DISPATCH')
      returning ${FULFILMENT_COLUMNS}`,
    [active.id],
  )
  const row = updated.rows[0]
  if (!row) throw new ApiError("CONFLICT", "The order fulfilment changed.", 409)
  return row
}
