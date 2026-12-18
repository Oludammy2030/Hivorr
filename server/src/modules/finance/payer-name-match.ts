import { normalizeAccountName } from "./payout-account-crypto"

/**
 * Deposit payer-name match rule (EP-02-051, founder decision 7 — 2026-12-16).
 *
 * A deposit is credited automatically only when the provider's payer name and
 * the account's verified legal name (`identity.accounts.legal_name`) normalise
 * to the same token multiset. Normalisation reuses `normalizeAccountName`
 * (NFKC, trim, collapse whitespace, uppercase) and then sorts whitespace-
 * separated tokens so order is ignored while duplicates are counted.
 * Punctuation and titles are preserved; there is no fuzzy, initial or partial
 * matching.
 *
 * Missing names never match. When both sides are missing, `payer_name_missing`
 * takes precedence because the provider event cannot be attributed at all;
 * the legal-name check runs once a payer name exists. Anything other than an
 * exact normalised match is queued for manual review.
 */
export type PayerNameRejectReason =
  | "payer_name_missing"
  | "legal_name_missing"
  | "payer_name_mismatch"

export type PayerNameMatchReason = "exact_normalised_match" | PayerNameRejectReason

export interface PayerNameMatchResult {
  readonly matched: boolean
  readonly reason: PayerNameMatchReason
  /** The provider's payer name exactly as received, or null when absent. */
  readonly rawPayerName: string | null
  /** Sorted, normalised payer name, or null when absent/blank. */
  readonly normalizedPayerName: string | null
  /** Sorted, normalised legal name, or null when absent/blank. */
  readonly normalizedLegalName: string | null
}

/**
 * Canonical form used for storage and comparison: normalised tokens sorted and
 * joined by a single space. A null or blank value has no canonical form.
 */
export function canonicalPayerName(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null
  const normalized = normalizeAccountName(value)
  if (!normalized) return null
  return normalized.split(" ").sort().join(" ")
}

/** Applies the payer-name rule and returns the decision with its reason code. */
export function matchPayerName(
  payerName: string | null | undefined,
  legalName: string | null | undefined,
): PayerNameMatchResult {
  const rawPayerName = typeof payerName === "string" ? payerName : null
  const normalizedPayerName = canonicalPayerName(payerName)
  const normalizedLegalName = canonicalPayerName(legalName)
  const base = { rawPayerName, normalizedPayerName, normalizedLegalName }

  if (normalizedPayerName === null) {
    return { ...base, matched: false, reason: "payer_name_missing" }
  }
  if (normalizedLegalName === null) {
    return { ...base, matched: false, reason: "legal_name_missing" }
  }
  if (normalizedPayerName === normalizedLegalName) {
    return { ...base, matched: true, reason: "exact_normalised_match" }
  }
  return { ...base, matched: false, reason: "payer_name_mismatch" }
}
