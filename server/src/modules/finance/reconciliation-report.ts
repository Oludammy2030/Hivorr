import type { PoolClient } from "pg"
import type { SplitSettlement } from "@hivorr/shared"

import { RECONCILIATION_RUN_STATUSES, type ReconciliationRunStatus } from "./reconciliation"
import { toSplitSettlementView, type SplitSettlementSummaryRow } from "./split-release"

/**
 * Reconciliation report read model (EP-02-055).
 *
 * The report is the evidence a run produces: the period, both totals, the
 * generated difference, the status and the named owner, plus every difference
 * row. The two reads below call security-definer functions that require
 * `admin.report.read`, so the capability is checked in the database and at the
 * controller edge. Items are retained forever; a resolution sets `resolvedAt`
 * and never deletes the row.
 */
export { RECONCILIATION_RUN_STATUSES }
export type { ReconciliationRunStatus }

export interface ReconciliationRunView {
  readonly id: string
  readonly provider: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly currency: string
  readonly providerTotal: string
  readonly ledgerTotal: string
  /** providerTotal − ledgerTotal; negative when the ledger exceeds the provider. */
  readonly difference: string
  readonly status: ReconciliationRunStatus
  readonly ownerUserId: string | null
  readonly ownerDisplayName: string | null
  readonly notes: string | null
  readonly createdAt: string
  readonly completedAt: string | null
  readonly itemCount: number
}

export interface ReconciliationItemView {
  readonly id: string
  readonly providerReference: string | null
  readonly journalEntryId: string | null
  readonly itemType: string
  readonly providerAmount: string | null
  readonly ledgerAmount: string | null
  readonly difference: string
  readonly resolution: string | null
  readonly createdAt: string
  readonly resolvedAt: string | null
}

export interface ReconciliationRunQuery {
  readonly limit?: number
  readonly runId?: string | null
  readonly provider?: string | null
  readonly status?: string | null
  readonly currency?: string | null
  readonly before?: string | null
  readonly beforeId?: string | null
}

export interface ReconciliationRunPage {
  readonly items: readonly ReconciliationRunView[]
  /** `${createdAt}|${id}`, or `null` on the last page. */
  readonly nextCursor: string | null
}

export interface ReconciliationItemPage {
  readonly items: readonly ReconciliationItemView[]
}

interface RunRow {
  id: string
  provider: string
  period_start: string | Date
  period_end: string | Date
  currency: string
  provider_total: string
  ledger_total: string
  difference: string
  status: string
  owner_user_id: string | null
  owner_display_name: string | null
  notes: string | null
  created_at: string | Date
  completed_at: string | Date | null
  item_count: string | number
}

