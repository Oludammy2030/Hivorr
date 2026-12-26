import {
  COMMERCE_RATING_COMMENT_MAX_LENGTH,
  COMMERCE_RATING_MAX,
  COMMERCE_RATING_MIN,
  COMMERCE_RATING_MODERATION_REASON_MAX_LENGTH,
  COMMERCE_RATING_RESPONSE_MAX_LENGTH,
  COMMERCE_RATING_WINDOW_DAYS,
  type CommerceRatingRole,
  type CommerceRatingStatus,
} from "@hivorr/shared"

/**
 * Pure commerce/errand rating rules (EP-04-040, D-04-09 decided 2026-12-24).
 *
 * Reuses the EP-03 double-blind pattern: integer 1–5, one rating per rater per
 * target role per completed transaction, a 14-day window from the recorded
 * completion timestamp, pair-specific reveal when both sides submit or the
 * window closes, one immutable response from the reviewed party after reveal,
 * moderation with reason/audit, and aggregates over revealed non-moderated
 * ratings only. No ranking, dispatch weight or AI moderation lives here.
 */
export const COMMERCE_RATING_AUDIT_ACTIONS = {
  submitted: "commerce.rating_submitted",
  revealed: "commerce.rating_revealed",
  responsePosted: "commerce.rating_response_posted",
  moderated: "commerce.rating_moderated",
} as const

export const COMMERCE_RATING_TRANSITIONS: Readonly<
  Record<CommerceRatingStatus, readonly CommerceRatingStatus[]>
> = {
  SUBMITTED: ["REVEALED", "MODERATED"],
  REVEALED: ["MODERATED"],
  MODERATED: [],
}

export function canTransitionCommerceRating(
  from: CommerceRatingStatus,
  to: CommerceRatingStatus,
): boolean {
  return from === to || COMMERCE_RATING_TRANSITIONS[from].includes(to)
}

export function isValidCommerceRating(rating: number): boolean {
  return Number.isInteger(rating) && rating >= COMMERCE_RATING_MIN && rating <= COMMERCE_RATING_MAX
}

export const COMMERCE_RATING_REVEAL_WINDOW_DAYS = COMMERCE_RATING_WINDOW_DAYS

export function commerceRatingWindowClosesAt(completedAt: string | null): string | null {
  if (completedAt === null) return null
  const completed = Date.parse(completedAt)
  if (!Number.isFinite(completed)) return null
  return new Date(completed + COMMERCE_RATING_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function isCommerceRatingWindowOpen(input: {
  readonly completedAt: string | null
  readonly now: string
}): boolean {
  if (input.completedAt === null) return false
  const completed = Date.parse(input.completedAt)
  const now = Date.parse(input.now)
  if (!Number.isFinite(completed) || !Number.isFinite(now)) return false
  return now <= completed + COMMERCE_RATING_WINDOW_DAYS * 24 * 60 * 60 * 1000
}

export type CommerceRatingRevealTrigger = "BOTH_SUBMITTED" | "WINDOW_CLOSED"

export interface CommerceRatingRevealDueInput {
  readonly contextStatus: string
  readonly completedAt: string | null
  readonly counterpartySubmitted: boolean
  readonly now: string
}

export interface CommerceRatingRevealDueResult {
  readonly due: boolean
  readonly triggerReason: CommerceRatingRevealTrigger | null
}

export function evaluateCommerceRatingRevealDue(
  input: CommerceRatingRevealDueInput,
): CommerceRatingRevealDueResult {
  if (input.counterpartySubmitted) {
    return { due: true, triggerReason: "BOTH_SUBMITTED" }
  }
  if (input.contextStatus === "COMPLETED") {
    const closesAt = commerceRatingWindowClosesAt(input.completedAt)
    if (closesAt !== null && Date.parse(input.now) >= Date.parse(closesAt)) {
      return { due: true, triggerReason: "WINDOW_CLOSED" }
    }
  }
  return { due: false, triggerReason: null }
}

export class CommerceRatingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CommerceRatingValidationError"
  }
}

export type CommerceRatingTextValidation<T> =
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
  /(?:market|errands|services|verification|commerce)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//i,
]

const LINK_PATTERNS: readonly RegExp[] = [/https?:\/\//i, /\bwww\./i]

const CONTACT_PATTERNS: readonly RegExp[] = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /(?:\+?\d[\d\s().-]{9,}\d)/,
]

const ADDRESS_PATTERN =
  /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){0,5}(?:road|street|avenue|lane|drive|close|crescent|way|boulevard|estate|plaza|highway)\b/i

/** Private evidence/storage links and contact/address-like PII are rejected in public text. */
export function containsDisallowedCommerceRatingContent(text: string): boolean {
  return (
    PRIVATE_EVIDENCE_PATTERNS.some((pattern) => pattern.test(text)) ||
    LINK_PATTERNS.some((pattern) => pattern.test(text)) ||
    CONTACT_PATTERNS.some((pattern) => pattern.test(text)) ||
    ADDRESS_PATTERN.test(text)
  )
}

function checkText(
  value: string,
  options: {
    readonly min: number
    readonly max: number
    readonly field: string
    readonly rejectDisallowedContent: boolean
  },
): CommerceRatingTextValidation<string> {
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
  if (options.rejectDisallowedContent && containsDisallowedCommerceRatingContent(trimmed)) {
    return {
      ok: false,
      message: `The ${options.field} must not contain private evidence references, storage links, contact details or addresses.`,
    }
  }
  return { ok: true, value: trimmed }
}

