import { z } from "zod"

import { paginationQuerySchema } from "./pagination.js"
import { evidenceScanStateSchema } from "./verification.js"

/**
 * Messaging and notification vocabulary (EP-03).
 *
 * Threads are scoped to a context and readable only by participants; the
 * participant check lives in the service layer and RLS, not in this contract.
 * Attachments are private storage references: the public shape never carries an
 * object key or a public URL. Encryption scope follows the G0-05 decision and
 * is not claimed by this module.
 */
export const MESSAGE_THREAD_CONTEXTS = ["job", "engagement", "milestone", "dispute"] as const

export type MessageThreadContext = (typeof MESSAGE_THREAD_CONTEXTS)[number]

/**
 * G0-05 (2026-12-20): transport encryption (TLS) and encrypted storage at
 * rest; server-side access is retained for scanning and abuse handling. No
 * end-to-end encryption is implemented or claimed at launch.
 */
export const MESSAGING_ENCRYPTION_SCOPE = "transport_and_storage_at_rest" as const
export const MESSAGING_E2E_ENCRYPTION_CLAIMED = false as const

export const MESSAGE_BODY_MAX_LENGTH = 4000
export const MESSAGE_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024

export const NOTIFICATION_EVENT_TYPES = [
  "job.application_submitted",
  "application.decided",
  "engagement.created",
  "milestone.submitted",
  "milestone.decided",
  "escrow.funded",
  "escrow.released",
  "escrow.refunded",
  "review.submitted",
  "review.revealed",
  "review.response_posted",
  "review.moderated",
  "dispute.opened",
  "dispute.updated",
  "message.received",
  "appointment.reminder",
] as const

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number]

export const NOTIFICATION_CHANNELS = ["in_app", "email", "sms"] as const

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number]

export const NOTIFICATION_DELIVERY_STATUSES = ["PENDING", "SENT", "FAILED"] as const

export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number]

export const messageThreadContextSchema = z.enum(MESSAGE_THREAD_CONTEXTS)
export const notificationEventTypeSchema = z.enum(NOTIFICATION_EVENT_TYPES)
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS)
export const notificationDeliveryStatusSchema = z.enum(NOTIFICATION_DELIVERY_STATUSES)

export const messageThreadSchema = z.strictObject({
  id: z.string().uuid(),
  contextType: messageThreadContextSchema,
  contextId: z.string().uuid(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

export type MessageThread = z.infer<typeof messageThreadSchema>

export const threadParticipantSchema = z.strictObject({
  threadId: z.string().uuid(),
  accountId: z.string().uuid(),
  joinedAt: z.string().datetime(),
})

export type ThreadParticipant = z.infer<typeof threadParticipantSchema>

export const messageSchema = z.strictObject({
  id: z.string().uuid(),
  threadId: z.string().uuid(),
  senderAccountId: z.string().uuid(),
  body: z.string().min(1).max(MESSAGE_BODY_MAX_LENGTH),
  createdAt: z.string().datetime(),
})

export type Message = z.infer<typeof messageSchema>

export const messageReadStateSchema = z.strictObject({
  threadId: z.string().uuid(),
  accountId: z.string().uuid(),
  lastReadMessageId: z.string().uuid().nullable(),
  lastReadAt: z.string().datetime().nullable(),
})

export type MessageReadState = z.infer<typeof messageReadStateSchema>

/** Private attachment metadata; object keys and public URLs are never projected. */
export const messageAttachmentSchema = z.strictObject({
  id: z.string().uuid(),
  messageId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(3).max(120),
  sizeBytes: z.number().int().positive().max(MESSAGE_ATTACHMENT_MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  scanState: evidenceScanStateSchema,
  createdAt: z.string().datetime(),
})

export type MessageAttachment = z.infer<typeof messageAttachmentSchema>

/** Pre-signed private attachment upload; object key and bucket are server-owned. */
export const messageAttachmentUploadSchema = z.strictObject({
  attachmentId: z.string().uuid(),
  uploadUrl: z.string().min(1),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string().datetime(),
  scanState: evidenceScanStateSchema,
})

export type MessageAttachmentUpload = z.infer<typeof messageAttachmentUploadSchema>

/** Short-lived signed private attachment read; only CLEAN attachments are served. */
export const messageAttachmentReadSchema = z.strictObject({
  url: z.string().min(1),
  expiresAt: z.string().datetime(),
})

export type MessageAttachmentRead = z.infer<typeof messageAttachmentReadSchema>

/** Participants are derived from the context server-side; never supplied here. */
export const createMessageThreadRequest = z.strictObject({
  contextType: messageThreadContextSchema,
  contextId: z.string().uuid(),
})

export type CreateMessageThreadRequest = z.infer<typeof createMessageThreadRequest>

export const sendMessageRequest = z.strictObject({
  body: z.string().min(1).max(MESSAGE_BODY_MAX_LENGTH),
})

export type SendMessageRequest = z.infer<typeof sendMessageRequest>

export const createMessageAttachmentRequest = z.strictObject({
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(3).max(120),
  sizeBytes: z.number().int().positive().max(MESSAGE_ATTACHMENT_MAX_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
})

export type CreateMessageAttachmentRequest = z.infer<typeof createMessageAttachmentRequest>

export const markThreadReadRequest = z.strictObject({
  lastReadMessageId: z.string().uuid(),
})

export type MarkThreadReadRequest = z.infer<typeof markThreadReadRequest>

export const notificationSchema = z.strictObject({
  id: z.string().uuid(),
  recipientAccountId: z.string().uuid(),
  eventType: notificationEventTypeSchema,
  templateKey: z.string().min(1).max(80),
  templateVersion: z.number().int().positive(),
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(4000),
  readAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
})

export type Notification = z.infer<typeof notificationSchema>

export const notificationDeliveryAttemptSchema = z.strictObject({
  id: z.string().uuid(),
  notificationId: z.string().uuid(),
  channel: notificationChannelSchema,
  status: notificationDeliveryStatusSchema,
  attemptNumber: z.number().int().positive(),
  providerReference: z.string().max(120).nullable(),
  failureCode: z.string().max(64).nullable(),
  attemptedAt: z.string().datetime(),
})

export type NotificationDeliveryAttempt = z.infer<typeof notificationDeliveryAttemptSchema>

export const notificationTemplateSchema = z.strictObject({
  key: z.string().min(1).max(80),
  version: z.number().int().positive(),
  channel: notificationChannelSchema,
  subject: z.string().max(200).nullable(),
  bodyTemplate: z.string().min(1).max(10000),
  createdAt: z.string().datetime(),
})

export type NotificationTemplate = z.infer<typeof notificationTemplateSchema>

/** Cursor-paginated own-notification feed; no PII beyond the notification record. */
export const notificationListQuerySchema = paginationQuerySchema

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>

export const notificationPageSchema = z.strictObject({
  data: z.array(notificationSchema),
  page: z.strictObject({
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
})

export type NotificationPage = z.infer<typeof notificationPageSchema>

export function isMessageThreadContext(value: string): value is MessageThreadContext {
  return (MESSAGE_THREAD_CONTEXTS as readonly string[]).includes(value)
}
