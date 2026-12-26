import { describe, expect, it } from "vitest"

import { evaluateReleaseTiming } from "../server/src/domain/ep04-split"
import {
  SplitReleaseValidationError,
  autoReleaseCompletionReason,
  buildHeldOutcomeReleasePostings,
  buildHeldRefundPostings,
  buildReleasedReversalPostings,
  classifyAutoReleaseResult,
  normaliseAutoReleaseReasonCode,
  splitOutcomeReleaseReference,
  splitRefundReference,
  splitReversalReference,
} from "../server/src/modules/finance"
import { canRequesterCancelErrand, refundRouteForCancellation } from "../server/src/modules/errands"
import { canBuyerCancelOrder, canSellerCancelOrder } from "../server/src/modules/market"

const BUYER = "11111111-1111-4111-8111-111111111111"
const SELLER = "22222222-2222-4222-8222-222222222222"
const RIDER = "33333333-3333-4333-8333-333333333333"
const ESCROW = "01900000-0000-7000-8000-000000000902"
const FEE = "01900000-0000-7000-8000-000000000906"
const REF = "01900000-0000-7000-8000-000000000901"

describe("EP-04 cancellation boundary and release timing (D-04-06/D-04-10)", () => {
  it("permits order cancellation only before rider/provider acceptance", () => {
    for (const status of ["PENDING_PAYMENT", "PAID", "ACCEPTED", "READY_FOR_DISPATCH"] as const) {
      expect(canBuyerCancelOrder(status), `buyer ${status}`).toBe(true)
    }
    for (const status of [
      "DISPATCHED",
      "DELIVERED",
      "COMPLETED",
      "CANCELLED",
      "DISPUTED",
      "REFUNDED",
    ] as const) {
      expect(canBuyerCancelOrder(status), `buyer ${status}`).toBe(false)
    }
    for (const status of ["PAID", "ACCEPTED", "READY_FOR_DISPATCH"] as const) {
      expect(canSellerCancelOrder(status), `seller ${status}`).toBe(true)
    }
    for (const status of [
      "PENDING_PAYMENT",
      "DISPATCHED",
      "DELIVERED",
      "COMPLETED",
      "CANCELLED",
      "DISPUTED",
      "REFUNDED",
    ] as const) {
      expect(canSellerCancelOrder(status), `seller ${status}`).toBe(false)
    }
  })

  it("permits errand cancellation only before provider acceptance and records the route", () => {
    expect(canRequesterCancelErrand("DRAFT")).toBe(true)
    expect(canRequesterCancelErrand("SUBMITTED")).toBe(true)
    for (const status of [
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
      "COMPLETED",
      "CANCELLED",
      "DISPUTED",
      "REFUNDED",
    ] as const) {
      expect(canRequesterCancelErrand(status), status).toBe(false)
    }
    expect(refundRouteForCancellation("DRAFT")).toBe("NOT_REQUIRED")
    expect(refundRouteForCancellation("SUBMITTED")).toBe("FULL_REFUND")
    expect(() => refundRouteForCancellation("ASSIGNED")).toThrow()
  })

  it("treats exactly 48 hours after delivery as due and blocks on an open dispute", () => {
    const delivered = "2026-12-20T00:00:00.000Z"
    const before = evaluateReleaseTiming({
      deliveredAt: delivered,
      confirmedAt: null,
      disputeOpen: false,
      now: "2026-12-21T23:59:59.999Z",
    })
    expect(before).toEqual({
      eligible: false,
      reason: "AWAITING_WINDOW",
      autoReleaseAt: "2026-12-22T00:00:00.000Z",
    })
    const at = evaluateReleaseTiming({
      deliveredAt: delivered,
      confirmedAt: null,
      disputeOpen: false,
      now: "2026-12-22T00:00:00.000Z",
    })
    expect(at).toEqual({
      eligible: true,
      reason: "AUTO_RELEASE_DUE",
      autoReleaseAt: "2026-12-22T00:00:00.000Z",
    })
    const after = evaluateReleaseTiming({
      deliveredAt: delivered,
      confirmedAt: null,
      disputeOpen: false,
      now: "2026-12-24T00:00:00.000Z",
    })
    expect(after.eligible).toBe(true)
    expect(after.reason).toBe("AUTO_RELEASE_DUE")

    expect(
      evaluateReleaseTiming({
        deliveredAt: delivered,
        confirmedAt: null,
        disputeOpen: true,
        now: "2026-12-24T00:00:00.000Z",
      }),
    ).toEqual({ eligible: false, reason: "DISPUTE_OPEN", autoReleaseAt: null })

    expect(
      evaluateReleaseTiming({
        deliveredAt: delivered,
        confirmedAt: "2026-12-20T01:00:00.000Z",
        disputeOpen: false,
        now: "2026-12-20T02:00:00.000Z",
      }),
    ).toEqual({ eligible: true, reason: "CONFIRMED", autoReleaseAt: null })
    expect(
      evaluateReleaseTiming({
        deliveredAt: null,
        confirmedAt: null,
        disputeOpen: false,
        now: "2026-12-24T00:00:00.000Z",
      }).reason,
    ).toBe("AWAITING_COMPLETION")
  })
})

