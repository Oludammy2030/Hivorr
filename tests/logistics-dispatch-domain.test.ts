import { DISPATCH_EXCLUSION_REASONS, type DispatchCandidateInput } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  EP04_DISPATCH_ORDER,
  compareDispatchCandidates,
  evaluateDispatchCandidate,
  rankDispatch,
} from "../server/src/domain/ep04-dispatch"
import {
  canTransitionAssignment,
  evaluateProviderAcceptanceEligibility,
  isAssignmentContextType,
  isKnownAssignmentStatus,
  isRequestDispatchEligible,
  providerServiceAreaMatches,
  providerTransportMatches,
} from "../server/src/modules/logistics"

const ID_A = "01900000-0000-7000-8000-000000000001"
const ID_B = "01900000-0000-7000-8000-000000000002"

function eligibleCandidate(
  providerAccountId: string,
  overrides: Partial<DispatchCandidateInput> = {},
): DispatchCandidateInput {
  return {
    providerAccountId,
    distanceMetres: 1_000,
    withinRadius: true,
    serviceAreaMatch: true,
    transportMatch: true,
    providerProfileActive: true,
    providerAvailable: true,
    accountActive: true,
    activityActive: true,
    identityApproved: true,
    logisticsApproved: true,
    kycEligible: true,
    payoutDestinationVerified: true,
    hasActiveAssignment: false,
    isRequesterAccount: false,
    requestEligible: true,
    ...overrides,
  }
}

