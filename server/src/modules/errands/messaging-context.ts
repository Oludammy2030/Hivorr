import type { TransactionContext } from "../../db/transaction"
import { getErrandDispatchContext } from "./dispatch"

/**
 * Errands-owned messaging context derivation (EP-04-042).
 *
 * An errand thread exists once a distinct provider is assigned: the requester
 * and assigned provider are the two participants. Before assignment there is
 * no counterpart, so no context is returned. Non-participants and missing
 * errands return null; the dispatch-safe context read never touches the
 * owner-only details/addresses.
 */
export interface ErrandMessagingContext {
  readonly contextType: "errand"
  readonly contextId: string
  readonly participants: readonly string[]
}

export async function resolveErrandMessagingContextInTransaction(
  transaction: TransactionContext,
  input: { readonly errandId: string; readonly accountId: string },
): Promise<ErrandMessagingContext | null> {
  const errand = await getErrandDispatchContext(transaction, { errandId: input.errandId })
  if (!errand) return null
  const participants = [
    ...new Set(
      [errand.ownerAccountId, errand.assignedProviderAccountId].filter(
        (accountId): accountId is string => typeof accountId === "string" && accountId.length > 0,
      ),
    ),
  ]
  if (participants.length !== 2) return null
  if (!participants.includes(input.accountId)) return null
  return {
    contextType: "errand",
    contextId: errand.id,
    participants,
  }
}
