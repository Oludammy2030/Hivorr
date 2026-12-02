import { describe, expect, it } from "vitest"

import {
  LANE_EVIDENCE_REQUIREMENTS,
  TIER_EVIDENCE_REQUIREMENTS,
  requiredEvidenceKinds,
} from "../packages/shared/src/verification"

/**
 * The standard ladder, decided 30 November 2026 (EP-02-014).
 *
 * Tier 3 is the one that must stay honest: it adds the selfie on top of
 * everything tier 2 verified, so a jump straight from tier 1 to tier 3 asks
 * for the address again rather than silently trusting a document tier 3 was
 * never asked to see.
 */
describe("tier evidence requirements", () => {
  it("adds one requirement per tier, never fewer", () => {
    expect(TIER_EVIDENCE_REQUIREMENTS.tier_1).toEqual(["id_document"])
    expect(TIER_EVIDENCE_REQUIREMENTS.tier_2).toEqual(["id_document", "address_proof"])
    expect(TIER_EVIDENCE_REQUIREMENTS.tier_3).toEqual(["id_document", "address_proof", "selfie"])
  })

  it("never drops a requirement a lower tier already had", () => {
    for (const tier of ["tier_2", "tier_3"] as const) {
      for (const kind of TIER_EVIDENCE_REQUIREMENTS.tier_1) {
        expect(TIER_EVIDENCE_REQUIREMENTS[tier]).toContain(kind)
      }
    }
    for (const kind of TIER_EVIDENCE_REQUIREMENTS.tier_2) {
      expect(TIER_EVIDENCE_REQUIREMENTS.tier_3).toContain(kind)
    }
  })

  it("answers for the kyc lane by the requested tier, defaulting to tier 1", () => {
    expect(requiredEvidenceKinds("kyc", "tier_3")).toContain("selfie")
    expect(requiredEvidenceKinds("kyc")).toEqual(TIER_EVIDENCE_REQUIREMENTS.tier_1)
    expect(requiredEvidenceKinds("kyc", undefined)).not.toContain("selfie")
  })

  it("answers for every other lane from its own requirements", () => {
    for (const [lane, kinds] of Object.entries(LANE_EVIDENCE_REQUIREMENTS)) {
      expect(requiredEvidenceKinds(lane as never)).toEqual(kinds)
    }
    expect(requiredEvidenceKinds("identity")).toEqual(["id_document"])
    expect(requiredEvidenceKinds("business")).toEqual(["supporting"])
  })
})
