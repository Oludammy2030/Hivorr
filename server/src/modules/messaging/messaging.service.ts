import { randomUUID } from "node:crypto"

import { Inject, Injectable } from "@nestjs/common"
import type {
  CommerceMessageThreadContext,
  EnvironmentId,
  Message,
  MessageAttachment,
  MessageAttachmentRead,
  MessageAttachmentUpload,
  MessageReadState,
  MessageThread,
  MessageThreadContext,
  PortalId,
} from "@hivorr/shared"
import { MESSAGING_E2E_ENCRYPTION_CLAIMED, MESSAGING_ENCRYPTION_SCOPE } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { IDEMPOTENCY_KEY_TTL_MS } from "../../common/idempotency"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import { OBJECT_STORAGE, type ObjectStorage } from "../../integrations/storage"
import { DisputeService } from "../admin"
import { appendAudit, appendOutbox, claimIdempotency, completeIdempotency } from "../platform"
import { resolveServicesMessagingContextInTransaction } from "../services"
import { resolveCommerceMessagingContextInTransaction } from "./commerce-context"
import {
  MessagingValidationError,
  attachmentContentDisposition,
  isCommerceMessageContext,
  isMessageContext,
  normaliseMessageBody,
  validateAttachmentFile,
} from "./domain"
import { mapMessagingError } from "./errors"

export interface MessagingContext {
  readonly audience: PortalId
  readonly environment: EnvironmentId
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
}

export interface MessagingActor {
  readonly accountId: string
  readonly userId: string
  readonly context: MessagingContext
}

export interface CreateThreadInput extends MessagingActor {
  readonly contextType: MessageThreadContext
  readonly contextId: string
}

export interface ThreadInput extends MessagingActor {
  readonly threadId: string
}

export interface SendMessageInput extends MessagingActor {
  readonly threadId: string
  readonly body: string
  readonly idempotencyKey: string
  readonly requestHash: string
}

export interface MarkThreadReadInput extends MessagingActor {
  readonly threadId: string
  readonly lastReadMessageId: string
}

export interface BeginAttachmentUploadInput extends MessagingActor {
  readonly messageId: string
  readonly fileName: string
  readonly contentType: string
  readonly sizeBytes: number
  readonly sha256: string
}

export interface MessageInput extends MessagingActor {
  readonly messageId: string
}

export interface ReadAttachmentInput extends MessagingActor {
  readonly messageId: string
  readonly attachmentId: string
}

/** Declared audit actions for messaging mutations (EP-03-040, EP-04-042). */
export const MESSAGING_AUDIT_ACTIONS = {
  threadCreated: "messaging.thread_created",
  threadParticipantsSynced: "messaging.thread_participants_synced",
  messageSent: "messaging.message_sent",
  threadReadMarked: "messaging.thread_read_marked",
  attachmentUploadGranted: "messaging.attachment_upload_granted",
  attachmentReadGranted: "messaging.attachment_read_granted",
} as const

export const MESSAGE_SEND_IDEMPOTENCY_SCOPE = "messaging.message.send"
export const MESSAGE_ATTACHMENT_UPLOAD_TTL_SECONDS = 600
export const MESSAGE_ATTACHMENT_READ_TTL_SECONDS = 300

/** Explicitly exposes the recorded G0-05 encryption position for documentation/tests. */
export const MESSAGING_ENCRYPTION_POSITION = {
  scope: MESSAGING_ENCRYPTION_SCOPE,
  endToEndEncryptionClaimed: MESSAGING_E2E_ENCRYPTION_CLAIMED,
} as const

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const THREAD_COLUMNS = `t.id, t.context_type, t.context_id, t.created_at, t.updated_at`
const MESSAGE_COLUMNS = `m.id, m.thread_id, m.sender_account_id, m.body, m.created_at`

interface ThreadRow {
  id: string
  context_type: MessageThreadContext
  context_id: string
  created_at: string | Date
  updated_at: string | Date
}

