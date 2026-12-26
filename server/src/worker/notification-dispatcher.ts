import type { Pool } from "pg"
import {
  EP03_NOTIFICATION_EVENT_TYPES,
  notificationEventTypeSchema,
  type NotificationChannel,
  type NotificationDeliveryStatus,
  type NotificationEventType,
} from "@hivorr/shared"

import type { EmailAdapter } from "../integrations/email/email.adapter"
import { renderEmailLayout } from "../integrations/email/templates/layout"
import type { SmsAdapter } from "../integrations/sms/sms.adapter"
import {
  renderNotificationTemplate,
  resolveNotificationRecipients,
  templateVariablesFromPayload,
} from "../modules/messaging"
import type { OutboxEvent, OutboxHandler, OutboxHandlerContext, OutboxHandlers } from "./outbox"

/**
 * Outbox consumer for EP-03 and EP-04 notifications (EP-03-041, EP-04-043).
 *
 * One outbox event may address one or more recipients (including a bounded
 * server-generated provider list for dispatch offers). Each recipient gets one
 * notification row (unique by event id and recipient) and at most one delivery
 * attempt per configured channel per outbox attempt. Replays skip channels
 * already SENT and render from the notification's pinned template version so a
 * later template publication cannot change a notification or its retried
 * email/SMS copy (EP-03 L-09). Provider failures record a FAILED attempt and
 * throw a generic error so the existing outbox worker retries with exponential
 * backoff. No payload, recipient address, notification body or provider error
 * is logged or included in a thrown message.
 */
export interface NotificationDispatcherOptions {
  readonly pool: Pool
  readonly emailAdapter: EmailAdapter
  readonly smsAdapter: SmsAdapter
}

interface NotificationTemplateRow {
  key: string
  version: number
  channel: NotificationChannel
  subject: string | null
  body_template: string
  created_at: string | Date
}

interface NotificationIngestRow {
  id: string
  event_id: string
  event_type: NotificationEventType
  recipient_account_id: string
  template_key: string
  template_version: number
  title: string
  body: string
  read_at: string | Date | null
  created_at: string | Date
  created: boolean
}

interface NotificationAttemptRow {
  id: string
  notification_id: string
  channel: NotificationChannel
  status: NotificationDeliveryStatus
  attempt_number: number
  provider_reference: string | null
  failure_code: string | null
  attempted_at: string | Date
}

interface ContactRow {
  email: string | null
  phone: string | null
}

function failure(message: string): Error {
  return new Error(message)
}

export class NotificationDispatcher {
  private readonly pool: Pool
  private readonly emailAdapter: EmailAdapter
  private readonly smsAdapter: SmsAdapter

  constructor(options: NotificationDispatcherOptions) {
    this.pool = options.pool
    this.emailAdapter = options.emailAdapter
    this.smsAdapter = options.smsAdapter
  }

  async handle(event: OutboxEvent, context: OutboxHandlerContext): Promise<void> {
    const parsed = notificationEventTypeSchema.safeParse(event.eventType)
    if (!parsed.success) {
      throw failure("notification event type is not supported")
    }
    const eventType = parsed.data

    let recipients: readonly string[]
    try {
      recipients = resolveNotificationRecipients(eventType, event.payload)
    } catch {
      throw failure("notification recipient is missing")
    }

    const variables = templateVariablesFromPayload(event.payload)
    let firstError: Error | null = null
    for (const recipient of recipients) {
      let recipientError: Error | null
      try {
        recipientError = await this.deliverToRecipient(
          event,
          eventType,
          recipient,
          variables,
          context,
        )
      } catch {
        recipientError = failure("notification dispatch failed")
      }
      if (recipientError && !firstError) firstError = recipientError
    }
    if (firstError) throw firstError
  }

