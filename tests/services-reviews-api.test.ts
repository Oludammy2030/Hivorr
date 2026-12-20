import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { ServicesReviewsController } from "../server/src/api/services-reviews.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesReviewsService } from "../server/src/modules/services"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const REVIEW_ID = "01900000-0000-7000-8000-000000000071"
const RESPONSE_ID = "01900000-0000-7000-8000-000000000081"
const AT = "2026-12-20T00:00:00.000Z"

const reviewDetail = {
  id: REVIEW_ID,
  engagementId: ENGAGEMENT_ID,
  reviewerAccountId: CLIENT_ACCOUNT_ID,
  revieweeAccountId: PRO_ACCOUNT_ID,
  rating: 5,
  comment: "Great work",
  status: "SUBMITTED" as const,
  createdAt: AT,
  revealedAt: null,
  moderatedAt: null,
  moderationReason: null,
  response: null,
}

const engagementReviews = {
  engagementId: ENGAGEMENT_ID,
  engagementStatus: "COMPLETED" as const,
  completedAt: AT,
  reviewWindowClosesAt: "2027-01-03T00:00:00.000Z",
  windowOpen: true,
  canSubmit: true,
  myReview: null,
  counterpartyReview: null,
}

const responseView = {
  id: RESPONSE_ID,
  reviewId: REVIEW_ID,
  responderAccountId: PRO_ACCOUNT_ID,
  body: "Thank you",
  createdAt: AT,
}

function request(audience: "app" | "control" = "app"): FastifyRequest {
  return {
    audience,
    headers: { "user-agent": "vitest" },
    cookies: {
      "__Host-hivorr_app_sid": "session-token",
      "__Host-hivorr_control_sid": "control-session-token",
    },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: `/v1/services/engagements/${ENGAGEMENT_ID}/reviews`,
    method: "POST",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    kycTier: "tier_1",
    email: "user@example.test",
    account: { displayName: "Test User" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const reviews = {
    listEngagementReviews: record("listEngagementReviews", engagementReviews),
    submitReview: record("submitReview", reviewDetail),
    postReviewResponse: record("postReviewResponse", responseView),
    getRatingSummary: record("getRatingSummary", {
      accountId: PRO_ACCOUNT_ID,
      reviewCount: 2,
      ratingAverage: 4.5,
    }),
    moderateReview: record("moderateReview", {
      ...reviewDetail,
      status: "MODERATED",
      moderationReason: "Policy breach",
    }),
  } as unknown as ServicesReviewsService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

  return {
    controller: new ServicesReviewsController(identity, reviews, config),
    calls,
    session,
  }
}

describe("services reviews controller — review and response routes", () => {
  it("lists engagement reviews and rating summaries with session identity", async () => {
    const { controller, calls } = harness()

    const list = await controller.listEngagementReviews(ENGAGEMENT_ID, request())
    expect(list).toMatchObject({ engagementId: ENGAGEMENT_ID, canSubmit: true })
    expect(calls[0]?.method).toBe("listEngagementReviews")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
      context: { audience: "app", environment: "staging" },
    })

    const summary = await controller.getRatingSummary(PRO_ACCOUNT_ID, request())
    expect(summary).toMatchObject({ accountId: PRO_ACCOUNT_ID, reviewCount: 2 })
    expect(calls[1]?.method).toBe("getRatingSummary")
    expect(calls[1]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      revieweeAccountId: PRO_ACCOUNT_ID,
    })
  })

  it("submits a review and rejects unknown or client-authority fields", async () => {
    const { controller, calls } = harness()
    const body = { rating: 5, comment: "Great work" }

    const view = await controller.submitReview(ENGAGEMENT_ID, body, request())
    expect(view).toMatchObject({ id: REVIEW_ID, status: "SUBMITTED" })
    expect(calls[0]?.method).toBe("submitReview")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
      rating: 5,
      comment: "Great work",
    })

    for (const bad of [
      { ...body, engagementId: ENGAGEMENT_ID },
      { ...body, reviewerAccountId: CLIENT_ACCOUNT_ID },
      { ...body, revieweeAccountId: PRO_ACCOUNT_ID },
      { ...body, status: "REVEALED" },
      { ...body, createdAt: AT },
      { ...body, revealedAt: AT },
      { ...body, moderatedAt: AT },
      { ...body, moderationReason: "none" },
      { ...body, response: null },
      { rating: 0 },
      { rating: 6 },
      { rating: 4.5 },
      { rating: 5, comment: "x".repeat(2001) },
    ]) {
      await expect(controller.submitReview(ENGAGEMENT_ID, bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })

  it("posts a review response and rejects client-supplied responder or review fields", async () => {
    const { controller, calls } = harness()
    const body = { body: "Thank you" }

    const view = await controller.postReviewResponse(REVIEW_ID, body, request())
    expect(view).toMatchObject({ id: RESPONSE_ID, reviewId: REVIEW_ID })
    expect(calls[0]?.method).toBe("postReviewResponse")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      reviewId: REVIEW_ID,
      body: "Thank you",
    })

    for (const bad of [
      { ...body, reviewId: REVIEW_ID },
      { ...body, responderAccountId: PRO_ACCOUNT_ID },
      { ...body, createdAt: AT },
      { body: "" },
      { body: "x".repeat(2001) },
    ]) {
      await expect(controller.postReviewResponse(REVIEW_ID, bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })
})

describe("services reviews controller — moderation and rate limits", () => {
  it("parses moderation requests in the control audience and rejects client authority", async () => {
    const { controller, calls } = harness()
    const body = { reason: "Policy breach" }

    const view = await controller.moderateReview(REVIEW_ID, body, request("control"))
    expect(view).toMatchObject({ id: REVIEW_ID, status: "MODERATED" })
    expect(calls[0]?.method).toBe("moderateReview")
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      reviewId: REVIEW_ID,
      reason: "Policy breach",
      context: { audience: "control", environment: "staging" },
    })

    for (const bad of [
      { ...body, status: "MODERATED" },
      { ...body, reviewId: REVIEW_ID },
      { ...body, capability: "admin.dispute.resolve" },
      { reason: "" },
      { reason: "x".repeat(1001) },
    ]) {
      await expect(
        controller.moderateReview(REVIEW_ID, bad, request("control")),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("rate limits repeated review writes per account with Retry-After", async () => {
    const { controller, calls, session } = harness()
    const body = { rating: 5, comment: "Great work" }

    for (let attempt = 0; attempt < 30; attempt += 1) {
      await controller.submitReview(ENGAGEMENT_ID, body, request())
    }
    await expect(controller.submitReview(ENGAGEMENT_ID, body, request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
      headers: { "retry-after": expect.any(String) },
    })

    session.accountId = OTHER_ACCOUNT_ID
    session.userId = OTHER_USER_ID

    await expect(controller.submitReview(ENGAGEMENT_ID, body, request())).resolves.toMatchObject({
      id: REVIEW_ID,
    })
    expect(calls).toHaveLength(31)
  })
})
