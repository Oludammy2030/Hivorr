import { z } from "zod"

import { activityIdSchema } from "./activities.js"
import { kycTierSchema, evidenceScanStateSchema } from "./verification.js"

/**
 * Ledger, wallet, escrow and payout vocabulary.
 *
 * The ledger is the source of truth for Hivorr's internal obligations. It is
 * append-only and double-entry; a wallet balance is derived, never stored
 * (`ARCHITECTURE.md` §9.10, database rules §12.9). Money is a decimal string
 * with at most four fractional digits, never a JavaScript float.
 */
export const LEDGER_ACCOUNT_KINDS = [
  "user_wallet",
  "escrow",
  "platform_clearing",
  "fee_revenue",
  "payout_payable",
  "commission_payable",
  "adjustment",
] as const

export type LedgerAccountKind = (typeof LEDGER_ACCOUNT_KINDS)[number]

export const POSTING_DIRECTIONS = ["debit", "credit"] as const

export type PostingDirection = (typeof POSTING_DIRECTIONS)[number]

/**
 * Entry kinds the ledger accepts. The list is shared with the `finance`
 * database check constraint so a new kind is introduced in one place, not two.
 */
export const JOURNAL_ENTRY_KINDS = [
  "deposit",
  "withdrawal",
  "escrow_hold",
  "escrow_release",
  "escrow_refund",
  "payout",
  "payout_reversal",
  "adjustment",
  "reversal",
] as const

export type JournalEntryKind = (typeof JOURNAL_ENTRY_KINDS)[number]

/**
 * Escrow states as stored by `finance.escrow_accounts`. Transitions are
 * `EP-02-033`; this list only prevents a second vocabulary.
 */
export const ESCROW_STATES = ["held", "released", "refunded", "disputed", "cancelled"] as const

export type EscrowState = (typeof ESCROW_STATES)[number]

/**
 * The defined escrow lifecycle. BD-D03 (decided 2026-12-20) approves
 * `held -> released` (EP-03-030) and the dispute/refund/cancellation
 * transitions `held -> refunded`, `held -> cancelled`, `disputed -> released`
 * and `disputed -> refunded` (EP-03-032). The database enforces the same list;
 * the finance service refuses any transition the shared table does not enable.
 */
export interface EscrowTransitionRule {
  readonly from: EscrowState
  readonly to: EscrowState
  readonly enabled: boolean
  readonly policy?: "BD-D03"
}

export const ESCROW_TRANSITIONS: readonly EscrowTransitionRule[] = [
  { from: "held", to: "disputed", enabled: true },
  { from: "held", to: "released", enabled: true, policy: "BD-D03" },
  { from: "held", to: "refunded", enabled: true, policy: "BD-D03" },
  { from: "held", to: "cancelled", enabled: true, policy: "BD-D03" },
  { from: "disputed", to: "released", enabled: true, policy: "BD-D03" },
  { from: "disputed", to: "refunded", enabled: true, policy: "BD-D03" },
] as const

export type EscrowTransitionStatus = "enabled" | "disabled" | "invalid"

export interface EscrowTransitionEvaluation {
  readonly status: EscrowTransitionStatus
  readonly rule: EscrowTransitionRule | null
}

/** Evaluates one transition against the defined lifecycle. */
export function evaluateEscrowTransition(from: string, to: string): EscrowTransitionEvaluation {
  const rule =
    ESCROW_TRANSITIONS.find((candidate) => candidate.from === from && candidate.to === to) ?? null
  if (!rule) return { status: "invalid", rule: null }
  return { status: rule.enabled ? "enabled" : "disabled", rule }
}

export const PAYOUT_ACCOUNT_STATES = ["pending", "verified", "rejected", "disabled"] as const

export type PayoutAccountState = (typeof PAYOUT_ACCOUNT_STATES)[number]

export const PAYOUT_STATES = [
  "REQUESTED",
  "APPROVED",
  "RESERVED",
  "PROCESSING",
  "PAID",
  "FAILED",
  "CANCELLED",
  "EXPIRED",
] as const

export type PayoutState = (typeof PAYOUT_STATES)[number]

export const DEPOSIT_MATCH_STATES = ["MATCHED", "MISMATCH", "PENDING_REVIEW"] as const

export type DepositMatchState = (typeof DEPOSIT_MATCH_STATES)[number]

export const ledgerAccountKindSchema = z.enum(LEDGER_ACCOUNT_KINDS)
export const postingDirectionSchema = z.enum(POSTING_DIRECTIONS)
export const journalEntryKindSchema = z.enum(JOURNAL_ENTRY_KINDS)
export const escrowStateSchema = z.enum(ESCROW_STATES)
export const payoutAccountStateSchema = z.enum(PAYOUT_ACCOUNT_STATES)
export const payoutStateSchema = z.enum(PAYOUT_STATES)
export const depositMatchStateSchema = z.enum(DEPOSIT_MATCH_STATES)

/**
 * ISO-4217-shaped currency code. The currency model is open; the ledger carries
 * the dimension, but this package does not decide which currencies are enabled.
 */
export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/)

export type CurrencyCode = z.infer<typeof currencyCodeSchema>

