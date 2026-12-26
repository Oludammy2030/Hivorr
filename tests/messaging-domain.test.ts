import { describe, expect, it } from "vitest"

import { MESSAGING_E2E_ENCRYPTION_CLAIMED, MESSAGING_ENCRYPTION_SCOPE } from "@hivorr/shared"

import {
  MessagingValidationError,
  attachmentContentDisposition,
  isMessageContext,
  normaliseAttachmentFileName,
  normaliseMessageBody,
  validateAttachmentFile,
} from "../server/src/modules/messaging/domain"

const SHA256 = "a".repeat(64)

describe("messaging domain — G0-05 encryption scope and validation", () => {
  it("records transport + storage-at-rest scope without an end-to-end claim", () => {
    expect(MESSAGING_ENCRYPTION_SCOPE).toBe("transport_and_storage_at_rest")
    expect(MESSAGING_E2E_ENCRYPTION_CLAIMED).toBe(false)
  })

  it("recognises only approved thread contexts", () => {
    for (const context of [
      "job",
      "engagement",
      "milestone",
      "dispute",
      "order",
      "errand",
      "delivery",
    ]) {
      expect(isMessageContext(context), context).toBe(true)
    }
    for (const context of ["unknown", "market.buy", ""]) {
      expect(isMessageContext(context), context).toBe(false)
    }
  })

  it("normalises message bodies and rejects empty, oversized or unsafe text", () => {
    expect(normaliseMessageBody("  Hello there  ")).toBe("Hello there")
    expect(normaliseMessageBody("Line one\nLine two")).toBe("Line one\nLine two")
    for (const bad of ["", "   ", "x".repeat(4001), "bad\u0000text", "bad\u0007text"]) {
      expect(() => normaliseMessageBody(bad), JSON.stringify(bad)).toThrow(MessagingValidationError)
    }
  })

  it("validates private attachment metadata and file names", () => {
    expect(
      validateAttachmentFile({
        fileName: "  plans.pdf  ",
        contentType: "APPLICATION/PDF",
        sizeBytes: 2048,
        sha256: SHA256,
      }),
    ).toEqual({
      fileName: "plans.pdf",
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: SHA256,
    })
    expect(
      validateAttachmentFile({
        fileName: "photo.png",
        contentType: "image/png",
        sizeBytes: 1,
        sha256: SHA256,
      }).contentType,
    ).toBe("image/png")

    for (const fileName of [
      "",
      "x".repeat(256),
      "../secret.pdf",
      "a/b.pdf",
      "a\\b.pdf",
      "bad\u0000.pdf",
    ]) {
      expect(() => normaliseAttachmentFileName(fileName), JSON.stringify(fileName)).toThrow(
        MessagingValidationError,
      )
    }
    for (const bad of [
      { fileName: "x.pdf", contentType: "image/svg+xml", sizeBytes: 1024, sha256: SHA256 },
      { fileName: "x.pdf", contentType: "text/html", sizeBytes: 1024, sha256: SHA256 },
      { fileName: "x.pdf", contentType: "application/pdf", sizeBytes: 0, sha256: SHA256 },
      {
        fileName: "x.pdf",
        contentType: "application/pdf",
        sizeBytes: 25 * 1024 * 1024 + 1,
        sha256: SHA256,
      },
      { fileName: "x.pdf", contentType: "application/pdf", sizeBytes: 1024, sha256: "short" },
      {
        fileName: "x.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
        sha256: "A".repeat(64),
      },
    ]) {
      expect(() => validateAttachmentFile(bad), JSON.stringify(bad)).toThrow(
        MessagingValidationError,
      )
    }
  })

  it("forces attachment disposition and strips unsafe header characters", () => {
    expect(attachmentContentDisposition("plans.pdf")).toBe('attachment; filename="plans.pdf"')
    expect(attachmentContentDisposition('a"b\\c\r\nd.pdf')).toBe(
      'attachment; filename="a_b_c__d.pdf"',
    )
  })
})
