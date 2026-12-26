import {
  COMMERCE_MESSAGE_THREAD_CONTEXTS,
  MESSAGE_ATTACHMENT_MAX_BYTES,
  MESSAGE_BODY_MAX_LENGTH,
  MESSAGE_THREAD_CONTEXTS,
  type CommerceMessageThreadContext,
  type MessageThreadContext,
} from "@hivorr/shared"

import { EVIDENCE_CONTENT_TYPES, isAllowedEvidenceContentType } from "../profile"

/**
 * Messaging domain rules (EP-03-040, G0-05/G0-08 recorded 2026-12-20).
 *
 * Encryption scope: transport encryption (TLS) and encrypted storage at rest;
 * server-side access is retained for scanning and abuse handling. No end-to-end
 * encryption is implemented or claimed. Attachments are private-documents
 * references only; content is never projected with object keys or URLs.
 */
export const MESSAGE_BODY_MIN_LENGTH = 1
export const ATTACHMENT_FILE_NAME_MAX_LENGTH = 255

export class MessagingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MessagingValidationError"
  }
}

export function isMessageContext(value: string): value is MessageThreadContext {
  return (MESSAGE_THREAD_CONTEXTS as readonly string[]).includes(value)
}

export function isCommerceMessageContext(value: string): value is CommerceMessageThreadContext {
  return (COMMERCE_MESSAGE_THREAD_CONTEXTS as readonly string[]).includes(value)
}

function hasControlCharacters(value: string, allowWhitespace: boolean): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code === 127) return true
    if (code < 32) {
      if (allowWhitespace && (code === 9 || code === 10 || code === 13)) continue
      return true
    }
  }
  return false
}

export function normaliseMessageBody(body: string): string {
  const trimmed = body.trim()
  if (trimmed.length < MESSAGE_BODY_MIN_LENGTH || trimmed.length > MESSAGE_BODY_MAX_LENGTH) {
    throw new MessagingValidationError("A message body must be between 1 and 4000 characters.")
  }
  if (hasControlCharacters(trimmed, true)) {
    throw new MessagingValidationError("The message body contains unsupported characters.")
  }
  return trimmed
}

export function normaliseAttachmentFileName(fileName: string): string {
  const trimmed = fileName.trim()
  if (trimmed.length < 1 || trimmed.length > ATTACHMENT_FILE_NAME_MAX_LENGTH) {
    throw new MessagingValidationError("An attachment file name must be 1 to 255 characters.")
  }
  if (hasControlCharacters(trimmed, false)) {
    throw new MessagingValidationError("The attachment file name contains unsupported characters.")
  }
  if (trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..")) {
    throw new MessagingValidationError("The attachment file name must not contain a path.")
  }
  return trimmed
}

export interface AttachmentFileInput {
  readonly fileName: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

export interface NormalisedAttachmentFile {
  readonly fileName: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

const SHA256_PATTERN = /^[a-f0-9]{64}$/

export function validateAttachmentFile(input: AttachmentFileInput): NormalisedAttachmentFile {
  const fileName = normaliseAttachmentFileName(input.fileName)
  const contentType = input.contentType.trim().toLowerCase()
  if (!isAllowedEvidenceContentType(contentType)) {
    throw new MessagingValidationError(`Attachments must be ${EVIDENCE_CONTENT_TYPES.join(", ")}.`)
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > MESSAGE_ATTACHMENT_MAX_BYTES
  ) {
    throw new MessagingValidationError(
      `An attachment must be between 1 byte and ${MESSAGE_ATTACHMENT_MAX_BYTES}.`,
    )
  }
  if (!SHA256_PATTERN.test(input.sha256)) {
    throw new MessagingValidationError(
      "The attachment SHA-256 must be 64 lowercase hex characters.",
    )
  }
  return {
    fileName,
    contentType,
    sizeBytes: input.sizeBytes,
    sha256: input.sha256,
  }
}

/** Forces downloads rather than inline rendering of untrusted attachments. */
export function attachmentContentDisposition(fileName: string): string {
  const safe = fileName.replace(/["\\\r\n]/g, "_")
  return `attachment; filename="${safe}"`
}
