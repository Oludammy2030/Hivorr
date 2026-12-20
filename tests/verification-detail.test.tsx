import { readFileSync } from "node:fs"
import path from "node:path"

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { VerificationEvidenceItem, VerificationReviewDetail } from "../apps/control/src/api"
import {
  VerificationDetailPanel,
  type VerificationEvidencePreview,
} from "../apps/control/src/VerificationDetail"

const cleanEvidence: VerificationEvidenceItem = {
  id: "55555555-5555-4555-8555-555555555555",
  source: "submission",
  docKind: "id_document",
  fileName: null,
  contentType: "application/pdf",
  sizeBytes: 2048,
  sha256: "a".repeat(64),
  scanState: "CLEAN",
  evidenceStatus: null,
  uploadedAt: "2026-12-20T09:06:00.000Z",
}

const pendingEvidence: VerificationEvidenceItem = {
  ...cleanEvidence,
  id: "66666666-6666-4666-8666-666666666666",
  docKind: "selfie",
  contentType: "image/png",
  scanState: "PENDING",
}

const infectedEvidence: VerificationEvidenceItem = {
  ...cleanEvidence,
  id: "77777777-7777-4777-8777-777777777777",
  docKind: "address_proof",
  scanState: "INFECTED",
}

const failedEvidence: VerificationEvidenceItem = {
  ...cleanEvidence,
  id: "88888888-8888-4888-8888-888888888888",
  docKind: "supporting",
  contentType: "image/jpeg",
  scanState: "FAILED",
}

const caseEvidence: VerificationEvidenceItem = {
  ...cleanEvidence,
  id: "99999999-9999-4999-8999-999999999999",
  source: "case",
  docKind: null,
  fileName: "manual-id.pdf",
  scanState: null,
  evidenceStatus: "active",
}

const pdfPreview: VerificationEvidencePreview = {
  evidenceId: cleanEvidence.id,
  url: "https://private-bucket.r2.cloudflarestorage.com/evidence/clean.pdf",
  expiresAt: "2026-12-20T10:05:00.000Z",
  contentType: "application/pdf",
}

function detail(overrides: Partial<VerificationReviewDetail> = {}): VerificationReviewDetail {
  return {
    caseId: "33333333-3333-4333-8333-333333333333",
    reference: "CASE-REVIEW-1",
    title: "KYC tier 2 verification",
    description: "Opened from a lane submission.",
    lane: "kyc",
    reviewStatus: "pending",
    caseStatus: "OPEN",
    priority: "normal",
    severity: "medium",
    outcome: null,
    closureReason: null,
    assigneeName: null,
    assigneeEmail: null,
    createdAt: "2026-12-20T09:00:00.000Z",
    closedAt: null,
    decidedAt: null,
    decisionReason: null,
    decidedByName: null,
    decidedByEmail: null,
    submission: {
      id: "44444444-4444-4444-8444-444444444444",
      state: "SUBMITTED",
      reasonCode: null,
      submittedAt: "2026-12-20T09:05:00.000Z",
      decidedAt: null,
      frozenAt: null,
      requestedKycTier: "tier_2",
    },
    applicant: {
      accountId: "11111111-1111-4111-8111-111111111111",
      accountStatus: "active",
      legalName: "Amara Applicant",
      displayName: "Amara A.",
      locale: "en-NG",
      timezone: "Africa/Lagos",
      currentKycTier: "tier_0",
      userDisplayName: "Amara User",
      email: "applicant@example.test",
      phone: "+2348012345678",
      userStatus: "active",
      emailVerifiedAt: "2026-12-20T08:00:00.000Z",
      phoneVerifiedAt: null,
      business: {
        tradingName: "Amara Trading",
        legalName: "Amara Trading Ltd",
        registrationNumber: "RC-654321",
        jurisdiction: "NG",
      },
    },
    evidence: [cleanEvidence, pendingEvidence, infectedEvidence, failedEvidence, caseEvidence],
    ...overrides,
  }
}

interface RenderOptions {
  readonly preview?: VerificationEvidencePreview | null
  readonly previewLoadingId?: string | null
  readonly busy?: boolean
}

function render(value: VerificationReviewDetail = detail(), options: RenderOptions = {}): string {
  return renderToStaticMarkup(
    <VerificationDetailPanel
      detail={value}
      preview={options.preview ?? null}
      previewLoadingId={options.previewLoadingId ?? null}
      busy={options.busy ?? false}
      onClose={() => undefined}
      onDecision={() => undefined}
      onViewEvidence={() => undefined}
    />,
  )
}

