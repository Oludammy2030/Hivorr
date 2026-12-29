import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import {
  PORTFOLIO_AUDIT_ACTIONS,
  ServicesPortfolioService,
} from "../server/src/modules/services/portfolio.service"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444"
const PORTFOLIO_ID = "01900000-0000-7000-8000-000000000111"
const PORTFOLIO_ID_2 = "01900000-0000-7000-8000-000000000112"
const PROFESSION_ID = "01900000-0000-7000-8000-0000000000a1"
const MEDIA_KEY = "public-media/portfolio/01900000-0000-7000-8000-000000000113.jpg"
const NOW = "2026-12-20T00:00:00.000Z"
const LATER = "2026-12-20T01:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-portfolio",
}

const actor = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  context,
}

const otherActor = {
  accountId: OTHER_ACCOUNT_ID,
  userId: OTHER_USER_ID,
  context,
}

interface PortfolioRow {
  id: string
  professional_account_id: string
  title: string
  description: string | null
  media_key: string | null
  profession_id: string | null
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
  created_at: Date | string
  updated_at: Date | string
}

function portfolioRow(overrides: Partial<PortfolioRow> = {}): PortfolioRow {
  return {
    id: PORTFOLIO_ID,
    professional_account_id: ACCOUNT_ID,
    title: "Bathroom refit",
    description: "Full refit",
    media_key: MEDIA_KEY,
    profession_id: PROFESSION_ID,
    status: "DRAFT",
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

interface HarnessOptions {
  readonly rows?: readonly PortfolioRow[]
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly storageConfigured?: boolean
  readonly publicMediaConfigured?: boolean
  readonly presignError?: boolean
  readonly publicUrl?: string | null
  readonly mediaUploads?: readonly { owner_account_id: string; media_key: string }[]
}

function harness(options: HarnessOptions = {}) {
  const rows = new Map<string, PortfolioRow>()
  for (const row of options.rows ?? []) rows.set(row.id, { ...row })
  const mediaUploads = new Map<string, { owner_account_id: string; media_key: string }>()
  for (const upload of options.mediaUploads ?? [
    { owner_account_id: ACCOUNT_ID, media_key: MEDIA_KEY },
  ]) {
    mediaUploads.set(upload.media_key, upload)
  }
  const audits: unknown[][] = []
  const inserts: { text: string; values: readonly unknown[] }[] = []
  const updates: { text: string; values: readonly unknown[] }[] = []
  const presignCalls: Record<string, unknown>[] = []
  let insertCounter = 0

  const storage = {
    provider: "fake",
    configured: options.storageConfigured ?? true,
    publicMediaConfigured: options.publicMediaConfigured ?? true,
    presignUpload(input: Record<string, unknown>) {
      presignCalls.push(input)
      if (options.presignError) throw new Error("storage failed")
      return {
        url: "https://storage.test/public-upload",
        expiresAt: "2026-12-20T00:10:00.000Z",
        headers: { "content-type": String(input.contentType) },
        ...(options.publicUrl === undefined
          ? { publicUrl: "https://media.hivorr.test/portfolio/1.jpg" }
          : { publicUrl: options.publicUrl }),
      }
    },
  } as unknown as ObjectStorage

  const client = {
    async query(text: string, values: readonly unknown[] = []) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push([...values])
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

  async function handle(text: string, values: readonly unknown[] = []) {
    if (text.includes("insert into services.portfolio_media_uploads")) {
      const row = {
        owner_account_id: String(values[0]),
        media_key: String(values[1]),
      }
      mediaUploads.set(row.media_key, row)
      return { rows: [], rowCount: 1 }
    }
    if (text.includes("from services.portfolio_media_uploads")) {
      const row = mediaUploads.get(String(values[0]))
      if (!row || row.owner_account_id !== values[1]) return { rows: [], rowCount: 0 }
      return { rows: [{ id: "media-upload-1" }], rowCount: 1 }
    }
    if (text.includes("insert into services.portfolio_items")) {
      inserts.push({ text, values })
      insertCounter += 1
      const id = `01900000-0000-7000-8000-${String(700 + insertCounter).padStart(12, "0")}`
      const row: PortfolioRow = {
        id,
        professional_account_id: String(values[0]),
        title: String(values[1]),
        description: (values[2] as string | null) ?? null,
        media_key: (values[3] as string | null) ?? null,
        profession_id: (values[4] as string | null) ?? null,
        status: "DRAFT",
        created_at: new Date(NOW),
        updated_at: new Date(NOW),
      }
      rows.set(id, row)
      return { rows: [{ ...row }], rowCount: 1 }
    }

    if (text.includes("update services.portfolio_items")) {
      updates.push({ text, values })
      const row = rows.get(String(values[0]))
      if (!row) return { rows: [], rowCount: 0 }
      if (text.includes("set status = 'PUBLISHED'")) row.status = "PUBLISHED"
      else if (text.includes("set status = 'DRAFT'")) row.status = "DRAFT"
      else if (text.includes("set status = 'ARCHIVED'")) row.status = "ARCHIVED"
      else {
        const assignmentPattern = /(title|description|media_key|profession_id) = \$(\d+)/g
        for (const match of text.matchAll(assignmentPattern)) {
          const column = match[1]!
          const index = Number(match[2]) - 1
          const value = values[index]
          if (column === "title") row.title = String(value)
          else if (column === "description") row.description = (value as string | null) ?? null
          else if (column === "media_key") row.media_key = (value as string | null) ?? null
          else if (column === "profession_id") row.profession_id = (value as string | null) ?? null
        }
      }
      row.updated_at = new Date(LATER)
      return { rows: [{ ...row }], rowCount: 1 }
    }

    if (text.includes("from services.portfolio_items")) {
      if (text.includes("where professional_account_id = $1 and status = 'PUBLISHED'")) {
        const result = [...rows.values()]
          .filter((row) => row.professional_account_id === values[0] && row.status === "PUBLISHED")
          .slice(0, 20)
          .map((row) => ({ ...row }))
        return { rows: result, rowCount: result.length }
      }
      if (text.includes("where id = $1 and status = 'PUBLISHED'")) {
        const row = rows.get(String(values[0]))
        if (!row || row.status !== "PUBLISHED") return { rows: [], rowCount: 0 }
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (text.includes("where id = $1 and professional_account_id = $2")) {
        const row = rows.get(String(values[0]))
        if (!row || row.professional_account_id !== values[1]) return { rows: [], rowCount: 0 }
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (text.includes("where professional_account_id = $1")) {
        const result = [...rows.values()]
          .filter((row) => row.professional_account_id === values[0])
          .map((row) => ({ ...row }))
        return { rows: result, rowCount: result.length }
      }
    }

    return { rows: [], rowCount: 0 }
  }

  const transaction = { client, query: handle }
  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  return {
    service: new ServicesPortfolioService(database, storage),
    rows,
    audits,
    inserts,
    updates,
    presignCalls,
  }
}

describe("services portfolio service — owner CRUD and publication gate", () => {
  it("creates a DRAFT with normalised self-authored metadata, audit and owned public-media key", async () => {
    const h = harness()
    const item = await h.service.create({
      ...actor,
      title: "  Bathroom refit  ",
      description: "  Full refit  ",
      mediaKey: MEDIA_KEY,
      professionId: PROFESSION_ID,
    })

    expect(item).toMatchObject({
      professionalAccountId: ACCOUNT_ID,
      title: "Bathroom refit",
      description: "Full refit",
      mediaKey: MEDIA_KEY,
      professionId: PROFESSION_ID,
      status: "DRAFT",
    })
    expect(h.inserts[0]?.values).toEqual([
      ACCOUNT_ID,
      "Bathroom refit",
      "Full refit",
      MEDIA_KEY,
      PROFESSION_ID,
    ])
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(PORTFOLIO_AUDIT_ACTIONS.created)
    expect(h.audits[0]?.[5]).toBe("service_portfolio_item")
  })

  it("requires active Offer and rejects invalid metadata, private references and unowned media keys", async () => {
    const inactive = harness({ activities: [] })
    await expect(
      inactive.service.create({ ...actor, title: "Bathroom refit" }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
    expect(inactive.inserts).toHaveLength(0)

    const h = harness()
    for (const bad of [
      { title: "" },
      { title: "x".repeat(161) },
      { title: "see private-documents copy" },
      { title: "Bathroom refit", description: "x".repeat(2001) },
      { title: "Bathroom refit", description: "private-documents/kyc.pdf" },
      {
        title: "Bathroom refit",
        mediaKey: `public-media/portfolio/${OTHER_ACCOUNT_ID}/01900000-0000-7000-8000-000000000113.jpg`,
      },
      {
        title: "Bathroom refit",
        mediaKey: "public-media/portfolio/01900000-0000-7000-8000-000000000999.jpg",
      },
      { title: "Bathroom refit", mediaKey: "private-documents/portfolio/x.jpg" },
      { title: "Bathroom refit", mediaKey: "public-media/portfolio/bath.jpg" },
      { title: "Bathroom refit", professionId: "not-a-uuid" },
    ]) {
      await expect(
        h.service.create({ ...actor, ...bad }),
        JSON.stringify(bad),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(h.inserts).toHaveLength(0)
    expect(h.audits).toHaveLength(0)
  })

  it("lists and reads only owned items; outsiders receive not-found", async () => {
    const h = harness({
      rows: [
        portfolioRow(),
        portfolioRow({
          id: PORTFOLIO_ID_2,
          professional_account_id: OTHER_ACCOUNT_ID,
          title: "Other work",
        }),
      ],
    })
    const mine = await h.service.listMine(actor)
    expect(mine.map((item) => item.id)).toEqual([PORTFOLIO_ID])
    await expect(
      h.service.getMine({ ...actor, portfolioItemId: PORTFOLIO_ID }),
    ).resolves.toMatchObject({ id: PORTFOLIO_ID })
    await expect(
      h.service.getMine({ ...otherActor, portfolioItemId: PORTFOLIO_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.getMine({ ...actor, portfolioItemId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("updates owned draft/published items with audit and refuses archived or stale writes", async () => {
    const h = harness({ rows: [portfolioRow()] })
    const updated = await h.service.update({
      ...actor,
      portfolioItemId: PORTFOLIO_ID,
      title: "Kitchen refit",
      description: null,
      mediaKey: null,
    })
    expect(updated).toMatchObject({
      title: "Kitchen refit",
      description: null,
      mediaKey: null,
      status: "DRAFT",
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(PORTFOLIO_AUDIT_ACTIONS.updated)

    const noChange = harness({ rows: [portfolioRow()] })
    const unchanged = await noChange.service.update({
      ...actor,
      portfolioItemId: PORTFOLIO_ID,
    })
    expect(unchanged.title).toBe("Bathroom refit")
    expect(noChange.updates).toHaveLength(0)
    expect(noChange.audits).toHaveLength(0)

    const archived = harness({ rows: [portfolioRow({ status: "ARCHIVED" })] })
    await expect(
      archived.service.update({ ...actor, portfolioItemId: PORTFOLIO_ID, title: "Changed" }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const publishedUnverified = harness({
      rows: [portfolioRow({ status: "PUBLISHED" })],
      verification: { identity: "SUBMITTED", trade: "APPROVED" },
    })
    await expect(
      publishedUnverified.service.update({
        ...actor,
        portfolioItemId: PORTFOLIO_ID,
        title: "Changed",
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
    expect(publishedUnverified.updates).toHaveLength(0)
    expect(publishedUnverified.audits).toHaveLength(0)

    const stale = harness({ rows: [portfolioRow()] })
    await expect(
      stale.service.update({
        ...actor,
        portfolioItemId: PORTFOLIO_ID,
        title: "Changed",
        ifMatch: '"stale-etag"',
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const other = harness({ rows: [portfolioRow()] })
    await expect(
      other.service.update({
        ...otherActor,
        portfolioItemId: PORTFOLIO_ID,
        title: "Hijacked",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("publishes only through active Offer + approved identity and trade, and audits with the capability", async () => {
    const h = harness({ rows: [portfolioRow()] })
    const published = await h.service.publish({ ...actor, portfolioItemId: PORTFOLIO_ID })
    expect(published.status).toBe("PUBLISHED")
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(PORTFOLIO_AUDIT_ACTIONS.published)
    expect(h.audits[0]?.[15]).toBe("services.service.publish")

    for (const [label, options] of [
      ["no identity", { verification: { identity: "PENDING", trade: "APPROVED" } }],
      ["no trade", { verification: { identity: "APPROVED", trade: "PENDING" } }],
      ["no Offer", { activities: [] }],
    ] as const) {
      const denied = harness({ rows: [portfolioRow()], ...options })
      await expect(
        denied.service.publish({ ...actor, portfolioItemId: PORTFOLIO_ID }),
        label,
      ).rejects.toMatchObject({
        code: label === "no Offer" ? "ACTIVITY_INACTIVE" : "VERIFICATION_REQUIRED",
        statusCode: 403,
      })
      expect(denied.updates, label).toHaveLength(0)
      expect(denied.audits, label).toHaveLength(0)
    }

    const already = harness({ rows: [portfolioRow({ status: "PUBLISHED" })] })
    await expect(
      already.service.publish({ ...actor, portfolioItemId: PORTFOLIO_ID }),
    ).resolves.toMatchObject({ status: "PUBLISHED" })
    expect(already.updates).toHaveLength(0)
    expect(already.audits).toHaveLength(0)

    const archived = harness({ rows: [portfolioRow({ status: "ARCHIVED" })] })
    await expect(
      archived.service.publish({ ...actor, portfolioItemId: PORTFOLIO_ID }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })

  it("unpublishes and archives with audit, idempotent same-state calls and archived immutability", async () => {
    const h = harness({ rows: [portfolioRow({ status: "PUBLISHED" })] })
    const unpublished = await h.service.unpublish({ ...actor, portfolioItemId: PORTFOLIO_ID })
    expect(unpublished.status).toBe("DRAFT")
    expect(h.audits[0]?.[4]).toBe(PORTFOLIO_AUDIT_ACTIONS.unpublished)

    const draft = harness({ rows: [portfolioRow()] })
    await expect(
      draft.service.unpublish({ ...actor, portfolioItemId: PORTFOLIO_ID }),
    ).resolves.toMatchObject({ status: "DRAFT" })
    expect(draft.audits).toHaveLength(0)

    const archive = harness({ rows: [portfolioRow({ status: "PUBLISHED" })] })
    const archived = await archive.service.archive({ ...actor, portfolioItemId: PORTFOLIO_ID })
    expect(archived.status).toBe("ARCHIVED")
    expect(archive.audits[0]?.[4]).toBe(PORTFOLIO_AUDIT_ACTIONS.archived)

    const archivedAgain = harness({ rows: [portfolioRow({ status: "ARCHIVED" })] })
    await expect(
      archivedAgain.service.unpublish({ ...actor, portfolioItemId: PORTFOLIO_ID }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })
})

describe("services portfolio service — public media upload and public projection", () => {
  it("issues a pre-signed PUT only to public-media under the caller's owned prefix and audits it", async () => {
    const h = harness()
    const upload = await h.service.beginMediaUpload({
      ...actor,
      contentType: "image/jpeg",
      sizeBytes: 2048,
    })

    expect(upload).toMatchObject({
      bucket: "public-media",
      uploadUrl: "https://storage.test/public-upload",
      headers: { "content-type": "image/jpeg" },
      expiresAt: "2026-12-20T00:10:00.000Z",
      publicUrl: "https://media.hivorr.test/portfolio/1.jpg",
    })
    expect(upload.mediaKey).toMatch(/^public-media\/portfolio\/[0-9a-f-]{36}\.jpg$/)
    expect(h.presignCalls).toHaveLength(1)
    expect(h.presignCalls[0]).toMatchObject({
      contentType: "image/jpeg",
      expiresIn: 600,
      bucket: "public",
    })
    expect(String(h.presignCalls[0]?.key)).toMatch(/^portfolio\/[0-9a-f-]{36}\.jpg$/)
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(PORTFOLIO_AUDIT_ACTIONS.mediaUploadGranted)
    expect(h.audits[0]?.[5]).toBe("service_portfolio_media")
  })

  it("refuses disallowed types, oversized files, inactive Offer and unconfigured public storage before signing", async () => {
    const h = harness()
    for (const bad of [
      { contentType: "image/svg+xml", sizeBytes: 1024 },
      { contentType: "application/pdf", sizeBytes: 1024 },
      { contentType: "image/jpeg", sizeBytes: 0 },
      { contentType: "image/jpeg", sizeBytes: 10 * 1024 * 1024 + 1 },
      { contentType: "image/jpeg", sizeBytes: 1.5 },
    ]) {
      await expect(h.service.beginMediaUpload({ ...actor, ...bad })).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    expect(h.presignCalls).toHaveLength(0)
    expect(h.audits).toHaveLength(0)

    const inactive = harness({ activities: [] })
    await expect(
      inactive.service.beginMediaUpload({ ...actor, contentType: "image/png", sizeBytes: 1024 }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
    expect(inactive.presignCalls).toHaveLength(0)

    const noStorage = harness({ storageConfigured: false })
    await expect(
      noStorage.service.beginMediaUpload({ ...actor, contentType: "image/png", sizeBytes: 1024 }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })

    const noPublic = harness({ publicMediaConfigured: false })
    await expect(
      noPublic.service.beginMediaUpload({ ...actor, contentType: "image/png", sizeBytes: 1024 }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })

    const failed = harness({ presignError: true })
    await expect(
      failed.service.beginMediaUpload({ ...actor, contentType: "image/png", sizeBytes: 1024 }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
  })

  it("projects only the public allowlist, sanitises private media keys and hides non-published items", async () => {
    const h = harness({
      rows: [
        portfolioRow({ status: "PUBLISHED" }),
        portfolioRow({
          id: PORTFOLIO_ID_2,
          status: "PUBLISHED",
          media_key: "private-documents/leaked.jpg",
        }),
        portfolioRow({
          id: "01900000-0000-7000-8000-000000000114",
          status: "DRAFT",
        }),
      ],
    })
    const publicItem = await h.service.getPublicItem({
      ...actor,
      portfolioItemId: PORTFOLIO_ID,
    })
    expect(Object.keys(publicItem).sort()).toEqual(
      ["description", "id", "mediaKey", "professionId", "status", "title"].sort(),
    )
    expect(publicItem).not.toHaveProperty("professionalAccountId")
    expect(publicItem).not.toHaveProperty("createdAt")
    expect(publicItem).not.toHaveProperty("updatedAt")
    expect(publicItem).toMatchObject({ id: PORTFOLIO_ID, mediaKey: MEDIA_KEY })

    const list = await h.service.listPublicForProfessional({
      ...actor,
      professionalAccountId: ACCOUNT_ID,
    })
    expect(list).toHaveLength(2)
    expect(list[1]?.mediaKey).toBeNull()
    expect(JSON.stringify(list)).not.toContain("private-documents")

    await expect(
      h.service.getPublicItem({
        ...actor,
        portfolioItemId: "01900000-0000-7000-8000-000000000114",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.getPublicItem({ ...actor, portfolioItemId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.listPublicForProfessional({ ...actor, professionalAccountId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(h.audits).toHaveLength(0)
  })

  it("declares every portfolio audit action in the platform catalogue", () => {
    for (const action of Object.values(PORTFOLIO_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})
