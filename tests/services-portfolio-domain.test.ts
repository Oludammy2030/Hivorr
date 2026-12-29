import { describe, expect, it } from "vitest"

import {
  PORTFOLIO_TRANSITIONS,
  PortfolioValidationError,
  buildPortfolioMediaKey,
  canTransitionPortfolio,
  containsPrivatePortfolioReference,
  isSafePublicMediaKey,
  normalisePortfolioDescription,
  normalisePortfolioProfessionId,
  normalisePortfolioTitle,
  publicMediaObjectKey,
  publicPortfolioMediaKey,
  validatePortfolioMediaKey,
  validatePortfolioMediaUpload,
} from "../server/src/modules/services/domain/portfolio"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const UPLOAD_ID = "22222222-2222-4222-8222-222222222222"
const PROFESSION_ID = "44444444-4444-4444-8444-444444444444"

describe("services portfolio domain — publication and privacy rules", () => {
  it("mirrors DRAFT/PUBLISHED/ARCHIVED transitions with ARCHIVED terminal", () => {
    expect(PORTFOLIO_TRANSITIONS).toEqual({
      DRAFT: ["PUBLISHED", "ARCHIVED"],
      PUBLISHED: ["DRAFT", "ARCHIVED"],
      ARCHIVED: [],
    })
    expect(canTransitionPortfolio("DRAFT", "PUBLISHED")).toBe(true)
    expect(canTransitionPortfolio("PUBLISHED", "DRAFT")).toBe(true)
    expect(canTransitionPortfolio("PUBLISHED", "ARCHIVED")).toBe(true)
    expect(canTransitionPortfolio("ARCHIVED", "DRAFT")).toBe(false)
  })

  it("normalises self-authored metadata and rejects private evidence references", () => {
    expect(normalisePortfolioTitle("  Bathroom refit  ")).toBe("Bathroom refit")
    expect(normalisePortfolioDescription("  Full refit  ")).toBe("Full refit")
    expect(normalisePortfolioDescription("   ")).toBeNull()
    expect(normalisePortfolioDescription(undefined)).toBeNull()
    expect(normalisePortfolioProfessionId(PROFESSION_ID)).toBe(PROFESSION_ID)
    expect(normalisePortfolioProfessionId(null)).toBeNull()

    for (const bad of ["", "x".repeat(161), "bad\u0000title", "see private-documents copy"]) {
      expect(() => normalisePortfolioTitle(bad), bad).toThrow(PortfolioValidationError)
    }
    for (const bad of [
      "x".repeat(2001),
      "bad\u0000text",
      "private-documents/kyc/1.pdf",
      "https://signed.example/X-Amz-Signature=abc",
      "services/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/file.pdf",
    ]) {
      expect(() => normalisePortfolioDescription(bad), bad).toThrow(PortfolioValidationError)
    }
    expect(containsPrivatePortfolioReference("private-documents/x")).toBe(true)
    expect(
      containsPrivatePortfolioReference(
        "messaging/01900000-0000-7000-8000-000000000001/attachment.jpg",
      ),
    ).toBe(true)
    expect(containsPrivatePortfolioReference("services/disputes/evidence/secret.jpg")).toBe(true)
    expect(containsPrivatePortfolioReference("Bathroom refit")).toBe(false)
    expect(() => normalisePortfolioProfessionId("not-a-uuid")).toThrow(PortfolioValidationError)
  })

  it("accepts only public-media portfolio image keys and never private-documents", () => {
    const mediaKey = buildPortfolioMediaKey(UPLOAD_ID, "image/jpeg")
    expect(mediaKey).toBe(`public-media/portfolio/${UPLOAD_ID}.jpg`)
    expect(validatePortfolioMediaKey(mediaKey)).toBe(mediaKey)
    expect(validatePortfolioMediaKey(null)).toBeNull()
    expect(publicMediaObjectKey(mediaKey)).toBe(`portfolio/${UPLOAD_ID}.jpg`)

    for (const bad of [
      `public-media/portfolio/${OTHER_ACCOUNT_ID}/${UPLOAD_ID}.jpg`,
      `private-documents/portfolio/${ACCOUNT_ID}/${UPLOAD_ID}.jpg`,
      "public-media/portfolio/bath.jpg",
      `public-media/portfolio/../${UPLOAD_ID}.jpg`,
      `public-media/portfolio/${UPLOAD_ID}.svg`,
      `https://example.test/public-media/portfolio/${UPLOAD_ID}.jpg`,
    ]) {
      expect(() => validatePortfolioMediaKey(bad), bad).toThrow(PortfolioValidationError)
    }

    expect(isSafePublicMediaKey("public-media/portfolio/bath.jpg")).toBe(true)
    expect(isSafePublicMediaKey("private-documents/portfolio/bath.jpg")).toBe(false)
    expect(isSafePublicMediaKey("https://example.test/public-media/x.jpg")).toBe(false)
    expect(publicPortfolioMediaKey("private-documents/x.jpg")).toBeNull()
    expect(publicPortfolioMediaKey("public-media/portfolio/bath.jpg")).toBe(
      "public-media/portfolio/bath.jpg",
    )
  })

  it("validates public image type and size before signing", () => {
    expect(validatePortfolioMediaUpload({ contentType: "image/jpeg", sizeBytes: 1024 })).toEqual({
      contentType: "image/jpeg",
      extension: "jpg",
      sizeBytes: 1024,
    })
    expect(validatePortfolioMediaUpload({ contentType: "image/png", sizeBytes: 1 }).extension).toBe(
      "png",
    )
    expect(
      validatePortfolioMediaUpload({ contentType: "image/webp", sizeBytes: 1024 }).extension,
    ).toBe("webp")
    for (const bad of [
      { contentType: "image/svg+xml", sizeBytes: 1024 },
      { contentType: "application/pdf", sizeBytes: 1024 },
      { contentType: "image/jpeg", sizeBytes: 0 },
      { contentType: "image/jpeg", sizeBytes: 10 * 1024 * 1024 + 1 },
      { contentType: "image/jpeg", sizeBytes: 1.5 },
    ]) {
      expect(() => validatePortfolioMediaUpload(bad), JSON.stringify(bad)).toThrow(
        PortfolioValidationError,
      )
    }
  })
})
