import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { VerificationService } from "../server/src/modules/admin/verification.service"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const CASE_ID = "33333333-3333-4333-8333-333333333333"
const SUBMISSION_ID = "44444444-4444-4444-8444-444444444444"
const EVIDENCE_ID = "55555555-5555-4555-8555-555555555555"

const context = {
  audience: "control" as const,
  environment: "staging" as const,
  correlationId: "corr-verification-review",
}

const detailRow = {
  case_id: CASE_ID,
  reference: "CASE-REVIEW-1",
  title: "KYC tier 2 verification",
  description: null,
  case_status: "OPEN",
  case_priority: "normal",
  case_severity: "medium",
  outcome: null,
  closure_reason: null,
  created_at: "2026-12-20T09:00:00.000Z",
  closed_at: null,
  assignee_name: null,
  assignee_email: null,
  lane: "kyc",
  review_status: "pending",
  decided_at: null,
  decision_reason: null,
  decided_by_name: null,
  decided_by_email: null,
  submission_id: SUBMISSION_ID,
  submission_state: "SUBMITTED",
  submission_reason_code: null,
  submitted_at: "2026-12-20T09:05:00.000Z",
  submission_decided_at: null,
  frozen_at: null,
  requested_kyc_tier: "tier_2",
  account_id: ACCOUNT_ID,
  account_status: "active",
  legal_name: "Amara Applicant",
  current_kyc_tier: "tier_0",
  profile_display_name: "Amara A.",
  profile_locale: "en-NG",
  profile_timezone: "Africa/Lagos",
  applicant_email: "applicant@example.test",
  applicant_phone: "+2348012345678",
  applicant_display_name: "Amara User",
  applicant_user_status: "active",
  email_verified_at: "2026-12-20T08:00:00.000Z",
  phone_verified_at: null,
  business_trading_name: null,
  business_legal_name: null,
  business_registration_number: null,
  business_jurisdiction: null,
}

function evidenceRow(overrides: Record<string, unknown> = {}) {
  return {
    evidence_id: EVIDENCE_ID,
    source: "submission",
    doc_kind: "id_document",
    file_name: null,
    content_type: "application/pdf",
    size_bytes: 2048,
    sha256: "a".repeat(64),
    scan_state: "CLEAN",
    evidence_status: null,
    uploaded_at: "2026-12-20T09:06:00.000Z",
    ...overrides,
  }
}

function readRow(overrides: Record<string, unknown> = {}) {
  return {
    evidence_id: EVIDENCE_ID,
    submission_id: SUBMISSION_ID,
    lane: "kyc",
    object_key: `verification/${ACCOUNT_ID}/${SUBMISSION_ID}/clean.pdf`,
    content_type: "application/pdf",
    doc_kind: "id_document",
    scan_state: "CLEAN",
    ...overrides,
  }
}

interface Options {
  readonly detail?: Record<string, unknown> | null
  readonly evidence?: readonly Record<string, unknown>[]
  readonly read?: Record<string, unknown> | null
  readonly configured?: boolean
}

function harness(options: Options = {}) {
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const audits: unknown[][] = []
  const storageCalls: Record<string, unknown>[] = []

  const transaction = {
    client: {
      async query(text: string, values?: readonly unknown[]) {
        if (text.includes("platform.audit_log")) audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      },
    },
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values })
      if (text.includes("admin.verification_review_evidence_read(")) {
        const row = options.read === undefined ? readRow() : options.read
        return { rows: row ? [row] : [] }
      }
      if (text.includes("admin.verification_review_evidence(")) {
        return { rows: options.evidence ?? [] }
      }
      if (text.includes("admin.verification_review_detail(")) {
        const row = options.detail === undefined ? detailRow : options.detail
        return { rows: row ? [row] : [] }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const database = {
    withTransaction: async (
      _options: unknown,
      work: (value: typeof transaction) => Promise<unknown>,
    ) => work(transaction),
  } as unknown as DatabaseService

  const storage = {
    provider: "fake",
    configured: options.configured ?? true,
    presignDownload: (input: Record<string, unknown>) => {
      storageCalls.push(input)
      return {
        url: "https://example.test/signed-download",
        expiresAt: "2026-12-20T10:05:00.000Z",
      }
    },
  } as unknown as ObjectStorage

  return {
    service: new VerificationService(database, storage),
    queries,
    audits,
    storageCalls,
  }
}

