import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { VerificationEvidenceItem, VerificationReviewDetail } from "../apps/control/src/api"
import { VerificationDetailPanel } from "../apps/control/src/VerificationDetail"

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

function render(value: VerificationReviewDetail = detail(), busy = false): string {
  return renderToStaticMarkup(
    <VerificationDetailPanel
      detail={value}
      busy={busy}
      onClose={() => undefined}
      onDecision={() => undefined}
      onOpenEvidence={() => undefined}
    />,
  )
}

describe("control verification detail panel", () => {
  it("shows applicant, submission and evidence side by side", () => {
    const html = render()

    expect(html).toContain("CASE-REVIEW-1")
    expect(html).toContain("KYC tier 2 verification")
    expect(html).toContain("Applicant")
    expect(html).toContain("Submission")
    expect(html).toContain("Amara Applicant")
    expect(html).toContain("Amara Trading")
    expect(html).toContain("RC-654321")
    expect(html).toContain("applicant@example.test")
    expect(html).toContain("+2348012345678")
    expect(html).toContain("en-NG · Africa/Lagos")
    expect(html).toContain("SUBMITTED")
    expect(html).toContain("tier 2")
    expect(html).toContain("grid-two")
  })

  it("labels each scan state and offers a read only for clean submission evidence", () => {
    const html = render()

    expect(html).toContain("Identity document")
    expect(html).toContain("Proof of address")
    expect(html).toContain("Selfie")
    expect(html).toContain("Supporting document")
    expect(html).toContain("Clean")
    expect(html).toContain("Scan pending")
    expect(html).toContain("Infected - quarantined")
    expect(html).toContain("Scan failed")
    expect(html).toContain("Case record only")
    expect(html).toContain("Awaiting scan - not openable")
    expect(html).toContain("Quarantined - not openable")
    expect(html).toContain("Scan failed - not openable")
    expect(html.match(/Download document/g)).toHaveLength(1)
    expect(html).toContain("manual-id.pdf")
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

  it("handles a control-created case without applicant or submission", () => {
    const html = render(
      detail({
        applicant: null,
        submission: null,
        evidence: [caseEvidence],
      }),
    )

    expect(html).toContain("No applicant account is linked to this case.")
    expect(html).toContain("This case has no submitted lane evidence.")
    expect(html).toContain("manual-id.pdf")
    expect(html).not.toContain("Download document")
  })
})
