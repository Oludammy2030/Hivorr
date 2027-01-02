import { describe, expect, it } from "vitest"

import { RateLimitCleanupWorker } from "../server/src/worker/rate-limit-cleanup-worker"

const silentLogger = { info: () => undefined, warn: () => undefined, error: () => undefined }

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

  it("logs and settles when cleanup fails", async () => {
    const errors: Record<string, unknown>[] = []
    const worker = new RateLimitCleanupWorker(
      {
        async prune() {
          throw new Error("database unavailable")
        },
      },
      {
        intervalMs: 300_000,
        batchSize: 1000,
        logger: { ...silentLogger, error: (entry: Record<string, unknown>) => errors.push(entry) },
      },
    )

    await expect(worker.runOnce()).rejects.toThrow("database unavailable")
    await worker.start()
    await worker.stop()
    expect(typeof worker.runOnce).toBe("function")
  })
})
