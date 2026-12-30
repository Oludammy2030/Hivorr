import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import { ServicesEvidenceService } from "../server/src/modules/services/evidence.service"

const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const PRO_USER_ID = "44444444-4444-4444-8444-444444444444"
const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const EVIDENCE_ID = "01900000-0000-7000-8000-000000000061"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-evidence",
}

interface Options {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly engagement?: {
    id: string
    professional_account_id: string
    client_account_id?: string
  } | null
  readonly evidenceReadRow?: {
    owner_account_id: string
    object_key: string
    scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
  } | null
  readonly storageConfigured?: boolean
}

function harness(options: Options = {}) {
  const audits: unknown[][] = []
  const evidenceInserts: unknown[][] = []
  const uploadCalls: unknown[] = []
  const downloadCalls: unknown[] = []

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("from identity.grants")) return { rows: [], rowCount: 0 }
      if (text.includes("from profile.activity_activations")) {
        return {
          rows: options.activities ?? [{ activity_id: "services.offer", state: "ACTIVE" }],
          rowCount: 1,
        }
      }
      if (text.includes("from profile.verification_cases")) {
        const verification = options.verification ?? {
          identity: "APPROVED",
          trade: "APPROVED",
        }
        return {
          rows: Object.entries(verification).map(([lane, state]) => ({ lane, state })),
          rowCount: Object.keys(verification).length,
        }
      }
      if (text.includes("from identity.memberships")) {
        return { rows: [{ present: true }], rowCount: 1 }
      }
      if (text.includes("from identity.accounts")) {
        return { rows: [{ kyc_tier: "tier_1" }], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("from services.engagements") && text.includes("where id = $1")) {
        const source =
          options.engagement === undefined
            ? { id: ENGAGEMENT_ID, professional_account_id: PRO_ACCOUNT_ID }
            : options.engagement
        const row = source
          ? {
              client_account_id: CLIENT_ACCOUNT_ID,
              ...source,
            }
          : null
        if (row && text.includes("client_account_id = $2 or professional_account_id = $2")) {
          const caller = String(values?.[1] ?? "")
          if (caller !== row.client_account_id && caller !== row.professional_account_id) {
            return { rows: [], rowCount: 0 }
          }
        }
        return { rows: row ? [row] : [], rowCount: 0 }
      }
      if (text.includes("insert into services.evidence_references")) {
        evidenceInserts.push(values ?? [])
        return { rows: [{ id: EVIDENCE_ID }], rowCount: 1 }
      }
      if (text.includes("from services.evidence_read_for_participant")) {
        return {
          rows: options.evidenceReadRow ? [options.evidenceReadRow] : [],
          rowCount: 1,
        }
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
    configured: options.storageConfigured ?? true,
    presignUpload(input: unknown) {
      uploadCalls.push(input)
      return {
        url: "https://storage.test/upload",
        expiresAt: "2026-12-20T00:10:00.000Z",
        headers: { "content-type": "application/pdf" },
      }
    },
    presignDownload(input: unknown) {
      downloadCalls.push(input)
      return {
        url: "https://storage.test/read",
        expiresAt: "2026-12-20T00:05:00.000Z",
      }
    },
    head: async () => ({ exists: true }),
    openRead: async () => ({ found: false as const }),
    remove: async () => undefined,
  } as unknown as ObjectStorage

  return {
    service: new ServicesEvidenceService(database, storage),
    audits,
    evidenceInserts,
    uploadCalls,
    downloadCalls,
  }
}

function proActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: PRO_ACCOUNT_ID,
    userId: PRO_USER_ID,
    context,
    engagementId: ENGAGEMENT_ID,
    ...overrides,
  }
}

