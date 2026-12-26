import type { SessionResponse } from "@hivorr/api-client"
import {
  FINANCIALLY_ELIGIBLE_KYC_TIERS,
  PROOF_OF_DELIVERY_MAX_BYTES,
  denialFor,
  type ActivityActivationState,
  type ActivityId,
  type Delivery,
  type DenialCopy,
  type EarningsWithdrawalReasonCode,
  type LaneStatus,
  type ProofOfDeliveryEvidence,
  type ProviderAvailabilityState,
  type ProviderTransportType,
  type RiderEarningsEntry,
  type VerificationState,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"

/**
 * Shared Logistics provider helpers (EP-04-053).
 *
 * These helpers only shape server-returned values for presentation and build
 * strict request payloads. No distance, ranking, fee, payout or earnings
 * arithmetic lives here; the server remains authoritative.
 */
export interface LogisticsActivityEntry {
  readonly id: ActivityId
  readonly state: ActivityActivationState | "INACTIVE"
}

export interface LogisticsPayoutAccount {
  readonly id: string
  readonly bankCode: string
  readonly bankName: string
  readonly accountName: string
  readonly accountNumberMasked: string
  readonly state: "pending" | "verified" | "rejected" | "disabled"
  readonly boundAt: string | null
  readonly createdAt: string
}

export interface LogisticsAccess {
  readonly activityState: ActivityActivationState | "INACTIVE"
  readonly activityActive: boolean
  readonly identityLaneState: VerificationState | undefined
  readonly logisticsLaneState: VerificationState | undefined
  readonly identityApproved: boolean
  readonly logisticsApproved: boolean
  readonly kycEligible: boolean
  readonly hasVerifiedPayout: boolean
  readonly canBrowsePool: boolean
  readonly canAccept: boolean
  readonly canProgress: boolean
  readonly canComplete: boolean
  readonly canEarnings: boolean
  /** G0-09: existing assignments remain operable after Provide logistics deactivation. */
  readonly canContinueObligations: boolean
}

export function logisticsAccessFrom(
  session: SessionResponse,
  lanes: readonly Pick<LaneStatus, "lane" | "state">[],
  payoutAccounts: readonly Pick<LogisticsPayoutAccount, "state">[] = [],
): LogisticsAccess {
  const activity = session.activities.find((entry) => entry.id === "logistics.provide")
  const activityState = activity?.state ?? "INACTIVE"
  const identityLaneState = lanes.find((lane) => lane.lane === "identity")?.state
  const logisticsLaneState = lanes.find((lane) => lane.lane === "logistics")?.state
  const identityApproved = identityLaneState === "APPROVED"
  const logisticsApproved = logisticsLaneState === "APPROVED"
  const kycEligible = (FINANCIALLY_ELIGIBLE_KYC_TIERS as readonly string[]).includes(
    session.kycTier,
  )
  const hasVerifiedPayout = payoutAccounts.some((account) => account.state === "verified")
  const activityActive = activityState === "ACTIVE"
  const canBrowsePool =
    session.capabilities.includes("logistics.pool.browse") &&
    activityActive &&
    identityApproved &&
    logisticsApproved &&
    kycEligible
  const canContinueObligations = identityApproved && logisticsApproved
  return {
    activityState,
    activityActive,
    identityLaneState,
    logisticsLaneState,
    identityApproved,
    logisticsApproved,
    kycEligible,
    hasVerifiedPayout,
    canBrowsePool,
    canAccept:
      canBrowsePool &&
      hasVerifiedPayout &&
      session.capabilities.includes("logistics.assignment.accept"),
    canProgress: canContinueObligations,
    canComplete: canContinueObligations,
    canEarnings: session.capabilities.includes("logistics.earnings.receive"),
    canContinueObligations,
  }
}

export function logisticsActivityTitle(access: LogisticsAccess): string {
  if (access.activityState === "RESTRICTED") return "Provide logistics activity is restricted"
  if (access.activityState === "SUSPENDED") return "Provide logistics activity is suspended"
  return "Provide logistics activity is not active"
}

export function logisticsAccessDenials(access: LogisticsAccess): readonly DenialCopy[] {
  const denials: DenialCopy[] = []
  if (!access.activityActive) {
    denials.push({
      title: logisticsActivityTitle(access),
      explanation:
        access.activityState === "INACTIVE"
          ? "Activate Provide logistics in Activities before browsing dispatch details, accepting assignments or managing provider availability."
          : "Review the current status in Activities. New dispatch details and accept controls remain blocked while the activity is restricted or suspended.",
      action: { label: "Manage activities", to: "/activities" },
    })
  }
  if (!access.identityApproved || !access.logisticsApproved) {
    const missing = [
      access.identityApproved ? undefined : "identity",
      access.logisticsApproved ? undefined : "logistics",
    ].filter((value): value is string => value !== undefined)
    denials.push({
      title: "Verification needed first",
      explanation: `${missing.join(" and ")} verification must be approved before dispatch details or accept controls are shown.`,
      action: { label: "Go to verification", to: "/verification" },
    })
  }
  if (!access.kycEligible) {
    denials.push(denialFor("KYC_REQUIRED"))
  }
  if (!access.hasVerifiedPayout) {
    denials.push(denialFor("PAYOUT_ACCOUNT_REQUIRED"))
  }
  return denials
}

export function payoutAccountLabel(account: LogisticsPayoutAccount): string {
  return `${account.bankName} · ${account.accountNumberMasked}`
}

export function nextIdempotencyKey(existing: string | null, generate: () => string): string {
  return existing ?? generate()
}

export function riderEarningsNextCursor(
  entries: readonly RiderEarningsEntry[],
  pageSize = 50,
): { readonly before: string; readonly beforeId: string } | undefined {
  if (entries.length < pageSize) return undefined
  const last = entries[entries.length - 1]
  return last ? { before: last.releasedAt, beforeId: last.settlementId } : undefined
}

export type LogisticsPeriod = "7d" | "30d" | "90d"

export const LOGISTICS_PERIODS: readonly {
  readonly value: LogisticsPeriod
  readonly label: string
  readonly days: number
}[] = [
  { value: "7d", label: "7 days", days: 7 },
  { value: "30d", label: "30 days", days: 30 },
  { value: "90d", label: "90 days", days: 90 },
]

export function logisticsPeriodBounds(
  period: LogisticsPeriod,
  anchor: Date,
): { readonly from: string; readonly to: string } {
  const selected =
    LOGISTICS_PERIODS.find((entry) => entry.value === period) ?? LOGISTICS_PERIODS[1]!
  const to = anchor.toISOString()
  const from = new Date(anchor.getTime() - selected.days * 24 * 60 * 60 * 1000).toISOString()
  return { from, to }
}

export const RIDER_WITHDRAWAL_REASON_COPY: Readonly<
  Record<EarningsWithdrawalReasonCode, DenialCopy>
> = {
  ACCOUNT_INACTIVE: {
    title: "Your account is not active",
    explanation:
      "Withdrawals stay closed while your account is inactive. Contact support for help.",
  },
  ACTIVITY_INACTIVE: {
    title: "Provide logistics is not active",
    explanation:
      "Activate Provide logistics before withdrawing rider earnings. Existing earnings stay recorded.",
    action: { label: "Manage activities", to: "/activities" },
  },
  IDENTITY_NOT_APPROVED: {
    title: "Identity verification is not approved",
    explanation: "Approve your identity lane before withdrawing rider earnings.",
    action: { label: "Open verification", to: "/verification" },
  },
  LANE_NOT_APPROVED: {
    title: "Logistics verification is not approved",
    explanation: "Approve the logistics lane before withdrawing rider earnings.",
    action: { label: "Open verification", to: "/verification" },
  },
  KYC_REQUIRED: {
    title: "Raise your identity tier first",
    explanation: "Rider withdrawals open at tier 1 or higher.",
    action: { label: "Verify your identity", to: "/verification" },
  },
  PAYOUT_ACCOUNT_REQUIRED: {
    title: "Add a verified payout account",
    explanation: "Add and verify a payout account in the shared Wallet before withdrawing.",
    action: { label: "Open wallet", to: "/wallet" },
  },
  INSUFFICIENT_FUNDS: {
    title: "No withdrawable balance yet",
    explanation: "Released rider earnings appear in the withdrawable balance after settlement.",
  },
  LIMIT_NOT_CONFIGURED: {
    title: "Withdrawal limits are not configured",
    explanation:
      "No approved withdrawal limit applies to this account yet, so nothing was requested.",
  },
}

export const PROOF_OF_DELIVERY_MAX_FILES = 5
export const PROOF_OF_DELIVERY_CONTENT_TYPES = ["image/jpeg", "image/png"] as const

export function validateProofFiles(files: readonly File[], existingCount = 0): string | undefined {
  if (existingCount + files.length > PROOF_OF_DELIVERY_MAX_FILES) {
    return `At most ${PROOF_OF_DELIVERY_MAX_FILES} proof-of-delivery photos are allowed per delivery.`
  }
  for (const file of files) {
    if (!(PROOF_OF_DELIVERY_CONTENT_TYPES as readonly string[]).includes(file.type)) {
      return "Choose JPEG or PNG proof-of-delivery photos only."
    }
    if (file.size > PROOF_OF_DELIVERY_MAX_BYTES) {
      return "Choose proof-of-delivery photos no larger than 25 MiB."
    }
  }
  return undefined
}

/** Only server-issued HTTPS storage URLs may reach fetch/window.open. */
export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:"
  } catch {
    return false
  }
}

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

