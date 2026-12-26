import { afterEach, describe, expect, it, vi } from "vitest"

import { EngineeringSourceError } from "../server/src/integrations/engineering"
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
    recordSourceProgress: vi.fn(async () => undefined),
    recordSourceFailure: vi.fn(async () => undefined),
    getSourceCursor: vi.fn(async () => null),
    setSourceCursor: vi.fn(async () => undefined),
    listTargets: vi.fn(async () => ({ targets: [], hasMore: false })),
    replaceMatches: vi.fn(async () => 0),
    recordLatestRelease: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as EngineeringMonitorRepository
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("EngineeringMonitorWorker", () => {
  it("records a successful empty source checkpoint without inventing updates", async () => {
    const repo = repository()
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, { pollIntervalMs: 60_000, logger: log })
    await worker.runOnce()

    expect(repo.getSourceCursor).toHaveBeenCalledWith("osv")
    expect(repo.listTargets).toHaveBeenCalledWith("npm", null, 200)
    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "succeeded", 0, null)
    expect(repo.recordSourceProgress).not.toHaveBeenCalled()
    expect(repo.recordSourceSuccess).toHaveBeenCalledWith("osv")
    expect(repo.completeJob).toHaveBeenCalledWith(
      "osv_advisories",
      "succeeded",
      expect.any(Date),
      null,
    )
    expect(repo.claimJob).toHaveBeenCalledWith("npm_registry_releases")
  })

  it("does nothing when neither job lease is claimable", async () => {
    const repo = repository({ claimJob: vi.fn(async () => false) })
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, { pollIntervalMs: 60_000, logger: log })
    await worker.runOnce()

    expect(repo.beginRun).not.toHaveBeenCalled()
    expect(repo.completeJob).not.toHaveBeenCalled()
    expect(repo.listTargets).not.toHaveBeenCalled()
  })

  it("records a stable source error code and bounded retry rather than reporting clean state", async () => {
    const repo = repository({
      listTargets: vi.fn(async () => {
        throw new EngineeringSourceError("osv_query_failed")
      }),
    })
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, {
      pollIntervalMs: 60_000,
      retryDelayMs: 120_000,
      logger: log,
    })
    const before = Date.now()
    await worker.runOnce()

    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "failed", 0, "osv_query_failed")
    expect(repo.recordSourceFailure).toHaveBeenCalledWith("osv", "osv_query_failed")
    expect(repo.recordSourceSuccess).not.toHaveBeenCalled()
    const call = (repo.completeJob as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[]
    const retryAt = call[2] as Date
    expect(call[1]).toBe("failed")
    expect(call[3]).toBe("osv_query_failed")
    expect(retryAt.getTime() - before).toBeGreaterThanOrEqual(110_000)
    expect(retryAt.getTime() - before).toBeLessThanOrEqual(130_000)
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "engineering.source_sync_failed", source: "osv" }),
    )
  })

  it("persists successful npm releases while reporting a partial source failure", async () => {
    const repo = repository({
      claimJob: vi.fn(async (jobKey: string) => jobKey === "npm_registry_releases"),
      listTargets: vi.fn(async () => ({
        targets: [
          {
            componentId: "c1",
            name: "good-package",
            version: "1.0.0",
            targetKey: "good-package|1.0.0|c1",
          },
          {
            componentId: "c2",
            name: "missing-package",
            version: "1.0.0",
            targetKey: "missing-package|1.0.0|c2",
          },
        ],
        hasMore: false,
      })),
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input)
        if (url.includes("missing-package")) return new Response("missing", { status: 404 })
        return new Response(JSON.stringify({ version: "2.0.0" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      }),
    )
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, { pollIntervalMs: 60_000, logger: log })
    await worker.runOnce()

    expect(repo.recordLatestRelease).toHaveBeenCalledTimes(1)
    expect(repo.recordLatestRelease).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { componentId: "c1", name: "good-package" },
        version: "2.0.0",
      }),
    )
    expect(repo.setSourceCursor).toHaveBeenCalledWith("npm_registry", null)
    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "failed", 1, "npm_registry_partial")
    expect(repo.recordSourceFailure).toHaveBeenCalledWith("npm_registry", "npm_registry_partial")
    expect(repo.completeJob).toHaveBeenCalledWith(
      "npm_registry_releases",
      "failed",
      expect.any(Date),
      "npm_registry_partial",
    )
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "engineering.npm_registry_partial",
        sample: [{ name: "missing-package", code: "npm_registry_failed" }],
      }),
    )
  })

  it("advances the OSV cursor after a bounded batch when more targets remain", async () => {
    const targets = [
      {
        componentId: "c1",
        name: "alpha",
        version: "1.0.0",
        targetKey: "alpha|1.0.0|c1",
      },
      {
        componentId: "c2",
        name: "beta",
        version: "1.0.0",
        targetKey: "beta|1.0.0|c2",
      },
    ]
    const repo = repository({
      getSourceCursor: vi.fn(async () => "previous-cursor"),
      listTargets: vi.fn(async () => ({ targets, hasMore: true })),
      replaceMatches: vi.fn(async () => 0),
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ results: [{}, {}] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    )
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, {
      pollIntervalMs: 60_000,
      targetBatchSize: 2,
      continuationDelayMs: 1_000,
      logger: log,
    })
    const before = Date.now()
    await worker.runOnce()

    expect(repo.listTargets).toHaveBeenCalledWith("npm", "previous-cursor", 2)
    expect(repo.replaceMatches).toHaveBeenCalledTimes(2)
    expect(repo.setSourceCursor).toHaveBeenCalledWith("osv", "beta|1.0.0|c2")
    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "succeeded", 0, null)
    expect(repo.recordSourceProgress).toHaveBeenCalledWith("osv")
    expect(repo.recordSourceSuccess).not.toHaveBeenCalled()
    const completeCall = (repo.completeJob as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[]
    expect((completeCall[2] as Date).getTime() - before).toBeLessThan(60_000)
  })

  it("clears the cursor and records success on a complete cycle even at the exact batch size", async () => {
    const targets = [
      {
        componentId: "c1",
        name: "alpha",
        version: "1.0.0",
        targetKey: "alpha|1.0.0|c1",
      },
      {
        componentId: "c2",
        name: "beta",
        version: "1.0.0",
        targetKey: "beta|1.0.0|c2",
      },
    ]
    const repo = repository({
      listTargets: vi.fn(async () => ({ targets, hasMore: false })),
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ results: [{}, {}] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    )
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, {
      pollIntervalMs: 60_000,
      targetBatchSize: 2,
      logger: log,
    })
    const before = Date.now()
    await worker.runOnce()

    expect(repo.setSourceCursor).toHaveBeenCalledWith("osv", null)
    expect(repo.recordSourceSuccess).toHaveBeenCalledWith("osv")
    expect(repo.recordSourceProgress).not.toHaveBeenCalled()
    const completeCall = (repo.completeJob as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[]
    expect((completeCall[2] as Date).getTime() - before).toBeGreaterThan(3_000_000)
  })

  it("resets a stale cursor and fetches the first page again", async () => {
    const targets = [
      {
        componentId: "c1",
        name: "alpha",
        version: "1.0.0",
        targetKey: "alpha|1.0.0|c1",
      },
    ]
    const listTargets = vi
      .fn()
      .mockResolvedValueOnce({ targets: [], hasMore: false })
      .mockResolvedValueOnce({ targets, hasMore: false })
    const repo = repository({
      getSourceCursor: vi.fn(async () => "missing-target"),
      listTargets,
      replaceMatches: vi.fn(async () => 0),
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ results: [{}] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    )
    const worker = new EngineeringMonitorWorker(repo, { pollIntervalMs: 60_000, logger: logger() })
    await worker.runOnce()

    expect(listTargets).toHaveBeenNthCalledWith(1, "npm", "missing-target", 200)
    expect(repo.setSourceCursor).toHaveBeenCalledWith("osv", null)
    expect(listTargets).toHaveBeenNthCalledWith(2, "npm", null, 200)
    expect(repo.replaceMatches).toHaveBeenCalledTimes(1)
    expect(repo.recordSourceSuccess).toHaveBeenCalledWith("osv")
  })

  it("records a deadline failure without advancing the cursor", async () => {
    const repo = repository({
      listTargets: vi.fn(async () => ({
        targets: [
          {
            componentId: "c1",
            name: "alpha",
            version: "1.0.0",
            targetKey: "alpha|1.0.0|c1",
          },
        ],
        hasMore: false,
      })),
    })
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, {
      pollIntervalMs: 60_000,
      runDeadlineMs: 0,
      logger: log,
    })
    await worker.runOnce()

    expect(repo.replaceMatches).not.toHaveBeenCalled()
    expect(repo.setSourceCursor).not.toHaveBeenCalled()
    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "failed", 0, "source_deadline_exceeded")
    expect(repo.recordSourceFailure).toHaveBeenCalledWith("osv", "source_deadline_exceeded")
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "engineering.osv_partial" }),
    )
  })

  it("persists successful targets and reports osv_partial when one target fails", async () => {
    const repo = repository({
      listTargets: vi.fn(async () => ({
        targets: [
          {
            componentId: "c1",
            name: "good",
            version: "1.0.0",
            targetKey: "good|1.0.0|c1",
          },
          {
            componentId: "c2",
            name: "bad",
            version: "1.0.0",
            targetKey: "bad|1.0.0|c2",
          },
        ],
        hasMore: false,
      })),
      replaceMatches: vi.fn(async () => 1),
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input)
        if (url.endsWith("/querybatch")) {
          return new Response(
            JSON.stringify({
              results: [{ vulns: [{ id: "GHSA-ok" }] }, { vulns: [{ id: "GHSA-bad" }] }],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          )
        }
        if (url.endsWith("/GHSA-ok")) {
          return new Response(
            JSON.stringify({
              id: "GHSA-ok",
              summary: "Working advisory",
              database_specific: { severity: "HIGH" },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          )
        }
        return new Response("upstream failure", { status: 500 })
      }),
    )
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, { pollIntervalMs: 60_000, logger: log })
    await worker.runOnce()

    expect(repo.replaceMatches).toHaveBeenCalledTimes(1)
    expect(repo.replaceMatches).toHaveBeenCalledWith(
      expect.objectContaining({ componentId: "c1" }),
      [expect.objectContaining({ matchStatus: "affected" })],
    )
    expect(repo.setSourceCursor).toHaveBeenCalledWith("osv", null)
    expect(repo.finishRun).toHaveBeenCalledWith("run-1", "failed", 1, "osv_partial")
    expect(repo.recordSourceFailure).toHaveBeenCalledWith("osv", "osv_partial")
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "engineering.osv_partial" }),
    )
  })

  it("does not mark the source successful when lease ownership was lost", async () => {
    const repo = repository({
      completeJob: vi.fn(async () => false),
    })
    const log = logger()
    const worker = new EngineeringMonitorWorker(repo, { pollIntervalMs: 60_000, logger: log })
    await worker.runOnce()

    expect(repo.recordSourceSuccess).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "engineering.lease_lost", source: "osv" }),
    )
  })
})
