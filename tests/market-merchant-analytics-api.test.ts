import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { MarketAnalyticsController } from "../server/src/api/market-analytics.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { MarketAnalyticsService, MerchantAnalyticsInput } from "../server/src/modules/market"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const STORE_ID = "33333333-3333-4333-8333-333333333333"
const PRODUCT_ID = "44444444-4444-4444-8444-444444444444"
const FROM = "2026-12-01T00:00:00.000Z"
const TO = "2026-12-25T00:00:00.000Z"

const summary = {
  storeId: STORE_ID,
  from: FROM,
  to: TO,
  currency: "NGN",
  orderCount: 1,
  orderStatusCounts: {
    PENDING_PAYMENT: 0,
    PAID: 0,
    ACCEPTED: 0,
    READY_FOR_DISPATCH: 0,
    DISPATCHED: 0,
    DELIVERED: 0,
    COMPLETED: 1,
    CANCELLED: 0,
    DISPUTED: 0,
    REFUNDED: 0,
  },
  grossSales: "25000.0000",
  sellerFees: "0.0000",
  netPayout: "25000.0000",
  bestSellers: [
    { productId: PRODUCT_ID, title: "Indigo Basket", unitsSold: 1, grossSales: "25000.0000" },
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
    url: "/v1/market/analytics",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  sessionId: "session-app",
  email: "seller@example.test",
  account: { displayName: "Seller" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function harness() {
  const calls: MerchantAnalyticsInput[] = []
  const analytics = {
    getMerchantSalesAnalytics: async (input: MerchantAnalyticsInput) => {
      calls.push(input)
      return summary
    },
  } as unknown as MarketAnalyticsService
  return {
    controller: new MarketAnalyticsController(identity, analytics, config),
    calls,
  }
}

describe("EP-04-041 merchant analytics API", () => {
  it("delegates caller-scoped analytics with strict query validation", async () => {
    const { controller, calls } = harness()
    const result = await controller.getMerchantAnalytics(
      request({ from: FROM, to: TO, cursor: "opaque-cursor", limit: "20" }),
    )
    expect(result).toEqual(summary)
    expect(calls).toEqual([
      expect.objectContaining({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        from: FROM,
        to: TO,
        cursor: "opaque-cursor",
        limit: 20,
        context: expect.objectContaining({ audience: "app", environment: "staging" }),
      }),
    ])
    expect(calls[0]).not.toHaveProperty("storeId")
    expect(calls[0]).not.toHaveProperty("sellerAccountId")

    for (const query of [
      { to: TO },
      { from: FROM },
      { from: "not-a-date", to: TO },
      { from: FROM, to: TO, storeId: STORE_ID },
      { from: FROM, to: TO, sellerAccountId: ACCOUNT_ID },
      { from: FROM, to: TO, score: "1" },
      { from: FROM, to: TO, orderBy: "revenue" },
      { from: FROM, to: TO, limit: "101" },
      { from: FROM, to: TO, limit: "0" },
    ]) {
      await expect(
        controller.getMerchantAnalytics(request(query)),
        JSON.stringify(query),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(calls).toHaveLength(1)
  })

  it("rate limits repeated analytics reads per user", async () => {
    const { controller, calls } = harness()
    for (let index = 0; index < 60; index += 1) {
      await controller.getMerchantAnalytics(request({ from: FROM, to: TO }))
    }
    await expect(
      controller.getMerchantAnalytics(request({ from: FROM, to: TO })),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
    expect(calls).toHaveLength(60)
  })
})
