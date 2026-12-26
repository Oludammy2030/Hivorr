import type { FastifyRequest } from "fastify"
import { describe, expect, it } from "vitest"

import { CommerceRatingsController } from "../server/src/api/commerce-ratings.controller"
import type { ApiConfig } from "../server/src/config"
import type { ErrandsRatingsService } from "../server/src/modules/errands"
import type { MarketRatingsService } from "../server/src/modules/market"
import type { IdentityService } from "../server/src/modules/identity"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const ORDER_ID = "01900000-0000-7000-8000-000000002001"
const ERRAND_ID = "01900000-0000-7000-8000-000000002002"
const RATING_ID = "01900000-0000-7000-8000-000000002003"
const RESPONSE_ID = "01900000-0000-7000-8000-000000002004"
const TARGET_ID = "01900000-0000-7000-8000-000000002005"
const AT = "2026-12-24T00:00:00.000Z"

const ratingDetail = {
  id: RATING_ID,
  contextType: "order" as const,
  contextId: ORDER_ID,
  raterAccountId: ACCOUNT_ID,
  raterRole: "buyer" as const,
  targetAccountId: TARGET_ID,
  targetRole: "seller" as const,
  rating: 5,
  comment: "Fast delivery",
  status: "SUBMITTED" as const,
  createdAt: AT,
  revealedAt: null,
  moderatedAt: null,
  moderationReason: null,
  response: null,
}

const ratingsView = {
  contextType: "order" as const,
  contextId: ORDER_ID,
  contextStatus: "COMPLETED",
  completedAt: AT,
  ratingWindowClosesAt: "2027-01-07T00:00:00.000Z",
  windowOpen: true,
  canSubmit: true,
  availableTargetRoles: ["seller", "rider"],
  myRatings: [],
  receivedRatings: [],
}

const ratingResponse = {
  id: RESPONSE_ID,
  ratingId: RATING_ID,
  responderAccountId: TARGET_ID,
  body: "Thank you for the feedback",
  createdAt: AT,
}

const marketSummary = {
  accountId: TARGET_ID,
  asSeller: { ratingCount: 1, ratingAverage: 5 },
  asRider: { ratingCount: 0, ratingAverage: null },
  asBuyer: { ratingCount: 0, ratingAverage: null },
}

const errandSummary = {
  accountId: TARGET_ID,
  asRequester: { ratingCount: 0, ratingAverage: null },
  asRider: { ratingCount: 1, ratingAverage: 4 },
}

