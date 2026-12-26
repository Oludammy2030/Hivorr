import { EP04_AUTO_RELEASE_WINDOW_MS } from "../../domain/ep04-split"
import type { TransactionContext } from "../../db/transaction"
import { appendAudit, appendOutbox } from "../platform"
import type { MarketActor } from "./actor"

/**
 * Order delivery completion linkage (EP-04-030).
 *
 * The assigned rider's delivery completion transaction calls the narrow
 * security-definer `market.record_order_delivery_completed` function so the
 * order and its active fulfilment move DISPATCHED -> DELIVERED with the server
 * delivered_at timestamp and an append-only order event. Audit/outbox are
 * written only on the real transition; no money moves here.
 */
export interface OrderDeliveryLifecycleInput {
  readonly orderId: string
  readonly actor: MarketActor
  readonly capability?: string | undefined
  readonly deliveryId?: string | undefined
}

export interface OrderDeliveryLifecycleResult {
  readonly changed: boolean
  readonly status: string | null
  readonly deliveryId?: string | undefined
}

interface OrderDeliveryRow {
  id: string
  buyer_account_id: string
  status: string
  previous_status: string
  transitioned: boolean
  delivered_at: string | Date | null
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

export async function recordOrderDeliveryCompleted(
  transaction: TransactionContext,
  input: OrderDeliveryLifecycleInput,
): Promise<OrderDeliveryLifecycleResult> {
  const result = await transaction.query<OrderDeliveryRow>(
    `select id, buyer_account_id, status, previous_status, transitioned,
            delivered_at, updated_at
       from market.record_order_delivery_completed($1::uuid, $2::uuid)`,
    [input.orderId, input.actor.accountId],
  )
  const row = result.rows[0]
  if (!row) {
    return {
      changed: false,
      status: null,
      ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
    }
  }
  if (!row.transitioned) {
    return {
      changed: false,
      status: row.status,
      ...(input.deliveryId === undefined ? {} : { deliveryId: input.deliveryId }),
    }
  }
  if (row.delivered_at === null) {
    throw new Error("The order delivered timestamp is missing.")
  }
  const deliveredAt = toIso(row.delivered_at)
  const autoReleaseAt = new Date(
    Date.parse(deliveredAt) + EP04_AUTO_RELEASE_WINDOW_MS,
  ).toISOString()
  const orderParties = await transaction.query<{ seller_account_id: string | null }>(
    `select seller_account_id
       from market.orders
      where id = $1`,
    [input.orderId],
  )
  const sellerAccountId = orderParties.rows[0]?.seller_account_id ?? null

  await appendAudit(transaction.client, {
    actorType: "user",
    actorId: input.actor.userId,
    actorAudience: input.actor.context.audience,
    environment: input.actor.context.environment,
    action: "market.order_delivered",
    targetType: "market_order",
    targetId: input.orderId,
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
    eventType: "market.order_delivered",
    aggregateType: "market_order",
    aggregateId: input.orderId,
    payload: {
      orderId: input.orderId,
      buyerAccountId: row.buyer_account_id,
      sellerAccountId: sellerAccountId,
      riderAccountId: input.actor.accountId,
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
}
