import { COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES, denialFor, type DenialCopy } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"

/**
 * Browser helpers for private dispute evidence (EP-04-054).
 *
 * Signed upload/read URLs are bearer credentials: they are validated as HTTPS
 * without embedded credentials, used only for the server-issued request or
 * immediate open with no credentials/referrer leakage, and never stored in the
 * DOM, application state or logs.
 */
export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password
  } catch {
    return false
  }
}

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

export async function putSignedUpload(
  uploadUrl: string,
  headers: Record<string, string>,
  file: File,
): Promise<DenialCopy | undefined> {
  if (!isHttpsUrl(uploadUrl)) {
    return denialFor(
      "VALIDATION_FAILED",
      "Private evidence storage returned an invalid upload URL.",
    )
  }
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers,
    body: file,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    redirect: "error",
  })
  if (!response.ok) {
    return denialFor(
      "VALIDATION_FAILED",
      `Private evidence storage refused the upload (${response.status}).`,
    )
  }
  return undefined
}

export interface DisputeEvidenceOutcome {
  readonly denial?: DenialCopy
  readonly notice?: string
}

function signedLinkExpiryDenial(
  expiresAt: string,
  kind: "upload" | "read",
): DenialCopy | undefined {
  const expiry = Date.parse(expiresAt)
  if (!Number.isFinite(expiry)) {
    return denialFor(
      "VALIDATION_FAILED",
      `Private evidence storage returned an invalid ${kind} link expiry.`,
    )
  }
  if (expiry <= Date.now()) {
    return denialFor(
      "VALIDATION_FAILED",
      `The signed evidence ${kind} link has expired. Request a new one.`,
    )
  }
  return undefined
}

interface EvidenceUploadDeclaration {
  readonly evidenceId: string
  readonly uploadUrl: string
  readonly headers: Record<string, string>
  readonly expiresAt: string
  readonly scanState: "PENDING"
}

/**
 * Upload one private dispute evidence file through the server-issued signed
 * PUT only. The client mirrors the server bound but never authorizes itself.
 */
export async function uploadDisputeEvidenceFile(
  disputeId: string,
  file: File,
): Promise<DisputeEvidenceOutcome> {
  if (file.size <= 0 || file.size > COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES) {
    return {
      denial: denialFor("VALIDATION_FAILED", "Choose a non-empty file no larger than 25 MiB."),
    }
  }
  try {
    const sha256 = await sha256Hex(file)
    const declared = expectResult(
      await apiClient.uploadCommerceDisputeEvidence(
        { id: disputeId },
        {
          contentType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          sha256,
        },
      ),
    ) as unknown as EvidenceUploadDeclaration
    const expiryDenial = signedLinkExpiryDenial(declared.expiresAt, "upload")
    if (expiryDenial) return { denial: expiryDenial }
    const putDenial = await putSignedUpload(declared.uploadUrl, declared.headers, file)
    if (putDenial) return { denial: putDenial }
    return {
      notice:
        "Dispute evidence uploaded. It is private to the dispute parties and scanned before reading.",
    }
  } catch (error) {
    return { denial: denialFrom(error) }
  }
}

function closePopup(popup: Window): void {
  try {
    popup.close()
  } catch {
    // Best-effort cleanup; the refusal below remains authoritative.
  }
}

/**
 * Request a short-lived signed read for CLEAN evidence on explicit party
 * action and open it without persisting or rendering the signed URL.
 *
 * A blank popup placeholder is opened synchronously during the click (so popup
 * blockers can be reported before any signed read is requested), its opener is
 * severed before awaiting the server, and navigation happens only after the
 * returned URL and expiry are validated. The placeholder closes on any refusal.
 */
export async function openDisputeEvidenceRead(
  disputeId: string,
  evidenceId: string,
): Promise<DisputeEvidenceOutcome> {
  if (typeof window === "undefined" || typeof window.open !== "function") {
    return {
      denial: denialFor(
        "VALIDATION_FAILED",
        "Private evidence can only be opened from a browser window.",
      ),
    }
  }
  let popup: Window | null = null
  try {
    popup = window.open("about:blank", "_blank")
  } catch {
    popup = null
  }
  if (!popup) {
    return {
      denial: denialFor(
        "VALIDATION_FAILED",
        "The browser blocked the private evidence tab. Allow pop-ups for this site and try again.",
      ),
    }
  }
  try {
    popup.opener = null
  } catch {
    closePopup(popup)
    return {
      denial: denialFor(
        "VALIDATION_FAILED",
        "The private evidence tab could not be isolated. Close it and try again.",
      ),
    }
  }
  try {
    const read = expectResult(
      await apiClient.readCommerceDisputeEvidence({ id: disputeId, evidenceId }),
    ) as unknown as { readonly url: string; readonly expiresAt: string }
    if (!isHttpsUrl(read.url)) {
      closePopup(popup)
      return {
        denial: denialFor(
          "VALIDATION_FAILED",
          "Private evidence storage returned an invalid read URL.",
        ),
      }
    }
    const expiryDenial = signedLinkExpiryDenial(read.expiresAt, "read")
    if (expiryDenial) {
      closePopup(popup)
      return { denial: expiryDenial }
    }
    popup.location.replace(read.url)
    return { notice: "Signed read link issued by the server for this evidence." }
  } catch (error) {
    closePopup(popup)
    return { denial: denialFrom(error) }
  }
}
