import {
  DISPATCH_SPEC_VERSION,
  dispatchCandidateInputSchema,
  dispatchEligibilityDecisionSchema,
  dispatchEngineInputSchema,
  dispatchResultSchema,
  type DispatchCandidateInput,
  type DispatchEligibilityDecision,
  type DispatchEngineInput,
  type DispatchExclusionReason,
  type DispatchResult,
} from "@hivorr/shared"

/**
 * Pure deterministic dispatch engine (`ep04-v1`, EP-04-003).
 *
 * Eligibility and ordering use only documented server-loaded inputs
 * (`EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md`). No I/O, clock, AI,
 * rating input, paid placement, randomness or client-supplied authority is
 * consulted. Services load and validate candidates in the transaction and
 * call this engine; the radius itself is server-configured and computed
 * through the platform `GeoProvider`.
 */
export const EP04_DISPATCH_ORDER = ["distanceMetres", "providerAccountId"] as const

export type Ep04DispatchErrorCode = "VALIDATION_FAILED"

export class Ep04DispatchError extends Error {
  readonly code: Ep04DispatchErrorCode

  constructor(code: Ep04DispatchErrorCode, message: string) {
    super(message)
    this.name = "Ep04DispatchError"
    this.code = code
  }
}

function parseCandidate(input: unknown): DispatchCandidateInput {
  const parsed = dispatchCandidateInputSchema.safeParse(input)
  if (!parsed.success) {
    throw new Ep04DispatchError(
      "VALIDATION_FAILED",
      "A dispatch candidate is invalid or carries unsupported fields.",
    )
  }
  return parsed.data
}

/**
 * Evaluates one candidate in the approved exclusion precedence order. All
 * matching reasons are returned in that order; eligible means none matched.
 */
export function evaluateDispatchCandidate(input: unknown): DispatchEligibilityDecision {
  const candidate = parseCandidate(input)
  const exclusionReasons: DispatchExclusionReason[] = []
  if (!candidate.requestEligible) exclusionReasons.push("REQUEST_NOT_ELIGIBLE")
  if (candidate.isRequesterAccount) exclusionReasons.push("SELF_REQUEST")
  if (candidate.hasActiveAssignment) exclusionReasons.push("ALREADY_ASSIGNED")
  if (!candidate.accountActive) exclusionReasons.push("ACCOUNT_INACTIVE")
  if (!candidate.activityActive) exclusionReasons.push("ACTIVITY_INACTIVE")
  if (!candidate.identityApproved) exclusionReasons.push("IDENTITY_NOT_APPROVED")
  if (!candidate.logisticsApproved) exclusionReasons.push("LOGISTICS_NOT_APPROVED")
  if (!candidate.kycEligible) exclusionReasons.push("KYC_REQUIRED")
  if (!candidate.payoutDestinationVerified) exclusionReasons.push("PAYOUT_DESTINATION_REQUIRED")
  if (!candidate.providerProfileActive) exclusionReasons.push("PROVIDER_INACTIVE")
  if (!candidate.providerAvailable) exclusionReasons.push("PROVIDER_UNAVAILABLE")
  if (!candidate.serviceAreaMatch) exclusionReasons.push("SERVICE_AREA_MISMATCH")
  if (!candidate.transportMatch) exclusionReasons.push("TRANSPORT_MISMATCH")
  if (!candidate.withinRadius) exclusionReasons.push("OUT_OF_RADIUS")

  return dispatchEligibilityDecisionSchema.parse({
    providerAccountId: candidate.providerAccountId,
    eligible: exclusionReasons.length === 0,
    exclusionReasons,
  })
}

export interface DispatchComparable {
  readonly providerAccountId: string
  readonly distanceMetres: number
}

/**
 * Approved total order: `distanceMetres` ascending, then canonical lowercase
 * `providerAccountId` (UUIDv7) ascending as the final stable tie-breaker.
 */
export function compareDispatchCandidates(
  left: DispatchComparable,
  right: DispatchComparable,
): number {
  if (left.distanceMetres !== right.distanceMetres) {
    return left.distanceMetres - right.distanceMetres
  }
  const leftId = left.providerAccountId.toLowerCase()
  const rightId = right.providerAccountId.toLowerCase()
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0
}

/**
 * Validates the strict engine input, excludes ineligible candidates, ranks the
 * eligible set and returns the versioned result. Input order does not affect
 * the result; the input is not mutated.
 */
export function rankDispatch(input: DispatchEngineInput): DispatchResult {
  const parsed = dispatchEngineInputSchema.safeParse(input)
  if (!parsed.success) {
    throw new Ep04DispatchError(
      "VALIDATION_FAILED",
      "Dispatch engine input is invalid or carries unsupported authority fields.",
    )
  }

  const seen = new Set<string>()
  const eligible: DispatchCandidateInput[] = []
  const excluded: DispatchEligibilityDecision[] = []

  for (const candidate of parsed.data.candidates) {
    const key = candidate.providerAccountId.toLowerCase()
    if (seen.has(key)) {
      throw new Ep04DispatchError(
        "VALIDATION_FAILED",
        "Dispatch candidates must have unique provider accounts.",
      )
    }
    seen.add(key)
    const decision = evaluateDispatchCandidate(candidate)
    if (decision.eligible) eligible.push(candidate)
    else excluded.push(decision)
  }

  const ranked = [...eligible].sort(compareDispatchCandidates)
  excluded.sort((left, right) => {
    const leftId = left.providerAccountId.toLowerCase()
    const rightId = right.providerAccountId.toLowerCase()
    return leftId < rightId ? -1 : leftId > rightId ? 1 : 0
  })

  return dispatchResultSchema.parse({
    dispatchVersion: DISPATCH_SPEC_VERSION,
    ranked: ranked.map((candidate, index) => ({
      providerAccountId: candidate.providerAccountId,
      rank: index + 1,
      distanceMetres: candidate.distanceMetres,
    })),
    excluded,
  })
}