/** D-04-08: EP-04 launches in NGN only; no conversion or FX field exists. */
export const NGN_CURRENCY = "NGN" as const

export const ngnCurrencySchema = z.literal(NGN_CURRENCY)

export type NgnCurrency = z.infer<typeof ngnCurrencySchema>

/**
 * Non-negative decimal measure strings used by the D-04-05 delivery fee
 * formula. They avoid floating-point drift; the exact unit conversion `ceil`
 * rules live in the EP-04-003 pure engine.
 */
export const distanceKmSchema = z.string().regex(/^(0|[1-9]\d{0,4})(\.\d{1,3})?$/)

export type DistanceKm = z.infer<typeof distanceKmSchema>

export const weightKgSchema = z.string().regex(/^(0|[1-9]\d{0,4})(\.\d{1,3})?$/)

export type WeightKg = z.infer<typeof weightKgSchema>

/**
 * `numeric(20,4)`-shaped amount. A string avoids floating-point drift in the
 * contract; the server converts to the database numeric.
 */
export const moneyAmountSchema = z.string().regex(/^(0|[1-9]\d{0,19})(\.\d{1,4})?$/)

export type MoneyAmount = z.infer<typeof moneyAmountSchema>

/**
 * Money is held in integer minor units (1/10,000) so sums never depend on
 * floating point. `numeric(20,4)` has room for 16 integer digits, so the
 * largest representable amount is `9999999999999999.9999`.
 */
export const MONEY_SCALE = 4

export const MONEY_MINOR_FACTOR = 10n ** BigInt(MONEY_SCALE)

export const MONEY_MINOR_LIMIT = 10n ** 20n

/**
 * Parses a contract amount into minor units. Returns `null` for a value the
 * database would reject: more than 16 integer digits, more than four
 * fractional digits, a zero amount, or a non-canonical form.
 */
export function moneyToMinorUnits(amount: string): bigint | null {
  if (!moneyAmountSchema.safeParse(amount).success) return null
  const [whole = "0", fraction = ""] = amount.split(".")
  if (whole.length > 16) return null
  const minor = BigInt(whole) * MONEY_MINOR_FACTOR + BigInt(fraction.padEnd(MONEY_SCALE, "0"))
  if (minor <= 0n || minor >= MONEY_MINOR_LIMIT) return null
  return minor
}

/** Renders minor units in the canonical `numeric(20,4)` form. */
export function minorUnitsToMoney(minor: bigint): MoneyAmount {
  const sign = minor < 0n ? "-" : ""
  const absolute = minor < 0n ? -minor : minor
  const whole = absolute / MONEY_MINOR_FACTOR
  const fraction = (absolute % MONEY_MINOR_FACTOR).toString().padStart(MONEY_SCALE, "0")
  return `${sign}${whole}.${fraction}`
}

export const ledgerAccountSchema = z.strictObject({
  id: z.string().uuid(),
  kind: ledgerAccountKindSchema,
  currency: currencyCodeSchema,
  ownerType: z.enum(["account", "activity", "platform"]),
  ownerId: z.string().uuid().nullable(),
  createdAt: z.string().datetime(),
})

export type LedgerAccount = z.infer<typeof ledgerAccountSchema>

export const postingSchema = z.strictObject({
  accountId: z.string().uuid(),
  direction: postingDirectionSchema,
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
})

export type Posting = z.infer<typeof postingSchema>

export const journalEntrySchema = z
  .strictObject({
    id: z.string().uuid(),
    kind: journalEntryKindSchema,
    reference: z.string().min(3).max(64),
    currency: currencyCodeSchema,
    idempotencyKey: z.string().min(1).max(200),
    postings: z.array(postingSchema).min(2).max(100),
    createdAt: z.string().datetime(),
  })
  .superRefine((entry, ctx) => {
    let debits = 0n
    let credits = 0n
    entry.postings.forEach((posting, index) => {
      if (posting.currency !== entry.currency) {
        ctx.addIssue({
          code: "custom",
          message: "posting currency must match the entry currency",
          path: ["postings", index, "currency"],
        })
        return
      }
      const minor = moneyToMinorUnits(posting.amount)
      if (minor === null) {
        ctx.addIssue({
          code: "custom",
          message: "posting amount must be a positive numeric(20,4) value",
          path: ["postings", index, "amount"],
        })
        return
      }
      if (posting.direction === "debit") debits += minor
      else credits += minor
    })
    if (debits !== credits) {
      ctx.addIssue({
        code: "custom",
        message: "a journal entry must balance to zero per currency",
        path: ["postings"],
      })
    }
  })

export type JournalEntry = z.infer<typeof journalEntrySchema>

export const walletBalanceViewSchema = z.strictObject({
  currency: currencyCodeSchema,
  total: moneyAmountSchema,
  available: moneyAmountSchema,
  pending: moneyAmountSchema,
  withdrawable: moneyAmountSchema,
})

export type WalletBalanceView = z.infer<typeof walletBalanceViewSchema>

/**
 * A statement amount carries a sign because a wallet credit and a wallet debit
 * are shown as opposite movements of the same figure.
 */
export const signedMoneyAmountSchema = z.string().regex(/^-?(0|[1-9]\d{0,19})(\.\d{1,4})?$/)

