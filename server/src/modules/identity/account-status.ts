import { kycTierSchema, type KycTier } from "@hivorr/shared"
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

interface KycTierRow {
  account_id: string
  kyc_tier: string
}

/**
 * Batch KYC tier lookup for dispatch eligibility through the approved
 * security-definer function. Unknown/malformed values fail closed to tier_0.
 */
export async function listAccountKycTiers(
  client: PoolClient,
  accountIds: readonly string[],
): Promise<Map<string, KycTier>> {
  const tiers = new Map<string, KycTier>()
  if (accountIds.length === 0) return tiers
  const result = await client.query<KycTierRow>(
    `select ids.account_id,
            identity.public_account_kyc_tier(ids.account_id) as kyc_tier
       from unnest($1::uuid[]) as ids(account_id)
      order by ids.account_id`,
    [accountIds],
  )
  for (const row of result.rows) {
    const parsed = kycTierSchema.safeParse(row.kyc_tier)
    tiers.set(row.account_id, parsed.success ? parsed.data : "tier_0")
  }
  return tiers
}
