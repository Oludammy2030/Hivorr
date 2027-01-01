import { describe, expect, it } from "vitest"

import { ApiError } from "../server/src/common/errors"
import type { DatabaseService } from "../server/src/db/database.service"
import type { EscrowService, LedgerService, WalletService } from "../server/src/modules/finance"
import type { IdentityService } from "../server/src/modules/identity"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import { computeServiceFee } from "../server/src/modules/services/domain/fees"
import {
  ESCROW_AUDIT_ACTIONS,
  ServicesEscrowService,
} from "../server/src/modules/services/escrow.service"
import type { ServicesFeesService } from "../server/src/modules/services/fees.service"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const PRO_USER_ID = "44444444-4444-4444-8444-444444444444"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const MILESTONE_ID_2 = "01900000-0000-7000-8000-000000000042"
const FEE_CONFIG_ID = "01900000-0000-7000-8000-000000000081"
const NOW = "2026-12-20T00:00:00.000Z"
const WINDOW_CLOSES = "2027-01-03T00:00:00.000Z"
const RECENT = new Date().toISOString()
const EIGHT_DAYS_AGO = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString()

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-escrow",
}

type EngagementStatus = "PENDING_FUNDING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED"
type MilestoneStatus =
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

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
  status: EngagementStatus
  currency: string
  total_amount: string
  completed_at: Date | string | null
  review_window_closes_at: Date | string | null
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
  status: MilestoneStatus
  due_at: Date | string | null
  submitted_at: Date | string | null
  approved_at: Date | string | null
  released_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
  fee_configuration_id: string | null
  fee_rate_bps: number | null
  fee_pinned_at: Date | string | null
}

interface EscrowRecord {
  id: string
  ledgerAccountId: string
  payerAccountId: string
  activityRef: string
  currency: string
  state: "held" | "released"
  amount: string
}

interface HarnessOptions {
  readonly engagement?: EngagementRow | null
  readonly milestones?: readonly MilestoneRow[]
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly kycTier?: string
  readonly financialHold?: string | null
  readonly balance?: string
  readonly heldAmount?: string
  readonly platformFee?: string
  readonly escrows?: ReadonlyMap<string, EscrowRecord>
  readonly feeRateBps?: number
  readonly feeError?: Error
  readonly fundingFeeError?: Error
  readonly leaveFundingPinUnset?: boolean
}

