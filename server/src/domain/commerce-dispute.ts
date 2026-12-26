import {
  minorUnitsToMoney,
  moneyToMinorUnits,
  type CommerceDisputeActivity,
  type CommerceDisputeOutcome,
  type DisputeStatus,
} from "@hivorr/shared"

/**
 * Pure commerce/errand dispute rules (EP-04-034, D-04-06/D-04-10).
 *
 * Procedural statuses are the shared OPENED/UNDER_REVIEW/AWAITING_EVIDENCE
 * vocabulary with no resolved/closed state. Outcomes are recorded separately
 * and restricted to full release, full refund or a conserved partial refund
 * split. Money is handled in integer minor units and every leg is server
 * validated before the approval/database boundary.
 */
export const COMMERCE_DISPUTE_TRANSITIONS: Readonly<
  Record<DisputeStatus, readonly DisputeStatus[]>
> = {
  OPENED: ["UNDER_REVIEW", "AWAITING_EVIDENCE"],
  UNDER_REVIEW: ["AWAITING_EVIDENCE"],
  AWAITING_EVIDENCE: ["UNDER_REVIEW"],
}

export function canTransitionCommerceDispute(from: DisputeStatus, to: DisputeStatus): boolean {
  return from === to || COMMERCE_DISPUTE_TRANSITIONS[from].includes(to)
}

/** Statuses from which the owning table may enter DISPUTED with escrow held. */
export const DISPUTABLE_ORDER_STATUSES = [
  "PAID",
  "ACCEPTED",
  "READY_FOR_DISPATCH",
  "DISPATCHED",
  "DELIVERED",
] as const

export const DISPUTABLE_ERRAND_STATUSES = [
  "ASSIGNED",
  "IN_PROGRESS",
  "DELIVERED",
  "COMPLETED",
] as const

export function isDisputableOrderStatus(status: string): boolean {
  return (DISPUTABLE_ORDER_STATUSES as readonly string[]).includes(status)
}

export function isDisputableErrandStatus(status: string): boolean {
  return (DISPUTABLE_ERRAND_STATUSES as readonly string[]).includes(status)
}

export class CommerceDisputeValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CommerceDisputeValidationError"
  }
}

export interface CommerceDisputeOutcomeSplit {
  readonly outcome: CommerceDisputeOutcome
  readonly releaseAmount: string
  readonly refundAmount: string
  readonly buyerRefund: string
  readonly sellerPayout: string
  readonly riderPayout: string
  readonly platformFee: string
  readonly minor: {
    readonly disputed: bigint
    readonly release: bigint
    readonly refund: bigint
    readonly buyerRefund: bigint
    readonly sellerPayout: bigint
    readonly riderPayout: bigint
    readonly platformFee: bigint
  }
}

function parseLeg(value: string | null | undefined, label: string): bigint | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  if (/^0(\.0{1,4})?$/.test(trimmed)) return 0n
  const minor = moneyToMinorUnits(trimmed)
  if (minor === null) {
    throw new CommerceDisputeValidationError(`${label} must be a positive numeric(20,4) value.`)
  }
  return minor
}

function money(minor: bigint): string {
  return minorUnitsToMoney(minor)
}

/**
 * Normalises a D-04-06 commerce/errand outcome to its exact release/refund
 * split and conserved legs. Full outcomes derive the legs server-side and
 * reject any supplied allocation; a partial refund requires all four legs,
 * strictly conserves the disputed amount and pays a positive release portion.
 */
export function normaliseCommerceDisputeOutcome(input: {
  readonly activityId: CommerceDisputeActivity
  readonly outcome: CommerceDisputeOutcome
  readonly disputedAmount: string
  readonly buyerRefund?: string | null | undefined
  readonly sellerPayout?: string | null | undefined
  readonly riderPayout?: string | null | undefined
  readonly platformFee?: string | null | undefined
}): CommerceDisputeOutcomeSplit {
  const disputedMinor = moneyToMinorUnits(input.disputedAmount)
  if (disputedMinor === null) {
    throw new CommerceDisputeValidationError(
      "The disputed amount must be a positive numeric(20,4) value.",
    )
  }
  const buyerRefund = parseLeg(input.buyerRefund, "buyerRefund")
  const sellerPayout = parseLeg(input.sellerPayout, "sellerPayout")
  const riderPayout = parseLeg(input.riderPayout, "riderPayout")
  const platformFee = parseLeg(input.platformFee, "platformFee")
  const anyProvided =
    buyerRefund !== null || sellerPayout !== null || riderPayout !== null || platformFee !== null

  let refundMinor: bigint
  let releasedSeller = 0n
  let releasedRider = 0n
  let releasedPlatform = 0n

  switch (input.outcome) {
    case "FULL_RELEASE":
      if (anyProvided) {
        throw new CommerceDisputeValidationError(
          "A full release derives its allocation on the server.",
        )
      }
      refundMinor = 0n
      break
    case "FULL_REFUND":
      if (anyProvided) {
        throw new CommerceDisputeValidationError("A full refund derives its amounts on the server.")
      }
      refundMinor = disputedMinor
      break
    case "PARTIAL_REFUND":
      if (
        buyerRefund === null ||
        sellerPayout === null ||
        riderPayout === null ||
        platformFee === null
      ) {
        throw new CommerceDisputeValidationError(
          "A partial refund requires buyerRefund, sellerPayout, riderPayout and platformFee.",
        )
      }
      if (buyerRefund <= 0n || buyerRefund >= disputedMinor) {
        throw new CommerceDisputeValidationError(
          "A partial refund must return a positive amount below the disputed amount.",
        )
      }
      if (sellerPayout < 0n || riderPayout < 0n || platformFee < 0n) {
        throw new CommerceDisputeValidationError("Outcome payout legs cannot be negative.")
      }
      if (buyerRefund + sellerPayout + riderPayout + platformFee !== disputedMinor) {
        throw new CommerceDisputeValidationError(
          "The partial refund and payout legs must sum to the disputed amount.",
        )
      }
      if (sellerPayout + riderPayout + platformFee <= 0n) {
        throw new CommerceDisputeValidationError(
          "A partial refund must leave a positive payout leg.",
        )
      }
      if (input.activityId === "errands.request" && sellerPayout !== 0n) {
        throw new CommerceDisputeValidationError("An errand outcome cannot pay a seller.")
      }
      refundMinor = buyerRefund
      releasedSeller = sellerPayout
      releasedRider = riderPayout
      releasedPlatform = platformFee
      break
    default:
      throw new CommerceDisputeValidationError("That commerce dispute outcome is not defined.")
  }

  const releaseMinor = disputedMinor - refundMinor
  return {
    outcome: input.outcome,
    releaseAmount: money(releaseMinor),
    refundAmount: money(refundMinor),
    buyerRefund: money(refundMinor),
    sellerPayout: money(releasedSeller),
    riderPayout: money(releasedRider),
    platformFee: money(releasedPlatform),
    minor: {
      disputed: disputedMinor,
      release: releaseMinor,
      refund: refundMinor,
      buyerRefund: refundMinor,
      sellerPayout: releasedSeller,
      riderPayout: releasedRider,
      platformFee: releasedPlatform,
    },
  }
}

export function outcomeActivityStatus(outcome: CommerceDisputeOutcome): "COMPLETED" | "REFUNDED" {
  return outcome === "FULL_REFUND" ? "REFUNDED" : "COMPLETED"
}