export interface ProofUploadOutcome {
  readonly evidenceId?: string
  readonly denial?: DenialCopy
}

/**
 * Upload one proof-of-delivery photo through the server-issued private-documents
 * pre-signed flow only. The browser never constructs an object key, bucket URL
 * or public link; it PUTs to the server-issued upload URL and returns only the
 * server evidence id, then the proof view reports scan state.
 */
export async function uploadProofOfDeliveryFile(
  deliveryId: string,
  file: File,
): Promise<ProofUploadOutcome> {
  if (!(PROOF_OF_DELIVERY_CONTENT_TYPES as readonly string[]).includes(file.type)) {
    return { denial: denialFor("VALIDATION_FAILED", "Choose a JPEG or PNG photo.") }
  }
  if (file.size > PROOF_OF_DELIVERY_MAX_BYTES) {
    return { denial: denialFor("VALIDATION_FAILED", "Choose a photo no larger than 25 MiB.") }
  }
  try {
    const sha256 = await sha256Hex(file)
    const declared = expectResult(
      await apiClient.uploadProofOfDelivery(
        { id: deliveryId },
        {
          contentType: file.type as (typeof PROOF_OF_DELIVERY_CONTENT_TYPES)[number],
          sizeBytes: file.size,
          sha256,
        },
      ),
    ) as unknown as {
      readonly evidenceId: string
      readonly uploadUrl: string
      readonly headers: Record<string, string>
      readonly expiresAt: string
      readonly scanState: "PENDING"
    }
    if (!isHttpsUrl(declared.uploadUrl)) {
      return {
        denial: denialFor(
          "VALIDATION_FAILED",
          "Private evidence storage returned an invalid upload URL.",
        ),
      }
    }
    const response = await fetch(declared.uploadUrl, {
      method: "PUT",
      headers: declared.headers,
      body: file,
    })
    if (!response.ok) {
      return {
        denial: denialFor(
          "VALIDATION_FAILED",
          `Private evidence storage refused the upload (${response.status}).`,
        ),
      }
    }
    return { evidenceId: declared.evidenceId }
  } catch (error) {
    return { denial: denialFrom(error) }
  }
}

