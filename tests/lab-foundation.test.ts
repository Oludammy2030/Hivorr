import { describe, expect, it } from "vitest"

import {
  canTransitionLabProject,
  isLabAssetEvidenceAdmissible,
  validateLabAssetInput,
  validateLabBrandKitInput,
  validateLabExportInput,
  validateLabProjectInput,
  validateLabTemplateInput,
} from "../server/src/domain/lab"

const UUID = "11111111-1111-4111-8111-111111111111"

describe("lab domain validation", () => {
  it("validates project title and source pair consistency", () => {
    expect(validateLabProjectInput({ title: " Weekend flyer " })).toEqual({
      title: "Weekend flyer",
    })
    expect(() => validateLabProjectInput({ title: " " })).toThrow(RangeError)
    expect(() => validateLabProjectInput({ title: "x".repeat(201) })).toThrow(RangeError)
    expect(() => validateLabProjectInput({ title: "Flyer", sourceModule: "market" })).toThrow(
      RangeError,
    )
    expect(() =>
      validateLabProjectInput({
        title: "Flyer",
        sourceModule: "market",
        sourceEntityId: UUID,
      }),
    ).not.toThrow()
    expect(() =>
      validateLabProjectInput({
        title: "Flyer",
        sourceModule: "admin",
        sourceEntityId: UUID,
      }),
    ).toThrow(RangeError)
  })

  it("enforces deterministic project status transitions", () => {
    expect(canTransitionLabProject("draft", "approved")).toBe(true)
    expect(canTransitionLabProject("approved", "published")).toBe(true)
    expect(canTransitionLabProject("published", "archived")).toBe(true)
    expect(canTransitionLabProject("draft", "published")).toBe(false)
    expect(canTransitionLabProject("archived", "draft")).toBe(false)
  })

  it("validates template, brand kit, asset and export inputs", () => {
    expect(validateLabTemplateInput({ name: "Flyer A5", category: "flyer" })).toEqual({
      name: "Flyer A5",
      category: "flyer",
    })
    expect(() => validateLabTemplateInput({ name: "x", category: "video" })).toThrow(RangeError)
    expect(validateLabBrandKitInput({ name: "Brand" })).toEqual({ name: "Brand" })
    expect(() =>
      validateLabAssetInput({ kind: "image", format: "png", storageKey: "lab/a.png" }),
    ).not.toThrow()
    expect(() =>
      validateLabAssetInput({ kind: "image", format: "exe", storageKey: "lab/a.exe" }),
    ).toThrow(RangeError)
    expect(() =>
      validateLabExportInput({ format: "pdf", idempotencyKey: "export-key-0001" }),
    ).not.toThrow()
    expect(() =>
      validateLabExportInput({ format: "mp4", idempotencyKey: "export-key-0001" }),
    ).toThrow(RangeError)
    expect(() => validateLabExportInput({ format: "pdf", idempotencyKey: "short" })).toThrow(
      RangeError,
    )
  })

  it("never treats Lab assets as evidence", () => {
    expect(isLabAssetEvidenceAdmissible()).toBe(false)
  })
})
