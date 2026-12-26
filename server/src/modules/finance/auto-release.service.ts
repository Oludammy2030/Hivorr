/**
 * Pure auto-release outcome classification (EP-04-033).
 *
 * The scheduled worker receives a runner result rather than raw errors. A
 * released settlement finishes the lease; non-retryable preconditions (already
 * terminal, not yet due/completed, unfunded, open dispute, or missing
 * activity) finish the lease without backoff; every other denial/exception is
 * retried with persisted exponential backoff so a persistently failing row
 * cannot starve eligible rows in later ticks.
 */
export const AUTO_RELEASE_SKIP_REASON_CODES = [
  "ALREADY_TERMINAL",
  "AWAITING_WINDOW",
  "AWAITING_COMPLETION",
  "NOT_FUNDED",
  "DISPUTE_OPEN",
  "ORDER_NOT_FOUND",
  "ERRAND_NOT_FOUND",
] as const

export type AutoReleaseSkipReasonCode = (typeof AUTO_RELEASE_SKIP_REASON_CODES)[number]

export type AutoReleaseOutcomeKind = "released" | "skip" | "retry"

const SAFE_REASON_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/

export function normaliseAutoReleaseReasonCode(
  reasonCode: string | null | undefined,
  fallback: string,
): string {
  const candidate = (reasonCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
  if (SAFE_REASON_PATTERN.test(candidate)) return candidate
  const safeFallback = fallback
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
  return SAFE_REASON_PATTERN.test(safeFallback) ? safeFallback : "UNKNOWN"
}

export function classifyAutoReleaseResult(result: {
  readonly released: boolean
  readonly reasonCode: string | null
}): AutoReleaseOutcomeKind {
  if (result.released) return "released"
  const reason = (result.reasonCode ?? "").trim().toUpperCase()
  if ((AUTO_RELEASE_SKIP_REASON_CODES as readonly string[]).includes(reason)) return "skip"
  return "retry"
}

export function autoReleaseCompletionReason(
  result: { readonly released: boolean; readonly reasonCode: string | null },
  outcome: AutoReleaseOutcomeKind,
): string {
  return normaliseAutoReleaseReasonCode(
    result.reasonCode,
    outcome === "released" ? "RELEASED" : outcome === "skip" ? "SKIPPED" : "RELEASE_DENIED",
  )
}
