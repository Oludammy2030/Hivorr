import type { PoolClient } from "pg"

import { ApiError } from "../../common/errors"

/**
 * Financial trace read model (EP-02-056).
 *
 * One correlation id is written on the audit events and on the journal entry
 * produced in the same transaction, so it is the join key between an action and
 * its effect. `finance.trace_correlation` returns one JSON array per link —
 * audit events, entries, postings, provider references and reconciliation
 * differences — and the view below orders and types them.
 *
 * An empty section is a real answer: a correlation id that touched no ledger
 * entry has audit events and nothing else. A reconciliation difference with no
 * journal entry cannot appear here, because nothing links it to a correlation;
 * those are the missing-in-ledger differences, read from the run report.
 */
export interface FinancialTraceAuditView {
  readonly id: string
  readonly occurredAt: string
  readonly actorType: string
  readonly actorId: string | null
  readonly action: string
  readonly targetType: string | null
  readonly targetId: string | null
  readonly beforeSummary: Record<string, unknown> | null
  readonly afterSummary: Record<string, unknown> | null
  readonly reason: string | null
  readonly capability: string | null
}

export interface FinancialTraceEntryView {
  readonly id: string
  readonly kind: string
  readonly reference: string
  readonly currency: string
  readonly activityId: string | null
  readonly createdBy: string | null
  readonly reversesEntryId: string | null
  readonly createdAt: string
}

export interface FinancialTracePostingView {
  readonly id: string
  readonly entryId: string
  readonly ledgerAccountId: string
  readonly direction: string
  readonly amount: string
  readonly currency: string
  readonly createdAt: string
}

export interface FinancialTraceProviderReferenceView {
  readonly id: string
  readonly provider: string
  readonly providerReference: string
  readonly direction: string
  readonly status: string
  readonly amount: string
  readonly currency: string
  readonly journalEntryId: string | null
  readonly createdAt: string
}

export interface FinancialTraceReconciliationItemView {
  readonly id: string
  readonly runId: string
  readonly providerReference: string | null
  readonly journalEntryId: string | null
  readonly itemType: string
  readonly providerAmount: string | null
  readonly ledgerAmount: string | null
  readonly difference: string
  readonly resolution: string | null
  readonly resolvedAt: string | null
  readonly createdAt: string
}

export interface FinancialTraceView {
  readonly correlationId: string
  readonly audit: readonly FinancialTraceAuditView[]
  readonly entries: readonly FinancialTraceEntryView[]
  readonly postings: readonly FinancialTracePostingView[]
  readonly providerReferences: readonly FinancialTraceProviderReferenceView[]
  readonly reconciliationItems: readonly FinancialTraceReconciliationItemView[]
}

export const MINIMUM_TRACE_CORRELATION_LENGTH = 8
export const MAXIMUM_TRACE_CORRELATION_LENGTH = 200

export interface TraceAuditRow {
  id: string
  occurred_at: string
  actor_type: string
  actor_id: string | null
  action: string
  target_type: string | null
  target_id: string | null
  before_summary: Record<string, unknown> | null
  after_summary: Record<string, unknown> | null
  reason: string | null
  capability: string | null
}

export interface TraceEntryRow {
  id: string
  kind: string
  reference: string
  currency: string
  activity_id: string | null
  created_by: string | null
  reverses_entry_id: string | null
  created_at: string
}

export interface TracePostingRow {
  id: string
  entry_id: string
  ledger_account_id: string
  direction: string
  amount: string
  currency: string
  created_at: string
}

export interface TraceProviderReferenceRow {
  id: string
  provider: string
  provider_reference: string
  direction: string
  status: string
  amount: string
  currency: string
  journal_entry_id: string | null
  created_at: string
}

export interface TraceReconciliationItemRow {
  id: string
  run_id: string
  provider_reference: string | null
  journal_entry_id: string | null
  item_type: string
  provider_amount: string | null
  ledger_amount: string | null
  difference: string
  resolution: string | null
  resolved_at: string | null
  created_at: string
}

