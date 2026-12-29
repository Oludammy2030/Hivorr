import { describe, expect, it } from "vitest"

import { encodeCursor } from "../server/src/common/pagination"
import type { DatabaseService } from "../server/src/db/database.service"
import { canTransitionJob } from "../server/src/modules/services/domain/jobs"
import { JOB_AUDIT_ACTIONS, ServicesJobsService } from "../server/src/modules/services/jobs.service"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_ACCOUNT_ID_2 = "44444444-4444-4444-8444-444444444444"
const OTHER_ACCOUNT_ID_3 = "55555555-5555-4555-8555-555555555555"
const OTHER_ACCOUNT_ID_4 = "66666666-6666-4666-8666-666666666666"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const JOB_ID_2 = "01900000-0000-7000-8000-000000000012"
const JOB_ID_3 = "01900000-0000-7000-8000-000000000013"
const PROFESSION_ID = "01900000-0000-7000-8000-0000000000a1"
const BUSINESS_ID = "01900000-0000-7000-8000-0000000000b1"
const NOW = "2026-12-20T00:00:00.000Z"
const LATER = "2026-12-20T01:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-job",
}

interface JobRow {
  id: string
  client_account_id: string
  business_id: string | null
  title: string
  description: string
  profession_id: string | null
  budget_amount: string
  currency: string
  location_text: string | null
  status: "DRAFT" | "OPEN" | "PAUSED" | "CLOSED" | "CANCELLED"
  published_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

interface SearchJobRow {
  id: string
  client_account_id: string
  title: string
  description: string
  profession_id: string | null
  budget_amount: string
  currency: string
  location_text: string | null
  status: JobRow["status"]
  published_at: Date | string | null
  published_at_key: string | null
  revealed_rating: string | number | null
  completed_engagements: number
}

interface Options {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly member?: boolean
  readonly business?: { id: string; account_id: string } | null
  readonly currentRow?: JobRow | null
  readonly updatedRow?: JobRow
  readonly insertRow?: JobRow
  readonly mineRows?: readonly JobRow[]
  readonly detailRow?: JobRow | null
  readonly searchRows?: readonly SearchJobRow[]
  readonly inactiveAccounts?: ReadonlySet<string>
  readonly eligibility?: ReadonlyMap<
    string,
    {
      readonly offerActive: boolean
      readonly hireActive: boolean
      readonly identityApproved: boolean
      readonly tradeApproved: boolean
    }
  >
}

function jobRow(overrides: Partial<JobRow> = {}): JobRow {
  return {
    id: JOB_ID,
    client_account_id: ACCOUNT_ID,
    business_id: null,
    title: "Fix leaking sink",
    description: "Kitchen sink leaks under the cabinet",
    profession_id: PROFESSION_ID,
    budget_amount: "5000.0000",
    currency: "NGN",
    location_text: "Lagos",
    status: "DRAFT",
    published_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function searchRow(overrides: Partial<SearchJobRow> = {}): SearchJobRow {
  return {
    id: JOB_ID,
    client_account_id: OTHER_ACCOUNT_ID,
    title: "Fix leaking sink",
    description: "Kitchen sink leaks under the cabinet",
    profession_id: PROFESSION_ID,
    budget_amount: "5000.0000",
    currency: "NGN",
    location_text: "Lagos",
    status: "OPEN",
    published_at: new Date(NOW),
    published_at_key: "2026-12-20T00:00:00.000Z",
    revealed_rating: "4.50",
    completed_engagements: 0,
    ...overrides,
  }
}

function harness(options: Options = {}) {
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const audits: unknown[][] = []
  const updates: { text: string; values?: readonly unknown[] }[] = []
  const inserts: { text: string; values?: readonly unknown[] }[] = []

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("from identity.grants")) return { rows: [], rowCount: 0 }
      if (text.includes("from identity.public_active_account_ids")) {
        const ids = (values?.[0] as readonly string[] | undefined) ?? []
        const active = ids.filter((id) => !(options.inactiveAccounts?.has(id) ?? false))
        return {
          rows: active.map((account_id) => ({ account_id })),
          rowCount: active.length,
        }
      }
      if (text.includes("from profile.public_account_service_eligibility")) {
        const ids = (values?.[0] as readonly string[] | undefined) ?? []
        return {
          rows: ids.map((account_id) => {
            const override = options.eligibility?.get(account_id)
            return {
              account_id,
              offer_active: override?.offerActive ?? true,
              hire_active: override?.hireActive ?? true,
              identity_approved: override?.identityApproved ?? true,
              trade_approved: override?.tradeApproved ?? true,
            }
          }),
          rowCount: ids.length,
        }
      }
      if (text.includes("from profile.activity_activations")) {
        return {
          rows: options.activities ?? [{ activity_id: "services.hire", state: "ACTIVE" }],
          rowCount: 1,
        }
      }
      if (text.includes("from profile.verification_cases")) {
        const verification = options.verification ?? { business: "APPROVED" }
        return {
          rows: Object.entries(verification).map(([lane, state]) => ({ lane, state })),
          rowCount: Object.keys(verification).length,
        }
      }
      if (text.includes("from identity.memberships")) {
        return { rows: [{ present: options.member ?? true }], rowCount: 1 }
      }
      if (text.includes("from identity.accounts")) {
        return { rows: [{ kyc_tier: "tier_1" }], rowCount: 1 }
      }
      if (text.includes("from profile.businesses")) {
        return {
          rows: options.business === undefined ? [] : options.business ? [options.business] : [],
          rowCount: 1,
        }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values })

      if (text.includes("insert into services.jobs")) {
        inserts.push({ text, values })
        return { rows: [options.insertRow ?? jobRow()], rowCount: 1 }
      }

      if (text.includes("update services.jobs")) {
        updates.push({ text, values })
        const current = options.currentRow ?? jobRow()
        if (options.updatedRow) return { rows: [options.updatedRow], rowCount: 1 }
        if (text.includes("set status = $3")) {
          const target = String(values?.[2]) as JobRow["status"]
          return {
            rows: [
              {
                ...current,
                status: target,
                published_at:
                  target === "OPEN"
                    ? (current.published_at ?? new Date(NOW))
                    : current.published_at,
                updated_at: new Date(LATER),
              },
            ],
            rowCount: 1,
          }
        }
        return { rows: [{ ...current, updated_at: new Date(LATER) }], rowCount: 1 }
      }

      if (text.includes("from services.jobs") && text.includes("for update")) {
        return { rows: options.currentRow ? [options.currentRow] : [], rowCount: 1 }
      }

      if (text.includes("from services.jobs j")) {
        return { rows: options.searchRows ?? [], rowCount: options.searchRows?.length ?? 0 }
      }

      if (
        text.includes("from services.jobs") &&
        text.includes("where client_account_id = $1") &&
        text.includes("order by updated_at desc")
      ) {
        return { rows: options.mineRows ?? [], rowCount: options.mineRows?.length ?? 0 }
      }

      if (text.includes("from services.jobs") && text.includes("where id = $1")) {
        return { rows: options.detailRow ? [options.detailRow] : [], rowCount: 1 }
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

  return {
    service: new ServicesJobsService(database),
    queries,
    audits,
    updates,
    inserts,
  }
}

function actor(overrides: Record<string, unknown> = {}) {
  return { accountId: ACCOUNT_ID, userId: USER_ID, context, ...overrides }
}

const createBody = {
  title: "  Fix leaking sink  ",
  description: "  Kitchen sink leaks  ",
  professionId: PROFESSION_ID,
  budgetAmount: "5000.0000",
  currency: "NGN",
  locationText: "  Lagos  ",
}

describe("services jobs service — creation gates", () => {
  it("creates a personal job draft with active Hire and audits it", async () => {
    const { service, inserts, audits } = harness()

    const view = await service.create({ ...actor(), ...createBody })

    expect(view).toMatchObject({
      id: JOB_ID,
      status: "DRAFT",
      businessId: null,
      currency: "NGN",
      publishedAt: null,
    })
    expect(inserts[0]?.values).toEqual([
      ACCOUNT_ID,
      null,
      "Fix leaking sink",
      "Kitchen sink leaks",
      PROFESSION_ID,
      "5000.0000",
      "NGN",
      "Lagos",
    ])
    expect(audits[0]?.[4]).toBe(JOB_AUDIT_ACTIONS.created)
    expect(audits[0]?.[5]).toBe("service_job")
    expect(audits[0]?.[8]).toContain("services.job.post")
  })

  it("rejects non-NGN currency and invalid text before touching the database", async () => {
    const { service, queries } = harness()

    await expect(
      service.create({ ...actor(), ...createBody, currency: "USD" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(service.create({ ...actor(), ...createBody, title: "  " })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    expect(queries).toHaveLength(0)
  })

  it("refuses personal job creation without active Hire", async () => {
    for (const state of ["INACTIVE", "RESTRICTED", "SUSPENDED"]) {
      const { service, inserts, audits } = harness({
        activities: [{ activity_id: "services.hire", state }],
      })

      await expect(service.create({ ...actor(), ...createBody })).rejects.toMatchObject({
        code: "ACTIVITY_INACTIVE",
        statusCode: 403,
      })
      expect(inserts, state).toHaveLength(0)
      expect(audits, state).toHaveLength(0)
    }
  })

  it("refuses a business-backed job without approved business lane or membership", async () => {
    const unapproved = harness({ verification: { business: "SUBMITTED" } })
    await expect(
      unapproved.service.create({ ...actor(), ...createBody, businessId: BUSINESS_ID }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const noMember = harness({ member: false })
    await expect(
      noMember.service.create({ ...actor(), ...createBody, businessId: BUSINESS_ID }),
    ).rejects.toMatchObject({ code: "REPRESENTATIVE_REQUIRED", statusCode: 403 })

    const missingBusiness = harness({ business: null })
    await expect(
      missingBusiness.service.create({ ...actor(), ...createBody, businessId: BUSINESS_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const foreignBusiness = harness({
      business: { id: BUSINESS_ID, account_id: OTHER_ACCOUNT_ID },
    })
    await expect(
      foreignBusiness.service.create({ ...actor(), ...createBody, businessId: BUSINESS_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("allows a business-backed job when business lane, membership and own business are present", async () => {
    const { service, inserts, audits } = harness({
      business: { id: BUSINESS_ID, account_id: ACCOUNT_ID },
      insertRow: jobRow({ business_id: BUSINESS_ID }),
    })

    const view = await service.create({ ...actor(), ...createBody, businessId: BUSINESS_ID })

    expect(view.businessId).toBe(BUSINESS_ID)
    expect(inserts[0]?.values?.[1]).toBe(BUSINESS_ID)
    expect(audits[0]?.[8]).toContain("services.job.post.business")
  })
})

describe("services jobs service — edit and lifecycle", () => {
  it("updates an owned job and audits before and after", async () => {
    const updated = jobRow({
      title: "Emergency sink repair",
      updated_at: new Date(LATER),
    })
    const { service, updates, audits } = harness({
      currentRow: jobRow(),
      updatedRow: updated,
    })

    const view = await service.update(actor({ id: JOB_ID, title: "Emergency sink repair" }))

    expect(view.title).toBe("Emergency sink repair")
    expect(updates).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(JOB_AUDIT_ACTIONS.updated)
    expect(audits[0]?.[7]).toContain("Fix leaking sink")
    expect(audits[0]?.[8]).toContain("Emergency sink repair")
  })

  it("returns not found for another account's job and refuses closed or cancelled edits", async () => {
    const missing = harness({ currentRow: null })
    await expect(
      missing.service.update(actor({ id: JOB_ID, title: "Forged title" })),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    for (const status of ["CLOSED", "CANCELLED"] as const) {
      const closed = harness({ currentRow: jobRow({ status }) })
      await expect(
        closed.service.update(actor({ id: JOB_ID, title: "Forged title" })),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    }
  })

  it("enforces If-Match and rejects USD edits", async () => {
    const stale = harness({ currentRow: jobRow() })
    await expect(
      stale.service.update(actor({ id: JOB_ID, title: "New", ifMatch: '"stale"' })),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const current = harness({ currentRow: jobRow() })
    await expect(
      current.service.update(actor({ id: JOB_ID, title: "New", ifMatch: `W/"${NOW}"` })),
    ).resolves.toMatchObject({ id: JOB_ID })

    const usd = harness()
    await expect(usd.service.update(actor({ id: JOB_ID, currency: "USD" }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
  })

  it("requires the business capability when editing a business-backed job", async () => {
    const { service } = harness({
      currentRow: jobRow({ business_id: BUSINESS_ID }),
      verification: { business: "REJECTED" },
      business: { id: BUSINESS_ID, account_id: ACCOUNT_ID },
    })

    await expect(
      service.update(actor({ id: JOB_ID, title: "Updated title" })),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
  })

  it("publishes, pauses, resumes, closes and cancels with audit", async () => {
    const cases = [
      ["publish", "DRAFT", "OPEN", JOB_AUDIT_ACTIONS.published],
      ["pause", "OPEN", "PAUSED", JOB_AUDIT_ACTIONS.paused],
      ["resume", "PAUSED", "OPEN", JOB_AUDIT_ACTIONS.resumed],
      ["close", "OPEN", "CLOSED", JOB_AUDIT_ACTIONS.closed],
      ["cancel", "DRAFT", "CANCELLED", JOB_AUDIT_ACTIONS.cancelled],
    ] as const

    for (const [method, from, to, auditAction] of cases) {
      const { service, audits } = harness({
        currentRow: jobRow({ status: from, published_at: from === "OPEN" ? new Date(NOW) : null }),
      })
      const view = await service[method](actor({ id: JOB_ID }))
      expect(view.status, method).toBe(to)
      expect(audits[0]?.[4], method).toBe(auditAction)
      if (to === "OPEN") expect(view.publishedAt, method).not.toBeNull()
    }
  })

  it("refuses illegal job transitions and another account's job", async () => {
    const draftPause = harness({ currentRow: jobRow({ status: "DRAFT" }) })
    await expect(draftPause.service.pause(actor({ id: JOB_ID }))).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
      statusCode: 409,
    })

    const closedCancel = harness({ currentRow: jobRow({ status: "CLOSED" }) })
    await expect(closedCancel.service.cancel(actor({ id: JOB_ID }))).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
      statusCode: 409,
    })

    const missing = harness({ currentRow: null })
    await expect(missing.service.publish(actor({ id: JOB_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    expect(canTransitionJob("CLOSED", "OPEN")).toBe(false)
    expect(canTransitionJob("PAUSED", "OPEN")).toBe(true)
  })

  it("declares every job mutation audit action in the platform catalogue", () => {
    for (const action of Object.values(JOB_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})

describe("services jobs service — private reads, public detail and discovery", () => {
  it("lists the caller's own jobs including drafts", async () => {
    const { service, queries } = harness({
      mineRows: [jobRow({ status: "DRAFT" }), jobRow({ id: JOB_ID_2, status: "CLOSED" })],
    })

    const rows = await service.listMine(actor())

    expect(rows.map((row) => row.status)).toEqual(["DRAFT", "CLOSED"])
    expect(queries[0]?.values).toEqual([ACCOUNT_ID])
  })

  it("returns the full job to its owner and only the public projection to others while OPEN", async () => {
    const owner = harness({ detailRow: jobRow({ status: "DRAFT" }) })
    const ownerView = await owner.service.getDetail(actor({ id: JOB_ID }))
    expect(ownerView).toMatchObject({ id: JOB_ID, clientAccountId: ACCOUNT_ID })

    const other = harness({ detailRow: jobRow({ status: "OPEN", published_at: new Date(NOW) }) })
    const publicView = await other.service.getDetail(
      actor({ id: JOB_ID, accountId: OTHER_ACCOUNT_ID }),
    )
    expect(Object.keys(publicView).sort()).toEqual(
      [
        "budgetAmount",
        "currency",
        "description",
        "id",
        "locationText",
        "professionId",
        "publishedAt",
        "status",
        "title",
      ].sort(),
    )
    expect(publicView).not.toHaveProperty("clientAccountId")
    expect(publicView).not.toHaveProperty("businessId")

    const hidden = harness({ detailRow: jobRow({ status: "DRAFT" }) })
    await expect(
      hidden.service.getDetail(actor({ id: JOB_ID, accountId: OTHER_ACCOUNT_ID })),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("searches OPEN jobs through the pure engine with filters and stable cursor ordering", async () => {
    const first = searchRow()
    const second = searchRow({
      id: JOB_ID_2,
      revealed_rating: null,
      published_at_key: "2026-12-19T00:00:00.000Z",
    })
    const third = searchRow({
      id: JOB_ID_3,
      revealed_rating: null,
      completed_engagements: 0,
      published_at_key: "2026-12-18T00:00:00.000Z",
    })
    const { service, queries } = harness({ searchRows: [first, second, third] })

    const pageOne = await service.search({
      ...actor(),
      query: { q: "  sink ", professionId: PROFESSION_ID, locationText: " Lagos ", limit: 2 },
    })

    expect(pageOne.data.map((row) => row.id)).toEqual([JOB_ID, JOB_ID_2])
    expect(pageOne.data[0]).not.toHaveProperty("clientAccountId")
    expect(pageOne.page.hasMore).toBe(true)

    const sql = queries[0]?.text ?? ""
    expect(sql).toContain("from services.jobs j")
    expect(sql).toContain("services.public_completed_client_engagement_count")
    expect(sql).toContain("where j.status = 'OPEN'")
    expect(sql.indexOf("where j.status = 'OPEN'")).toBeLessThan(sql.indexOf("limit 500"))
    expect(sql).toContain("order by j.published_at desc nulls last, j.id asc")
    expect(sql).toContain("limit 500")
    expect(queries[0]?.values).toEqual(["sink"])

    const pageTwo = harness({ searchRows: [first, second, third] })
    const next = await pageTwo.service.search({
      ...actor(),
      query: { limit: 2, cursor: pageOne.page.nextCursor ?? "" },
    })
    expect(next.data.map((row) => row.id)).toEqual([JOB_ID_3])
    expect(next.page).toEqual({ hasMore: false, nextCursor: null })
  })

  it("excludes inactive accounts, inactive Hire, unpublished, self and location mismatches", async () => {
    const { service } = harness({
      inactiveAccounts: new Set([OTHER_ACCOUNT_ID_2]),
      eligibility: new Map([
        [
          OTHER_ACCOUNT_ID_3,
          {
            offerActive: true,
            hireActive: false,
            identityApproved: true,
            tradeApproved: true,
          },
        ],
      ]),
      searchRows: [
        searchRow({ id: JOB_ID, client_account_id: ACCOUNT_ID }),
        searchRow({
          id: JOB_ID_2,
          client_account_id: OTHER_ACCOUNT_ID_2,
          title: "Inactive account",
        }),
        searchRow({
          id: JOB_ID_3,
          client_account_id: OTHER_ACCOUNT_ID_3,
          title: "Inactive hire",
        }),
        searchRow({
          id: "01900000-0000-7000-8000-000000000014",
          client_account_id: OTHER_ACCOUNT_ID,
          title: "Draft job",
          status: "DRAFT",
          published_at: null,
          published_at_key: null,
        }),
        searchRow({
          id: "01900000-0000-7000-8000-000000000015",
          client_account_id: OTHER_ACCOUNT_ID_4,
          title: "Abuja job",
          location_text: "Abuja",
        }),
        searchRow({
          id: "01900000-0000-7000-8000-000000000016",
          client_account_id: OTHER_ACCOUNT_ID_4,
          title: "Eligible Lagos job",
          location_text: "Lagos Island",
        }),
      ],
    })

    const page = await service.search({
      ...actor(),
      query: { locationText: "Lagos" },
    })

    expect(page.data.map((row) => row.id)).toEqual(["01900000-0000-7000-8000-000000000016"])
  })

  it("rejects a malformed cursor before touching the database", async () => {
    const { service, queries } = harness()

    await expect(
      service.search({ ...actor(), query: { cursor: "not-a-cursor" } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const incomplete = encodeCursor(JSON.stringify({ e: 1, a: 1, r: -1, c: 0, p: NOW }))
    await expect(
      service.search({ ...actor(), query: { cursor: incomplete } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(queries).toHaveLength(0)
  })
})
