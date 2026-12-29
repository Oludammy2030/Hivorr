import { describe, expect, it } from "vitest"

import { encodeCursor } from "../server/src/common/pagination"
import type { DatabaseService } from "../server/src/db/database.service"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import {
  SERVICE_LISTING_AUDIT_ACTIONS,
  ServicesListingService,
} from "../server/src/modules/services/listing.service"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_ACCOUNT_ID_2 = "44444444-4444-4444-8444-444444444444"
const OTHER_ACCOUNT_ID_3 = "55555555-5555-4555-8555-555555555555"
const OTHER_ACCOUNT_ID_4 = "66666666-6666-4666-8666-666666666666"
const LISTING_ID = "01900000-0000-7000-8000-000000000001"
const LISTING_ID_2 = "01900000-0000-7000-8000-000000000002"
const LISTING_ID_3 = "01900000-0000-7000-8000-000000000003"
const PROFESSION_ID = "01900000-0000-7000-8000-0000000000a1"
const NOW = "2026-12-20T00:00:00.000Z"
const LATER = "2026-12-20T01:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-listing",
}

interface ListingRow {
  id: string
  professional_account_id: string
  title: string
  description: string
  profession_id: string | null
  skills: string[]
  rate_amount: string
  currency: string
  status: "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"
  published_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

interface SearchRow extends ListingRow {
  revealed_rating: string | number | null
  completed_engagements: number
  published_at_key: string | null
}

interface QueryCall {
  readonly text: string
  readonly values?: readonly unknown[]
}

interface Options {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly grants?: readonly Record<string, unknown>[]
  readonly currentRow?: ListingRow | null
  readonly updatedRow?: ListingRow
  readonly insertRow?: ListingRow
  readonly mineRows?: readonly ListingRow[]
  readonly detailRow?: ListingRow | null
  readonly portfolioRows?: readonly Record<string, unknown>[]
  readonly searchRows?: readonly SearchRow[]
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

function listingRow(overrides: Partial<ListingRow> = {}): ListingRow {
  return {
    id: LISTING_ID,
    professional_account_id: ACCOUNT_ID,
    title: "Plumbing repair",
    description: "Fix a leaking sink",
    profession_id: PROFESSION_ID,
    skills: ["plumbing"],
    rate_amount: "15000.0000",
    currency: "NGN",
    status: "DRAFT",
    published_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function searchRow(overrides: Partial<SearchRow> = {}): SearchRow {
  return {
    ...listingRow({
      professional_account_id: OTHER_ACCOUNT_ID,
      status: "PUBLISHED",
      published_at: new Date(NOW),
    }),
    revealed_rating: "4.50",
    completed_engagements: 7,
    published_at_key: "2026-12-20T00:00:00.000Z",
    ...overrides,
  }
}

function harness(options: Options = {}) {
  const queries: QueryCall[] = []
  const clientQueries: QueryCall[] = []
  const audits: unknown[][] = []
  const updates: QueryCall[] = []
  const inserts: QueryCall[] = []

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      clientQueries.push({ text, values })
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("from identity.grants")) {
        return { rows: options.grants ?? [], rowCount: 0 }
      }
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
      if (text.includes("from identity.accounts")) {
        return { rows: [{ kyc_tier: "tier_1" }], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values })

      if (text.includes("insert into services.service_listings")) {
        inserts.push({ text, values })
        return {
          rows: [options.insertRow ?? listingRow()],
          rowCount: 1,
        }
      }

      if (text.includes("update services.service_listings")) {
        updates.push({ text, values })
        const current = options.currentRow ?? listingRow()
        if (options.updatedRow) return { rows: [options.updatedRow], rowCount: 1 }
        if (text.includes("set status = 'PUBLISHED'")) {
          return {
            rows: [
              {
                ...current,
                status: "PUBLISHED",
                published_at: current.published_at ?? new Date(NOW),
                updated_at: new Date(LATER),
              },
            ],
            rowCount: 1,
          }
        }
        if (text.includes("set status = 'PAUSED'")) {
          return {
            rows: [{ ...current, status: "PAUSED", updated_at: new Date(LATER) }],
            rowCount: 1,
          }
        }
        if (text.includes("set status = 'ARCHIVED'")) {
          return {
            rows: [{ ...current, status: "ARCHIVED", updated_at: new Date(LATER) }],
            rowCount: 1,
          }
        }
        return { rows: [{ ...current, updated_at: new Date(LATER) }], rowCount: 1 }
      }

      if (text.includes("from services.service_listings") && text.includes("for update")) {
        return { rows: options.currentRow ? [options.currentRow] : [], rowCount: 1 }
      }

      if (text.includes("from services.service_listings l")) {
        return { rows: options.searchRows ?? [], rowCount: options.searchRows?.length ?? 0 }
      }

      if (
        text.includes("from services.service_listings") &&
        text.includes("status = 'PUBLISHED'")
      ) {
        return { rows: options.detailRow ? [options.detailRow] : [], rowCount: 1 }
      }

      if (
        text.includes("from services.service_listings") &&
        text.includes("where professional_account_id = $1")
      ) {
        return { rows: options.mineRows ?? [], rowCount: options.mineRows?.length ?? 0 }
      }

      if (text.includes("from services.portfolio_items")) {
        return {
          rows: options.portfolioRows ?? [],
          rowCount: options.portfolioRows?.length ?? 0,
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

  return {
    service: new ServicesListingService(database),
    queries,
    clientQueries,
    audits,
    updates,
    inserts,
  }
}

function actor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    context,
    ...overrides,
  }
}

describe("services listing service — drafts", () => {
  it("creates a private draft for an active Offer account before verification", async () => {
    const { service, inserts, audits } = harness({ verification: {} })

    const view = await service.create({
      ...actor(),
      title: "  Plumbing repair  ",
      description: "  Fix a leaking sink  ",
      professionId: PROFESSION_ID,
      skills: ["plumbing", " Plumbing ", "pipe fitting"],
      rateAmount: "15000.0000",
      currency: "NGN",
    })

    expect(view).toMatchObject({
      id: LISTING_ID,
      status: "DRAFT",
      currency: "NGN",
      publishedAt: null,
    })
    expect(inserts).toHaveLength(1)
    expect(inserts[0]?.values).toEqual([
      ACCOUNT_ID,
      "Plumbing repair",
      "Fix a leaking sink",
      PROFESSION_ID,
      ["plumbing", "pipe fitting"],
      "15000.0000",
      "NGN",
    ])
    expect(audits).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(SERVICE_LISTING_AUDIT_ACTIONS.created)
    expect(audits[0]?.[5]).toBe("service_listing")
    expect(audits[0]?.[15]).toBeNull()
  })

  it("rejects a non-NGN currency before touching the database", async () => {
    const { service, queries, audits } = harness()

    await expect(
      service.create({
        ...actor(),
        title: "Plumbing repair",
        description: "Fix a leaking sink",
        rateAmount: "15000.0000",
        currency: "USD",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(queries).toHaveLength(0)
    expect(audits).toHaveLength(0)
  })

  it("refuses a draft when Offer services is inactive or restricted", async () => {
    for (const state of ["INACTIVE", "RESTRICTED", "SUSPENDED"]) {
      const { service, inserts, audits } = harness({
        activities: [{ activity_id: "services.offer", state }],
      })

      await expect(
        service.create({
          ...actor(),
          title: "Plumbing repair",
          description: "Fix a leaking sink",
          rateAmount: "15000.0000",
          currency: "NGN",
        }),
      ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
      expect(inserts, state).toHaveLength(0)
      expect(audits, state).toHaveLength(0)
    }
  })
})

describe("services listing service — publish gate", () => {
  it("denies publish without approved identity and trade lanes", async () => {
    for (const verification of [
      { identity: "SUBMITTED", trade: "APPROVED" },
      { identity: "APPROVED", trade: "NOT_STARTED" },
      {},
    ]) {
      const { service, updates, audits } = harness({
        currentRow: listingRow(),
        verification,
      })

      await expect(service.publish(actor({ id: LISTING_ID }))).rejects.toMatchObject({
        code: "VERIFICATION_REQUIRED",
        statusCode: 403,
      })
      expect(updates).toHaveLength(0)
      expect(audits).toHaveLength(0)
    }
  })

  it("denies publish when the Offer activity is not active", async () => {
    const { service, updates, audits } = harness({
      currentRow: listingRow(),
      activities: [{ activity_id: "services.offer", state: "INACTIVE" }],
    })

    await expect(service.publish(actor({ id: LISTING_ID }))).rejects.toMatchObject({
      code: "ACTIVITY_INACTIVE",
      statusCode: 403,
    })
    expect(updates).toHaveLength(0)
    expect(audits).toHaveLength(0)
  })

  it("publishes when Offer, identity and trade are approved and audits with capability", async () => {
    const { service, updates, audits } = harness({ currentRow: listingRow() })

    const view = await service.publish(actor({ id: LISTING_ID }))

    expect(view.status).toBe("PUBLISHED")
    expect(view.publishedAt).not.toBeNull()
    expect(updates).toHaveLength(1)
    expect(updates[0]?.text).toContain("set status = 'PUBLISHED'")
    expect(audits).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(SERVICE_LISTING_AUDIT_ACTIONS.published)
    expect(audits[0]?.[7]).toContain("DRAFT")
    expect(audits[0]?.[8]).toContain("PUBLISHED")
    expect(audits[0]?.[15]).toBe("services.service.publish")
  })

  it("returns not found for another account's listing", async () => {
    const { service, updates, audits } = harness({ currentRow: null })

    await expect(service.publish(actor({ id: LISTING_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    expect(updates).toHaveLength(0)
    expect(audits).toHaveLength(0)
  })

  it("refuses to publish an archived listing", async () => {
    const { service, updates } = harness({
      currentRow: listingRow({ status: "ARCHIVED" }),
    })

    await expect(service.publish(actor({ id: LISTING_ID }))).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })
    expect(updates).toHaveLength(0)
  })

  it("enforces an optional If-Match precondition against the locked row", async () => {
    const stale = harness({ currentRow: listingRow() })
    await expect(
      stale.service.publish(actor({ id: LISTING_ID, ifMatch: '"stale"' })),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(stale.updates).toHaveLength(0)

    const current = harness({ currentRow: listingRow() })
    const view = await current.service.publish(actor({ id: LISTING_ID, ifMatch: `W/"${NOW}"` }))
    expect(view.status).toBe("PUBLISHED")
  })
})

describe("services listing service — edit, pause and archive", () => {
  it("updates an owned draft and audits the before and after state", async () => {
    const updated = listingRow({
      title: "Emergency plumbing",
      description: "Fix a leaking sink",
      updated_at: new Date(LATER),
    })
    const { service, updates, audits } = harness({
      currentRow: listingRow(),
      updatedRow: updated,
    })

    const view = await service.update(actor({ id: LISTING_ID, title: "Emergency plumbing" }))

    expect(view.title).toBe("Emergency plumbing")
    expect(updates).toHaveLength(1)
    expect(updates[0]?.values).toContain("Emergency plumbing")
    expect(audits).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(SERVICE_LISTING_AUDIT_ACTIONS.updated)
    expect(audits[0]?.[7]).toContain("Plumbing repair")
    expect(audits[0]?.[8]).toContain("Emergency plumbing")
  })

  it("returns not found for another account's listing and refuses archived edits", async () => {
    const missing = harness({ currentRow: null })
    await expect(
      missing.service.update(actor({ id: LISTING_ID, title: "Other" })),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const archived = harness({ currentRow: listingRow({ status: "ARCHIVED" }) })
    await expect(
      archived.service.update(actor({ id: LISTING_ID, title: "Other" })),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const publishedUnverified = harness({
      currentRow: listingRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
      verification: { identity: "SUBMITTED", trade: "APPROVED" },
    })
    await expect(
      publishedUnverified.service.update(actor({ id: LISTING_ID, title: "Changed" })),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })
    expect(publishedUnverified.updates).toHaveLength(0)
    expect(publishedUnverified.audits).toHaveLength(0)

    const publishedApproved = harness({
      currentRow: listingRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
    })
    const publishedUpdated = await publishedApproved.service.update(
      actor({ id: LISTING_ID, title: "Updated published listing" }),
    )
    expect(publishedUpdated.status).toBe("PUBLISHED")
    expect(publishedApproved.updates).toHaveLength(1)
    expect(publishedApproved.updates[0]?.values).toContain("Updated published listing")
    expect(publishedApproved.audits).toHaveLength(1)
  })

  it("rejects a USD edit before touching the database", async () => {
    const { service, queries } = harness()

    await expect(service.update(actor({ id: LISTING_ID, currency: "USD" }))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    })
    expect(queries).toHaveLength(0)
  })

  it("pauses a published listing and refuses pausing a draft", async () => {
    const published = harness({
      currentRow: listingRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
    })
    const view = await published.service.pause(actor({ id: LISTING_ID }))
    expect(view.status).toBe("PAUSED")
    expect(published.audits[0]?.[4]).toBe(SERVICE_LISTING_AUDIT_ACTIONS.paused)

    const draft = harness({ currentRow: listingRow() })
    await expect(draft.service.pause(actor({ id: LISTING_ID }))).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })
    expect(draft.audits).toHaveLength(0)
  })

  it("archives an owned listing and audits the change", async () => {
    const { service, audits } = harness({
      currentRow: listingRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
    })

    const view = await service.archive(actor({ id: LISTING_ID }))

    expect(view.status).toBe("ARCHIVED")
    expect(audits).toHaveLength(1)
    expect(audits[0]?.[4]).toBe(SERVICE_LISTING_AUDIT_ACTIONS.archived)
  })

  it("declares every listing mutation audit action in the platform catalogue", () => {
    for (const action of Object.values(SERVICE_LISTING_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})

describe("services listing service — private reads and public projections", () => {
  it("lists only the caller's own listings including drafts", async () => {
    const { service, queries } = harness({
      mineRows: [
        listingRow({ id: LISTING_ID, status: "DRAFT" }),
        listingRow({ id: LISTING_ID_2, status: "PAUSED" }),
      ],
    })

    const rows = await service.listMine(actor())

    expect(rows.map((row) => row.status)).toEqual(["DRAFT", "PAUSED"])
    expect(queries[0]?.values).toEqual([ACCOUNT_ID])
    expect(queries[0]?.text).toContain("where professional_account_id = $1")
  })

  it("returns only the public projection and published portfolio items", async () => {
    const { service, queries } = harness({
      detailRow: listingRow({
        status: "PUBLISHED",
        published_at: new Date(NOW),
      }),
      portfolioRows: [
        {
          id: LISTING_ID_2,
          title: "Bathroom refit",
          description: "Full refit",
          media_key: "public-media/portfolio/bath.jpg",
          profession_id: PROFESSION_ID,
          status: "PUBLISHED",
        },
      ],
    })

    const detail = await service.getPublicDetail(actor({ id: LISTING_ID }))

    expect(Object.keys(detail).sort()).toEqual(
      [
        "currency",
        "description",
        "id",
        "portfolio",
        "professionId",
        "publishedAt",
        "rateAmount",
        "skills",
        "status",
        "title",
      ].sort(),
    )
    expect(detail).not.toHaveProperty("professionalAccountId")
    expect(detail).not.toHaveProperty("createdAt")
    expect(detail).not.toHaveProperty("updatedAt")
    expect(detail.portfolio).toHaveLength(1)
    expect(detail.portfolio[0]).toEqual({
      id: LISTING_ID_2,
      title: "Bathroom refit",
      description: "Full refit",
      mediaKey: "public-media/portfolio/bath.jpg",
      professionId: PROFESSION_ID,
      status: "PUBLISHED",
    })
    expect(queries[0]?.text).toContain("where id = $1 and status = 'PUBLISHED'")
    expect(queries[1]?.text).toContain(
      "where professional_account_id = $1 and status = 'PUBLISHED'",
    )
    expect(queries[1]?.text).toContain("limit 20")
  })

  it("never projects a private-documents media key in the listing portfolio projection", async () => {
    const { service } = harness({
      detailRow: listingRow({ status: "PUBLISHED", published_at: new Date(NOW) }),
      portfolioRows: [
        {
          id: LISTING_ID_2,
          title: "Bathroom refit",
          description: "Full refit",
          media_key: "private-documents/leaked.jpg",
          profession_id: PROFESSION_ID,
          status: "PUBLISHED",
        },
      ],
    })

    const detail = await service.getPublicDetail(actor({ id: LISTING_ID }))
    expect(detail.portfolio[0]?.mediaKey).toBeNull()
    expect(JSON.stringify(detail)).not.toContain("private-documents")
  })

  it("returns not found for a draft or another account's private listing", async () => {
    const { service } = harness({ detailRow: null })

    await expect(service.getPublicDetail(actor({ id: LISTING_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
  })
})

describe("services listing service — discovery and search", () => {
  it("applies the approved order through the pure engine and public metrics helper", async () => {
    const { service, queries } = harness({
      searchRows: [
        searchRow({
          id: LISTING_ID,
          title: "Plumbing repair",
          published_at_key: "2026-12-20T00:00:00.000Z",
        }),
      ],
    })

    const page = await service.search({
      ...actor(),
      query: {
        q: "  plumbing  ",
        professionId: PROFESSION_ID,
        skills: " Plumbing, Pipe  Fitting ",
        limit: 2,
      },
    })

    expect(page.data).toHaveLength(1)
    expect(Object.keys(page.data[0] ?? {}).sort()).toEqual(
      [
        "currency",
        "description",
        "id",
        "professionId",
        "publishedAt",
        "rateAmount",
        "skills",
        "status",
        "title",
      ].sort(),
    )
    expect(page.data[0]).not.toHaveProperty("professionalAccountId")

    const sql = queries[0]?.text ?? ""
    expect(sql).toContain("services.public_completed_engagement_count")
    expect(sql).toContain("from services.service_listings l")
    expect(sql).toContain("where l.status = 'PUBLISHED'")
    expect(sql.indexOf("where l.status = 'PUBLISHED'")).toBeLessThan(sql.indexOf("limit 500"))
    expect(sql).toContain("order by l.published_at desc nulls last, l.id asc")
    expect(sql).toContain("limit 500")
    expect(queries[0]?.values).toEqual(["plumbing"])
  })

  it("excludes inactive accounts, inactive Offer, unapproved lanes, unpublished, self and skill mismatches", async () => {
    const { service } = harness({
      inactiveAccounts: new Set([OTHER_ACCOUNT_ID_2]),
      eligibility: new Map([
        [
          OTHER_ACCOUNT_ID_3,
          {
            offerActive: false,
            hireActive: true,
            identityApproved: true,
            tradeApproved: true,
          },
        ],
        [
          OTHER_ACCOUNT_ID_4,
          {
            offerActive: true,
            hireActive: true,
            identityApproved: false,
            tradeApproved: true,
          },
        ],
      ]),
      searchRows: [
        searchRow({ id: LISTING_ID, professional_account_id: ACCOUNT_ID }),
        searchRow({
          id: LISTING_ID_2,
          professional_account_id: OTHER_ACCOUNT_ID_2,
          title: "Inactive account",
        }),
        searchRow({
          id: LISTING_ID_3,
          professional_account_id: OTHER_ACCOUNT_ID_3,
          title: "Inactive offer",
        }),
        searchRow({
          id: "01900000-0000-7000-8000-000000000004",
          professional_account_id: OTHER_ACCOUNT_ID_4,
          title: "Unapproved identity",
        }),
        searchRow({
          id: "01900000-0000-7000-8000-000000000005",
          professional_account_id: OTHER_ACCOUNT_ID,
          title: "Draft listing",
          status: "DRAFT",
          published_at: null,
          published_at_key: null,
        }),
        searchRow({
          id: "01900000-0000-7000-8000-000000000006",
          professional_account_id: OTHER_ACCOUNT_ID,
          title: "Electrical work",
          skills: ["electrical"],
        }),
        searchRow({
          id: "01900000-0000-7000-8000-000000000007",
          professional_account_id: OTHER_ACCOUNT_ID,
          title: "Eligible plumbing",
        }),
      ],
    })

    const page = await service.search({
      ...actor(),
      query: { skills: "plumbing" },
    })

    expect(page.data.map((row) => row.id)).toEqual(["01900000-0000-7000-8000-000000000007"])
  })

  it("returns stable cursor pages through the engine order", async () => {
    const first = searchRow({
      id: LISTING_ID,
      revealed_rating: "4.50",
      completed_engagements: 7,
      published_at_key: "2026-12-20T00:00:00.000Z",
    })
    const second = searchRow({
      id: LISTING_ID_2,
      revealed_rating: null,
      completed_engagements: 3,
      published_at_key: "2026-12-19T00:00:00.000Z",
    })
    const third = searchRow({
      id: LISTING_ID_3,
      revealed_rating: null,
      completed_engagements: 1,
      published_at_key: "2026-12-18T00:00:00.000Z",
    })

    const pageOne = harness({ searchRows: [first, second, third] })
    const result = await pageOne.service.search({ ...actor(), query: { limit: 2 } })

    expect(result.data.map((row) => row.id)).toEqual([LISTING_ID, LISTING_ID_2])
    expect(result.page).toMatchObject({ hasMore: true })
    expect(result.page.nextCursor).toBeTypeOf("string")

    const pageTwo = harness({ searchRows: [first, second, third] })
    const next = await pageTwo.service.search({
      ...actor(),
      query: { limit: 2, cursor: result.page.nextCursor ?? "" },
    })

    expect(next.data.map((row) => row.id)).toEqual([LISTING_ID_3])
    expect(next.page).toEqual({ hasMore: false, nextCursor: null })
  })

  it("rejects malformed and incomplete cursors before touching the database", async () => {
    const { service, queries } = harness()

    await expect(
      service.search({ ...actor(), query: { cursor: "not-a-cursor" } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const incomplete = encodeCursor(JSON.stringify({ e: 1, r: -1, c: 0, p: NOW, id: LISTING_ID }))
    await expect(
      service.search({ ...actor(), query: { cursor: incomplete } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(queries).toHaveLength(0)
  })
})
