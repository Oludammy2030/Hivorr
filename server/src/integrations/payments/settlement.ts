/**
 * Provider settlement source (EP-02-055).
 *
 * Reconciliation needs the provider's view of what settled in a period. This
 * port is deliberately narrower than `PaymentProvider`: it only lists records
 * and never moves money. An adapter translates one provider's settlement
 * envelope into the neutral shape; the finance domain compares it with the
 * ledger.
 *
 * A record is identified by `providerReference`, the same value stored in
 * `finance.provider_references` and on a paid `finance.payout_requests` row.
 * Amounts are NGN `numeric(20,4)` strings supplied by the adapter, which does
 * the kobo conversion. No key, account number or raw payload crosses this
 * boundary.
 */
export type SettlementDirection = "deposit" | "payout"

export type SettlementStatus = "settled" | "pending" | "failed" | "reversed"

export interface SettlementRecord {
  readonly providerReference: string
  readonly direction: SettlementDirection
  readonly status: SettlementStatus
  readonly amount: string
  readonly currency: string
  readonly occurredAt: string
}

export interface SettlementQuery {
  /** Inclusive start of the settlement window. */
  readonly from: string
  /** Exclusive end of the settlement window. */
  readonly to: string
  readonly currency: string
}

export interface SettlementSource {
  /** Stable lowercase provider key, matching `finance.provider_references`. */
  readonly provider: string
  listSettlements(query: SettlementQuery): Promise<readonly SettlementRecord[]>
}

export const SETTLEMENT_SOURCE = "HIVORR_SETTLEMENT_SOURCE" as const
