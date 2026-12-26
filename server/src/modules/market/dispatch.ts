import type { TransactionContext } from "../../db/transaction"
import { appendAudit, appendOutbox } from "../platform"
import type { MarketActor } from "./actor"

/**
 * Market-owned dispatch context and provider-assignment linkage (EP-04-020).
 *
 * Lives inside the `market` module and calls the narrow security-definer
 * functions from `20261223000500_market_add_dispatch_assignment.sql`. The
 * logistics module consumes these through the market public interface; no
 * logistics code reads or writes `market.orders` directly.
 */
export interface OrderDispatchContext {
  readonly id: string
  readonly ownerAccountId: string
  readonly sellerAccountId: string
  readonly status: string
  readonly assignedProviderAccountId: string | null
  readonly pickupArea: string
  readonly dropoffArea: string
  /** Safe city/state request location used for dispatch radius (never exact address). */
  readonly locationArea: string
}

export interface AssignOrderRiderInput {
  readonly orderId: string
  readonly providerAccountId: string
  /** Optional accepting provider context for order dispatch side effects. */
  readonly actor?: MarketActor | undefined
  readonly capability?: string | undefined
}

export interface AssignedOrderRider {
  readonly id: string
  readonly status: string
  readonly riderAccountId: string
  readonly dispatchedAt: string | null
  readonly updatedAt: string
}

interface OrderDispatchRow {
  id: string
  buyer_account_id: string
  seller_account_id: string
  status: string
  rider_account_id: string | null
  pickup_area: string
  dropoff_area: string
  location_area: string
}

interface AssignedOrderRow {
  id: string
  status: string
  rider_account_id: string
  dispatched_at: string | Date | null
  updated_at: string | Date
}

interface OrderDispatchAuditRow {
  id: string
  buyer_account_id: string
  seller_account_id: string
  store_id: string
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

export async function getOrderDispatchContext(
  transaction: TransactionContext,
  input: { readonly orderId: string },
): Promise<OrderDispatchContext | null> {
  const result = await transaction.query<OrderDispatchRow>(
    `select id, buyer_account_id, seller_account_id, status, rider_account_id,
            pickup_area, dropoff_area, location_area
       from market.order_dispatch_context($1::uuid)`,
    [input.orderId],
  )
  const row = result.rows[0]
  if (!row) return null
  return {
    id: row.id,
    ownerAccountId: row.buyer_account_id,
    sellerAccountId: row.seller_account_id,
    status: row.status,
    assignedProviderAccountId: row.rider_account_id,
    pickupArea: row.pickup_area,
    dropoffArea: row.dropoff_area,
    locationArea: row.location_area,
  }
}

export async function assignOrderRider(
  transaction: TransactionContext,
  input: AssignOrderRiderInput,
): Promise<AssignedOrderRider> {
  const result = await transaction.query<AssignedOrderRow>(
    `select id, status, rider_account_id, dispatched_at, updated_at
       from market.assign_order_rider($1::uuid, $2::uuid)`,
    [input.orderId, input.providerAccountId],
  )
  const row = result.rows[0]
  if (!row) {
    throw new Error("The order assignment did not return a record.")
  }
  const dispatchedAt = toIsoNullable(row.dispatched_at)
  const updatedAt = toIso(row.updated_at)
  if (input.actor) {
    const context = await transaction.query<OrderDispatchAuditRow>(
      `select id, buyer_account_id, seller_account_id, store_id
         from market.orders
        where id = $1`,
      [input.orderId],
    )
    const order = context.rows[0]
    if (!order) {
      throw new Error("The order dispatch context could not be resolved.")
    }
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: input.actor.userId,
      actorAudience: input.actor.context.audience,
      environment: input.actor.context.environment,
      action: "market.order_dispatched",
      targetType: "market_order",
      targetId: order.id,
      beforeSummary: { status: "READY_FOR_DISPATCH" },
      afterSummary: {
        status: row.status,
        riderAssigned: true,
        dispatchedAt,
        storeId: order.store_id,
      },
      ip: input.actor.context.ip,
      userAgent: input.actor.context.userAgent,
      correlationId: input.actor.context.correlationId,
      ...(input.capability === undefined ? {} : { capability: input.capability }),
    })
    await appendOutbox(transaction.client, {
      eventType: "market.order_dispatched",
      aggregateType: "market_order",
      aggregateId: order.id,
      payload: {
        orderId: order.id,
        buyerAccountId: order.buyer_account_id,
        sellerAccountId: order.seller_account_id,
        storeId: order.store_id,
        riderAccountId: row.rider_account_id,
        status: row.status,
        dispatchedAt,
      },
    })
  }
  return {
    id: row.id,
    status: row.status,
    riderAccountId: row.rider_account_id,
    dispatchedAt,
    updatedAt,
  }
}
