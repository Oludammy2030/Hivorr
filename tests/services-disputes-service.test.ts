import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { ObjectStorage } from "../server/src/integrations/storage"
import type {
  DisputeService,
  ServicesDisputeOutcomeDecision,
  ServicesDisputeOutcomeRequestView,
  ServicesDisputeView,
} from "../server/src/modules/admin"
import type { EscrowService, LedgerService } from "../server/src/modules/finance"
import { computeServiceFee } from "../server/src/modules/services/domain/fees"
import { ServicesDisputesService } from "../server/src/modules/services/disputes.service"
import type { ServicesFeesService } from "../server/src/modules/services/fees.service"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const CONTROL_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const CONTROL_USER_ID = "66666666-6666-4666-8666-666666666666"
const APPROVER_USER_ID = "77777777-7777-4777-8777-777777777777"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const MILESTONE_ID_2 = "01900000-0000-7000-8000-000000000042"
const DISPUTE_ID = "01900000-0000-7000-8000-000000000051"
const CASE_ID = "01900000-0000-7000-8000-000000000052"
const ESCROW_ID = "01900000-0000-7000-8000-000000000081"
const ESCROW_LEDGER_ACCOUNT_ID = "01900000-0000-7000-8000-000000000082"
const EVIDENCE_ID = "01900000-0000-7000-8000-000000000061"
const REQUEST_ID = "01900000-0000-7000-8000-000000000071"
const FEE_CONFIG_ID = "01900000-0000-7000-8000-000000000091"
const AT = "2026-12-20T10:00:00.000Z"
const AT_LATER = "2026-12-20T10:05:00.000Z"

const appContext = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-dispute",
}

const controlContext = {
  audience: "control" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-control-dispute",
}

function adminView(overrides: Partial<ServicesDisputeView> = {}): ServicesDisputeView {
  return {
    id: DISPUTE_ID,
    reference: "DSP-ABC123456",
    caseId: CASE_ID,
    caseReference: "CASE-ABC123456",
    caseStatus: "OPEN",
    engagementId: ENGAGEMENT_ID,
    milestoneId: MILESTONE_ID,
    escrowId: ESCROW_ID,
    openedByAccountId: CLIENT_ACCOUNT_ID,
    respondentAccountId: PRO_ACCOUNT_ID,
    currency: "NGN",
    disputedAmount: "5000.0000",
    status: "OPENED",
    outcome: null,
    releaseAmount: null,
    refundAmount: null,
    createdAt: AT,
    updatedAt: AT,
    resolvedAt: null,
    ...overrides,
  }
}

function requestView(
  overrides: Partial<ServicesDisputeOutcomeRequestView> = {},
): ServicesDisputeOutcomeRequestView {
  return {
    id: REQUEST_ID,
    reference: "APR-ABC123456",
    actionType: "service.dispute_outcome",
    targetType: "service_dispute",
    targetId: DISPUTE_ID,
    status: "pending",
    reason: "Evidence supports the outcome",
    requesterUserId: CONTROL_USER_ID,
    requesterName: "Operator",
    requesterEmail: "operator@example.test",
    createdAt: AT,
    decidedAt: null,
    ...overrides,
  }
}

function decisionView(
  overrides: Partial<ServicesDisputeOutcomeDecision> = {},
): ServicesDisputeOutcomeDecision {
  return {
    approved: true,
    decision: "approve",
    request: { id: REQUEST_ID, reference: "APR-ABC123456", status: "approved" },
    dispute: adminView({
      outcome: "RELEASE_TO_PROVIDER",
      releaseAmount: "5000.0000",
      refundAmount: "0.0000",
      resolvedAt: AT_LATER,
      updatedAt: AT_LATER,
    }),
    clientAccountId: CLIENT_ACCOUNT_ID,
    professionalAccountId: PRO_ACCOUNT_ID,
    ...overrides,
  }
}

interface Options {
  readonly engagementStatus?: string
  readonly engagementFound?: boolean
  readonly milestones?: readonly {
    id: string
    engagement_id: string
    sequence: number
    title: string
    amount: string
    currency: string
    status: string
    released_at: string | null
    fee_configuration_id?: string | null
    fee_rate_bps?: number | null
    fee_pinned_at?: string | null
  }[]
  readonly partyView?: ServicesDisputeView | null
  readonly listViews?: readonly ServicesDisputeView[]
  readonly controlView?: ServicesDisputeView | null
  readonly summaryState?: string
  readonly summaryHeld?: string
  readonly reservationState?: string
  readonly heldAmount?: string
  readonly permissions?: readonly string[]
  readonly storageConfigured?: boolean
  readonly statusResult?: {
    readonly dispute: ServicesDisputeView
    readonly previousStatus: string
    readonly changed: boolean
  }
  readonly requestResult?: ServicesDisputeOutcomeRequestView
  readonly decisionResult?: ServicesDisputeOutcomeDecision
  readonly evidenceMetadata?: readonly {
    evidence_id: string
    content_type: string
    size_bytes: string
    sha256: string
    scan_state: string
  }[]
  readonly evidenceRead?: {
    readonly owner_account_id: string
    readonly object_key: string
    readonly content_type: string
    readonly scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
  } | null
  readonly feeRateBps?: number
  readonly financialHold?: string | null
}

