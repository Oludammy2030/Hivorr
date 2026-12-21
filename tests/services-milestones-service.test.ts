import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import {
  MILESTONE_WORKFLOW_AUDIT_ACTIONS,
  ServicesMilestonesService,
} from "../server/src/modules/services/milestones.service"
import { evaluateMilestoneReleaseEligibility } from "../server/src/modules/services/domain/milestones"
import {
  canTransitionDeliverable,
  decisionDeliverableStatus,
  decisionMilestoneStatus,
} from "../server/src/modules/services/domain/deliverables"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const PRO_USER_ID = "44444444-4444-4444-8444-444444444444"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const DELIVERABLE_ID = "01900000-0000-7000-8000-000000000051"
const EVIDENCE_ID = "01900000-0000-7000-8000-000000000061"
const NOW = "2026-12-20T00:00:00.000Z"
const LATER = "2026-12-20T01:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-milestone",
}

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
  status: "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"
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

interface DeliverableRow {
  id: string
  milestone_id: string
  submitted_by_account_id: string
  description: string
  status: "SUBMITTED" | "ACCEPTED" | "REJECTED" | "SUPERSEDED"
  submitted_at: Date | string
  reviewed_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

interface EvidenceRow {
  id: string
  owner_account_id: string
  scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
}

interface MetadataRow {
  evidence_id: string
  content_type: string
  size_bytes: string | number
  sha256: string
  scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
}

interface Options {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly engagement?: EngagementRow | null
  readonly currentMilestone?: MilestoneRow | null
  readonly milestones?: readonly MilestoneRow[]
  readonly submittedDeliverable?: DeliverableRow | null
  readonly deliverables?: readonly DeliverableRow[]
  readonly evidence?: ReadonlyMap<string, EvidenceRow>
  readonly metadata?: readonly MetadataRow[]
}

function engagementRow(overrides: Partial<EngagementRow> = {}): EngagementRow {
  return {
    id: ENGAGEMENT_ID,
    client_account_id: CLIENT_ACCOUNT_ID,
    professional_account_id: PRO_ACCOUNT_ID,
    status: "ACTIVE",
    ...overrides,
  }
}

function milestoneRow(overrides: Partial<MilestoneRow> = {}): MilestoneRow {
  return {
    id: MILESTONE_ID,
    engagement_id: ENGAGEMENT_ID,
    sequence: 1,
    title: "Full repair",
    description: null,
    amount: "5000.0000",
    currency: "NGN",
    status: "FUNDED",
    due_at: null,
    submitted_at: null,
    approved_at: null,
    released_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function deliverableRow(overrides: Partial<DeliverableRow> = {}): DeliverableRow {
  return {
    id: DELIVERABLE_ID,
    milestone_id: MILESTONE_ID,
    submitted_by_account_id: PRO_ACCOUNT_ID,
    description: "Repair complete with before and after photos",
    status: "SUBMITTED",
    submitted_at: new Date(NOW),
    reviewed_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function evidenceRow(overrides: Partial<EvidenceRow> = {}): EvidenceRow {
  return {
    id: EVIDENCE_ID,
    owner_account_id: PRO_ACCOUNT_ID,
    scan_state: "CLEAN",
    ...overrides,
  }
}

function metadataRow(overrides: Partial<MetadataRow> = {}): MetadataRow {
  return {
    evidence_id: EVIDENCE_ID,
    content_type: "application/pdf",
    size_bytes: 2048,
    sha256: "a".repeat(64),
    scan_state: "CLEAN",
    ...overrides,
  }
}

function harness(options: Options = {}) {
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const audits: unknown[][] = []
  const outbox: unknown[][] = []
  const deliverableInserts: unknown[][] = []
  const evidenceLinkInserts: unknown[][] = []
  const milestoneUpdates: unknown[][] = []
  const deliverableUpdates: unknown[][] = []
  let lastDeliverableStatus: DeliverableRow["status"] | undefined
  let lastDeliverableReviewedAt: Date | null | undefined

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("insert into platform.outbox")) {
        outbox.push(values ?? [])
        return { rows: [{ id: "01900000-0000-7000-8000-0000000000f1" }], rowCount: 1 }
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

      if (text.includes("from services.engagements") && text.includes("where id = $1")) {
        const row = options.engagement === undefined ? engagementRow() : options.engagement
        return { rows: row ? [row] : [], rowCount: 1 }
      }

      if (
        text.includes("from services.milestones") &&
        text.includes("where id = $1 and engagement_id = $2") &&
        text.includes("for update")
      ) {
        return {
          rows: options.currentMilestone ? [options.currentMilestone] : [],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.milestones") &&
        text.includes("where id = $1 and engagement_id = $2")
      ) {
        return {
          rows: options.currentMilestone ? [options.currentMilestone] : [],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.milestones") &&
        text.includes("where engagement_id = $1") &&
        text.includes("order by sequence asc")
      ) {
        return {
          rows: options.milestones ?? (options.currentMilestone ? [options.currentMilestone] : []),
          rowCount: 1,
        }
      }

      if (text.includes("from services.evidence_references")) {
        const id = String(values?.[0])
        const row = options.evidence?.get(id)
        return { rows: row ? [row] : [], rowCount: 1 }
      }

      if (text.includes("insert into services.deliverables")) {
        deliverableInserts.push(values ?? [])
        return {
          rows: [
            deliverableRow({
              milestone_id: String(values?.[0]),
              submitted_by_account_id: String(values?.[1]),
              description: String(values?.[2]),
              status: "SUBMITTED",
              submitted_at: new Date(NOW),
              reviewed_at: null,
            }),
          ],
          rowCount: 1,
        }
      }

      if (text.includes("insert into services.deliverable_evidence")) {
        evidenceLinkInserts.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }

      if (text.includes("update services.milestones")) {
        milestoneUpdates.push(values ?? [])
        const current = options.currentMilestone ?? milestoneRow()
        if (text.includes("set status = 'SUBMITTED'")) {
          return {
            rows: [
              {
                ...current,
                status: "SUBMITTED",
                submitted_at: new Date(NOW),
                updated_at: new Date(LATER),
              },
            ],
            rowCount: 1,
          }
        }
        const target = String(values?.[1]) as MilestoneRow["status"]
        return {
          rows: [
            {
              ...current,
              status: target,
              approved_at: target === "APPROVED" ? new Date(NOW) : current.approved_at,
              updated_at: new Date(LATER),
            },
          ],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.deliverables") &&
        text.includes("status = 'SUBMITTED'") &&
        text.includes("for update")
      ) {
        return {
          rows: options.submittedDeliverable ? [options.submittedDeliverable] : [],
          rowCount: 1,
        }
      }

      if (text.includes("update services.deliverables")) {
        deliverableUpdates.push(values ?? [])
        const current = options.submittedDeliverable ?? deliverableRow()
        const target = String(values?.[1]) as DeliverableRow["status"]
        lastDeliverableStatus = target
        lastDeliverableReviewedAt = new Date(NOW)
        return {
          rows: [
            {
              ...current,
              status: target,
              reviewed_at: new Date(NOW),
              updated_at: new Date(LATER),
            },
          ],
          rowCount: 1,
        }
      }

      if (
        text.includes("from services.deliverables") &&
        text.includes("where milestone_id = $1") &&
        text.includes("order by submitted_at asc")
      ) {
        if (options.deliverables) {
          return { rows: options.deliverables, rowCount: options.deliverables.length }
        }
        if (options.submittedDeliverable && lastDeliverableStatus) {
          return {
            rows: [
              {
                ...options.submittedDeliverable,
                status: lastDeliverableStatus,
                reviewed_at: lastDeliverableReviewedAt ?? null,
              },
            ],
            rowCount: 1,
          }
        }
        return { rows: [], rowCount: 0 }
      }

      if (text.includes("from services.deliverable_evidence_metadata")) {
        return { rows: options.metadata ?? [], rowCount: (options.metadata ?? []).length }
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
    service: new ServicesMilestonesService(database),
    queries,
    audits,
    outbox,
    deliverableInserts,
    evidenceLinkInserts,
    milestoneUpdates,
    deliverableUpdates,
  }
}

function proActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: PRO_ACCOUNT_ID,
    userId: PRO_USER_ID,
    context,
    engagementId: ENGAGEMENT_ID,
    milestoneId: MILESTONE_ID,
    ...overrides,
  }
}

function clientActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    context,
    engagementId: ENGAGEMENT_ID,
    milestoneId: MILESTONE_ID,
    ...overrides,
  }
}

describe("services milestones service — participant reads and release eligibility", () => {
  it("lists and reads milestones with deliverables, evidence metadata and derived eligibility", async () => {
    const { service, queries } = harness({
      currentMilestone: milestoneRow({ status: "APPROVED", approved_at: new Date(NOW) }),
      milestones: [milestoneRow({ status: "APPROVED", approved_at: new Date(NOW) })],
      deliverables: [deliverableRow({ status: "ACCEPTED", reviewed_at: new Date(NOW) })],
      metadata: [metadataRow()],
    })

    const list = await service.listMilestones({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
    })

    expect(list).toHaveLength(1)
    expect(list[0]?.releaseEligibility).toEqual({
      eligible: true,
      reasonCode: "CLIENT_ACCEPTED",
      autoReleaseAt: null,
    })
    expect(list[0]?.deliverables[0]?.evidence).toEqual([
      {
        evidenceId: EVIDENCE_ID,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
        scanState: "CLEAN",
      },
    ])
    expect(JSON.stringify(list[0])).not.toContain("object_key")
    expect(JSON.stringify(list[0])).not.toContain("private-documents")

    const detail = await service.getMilestone({
      accountId: PRO_ACCOUNT_ID,
      userId: PRO_USER_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
    })
    expect(detail.id).toBe(MILESTONE_ID)
    expect(queries.some((q) => q.text.includes("services.deliverable_evidence_metadata"))).toBe(
      true,
    )
  })

  it("returns not-found to non-participants and for missing milestones", async () => {
    const hidden = harness({ engagement: null })
    await expect(
      hidden.service.listMilestones({
        accountId: OTHER_ACCOUNT_ID,
        userId: "66666666-6666-4666-8666-666666666666",
        engagementId: ENGAGEMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    const engagementQuery = hidden.queries.find(
      (query) =>
        query.text.includes("from services.engagements") && query.text.includes("where id = $1"),
    )
    expect(engagementQuery?.text).toContain(
      "client_account_id = $2 or professional_account_id = $2",
    )
    expect(engagementQuery?.values).toEqual([ENGAGEMENT_ID, OTHER_ACCOUNT_ID])

    const missing = harness({ currentMilestone: null })
    await expect(
      missing.service.getMilestone({
        accountId: CLIENT_ACCOUNT_ID,
        userId: CLIENT_USER_ID,
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("derives BD-D03 release eligibility purely from server state", () => {
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "APPROVED",
        engagementStatus: "ACTIVE",
        submittedAt: NOW,
        now: NOW,
      }),
    ).toEqual({ eligible: true, reasonCode: "CLIENT_ACCEPTED", autoReleaseAt: null })

    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "SUBMITTED",
        engagementStatus: "ACTIVE",
        submittedAt: "2026-12-10T00:00:00.000Z",
        now: "2026-12-17T00:00:00.000Z",
      }),
    ).toEqual({
      eligible: true,
      reasonCode: "AUTO_RELEASE_WINDOW_ELAPSED",
      autoReleaseAt: "2026-12-17T00:00:00.000Z",
    })

    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "SUBMITTED",
        engagementStatus: "ACTIVE",
        submittedAt: "2026-12-10T00:00:00.000Z",
        now: "2026-12-16T23:59:59.999Z",
      }),
    ).toEqual({
      eligible: false,
      reasonCode: "AUTO_RELEASE_WINDOW_OPEN",
      autoReleaseAt: "2026-12-17T00:00:00.000Z",
    })

    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "SUBMITTED",
        engagementStatus: "DISPUTED",
        submittedAt: "2026-12-10T00:00:00.000Z",
        now: "2026-12-20T00:00:00.000Z",
      }).reasonCode,
    ).toBe("DISPUTED")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "APPROVED",
        engagementStatus: "DISPUTED",
        submittedAt: NOW,
        now: NOW,
      }).reasonCode,
    ).toBe("DISPUTED")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "APPROVED",
        engagementStatus: "CANCELLED",
        submittedAt: NOW,
        now: NOW,
      }).reasonCode,
    ).toBe("ENGAGEMENT_NOT_ACTIVE")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "PENDING_FUNDING",
        engagementStatus: "ACTIVE",
        submittedAt: null,
        now: NOW,
      }).reasonCode,
    ).toBe("NOT_FUNDED")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "FUNDED",
        engagementStatus: "ACTIVE",
        submittedAt: null,
        now: NOW,
      }).reasonCode,
    ).toBe("NOT_SUBMITTED")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "REVISION_REQUESTED",
        engagementStatus: "ACTIVE",
        submittedAt: NOW,
        now: NOW,
      }).reasonCode,
    ).toBe("REVISION_REQUESTED")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "REJECTED",
        engagementStatus: "ACTIVE",
        submittedAt: NOW,
        now: NOW,
      }).reasonCode,
    ).toBe("REJECTED")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "RELEASED",
        engagementStatus: "ACTIVE",
        submittedAt: NOW,
        now: NOW,
      }).reasonCode,
    ).toBe("ALREADY_TERMINAL")
    expect(
      evaluateMilestoneReleaseEligibility({
        milestoneStatus: "CANCELLED",
        engagementStatus: "ACTIVE",
        submittedAt: null,
        now: NOW,
      }).reasonCode,
    ).toBe("CANCELLED")
  })
})

