import { describe, expect, it } from "vitest"
import type { Pool } from "pg"

import {
  EP03_NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_EVENT_TYPES,
  type NotificationChannel,
} from "@hivorr/shared"

import type { EmailAdapter, EmailMessage } from "../server/src/integrations/email/email.adapter"
import {
  SmsNotConfiguredError,
  UnconfiguredSmsAdapter,
  type SmsAdapter,
  type SmsMessage,
} from "../server/src/integrations/sms/sms.adapter"
import {
  NotificationDispatcher,
  registerNotificationHandlers,
} from "../server/src/worker/notification-dispatcher"
import {
  OutboxHandlers,
  type OutboxEvent,
  type OutboxHandlerContext,
} from "../server/src/worker/outbox"

const CLIENT = "11111111-1111-4111-8111-111111111111"
const PROFESSIONAL = "22222222-2222-4222-8222-222222222222"
const REVIEWER = "33333333-3333-4333-8333-333333333333"
const EVENT_ID = "01900000-0000-7000-8000-000000000301"
const EVENT_ID_2 = "01900000-0000-7000-8000-000000000302"
const AGGREGATE_ID = "01900000-0000-7000-8000-000000000303"
const NOW = "2026-12-20T10:00:00.000Z"

interface TemplateRow {
  key: string
  version: number
  channel: NotificationChannel
  subject: string | null
  body_template: string
  created_at: string
}

interface NotificationRow {
  id: string
  event_id: string
  event_type: string
  recipient_account_id: string
  template_key: string
  template_version: number
  title: string
  body: string
  read_at: string | null
  created_at: string
}

interface AttemptRow {
  id: string
  notification_id: string
  channel: NotificationChannel
  status: "PENDING" | "SENT" | "FAILED"
  attempt_number: number
  provider_reference: string | null
  failure_code: string | null
  attempted_at: string
}

function defaultTemplate(key: string, channel: NotificationChannel, version = 1): TemplateRow {
  if (channel === "in_app") {
    return {
      key,
      version,
      channel,
      subject: `Title ${key} v${version}`,
      body_template: `Body ${key} v${version}`,
      created_at: NOW,
    }
  }
  if (channel === "email") {
    return {
      key,
      version,
      channel,
      subject: `Email ${key} v${version}`,
      body_template: `Email body ${key} v${version}`,
      created_at: NOW,
    }
  }
  return {
    key,
    version,
    channel,
    subject: null,
    body_template: `SMS ${key} v${version}`,
    created_at: NOW,
  }
}

