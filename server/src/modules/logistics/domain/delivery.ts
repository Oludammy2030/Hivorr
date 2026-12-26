import {
  PROOF_OF_DELIVERY_MAX_BYTES,
  PROOF_OF_DELIVERY_PHOTO_CONTENT_TYPES,
  type DeliveryLegStatus,
  type DeliveryProgressAction,
  type DeliveryStatus,
  type DeliveryStopStatus,
} from "@hivorr/shared"

import {
  LogisticsValidationError,
  containsControlCharacters,
  containsPrivateReference,
  isUuid,
} from "./logistics"

/**
 * Pure logistics delivery domain rules (EP-04-021, D-04-11 photo rules).
 *
 * Mirrors the database transition tables and validation in the additive
 * delivery migration. No I/O, clock, formatting, money arithmetic or client
 * authority lives here. D-04-11 requires JPEG/PNG proof photos only (1-5) and
 * a keyed confirmation code verified by the delivery service.
 */
export const DELIVERY_TRANSITIONS: Readonly<Record<DeliveryStatus, readonly DeliveryStatus[]>> = {
  ASSIGNED: ["PICKED_UP", "FAILED", "CANCELLED"],
  PICKED_UP: ["IN_TRANSIT", "FAILED", "CANCELLED"],
  IN_TRANSIT: ["ARRIVED", "FAILED", "CANCELLED"],
  ARRIVED: ["IN_TRANSIT", "DELIVERED", "FAILED", "CANCELLED"],
  DELIVERED: [],
  FAILED: [],
  CANCELLED: [],
}

export const DELIVERY_STOP_TRANSITIONS: Readonly<
  Record<DeliveryStopStatus, readonly DeliveryStopStatus[]>
> = {
  PENDING: ["ARRIVED", "FAILED", "CANCELLED"],
  ARRIVED: ["COMPLETED", "FAILED", "CANCELLED"],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
}

export const DELIVERY_LEG_TRANSITIONS: Readonly<
  Record<DeliveryLegStatus, readonly DeliveryLegStatus[]>
> = {
  PENDING: ["IN_PROGRESS"],
  IN_PROGRESS: ["COMPLETED", "FAILED", "CANCELLED"],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
}

const DELIVERY_TERMINAL_STATUSES: readonly DeliveryStatus[] = ["DELIVERED", "FAILED", "CANCELLED"]

export function canTransitionDelivery(from: DeliveryStatus, to: DeliveryStatus): boolean {
  return DELIVERY_TRANSITIONS[from].includes(to)
}

export function canTransitionDeliveryStop(
  from: DeliveryStopStatus,
  to: DeliveryStopStatus,
): boolean {
  return DELIVERY_STOP_TRANSITIONS[from].includes(to)
}

export function canTransitionDeliveryLeg(from: DeliveryLegStatus, to: DeliveryLegStatus): boolean {
  return DELIVERY_LEG_TRANSITIONS[from].includes(to)
}

export function isTerminalDeliveryStatus(status: DeliveryStatus): boolean {
  return DELIVERY_TERMINAL_STATUSES.includes(status)
}

export function progressActionTarget(action: DeliveryProgressAction): DeliveryStatus {
  switch (action) {
    case "PICK_UP":
      return "PICKED_UP"
    case "START_TRANSIT":
      return "IN_TRANSIT"
    case "ARRIVE":
      return "ARRIVED"
  }
}

const PROOF_CONTENT_TYPE_PATTERN = /^[a-z0-9][a-z0-9.+-]{0,60}\/[a-z0-9][a-z0-9.+-]{0,60}$/i
const SHA256_PATTERN = /^[a-f0-9]{64}$/

export interface NormalisedProofOfDeliveryFile {
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

/**
 * Validates the declared private proof-of-delivery photo metadata under D-04-11
 * (private-documents, JPEG/PNG only, bounded bytes, SHA-256). No client object
 * key, bucket or URL exists.
 */
export function validateProofOfDeliveryFile(input: {
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}): NormalisedProofOfDeliveryFile {
  const contentType = input.contentType.trim().toLowerCase()
  if (!PROOF_CONTENT_TYPE_PATTERN.test(contentType)) {
    throw new LogisticsValidationError("The proof-of-delivery content type is not a media type.")
  }
  if (!(PROOF_OF_DELIVERY_PHOTO_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    throw new LogisticsValidationError("Proof-of-delivery evidence must be a JPEG or PNG photo.")
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > PROOF_OF_DELIVERY_MAX_BYTES
  ) {
    throw new LogisticsValidationError(
      `A proof-of-delivery file must be between 1 byte and ${PROOF_OF_DELIVERY_MAX_BYTES}.`,
    )
  }
  if (!SHA256_PATTERN.test(input.sha256)) {
    throw new LogisticsValidationError(
      "The proof-of-delivery SHA-256 must be 64 lowercase hex characters.",
    )
  }
  return {
    contentType,
    sizeBytes: input.sizeBytes,
    sha256: input.sha256,
  }
}

/**
 * Safe stop labels are area/label text only; never exact addresses, contacts,
 * controls or private object/signed URL references. Defaults reserve neutral
 * labels for exceptional missing request areas rather than guessing one.
 */
export function normaliseDeliveryStopLabel(
  value: string | null | undefined,
  fallback: "Pickup" | "Drop-off",
): string {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim().slice(0, 160)
  if (
    trimmed.length < 1 ||
    containsControlCharacters(trimmed) ||
    containsPrivateReference(trimmed)
  ) {
    return fallback
  }
  return trimmed
}

export function normaliseProofNote(value: string | undefined): string | null {
  if (value === undefined) return null
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  if (trimmed.length > 1000) {
    throw new LogisticsValidationError(
      "The proof-of-delivery note must be at most 1000 characters.",
    )
  }
  if (containsControlCharacters(trimmed)) {
    throw new LogisticsValidationError(
      "The proof-of-delivery note contains unsupported characters.",
    )
  }
  if (containsPrivateReference(trimmed)) {
    throw new LogisticsValidationError(
      "The proof-of-delivery note must not contain private evidence references or signed links.",
    )
  }
  return trimmed
}

/** Cursor for the participant tracking list is the last returned event id. */
export function parseTrackingEventCursor(cursor: string | undefined): string | null {
  if (cursor === undefined) return null
  const trimmed = cursor.trim()
  if (!isUuid(trimmed)) {
    throw new LogisticsValidationError("The tracking event cursor is invalid.")
  }
  return trimmed
}
