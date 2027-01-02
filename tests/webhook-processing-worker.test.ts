import { afterEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "../server/src/common/errors"
import { PaymentProviderError } from "../server/src/integrations/payments/payment-provider"
import type { DepositPostingService } from "../server/src/modules/finance/deposit-posting.service"
import { PaystackWebhookProcessor } from "../server/src/worker/paystack-webhook-processor"
import type {
  WebhookInboxEvent,
  WebhookInboxRepository,
} from "../server/src/worker/webhook-inbox-repository"
import {
  WebhookProcessingWorker,
  type WebhookProcessor,
} from "../server/src/worker/webhook-processing-worker"

const silentLogger = { info: () => undefined, warn: () => undefined, error: () => undefined }

function event(overrides: Partial<WebhookInboxEvent> = {}): WebhookInboxEvent {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    provider: "paystack",
    eventKey: "a".repeat(64),
    rawBody: Buffer.from('{"event":"charge.success"}'),
    payloadSha256: "a".repeat(64),
    attempts: 1,
    receivedAt: "2027-01-02T00:00:00.000Z",
    ...overrides,
  }
}

function repository(events: WebhookInboxEvent[]) {
  const calls = {
    claim: [] as unknown[][],
    complete: [] as unknown[][],
    reschedule: [] as unknown[][],
  }
  const repo = {
    async claim(...args: unknown[]) {
      calls.claim.push(args)
      return events.splice(0, events.length)
    },
    async complete(...args: unknown[]) {
      calls.complete.push(args)
      return true
    },
    async reschedule(...args: unknown[]) {
      calls.reschedule.push(args)
      return true
    },
  } as unknown as WebhookInboxRepository
  return { repo, calls }
}