  private async deliverToRecipient(
    event: OutboxEvent,
    eventType: NotificationEventType,
    recipient: string,
    variables: Readonly<Record<string, string>>,
    context: OutboxHandlerContext,
  ): Promise<Error | null> {
    const attemptNumber = Math.max(1, Math.trunc(context.attempt))

    let notification = await this.findExistingNotification(event.id, recipient)
    if (!notification) {
      const inAppTemplate = await this.loadTemplate(eventType, "in_app")
      if (!inAppTemplate || !inAppTemplate.subject) {
        throw failure("notification template is missing")
      }

      let title: string
      let body: string
      try {
        title = renderNotificationTemplate(inAppTemplate.subject, variables)
        body = renderNotificationTemplate(inAppTemplate.body_template, variables)
      } catch {
        throw failure("notification template is missing")
      }
      if (title.length < 1 || title.length > 200 || body.length < 1 || body.length > 4000) {
        throw failure("notification template is missing")
      }

      const ingested = await this.pool.query<NotificationIngestRow>(
        `select id, event_id, event_type, recipient_account_id, template_key,
                template_version, title, body, read_at, created_at, created
           from messaging.ingest_notification($1, $2, $3, $4, $5, $6, $7)`,
        [event.id, eventType, recipient, inAppTemplate.key, inAppTemplate.version, title, body],
      )
      notification = ingested.rows[0]
      if (!notification) {
        throw failure("notification dispatch failed")
      }
    }

    const attempts = await this.loadAttempts(notification.id)
    const sentChannels = new Set<NotificationChannel>(
      attempts.filter((attempt) => attempt.status === "SENT").map((attempt) => attempt.channel),
    )

    if (!sentChannels.has("in_app")) {
      await this.recordAttempt(notification.id, "in_app", 1, "SENT", null, null)
      sentChannels.add("in_app")
    }

    const emailError = await this.deliverEmail(
      notification,
      recipient,
      variables,
      attemptNumber,
      sentChannels,
    )
    const smsError = await this.deliverSms(
      notification,
      recipient,
      variables,
      attemptNumber,
      sentChannels,
    )
    return emailError ?? smsError ?? null
  }

  private async deliverEmail(
    notification: NotificationIngestRow,
    recipient: string,
    variables: Readonly<Record<string, string>>,
    attemptNumber: number,
    sentChannels: Set<NotificationChannel>,
  ): Promise<Error | null> {
    if (sentChannels.has("email")) return null

    const template = await this.loadTemplateVersion(
      notification.template_key,
      notification.template_version,
      "email",
    )
    if (!template || !template.subject) {
      await this.recordAttempt(
        notification.id,
        "email",
        attemptNumber,
        "FAILED",
        null,
        "TEMPLATE_MISSING",
      )
      return failure("notification email template is missing")
    }

    let subject: string
    let text: string
    try {
      subject = renderNotificationTemplate(template.subject, variables)
      text = renderNotificationTemplate(template.body_template, variables)
    } catch {
      await this.recordAttempt(
        notification.id,
        "email",
        attemptNumber,
        "FAILED",
        null,
        "TEMPLATE_ERROR",
      )
      return failure("notification email template could not be rendered")
    }

    const contact = await this.loadContact(recipient)
    const to = contact?.email?.trim()
    if (!to) {
      await this.recordAttempt(
        notification.id,
        "email",
        attemptNumber,
        "FAILED",
        null,
        "CONTACT_MISSING",
      )
      return null
    }

    const paragraphs = text
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter((paragraph) => paragraph.length > 0)
    const html = renderEmailLayout({
      preheader: subject,
      eyebrow: "Hivorr notification",
      heading: subject,
      paragraphs,
      recipient: to,
      footerNote:
        "You received this transactional message because of activity on your Hivorr account.",
    })

    try {
      await this.emailAdapter.send({ to, subject, text, html })
    } catch {
      await this.recordAttempt(
        notification.id,
        "email",
        attemptNumber,
        "FAILED",
        null,
        "PROVIDER_ERROR",
      )
      return failure("notification email delivery failed")
    }

    await this.recordAttempt(notification.id, "email", attemptNumber, "SENT", null, null)
    sentChannels.add("email")
    return null
  }

