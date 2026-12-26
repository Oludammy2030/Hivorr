import { describe, expect, it } from "vitest"

import {
  COMMERCE_RATING_MAX,
  COMMERCE_RATING_MIN,
  COMMERCE_RATING_OUTBOX_EVENT_TYPES,
  COMMERCE_RATING_STATUSES,
  commerceRatingSchema,
  commerceRatingsViewSchema,
  createCommerceRatingRequest,
  createCommerceRatingResponseRequest,
  errandRatingSummarySchema,
  marketRatingSummarySchema,
  moderateCommerceRatingRequest,
} from "@hivorr/shared"

import {
  COMMERCE_RATING_REVEAL_WINDOW_DAYS,
  COMMERCE_RATING_TRANSITIONS,
  CommerceRatingValidationError,
  availableErrandRatingRoles,
  availableOrderRatingRoles,
  canTransitionCommerceRating,
  commerceRatingWindowClosesAt,
  containsDisallowedCommerceRatingContent,
  evaluateCommerceRatingRevealDue,
  isCommerceRatingWindowOpen,
  isValidCommerceRating,
  normaliseCommerceRatingComment,
  normaliseCommerceRatingModerationReason,
  normaliseCommerceRatingResponseBody,
  resolveErrandRatingTarget,
  resolveOrderRatingTarget,
} from "../server/src/domain/commerce-ratings"

const ID = "01900000-0000-7000-8000-000000001001"
const ID2 = "01900000-0000-7000-8000-000000001002"
const AT = "2026-12-24T00:00:00.000Z"
const BUYER = "11111111-1111-4111-8111-111111111111"
const SELLER = "22222222-2222-4222-8222-222222222222"
const RIDER = "33333333-3333-4333-8333-333333333333"
const REQUESTER = "44444444-4444-4444-8444-444444444444"

