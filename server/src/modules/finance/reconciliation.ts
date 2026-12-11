import { minorUnitsToMoney, moneyToMinorUnits } from "@hivorr/shared"

/**
 * Provider-versus-ledger reconciliation domain (EP-02-055).
 *
 * The comparison is pure: it receives the provider's settled/status records and
 * the ledger rows for one currency and period, and returns the totals and every
 * difference. It owns no database, HTTP or provider import, so the seeded
 * mismatch cases run without a network or a vendor envelope.
 *
 * Money is compared in integer minor units (1/10,000), never as a float. A
 * provider reference is counted once for totals: a duplicate is a difference,
 * not a second settlement.
 *
 * The run is clean only when there is no item and the totals are equal. A
 * status disagreement (for example the provider settled while the ledger still
 * holds a payout as processing) is a difference even when the amounts match.
 */
export const RECONCILIATION_ITEM_TYPES = [
  "missing_in_ledger",
  "missing_at_provider",
  "amount_mismatch",
  "duplicate",
  "other",
] as const

export type ReconciliationItemType = (typeof RECONCILIATION_ITEM_TYPES)[number]

export const RECONCILIATION_RUN_STATUSES = ["running", "matched", "mismatch", "resolved"] as const

/** Lifecycle of a run. A completed run is never recomputed. */
export type ReconciliationRunStatus = (typeof RECONCILIATION_RUN_STATUSES)[number]

export type ReconciliationDirection = "deposit" | "payout"

/** Provider-side state used by the comparison. */
export type SettlementStatus = "settled" | "pending" | "failed" | "reversed"

/** Ledger-side state used by the comparison. */
export type LedgerSettlementStatus = "posted" | "processing" | "failed" | "reversed"

export interface ProviderSettlementRecord {
  readonly providerReference: string
  readonly direction: ReconciliationDirection
  readonly status: SettlementStatus
  readonly amount: string
  readonly currency: string
  readonly occurredAt: string
}

export interface LedgerSettlementRecord {
  readonly providerReference: string
  readonly journalEntryId: string | null
  readonly direction: ReconciliationDirection
  readonly status: LedgerSettlementStatus
  readonly amount: string
  readonly currency: string
  readonly recordedAt: string
}

export interface ReconciliationItem {
  readonly itemType: ReconciliationItemType
  readonly providerReference: string | null
  readonly journalEntryId: string | null
  readonly providerAmount: string | null
  readonly ledgerAmount: string | null
  /** providerAmount − ledgerAmount; `0.0000` when one side is absent. */
  readonly difference: string
  readonly resolution: string | null
}

export interface ReconciliationComparison {
  readonly providerTotal: string
  readonly ledgerTotal: string
  /** providerTotal − ledgerTotal; negative when the ledger exceeds the provider. */
  readonly difference: string
  readonly matched: boolean
  readonly items: readonly ReconciliationItem[]
}

export interface ReconciliationComparisonInput {
  readonly currency: string
  readonly providerRecords: readonly ProviderSettlementRecord[]
  readonly ledgerRecords: readonly LedgerSettlementRecord[]
}

interface ParsedAmount {
  readonly minor: bigint | null
  readonly text: string | null
}

function parseAmount(amount: string): ParsedAmount {
  const minor = moneyToMinorUnits(amount)
  return { minor, text: minor === null ? null : minorUnitsToMoney(minor) }
}

function differenceOf(provider: bigint, ledger: bigint): string {
  return minorUnitsToMoney(provider - ledger)
}

function item(
  itemType: ReconciliationItemType,
  providerReference: string | null,
  journalEntryId: string | null,
  providerMinor: bigint,
  ledgerMinor: bigint,
  resolution: string | null,
): ReconciliationItem {
  return {
    itemType,
    providerReference,
    journalEntryId,
    providerAmount: providerMinor === 0n ? null : minorUnitsToMoney(providerMinor),
    ledgerAmount: ledgerMinor === 0n ? null : minorUnitsToMoney(ledgerMinor),
    difference: differenceOf(providerMinor, ledgerMinor),
    resolution,
  }
}

/**
 * True when the two states describe the same point in the money movement.
 * A settled provider record belongs with a posted ledger entry; a pending
 * movement belongs with a processing ledger row. Anything else is a finding.
 */
function statesAgree(provider: SettlementStatus, ledger: LedgerSettlementStatus): boolean {
  if (provider === "settled") return ledger === "posted"
  if (provider === "pending") return ledger === "processing"
  if (provider === "failed") return ledger === "failed"
  return ledger === "reversed"
}

function directionMismatch(
  provider: ProviderSettlementRecord,
  ledger: LedgerSettlementRecord,
): boolean {
  return provider.direction !== ledger.direction
}

function itemSort(left: ReconciliationItem, right: ReconciliationItem): number {
  const provider = (left.providerReference ?? "").localeCompare(right.providerReference ?? "")
  if (provider !== 0) return provider
  const entry = (left.journalEntryId ?? "").localeCompare(right.journalEntryId ?? "")
  if (entry !== 0) return entry
  return left.itemType.localeCompare(right.itemType)
}

interface GroupedProvider {
  readonly records: readonly ProviderSettlementRecord[]
  readonly first: ProviderSettlementRecord
}

/**
 * A provider can repeat a reference. The first record is the movement; the
 * rest are the duplicate. Totals count the movement once.
 */
