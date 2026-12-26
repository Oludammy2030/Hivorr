import type { TransactionContext } from "../../db/transaction"
import { getOrderDispatchContext } from "./dispatch"

/**
 * Market-owned order messaging context derivation (EP-04-042).
 *
 * The order's buyer, seller/store owner and assigned rider (when present) are
 * the participants. The caller must be one of them; every other account gets
 * null so the messaging service can return a uniform not-found. Only the
 * dispatch-safe context read is used (never the delivery address or contact
 * details).
 */
export interface OrderMessagingContext {
  readonly contextType: "order"
  readonly contextId: string
  readonly participants: readonly string[]
}

export async function resolveOrderMessagingContextInTransaction(
  transaction: TransactionContext,
  input: { readonly orderId: string; readonly accountId: string },
): Promise<OrderMessagingContext | null> {
  const order = await getOrderDispatchContext(transaction, { orderId: input.orderId })
  if (!order) return null
  const participants = [
    ...new Set(
      [order.ownerAccountId, order.sellerAccountId, order.assignedProviderAccountId].filter(
        (accountId): accountId is string => typeof accountId === "string" && accountId.length > 0,
      ),
    ),
  ]
  if (participants.length < 2 || participants.length > 3) return null
  if (!participants.includes(input.accountId)) return null
  return {
    contextType: "order",
    contextId: order.id,
    participants,
  }
}
