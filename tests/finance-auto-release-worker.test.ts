import { describe, expect, it } from "vitest"

import type {
  AutoReleaseRepository,
  DueAutoRelease,
} from "../server/src/worker/auto-release-repository"
import { AutoReleaseWorker, type AutoReleaseRunner } from "../server/src/worker/auto-release-worker"

interface FakeRow extends DueAutoRelease {
  attempts: number
  nextAttemptAt: number
  leasedBy: string | null
}

class FakeAutoReleaseRepository {
  readonly finishCalls: Array<Record<string, unknown>> = []
  private now = 0

  constructor(private readonly rows: FakeRow[]) {}

  advance(ms: number): void {
    this.now += ms
  }

  async claim(limit: number): Promise<readonly DueAutoRelease[]> {
    const due = this.rows
      .filter((row) => row.leasedBy === null && row.nextAttemptAt <= this.now)
      .sort((left, right) => left.deliveredAt.localeCompare(right.deliveredAt))
      .slice(0, limit)
    for (const row of due) {
      row.leasedBy = "worker-1"
      row.attempts += 1
    }
    return due.map(({ attempts: _attempts, nextAttemptAt: _next, leasedBy: _lease, ...row }) => ({
      ...row,
      attemptNumber: this.rows.find((candidate) => candidate.activityRef === row.activityRef)!
        .attempts,
    }))
  }

  async finish(input: {
    readonly activityId: string
    readonly activityRef: string
    readonly succeeded: boolean
    readonly reasonCode: string
    readonly retryBaseMs: number
  }): Promise<boolean> {
    this.finishCalls.push(input)
    const row = this.rows.find((candidate) => candidate.activityRef === input.activityRef)
    if (!row || row.leasedBy !== "worker-1") return false
    row.leasedBy = null
    row.nextAttemptAt = input.succeeded
      ? 0
      : this.now + Math.min(3_600_000, input.retryBaseMs * 2 ** Math.max(0, row.attempts - 1))
    return true
  }
}

function row(activityRef: string, deliveredAt: string, overrides: Partial<FakeRow> = {}): FakeRow {
  return {
    activityId: "market.buy",
    activityRef,
    buyerAccountId: "11111111-1111-4111-8111-111111111111",
    deliveredAt,
    attemptNumber: 0,
    attempts: 0,
    nextAttemptAt: 0,
    leasedBy: null,
    ...overrides,
  }
}

function harness(
  rows: readonly FakeRow[],
  results: Record<string, { released: boolean; reasonCode: string | null } | Error>,
  options: { batchSize?: number; retryBaseMs?: number } = {},
) {
  const repository = new FakeAutoReleaseRepository([...rows])
  const calls: Array<Record<string, unknown>> = []
  const infos: Array<Record<string, unknown>> = []
  const warns: Array<Record<string, unknown>> = []
  const errors: Array<Record<string, unknown>> = []
  const runner = {
    async releaseDue(input: Record<string, unknown>) {
      calls.push(input)
      const result = results[String(input.activityRef)] ?? {
        released: false,
        reasonCode: "PAYEE_NOT_ELIGIBLE",
      }
      if (result instanceof Error) throw result
      return result
    },
  } as unknown as AutoReleaseRunner
  const logger = {
    info: (entry: Record<string, unknown>) => infos.push(entry),
    warn: (entry: Record<string, unknown>) => warns.push(entry),
    error: (entry: Record<string, unknown>) => errors.push(entry),
  }
  const worker = new AutoReleaseWorker(repository as unknown as AutoReleaseRepository, runner, {
    intervalMs: 1000,
    batchSize: options.batchSize ?? 2,
    retryBaseMs: options.retryBaseMs ?? 20,
    environment: "staging",
    logger,
  })
  return { worker, repository, calls, infos, warns, errors }
}