function request(audience: "app" | "control" = "app"): FastifyRequest {
  return {
    audience,
    headers: { "user-agent": "vitest" },
    cookies: { [`__Host-hivorr_${audience}_sid`]: "session-token" },
    query: {},
    id: "request-1",
    correlationId: "corr-1",
    ip: "127.0.0.1",
    url: "/v1/ratings",
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_1",
  sessionId: "session-app",
  email: "buyer@example.test",
  account: { displayName: "Buyer" },
}
const identity = { getSession: async () => session } as unknown as IdentityService

function harness() {
  const calls: Array<{ service: string; method: string; input: Record<string, unknown> }> = []
  const record =
    (service: string, method: string, result: unknown) =>
    async (input: Record<string, unknown>) => {
      calls.push({ service, method, input })
      return result
    }
  const market = {
    listOrderRatings: record("market", "listOrderRatings", ratingsView),
    submitOrderRating: record("market", "submitOrderRating", ratingDetail),
    postOrderRatingResponse: record("market", "postOrderRatingResponse", ratingResponse),
    getMarketRatingSummary: record("market", "getMarketRatingSummary", marketSummary),
    moderateOrderRating: record("market", "moderateOrderRating", {
      ...ratingDetail,
      status: "MODERATED",
      moderatedAt: AT,
      moderationReason: "Abusive language",
      response: undefined,
    }),
  } as unknown as MarketRatingsService
  const errands = {
    listErrandRatings: record("errands", "listErrandRatings", {
      ...ratingsView,
      contextType: "errand",
      contextId: ERRAND_ID,
      availableTargetRoles: ["rider"],
    }),
    submitErrandRating: record("errands", "submitErrandRating", {
      ...ratingDetail,
      contextType: "errand",
      contextId: ERRAND_ID,
    }),
    postErrandRatingResponse: record("errands", "postErrandRatingResponse", ratingResponse),
    getErrandRatingSummary: record("errands", "getErrandRatingSummary", errandSummary),
    moderateErrandRating: record("errands", "moderateErrandRating", {
      ...ratingDetail,
      contextType: "errand",
      contextId: ERRAND_ID,
      status: "MODERATED",
      moderatedAt: AT,
      moderationReason: "Abusive language",
    }),
  } as unknown as ErrandsRatingsService
  return {
    controller: new CommerceRatingsController(identity, market, errands, config),
    calls,
  }
}

describe("EP-04 commerce and errand ratings API", () => {
  it("delegates order ratings with session identity and strict submission contracts", async () => {
    const { controller, calls } = harness()
    const view = await controller.listOrderRatings(ORDER_ID, request())
    expect(view).toEqual(ratingsView)
    const submitted = await controller.submitOrderRating(
      ORDER_ID,
      { targetRole: "seller", rating: 5, comment: "Fast delivery" },
      request(),
    )
    expect(submitted).toEqual(ratingDetail)
    expect(calls[0]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      orderId: ORDER_ID,
      context: expect.objectContaining({ audience: "app", environment: "staging" }),
    })
    expect(calls[1]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      orderId: ORDER_ID,
      targetRole: "seller",
      rating: 5,
      comment: "Fast delivery",
    })
    for (const bad of [
      { targetRole: "seller", rating: 0 },
      { targetRole: "seller", rating: 6 },
      { targetRole: "seller", rating: 4.5 },
      { targetRole: "seller", rating: 5, evidenceId: RATING_ID },
      { targetRole: "seller", rating: 5, raterAccountId: ACCOUNT_ID },
      { targetRole: "seller", rating: 5, comment: "x".repeat(2001) },
    ]) {
      await expect(
        controller.submitOrderRating(ORDER_ID, bad, request()),
        JSON.stringify(bad),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(calls).toHaveLength(2)
  })

  it("delegates rating responses, aggregates and control moderation", async () => {
    const { controller, calls } = harness()
    const response = await controller.respondToOrderRating(
      RATING_ID,
      { body: "Thank you for the feedback" },
      request(),
    )
    expect(response).toEqual(ratingResponse)
    const summary = await controller.getMarketRatingSummary(TARGET_ID, request())
    expect(summary).toEqual(marketSummary)
    const moderated = await controller.moderateOrderRating(
      RATING_ID,
      { reason: "Abusive language" },
      request("control"),
    )
    expect(moderated).toMatchObject({ status: "MODERATED" })
    expect(calls.map((call) => call.method)).toEqual([
      "postOrderRatingResponse",
      "getMarketRatingSummary",
      "moderateOrderRating",
    ])
    expect(calls[1]?.input).toMatchObject({
      accountId: ACCOUNT_ID,
      targetAccountId: TARGET_ID,
    })
    expect(calls[2]?.input).toMatchObject({
      ratingId: RATING_ID,
      reason: "Abusive language",
      context: expect.objectContaining({ audience: "control" }),
    })
    await expect(
      controller.respondToOrderRating(RATING_ID, { body: "ok", rating: 5 }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      controller.moderateOrderRating(RATING_ID, { reason: "" }, request("control")),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("delegates errand ratings, responses, aggregates and control moderation", async () => {
    const { controller, calls } = harness()
    await controller.listErrandRatings(ERRAND_ID, request())
    await controller.submitErrandRating(
      ERRAND_ID,
      { targetRole: "rider", rating: 4, comment: "Careful rider" },
      request(),
    )
    await controller.respondToErrandRating(RATING_ID, { body: "Thanks" }, request())
    await controller.getErrandRatingSummary(TARGET_ID, request())
    await controller.moderateErrandRating(
      RATING_ID,
      { reason: "Abusive language" },
      request("control"),
    )
    expect(calls.map((call) => call.method)).toEqual([
      "listErrandRatings",
      "submitErrandRating",
      "postErrandRatingResponse",
      "getErrandRatingSummary",
      "moderateErrandRating",
    ])
    expect(calls[1]?.input).toMatchObject({
      errandId: ERRAND_ID,
      targetRole: "rider",
      rating: 4,
      comment: "Careful rider",
    })
    expect(calls[3]?.input).toMatchObject({ targetAccountId: TARGET_ID })
  })

  it("rate limits repeated rating writes per user", async () => {
    const { controller, calls } = harness()
    for (let index = 0; index < 30; index += 1) {
      await controller.submitOrderRating(ORDER_ID, { targetRole: "seller", rating: 5 }, request())
    }
    await expect(
      controller.submitOrderRating(ORDER_ID, { targetRole: "seller", rating: 5 }, request()),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
    expect(calls).toHaveLength(30)
  })
})
