import { afterEach, describe, expect, it, vi } from "vitest"

import type { ReconciliationReport } from "../server/src/modules/finance"
import {
  ReconciliationWorker,
  type ReconciliationRunner,
  type ResolvedReconciliationRunner,
  type RunReconciliationInput,
} from "../server/src/worker/reconciliation-worker"

const HOUR = 3_600_000
const NOW = Date.parse("2026-12-02T12:00:00.000Z")

function report(overrides: Partial<ReconciliationReport> = {}): ReconciliationReport {
  return {
    runId: "22222222-2222-4222-8222-222222222222",
    provider: "paystack",
    periodStart: "2026-12-01T12:00:00.000Z",
    periodEnd: "2026-12-02T12:00:00.000Z",
    currency: "NGN",
    status: "matched",
    providerTotal: "0.0000",
    ledgerTotal: "0.0000",
    difference: "0.0000",
    itemCount: 0,
    replayed: false,
    ...overrides,
  }
}

function logger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

function workerWith(
  runner: Partial<ReconciliationRunner> | null,
  overrides: Record<string, unknown> = {},
  log = logger(),
) {
  const runs: RunReconciliationInput[] = []
  const resolved: ResolvedReconciliationRunner | null =
    runner === null
      ? null
      : {
          provider: "paystack",
          runner: {
            run: vi.fn(async (input: RunReconciliationInput) => {
              runs.push(input)
              return runner.run ? runner.run(input) : report()
            }),
          },
        }

  const worker = new ReconciliationWorker(
    { resolveRunner: async () => resolved },
    {
      intervalMs: HOUR,
      windowMs: HOUR,
      currency: "NGN",
      ownerUserId: "11111111-1111-4111-8111-111111111111",
      initialDelayMs: 0,
      environment: "test",
      logger: log,
      ...overrides,
    },
  )
  return { worker, runs, log, resolved }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("ReconciliationWorker", () => {
  it("runs the period that ends at the tick and passes the provider context", async () => {
    const test = workerWith({})

    const result = await test.worker.runOnce(NOW)

    expect(result?.provider).toBe("paystack")
    expect(test.runs).toHaveLength(1)
    expect(test.runs[0]).toEqual({
      provider: "paystack",
      periodStart: "2026-12-02T11:00:00.000Z",
      periodEnd: "2026-12-02T12:00:00.000Z",
      currency: "NGN",
      ownerUserId: "11111111-1111-4111-8111-111111111111",
      context: { audience: "system", environment: "test" },
    })
    expect(test.log.info).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "reconciliation run completed",
        status: "matched",
      }),
    )
  })

  it("treats a missing provider as a disabled loop, not a failed run", async () => {
    const test = workerWith(null)

    const result = await test.worker.runOnce(NOW)

    expect(result).toBeNull()
    expect(test.runs).toHaveLength(0)
    expect(test.log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "reconciliation is not configured for the active provider",
      }),
    )
  })

  it("logs a failed tick and schedules the next one", async () => {
    vi.useFakeTimers()
    const test = workerWith({
      run: async () => {
        throw new Error("settlement read failed")
      },
    })

    test.worker.start()
    await vi.advanceTimersByTimeAsync(0)

    expect(test.log.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "reconciliation run failed",
        error: "settlement read failed",
      }),
    )

    await test.worker.stop()
    const callsAfterStop = test.log.error.mock.calls.length
    await vi.advanceTimersByTimeAsync(HOUR * 2)
    expect(test.log.error.mock.calls.length).toBe(callsAfterStop)
  })

  it("does not overlap a running window with the next tick", async () => {
    vi.useFakeTimers()
    let release: (() => void) | undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let concurrent = 0
    let peak = 0
    const test = workerWith({
      run: async () => {
        concurrent += 1
        peak = Math.max(peak, concurrent)
        await gate
        concurrent -= 1
        return report()
      },
    })

    test.worker.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(HOUR * 3)

    expect(peak).toBe(1)
    release?.()
    await vi.advanceTimersByTimeAsync(0)
    await test.worker.stop()
  })
})