export interface TraceSectionRows {
  readonly audit?: readonly TraceAuditRow[]
  readonly entry?: readonly TraceEntryRow[]
  readonly posting?: readonly TracePostingRow[]
  readonly provider_reference?: readonly TraceProviderReferenceRow[]
  readonly reconciliation_item?: readonly TraceReconciliationItemRow[]
}

interface SectionRow {
  section: string
  payload: unknown
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function isoOrNull(value: string | Date | null): string | null {
  return value === null ? null : iso(value)
}

/**
 * Maps the five section rows to the view. Exported so the mapping is tested
 * without a database: the ordering and the empty-section behaviour are the
 * parts most likely to break silently.
 */
export function buildFinancialTrace(
  correlationId: string,
  rows: TraceSectionRows,
): FinancialTraceView {
  return {
    correlationId,
    audit: (rows.audit ?? []).map((row) => ({
      id: row.id,
      occurredAt: iso(row.occurred_at),
      actorType: row.actor_type,
      actorId: row.actor_id,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      beforeSummary: row.before_summary,
      afterSummary: row.after_summary,
      reason: row.reason,
      capability: row.capability,
    })),
    entries: (rows.entry ?? []).map((row) => ({
      id: row.id,
      kind: row.kind,
      reference: row.reference,
      currency: row.currency,
      activityId: row.activity_id,
      createdBy: row.created_by,
      reversesEntryId: row.reverses_entry_id,
      createdAt: iso(row.created_at),
    })),
    postings: (rows.posting ?? []).map((row) => ({
      id: row.id,
      entryId: row.entry_id,
      ledgerAccountId: row.ledger_account_id,
      direction: row.direction,
      amount: row.amount,
      currency: row.currency,
      createdAt: iso(row.created_at),
    })),
    providerReferences: (rows.provider_reference ?? []).map((row) => ({
      id: row.id,
      provider: row.provider,
      providerReference: row.provider_reference,
      direction: row.direction,
      status: row.status,
      amount: row.amount,
      currency: row.currency,
      journalEntryId: row.journal_entry_id,
      createdAt: iso(row.created_at),
    })),
    reconciliationItems: (rows.reconciliation_item ?? []).map((row) => ({
      id: row.id,
      runId: row.run_id,
      providerReference: row.provider_reference,
      journalEntryId: row.journal_entry_id,
      itemType: row.item_type,
      providerAmount: row.provider_amount,
      ledgerAmount: row.ledger_amount,
      difference: row.difference,
      resolution: row.resolution,
      resolvedAt: isoOrNull(row.resolved_at),
      createdAt: iso(row.created_at),
    })),
  }
}

/** Reads the whole trace for one correlation id. Requires `admin.report.read`. */
export async function readFinancialTrace(
  client: PoolClient,
  actorUserId: string,
  correlationId: string,
): Promise<FinancialTraceView> {
  const trimmed = correlationId.trim()
  if (
    trimmed.length < MINIMUM_TRACE_CORRELATION_LENGTH ||
    trimmed.length > MAXIMUM_TRACE_CORRELATION_LENGTH
  ) {
    throw new ApiError("VALIDATION_FAILED", "The correlation id is not valid.", 400)
  }

  const result = await client.query<SectionRow>(
    "select section, payload from finance.trace_correlation($1, $2)",
    [actorUserId, trimmed],
  )

  const sections: {
    audit?: readonly TraceAuditRow[]
    entry?: readonly TraceEntryRow[]
    posting?: readonly TracePostingRow[]
    provider_reference?: readonly TraceProviderReferenceRow[]
    reconciliation_item?: readonly TraceReconciliationItemRow[]
  } = {}

  for (const row of result.rows) {
    const payload = row.payload
    if (!Array.isArray(payload)) continue
    switch (row.section) {
      case "audit":
        sections.audit = payload as readonly TraceAuditRow[]
        break
      case "entry":
        sections.entry = payload as readonly TraceEntryRow[]
        break
      case "posting":
        sections.posting = payload as readonly TracePostingRow[]
        break
      case "provider_reference":
        sections.provider_reference = payload as readonly TraceProviderReferenceRow[]
        break
      case "reconciliation_item":
        sections.reconciliation_item = payload as readonly TraceReconciliationItemRow[]
        break
      default:
        break
    }
  }

  return buildFinancialTrace(trimmed, sections)
}
