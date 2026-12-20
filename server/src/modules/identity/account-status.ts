import type { PoolClient } from "pg"

/**
 * Public identity read-model interface for discovery eligibility (EP-03-013).
 * Returns only the subset of accounts that are active; never exposes account
 * details or statuses.
 */
interface AccountRow {
  account_id: string
}

export async function listActiveAccountIds(
  client: PoolClient,
  accountIds: readonly string[],
): Promise<Set<string>> {
  if (accountIds.length === 0) return new Set()
  const result = await client.query<AccountRow>(
    "select account_id from identity.public_active_account_ids($1::uuid[])",
    [accountIds],
  )
  return new Set(result.rows.map((row) => row.account_id))
}