describe("control verification detail panel", () => {
  it("shows applicant registration details beside the document preview pane", () => {
    const html = render(detail(), { preview: pdfPreview })

    expect(html).toContain("CASE-REVIEW-1")
    expect(html).toContain("KYC tier 2 verification")
    expect(html).toContain("Applicant details")
    expect(html).toContain("Document preview")
    expect(html).toContain("Amara Applicant")
    expect(html).toContain("Amara A.")
    expect(html).toContain("Amara User")
    expect(html).toContain("Amara Trading")
    expect(html).toContain("RC-654321")
    expect(html).toContain("applicant@example.test")
    expect(html).toContain("+2348012345678")
    expect(html).toContain("en-NG · Africa/Lagos")
    expect(html).toContain("SUBMITTED")
    expect(html).toContain("tier 2")
    expect(html).toContain("grid-two")
    expect(html).toContain('<iframe class="document-frame"')
    expect(html).toContain('title="Identity document preview"')
    expect(html).toContain('sandbox="allow-scripts"')
    expect(html).toMatch(/referrerpolicy="no-referrer"/i)
    expect(html).toContain(
      'src="https://private-bucket.r2.cloudflarestorage.com/evidence/clean.pdf"',
    )
    expect(html).toContain("link expires")
  })

  it("renders clean images as image previews", () => {
    const html = render(detail(), {
      preview: {
        evidenceId: cleanEvidence.id,
        url: "https://private-bucket.r2.cloudflarestorage.com/evidence/selfie.png",
        expiresAt: "2026-12-20T10:05:00.000Z",
        contentType: "image/png",
      },
    })

    expect(html).toContain('<img class="document-image"')
    expect(html).toContain('alt="Identity document preview"')
    expect(html).toMatch(/referrerpolicy="no-referrer"/i)
    expect(html).not.toContain("<iframe")
  })

  it("offers view controls only for clean submission evidence and never a download", () => {
    const html = render()

    expect(html).toContain("Clean")
    expect(html).toContain("Scan pending")
    expect(html).toContain("Infected - quarantined")
    expect(html).toContain("Scan failed")
    expect(html).toContain("Case record only")
    expect(html).toContain("Awaiting scan - not openable")
    expect(html).toContain("Quarantined - not openable")
    expect(html).toContain("Scan failed - not openable")
    expect(html.match(/View document/g)).toHaveLength(1)
    expect(html).not.toContain("Download document")
    expect(html).toContain("manual-id.pdf")
    expect(html).not.toContain("<iframe")
    expect(html).toContain("Choose a clean submitted document below to view it here.")
  })

  it("shows a loading placeholder while the document preview is requested", () => {
    const html = render(detail(), { previewLoadingId: cleanEvidence.id })

    expect(html).toContain("Loading document preview...")
    expect(html).not.toContain("<iframe")
    expect(html).not.toContain("<img")
  })

  it("offers the three decision actions while the review is pending", () => {
    const html = render()

    expect(html).toContain(">Approve<")
    expect(html).toContain(">Request info<")
    expect(html).toContain(">Reject<")
    expect(html).toContain("Close")
  })

  it("hides decision actions once a decision is recorded", () => {
    const html = render(
      detail({
        reviewStatus: "approved",
        caseStatus: "DECIDED",
        outcome: "verification_approved",
        decidedAt: "2026-12-20T09:30:00.000Z",
        decidedByName: "Verification Officer",
        decisionReason: "Documents match",
        closureReason: "Documents match",
      }),
    )

    expect(html).toContain("This review is approved.")
    expect(html).toContain("Verification Officer")
    expect(html).toContain("Documents match")
    expect(html).not.toContain(">Approve<")
    expect(html).not.toContain(">Request info<")
    expect(html).not.toContain(">Reject<")
  })

  it("handles a control-created case without applicant, submission or preview", () => {
    const html = render(
      detail({
        applicant: null,
        submission: null,
        evidence: [caseEvidence],
      }),
    )

    expect(html).toContain("No applicant account is linked to this case.")
    expect(html).toContain("This case has no submitted lane evidence.")
    expect(html).toContain("No clean submitted document is available to view.")
    expect(html).toContain("manual-id.pdf")
    expect(html).not.toContain("View document")
  })
})

describe("control portal document preview security posture", () => {
  const headers = readFileSync(path.join(process.cwd(), "apps/control/public/_headers"), "utf8")
  const foundation = readFileSync(
    path.join(process.cwd(), "apps/control/src/foundation.css"),
    "utf8",
  )

  it("allows the private R2 origin for previews only and keeps the rest of the CSP narrow", () => {
    expect(headers).toContain(
      "img-src 'self' data: https://images.unsplash.com https://*.r2.cloudflarestorage.com",
    )
    expect(headers).toContain("frame-src https://*.r2.cloudflarestorage.com;")
    expect(headers).toContain("connect-src 'self' https://*.r2.cloudflarestorage.com")
    expect(headers).toContain("object-src 'none'")
    expect(headers).toContain("script-src 'self'")
    expect(headers).toContain("default-src 'self'")
    expect(headers).toContain("frame-ancestors 'none'")
    expect(headers).not.toContain("frame-src *")
    expect(headers).not.toContain("img-src *")
  })

  it("styles the preview with approved tokens and no raw colour", () => {
    const start = foundation.indexOf("/* Verification document review")
    const end = foundation.indexOf("@media (max-width: 900px)", start)
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const rules = foundation.slice(start, end)
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(rules).not.toMatch(/\b(rgba?|hsla?)\(/i)
    expect(rules).toContain("var(--border)")
    expect(rules).toContain("var(--surface)")
    expect(rules).toContain("var(--muted)")
  })
})