export function normaliseCommerceRatingComment(
  comment: string | null | undefined,
): CommerceRatingTextValidation<string | null> {
  if (comment === undefined || comment === null) return { ok: true, value: null }
  const trimmed = comment.trim()
  if (trimmed.length === 0) return { ok: true, value: null }
  if (trimmed.length > COMMERCE_RATING_COMMENT_MAX_LENGTH) {
    return { ok: false, message: "The rating comment is too long." }
  }
  if (hasControlCharacters(trimmed)) {
    return { ok: false, message: "The rating comment contains unsupported control characters." }
  }
  if (containsDisallowedCommerceRatingContent(trimmed)) {
    return {
      ok: false,
      message:
        "The rating comment must not contain private evidence references, storage links, contact details or addresses.",
    }
  }
  return { ok: true, value: trimmed }
}

export function normaliseCommerceRatingResponseBody(
  body: string,
): CommerceRatingTextValidation<string> {
  return checkText(body, {
    min: 1,
    max: COMMERCE_RATING_RESPONSE_MAX_LENGTH,
    field: "response",
    rejectDisallowedContent: true,
  })
}

export function normaliseCommerceRatingModerationReason(
  reason: string,
): CommerceRatingTextValidation<string> {
  return checkText(reason, {
    min: 3,
    max: COMMERCE_RATING_MODERATION_REASON_MAX_LENGTH,
    field: "moderation reason",
    rejectDisallowedContent: true,
  })
}

function isRole(value: string): value is CommerceRatingRole {
  return value === "buyer" || value === "requester" || value === "seller" || value === "rider"
}

export function resolveOrderRatingTarget(input: {
  readonly accountId: string
  readonly buyerAccountId: string
  readonly sellerAccountId: string
  readonly riderAccountId: string | null
  readonly targetRole: string
}): { readonly raterRole: "buyer" | "seller" | "rider"; readonly targetAccountId: string } {
  if (!isRole(input.targetRole)) {
    throw new CommerceRatingValidationError("That rating target role is not valid.")
  }
  if (input.accountId === input.buyerAccountId) {
    if (input.targetRole === "seller") {
      return { raterRole: "buyer", targetAccountId: input.sellerAccountId }
    }
    if (input.targetRole === "rider") {
      if (!input.riderAccountId) {
        throw new CommerceRatingValidationError("No rider is assigned to this order.")
      }
      return { raterRole: "buyer", targetAccountId: input.riderAccountId }
    }
    throw new CommerceRatingValidationError("A buyer can only rate the seller or assigned rider.")
  }
  if (input.accountId === input.sellerAccountId) {
    if (input.targetRole === "buyer") {
      return { raterRole: "seller", targetAccountId: input.buyerAccountId }
    }
    throw new CommerceRatingValidationError("A seller can only rate the buyer.")
  }
  if (input.riderAccountId && input.accountId === input.riderAccountId) {
    if (input.targetRole === "buyer") {
      return { raterRole: "rider", targetAccountId: input.buyerAccountId }
    }
    throw new CommerceRatingValidationError("A rider can only rate the buyer.")
  }
  throw new CommerceRatingValidationError("Only a party to this order can rate it.")
}

export function resolveErrandRatingTarget(input: {
  readonly accountId: string
  readonly requesterAccountId: string
  readonly assignedProviderAccountId: string | null
  readonly targetRole: string
}): { readonly raterRole: "requester" | "rider"; readonly targetAccountId: string } {
  if (!isRole(input.targetRole)) {
    throw new CommerceRatingValidationError("That rating target role is not valid.")
  }
  if (input.accountId === input.requesterAccountId) {
    if (input.targetRole !== "rider") {
      throw new CommerceRatingValidationError("A requester can only rate the assigned rider.")
    }
    if (!input.assignedProviderAccountId) {
      throw new CommerceRatingValidationError("No rider is assigned to this errand.")
    }
    return { raterRole: "requester", targetAccountId: input.assignedProviderAccountId }
  }
  if (input.assignedProviderAccountId && input.accountId === input.assignedProviderAccountId) {
    if (input.targetRole !== "requester") {
      throw new CommerceRatingValidationError("A rider can only rate the requester.")
    }
    return { raterRole: "rider", targetAccountId: input.requesterAccountId }
  }
  throw new CommerceRatingValidationError("Only a party to this errand can rate it.")
}

export function availableOrderRatingRoles(input: {
  readonly accountId: string
  readonly buyerAccountId: string
  readonly sellerAccountId: string
  readonly riderAccountId: string | null
  readonly existingTargetRoles: readonly string[]
}): readonly CommerceRatingRole[] {
  const used = new Set(input.existingTargetRoles)
  const roles: CommerceRatingRole[] = []
  if (input.accountId === input.buyerAccountId) {
    if (!used.has("seller")) roles.push("seller")
    if (input.riderAccountId && !used.has("rider")) roles.push("rider")
  } else if (input.accountId === input.sellerAccountId) {
    if (!used.has("buyer")) roles.push("buyer")
  } else if (input.riderAccountId && input.accountId === input.riderAccountId) {
    if (!used.has("buyer")) roles.push("buyer")
  }
  return roles
}

export function availableErrandRatingRoles(input: {
  readonly accountId: string
  readonly requesterAccountId: string
  readonly assignedProviderAccountId: string | null
  readonly existingTargetRoles: readonly string[]
}): readonly CommerceRatingRole[] {
  const used = new Set(input.existingTargetRoles)
  const roles: CommerceRatingRole[] = []
  if (input.accountId === input.requesterAccountId) {
    if (input.assignedProviderAccountId && !used.has("rider")) roles.push("rider")
  } else if (
    input.assignedProviderAccountId &&
    input.accountId === input.assignedProviderAccountId
  ) {
    if (!used.has("requester")) roles.push("requester")
  }
  return roles
}
