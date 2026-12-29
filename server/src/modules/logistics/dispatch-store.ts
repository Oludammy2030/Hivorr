import type { TransactionContext } from "../../db/transaction"

/**
 * Internal logistics data access for dispatch/assignment services (EP-04-020).
 *
 * Cross-account dispatch reads/expiry/cancellation use the narrow
 * security-definer functions from the owning logistics migration; normal
 * identity-scoped CRUD still goes through the API role and forced RLS.
 */

export interface DispatchProviderProfileRecord {
  readonly accountId: string
  readonly serviceAreaText: string
  readonly transportType: string
  readonly availability: string
  readonly active: boolean
}

interface DispatchProviderProfileRow {
  account_id: string
  service_area_text: string
  transport_type: string
  availability: string
  active: boolean
}

export async function listDispatchProviderProfiles(
  transaction: TransactionContext,
  contextType: string,
  contextId: string,
): Promise<readonly DispatchProviderProfileRecord[]> {
  const result = await transaction.query<DispatchProviderProfileRow>(
    `select account_id, service_area_text, transport_type, availability, active
       from logistics.public_dispatch_provider_profiles($1::text, $2::uuid)`,
    [contextType, contextId],
  )
  return result.rows.map((row) => ({
    accountId: row.account_id,
    serviceAreaText: row.service_area_text,
    transportType: row.transport_type,
    availability: row.availability,
    active: row.active === true,
  }))
}

export async function listActiveAssignmentProviderIds(
  transaction: TransactionContext,
  contextType: string,
  contextId: string,
  accountIds: readonly string[],
): Promise<Set<string>> {
  if (accountIds.length === 0) return new Set()
  const result = await transaction.query<{ account_id: string }>(
    `select account_id
       from logistics.public_active_assignment_provider_ids($1::text, $2::uuid, $3::uuid[])`,
    [contextType, contextId, accountIds],
  )
  return new Set(result.rows.map((row) => row.account_id))
}

export async function contextHasActiveAssignment(
  transaction: TransactionContext,
  contextType: string,
  contextId: string,
): Promise<boolean> {
  const result = await transaction.query<{ active: boolean }>(
    `select logistics.public_context_active_assignment($1::text, $2::uuid) as active`,
    [contextType, contextId],
  )
  return result.rows[0]?.active === true
}

export interface ExpiredDispatchOfferRecord {
  readonly id: string
  readonly contextType: string
  readonly contextId: string
  readonly providerAccountId: string
  readonly requesterAccountId: string
  readonly sellerAccountId: string | null
  readonly expiresAt: string | null
  readonly reassignmentHintNeeded: boolean
}

interface ExpiredDispatchOfferRow {
  id: string
  context_type: string
  context_id: string
  provider_account_id: string
  requester_account_id: string
  seller_account_id: string | null
  expires_at: string | Date | null
  reassignment_hint_needed: boolean
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toIsoNullable(value: string | Date | null): string | null {
  return value === null ? null : toIso(value)
}

export async function expireDueDispatchOffers(
  transaction: TransactionContext,
  input: {
    readonly contextType: string
    readonly contextId: string
    readonly dueAt: string
    readonly limit: number
  },
): Promise<readonly ExpiredDispatchOfferRecord[]> {
  const result = await transaction.query<ExpiredDispatchOfferRow>(
    `select id, context_type, context_id, provider_account_id, requester_account_id,
            seller_account_id, expires_at, reassignment_hint_needed
       from logistics.expire_due_dispatch_offers($1::text, $2::uuid, $3::timestamptz, $4::int)`,
    [input.contextType, input.contextId, input.dueAt, input.limit],
  )
  return result.rows.map((row) => ({
    id: row.id,
    contextType: row.context_type,
    contextId: row.context_id,
    providerAccountId: row.provider_account_id,
    requesterAccountId: row.requester_account_id,
    sellerAccountId: row.seller_account_id,
    expiresAt: toIsoNullable(row.expires_at),
    reassignmentHintNeeded: row.reassignment_hint_needed === true,
  }))
}

export interface CancelledDispatchOfferRecord {
  readonly id: string
  readonly contextType: string
  readonly contextId: string
  readonly providerAccountId: string
  readonly cancelledAt: string
}

interface CancelledDispatchOfferRow {
  id: string
  context_type: string
  context_id: string
  provider_account_id: string
  cancelled_at: string | Date
}

export async function cancelCompetingDispatchOffers(
  transaction: TransactionContext,
  winningAssignmentId: string,
): Promise<readonly CancelledDispatchOfferRecord[]> {
  const result = await transaction.query<CancelledDispatchOfferRow>(
    `select id, context_type, context_id, provider_account_id, cancelled_at
       from logistics.cancel_competing_dispatch_offers($1::uuid)`,
    [winningAssignmentId],
  )
  return result.rows.map((row) => ({
    id: row.id,
    contextType: row.context_type,
    contextId: row.context_id,
    providerAccountId: row.provider_account_id,
    cancelledAt: toIso(row.cancelled_at),
  }))
}
