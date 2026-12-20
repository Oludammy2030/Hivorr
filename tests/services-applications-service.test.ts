import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import {
  APPLICATION_AUDIT_ACTIONS,
  ServicesApplicationsService,
} from "../server/src/modules/services/applications.service"
import {
  canTransitionApplication,
  decisionToStatus,
} from "../server/src/modules/services/domain/applications"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const APPLICATION_ID = "01900000-0000-7000-8000-000000000021"
const APPLICATION_ID_2 = "01900000-0000-7000-8000-000000000022"
const NOW = "2026-12-20T00:00:00.000Z"
const LATER = "2026-12-20T01:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-app",
}

interface ApplicationRow {
  id: string
  job_id: string
  professional_account_id: string
  cover_note: string
  proposed_amount: string | null
  currency: string | null
  status: "DRAFT" | "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "WITHDRAWN" | "ACCEPTED"
  submitted_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

interface Options {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly jobRow?: { id: string; client_account_id: string; status: string } | null
  readonly jobStatus?: string | null
  readonly ownedJob?: boolean
  readonly ownCurrentRow?: ApplicationRow | null
  readonly ownRow?: ApplicationRow | null
  readonly updatedRow?: ApplicationRow
  readonly insertRow?: ApplicationRow
  readonly mineRows?: readonly ApplicationRow[]
  readonly jobApplications?: readonly ApplicationRow[]
  readonly jobApplicationCurrent?: ApplicationRow | null
  readonly jobApplicationRow?: ApplicationRow | null
  readonly insertError?: { code: string }
}

function applicationRow(overrides: Partial<ApplicationRow> = {}): ApplicationRow {
  return {
    id: APPLICATION_ID,
    job_id: JOB_ID,
    professional_account_id: ACCOUNT_ID,
    cover_note: "I can fix this today",
    proposed_amount: null,
    currency: null,
    status: "DRAFT",
    submitted_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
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
      queries.push({ text, values })

      if (text.includes("insert into services.applications")) {
        inserts.push({ text, values })
        if (options.insertError) throw options.insertError
        return { rows: [options.insertRow ?? applicationRow()], rowCount: 1 }
      }

      if (text.includes("update services.applications")) {
        updates.push({ text, values })
        const current = options.ownCurrentRow ?? options.jobApplicationCurrent ?? applicationRow()
        if (options.updatedRow) return { rows: [options.updatedRow], rowCount: 1 }
        let target: ApplicationRow["status"] = current.status
        if (text.includes("set status = 'SUBMITTED'")) target = "SUBMITTED"
        else if (text.includes("set status = 'WITHDRAWN'")) target = "WITHDRAWN"
        else if (text.includes("set status = $3"))
          target = String(values?.[2]) as ApplicationRow["status"]
        return {
          rows: [
            {
              ...current,
              status: target,
              submitted_at:
                target === "SUBMITTED"
                  ? (current.submitted_at ?? new Date(NOW))
                  : current.submitted_at,
              updated_at: new Date(LATER),
            },
          ],
          rowCount: 1,
        }
      }

      if (text.includes("select id, client_account_id, status from services.jobs where id = $1")) {
        return {
          rows:
            options.jobRow === undefined
              ? [{ id: JOB_ID, client_account_id: OTHER_ACCOUNT_ID, status: "OPEN" }]
              : options.jobRow
                ? [options.jobRow]
                : [],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.jobs") &&
        text.includes("where id = $1 and client_account_id = $2")
      ) {
        return { rows: options.ownedJob ? [{ id: JOB_ID }] : [], rowCount: 1 }
      }

      if (text.includes("select status from services.jobs where id = $1")) {
        const status = options.jobStatus === undefined ? "OPEN" : options.jobStatus
        return { rows: status ? [{ status }] : [], rowCount: 1 }
      }

      if (
        text.includes("from services.applications") &&
        text.includes("where id = $1 and professional_account_id = $2") &&
        text.includes("for update")
      ) {
        return { rows: options.ownCurrentRow ? [options.ownCurrentRow] : [], rowCount: 1 }
      }

      if (
        text.includes("from services.applications") &&
        text.includes("where id = $1 and professional_account_id = $2")
      ) {
        return { rows: options.ownRow ? [options.ownRow] : [], rowCount: 1 }
      }

      if (
        text.includes("from services.applications") &&
        text.includes("where professional_account_id = $1") &&
        text.includes("order by created_at desc")
      ) {
        return { rows: options.mineRows ?? [], rowCount: options.mineRows?.length ?? 0 }
      }

      if (
        text.includes("from services.applications") &&
        text.includes("where job_id = $1") &&
        text.includes("order by created_at asc")
      ) {
        return {
          rows: options.jobApplications ?? [],
          rowCount: options.jobApplications?.length ?? 0,
        }
      }

      if (
        text.includes("from services.applications") &&
        text.includes("where id = $1 and job_id = $2") &&
        text.includes("for update")
      ) {
        return {
          rows: options.jobApplicationCurrent ? [options.jobApplicationCurrent] : [],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.applications") &&
        text.includes("where id = $1 and job_id = $2")
      ) {
        return { rows: options.jobApplicationRow ? [options.jobApplicationRow] : [], rowCount: 1 }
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
    service: new ServicesApplicationsService(database),
    queries,
    audits,
    updates,
    inserts,
  }
}

function actor(overrides: Record<string, unknown> = {}) {
  return { accountId: ACCOUNT_ID, userId: USER_ID, context, ...overrides }
}

describe("services applications service — draft creation", () => {
  it("creates a draft before verification when Offer is active", async () => {
    const { service, inserts, audits } = harness({ verification: {} })

    const view = await service.create({
      ...actor(),
      jobId: JOB_ID,
      coverNote: "  I can fix this today  ",
    })

    expect(view).toMatchObject({ id: APPLICATION_ID, status: "DRAFT", submittedAt: null })
    expect(inserts[0]?.values).toEqual([JOB_ID, ACCOUNT_ID, "I can fix this today", null, null])
    expect(audits[0]?.[4]).toBe(APPLICATION_AUDIT_ACTIONS.created)
    expect(audits[0]?.[5]).toBe("service_application")
  })

  it("refuses a draft when Offer is inactive or restricted", async () => {
    for (const state of ["INACTIVE", "RESTRICTED", "SUSPENDED"]) {
      const { service, inserts } = harness({
        activities: [{ activity_id: "services.offer", state }],
      })
      await expect(
        service.create({ ...actor(), jobId: JOB_ID, coverNote: "I can help" }),
      ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
      expect(inserts, state).toHaveLength(0)
    }
  })

  it("blocks self-application and hides non-open or foreign jobs", async () => {
    const own = harness({
      jobRow: { id: JOB_ID, client_account_id: ACCOUNT_ID, status: "OPEN" },
    })
    await expect(
      own.service.create({ ...actor(), jobId: JOB_ID, coverNote: "I can help" }),
    ).rejects.toMatchObject({ code: "SELF_DEALING_FORBIDDEN", statusCode: 403 })

    const missing = harness({ jobRow: null })
    await expect(
      missing.service.create({ ...actor(), jobId: JOB_ID, coverNote: "I can help" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const closed = harness({
      jobRow: { id: JOB_ID, client_account_id: OTHER_ACCOUNT_ID, status: "CLOSED" },
    })
    await expect(
      closed.service.create({ ...actor(), jobId: JOB_ID, coverNote: "I can help" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("validates the amount/currency pair and NGN only, and maps duplicate active applications", async () => {
    const { service, queries } = harness()

    await expect(
      service.create({ ...actor(), jobId: JOB_ID, coverNote: "Help", proposedAmount: "100.0000" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.create({ ...actor(), jobId: JOB_ID, coverNote: "Help", currency: "NGN" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.create({
        ...actor(),
        jobId: JOB_ID,
        coverNote: "Help",
        proposedAmount: "100.0000",
        currency: "USD",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.create({ ...actor(), jobId: JOB_ID, coverNote: "  " }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(queries).toHaveLength(0)

    const duplicate = harness({ insertError: { code: "23505" } })
    await expect(
      duplicate.service.create({ ...actor(), jobId: JOB_ID, coverNote: "Help" }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })
})

describe("services applications service — edit, submit and withdraw", () => {
  it("edits an owned draft and audits before and after", async () => {
    const updated = applicationRow({
      cover_note: "Updated note",
      proposed_amount: "4500.0000",
      currency: "NGN",
      updated_at: new Date(LATER),
    })
    const { service, updates, audits } = harness({
      ownCurrentRow: applicationRow(),
      updatedRow: updated,
    })

    const view = await service.update(
      actor({
        id: APPLICATION_ID,
        coverNote: "Updated note",
        proposedAmount: "4500.0000",
        currency: "NGN",
      }),
    )

    expect(view.coverNote).toBe("Updated note")
    expect(view.proposedAmount).toBe("4500.0000")
    expect(updates[0]?.values).toContain("Updated note")
    expect(updates[0]?.values).toContain("4500.0000")
    expect(audits[0]?.[4]).toBe(APPLICATION_AUDIT_ACTIONS.updated)
  })

  it("refuses edits of non-drafts, closed jobs, stale versions and other accounts", async () => {
    const missing = harness({ ownCurrentRow: null })
    await expect(
      missing.service.update(actor({ id: APPLICATION_ID, coverNote: "Other" })),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const submitted = harness({
      ownCurrentRow: applicationRow({ status: "SUBMITTED", submitted_at: new Date(NOW) }),
    })
    await expect(
      submitted.service.update(actor({ id: APPLICATION_ID, coverNote: "Other" })),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const closedJob = harness({ ownCurrentRow: applicationRow(), jobStatus: "CLOSED" })
    await expect(
      closedJob.service.update(actor({ id: APPLICATION_ID, coverNote: "Other" })),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const stale = harness({ ownCurrentRow: applicationRow() })
    await expect(
      stale.service.update(actor({ id: APPLICATION_ID, coverNote: "Other", ifMatch: '"stale"' })),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })

  it("denies submission without approved identity and trade lanes and allows it when approved", async () => {
    for (const verification of [
      { identity: "SUBMITTED", trade: "APPROVED" },
      { identity: "APPROVED", trade: "NOT_STARTED" },
      {},
    ]) {
      const denied = harness({ ownCurrentRow: applicationRow(), verification })
      await expect(denied.service.submit(actor({ id: APPLICATION_ID }))).rejects.toMatchObject({
        code: "VERIFICATION_REQUIRED",
        statusCode: 403,
      })
      expect(denied.updates).toHaveLength(0)
      expect(denied.audits).toHaveLength(0)
    }

    const inactive = harness({
      ownCurrentRow: applicationRow(),
      activities: [{ activity_id: "services.offer", state: "INACTIVE" }],
    })
    await expect(inactive.service.submit(actor({ id: APPLICATION_ID }))).rejects.toMatchObject({
      code: "ACTIVITY_INACTIVE",
      statusCode: 403,
    })

    const allowed = harness({ ownCurrentRow: applicationRow() })
    const view = await allowed.service.submit(actor({ id: APPLICATION_ID }))
    expect(view.status).toBe("SUBMITTED")
    expect(view.submittedAt).not.toBeNull()
    expect(allowed.audits[0]?.[4]).toBe(APPLICATION_AUDIT_ACTIONS.submitted)
    expect(allowed.audits[0]?.[15]).toBe("services.job.apply")
  })

  it("returns not-found for another account's application and refuses closed jobs on submit", async () => {
    const missing = harness({ ownCurrentRow: null })
    await expect(missing.service.submit(actor({ id: APPLICATION_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    const closed = harness({ ownCurrentRow: applicationRow(), jobStatus: "CLOSED" })
    await expect(closed.service.submit(actor({ id: APPLICATION_ID }))).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
      statusCode: 409,
    })

    const already = harness({
      ownCurrentRow: applicationRow({ status: "SUBMITTED", submitted_at: new Date(NOW) }),
    })
    const view = await already.service.submit(actor({ id: APPLICATION_ID }))
    expect(view.status).toBe("SUBMITTED")
    expect(already.audits).toHaveLength(0)
  })

  it("withdraws submitted or shortlisted applications and refuses draft or terminal states", async () => {
    for (const status of ["SUBMITTED", "SHORTLISTED"] as const) {
      const { service, audits } = harness({
        ownCurrentRow: applicationRow({
          status,
          submitted_at: new Date(NOW),
        }),
      })
      const view = await service.withdraw(actor({ id: APPLICATION_ID }))
      expect(view.status, status).toBe("WITHDRAWN")
      expect(audits[0]?.[4], status).toBe(APPLICATION_AUDIT_ACTIONS.withdrawn)
    }

    for (const status of ["DRAFT", "ACCEPTED", "REJECTED"] as const) {
      const { service } = harness({
        ownCurrentRow: applicationRow({
          status,
          submitted_at: status === "DRAFT" ? null : new Date(NOW),
        }),
      })
      await expect(service.withdraw(actor({ id: APPLICATION_ID }))).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
        statusCode: 409,
      })
    }
  })

  it("declares every application audit action in the platform catalogue", () => {
    for (const action of Object.values(APPLICATION_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})

describe("services applications service — own reads and owner review", () => {
  it("lists and reads only the caller's own applications", async () => {
    const { service } = harness({
      mineRows: [applicationRow(), applicationRow({ id: APPLICATION_ID_2, status: "SUBMITTED" })],
      ownRow: applicationRow(),
    })

    const rows = await service.listMine(actor())
    expect(rows.map((row) => row.id)).toEqual([APPLICATION_ID, APPLICATION_ID_2])

    const own = await service.getOwn(actor({ id: APPLICATION_ID }))
    expect(own.id).toBe(APPLICATION_ID)

    const missing = harness({ ownRow: null })
    await expect(missing.service.getOwn(actor({ id: APPLICATION_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
  })

  it("returns not-found to non-owners and requires active Hire to review", async () => {
    const notOwner = harness({ ownedJob: false })
    await expect(notOwner.service.listForJob(actor({ jobId: JOB_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    const inactive = harness({
      ownedJob: true,
      activities: [{ activity_id: "services.hire", state: "INACTIVE" }],
    })
    await expect(inactive.service.listForJob(actor({ jobId: JOB_ID }))).rejects.toMatchObject({
      code: "ACTIVITY_INACTIVE",
      statusCode: 403,
    })

    const owner = harness({
      ownedJob: true,
      activities: [{ activity_id: "services.hire", state: "ACTIVE" }],
      jobApplications: [applicationRow(), applicationRow({ id: APPLICATION_ID_2 })],
      jobApplicationRow: applicationRow(),
    })
    const rows = await owner.service.listForJob(actor({ jobId: JOB_ID }))
    expect(rows).toHaveLength(2)
    const one = await owner.service.getForJob(
      actor({ jobId: JOB_ID, applicationId: APPLICATION_ID }),
    )
    expect(one.id).toBe(APPLICATION_ID)
  })

  it("shortlists, rejects and accepts applications with audited capability", async () => {
    const cases = [
      ["SHORTLIST", "SUBMITTED", "SHORTLISTED"],
      ["REJECT", "SUBMITTED", "REJECTED"],
      ["ACCEPT", "SHORTLISTED", "ACCEPTED"],
    ] as const

    for (const [decision, from, to] of cases) {
      const { service, audits } = harness({
        ownedJob: true,
        activities: [{ activity_id: "services.hire", state: "ACTIVE" }],
        jobApplicationCurrent: applicationRow({
          status: from,
          submitted_at: new Date(NOW),
        }),
      })
      const view = await service.decide(
        actor({
          jobId: JOB_ID,
          applicationId: APPLICATION_ID,
          decision,
          reason: "Strong fit",
        }),
      )
      expect(view.status, decision).toBe(to)
      expect(audits[0]?.[4], decision).toBe(APPLICATION_AUDIT_ACTIONS.reviewed)
      expect(audits[0]?.[15], decision).toBe("services.application.review")
      expect(audits[0]?.[8], decision).toContain("Strong fit")
    }

    expect(decisionToStatus("SHORTLIST")).toBe("SHORTLISTED")
    expect(canTransitionApplication("ACCEPTED", "REJECTED")).toBe(false)
  })

  it("refuses illegal review transitions and hides applications from non-owners", async () => {
    const accepted = harness({
      ownedJob: true,
      activities: [{ activity_id: "services.hire", state: "ACTIVE" }],
      jobApplicationCurrent: applicationRow({ status: "ACCEPTED", submitted_at: new Date(NOW) }),
    })
    await expect(
      accepted.service.decide(
        actor({ jobId: JOB_ID, applicationId: APPLICATION_ID, decision: "REJECT" }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const nonOwner = harness({
      ownedJob: false,
      activities: [{ activity_id: "services.hire", state: "ACTIVE" }],
    })
    await expect(
      nonOwner.service.decide(
        actor({ jobId: JOB_ID, applicationId: APPLICATION_ID, decision: "ACCEPT" }),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const missingApplication = harness({
      ownedJob: true,
      activities: [{ activity_id: "services.hire", state: "ACTIVE" }],
      jobApplicationCurrent: null,
    })
    await expect(
      missingApplication.service.decide(
        actor({ jobId: JOB_ID, applicationId: APPLICATION_ID, decision: "ACCEPT" }),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})
