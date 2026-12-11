import type { PoolClient } from "pg"
import { describe, expect, it, vi } from "vitest"

import { ApiError } from "../server/src/common/errors"
import type { TransactionContext } from "../server/src/db/transaction"
import {
  ReconciliationService,
  SYSTEM_ACTOR_ID,
  compareReconciliation,
  type CompleteReconciliationRunInput,
  type ReconciliationDatabase,
  type ReconciliationLedgerRow,
  type ReconciliationRunRow,
  type ReconciliationStore,
  type RecordReconciliationItemInput,
} from "../server/src/modules/finance"
import type {
  SettlementQuery,
  SettlementRecord,
  SettlementSource,
} from "../server/src/integrations/payments"

const PROVIDER = "paystack"
const CURRENCY = "NGN"
const PERIOD_START = "2026-12-01T00:00:00.000Z"
const PERIOD_END = "2026-12-02T00:00:00.000Z"
const OWNER = "11111111-1111-4111-8111-111111111111"
const RUN_ID = "22222222-2222-4222-8222-222222222222"
const ENTRY_ID = "33333333-3333-4333-8333-333333333333"

function providerRecord(overrides: Partial<SettlementRecord> = {}): SettlementRecord {
  return {
    providerReference: "DEP_1",
    direction: "deposit",
    status: "settled",
    amount: "100.0000",
    currency: CURRENCY,
    occurredAt: "2026-12-01T09:00:00.000Z",
    ...overrides,
  }
}

function ledgerRecord(overrides: Partial<ReconciliationLedgerRow> = {}): ReconciliationLedgerRow {
  return {
    providerReference: "DEP_1",
    journalEntryId: ENTRY_ID,
    direction: "deposit",
    status: "posted",
    amount: "100.0000",
    currency: CURRENCY,
    recordedAt: "2026-12-01T09:00:01.000Z",
    ...overrides,
  }
}

describe("compareReconciliation", () => {
  it("reports a clean run when the provider and ledger agree", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [providerRecord()],
      ledgerRecords: [ledgerRecord()],
    })

    expect(result.matched).toBe(true)
    expect(result.items).toEqual([])
    expect(result.providerTotal).toBe("100.0000")
    expect(result.ledgerTotal).toBe("100.0000")
    expect(result.difference).toBe("0.0000")
  })

  it("records a seeded amount mismatch with both amounts and the difference", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [providerRecord({ amount: "125.5000" })],
      ledgerRecords: [ledgerRecord({ amount: "100.0000" })],
    })

    expect(result.matched).toBe(false)
    expect(result.providerTotal).toBe("125.5000")
    expect(result.ledgerTotal).toBe("100.0000")
    expect(result.difference).toBe("25.5000")
    expect(result.items).toEqual([
      {
        itemType: "amount_mismatch",
        providerReference: "DEP_1",
        journalEntryId: ENTRY_ID,
        providerAmount: "125.5000",
        ledgerAmount: "100.0000",
        difference: "25.5000",
        resolution: null,
      },
    ])
  })

  it("records a provider settlement the ledger never posted", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [providerRecord()],
      ledgerRecords: [],
    })

    expect(result.matched).toBe(false)
    expect(result.providerTotal).toBe("100.0000")
    expect(result.ledgerTotal).toBe("0.0000")
    expect(result.difference).toBe("100.0000")
    expect(result.items[0]?.itemType).toBe("missing_in_ledger")
    expect(result.items[0]?.ledgerAmount).toBeNull()
  })

  it("records a posted ledger entry the provider never reported", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [],
      ledgerRecords: [ledgerRecord()],
    })

    expect(result.matched).toBe(false)
    expect(result.difference).toBe("-100.0000")
    expect(result.items[0]?.itemType).toBe("missing_at_provider")
    expect(result.items[0]?.providerAmount).toBeNull()
  })

  it("counts a duplicated provider reference once and flags it", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [providerRecord(), providerRecord()],
      ledgerRecords: [ledgerRecord()],
    })

    expect(result.matched).toBe(false)
    expect(result.providerTotal).toBe("100.0000")
    expect(result.ledgerTotal).toBe("100.0000")
    expect(result.difference).toBe("0.0000")
    expect(result.items.map((item) => item.itemType)).toEqual(["duplicate"])
    expect(result.items[0]?.resolution).toBe("provider_returned_2_records")
  })

  it("flags a status disagreement even when the amounts match", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [providerRecord()],
      ledgerRecords: [ledgerRecord({ status: "processing" })],
    })

    expect(result.matched).toBe(false)
    expect(result.providerTotal).toBe("100.0000")
    expect(result.ledgerTotal).toBe("0.0000")
    expect(result.items[0]?.itemType).toBe("other")
    expect(result.items[0]?.resolution).toBe("status_mismatch:settled:processing")
  })

  it("flags a direction disagreement", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [providerRecord()],
      ledgerRecords: [ledgerRecord({ direction: "payout" })],
    })

    expect(result.matched).toBe(false)
    expect(result.items[0]?.resolution).toBe("direction_mismatch")
  })

  it("orders items deterministically so a report diff is reviewable", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [
        providerRecord({ providerReference: "DEP_Z" }),
        providerRecord({ providerReference: "DEP_A" }),
      ],
      ledgerRecords: [],
    })

    expect(result.items.map((item) => item.providerReference)).toEqual(["DEP_A", "DEP_Z"])
  })

  it("flags an unreadable provider amount instead of treating it as zero silently", () => {
    const result = compareReconciliation({
      currency: CURRENCY,
      providerRecords: [providerRecord({ amount: "not-money" })],
      ledgerRecords: [],
    })

    expect(result.matched).toBe(false)
    expect(result.items[0]?.itemType).toBe("other")
    expect(result.items[0]?.resolution).toBe("provider_amount_invalid")
  })
})

