import type { TransactionContext } from "../../db/transaction"
import { getOrderDispatchContext } from "../market"

/**
 * Logistics-owned delivery messaging context derivation (EP-04-042).
 *
 * A delivery thread is scoped to one `logistics.deliveries` row. The delivery's
 * requester and assigned provider are always participants; an order delivery
 * also includes the order's seller/store owner so all three parties to an
 * order delivery coordinate in one thread. Exact addresses and contact details
 * are never read or projected.
 */
export interface DeliveryMessagingContext {
  readonly contextType: "delivery"
  readonly contextId: string
  readonly participants: readonly string[]
}

interface DeliveryContextRow {
  id: string
  context_type: "order" | "errand"
  context_id: string
  requester_account_id: string
  provider_account_id: string
}

export async function resolveDeliveryMessagingContextInTransaction(
  transaction: TransactionContext,
  input: { readonly deliveryId: string; readonly accountId: string },
): Promise<DeliveryMessagingContext | null> {
  const result = await transaction.query<DeliveryContextRow>(
    `select id, context_type, context_id, requester_account_id, provider_account_id
       from logistics.delivery_messaging_context($1::uuid)`,
    [input.deliveryId],
  )
  const delivery = result.rows[0]
  if (!delivery) return null

  let sellerAccountId: string | null = null
  if (delivery.context_type === "order") {
    const order = await getOrderDispatchContext(transaction, { orderId: delivery.context_id })
    sellerAccountId = order?.sellerAccountId ?? null
  }
  const participants = [
    ...new Set(
      [delivery.requester_account_id, sellerAccountId, delivery.provider_account_id].filter(
        (accountId): accountId is string => typeof accountId === "string" && accountId.length > 0,
      ),
    ),
  ]
  if (participants.length < 2 || participants.length > 3) return null
  if (!participants.includes(input.accountId)) return null
  return {
    contextType: "delivery",
    contextId: delivery.id,
    participants,
  }
}