export interface SignedProofOutcome {
  readonly expiresAt?: string
  readonly denial?: DenialCopy
}

/**
 * Issue a short-lived signed private-documents read for CLEAN evidence and open
 * it without putting the signed URL into the DOM or logs.
 */
export async function openSignedProof(
  deliveryId: string,
  evidenceId: string,
): Promise<SignedProofOutcome> {
  try {
    const read = expectResult(
      await apiClient.readProofOfDelivery({ id: deliveryId, evidenceId }),
    ) as unknown as { readonly url: string; readonly expiresAt: string }
    if (!isHttpsUrl(read.url)) {
      return {
        denial: denialFor(
          "VALIDATION_FAILED",
          "Private evidence storage returned an invalid read URL.",
        ),
      }
    }
    if (typeof window !== "undefined" && typeof window.open === "function") {
      window.open(read.url, "_blank", "noopener,noreferrer")
    }
    return { expiresAt: read.expiresAt }
  } catch (error) {
    return { denial: denialFrom(error) }
  }
}

export function cleanProofEvidence(
  evidence: readonly ProofOfDeliveryEvidence[],
): readonly ProofOfDeliveryEvidence[] {
  return evidence.filter((entry) => entry.scanState === "CLEAN")
}

export type NextDeliveryAction =
  | {
      readonly kind: "progress"
      readonly action: "PICK_UP" | "START_TRANSIT" | "ARRIVE"
      readonly stopId?: string
      readonly label: string
    }
  | { readonly kind: "complete_stop"; readonly stopId: string; readonly label: string }
  | { readonly kind: "complete_delivery"; readonly label: string }
  | { readonly kind: "none"; readonly label: string }