export type SignedMoneyAmount = z.infer<typeof signedMoneyAmountSchema>

/**
 * One ledger posting as it appears on the owner's wallet statement. The amount
 * is always positive; `signedAmount` is the display figure, positive for a
 * wallet credit and negative for a wallet debit.
 */
export const walletStatementEntrySchema = z.strictObject({
  postingId: z.string().uuid(),
  entryId: z.string().uuid(),
  reference: z.string(),
  entryKind: journalEntryKindSchema,
  currency: currencyCodeSchema,
  direction: postingDirectionSchema,
  amount: moneyAmountSchema,
  signedAmount: signedMoneyAmountSchema,
  activityId: activityIdSchema.nullable(),
  occurredAt: z.string().datetime(),
})

export type WalletStatementEntry = z.infer<typeof walletStatementEntrySchema>

/**
 * Procedural dispute statuses. There is deliberately no resolved, refunded,
 * rejected or closed state: those are BD-D03 outcomes and are not implemented.
 */
export const DISPUTE_STATUSES = ["OPENED", "UNDER_REVIEW", "AWAITING_EVIDENCE"] as const

export type DisputeStatus = (typeof DISPUTE_STATUSES)[number]

export const disputeStatusSchema = z.enum(DISPUTE_STATUSES)

export const disputeSchema = z.strictObject({
  id: z.string().uuid(),
  reference: z.string(),
  caseId: z.string().uuid(),
  caseReference: z.string(),
  caseStatus: z.string(),
  escrowId: z.string().uuid().nullable(),
  activityId: activityIdSchema,
  activityRef: z.string().uuid(),
  openedByAccountId: z.string().uuid(),
  respondentAccountId: z.string().uuid().nullable(),
  currency: currencyCodeSchema,
  claimedAmount: moneyAmountSchema,
  status: disputeStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type Dispute = z.infer<typeof disputeSchema>

// --- EP-04 commerce and errand disputes ------------------------------------

export const COMMERCE_DISPUTE_ACTIVITIES = ["market.buy", "errands.request"] as const

export type CommerceDisputeActivity = (typeof COMMERCE_DISPUTE_ACTIVITIES)[number]

export const commerceDisputeActivitySchema = z.enum(COMMERCE_DISPUTE_ACTIVITIES)

/** D-04-06 commerce/errand outcomes. Amounts remain server-validated and dual-controlled. */
export const COMMERCE_DISPUTE_OUTCOMES = ["FULL_RELEASE", "FULL_REFUND", "PARTIAL_REFUND"] as const

export type CommerceDisputeOutcome = (typeof COMMERCE_DISPUTE_OUTCOMES)[number]

export const commerceDisputeOutcomeSchema = z.enum(COMMERCE_DISPUTE_OUTCOMES)

export const commerceDisputeSchema = z.strictObject({
  id: z.string().uuid(),
  reference: z.string().min(1).max(64),
  caseId: z.string().uuid(),
  caseReference: z.string().min(1).max(64),
  caseStatus: z.string().min(1).max(40),
  activityId: commerceDisputeActivitySchema,
  activityRef: z.string().uuid(),
  escrowId: z.string().uuid().nullable(),
  deliveryId: z.string().uuid().nullable(),
  openedByAccountId: z.string().uuid(),
  respondentAccountId: z.string().uuid().nullable(),
  currency: currencyCodeSchema,
  disputedAmount: moneyAmountSchema,
  status: disputeStatusSchema,
  outcome: commerceDisputeOutcomeSchema.nullable(),
  releaseAmount: moneyAmountSchema.nullable(),
  refundAmount: moneyAmountSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  resolvedAt: z.string().datetime().nullable(),
})

export type CommerceDispute = z.infer<typeof commerceDisputeSchema>

export const openCommerceDisputeRequest = z.strictObject({
  reason: z.string().min(5).max(2000),
})

export type OpenCommerceDisputeRequest = z.infer<typeof openCommerceDisputeRequest>

export const COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES = 25 * 1024 * 1024

export const commerceDisputeEvidenceUploadRequest = z.strictObject({
  contentType: z.string().min(3).max(120),
  sizeBytes: z.number().int().min(1).max(COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
})

export type CommerceDisputeEvidenceUploadRequest = z.infer<
  typeof commerceDisputeEvidenceUploadRequest
>

export const commerceDisputeEvidenceMetadataSchema = z.strictObject({
  evidenceId: z.string().uuid(),
  contentType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive().max(COMMERCE_DISPUTE_EVIDENCE_MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  scanState: evidenceScanStateSchema,
  uploadedAt: z.string().datetime(),
})

export type CommerceDisputeEvidenceMetadata = z.infer<typeof commerceDisputeEvidenceMetadataSchema>

export const commerceDisputeEvidenceUploadSchema = z.strictObject({
  evidenceId: z.string().uuid(),
  uploadUrl: z.string().min(1),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string().datetime(),
  scanState: z.literal("PENDING"),
})

export type CommerceDisputeEvidenceUpload = z.infer<typeof commerceDisputeEvidenceUploadSchema>

export const commerceDisputeEvidenceReadSchema = z.strictObject({
  url: z.string().min(1),
  expiresAt: z.string().datetime(),
})

export type CommerceDisputeEvidenceRead = z.infer<typeof commerceDisputeEvidenceReadSchema>

export const changeCommerceDisputeStatusRequest = z.strictObject({
  status: disputeStatusSchema,
  reason: z.string().min(5).max(1000),
})

export type ChangeCommerceDisputeStatusRequest = z.infer<typeof changeCommerceDisputeStatusRequest>

/**
 * Control-side dual-control outcome request. Full release and full refund
 * reject an allocation; a partial refund requires all four conserved legs.
 */
export const requestCommerceDisputeOutcomeRequest = z
  .strictObject({
    outcome: commerceDisputeOutcomeSchema,
    buyerRefund: moneyAmountSchema.optional(),
    sellerPayout: moneyAmountSchema.optional(),
    riderPayout: moneyAmountSchema.optional(),
    platformFee: moneyAmountSchema.optional(),
    reason: z.string().min(5).max(1000),
  })
  .superRefine((value, ctx) => {
    const legs = [value.buyerRefund, value.sellerPayout, value.riderPayout, value.platformFee]
    const provided = legs.filter((leg) => leg !== undefined).length
    if (value.outcome === "PARTIAL_REFUND" && provided !== 4) {
      ctx.addIssue({
        code: "custom",
        message:
          "A partial refund requires buyerRefund, sellerPayout, riderPayout and platformFee.",
      })
    }
    if (value.outcome !== "PARTIAL_REFUND" && provided !== 0) {
      ctx.addIssue({
        code: "custom",
        message: "Full release and full refund amounts are derived on the server.",
      })
    }
  })

export type RequestCommerceDisputeOutcomeRequest = z.infer<
  typeof requestCommerceDisputeOutcomeRequest
>

export const decideCommerceDisputeOutcomeRequest = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().min(5).max(1000),
})

export type DecideCommerceDisputeOutcomeRequest = z.infer<
  typeof decideCommerceDisputeOutcomeRequest
>

export const commerceDisputeOutcomeRequestViewSchema = z.strictObject({
  id: z.string().uuid(),
  reference: z.string().min(1).max(64),
  actionType: z.string().min(1).max(80),
  targetType: z.string().min(1).max(80),
  targetId: z.string().min(1).max(64),
  status: z.string().min(1).max(40),
  reason: z.string().min(1).max(1000),
  requesterUserId: z.string().uuid(),
  requesterName: z.string().nullable(),
  requesterEmail: z.string().nullable(),
  createdAt: z.string().datetime(),
  decidedAt: z.string().datetime().nullable(),
})

export type CommerceDisputeOutcomeRequestView = z.infer<
  typeof commerceDisputeOutcomeRequestViewSchema
>

export const commerceDisputeOutcomeDecisionViewSchema = z.strictObject({
  requestId: z.string().uuid(),
  requestReference: z.string().min(1).max(64),
  requestStatus: z.enum(["approved", "rejected"]),
  decision: z.enum(["approve", "reject"]),
  dispute: commerceDisputeSchema,
})

export type CommerceDisputeOutcomeDecisionView = z.infer<
  typeof commerceDisputeOutcomeDecisionViewSchema
>

export const listCommerceDisputesQuerySchema = z.strictObject({
  activityId: commerceDisputeActivitySchema.optional(),
  activityRef: z.string().uuid().optional(),
  status: disputeStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type ListCommerceDisputesQuery = z.infer<typeof listCommerceDisputesQuerySchema>

export const payoutAccountSchema = z.strictObject({
  id: z.string().uuid(),
  bankCode: z.string().min(1).max(20),
  accountNumberMasked: z.string().min(4).max(20),
  accountName: z.string().min(1).max(160),
  state: payoutAccountStateSchema,
  boundAt: z.string().datetime().nullable(),
})

export type PayoutAccount = z.infer<typeof payoutAccountSchema>

export const payoutRequestSchema = z.strictObject({
  payoutAccountId: z.string().uuid(),
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
  idempotencyKey: z.string().min(1).max(120),
})

export type PayoutRequest = z.infer<typeof payoutRequestSchema>

export const providerReferenceSchema = z.strictObject({
  provider: z.string().min(1).max(40),
  reference: z.string().min(1).max(120),
  status: z.string().min(1).max(40),
  createdAt: z.string().datetime(),
})

export type ProviderReference = z.infer<typeof providerReferenceSchema>

export const depositRecordSchema = z.strictObject({
  providerReference: providerReferenceSchema,
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
  payerName: z.string().min(1).max(160),
  matchState: depositMatchStateSchema,
  receivedAt: z.string().datetime(),
})

export type DepositRecord = z.infer<typeof depositRecordSchema>

export const escrowReservationSchema = z.strictObject({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  reference: z.string().min(1).max(120),
  amount: moneyAmountSchema,
  currency: currencyCodeSchema,
  state: escrowStateSchema,
  createdAt: z.string().datetime(),
})

export type EscrowReservation = z.infer<typeof escrowReservationSchema>

/**
 * EP-04 effective-dated fee configuration and split breakdown (D-04-05).
 *
 * These are server-owned view/config shapes: no request contract accepts a
 * rate, fee parameter or split amount from a client. Exact production values
 * and effective dates are operator-seeded (G0-02); no value is defaulted here.
 */
export const sellerCommissionConfigurationSchema = z.strictObject({
  id: z.string().uuid(),
  sellerCommissionBps: z.number().int().min(0).max(10000),
  currency: ngnCurrencySchema,
  effectiveFrom: z.string().datetime(),
  effectiveTo: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
})

export type SellerCommissionConfiguration = z.infer<typeof sellerCommissionConfigurationSchema>

export const deliveryFeeConfigurationSchema = z.strictObject({
  id: z.string().uuid(),
  currency: ngnCurrencySchema,
  baseFee: moneyAmountSchema,
  includedKm: distanceKmSchema,
  perKmFee: moneyAmountSchema,
  includedKg: weightKgSchema,
  perKgFee: moneyAmountSchema,
  riderShareBps: z.number().int().min(0).max(10000),
  effectiveFrom: z.string().datetime(),
  effectiveTo: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
})

export type DeliveryFeeConfiguration = z.infer<typeof deliveryFeeConfigurationSchema>

/**
 * EP-04-031 operator configuration records add the append-only audit metadata
 * stored with each effective-dated row. The pure pricing engine still accepts
 * the compact `DeliveryFeeConfiguration` / `SellerCommissionConfiguration`
 * shapes; these wider shapes are only for privileged control reads.
 */
export const deliveryFeeConfigurationRecordSchema = deliveryFeeConfigurationSchema.extend({
  reason: z.string().max(500).nullable(),
  createdBy: z.string().uuid().nullable(),
})

export type DeliveryFeeConfigurationRecord = z.infer<typeof deliveryFeeConfigurationRecordSchema>

export const sellerCommissionConfigurationRecordSchema = sellerCommissionConfigurationSchema.extend(
  {
    reason: z.string().max(500).nullable(),
    createdBy: z.string().uuid().nullable(),
  },
)

export type SellerCommissionConfigurationRecord = z.infer<
  typeof sellerCommissionConfigurationRecordSchema
>

export const feeConfigurationRegistrySchema = z.strictObject({
  deliveryFeeConfigurations: z.array(deliveryFeeConfigurationRecordSchema),
  sellerCommissionConfigurations: z.array(sellerCommissionConfigurationRecordSchema),
})

export type FeeConfigurationRegistry = z.infer<typeof feeConfigurationRegistrySchema>

/**
 * Privileged control requests for an effective-dated fee/commission row. They
 * carry parameters, effective dates and a reason only: currency is always NGN,
 * the actor/createdBy comes from the control session, and fee/split/amount
 * outputs are server-derived and rejected as unknown fields.
 */
export const createDeliveryFeeConfigurationRequest = z.strictObject({
  baseFee: moneyAmountSchema,
  includedKm: distanceKmSchema,
  perKmFee: moneyAmountSchema,
  includedKg: weightKgSchema,
  perKgFee: moneyAmountSchema,
  riderShareBps: z.number().int().min(0).max(10000),
  effectiveFrom: z.string().datetime(),
  effectiveTo: z.string().datetime().nullable().optional(),
  reason: z.string().trim().min(5).max(500),
})

export type CreateDeliveryFeeConfigurationRequest = z.infer<
  typeof createDeliveryFeeConfigurationRequest
>

export const createSellerCommissionConfigurationRequest = z.strictObject({
  sellerCommissionBps: z.number().int().min(0).max(10000),
  effectiveFrom: z.string().datetime(),
  effectiveTo: z.string().datetime().nullable().optional(),
  reason: z.string().trim().min(5).max(500),
})

export type CreateSellerCommissionConfigurationRequest = z.infer<
  typeof createSellerCommissionConfigurationRequest
>

/** Server-computed multi-payee split breakdown; never a client request. */
export const splitBreakdownSchema = z.strictObject({
  itemSubtotal: moneyAmountSchema,
  sellerCommissionBps: z.number().int().min(0).max(10000),
  sellerCommission: moneyAmountSchema,
  sellerPayout: moneyAmountSchema,
  deliveryFee: moneyAmountSchema,
  riderShareBps: z.number().int().min(0).max(10000),
  riderPayout: moneyAmountSchema,
  platformDeliveryMargin: moneyAmountSchema,
  platformFee: moneyAmountSchema,
  buyerPayment: moneyAmountSchema,
  currency: ngnCurrencySchema,
})

export type SplitBreakdown = z.infer<typeof splitBreakdownSchema>

/**
 * EP-04 multi-party escrow split settlement vocabulary (EP-04-030).
 *
 * One buyer payment is funded once, held in the existing finance escrow
 * account and released once by buyer/requester confirmation or an eligible
 * 48-hour auto-release. No client supplies an allocation, rate or release
 * authority; amounts are server-derived from effective-dated configuration.
 */
export const SPLIT_SETTLEMENT_ACTIVITIES = ["market.buy", "errands.request"] as const

export type SplitSettlementActivity = (typeof SPLIT_SETTLEMENT_ACTIVITIES)[number]

export const SPLIT_SETTLEMENT_STATUSES = [
  "funded",
  "released",
  "refunded",
  "partially_refunded",
] as const

export type SplitSettlementStatus = (typeof SPLIT_SETTLEMENT_STATUSES)[number]

export const SPLIT_RELEASE_TRIGGERS = [
  "CONFIRMED",
  "AUTO_RELEASE_DUE",
  "DUAL_CONTROL_OUTCOME",
] as const

export type SplitReleaseTrigger = (typeof SPLIT_RELEASE_TRIGGERS)[number]

export const SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES = [
  "escrow.split_funded",
  "escrow.split_released",
  "escrow.split_funding_denied",
  "escrow.split_release_denied",
  "escrow.split_refund_requested",
  "escrow.split_refund_rejected",
  "escrow.split_refunded",
  "escrow.split_reversed",
] as const

export type SplitSettlementOutboxEventType = (typeof SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES)[number]

export const splitSettlementActivitySchema = z.enum(SPLIT_SETTLEMENT_ACTIVITIES)
export const splitSettlementStatusSchema = z.enum(SPLIT_SETTLEMENT_STATUSES)
export const splitReleaseTriggerSchema = z.enum(SPLIT_RELEASE_TRIGGERS)
export const splitSettlementOutboxEventTypeSchema = z.enum(SPLIT_SETTLEMENT_OUTBOX_EVENT_TYPES)

/**
 * Ledger-derived settlement statement. Amounts are derived from the linked
 * funding/release journal postings; allocation fields stay explicit so the
 * D-04-05 breakdown and its sum invariant can be verified without client
 * calculation.
 */
export const splitSettlementSchema = z.strictObject({
  id: z.string().uuid(),
  activityId: splitSettlementActivitySchema,
  activityRef: z.string().uuid(),
  escrowId: z.string().uuid(),
  escrowState: escrowStateSchema,
  status: splitSettlementStatusSchema,
  currency: ngnCurrencySchema,
  itemSubtotal: moneyAmountSchema,
  deliveryFee: moneyAmountSchema,
  buyerPayment: moneyAmountSchema,
  escrowIn: moneyAmountSchema,
  held: moneyAmountSchema,
  released: moneyAmountSchema,
  refunded: moneyAmountSchema,
  sellerCommissionBps: z.number().int().min(0).max(10000).nullable(),
  sellerCommission: moneyAmountSchema,
  sellerPayout: moneyAmountSchema,
  riderShareBps: z.number().int().min(0).max(10000).nullable(),
  riderPayout: moneyAmountSchema,
  platformDeliveryMargin: moneyAmountSchema,
  platformFee: moneyAmountSchema,
  releaseTrigger: splitReleaseTriggerSchema.nullable(),
  fundedAt: z.string().datetime(),
  releasedAt: z.string().datetime().nullable(),
  fundingEntryId: z.string().uuid(),
  releaseEntryId: z.string().uuid().nullable(),
})

export type SplitSettlement = z.infer<typeof splitSettlementSchema>

/**
 * EP-04 refund and reversal execution (EP-04-033).
 *
 * Pre-dispatch cancellation refunds a held settlement once without approval
 * (D-04-06/D-04-10). Every other refund/reversal outcome — including any
 * partial refund, a full refund outside the cancellation path, or a reversal
 * of an already released split — is requested by one control operator and
 * executed only after a second operator approves it on the existing approval
 * spine. All amounts are server-derived or server-validated NGN values.
 */
export const SPLIT_REFUND_SOURCES = ["PRE_DISPATCH_CANCELLATION", "DUAL_CONTROL"] as const

export type SplitRefundSource = (typeof SPLIT_REFUND_SOURCES)[number]

export const SPLIT_REFUND_OUTCOMES = ["FULL_REFUND", "PARTIAL_REFUND", "FULL_REVERSAL"] as const

export type SplitRefundOutcome = (typeof SPLIT_REFUND_OUTCOMES)[number]

export const SPLIT_REFUND_SPLIT_STATES = ["held", "released"] as const

export type SplitRefundSplitState = (typeof SPLIT_REFUND_SPLIT_STATES)[number]

export const splitRefundSourceSchema = z.enum(SPLIT_REFUND_SOURCES)
export const splitRefundOutcomeSchema = z.enum(SPLIT_REFUND_OUTCOMES)
export const splitRefundSplitStateSchema = z.enum(SPLIT_REFUND_SPLIT_STATES)

export const splitRefundViewSchema = z.strictObject({
  id: z.string().uuid(),
  settlementId: z.string().uuid(),
  activityId: splitSettlementActivitySchema,
  activityRef: z.string().uuid(),
  currency: ngnCurrencySchema,
  source: splitRefundSourceSchema,
  splitState: splitRefundSplitStateSchema,
  outcome: splitRefundOutcomeSchema,
  buyerRefund: moneyAmountSchema,
  sellerPayout: moneyAmountSchema,
  riderPayout: moneyAmountSchema,
  platformFee: moneyAmountSchema,
  sellerReversal: moneyAmountSchema,
  riderReversal: moneyAmountSchema,
  platformReversal: moneyAmountSchema,
  refundEntryId: z.string().uuid(),
  releaseEntryId: z.string().uuid().nullable(),
  reversalEntryId: z.string().uuid().nullable(),
  approvalRequestId: z.string().uuid().nullable(),
  reason: z.string().min(5).max(1000),
  createdAt: z.string().datetime(),
})

export type SplitRefundView = z.infer<typeof splitRefundViewSchema>

export const requestSplitRefundRequest = z
  .strictObject({
    outcome: splitRefundOutcomeSchema,
    buyerRefund: moneyAmountSchema.optional(),
    sellerPayout: moneyAmountSchema.optional(),
    riderPayout: moneyAmountSchema.optional(),
    platformFee: moneyAmountSchema.optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .superRefine((value, context) => {
    const amounts = [value.buyerRefund, value.sellerPayout, value.riderPayout, value.platformFee]
    if (value.outcome === "PARTIAL_REFUND") {
      if (amounts.some((amount) => amount === undefined)) {
        context.addIssue({
          code: "custom",
          path: ["buyerRefund"],
          message:
            "A partial refund requires buyerRefund, sellerPayout, riderPayout and platformFee.",
        })
      }
      return
    }
    if (amounts.some((amount) => amount !== undefined)) {
      context.addIssue({
        code: "custom",
        path: ["buyerRefund"],
        message: "Full refunds and reversals derive their amounts on the server.",
      })
    }
  })

export type RequestSplitRefundRequest = z.infer<typeof requestSplitRefundRequest>

export const decideSplitRefundRequest = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().min(5).max(1000),
})

export type DecideSplitRefundRequest = z.infer<typeof decideSplitRefundRequest>

export const splitRefundRequestViewSchema = z.strictObject({
  id: z.string().uuid(),
  reference: z.string().min(1),
  status: z.enum(["pending", "approved", "rejected", "cancelled", "expired"]),
  settlementId: z.string().uuid(),
  activityId: splitSettlementActivitySchema,
  activityRef: z.string().uuid(),
  currency: ngnCurrencySchema,
  splitState: splitRefundSplitStateSchema,
  outcome: splitRefundOutcomeSchema,
  buyerRefund: moneyAmountSchema,
  sellerPayout: moneyAmountSchema,
  riderPayout: moneyAmountSchema,
  platformFee: moneyAmountSchema,
  sellerReversal: moneyAmountSchema,
  riderReversal: moneyAmountSchema,
  platformReversal: moneyAmountSchema,
  reason: z.string().min(5).max(1000),
  requesterUserId: z.string().uuid(),
  requesterName: z.string().nullable(),
  requesterEmail: z.string().nullable(),
  createdAt: z.string().datetime(),
  decidedAt: z.string().datetime().nullable(),
})

export type SplitRefundRequestView = z.infer<typeof splitRefundRequestViewSchema>

export const splitRefundDecisionViewSchema = z.strictObject({
  requestId: z.string().uuid(),
  requestReference: z.string().min(1),
  requestStatus: z.enum(["approved", "rejected"]),
  decision: z.enum(["approve", "reject"]),
  settlementId: z.string().uuid(),
  activityId: splitSettlementActivitySchema,
  activityRef: z.string().uuid(),
  currency: ngnCurrencySchema,
  settlementStatus: splitSettlementStatusSchema,
  outcome: splitRefundOutcomeSchema,
  refund: splitRefundViewSchema.nullable(),
})

export type SplitRefundDecisionView = z.infer<typeof splitRefundDecisionViewSchema>

/**
 * EP-04 seller/rider earnings read models and KYC-gated withdrawal projection
 * (EP-04-032; G4-003 partial-refund reporting).
 *
 * Entry amounts are ledger-derived: net is the payee's wallet debit posting on
 * the release entry and fee is the recorded commission/margin. For a normal
 * `released` settlement, gross is the immutable item subtotal/delivery fee and
 * bps is non-null. For a dual-control `partially_refunded` outcome, reporting
 * uses the realized net-of-refund basis: gross and fee are derived from the
 * recorded payout allocation (`sellerPayout + sellerCommission` for sellers,
 * `riderPayout + platformDeliveryMargin` for riders), seller commission is
 * zero, and `sellerCommissionBps` / `riderShareBps` are null because no rate
 * applied. No client supplies an earnings amount, balance or split field.
 * WITHDRAWAL is the existing EP-02 payout request/execution path; these shapes
 * only project eligibility and outcomes.
 */
export const EARNINGS_ROLES = ["seller", "rider"] as const

export type EarningsRole = (typeof EARNINGS_ROLES)[number]

export const earningsRoleSchema = z.enum(EARNINGS_ROLES)

export const EARNINGS_WITHDRAWAL_REASON_CODES = [
  "ACCOUNT_INACTIVE",
  "ACTIVITY_INACTIVE",
  "IDENTITY_NOT_APPROVED",
  "LANE_NOT_APPROVED",
  "KYC_REQUIRED",
  "PAYOUT_ACCOUNT_REQUIRED",
  "INSUFFICIENT_FUNDS",
  "LIMIT_NOT_CONFIGURED",
] as const

export type EarningsWithdrawalReasonCode = (typeof EARNINGS_WITHDRAWAL_REASON_CODES)[number]

export const earningsWithdrawalReasonCodeSchema = z.enum(EARNINGS_WITHDRAWAL_REASON_CODES)

export const earningsSummarySchema = z.strictObject({
  currency: ngnCurrencySchema,
  /**
   * Seller: item subtotal, or realized net-of-refund seller gross for a
   * partially refunded outcome. Rider: delivery/errand fee base, or realized
   * gross (`riderPayout + platformDeliveryMargin`) for a partially refunded
   * outcome. Gross minus fee always equals net.
   */
  gross: moneyAmountSchema,
  /** Seller: seller commission. Rider: platform delivery margin. */
  fee: moneyAmountSchema,
  /** Seller: seller payout. Rider: rider payout. Matches the release entry wallet debit. */
  net: moneyAmountSchema,
})

export type EarningsSummary = z.infer<typeof earningsSummarySchema>

export const sellerEarningsEntrySchema = z
  .strictObject({
    settlementId: z.string().uuid(),
    orderId: z.string().uuid(),
    ledgerEntryId: z.string().uuid(),
    currency: ngnCurrencySchema,
    /** Item subtotal for released splits; realized net-of-refund gross for partially refunded outcomes. */
    itemSubtotal: moneyAmountSchema,
    /** Non-null for released splits; null only for a dual-control partially refunded outcome. */
    sellerCommissionBps: z.number().int().min(0).max(10000).nullable(),
    sellerCommission: moneyAmountSchema,
    sellerPayout: moneyAmountSchema,
    releaseTrigger: splitReleaseTriggerSchema,
    releasedAt: z.string().datetime(),
  })
  .superRefine((entry, context) => {
    if (entry.sellerCommissionBps !== null) return
    if (entry.releaseTrigger !== "DUAL_CONTROL_OUTCOME") {
      context.addIssue({
        code: "custom",
        path: ["sellerCommissionBps"],
        message: "A null seller commission rate requires a dual-control partial-refund outcome.",
      })
    }
    if (!/^0(?:\.0{1,4})?$/.test(entry.sellerCommission)) {
      context.addIssue({
        code: "custom",
        path: ["sellerCommission"],
        message: "A null seller commission rate requires zero recorded seller commission.",
      })
    }
  })

export type SellerEarningsEntry = z.infer<typeof sellerEarningsEntrySchema>

export const sellerEarningsViewSchema = z.strictObject({
  summary: earningsSummarySchema,
  entries: z.array(sellerEarningsEntrySchema),
})

export type SellerEarningsView = z.infer<typeof sellerEarningsViewSchema>

export const riderEarningsEntrySchema = z
  .strictObject({
    settlementId: z.string().uuid(),
    activityId: z.enum(["market.buy", "errands.request"]),
    activityRef: z.string().uuid(),
    ledgerEntryId: z.string().uuid(),
    currency: ngnCurrencySchema,
    /** Delivery/errand fee for released splits; realized gross for partially refunded outcomes. */
    deliveryFee: moneyAmountSchema,
    /** Non-null for released splits; null only for a dual-control partially refunded outcome. */
    riderShareBps: z.number().int().min(0).max(10000).nullable(),
    riderPayout: moneyAmountSchema,
    platformDeliveryMargin: moneyAmountSchema,
    releaseTrigger: splitReleaseTriggerSchema,
    releasedAt: z.string().datetime(),
  })
  .superRefine((entry, context) => {
    if (entry.riderShareBps === null && entry.releaseTrigger !== "DUAL_CONTROL_OUTCOME") {
      context.addIssue({
        code: "custom",
        path: ["riderShareBps"],
        message: "A null rider share rate requires a dual-control partial-refund outcome.",
      })
    }
  })

export type RiderEarningsEntry = z.infer<typeof riderEarningsEntrySchema>

export const riderEarningsViewSchema = z.strictObject({
  summary: earningsSummarySchema,
  entries: z.array(riderEarningsEntrySchema),
})

export type RiderEarningsView = z.infer<typeof riderEarningsViewSchema>

export const earningsWithdrawalEligibilitySchema = z.strictObject({
  role: earningsRoleSchema,
  eligible: z.boolean(),
  tier: kycTierSchema,
  accountActive: z.boolean(),
  activityActive: z.boolean(),
  identityApproved: z.boolean(),
  laneApproved: z.boolean(),
  payoutDestinationVerified: z.boolean(),
  payoutAccountRequired: z.boolean(),
  financialHold: z.boolean(),
  withdrawableBalance: moneyAmountSchema,
  withdrawalLimitConfigured: z.boolean(),
  reasons: z.array(earningsWithdrawalReasonCodeSchema),
})

export type EarningsWithdrawalEligibility = z.infer<typeof earningsWithdrawalEligibilitySchema>

export function isLedgerAccountKind(value: string): value is LedgerAccountKind {
  return (LEDGER_ACCOUNT_KINDS as readonly string[]).includes(value)
}

export function isPostingDirection(value: string): value is PostingDirection {
  return (POSTING_DIRECTIONS as readonly string[]).includes(value)
}

export function isJournalEntryKind(value: string): value is JournalEntryKind {
  return (JOURNAL_ENTRY_KINDS as readonly string[]).includes(value)
}

export function isEscrowState(value: string): value is EscrowState {
  return (ESCROW_STATES as readonly string[]).includes(value)
}

export function isPayoutState(value: string): value is PayoutState {
  return (PAYOUT_STATES as readonly string[]).includes(value)
}
