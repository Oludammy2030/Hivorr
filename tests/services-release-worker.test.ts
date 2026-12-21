import { describe, expect, it } from "vitest"

import type {
  ServicesReleaseRepository,
  DueMilestoneRelease,
} from "../server/src/worker/services-release-repository"
import {
  ServicesReleaseWorker,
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

function harness(rows: readonly DueMilestoneRelease[], results: Record<string, boolean | Error>) {
  const calls: Record<string, unknown>[] = []
  const errors: Record<string, unknown>[] = []
  const infos: Record<string, unknown>[] = []
  const repository = {
    async listDue(limit: number) {
      expect(limit).toBe(20)
      return rows
    },
  } as unknown as ServicesReleaseRepository
  const runner = {
    async releaseDue(input: Record<string, unknown>) {
      calls.push(input)
      const result = results[String(input.milestoneId)]
      if (result instanceof Error) throw result
      return {
        released: result === true,
        reasonCode: result === true ? "AUTO_RELEASE_WINDOW_ELAPSED" : "ALREADY_TERMINAL",
      }
    },
  } as unknown as ServicesReleaseRunner
  const logger = {
    info: (entry: Record<string, unknown>) => infos.push(entry),
    warn: () => undefined,
    error: (entry: Record<string, unknown>) => errors.push(entry),
  }
  const worker = new ServicesReleaseWorker(repository, runner, {
    intervalMs: 1000,
    batchSize: 20,
    environment: "staging",
    logger,
  })
  return { worker, calls, errors, infos }
}

describe("services release worker", () => {
  it("releases due milestones, skips already terminal ones and isolates failures", async () => {
    const first = due()
    const second = due({ milestoneId: "01900000-0000-7000-8000-000000000042" })
    const third = due({ milestoneId: "01900000-0000-7000-8000-000000000043" })
    const { worker, calls, errors, infos } = harness([first, second, third], {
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
    expect(infos).toHaveLength(1)
    expect(infos[0]).toMatchObject({ message: "services milestone auto-released" })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      message: "services milestone auto-release failed",
      milestoneId: third.milestoneId,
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
})