function engagementRow(overrides: Partial<EngagementRow> = {}): EngagementRow {
  return {
    id: ENGAGEMENT_ID,
    client_account_id: CLIENT_ACCOUNT_ID,
    professional_account_id: PRO_ACCOUNT_ID,
    status: "PENDING_FUNDING",
    currency: "NGN",
    total_amount: "5000.0000",
    completed_at: null,
    review_window_closes_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function milestoneRow(overrides: Partial<MilestoneRow> = {}): MilestoneRow {
  const status = overrides.status ?? "PENDING_FUNDING"
  const pinned = status !== "PENDING_FUNDING"
  return {
    id: MILESTONE_ID,
    engagement_id: ENGAGEMENT_ID,
    sequence: 1,
    title: "Full repair",
    description: null,
    amount: "5000.0000",
    currency: "NGN",
    status,
    due_at: null,
    submitted_at: null,
    approved_at: null,
    released_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    fee_configuration_id: pinned ? FEE_CONFIG_ID : null,
    fee_rate_bps: pinned ? 500 : null,
    fee_pinned_at: pinned ? new Date(NOW) : null,
    ...overrides,
  }
}

function harness(options: HarnessOptions = {}) {
  const audits: unknown[][] = []
  const outbox: unknown[][] = []
  const ledgerCalls: Record<string, unknown>[] = []
  const escrowCalls: Record<string, unknown>[] = []
  const feesCalls: Record<string, unknown>[] = []
  const earningsCalls: Record<string, unknown>[] = []
  const idempotency = new Map<
    string,
    { request_hash: string; response_status: number | null; response_body: unknown }
  >()
  const engagements: EngagementRow[] = []
  const initialEngagement = options.engagement === undefined ? engagementRow() : options.engagement
  if (initialEngagement) engagements.push({ ...initialEngagement })
  const milestones: MilestoneRow[] = (options.milestones ?? [milestoneRow()]).map((row) => ({
    ...row,
  }))
  const escrows = new Map<string, EscrowRecord>(
    [...(options.escrows ?? new Map()).entries()].map(([key, value]) => [key, { ...value }]),
  )
  let entryCounter = 0

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("insert into platform.idempotency_keys")) {
        const key = String(values?.[0])
        if (idempotency.has(key)) return { rows: [], rowCount: 0 }
        idempotency.set(key, {
          request_hash: String(values?.[2]),
          response_status: null,
          response_body: null,
        })
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("select request_hash")) {
        const row = idempotency.get(String(values?.[0]))
        return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
      }
      if (text.includes("update platform.idempotency_keys")) {
        const row = idempotency.get(String(values?.[0]))
        if (row) {
          row.response_status = Number(values?.[1])
          row.response_body =
            typeof values?.[2] === "string" ? JSON.parse(values[2] as string) : values?.[2]
        }
        return { rows: [], rowCount: row ? 1 : 0 }
      }
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("insert into platform.outbox")) {
        outbox.push(["table", ...(values ?? [])])
        return { rows: [{ id: `outbox-${outbox.length}` }], rowCount: 1 }
      }
      if (text.includes("platform.append_outbox_event")) {
        outbox.push(["function", ...(values ?? [])])
        return { rows: [{ id: `outbox-${outbox.length}` }], rowCount: 1 }
      }
      if (text.includes("from identity.grants")) return { rows: [], rowCount: 0 }
      if (text.includes("from profile.activity_activations")) {
        const rows = options.activities ?? [{ activity_id: "services.hire", state: "ACTIVE" }]
        return { rows, rowCount: rows.length }
      }
      if (text.includes("from profile.verification_cases")) return { rows: [], rowCount: 0 }
      if (text.includes("from identity.memberships")) {
        return { rows: [{ present: true }], rowCount: 1 }
      }
      if (text.includes("from identity.accounts")) {
        return { rows: [{ kyc_tier: options.kycTier ?? "tier_1" }], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 }

      if (text.includes("identity.account_financial_hold")) {
        return { rows: [{ hold: options.financialHold ?? null }], rowCount: 1 }
      }

      if (text.includes("services.engagements")) {
        const row = engagements[0]
        if (!row) return { rows: [], rowCount: 0 }
        if (text.includes("update services.engagements")) {
          const status = text.includes("'ACTIVE'") ? "ACTIVE" : "COMPLETED"
          row.status = status
          if (status === "COMPLETED") {
            row.completed_at = new Date(NOW)
            row.review_window_closes_at = new Date(WINDOW_CLOSES)
          }
          return { rows: [{ ...row }], rowCount: 1 }
        }
        const accountId = values?.[1]
        if (
          accountId !== undefined &&
          accountId !== row.client_account_id &&
          accountId !== row.professional_account_id
        ) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [{ ...row }], rowCount: 1 }
      }

      if (text.includes("services.milestones")) {
        if (text.includes("update services.milestones")) {
          const id = String(values?.[0])
          const row = milestones.find((milestone) => milestone.id === id)
          if (!row) return { rows: [], rowCount: 0 }
          const nextStatus: MilestoneStatus = text.includes("'FUNDED'") ? "FUNDED" : "RELEASED"
          row.status = nextStatus
          if (
            nextStatus === "FUNDED" &&
            row.fee_configuration_id === null &&
            !options.leaveFundingPinUnset
          ) {
            row.fee_configuration_id = FEE_CONFIG_ID
            row.fee_rate_bps = options.feeRateBps ?? 500
            row.fee_pinned_at = new Date(NOW)
          }
          if (nextStatus === "RELEASED") row.released_at = new Date(NOW)
          return { rows: [{ ...row }], rowCount: 1 }
        }
        if (text.includes("where id = $1 and engagement_id = $2")) {
          const row = milestones.find(
            (milestone) => milestone.id === values?.[0] && milestone.engagement_id === values?.[1],
          )
          return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
        }
        if (text.includes("select status from services.milestones")) {
          const rows = milestones
            .filter((milestone) => milestone.engagement_id === values?.[0])
            .map((milestone) => ({ status: milestone.status }))
          return { rows, rowCount: rows.length }
        }
        const rows = milestones
          .filter((milestone) => milestone.engagement_id === values?.[0])
          .sort((left, right) => left.sequence - right.sequence)
          .map((milestone) => ({ ...milestone }))
        return { rows, rowCount: rows.length }
      }

      return { rows: [], rowCount: 0 }
    },
  }

  const ledger = {
    async ensureWalletAccountInTransaction(
      _transaction: unknown,
      accountId: string,
      currency: string,
    ) {
      ledgerCalls.push({ method: "ensureWalletAccount", accountId, currency })
      return `wallet-${accountId}`
    },
    async ensureFeeRevenueAccountInTransaction(_transaction: unknown, currency: string) {
      ledgerCalls.push({ method: "ensureFeeRevenueAccount", currency })
      return `fee-revenue-${currency}`
    },
    async postEntryInTransaction(
      _transaction: unknown,
      input: Record<string, unknown>,
      ledgerContext: Record<string, unknown>,
    ) {
      entryCounter += 1
      ledgerCalls.push({ method: "postEntry", input, context: ledgerContext })
      return {
        id: `entry-${entryCounter}`,
        kind: input.kind,
        reference: input.reference,
        currency: input.currency,
        createdAt: NOW,
        effects: [],
      }
    },
  } as unknown as LedgerService

  const escrow = {
    async openEscrowInTransaction(
      _transaction: unknown,
      input: { activityId: string; activityRef: string; currency: string },
      escrowContext: Record<string, unknown>,
    ) {
      escrowCalls.push({ method: "open", input, context: escrowContext })
      const milestone = milestones.find((row) => row.id === input.activityRef)
      const record: EscrowRecord = {
        id: `escrow-${escrows.size + 1}`,
        ledgerAccountId: `escrow-ledger-${escrows.size + 1}`,
        payerAccountId: CLIENT_ACCOUNT_ID,
        activityRef: input.activityRef,
        currency: input.currency,
        state: "held",
        amount: milestone?.amount ?? "0.0000",
      }
      escrows.set(input.activityRef, record)
      return {
        id: record.id,
        ledgerAccountId: record.ledgerAccountId,
        payerAccountId: record.payerAccountId,
        activityId: input.activityId,
        activityRef: record.activityRef,
        currency: record.currency,
        state: "held",
        createdAt: NOW,
        updatedAt: NOW,
        resolvedAt: null,
      }
    },
    async findActivityEscrowInTransaction(
      _transaction: unknown,
      _activityId: string,
      activityRef: string,
      currency: string,
    ) {
      escrowCalls.push({ method: "find", activityRef, currency })
      const record = escrows.get(activityRef)
      if (!record || record.currency !== currency) return null
      return {
        id: record.id,
        ledgerAccountId: record.ledgerAccountId,
        payerAccountId: record.payerAccountId,
        activityId: "services.hire",
        activityRef: record.activityRef,
        currency: record.currency,
        state: record.state,
        createdAt: NOW,
        updatedAt: NOW,
        resolvedAt: record.state === "released" ? NOW : null,
      }
    },
    async escrowHeldAmountInTransaction(_transaction: unknown, escrowId: string) {
      escrowCalls.push({ method: "heldAmount", escrowId })
      return options.heldAmount ?? "5000.0000"
    },
    async transitionInTransaction(
      _transaction: unknown,
      input: { escrowId: string; toState: string; reason?: string },
      escrowContext: Record<string, unknown>,
    ) {
      escrowCalls.push({ method: "transition", input, context: escrowContext })
      const record = [...escrows.values()].find((candidate) => candidate.id === input.escrowId)
      if (!record) throw new Error("missing escrow")
      record.state = input.toState as EscrowRecord["state"]
      return {
        id: record.id,
        ledgerAccountId: record.ledgerAccountId,
        payerAccountId: record.payerAccountId,
        activityId: "services.hire",
        activityRef: record.activityRef,
        currency: record.currency,
        state: record.state,
        createdAt: NOW,
        updatedAt: NOW,
        resolvedAt: NOW,
      }
    },
    async activitySummariesInTransaction(
      _transaction: unknown,
      _activityId: string,
      activityRefs: readonly string[],
    ) {
      escrowCalls.push({ method: "summaries", activityRefs })
      return activityRefs.flatMap((activityRef) => {
        const record = escrows.get(activityRef)
        if (!record) return []
        return [
          {
            activityRef,
            escrowId: record.id,
            state: record.state,
            currency: record.currency,
            escrowIn: record.amount,
            held: record.state === "held" ? record.amount : "0.0000",
            released: record.state === "released" ? record.amount : "0.0000",
            refunded: "0.0000",
            platformFee: options.platformFee ?? "0.0000",
          },
        ]
      })
    },
  } as unknown as EscrowService

  const wallet = {
    async balanceInTransaction(_transaction: unknown, _accountId: string, currency: string) {
      const balance = options.balance ?? "10000.0000"
      return {
        currency,
        total: balance,
        available: balance,
        pending: "0.0000",
        withdrawable: balance,
      }
    },
  } as unknown as WalletService

  const identity = {
    async readFinancialHoldInTransaction() {
      return options.financialHold ?? null
    },
  } as unknown as IdentityService

  const database = {
    withTransaction: async (
      _options: unknown,
      work: (value: typeof transaction) => Promise<unknown>,
    ) => work(transaction),
  } as unknown as DatabaseService

  const fees = {
    async prepareFundingFeePinInTransaction(_transaction: unknown, input: { currency: string }) {
      feesCalls.push({ method: "pin", input })
      if (options.fundingFeeError) throw options.fundingFeeError
      return {
        feeConfigurationId: FEE_CONFIG_ID,
        rateBps: options.feeRateBps ?? 500,
        pinnedAt: NOW,
      }
    },
    async prepareReleaseProceedsInTransaction(
      _transaction: unknown,
      input: {
        gross: string
        currency: string
        professionalAccountId: string
        feeConfigurationId: string
        pinnedRateBps: number
      },
    ) {
      feesCalls.push({ method: "prepare", input })
      if (options.feeError) throw options.feeError
      const rateBps = input.pinnedRateBps
      return {
        feeConfigurationId: input.feeConfigurationId,
        rateBps,
        computation: computeServiceFee({ gross: input.gross, rateBps }),
      }
    },
    async recordEarningsEntryInTransaction(_transaction: unknown, input: Record<string, unknown>) {
      earningsCalls.push({ method: "record", input })
      return `earnings-entry-${earningsCalls.length}`
    },
  } as unknown as ServicesFeesService

  return {
    service: new ServicesEscrowService(database, ledger, escrow, wallet, identity, fees),
    audits,
    outbox,
    ledgerCalls,
    escrowCalls,
    feesCalls,
    earningsCalls,
    idempotency,
    engagements,
    milestones,
    escrows,
  }
}

function clientActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    context,
    engagementId: ENGAGEMENT_ID,
    idempotencyKey: "fund-key-00000001",
    requestHash: "hash-fund-1",
    ...overrides,
  }
}

function releaseActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    context,
    engagementId: ENGAGEMENT_ID,
    milestoneId: MILESTONE_ID,
    idempotencyKey: "release-key-000001",
    requestHash: "hash-release-1",
    ...overrides,
  }
}

function escrowRecord(overrides: Partial<EscrowRecord> = {}): EscrowRecord {
  return {
    id: "escrow-1",
    ledgerAccountId: "escrow-ledger-1",
    payerAccountId: CLIENT_ACCOUNT_ID,
    activityRef: MILESTONE_ID,
    currency: "NGN",
    state: "held",
    amount: "5000.0000",
    ...overrides,
  }
}

describe("services escrow service — funding", () => {
  it("funds pending milestones with balanced holds, activation, audit and outbox", async () => {
    const h = harness()
    const statement = await h.service.fundEngagement(clientActor())

    expect(statement).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      currency: "NGN",
      escrowIn: "5000.0000",
      held: "5000.0000",
      released: "0.0000",
      refunded: "0.0000",
      platformFee: "0.0000",
    })
    expect(statement.milestones[0]).toMatchObject({
      milestoneId: MILESTONE_ID,
      milestoneStatus: "FUNDED",
      escrowState: "held",
      escrowIn: "5000.0000",
      held: "5000.0000",
    })
    expect(h.engagements[0]?.status).toBe("ACTIVE")
    expect(h.milestones[0]?.status).toBe("FUNDED")
    expect(h.escrowCalls.filter((call) => call.method === "open")).toHaveLength(1)

    const hold = h.ledgerCalls.find((call) => call.method === "postEntry")
    expect(hold?.input).toMatchObject({
      kind: "escrow_hold",
      reference: `SVC-FUND-${MILESTONE_ID}`,
      currency: "NGN",
      activityId: "services.hire",
      idempotencyKey: `services-fund:${MILESTONE_ID}:fund-key-00000001`,
    })
    const postings = (
      hold?.input as {
        postings: { accountId: string; direction: string; amount: string; activityId: string }[]
      }
    ).postings
    expect(postings).toEqual([
      {
        accountId: `wallet-${CLIENT_ACCOUNT_ID}`,
        direction: "credit",
        amount: "5000.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
      {
        accountId: "escrow-ledger-1",
        direction: "debit",
        amount: "5000.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
    ])
    const debit = postings.filter((posting) => posting.direction === "debit")
    const credit = postings.filter((posting) => posting.direction === "credit")
    expect(debit.length).toBe(credit.length)
    expect(debit[0]?.amount).toBe(credit[0]?.amount)

    expect(h.audits.map((row) => row[4])).toEqual([
      ESCROW_AUDIT_ACTIONS.milestoneFunded,
      ESCROW_AUDIT_ACTIONS.engagementStatusChanged,
    ])
    expect(h.audits[0]?.[15]).toBe("services.engagement.fund")
    expect(h.feesCalls[0]).toEqual({ method: "pin", input: { currency: "NGN" } })
    expect(h.milestones[0]).toMatchObject({
      fee_configuration_id: FEE_CONFIG_ID,
      fee_rate_bps: 500,
      fee_pinned_at: new Date(NOW),
    })
    expect(h.outbox[0]?.[0]).toBe("table")
    expect(h.outbox[0]?.[1]).toBe("escrow.funded")
    expect(h.outbox[0]?.[2]).toBe("milestone")
    expect(JSON.parse(String(h.outbox[0]?.[4]))).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      amount: "5000.0000",
      currency: "NGN",
      professionalAccountId: PRO_ACCOUNT_ID,
      feeConfigurationId: FEE_CONFIG_ID,
      rateBps: 500,
      feePinnedAt: NOW,
    })
  })

  it("fails closed before any movement when no fee configuration can be pinned", async () => {
    const h = harness({
      fundingFeeError: new ApiError(
        "CONFIGURATION_MISSING",
        "No approved fee configuration applies to this funding.",
        409,
      ),
    })
    await expect(h.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
    })
    expect(h.feesCalls).toEqual([{ method: "pin", input: { currency: "NGN" } }])
    expect(h.ledgerCalls).toHaveLength(0)
    expect(h.escrowCalls).toHaveLength(0)
    expect(h.audits).toHaveLength(0)
    expect(h.outbox).toHaveLength(0)
    expect(h.milestones[0]?.status).toBe("PENDING_FUNDING")
    expect(h.milestones[0]?.fee_pinned_at).toBeNull()
    expect(h.engagements[0]?.status).toBe("PENDING_FUNDING")
  })

  it("fails closed after funding when the database returns no pinned fee snapshot", async () => {
    const h = harness({ leaveFundingPinUnset: true })
    await expect(h.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
    })
    expect(h.audits).toHaveLength(0)
    expect(h.outbox).toHaveLength(0)
  })

  it("funds only the requested milestone and keeps other pending milestones unfunded", async () => {
    const h = harness({
      engagement: engagementRow({ total_amount: "5000.0000" }),
      milestones: [
        milestoneRow({ id: MILESTONE_ID, sequence: 1, amount: "2000.0000" }),
        milestoneRow({ id: MILESTONE_ID_2, sequence: 2, amount: "3000.0000" }),
      ],
    })

    const statement = await h.service.fundEngagement(clientActor({ milestoneId: MILESTONE_ID }))

    expect(h.milestones.find((row) => row.id === MILESTONE_ID)?.status).toBe("FUNDED")
    expect(h.milestones.find((row) => row.id === MILESTONE_ID_2)?.status).toBe("PENDING_FUNDING")
    expect(statement.escrowIn).toBe("2000.0000")
    expect(statement.held).toBe("2000.0000")
    expect(statement.milestones.find((row) => row.milestoneId === MILESTONE_ID_2)).toMatchObject({
      milestoneStatus: "PENDING_FUNDING",
      escrowId: null,
      escrowState: null,
      escrowIn: "0.0000",
    })
  })

  it("replays the same Idempotency-Key without a second posting and conflicts on a different request", async () => {
    const h = harness()
    const first = await h.service.fundEngagement(clientActor())
    const replay = await h.service.fundEngagement(clientActor())

    expect(replay).toEqual(first)
    expect(h.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(1)
    expect(h.escrowCalls.filter((call) => call.method === "open")).toHaveLength(1)
    expect(h.audits).toHaveLength(2)

    await expect(
      h.service.fundEngagement(clientActor({ requestHash: "different-request" })),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(h.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(1)
  })

  it("denies inactive Hire, tier_0, financial holds, professionals and outsiders", async () => {
    const inactive = harness({
      activities: [{ activity_id: "services.hire", state: "INACTIVE" }],
    })
    await expect(inactive.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "ACTIVITY_INACTIVE",
      statusCode: 403,
    })

    const tier0 = harness({ kycTier: "tier_0" })
    await expect(tier0.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "KYC_REQUIRED",
      statusCode: 403,
    })

    const hold = harness({ financialHold: "kyc_upgrade_required" })
    await expect(hold.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "KYC_REQUIRED",
      statusCode: 403,
    })

    const professional = harness({ engagement: engagementRow({ status: "ACTIVE" }) })
    await expect(
      professional.service.fundEngagement(
        clientActor({ accountId: PRO_ACCOUNT_ID, userId: PRO_USER_ID }),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const outsider = harness()
    await expect(
      outsider.service.fundEngagement(
        clientActor({ accountId: OTHER_ACCOUNT_ID, userId: OTHER_USER_ID }),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(inactive.ledgerCalls).toHaveLength(0)
    expect(tier0.ledgerCalls).toHaveLength(0)
    expect(hold.ledgerCalls).toHaveLength(0)
  })

  it("refuses insufficient balance, closed engagements and already funded milestones", async () => {
    const poor = harness({ balance: "4999.9999" })
    await expect(poor.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "INSUFFICIENT_FUNDS",
      statusCode: 409,
    })
    expect(poor.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)

    for (const status of ["COMPLETED", "CANCELLED", "DISPUTED"] as const) {
      const closed = harness({ engagement: engagementRow({ status }) })
      await expect(closed.service.fundEngagement(clientActor()), status).rejects.toMatchObject({
        code: "INVALID_STATE_TRANSITION",
        statusCode: 409,
      })
    }

    const funded = harness({
      engagement: engagementRow({ status: "ACTIVE" }),
      milestones: [milestoneRow({ status: "FUNDED" })],
    })
    await expect(funded.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    })

    const wrongCurrency = harness({
      engagement: engagementRow({ currency: "USD" }),
      milestones: [milestoneRow({ currency: "USD" })],
    })
    await expect(wrongCurrency.service.fundEngagement(clientActor())).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
  })
})

