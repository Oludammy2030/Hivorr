import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { LogisticsPerformanceController } from "../server/src/api/logistics-performance.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type {
  LogisticsRiderPerformanceService,
  RiderPerformanceInput,
} from "../server/src/modules/logistics"

const RIDER_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const DELIVERY_ID = "33333333-3333-4333-8333-333333333333"
const CONTEXT_ID = "44444444-4444-4444-8444-444444444444"
const FROM = "2026-12-01T00:00:00.000Z"
const TO = "2026-12-25T00:00:00.000Z"
const ACCEPTED = "2026-12-24T08:00:00.000Z"
const COMPLETED = "2026-12-24T10:00:00.000Z"

const summary = {
  riderAccountId: RIDER_ID,
  from: FROM,
  to: TO,
  currency: "NGN",
  completedDeliveries: 1,
  onTimeDeliveries: 1,
  onTimeRate: 1,
  ratingCount: 2,
  ratingAverage: 4.5,
  totalEarnings: "560.0000",
  deliveries: [
    {
      deliveryId: DELIVERY_ID,
      contextType: "order",
      contextId: CONTEXT_ID,
      acceptedAt: ACCEPTED,
      completedAt: COMPLETED,
      onTime: true,
    },
  ],
  nextCursor: null,
}

function request(query: Record<string, string>): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query,
    id: "request-1",
    correlationId: "corr-1",
    ip: "127.0.0.1",
    url: "/v1/logistics/performance",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: RIDER_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  sessionId: "session-app",
  email: "rider@example.test",
  account: { displayName: "Rider" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function harness() {
  const calls: RiderPerformanceInput[] = []
  const performance = {
    getRiderPerformance: async (input: RiderPerformanceInput) => {
      calls.push(input)
      return summary
    },
  } as unknown as LogisticsRiderPerformanceService
  return {
    controller: new LogisticsPerformanceController(identity, performance, config),
    calls,
  }
}

describe("EP-04-041 rider performance API", () => {
  it("delegates caller-scoped performance with strict query validation", async () => {
    const { controller, calls } = harness()
    const result = await controller.getRiderPerformance(
      request({ from: FROM, to: TO, cursor: "opaque-cursor", limit: "15" }),
    )
    expect(result).toEqual(summary)
    expect(calls).toEqual([
      expect.objectContaining({
        accountId: RIDER_ID,
        userId: USER_ID,
        from: FROM,
        to: TO,
        cursor: "opaque-cursor",
        limit: 15,
        context: expect.objectContaining({ audience: "app", environment: "staging" }),
      }),
    ])
    expect(calls[0]).not.toHaveProperty("riderAccountId")
    expect(calls[0]).not.toHaveProperty("providerAccountId")

    for (const query of [
      { to: TO },
      { from: FROM },
      { from: "not-a-date", to: TO },
      { from: FROM, to: TO, riderAccountId: RIDER_ID },
      { from: FROM, to: TO, providerAccountId: RIDER_ID },
      { from: FROM, to: TO, storeId: CONTEXT_ID },
      { from: FROM, to: TO, score: "1" },
      { from: FROM, to: TO, limit: "101" },
      { from: FROM, to: TO, limit: "0" },
    ]) {
      await expect(
        controller.getRiderPerformance(request(query)),
        JSON.stringify(query),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(calls).toHaveLength(1)
  })

  it("rate limits repeated rider performance reads per user", async () => {
    const { controller, calls } = harness()
    for (let index = 0; index < 60; index += 1) {
      await controller.getRiderPerformance(request({ from: FROM, to: TO }))
    }
    await expect(
      controller.getRiderPerformance(request({ from: FROM, to: TO })),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
    expect(calls).toHaveLength(60)
  })
})
