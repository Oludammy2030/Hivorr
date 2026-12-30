import { describe, expect, it } from "vitest"

import type {
  ServicesReleaseRepository,
  DueMilestoneRelease,
} from "../server/src/worker/services-release-repository"
import {
  ServicesReleaseWorker,
  classifyServicesReleaseResult,
  type ServicesReleaseRunner,
} from "../server/src/worker/services-release-worker"

function due(overrides: Partial<DueMilestoneRelease> = {}): DueMilestoneRelease {
  return {
    milestoneId: "01900000-0000-7000-8000-000000000041",
    engagementId: "01900000-0000-7000-8000-000000000031",
    clientAccountId: "11111111-1111-4111-8111-111111111111",
    professionalAccountId: "33333333-3333-4333-8333-333333333333",
    amount: "5000.0000",
    currency: "NGN",
    milestoneStatus: "SUBMITTED",
    submittedAt: "2026-12-10T00:00:00.000Z",
    ...overrides,
  }
}

function harness(
  rows: readonly DueMilestoneRelease[],
  results: Record<string, boolean | Error | { released: boolean; reasonCode: string | null }>,
) {
  const calls: Record<string, unknown>[] = []
  const finishes: Record<string, unknown>[] = []
  const errors: Record<string, unknown>[] = []
  const infos: Record<string, unknown>[] = []
  const warnings: Record<string, unknown>[] = []
  const repository = {
    async listDue(limit: number) {
      expect(limit).toBe(20)
      return rows
    },
    async finish(input: Record<string, unknown>) {
      finishes.push(input)
      return true
    },
  } as unknown as ServicesReleaseRepository
  const runner = {
    async releaseDue(input: Record<string, unknown>) {
      calls.push(input)
      const result = results[String(input.milestoneId)]
      if (result instanceof Error) throw result
      if (typeof result === "object" && result !== null) return result
      return {
        released: result === true,
        reasonCode: result === true ? "AUTO_RELEASE_WINDOW_ELAPSED" : "ALREADY_TERMINAL",
      }
    },
  } as unknown as ServicesReleaseRunner
  const logger = {
    info: (entry: Record<string, unknown>) => infos.push(entry),
    warn: (entry: Record<string, unknown>) => warnings.push(entry),
    error: (entry: Record<string, unknown>) => errors.push(entry),
  }
  const worker = new ServicesReleaseWorker(repository, runner, {
    intervalMs: 1000,
    batchSize: 20,
    retryBaseMs: 60_000,
    environment: "staging",
    logger,
  })
  return { worker, calls, finishes, errors, infos, warnings }
}

describe("services release worker", () => {
  it("releases due milestones, skips already terminal ones and isolates failures", async () => {
    const first = due()
    const second = due({ milestoneId: "01900000-0000-7000-8000-000000000042" })
    const third = due({ milestoneId: "01900000-0000-7000-8000-000000000043" })
    const { worker, calls, finishes, errors, infos } = harness([first, second, third], {
      [first.milestoneId]: true,
      [second.milestoneId]: false,
      [third.milestoneId]: new Error("escrow reservation missing"),
    })

    const result = await worker.runOnce()

    expect(result).toEqual({ due: 3, released: 1, skipped: 1, failed: 1 })
    expect(calls).toHaveLength(3)
    expect(calls[0]).toEqual({
      engagementId: first.engagementId,
      milestoneId: first.milestoneId,
      clientAccountId: first.clientAccountId,
      environment: "staging",
    })
    expect(finishes).toEqual([
      {
        milestoneId: first.milestoneId,
        succeeded: true,
        reasonCode: "AUTO_RELEASE_WINDOW_ELAPSED",
        retryBaseMs: 60_000,
      },
      {
        milestoneId: second.milestoneId,
        succeeded: true,
        reasonCode: "ALREADY_TERMINAL",
        retryBaseMs: 60_000,
      },
      {
        milestoneId: third.milestoneId,
        succeeded: false,
        reasonCode: "RELEASE_ERROR",
        retryBaseMs: 60_000,
      },
    ])
    expect(infos).toHaveLength(1)
    expect(infos[0]).toMatchObject({ message: "services milestone auto-released" })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      message: "services milestone auto-release failed",
      milestoneId: third.milestoneId,
    })
  })

  it("records persistent denials with retry backoff instead of treating them as terminal", async () => {
    const denied = due()
    const { worker, finishes, warnings } = harness([denied], {
      [denied.milestoneId]: { released: false, reasonCode: "DISPUTED" },
    })

    const result = await worker.runOnce()

    expect(result).toEqual({ due: 1, released: 0, skipped: 1, failed: 0 })
    expect(finishes).toEqual([
      {
        milestoneId: denied.milestoneId,
        succeeded: false,
        reasonCode: "DISPUTED",
        retryBaseMs: 60_000,
      },
    ])
    expect(warnings[0]).toMatchObject({
      message: "services milestone auto-release deferred after denial",
      milestoneId: denied.milestoneId,
    })
  })

  it("keeps processing the batch when recording one attempt fails", async () => {
    const first = due()
    const second = due({ milestoneId: "01900000-0000-7000-8000-000000000042" })
    const finishes: Record<string, unknown>[] = []
    const errors: Record<string, unknown>[] = []
    const repository = {
      async listDue() {
        return [first, second]
      },
      async finish(input: Record<string, unknown>) {
        finishes.push(input)
        if (input.milestoneId === first.milestoneId) throw new Error("write failed")
        return true
      },
    } as unknown as ServicesReleaseRepository
    const runner = {
      async releaseDue() {
        return { released: true, reasonCode: "CLIENT_ACCEPTED" }
      },
    } as unknown as ServicesReleaseRunner
    const worker = new ServicesReleaseWorker(repository, runner, {
      intervalMs: 1000,
      batchSize: 20,
      environment: "staging",
      logger: {
        info: () => undefined,
        warn: () => undefined,
        error: (entry) => errors.push(entry as Record<string, unknown>),
      },
    })

    const result = await worker.runOnce()

    expect(result).toEqual({ due: 2, released: 2, skipped: 0, failed: 0 })
    expect(finishes).toHaveLength(2)
    expect(errors[0]).toMatchObject({
      message: "services release attempt could not be recorded",
      milestoneId: first.milestoneId,
    })
  })

  it("returns an empty tick when nothing is due", async () => {
    const { worker, calls } = harness([], {})
    await expect(worker.runOnce()).resolves.toEqual({
      due: 0,
      released: 0,
      skipped: 0,
      failed: 0,
    })
    expect(calls).toHaveLength(0)
  })

  it("classifies release outcomes into released, terminal skip and retry", () => {
    expect(classifyServicesReleaseResult({ released: true, reasonCode: null })).toBe("released")
    expect(classifyServicesReleaseResult({ released: false, reasonCode: "ALREADY_TERMINAL" })).toBe(
      "skip",
    )
    expect(classifyServicesReleaseResult({ released: false, reasonCode: "DISPUTED" })).toBe("retry")
    expect(classifyServicesReleaseResult({ released: false, reasonCode: null })).toBe("retry")
  })
})
