import {
  distanceKmSchema,
  postalAddressSchema,
  weightKgSchema,
  type ErrandReleaseEligibility,
  type ErrandStatus,
  type PostalAddress,
} from "@hivorr/shared"

import { decodeCursor, encodeCursor } from "../../../common/pagination"
import { evaluateReleaseTiming } from "../../../domain/ep04-split"

/**
 * Errand requester domain rules (EP-04-014).
 *
 * Pure validation, state-transition mirror, server-side area/address-query
 * formatting, distance-unit conversion and opaque cursor codecs. No I/O,
 * clocks, money arithmetic or client authority lives here.
 */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PRIVATE_REFERENCE_PATTERNS: readonly RegExp[] = [
  /private-documents/i,
  /X-Amz-(?:Signature|Credential|Security-Token|Algorithm)/i,
]

export class ErrandValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ErrandValidationError"
  }
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

export function containsPrivateReference(text: string): boolean {
  return PRIVATE_REFERENCE_PATTERNS.some((pattern) => pattern.test(text))
}

export function containsControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
      return true
    }
  }
  return false
}

function checkSafeText(value: string, label: string, min: number, max: number): string {
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) {
    throw new ErrandValidationError(`The ${label} must be between ${min} and ${max} characters.`)
  }
  if (containsControlCharacters(trimmed)) {
    throw new ErrandValidationError(`The ${label} contains unsupported characters.`)
  }
  if (containsPrivateReference(trimmed)) {
    throw new ErrandValidationError(
      `The ${label} must not contain private evidence references or signed storage links.`,
    )
  }
  return trimmed
}

/**
 * State machine mirroring the database transition function. Same-state
 * handling is idempotent in services where documented; it is not a transition.
 */
export const ERRAND_TRANSITIONS: Readonly<Record<ErrandStatus, readonly ErrandStatus[]>> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["IN_PROGRESS", "DISPUTED"],
  IN_PROGRESS: ["DELIVERED", "DISPUTED"],
  DELIVERED: ["COMPLETED", "DISPUTED"],
  COMPLETED: ["DISPUTED"],
  CANCELLED: ["REFUNDED"],
  DISPUTED: ["COMPLETED", "CANCELLED", "REFUNDED"],
  REFUNDED: [],
}

export function canTransitionErrand(from: ErrandStatus, to: ErrandStatus): boolean {
  return from === to || ERRAND_TRANSITIONS[from].includes(to)
}

/** D-04-06 errand cancellation boundary: before provider assignment only. */
export const PRE_ASSIGNMENT_CANCELLABLE_STATUSES: readonly ErrandStatus[] = ["DRAFT", "SUBMITTED"]

export function canRequesterCancelErrand(status: ErrandStatus): boolean {
  return PRE_ASSIGNMENT_CANCELLABLE_STATUSES.includes(status)
}

/**
 * Pure D-04-06 errand release eligibility:
 * - a DISPUTED errand is never eligible while the dispute is open;
 * - CANCELLED/REFUNDED errands are not eligible;
 * - a COMPLETED errand confirmed by the requester is immediately eligible;
 * - a DELIVERED errand opens the 48-hour auto-release window from the
 *   server-recorded delivered_at timestamp; release execution belongs to
 *   EP-04-030/033 and is not performed here.
 */
export function evaluateErrandReleaseEligibility(input: {
  readonly status: ErrandStatus
  readonly deliveredAt: string | null
  readonly confirmedAt: string | null
  readonly now: string
}): ErrandReleaseEligibility {
  if (input.status === "DISPUTED") {
    return { eligible: false, reasonCode: "DISPUTE_OPEN", autoReleaseAt: null }
  }
  if (input.status === "CANCELLED" || input.status === "REFUNDED") {
    return { eligible: false, reasonCode: "CANCELLED", autoReleaseAt: null }
  }
  if (input.status === "COMPLETED") {
    if (input.confirmedAt === null) {
      return { eligible: false, reasonCode: "INVALID_TIMESTAMP", autoReleaseAt: null }
    }
    const evaluation = evaluateReleaseTiming({
      deliveredAt: null,
      confirmedAt: input.confirmedAt,
      disputeOpen: false,
      now: input.now,
    })
    return {
      eligible: evaluation.eligible,
      reasonCode: evaluation.reason,
      autoReleaseAt: evaluation.autoReleaseAt,
    }
  }
  if (input.status === "DELIVERED") {
    const evaluation = evaluateReleaseTiming({
      deliveredAt: input.deliveredAt,
      confirmedAt: null,
      disputeOpen: false,
      now: input.now,
    })
    return {
      eligible: evaluation.eligible,
      reasonCode: evaluation.reason,
      autoReleaseAt: evaluation.autoReleaseAt,
    }
  }
  return { eligible: false, reasonCode: "AWAITING_COMPLETION", autoReleaseAt: null }
}

