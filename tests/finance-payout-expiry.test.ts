import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import { PayoutExpiryService } from "../server/src/modules/finance/payout-expiry.service"
import type { PayoutRequestView } from "../server/src/modules/finance/payout-request.service"
import {
  PayoutExpiryWorker,
  type PayoutExpiryRunner,
} from "../server/src/worker/payout-expiry-worker"

const REQUEST_ID = "44444444-4444-4444-8444-444444444444"
const REFERENCE = "PAY-44444444444444444444"
const PAYOUT_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const AT = "2026-11-23T10:00:00.000Z"
const EXPIRES_AT = "2026-11-24T10:00:00.000Z"

const expiredRow = {
  id: REQUEST_ID,
  reference: REFERENCE,
  payout_account_id: PAYOUT_ACCOUNT_ID,
  account_number_last4: "6789",
  amount: "50.0000",
  currency: "NGN",
  status: "EXPIRED",
  provider: null,
  provider_reference: null,
  failure_code: null,
  created_at: AT,
  completed_at: EXPIRES_AT,
  expires_at: EXPIRES_AT,
}

function expiryHarness(row: typeof expiredRow | null = expiredRow) {
  const audits: unknown[][] = []
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const transaction = {
    client: {
      async query(text: string, values?: readonly unknown[]) {
        queries.push({ text, values })
        if (text.includes("platform.audit_log")) {
          audits.push(values ? [...values] : [])
        }
        return { rows: [], rowCount: 1 }
      },
    },
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values })
      if (text.includes("finance.expire_payout_request")) {
        return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
      }
      return { rows: [], rowCount: 0 }
    },
  }
  const database = {
    async withTransaction<T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> {
      return work(transaction)
    },
  } as unknown as DatabaseService
  return { service: new PayoutExpiryService(database), audits, queries }
}

describe("payout request system expiry", () => {
  it("expires one due REQUESTED payout and records a system audit event", async () => {
    const test = expiryHarness()
    const view = await test.service.expireRequest({ requestId: REQUEST_ID, environment: "staging" })

    expect(view).toMatchObject({
      id: REQUEST_ID,
      reference: REFERENCE,
      status: "EXPIRED",
      completedAt: EXPIRES_AT,
      expiresAt: EXPIRES_AT,
    })
    expect(test.queries[0]?.values).toEqual([REQUEST_ID])
    expect(test.audits).toHaveLength(1)
    const audit = test.audits[0]!
    expect(audit[0]).toBe("system")
    expect(audit[1]).toBe("00000000-0000-0000-0000-000000000000")
    expect(audit[2]).toBe("system")
    expect(audit[3]).toBe("staging")
    expect(audit[4]).toBe("finance.payout_expired")
    expect(audit[5]).toBe("payout_request")
    expect(audit[6]).toBe(REQUEST_ID)
    expect(audit[7]).toBe(JSON.stringify({ status: "REQUESTED" }))
    expect(audit[8]).toContain('"status":"EXPIRED"')
  })

  it("does nothing when the request is missing, no longer REQUESTED or not yet due", async () => {
    const test = expiryHarness(null)
    const view = await test.service.expireRequest({ requestId: REQUEST_ID, environment: "staging" })
    expect(view).toBeNull()
    expect(test.audits).toHaveLength(0)
  })
})

const silentLogger = { info: () => undefined, warn: () => undefined, error: () => undefined }

describe("payout expiry worker", () => {
  function workerHarness(
    due: readonly string[],
    runner: (requestId: string) => Promise<{ id: string; reference: string } | null>,
  ) {
    const errors: Record<string, unknown>[] = []
    const runnerPort: PayoutExpiryRunner = {
      expireRequest: async ({ requestId }) =>
        (await runner(requestId)) as unknown as PayoutRequestView | null,
    }
    const worker = new PayoutExpiryWorker({ listDue: async () => due } as never, runnerPort, {
      intervalMs: 60_000,
      batchSize: 25,
      environment: "staging",
      logger: { ...silentLogger, error: (entry: Record<string, unknown>) => errors.push(entry) },
    })
    return { worker, errors }
  }

  it("counts expired, skipped and failed rows without stopping the batch", async () => {
    const test = workerHarness([REQUEST_ID, "skip", "fail"], async (requestId) => {
      if (requestId === REQUEST_ID) return { id: REQUEST_ID, reference: REFERENCE }
      if (requestId === "skip") return null
      throw new Error("database down")
    })
    const result = await test.worker.runOnce()

    expect(result).toEqual({ due: 3, expired: 1, skipped: 1, failed: 1 })
    expect(test.errors).toHaveLength(1)
    expect(test.errors[0]).toMatchObject({ requestId: "fail", error: "database down" })
  })
})
