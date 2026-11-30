import { describe, expect, it } from "vitest"

import { API_ERROR_CODES } from "../packages/shared/src/index"
import { DENIALS, denialFor, isKnownDenial } from "../src/features/finance/denials"

/**
 * Every refusal the API can return must have copy written for a person.
 *
 * Without this, a new error code reaches a user as `{"code":"SOMETHING_NEW"}` —
 * or worse, as nothing at all. When the vocabulary grows, this test fails and
 * the fix is to write the sentence, not to widen the assertion.
 */
describe("financial denial copy", () => {
  it("covers every stable API error code", () => {
    const missing = API_ERROR_CODES.filter((code) => !(code in DENIALS))
    expect(missing).toEqual([])
  })

  it("invents no codes the API cannot return", () => {
    const extra = Object.keys(DENIALS).filter(
      (code) => !(API_ERROR_CODES as readonly string[]).includes(code),
    )
    expect(extra).toEqual([])
  })

  it("says something useful for each one", () => {
    for (const [code, copy] of Object.entries(DENIALS)) {
      expect(copy.title.length, code).toBeGreaterThan(3)
      expect(copy.explanation.length, code).toBeGreaterThan(20)
      // The API's own wording is developer-facing; none of it should leak.
      expect(copy.explanation, code).not.toMatch(/[A-Z_]{4,}/)
    }
  })

  it("points at the place that fixes the fixable refusals", () => {
    for (const code of ["VERIFICATION_REQUIRED", "KYC_REQUIRED", "PAYOUT_ACCOUNT_REQUIRED"]) {
      const copy = DENIALS[code as keyof typeof DENIALS]
      expect(copy.action, code).toBeDefined()
      expect(copy.action?.to.startsWith("/"), code).toBe(true)
    }
  })

  it("always reassures that nothing moved when money was involved", () => {
    for (const code of [
      "PROVIDER_ERROR",
      "SERVICE_UNAVAILABLE",
      "INTERNAL_ERROR",
      "DUPLICATE_REQUEST",
    ]) {
      expect(DENIALS[code as keyof typeof DENIALS].explanation.toLowerCase(), code).toMatch(
        /nothing was (moved|attempted)|not sent again|not moved/,
      )
    }
  })

  it("keeps an unknown code out of the interface", () => {
    const copy = denialFor("SOMETHING_NEW", "internal prose that should not be shown")
    expect(copy.title).toBe("That did not go through")
    expect(copy.explanation).not.toContain("internal prose")
    expect(isKnownDenial("SOMETHING_NEW")).toBe(false)
    expect(isKnownDenial("KYC_REQUIRED")).toBe(true)
  })

  it("keeps a validation message, which is written for a person", () => {
    const copy = denialFor("VALIDATION_FAILED", "Enter an amount in naira.")
    expect(copy.explanation).toBe("Enter an amount in naira.")
  })
})
