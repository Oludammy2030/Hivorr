import {
  EP03_NOTIFICATION_EVENT_TYPES,
  type CommerceNotificationEventType,
  type Ep03NotificationEventType,
  type NotificationEventType,
} from "@hivorr/shared"

import {
  COMMERCE_NOTIFICATION_RECIPIENT_ARRAY_FIELDS,
  COMMERCE_NOTIFICATION_RECIPIENT_FIELDS,
  MAXIMUM_NOTIFICATION_ARRAY_RECIPIENTS,
} from "./commerce-notifications"

/**
 * Notification domain rules (EP-03-041, extended by EP-04-043).
 *
 * Recipient accounts come from the server-written outbox event payload only; a
 * client never supplies a recipient. Templates are static PII-free server-
 * rendered copy and may interpolate only a small allowlist of non-PII
 * variables. No notification body, email address, phone number or provider
 * error is logged or written to analytics payloads.
 */
export const NOTIFICATION_TEMPLATE_VARIABLES = [
  "decision",
  "status",
  "startsAt",
  "timezone",
  "outcome",
  "triggerReason",
] as const

export type NotificationTemplateVariable = (typeof NOTIFICATION_TEMPLATE_VARIABLES)[number]

export class NotificationDomainError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "NotificationDomainError"
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g
const VARIABLE_MAX_LENGTH = 120

/**
 * Account-id fields each event type may address. `recipientAccountId` is
 * always accepted first for explicit or single-recipient events.
 *
 * `review.submitted` addresses the reviewer (confirmation) and not the
 * reviewee, preserving the double-blind reveal rule. `review.revealed` and
 * `review.moderated` address both parties. `dispute.opened` and
 * `dispute.updated` address both parties; `clientAccountId` and
 * `professionalAccountId` are accepted as fallbacks for older payload shapes.
 */
const EP03_NOTIFICATION_RECIPIENT_FIELDS: Readonly<
  Record<Ep03NotificationEventType, readonly string[]>
> = {
  "job.application_submitted": ["clientAccountId"],
  "application.decided": ["professionalAccountId"],
  "engagement.created": ["professionalAccountId"],
  "milestone.submitted": ["clientAccountId"],
  "milestone.decided": ["professionalAccountId"],
  "escrow.funded": ["professionalAccountId"],
  "escrow.released": ["clientAccountId", "professionalAccountId"],
  "escrow.refunded": ["clientAccountId"],
  "review.submitted": ["reviewerAccountId"],
  "review.revealed": ["reviewerAccountId", "revieweeAccountId"],
  "review.response_posted": ["reviewerAccountId"],
  "review.moderated": ["reviewerAccountId", "revieweeAccountId"],
  "dispute.opened": [
    "openedByAccountId",
    "respondentAccountId",
    "clientAccountId",
    "professionalAccountId",
    "buyerAccountId",
    "requesterAccountId",
    "sellerAccountId",
    "riderAccountId",
  ],
  "dispute.updated": [
    "openedByAccountId",
    "respondentAccountId",
    "clientAccountId",
    "professionalAccountId",
    "buyerAccountId",
    "requesterAccountId",
    "sellerAccountId",
    "riderAccountId",
  ],
  "message.received": ["recipientAccountId"],
  "appointment.reminder": ["clientAccountId", "professionalAccountId"],
}

/** Every notification event type mapped to its authoritative recipient fields. */
export const NOTIFICATION_RECIPIENT_FIELDS: Readonly<
  Record<NotificationEventType, readonly string[]>
> = {
  ...EP03_NOTIFICATION_RECIPIENT_FIELDS,
  ...COMMERCE_NOTIFICATION_RECIPIENT_FIELDS,
}

export const NOTIFICATION_RECIPIENT_ARRAY_FIELDS: Readonly<
  Partial<Record<NotificationEventType, readonly string[]>>
> = COMMERCE_NOTIFICATION_RECIPIENT_ARRAY_FIELDS

