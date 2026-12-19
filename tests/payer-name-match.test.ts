import { describe, expect, it } from "vitest"

import { canonicalPayerName, matchPayerName } from "../server/src/modules/finance/payer-name-match"

/**
 * The payer-name rule (EP-02-051, founder decision 7).
 *
 * The comparison is exact after NFKC, whitespace collapsing and uppercasing,
 * with whitespace-separated tokens compared as a multiset. Order is ignored;
 * duplicates, punctuation, titles, initials and partial names are not. These
 * tests pin every one of those edges so a later "helpful" fuzzy match cannot
 * pass review unnoticed.
 */
describe("canonical payer name", () => {
  it("sorts normalised tokens and joins them with one space", () => {
    expect(canonicalPayerName("Sema Kuti")).toBe("KUTI SEMA")
    expect(canonicalPayerName("  kuti   sema  ")).toBe("KUTI SEMA")
    expect(canonicalPayerName("Kuti Kuti Sema")).toBe("KUTI KUTI SEMA")
  })

  it("normalises fullwidth characters and non-breaking spaces", () => {
    expect(canonicalPayerName("Ｋｕｔｉ　Ｓｅｍａ")).toBe("KUTI SEMA")
    expect(canonicalPayerName("Kuti\u00A0Sema")).toBe("KUTI SEMA")
  })

  it("preserves punctuation and titles as tokens", () => {
    expect(canonicalPayerName("Dr. Kuti Sema")).toBe("DR. KUTI SEMA")
    expect(canonicalPayerName("Kuti, Sema")).toBe("KUTI, SEMA")
  })

  it("has no canonical form for null, undefined or blank input", () => {
    expect(canonicalPayerName(null)).toBeNull()
    expect(canonicalPayerName(undefined)).toBeNull()
    expect(canonicalPayerName("")).toBeNull()
    expect(canonicalPayerName("   ")).toBeNull()
  })
})

describe("payer-name match", () => {
  it("matches exactly after normalisation", () => {
    expect(matchPayerName("Kuti Sema", "KUTI SEMA")).toMatchObject({
      matched: true,
      reason: "exact_normalised_match",
      rawPayerName: "Kuti Sema",
      normalizedPayerName: "KUTI SEMA",
      normalizedLegalName: "KUTI SEMA",
    })
  })

  it("ignores token order", () => {
    expect(matchPayerName("Sema Kuti", "Kuti Sema")).toMatchObject({
      matched: true,
      reason: "exact_normalised_match",
    })
  })

  it("counts duplicate tokens", () => {
    expect(matchPayerName("Kuti Kuti Sema", "Kuti Sema")).toMatchObject({
      matched: false,
      reason: "payer_name_mismatch",
    })
    expect(matchPayerName("Kuti Sema", "Kuti Kuti Sema")).toMatchObject({
      matched: false,
      reason: "payer_name_mismatch",
    })
  })

  it("does not ignore punctuation or titles", () => {
    expect(matchPayerName("Kuti Sema.", "Kuti Sema")).toMatchObject({
      matched: false,
      reason: "payer_name_mismatch",
    })
    expect(matchPayerName("Dr Kuti Sema", "Kuti Sema")).toMatchObject({
      matched: false,
      reason: "payer_name_mismatch",
    })
  })

  it("does not accept initials, partial names or a near miss", () => {
    for (const payerName of ["K Sema", "Kuti", "Sema", "Kuti Sem", "Kuti Semah"]) {
      expect(matchPayerName(payerName, "Kuti Sema"), payerName).toMatchObject({
        matched: false,
        reason: "payer_name_mismatch",
      })
    }
  })

  it("reports a missing payer name before anything else", () => {
    for (const payerName of [null, undefined, "", "   "]) {
      expect(matchPayerName(payerName, "Kuti Sema")).toMatchObject({
        matched: false,
        reason: "payer_name_missing",
        normalizedPayerName: null,
      })
    }
    expect(matchPayerName(null, null)).toMatchObject({
      matched: false,
      reason: "payer_name_missing",
    })
  })

  it("reports a missing legal name when the payer name is present", () => {
    for (const legalName of [null, undefined, "", "   "]) {
      expect(matchPayerName("Kuti Sema", legalName)).toMatchObject({
        matched: false,
        reason: "legal_name_missing",
        normalizedLegalName: null,
      })
    }
  })

  it("keeps the raw provider value even when it is blank", () => {
    expect(matchPayerName("   ", "Kuti Sema")).toMatchObject({
      matched: false,
      reason: "payer_name_missing",
      rawPayerName: "   ",
      normalizedPayerName: null,
    })
  })
})
