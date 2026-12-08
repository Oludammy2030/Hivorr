import { ApiError } from "../../common/errors"
import type { TransactionContext, TransactionOptions } from "../../db/transaction"
import type { SettlementSource } from "../../integrations/payments/settlement"
import { appendAudit } from "../platform"
import {
  compareReconciliation,
  type LedgerSettlementRecord,
  type ProviderSettlementRecord,
  type ReconciliationComparison,
  type ReconciliationRunStatus,
} from "./reconciliation"

/**
 * Scheduled provider-versus-ledger reconciliation (EP-02-055).
 *
 * One run is identified by `(provider, period_start, period_end, currency)`.
 * Opening an existing window returns the stored run; a completed run is not
 * recomputed, so a repeated schedule is a no-op rather than a second report.
 *
 * The provider is read outside the database transaction because it is a network
 * call. The ledger read, the difference rows, the run completion and the audit
 * record then share one transaction, so a crash cannot leave a completed run
 * with half its differences. A provider failure leaves the run `running`; the
 * next schedule retries it.
 *
 * A clean run has no difference row and equal totals. A mismatch is an
 * incident: it is stored for review, logged as an alert, and audited with the
 * named owner (or `system` when no owner is configured).
 */
export const SYSTEM_ACTOR_ID = "00000000-0000-0000-0000-000000000000"

/** The subset of the worker logger reconciliation needs. */
export interface ReconciliationLogger {
  info(entry: Record<string, unknown>): void
  warn(entry: Record<string, unknown>): void
}

export interface ReconciliationDatabase {
  withTransaction<T>(
    options: TransactionOptions,
    work: (transaction: TransactionContext) => Promise<T>,
  ): Promise<T>
}

export interface ReconciliationRunRow {
  readonly id: string
  readonly status: ReconciliationRunStatus
  readonly providerTotal: string
  readonly ledgerTotal: string
  readonly difference: string
  readonly completedAt: string | null
}

export interface OpenReconciliationRunInput {
  readonly provider: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly currency: string
  readonly ownerUserId: string | null
}

export interface ReadReconciliationLedgerInput {
  readonly provider: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly currency: string
}

export interface ReconciliationLedgerRow {
  readonly providerReference: string
  readonly journalEntryId: string | null
  readonly direction: "deposit" | "payout"
  readonly status: "posted" | "processing" | "failed" | "reversed"
  readonly amount: string
  readonly currency: string
  readonly recordedAt: string
}

export interface RecordReconciliationItemInput {
  readonly runId: string
  readonly itemType: string
  readonly providerReference: string | null
  readonly journalEntryId: string | null
  readonly providerAmount: string | null
  readonly ledgerAmount: string | null
  readonly resolution: string | null
}

export interface CompleteReconciliationRunInput {
  readonly runId: string
  readonly providerTotal: string
  readonly ledgerTotal: string
  readonly status: "matched" | "mismatch"
  readonly notes: string | null
}

export interface ReconciliationStore {
  openRun(
    transaction: TransactionContext,
    input: OpenReconciliationRunInput,
  ): Promise<ReconciliationRunRow>
  ledgerRows(
    transaction: TransactionContext,
    input: ReadReconciliationLedgerInput,
  ): Promise<readonly ReconciliationLedgerRow[]>
  recordItem(transaction: TransactionContext, input: RecordReconciliationItemInput): Promise<string>
  completeRun(
    transaction: TransactionContext,
    input: CompleteReconciliationRunInput,
  ): Promise<boolean>
}

export interface RunReconciliationInput {
  readonly provider: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly currency: string
  readonly ownerUserId?: string | null
  readonly context: {
    readonly audience: string
    readonly environment: string
    readonly correlationId?: string
  }
}

export interface ReconciliationReport {
  readonly runId: string
  readonly provider: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly currency: string
  readonly status: "matched" | "mismatch"
  readonly providerTotal: string
  readonly ledgerTotal: string
  readonly difference: string
  readonly itemCount: number
  /** True when the window was already completed and no provider call was made. */
  readonly replayed: boolean
}

const PROVIDER_PATTERN = /^[a-z][a-z0-9_-]{1,39}$/
const CURRENCY_PATTERN = /^[A-Z]{3}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function mapStoreError(error: unknown): never {
  if (error instanceof ApiError) throw error
  switch (errorCode(error)) {
    case "42501":
      throw new ApiError("FORBIDDEN", "You do not have permission to reconcile finance.", 403)
    case "22023":
      throw new ApiError("VALIDATION_FAILED", "The reconciliation request is not valid.", 400)
    case "P0002":
      throw new ApiError("NOT_FOUND", "That reconciliation run does not exist.", 404)
    case "23514":
      throw new ApiError(
        "CONFLICT",
        "That reconciliation run is not in a state that can change.",
        409,
      )
    default:
      throw error instanceof Error ? error : new Error("The reconciliation run failed.")
  }
}