interface ServiceHarness {
  readonly service: ReconciliationService
  readonly store: ReconciliationStore & {
    readonly items: RecordReconciliationItemInput[]
    readonly completions: CompleteReconciliationRunInput[]
  }
  readonly settlements: SettlementSource & { readonly calls: SettlementQuery[] }
  readonly logger: { info: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> }
  readonly client: PoolClient
}

function harness(
  options: {
    readonly providerRecords?: readonly SettlementRecord[]
    readonly ledgerRecords?: readonly ReconciliationLedgerRow[]
    readonly opened?: ReconciliationRunRow
    readonly complete?: boolean
    readonly providerFails?: boolean
  } = {},
): ServiceHarness {
  const opened =
    options.opened ??
    ({
      id: RUN_ID,
      status: "running",
      providerTotal: "0.0000",
      ledgerTotal: "0.0000",
      difference: "0.0000",
      completedAt: null,
    } satisfies ReconciliationRunRow)

  const items: RecordReconciliationItemInput[] = []
  const completions: CompleteReconciliationRunInput[] = []
  const store = {
    items,
    completions,
    openRun: vi.fn(async () => opened),
    ledgerRows: vi.fn(async () => options.ledgerRecords ?? []),
    recordItem: vi.fn(async (_transaction, input: RecordReconciliationItemInput) => {
      items.push(input)
      return `item-${items.length}`
    }),
    completeRun: vi.fn(async (_transaction, input: CompleteReconciliationRunInput) => {
      completions.push(input)
      return options.complete ?? true
    }),
  } as unknown as ServiceHarness["store"]

  const calls: SettlementQuery[] = []
  const settlements = {
    provider: PROVIDER,
    calls,
    listSettlements: vi.fn(async (query: SettlementQuery) => {
      calls.push(query)
      if (options.providerFails) throw new Error("provider down")
      return options.providerRecords ?? []
    }),
  } as unknown as ServiceHarness["settlements"]

  const client = {
    query: vi.fn(async () => ({ rows: [], rowCount: 1 })),
  } as unknown as PoolClient
  const database: ReconciliationDatabase = {
    withTransaction: async (_options, work) =>
      work({
        client,
        query: client.query.bind(client),
        setIdentity: async () => undefined,
      } as TransactionContext),
  }
  const logger = { info: vi.fn(), warn: vi.fn() }

  return {
    service: new ReconciliationService(database, store, settlements, logger),
    store,
    settlements,
    logger,
    client,
  }
}

function runInput(overrides: Record<string, unknown> = {}) {
  return {
    provider: PROVIDER,
    periodStart: PERIOD_START,
    periodEnd: PERIOD_END,
    currency: CURRENCY,
    ownerUserId: null,
    context: { audience: "system", environment: "test", correlationId: "corr-1" },
    ...overrides,
  }
}