function worker(
  repo: WebhookInboxRepository,
  processor: WebhookProcessor,
  overrides: { maxAttempts?: number; logger?: typeof silentLogger } = {},
) {
  return new WebhookProcessingWorker(repo, processor, {
    workerId: "worker-test",
    batchSize: 10,
    pollIntervalMs: 1_000,
    leaseMs: 60_000,
    maxAttempts: overrides.maxAttempts ?? 3,
    retryBaseMs: 1_000,
    logger: overrides.logger ?? silentLogger,
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe("webhook processing worker", () => {
  it("claims stored events, records terminal outcomes and logs the result", async () => {
    const { repo, calls } = repository([event()])
    const infos: Record<string, unknown>[] = []
    const processor: WebhookProcessor = {
      async process() {
        return { status: "completed", resultCode: "posted", eventType: "charge.success" }
      },
    }

    const result = await worker(repo, processor, {
      logger: { ...silentLogger, info: (entry: Record<string, unknown>) => infos.push(entry) },
    }).runOnce()

    expect(result).toEqual({ claimed: 1, completed: 1, ignored: 0, failed: 0, deadLettered: 0 })
    expect(calls.claim).toEqual([[10, 60_000, "worker-test"]])
    expect(calls.complete).toEqual([
      [
        "11111111-1111-4111-8111-111111111111",
        "worker-test",
        "completed",
        "posted",
        "charge.success",
      ],
    ])
    expect(infos[0]).toMatchObject({ message: "webhook event processed", resultCode: "posted" })
  })

  it("records ignored outcomes without posting", async () => {
    const { repo, calls } = repository([event()])
    const processor: WebhookProcessor = {
      async process() {
        return { status: "ignored", resultCode: "not_a_deposit", eventType: null }
      },
    }

    const result = await worker(repo, processor).runOnce()
    expect(result).toEqual({ claimed: 1, completed: 0, ignored: 1, failed: 0, deadLettered: 0 })
    expect(calls.complete[0]?.[2]).toBe("ignored")
  })

  it("reschedules transient failures with backoff until the attempt budget is exhausted", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2027-01-02T00:00:00.000Z"))
    const { repo, calls } = repository([event({ attempts: 1 })])
    const warnings: Record<string, unknown>[] = []
    const processor: WebhookProcessor = {
      async process() {
        throw new PaymentProviderError("PROVIDER_UNAVAILABLE", "provider down", { retryable: true })
      },
    }

    const first = await worker(repo, processor, {
      maxAttempts: 3,
      logger: { ...silentLogger, warn: (entry: Record<string, unknown>) => warnings.push(entry) },
    }).runOnce()
    expect(first).toEqual({ claimed: 1, completed: 0, ignored: 0, failed: 1, deadLettered: 0 })
    expect(calls.reschedule[0]?.[2]).toBe("2027-01-02T00:00:02.000Z")
    expect(calls.reschedule[0]?.[3]).toBe(false)
    expect(calls.reschedule[0]?.[4]).toBe("provider down")
    expect(calls.reschedule[0]?.[5]).toBe("PROVIDER_UNAVAILABLE")
    expect(warnings[0]).toMatchObject({ deadLettered: false })

    const exhausted = repository([event({ attempts: 3 })])
    const second = await worker(exhausted.repo, processor, { maxAttempts: 3 }).runOnce()
    expect(second.deadLettered).toBe(1)
    expect(exhausted.calls.reschedule[0]?.[3]).toBe(true)
  })

  it("dead-letters permanent provider errors immediately", async () => {
    const { repo, calls } = repository([event({ attempts: 1 })])
    const processor: WebhookProcessor = {
      async process() {
        throw new PaymentProviderError("PROVIDER_AUTH_FAILED", "bad key", { retryable: false })
      },
    }

    const result = await worker(repo, processor, { maxAttempts: 5 }).runOnce()
    expect(result.deadLettered).toBe(1)
    expect(calls.reschedule[0]?.[3]).toBe(true)
    expect(calls.reschedule[0]?.[5]).toBe("PROVIDER_AUTH_FAILED")
  })

  it("logs lease loss without counting a stale completion", async () => {
    const warnings: Record<string, unknown>[] = []
    const repo = {
      async claim() {
        return [event()]
      },
      async complete() {
        return false
      },
      async reschedule() {
        return true
      },
    } as unknown as WebhookInboxRepository
    const processor: WebhookProcessor = {
      async process() {
        return { status: "completed", resultCode: "posted" }
      },
    }

    const result = await worker(repo, processor, {
      logger: { ...silentLogger, warn: (entry: Record<string, unknown>) => warnings.push(entry) },
    }).runOnce()
    expect(result).toEqual({ claimed: 1, completed: 0, ignored: 0, failed: 0, deadLettered: 0 })
    expect(warnings[0]).toMatchObject({ message: "webhook event lease was lost before completion" })
  })

  it("classifies ApiError permanent/transient responses and generic errors", async () => {
    const cases = [
      {
        error: new ApiError("VALIDATION_FAILED", "bad input", 400),
        attempts: 1,
        expectedDeadLetter: true,
        expectedCode: "VALIDATION_FAILED",
      },
      {
        error: new ApiError("CONFLICT", "conflict", 409),
        attempts: 1,
        expectedDeadLetter: true,
        expectedCode: "CONFLICT",
      },
      {
        error: new ApiError("SERVICE_UNAVAILABLE", "down", 503),
        attempts: 1,
        expectedDeadLetter: false,
        expectedCode: "SERVICE_UNAVAILABLE",
      },
      {
        error: new Error("socket closed"),
        attempts: 3,
        expectedDeadLetter: true,
        expectedCode: "processing_error",
      },
      {
        error: new Error("socket closed"),
        attempts: 1,
        expectedDeadLetter: false,
        expectedCode: "processing_error",
      },
    ]
    for (const entry of cases) {
      const { repo, calls } = repository([event({ attempts: entry.attempts })])
      const processor: WebhookProcessor = {
        async process() {
          throw entry.error
        },
      }
      const result = await worker(repo, processor, { maxAttempts: 3 }).runOnce()
      expect(result.failed).toBe(1)
      expect(result.deadLettered).toBe(entry.expectedDeadLetter ? 1 : 0)
      expect(calls.reschedule[0]?.[3]).toBe(entry.expectedDeadLetter)
      expect(calls.reschedule[0]?.[5]).toBe(entry.expectedCode)
    }
  })

  it("logs a claim failure and polls again on the next interval", async () => {
    vi.useFakeTimers()
    const errors: Record<string, unknown>[] = []
    let calls = 0
    const repo = {
      async claim() {
        calls += 1
        if (calls === 1) throw new Error("database unavailable")
        return []
      },
      async complete() {
        return true
      },
      async reschedule() {
        return true
      },
    } as unknown as WebhookInboxRepository
    const processor: WebhookProcessor = {
      async process() {
        return { status: "completed", resultCode: "posted" }
      },
    }
    const instance = worker(repo, processor, {
      logger: { ...silentLogger, error: (entry: Record<string, unknown>) => errors.push(entry) },
    })

    instance.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(errors[0]).toMatchObject({
      message: "webhook inbox poll failed",
      error: "database unavailable",
    })
    expect(calls).toBe(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(calls).toBe(2)
    await instance.stop()
  })

  it("polls on an interval and stops cleanly", async () => {
    vi.useFakeTimers()
    let claims = 0
    const repo = {
      async claim() {
        claims += 1
        return []
      },
      async complete() {
        return true
      },
      async reschedule() {
        return true
      },
    } as unknown as WebhookInboxRepository
    const processor: WebhookProcessor = {
      async process() {
        return { status: "completed", resultCode: "posted" }
      },
    }
    const instance = worker(repo, processor)

    instance.start()
    await vi.advanceTimersByTimeAsync(1_001)
    expect(claims).toBeGreaterThanOrEqual(2)
    const beforeStop = claims
    await instance.stop()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(claims).toBe(beforeStop)
  })
})

function processorHarness(
  active: { provider: "vfd" | "paystack"; mode: "test" | "live" },
  result: { accepted: boolean; posted: boolean; reason?: string },
) {
  const process = vi.fn(async () => result)
  const repository = {
    activeProvider: vi.fn(async () => active),
  } as unknown as WebhookInboxRepository
  const deposits = {
    processPaystackWebhook: process,
  } as unknown as DepositPostingService
  return { processor: new PaystackWebhookProcessor(repository, deposits), process }
}

describe("Paystack webhook processor", () => {
  it("maps a posted result to completed and links the inbox event id as correlation", async () => {
    const { processor, process } = processorHarness(
      { provider: "paystack", mode: "test" },
      { accepted: true, posted: true },
    )
    const stored = event()
    await expect(
      processor.process(stored, { attempt: 1, signal: new AbortController().signal }),
    ).resolves.toEqual({
      status: "completed",
      resultCode: "posted",
      eventType: "charge.success",
    })
    expect(process).toHaveBeenCalledWith(
      stored.rawBody,
      { provider: "paystack", mode: "test" },
      stored.id,
    )
  })

  it("keeps a provider pause retryable instead of ignoring the event", async () => {
    const { processor, process } = processorHarness(
      { provider: "vfd", mode: "test" },
      { accepted: false, posted: false, reason: "provider_paused" },
    )
    await expect(
      processor.process(event(), { attempt: 1, signal: new AbortController().signal }),
    ).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE", retryable: true })
    expect(process).not.toHaveBeenCalled()
  })

  it("rejects unsupported stored providers permanently", async () => {
    const repository = {
      activeProvider: vi.fn(async () => ({ provider: "paystack", mode: "test" })),
    } as unknown as WebhookInboxRepository
    const deposits = { processPaystackWebhook: vi.fn() } as unknown as DepositPostingService
    const processor = new PaystackWebhookProcessor(repository, deposits)
    await expect(
      processor.process(event({ provider: "other" }), {
        attempt: 1,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ code: "PROVIDER_INVALID_PAYLOAD", retryable: false })
  })

  it("retries recoverable verification and collection mapping gaps", async () => {
    for (const reason of ["not_verified", "collection_not_found"]) {
      const { processor } = processorHarness(
        { provider: "paystack", mode: "test" },
        { accepted: true, posted: false, reason },
      )
      await expect(
        processor.process(event(), { attempt: 1, signal: new AbortController().signal }),
      ).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE", retryable: true })
    }
  })

  it("maps terminal ignore reasons and extracts the event type safely", async () => {
    const reasons = [
      "invalid_json",
      "not_a_deposit",
      "not_received",
      "not_paid",
      "invalid_payload",
      "payer_name_missing",
    ]
    for (const reason of reasons) {
      const { processor } = processorHarness(
        { provider: "paystack", mode: "test" },
        {
          accepted: reason !== "invalid_json" && reason !== "not_a_deposit",
          posted: false,
          reason,
        },
      )
      const raw = reason === "invalid_json" ? Buffer.from("not-json") : event().rawBody
      await expect(
        processor.process(event({ rawBody: raw }), {
          attempt: 1,
          signal: new AbortController().signal,
        }),
      ).resolves.toEqual({
        status: "ignored",
        resultCode: reason,
        eventType: reason === "invalid_json" ? null : "charge.success",
      })
    }
  })
})