  private async deliverSms(
    notification: NotificationIngestRow,
    recipient: string,
    variables: Readonly<Record<string, string>>,
    attemptNumber: number,
    sentChannels: Set<NotificationChannel>,
  ): Promise<Error | null> {
    if (!this.smsAdapter.configured) return null
    if (sentChannels.has("sms")) return null

    const template = await this.loadTemplateVersion(
      notification.template_key,
      notification.template_version,
      "sms",
    )
    if (!template) {
      await this.recordAttempt(
        notification.id,
        "sms",
        attemptNumber,
        "FAILED",
        null,
        "TEMPLATE_MISSING",
      )
      return failure("notification sms template is missing")
    }

    let body: string
    try {
      body = renderNotificationTemplate(template.body_template, variables)
    } catch {
      await this.recordAttempt(
        notification.id,
        "sms",
        attemptNumber,
        "FAILED",
        null,
        "TEMPLATE_ERROR",
      )
      return failure("notification sms template could not be rendered")
    }

    const contact = await this.loadContact(recipient)
    const to = contact?.phone?.trim()
    if (!to) {
      await this.recordAttempt(
        notification.id,
        "sms",
        attemptNumber,
        "FAILED",
        null,
        "CONTACT_MISSING",
      )
      return null
    }

    try {
      await this.smsAdapter.send({ to, body })
    } catch {
      await this.recordAttempt(
        notification.id,
        "sms",
        attemptNumber,
        "FAILED",
        null,
        "PROVIDER_ERROR",
      )
      return failure("notification sms delivery failed")
    }

    await this.recordAttempt(notification.id, "sms", attemptNumber, "SENT", null, null)
    sentChannels.add("sms")
    return null
  }

  private async findExistingNotification(
    eventId: string,
    recipient: string,
  ): Promise<NotificationIngestRow | null> {
    const result = await this.pool.query<NotificationIngestRow>(
      `select id, event_id, event_type, recipient_account_id, template_key,
              template_version, title, body, read_at, created_at, false as created
         from messaging.notification_by_event_recipient($1, $2)`,
      [eventId, recipient],
    )
    return result.rows[0] ?? null
  }

  private async loadTemplate(
    key: string,
    channel: NotificationChannel,
  ): Promise<NotificationTemplateRow | null> {
    const result = await this.pool.query<NotificationTemplateRow>(
      `select key, version, channel, subject, body_template, created_at
         from messaging.notification_template($1, $2)`,
      [key, channel],
    )
    return result.rows[0] ?? null
  }

  private async loadTemplateVersion(
    key: string,
    version: number,
    channel: NotificationChannel,
  ): Promise<NotificationTemplateRow | null> {
    const result = await this.pool.query<NotificationTemplateRow>(
      `select key, version, channel, subject, body_template, created_at
         from messaging.notification_template_version($1, $2, $3)`,
      [key, version, channel],
    )
    return result.rows[0] ?? null
  }

  private async loadAttempts(notificationId: string): Promise<readonly NotificationAttemptRow[]> {
    const result = await this.pool.query<NotificationAttemptRow>(
      `select id, notification_id, channel, status, attempt_number,
              provider_reference, failure_code, attempted_at
         from messaging.list_notification_attempts($1)`,
      [notificationId],
    )
    return result.rows
  }

  private async loadContact(accountId: string): Promise<ContactRow | null> {
    const result = await this.pool.query<ContactRow>(
      "select email, phone from identity.notification_contact($1)",
      [accountId],
    )
    return result.rows[0] ?? null
  }

  private async recordAttempt(
    notificationId: string,
    channel: NotificationChannel,
    attemptNumber: number,
    status: NotificationDeliveryStatus,
    providerReference: string | null,
    failureCode: string | null,
  ): Promise<void> {
    const result = await this.pool.query<NotificationAttemptRow>(
      `select id, notification_id, channel, status, attempt_number,
              provider_reference, failure_code, attempted_at
         from messaging.record_notification_attempt($1, $2, $3, $4, $5, $6)`,
      [notificationId, channel, attemptNumber, status, providerReference, failureCode],
    )
    if (!result.rows[0]) {
      throw failure("notification dispatch failed")
    }
  }
}

/**
 * Registers the dispatcher for every EP-03 notification event type.
 * EP-04 commerce, errand, logistics, settlement and rating families are
 * registered by their owning family handler modules.
 */
export function registerNotificationHandlers(
  handlers: OutboxHandlers,
  dispatcher: NotificationDispatcher,
): OutboxHandlers {
  const handler: OutboxHandler = (event, context) => dispatcher.handle(event, context)
  for (const eventType of EP03_NOTIFICATION_EVENT_TYPES) {
    handlers.register(eventType, handler)
  }
  return handlers
}
