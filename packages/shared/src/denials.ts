import { API_ERROR_CODES, type ApiErrorCode } from "./errors.js"

/**
 * What a financial refusal says to a person.
 *
 * The API returns a stable code and a message written for a developer. Neither
 * belongs in front of someone moving money, so every code maps to a title, an
 * explanation of what happened, and — where one exists — the place that fixes
 * it. `tests/denials.test.ts` fails if a new code arrives without copy, which is
 * the only way this stays complete.
 */
export interface DenialCopy {
  readonly title: string
  readonly explanation: string
  readonly action?: { readonly label: string; readonly to: string }
}

export const DENIALS: Readonly<Record<ApiErrorCode, DenialCopy>> = {
  UNAUTHENTICATED: {
    title: "Your session has ended",
    explanation: "Sign in again to continue. Nothing was changed.",
    action: { label: "Sign in", to: "/login" },
  },
  FORBIDDEN: {
    title: "Not allowed on this account",
    explanation: "Your account does not hold the permission this action needs.",
    action: { label: "See your activities", to: "/activities" },
  },
  ACTIVITY_INACTIVE: {
    title: "That activity is switched off",
    explanation: "Turn the activity on before using its money features.",
    action: { label: "Manage activities", to: "/activities" },
  },
  VALIDATION_FAILED: {
    title: "Check the details",
    explanation: "Something in the request was not accepted. Nothing was moved.",
  },
  VERIFICATION_REQUIRED: {
    title: "Verification needed first",
    explanation: "This opens once your profile is verified. It usually takes a review, not a wait.",
    action: { label: "Go to verification", to: "/verification" },
  },
  KYC_REQUIRED: {
    title: "Raise your tier first",
    explanation:
      "Tier 0 has no financial limits: deposit, withdrawal and payout accounts open at tier 1.",
    action: { label: "Verify your identity", to: "/verification" },
  },
  PAYOUT_ACCOUNT_REQUIRED: {
    title: "No payout account yet",
    explanation:
      "Add a verified payout account before withdrawing; the money stays in your wallet until you do.",
    action: { label: "Add a payout account", to: "/wallet" },
  },
  INSUFFICIENT_FUNDS: {
    title: "Not enough withdrawable money",
    explanation:
      "Your withdrawable balance is lower than this amount. Pending money becomes withdrawable after settlement.",
  },
  LIMIT_EXCEEDED: {
    title: "Above your tier's limit",
    explanation:
      "This is more than your tier allows for the period. Try a smaller amount, or raise your tier for a higher limit.",
    action: { label: "See verification", to: "/verification" },
  },
  DUPLICATE_REQUEST: {
    title: "That request is already in progress",
    explanation: "A repeat would move money twice, so it was not sent again.",
  },
  PROVIDER_ERROR: {
    title: "The bank did not accept it",
    explanation:
      "Nothing was moved. Try again shortly; if it keeps failing, support can trace the reference.",
  },
  SELF_DEALING_FORBIDDEN: {
    title: "You cannot hire yourself",
    explanation:
      "An account cannot apply to its own job or be both parties to one engagement. Nothing was moved.",
  },
  REPRESENTATIVE_REQUIRED: {
    title: "Business permission needed",
    explanation:
      "A business-backed job needs an approved business profile and an authorised representative on the account.",
  },
  INVALID_STATE_TRANSITION: {
    title: "Not possible at this stage",
    explanation:
      "The record has already moved past this step. Refresh and try again; nothing was changed.",
  },
  RELEASE_NOT_PERMITTED: {
    title: "Release is not allowed yet",
    explanation:
      "The escrow release rule does not permit this step. The money stays held until the approved condition is met.",
  },
  CONFIGURATION_MISSING: {
    title: "Pricing is not configured",
    explanation:
      "No approved fee configuration applies to this transaction, so nothing was posted or moved. Try again once configuration is in place.",
  },
  GEO_PROVIDER_UNAVAILABLE: {
    title: "Location service unavailable",
    explanation:
      "The mapping service could not answer the request, so nothing was dispatched or calculated. Try again once it recovers.",
  },
  DISPATCH_UNAVAILABLE: {
    title: "No rider available right now",
    explanation:
      "No eligible provider could be offered this request. It stays open and nothing was moved.",
  },
  ASSIGNMENT_ALREADY_ACCEPTED: {
    title: "Someone accepted it first",
    explanation:
      "Another provider took this assignment before your acceptance arrived. Nothing was moved.",
  },
  PAYEE_NOT_ELIGIBLE: {
    title: "Payout eligibility needed",
    explanation:
      "The seller or rider is not cleared to receive earnings yet. Check verification, tier and payout details; nothing was sent.",
  },
  CANCELLATION_NOT_PERMITTED: {
    title: "Cancellation is closed",
    explanation:
      "This order or errand has reached a stage where it can only be handled through a dispute. Nothing was cancelled.",
  },
  DELIVERY_STOP_OUT_OF_ORDER: {
    title: "Complete the earlier stop first",
    explanation:
      "Stops must be completed in order. The earlier stop is still open, so nothing was changed.",
  },
  NOT_FOUND: {
    title: "That could not be found",
    explanation: "It may have been removed, or it belongs to another account.",
  },
  CONFLICT: {
    title: "Not possible in the current state",
    explanation:
      "The account or attempt has moved on since this page was opened. Refresh and try again.",
  },
  RATE_LIMITED: {
    title: "Too many attempts",
    explanation: "Wait a moment before trying again. Nothing was moved.",
  },
  SERVICE_UNAVAILABLE: {
    title: "Temporarily unavailable",
    explanation: "A dependency is down, so nothing was attempted. Try again shortly.",
  },
  INTERNAL_ERROR: {
    title: "Something went wrong",
    explanation:
      "Nothing was moved. The error carries a reference that support can use to trace this exact request.",
  },
}

const BY_CODE = new Map<string, DenialCopy>(Object.entries(DENIALS))

/**
 * The copy for a refusal.
 *
 * `VALIDATION_FAILED` is the one code whose server message is written for a
 * person ("Enter an amount in naira"), so it is kept. Every other code uses the
 * copy here, and an unknown code uses neither its own name nor the server's
 * prose — an unrecognised refusal is a gap in this file, not a message for the
 * user.
 */
export function denialFor(code: string | undefined, fallback?: string): DenialCopy {
  const known = code ? BY_CODE.get(code) : undefined
  if (known) {
    if (code === "VALIDATION_FAILED" && fallback && fallback.length <= 240) {
      return { ...known, explanation: fallback }
    }
    return known
  }
  return {
    title: "That did not go through",
    explanation: "Nothing was moved. Try again, or contact support if it keeps happening.",
  }
}

export function isKnownDenial(code: string | undefined): boolean {
  return Boolean(code && BY_CODE.has(code))
}

/** Every code the API can return, so a test can prove the map is complete. */
export const DENIAL_CODES: readonly string[] = API_ERROR_CODES
