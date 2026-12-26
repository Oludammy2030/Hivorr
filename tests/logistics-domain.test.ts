import { DISPATCH_EXCLUSION_REASONS, SHARED_REQUEST_POOL_KINDS } from "@hivorr/shared"
import { describe, expect, it } from "vitest"

import {
  LogisticsValidationError,
  comparePoolItems,
  containsControlCharacters,
  containsPrivateReference,
  encodeRequestPoolCursor,
  evaluateProviderAcceptanceEligibility,
  evaluateProviderPoolVisibility,
  isApprovedLaneState,
  isKnownDispatchExclusionReason,
  isSharedRequestPoolKind,
  isUuid,
  normaliseProviderAvailability,
  normaliseProviderDisplayName,
  normaliseProviderServiceArea,
  normaliseProviderTransportType,
  parseRequestPoolCursor,
} from "../server/src/modules/logistics"

const ID_A = "01900000-0000-7000-8000-000000000001"
const ID_B = "01900000-0000-7000-8000-000000000002"
const NOW = "2026-12-23T00:00:00.000Z"

describe("logistics provider domain", () => {
  it("normalises provider profile fields and rejects unsafe text", () => {
    expect(normaliseProviderDisplayName("  Kemi Adisa  ")).toBe("Kemi Adisa")
    expect(normaliseProviderServiceArea("  Lagos Island  ")).toBe("Lagos Island")
    expect(normaliseProviderTransportType("MOTORCYCLE")).toBe("MOTORCYCLE")
    expect(normaliseProviderAvailability("BUSY")).toBe("BUSY")
    expect(normaliseProviderAvailability("OFFLINE")).toBe("OFFLINE")

    for (const bad of [
      "",
      "K",
      "K".repeat(121),
      "Kemi\u0000Adisa",
      "private-documents/kyc/1.pdf",
      "X-Amz-Signature=abc",
    ]) {
      expect(() => normaliseProviderDisplayName(bad), bad).toThrow(LogisticsValidationError)
    }
    for (const bad of ["", "A", "S".repeat(201), "bad\u0001area", "private-documents/kyc/1.pdf"]) {
      expect(() => normaliseProviderServiceArea(bad), bad).toThrow(LogisticsValidationError)
    }
    for (const bad of ["BIKE", "motorcycle", "", "TRUCK "]) {
      expect(() => normaliseProviderTransportType(bad), JSON.stringify(bad)).toThrow(
        LogisticsValidationError,
      )
    }
    for (const bad of ["ONLINE", "available", ""]) {
      expect(() => normaliseProviderAvailability(bad), JSON.stringify(bad)).toThrow(
        LogisticsValidationError,
      )
    }
    expect(isUuid(ID_A)).toBe(true)
    expect(isUuid("not-a-uuid")).toBe(false)
    expect(containsControlCharacters("bad\u0000text")).toBe(true)
    expect(containsControlCharacters("normal text")).toBe(false)
    expect(containsPrivateReference("private-documents/x")).toBe(true)
    expect(containsPrivateReference("Lagos Island")).toBe(false)
    expect(isSharedRequestPoolKind("delivery")).toBe(true)
    expect(isSharedRequestPoolKind("errand")).toBe(true)
    expect(isSharedRequestPoolKind("parcel")).toBe(false)
    expect(SHARED_REQUEST_POOL_KINDS).toEqual(["delivery", "errand"])
  })

  it("gates pool visibility on activity, identity/logistics lanes and KYC tier_1+", () => {
    expect(
      evaluateProviderPoolVisibility({
        capabilityAllowed: false,
        capabilityReason: "ACTIVITY_INACTIVE",
        identityApproved: true,
        logisticsApproved: true,
        kycTier: "tier_1",
      }),
    ).toEqual({ allowed: false, reason: "ACTIVITY_INACTIVE" })
    expect(
      evaluateProviderPoolVisibility({
        capabilityAllowed: false,
        capabilityReason: "WRONG_AUDIENCE",
        identityApproved: true,
        logisticsApproved: true,
        kycTier: "tier_1",
      }),
    ).toEqual({ allowed: false, reason: "FORBIDDEN" })
    expect(
      evaluateProviderPoolVisibility({
        capabilityAllowed: true,
        identityApproved: false,
        logisticsApproved: true,
        kycTier: "tier_1",
      }),
    ).toEqual({ allowed: false, reason: "VERIFICATION_REQUIRED" })
    expect(
      evaluateProviderPoolVisibility({
        capabilityAllowed: true,
        identityApproved: true,
        logisticsApproved: false,
        kycTier: "tier_1",
      }),
    ).toEqual({ allowed: false, reason: "VERIFICATION_REQUIRED" })
    for (const tier of ["tier_0", undefined] as const) {
      expect(
        evaluateProviderPoolVisibility({
          capabilityAllowed: true,
          identityApproved: true,
          logisticsApproved: true,
          kycTier: tier,
        }),
      ).toEqual({ allowed: false, reason: "KYC_REQUIRED" })
    }
    for (const tier of ["tier_1", "tier_2", "tier_3"] as const) {
      expect(
        evaluateProviderPoolVisibility({
          capabilityAllowed: true,
          identityApproved: true,
          logisticsApproved: true,
          kycTier: tier,
        }),
        tier,
      ).toEqual({ allowed: true })
    }
    expect(isApprovedLaneState("APPROVED")).toBe(true)
    expect(isApprovedLaneState("UNDER_REVIEW")).toBe(false)
    expect(isApprovedLaneState(undefined)).toBe(false)
  })

  it("computes acceptance eligibility with the verified payout destination", () => {
    const eligible = evaluateProviderAcceptanceEligibility({
      activityActive: true,
      identityApproved: true,
      logisticsApproved: true,
      kycEligible: true,
      payoutDestinationVerified: true,
    })
    expect(eligible).toEqual({ eligible: true, exclusionReasons: [] })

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
    const payoutMissing = evaluateProviderAcceptanceEligibility({
      activityActive: true,
      identityApproved: true,
      logisticsApproved: true,
      kycEligible: true,
      payoutDestinationVerified: false,
    })
    expect(payoutMissing).toEqual({
      eligible: false,
      exclusionReasons: ["PAYOUT_DESTINATION_REQUIRED"],
    })
    for (const reason of payoutMissing.exclusionReasons) {
      expect(DISPATCH_EXCLUSION_REASONS).toContain(reason)
      expect(isKnownDispatchExclusionReason(reason)).toBe(true)
    }
    expect(isKnownDispatchExclusionReason("CLIENT_SCORE")).toBe(false)
  })

  it("orders shared pool items deterministically and round-trips opaque cursors", () => {
    const first = { id: ID_A, createdAt: NOW }
    const second = { id: ID_B, createdAt: NOW }
    const earlier = { id: ID_B, createdAt: "2026-12-22T23:59:59.999Z" }
    expect(comparePoolItems(first, second)).toBeLessThan(0)
    expect(comparePoolItems(second, first)).toBeGreaterThan(0)
    expect(comparePoolItems(earlier, first)).toBeLessThan(0)
    expect(comparePoolItems({ ...first }, { ...first })).toBe(0)

    const cursor = encodeRequestPoolCursor({ createdAt: NOW, id: ID_A })
    expect(parseRequestPoolCursor(cursor)).toEqual({ createdAt: NOW, id: ID_A })
    for (const bad of [
      "not-a-cursor",
      Buffer.from("{}").toString("base64url"),
      Buffer.from(JSON.stringify({ c: "yesterday", id: ID_A })).toString("base64url"),
      Buffer.from(JSON.stringify({ c: NOW, id: "bad" })).toString("base64url"),
      Buffer.from(JSON.stringify({ c: NOW, id: ID_A, extra: true })).toString("base64url"),
      Buffer.from(JSON.stringify([NOW, ID_A])).toString("base64url"),
    ]) {
      expect(() => parseRequestPoolCursor(bad), bad).toThrow(LogisticsValidationError)
    }
  })
})
