import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import {
  PAYSTACK_WEBHOOK_RATE_LIMIT,
  PaystackWebhookController,
} from "../server/src/api/paystack-webhook.controller"
import type { DepositPostingService } from "../server/src/modules/finance"

function harness() {
  let calls = 0
  const deposits = {
    async handlePaystackWebhook() {
      calls += 1
      return { accepted: true, posted: false, reason: "not_a_deposit" }
    },
  } as unknown as DepositPostingService
  const controller = new PaystackWebhookController(deposits)
  const request = (ip: string, rawBody = Buffer.from("{}")) =>
    ({
      ip,
      rawBody,
      headers: { "x-paystack-signature": "signature" },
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
