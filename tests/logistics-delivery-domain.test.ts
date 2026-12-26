import { describe, expect, it } from "vitest"

import {
  DELIVERY_LEG_TRANSITIONS,
  DELIVERY_STOP_TRANSITIONS,
  DELIVERY_TRANSITIONS,
  LogisticsValidationError,
  canTransitionDelivery,
  canTransitionDeliveryLeg,
  canTransitionDeliveryStop,
  isTerminalDeliveryStatus,
  normaliseDeliveryStopLabel,
  normaliseProofNote,
  parseTrackingEventCursor,
  progressActionTarget,
  validateProofOfDeliveryFile,
} from "../server/src/modules/logistics"

const EVENT_ID = "01900000-0000-7000-8000-00000000e201"
const SHA = "a".repeat(64)

describe("logistics delivery domain", () => {
  it("mirrors the staged delivery, stop and leg transition tables", () => {
    expect(DELIVERY_TRANSITIONS.ASSIGNED).toEqual(["PICKED_UP", "FAILED", "CANCELLED"])
    expect(DELIVERY_TRANSITIONS.PICKED_UP).toContain("IN_TRANSIT")
    expect(DELIVERY_TRANSITIONS.IN_TRANSIT).toEqual(["ARRIVED", "FAILED", "CANCELLED"])
    expect(DELIVERY_TRANSITIONS.ARRIVED).toEqual(["IN_TRANSIT", "DELIVERED", "FAILED", "CANCELLED"])
    expect(canTransitionDelivery("ASSIGNED", "PICKED_UP")).toBe(true)
    expect(canTransitionDelivery("ARRIVED", "IN_TRANSIT")).toBe(true)
    expect(canTransitionDelivery("ASSIGNED", "DELIVERED")).toBe(false)
    expect(canTransitionDelivery("DELIVERED", "IN_TRANSIT")).toBe(false)
    expect(canTransitionDelivery("CANCELLED", "PICKED_UP")).toBe(false)

    expect(DELIVERY_STOP_TRANSITIONS.PENDING).toEqual(["ARRIVED", "FAILED", "CANCELLED"])
    expect(DELIVERY_STOP_TRANSITIONS.ARRIVED).toEqual(["COMPLETED", "FAILED", "CANCELLED"])
    expect(canTransitionDeliveryStop("PENDING", "ARRIVED")).toBe(true)
    expect(canTransitionDeliveryStop("ARRIVED", "COMPLETED")).toBe(true)
    expect(canTransitionDeliveryStop("PENDING", "COMPLETED")).toBe(false)
    expect(canTransitionDeliveryStop("COMPLETED", "ARRIVED")).toBe(false)
    expect(DELIVERY_LEG_TRANSITIONS.PENDING).toEqual(["IN_PROGRESS"])
    expect(canTransitionDeliveryLeg("PENDING", "IN_PROGRESS")).toBe(true)
    expect(canTransitionDeliveryLeg("IN_PROGRESS", "COMPLETED")).toBe(true)
    expect(canTransitionDeliveryLeg("PENDING", "COMPLETED")).toBe(false)
    expect(canTransitionDeliveryLeg("COMPLETED", "IN_PROGRESS")).toBe(false)

    expect(isTerminalDeliveryStatus("DELIVERED")).toBe(true)
    expect(isTerminalDeliveryStatus("FAILED")).toBe(true)
    expect(isTerminalDeliveryStatus("CANCELLED")).toBe(true)
    expect(isTerminalDeliveryStatus("ARRIVED")).toBe(false)
    expect(progressActionTarget("PICK_UP")).toBe("PICKED_UP")
    expect(progressActionTarget("START_TRANSIT")).toBe("IN_TRANSIT")
    expect(progressActionTarget("ARRIVE")).toBe("ARRIVED")
  })

  it("normalises safe stop labels and proof notes without inventing media rules", () => {
    expect(normaliseDeliveryStopLabel("  Lagos   Island  ", "Pickup")).toBe("Lagos Island")
    expect(normaliseDeliveryStopLabel("x".repeat(200), "Pickup")).toHaveLength(160)
    expect(normaliseDeliveryStopLabel("", "Pickup")).toBe("Pickup")
    expect(normaliseDeliveryStopLabel(null, "Drop-off")).toBe("Drop-off")
    expect(normaliseDeliveryStopLabel("Lagos\u0007Island", "Pickup")).toBe("Pickup")
    expect(normaliseDeliveryStopLabel("private-documents/kyc/1.pdf", "Pickup")).toBe("Pickup")

    expect(normaliseProofNote(undefined)).toBeNull()
    expect(normaliseProofNote("   ")).toBeNull()
    expect(normaliseProofNote("  Handed to recipient  ")).toBe("Handed to recipient")
    for (const bad of ["x".repeat(1001), "bad\u0000note", "https://private-documents/x"]) {
      expect(() => normaliseProofNote(bad)).toThrow(LogisticsValidationError)
    }
  })

  it("validates private proof-of-delivery file metadata and cursor shape", () => {
    expect(
      validateProofOfDeliveryFile({
        contentType: " IMAGE/JPEG ",
        sizeBytes: 2048,
        sha256: SHA,
      }),
    ).toEqual({ contentType: "image/jpeg", sizeBytes: 2048, sha256: SHA })
    expect(() =>
      validateProofOfDeliveryFile({
        contentType: "application/pdf",
        sizeBytes: 1,
        sha256: SHA,
      }),
    ).toThrow(LogisticsValidationError)
    for (const bad of [
      { contentType: "application/x-msdownload", sizeBytes: 2048, sha256: SHA },
      { contentType: "not a media type", sizeBytes: 2048, sha256: SHA },
      { contentType: "image/jpeg", sizeBytes: 0, sha256: SHA },
      { contentType: "image/jpeg", sizeBytes: 25 * 1024 * 1024 + 1, sha256: SHA },
      { contentType: "image/jpeg", sizeBytes: 1.5, sha256: SHA },
      { contentType: "image/jpeg", sizeBytes: 2048, sha256: SHA.toUpperCase() },
      { contentType: "image/jpeg", sizeBytes: 2048, sha256: "short" },
    ]) {
      expect(() => validateProofOfDeliveryFile(bad)).toThrow(LogisticsValidationError)
    }

    expect(parseTrackingEventCursor(undefined)).toBeNull()
    expect(parseTrackingEventCursor(`  ${EVENT_ID}  `)).toBe(EVENT_ID)
    expect(() => parseTrackingEventCursor("not-a-uuid")).toThrow(LogisticsValidationError)
  })
})
