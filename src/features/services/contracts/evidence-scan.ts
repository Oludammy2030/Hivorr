export type UploadedEvidence = {
  readonly evidenceId: string
  readonly fileName: string
  readonly contentType: string
  readonly scanState: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
}

export const EVIDENCE_SCAN_CLEAN_NOTICE = "Evidence is clean and can be attached to the submission."
export const EVIDENCE_SCAN_PENDING_NOTICE =
  "Evidence is still awaiting its scan. Check again shortly."

export type EvidenceScanCheckOutcome = "clean" | "pending"

/**
 * Applies a server-confirmed scan check to the panel's local evidence list.
 *
 * A pending/conflict answer leaves the item PENDING; only a successful signed
 * read (which the API now allows only for CLEAN evidence) may mark it CLEAN.
 */
export function applyEvidenceScanCheck(
  items: readonly UploadedEvidence[],
  evidenceId: string,
  outcome: EvidenceScanCheckOutcome,
): { readonly items: readonly UploadedEvidence[]; readonly notice: string } {
  if (outcome === "pending") {
    return { items, notice: EVIDENCE_SCAN_PENDING_NOTICE }
  }
  return {
    items: items.map((item) =>
      item.evidenceId === evidenceId ? { ...item, scanState: "CLEAN" } : item,
    ),
    notice: EVIDENCE_SCAN_CLEAN_NOTICE,
  }
}
