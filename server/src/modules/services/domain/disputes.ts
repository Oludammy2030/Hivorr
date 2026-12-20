import {
  minorUnitsToMoney,
  moneyToMinorUnits,
  type DisputeStatus,
  type MilestoneStatus,
  type ServiceDisputeOutcome,
} from "@hivorr/shared"

/**
 * Services dispute domain rules (EP-03-032, BD-D03 decided 2026-12-20).
 *
 * Procedural statuses mirror EP-02 `DISPUTE_STATUSES`; there is deliberately no
 * resolved/refunded/closed procedural status. Outcomes are recorded separately
 * and limited to the three BD-D03 outcomes. Money is handled in integer minor
 * units and only the approved outcome split is posted.
 */
export const SERVICE_DISPUTE_TRANSITIONS: Readonly<
  Record<DisputeStatus, readonly DisputeStatus[]>
> = {
  OPENED: ["UNDER_REVIEW", "AWAITING_EVIDENCE"],
  UNDER_REVIEW: ["AWAITING_EVIDENCE"],
  AWAITING_EVIDENCE: ["UNDER_REVIEW"],
}

export function canTransitionServiceDispute(from: DisputeStatus, to: DisputeStatus): boolean {
  return from === to || SERVICE_DISPUTE_TRANSITIONS[from].includes(to)
}

/** Milestone statuses that may be disputed while the escrow is held. */
export const DISPUTABLE_MILESTONE_STATUSES: readonly MilestoneStatus[] = [
  "FUNDED",
  "SUBMITTED",
  "REVISION_REQUESTED",
  "APPROVED",
  "REJECTED",
]

export function isDisputableMilestoneStatus(status: MilestoneStatus): boolean {
  return DISPUTABLE_MILESTONE_STATUSES.includes(status)
}

export class ServiceDisputeValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ServiceDisputeValidationError"
  }
}

export interface ServiceDisputeOutcomeSplit {
  readonly outcome: ServiceDisputeOutcome
  readonly releaseAmount: string
  readonly refundAmount: string
  readonly releaseMinor: bigint
  readonly refundMinor: bigint
}

/**
 * Normalises a BD-D03 outcome to its release/refund split. Full outcomes derive
 * the split server-side; a partial split must provide both positive amounts and
 * must sum exactly to the disputed amount.
 */
export function normaliseServiceDisputeOutcome(input: {
  readonly outcome: ServiceDisputeOutcome
  readonly disputedAmount: string
  readonly releaseAmount?: string | null | undefined
  readonly refundAmount?: string | null | undefined
}): ServiceDisputeOutcomeSplit {
  const disputedMinor = moneyToMinorUnits(input.disputedAmount)
  if (disputedMinor === null) {
    throw new ServiceDisputeValidationError(
      "The disputed amount must be a positive numeric(20,4) value.",
    )
  }

  const parseOptional = (value: string | null | undefined, label: string): bigint | null => {
    if (value === undefined || value === null) return null
    if (/^0(\.0{1,4})?$/.test(value)) return 0n
    const minor = moneyToMinorUnits(value)
    if (minor === null) {
      throw new ServiceDisputeValidationError(`${label} must be a numeric(20,4) value.`)
    }
    return minor
  }

  const providedRelease = parseOptional(input.releaseAmount, "The release amount")
  const providedRefund = parseOptional(input.refundAmount, "The refund amount")

  let releaseMinor: bigint
  let refundMinor: bigint

  switch (input.outcome) {
    case "RELEASE_TO_PROVIDER":
      releaseMinor = disputedMinor
      refundMinor = 0n
      if (providedRelease !== null && providedRelease !== releaseMinor) {
        throw new ServiceDisputeValidationError(
          "A full release must release the full disputed amount.",
        )
      }
      if (providedRefund !== null && providedRefund !== 0n) {
        throw new ServiceDisputeValidationError("A full release has no refund amount.")
      }
      break
    case "REFUND_TO_CLIENT":
      releaseMinor = 0n
      refundMinor = disputedMinor
      if (providedRelease !== null && providedRelease !== 0n) {
        throw new ServiceDisputeValidationError("A full refund has no release amount.")
      }
      if (providedRefund !== null && providedRefund !== refundMinor) {
        throw new ServiceDisputeValidationError(
          "A full refund must refund the full disputed amount.",
        )
      }
      break
    case "PARTIAL_RELEASE_REFUND":
      if (providedRelease === null || providedRefund === null) {
        throw new ServiceDisputeValidationError(
          "A partial outcome requires both a release amount and a refund amount.",
        )
      }
      if (providedRelease <= 0n || providedRefund <= 0n) {
        throw new ServiceDisputeValidationError(
          "A partial outcome requires positive release and refund amounts.",
        )
      }
      if (providedRelease + providedRefund !== disputedMinor) {
        throw new ServiceDisputeValidationError(
          "The partial release and refund must sum to the disputed amount.",
        )
      }
      releaseMinor = providedRelease
      refundMinor = providedRefund
      break
    default:
      throw new ServiceDisputeValidationError("That dispute outcome is not defined by BD-D03.")
  }

  return {
    outcome: input.outcome,
    releaseAmount: minorUnitsToMoney(releaseMinor),
    refundAmount: minorUnitsToMoney(refundMinor),
    releaseMinor,
    refundMinor,
  }
}

export function outcomeMilestoneStatus(outcome: ServiceDisputeOutcome): MilestoneStatus {
  switch (outcome) {
    case "RELEASE_TO_PROVIDER":
      return "RELEASED"
    case "REFUND_TO_CLIENT":
      return "REFUNDED"
    case "PARTIAL_RELEASE_REFUND":
      return "PARTIALLY_RELEASED"
  }
}

export function outcomeEscrowState(releaseMinor: bigint): "released" | "refunded" {
  return releaseMinor > 0n ? "released" : "refunded"
}
