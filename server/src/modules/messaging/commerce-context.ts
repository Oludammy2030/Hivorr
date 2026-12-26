import type { CommerceMessageThreadContext } from "@hivorr/shared"

import type { TransactionContext } from "../../db/transaction"
import { resolveErrandMessagingContextInTransaction } from "../errands"
import { resolveDeliveryMessagingContextInTransaction } from "../logistics"
import { resolveOrderMessagingContextInTransaction } from "../market"

/**
 * Messaging-side composition of the owning modules' public context adapters
 * (EP-04-042). No market, errands or logistics table is read here; each
 * participant set comes from the owning module's public interface and is
 * re-derived on every open/read/send so assignment or lifecycle changes never
 * leave stale participants in a commerce thread.
 */
export interface CommerceMessagingContext {
  readonly contextType: CommerceMessageThreadContext
  readonly contextId: string
  readonly participants: readonly string[]
}

export async function resolveCommerceMessagingContextInTransaction(
  transaction: TransactionContext,
  input: {
    readonly contextType: CommerceMessageThreadContext
    readonly contextId: string
    readonly accountId: string
  },
): Promise<CommerceMessagingContext | null> {
  if (input.contextType === "order") {
    return resolveOrderMessagingContextInTransaction(transaction, {
      orderId: input.contextId,
      accountId: input.accountId,
    })
  }
  if (input.contextType === "errand") {
    return resolveErrandMessagingContextInTransaction(transaction, {
      errandId: input.contextId,
      accountId: input.accountId,
    })
  }
  return resolveDeliveryMessagingContextInTransaction(transaction, {
    deliveryId: input.contextId,
    accountId: input.accountId,
  })
}