export function refundRouteForCancellation(status: ErrandStatus): "NOT_REQUIRED" | "FULL_REFUND" {
  if (status === "SUBMITTED") return "FULL_REFUND"
  if (status === "DRAFT") return "NOT_REQUIRED"
  throw new ErrandValidationError("Only a pre-assignment errand can be cancelled directly.")
}

export function normaliseErrandTitle(value: string): string {
  return checkSafeText(value, "errand title", 3, 160)
}

export function normaliseErrandDescription(value: string): string {
  return checkSafeText(value, "errand description", 1, 2000)
}

export function normaliseErrandWeight(value: string): string {
  if (!weightKgSchema.safeParse(value).success) {
    throw new ErrandValidationError("The errand weight is invalid.")
  }
  return value
}

export function normaliseErrandAddress(input: unknown): PostalAddress {
  const parsed = postalAddressSchema.safeParse(input)
  if (!parsed.success) {
    throw new ErrandValidationError("The errand address is invalid.")
  }
  const value = parsed.data
  const normalise = (text: string): string => text.trim()
  const addressLine2 = value.addressLine2?.trim()
  const postalCode = value.postalCode?.trim()
  const result: PostalAddress = {
    recipientName: normalise(value.recipientName),
    phone: normalise(value.phone),
    addressLine1: normalise(value.addressLine1),
    ...(addressLine2 ? { addressLine2 } : {}),
    city: normalise(value.city),
    state: normalise(value.state),
    country: value.country,
    ...(postalCode ? { postalCode } : {}),
  }
  for (const field of [
    result.recipientName,
    result.phone,
    result.addressLine1,
    result.addressLine2 ?? "",
    result.city,
    result.state,
    result.postalCode ?? "",
  ]) {
    if (containsControlCharacters(field) || containsPrivateReference(field)) {
      throw new ErrandValidationError("The errand address contains unsupported text.")
    }
  }
  return result
}

/**
 * Safe provider-pool area derived from the city/state only. Exact street
 * lines, recipient names, phone numbers and postal codes never leave the
 * owner-only details table for projection.
 */
export function deriveErrandArea(address: PostalAddress): string {
  const area = `${address.city.trim()}, ${address.state.trim()}`.replace(/\s+/g, " ").trim()
  const bounded = area.length > 160 ? area.slice(0, 160).trimEnd() : area
  if (bounded.length < 1) {
    throw new ErrandValidationError("The errand address area is invalid.")
  }
  return bounded
}

/**
 * Minimal address text for geocoding: street/city/state/country only. The
 * recipient name, phone and internal second line are never sent to the
 * provider. The result fits the shared geocoding query bound.
 */
export function minimalErrandGeocodingQuery(address: PostalAddress): string {
  const query = [address.addressLine1, address.city, address.state, address.country]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(", ")
  if (query.length < 3) {
    throw new ErrandValidationError("The errand address cannot be geocoded.")
  }
  return query.length > 400 ? query.slice(0, 400).trimEnd() : query
}

export function normaliseErrandCancelReason(value: string): string {
  return checkSafeText(value, "cancellation reason", 3, 1000)
}

/** Converts whole geodesic metres to a canonical three-decimal kilometre string. */
export function distanceKmFromMetres(metres: number): string {
  if (!Number.isInteger(metres) || metres < 0 || metres > 99_999_999) {
    throw new ErrandValidationError("The errand distance is outside the supported range.")
  }
  const whole = Math.trunc(metres / 1000)
  const fraction = metres % 1000
  const formatted = `${whole}.${String(fraction).padStart(3, "0")}`
  if (!distanceKmSchema.safeParse(formatted).success) {
    throw new ErrandValidationError("The errand distance is outside the supported range.")
  }
  return formatted
}

export interface ErrandListCursor {
  readonly createdAtKey: string
  readonly id: string
}

const CURSOR_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/

export function encodeErrandListCursor(cursor: ErrandListCursor): string {
  return encodeCursor(JSON.stringify({ c: cursor.createdAtKey, id: cursor.id }))
}

export function parseErrandListCursor(cursor: string): ErrandListCursor {
  const invalid = (): never => {
    throw new ErrandValidationError("The pagination cursor is invalid.")
  }
  let decoded: string
  try {
    decoded = decodeCursor(cursor)
  } catch {
    return invalid()
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(decoded)
  } catch {
    return invalid()
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid()
  const record = parsed as Record<string, unknown>
  if (
    Object.keys(record).length !== 2 ||
    typeof record.c !== "string" ||
    !CURSOR_TIMESTAMP_PATTERN.test(record.c) ||
    Number.isNaN(Date.parse(record.c)) ||
    typeof record.id !== "string" ||
    !isUuid(record.id)
  ) {
    return invalid()
  }
  return { createdAtKey: record.c, id: record.id }
}

export { ERRAND_STATUSES } from "@hivorr/shared"
