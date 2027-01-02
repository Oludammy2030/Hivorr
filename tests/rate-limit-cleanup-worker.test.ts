import { afterEach, describe, expect, it, vi } from "vitest"

import { RateLimitCleanupWorker } from "../server/src/worker/rate-limit-cleanup-worker"

const silentLogger = { info: () => undefined, warn: () => undefined, error: () => undefined }

afterEach(() => {
  vi.useRealTimers()
})

describe("rate-limit bucket cleanup worker", () => {
  it("prunes a bounded batch and logs when rows are removed", async () => {
    const calls: number[] = []
    const infos: Record<string, unknown>[] = []
    const worker = new RateLimitCleanupWorker(
      {
        async prune(limit) {
          calls.push(limit)
          return 4
        },
      },
      {
        intervalMs: 300_000,
        batchSize: 1000,
        logger: { ...silentLogger, info: (entry: Record<string, unknown>) => infos.push(entry) },
      },
    )

    await expect(worker.runOnce()).resolves.toBe(4)
    expect(calls).toEqual([1000])
    expect(infos).toHaveLength(1)
    expect(infos[0]).toMatchObject({ deleted: 4 })
  })

  it("drains additional batches while a full batch is returned", async () => {
    const results = [1000, 3]
    const calls: number[] = []
    const worker = new RateLimitCleanupWorker(
      {
        async prune(limit) {
          calls.push(limit)
          return results.shift() ?? 0
        },
      },
      { intervalMs: 300_000, batchSize: 1000, logger: silentLogger },
    )

    await expect(worker.runOnce()).resolves.toBe(1003)
    expect(calls).toEqual([1000, 1000])
  })

  it("logs a scheduled cleanup failure and reschedules on the next interval", async () => {
    vi.useFakeTimers()
    const errors: Record<string, unknown>[] = []
    let calls = 0
    const worker = new RateLimitCleanupWorker(
      {
        async prune() {
          calls += 1
          throw new Error("database unavailable")
        },
      },
      {
        intervalMs: 1_000,
        batchSize: 1000,
        logger: { ...silentLogger, error: (entry: Record<string, unknown>) => errors.push(entry) },
      },
    )

    worker.start()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      message: "rate-limit bucket cleanup failed",
      error: "database unavailable",
    })

    await vi.advanceTimersByTimeAsync(1_000)
    expect(calls).toBe(2)
    expect(errors).toHaveLength(2)

    await worker.stop()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls).toBe(2)
  })
})
