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

export interface AccountLogisticsEligibility {
  readonly logisticsActive: boolean
  readonly identityApproved: boolean
  readonly logisticsApproved: boolean
}

interface LogisticsEligibilityRow {
  account_id: string
  logistics_active: boolean
  identity_approved: boolean
  logistics_approved: boolean
}

/**
 * Public profile read-model interface for dispatch candidate eligibility
 * (EP-04-020). Returns boolean flags only for supplied accounts; never exposes
 * evidence, reasons or profile fields.
 */
export async function listAccountLogisticsEligibility(
  client: PoolClient,
  accountIds: readonly string[],
): Promise<Map<string, AccountLogisticsEligibility>> {
  const result = new Map<string, AccountLogisticsEligibility>()
  if (accountIds.length === 0) return result
  const rows = await client.query<LogisticsEligibilityRow>(
    `select account_id, logistics_active, identity_approved, logistics_approved
       from profile.public_logistics_eligibility($1::uuid[])`,
    [accountIds],
  )
  for (const row of rows.rows) {
    result.set(row.account_id, {
      logisticsActive: row.logistics_active === true,
      identityApproved: row.identity_approved === true,
      logisticsApproved: row.logistics_approved === true,
    })
  }
  return result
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

export interface AccountSellerEligibility {
  readonly sellerActive: boolean
  readonly identityApproved: boolean
  readonly sellerApproved: boolean
}

interface SellerEligibilityRow {
  account_id: string
  seller_active: boolean
  identity_approved: boolean
  seller_approved: boolean
}

/**
 * Public profile read-model interface for seller payee eligibility (EP-04-030,
 * D-04-05). Returns boolean flags only; no evidence, reasons or profile fields.
 */
export async function listAccountSellerEligibility(
  client: PoolClient,
  accountIds: readonly string[],
): Promise<Map<string, AccountSellerEligibility>> {
  const result = new Map<string, AccountSellerEligibility>()
  if (accountIds.length === 0) return result
  const rows = await client.query<SellerEligibilityRow>(
    `select account_id, seller_active, identity_approved, seller_approved
       from profile.public_seller_eligibility($1::uuid[])`,
    [accountIds],
  )
  for (const row of rows.rows) {
    result.set(row.account_id, {
      sellerActive: row.seller_active === true,
      identityApproved: row.identity_approved === true,
      sellerApproved: row.seller_approved === true,
    })
  }
  return result
}
