import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { VerificationEvidenceService } from "../server/src/modules/profile/verification-evidence.service"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const SUBMISSION_ID = "33333333-3333-4333-8333-333333333333"
const EVIDENCE_ID = "44444444-4444-4444-8444-444444444444"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  correlationId: "corr-evidence",
}

const sha = "a".repeat(64)

function input(overrides: Record<string, unknown> = {}) {
  return {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    lane: "identity",
    context,
    contentType: "application/pdf",
    sizeBytes: 2048,
    sha256: sha,
    ...overrides,
  }
}

interface Options {
  readonly draft?: string | null
  readonly evidenceCount?: number
  readonly readRow?: Record<string, unknown> | null
  readonly configured?: boolean
}

function harness(options: Options = {}) {
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const audits: unknown[][] = []
  const storageCalls: string[] = []
  const downloadCalls: unknown[] = []

  const transaction = {
    client: {
      async query(text: string, values?: readonly unknown[]) {
        if (text.includes("platform.audit_log")) audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      },
    },
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values })
      if (text.includes("from profile.verification_evidence e")) {
        return { rows: options.readRow ? [options.readRow] : [] }
      }
      if (text.includes("from profile.verification_submissions")) {
        const draft = options.draft === undefined ? SUBMISSION_ID : options.draft
        return { rows: draft ? [{ id: draft }] : [] }
      }
      if (text.includes("from profile.verification_evidence")) {
        return { rows: [{ count: options.evidenceCount ?? 0 }] }
      }
      if (text.includes("insert into profile.verification_evidence")) {
        return { rows: [{ id: EVIDENCE_ID }] }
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
    presignUpload: (value: { key: string; contentType: string }) => {
      storageCalls.push(`upload:${value.key}:${value.contentType}`)
      return {
        url: "https://example.test/put",
        headers: { "content-type": value.contentType },
        expiresAt: "2026-11-29T10:10:00.000Z",
      }
    },
    presignDownload: (value: { key: string }) => {
      storageCalls.push(`download:${value.key}`)
      downloadCalls.push(value)
      return {
        url: "https://example.test/get",
        expiresAt: "2026-11-29T10:05:00.000Z",
      }
    },
    head: async () => ({ exists: true }),
    remove: async () => undefined,
  } as unknown as ObjectStorage

  return {
    service: new VerificationEvidenceService(database, storage),
    queries,
    audits,
    storageCalls,
    downloadCalls,
  }
}

describe("verification evidence — upload", () => {
  it("records a pending reference and returns a signed upload", async () => {
    const { service, queries, audits, storageCalls } = harness()

    const result = await service.beginUpload(input())

    expect(result).toMatchObject({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://example.test/put",
      headers: { "content-type": "application/pdf" },
      scanState: "PENDING",
    })
    const insert = queries.find((call) =>
      call.text.includes("insert into profile.verification_evidence"),
    )
    expect(insert?.values).toContain("application/pdf")
    expect(insert?.values).toContain(2048)
    expect(storageCalls[0]).toMatch(
      new RegExp(`^upload:verification/${ACCOUNT_ID}/${SUBMISSION_ID}/`),
    )
    expect(audits[0]).toContain("verification.evidence_upload_granted")
  })

  it("requires a draft attempt", async () => {
    const { service, queries } = harness({ draft: null })

    await expect(service.beginUpload(input())).rejects.toMatchObject({
      code: "CONFLICT",
    })
    expect(
      queries.some((call) => call.text.includes("insert into profile.verification_evidence")),
    ).toBe(false)
  })

  it("refuses a twenty-first file", async () => {
    const { service } = harness({ evidenceCount: 20 })

    await expect(service.beginUpload(input())).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    })
  })

  it("refuses a bad digest, size or media type before touching the database", async () => {
    const { service, queries } = harness()

    await expect(service.beginUpload(input({ sha256: "not-a-digest" }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    })
    await expect(service.beginUpload(input({ sizeBytes: 0 }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    })
    await expect(
      service.beginUpload(input({ sizeBytes: 25 * 1024 * 1024 + 1 })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" })
    await expect(service.beginUpload(input({ contentType: "pdf" }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    })
    await expect(service.beginUpload(input({ contentType: "image/gif" }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    })
    await expect(
      service.beginUpload(input({ contentType: "image/svg+xml" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" })
    expect(queries).toHaveLength(0)
  })

  it("accepts exactly the approved media types", async () => {
    for (const contentType of ["application/pdf", "image/jpeg", "image/png"]) {
      const { service } = harness()
      const result = await service.beginUpload(input({ contentType }))
      expect(result.scanState).toBe("PENDING")
    }
  })

  it("fails closed while storage is unconfigured", async () => {
    const { service, queries } = harness({ configured: false })

    await expect(service.beginUpload(input())).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    })
    expect(queries).toHaveLength(0)
  })
})

describe("verification evidence — signed read", () => {
  it("returns a signed attachment read with the stored media type and audits the grant", async () => {
    const { service, audits, storageCalls, downloadCalls } = harness({
      readRow: {
        id: EVIDENCE_ID,
        object_key: "verification/a/b/c.pdf",
        content_type: "Application/PDF",
        scan_state: "CLEAN",
      },
    })

    const result = await service.signedRead({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      lane: "identity",
      evidenceId: EVIDENCE_ID,
      context,
    })

    expect(result).toEqual({
      url: "https://example.test/get",
      expiresAt: "2026-11-29T10:05:00.000Z",
    })
    expect(storageCalls).toEqual(["download:verification/a/b/c.pdf"])
    expect(downloadCalls[0]).toEqual({
      key: "verification/a/b/c.pdf",
      expiresIn: 300,
      contentType: "application/pdf",
      contentDisposition: "attachment",
    })
    expect(audits[0]).toContain("verification.evidence_read_granted")
  })

  it("does not reveal another account's evidence", async () => {
    const { service, storageCalls } = harness({ readRow: null })

    await expect(
      service.signedRead({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        lane: "identity",
        evidenceId: EVIDENCE_ID,
        context,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    expect(storageCalls).toHaveLength(0)
  })
})