interface ItemRow {
  id: string
  provider_reference: string | null
  journal_entry_id: string | null
  item_type: string
  provider_amount: string | null
  ledger_amount: string | null
  difference: string
  resolution: string | null
  created_at: string | Date
  resolved_at: string | Date | null
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function isoOrNull(value: string | Date | null): string | null {
  return value === null ? null : iso(value)
}

export const RECONCILIATION_RUN_PAGE_SIZE = 50
export const RECONCILIATION_ITEM_PAGE_SIZE = 200

/**
 * One bounded page of runs, newest first. `runId` narrows the page to a single
 * report, which is how the detail endpoint validates the identifier.
 */
export async function listReconciliationRuns(
  client: PoolClient,
  actorUserId: string,
  query: ReconciliationRunQuery = {},
): Promise<ReconciliationRunPage> {
  const bounded = Math.max(
    1,
    Math.min(100, Math.trunc(query.limit ?? RECONCILIATION_RUN_PAGE_SIZE)),
  )

  const result = await client.query<RunRow>(
    `select id, provider, period_start, period_end, currency,
            provider_total::text as provider_total,
            ledger_total::text as ledger_total,
            difference::text as difference,
            status, owner_user_id, owner_display_name, notes,
            created_at, completed_at, item_count
       from finance.list_reconciliation_runs($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      actorUserId,
      query.runId ?? null,
      bounded + 1,
      query.provider ?? null,
      query.status ?? null,
      query.currency ?? null,
      query.before ?? null,
      query.beforeId ?? null,
    ],
  )

  const visible = result.rows.slice(0, bounded)
  const last = visible[visible.length - 1]
  return {
    items: visible.map((row) => ({
      id: row.id,
      provider: row.provider,
      periodStart: iso(row.period_start),
      periodEnd: iso(row.period_end),
      currency: row.currency,
      providerTotal: row.provider_total,
      ledgerTotal: row.ledger_total,
      difference: row.difference,
      status: row.status as ReconciliationRunStatus,
      ownerUserId: row.owner_user_id,
      ownerDisplayName: row.owner_display_name,
      notes: row.notes,
      createdAt: iso(row.created_at),
      completedAt: isoOrNull(row.completed_at),
      itemCount: Number(row.item_count),
    })),
    nextCursor: result.rows.length > bounded && last ? `${iso(last.created_at)}|${last.id}` : null,
  }
}

/** Every difference recorded for one run, oldest first. */
export async function listReconciliationItems(
  client: PoolClient,
  actorUserId: string,
  runId: string,
  limit: number = RECONCILIATION_ITEM_PAGE_SIZE,
): Promise<ReconciliationItemPage> {
  const bounded = Math.max(1, Math.min(200, Math.trunc(limit)))
  const result = await client.query<ItemRow>(
    `select id, provider_reference, journal_entry_id, item_type,
            provider_amount::text as provider_amount,
            ledger_amount::text as ledger_amount,
            difference::text as difference,
            resolution, created_at, resolved_at
       from finance.list_reconciliation_items($1, $2, $3)`,
    [actorUserId, runId, bounded],
  )

  return {
    items: result.rows.map((row) => ({
      id: row.id,
      providerReference: row.provider_reference,
      journalEntryId: row.journal_entry_id,
      itemType: row.item_type,
      providerAmount: row.provider_amount,
      ledgerAmount: row.ledger_amount,
      difference: row.difference,
      resolution: row.resolution,
      createdAt: iso(row.created_at),
      resolvedAt: isoOrNull(row.resolved_at),
    })),
  }
}

export interface SplitSettlementReconciliationQuery {
  readonly activityId?: string | null
  readonly activityRef?: string | null
  readonly limit?: number
}

export interface SplitSettlementReconciliationReport {
  readonly items: readonly SplitSettlement[]
}

/**
 * Control-level split settlement reconciliation report (EP-04-030). The
 * database function requires `admin.report.read` and derives escrow in/held,
 * released/refunded and seller/rider/platform payouts from the linked ledger
 * postings. The participant statement uses the same ledger-derived query.
 */
export async function listSplitSettlementReconciliation(
  client: PoolClient,
  actorUserId: string,
  query: SplitSettlementReconciliationQuery = {},
): Promise<SplitSettlementReconciliationReport> {
  const bounded = Math.max(1, Math.min(100, Math.trunc(query.limit ?? 50)))
  const result = await client.query<SplitSettlementSummaryRow>(
    `select activity_id, activity_ref, settlement_id, escrow_id, state, currency,
            status, item_subtotal, delivery_fee, buyer_payment,
            seller_commission_bps, rider_share_bps, seller_commission,
            platform_delivery_margin, seller_payout, rider_payout, platform_fee,
            release_trigger, funded_at, released_at, funding_entry_id,
            release_entry_id, escrow_in, held, released, refunded
       from finance.list_split_settlement_reconciliation($1, $2, $3::uuid, $4)`,
    [actorUserId, query.activityId ?? null, query.activityRef ?? null, bounded],
  )
  return { items: result.rows.map(toSplitSettlementView) }
}