describe("EP-04 refund/reversal pure postings (D-04-06)", () => {
  it("builds balanced held refund postings and rejects invalid input", () => {
    expect(
      buildHeldRefundPostings({
        currency: "NGN",
        activityId: "market.buy",
        buyerWalletAccountId: BUYER,
        escrowAccountId: ESCROW,
        amount: "25700.0000",
      }),
    ).toEqual([
      {
        accountId: BUYER,
        direction: "debit",
        amount: "25700.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
      {
        accountId: ESCROW,
        direction: "credit",
        amount: "25700.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
    ])
    expect(() =>
      buildHeldRefundPostings({
        currency: "NGN",
        activityId: "market.buy",
        buyerWalletAccountId: BUYER,
        escrowAccountId: ESCROW,
        amount: "0.0000",
      }),
    ).toThrow(SplitReleaseValidationError)
    expect(() =>
      buildHeldRefundPostings({
        currency: "USD",
        activityId: "market.buy",
        buyerWalletAccountId: BUYER,
        escrowAccountId: ESCROW,
        amount: "1.0000",
      }),
    ).toThrow(SplitReleaseValidationError)
  })

  it("builds balanced held outcome payout postings with zero legs omitted", () => {
    const postings = buildHeldOutcomeReleasePostings({
      currency: "NGN",
      activityId: "market.buy",
      escrowAccountId: ESCROW,
      sellerWalletAccountId: SELLER,
      riderWalletAccountId: RIDER,
      feeRevenueAccountId: FEE,
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
    })
    expect(postings).toEqual([
      {
        accountId: SELLER,
        direction: "debit",
        amount: "15000.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
      {
        accountId: RIDER,
        direction: "debit",
        amount: "4000.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
      {
        accountId: FEE,
        direction: "debit",
        amount: "1000.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
      {
        accountId: ESCROW,
        direction: "credit",
        amount: "20000.0000",
        currency: "NGN",
        activityId: "market.buy",
      },
    ])
    const debits = postings
      .filter((posting) => posting.direction === "debit")
      .reduce((sum, posting) => sum + BigInt(posting.amount.replace(".", "")), 0n)
    const credits = postings
      .filter((posting) => posting.direction === "credit")
      .reduce((sum, posting) => sum + BigInt(posting.amount.replace(".", "")), 0n)
    expect(debits).toBe(credits)

    const errand = buildHeldOutcomeReleasePostings({
      currency: "NGN",
      activityId: "errands.request",
      escrowAccountId: ESCROW,
      riderWalletAccountId: RIDER,
      feeRevenueAccountId: FEE,
      sellerPayout: "0.0000",
      riderPayout: "0.0000",
      platformFee: "140.0000",
    })
    expect(errand).toHaveLength(2)
    expect(errand[0]?.accountId).toBe(FEE)

    expect(() =>
      buildHeldOutcomeReleasePostings({
        currency: "NGN",
        activityId: "market.buy",
        escrowAccountId: ESCROW,
        sellerWalletAccountId: null,
        sellerPayout: "10.0000",
        riderPayout: "0.0000",
        platformFee: "0.0000",
      }),
    ).toThrow(SplitReleaseValidationError)
    expect(() =>
      buildHeldOutcomeReleasePostings({
        currency: "NGN",
        activityId: "market.buy",
        escrowAccountId: ESCROW,
        sellerPayout: "0.0000",
        riderPayout: "0.0000",
        platformFee: "0.0000",
      }),
    ).toThrow(SplitReleaseValidationError)
  })

  it("mirrors a released split exactly when building reversal postings", () => {
    const source = [
      {
        accountId: SELLER,
        direction: "debit" as const,
        amount: "23750.0000",
        currency: "NGN",
        activityId: "market.buy" as const,
      },
      {
        accountId: RIDER,
        direction: "debit" as const,
        amount: "560.0000",
        currency: "NGN",
        activityId: "market.buy" as const,
      },
      {
        accountId: FEE,
        direction: "debit" as const,
        amount: "1390.0000",
        currency: "NGN",
        activityId: "market.buy" as const,
      },
      {
        accountId: ESCROW,
        direction: "credit" as const,
        amount: "25700.0000",
        currency: "NGN",
        activityId: "market.buy" as const,
      },
    ]
    const reversed = buildReleasedReversalPostings({
      currency: "NGN",
      activityId: "market.buy",
      postings: source,
    })
    expect(reversed).toEqual(
      source.map((posting) => ({
        ...posting,
        direction: posting.direction === "debit" ? "credit" : "debit",
      })),
    )
    expect(() =>
      buildReleasedReversalPostings({
        currency: "NGN",
        activityId: "errands.request",
        postings: source,
      }),
    ).toThrow(SplitReleaseValidationError)
    expect(() =>
      buildReleasedReversalPostings({
        currency: "USD",
        activityId: "market.buy",
        postings: source,
      }),
    ).toThrow(SplitReleaseValidationError)
    expect(() =>
      buildReleasedReversalPostings({
        currency: "NGN",
        activityId: "market.buy",
        postings: source.slice(0, 1),
      }),
    ).toThrow(SplitReleaseValidationError)
  })

  it("uses deterministic prefixed references within ledger length limits", () => {
    for (const [activityId, prefix] of [
      ["market.buy", "ORD"],
      ["errands.request", "ERR"],
    ] as const) {
      expect(splitRefundReference(activityId, REF)).toBe(`${prefix}-REF-${REF}`)
      expect(splitReversalReference(activityId, REF)).toBe(`${prefix}-REV-${REF}`)
      expect(splitOutcomeReleaseReference(activityId, REF)).toBe(`${prefix}-OUT-${REF}`)
      expect(splitRefundReference(activityId, REF).length).toBeLessThanOrEqual(64)
    }
  })
})

describe("EP-04 auto-release outcome classification", () => {
  it("distinguishes released, permanent skip and backoff retry outcomes", () => {
    expect(classifyAutoReleaseResult({ released: true, reasonCode: "AUTO_RELEASE_DUE" })).toBe(
      "released",
    )
    for (const reasonCode of [
      "ALREADY_TERMINAL",
      "AWAITING_WINDOW",
      "AWAITING_COMPLETION",
      "NOT_FUNDED",
      "DISPUTE_OPEN",
      "ORDER_NOT_FOUND",
      "ERRAND_NOT_FOUND",
    ]) {
      expect(classifyAutoReleaseResult({ released: false, reasonCode }), reasonCode).toBe("skip")
    }
    for (const reasonCode of [
      "PAYEE_NOT_ELIGIBLE",
      "CONFIGURATION_MISSING",
      "ESCROW_NOT_HELD",
      null,
    ]) {
      expect(classifyAutoReleaseResult({ released: false, reasonCode }), String(reasonCode)).toBe(
        "retry",
      )
    }
    expect(normaliseAutoReleaseReasonCode("bad reason!", "RELEASE_DENIED")).toBe("BAD_REASON_")
    expect(normaliseAutoReleaseReasonCode(null, "AUTO_RELEASE_DUE")).toBe("AUTO_RELEASE_DUE")
    expect(autoReleaseCompletionReason({ released: true, reasonCode: null }, "released")).toBe(
      "RELEASED",
    )
    expect(autoReleaseCompletionReason({ released: false, reasonCode: null }, "retry")).toBe(
      "RELEASE_DENIED",
    )
  })
})