describe("ReconciliationService", () => {
  it("completes a clean run with no difference row and a completed audit", async () => {
    const test = harness({
      providerRecords: [providerRecord()],
      ledgerRecords: [ledgerRecord()],
    })

    const report = await test.service.run(runInput())

    expect(report.status).toBe("matched")
    expect(report.itemCount).toBe(0)
    expect(report.replayed).toBe(false)
    expect(test.store.items).toHaveLength(0)
    expect(test.store.completions[0]).toMatchObject({
      runId: RUN_ID,
      providerTotal: "100.0000",
      ledgerTotal: "100.0000",
      status: "matched",
    })
    expect(test.settlements.calls).toHaveLength(1)
    expect(test.logger.warn).not.toHaveBeenCalled()
    expect(test.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ message: "finance.reconciliation_completed" }),
    )
    const audit = vi
      .mocked(test.client.query)
      .mock.calls.find((call) => String(call[0]).includes("platform.audit_log"))
    expect(audit?.[1]).toContain("finance.reconciliation_completed")
  })

  it("records a seeded mismatch, alerts and names no owner when none is configured", async () => {
    const test = harness({
      providerRecords: [providerRecord({ amount: "100.0000" })],
      ledgerRecords: [ledgerRecord({ amount: "90.0000" })],
    })

    const report = await test.service.run(runInput())

    expect(report.status).toBe("mismatch")
    expect(report.itemCount).toBe(1)
    expect(report.difference).toBe("10.0000")
    expect(test.store.items[0]).toMatchObject({
      itemType: "amount_mismatch",
      providerAmount: "100.0000",
      ledgerAmount: "90.0000",
    })
    expect(test.store.completions[0]).toMatchObject({
      status: "mismatch",
      notes: "Mismatch recorded without an owner; assign a finance control owner.",
    })
    expect(test.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "finance.reconciliation_mismatch",
        runId: RUN_ID,
        difference: "10.0000",
      }),
    )
    const audit = vi
      .mocked(test.client.query)
      .mock.calls.find((call) => String(call[0]).includes("platform.audit_log"))
    expect(audit?.[1]).toContain("finance.reconciliation_mismatch")
    expect(audit?.[1]).toContain(SYSTEM_ACTOR_ID)
  })

  it("attributes a mismatch to the configured finance owner", async () => {
    const test = harness({
      providerRecords: [providerRecord()],
      ledgerRecords: [],
    })

    await test.service.run(runInput({ ownerUserId: OWNER }))

    const audit = vi
      .mocked(test.client.query)
      .mock.calls.find((call) => String(call[0]).includes("platform.audit_log"))
    expect(audit?.[1]).toContain(OWNER)
    expect(audit?.[1]).toContain("admin")
  })

  it("returns the stored report without calling the provider when the window is complete", async () => {
    const test = harness({
      opened: {
        id: RUN_ID,
        status: "matched",
        providerTotal: "100.0000",
        ledgerTotal: "100.0000",
        difference: "0.0000",
        completedAt: "2026-12-02T00:00:00.000Z",
      },
    })

    const report = await test.service.run(runInput())

    expect(report.replayed).toBe(true)
    expect(report.runId).toBe(RUN_ID)
    expect(test.settlements.calls).toHaveLength(0)
    expect(test.store.items).toHaveLength(0)
  })

  it("loses the completion race cleanly instead of double-completing", async () => {
    const test = harness({
      providerRecords: [providerRecord()],
      ledgerRecords: [ledgerRecord()],
      complete: false,
    })

    await expect(test.service.run(runInput())).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })
  })

  it("leaves the window running when the provider fails", async () => {
    const test = harness({ providerFails: true })

    await expect(test.service.run(runInput())).rejects.toThrow("provider down")
    expect(test.store.completions).toHaveLength(0)
    expect(test.store.items).toHaveLength(0)
  })

  it("rejects an inverted period before opening a run", async () => {
    const test = harness()

    await expect(
      test.service.run(runInput({ periodStart: PERIOD_END, periodEnd: PERIOD_START })),
    ).rejects.toBeInstanceOf(ApiError)
    expect(test.store.openRun).not.toHaveBeenCalled()
    expect(test.settlements.calls).toHaveLength(0)
  })

  it("rejects an owner that is not a user identifier", async () => {
    const test = harness()

    await expect(test.service.run(runInput({ ownerUserId: "finance-team" }))).rejects.toMatchObject(
      { code: "VALIDATION_FAILED" },
    )
    expect(test.store.openRun).not.toHaveBeenCalled()
  })
})