function harness(
  options: {
    contacts?: Record<string, { email: string | null; phone: string | null }>
    templates?: readonly TemplateRow[]
  } = {},
) {
  const templates = new Map<string, TemplateRow>()
  for (const eventType of NOTIFICATION_EVENT_TYPES) {
    for (const channel of ["in_app", "email", "sms"] as const) {
      const template = defaultTemplate(eventType, channel)
      templates.set(`${template.key}|${template.channel}|${template.version}`, template)
    }
  }
  for (const template of options.templates ?? []) {
    templates.set(`${template.key}|${template.channel}|${template.version}`, template)
  }
  const contacts = new Map(Object.entries(options.contacts ?? {}))
  const notifications = new Map<string, NotificationRow>()
  const byEventRecipient = new Map<string, NotificationRow>()
  const attempts = new Map<string, AttemptRow>()
  const queries: string[] = []
  let sequence = 0

  function nextId(prefix: string): string {
    sequence += 1
    return `01900000-0000-7000-8000-${prefix}${String(sequence).padStart(11, "0")}`
  }

  const pool = {
    async query(text: string, values: readonly unknown[] = []) {
      queries.push(text)
      if (text.includes("from messaging.notification_by_event_recipient($1, $2)")) {
        const eventId = String(values[0])
        const recipient = String(values[1])
        const existing = byEventRecipient.get(`${eventId}|${recipient}`)
        return {
          rows: existing ? [{ ...existing, created: false }] : [],
          rowCount: existing ? 1 : 0,
        }
      }
      if (text.includes("from messaging.notification_template($1, $2)")) {
        const key = String(values[0])
        const channel = String(values[1]) as NotificationChannel
        const matches = [...templates.values()]
          .filter((template) => template.key === key && template.channel === channel)
          .sort((left, right) => right.version - left.version)
        return { rows: matches[0] ? [{ ...matches[0] }] : [], rowCount: matches[0] ? 1 : 0 }
      }
      if (text.includes("from messaging.notification_template_version($1, $2, $3)")) {
        const key = String(values[0])
        const version = Number(values[1])
        const channel = String(values[2]) as NotificationChannel
        const match = templates.get(`${key}|${channel}|${version}`)
        return { rows: match ? [{ ...match }] : [], rowCount: match ? 1 : 0 }
      }
      if (text.includes("from messaging.ingest_notification($1")) {
        const eventId = String(values[0])
        const eventType = String(values[1])
        const recipient = String(values[2])
        const key = `${eventId}|${recipient}`
        const existing = byEventRecipient.get(key)
        if (existing) {
          return { rows: [{ ...existing, created: false }], rowCount: 1 }
        }
        const notification: NotificationRow = {
          id: nextId("1"),
          event_id: eventId,
          event_type: eventType,
          recipient_account_id: recipient,
          template_key: String(values[3]),
          template_version: Number(values[4]),
          title: String(values[5]),
          body: String(values[6]),
          read_at: null,
          created_at: NOW,
        }
        notifications.set(notification.id, notification)
        byEventRecipient.set(key, notification)
        const inAppKey = `${notification.id}|in_app|1`
        if (!attempts.has(inAppKey)) {
          const attempt: AttemptRow = {
            id: nextId("2"),
            notification_id: notification.id,
            channel: "in_app",
            status: "SENT",
            attempt_number: 1,
            provider_reference: null,
            failure_code: null,
            attempted_at: NOW,
          }
          attempts.set(inAppKey, attempt)
        }
        return { rows: [{ ...notification, created: true }], rowCount: 1 }
      }
      if (text.includes("from messaging.list_notification_attempts($1)")) {
        const notificationId = String(values[0])
        const rows = [...attempts.values()]
          .filter((attempt) => attempt.notification_id === notificationId)
          .sort(
            (left, right) =>
              left.channel.localeCompare(right.channel) ||
              left.attempt_number - right.attempt_number,
          )
          .map((attempt) => ({ ...attempt }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("from messaging.record_notification_attempt($1")) {
        const notificationId = String(values[0])
        const channel = String(values[1]) as NotificationChannel
        const attemptNumber = Number(values[2])
        const status = String(values[3]) as AttemptRow["status"]
        const providerReference = values[4] === null ? null : String(values[4])
        const failureCode = values[5] === null ? null : String(values[5])
        const key = `${notificationId}|${channel}|${attemptNumber}`
        const existing = attempts.get(key)
        if (existing && existing.status === "SENT" && status !== "SENT") {
          return { rows: [{ ...existing }], rowCount: 1 }
        }
        const attempt: AttemptRow = existing
          ? {
              ...existing,
              status,
              provider_reference: providerReference,
              failure_code: failureCode,
            }
          : {
              id: nextId("3"),
              notification_id: notificationId,
              channel,
              status,
              attempt_number: attemptNumber,
              provider_reference: providerReference,
              failure_code: failureCode,
              attempted_at: NOW,
            }
        attempts.set(key, attempt)
        return { rows: [{ ...attempt }], rowCount: 1 }
      }
      if (text.includes("from identity.notification_contact($1)")) {
        const contact = contacts.get(String(values[0]))
        return { rows: contact ? [{ ...contact }] : [], rowCount: contact ? 1 : 0 }
      }
      throw new Error(`unexpected query in fake pool: ${text}`)
    },
  } as unknown as Pool

  const sentEmails: EmailMessage[] = []
  const emailAdapter: EmailAdapter & { failWith: Error | null } = {
    failWith: null,
    async send(message: EmailMessage) {
      if (emailAdapter.failWith) throw emailAdapter.failWith
      sentEmails.push({ ...message })
    },
  }

  const sentSms: SmsMessage[] = []
  const smsAdapter: SmsAdapter & { failWith: Error | null } = {
    configured: false,
    failWith: null,
    async send(message: SmsMessage) {
      if (smsAdapter.failWith) throw smsAdapter.failWith
      sentSms.push({ ...message })
    },
  }

  return {
    pool,
    templates,
    contacts,
    notifications,
    attempts,
    queries,
    sentEmails,
    sentSms,
    emailAdapter,
    smsAdapter,
    dispatcher: new NotificationDispatcher({ pool, emailAdapter, smsAdapter }),
  }
}

function event(
  eventType: string,
  payload: unknown,
  overrides: Partial<OutboxEvent> = {},
): OutboxEvent {
  return {
    id: EVENT_ID,
    eventType,
    aggregateType: "test",
    aggregateId: AGGREGATE_ID,
    payload,
    occurredAt: NOW,
    attempts: 0,
    ...overrides,
  }
}

function handlerContext(attempt = 1): OutboxHandlerContext {
  return { signal: new AbortController().signal, attempt }
}

describe("notification dispatcher — idempotent delivery", () => {
  it("creates one notification and one attempt per configured channel, and replay adds nothing", async () => {
    const h = harness({ contacts: { [CLIENT]: { email: "client@example.test", phone: null } } })
    const outboxEvent = event("milestone.submitted", { clientAccountId: CLIENT })

    await h.dispatcher.handle(outboxEvent, handlerContext())
    expect(h.notifications.size).toBe(1)
    const notification = [...h.notifications.values()][0]!
    expect(notification).toMatchObject({
      recipient_account_id: CLIENT,
      template_key: "milestone.submitted",
      template_version: 1,
      title: "Title milestone.submitted v1",
      body: "Body milestone.submitted v1",
      read_at: null,
    })
    expect(
      [...h.attempts.values()].map((attempt) => ({
        channel: attempt.channel,
        status: attempt.status,
        attempt_number: attempt.attempt_number,
        failure_code: attempt.failure_code,
      })),
    ).toEqual([
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
      { channel: "email", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(h.sentEmails).toHaveLength(1)
    expect(h.sentEmails[0]).toMatchObject({
      to: "client@example.test",
      subject: "Email milestone.submitted v1",
      text: "Email body milestone.submitted v1",
    })
    expect(h.sentEmails[0]?.html).toContain("<!doctype html>")
    expect(h.sentEmails[0]?.html).toContain("Email milestone.submitted v1")
    expect(h.sentSms).toHaveLength(0)

    await h.dispatcher.handle(outboxEvent, handlerContext())
    await h.dispatcher.handle({ ...outboxEvent, attempts: 1 }, handlerContext(2))
    expect(h.notifications.size).toBe(1)
    expect(h.attempts.size).toBe(2)
    expect(h.sentEmails).toHaveLength(1)
  })

  it("addresses both parties and records CONTACT_MISSING without retrying forever", async () => {
    const h = harness({
      contacts: { [CLIENT]: { email: "client@example.test", phone: null } },
    })
    await h.dispatcher.handle(
      event("appointment.reminder", {
        clientAccountId: CLIENT,
        professionalAccountId: PROFESSIONAL,
      }),
      handlerContext(),
    )
    expect(h.notifications.size).toBe(2)
    const clientNotification = [...h.notifications.values()].find(
      (item) => item.recipient_account_id === CLIENT,
    )!
    const proNotification = [...h.notifications.values()].find(
      (item) => item.recipient_account_id === PROFESSIONAL,
    )!
    const attemptsFor = (id: string) =>
      [...h.attempts.values()].filter((attempt) => attempt.notification_id === id)
    expect(
      attemptsFor(clientNotification.id).map((attempt) => `${attempt.channel}:${attempt.status}`),
    ).toEqual(["in_app:SENT", "email:SENT"])
    expect(
      attemptsFor(proNotification.id).map(
        (attempt) => `${attempt.channel}:${attempt.status}:${attempt.failure_code ?? ""}`,
      ),
    ).toEqual(["in_app:SENT:", "email:FAILED:CONTACT_MISSING"])
    expect(h.sentEmails).toHaveLength(1)
  })

  it("records PROVIDER_ERROR, throws a generic PII-free error and succeeds on the next attempt", async () => {
    const h = harness({ contacts: { [CLIENT]: { email: "client@example.test", phone: null } } })
    h.emailAdapter.failWith = new Error("smtp failed for client@example.test body secret")

    await expect(
      h.dispatcher.handle(
        event("milestone.submitted", { clientAccountId: CLIENT }),
        handlerContext(),
      ),
    ).rejects.toThrow("notification email delivery failed")
    try {
      await h.dispatcher.handle(
        event("milestone.submitted", { clientAccountId: CLIENT }),
        handlerContext(),
      )
    } catch (error) {
      expect(String(error)).not.toContain("client@example.test")
      expect(String(error)).not.toContain("secret")
    }
    expect(h.notifications.size).toBe(1)
    const notification = [...h.notifications.values()][0]!
    expect(
      [...h.attempts.values()]
        .filter(
          (attempt) => attempt.notification_id === notification.id && attempt.channel === "email",
        )
        .map((attempt) => ({
          status: attempt.status,
          failure_code: attempt.failure_code,
          attempt_number: attempt.attempt_number,
        })),
    ).toEqual([{ status: "FAILED", failure_code: "PROVIDER_ERROR", attempt_number: 1 }])
    expect(h.sentEmails).toHaveLength(0)

    h.emailAdapter.failWith = null
    await h.dispatcher.handle(
      event("milestone.submitted", { clientAccountId: CLIENT }, { attempts: 1 }),
      handlerContext(2),
    )
    expect(h.notifications.size).toBe(1)
    expect(
      [...h.attempts.values()]
        .filter((attempt) => attempt.channel === "email")
        .sort((left, right) => left.attempt_number - right.attempt_number)
        .map((attempt) => ({
          status: attempt.status,
          failure_code: attempt.failure_code,
          attempt_number: attempt.attempt_number,
        })),
    ).toEqual([
      { status: "FAILED", failure_code: "PROVIDER_ERROR", attempt_number: 1 },
      { status: "SENT", failure_code: null, attempt_number: 2 },
    ])
    expect(h.sentEmails).toHaveLength(1)
  })

  it("skips SMS when the adapter is unconfigured and sends SMS only when configured with a phone", async () => {
    const unconfigured = harness({
      contacts: { [CLIENT]: { email: "client@example.test", phone: "+2348000000001" } },
    })
    await unconfigured.dispatcher.handle(
      event("message.received", { recipientAccountId: CLIENT, senderAccountId: PROFESSIONAL }),
      handlerContext(),
    )
    expect([...unconfigured.attempts.values()].map((attempt) => attempt.channel).sort()).toEqual([
      "email",
      "in_app",
    ])
    expect(unconfigured.sentSms).toHaveLength(0)

    const configured = harness({
      contacts: { [CLIENT]: { email: "client@example.test", phone: "+2348000000001" } },
    })
    configured.smsAdapter.configured = true
    await configured.dispatcher.handle(
      event("message.received", { recipientAccountId: CLIENT, senderAccountId: PROFESSIONAL }),
      handlerContext(),
    )
    expect(
      [...configured.attempts.values()]
        .map((attempt) => `${attempt.channel}:${attempt.status}`)
        .sort(),
    ).toEqual(["email:SENT", "in_app:SENT", "sms:SENT"])
    expect(configured.sentSms).toEqual([{ to: "+2348000000001", body: "SMS message.received v1" }])
    expect(configured.sentEmails[0]?.text).not.toContain("secret message body")

    const missingPhone = harness({
      contacts: { [CLIENT]: { email: "client@example.test", phone: null } },
    })
    missingPhone.smsAdapter.configured = true
    await missingPhone.dispatcher.handle(
      event("message.received", { recipientAccountId: CLIENT }),
      handlerContext(),
    )
    expect(
      [...missingPhone.attempts.values()]
        .filter((attempt) => attempt.channel === "sms")
        .map((attempt) => `${attempt.status}:${attempt.failure_code}`),
    ).toEqual(["FAILED:CONTACT_MISSING"])
  })
})

describe("notification dispatcher — versioned templates and recipient safety", () => {
  it("uses the latest template version for new notifications and keeps earlier notifications on v1", async () => {
    const h = harness({ contacts: { [PROFESSIONAL]: { email: "pro@example.test", phone: null } } })
    const firstEvent = event(
      "milestone.decided",
      { professionalAccountId: PROFESSIONAL, decision: "approve" },
      { id: EVENT_ID },
    )
    await h.dispatcher.handle(firstEvent, handlerContext())
    const first = [...h.notifications.values()][0]!
    expect(first.template_version).toBe(1)

    h.templates.set("milestone.decided|in_app|2", {
      key: "milestone.decided",
      version: 2,
      channel: "in_app",
      subject: "Decision: {{decision}}",
      body_template: "Status {{status}}",
      created_at: NOW,
    })
    h.templates.set("milestone.decided|email|2", {
      key: "milestone.decided",
      version: 2,
      channel: "email",
      subject: "Email decision: {{decision}}",
      body_template: "Email status {{status}}",
      created_at: NOW,
    })

    const secondEvent = event(
      "milestone.decided",
      {
        professionalAccountId: PROFESSIONAL,
        decision: "approve",
        status: "APPROVED",
      },
      { id: EVENT_ID_2 },
    )
    await h.dispatcher.handle(secondEvent, handlerContext())
    const second = [...h.notifications.values()].find((item) => item.event_id === EVENT_ID_2)!
    expect(second).toMatchObject({
      template_key: "milestone.decided",
      template_version: 2,
      title: "Decision: approve",
      body: "Status APPROVED",
    })
    expect(h.notifications.get(first.id)?.template_version).toBe(1)
    expect(h.sentEmails.map((message) => message.subject)).toEqual([
      "Email milestone.decided v1",
      "Email decision: approve",
    ])
  })

  it("fails closed on unsupported template variables without creating a notification", async () => {
    const h = harness({ contacts: { [CLIENT]: { email: "client@example.test", phone: null } } })
    h.templates.set("milestone.submitted|in_app|2", {
      key: "milestone.submitted",
      version: 2,
      channel: "in_app",
      subject: "Hello {{email}}",
      body_template: "Body",
      created_at: NOW,
    })
    await expect(
      h.dispatcher.handle(
        event("milestone.submitted", { clientAccountId: CLIENT }),
        handlerContext(),
      ),
    ).rejects.toThrow("notification dispatch failed")
    expect(h.notifications.size).toBe(0)
    expect(h.sentEmails).toHaveLength(0)
  })

  it("ignores invalid recipients safely and keeps review.submitted to the reviewer only", async () => {
    const h = harness({
      contacts: {
        [REVIEWER]: { email: "reviewer@example.test", phone: null },
        [PROFESSIONAL]: { email: "pro@example.test", phone: null },
      },
    })
    await expect(
      h.dispatcher.handle(
        event("milestone.submitted", { clientAccountId: "not-a-uuid" }),
        handlerContext(),
      ),
    ).rejects.toThrow("notification recipient is missing")
    expect(h.notifications.size).toBe(0)

    await h.dispatcher.handle(
      event("review.submitted", {
        reviewerAccountId: REVIEWER,
        revieweeAccountId: PROFESSIONAL,
      }),
      handlerContext(),
    )
    expect([...h.notifications.values()].map((item) => item.recipient_account_id)).toEqual([
      REVIEWER,
    ])
  })

  it("keeps replay rendering pinned to the notification template version after a newer version is published", async () => {
    const h = harness({ contacts: { [CLIENT]: { email: "client@example.test", phone: null } } })
    h.emailAdapter.failWith = new Error("provider unavailable")
    const outboxEvent = event("errand.submitted", { requesterAccountId: CLIENT })
    await expect(h.dispatcher.handle(outboxEvent, handlerContext())).rejects.toThrow(
      "notification email delivery failed",
    )
    const notification = [...h.notifications.values()][0]!
    expect(notification).toMatchObject({
      template_key: "errand.submitted",
      template_version: 1,
      title: "Title errand.submitted v1",
      body: "Body errand.submitted v1",
    })

    h.templates.set("errand.submitted|in_app|2", {
      key: "errand.submitted",
      version: 2,
      channel: "in_app",
      subject: "Hello {{email}}",
      body_template: "Body v2",
      created_at: NOW,
    })
    h.templates.set("errand.submitted|email|2", {
      key: "errand.submitted",
      version: 2,
      channel: "email",
      subject: "Email errand.submitted v2",
      body_template: "Email body v2",
      created_at: NOW,
    })
    h.templates.set("errand.submitted|sms|2", {
      key: "errand.submitted",
      version: 2,
      channel: "sms",
      subject: null,
      body_template: "SMS errand.submitted v2",
      created_at: NOW,
    })

    h.emailAdapter.failWith = null
    await h.dispatcher.handle({ ...outboxEvent, attempts: 1 }, handlerContext(2))
    expect(h.notifications.size).toBe(1)
    expect(h.notifications.get(notification.id)).toMatchObject({
      template_key: "errand.submitted",
      template_version: 1,
      title: "Title errand.submitted v1",
      body: "Body errand.submitted v1",
    })
    expect(h.sentEmails).toEqual([
      expect.objectContaining({
        to: "client@example.test",
        subject: "Email errand.submitted v1",
        text: "Email body errand.submitted v1",
      }),
    ])
    expect(
      [...h.attempts.values()]
        .filter((attempt) => attempt.channel === "email")
        .map((attempt) => `${attempt.status}:${attempt.attempt_number}`),
    ).toEqual(["FAILED:1", "SENT:2"])
  })

  it("registers handlers for every EP-03 notification event type and rejects unknown event types", async () => {
    const h = harness()
    const handlers = registerNotificationHandlers(new OutboxHandlers(), h.dispatcher)
    expect(handlers.types()).toEqual([...EP03_NOTIFICATION_EVENT_TYPES].sort())
    expect(NOTIFICATION_EVENT_TYPES).toHaveLength(53)
    expect(handlers.get("test.unknown")).toBeUndefined()
    await expect(
      h.dispatcher.handle(event("test.unknown", { recipientAccountId: CLIENT }), handlerContext()),
    ).rejects.toThrow("notification event type is not supported")
  })

  it("provides an unconfigured SMS seam that never reaches a network", async () => {
    const adapter = new UnconfiguredSmsAdapter()
    expect(adapter.configured).toBe(false)
    await expect(adapter.send({ to: "+2348000000001", body: "test" })).rejects.toBeInstanceOf(
      SmsNotConfiguredError,
    )
  })
})