describe("services milestones service — provider deliverable submission", () => {
  it("lets the verified provider submit clean evidence for a funded milestone and emits audit/outbox", async () => {
    const { service, deliverableInserts, evidenceLinkInserts, audits, outbox, milestoneUpdates } =
      harness({
        currentMilestone: milestoneRow({ status: "FUNDED" }),
        evidence: new Map([[EVIDENCE_ID, evidenceRow()]]),
        metadata: [metadataRow()],
      })

    const view = await service.submitDeliverable({
      ...proActor(),
      description: "  Repair complete with before and after photos  ",
      evidenceIds: [EVIDENCE_ID],
    })

    expect(view).toMatchObject({
      id: DELIVERABLE_ID,
      milestoneId: MILESTONE_ID,
      submittedByAccountId: PRO_ACCOUNT_ID,
      status: "SUBMITTED",
      evidenceIds: [EVIDENCE_ID],
      reviewedAt: null,
    })
    expect(view.evidence[0]).toMatchObject({
      evidenceId: EVIDENCE_ID,
      contentType: "application/pdf",
      scanState: "CLEAN",
    })
    expect(deliverableInserts[0]).toEqual([
      MILESTONE_ID,
      PRO_ACCOUNT_ID,
      "Repair complete with before and after photos",
    ])
    expect(evidenceLinkInserts[0]).toEqual([DELIVERABLE_ID, EVIDENCE_ID])
    expect(milestoneUpdates[0]?.[0]).toBe(MILESTONE_ID)
    expect(milestoneUpdates[0]?.[1]).toBe(ENGAGEMENT_ID)

    expect(audits).toHaveLength(2)
    expect(audits[0]?.[4]).toBe(MILESTONE_WORKFLOW_AUDIT_ACTIONS.deliverableSubmitted)
    expect(audits[0]?.[5]).toBe("service_deliverable")
    expect(audits[0]?.[15]).toBe("services.engagement.deliver")
    expect(audits[1]?.[4]).toBe(MILESTONE_WORKFLOW_AUDIT_ACTIONS.milestoneStatusChanged)
    expect(audits[1]?.[5]).toBe("service_milestone")

    expect(outbox).toHaveLength(1)
    expect(outbox[0]?.[0]).toBe("milestone.submitted")
    expect(outbox[0]?.[1]).toBe("milestone")
    expect(outbox[0]?.[2]).toBe(MILESTONE_ID)
    expect(JSON.parse(String(outbox[0]?.[3]))).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      deliverableId: DELIVERABLE_ID,
      status: "SUBMITTED",
      clientAccountId: CLIENT_ACCOUNT_ID,
    })
  })

  it("accepts a revision resubmission and resets the milestone submission timestamp", async () => {
    const { service, queries, audits, outbox } = harness({
      currentMilestone: milestoneRow({
        status: "REVISION_REQUESTED",
        submitted_at: new Date("2026-12-18T00:00:00.000Z"),
      }),
      evidence: new Map([[EVIDENCE_ID, evidenceRow()]]),
      metadata: [metadataRow()],
    })

    const view = await service.submitDeliverable({
      ...proActor(),
      description: "Revised work",
      evidenceIds: [EVIDENCE_ID],
    })

    expect(view.status).toBe("SUBMITTED")
    expect(
      queries.some(
        (query) =>
          query.text.includes("update services.milestones") &&
          query.text.includes("submitted_at = now()"),
      ),
    ).toBe(true)
    expect(audits[0]?.[7]).toContain("REVISION_REQUESTED")
    expect(outbox[0]?.[0]).toBe("milestone.submitted")
  })

  it("denies submission to the client, non-participants, unverified providers and non-active engagements", async () => {
    const client = harness({ currentMilestone: milestoneRow({ status: "FUNDED" }) })
    await expect(
      client.service.submitDeliverable({
        ...clientActor(),
        description: "Client trying to submit",
        evidenceIds: [],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const outsider = harness({ engagement: null })
    await expect(
      outsider.service.submitDeliverable({
        ...proActor({ accountId: OTHER_ACCOUNT_ID }),
        description: "Outsider",
        evidenceIds: [],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const inactive = harness({
      currentMilestone: milestoneRow({ status: "FUNDED" }),
      activities: [{ activity_id: "services.offer", state: "INACTIVE" }],
    })
    await expect(
      inactive.service.submitDeliverable({
        ...proActor(),
        description: "Work",
        evidenceIds: [],
      }),
    ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })

    const unverified = harness({
      currentMilestone: milestoneRow({ status: "FUNDED" }),
      verification: { identity: "APPROVED", trade: "SUBMITTED" },
    })
    await expect(
      unverified.service.submitDeliverable({
        ...proActor(),
        description: "Work",
        evidenceIds: [],
      }),
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED", statusCode: 403 })

    const pendingEngagement = harness({
      engagement: engagementRow({ status: "PENDING_FUNDING" }),
      currentMilestone: milestoneRow({ status: "FUNDED" }),
    })
    await expect(
      pendingEngagement.service.submitDeliverable({
        ...proActor(),
        description: "Work",
        evidenceIds: [],
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
  })

  it("refuses milestones that are not open for delivery and validates evidence references", async () => {
    for (const status of ["PENDING_FUNDING", "SUBMITTED", "APPROVED", "REJECTED"] as const) {
      const { service, deliverableInserts } = harness({
        currentMilestone: milestoneRow({ status }),
      })
      await expect(
        service.submitDeliverable({
          ...proActor(),
          description: "Work",
          evidenceIds: [],
        }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
      expect(deliverableInserts, status).toHaveLength(0)
    }

    const pendingEvidence = harness({
      currentMilestone: milestoneRow({ status: "FUNDED" }),
      evidence: new Map([[EVIDENCE_ID, evidenceRow({ scan_state: "PENDING" })]]),
    })
    await expect(
      pendingEvidence.service.submitDeliverable({
        ...proActor(),
        description: "Work",
        evidenceIds: [EVIDENCE_ID],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const foreignEvidence = harness({
      currentMilestone: milestoneRow({ status: "FUNDED" }),
      evidence: new Map([[EVIDENCE_ID, evidenceRow({ owner_account_id: CLIENT_ACCOUNT_ID })]]),
    })
    await expect(
      foreignEvidence.service.submitDeliverable({
        ...proActor(),
        description: "Work",
        evidenceIds: [EVIDENCE_ID],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const duplicate = harness({ currentMilestone: milestoneRow({ status: "FUNDED" }) })
    await expect(
      duplicate.service.submitDeliverable({
        ...proActor(),
        description: "Work",
        evidenceIds: [EVIDENCE_ID, EVIDENCE_ID],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const blank = harness({ currentMilestone: milestoneRow({ status: "FUNDED" }) })
    await expect(
      blank.service.submitDeliverable({
        ...proActor(),
        description: "   ",
        evidenceIds: [],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })
})

describe("services milestones service — client review decisions", () => {
  it("approves a submitted deliverable, audits both transitions and emits the decided outbox event", async () => {
    const { service, audits, outbox, milestoneUpdates, deliverableUpdates } = harness({
      currentMilestone: milestoneRow({ status: "SUBMITTED", submitted_at: new Date(NOW) }),
      submittedDeliverable: deliverableRow(),
      metadata: [metadataRow()],
    })

    const view = await service.decideMilestone({
      ...clientActor(),
      decision: "approve",
      reason: "Work verified",
    })

    expect(view.status).toBe("APPROVED")
    expect(view.approvedAt).not.toBeNull()
    expect(view.deliverables[0]?.status).toBe("ACCEPTED")
    expect(view.releaseEligibility).toEqual({
      eligible: true,
      reasonCode: "CLIENT_ACCEPTED",
      autoReleaseAt: null,
    })
    expect(milestoneUpdates[0]?.[1]).toBe("APPROVED")
    expect(deliverableUpdates[0]?.[1]).toBe("ACCEPTED")
    expect(audits).toHaveLength(2)
    expect(audits[0]?.[4]).toBe(MILESTONE_WORKFLOW_AUDIT_ACTIONS.milestoneStatusChanged)
    expect(audits[0]?.[8]).toContain("Work verified")
    expect(audits[1]?.[4]).toBe(MILESTONE_WORKFLOW_AUDIT_ACTIONS.deliverableReviewed)
    expect(audits[1]?.[8]).toContain("ACCEPTED")
    expect(outbox[0]?.[0]).toBe("milestone.decided")
    expect(JSON.parse(String(outbox[0]?.[3]))).toMatchObject({
      decision: "approve",
      status: "APPROVED",
      deliverableStatus: "ACCEPTED",
      professionalAccountId: PRO_ACCOUNT_ID,
    })
  })

  it("rejects and requests revision with the matching deliverable state", async () => {
    for (const [decision, milestoneStatus, deliverableStatus, reasonCode] of [
      ["reject", "REJECTED", "REJECTED", "REJECTED"],
      ["request_revision", "REVISION_REQUESTED", "REJECTED", "REVISION_REQUESTED"],
    ] as const) {
      const { service, audits, outbox } = harness({
        currentMilestone: milestoneRow({ status: "SUBMITTED", submitted_at: new Date(NOW) }),
        submittedDeliverable: deliverableRow(),
        metadata: [metadataRow()],
      })
      const view = await service.decideMilestone({
        ...clientActor(),
        decision,
        reason: "Please fix the finish",
      })
      expect(view.status, decision).toBe(milestoneStatus)
      expect(view.deliverables[0]?.status, decision).toBe(deliverableStatus)
      expect(view.releaseEligibility.eligible, decision).toBe(false)
      expect(view.releaseEligibility.reasonCode, decision).toBe(reasonCode)
      expect(audits, decision).toHaveLength(2)
      expect(outbox[0]?.[0], decision).toBe("milestone.decided")
    }
    expect(decisionMilestoneStatus("request_revision")).toBe("REVISION_REQUESTED")
    expect(decisionDeliverableStatus("approve")).toBe("ACCEPTED")
    expect(canTransitionDeliverable("SUBMITTED", "REJECTED")).toBe(true)
    expect(canTransitionDeliverable("ACCEPTED", "REJECTED")).toBe(false)
  })

  it("denies decisions to the provider and non-participants and refuses illegal states", async () => {
    const provider = harness({
      currentMilestone: milestoneRow({ status: "SUBMITTED", submitted_at: new Date(NOW) }),
      submittedDeliverable: deliverableRow(),
    })
    await expect(
      provider.service.decideMilestone({ ...proActor(), decision: "approve" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const outsider = harness({ engagement: null })
    await expect(
      outsider.service.decideMilestone({
        accountId: OTHER_ACCOUNT_ID,
        userId: "66666666-6666-4666-8666-666666666666",
        context,
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        decision: "approve",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const inactiveEngagement = harness({
      engagement: engagementRow({ status: "DISPUTED" }),
      currentMilestone: milestoneRow({ status: "SUBMITTED", submitted_at: new Date(NOW) }),
    })
    await expect(
      inactiveEngagement.service.decideMilestone({ ...clientActor(), decision: "approve" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const funded = harness({ currentMilestone: milestoneRow({ status: "FUNDED" }) })
    await expect(
      funded.service.decideMilestone({ ...clientActor(), decision: "approve" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const noDeliverable = harness({
      currentMilestone: milestoneRow({ status: "SUBMITTED", submitted_at: new Date(NOW) }),
      submittedDeliverable: null,
    })
    await expect(
      noDeliverable.service.decideMilestone({ ...clientActor(), decision: "approve" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
  })

  it("replays an identical decision without a second audit or outbox row", async () => {
    const { service, audits, outbox, milestoneUpdates, deliverableUpdates } = harness({
      currentMilestone: milestoneRow({
        status: "APPROVED",
        submitted_at: new Date(NOW),
        approved_at: new Date(NOW),
      }),
      deliverables: [deliverableRow({ status: "ACCEPTED", reviewed_at: new Date(NOW) })],
      metadata: [metadataRow()],
    })

    const view = await service.decideMilestone({ ...clientActor(), decision: "approve" })

    expect(view.status).toBe("APPROVED")
    expect(view.releaseEligibility.eligible).toBe(true)
    expect(audits).toHaveLength(0)
    expect(outbox).toHaveLength(0)
    expect(milestoneUpdates).toHaveLength(0)
    expect(deliverableUpdates).toHaveLength(0)
  })

  it("declares every milestone workflow audit action in the platform catalogue", () => {
    for (const action of Object.values(MILESTONE_WORKFLOW_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})
