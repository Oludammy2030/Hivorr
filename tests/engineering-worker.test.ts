import { describe, expect, it, vi } from "vitest"

import type { EngineeringMonitorRepository } from "../server/src/worker/engineering-monitor-repository"
import { EngineeringMonitorWorker } from "../server/src/worker/engineering-monitor-worker"

function logger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

function repository(overrides: Partial<Record<keyof EngineeringMonitorRepository, unknown>> = {}) {
  return {
    claimJob: vi.fn(async (jobKey: string) => jobKey === "osv_advisories"),
    completeJob: vi.fn(async () => true),
    beginRun: vi.fn(async () => "run-1"),
    finishRun: vi.fn(async () => undefined),
    recordSourceSuccess: vi.fn(async () => undefined),
    recordSourceFailure: vi.fn(async () => undefined),
    listTargets: vi.fn(async () => []),
    replaceMatches: vi.fn(async () => 0),
    recordLatestRelease: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as EngineeringMonitorRepository
}

describe("EngineeringMonitorWorker", () => {
  it("records a successful empty source checkpoint without inventing updates", async () => {
    const repo = repository()
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, { pollIntervalMs: 60_000, logger: log })
    await worker.runOnce()

    expect(repo.listTargets).toHaveBeenCalledWith("npm")
    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "succeeded", 0, null)
    expect(repo.recordSourceSuccess).toHaveBeenCalledWith("osv")
    expect(repo.completeJob).toHaveBeenCalledWith(
      "osv_advisories",
      "succeeded",
      expect.any(Date),
      null,
    )
    expect(repo.claimJob).toHaveBeenCalledWith("npm_registry_releases")
  })

  it("records a failed source and schedules a bounded retry rather than reporting clean state", async () => {
    const repo = repository({
      listTargets: vi.fn(async () => {
        throw new Error("network unavailable")
      }),
    })
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, {
      pollIntervalMs: 60_000,
      retryDelayMs: 120_000,
      logger: log,
    })
    await worker.runOnce()

    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "failed", 0, "engineering_sync_failed")
    expect(repo.recordSourceFailure).toHaveBeenCalledWith("osv", "engineering_sync_failed")
    expect(repo.recordSourceSuccess).not.toHaveBeenCalled()
    const call = (repo.completeJob as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[]
    const retryAt = call[2] as Date
    expect(call[1]).toBe("failed")
    expect(retryAt.getTime()).toBeGreaterThan(Date.now())
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "engineering.source_sync_failed", source: "osv" }),
    )
  })
})