function harness(options: Options = {}) {
  const audits: unknown[][] = []
  const outbox: unknown[][] = []
  const identities: { accountId: string; userId: string }[] = []
  const adminCalls: { method: string; input: Record<string, unknown> }[] = []
  const ledgerCalls: { method: string; input: unknown }[] = []
  const escrowCalls: { method: string; input: unknown }[] = []
  const feesCalls: { method: string; input: unknown }[] = []
  const queryCalls: { text: string; values?: readonly unknown[] }[] = []
  const downloadCalls: unknown[] = []

  const milestones = (
    options.milestones ?? [
      {
        id: MILESTONE_ID,
        engagement_id: ENGAGEMENT_ID,
        sequence: 1,
        title: "Full repair",
        amount: "5000.0000",
        currency: "NGN",
        status: "FUNDED",
        released_at: null,
      },
    ]
  ).map((milestone) => ({
    ...milestone,
    fee_configuration_id:
      milestone.fee_configuration_id === undefined ? FEE_CONFIG_ID : milestone.fee_configuration_id,
    fee_rate_bps:
      milestone.fee_rate_bps === undefined ? (options.feeRateBps ?? 500) : milestone.fee_rate_bps,
    fee_pinned_at: milestone.fee_pinned_at === undefined ? AT : milestone.fee_pinned_at,
  }))

  const engagement = {
    id: ENGAGEMENT_ID,
    client_account_id: CLIENT_ACCOUNT_ID,
    professional_account_id: PRO_ACCOUNT_ID,
    status: options.engagementStatus ?? "ACTIVE",
    currency: "NGN",
  }

  const client = {
    async query(text: string, values?: readonly unknown[]) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push(values ?? [])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("insert into platform.outbox")) {
        outbox.push(["table", ...(values ?? [])])
        return { rows: [{ id: `outbox-${outbox.length}` }], rowCount: 1 }
      }
      if (text.includes("from admin.role_assignments")) {
        const rows = (options.permissions ?? []).map((permission) => ({
          source: "grant",
          role_key: null,
          permission_key: permission,
          scope_type: "platform",
          scope_id: null,
          expires_at: null,
        }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("from admin.access_denials")) {
        return { rows: [], rowCount: 0 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async setIdentity(identity: { accountId: string; userId: string }) {
      identities.push(identity)
    },
    async query(text: string, values?: readonly unknown[]) {
      queryCalls.push({ text, values })
      if (text.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 }
      if (text.includes("identity.account_financial_hold")) {
        return { rows: [{ hold: options.financialHold ?? null }], rowCount: 1 }
      }
      if (text.includes("order by sequence asc")) {
        const rows = milestones
          .slice()
          .sort((a, b) => a.sequence - b.sequence)
          .map((milestone) => ({ id: milestone.id }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("from services.engagements") && text.includes("for update")) {
        return { rows: [engagement], rowCount: 1 }
      }
      if (
        text.includes("from services.engagements") &&
        text.includes("where id = $1") &&
        text.includes("client_account_id = $2 or professional_account_id = $2")
      ) {
        if (options.engagementFound === false) return { rows: [], rowCount: 0 }
        const caller = String(values?.[1] ?? "")
        if (
          caller !== engagement.client_account_id &&
          caller !== engagement.professional_account_id
        ) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [{ id: ENGAGEMENT_ID }], rowCount: 1 }
      }
      if (text.includes("update services.engagements")) {
        engagement.status = String(values?.[1])
        return { rows: [{ ...engagement }], rowCount: 1 }
      }
      if (text.includes("from services.milestones") && text.includes("for update")) {
        const row = milestones.find(
          (milestone) => milestone.id === values?.[0] && milestone.engagement_id === values?.[1],
        )
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (text.includes("update services.milestones") && text.includes("'DISPUTED'")) {
        const row = milestones.find((milestone) => milestone.id === values?.[0])
        if (!row) return { rows: [], rowCount: 0 }
        row.status = "DISPUTED"
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (text.includes("update services.milestones") && text.includes("set status = $2")) {
        const row = milestones.find((milestone) => milestone.id === values?.[0])
        if (!row) return { rows: [], rowCount: 0 }
        row.status = String(values?.[1])
        if (row.status === "RELEASED" || row.status === "PARTIALLY_RELEASED") {
          row.released_at = AT
        }
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (text.includes("select status from services.milestones where engagement_id = $1")) {
        const rows = milestones.map((milestone) => ({ status: milestone.status }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("insert into services.evidence_references")) {
        return { rows: [{ id: EVIDENCE_ID }], rowCount: 1 }
      }
      if (text.includes("insert into services.dispute_evidence")) {
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("services.dispute_evidence_metadata")) {
        const rows = options.evidenceMetadata ?? []
        return { rows, rowCount: rows.length }
      }
      if (text.includes("services.dispute_evidence_read")) {
        const row = options.evidenceRead ?? null
        return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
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

  const recordAdmin =
    <T>(method: string, result: T) =>
    async (_transaction: unknown, input: Record<string, unknown>) => {
      adminCalls.push({ method, input })
      return result
    }

  const adminDisputes = {
    openPartyServicesDisputeInTransaction: recordAdmin("open", adminView()),
    getPartyServicesDisputeInTransaction: recordAdmin(
      "getParty",
      options.partyView === undefined ? adminView() : options.partyView,
    ),
    listPartyServicesDisputesInTransaction: recordAdmin(
      "listParty",
      options.listViews ?? [adminView()],
    ),
    getServicesDisputeInTransaction: recordAdmin(
      "getControl",
      options.controlView === undefined ? adminView() : options.controlView,
    ),
    setServicesDisputeStatusInTransaction: recordAdmin(
      "setStatus",
      options.statusResult ?? {
        dispute: adminView({ status: "UNDER_REVIEW" }),
        previousStatus: "OPENED",
        changed: true,
      },
    ),
    requestServicesDisputeOutcomeInTransaction: recordAdmin(
      "requestOutcome",
      options.requestResult ?? requestView(),
    ),
    decideServicesDisputeOutcomeInTransaction: recordAdmin(
      "decideOutcome",
      options.decisionResult ?? decisionView(),
    ),
    addPartyDisputeEvidenceInTransaction: recordAdmin("addEvidence", "admin-evidence-1"),
  } as unknown as DisputeService

  let entryCounter = 0
  let earningsCounter = 0
  const ledger = {
    async ensureWalletAccountInTransaction(
      _transaction: unknown,
      accountId: string,
      currency: string,
    ) {
      ledgerCalls.push({ method: "ensureWallet", input: { accountId, currency } })
      return `wallet-${accountId}`
    },
    async ensureFeeRevenueAccountInTransaction(_transaction: unknown, currency: string) {
      ledgerCalls.push({ method: "ensureFeeRevenue", input: { currency } })
      return `fee-revenue-${currency}`
    },
    async postEntryInTransaction(
      _transaction: unknown,
      input: Record<string, unknown>,
      context: Record<string, unknown>,
    ) {
      entryCounter += 1
      ledgerCalls.push({ method: "postEntry", input, context })
      return {
        id: `entry-${entryCounter}`,
        kind: input.kind,
        reference: input.reference,
        currency: input.currency,
        createdAt: AT,
        effects: [],
      }
    },
  } as unknown as LedgerService

  const escrow = {
    async activitySummariesInTransaction(
      _transaction: unknown,
      _activityId: string,
      activityRefs: readonly string[],
    ) {
      return activityRefs.map((activityRef) => ({
        activityRef,
        escrowId: ESCROW_ID,
        state: options.summaryState ?? "held",
        currency: "NGN",
        escrowIn: "5000.0000",
        held: options.summaryHeld ?? "5000.0000",
        released: "0.0000",
        refunded: "0.0000",
        platformFee: "0.0000",
      }))
    },
    async applyDisputeTransitionInTransaction(
      _transaction: unknown,
      input: Record<string, unknown>,
      context: Record<string, unknown>,
    ) {
      escrowCalls.push({ method: "applyTransition", input: { ...input, context } })
      return {
        id: ESCROW_ID,
        ledgerAccountId: ESCROW_LEDGER_ACCOUNT_ID,
        payerAccountId: CLIENT_ACCOUNT_ID,
        activityId: "services.hire",
        activityRef: MILESTONE_ID,
        currency: "NGN",
        state: String(input.toState),
        createdAt: AT,
        updatedAt: AT,
        resolvedAt: null,
      }
    },
    async loadDisputeEscrowInTransaction() {
      escrowCalls.push({ method: "loadDisputeEscrow" })
      return {
        id: ESCROW_ID,
        ledgerAccountId: ESCROW_LEDGER_ACCOUNT_ID,
        payerAccountId: CLIENT_ACCOUNT_ID,
        activityId: "services.hire",
        activityRef: MILESTONE_ID,
        currency: "NGN",
        state: options.reservationState ?? "disputed",
        createdAt: AT,
        updatedAt: AT,
        resolvedAt: null,
      }
    },
    async escrowHeldAmountInTransaction() {
      escrowCalls.push({ method: "heldAmount" })
      return options.heldAmount ?? "5000.0000"
    },
  } as unknown as EscrowService

  const fees = {
    async prepareReleaseProceedsInTransaction(
      _transaction: unknown,
      input: {
        gross: string
        currency: string
        professionalAccountId: string
        feeConfigurationId: string
        pinnedRateBps: number
        environment: string
      },
    ) {
      feesCalls.push({ method: "prepare", input })
      const rateBps = input.pinnedRateBps
      return {
        feeConfigurationId: input.feeConfigurationId,
        rateBps,
        computation: computeServiceFee({ gross: input.gross, rateBps }),
      }
    },
    async recordEarningsEntryInTransaction(_transaction: unknown, input: Record<string, unknown>) {
      earningsCounter += 1
      feesCalls.push({ method: "recordEarnings", input })
      return `earnings-${earningsCounter}`
    },
  } as unknown as ServicesFeesService

  const storage = {
    provider: "fake",
    configured: options.storageConfigured ?? true,
    presignUpload: () => ({
      url: "https://storage.test/upload",
      expiresAt: AT_LATER,
      headers: { "content-type": "application/pdf" },
    }),
    presignDownload: (input: unknown) => {
      downloadCalls.push(input)
      return {
        url: "https://storage.test/read",
        expiresAt: AT_LATER,
      }
    },
  } as unknown as ObjectStorage

  const service = new ServicesDisputesService(
    database,
    adminDisputes,
    ledger,
    escrow,
    fees,
    storage,
  )

  return {
    service,
    audits,
    outbox,
    identities,
    adminCalls,
    ledgerCalls,
    escrowCalls,
    feesCalls,
    queryCalls,
    downloadCalls,
    milestones,
    engagement,
  }
}

function clientActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    context: appContext,
    ...overrides,
  }
}

function controlActor(overrides: Record<string, unknown> = {}) {
  return {
    accountId: CONTROL_ACCOUNT_ID,
    userId: CONTROL_USER_ID,
    context: controlContext,
    ...overrides,
  }
}

describe("services disputes service — party open and reads", () => {
  it("opens a dispute for a party, marks the milestone disputed, transitions escrow and audits/outboxes", async () => {
    const h = harness()
    const dispute = await h.service.openDispute({
      ...clientActor(),
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      reason: "The work does not match the agreed brief",
    })

    expect(dispute).toMatchObject({
      id: DISPUTE_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      escrowId: ESCROW_ID,
      status: "OPENED",
      outcome: null,
      currency: "NGN",
      disputedAmount: "5000.0000",
      openedByAccountId: CLIENT_ACCOUNT_ID,
      respondentAccountId: PRO_ACCOUNT_ID,
    })
    expect(h.milestones[0]?.status).toBe("DISPUTED")
    expect(h.escrowCalls.find((call) => call.method === "applyTransition")?.input).toMatchObject({
      escrowId: ESCROW_ID,
      activityId: "services.hire",
      activityRef: MILESTONE_ID,
      toState: "disputed",
    })
    expect(h.audits.map((row) => row[4])).toEqual(["services.dispute_opened"])
    expect(h.audits[0]?.[13]).toBe("The work does not match the agreed brief")
    expect(h.outbox).toHaveLength(1)
    expect(h.outbox[0]?.[1]).toBe("dispute.opened")
    expect(JSON.parse(String(h.outbox[0]?.[4]))).toMatchObject({
      disputeId: DISPUTE_ID,
      engagementId: ENGAGEMENT_ID,
      milestoneId: MILESTONE_ID,
      status: "OPENED",
      openedByAccountId: CLIENT_ACCOUNT_ID,
      respondentAccountId: PRO_ACCOUNT_ID,
    })
  })

  it("resolves the single milestone when milestoneId is omitted and refuses ambiguous multi-milestone opens", async () => {
    const single = harness()
    await expect(
      single.service.openDispute({
        ...clientActor(),
        engagementId: ENGAGEMENT_ID,
        reason: "The work does not match the agreed brief",
      }),
    ).resolves.toMatchObject({ id: DISPUTE_ID })
    expect(single.adminCalls[0]?.input).toMatchObject({ milestoneId: MILESTONE_ID })
    const lockIndex = single.queryCalls.findIndex((call) =>
      call.text.includes("pg_advisory_xact_lock"),
    )
    const engagementLockIndex = single.queryCalls.findIndex(
      (call) => call.text.includes("from services.engagements") && call.text.includes("for update"),
    )
    expect(lockIndex).toBeGreaterThanOrEqual(0)
    expect(engagementLockIndex).toBeGreaterThan(lockIndex)

    const multi = harness({
      milestones: [
        {
          id: MILESTONE_ID,
          engagement_id: ENGAGEMENT_ID,
          sequence: 1,
          title: "Part one",
          amount: "2000.0000",
          currency: "NGN",
          status: "FUNDED",
          released_at: null,
        },
        {
          id: MILESTONE_ID_2,
          engagement_id: ENGAGEMENT_ID,
          sequence: 2,
          title: "Part two",
          amount: "3000.0000",
          currency: "NGN",
          status: "FUNDED",
          released_at: null,
        },
      ],
    })
    await expect(
      multi.service.openDispute({
        ...clientActor(),
        engagementId: ENGAGEMENT_ID,
        reason: "The work does not match the agreed brief",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    // Non-participants learn nothing about milestone count: foreign existing
    // and nonexistent engagements both return the same 404.
    const queriesBeforeForeign = multi.queryCalls.length
    const foreign = await multi.service
      .openDispute({
        ...clientActor(),
        accountId: "99999999-9999-4999-8999-999999999999",
        engagementId: ENGAGEMENT_ID,
        reason: "The work does not match the agreed brief",
      })
      .then(
        () => null,
        (error: unknown) => error as { code: string; statusCode: number; message: string },
      )
    expect(foreign).toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
      message: "The engagement was not found.",
    })
    expect(
      multi.queryCalls
        .slice(queriesBeforeForeign)
        .some((call) => call.text.includes("order by sequence asc")),
    ).toBe(false)
    expect(
      multi.queryCalls
        .slice(queriesBeforeForeign)
        .some(
          (call) =>
            call.text.includes("from services.engagements") &&
            call.text.includes("client_account_id = $2 or professional_account_id = $2"),
        ),
    ).toBe(true)
  })

  it("refuses non-disputable states, non-held or mismatched escrow, and invalid identifiers", async () => {
    const released = harness({
      milestones: [
        {
          id: MILESTONE_ID,
          engagement_id: ENGAGEMENT_ID,
          sequence: 1,
          title: "Full repair",
          amount: "5000.0000",
          currency: "NGN",
          status: "RELEASED",
          released_at: AT,
        },
      ],
    })
    await expect(
      released.service.openDispute({
        ...clientActor(),
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        reason: "The work does not match the agreed brief",
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const held = harness({ summaryState: "released" })
    await expect(
      held.service.openDispute({
        ...clientActor(),
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        reason: "The work does not match the agreed brief",
      }),
    ).rejects.toMatchObject({ code: "RELEASE_NOT_PERMITTED", statusCode: 409 })

    const short = harness({ summaryHeld: "4999.9999" })
    await expect(
      short.service.openDispute({
        ...clientActor(),
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        reason: "The work does not match the agreed brief",
      }),
    ).rejects.toMatchObject({ code: "RELEASE_NOT_PERMITTED", statusCode: 409 })

    const h = harness()
    await expect(
      h.service.openDispute({
        ...clientActor(),
        engagementId: "not-a-uuid",
        reason: "The work does not match the agreed brief",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.openDispute({
        ...clientActor(),
        engagementId: ENGAGEMENT_ID,
        milestoneId: MILESTONE_ID,
        reason: "tiny",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("reads a party dispute, lists engagement disputes, and returns not-found to non-parties", async () => {
    const allowed = harness()
    await expect(
      allowed.service.getDispute({ ...clientActor(), disputeId: DISPUTE_ID }),
    ).resolves.toMatchObject({ id: DISPUTE_ID })
    await expect(
      allowed.service.listEngagementDisputes({
        ...clientActor(),
        engagementId: ENGAGEMENT_ID,
      }),
    ).resolves.toHaveLength(1)
    const listQuery = allowed.queryCalls.find(
      (call) =>
        call.text.includes("from services.engagements") &&
        call.text.includes("where id = $1") &&
        !call.text.includes("for update"),
    )
    expect(listQuery?.text).toContain("client_account_id = $2 or professional_account_id = $2")
    expect(listQuery?.values).toEqual([ENGAGEMENT_ID, CLIENT_ACCOUNT_ID])

    const denied = harness({ partyView: null })
    await expect(
      denied.service.getDispute({ ...clientActor(), disputeId: DISPUTE_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      denied.service.getDispute({
        ...clientActor({ accountId: "99999999-9999-4999-8999-999999999999" }),
        disputeId: DISPUTE_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const hiddenEngagement = harness({ engagementFound: false })
    await expect(
      hiddenEngagement.service.listEngagementDisputes({
        ...clientActor({ accountId: "99999999-9999-4999-8999-999999999999" }),
        engagementId: ENGAGEMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})

describe("services disputes service — private evidence", () => {
  const upload = {
    contentType: "application/pdf",
    sizeBytes: 1024,
    sha256: "a".repeat(64),
  }

  it("records private evidence metadata, links the admin case and returns a signed upload URL", async () => {
    const h = harness()
    const result = await h.service.beginEvidenceUpload({
      ...clientActor(),
      disputeId: DISPUTE_ID,
      ...upload,
    })
    expect(result).toMatchObject({
      evidenceId: EVIDENCE_ID,
      uploadUrl: "https://storage.test/upload",
      scanState: "PENDING",
    })
    expect(h.adminCalls.map((call) => call.method)).toContain("addEvidence")
    expect(h.audits.map((row) => row[4])).toEqual(["services.dispute_evidence_upload_granted"])
    const insertEvidence = h.queryCalls.find((call) =>
      call.text.includes("insert into services.evidence_references"),
    )
    expect(insertEvidence?.values?.[1]).toContain(`services/disputes/${DISPUTE_ID}/`)
  })

  it("denies upload to non-parties, resolved disputes, invalid files and unconfigured storage", async () => {
    const nonParty = harness({ partyView: null })
    await expect(
      nonParty.service.beginEvidenceUpload({
        ...clientActor(),
        disputeId: DISPUTE_ID,
        ...upload,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const resolved = harness({
      partyView: adminView({ outcome: "REFUND_TO_CLIENT", resolvedAt: AT }),
    })
    await expect(
      resolved.service.beginEvidenceUpload({
        ...clientActor(),
        disputeId: DISPUTE_ID,
        ...upload,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const unconfigured = harness({ storageConfigured: false })
    await expect(
      unconfigured.service.beginEvidenceUpload({
        ...clientActor(),
        disputeId: DISPUTE_ID,
        ...upload,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })

    const invalid = harness()
    await expect(
      invalid.service.beginEvidenceUpload({
        ...clientActor(),
        disputeId: DISPUTE_ID,
        ...upload,
        sha256: "short",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("lists metadata and issues signed reads only for clean, party-visible evidence", async () => {
    const list = harness({
      evidenceMetadata: [
        {
          evidence_id: EVIDENCE_ID,
          content_type: "application/pdf",
          size_bytes: "1024",
          sha256: "a".repeat(64),
          scan_state: "CLEAN",
        },
      ],
    })
    await expect(
      list.service.listEvidence({ ...clientActor(), disputeId: DISPUTE_ID }),
    ).resolves.toEqual([
      {
        evidenceId: EVIDENCE_ID,
        contentType: "application/pdf",
        sizeBytes: 1024,
        sha256: "a".repeat(64),
        scanState: "CLEAN",
      },
    ])

    const clean = harness({
      evidenceRead: {
        owner_account_id: CLIENT_ACCOUNT_ID,
        object_key: "services/disputes/x/y/z",
        content_type: " Application/PDF ",
        scan_state: "CLEAN",
      },
    })
    await expect(
      clean.service.signedEvidenceRead({
        ...clientActor(),
        disputeId: DISPUTE_ID,
        evidenceId: EVIDENCE_ID,
      }),
    ).resolves.toMatchObject({ url: "https://storage.test/read" })
    expect(clean.audits.map((row) => row[4])).toEqual(["services.dispute_evidence_read_granted"])
    expect(clean.downloadCalls[0]).toMatchObject({
      key: "services/disputes/x/y/z",
      contentType: "application/pdf",
      contentDisposition: "attachment",
    })

    const pending = harness({
      evidenceRead: {
        owner_account_id: CLIENT_ACCOUNT_ID,
        object_key: "services/disputes/x/y/z",
        content_type: "application/pdf",
        scan_state: "PENDING",
      },
    })
    await expect(
      pending.service.signedEvidenceRead({
        ...clientActor(),
        disputeId: DISPUTE_ID,
        evidenceId: EVIDENCE_ID,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(pending.downloadCalls).toHaveLength(0)

    const nonParty = harness({ partyView: null })
    await expect(
      nonParty.service.signedEvidenceRead({
        ...clientActor(),
        disputeId: DISPUTE_ID,
        evidenceId: EVIDENCE_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})

describe("services disputes service — control status and outcome requests", () => {
  it("changes procedural status with admin.dispute.resolve and audits/outboxes only when changed", async () => {
    const h = harness({ permissions: ["admin.dispute.resolve"] })
    const updated = await h.service.changeStatus({
      ...controlActor(),
      disputeId: DISPUTE_ID,
      status: "UNDER_REVIEW",
      reason: "Review has started",
    })
    expect(updated.status).toBe("UNDER_REVIEW")
    expect(h.audits.map((row) => row[4])).toEqual(["services.dispute_status_changed"])
    expect(h.audits[0]?.[15]).toBe("admin.dispute.resolve")
    expect(h.outbox).toHaveLength(1)
    expect(h.outbox[0]?.[1]).toBe("dispute.updated")

    const noChange = harness({
      permissions: ["admin.dispute.resolve"],
      statusResult: {
        dispute: adminView({ status: "UNDER_REVIEW" }),
        previousStatus: "UNDER_REVIEW",
        changed: false,
      },
    })
    await noChange.service.changeStatus({
      ...controlActor(),
      disputeId: DISPUTE_ID,
      status: "UNDER_REVIEW",
      reason: "Already in review",
    })
    expect(noChange.audits).toHaveLength(0)
    expect(noChange.outbox).toHaveLength(0)

    const denied = harness({ permissions: ["admin.case.read"] })
    await expect(
      denied.service.changeStatus({
        ...controlActor(),
        disputeId: DISPUTE_ID,
        status: "UNDER_REVIEW",
        reason: "Review has started",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
  })

  it("requests a validated BD-D03 outcome for dual control", async () => {
    const h = harness({ permissions: ["admin.dispute.resolve"] })
    const request = await h.service.requestOutcome({
      ...controlActor(),
      disputeId: DISPUTE_ID,
      outcome: "PARTIAL_RELEASE_REFUND",
      releaseAmount: "2000.0000",
      refundAmount: "3000.0000",
      reason: "Evidence supports a partial split",
    })
    expect(request).toMatchObject({
      id: REQUEST_ID,
      actionType: "service.dispute_outcome",
      status: "pending",
    })
    expect(h.adminCalls.find((call) => call.method === "requestOutcome")?.input).toMatchObject({
      outcome: "PARTIAL_RELEASE_REFUND",
      releaseAmount: "2000.0000",
      refundAmount: "3000.0000",
    })
    expect(h.audits.map((row) => row[4])).toEqual(["services.dispute_outcome_requested"])
    expect(h.audits[0]?.[15]).toBe("admin.dispute.resolve")
    expect(h.outbox[0]?.[1]).toBe("dispute.updated")

    const badSplit = harness({ permissions: ["admin.dispute.resolve"] })
    await expect(
      badSplit.service.requestOutcome({
        ...controlActor(),
        disputeId: DISPUTE_ID,
        outcome: "PARTIAL_RELEASE_REFUND",
        releaseAmount: "2000.0000",
        refundAmount: "2999.9999",
        reason: "Evidence supports a partial split",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const denied = harness({ permissions: ["admin.case.read"] })
    await expect(
      denied.service.requestOutcome({
        ...controlActor(),
        disputeId: DISPUTE_ID,
        outcome: "REFUND_TO_CLIENT",
        reason: "Evidence supports a full refund",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })

    const resolved = harness({
      permissions: ["admin.dispute.resolve"],
      controlView: adminView({ outcome: "REFUND_TO_CLIENT", resolvedAt: AT }),
    })
    await expect(
      resolved.service.requestOutcome({
        ...controlActor(),
        disputeId: DISPUTE_ID,
        outcome: "REFUND_TO_CLIENT",
        reason: "Evidence supports a full refund",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })
})

describe("services disputes service — dual-control outcome execution", () => {
  const decideInput = (overrides: Record<string, unknown> = {}) => ({
    ...controlActor({ userId: APPROVER_USER_ID }),
    disputeId: DISPUTE_ID,
    requestId: REQUEST_ID,
    decision: "approve" as const,
    reason: "Independently reviewed the evidence",
    ...overrides,
  })

  it("executes an approved full release with the fee split, earnings, escrow release and engagement completion", async () => {
    const h = harness({
      permissions: ["admin.approval.decide", "admin.case.approve"],
      milestones: [
        {
          id: MILESTONE_ID,
          engagement_id: ENGAGEMENT_ID,
          sequence: 1,
          title: "Full repair",
          amount: "5000.0000",
          currency: "NGN",
          status: "DISPUTED",
          released_at: null,
        },
      ],
    })
    const result = await h.service.decideOutcome(decideInput())
    expect(result).toMatchObject({
      requestId: REQUEST_ID,
      requestStatus: "approved",
      decision: "approve",
      dispute: {
        outcome: "RELEASE_TO_PROVIDER",
        releaseAmount: "5000.0000",
        refundAmount: "0.0000",
      },
    })
    const release = h.ledgerCalls.find((call) => call.method === "postEntry")
    expect(release?.input).toMatchObject({
      kind: "escrow_release",
      reference: `SVC-REL-${MILESTONE_ID}`,
      currency: "NGN",
      activityId: "services.hire",
      idempotencyKey: `services-release:${MILESTONE_ID}`,
      postings: [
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
          accountId: ESCROW_LEDGER_ACCOUNT_ID,
          direction: "credit",
          amount: "5000.0000",
          currency: "NGN",
          activityId: "services.hire",
        },
      ],
    })
    expect(h.feesCalls.find((call) => call.method === "prepare")?.input).toEqual({
      professionalAccountId: PRO_ACCOUNT_ID,
      currency: "NGN",
      gross: "5000.0000",
      feeConfigurationId: FEE_CONFIG_ID,
      pinnedRateBps: 500,
      environment: "staging",
    })
    expect(h.feesCalls.find((call) => call.method === "recordEarnings")?.input).toMatchObject({
      gross: "5000.0000",
      fee: "250.0000",
      net: "4750.0000",
      ledgerEntryId: "entry-1",
    })
    expect(h.escrowCalls.find((call) => call.method === "applyTransition")?.input).toMatchObject({
      escrowId: ESCROW_ID,
      toState: "released",
      reason: "dispute_RELEASE_TO_PROVIDER",
    })
    expect(h.milestones[0]?.status).toBe("RELEASED")
    expect(h.engagement.status).toBe("COMPLETED")
    expect(h.identities).toContainEqual({
      accountId: CLIENT_ACCOUNT_ID,
      userId: APPROVER_USER_ID,
    })
    expect(h.audits.map((row) => row[4])).toEqual([
      "services.earnings_recorded",
      "services.engagement_status_changed",
      "services.dispute_resolved",
    ])
    expect(h.audits[2]?.[15]).toBe("admin.case.approve")
    expect(JSON.parse(String(h.audits[0]?.[8]))).toMatchObject({
      feeConfigurationId: FEE_CONFIG_ID,
      rateBps: 500,
      feePinnedAt: AT,
    })
    expect(JSON.parse(String(h.audits[2]?.[8]))).toMatchObject({
      feeConfigurationId: FEE_CONFIG_ID,
      rateBps: 500,
      feePinnedAt: AT,
    })
    expect(h.outbox.map((row) => row[1])).toEqual(["escrow.released", "dispute.updated"])
    expect(JSON.parse(String(h.outbox[0]?.[4]))).toMatchObject({
      feeConfigurationId: FEE_CONFIG_ID,
      rateBps: 500,
      feePinnedAt: AT,
    })
  })

  it("fails closed on an approved release when the legacy milestone has no pinned fee snapshot", async () => {
    const h = harness({
      permissions: ["admin.approval.decide", "admin.case.approve"],
      milestones: [
        {
          id: MILESTONE_ID,
          engagement_id: ENGAGEMENT_ID,
          sequence: 1,
          title: "Full repair",
          amount: "5000.0000",
          currency: "NGN",
          status: "DISPUTED",
          released_at: null,
          fee_configuration_id: null,
          fee_rate_bps: null,
          fee_pinned_at: null,
        },
      ],
    })
    await expect(h.service.decideOutcome(decideInput())).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
    })
    expect(h.feesCalls).toHaveLength(0)
    expect(h.ledgerCalls).toHaveLength(0)
    expect(h.milestones[0]?.status).toBe("DISPUTED")
    expect(h.engagement.status).toBe("ACTIVE")
  })

  it("refuses an approved release while the client account has a financial hold and moves no money", async () => {
    const h = harness({
      permissions: ["admin.approval.decide", "admin.case.approve"],
      milestones: [
        {
          id: MILESTONE_ID,
          engagement_id: ENGAGEMENT_ID,
          sequence: 1,
          title: "Full repair",
          amount: "5000.0000",
          currency: "NGN",
          status: "DISPUTED",
          released_at: null,
        },
      ],
      decisionResult: decisionView({
        dispute: adminView({
          outcome: "RELEASE_TO_PROVIDER",
          releaseAmount: "5000.0000",
          refundAmount: "0.0000",
          resolvedAt: AT_LATER,
          updatedAt: AT_LATER,
        }),
      }),
      financialHold: "kyc_upgrade_required",
    })
    await expect(h.service.decideOutcome(decideInput())).rejects.toMatchObject({
      code: "RELEASE_NOT_PERMITTED",
      statusCode: 409,
    })
    expect(h.ledgerCalls).toHaveLength(0)
    expect(h.feesCalls).toHaveLength(0)
    expect(h.milestones[0]?.status).toBe("DISPUTED")
    expect(h.engagement.status).toBe("ACTIVE")
    expect(h.queryCalls.some((call) => call.text.includes("identity.account_financial_hold"))).toBe(
      true,
    )
  })

  it("executes an approved full refund without a release or fee, cancels the engagement and emits escrow.refunded", async () => {
    const h = harness({
      permissions: ["admin.approval.decide", "admin.case.approve"],
      milestones: [
        {
          id: MILESTONE_ID,
          engagement_id: ENGAGEMENT_ID,
          sequence: 1,
          title: "Full repair",
          amount: "5000.0000",
          currency: "NGN",
          status: "DISPUTED",
          released_at: null,
        },
      ],
      decisionResult: decisionView({
        dispute: adminView({
          outcome: "REFUND_TO_CLIENT",
          releaseAmount: "0.0000",
          refundAmount: "5000.0000",
          resolvedAt: AT_LATER,
          updatedAt: AT_LATER,
        }),
      }),
    })
    const result = await h.service.decideOutcome(decideInput())
    expect(result.dispute.outcome).toBe("REFUND_TO_CLIENT")
    expect(h.feesCalls).toHaveLength(0)
    const refund = h.ledgerCalls.find((call) => call.method === "postEntry")
    expect(refund?.input).toMatchObject({
      kind: "escrow_refund",
      reference: `SVC-REF-${MILESTONE_ID}`,
      idempotencyKey: `services-refund:${MILESTONE_ID}`,
      postings: [
        {
          accountId: `wallet-${CLIENT_ACCOUNT_ID}`,
          direction: "debit",
          amount: "5000.0000",
          currency: "NGN",
          activityId: "services.hire",
        },
        {
          accountId: ESCROW_LEDGER_ACCOUNT_ID,
          direction: "credit",
          amount: "5000.0000",
          currency: "NGN",
          activityId: "services.hire",
        },
      ],
    })
    expect(h.escrowCalls.find((call) => call.method === "applyTransition")?.input).toMatchObject({
      toState: "refunded",
      reason: "dispute_REFUND_TO_CLIENT",
    })
    expect(h.milestones[0]?.status).toBe("REFUNDED")
    expect(h.engagement.status).toBe("CANCELLED")
    expect(h.outbox.map((row) => row[1])).toEqual(["escrow.refunded", "dispute.updated"])
  })

  it("executes an approved partial split with both release and refund postings", async () => {
    const h = harness({
      permissions: ["admin.approval.decide", "admin.case.approve"],
      milestones: [
        {
          id: MILESTONE_ID,
          engagement_id: ENGAGEMENT_ID,
          sequence: 1,
          title: "Full repair",
          amount: "5000.0000",
          currency: "NGN",
          status: "DISPUTED",
          released_at: null,
        },
      ],
      decisionResult: decisionView({
        dispute: adminView({
          outcome: "PARTIAL_RELEASE_REFUND",
          releaseAmount: "2000.0000",
          refundAmount: "3000.0000",
          resolvedAt: AT_LATER,
          updatedAt: AT_LATER,
        }),
      }),
    })
    const result = await h.service.decideOutcome(decideInput())
    expect(result.dispute).toMatchObject({
      outcome: "PARTIAL_RELEASE_REFUND",
      releaseAmount: "2000.0000",
      refundAmount: "3000.0000",
    })
    const entries = h.ledgerCalls.filter((call) => call.method === "postEntry")
    expect(entries).toHaveLength(2)
    expect(entries[0]?.input).toMatchObject({
      kind: "escrow_release",
      postings: [
        expect.objectContaining({ accountId: `wallet-${PRO_ACCOUNT_ID}`, amount: "1900.0000" }),
        expect.objectContaining({ accountId: "fee-revenue-NGN", amount: "100.0000" }),
        expect.objectContaining({ accountId: ESCROW_LEDGER_ACCOUNT_ID, amount: "2000.0000" }),
      ],
    })
    expect(entries[1]?.input).toMatchObject({
      kind: "escrow_refund",
      postings: [
        expect.objectContaining({ accountId: `wallet-${CLIENT_ACCOUNT_ID}`, amount: "3000.0000" }),
        expect.objectContaining({ accountId: ESCROW_LEDGER_ACCOUNT_ID, amount: "3000.0000" }),
      ],
    })
    expect(h.escrowCalls.find((call) => call.method === "applyTransition")?.input).toMatchObject({
      toState: "released",
    })
    expect(h.milestones[0]?.status).toBe("PARTIALLY_RELEASED")
    expect(h.engagement.status).toBe("COMPLETED")
    expect(h.outbox.map((row) => row[1])).toEqual([
      "escrow.released",
      "escrow.refunded",
      "dispute.updated",
    ])
    expect(JSON.parse(String(h.outbox[0]?.[4]))).toMatchObject({
      feeConfigurationId: FEE_CONFIG_ID,
      rateBps: 500,
      feePinnedAt: AT,
    })
  })

  it("rejects an outcome without moving money and records the rejection audit and outbox", async () => {
    const h = harness({
      permissions: ["admin.approval.decide", "admin.case.approve"],
      decisionResult: decisionView({
        approved: false,
        decision: "reject",
        request: { id: REQUEST_ID, reference: "APR-ABC123456", status: "rejected" },
        dispute: adminView(),
      }),
    })
    const result = await h.service.decideOutcome(decideInput({ decision: "reject" }))
    expect(result).toMatchObject({
      requestStatus: "rejected",
      decision: "reject",
      dispute: { outcome: null },
    })
    expect(h.ledgerCalls).toHaveLength(0)
    expect(h.feesCalls).toHaveLength(0)
    expect(h.audits.map((row) => row[4])).toEqual(["services.dispute_outcome_rejected"])
    expect(h.outbox.map((row) => row[1])).toEqual(["dispute.updated"])
  })

  it("denies an outcome decision without the dual-control permissions or with mismatched dispute/request", async () => {
    const denied = harness({ permissions: ["admin.approval.decide"] })
    await expect(denied.service.decideOutcome(decideInput())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })

    const mismatch = harness({
      permissions: ["admin.approval.decide", "admin.case.approve"],
      decisionResult: decisionView({
        dispute: adminView({ id: "01900000-0000-7000-8000-000000000099" }),
      }),
    })
    await expect(mismatch.service.decideOutcome(decideInput())).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    })
  })
})
