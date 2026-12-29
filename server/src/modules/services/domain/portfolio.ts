import type { PortfolioItemStatus } from "@hivorr/shared"

import {
  PORTFOLIO_MEDIA_CONTENT_TYPES,
  PORTFOLIO_MEDIA_MAX_BYTES,
  type PortfolioMediaContentType,
} from "@hivorr/shared"

/**
 * Portfolio and public-media rules (EP-03-024, portfolio publication/privacy
 * rule recorded 2026-12-20):
 * - publication gate is the existing `services.service.publish` capability
 *   (active Offer + approved identity + approved trade);
 * - only self-authored title/description/profession and `public-media` images
 *   are allowed; no client identity, contract terms, private messages/evidence
 *   or engagement-derived proof-of-work at launch;
 * - media keys must live under `public-media/portfolio/<accountId>/...`; the
 *   `private-documents` bucket and URLs are never accepted or projected;
 * - DRAFT -> PUBLISHED -> DRAFT (unpublish) and any non-archived -> ARCHIVED;
 *   ARCHIVED is terminal.
 */
export const PORTFOLIO_TRANSITIONS: Readonly<
  Record<PortfolioItemStatus, readonly PortfolioItemStatus[]>
> = {
  DRAFT: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["DRAFT", "ARCHIVED"],
  ARCHIVED: [],
}

export function canTransitionPortfolio(
  from: PortfolioItemStatus,
  to: PortfolioItemStatus,
): boolean {
  return from === to || PORTFOLIO_TRANSITIONS[from].includes(to)
}

export class PortfolioValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PortfolioValidationError"
  }
}

export const PORTFOLIO_TITLE_MAX_LENGTH = 160
export const PORTFOLIO_DESCRIPTION_MAX_LENGTH = 2000
export const PORTFOLIO_MEDIA_KEY_MAX_LENGTH = 512
export const PORTFOLIO_MEDIA_UPLOAD_TTL_SECONDS = 600

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MEDIA_KEY_PATTERN =
  /^public-media\/portfolio\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|jpeg|png|webp)$/i

const SAFE_PUBLIC_MEDIA_KEY_PATTERN = /^public-media\/[A-Za-z0-9][A-Za-z0-9._/-]{0,510}$/

const PRIVATE_REFERENCE_PATTERNS: readonly RegExp[] = [
  /private-documents/i,
  /X-Amz-(?:Signature|Credential|Security-Token|Algorithm)/i,
  /(?:^|[^a-z0-9])(?:verification|services|messaging)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//i,
  /(?:^|[^a-z0-9])services\/disputes\//i,
]

const CONTENT_TYPE_EXTENSIONS: Readonly<Record<PortfolioMediaContentType, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
      return true
    }
  }
  return false
}

export function containsPrivatePortfolioReference(text: string): boolean {
  return PRIVATE_REFERENCE_PATTERNS.some((pattern) => pattern.test(text))
}

export function normalisePortfolioTitle(title: string): string {
  const trimmed = title.trim()
  if (trimmed.length < 1 || trimmed.length > PORTFOLIO_TITLE_MAX_LENGTH) {
    throw new PortfolioValidationError("A portfolio title must be between 1 and 160 characters.")
  }
  if (hasControlCharacters(trimmed)) {
    throw new PortfolioValidationError("The portfolio title contains unsupported characters.")
  }
  if (containsPrivatePortfolioReference(trimmed)) {
    throw new PortfolioValidationError(
      "The portfolio title must not contain private evidence references or storage links.",
    )
  }
  return trimmed
}

export function normalisePortfolioDescription(
  description: string | null | undefined,
): string | null {
  if (description === undefined || description === null) return null
  const trimmed = description.trim()
  if (trimmed.length === 0) return null
  if (trimmed.length > PORTFOLIO_DESCRIPTION_MAX_LENGTH) {
    throw new PortfolioValidationError("The portfolio description is too long.")
  }
  if (hasControlCharacters(trimmed)) {
    throw new PortfolioValidationError("The portfolio description contains unsupported characters.")
  }
  if (containsPrivatePortfolioReference(trimmed)) {
    throw new PortfolioValidationError(
      "The portfolio description must not contain private evidence references or storage links.",
    )
  }
  return trimmed
}

export function normalisePortfolioProfessionId(
  professionId: string | null | undefined,
): string | null {
  if (professionId === undefined || professionId === null) return null
  const trimmed = professionId.trim()
  if (!UUID_PATTERN.test(trimmed)) {
    throw new PortfolioValidationError("The portfolio profession must be a valid identifier.")
  }
  return trimmed
}

/** Broad public-media key guard used by public projections as defense in depth. */
export function isSafePublicMediaKey(value: string): boolean {
  if (value.length === 0 || value.length > PORTFOLIO_MEDIA_KEY_MAX_LENGTH) return false
  if (!SAFE_PUBLIC_MEDIA_KEY_PATTERN.test(value)) return false
  if (value.includes("..") || value.includes("//") || value.includes("\\")) return false
  if (/private-documents/i.test(value)) return false
  return true
}

/** Returns a safe public-media key or null; private/non-public keys never project. */
export function publicPortfolioMediaKey(value: string | null): string | null {
  if (value === null) return null
  return isSafePublicMediaKey(value) ? value : null
}

/** Validates a portfolio media key shape; ownership is checked against the upload registry. */
export function validatePortfolioMediaKey(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  if (
    trimmed.length === 0 ||
    trimmed.length > PORTFOLIO_MEDIA_KEY_MAX_LENGTH ||
    !MEDIA_KEY_PATTERN.test(trimmed) ||
    trimmed.includes("..") ||
    trimmed.includes("//") ||
    trimmed.includes("\\") ||
    /private-documents/i.test(trimmed)
  ) {
    throw new PortfolioValidationError(
      "The portfolio media key must be a public-media image owned by this account.",
    )
  }
  return trimmed
}

export function validatePortfolioMediaUpload(input: {
  readonly contentType: string
  readonly sizeBytes: number
}): {
  readonly contentType: PortfolioMediaContentType
  readonly extension: string
  readonly sizeBytes: number
} {
  const contentType = input.contentType.trim().toLowerCase()
  if (!(PORTFOLIO_MEDIA_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    throw new PortfolioValidationError(
      `Portfolio media must be ${PORTFOLIO_MEDIA_CONTENT_TYPES.join(", ")}.`,
    )
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > PORTFOLIO_MEDIA_MAX_BYTES
  ) {
    throw new PortfolioValidationError(
      `Portfolio media must be between 1 byte and ${PORTFOLIO_MEDIA_MAX_BYTES}.`,
    )
  }
  const typed = contentType as PortfolioMediaContentType
  return {
    contentType: typed,
    extension: CONTENT_TYPE_EXTENSIONS[typed],
    sizeBytes: input.sizeBytes,
  }
}

export function buildPortfolioMediaKey(
  uploadId: string,
  contentType: PortfolioMediaContentType,
): string {
  if (!UUID_PATTERN.test(uploadId)) {
    throw new PortfolioValidationError("The portfolio media key could not be constructed.")
  }
  const key = `public-media/portfolio/${uploadId}.${CONTENT_TYPE_EXTENSIONS[contentType]}`
  return validatePortfolioMediaKey(key)!
}

/** Object key inside the public-media bucket (prefix stripped). */
export function publicMediaObjectKey(mediaKey: string): string {
  if (!isSafePublicMediaKey(mediaKey) || !mediaKey.startsWith("public-media/")) {
    throw new PortfolioValidationError("The portfolio media key is not a public-media key.")
  }
  return mediaKey.slice("public-media/".length)
}