function groupProviderRecords(
  records: readonly ProviderSettlementRecord[],
  items: ReconciliationItem[],
): Map<string, GroupedProvider> {
  const grouped = new Map<string, ProviderSettlementRecord[]>()
  for (const record of records) {
    const list = grouped.get(record.providerReference)
    if (list) list.push(record)
    else grouped.set(record.providerReference, [record])
  }

  const result = new Map<string, GroupedProvider>()
  for (const [reference, list] of grouped) {
    const first = list[0]!
    if (list.length > 1) {
      let total = 0n
      let firstMinor = 0n
      for (const [index, record] of list.entries()) {
        const parsed = parseAmount(record.amount)
        if (parsed.minor === null) continue
        total += parsed.minor
        if (index === 0) firstMinor = parsed.minor
      }
      items.push(
        item(
          "duplicate",
          reference,
          null,
          total,
          firstMinor,
          `provider_returned_${list.length}_records`,
        ),
      )
    }
    result.set(reference, { records: list, first })
  }
  return result
}

function groupLedgerRecords(
  records: readonly LedgerSettlementRecord[],
  items: ReconciliationItem[],
): Map<string, LedgerSettlementRecord> {
  const grouped = new Map<string, LedgerSettlementRecord[]>()
  for (const record of records) {
    const list = grouped.get(record.providerReference)
    if (list) list.push(record)
    else grouped.set(record.providerReference, [record])
  }

  const result = new Map<string, LedgerSettlementRecord>()
  for (const [reference, list] of grouped) {
    const first = list[0]!
    if (list.length > 1) {
      let total = 0n
      for (const record of list) {
        const parsed = parseAmount(record.amount)
        if (parsed.minor !== null) total += parsed.minor
      }
      items.push(
        item("duplicate", reference, first.journalEntryId, 0n, total, "ledger_has_two_rows"),
      )
    }
    result.set(reference, first)
  }
  return result
}

/**
 * Compares one currency/period. The result is deterministic: the same input
 * always produces the same item order, so a report diff is reviewable.
 */
export function compareReconciliation(
  input: ReconciliationComparisonInput,
): ReconciliationComparison {
  const items: ReconciliationItem[] = []
  const provider = groupProviderRecords(input.providerRecords, items)
  const ledger = groupLedgerRecords(input.ledgerRecords, items)

  let providerTotal = 0n
  let ledgerTotal = 0n

  for (const [reference, group] of provider) {
    const record = group.first
    const parsed = parseAmount(record.amount)

    if (record.currency !== input.currency) {
      items.push(
        item("other", reference, null, parsed.minor ?? 0n, 0n, "provider_currency_mismatch"),
      )
      continue
    }
    if (parsed.minor === null) {
      items.push(item("other", reference, null, 0n, 0n, "provider_amount_invalid"))
      continue
    }
    if (record.status === "settled") providerTotal += parsed.minor

    const match = ledger.get(reference)
    if (!match) {
      items.push(item("missing_in_ledger", reference, null, parsed.minor, 0n, null))
      continue
    }

    const ledgerParsed = parseAmount(match.amount)
    if (match.currency !== input.currency) {
      items.push(
        item(
          "other",
          reference,
          match.journalEntryId,
          parsed.minor,
          ledgerParsed.minor ?? 0n,
          "ledger_currency_mismatch",
        ),
      )
      continue
    }
    if (ledgerParsed.minor === null) {
      items.push(
        item("other", reference, match.journalEntryId, parsed.minor, 0n, "ledger_amount_invalid"),
      )
      continue
    }

    if (parsed.minor !== ledgerParsed.minor) {
      items.push(
        item(
          "amount_mismatch",
          reference,
          match.journalEntryId,
          parsed.minor,
          ledgerParsed.minor,
          null,
        ),
      )
      continue
    }

    if (directionMismatch(record, match)) {
      items.push(
        item(
          "other",
          reference,
          match.journalEntryId,
          parsed.minor,
          ledgerParsed.minor,
          "direction_mismatch",
        ),
      )
      continue
    }

    if (!statesAgree(record.status, match.status)) {
      items.push(
        item(
          "other",
          reference,
          match.journalEntryId,
          parsed.minor,
          ledgerParsed.minor,
          `status_mismatch:${record.status}:${match.status}`,
        ),
      )
    }
  }

  for (const [reference, record] of ledger) {
    if (provider.has(reference)) continue
    const parsed = parseAmount(record.amount)
    if (record.currency !== input.currency) {
      items.push(
        item(
          "other",
          reference,
          record.journalEntryId,
          0n,
          parsed.minor ?? 0n,
          "ledger_currency_mismatch",
        ),
      )
      continue
    }
    if (parsed.minor === null) {
      items.push(item("other", reference, record.journalEntryId, 0n, 0n, "ledger_amount_invalid"))
      continue
    }
    items.push(
      item("missing_at_provider", reference, record.journalEntryId, 0n, parsed.minor, null),
    )
  }

  // The ledger total is every posted row in the period, including a row whose
  // reference the provider also returned (that case was compared above).
  for (const [, record] of ledger) {
    const parsed = parseAmount(record.amount)
    if (parsed.minor === null || record.status !== "posted") continue
    if (record.currency !== input.currency) continue
    ledgerTotal += parsed.minor
  }

  items.sort(itemSort)

  const difference = providerTotal - ledgerTotal
  return {
    providerTotal: minorUnitsToMoney(providerTotal),
    ledgerTotal: minorUnitsToMoney(ledgerTotal),
    difference: differenceOf(providerTotal, ledgerTotal),
    matched: items.length === 0 && difference === 0n,
    items,
  }
}
