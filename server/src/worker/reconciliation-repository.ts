import type { Pool } from "pg"

import type { TransactionContext } from "../db/transaction"
import type {
  CompleteReconciliationRunInput,
  OpenReconciliationRunInput,
  ReadReconciliationLedgerInput,
  ReconciliationLedgerRow,
  ReconciliationRunRow,
  ReconciliationStore,
  RecordReconciliationItemInput,
} from "../modules/finance/reconciliation.service"

/**
 * SQL adapter for the reconciliation runner (EP-02-055).
 *
 * The API and worker roles hold no table grant on `finance.reconciliation_runs`
 * or `finance.reconciliation_items`. Each call goes through a security-definer
 * function that validates its input and writes the evidence row. The read side
 * returns only the columns the comparison needs.
 */
interface RunFunctionRow {
  id: string
  status: string
  provider_total: string
  ledger_total: string
  difference: string
  completed_at: string | Date | null
}

interface LedgerFunctionRow {
  direction: string
  provider_reference: string
  journal_entry_id: string | null
  status: string
  amount: string
  currency: string
  recorded_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

export interface ActivePaymentProvider {
  readonly provider: string
  readonly mode: "test" | "live"
}

export class ReconciliationRepository implements ReconciliationStore {
  constructor(private readonly pool: Pool) {}

  async activeProvider(): Promise<ActivePaymentProvider> {
    const result = await this.pool.query<{
      active_provider: string
      active_mode: string
    }>("select active_provider, active_mode from platform.active_payment_provider()")
    const row = result.rows[0]
    return {
      provider: row?.active_provider === "vfd" ? "vfd" : "paystack",
      mode: row?.active_mode === "live" ? "live" : "test",
    }
  }

  async openRun(
    transaction: TransactionContext,
    input: OpenReconciliationRunInput,
  ): Promise<ReconciliationRunRow> {
    const result = await transaction.query<RunFunctionRow>(
      `select id, status, provider_total::text as provider_total,
              ledger_total::text as ledger_total, difference::text as difference,
              completed_at
         from finance.open_reconciliation_run($1, $2, $3, $4, $5)`,
      [input.provider, input.periodStart, input.periodEnd, input.currency, input.ownerUserId],
    )
    const row = result.rows[0]
    if (!row) {
      throw new Error("The reconciliation run could not be opened.")
    }
    return {
      id: row.id,
      status: row.status as ReconciliationRunRow["status"],
      providerTotal: row.provider_total,
      ledgerTotal: row.ledger_total,
      difference: row.difference,
      completedAt: row.completed_at === null ? null : toIso(row.completed_at),
    }
  }

  async ledgerRows(
    transaction: TransactionContext,
    input: ReadReconciliationLedgerInput,
  ): Promise<readonly ReconciliationLedgerRow[]> {
    const result = await transaction.query<LedgerFunctionRow>(
      `select direction, provider_reference, journal_entry_id, status,
              amount::text as amount, currency, recorded_at
         from finance.reconciliation_ledger_rows($1, $2, $3, $4)`,
      [input.provider, input.periodStart, input.periodEnd, input.currency],
    )
    return result.rows.map((row) => ({
      providerReference: row.provider_reference,
      journalEntryId: row.journal_entry_id,
      direction: row.direction as ReconciliationLedgerRow["direction"],
      status: row.status as ReconciliationLedgerRow["status"],
      amount: row.amount,
      currency: row.currency,
      recordedAt: toIso(row.recorded_at),
    }))
  }

  async recordItem(
    transaction: TransactionContext,
    input: RecordReconciliationItemInput,
  ): Promise<string> {
    const result = await transaction.query<{ id: string }>(
      `select finance.record_reconciliation_item(
                $1, $2, $3, $4, $5::numeric, $6::numeric, $7
              ) as id`,
      [
        input.runId,
        input.providerReference,
        input.journalEntryId,
        input.itemType,
        input.providerAmount,
        input.ledgerAmount,
        input.resolution,
      ],
    )
    const id = result.rows[0]?.id
    if (!id) {
      throw new Error("The reconciliation item could not be recorded.")
    }
    return id
  }

  async completeRun(
    transaction: TransactionContext,
    input: CompleteReconciliationRunInput,
  ): Promise<boolean> {
    const result = await transaction.query<{ completed: boolean }>(
      `select finance.complete_reconciliation_run(
                $1, $2::numeric, $3::numeric, $4, $5
              ) as completed`,
      [input.runId, input.providerTotal, input.ledgerTotal, input.status, input.notes],
    )
    return result.rows[0]?.completed === true
  }
}