export type { CommerceNotificationEventType, Ep03NotificationEventType }

function payloadRecord(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null
  return payload as Record<string, unknown>
}

function normaliseAccountId(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim().toLowerCase()
  return UUID_PATTERN.test(trimmed) ? trimmed : null
}

export function resolveNotificationRecipients(
  eventType: NotificationEventType,
  payload: unknown,
): readonly string[] {
  const record = payloadRecord(payload)
  if (!record) {
    throw new NotificationDomainError("The notification event payload is invalid.")
  }

  const explicitRecipientAllowed = (EP03_NOTIFICATION_EVENT_TYPES as readonly string[]).includes(
    eventType,
  )
  const fields = [
    ...(explicitRecipientAllowed ? ["recipientAccountId"] : []),
    ...(NOTIFICATION_RECIPIENT_FIELDS[eventType] ?? []),
  ]
  const recipients: string[] = []
  for (const field of fields) {
    const accountId = normaliseAccountId(record[field])
    if (accountId && !recipients.includes(accountId)) recipients.push(accountId)
  }

  for (const field of NOTIFICATION_RECIPIENT_ARRAY_FIELDS[eventType] ?? []) {
    if (!(field in record) || record[field] === undefined) continue
    const value = record[field]
    if (!Array.isArray(value) || value.length > MAXIMUM_NOTIFICATION_ARRAY_RECIPIENTS) {
      throw new NotificationDomainError("The notification recipient list is invalid.")
    }
    for (const entry of value) {
      const accountId = normaliseAccountId(entry)
      if (!accountId) {
        throw new NotificationDomainError("The notification event has an invalid recipient.")
      }
      if (!recipients.includes(accountId)) recipients.push(accountId)
    }
  }

  if (recipients.length === 0) {
    throw new NotificationDomainError("The notification event has no valid recipient.")
  }
  return recipients
}

function stripControlCharacters(value: string): string {
  let cleaned = ""
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    cleaned += code < 32 || code === 127 ? " " : character
  }
  return cleaned
}

function sanitiseVariable(value: unknown): string | null {
  const raw =
    typeof value === "string"
      ? value
      : typeof value === "number" && Number.isFinite(value)
        ? String(value)
        : null
  if (raw === null) return null
  const cleaned = stripControlCharacters(raw)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, VARIABLE_MAX_LENGTH)
  return cleaned.length > 0 ? cleaned : null
}

/** Extracts only allowlisted, non-PII template variables from an event payload. */
export function templateVariablesFromPayload(payload: unknown): Readonly<Record<string, string>> {
  const record = payloadRecord(payload)
  if (!record) return {}
  const variables: Record<string, string> = {}
  for (const name of NOTIFICATION_TEMPLATE_VARIABLES) {
    const value = sanitiseVariable(record[name])
    if (value !== null) variables[name] = value
  }
  return variables
}

/**
 * Renders a versioned template server-side. Only allowlisted placeholders are
 * substituted; unknown, missing or malformed placeholders fail closed rather
 * than echoing untrusted payload content into copy.
 */
export function renderNotificationTemplate(
  template: string,
  variables: Readonly<Record<string, string>>,
): string {
  if (template.trim().length === 0) {
    throw new NotificationDomainError("The notification template is empty.")
  }

  const rendered = template.replace(PLACEHOLDER_PATTERN, (_match, name: string) => {
    if (!(NOTIFICATION_TEMPLATE_VARIABLES as readonly string[]).includes(name)) {
      throw new NotificationDomainError("The notification template uses an unsupported variable.")
    }
    const value = sanitiseVariable(variables[name])
    if (value === null) {
      throw new NotificationDomainError("The notification template variable is missing.")
    }
    return value
  })

  if (rendered.includes("{{") || rendered.includes("}}")) {
    throw new NotificationDomainError("The notification template is malformed.")
  }

  const trimmed = rendered.trim()
  if (trimmed.length === 0) {
    throw new NotificationDomainError("The notification template rendered empty.")
  }
  return trimmed
}
