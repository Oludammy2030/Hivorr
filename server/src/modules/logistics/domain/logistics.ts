import {
  ASSIGNMENT_CONTEXT_TYPES,
  ASSIGNMENT_STATUSES,
  DISPATCH_EXCLUSION_REASONS,
  FINANCIALLY_ELIGIBLE_KYC_TIERS,
  SHARED_REQUEST_POOL_KINDS,
  providerAvailabilityStateSchema,
  providerTransportTypeSchema,
  type AssignmentContextType,
  type AssignmentStatus,
  type DispatchExclusionReason,
  type KycTier,
  type ProviderAvailabilityState,
  type ProviderTransportType,
  type SharedRequestPoolItem,
  type SharedRequestPoolKind,
} from "@hivorr/shared"

import { decodeCursor, encodeCursor } from "../../../common/pagination"

/**
 * Logistics provider and shared request-pool domain rules (EP-04-015).
 *
 * Pure validation, provider pool visibility/acceptance eligibility decisions,
 * deterministic pool ordering and opaque cursor codecs. No I/O, clocks,
 * ranking scores or client-supplied eligibility live here.
 */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PRIVATE_REFERENCE_PATTERNS: readonly RegExp[] = [
  /private-documents/i,
  /X-Amz-(?:Signature|Credential|Security-Token|Algorithm)/i,
]

export class LogisticsValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "LogisticsValidationError"
  }
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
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

export function containsPrivateReference(value: string): boolean {
  return PRIVATE_REFERENCE_PATTERNS.some((pattern) => pattern.test(value))
}

function safeText(value: string, label: string, min: number, max: number): string {
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) {
    throw new LogisticsValidationError(`The ${label} must be between ${min} and ${max} characters.`)
  }
  if (containsControlCharacters(trimmed)) {
    throw new LogisticsValidationError(`The ${label} contains unsupported characters.`)
  }
  if (containsPrivateReference(trimmed)) {
    throw new LogisticsValidationError(
      `The ${label} must not contain private evidence references or signed storage links.`,
    )
  }
  return trimmed
}

export function normaliseProviderDisplayName(value: string): string {
  return safeText(value, "provider display name", 2, 120)
}

export function normaliseProviderServiceArea(value: string): string {
  return safeText(value, "service area", 2, 200)
}

export function normaliseProviderTransportType(value: string): ProviderTransportType {
  const parsed = providerTransportTypeSchema.safeParse(value)
  if (!parsed.success) {
    throw new LogisticsValidationError("The provider transport type is invalid.")
  }
  return parsed.data as ProviderTransportType
}

export function normaliseProviderAvailability(value: string): ProviderAvailabilityState {
  const parsed = providerAvailabilityStateSchema.safeParse(value)
  if (!parsed.success) {
    throw new LogisticsValidationError("The provider availability state is invalid.")
  }
  return parsed.data as ProviderAvailabilityState
}

export function isSharedRequestPoolKind(value: string): value is SharedRequestPoolKind {
  return (SHARED_REQUEST_POOL_KINDS as readonly string[]).includes(value)
}

export type ProviderPoolVisibilityReason =
  | "ACTIVITY_INACTIVE"
  | "FORBIDDEN"
  | "VERIFICATION_REQUIRED"
  | "KYC_REQUIRED"

export type ProviderPoolVisibility =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: ProviderPoolVisibilityReason }

export interface ProviderPoolVisibilityInput {
  /** Result of the matrix `logistics.pool.browse` capability check (activity only). */
  readonly capabilityAllowed: boolean
  readonly capabilityReason?: string | undefined
  readonly identityApproved: boolean
  readonly logisticsApproved: boolean
  readonly kycTier?: KycTier | undefined
}

/**
 * Visibility gate for provider pool items (D-04-02, TG-03):
 * active `logistics.provide` + identity lane APPROVED + logistics lane APPROVED
 * + KYC `tier_1`+. Payout-destination verification is additionally required at
 * acceptance (EP-04-020), not to browse the safe request pool.
 */
export function evaluateProviderPoolVisibility(
  input: ProviderPoolVisibilityInput,
): ProviderPoolVisibility {
  if (!input.capabilityAllowed) {
    if (input.capabilityReason === "ACTIVITY_INACTIVE") {
      return { allowed: false, reason: "ACTIVITY_INACTIVE" }
    }
    return { allowed: false, reason: "FORBIDDEN" }
  }
  if (!input.identityApproved || !input.logisticsApproved) {
    return { allowed: false, reason: "VERIFICATION_REQUIRED" }
  }
  const kycTier = input.kycTier ?? "tier_0"
  if (!(FINANCIALLY_ELIGIBLE_KYC_TIERS as readonly string[]).includes(kycTier)) {
    return { allowed: false, reason: "KYC_REQUIRED" }
  }
  return { allowed: true }
}