/**
 * Presentation mapping from the server delivery state to the next rider action.
 * The server remains authoritative for every transition; this helper never
 * invents a state or computes progress.
 */
export function nextDeliveryAction(delivery: Delivery): NextDeliveryAction {
  if (delivery.status === "ASSIGNED") {
    return { kind: "progress", action: "PICK_UP", label: "Confirm pickup" }
  }
  const nextStop = delivery.stops.find((stop) => stop.status !== "COMPLETED")
  if (delivery.status === "PICKED_UP") {
    const pickup = delivery.stops.find((stop) => stop.sequence === 1)
    if (pickup?.status === "ARRIVED") {
      return { kind: "complete_stop", stopId: pickup.id, label: "Complete pickup stop" }
    }
    if (pickup?.status === "COMPLETED") {
      return { kind: "progress", action: "START_TRANSIT", label: "Start transit" }
    }
  }
  if (delivery.status === "IN_TRANSIT" && nextStop) {
    return {
      kind: "progress",
      action: "ARRIVE",
      stopId: nextStop.id,
      label: `Arrive at ${nextStop.label}`,
    }
  }
  if (delivery.status === "ARRIVED") {
    if (!nextStop) {
      return { kind: "complete_delivery", label: "Complete delivery" }
    }
    if (nextStop.status === "ARRIVED") {
      return {
        kind: "complete_stop",
        stopId: nextStop.id,
        label: `Complete stop ${nextStop.label}`,
      }
    }
    if (nextStop.status === "PENDING") {
      return { kind: "progress", action: "START_TRANSIT", label: "Start transit to next stop" }
    }
  }
  return { kind: "none", label: "No rider action is available" }
}

export function isConfirmationCodeFormat(value: string): boolean {
  return /^\d{6}$/.test(value.trim())
}

export const PROVIDER_TRANSPORT_LABELS: Readonly<Record<ProviderTransportType, string>> = {
  MOTORCYCLE: "Motorcycle",
  BICYCLE: "Bicycle",
  CAR: "Car",
  VAN: "Van",
  TRUCK: "Truck",
  OTHER: "Other",
}

export const PROVIDER_AVAILABILITY_LABELS: Readonly<Record<ProviderAvailabilityState, string>> = {
  AVAILABLE: "Available",
  BUSY: "Busy",
  OFFLINE: "Offline",
}