function validate(input: RunReconciliationInput): {
  readonly periodStart: string
  readonly periodEnd: string
  readonly ownerUserId: string | null
} {
  const provider = input.provider.trim()
  if (!PROVIDER_PATTERN.test(provider)) {
    throw new ApiError("VALIDATION_FAILED", "The reconciliation provider is not valid.", 400)
  }
  const currency = input.currency.trim()
  if (!CURRENCY_PATTERN.test(currency)) {
    throw new ApiError("VALIDATION_FAILED", "The reconciliation currency is not valid.", 400)
  }
  const periodStart = Date.parse(input.periodStart)
  const periodEnd = Date.parse(input.periodEnd)
  if (Number.isNaN(periodStart) || Number.isNaN(periodEnd) || periodEnd <= periodStart) {
    throw new ApiError("VALIDATION_FAILED", "The reconciliation period is not valid.", 400)
  }
  const ownerUserId = input.ownerUserId?.trim() || null
  if (ownerUserId !== null && !UUID_PATTERN.test(ownerUserId)) {
    throw new ApiError(
      "VALIDATION_FAILED",
      "The reconciliation owner is not a user identifier.",
      400,
    )
  }
  return {
    periodStart: new Date(periodStart).toISOString(),
    periodEnd: new Date(periodEnd).toISOString(),
    ownerUserId,
  }
}

function toSettlementRecords(rows: readonly ReconciliationLedgerRow[]): LedgerSettlementRecord[] {
  return rows.map((row) => ({
    providerReference: row.providerReference,
    journalEntryId: row.journalEntryId,
    direction: row.direction,
    status: row.status,
    amount: row.amount,
    currency: row.currency,
    recordedAt: toIso(row.recordedAt),
  }))
}

export class ReconciliationService {
  constructor(
    private readonly database: ReconciliationDatabase,
    private readonly store: ReconciliationStore,
    private readonly settlements: SettlementSource,
    private readonly logger: ReconciliationLogger,
  ) {}

  async run(input: RunReconciliationInput): Promise<ReconciliationReport> {
    const period = validate(input)
    const provider = input.provider.trim()
    const currency = input.currency.trim()

    let opened: ReconciliationRunRow
    try {
      opened = await this.database.withTransaction({}, (transaction) =>
        this.store.openRun(transaction, {
          provider,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          currency,
          ownerUserId: period.ownerUserId,
        }),
      )
    } catch (error) {
      mapStoreError(error)
    }

    if (opened.status !== "running" || opened.completedAt !== null) {
      return {
        runId: opened.id,
        provider,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        currency,
        status: opened.status === "matched" ? "matched" : "mismatch",
        providerTotal: opened.providerTotal,
        ledgerTotal: opened.ledgerTotal,
        difference: opened.difference,
        itemCount: 0,
        replayed: true,
      }
    }

    const providerRecords: readonly ProviderSettlementRecord[] =
      await this.settlements.listSettlements({
        from: period.periodStart,
        to: period.periodEnd,
        currency,
      })

    try {
      return await this.database.withTransaction({}, async (transaction) => {
        const ledgerRows = await this.store.ledgerRows(transaction, {
          provider,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          currency,
        })

        const comparison: ReconciliationComparison = compareReconciliation({
          currency,
          providerRecords,
          ledgerRecords: toSettlementRecords(ledgerRows),
        })

        for (const item of comparison.items) {
          await this.store.recordItem(transaction, {
            runId: opened.id,
            itemType: item.itemType,
            providerReference: item.providerReference,
            journalEntryId: item.journalEntryId,
            providerAmount: item.providerAmount,
            ledgerAmount: item.ledgerAmount,
            resolution: item.resolution,
          })
        }

        const status = comparison.matched ? "matched" : "mismatch"
        const completed = await this.store.completeRun(transaction, {
          runId: opened.id,
          providerTotal: comparison.providerTotal,
          ledgerTotal: comparison.ledgerTotal,
          status,
          notes: comparison.matched
            ? null
            : period.ownerUserId === null
              ? "Mismatch recorded without an owner; assign a finance control owner."
              : null,
        })
        if (!completed) {
          throw new ApiError(
            "CONFLICT",
            "The reconciliation run was completed by another worker.",
            409,
          )
        }

        await appendAudit(transaction.client, {
          actorType: period.ownerUserId === null ? "system" : "admin",
          actorId: period.ownerUserId ?? SYSTEM_ACTOR_ID,
          actorAudience: input.context.audience,
          environment: input.context.environment,
          action:
            status === "mismatch"
              ? "finance.reconciliation_mismatch"
              : "finance.reconciliation_completed",
          targetType: "reconciliation_run",
          targetId: opened.id,
          beforeSummary: { status: opened.status, completedAt: opened.completedAt },
          afterSummary: {
            provider,
            periodStart: period.periodStart,
            periodEnd: period.periodEnd,
            currency,
            providerTotal: comparison.providerTotal,
            ledgerTotal: comparison.ledgerTotal,
            difference: comparison.difference,
            itemCount: comparison.items.length,
            ownerUserId: period.ownerUserId,
          },
          correlationId: input.context.correlationId,
        })

        const report: ReconciliationReport = {
          runId: opened.id,
          provider,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          currency,
          status,
          providerTotal: comparison.providerTotal,
          ledgerTotal: comparison.ledgerTotal,
          difference: comparison.difference,
          itemCount: comparison.items.length,
          replayed: false,
        }

        if (status === "mismatch") {
          this.logger.warn({
            message: "finance.reconciliation_mismatch",
            runId: report.runId,
            provider: report.provider,
            periodStart: report.periodStart,
            periodEnd: report.periodEnd,
            currency: report.currency,
            providerTotal: report.providerTotal,
            ledgerTotal: report.ledgerTotal,
            difference: report.difference,
            itemCount: report.itemCount,
            ownerUserId: period.ownerUserId,
          })
        } else {
          this.logger.info({
            message: "finance.reconciliation_completed",
            runId: report.runId,
            provider: report.provider,
            currency: report.currency,
            itemCount: 0,
          })
        }

        return report
      })
    } catch (error) {
      mapStoreError(error)
    }
  }
}
