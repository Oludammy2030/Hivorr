import { Inject, Injectable } from "@nestjs/common"
import type {
  EnvironmentId,
  Notification,
  NotificationEventType,
  Page,
  PortalId,
} from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { decodeCursor, toPage } from "../../common/pagination"
import { DatabaseService } from "../../db/database.service"
import { appendAudit } from "../platform"
import { mapMessagingError } from "./errors"

export interface NotificationsContext {
  readonly audience: PortalId
  readonly environment: EnvironmentId
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly correlationId?: string | undefined
}

export interface NotificationsActor {
  readonly accountId: string
  readonly userId: string
  readonly context: NotificationsContext
}

export interface ListNotificationsInput extends NotificationsActor {
  readonly limit: number
  readonly cursor?: string | undefined
}

export interface MarkNotificationReadInput extends NotificationsActor {
  readonly notificationId: string
}

/** Declared audit actions for notification mutations (EP-03-041). */
export const NOTIFICATION_AUDIT_ACTIONS = {
  readMarked: "notification.read_marked",
} as const

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NOTIFICATION_COLUMNS = `id, recipient_account_id, event_type, template_key,
  template_version, title, body, read_at, created_at`

const ISO_CURSOR_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/

interface NotificationRow {
  id: string
  recipient_account_id: string
  event_type: NotificationEventType
  template_key: string
  template_version: number
  title: string
  body: string
  read_at: string | Date | null
  created_at: string | Date
  created_at_cursor?: string
}

interface NotificationCursor {
  readonly createdAt: string
  readonly id: string
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    recipientAccountId: row.recipient_account_id,
    eventType: row.event_type,
    templateKey: row.template_key,
    templateVersion: row.template_version,
    title: row.title,
    body: row.body,
    readAt: row.read_at === null ? null : toIso(row.read_at),
    createdAt: toIso(row.created_at),
  }
}

function parseNotificationCursor(cursor: string): NotificationCursor {
  const decoded = decodeCursor(cursor)
  const parts = decoded.split("|")
  const [createdAt, id, extra] = parts
  if (
    parts.length !== 2 ||
    !createdAt ||
    !id ||
    extra !== undefined ||
    !ISO_CURSOR_TIMESTAMP.test(createdAt) ||
    Number.isNaN(Date.parse(createdAt)) ||
    !UUID_PATTERN.test(id)
  ) {
    throw new ApiError("VALIDATION_FAILED", "The pagination cursor is invalid.", 400)
  }
  return { createdAt, id }
}

@Injectable()
export class NotificationsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Owner-only feed newest first; cursor encodes the last (created_at, id). */
  async listNotifications(input: ListNotificationsInput): Promise<Page<Notification>> {
    const limit = Math.max(1, Math.min(100, Math.trunc(input.limit)))
    const cursor = input.cursor ? parseNotificationCursor(input.cursor) : null

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<NotificationRow>(
            `select ${NOTIFICATION_COLUMNS},
                    to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at_cursor
               from messaging.notifications
              where recipient_account_id = $1
                and (
                  $2::timestamptz is null
                  or (created_at, id) < ($2::timestamptz, $3::uuid)
                )
              order by created_at desc, id desc
              limit $4`,
            [input.accountId, cursor?.createdAt ?? null, cursor?.id ?? null, limit + 1],
          )
          const page = toPage(
            result.rows,
            limit,
            (row) => `${row.created_at_cursor ?? toIso(row.created_at)}|${row.id}`,
          )
          return {
            data: page.data.map(toNotification),
            page: page.page,
          }
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }

  /**
   * Marks one owned notification read. Another account's notification is
   * indistinguishable from a missing one (not-found); an already-read
   * notification is returned unchanged without a second audit row.
   */
  async markRead(input: MarkNotificationReadInput): Promise<Notification> {
    const notificationId = input.notificationId.trim()
    if (!UUID_PATTERN.test(notificationId)) {
      throw new ApiError("NOT_FOUND", "The notification was not found.", 404)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const existing = await transaction.query<NotificationRow>(
            `select ${NOTIFICATION_COLUMNS}
               from messaging.notifications
              where id = $1 and recipient_account_id = $2
              for update`,
            [notificationId, input.accountId],
          )
          const row = existing.rows[0]
          if (!row) {
            throw new ApiError("NOT_FOUND", "The notification was not found.", 404)
          }
          if (row.read_at !== null) return toNotification(row)

          const updated = await transaction.query<NotificationRow>(
            `update messaging.notifications
                set read_at = now()
              where id = $1 and recipient_account_id = $2
              returning ${NOTIFICATION_COLUMNS}`,
            [notificationId, input.accountId],
          )
          const marked = updated.rows[0]
          if (!marked) {
            throw new ApiError("NOT_FOUND", "The notification was not found.", 404)
          }

          const readAt = marked.read_at === null ? null : toIso(marked.read_at)
          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: NOTIFICATION_AUDIT_ACTIONS.readMarked,
            targetType: "notification",
            targetId: marked.id,
            beforeSummary: { readAt: null },
            afterSummary: { readAt },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return toNotification(marked)
        },
      )
    } catch (error) {
      mapMessagingError(error)
    }
  }
}