describe("verification review detail service", () => {
  it("maps the case, applicant, submission and evidence", async () => {
    const { service } = harness({ evidence: [evidenceRow()] })

    const detail = await service.detail({ accountId: ACCOUNT_ID, userId: USER_ID, caseId: CASE_ID })

    expect(detail).toMatchObject({
      caseId: CASE_ID,
      reference: "CASE-REVIEW-1",
      lane: "kyc",
      reviewStatus: "pending",
      submission: { id: SUBMISSION_ID, state: "SUBMITTED", requestedKycTier: "tier_2" },
      applicant: {
        accountId: ACCOUNT_ID,
        legalName: "Amara Applicant",
        email: "applicant@example.test",
        business: null,
      },
    })
    expect(detail.evidence).toEqual([
      {
        id: EVIDENCE_ID,
        source: "submission",
        docKind: "id_document",
        fileName: null,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
        scanState: "CLEAN",
        evidenceStatus: null,
        uploadedAt: "2026-12-20T09:06:00.000Z",
      },
    ])
    expect(JSON.stringify(detail)).not.toContain("object_key")
  })

  it("refuses invalid and missing case ids without reading evidence", async () => {
    const invalid = harness()
    await expect(
      invalid.service.detail({ accountId: ACCOUNT_ID, userId: USER_ID, caseId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(invalid.queries).toHaveLength(0)

    const missing = harness({ detail: null })
    await expect(
      missing.service.detail({ accountId: ACCOUNT_ID, userId: USER_ID, caseId: CASE_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})

describe("verification review evidence read service", () => {
  it("signs clean evidence as a server-named inline view and audits without the URL or key", async () => {
    const { service, storageCalls, audits } = harness()

    const result = await service.evidenceRead({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      caseId: CASE_ID,
      evidenceId: EVIDENCE_ID,
      context,
    })

    expect(result).toEqual({
      url: "https://example.test/signed-download",
      expiresAt: "2026-12-20T10:05:00.000Z",
    })
    expect(storageCalls).toEqual([
      {
        key: `verification/${ACCOUNT_ID}/${SUBMISSION_ID}/clean.pdf`,
        expiresIn: 300,
        contentType: "application/pdf",
        contentDisposition: `inline; filename="id_document-${EVIDENCE_ID}.pdf"`,
      },
    ])
    expect(audits).toHaveLength(1)
    const values = audits[0] ?? []
    expect(values[4]).toBe("verification.review_evidence_read_granted")
    expect(values[5]).toBe("verification_evidence")
    expect(values[6]).toBe(EVIDENCE_ID)
    expect(values[15]).toBe("admin.verification.review")
    const afterSummary = String(values[8])
    expect(afterSummary).toContain(CASE_ID)
    expect(afterSummary).toContain("CLEAN")
    expect(afterSummary).not.toContain("https://example.test")
    expect(afterSummary).not.toContain("clean.pdf")
  })

  it("signs clean images with an inline disposition and the matching extension", async () => {
    const { service, storageCalls } = harness({
      read: readRow({ content_type: "image/png", doc_kind: "selfie" }),
    })

    await service.evidenceRead({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      caseId: CASE_ID,
      evidenceId: EVIDENCE_ID,
      context,
    })

    expect(storageCalls).toEqual([
      {
        key: `verification/${ACCOUNT_ID}/${SUBMISSION_ID}/clean.pdf`,
        expiresIn: 300,
        contentType: "image/png",
        contentDisposition: `inline; filename="selfie-${EVIDENCE_ID}.png"`,
      },
    ])
  })

  it("refuses non-clean evidence before signing or auditing", async () => {
    for (const scanState of ["PENDING", "INFECTED", "FAILED"]) {
      const { service, storageCalls, audits } = harness({
        read: readRow({ scan_state: scanState }),
      })

      await expect(
        service.evidenceRead({
          accountId: ACCOUNT_ID,
          userId: USER_ID,
          caseId: CASE_ID,
          evidenceId: EVIDENCE_ID,
          context,
        }),
      ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
      expect(storageCalls).toHaveLength(0)
      expect(audits).toHaveLength(0)
    }
  })

  it("refuses an unapproved media type before signing", async () => {
    const { service, storageCalls, audits } = harness({
      read: readRow({ content_type: "image/svg+xml" }),
    })

    await expect(
      service.evidenceRead({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        caseId: CASE_ID,
        evidenceId: EVIDENCE_ID,
        context,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(storageCalls).toHaveLength(0)
    expect(audits).toHaveLength(0)
  })

  it("fails closed with 503 when storage is not configured and writes no grant", async () => {
    const { service, storageCalls, audits } = harness({ configured: false })

    await expect(
      service.evidenceRead({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        caseId: CASE_ID,
        evidenceId: EVIDENCE_ID,
        context,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
    expect(storageCalls).toHaveLength(0)
    expect(audits).toHaveLength(0)
  })

  it("refuses unknown evidence and invalid ids as not found", async () => {
    const { service, storageCalls, audits } = harness({ read: null })
    await expect(
      service.evidenceRead({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        caseId: CASE_ID,
        evidenceId: EVIDENCE_ID,
        context,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const invalid = harness()
    await expect(
      invalid.service.evidenceRead({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        caseId: CASE_ID,
        evidenceId: "not-a-uuid",
        context,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(invalid.queries).toHaveLength(0)
    expect(storageCalls).toHaveLength(0)
    expect(audits).toHaveLength(0)
  })
})
