import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { EmailAdapter, EmailMessage } from "../server/src/integrations/email/email.adapter"
import type { SmsAdapter, SmsMessage } from "../server/src/integrations/sms/sms.adapter"
import { NotificationsService } from "../server/src/modules/messaging"
import {
  NotificationDispatcher,
  registerNotificationHandlers,
} from "../server/src/worker/notification-dispatcher"
import { OutboxHandlers, type OutboxLogger } from "../server/src/worker/outbox"
import { OutboxRepository } from "../server/src/worker/outbox-repository"
import { OutboxWorker } from "../server/src/worker/outbox-worker"

/**
 * Notifications against a real PostgreSQL with every migration applied
 * (EP-03-041). Skipped when no test database is configured, the same gate the
 * other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_notifications_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-notifications-integration",
}

const silentLogger: OutboxLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

interface Account {
  accountId: string
  userId: string
  email: string
  phone: string | null
}

let admin: Client
let db: Client
let pool: Pool
let repository: OutboxRepository
let client: Account
let professional: Account
let contactlessAccountId: string

function adapterFor(pool: Pool, role: "hivorr_api" | "hivorr_worker") {
  return {
    withTransaction: async <T>(
      options: TransactionOptions,
      work: (transaction: TransactionContext) => Promise<T>,
    ): Promise<T> => {
      const connection = await pool.connect()
      try {
        await connection.query("begin")
        await connection.query(`set local role ${role}`)
        if (options.identity) {
          await connection.query("select platform.set_identity_context($1, $2)", [
            options.identity.accountId,
            options.identity.userId,
          ])
        }
        const transaction: TransactionContext = {
          client: connection,
          async query(text, values) {
            return connection.query(text, values as unknown[] | undefined)
          },
          async setIdentity(identity) {
            await connection.query("select platform.set_identity_context($1, $2)", [
              identity.accountId,
              identity.userId,
            ])
          },
        }
        const result = await work(transaction)
        await connection.query("commit")
        return result
      } catch (error) {
        await connection.query("rollback").catch(() => undefined)
        throw error
      } finally {
        connection.release()
      }
    },
  } as unknown as DatabaseService
}

function notificationsService(): NotificationsService {
  return new NotificationsService(adapterFor(pool, "hivorr_api"))
}

function actorFor(account: Account) {
  return { accountId: account.accountId, userId: account.userId, context }
}

function fakeEmailAdapter() {
  const sent: EmailMessage[] = []
  const adapter: EmailAdapter & { failWith: Error | null } = {
    failWith: null,
    async send(message: EmailMessage) {
      if (adapter.failWith) throw adapter.failWith
      sent.push({ ...message })
    },
  }
  return { adapter, sent }
}

function fakeSmsAdapter() {
  const sent: SmsMessage[] = []
  const adapter: SmsAdapter & { configured: boolean } = {
    configured: false,
    async send(message: SmsMessage) {
      sent.push({ ...message })
    },
  }
  return { adapter, sent }
}

function workerFor(emailAdapter: EmailAdapter, smsAdapter: SmsAdapter): OutboxWorker {
  const dispatcher = new NotificationDispatcher({ pool, emailAdapter, smsAdapter })
  return new OutboxWorker(
    repository,
    registerNotificationHandlers(new OutboxHandlers(), dispatcher),
    { batchSize: 10, pollIntervalMs: 1_000, logger: silentLogger },
  )
}

async function seedAccount(label: string, options: { phone?: string } = {}): Promise<Account> {
  const email = `notify-${label}-${RUN}@example.test`
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ($1) returning id",
    [`Notifications ${label}`],
  )
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email, phone) values ($1, $2, $3) returning id",
    [account.rows[0]!.id, email, options.phone ?? null],
  )
  return {
    accountId: account.rows[0]!.id,
    userId: user.rows[0]!.id,
    email,
    phone: options.phone ?? null,
  }
}

async function insertOutbox(eventType: string, payload: Record<string, unknown>): Promise<string> {
  const result = await db.query<{ id: string }>(
    `insert into platform.outbox (event_type, aggregate_type, aggregate_id, payload)
     values ($1, 'test', $2, $3::jsonb) returning id`,
    [eventType, client.accountId, JSON.stringify(payload)],
  )
  return result.rows[0]!.id
}

async function notificationForEvent(eventId: string) {
  const result = await db.query<{
    id: string
    recipient_account_id: string
    template_key: string
    template_version: number
    title: string
    body: string
    read_at: Date | null
  }>(
    `select id, recipient_account_id, template_key, template_version, title, body, read_at
       from messaging.notifications
      where event_id = $1`,
    [eventId],
  )
  return result.rows
}

async function attemptsFor(notificationId: string) {
  const result = await db.query<{
    channel: string
    status: string
    attempt_number: number
    failure_code: string | null
  }>(
    `select channel, status, attempt_number, failure_code
       from messaging.notification_delivery_attempts
      where notification_id = $1
      order by channel asc, attempt_number asc`,
    [notificationId],
  )
  return result.rows
}

async function countAudits(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

beforeAll(async () => {
  admin = new Client({ connectionString: baseUrl })
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)
  const url = new URL(baseUrl!)
  url.pathname = `/${databaseName}`
  db = new Client({ connectionString: url.toString() })
  await db.connect()

  const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
  for (const file of readdirSync(migrationsDirectory)
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    await db.query(readFileSync(path.join(migrationsDirectory, file), "utf8"))
  }
  await db.query("grant hivorr_api to postgres with set true")

  client = await seedAccount("client")
  professional = await seedAccount("pro", {
    phone: `+2348000${String(RUN).slice(-6)}`,
  })
  const contactless = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ('Notifications contactless') returning id",
  )
  contactlessAccountId = contactless.rows[0]!.id

  pool = new Pool({ connectionString: url.toString(), max: 8 })
  repository = new OutboxRepository(pool, {
    workerId: "notify-worker-a",
    leaseMs: 60_000,
    maxAttempts: 3,
    retryBaseMs: 1_000,
  })
}, 120_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("notifications integration", () => {
  it("delivers one notification and attempt per configured channel through the outbox, replays safely and enforces ownership", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)
    const eventId = await insertOutbox("milestone.submitted", {
      engagementId: "01900000-0000-7000-8000-000000000401",
      milestoneId: "01900000-0000-7000-8000-000000000402",
      clientAccountId: client.accountId,
      professionalAccountId: professional.accountId,
    })

    const firstRun = await worker.runOnce()
    expect(firstRun.processed).toBeGreaterThanOrEqual(1)
    const outbox = await db.query<{ processed_at: Date | null }>(
      "select processed_at from platform.outbox where id = $1",
      [eventId],
    )
    expect(outbox.rows[0]?.processed_at).not.toBeNull()

    const notifications = await notificationForEvent(eventId)
    expect(notifications).toHaveLength(1)
    const notification = notifications[0]!
    expect(notification).toMatchObject({
      recipient_account_id: client.accountId,
      template_key: "milestone.submitted",
      template_version: 1,
      title: "Deliverable submitted",
      body: "A deliverable has been submitted for your review. Open Hivorr to review it.",
      read_at: null,
    })
    expect(await attemptsFor(notification.id)).toEqual([
      { channel: "email", status: "SENT", attempt_number: 1, failure_code: null },
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(email.sent).toHaveLength(1)
    expect(email.sent[0]).toMatchObject({
      to: client.email,
      subject: "A deliverable is ready for your review",
    })
    expect(email.sent[0]?.html).toContain("<!doctype html>")
    expect(sms.sent).toHaveLength(0)

    // At-least-once replay: reset the outbox row and run the worker again.
    await db.query(
      `update platform.outbox
          set processed_at = null, locked_at = null, locked_by = null
        where id = $1`,
      [eventId],
    )
    await worker.runOnce()
    expect(await notificationForEvent(eventId)).toHaveLength(1)
    expect(await attemptsFor(notification.id)).toHaveLength(2)
    expect(email.sent).toHaveLength(1)

    // A second notification for the client proves cursor pagination.
    const secondEventId = await insertOutbox("milestone.decided", {
      recipientAccountId: client.accountId,
      professionalAccountId: client.accountId,
    })
    await worker.runOnce()
    expect(await notificationForEvent(secondEventId)).toHaveLength(1)

    const service = notificationsService()
    const firstPage = await service.listNotifications({ ...actorFor(client), limit: 1 })
    expect(firstPage.data).toHaveLength(1)
    expect(firstPage.page.hasMore).toBe(true)
    expect(firstPage.page.nextCursor).not.toBeNull()
    const secondPage = await service.listNotifications({
      ...actorFor(client),
      limit: 1,
      cursor: firstPage.page.nextCursor ?? undefined,
    })
    expect(secondPage.data).toHaveLength(1)
    expect(secondPage.page).toEqual({ hasMore: false, nextCursor: null })
    expect([firstPage.data[0]!.id, secondPage.data[0]!.id].sort()).toEqual(
      (
        await db.query<{ id: string }>(
          "select id from messaging.notifications where recipient_account_id = $1 order by id",
          [client.accountId],
        )
      ).rows.map((row) => row.id),
    )

    const proFeed = await service.listNotifications({ ...actorFor(professional), limit: 10 })
    expect(proFeed.data.map((item) => item.id)).not.toContain(notification.id)

    await expect(
      service.markRead({ ...actorFor(professional), notificationId: notification.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const marked = await service.markRead({
      ...actorFor(client),
      notificationId: notification.id,
    })
    expect(marked.readAt).not.toBeNull()
    expect(await countAudits("notification.read_marked", notification.id)).toBe(1)
    const audit = await db.query<{
      before_summary: Record<string, unknown> | null
      after_summary: Record<string, unknown> | null
    }>(
      `select before_summary, after_summary from platform.audit_log
        where action = 'notification.read_marked' and target_id = $1`,
      [notification.id],
    )
    expect(audit.rows[0]?.before_summary).toEqual({ readAt: null })
    expect(audit.rows[0]?.after_summary).toEqual({ readAt: marked.readAt })
    expect(JSON.stringify(audit.rows[0])).not.toContain(notification.title)
    expect(JSON.stringify(audit.rows[0])).not.toContain(notification.body)

    await service.markRead({ ...actorFor(client), notificationId: notification.id })
    expect(await countAudits("notification.read_marked", notification.id)).toBe(1)
  })

  it("selects the latest template version for new notifications and renders allowlisted variables", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)

    await db.query(
      `insert into messaging.notification_templates (key, version, channel, subject, body_template)
       values
         ('escrow.funded', 2, 'in_app', 'Milestone funded v2: {{status}}', 'Funded status {{status}}'),
         ('escrow.funded', 2, 'email', 'Funded v2: {{status}}', 'Email funded status {{status}}')`,
    )
    const eventId = await insertOutbox("escrow.funded", {
      recipientAccountId: client.accountId,
      status: "FUNDED",
    })
    await worker.runOnce()
    const notifications = await notificationForEvent(eventId)
    expect(notifications).toHaveLength(1)
    expect(notifications[0]).toMatchObject({
      template_key: "escrow.funded",
      template_version: 2,
      title: "Milestone funded v2: FUNDED",
      body: "Funded status FUNDED",
    })
    expect(email.sent[0]).toMatchObject({
      subject: "Funded v2: FUNDED",
      text: "Email funded status FUNDED",
    })

    const earlier = await db.query<{ template_version: number }>(
      `select template_version from messaging.notifications
        where event_type = 'milestone.submitted' and recipient_account_id = $1`,
      [client.accountId],
    )
    expect(earlier.rows[0]?.template_version).toBe(1)
  })

  it("records a failed attempt, retries with outbox backoff and succeeds without duplicates", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)
    email.adapter.failWith = new Error(`provider leaked ${professional.email} secret body`)

    const eventId = await insertOutbox("milestone.decided", {
      professionalAccountId: professional.accountId,
    })
    const failedRun = await worker.runOnce()
    expect(failedRun.failed).toBeGreaterThanOrEqual(1)

    const outbox = await db.query<{
      processed_at: Date | null
      attempts: number
      last_error: string | null
      delayed: boolean
    }>(
      `select processed_at, attempts, last_error, available_at > now() as delayed
         from platform.outbox where id = $1`,
      [eventId],
    )
    expect(outbox.rows[0]).toMatchObject({
      processed_at: null,
      attempts: 1,
      last_error: "notification email delivery failed",
      delayed: true,
    })
    expect(outbox.rows[0]?.last_error).not.toContain(professional.email)
    expect(outbox.rows[0]?.last_error).not.toContain("secret")

    const notifications = await notificationForEvent(eventId)
    expect(notifications).toHaveLength(1)
    expect(await attemptsFor(notifications[0]!.id)).toEqual([
      { channel: "email", status: "FAILED", attempt_number: 1, failure_code: "PROVIDER_ERROR" },
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(email.sent).toHaveLength(0)

    email.adapter.failWith = null
    await db.query("update platform.outbox set available_at = now() where id = $1", [eventId])
    const retriedRun = await worker.runOnce()
    expect(retriedRun.processed).toBeGreaterThanOrEqual(1)
    expect(await notificationForEvent(eventId)).toHaveLength(1)
    expect(await attemptsFor(notifications[0]!.id)).toEqual([
      { channel: "email", status: "FAILED", attempt_number: 1, failure_code: "PROVIDER_ERROR" },
      { channel: "email", status: "SENT", attempt_number: 2, failure_code: null },
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(email.sent).toHaveLength(1)
    expect(email.sent[0]?.to).toBe(professional.email)
  })

  it("records CONTACT_MISSING and completes the event when the recipient has no active contact", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)
    const eventId = await insertOutbox("message.received", {
      recipientAccountId: contactlessAccountId,
    })
    const result = await worker.runOnce()
    expect(result.processed).toBeGreaterThanOrEqual(1)
    const notifications = await notificationForEvent(eventId)
    expect(notifications).toHaveLength(1)
    expect(notifications[0]?.recipient_account_id).toBe(contactlessAccountId)
    expect(await attemptsFor(notifications[0]!.id)).toEqual([
      { channel: "email", status: "FAILED", attempt_number: 1, failure_code: "CONTACT_MISSING" },
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(email.sent).toHaveLength(0)
  })

  it("delivers SMS only when a configured adapter and a contact phone are present", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    sms.adapter.configured = true
    const worker = workerFor(email.adapter, sms.adapter)
    const eventId = await insertOutbox("message.received", {
      recipientAccountId: professional.accountId,
    })
    await worker.runOnce()
    const notifications = await notificationForEvent(eventId)
    expect(notifications).toHaveLength(1)
    expect(await attemptsFor(notifications[0]!.id)).toEqual([
      { channel: "email", status: "SENT", attempt_number: 1, failure_code: null },
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
      { channel: "sms", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(sms.sent).toEqual([
      {
        to: professional.phone,
        body: "Hivorr: you have a new message. Sign in to read it.",
      },
    ])
    expect(email.sent[0]?.text).toContain("message content is not included")
  })
})
