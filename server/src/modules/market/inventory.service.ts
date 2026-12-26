import { ApiError } from "../../common/errors"
import type { TransactionContext } from "../../db/transaction"

/**
 * Transactional stock reservation/commit/release for seller order operations
 * (EP-04-024).
 *
 * All quantity changes are conditional updates on `market.inventory` inside
 * the caller's transaction and are recorded in the append-only
 * `market.inventory_movements` ledger. Reservation and commit run under the
 * seller identity; cancellation release runs through the participant-checked
 * security-definer function `market.release_order_inventory(uuid)` so a buyer
 * or seller pre-dispatch cancellation can restore stock under forced RLS.
 */
export interface OrderStockItem {
  readonly productId: string
  readonly quantity: number
}

export interface OrderStockInput {
  readonly orderId: string
  readonly storeId: string
  readonly items: readonly OrderStockItem[]
  readonly actorAccountId: string
}

export interface OrderStockReleaseInput {
  readonly orderId: string
}

export interface OrderStockChangeResult {
  readonly units: number
}

interface InventoryQuantityRow {
  product_id: string
  available_quantity: number
  reserved_quantity: number
}

interface MovementSumRow {
  reserved_held: number
  available_out: number
}

interface ReleaseResultRow {
  order_id: string
  released_units: number
}

function sortedItems(items: readonly OrderStockItem[]): readonly OrderStockItem[] {
  return [...items].sort((left, right) => left.productId.localeCompare(right.productId))
}

function assertStockItems(items: readonly OrderStockItem[]): void {
  if (items.length === 0) {
    throw new ApiError("INTERNAL_ERROR", "The order has no stock items.", 500)
  }
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new ApiError("INTERNAL_ERROR", "The order item quantity is invalid.", 500)
    }
  }
}

async function insertMovement(
  transaction: TransactionContext,
  input: {
    readonly productId: string
    readonly orderId: string
    readonly movementType: "RESERVATION" | "COMMIT"
    readonly quantity: number
    readonly availableDelta: number
    readonly reservedDelta: number
    readonly actorAccountId: string
  },
): Promise<void> {
  await transaction.query(
    `insert into market.inventory_movements
       (product_id, order_id, movement_type, quantity, available_delta,
        reserved_delta, actor_account_id)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      input.productId,
      input.orderId,
      input.movementType,
      input.quantity,
      input.availableDelta,
      input.reservedDelta,
      input.actorAccountId,
    ],
  )
}

/**
 * Atomically reserves stock for an accepted order (`available -= q`,
 * `reserved += q`) with a conditional update; any item with insufficient
 * available stock fails the whole transaction with a stable CONFLICT.
 */
export async function reserveOrderInventory(
  transaction: TransactionContext,
  input: OrderStockInput,
): Promise<OrderStockChangeResult> {
  const items = sortedItems(input.items)
  assertStockItems(items)
  let reservedUnits = 0
  for (const item of items) {
    const updated = await transaction.query<InventoryQuantityRow>(
      `update market.inventory
          set available_quantity = available_quantity - $3,
              reserved_quantity = reserved_quantity + $3
        where product_id = $1
          and store_id = $2
          and available_quantity >= $3
        returning product_id, available_quantity, reserved_quantity`,
      [item.productId, input.storeId, item.quantity],
    )
    if (!updated.rows[0]) {
      throw new ApiError("CONFLICT", "Insufficient available stock for this order.", 409)
    }
    await insertMovement(transaction, {
      productId: item.productId,
      orderId: input.orderId,
      movementType: "RESERVATION",
      quantity: item.quantity,
      availableDelta: -item.quantity,
      reservedDelta: item.quantity,
      actorAccountId: input.actorAccountId,
    })
    reservedUnits += item.quantity
  }
  return { units: reservedUnits }
}

/**
 * Commits a delivered-to-dispatch reservation when the seller marks the order
 * ready (`reserved -= q`). Items without an active reservation (for example
 * legacy seeded orders) are skipped; an inconsistent reservation fails closed.
 */
export async function commitOrderInventory(
  transaction: TransactionContext,
  input: OrderStockInput,
): Promise<OrderStockChangeResult> {
  const items = sortedItems(input.items)
  assertStockItems(items)
  let committedUnits = 0
  for (const item of items) {
    const sums = await transaction.query<MovementSumRow>(
      `select coalesce(sum(reserved_delta), 0)::int as reserved_held,
              coalesce(sum(available_delta), 0)::int as available_out
         from market.inventory_movements
        where order_id = $1 and product_id = $2`,
      [input.orderId, item.productId],
    )
    const held = sums.rows[0]?.reserved_held ?? 0
    if (held <= 0) continue
    const updated = await transaction.query<InventoryQuantityRow>(
      `update market.inventory
          set reserved_quantity = reserved_quantity - $3
        where product_id = $1
          and store_id = $2
          and reserved_quantity >= $3
        returning product_id, available_quantity, reserved_quantity`,
      [item.productId, input.storeId, held],
    )
    if (!updated.rows[0]) {
      throw new ApiError("CONFLICT", "The order's stock reservation is no longer available.", 409)
    }
    await insertMovement(transaction, {
      productId: item.productId,
      orderId: input.orderId,
      movementType: "COMMIT",
      quantity: held,
      availableDelta: 0,
      reservedDelta: -held,
      actorAccountId: input.actorAccountId,
    })
    committedUnits += held
  }
  return { units: committedUnits }
}

/**
 * Releases any stock still held by a CANCELLED order through the idempotent
 * participant-checked database function. Returns zero for orders that never
 * reserved stock (e.g. cancelled before seller acceptance).
 */
export async function releaseOrderInventory(
  transaction: TransactionContext,
  input: OrderStockReleaseInput,
): Promise<OrderStockChangeResult> {
  const result = await transaction.query<ReleaseResultRow>(
    `select order_id, released_units
       from market.release_order_inventory($1::uuid)`,
    [input.orderId],
  )
  const row = result.rows[0]
  if (!row) return { units: 0 }
  return { units: Number(row.released_units) }
}