describe("services evidence service — private upload and signed read", () => {
  it("records a pending private reference and issues a signed upload URL for the provider", async () => {
    const { service, audits, evidenceInserts, uploadCalls } = harness()

    const view = await service.beginUpload({
      ...proActor(),
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
    })

    expect(view).toEqual({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.test/upload",
      headers: { "content-type": "application/pdf" },
      expiresAt: "2026-12-20T00:10:00.000Z",
      scanState: "PENDING",
    })
    expect(evidenceInserts[0]?.[0]).toBe(PRO_ACCOUNT_ID)
    expect(String(evidenceInserts[0]?.[1])).toMatch(
      new RegExp(`^services/${ENGAGEMENT_ID}/${PRO_ACCOUNT_ID}/`),
    )
    expect(evidenceInserts[0]?.slice(2)).toEqual(["application/pdf", 2048, "a".repeat(64)])
    expect(uploadCalls).toHaveLength(1)
    expect(audits[0]?.[4]).toBe("services.evidence_upload_granted")
    expect(audits[0]?.[5]).toBe("service_evidence")
    expect(audits[0]?.[8]).toContain("PENDING")
  })

  it("denies upload to the client, non-participants, unverified providers and when storage is absent", async () => {
    const client = harness()
    await expect(
      client.service.beginUpload({
        accountId: CLIENT_ACCOUNT_ID,
        userId: "22222222-2222-4222-8222-222222222222",
        context,
        engagementId: ENGAGEMENT_ID,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const outsider = harness({ engagement: null })
    await expect(
      outsider.service.beginUpload({
        accountId: OTHER_ACCOUNT_ID,
        userId: "66666666-6666-4666-8666-666666666666",
        context,
        engagementId: ENGAGEMENT_ID,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const existingForeign = harness()
    await expect(
      existingForeign.service.beginUpload({
        accountId: OTHER_ACCOUNT_ID,
        userId: "66666666-6666-4666-8666-666666666666",
        context,
        engagementId: ENGAGEMENT_ID,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const inactive = harness({
      activities: [{ activity_id: "services.offer", state: "INACTIVE" }],
    })
    await expect(
      inactive.service.beginUpload({
        ...proActor(),
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })

    const unverified = harness({
      verification: { identity: "APPROVED", trade: "SUBMITTED" },
    })
    await expect(
      unverified.service.beginUpload({
        ...proActor(),
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const noStorage = harness({ storageConfigured: false })
    await expect(
      noStorage.service.beginUpload({
        ...proActor(),
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
  })

  it("validates the declared file before touching the database or storage", async () => {
    const { service, evidenceInserts } = harness()

    for (const body of [
      { contentType: "application/x-msdownload", sizeBytes: 2048, sha256: "a".repeat(64) },
      { contentType: "not a media type", sizeBytes: 2048, sha256: "a".repeat(64) },
      { contentType: "application/pdf", sizeBytes: 0, sha256: "a".repeat(64) },
      { contentType: "application/pdf", sizeBytes: 2048, sha256: "not-a-sha" },
    ]) {
      await expect(service.beginUpload({ ...proActor(), ...body })).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(evidenceInserts).toHaveLength(0)
  })

  it("issues signed audited attachment reads only for clean evidence to both participants", async () => {
    const providerPending = harness({
      evidenceReadRow: {
        owner_account_id: PRO_ACCOUNT_ID,
        object_key: "services/e/evidence.pdf",
        content_type: "application/pdf",
        scan_state: "PENDING",
      },
    })
    await expect(
      providerPending.service.signedRead({
        ...proActor(),
        evidenceId: EVIDENCE_ID,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const providerClean = harness({
      evidenceReadRow: {
        owner_account_id: PRO_ACCOUNT_ID,
        object_key: "services/e/evidence.pdf",
        content_type: " Application/PDF ",
        scan_state: "CLEAN",
      },
    })
    const providerView = await providerClean.service.signedRead({
      ...proActor(),
      evidenceId: EVIDENCE_ID,
    })
    expect(providerView).toEqual({
      url: "https://storage.test/read",
      expiresAt: "2026-12-20T00:05:00.000Z",
    })
    expect(providerClean.downloadCalls[0]).toEqual({
      key: "services/e/evidence.pdf",
      expiresIn: 300,
      contentType: "application/pdf",
      contentDisposition: "attachment",
    })
    expect(providerClean.audits[0]?.[4]).toBe("services.evidence_read_granted")
    expect(providerClean.audits[0]?.[5]).toBe("service_evidence")

    const clientClean = harness({
      evidenceReadRow: {
        owner_account_id: PRO_ACCOUNT_ID,
        object_key: "services/e/evidence.pdf",
        content_type: "image/png",
        scan_state: "CLEAN",
      },
    })
    await expect(
      clientClean.service.signedRead({
        accountId: CLIENT_ACCOUNT_ID,
        userId: "22222222-2222-4222-8222-222222222222",
        context,
        engagementId: ENGAGEMENT_ID,
        evidenceId: EVIDENCE_ID,
      }),
    ).resolves.toMatchObject({ url: "https://storage.test/read" })
    expect(clientClean.downloadCalls[0]).toMatchObject({
      contentType: "image/png",
      contentDisposition: "attachment",
    })

    const clientPending = harness({
      evidenceReadRow: {
        owner_account_id: PRO_ACCOUNT_ID,
        object_key: "services/e/evidence.pdf",
        content_type: "application/pdf",
        scan_state: "PENDING",
      },
    })
    await expect(
      clientPending.service.signedRead({
        accountId: CLIENT_ACCOUNT_ID,
        userId: "22222222-2222-4222-8222-222222222222",
        context,
        engagementId: ENGAGEMENT_ID,
        evidenceId: EVIDENCE_ID,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(clientPending.downloadCalls).toHaveLength(0)

    const hidden = harness({ evidenceReadRow: null })
    await expect(
      hidden.service.signedRead({
        accountId: OTHER_ACCOUNT_ID,
        userId: "66666666-6666-4666-8666-666666666666",
        context,
        engagementId: ENGAGEMENT_ID,
        evidenceId: EVIDENCE_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const noStorage = harness({ storageConfigured: false })
    await expect(
      noStorage.service.signedRead({ ...proActor(), evidenceId: EVIDENCE_ID }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
  })

  it("declares the evidence audit actions", () => {
    expect(findEp02AuditAction("services.evidence_upload_granted")).toBeDefined()
    expect(findEp02AuditAction("services.evidence_read_granted")).toBeDefined()
  })
})
