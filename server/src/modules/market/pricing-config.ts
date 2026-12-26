import {
  NGN_CURRENCY,
  type DeliveryFeeConfiguration,
  type SellerCommissionConfiguration,
} from "@hivorr/shared"

import type { TransactionContext } from "../../db/transaction"

/**
 * Read-only fee/commission configuration public interface (EP-04-012/014).
 *
 * Feature modules use this inside their own transaction and pass the rows to
 * the pure `ep04-v1` pricing engine; they never query `market` tables directly.
 * Configuration is effective-dated and unseeded; missing or ambiguous rows
 * fail closed in the engine. Administration belongs to EP-04-031.
 */
interface FeeConfigurationRow {
  id: string
  currency: string
  base_fee: string | number
  included_km: string | number
  per_km_fee: string | number
  included_kg: string | number
  per_kg_fee: string | number
  rider_share_bps: number
  effective_from: string | Date
  effective_to: string | Date | null
  created_at: string | Date
}

interface CommissionConfigurationRow {
  id: string
  seller_commission_bps: number
  currency: string
  effective_from: string | Date
  effective_to: string | Date | null
  created_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

export async function loadDeliveryFeeConfigurations(
  transaction: TransactionContext,
): Promise<readonly DeliveryFeeConfiguration[]> {
  const feeRows = await transaction.query<FeeConfigurationRow>(
    `select id, currency, base_fee, included_km, per_km_fee, included_kg,
            per_kg_fee, rider_share_bps, effective_from, effective_to, created_at
       from market.delivery_fee_configurations
      where currency = $1
      order by effective_from asc, id asc`,
    [NGN_CURRENCY],
  )
  return feeRows.rows.map((row) => ({
    id: row.id,
    currency: row.currency as DeliveryFeeConfiguration["currency"],
    baseFee: String(row.base_fee),
    includedKm: String(row.included_km),
    perKmFee: String(row.per_km_fee),
    includedKg: String(row.included_kg),
    perKgFee: String(row.per_kg_fee),
    riderShareBps: Number(row.rider_share_bps),
    effectiveFrom: toIso(row.effective_from),
    effectiveTo: row.effective_to === null ? null : toIso(row.effective_to),
    createdAt: toIso(row.created_at),
  }))
}

export async function loadSellerCommissionConfigurations(
  transaction: TransactionContext,
): Promise<readonly SellerCommissionConfiguration[]> {
  const commissionRows = await transaction.query<CommissionConfigurationRow>(
    `select id, seller_commission_bps, currency, effective_from, effective_to, created_at
       from market.seller_commission_configurations
      where currency = $1
      order by effective_from asc, id asc`,
    [NGN_CURRENCY],
  )
  return commissionRows.rows.map((row) => ({
    id: row.id,
    sellerCommissionBps: Number(row.seller_commission_bps),
    currency: row.currency as SellerCommissionConfiguration["currency"],
    effectiveFrom: toIso(row.effective_from),
    effectiveTo: row.effective_to === null ? null : toIso(row.effective_to),
    createdAt: toIso(row.created_at),
  }))
}