interface CommerceThreadSyncRow extends ThreadRow {
  participants_changed: boolean
  previous_participant_count: number
  participant_count: number
}

interface ClaimCommerceThreadRow extends CommerceThreadSyncRow {
  created: boolean
}

interface MessageRow {
  id: string
  thread_id: string
  sender_account_id: string
  body: string
  created_at: string | Date
}

interface MessageContextRow extends MessageRow {
  context_type: MessageThreadContext
  context_id: string
}

interface ReadStateRow {
  thread_id: string
  account_id: string
  last_read_message_id: string | null
  last_read_at: string | Date | null
}

interface AttachmentRow {
  id: string
  message_id: string
  file_name: string
  content_type: string
  size_bytes: number | string
  sha256: string
  scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
  created_at: string | Date
}

interface AttachmentReadRow {
  object_key: string
  file_name: string
  content_type: string
  scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toThread(row: ThreadRow): MessageThread {
  return {
    id: row.id,
    contextType: row.context_type,
    contextId: row.context_id,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    threadId: row.thread_id,
    senderAccountId: row.sender_account_id,
    body: row.body,
    createdAt: toIso(row.created_at),
  }
}

function toReadState(row: ReadStateRow): MessageReadState {
  return {
    threadId: row.thread_id,
    accountId: row.account_id,
    lastReadMessageId: row.last_read_message_id,
    lastReadAt: row.last_read_at === null ? null : toIso(row.last_read_at),
  }
}

function toAttachment(row: AttachmentRow): MessageAttachment {
  return {
    id: row.id,
    messageId: row.message_id,
    fileName: row.file_name,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    scanState: row.scan_state,
    createdAt: toIso(row.created_at),
  }
}

function validationError(error: unknown): never {
  if (error instanceof MessagingValidationError) {
    throw new ApiError("VALIDATION_FAILED", error.message, 400)
  }
  throw error
}

@Injectable()
export class MessagingService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(DisputeService) private readonly adminDisputes: DisputeService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /**
   * One inbox across activities: only threads the caller participates in.
   * For commerce contexts the authoritative participant set is re-derived from
   * the owning order/errand/delivery records on every read; stale stored
   * participants are refreshed/removed before the thread is listed (EP-04-042,
   * H-02).
   */
  async listThreads(input: MessagingActor): Promise<readonly MessageThread[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const stored = await transaction.query<ThreadRow>(
            `select ${THREAD_COLUMNS}
               from messaging.threads t
               join messaging.thread_participants p on p.thread_id = t.id
              where p.account_id = $1
              order by t.updated_at desc, t.id desc
              limit 100`,
            [input.accountId],
          )
          const commerce = await transaction.query<CommerceThreadSyncRow>(
            `select id, context_type, context_id, created_at, updated_at,
                    participants_changed, previous_participant_count, participant_count
               from messaging.commerce_threads_for_current_account()`,
          )
          const merged = new Map<string, ThreadRow>()
          for (const row of stored.rows) merged.set(row.id, row)
          const commerceIds = new Set<string>()
          for (const row of commerce.rows) {
            const derived = await this.resolveCommerceContext(transaction, {
              contextType: row.context_type as CommerceMessageThreadContext,
              contextId: row.context_id,
              accountId: input.accountId,
            })
            if (!derived || !derived.participants.includes(input.accountId)) {
              merged.delete(row.id)
              continue
            }
            commerceIds.add(row.id)
            if (row.participants_changed) {
              await this.auditParticipantSync(transaction, input, row)
            }
            merged.set(row.id, {
              id: row.id,
              context_type: row.context_type,
              context_id: row.context_id,
              created_at: row.created_at,
              updated_at: row.updated_at,
            })
          }
          for (const [id, row] of merged) {
            if (isCommerceMessageContext(row.context_type) && !commerceIds.has(id)) {
              merged.delete(id)
            }
          }
          const visible: ThreadRow[] = []
          const ordered = [...merged.values()].sort((left, right) => {
            const byUpdated =
              Date.parse(toIso(right.updated_at)) - Date.parse(toIso(left.updated_at))
            if (byUpdated !== 0) return byUpdated
            return right.id.localeCompare(left.id)
          })
          for (const row of ordered) {
            if (isCommerceMessageContext(row.context_type)) {
              visible.push(row)
              continue
            }
            if (await this.isCurrentJobThreadContext(transaction, row, input.accountId)) {
              visible.push(row)
            }
          }
          return visible.slice(0, 100).map(toThread)
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /**
   * Open (or return the existing) context thread. Participants are derived
   * server-side from the job, engagement, milestone, dispute, order, errand or
   * delivery record; a client never supplies participants.
   */
  async createThread(input: CreateThreadInput): Promise<MessageThread> {
    const contextId = input.contextId.trim()
    if (!isMessageContext(input.contextType)) {
      throw new ApiError("VALIDATION_FAILED", "The messaging context type is not supported.", 400)
    }
    if (!UUID_PATTERN.test(contextId)) {
      throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          if (isCommerceMessageContext(input.contextType)) {
            const context = await this.resolveCommerceContext(transaction, {
              contextType: input.contextType,
              contextId,
              accountId: input.accountId,
            })
            if (!context) {
              throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
            }
            const claimed = await transaction.query<ClaimCommerceThreadRow>(
              `select id, context_type, context_id, created_at, updated_at,
                      created, participants_changed,
                      previous_participant_count, participant_count
                 from messaging.claim_commerce_thread($1::text, $2::uuid, $3::uuid)`,
              [input.contextType, contextId, input.accountId],
            )
            const row = claimed.rows[0]
            if (!row) {
              throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
            }
            if (row.created) {
              await appendAudit(transaction.client, {
                actorType: "user",
                actorId: input.userId,
                actorAudience: input.context.audience,
                environment: input.context.environment,
                action: MESSAGING_AUDIT_ACTIONS.threadCreated,
                targetType: "message_thread",
                targetId: row.id,
                afterSummary: {
                  contextType: row.context_type,
                  contextId: row.context_id,
                  participantCount: row.participant_count,
                },
                ip: input.context.ip,
                userAgent: input.context.userAgent,
                correlationId: input.context.correlationId,
              })
            } else if (row.participants_changed) {
              await this.auditParticipantSync(transaction, input, row)
            }
            return toThread(row)
          }

          let participants: readonly [string, string]
          if (input.contextType === "dispute") {
            const dispute = await this.adminDisputes.getPartyServicesDisputeInTransaction(
              transaction,
              { actorUserId: input.userId, disputeId: contextId },
            )
            if (
              !dispute ||
              !dispute.respondentAccountId ||
              dispute.openedByAccountId === dispute.respondentAccountId
            ) {
              throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
            }
            participants = [dispute.openedByAccountId, dispute.respondentAccountId]
          } else {
            const context = await resolveServicesMessagingContextInTransaction(transaction, {
              contextType: input.contextType,
              contextId,
              accountId: input.accountId,
            })
            if (!context) {
              throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
            }
            participants = context.participants
          }

          if (!participants.includes(input.accountId)) {
            throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
          }

          await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
            `messaging-thread:${input.contextType}:${contextId}`,
          ])

          const existing = await transaction.query<ThreadRow>(
            `select ${THREAD_COLUMNS}
               from messaging.threads t
              where t.context_type = $1 and t.context_id = $2`,
            [input.contextType, contextId],
          )
          if (existing.rows[0]) {
            const existingRow = existing.rows[0]
            if (existingRow.context_type === "job") {
              const stored = await this.loadThreadParticipantIds(transaction, existingRow.id)
              if (!this.participantsMatch(stored, participants)) {
                throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
              }
            }
            return toThread(existingRow)
          }

          let inserted
          try {
            inserted = await transaction.query<ThreadRow>(
              `insert into messaging.threads (context_type, context_id, created_by_account_id)
               values ($1, $2, $3)
               returning id, context_type, context_id, created_at, updated_at`,
              [input.contextType, contextId, input.accountId],
            )
          } catch (error) {
            // Under RLS an existing thread for another participant pair is
            // invisible; the unique (context_type, context_id) index surfaces
            // it as a conflict. Treat that as a stale/not-found context.
            const code =
              typeof error === "object" && error !== null && "code" in error
                ? (error as { code?: unknown }).code
                : undefined
            if (code === "23505") {
              throw new ApiError("NOT_FOUND", "The messaging context was not found.", 404)
            }
            throw error
          }
          const row = inserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The thread could not be created.", 500)

          await transaction.query(
            `insert into messaging.thread_participants (thread_id, account_id)
             values ($1, $2), ($1, $3)`,
            [row.id, participants[0], participants[1]],
          )

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: MESSAGING_AUDIT_ACTIONS.threadCreated,
            targetType: "message_thread",
            targetId: row.id,
            afterSummary: {
              contextType: row.context_type,
              contextId: row.context_id,
              participantCount: 2,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return toThread(row)
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Participant-only thread read; outsiders receive not-found. */
  async getThread(input: ThreadInput): Promise<MessageThread> {
    const threadId = input.threadId.trim()
    if (!UUID_PATTERN.test(threadId)) {
      throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) =>
          toThread(await this.loadParticipantThread(transaction, threadId, input)),
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Participant-only message history for one thread. */
  async listMessages(input: ThreadInput): Promise<readonly Message[]> {
    const threadId = input.threadId.trim()
    if (!UUID_PATTERN.test(threadId)) {
      throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.loadParticipantThread(transaction, threadId, input)
          const result = await transaction.query<MessageRow>(
            `select ${MESSAGE_COLUMNS}
               from messaging.messages m
              where m.thread_id = $1
              order by m.created_at asc, m.id asc
              limit 200`,
            [threadId],
          )
          return result.rows.map(toMessage)
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Send one message with Idempotency-Key replay and a minimal outbox event. */
  async sendMessage(input: SendMessageInput): Promise<Message> {
    const threadId = input.threadId.trim()
    if (!UUID_PATTERN.test(threadId)) {
      throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
    }
    let body: string
    try {
      body = normaliseMessageBody(input.body)
    } catch (error) {
      validationError(error)
    }

    const key = `${MESSAGE_SEND_IDEMPOTENCY_SCOPE}:${input.accountId}:${input.idempotencyKey}`
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.loadParticipantThread(transaction, threadId, input)
          const claim = await claimIdempotency(transaction.client, {
            key,
            scope: MESSAGE_SEND_IDEMPOTENCY_SCOPE,
            requestHash: input.requestHash,
            expiresAt: new Date(Date.now() + IDEMPOTENCY_KEY_TTL_MS).toISOString(),
          })
          if (claim.status === "conflict") {
            throw new ApiError(
              "CONFLICT",
              "That idempotency key was used for a different request.",
              409,
            )
          }
          if (claim.status === "replay") {
            return claim.responseBody as Message
          }

          const inserted = await transaction.query<MessageRow>(
            `insert into messaging.messages (thread_id, sender_account_id, body)
             values ($1, $2, $3)
             returning id, thread_id, sender_account_id, body, created_at`,
            [threadId, input.accountId, body],
          )
          const row = inserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The message could not be sent.", 500)

          await transaction.query("update messaging.threads set updated_at = now() where id = $1", [
            threadId,
          ])

          const recipients = await transaction.query<{ account_id: string }>(
            `select account_id
               from messaging.thread_participants
              where thread_id = $1 and account_id <> $2
              order by account_id asc`,
            [threadId, input.accountId],
          )
          if (recipients.rows.length === 0) {
            throw new ApiError("INTERNAL_ERROR", "The thread has no other participant.", 500)
          }

          const message = toMessage(row)
          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: MESSAGING_AUDIT_ACTIONS.messageSent,
            targetType: "message",
            targetId: row.id,
            afterSummary: {
              threadId,
              senderAccountId: input.accountId,
              bodyLength: body.length,
              recipientCount: recipients.rows.length,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          for (const recipient of recipients.rows) {
            await appendOutbox(transaction.client, {
              eventType: "message.received",
              aggregateType: "message",
              aggregateId: row.id,
              payload: {
                messageId: row.id,
                threadId,
                senderAccountId: input.accountId,
                recipientAccountId: recipient.account_id,
              },
            })
          }

          await completeIdempotency(transaction.client, {
            key,
            responseStatus: 201,
            responseBody: message,
          })
          return message
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Read the caller's read marker for a participant thread. */
  async getReadState(input: ThreadInput): Promise<MessageReadState> {
    const threadId = input.threadId.trim()
    if (!UUID_PATTERN.test(threadId)) {
      throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.loadParticipantThread(transaction, threadId, input)
          const result = await transaction.query<ReadStateRow>(
            `select thread_id, account_id, last_read_message_id, last_read_at
               from messaging.thread_read_states
              where thread_id = $1 and account_id = $2`,
            [threadId, input.accountId],
          )
          const row = result.rows[0]
          return row
            ? toReadState(row)
            : {
                threadId,
                accountId: input.accountId,
                lastReadMessageId: null,
                lastReadAt: null,
              }
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Advance the caller's read marker to a message in the same thread. */
  async markThreadRead(input: MarkThreadReadInput): Promise<MessageReadState> {
    const threadId = input.threadId.trim()
    const lastReadMessageId = input.lastReadMessageId.trim()
    if (!UUID_PATTERN.test(threadId)) {
      throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
    }
    if (!UUID_PATTERN.test(lastReadMessageId)) {
      throw new ApiError("VALIDATION_FAILED", "The read marker is not a valid message id.", 400)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.loadParticipantThread(transaction, threadId, input)
          const message = await transaction.query<{ id: string }>(
            "select id from messaging.messages where id = $1 and thread_id = $2",
            [lastReadMessageId, threadId],
          )
          if (!message.rows[0]) {
            throw new ApiError(
              "VALIDATION_FAILED",
              "The read marker must reference a message in this thread.",
              400,
            )
          }
          const existing = await transaction.query<ReadStateRow>(
            `select thread_id, account_id, last_read_message_id, last_read_at
               from messaging.thread_read_states
              where thread_id = $1 and account_id = $2
              for update`,
            [threadId, input.accountId],
          )
          const prior = existing.rows[0]
          const upserted = await transaction.query<ReadStateRow>(
            `insert into messaging.thread_read_states
               (thread_id, account_id, last_read_message_id, last_read_at)
             values ($1, $2, $3, now())
             on conflict (thread_id, account_id) do update
               set last_read_message_id = excluded.last_read_message_id,
                   last_read_at = excluded.last_read_at
             returning thread_id, account_id, last_read_message_id, last_read_at`,
            [threadId, input.accountId, lastReadMessageId],
          )
          const row = upserted.rows[0]
          if (!row) throw new ApiError("INTERNAL_ERROR", "The read state could not be saved.", 500)

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: MESSAGING_AUDIT_ACTIONS.threadReadMarked,
            targetType: "message_thread",
            targetId: threadId,
            beforeSummary: {
              lastReadMessageId: prior?.last_read_message_id ?? null,
              lastReadAt: prior?.last_read_at ? toIso(prior.last_read_at) : null,
            },
            afterSummary: {
              lastReadMessageId: row.last_read_message_id,
              lastReadAt: row.last_read_at ? toIso(row.last_read_at) : null,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return toReadState(row)
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Validate a private attachment and issue a pre-signed private-documents PUT. */
  async beginAttachmentUpload(input: BeginAttachmentUploadInput): Promise<MessageAttachmentUpload> {
    const messageId = input.messageId.trim()
    if (!UUID_PATTERN.test(messageId)) {
      throw new ApiError("NOT_FOUND", "The message was not found.", 404)
    }
    let file
    try {
      file = validateAttachmentFile({
        fileName: input.fileName,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        sha256: input.sha256,
      })
    } catch (error) {
      validationError(error)
    }
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Attachment storage is not configured.", 503)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const message = await this.loadParticipantMessage(transaction, messageId, input)
          if (message.sender_account_id !== input.accountId) {
            throw new ApiError("FORBIDDEN", "Only the message sender can attach files.", 403)
          }

          const objectKey = `messaging/${message.thread_id}/${messageId}/${randomUUID()}`
          const inserted = await transaction.query<{
            id: string
            scan_state: "PENDING"
          }>(
            `insert into messaging.message_attachments
               (message_id, owner_account_id, bucket, object_key, file_name,
                content_type, size_bytes, sha256)
             values ($1, $2, 'private-documents', $3, $4, $5, $6, $7)
             returning id, scan_state`,
            [
              messageId,
              input.accountId,
              objectKey,
              file.fileName,
              file.contentType,
              file.sizeBytes,
              file.sha256,
            ],
          )
          const attachmentId = inserted.rows[0]?.id
          if (!attachmentId) {
            throw new ApiError("INTERNAL_ERROR", "The attachment could not be created.", 500)
          }

          let upload
          try {
            upload = this.storage.presignUpload({
              key: objectKey,
              contentType: file.contentType,
              expiresIn: MESSAGE_ATTACHMENT_UPLOAD_TTL_SECONDS,
            })
          } catch {
            throw new ApiError("SERVICE_UNAVAILABLE", "Attachment storage is not configured.", 503)
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: MESSAGING_AUDIT_ACTIONS.attachmentUploadGranted,
            targetType: "message_attachment",
            targetId: attachmentId,
            afterSummary: {
              messageId,
              threadId: message.thread_id,
              contentType: file.contentType,
              sizeBytes: file.sizeBytes,
              scanState: "PENDING",
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return {
            attachmentId,
            uploadUrl: upload.url,
            headers: upload.headers,
            expiresAt: upload.expiresAt,
            scanState: "PENDING" as const,
          }
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Participant-only attachment metadata list; no object keys or URLs. */
  async listAttachments(input: MessageInput): Promise<readonly MessageAttachment[]> {
    const messageId = input.messageId.trim()
    if (!UUID_PATTERN.test(messageId)) {
      throw new ApiError("NOT_FOUND", "The message was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.loadParticipantMessage(transaction, messageId, input)
          const result = await transaction.query<AttachmentRow>(
            `select id, message_id, file_name, content_type, size_bytes, sha256,
                    scan_state, created_at
               from messaging.message_attachments
              where message_id = $1
              order by created_at asc, id asc`,
            [messageId],
          )
          return result.rows.map(toAttachment)
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /** Participant-only signed, audited read of one CLEAN private attachment. */
  async signedAttachmentRead(input: ReadAttachmentInput): Promise<MessageAttachmentRead> {
    const messageId = input.messageId.trim()
    const attachmentId = input.attachmentId.trim()
    if (!UUID_PATTERN.test(messageId) || !UUID_PATTERN.test(attachmentId)) {
      throw new ApiError("NOT_FOUND", "The attachment was not found.", 404)
    }
    if (!this.storage.configured) {
      throw new ApiError("SERVICE_UNAVAILABLE", "Attachment storage is not configured.", 503)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const message = await this.loadParticipantMessage(transaction, messageId, input)
          const result = await transaction.query<AttachmentReadRow>(
            `select object_key, file_name, content_type, scan_state
               from messaging.message_attachments
              where id = $1 and message_id = $2`,
            [attachmentId, messageId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The attachment was not found.", 404)
          if (row.scan_state !== "CLEAN") {
            throw new ApiError(
              "CONFLICT",
              "Attachment is not available until its scan is clean.",
              409,
            )
          }

          const download = this.storage.presignDownload({
            key: row.object_key,
            expiresIn: MESSAGE_ATTACHMENT_READ_TTL_SECONDS,
            contentType: row.content_type,
            contentDisposition: attachmentContentDisposition(row.file_name),
          })

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: MESSAGING_AUDIT_ACTIONS.attachmentReadGranted,
            targetType: "message_attachment",
            targetId: attachmentId,
            afterSummary: {
              messageId,
              threadId: message.thread_id,
              scanState: row.scan_state,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return { url: download.url, expiresAt: download.expiresAt }
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  private participantsMatch(actual: readonly string[], expected: readonly string[]): boolean {
    if (actual.length !== expected.length || actual.length !== 2) return false
    const sortedActual = [...actual].sort()
    const sortedExpected = [...expected].sort()
    return sortedActual[0] === sortedExpected[0] && sortedActual[1] === sortedExpected[1]
  }

  private async loadThreadParticipantIds(
    transaction: TransactionContext,
    threadId: string,
  ): Promise<string[]> {
    const result = await transaction.query<{ account_id: string }>(
      `select account_id
         from messaging.thread_participants
        where thread_id = $1
        order by account_id asc`,
      [threadId],
    )
    return result.rows.map((row) => row.account_id)
  }

  private resolveCommerceContext(
    transaction: TransactionContext,
    input: {
      readonly contextType: CommerceMessageThreadContext
      readonly contextId: string
      readonly accountId: string
    },
  ) {
    return resolveCommerceMessagingContextInTransaction(transaction, input)
  }

  private async auditParticipantSync(
    transaction: TransactionContext,
    actor: MessagingActor,
    row: CommerceThreadSyncRow,
  ): Promise<void> {
    await appendAudit(transaction.client, {
      actorType: "user",
      actorId: actor.userId,
      actorAudience: actor.context.audience,
      environment: actor.context.environment,
      action: MESSAGING_AUDIT_ACTIONS.threadParticipantsSynced,
      targetType: "message_thread",
      targetId: row.id,
      beforeSummary: {
        participantCount: row.previous_participant_count,
      },
      afterSummary: {
        contextType: row.context_type,
        contextId: row.context_id,
        participantCount: row.participant_count,
      },
      ip: actor.context.ip,
      userAgent: actor.context.userAgent,
      correlationId: actor.context.correlationId,
    })
  }

  private async syncCommerceThread(
    transaction: TransactionContext,
    threadId: string,
    actor: MessagingActor,
  ): Promise<CommerceThreadSyncRow | null> {
    const result = await transaction.query<CommerceThreadSyncRow>(
      `select id, context_type, context_id, created_at, updated_at,
              participants_changed, previous_participant_count, participant_count
         from messaging.sync_commerce_thread_participants($1::uuid)`,
      [threadId],
    )
    const row = result.rows[0]
    if (!row) return null
    if (row.participants_changed) {
      await this.auditParticipantSync(transaction, actor, row)
    }
    return row
  }

  private async syncCommerceMessage(
    transaction: TransactionContext,
    messageId: string,
    actor: MessagingActor,
  ): Promise<CommerceThreadSyncRow | null> {
    const result = await transaction.query<CommerceThreadSyncRow>(
      `select id, context_type, context_id, created_at, updated_at,
              participants_changed, previous_participant_count, participant_count
         from messaging.sync_commerce_message_participants($1::uuid)`,
      [messageId],
    )
    const row = result.rows[0]
    if (!row) return null
    if (row.participants_changed) {
      await this.auditParticipantSync(transaction, actor, row)
    }
    return row
  }

  /**
   * Job-context participants can change when an engagement is cancelled and
   * the job is re-hired. A job thread whose stored pair no longer matches the
   * job's current professional is stale and must not be exposed.
   */
  private async isCurrentJobThreadContext(
    transaction: TransactionContext,
    thread: {
      readonly id: string
      readonly context_type: MessageThreadContext
      readonly context_id: string
    },
    accountId: string,
  ): Promise<boolean> {
    if (thread.context_type !== "job") return true
    const context = await resolveServicesMessagingContextInTransaction(transaction, {
      contextType: "job",
      contextId: thread.context_id,
      accountId,
    })
    if (!context) return false
    const stored = await this.loadThreadParticipantIds(transaction, thread.id)
    return this.participantsMatch(stored, context.participants)
  }

  private async loadParticipantThread(
    transaction: TransactionContext,
    threadId: string,
    actor: MessagingActor,
  ): Promise<ThreadRow> {
    const result = await transaction.query<ThreadRow>(
      `select ${THREAD_COLUMNS}
         from messaging.threads t
         join messaging.thread_participants p on p.thread_id = t.id
        where t.id = $1 and p.account_id = $2`,
      [threadId, actor.accountId],
    )
    let row = result.rows[0]
    if (row && isCommerceMessageContext(row.context_type)) {
      const derived = await this.resolveCommerceContext(transaction, {
        contextType: row.context_type,
        contextId: row.context_id,
        accountId: actor.accountId,
      })
      if (!derived) throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
      const synced = await this.syncCommerceThread(transaction, threadId, actor)
      if (!synced) throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
      row = synced
    } else if (!row) {
      const synced = await this.syncCommerceThread(transaction, threadId, actor)
      if (synced) {
        const derived = await this.resolveCommerceContext(transaction, {
          contextType: synced.context_type as CommerceMessageThreadContext,
          contextId: synced.context_id,
          accountId: actor.accountId,
        })
        if (!derived) throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
        row = synced
      }
    }
    if (!row) throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
    if (
      row.context_type === "job" &&
      !(await this.isCurrentJobThreadContext(transaction, row, actor.accountId))
    ) {
      throw new ApiError("NOT_FOUND", "The thread was not found.", 404)
    }
    return row
  }

  private async loadParticipantMessage(
    transaction: TransactionContext,
    messageId: string,
    actor: MessagingActor,
  ): Promise<MessageRow> {
    const queryMessage = () =>
      transaction.query<MessageContextRow>(
        `select m.id, m.thread_id, m.sender_account_id, m.body, m.created_at,
                t.context_type, t.context_id
           from messaging.messages m
           join messaging.threads t on t.id = m.thread_id
           join messaging.thread_participants p on p.thread_id = m.thread_id
          where m.id = $1 and p.account_id = $2`,
        [messageId, actor.accountId],
      )
    const result = await queryMessage()
    let row = result.rows[0]
    if (row && isCommerceMessageContext(row.context_type)) {
      const derived = await this.resolveCommerceContext(transaction, {
        contextType: row.context_type,
        contextId: row.context_id,
        accountId: actor.accountId,
      })
      if (!derived) throw new ApiError("NOT_FOUND", "The message was not found.", 404)
      const synced = await this.syncCommerceMessage(transaction, messageId, actor)
      if (!synced) throw new ApiError("NOT_FOUND", "The message was not found.", 404)
    } else if (!row) {
      const synced = await this.syncCommerceMessage(transaction, messageId, actor)
      if (synced) {
        const derived = await this.resolveCommerceContext(transaction, {
          contextType: synced.context_type as CommerceMessageThreadContext,
          contextId: synced.context_id,
          accountId: actor.accountId,
        })
        if (!derived) throw new ApiError("NOT_FOUND", "The message was not found.", 404)
        const retry = await queryMessage()
        row = retry.rows[0]
      }
    }
    if (!row) throw new ApiError("NOT_FOUND", "The message was not found.", 404)
    if (
      row.context_type === "job" &&
      !(await this.isCurrentJobThreadContext(
        transaction,
        {
          id: row.thread_id,
          context_type: row.context_type,
          context_id: row.context_id,
        },
        actor.accountId,
      ))
    ) {
      throw new ApiError("NOT_FOUND", "The message was not found.", 404)
    }
    return row
  }
}