export interface ProviderAcceptanceEligibilityInput {
  readonly activityActive: boolean
  readonly identityApproved: boolean
  readonly logisticsApproved: boolean
  readonly kycEligible: boolean
  readonly payoutDestinationVerified: boolean
}

export interface ProviderAcceptanceEligibility {
  readonly eligible: boolean
  readonly exclusionReasons: readonly DispatchExclusionReason[]
}

/**
 * Acceptance eligibility shared with EP-04-020. It is strictly additive to
 * the activity capability rule; it never replaces the acceptance transaction's
 * authoritative checks. Reasons reuse the approved dispatch exclusion
 * vocabulary in deterministic order.
 */
export function evaluateProviderAcceptanceEligibility(
  input: ProviderAcceptanceEligibilityInput,
): ProviderAcceptanceEligibility {
  const exclusionReasons: DispatchExclusionReason[] = []
  if (!input.activityActive) exclusionReasons.push("ACTIVITY_INACTIVE")
  if (!input.identityApproved) exclusionReasons.push("IDENTITY_NOT_APPROVED")
  if (!input.logisticsApproved) exclusionReasons.push("LOGISTICS_NOT_APPROVED")
  if (!input.kycEligible) exclusionReasons.push("KYC_REQUIRED")
  if (!input.payoutDestinationVerified) exclusionReasons.push("PAYOUT_DESTINATION_REQUIRED")
  return { eligible: exclusionReasons.length === 0, exclusionReasons }
}

export interface RequestPoolCursor {
  readonly createdAt: string
  readonly id: string
}

const CURSOR_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/

export function encodeRequestPoolCursor(cursor: RequestPoolCursor): string {
  return encodeCursor(JSON.stringify({ c: cursor.createdAt, id: cursor.id }))
}

export function parseRequestPoolCursor(cursor: string): RequestPoolCursor {
  const invalid = (): never => {
    throw new LogisticsValidationError("The pagination cursor is invalid.")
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
  return { createdAt: record.c, id: record.id }
}

/** Deterministic FIFO ordering for the shared pool: createdAt asc, id asc. */
export function comparePoolItems(
  left: Pick<SharedRequestPoolItem, "createdAt" | "id">,
  right: Pick<SharedRequestPoolItem, "createdAt" | "id">,
): number {
  const leftTime = Date.parse(left.createdAt)
  const rightTime = Date.parse(right.createdAt)
  if (leftTime !== rightTime) return leftTime - rightTime
  const leftId = left.id.toLowerCase()
  const rightId = right.id.toLowerCase()
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0
}

export function isApprovedLaneState(value: string | undefined): boolean {
  return value === "APPROVED"
}

export function isKnownDispatchExclusionReason(value: string): value is DispatchExclusionReason {
  return (DISPATCH_EXCLUSION_REASONS as readonly string[]).includes(value)
}

// --- Dispatch and assignment domain ----------------------------------------

export const ASSIGNMENT_TRANSITIONS: Readonly<
  Record<AssignmentStatus, readonly AssignmentStatus[]>
> = {
  OFFERED: ["ACCEPTED", "CANCELLED", "EXPIRED"],
  ACCEPTED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
}

export function canTransitionAssignment(from: AssignmentStatus, to: AssignmentStatus): boolean {
  return from === to || ASSIGNMENT_TRANSITIONS[from].includes(to)
}

export function isAssignmentContextType(value: string): value is AssignmentContextType {
  return (ASSIGNMENT_CONTEXT_TYPES as readonly string[]).includes(value)
}

export function isKnownAssignmentStatus(value: string): value is AssignmentStatus {
  return (ASSIGNMENT_STATUSES as readonly string[]).includes(value)
}

/**
 * Safe provider-facing service-area match rule: normalized case/width-folded
 * alphanumeric tokens (length >= 2) shared between the provider's free-text
 * service area and any pool-safe request area. Exact addresses/coordinates are
 * never required or persisted by this predicate.
 */
export function providerServiceAreaMatches(
  serviceAreaText: string | null | undefined,
  requestAreas: readonly string[],
): boolean {
  if (!serviceAreaText) return false
  const providerTokens = new Set(areaTokens(serviceAreaText))
  if (providerTokens.size === 0) return false
  return requestAreas.some((area) => areaTokens(area).some((token) => providerTokens.has(token)))
}

function areaTokens(value: string): string[] {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 2)
}

/**
 * Request records do not capture a transport-class requirement yet; every
 * approved provider transport type can serve a request, while an absent or
 * unknown transport type fails closed as TRANSPORT_MISMATCH.
 */
export function providerTransportMatches(transportType: string | null | undefined): boolean {
  return providerTransportTypeSchema.safeParse(transportType).success
}

export function isRequestDispatchEligible(
  contextType: AssignmentContextType,
  status: string,
  assignedProviderAccountId: string | null,
): boolean {
  if (assignedProviderAccountId !== null) return false
  if (contextType === "order") return status === "READY_FOR_DISPATCH"
  return status === "SUBMITTED"
}
