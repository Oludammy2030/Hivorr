import {
  moneyAmountSchema,
  sharedRequestPoolItemSchema,
  type SharedRequestPoolItem,
} from "@hivorr/shared"

import type { TransactionContext } from "../../db/transaction"

/**
 * Provider-facing read model for submitted errands in the shared pool
 * (EP-04-014/015).
 *
 * Lives inside the `errands` module and reads only pool-safe request columns;
 * it never joins `errand_request_details`, addresses, descriptions or
 * cancellation reasons. Eligible-provider gating happens in the calling
 * `logistics` service.
 */
export interface ErrandPoolReadOptions {
  /** Authenticated provider account whose own errands are excluded. */
  readonly viewerAccountId: string
  readonly limit: number
  /** Shared-pool keyset cursor position (created_at truncated to milliseconds, id). */
  readonly after?:
    | {
        readonly createdAt: string
        readonly id: string
      }
    | undefined
}

interface ErrandPoolRow {
  id: string
  pickup_area: string
  dropoff_area: string
  title: string
  weight_kg: string | number
  distance_km: string | number
  quoted_fee_amount: string | number
  quoted_rider_payout: string | number
  currency: string
  created_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function moneyText(value: string | number): string {
  const text = String(value)
  return moneyAmountSchema.safeParse(text).success ? text : Number(text).toFixed(4)
}

function measureText(value: string | number): string {
  return String(value)
}

export async function listErrandPoolCandidates(
  transaction: TransactionContext,
  input: ErrandPoolReadOptions,
): Promise<readonly SharedRequestPoolItem[]> {
  const rows = await transaction.query<ErrandPoolRow>(
    `select id, pickup_area, dropoff_area, title, weight_kg, distance_km,
            quoted_fee_amount, quoted_rider_payout, currency, created_at
       from errands.errand_requests
      where status = 'SUBMITTED'
        and assigned_provider_account_id is null
        and requester_account_id <> $1
        and distance_km is not null
        and quoted_fee_amount is not null
        and quoted_rider_payout is not null
        and (
          $2::timestamptz is null
          or date_trunc('milliseconds', created_at) > $2::timestamptz
          or (
            date_trunc('milliseconds', created_at) = $2::timestamptz
            and id > $3::uuid
          )
        )
      order by date_trunc('milliseconds', created_at) asc, id asc
      limit $4`,
    [input.viewerAccountId, input.after?.createdAt ?? null, input.after?.id ?? null, input.limit],
  )
  return rows.rows.map((row) =>
    sharedRequestPoolItemSchema.parse({
      id: row.id,
      kind: "errand",
      pickupArea: row.pickup_area,
      dropoffArea: row.dropoff_area,
      itemSummary: row.title,
      weightKg: measureText(row.weight_kg),
      distanceKm: measureText(row.distance_km),
      quotedDeliveryFee: moneyText(row.quoted_fee_amount),
      quotedRiderPayout: moneyText(row.quoted_rider_payout),
      currency: row.currency,
      expiresAt: null,
      createdAt: toIso(row.created_at),
    }),
  )
}
