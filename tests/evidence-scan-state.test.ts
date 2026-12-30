import { describe, expect, it } from "vitest"

import {
  EVIDENCE_SCAN_CLEAN_NOTICE,
  EVIDENCE_SCAN_PENDING_NOTICE,
  applyEvidenceScanCheck,
  type UploadedEvidence,
} from "../src/features/services/contracts/evidence-scan"

const pending: UploadedEvidence = {
  evidenceId: "01900000-0000-7000-8000-000000000071",
  fileName: "deliverable.pdf",
  contentType: "application/pdf",
  scanState: "PENDING",
}

const other: UploadedEvidence = {
  evidenceId: "01900000-0000-7000-8000-000000000072",
  fileName: "notes.pdf",
  contentType: "application/pdf",
  scanState: "PENDING",
}

describe("services evidence scan check state", () => {
  it("keeps evidence pending when the server reports a scan conflict", () => {
    const result = applyEvidenceScanCheck([pending, other], pending.evidenceId, "pending")

    expect(result.items).toEqual([pending, other])
    expect(result.items.every((item) => item.scanState === "PENDING")).toBe(true)
    expect(result.notice).toBe(EVIDENCE_SCAN_PENDING_NOTICE)
  })

  it("marks only the server-confirmed clean evidence and leaves other items untouched", () => {
    const result = applyEvidenceScanCheck([pending, other], pending.evidenceId, "clean")

    expect(result.items).toEqual([{ ...pending, scanState: "CLEAN" }, other])
    expect(result.notice).toBe(EVIDENCE_SCAN_CLEAN_NOTICE)
  })

  it("does not mark a different or already absent item clean", () => {
    const result = applyEvidenceScanCheck([pending], other.evidenceId, "clean")

    expect(result.items).toEqual([pending])
  })
})
