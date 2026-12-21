import { describe, expect, it } from "vitest"

import {
  DISPUTABLE_MILESTONE_STATUSES,
  SERVICE_DISPUTE_TRANSITIONS,
  ServiceDisputeValidationError,
  canTransitionServiceDispute,
  isDisputableMilestoneStatus,
  normaliseServiceDisputeOutcome,
  outcomeEscrowState,
  outcomeMilestoneStatus,
} from "../server/src/modules/services/domain/disputes"

describe("services dispute procedural transitions", () => {
  it("keeps only the EP-02 procedural statuses and transitions", () => {
    expect(Object.keys(SERVICE_DISPUTE_TRANSITIONS).sort()).toEqual([
      "AWAITING_EVIDENCE",
      "OPENED",
      "UNDER_REVIEW",
    ])
    expect(canTransitionServiceDispute("OPENED", "UNDER_REVIEW")).toBe(true)
    expect(canTransitionServiceDispute("OPENED", "AWAITING_EVIDENCE")).toBe(true)
    expect(canTransitionServiceDispute("UNDER_REVIEW", "AWAITING_EVIDENCE")).toBe(true)
    expect(canTransitionServiceDispute("AWAITING_EVIDENCE", "UNDER_REVIEW")).toBe(true)
    expect(canTransitionServiceDispute("UNDER_REVIEW", "OPENED")).toBe(false)
    expect(canTransitionServiceDispute("OPENED", "OPENED")).toBe(true)
  })

  it("allows disputes only on held-funded milestone states", () => {
    expect(DISPUTABLE_MILESTONE_STATUSES).toEqual([
      "FUNDED",
      "SUBMITTED",
      "REVISION_REQUESTED",
      "APPROVED",
      "REJECTED",
    ])
    expect(isDisputableMilestoneStatus("FUNDED")).toBe(true)
    expect(isDisputableMilestoneStatus("SUBMITTED")).toBe(true)
    expect(isDisputableMilestoneStatus("APPROVED")).toBe(true)
    expect(isDisputableMilestoneStatus("PENDING_FUNDING")).toBe(false)
    expect(isDisputableMilestoneStatus("RELEASED")).toBe(false)
    expect(isDisputableMilestoneStatus("DISPUTED")).toBe(false)
    expect(isDisputableMilestoneStatus("PARTIALLY_RELEASED")).toBe(false)
  })
})

describe("services dispute BD-D03 outcome split", () => {
  it("derives full release and full refund splits from the disputed amount", () => {
    expect(
      normaliseServiceDisputeOutcome({
        outcome: "RELEASE_TO_PROVIDER",
        disputedAmount: "5000.0000",
      }),
    ).toMatchObject({
      outcome: "RELEASE_TO_PROVIDER",
      releaseAmount: "5000.0000",
      refundAmount: "0.0000",
      releaseMinor: 50_000_000n,
      refundMinor: 0n,
    })
    expect(
      normaliseServiceDisputeOutcome({
        outcome: "REFUND_TO_CLIENT",
        disputedAmount: "5000.0000",
      }),
    ).toMatchObject({
      outcome: "REFUND_TO_CLIENT",
      releaseAmount: "0.0000",
      refundAmount: "5000.0000",
    })
    expect(
      normaliseServiceDisputeOutcome({
        outcome: "RELEASE_TO_PROVIDER",
        disputedAmount: "5000.0000",
        releaseAmount: "5000.0000",
        refundAmount: "0",
      }),
    ).toMatchObject({ releaseAmount: "5000.0000", refundAmount: "0.0000" })
  })

  it("accepts an exact partial split and rejects malformed or mismatched splits", () => {
    expect(
      normaliseServiceDisputeOutcome({
        outcome: "PARTIAL_RELEASE_REFUND",
        disputedAmount: "5000.0000",
        releaseAmount: "2000.0000",
        refundAmount: "3000.0000",
      }),
    ).toMatchObject({
      outcome: "PARTIAL_RELEASE_REFUND",
      releaseAmount: "2000.0000",
      refundAmount: "3000.0000",
    })

    for (const bad of [
      { outcome: "PARTIAL_RELEASE_REFUND" as const, disputedAmount: "5000.0000" },
      {
        outcome: "PARTIAL_RELEASE_REFUND" as const,
        disputedAmount: "5000.0000",
        releaseAmount: "0.0000",
        refundAmount: "5000.0000",
      },
      {
        outcome: "PARTIAL_RELEASE_REFUND" as const,
        disputedAmount: "5000.0000",
        releaseAmount: "2000.0000",
        refundAmount: "2999.9999",
      },
      {
        outcome: "RELEASE_TO_PROVIDER" as const,
        disputedAmount: "5000.0000",
        releaseAmount: "4999.0000",
      },
      {
        outcome: "REFUND_TO_CLIENT" as const,
        disputedAmount: "5000.0000",
        refundAmount: "4000.0000",
      },
    ]) {
      expect(() => normaliseServiceDisputeOutcome(bad)).toThrow(ServiceDisputeValidationError)
    }
  })

  it("rejects an invalid disputed amount and maps outcomes to milestone and escrow states", () => {
    expect(() =>
      normaliseServiceDisputeOutcome({
        outcome: "RELEASE_TO_PROVIDER",
        disputedAmount: "0.0000",
      }),
    ).toThrow(ServiceDisputeValidationError)

    expect(outcomeMilestoneStatus("RELEASE_TO_PROVIDER")).toBe("RELEASED")
    expect(outcomeMilestoneStatus("REFUND_TO_CLIENT")).toBe("REFUNDED")
    expect(outcomeMilestoneStatus("PARTIAL_RELEASE_REFUND")).toBe("PARTIALLY_RELEASED")
    expect(outcomeEscrowState(1n)).toBe("released")
    expect(outcomeEscrowState(0n)).toBe("refunded")
  })
})
