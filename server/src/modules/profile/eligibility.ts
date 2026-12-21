import type { PoolClient } from "pg"

/**
 * Public profile read-model interface for discovery eligibility (EP-03-013).
 * Returns boolean eligibility inputs only; no verification evidence, reason
 * codes or private profile fields are exposed.
 */
export interface AccountServiceEligibility {
  readonly offerActive: boolean
  readonly hireActive: boolean
  readonly identityApproved: boolean
  readonly tradeApproved: boolean
}

interface EligibilityRow {
  account_id: string
  offer_active: boolean
  hire_active: boolean
  identity_approved: boolean
  trade_approved: boolean
}

export async function listAccountServiceEligibility(
  client: PoolClient,
  accountIds: readonly string[],
): Promise<Map<string, AccountServiceEligibility>> {
  const result = new Map<string, AccountServiceEligibility>()
  if (accountIds.length === 0) return result
  const rows = await client.query<EligibilityRow>(
    `select account_id, offer_active, hire_active, identity_approved, trade_approved
       from profile.public_account_service_eligibility($1::uuid[])`,
    [accountIds],
  )
  for (const row of rows.rows) {
    result.set(row.account_id, {
      offerActive: row.offer_active === true,
      hireActive: row.hire_active === true,
      identityApproved: row.identity_approved === true,
      tradeApproved: row.trade_approved === true,
    })
  }
  return result
}
