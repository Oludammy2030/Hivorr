import type { PoolClient } from "pg"

/**
 * Public profile interface for the account's business profile (EP-02-010).
 *
 * A business is a verified profile on the account, not a second account. The
 * services module validates a business-backed job through this interface
 * instead of reading `profile.businesses` directly.
 */
export interface BusinessProfileView {
  readonly id: string
  readonly accountId: string
  readonly tradingName: string
  readonly legalName: string
  readonly registrationNumber: string
  readonly jurisdiction: string | null
}

interface BusinessRow {
  id: string
  account_id: string
  trading_name: string
  legal_name: string
  registration_number: string
  jurisdiction: string | null
}

export async function getBusinessForAccount(
  client: PoolClient,
  accountId: string,
): Promise<BusinessProfileView | null> {
  const result = await client.query<BusinessRow>(
    `select id, account_id, trading_name, legal_name, registration_number, jurisdiction
       from profile.businesses
      where account_id = $1`,
    [accountId],
  )
  const row = result.rows[0]
  if (!row) return null
  return {
    id: row.id,
    accountId: row.account_id,
    tradingName: row.trading_name,
    legalName: row.legal_name,
    registrationNumber: row.registration_number,
    jurisdiction: row.jurisdiction,
  }
}
