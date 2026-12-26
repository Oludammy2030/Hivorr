import type { TransactionContext } from "../../db/transaction"
import type { ErrandActor } from "./actor"
import { recordErrandAssignedSideEffects } from "./lifecycle.service"

/**
 * Errand-owned dispatch context and provider-assignment linkage (EP-04-020).
 *
 * Lives inside the `errands` module and calls the narrow security-definer
 * functions from `20261223000600_errands_add_dispatch_assignment.sql`. Only
 * pool-safe request columns are touched; owner-only details/addresses are
 * never read or exposed here.
 */
export interface ErrandDispatchContext {
  readonly id: string
  readonly ownerAccountId: string
  readonly status: string
  readonly assignedProviderAccountId: string | null
  readonly pickupArea: string
  readonly dropoffArea: string
  /** Safe pickup-area request location used for dispatch radius. */
  readonly locationArea: string
}

export interface AssignErrandProviderInput {
  readonly errandId: string
  readonly providerAccountId: string
  /** Optional actor/capability context for lifecycle audit/outbox side effects. */
  readonly actor?: ErrandActor | undefined
  readonly capability?: string | undefined
  readonly requesterAccountId?: string | undefined
}

export interface AssignedErrandProvider {
  readonly id: string
  readonly status: string
  readonly assignedProviderAccountId: string
  readonly updatedAt: string
}

interface ErrandDispatchRow {
  id: string
  requester_account_id: string
  status: string
  assigned_provider_account_id: string | null
  pickup_area: string
  dropoff_area: string
  location_area: string
}

interface AssignedErrandRow {
  id: string
  status: string
  assigned_provider_account_id: string
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

export async function getErrandDispatchContext(
  transaction: TransactionContext,
  input: { readonly errandId: string },
): Promise<ErrandDispatchContext | null> {
  const result = await transaction.query<ErrandDispatchRow>(
    `select id, requester_account_id, status, assigned_provider_account_id,
            pickup_area, dropoff_area, location_area
       from errands.errand_dispatch_context($1::uuid)`,
    [input.errandId],
  )
  const row = result.rows[0]
  if (!row) return null
  return {
    id: row.id,
    ownerAccountId: row.requester_account_id,
    status: row.status,
    assignedProviderAccountId: row.assigned_provider_account_id,
    pickupArea: row.pickup_area,
    dropoffArea: row.dropoff_area,
    locationArea: row.location_area,
  }
}

export async function assignErrandProvider(
  transaction: TransactionContext,
  input: AssignErrandProviderInput,
): Promise<AssignedErrandProvider> {
  const result = await transaction.query<AssignedErrandRow>(
    `select id, status, assigned_provider_account_id, updated_at
       from errands.assign_errand_provider($1::uuid, $2::uuid)`,
    [input.errandId, input.providerAccountId],
  )
  const row = result.rows[0]
  if (!row) {
    throw new Error("The errand assignment did not return a record.")
  }
  if (input.actor) {
    let requesterAccountId = input.requesterAccountId
    if (!requesterAccountId) {
      const context = await transaction.query<{ requester_account_id: string }>(
        `select requester_account_id
           from errands.errand_dispatch_context($1::uuid)`,
        [input.errandId],
      )
      requesterAccountId = context.rows[0]?.requester_account_id
    }
    if (!requesterAccountId) {
      throw new Error("The errand assignment requester could not be resolved.")
    }
    await recordErrandAssignedSideEffects(transaction, {
      errandId: row.id,
      requesterAccountId,
      providerAccountId: row.assigned_provider_account_id,
      actor: input.actor,
      capability: input.capability,
    })
  }
  return {
    id: row.id,
    status: row.status,
    assignedProviderAccountId: row.assigned_provider_account_id,
    updatedAt: toIso(row.updated_at),
  }
}