describe("EP-04 auto-release worker", () => {
  it("releases, skips and isolates failures in one tick and persists backoff for retries", async () => {
    const released = row("00000000-0000-7000-8000-000000000001", "2026-12-20T00:00:00.000Z")
    const skipped = row("00000000-0000-7000-8000-000000000002", "2026-12-20T00:01:00.000Z")
    const denied = row("00000000-0000-7000-8000-000000000003", "2026-12-20T00:02:00.000Z")
    const crashed = row("00000000-0000-7000-8000-000000000004", "2026-12-20T00:03:00.000Z")
    const { worker, calls, infos, warns, errors } = harness(
      [released, skipped, denied, crashed],
      {
        [released.activityRef]: { released: true, reasonCode: "AUTO_RELEASE_DUE" },
        [skipped.activityRef]: { released: false, reasonCode: "DISPUTE_OPEN" },
        [denied.activityRef]: { released: false, reasonCode: "PAYEE_NOT_ELIGIBLE" },
        [crashed.activityRef]: new Error("database connection reset"),
      },
      { batchSize: 10 },
    )

    await expect(worker.runOnce()).resolves.toEqual({
      claimed: 4,
      released: 1,
      skipped: 1,
      failed: 2,
    })
    expect(calls.map((call) => call.activityRef)).toEqual([
      released.activityRef,
      skipped.activityRef,
      denied.activityRef,
      crashed.activityRef,
    ])
    expect(infos[0]).toMatchObject({ message: "auto-release released" })
    expect(warns.some((entry) => entry.message === "auto-release deferred after denial")).toBe(true)
    expect(errors.some((entry) => entry.message === "auto-release attempt failed")).toBe(true)
  })

  it("does not starve an eligible row behind more than batchSize persistently failing rows", async () => {
    const failingRefs = ["a", "b", "c"].map(
      (suffix) => `00000000-0000-7000-8000-00000000000${suffix}`,
    )
    const eligible = "00000000-0000-7000-8000-00000000000e"
    const rows = [
      row(failingRefs[0]!, "2026-12-20T00:00:00.000Z"),
      row(failingRefs[1]!, "2026-12-20T00:01:00.000Z"),
      row(failingRefs[2]!, "2026-12-20T00:02:00.000Z"),
      row(eligible, "2026-12-20T00:03:00.000Z"),
    ]
    const results: Record<string, { released: boolean; reasonCode: string | null }> = {}
    for (const ref of failingRefs) {
      results[ref] = { released: false, reasonCode: "PAYEE_NOT_ELIGIBLE" }
    }
    results[eligible] = { released: true, reasonCode: "AUTO_RELEASE_DUE" }
    const { worker, repository, calls, warns } = harness(rows, results, {
      batchSize: 2,
      retryBaseMs: 50,
    })

    const first = await worker.runOnce()
    expect(first).toEqual({ claimed: 2, released: 0, skipped: 0, failed: 2 })
    expect(calls.map((call) => call.activityRef)).toEqual([failingRefs[0], failingRefs[1]])
    expect(rows[0]!.nextAttemptAt).toBeGreaterThan(0)
    expect(rows[1]!.nextAttemptAt).toBeGreaterThan(0)
    expect(
      warns.filter((entry) => entry.message === "auto-release deferred after denial"),
    ).toHaveLength(2)

    const second = await worker.runOnce()
    expect(second).toEqual({ claimed: 2, released: 1, skipped: 0, failed: 1 })
    expect(calls.map((call) => call.activityRef).slice(2)).toEqual([failingRefs[2], eligible])
    expect(rows[3]!.leasedBy).toBeNull()
    expect(repository.finishCalls.map((call) => [call.activityRef, call.succeeded])).toEqual([
      [failingRefs[0], false],
      [failingRefs[1], false],
      [failingRefs[2], false],
      [eligible, true],
    ])
  })

  it("returns an empty tick when no rows are due and logs a lost lease without counting success", async () => {
    const empty = harness([], {})
    await expect(empty.worker.runOnce()).resolves.toEqual({
      claimed: 0,
      released: 0,
      skipped: 0,
      failed: 0,
    })

    const lost = row("00000000-0000-7000-8000-000000000010", "2026-12-20T00:00:00.000Z")
    const { worker, repository } = harness(
      [lost],
      { [lost.activityRef]: { released: true, reasonCode: "AUTO_RELEASE_DUE" } },
      { batchSize: 1 },
    )
    repository.finish = async (input) => {
      repository.finishCalls.push(input)
      return false
    }
    await expect(worker.runOnce()).resolves.toEqual({
      claimed: 1,
      released: 1,
      skipped: 0,
      failed: 0,
    })
  })
})
