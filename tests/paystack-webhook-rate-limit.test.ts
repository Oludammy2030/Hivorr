import type { FastifyRequest } from "fastify"
import { afterEach, describe, expect, it } from "vitest"

import {
  PAYSTACK_WEBHOOK_RATE_LIMIT,
  PaystackWebhookController,
} from "../server/src/api/paystack-webhook.controller"
import { ApiError } from "../server/src/common/errors"
import { setRateLimitStore } from "../server/src/common/rate-limiter"
import type { DepositPostingService } from "../server/src/modules/finance"

afterEach(() => {
  setRateLimitStore(null)
})

function harness() {
  let calls = 0
  const deposits = {
    async acceptPaystackWebhook() {
      calls += 1
      return { accepted: true, posted: false, reason: "queued" }
    },
  } as unknown as DepositPostingService
  const controller = new PaystackWebhookController(deposits)
  const request = (
    ip: string,
    rawBody = Buffer.from("{}"),
    headers: Record<string, string> = { "x-paystack-signature": "signature" },
  ) =>
    ({
      ip,
      rawBody,
      headers,
    }) as unknown as FastifyRequest
  return { controller, calls: () => calls, request }
}

describe("Paystack webhook caller rate limit", () => {
  it("rejects requests above the per-IP window limit before processing", async () => {
    const { controller, calls, request } = harness()

    for (let index = 0; index < PAYSTACK_WEBHOOK_RATE_LIMIT.max; index += 1) {
      await expect(controller.handle(request("203.0.113.10"))).resolves.toMatchObject({
        accepted: true,
      })
    }
    expect(calls()).toBe(PAYSTACK_WEBHOOK_RATE_LIMIT.max)

    await expect(controller.handle(request("203.0.113.10"))).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })
    expect(calls()).toBe(PAYSTACK_WEBHOOK_RATE_LIMIT.max)

    await expect(controller.handle(request("203.0.113.11"))).resolves.toMatchObject({
      accepted: true,
    })
    expect(calls()).toBe(PAYSTACK_WEBHOOK_RATE_LIMIT.max + 1)
  })

  it("returns the queued acknowledgement and refuses a missing signature without calling the service", async () => {
    const { controller, calls, request } = harness()

    await expect(controller.handle(request("203.0.113.40"))).resolves.toEqual({
      accepted: true,
      posted: false,
      reason: "queued",
    })
    expect(calls()).toBe(1)

    await expect(
      controller.handle(request("203.0.113.41", Buffer.from("{}"), {})),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      statusCode: 401,
    })
    expect(calls()).toBe(1)
  })

  it("fails closed before processing when the shared limiter store is unavailable", async () => {
    const { controller, calls, request } = harness()
    setRateLimitStore({
      async consume() {
        throw new ApiError(
          "SERVICE_UNAVAILABLE",
          "The shared rate limit store is temporarily unavailable.",
          503,
        )
      },
    })

    await expect(controller.handle(request("203.0.113.30"))).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
    })
    expect(calls()).toBe(0)
  })

  it("limits even malformed or unsigned calls from the same caller", async () => {
    const { controller, request } = harness()
    const malformed = {
      ip: "203.0.113.20",
      headers: {},
    } as unknown as FastifyRequest

    for (let index = 0; index < PAYSTACK_WEBHOOK_RATE_LIMIT.max; index += 1) {
      await expect(controller.handle(malformed)).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    await expect(controller.handle(malformed)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
    })
    await expect(controller.handle(request("203.0.113.20"))).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
    })
  })
})