describe("logistics dispatch and assignment domain", () => {
  it("allows only the approved assignment lifecycle transitions", () => {
    expect(canTransitionAssignment("OFFERED", "ACCEPTED")).toBe(true)
    expect(canTransitionAssignment("OFFERED", "CANCELLED")).toBe(true)
    expect(canTransitionAssignment("OFFERED", "EXPIRED")).toBe(true)
    expect(canTransitionAssignment("ACCEPTED", "IN_PROGRESS")).toBe(true)
    expect(canTransitionAssignment("ACCEPTED", "CANCELLED")).toBe(true)
    expect(canTransitionAssignment("IN_PROGRESS", "COMPLETED")).toBe(true)
    expect(canTransitionAssignment("OFFERED", "COMPLETED")).toBe(false)
    expect(canTransitionAssignment("EXPIRED", "ACCEPTED")).toBe(false)
    expect(canTransitionAssignment("CANCELLED", "ACCEPTED")).toBe(false)
    expect(canTransitionAssignment("COMPLETED", "CANCELLED")).toBe(false)
    expect(canTransitionAssignment("ACCEPTED", "ACCEPTED")).toBe(true)
  })

  it("guards assignment context types and statuses", () => {
    expect(isAssignmentContextType("order")).toBe(true)
    expect(isAssignmentContextType("errand")).toBe(true)
    expect(isAssignmentContextType("delivery")).toBe(false)
    for (const status of [
      "OFFERED",
      "ACCEPTED",
      "IN_PROGRESS",
      "COMPLETED",
      "CANCELLED",
      "EXPIRED",
    ]) {
      expect(isKnownAssignmentStatus(status)).toBe(true)
    }
    expect(isKnownAssignmentStatus("PENDING")).toBe(false)
  })

  it("matches service areas and transport using normalized pool-safe tokens", () => {
    expect(providerServiceAreaMatches("Lagos Island", ["Lekki, Lagos"])).toBe(true)
    expect(providerServiceAreaMatches("  LAGOS  mainland ", ["lagos, lagos"])).toBe(true)
    expect(providerServiceAreaMatches("Ｌａｇｏｓ", ["Lagos, Lagos"])).toBe(true)
    expect(providerServiceAreaMatches("Abuja", ["Lagos, Lagos"])).toBe(false)
    expect(providerServiceAreaMatches("A", ["Lagos"])).toBe(false)
    expect(providerServiceAreaMatches("", ["Lagos"])).toBe(false)
    expect(providerServiceAreaMatches(null, ["Lagos"])).toBe(false)
    expect(providerServiceAreaMatches("Lagos", [])).toBe(false)

    for (const transport of ["MOTORCYCLE", "BICYCLE", "CAR", "VAN", "TRUCK", "OTHER"]) {
      expect(providerTransportMatches(transport)).toBe(true)
    }
    expect(providerTransportMatches("DRONE")).toBe(false)
    expect(providerTransportMatches(null)).toBe(false)
  })

  it("requires a dispatch-eligible, unassigned request context", () => {
    expect(isRequestDispatchEligible("order", "READY_FOR_DISPATCH", null)).toBe(true)
    expect(isRequestDispatchEligible("order", "PAID", null)).toBe(false)
    expect(isRequestDispatchEligible("order", "DISPATCHED", null)).toBe(false)
    expect(isRequestDispatchEligible("order", "READY_FOR_DISPATCH", ID_A)).toBe(false)
    expect(isRequestDispatchEligible("errand", "SUBMITTED", null)).toBe(true)
    expect(isRequestDispatchEligible("errand", "DRAFT", null)).toBe(false)
    expect(isRequestDispatchEligible("errand", "ASSIGNED", null)).toBe(false)
    expect(isRequestDispatchEligible("errand", "SUBMITTED", ID_A)).toBe(false)
  })

  it("maps acceptance eligibility flags to deterministic exclusion reasons", () => {
    expect(
      evaluateProviderAcceptanceEligibility({
        activityActive: true,
        identityApproved: true,
        logisticsApproved: true,
        kycEligible: true,
        payoutDestinationVerified: true,
      }),
    ).toEqual({ eligible: true, exclusionReasons: [] })
    expect(
      evaluateProviderAcceptanceEligibility({
        activityActive: false,
        identityApproved: false,
        logisticsApproved: false,
        kycEligible: false,
        payoutDestinationVerified: false,
      }),
    ).toEqual({
      eligible: false,
      exclusionReasons: [
        "ACTIVITY_INACTIVE",
        "IDENTITY_NOT_APPROVED",
        "LOGISTICS_NOT_APPROVED",
        "KYC_REQUIRED",
        "PAYOUT_DESTINATION_REQUIRED",
      ],
    })
  })

  it("ranks deterministically by distance then UUID regardless of candidate order", () => {
    expect(EP04_DISPATCH_ORDER).toEqual(["distanceMetres", "providerAccountId"])
    const nearB = eligibleCandidate(ID_B, { distanceMetres: 500 })
    const nearA = eligibleCandidate(ID_A, { distanceMetres: 500 })
    const far = eligibleCandidate("01900000-0000-7000-8000-000000000003", {
      distanceMetres: 900,
    })
    const busy = eligibleCandidate("01900000-0000-7000-8000-000000000004", {
      distanceMetres: 100,
      providerAvailable: false,
    })

    const forward = rankDispatch({ candidates: [nearB, busy, nearA, far] })
    const reversed = rankDispatch({ candidates: [far, nearA, busy, nearB] })
    expect(reversed).toEqual(forward)
    expect(forward.ranked).toEqual([
      { providerAccountId: ID_A, rank: 1, distanceMetres: 500 },
      { providerAccountId: ID_B, rank: 2, distanceMetres: 500 },
      { providerAccountId: "01900000-0000-7000-8000-000000000003", rank: 3, distanceMetres: 900 },
    ])
    expect(forward.excluded).toEqual([
      {
        providerAccountId: "01900000-0000-7000-8000-000000000004",
        eligible: false,
        exclusionReasons: ["PROVIDER_UNAVAILABLE"],
      },
    ])
    expect(compareDispatchCandidates(nearA, nearB)).toBeLessThan(0)
    expect(compareDispatchCandidates(far, nearA)).toBeGreaterThan(0)
  })

  it("reports every exclusion reason in the approved order and ignores candidate order", () => {
    const excluded = eligibleCandidate(ID_A, {
      requestEligible: false,
      isRequesterAccount: true,
      hasActiveAssignment: true,
      accountActive: false,
      activityActive: false,
      identityApproved: false,
      logisticsApproved: false,
      kycEligible: false,
      payoutDestinationVerified: false,
      providerProfileActive: false,
      providerAvailable: false,
      serviceAreaMatch: false,
      transportMatch: false,
      withinRadius: false,
    })
    expect(evaluateDispatchCandidate(excluded).exclusionReasons).toEqual(DISPATCH_EXCLUSION_REASONS)
    const result = rankDispatch({ candidates: [excluded, eligibleCandidate(ID_B)] })
    expect(result.ranked.map((entry) => entry.providerAccountId)).toEqual([ID_B])
    expect(result.excluded[0]?.exclusionReasons).toEqual(DISPATCH_EXCLUSION_REASONS)
  })
})