describe("EP-04 commerce/errand rating domain (D-04-09)", () => {
  it("bounds the integer scale and constrains rating statuses", () => {
    expect(COMMERCE_RATING_MIN).toBe(1)
    expect(COMMERCE_RATING_MAX).toBe(5)
    expect(COMMERCE_RATING_STATUSES).toEqual(["SUBMITTED", "REVEALED", "MODERATED"])
    expect(isValidCommerceRating(1)).toBe(true)
    expect(isValidCommerceRating(5)).toBe(true)
    expect(isValidCommerceRating(0)).toBe(false)
    expect(isValidCommerceRating(6)).toBe(false)
    expect(isValidCommerceRating(3.5)).toBe(false)
    expect(COMMERCE_RATING_TRANSITIONS).toEqual({
      SUBMITTED: ["REVEALED", "MODERATED"],
      REVEALED: ["MODERATED"],
      MODERATED: [],
    })
    expect(canTransitionCommerceRating("SUBMITTED", "REVEALED")).toBe(true)
    expect(canTransitionCommerceRating("REVEALED", "MODERATED")).toBe(true)
    expect(canTransitionCommerceRating("REVEALED", "SUBMITTED")).toBe(false)
    expect(canTransitionCommerceRating("MODERATED", "REVEALED")).toBe(false)
  })

  it("opens a 14-day window from the recorded completion timestamp", () => {
    expect(COMMERCE_RATING_REVEAL_WINDOW_DAYS).toBe(14)
    expect(commerceRatingWindowClosesAt(AT)).toBe("2027-01-07T00:00:00.000Z")
    expect(commerceRatingWindowClosesAt(null)).toBeNull()
    expect(isCommerceRatingWindowOpen({ completedAt: AT, now: AT })).toBe(true)
    expect(
      isCommerceRatingWindowOpen({
        completedAt: AT,
        now: "2027-01-07T00:00:00.000Z",
      }),
    ).toBe(true)
    expect(
      isCommerceRatingWindowOpen({
        completedAt: AT,
        now: "2027-01-07T00:00:00.001Z",
      }),
    ).toBe(false)
    expect(isCommerceRatingWindowOpen({ completedAt: null, now: AT })).toBe(false)
  })

  it("reveals a pair when both submit or the window closes, not before", () => {
    expect(
      evaluateCommerceRatingRevealDue({
        contextStatus: "COMPLETED",
        completedAt: AT,
        counterpartySubmitted: true,
        now: AT,
      }),
    ).toEqual({ due: true, triggerReason: "BOTH_SUBMITTED" })
    expect(
      evaluateCommerceRatingRevealDue({
        contextStatus: "COMPLETED",
        completedAt: AT,
        counterpartySubmitted: false,
        now: "2027-01-07T00:00:00.000Z",
      }),
    ).toEqual({ due: true, triggerReason: "WINDOW_CLOSED" })
    expect(
      evaluateCommerceRatingRevealDue({
        contextStatus: "COMPLETED",
        completedAt: AT,
        counterpartySubmitted: false,
        now: "2027-01-06T23:59:59.999Z",
      }),
    ).toEqual({ due: false, triggerReason: null })
    expect(
      evaluateCommerceRatingRevealDue({
        contextStatus: "DISPUTED",
        completedAt: AT,
        counterpartySubmitted: false,
        now: "2027-02-01T00:00:00.000Z",
      }),
    ).toEqual({ due: false, triggerReason: null })
  })

  it("allows only D-04-09 order rating pairs", () => {
    const base = { buyerAccountId: BUYER, sellerAccountId: SELLER, riderAccountId: RIDER }
    expect(resolveOrderRatingTarget({ ...base, accountId: BUYER, targetRole: "seller" })).toEqual({
      raterRole: "buyer",
      targetAccountId: SELLER,
    })
    expect(resolveOrderRatingTarget({ ...base, accountId: BUYER, targetRole: "rider" })).toEqual({
      raterRole: "buyer",
      targetAccountId: RIDER,
    })
    expect(resolveOrderRatingTarget({ ...base, accountId: SELLER, targetRole: "buyer" })).toEqual({
      raterRole: "seller",
      targetAccountId: BUYER,
    })
    expect(resolveOrderRatingTarget({ ...base, accountId: RIDER, targetRole: "buyer" })).toEqual({
      raterRole: "rider",
      targetAccountId: BUYER,
    })
    for (const invalid of [
      { accountId: SELLER, targetRole: "rider" },
      { accountId: RIDER, targetRole: "seller" },
      { accountId: BUYER, targetRole: "buyer" },
      { accountId: SELLER, targetRole: "requester" },
      { accountId: REQUESTER, targetRole: "seller" },
    ]) {
      expect(() => resolveOrderRatingTarget({ ...base, ...invalid })).toThrow(
        CommerceRatingValidationError,
      )
    }
    expect(() =>
      resolveOrderRatingTarget({
        buyerAccountId: BUYER,
        sellerAccountId: SELLER,
        riderAccountId: null,
        accountId: BUYER,
        targetRole: "rider",
      }),
    ).toThrow(/No rider/)
  })

  it("allows only requester↔rider errand pairs and available roles filter existing ratings", () => {
    const base = { requesterAccountId: REQUESTER, assignedProviderAccountId: RIDER }
    expect(
      resolveErrandRatingTarget({ ...base, accountId: REQUESTER, targetRole: "rider" }),
    ).toEqual({ raterRole: "requester", targetAccountId: RIDER })
    expect(
      resolveErrandRatingTarget({ ...base, accountId: RIDER, targetRole: "requester" }),
    ).toEqual({ raterRole: "rider", targetAccountId: REQUESTER })
    for (const invalid of [
      { accountId: REQUESTER, targetRole: "requester" },
      { accountId: RIDER, targetRole: "rider" },
      { accountId: REQUESTER, targetRole: "seller" },
      { accountId: BUYER, targetRole: "rider" },
    ]) {
      expect(() => resolveErrandRatingTarget({ ...base, ...invalid })).toThrow(
        CommerceRatingValidationError,
      )
    }
    expect(
      availableOrderRatingRoles({
        buyerAccountId: BUYER,
        sellerAccountId: SELLER,
        riderAccountId: RIDER,
        accountId: BUYER,
        existingTargetRoles: ["seller"],
      }),
    ).toEqual(["rider"])
    expect(
      availableOrderRatingRoles({
        buyerAccountId: BUYER,
        sellerAccountId: SELLER,
        riderAccountId: null,
        accountId: SELLER,
        existingTargetRoles: ["buyer"],
      }),
    ).toEqual([])
    expect(
      availableErrandRatingRoles({
        requesterAccountId: REQUESTER,
        assignedProviderAccountId: RIDER,
        accountId: REQUESTER,
        existingTargetRoles: ["rider"],
      }),
    ).toEqual([])
    expect(
      availableErrandRatingRoles({
        requesterAccountId: REQUESTER,
        assignedProviderAccountId: null,
        accountId: REQUESTER,
        existingTargetRoles: [],
      }),
    ).toEqual([])
  })

  it("rejects private evidence, storage links, contact details and addresses in public text", () => {
    expect(normaliseCommerceRatingComment(undefined)).toEqual({ ok: true, value: null })
    expect(normaliseCommerceRatingComment("   ")).toEqual({ ok: true, value: null })
    expect(normaliseCommerceRatingComment("  Fast delivery and careful handling  ")).toEqual({
      ok: true,
      value: "Fast delivery and careful handling",
    })
    for (const bad of [
      "see private-documents/abc",
      "https://storage.example/signed?X-Amz-Signature=x",
      "contact buyer@example.test",
      "call +2348000000000",
      "delivered to 12 Marina Road",
      `market/${ID}/evidence`,
    ]) {
      expect(containsDisallowedCommerceRatingContent(bad), bad).toBe(true)
      const comment = normaliseCommerceRatingComment(bad)
      expect(comment.ok, bad).toBe(false)
      const response = normaliseCommerceRatingResponseBody(bad)
      expect(response.ok, bad).toBe(false)
    }
    expect(normaliseCommerceRatingComment("bad\u0007control").ok).toBe(false)
    expect(normaliseCommerceRatingComment("x".repeat(2001)).ok).toBe(false)
    expect(normaliseCommerceRatingResponseBody("")).toMatchObject({ ok: false })
    expect(normaliseCommerceRatingResponseBody("Thank you for the feedback").ok).toBe(true)
    expect(normaliseCommerceRatingModerationReason("ab").ok).toBe(false)
    expect(normaliseCommerceRatingModerationReason("  abusive language  ")).toEqual({
      ok: true,
      value: "abusive language",
    })
  })

  it("keeps strict D-04-09 contracts for submissions, views and aggregates", () => {
    expect(COMMERCE_RATING_OUTBOX_EVENT_TYPES).toEqual([
      "commerce.rating_submitted",
      "commerce.rating_revealed",
      "commerce.rating_response_posted",
      "commerce.rating_moderated",
    ])
    expect(createCommerceRatingRequest.safeParse({ targetRole: "seller", rating: 4 }).success).toBe(
      true,
    )
    expect(
      createCommerceRatingRequest.safeParse({ targetRole: "seller", rating: 4, evidenceId: ID })
        .success,
    ).toBe(false)
    expect(createCommerceRatingRequest.safeParse({ targetRole: "seller", rating: 6 }).success).toBe(
      false,
    )
    expect(createCommerceRatingResponseRequest.safeParse({ body: "Thanks" }).success).toBe(true)
    expect(
      createCommerceRatingResponseRequest.safeParse({ body: "Thanks", rating: 5 }).success,
    ).toBe(false)
    expect(moderateCommerceRatingRequest.safeParse({ reason: "Abusive language" }).success).toBe(
      true,
    )
    expect(moderateCommerceRatingRequest.safeParse({ reason: "Bad", actor: ID }).success).toBe(
      false,
    )
    expect(
      commerceRatingSchema.safeParse({
        id: ID,
        contextType: "order",
        contextId: ID2,
        raterAccountId: BUYER,
        raterRole: "buyer",
        targetAccountId: SELLER,
        targetRole: "seller",
        rating: 5,
        comment: null,
        status: "SUBMITTED",
        createdAt: AT,
        revealedAt: null,
        moderatedAt: null,
        moderationReason: null,
      }).success,
    ).toBe(true)
    expect(
      commerceRatingsViewSchema.safeParse({
        contextType: "order",
        contextId: ID2,
        contextStatus: "COMPLETED",
        completedAt: AT,
        ratingWindowClosesAt: "2027-01-07T00:00:00.000Z",
        windowOpen: true,
        canSubmit: true,
        availableTargetRoles: ["seller", "rider"],
        myRatings: [],
        receivedRatings: [],
      }).success,
    ).toBe(true)
    expect(
      marketRatingSummarySchema.safeParse({
        accountId: SELLER,
        asSeller: { ratingCount: 0, ratingAverage: null },
        asRider: { ratingCount: 0, ratingAverage: null },
        asBuyer: { ratingCount: 0, ratingAverage: null },
      }).success,
    ).toBe(true)
    expect(
      errandRatingSummarySchema.safeParse({
        accountId: RIDER,
        asRequester: { ratingCount: 0, ratingAverage: null },
        asRider: { ratingCount: 2, ratingAverage: 4.5 },
      }).success,
    ).toBe(true)
  })
})
