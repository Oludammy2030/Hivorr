import type { EngagementStatus, ReviewStatus } from "@hivorr/shared"

import {
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_MODERATION_REASON_MAX_LENGTH,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
  REVIEW_RESPONSE_MAX_LENGTH,
  REVIEW_WINDOW_DAYS,
} from "@hivorr/shared"

/**
 * Review rules recorded at G0-04 (2026-12-20):
 * - integer rating 1–5; one review per party per completed engagement;
 * - 14-day review window from engagement completion;
 * - a review is hidden from the counterparty until both parties submit or the
 *   window closes, then both are revealed together;
 * - the reviewed party may post one immutable response after reveal;
 * - reviews are immutable; moderation hides a review with a reason and audit;
 * - aggregates use revealed, non-moderated reviews only.
 */
export const REVIEW_TRANSITIONS: Readonly<Record<ReviewStatus, readonly ReviewStatus[]>> = {
  SUBMITTED: ["REVEALED", "MODERATED"],
  REVEALED: ["MODERATED"],
  MODERATED: [],
}

export function canTransitionReview(from: ReviewStatus, to: ReviewStatus): boolean {
  return from === to || REVIEW_TRANSITIONS[from].includes(to)
}

export const REVIEW_REVEAL_WINDOW_DAYS = REVIEW_WINDOW_DAYS

export type ReviewRevealTrigger = "BOTH_SUBMITTED" | "WINDOW_CLOSED"

export interface ReviewRevealDueInput {
  readonly engagementStatus: EngagementStatus
  readonly reviewCount: number
  readonly reviewWindowClosesAt: string | null
  readonly now: string
}

export interface ReviewRevealDueResult {
  readonly due: boolean
  readonly triggerReason: ReviewRevealTrigger | null
}

export function evaluateReviewRevealDue(input: ReviewRevealDueInput): ReviewRevealDueResult {
  if (input.engagementStatus !== "COMPLETED") {
    return { due: false, triggerReason: null }
  }
  if (input.reviewCount >= 2) {
    return { due: true, triggerReason: "BOTH_SUBMITTED" }
  }
  if (input.reviewWindowClosesAt !== null) {
    const closesAt = Date.parse(input.reviewWindowClosesAt)
    const now = Date.parse(input.now)
    if (Number.isFinite(closesAt) && Number.isFinite(now) && now >= closesAt) {
      return { due: true, triggerReason: "WINDOW_CLOSED" }
    }
  }
  return { due: false, triggerReason: null }
}

export interface ReviewWindowInput {
  readonly completedAt: string | null
  readonly reviewWindowClosesAt: string | null
  readonly now: string
}

export function isReviewWindowOpen(input: ReviewWindowInput): boolean {
  if (input.completedAt === null || input.reviewWindowClosesAt === null) return false
  const closesAt = Date.parse(input.reviewWindowClosesAt)
  const now = Date.parse(input.now)
  return Number.isFinite(closesAt) && Number.isFinite(now) && now <= closesAt
}

export function isValidReviewRating(rating: number): boolean {
  return Number.isInteger(rating) && rating >= REVIEW_RATING_MIN && rating <= REVIEW_RATING_MAX
}

export type ReviewTextValidation<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string }

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
      return true
    }
  }
  return false
}

const PRIVATE_EVIDENCE_PATTERNS: readonly RegExp[] = [
  /private-documents/i,
  /X-Amz-(?:Signature|Credential|Security-Token|Algorithm)/i,
  /(?:^|[^a-z0-9])(?:verification|services)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//i,
]

/**
 * Review and response text is public/personal data and must never carry a
 * private evidence reference, storage key or signed URL. The structured
 * contracts have no evidence fields; this guard stops pasted references too.
 */
export function containsPrivateEvidenceReference(text: string): boolean {
  return PRIVATE_EVIDENCE_PATTERNS.some((pattern) => pattern.test(text))
}

function checkText(
  value: string,
  options: {
    readonly min: number
    readonly max: number
    readonly field: string
    readonly rejectPrivateEvidence: boolean
  },
): ReviewTextValidation<string> {
  const trimmed = value.trim()
  if (trimmed.length < options.min) {
    return { ok: false, message: `The ${options.field} is too short.` }
  }
  if (trimmed.length > options.max) {
    return { ok: false, message: `The ${options.field} is too long.` }
  }
  if (hasControlCharacters(trimmed)) {
    return { ok: false, message: `The ${options.field} contains unsupported control characters.` }
  }
  if (options.rejectPrivateEvidence && containsPrivateEvidenceReference(trimmed)) {
    return {
      ok: false,
      message: `The ${options.field} must not contain private evidence references or storage links.`,
    }
  }
  return { ok: true, value: trimmed }
}

export function normaliseReviewComment(
  comment: string | null | undefined,
): ReviewTextValidation<string | null> {
  if (comment === undefined || comment === null) return { ok: true, value: null }
  const trimmed = comment.trim()
  if (trimmed.length === 0) return { ok: true, value: null }
  if (trimmed.length > REVIEW_COMMENT_MAX_LENGTH) {
    return { ok: false, message: "The review comment is too long." }
  }
  if (hasControlCharacters(trimmed)) {
    return { ok: false, message: "The review comment contains unsupported control characters." }
  }
  if (containsPrivateEvidenceReference(trimmed)) {
    return {
      ok: false,
      message: "The review comment must not contain private evidence references or storage links.",
    }
  }
  return { ok: true, value: trimmed }
}

export function normaliseReviewResponseBody(body: string): ReviewTextValidation<string> {
  return checkText(body, {
    min: 1,
    max: REVIEW_RESPONSE_MAX_LENGTH,
    field: "response",
    rejectPrivateEvidence: true,
  })
}

export function normaliseModerationReason(reason: string): ReviewTextValidation<string> {
  return checkText(reason, {
    min: 3,
    max: REVIEW_MODERATION_REASON_MAX_LENGTH,
    field: "moderation reason",
    rejectPrivateEvidence: false,
  })
}
