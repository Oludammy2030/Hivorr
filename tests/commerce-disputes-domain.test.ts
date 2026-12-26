import { describe, expect, it } from "vitest"

import {
  COMMERCE_DISPUTE_OUTCOMES,
  commerceDisputeSchema,
  listCommerceDisputesQuerySchema,
  requestCommerceDisputeOutcomeRequest,
} from "@hivorr/shared"

import {
  CommerceDisputeValidationError,
  DISPUTABLE_ERRAND_STATUSES,
  DISPUTABLE_ORDER_STATUSES,
  canTransitionCommerceDispute,
  isDisputableErrandStatus,
  isDisputableOrderStatus,
  normaliseCommerceDisputeOutcome,
  outcomeActivityStatus,
} from "../server/src/domain/commerce-dispute"

const ID = "01900000-0000-7000-8000-000000000801"
const AT = "2026-12-24T00:00:00.000Z"

describe("EP-04 commerce/errand dispute domain", () => {
  it("limits procedural transitions to the three approved states", () => {
    expect(canTransitionCommerceDispute("OPENED", "UNDER_REVIEW")).toBe(true)
    expect(canTransitionCommerceDispute("OPENED", "AWAITING_EVIDENCE")).toBe(true)
    expect(canTransitionCommerceDispute("UNDER_REVIEW", "AWAITING_EVIDENCE")).toBe(true)
    expect(canTransitionCommerceDispute("AWAITING_EVIDENCE", "UNDER_REVIEW")).toBe(true)
    expect(canTransitionCommerceDispute("UNDER_REVIEW", "OPENED")).toBe(false)
    expect(canTransitionCommerceDispute("OPENED", "OPENED")).toBe(true)
  })

  it("uses the D-04-06/10 eligibility sets for held-escrow disputes", () => {
    expect(DISPUTABLE_ORDER_STATUSES).toEqual([
      "PAID",
      "ACCEPTED",
      "READY_FOR_DISPATCH",
      "DISPATCHED",
      "DELIVERED",
    ])
    expect(DISPUTABLE_ERRAND_STATUSES).toEqual([
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
      "COMPLETED",
    ])
    expect(isDisputableOrderStatus("PENDING_PAYMENT")).toBe(false)
    expect(isDisputableOrderStatus("CANCELLED")).toBe(false)
    expect(isDisputableErrandStatus("SUBMITTED")).toBe(false)
    expect(isDisputableErrandStatus("DELIVERED")).toBe(true)
  })

  it("derives full release and full refund without accepting client allocation", () => {
    expect(
      normaliseCommerceDisputeOutcome({
        activityId: "market.buy",
        outcome: "FULL_RELEASE",
        disputedAmount: "25700.0000",
      }),
    ).toMatchObject({
      outcome: "FULL_RELEASE",
      releaseAmount: "25700.0000",
      refundAmount: "0.0000",
      buyerRefund: "0.0000",
      sellerPayout: "0.0000",
      riderPayout: "0.0000",
      platformFee: "0.0000",
    })
    expect(
      normaliseCommerceDisputeOutcome({
        activityId: "errands.request",
        outcome: "FULL_REFUND",
        disputedAmount: "700.0000",
      }),
    ).toMatchObject({
      outcome: "FULL_REFUND",
      releaseAmount: "0.0000",
      refundAmount: "700.0000",
      buyerRefund: "700.0000",
    })
    expect(() =>
      normaliseCommerceDisputeOutcome({
        activityId: "market.buy",
        outcome: "FULL_RELEASE",
        disputedAmount: "25700.0000",
        buyerRefund: "1.0000",
      }),
    ).toThrow(CommerceDisputeValidationError)
    expect(() =>
      normaliseCommerceDisputeOutcome({
        activityId: "market.buy",
        outcome: "FULL_REFUND",
        disputedAmount: "25700.0000",
        platformFee: "0.0000",
      }),
    ).toThrow(CommerceDisputeValidationError)
  })

  it("conserves partial split/refund legs and forbids errand seller payouts", () => {
    const partial = normaliseCommerceDisputeOutcome({
      activityId: "market.buy",
      outcome: "PARTIAL_REFUND",
      disputedAmount: "25700.0000",
      buyerRefund: "5700.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
    })
    expect(partial).toMatchObject({
      releaseAmount: "20000.0000",
      refundAmount: "5700.0000",
      buyerRefund: "5700.0000",
      sellerPayout: "15000.0000",
      riderPayout: "4000.0000",
      platformFee: "1000.0000",
    })
    expect(
      normaliseCommerceDisputeOutcome({
        activityId: "errands.request",
        outcome: "PARTIAL_REFUND",
        disputedAmount: "700.0000",
        buyerRefund: "100.0000",
        sellerPayout: "0.0000",
        riderPayout: "500.0000",
        platformFee: "100.0000",
      }),
    ).toMatchObject({ releaseAmount: "600.0000", refundAmount: "100.0000" })

    const invalid = [
      {
        activityId: "market.buy" as const,
        disputedAmount: "25700.0000",
        legs: { buyerRefund: "5700.0000", sellerPayout: "15000.0000", riderPayout: "4000.0000" },
      },
      {
        activityId: "market.buy" as const,
        disputedAmount: "25700.0000",
        legs: {
          buyerRefund: "5700.0000",
          sellerPayout: "15001.0000",
          riderPayout: "4000.0000",
          platformFee: "1000.0000",
        },
      },
      {
        activityId: "market.buy" as const,
        disputedAmount: "25700.0000",
        legs: {
          buyerRefund: "0.0000",
          sellerPayout: "25700.0000",
          riderPayout: "0.0000",
          platformFee: "0.0000",
        },
      },
      {
        activityId: "market.buy" as const,
        disputedAmount: "25700.0000",
        legs: {
          buyerRefund: "25700.0000",
          sellerPayout: "0.0000",
          riderPayout: "0.0000",
          platformFee: "0.0000",
        },
      },
      {
        activityId: "errands.request" as const,
        disputedAmount: "700.0000",
        legs: {
          buyerRefund: "100.0000",
          sellerPayout: "300.0000",
          riderPayout: "300.0000",
          platformFee: "0.0000",
        },
      },
      {
        activityId: "market.buy" as const,
        disputedAmount: "25700.0000",
        legs: {
          buyerRefund: "5700.0000",
          sellerPayout: "0.0000",
          riderPayout: "0.0000",
          platformFee: "0.0000",
        },
      },
    ]
    for (const item of invalid) {
      expect(() =>
        normaliseCommerceDisputeOutcome({
          activityId: item.activityId,
          outcome: "PARTIAL_REFUND",
          disputedAmount: item.disputedAmount,
          ...item.legs,
        }),
      ).toThrow(CommerceDisputeValidationError)
    }
  })

  it("maps outcomes to the terminal activity status", () => {
    expect(COMMERCE_DISPUTE_OUTCOMES).toEqual(["FULL_RELEASE", "FULL_REFUND", "PARTIAL_REFUND"])
    expect(outcomeActivityStatus("FULL_RELEASE")).toBe("COMPLETED")
    expect(outcomeActivityStatus("PARTIAL_REFUND")).toBe("COMPLETED")
    expect(outcomeActivityStatus("FULL_REFUND")).toBe("REFUNDED")
  })

  it("keeps the shared contract strict", () => {
    expect(
      commerceDisputeSchema.safeParse({
        id: ID,
        reference: "DSP-0001",
        caseId: ID,
        caseReference: "CASE-0001",
        caseStatus: "OPENED",
        activityId: "market.buy",
        activityRef: ID,
        escrowId: ID,
        deliveryId: null,
        openedByAccountId: ID,
        respondentAccountId: ID,
        currency: "NGN",
        disputedAmount: "25700.0000",
        status: "OPENED",
        outcome: null,
        releaseAmount: null,
        refundAmount: null,
        createdAt: AT,
        updatedAt: AT,
        resolvedAt: null,
      }).success,
    ).toBe(true)
    expect(
      commerceDisputeSchema.safeParse({
        id: ID,
        reference: "DSP-0001",
        caseId: ID,
        caseReference: "CASE-0001",
        caseStatus: "OPENED",
        activityId: "market.buy",
        activityRef: ID,
        escrowId: ID,
        deliveryId: null,
        openedByAccountId: ID,
        respondentAccountId: ID,
        currency: "NGN",
        disputedAmount: "25700.0000",
        status: "RESOLVED",
        outcome: null,
        releaseAmount: null,
        refundAmount: null,
        createdAt: AT,
        updatedAt: AT,
        resolvedAt: null,
      }).success,
    ).toBe(false)
    expect(
      requestCommerceDisputeOutcomeRequest.safeParse({
        outcome: "FULL_RELEASE",
        reason: "Full release outcome",
        refundAmount: "1.0000",
      }).success,
    ).toBe(false)
    expect(
      requestCommerceDisputeOutcomeRequest.safeParse({
        outcome: "PARTIAL_REFUND",
        reason: "Partial refund outcome",
        buyerRefund: "5700.0000",
      }).success,
    ).toBe(false)
    expect(listCommerceDisputesQuerySchema.parse({ limit: "25", status: "UNDER_REVIEW" })).toEqual({
      limit: 25,
      status: "UNDER_REVIEW",
    })
  })
})
