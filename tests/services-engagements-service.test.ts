import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import { canTransitionEngagement } from "../server/src/modules/services/domain/engagements"
import {
  ENGAGEMENT_AUDIT_ACTIONS,
  ServicesEngagementsService,
} from "../server/src/modules/services/engagements.service"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const OTHER_ACCOUNT_ID = "44444444-4444-4444-8444-444444444444"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const APPLICATION_ID = "01900000-0000-7000-8000-000000000021"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const MILESTONE_ID_2 = "01900000-0000-7000-8000-000000000042"
const NOW = "2026-12-20T00:00:00.000Z"
const LATER = "2026-12-20T01:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-engagement",
}

interface EngagementRow {
  id: string
  job_id: string
  application_id: string
  client_account_id: string
  professional_account_id: string
  title: string
  total_amount: string
  currency: string
  release_arrangement: "daily" | "weekly" | "monthly" | "milestone" | "completion"
  status: "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"
  terms_reference: string
  terms_version: number
  terms_snapshot: unknown
  completed_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

interface MilestoneRow {
  id: string
  engagement_id: string
  sequence: number
  title: string
  description: string | null
  amount: string
  currency: string
  status:
    | "PENDING_FUNDING"
    | "FUNDED"
    | "SUBMITTED"
    | "REVISION_REQUESTED"
    | "APPROVED"
    | "REJECTED"
    | "RELEASED"
    | "REFUNDED"
    | "CANCELLED"
    | "DISPUTED"
    | "PARTIALLY_RELEASED"
  due_at: Date | string | null
  submitted_at: Date | string | null
  approved_at: Date | string | null
  released_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

interface AcceptedApplicationRow {
  application_id: string
  job_id: string
  professional_account_id: string
  proposed_amount: string | null
  application_currency: string | null
  application_status: string
  client_account_id: string
  job_title: string
  job_description: string
  job_budget_amount: string
  job_currency: string
}

interface Options {
  readonly claim?: "claimed" | "replay" | "conflict"
  readonly storedHash?: string
  readonly storedBody?: unknown
  readonly applicationRow?: AcceptedApplicationRow | null
  readonly existingEngagement?: EngagementRow | null
  readonly currentRow?: EngagementRow | null
  readonly detailRow?: EngagementRow | null
  readonly mineRows?: readonly EngagementRow[]
  readonly milestoneRows?: readonly MilestoneRow[]
}

function snapshotFor(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    title: "Fix leaking sink",
    description: "Kitchen sink leaks under the cabinet",
    clientAccountId: ACCOUNT_ID,
    professionalAccountId: PRO_ACCOUNT_ID,
    jobId: JOB_ID,
    applicationId: APPLICATION_ID,
    totalAmount: "5000.0000",
    currency: "NGN",
    releaseArrangement: "milestone",
    milestones: [
      {
        sequence: 1,
        title: "Fix leaking sink",
        description: null,
        amount: "5000.0000",
        currency: "NGN",
        dueAt: null,
      },
    ],
    ...overrides,
  }
}

function engagementRow(overrides: Partial<EngagementRow> = {}): EngagementRow {
  return {
    id: ENGAGEMENT_ID,
    job_id: JOB_ID,
    application_id: APPLICATION_ID,
    client_account_id: ACCOUNT_ID,
    professional_account_id: PRO_ACCOUNT_ID,
    title: "Fix leaking sink",
    total_amount: "5000.0000",
    currency: "NGN",
    release_arrangement: "milestone",
    status: "PENDING_FUNDING",
    terms_reference: "ep03-terms-v1:abc",
    terms_version: 1,
    terms_snapshot: snapshotFor(),
    completed_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function milestoneRow(overrides: Partial<MilestoneRow> = {}): MilestoneRow {
  return {
    id: MILESTONE_ID,
    engagement_id: ENGAGEMENT_ID,
    sequence: 1,
    title: "Fix leaking sink",
    description: null,
    amount: "5000.0000",
    currency: "NGN",
    status: "PENDING_FUNDING",
    due_at: null,
    submitted_at: null,
    approved_at: null,
    released_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function applicationRow(overrides: Partial<AcceptedApplicationRow> = {}): AcceptedApplicationRow {
  return {
    application_id: APPLICATION_ID,
    job_id: JOB_ID,
    professional_account_id: PRO_ACCOUNT_ID,
    proposed_amount: null,
    application_currency: null,
    application_status: "ACCEPTED",
    client_account_id: ACCOUNT_ID,
    job_title: "Fix leaking sink",
    job_description: "Kitchen sink leaks under the cabinet",
    job_budget_amount: "5000.0000",
    job_currency: "NGN",
    ...overrides,
  }
}

function harness(options: Options = {}) {
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const audits: unknown[][] = []
  const engagementInserts: unknown[][] = []
  const milestoneInserts: unknown[][] = []
  const idempotencyWrites: unknown[][] = []
  let milestoneIndex = 0

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("insert into platform.idempotency_keys")) {
        return {
          rows: [],
          rowCount: options.claim === "replay" || options.claim === "conflict" ? 0 : 1,
        }
      }
      if (text.includes("from platform.idempotency_keys")) {
        return {
          rows: [
            {
              request_hash: options.storedHash ?? "hash-1",
              response_status: 201,
              response_body: options.storedBody ?? null,
            },
          ],
          rowCount: 1,
        }
      }
      if (text.includes("update platform.idempotency_keys")) {
        idempotencyWrites.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values?: readonly unknown[]) {
      queries.push({ text, values })

      if (text.includes("from services.applications a") && text.includes("join services.jobs j")) {
        const row = options.applicationRow === undefined ? applicationRow() : options.applicationRow
        return { rows: row ? [row] : [], rowCount: 1 }
      }

      if (text.includes("insert into services.engagements")) {
        engagementInserts.push(values ?? [])
        if (options.existingEngagement) {
          return { rows: [options.existingEngagement], rowCount: 1 }
        }
        const v = values ?? []
        return {
          rows: [
            engagementRow({
              job_id: String(v[0]),
              application_id: String(v[1]),
              client_account_id: String(v[2]),
              professional_account_id: String(v[3]),
              title: String(v[4]),
              total_amount: String(v[5]),
              currency: String(v[6]),
              release_arrangement: v[7] as EngagementRow["release_arrangement"],
              terms_reference: String(v[8]),
              terms_version: Number(v[9]),
              terms_snapshot: JSON.parse(String(v[10])),
            }),
          ],
          rowCount: 1,
        }
      }

      if (text.includes("insert into services.milestones")) {
        milestoneInserts.push(values ?? [])
        const v = values ?? []
        const id = milestoneIndex === 0 ? MILESTONE_ID : MILESTONE_ID_2
        milestoneIndex += 1
        return {
          rows: [
            milestoneRow({
              id,
              engagement_id: String(v[0]),
              sequence: Number(v[1]),
              title: String(v[2]),
              description: v[3] === null || v[3] === undefined ? null : String(v[3]),
              amount: String(v[4]),
              currency: String(v[5]),
              due_at: v[6] === null || v[6] === undefined ? null : new Date(String(v[6])),
            }),
          ],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.engagements") &&
        text.includes("where application_id = $1")
      ) {
        return {
          rows: options.existingEngagement ? [options.existingEngagement] : [],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.engagements") &&
        text.includes("where id = $1") &&
        text.includes("client_account_id = $2 or professional_account_id = $2") &&
        text.includes("for update")
      ) {
        return { rows: options.currentRow ? [options.currentRow] : [], rowCount: 1 }
      }

      if (
        text.includes("from services.engagements") &&
        text.includes("where id = $1") &&
        text.includes("client_account_id = $2 or professional_account_id = $2")
      ) {
        return { rows: options.detailRow ? [options.detailRow] : [], rowCount: 1 }
      }

      if (
        text.includes("from services.engagements") &&
        text.includes("where client_account_id = $1 or professional_account_id = $1")
      ) {
        return { rows: options.mineRows ?? [], rowCount: options.mineRows?.length ?? 0 }
      }

      if (text.includes("from services.engagements") && text.includes("where id = $1")) {
        return { rows: options.detailRow ? [options.detailRow] : [], rowCount: 1 }
      }

      if (text.includes("update services.engagements")) {
        const current = options.currentRow ?? engagementRow()
        const target = String(values?.[1]) as EngagementRow["status"]
        return {
          rows: [
            {
              ...current,
              status: target,
              completed_at: target === "COMPLETED" ? new Date(NOW) : current.completed_at,
              updated_at: new Date(LATER),
            },
          ],
          rowCount: 1,
        }
      }

      if (text.includes("from services.milestones") && text.includes("where engagement_id = $1")) {
        return { rows: options.milestoneRows ?? [], rowCount: options.milestoneRows?.length ?? 0 }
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
    service: new ServicesEngagementsService(database),
    queries,
    audits,
    engagementInserts,
    milestoneInserts,
    idempotencyWrites,
  }
}

function actor(overrides: Record<string, unknown> = {}) {
  return { accountId: ACCOUNT_ID, userId: USER_ID, context, ...overrides }
}

function createInput(overrides: Record<string, unknown> = {}) {
  return {
    ...actor(),
    applicationId: APPLICATION_ID,
    releaseArrangement: "milestone" as const,
    idempotencyKey: "idem-key-0000000001",
    requestHash: "hash-1",
    ...overrides,
  }
}

describe("services engagements service — creation from accepted application", () => {
  it("creates a simple engagement with one full-amount milestone, terms snapshot and audit", async () => {
    const { service, engagementInserts, milestoneInserts, audits, idempotencyWrites } = harness()

    const view = await service.create(createInput())

    expect(view).toMatchObject({
      id: ENGAGEMENT_ID,
      jobId: JOB_ID,
      applicationId: APPLICATION_ID,
      clientAccountId: ACCOUNT_ID,
      professionalAccountId: PRO_ACCOUNT_ID,
      status: "PENDING_FUNDING",
      totalAmount: "5000.0000",
      currency: "NGN",
      releaseArrangement: "milestone",
      termsVersion: 1,
      completedAt: null,
    })
    expect(view.termsReference).toMatch(/^ep03-terms-v1:[0-9a-f]{64}$/)
    expect(view.termsSnapshot).toEqual(snapshotFor())
    expect(view.milestones).toHaveLength(1)
    expect(view.milestones[0]).toMatchObject({
      sequence: 1,
      title: "Fix leaking sink",
      amount: "5000.0000",
      currency: "NGN",
      status: "PENDING_FUNDING",
    })
    expect(engagementInserts).toHaveLength(1)
    expect(engagementInserts[0]?.[8]).toBe(view.termsReference)
    expect(milestoneInserts[0]).toEqual([
      ENGAGEMENT_ID,
      1,
      "Fix leaking sink",
      null,
      "5000.0000",
      "NGN",
      null,
    ])
    expect(audits[0]?.[4]).toBe(ENGAGEMENT_AUDIT_ACTIONS.created)
    expect(audits[0]?.[5]).toBe("service_engagement")
    expect(idempotencyWrites[0]?.[1]).toBe(201)
  })

  it("uses the accepted proposed amount when present and supports multiple milestones", async () => {
    const { service, milestoneInserts } = harness({
      applicationRow: applicationRow({
        proposed_amount: "4500.0000",
        application_currency: "NGN",
      }),
    })

    const view = await service.create(
      createInput({
        releaseArrangement: "milestone",
        milestones: [
          { title: "Inspection", amount: "1500.0000", dueAt: "2026-12-22T00:00:00.000Z" },
          { title: "Repair", description: "Full repair", amount: "3000.0000" },
        ],
      }),
    )

    expect(view.totalAmount).toBe("4500.0000")
    expect(view.milestones.map((m) => [m.sequence, m.title, m.amount])).toEqual([
      [1, "Inspection", "1500.0000"],
      [2, "Repair", "3000.0000"],
    ])
    expect(view.termsSnapshot.milestones[0]).toMatchObject({
      sequence: 1,
      title: "Inspection",
      amount: "1500.0000",
      dueAt: "2026-12-22T00:00:00.000Z",
    })
    expect(milestoneInserts).toHaveLength(2)
  })

  it("derives a deterministic terms reference from the immutable snapshot", async () => {
    const first = harness()
    const second = harness()
    const firstView = await first.service.create(createInput())
    const secondView = await second.service.create(createInput())
    expect(secondView.termsReference).toBe(firstView.termsReference)

    const changed = harness()
    const changedView = await changed.service.create(
      createInput({ releaseArrangement: "completion" }),
    )
    expect(changedView.termsReference).not.toBe(firstView.termsReference)
  })

  it("refuses non-accepted applications, foreign applications and self-engagement", async () => {
    for (const status of ["DRAFT", "SUBMITTED", "SHORTLISTED", "REJECTED", "WITHDRAWN"]) {
      const { service, engagementInserts, audits } = harness({
        applicationRow: applicationRow({ application_status: status }),
      })
      await expect(service.create(createInput())).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
        statusCode: 409,
      })
      expect(engagementInserts, status).toHaveLength(0)
      expect(audits, status).toHaveLength(0)
    }

    const missing = harness({ applicationRow: null })
    await expect(missing.service.create(createInput())).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    const foreign = harness({
      applicationRow: applicationRow({ client_account_id: OTHER_ACCOUNT_ID }),
    })
    await expect(foreign.service.create(createInput())).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    const self = harness({
      applicationRow: applicationRow({ professional_account_id: ACCOUNT_ID }),
    })
    await expect(self.service.create(createInput())).rejects.toMatchObject({
      code: "SELF_DEALING_FORBIDDEN",
      statusCode: 403,
    })
  })

  it("validates milestone totals, positive amounts and NGN currency before inserting", async () => {
    const { service, queries } = harness()

    await expect(
      service.create(
        createInput({
          milestones: [{ title: "Partial", amount: "1000.0000" }],
        }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.create(
        createInput({
          milestones: [{ title: "Zero", amount: "0.0000" }],
        }),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const zeroTotal = harness({
      applicationRow: applicationRow({ job_budget_amount: "0.0000" }),
    })
    await expect(zeroTotal.service.create(createInput())).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })

    const usd = harness({
      applicationRow: applicationRow({ job_currency: "USD" }),
    })
    await expect(usd.service.create(createInput())).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
    expect(queries.filter((q) => q.text.includes("insert into services.engagements"))).toHaveLength(
      0,
    )
  })

  it("replays the original response for the same idempotency key and rejects a changed request", async () => {
    const stored = { id: ENGAGEMENT_ID, status: "PENDING_FUNDING", milestones: [] }
    const replay = harness({ claim: "replay", storedBody: stored })
    const view = await replay.service.create(createInput())
    expect(view).toEqual(stored)
    expect(replay.engagementInserts).toHaveLength(0)
    expect(replay.audits).toHaveLength(0)

    const conflict = harness({ claim: "conflict", storedHash: "different" })
    await expect(conflict.service.create(createInput())).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })
  })

  it("returns an existing engagement for the same application without a second audit row", async () => {
    const existing = engagementRow()
    const { service, engagementInserts, audits, idempotencyWrites } = harness({
      existingEngagement: existing,
      milestoneRows: [milestoneRow()],
    })

    const view = await service.create(createInput({ idempotencyKey: "idem-key-0000000002" }))

    expect(view.id).toBe(ENGAGEMENT_ID)
    expect(view.milestones).toHaveLength(1)
    expect(engagementInserts).toHaveLength(0)
    expect(audits).toHaveLength(0)
    expect(idempotencyWrites[0]?.[1]).toBe(201)
  })
})

describe("services engagements service — participant reads, cancellation and transitions", () => {
  it("lists the caller's engagements and returns participant detail with milestones", async () => {
    const { service, queries } = harness({
      mineRows: [engagementRow()],
      detailRow: engagementRow(),
      milestoneRows: [
        milestoneRow(),
        milestoneRow({ id: MILESTONE_ID_2, sequence: 2, title: "Repair", amount: "0.0000" }),
      ],
    })

    const list = await service.listMine(actor())
    expect(list).toHaveLength(1)
    expect(queries[0]?.values).toEqual([ACCOUNT_ID])

    const detail = await service.getDetail(actor({ id: ENGAGEMENT_ID }))
    expect(detail.milestones).toHaveLength(2)
    expect(detail.termsSnapshot).toEqual(snapshotFor())
  })

  it("returns not-found to a non-party reader or mutator", async () => {
    const detail = harness({ detailRow: null })
    await expect(detail.service.getDetail(actor({ id: ENGAGEMENT_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
    const detailQuery = detail.queries.find(
      (query) =>
        query.text.includes("from services.engagements") &&
        query.text.includes("where id = $1") &&
        query.text.includes("client_account_id = $2 or professional_account_id = $2"),
    )
    expect(detailQuery?.values).toEqual([ENGAGEMENT_ID, ACCOUNT_ID])

    const cancel = harness({ currentRow: null })
    await expect(cancel.service.cancel(actor({ id: ENGAGEMENT_ID }))).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })

    const transition = harness({ currentRow: null })
    await expect(
      transition.service.transition(actor({ id: ENGAGEMENT_ID, target: "ACTIVE" })),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("cancels an unfunded engagement, audits it and refuses funded cancellation", async () => {
    const pending = harness({ currentRow: engagementRow() })
    const view = await pending.service.cancel(actor({ id: ENGAGEMENT_ID }))
    expect(view.status).toBe("CANCELLED")
    expect(pending.audits[0]?.[4]).toBe(ENGAGEMENT_AUDIT_ACTIONS.statusChanged)
    expect(pending.audits[0]?.[7]).toContain("PENDING_FUNDING")
    expect(pending.audits[0]?.[8]).toContain("CANCELLED")

    const already = harness({ currentRow: engagementRow({ status: "CANCELLED" }) })
    const same = await already.service.cancel(actor({ id: ENGAGEMENT_ID }))
    expect(same.status).toBe("CANCELLED")
    expect(already.audits).toHaveLength(0)

    const active = harness({ currentRow: engagementRow({ status: "ACTIVE" }) })
    await expect(active.service.cancel(actor({ id: ENGAGEMENT_ID }))).rejects.toMatchObject({
      code: "INVALID_STATE_TRANSITION",
      statusCode: 409,
    })

    const stale = harness({ currentRow: engagementRow() })
    await expect(
      stale.service.cancel(actor({ id: ENGAGEMENT_ID, ifMatch: '"stale"' })),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })

  it("enforces the domain state machine and audits participant transitions", async () => {
    const active = harness({ currentRow: engagementRow() })
    const activated = await active.service.transition(
      actor({ id: ENGAGEMENT_ID, target: "ACTIVE" }),
    )
    expect(activated.status).toBe("ACTIVE")
    expect(active.audits[0]?.[4]).toBe(ENGAGEMENT_AUDIT_ACTIONS.statusChanged)

    const disputed = harness({ currentRow: engagementRow({ status: "ACTIVE" }) })
    const disputedView = await disputed.service.transition(
      actor({ id: ENGAGEMENT_ID, target: "DISPUTED", reason: "Work not delivered" }),
    )
    expect(disputedView.status).toBe("DISPUTED")
    expect(disputed.audits[0]?.[8]).toContain("Work not delivered")

    const completed = harness({ currentRow: engagementRow({ status: "DISPUTED" }) })
    const completedView = await completed.service.transition(
      actor({ id: ENGAGEMENT_ID, target: "COMPLETED" }),
    )
    expect(completedView.status).toBe("COMPLETED")
    expect(completedView.completedAt).not.toBeNull()

    for (const [from, target] of [
      ["PENDING_FUNDING", "COMPLETED"],
      ["PENDING_FUNDING", "DISPUTED"],
      ["COMPLETED", "ACTIVE"],
      ["CANCELLED", "ACTIVE"],
    ] as const) {
      const invalid = harness({ currentRow: engagementRow({ status: from }) })
      await expect(
        invalid.service.transition(actor({ id: ENGAGEMENT_ID, target })),
        `${from} -> ${target}`,
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
      expect(invalid.audits, `${from} -> ${target}`).toHaveLength(0)
    }

    expect(canTransitionEngagement("PENDING_FUNDING", "ACTIVE")).toBe(true)
    expect(canTransitionEngagement("COMPLETED", "CANCELLED")).toBe(false)
  })

  it("declares every engagement audit action in the platform catalogue", () => {
    for (const action of Object.values(ENGAGEMENT_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})