describe("services escrow service — release", () => {
  function releaseHarness(
    milestoneStatus: MilestoneStatus,
    engagementStatus: EngagementStatus = "ACTIVE",
    extra: Partial<HarnessOptions> = {},
  ) {
    return harness({
      engagement: engagementRow({ status: engagementStatus }),
      milestones: [
        milestoneRow({
          status: milestoneStatus,
          submitted_at: RECENT,
          approved_at: milestoneStatus === "APPROVED" ? new Date(NOW) : null,
          ...(extra.feeRateBps !== undefined ? { fee_rate_bps: extra.feeRateBps } : {}),
        }),
      ],
      escrows: new Map([[MILESTONE_ID, escrowRecord()]]),
      ...extra,
    })
  }

  it("releases an approved milestone immediately, splits fee and net earnings and completes the engagement", async () => {
    const h = releaseHarness("APPROVED")
    const statement = await h.service.releaseMilestone(releaseActor())

    expect(statement.released).toBe("5000.0000")
    expect(statement.held).toBe("0.0000")
    expect(statement.milestones[0]).toMatchObject({
      milestoneStatus: "RELEASED",
      escrowState: "released",
      released: "5000.0000",
    })
    expect(h.engagements[0]?.status).toBe("COMPLETED")
    expect(h.milestones[0]?.status).toBe("RELEASED")

    const releaseEntry = h.ledgerCalls.find((call) => call.method === "postEntry")
    expect(releaseEntry?.input).toMatchObject({
      kind: "escrow_release",
      reference: `SVC-REL-${MILESTONE_ID}`,
      currency: "NGN",
      activityId: "services.hire",
      idempotencyKey: `services-release:${MILESTONE_ID}`,
    })
    const postings = (
      releaseEntry?.input as {
        postings: { accountId: string; direction: string; amount: string }[]
      }
    ).postings
    expect(postings).toEqual([
      {
        accountId: `wallet-${PRO_ACCOUNT_ID}`,
        direction: "debit",
        amount: "4750.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
      {
        accountId: "fee-revenue-NGN",
        direction: "debit",
        amount: "250.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
      {
        accountId: "escrow-ledger-1",
        direction: "credit",
        amount: "5000.0000",
        currency: "NGN",
        activityId: "services.hire",
      },
    ])
    expect(h.feesCalls[0]).toEqual({
      method: "prepare",
      input: {
        professionalAccountId: PRO_ACCOUNT_ID,
        currency: "NGN",
        gross: "5000.0000",
        feeConfigurationId: FEE_CONFIG_ID,
        pinnedRateBps: 500,
        environment: "staging",
      },
    })
    expect(h.earningsCalls[0]?.input).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      professionalAccountId: PRO_ACCOUNT_ID,
      ledgerEntryId: "entry-1",
      currency: "NGN",
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
    })
    expect(h.escrowCalls.find((call) => call.method === "transition")?.input).toMatchObject({
      escrowId: "escrow-1",
      toState: "released",
      reason: "CLIENT_ACCEPTED",
    })
    expect(h.audits.map((row) => row[4])).toEqual([
      ESCROW_AUDIT_ACTIONS.milestoneReleased,
      ESCROW_AUDIT_ACTIONS.earningsRecorded,
      ESCROW_AUDIT_ACTIONS.engagementStatusChanged,
    ])
    expect(h.outbox[0]?.[0]).toBe("table")
    expect(h.outbox[0]?.[1]).toBe("escrow.released")
    expect(JSON.parse(String(h.outbox[0]?.[4]))).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      amount: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
      rateBps: 500,
      earningsEntryId: "earnings-entry-1",
      triggerReason: "CLIENT_ACCEPTED",
      clientAccountId: CLIENT_ACCOUNT_ID,
      professionalAccountId: PRO_ACCOUNT_ID,
    })
  })

  it("releases with no fee posting when the configured rate is zero", async () => {
    const h = releaseHarness("APPROVED", "ACTIVE", { feeRateBps: 0 })
    const statement = await h.service.releaseMilestone(releaseActor())

    expect(statement.released).toBe("5000.0000")
    const releaseEntry = h.ledgerCalls.find((call) => call.method === "postEntry")
    const postings = (releaseEntry?.input as { postings: { accountId: string; amount: string }[] })
      .postings
    expect(postings).toEqual([
      expect.objectContaining({ accountId: `wallet-${PRO_ACCOUNT_ID}`, amount: "5000.0000" }),
      expect.objectContaining({ accountId: "escrow-ledger-1", amount: "5000.0000" }),
    ])
    expect(h.ledgerCalls.some((call) => call.method === "ensureFeeRevenueAccount")).toBe(false)
    expect(h.earningsCalls[0]?.input).toMatchObject({
      gross: "5000.0000",
      fee: "0.0000",
      net: "5000.0000",
    })
  })

  it("fails closed without posting when the fee configuration or earnings gate denies", async () => {
    const h = releaseHarness("APPROVED", "ACTIVE", {
      feeError: new ApiError(
        "CONFIGURATION_MISSING",
        "No approved fee configuration applies to this transaction.",
        409,
      ),
    })
    await expect(h.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
    })
    expect(h.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)
    expect(h.earningsCalls).toHaveLength(0)
    expect(h.audits).toHaveLength(0)
    expect(h.outbox).toHaveLength(0)
    expect(h.milestones[0]?.status).toBe("APPROVED")
    expect(h.escrows.get(MILESTONE_ID)?.state).toBe("held")
  })

  it("fails closed at release when a legacy milestone has no pinned fee snapshot", async () => {
    const h = harness({
      engagement: engagementRow({ status: "ACTIVE" }),
      milestones: [
        milestoneRow({
          status: "APPROVED",
          submitted_at: RECENT,
          fee_configuration_id: null,
          fee_rate_bps: null,
          fee_pinned_at: null,
        }),
      ],
      escrows: new Map([[MILESTONE_ID, escrowRecord()]]),
    })
    await expect(h.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
    })
    expect(h.feesCalls).toHaveLength(0)
    expect(h.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)
    expect(h.earningsCalls).toHaveLength(0)
    expect(h.audits).toHaveLength(0)
    expect(h.outbox).toHaveLength(0)
    expect(h.milestones[0]?.status).toBe("APPROVED")
    expect(h.escrows.get(MILESTONE_ID)?.state).toBe("held")
  })

  it("releases an auto-release-eligible milestone after the 7-day window", async () => {
    const h = releaseHarness("SUBMITTED")
    h.milestones[0]!.submitted_at = EIGHT_DAYS_AGO

    const statement = await h.service.releaseMilestone(releaseActor())

    expect(statement.released).toBe("5000.0000")
    expect(h.escrowCalls.find((call) => call.method === "transition")?.input).toMatchObject({
      reason: "AUTO_RELEASE_WINDOW_ELAPSED",
    })
  })

  it("returns the current statement for an already-released milestone without posting again", async () => {
    const h = releaseHarness("RELEASED", "ACTIVE", {
      escrows: new Map([[MILESTONE_ID, escrowRecord({ state: "released" })]]),
    })
    const statement = await h.service.releaseMilestone(releaseActor())
    expect(statement.released).toBe("5000.0000")
    expect(h.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)
    expect(h.audits).toHaveLength(0)
    expect(h.outbox).toHaveLength(0)
  })

  it("refuses release before eligibility, in dispute, for the professional and for outsiders", async () => {
    const openWindow = releaseHarness("SUBMITTED")
    await expect(openWindow.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "RELEASE_NOT_PERMITTED",
      statusCode: 409,
    })
    expect(openWindow.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)

    const disputed = releaseHarness("DISPUTED")
    await expect(disputed.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "RELEASE_NOT_PERMITTED",
      statusCode: 409,
    })

    const inactive = releaseHarness("APPROVED", "DISPUTED")
    await expect(inactive.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "RELEASE_NOT_PERMITTED",
      statusCode: 409,
    })

    const professional = releaseHarness("APPROVED")
    await expect(
      professional.service.releaseMilestone(
        releaseActor({ accountId: PRO_ACCOUNT_ID, userId: PRO_USER_ID }),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const outsider = releaseHarness("APPROVED")
    await expect(
      outsider.service.releaseMilestone(
        releaseActor({ accountId: OTHER_ACCOUNT_ID, userId: OTHER_USER_ID }),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("fails closed when the escrow is missing, not held or short of the milestone amount", async () => {
    const missing = releaseHarness("APPROVED", "ACTIVE", { escrows: new Map() })
    await expect(missing.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "RELEASE_NOT_PERMITTED",
      statusCode: 409,
    })

    const short = releaseHarness("APPROVED", "ACTIVE", { heldAmount: "4999.9999" })
    await expect(short.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "RELEASE_NOT_PERMITTED",
      statusCode: 409,
    })
    expect(short.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)

    const held = releaseHarness("APPROVED", "ACTIVE", {
      financialHold: "kyc_upgrade_required",
    })
    await expect(held.service.releaseMilestone(releaseActor())).rejects.toMatchObject({
      code: "RELEASE_NOT_PERMITTED",
      statusCode: 409,
    })
    expect(held.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)
  })

  it("replays a release Idempotency-Key without a second posting", async () => {
    const h = releaseHarness("APPROVED")
    const first = await h.service.releaseMilestone(releaseActor())
    const replay = await h.service.releaseMilestone(releaseActor())
    expect(replay).toEqual(first)
    expect(h.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(1)
    expect(h.earningsCalls).toHaveLength(1)
    expect(h.audits).toHaveLength(3)
  })

  it("auto-releases as a system actor through the narrow outbox function", async () => {
    const h = releaseHarness("SUBMITTED")
    h.milestones[0]!.submitted_at = EIGHT_DAYS_AGO

    const result = await h.service.releaseDueMilestoneAsSystem({
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      clientAccountId: CLIENT_ACCOUNT_ID,
      environment: "staging",
    })

    expect(result).toEqual({ released: true, reasonCode: "AUTO_RELEASE_WINDOW_ELAPSED" })
    const entry = h.ledgerCalls.find((call) => call.method === "postEntry")
    expect(entry?.context).toMatchObject({ system: true, audience: "system" })
    expect(h.audits[0]?.[0]).toBe("system")
    expect(h.audits[0]?.[4]).toBe(ESCROW_AUDIT_ACTIONS.milestoneAutoReleased)
    expect(h.audits.map((row) => row[4])).toContain(ESCROW_AUDIT_ACTIONS.earningsRecorded)
    expect(h.earningsCalls).toHaveLength(1)
    expect(h.outbox[0]?.[0]).toBe("function")
    expect(h.outbox[0]?.[1]).toBe("escrow.released")
  })

  it("skips a system release when the milestone is already released or not yet eligible", async () => {
    const released = releaseHarness("RELEASED", "ACTIVE", {
      escrows: new Map([[MILESTONE_ID, escrowRecord({ state: "released" })]]),
    })
    await expect(
      released.service.releaseDueMilestoneAsSystem({
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        clientAccountId: CLIENT_ACCOUNT_ID,
        environment: "staging",
      }),
    ).resolves.toEqual({ released: false, reasonCode: "ALREADY_TERMINAL" })

    const open = releaseHarness("SUBMITTED")
    await expect(
      open.service.releaseDueMilestoneAsSystem({
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        clientAccountId: CLIENT_ACCOUNT_ID,
        environment: "staging",
      }),
    ).resolves.toEqual({ released: false, reasonCode: "AUTO_RELEASE_WINDOW_OPEN" })
    expect(open.ledgerCalls.filter((call) => call.method === "postEntry")).toHaveLength(0)
  })
})

describe("services escrow service — reconciliation statement", () => {
  it("returns the participant ledger-derived statement with totals and fee handoff", async () => {
    const h = harness({
      engagement: engagementRow({ status: "ACTIVE" }),
      milestones: [
        milestoneRow({
          id: MILESTONE_ID,
          sequence: 1,
          amount: "2000.0000",
          status: "RELEASED",
          released_at: new Date(NOW),
        }),
        milestoneRow({
          id: MILESTONE_ID_2,
          sequence: 2,
          amount: "3000.0000",
          status: "FUNDED",
        }),
      ],
      escrows: new Map([
        [
          MILESTONE_ID,
          escrowRecord({
            id: "escrow-1",
            activityRef: MILESTONE_ID,
            state: "released",
            amount: "2000.0000",
          }),
        ],
        [
          MILESTONE_ID_2,
          escrowRecord({
            id: "escrow-2",
            ledgerAccountId: "escrow-ledger-2",
            activityRef: MILESTONE_ID_2,
            state: "held",
            amount: "3000.0000",
          }),
        ],
      ]),
      platformFee: "100.0000",
    })

    const statement = await h.service.getEscrowStatement({
      accountId: PRO_ACCOUNT_ID,
      userId: PRO_USER_ID,
      engagementId: ENGAGEMENT_ID,
    })

    expect(statement).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      currency: "NGN",
      escrowIn: "5000.0000",
      held: "3000.0000",
      released: "2000.0000",
      refunded: "0.0000",
      platformFee: "200.0000",
    })
    expect(statement.milestones).toHaveLength(2)
    expect(statement.milestones[0]).toMatchObject({
      milestoneId: MILESTONE_ID,
      escrowState: "released",
      released: "2000.0000",
      platformFee: "100.0000",
    })
    expect(statement.milestones[1]).toMatchObject({
      milestoneId: MILESTONE_ID_2,
      escrowState: "held",
      held: "3000.0000",
    })
  })

  it("returns zero totals when nothing is funded and hides the statement from outsiders", async () => {
    const unfunded = harness({ engagement: engagementRow({ status: "PENDING_FUNDING" }) })
    const statement = await unfunded.service.getEscrowStatement({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
    })
    expect(statement).toMatchObject({
      escrowIn: "0.0000",
      held: "0.0000",
      released: "0.0000",
      platformFee: "0.0000",
    })

    await expect(
      unfunded.service.getEscrowStatement({
        accountId: OTHER_ACCOUNT_ID,
        userId: OTHER_USER_ID,
        engagementId: ENGAGEMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("declares every escrow audit action in the platform catalogue", () => {
    for (const action of Object.values(ESCROW_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})
