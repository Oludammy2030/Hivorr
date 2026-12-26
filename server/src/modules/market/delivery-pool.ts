import {
  moneyAmountSchema,
  sharedRequestPoolItemSchema,
  type SharedRequestPoolItem,
} from "@hivorr/shared"

import type { TransactionContext } from "../../db/transaction"

/**
 * Provider-facing read model for Buy delivery requests in the shared pool
 * (EP-04-015).
 *
 * Lives inside the `market` module and consumes the narrow
 * `market.delivery_request_pool_page` security-definer read model (migration
 * `20261223000100_market_add_order_pool_snapshots.sql`). That function enforces
 * caller identity, excludes own purchases/sales and returns only allowlisted
 * fields; it never exposes the order's exact delivery address, contact
 * details, buyer or seller account or any pricing beyond the pool quote.
 * Eligible-provider gating happens in the calling `logistics` service.
 */
export interface DeliveryPoolReadInput {
  /** Authenticated provider account; its own purchases and sales are excluded. */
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

interface DeliveryOrderPoolRow {
  id: string
  pickup_area: string
  dropoff_area: string
  item_summary: string | null
  weight_kg: string | number
  distance_km: string | number
  quoted_delivery_fee: string | number
  quoted_rider_payout: string | number
  currency: string
  created_at: string | Date
}

export interface DeliveryPoolItem {
  readonly productTitle: string
  readonly quantity: number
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

function boundedArea(value: string): string | null {
  const area = value.replace(/\s+/g, " ").trim()
  if (area.length === 0) return null
  return area.length > 160 ? area.slice(0, 160).trimEnd() : area
}

/**
 * Builds a bounded provider-safe item summary from immutable order lines.
 * Titles are already public catalogue snapshots; no description/contact data.
 */
export function buildDeliveryItemSummary(items: readonly DeliveryPoolItem[]): string | null {
  if (items.length === 0) return null
  const parts = items.map((item) => `${item.quantity}x ${item.productTitle.trim()}`)
  const joined = parts.join(", ").replace(/\s+/g, " ").trim()
  if (joined.length === 0) return null
  return boundItemSummary(joined)
}

/** Bounds the SQL-built item summary to the shared pool item contract. */
export function boundDeliveryItemSummary(summary: string): string | null {
  const joined = summary.replace(/\s+/g, " ").trim()
  if (joined.length === 0) return null
  return boundItemSummary(joined)
}

function boundItemSummary(joined: string): string {
  if (joined.length <= 200) return joined
  return `${joined.slice(0, 197).trimEnd()}...`
}

export async function listDeliveryRequestPoolCandidates(
  transaction: TransactionContext,
  input: DeliveryPoolReadInput,
): Promise<readonly SharedRequestPoolItem[]> {
  const rows = await transaction.query<DeliveryOrderPoolRow>(
    `select id, pickup_area, dropoff_area, item_summary, weight_kg, distance_km,
            quoted_delivery_fee, quoted_rider_payout, currency, created_at
       from market.delivery_request_pool_page($1::uuid, $2::timestamptz, $3::uuid, $4::int)`,
    [input.viewerAccountId, input.after?.createdAt ?? null, input.after?.id ?? null, input.limit],
  )

  const projections: SharedRequestPoolItem[] = []
  for (const row of rows.rows) {
    const pickupArea = boundedArea(row.pickup_area)
    const dropoffArea = boundedArea(row.dropoff_area)
    const itemSummary = row.item_summary ? boundDeliveryItemSummary(row.item_summary) : null
    if (!pickupArea || !dropoffArea || !itemSummary) continue
    const parsed = sharedRequestPoolItemSchema.safeParse({
      id: row.id,
      kind: "delivery",
      pickupArea,
      dropoffArea,
      itemSummary,
      weightKg: measureText(row.weight_kg),
      distanceKm: measureText(row.distance_km),
      quotedDeliveryFee: moneyText(row.quoted_delivery_fee),
      quotedRiderPayout: moneyText(row.quoted_rider_payout),
      currency: row.currency,
      expiresAt: null,
      createdAt: toIso(row.created_at),
    })
    if (parsed.success) projections.push(parsed.data)
  }
  return projections
}
