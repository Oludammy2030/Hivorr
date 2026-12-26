import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { EmailAdapter, EmailMessage } from "../server/src/integrations/email/email.adapter"
import type { SmsAdapter, SmsMessage } from "../server/src/integrations/sms/sms.adapter"
import { NotificationsService } from "../server/src/modules/messaging"
import { createHandlerRegistry } from "../server/src/worker/handler-registry"
import { NotificationDispatcher } from "../server/src/worker/notification-dispatcher"
import { OutboxRepository } from "../server/src/worker/outbox-repository"
import { OutboxWorker } from "../server/src/worker/outbox-worker"
import type { OutboxLogger } from "../server/src/worker/outbox"
import type { LogisticsAssignmentExpiryService } from "../server/src/modules/logistics"

/**
 * EP-04-043 commerce, errand, delivery, settlement and rating notifications
 * against real PostgreSQL 17 with every migration applied. Skipped when no
 * test database is configured, matching the other integration suites.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
vi.setConfig({ testTimeout: 60_000 })
const databaseName = `hivorr_commerce_notifications_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-commerce-notifications-integration",
  correlationId: "corr-commerce-notifications-integration",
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
  phone: string
}

let admin: Client
let db: Client
let pool: Pool
let repository: OutboxRepository
let buyer: Account
let seller: Account
let rider: Account
let otherProvider: Account
let outsider: Account

function adapterFor(role: "hivorr_api" | "hivorr_worker") {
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
  return new NotificationsService(adapterFor("hivorr_api"))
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
  const expiry = {
    expireScheduled: async () => ({ expired: 0 }),
  } as unknown as LogisticsAssignmentExpiryService
  return new OutboxWorker(repository, createHandlerRegistry(dispatcher, expiry, "test"), {
    batchSize: 20,
    pollIntervalMs: 1_000,
    logger: silentLogger,
  })
}

let accountSequence = 0

async function seedAccount(label: string): Promise<Account> {
  accountSequence += 1
  const email = `commerce-notify-${label}-${RUN}@example.test`
  const phone = `+23480${String(accountSequence).padStart(2, "0")}${String(RUN).slice(-6)}`
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ($1) returning id",
    [`Commerce Notifications ${label}`],
  )
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email, phone) values ($1, $2, $3) returning id",
    [account.rows[0]!.id, email, phone],
  )
  return {
    accountId: account.rows[0]!.id,
    userId: user.rows[0]!.id,
    email,
    phone,
  }
}

async function insertOutbox(
  eventType: string,
  payload: Record<string, unknown>,
  aggregateId = buyer.accountId,
): Promise<string> {
  const result = await db.query<{ id: string }>(
    `insert into platform.outbox (event_type, aggregate_type, aggregate_id, payload)
     values ($1, 'test', $2, $3::jsonb) returning id`,
    [eventType, aggregateId, JSON.stringify(payload)],
  )
  return result.rows[0]!.id
}

async function notificationsForEvent(eventId: string) {
  const result = await db.query<{
    id: string
    recipient_account_id: string
    event_type: string
    template_key: string
    template_version: number
    title: string
    body: string
    read_at: Date | null
  }>(
    `select id, recipient_account_id, event_type, template_key, template_version,
            title, body, read_at
       from messaging.notifications
      where event_id = $1
      order by recipient_account_id`,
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

async function resetOutboxForReplay(eventId: string): Promise<void> {
  await db.query(
    `update platform.outbox
        set processed_at = null, locked_at = null, locked_by = null, available_at = now()
      where id = $1`,
    [eventId],
  )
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

  buyer = await seedAccount("buyer")
  seller = await seedAccount("seller")
  rider = await seedAccount("rider")
  otherProvider = await seedAccount("other-provider")
  outsider = await seedAccount("outsider")

  pool = new Pool({ connectionString: url.toString(), max: 8 })
  repository = new OutboxRepository(pool, {
    workerId: "commerce-notify-worker-a",
    leaseMs: 60_000,
    maxAttempts: 3,
    retryBaseMs: 1_000,
  })
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("EP-04-043 commerce notifications integration", () => {
  it("delivers one versioned notification per market recipient, strips PII, replays safely and keeps the feed owner-only", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)
    const eventId = await insertOutbox("market.order_placed", {
      orderId: "01900000-0000-7000-8000-00000000a001",
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      storeId: "01900000-0000-7000-8000-00000000a002",
      status: "PENDING_PAYMENT",
      placedAt: "2026-12-25T10:00:00.000Z",
      // Extra fields prove template rendering and logs never echo payload PII.
      addressLine1: "12 Marina Road",
      phone: "+2348000000000",
      accessToken: "secret-token-value",
      proofEvidenceIds: ["01900000-0000-7000-8000-00000000a003"],
    })

    const firstRun = await worker.runOnce()
    expect(firstRun.processed).toBeGreaterThanOrEqual(1)
    const outbox = await db.query<{ processed_at: Date | null }>(
      "select processed_at from platform.outbox where id = $1",
      [eventId],
    )
    expect(outbox.rows[0]?.processed_at).not.toBeNull()

    const notifications = await notificationsForEvent(eventId)
    expect(notifications).toHaveLength(2)
    expect(notifications.map((item) => item.recipient_account_id).sort()).toEqual(
      [buyer.accountId, seller.accountId].sort(),
    )
    for (const notification of notifications) {
      expect(notification).toMatchObject({
        event_type: "market.order_placed",
        template_key: "market.order_placed",
        template_version: 1,
        title: "Order placed",
        body: "Your order has been placed and is awaiting payment. Open Hivorr to view the order.",
        read_at: null,
      })
      expect(notification.title).not.toContain("Marina")
      expect(notification.body).not.toContain("Marina")
      expect(notification.body).not.toContain("secret")
      expect(await attemptsFor(notification.id)).toEqual([
        { channel: "email", status: "SENT", attempt_number: 1, failure_code: null },
        { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
      ])
    }
    expect(email.sent).toHaveLength(2)
    expect(email.sent.map((message) => message.to).sort()).toEqual(
      [buyer.email, seller.email].sort(),
    )
    for (const message of email.sent) {
      expect(message.subject).toBe("Your Hivorr order has been placed")
      expect(message.text).toContain("Your order has been placed")
      expect(message.text).not.toContain("Marina")
      expect(message.text).not.toContain("secret-token-value")
      expect(message.html).not.toContain("Marina")
    }
    // SMS remains an unconfigured seam: no provider call and no attempt row.
    expect(sms.sent).toHaveLength(0)

    await resetOutboxForReplay(eventId)
    await worker.runOnce()
    expect(await notificationsForEvent(eventId)).toHaveLength(2)
    for (const notification of notifications) {
      expect(await attemptsFor(notification.id)).toHaveLength(2)
    }
    expect(email.sent).toHaveLength(2)

    const service = notificationsService()
    const buyerNotification = notifications.find(
      (item) => item.recipient_account_id === buyer.accountId,
    )!
    const sellerNotification = notifications.find(
      (item) => item.recipient_account_id === seller.accountId,
    )!
    const buyerFeed = await service.listNotifications({ ...actorFor(buyer), limit: 10 })
    expect(buyerFeed.data.map((item) => item.id)).toContain(buyerNotification.id)
    expect(buyerFeed.data.map((item) => item.id)).not.toContain(sellerNotification.id)
    expect(buyerFeed.data[0]).toMatchObject({
      eventType: "market.order_placed",
      templateKey: "market.order_placed",
      templateVersion: 1,
    })
    const outsiderFeed = await service.listNotifications({ ...actorFor(outsider), limit: 10 })
    expect(outsiderFeed.data).toEqual([])
    await expect(
      service.markRead({ ...actorFor(buyer), notificationId: sellerNotification.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const marked = await service.markRead({
      ...actorFor(buyer),
      notificationId: buyerNotification.id,
    })
    expect(marked.readAt).not.toBeNull()
    const audit = await db.query<{ before_summary: unknown; after_summary: unknown }>(
      `select before_summary, after_summary from platform.audit_log
        where action = 'notification.read_marked' and target_id = $1`,
      [buyerNotification.id],
    )
    expect(audit.rows).toHaveLength(1)
    expect(JSON.stringify(audit.rows[0])).not.toContain("Your order has been placed")
    expect(JSON.stringify(audit.rows[0])).not.toContain(buyer.email)
  })

  it("notifies only the server-generated offered providers and delivery participants", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)

    const offeredEventId = await insertOutbox("logistics.dispatch_offered", {
      contextType: "order",
      contextId: "01900000-0000-7000-8000-00000000b001",
      dispatchVersion: "ep04-v1",
      rankedProviderAccountIds: [seller.accountId, rider.accountId],
      offeredProviderAccountIds: [rider.accountId, otherProvider.accountId],
      rankedCount: 2,
      excludedCount: 0,
      offeredCount: 2,
      offerExpiresAt: "2026-12-25T10:02:00.000Z",
    })
    await worker.runOnce()
    const offered = await notificationsForEvent(offeredEventId)
    expect(offered.map((item) => item.recipient_account_id).sort()).toEqual(
      [rider.accountId, otherProvider.accountId].sort(),
    )
    expect(offered.map((item) => item.recipient_account_id)).not.toContain(seller.accountId)
    for (const notification of offered) {
      expect(notification).toMatchObject({
        template_key: "logistics.dispatch_offered",
        template_version: 1,
        title: "New delivery offer",
      })
    }

    const acceptedEventId = await insertOutbox("logistics.assignment_accepted", {
      assignmentId: "01900000-0000-7000-8000-00000000b002",
      contextType: "order",
      contextId: "01900000-0000-7000-8000-00000000b001",
      requesterAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      providerAccountId: rider.accountId,
      acceptedAt: "2026-12-25T10:01:00.000Z",
    })
    await worker.runOnce()
    const accepted = await notificationsForEvent(acceptedEventId)
    expect(accepted.map((item) => item.recipient_account_id).sort()).toEqual(
      [buyer.accountId, seller.accountId, rider.accountId].sort(),
    )

    const completedEventId = await insertOutbox("logistics.delivery_completed", {
      deliveryId: "01900000-0000-7000-8000-00000000b003",
      assignmentId: "01900000-0000-7000-8000-00000000b002",
      contextType: "order",
      contextId: "01900000-0000-7000-8000-00000000b001",
      requesterAccountId: buyer.accountId,
      providerAccountId: rider.accountId,
      completedAt: "2026-12-25T10:30:00.000Z",
      completedStops: 2,
      proofEvidenceCount: 1,
      proofEvidenceIds: ["01900000-0000-7000-8000-00000000b004"],
    })
    await worker.runOnce()
    const completed = await notificationsForEvent(completedEventId)
    expect(completed.map((item) => item.recipient_account_id).sort()).toEqual(
      [buyer.accountId, rider.accountId].sort(),
    )
    for (const notification of completed) {
      expect(notification).toMatchObject({
        template_key: "logistics.delivery_completed",
        template_version: 1,
        title: "Delivery completed",
        body: "The delivery has been completed. Open Hivorr to view the details.",
      })
      expect(notification.body).not.toContain("01900000-0000-7000-8000-00000000b004")
    }
  })

  it("delivers state-neutral settlement, refund and reversal notifications to the recorded parties", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)
    const activityRef = "01900000-0000-7000-8000-00000000c001"
    const partyPayload = {
      activityId: "market.buy",
      activityRef,
      buyerAccountId: buyer.accountId,
      sellerAccountId: seller.accountId,
      riderAccountId: rider.accountId,
      currency: "NGN",
      buyerPayment: "50700.0000",
    }
    const eventIds = {
      funded: await insertOutbox("escrow.split_funded", {
        ...partyPayload,
        settlementId: "01900000-0000-7000-8000-00000000c002",
        escrowId: "01900000-0000-7000-8000-00000000c003",
        fundedAt: "2026-12-25T10:00:00.000Z",
      }),
      released: await insertOutbox("escrow.split_released", {
        ...partyPayload,
        settlementId: "01900000-0000-7000-8000-00000000c002",
        sellerPayout: "50000.0000",
        riderPayout: "560.0000",
        platformFee: "140.0000",
        releaseTrigger: "CONFIRMED",
        releasedAt: "2026-12-25T10:10:00.000Z",
      }),
      requested: await insertOutbox("escrow.split_refund_requested", {
        ...partyPayload,
        requestId: "01900000-0000-7000-8000-00000000c004",
        outcome: "FULL_REFUND",
        splitState: "held",
        buyerRefund: "50700.0000",
        sellerPayout: "0.0000",
        riderPayout: "0.0000",
        platformFee: "0.0000",
      }),
      denied: await insertOutbox("escrow.split_funding_denied", {
        ...partyPayload,
        phase: "funding",
        reasonCode: "PAYEE_NOT_ELIGIBLE",
        payeeRoles: ["seller"],
        reasons: ["KYC_REQUIRED"],
      }),
      reversed: await insertOutbox("escrow.split_reversed", {
        ...partyPayload,
        refundId: "01900000-0000-7000-8000-00000000c005",
        outcome: "FULL_REVERSAL",
        splitState: "released",
        buyerRefund: "50700.0000",
      }),
    }
    await worker.runOnce()
    for (const eventId of Object.values(eventIds)) {
      const notifications = await notificationsForEvent(eventId)
      expect(notifications.map((item) => item.recipient_account_id).sort()).toEqual(
        [buyer.accountId, seller.accountId, rider.accountId].sort(),
      )
    }
    const funded = (await notificationsForEvent(eventIds.funded))[0]!
    expect(funded).toMatchObject({
      template_key: "escrow.split_funded",
      title: "Payment secured",
    })
    expect(funded.body).toContain("received and held")
    const released = (await notificationsForEvent(eventIds.released))[0]!
    expect(released).toMatchObject({
      template_key: "escrow.split_released",
      title: "Payment settled",
    })
    expect(released.body).toContain("has been settled")
    const requested = (await notificationsForEvent(eventIds.requested))[0]!
    expect(requested).toMatchObject({
      template_key: "escrow.split_refund_requested",
      title: "Refund request recorded",
    })
    expect(requested.body).toContain("awaiting review")
    expect(requested.body).not.toContain("has been refunded")
    const denied = (await notificationsForEvent(eventIds.denied))[0]!
    expect(denied).toMatchObject({
      template_key: "escrow.split_funding_denied",
      title: "Payment could not be completed",
    })
    const reversed = (await notificationsForEvent(eventIds.reversed))[0]!
    expect(reversed).toMatchObject({
      template_key: "escrow.split_reversed",
      title: "Payment reversal recorded",
    })
  })

  it("follows D-04-09 rating recipients and never includes rating values or comments", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)
    const basePayload = {
      ratingId: "01900000-0000-7000-8000-00000000d001",
      contextType: "order",
      contextId: "01900000-0000-7000-8000-00000000d002",
      raterAccountId: buyer.accountId,
      raterRole: "buyer",
      targetAccountId: seller.accountId,
      targetRole: "seller",
      rating: 1,
      comment: "private comment should never be rendered",
    }
    const submittedId = await insertOutbox("commerce.rating_submitted", {
      ...basePayload,
      status: "SUBMITTED",
    })
    const revealedId = await insertOutbox("commerce.rating_revealed", {
      ...basePayload,
      triggerReason: "PAIR_COMPLETE",
      revealedAt: "2026-12-25T10:20:00.000Z",
    })
    const responseId = await insertOutbox("commerce.rating_response_posted", {
      ...basePayload,
      responseId: "01900000-0000-7000-8000-00000000d003",
      responderAccountId: seller.accountId,
      body: "private response body",
    })
    const moderatedId = await insertOutbox("commerce.rating_moderated", {
      ...basePayload,
      status: "MODERATED",
    })
    await worker.runOnce()

    const submitted = await notificationsForEvent(submittedId)
    expect(submitted.map((item) => item.recipient_account_id)).toEqual([buyer.accountId])
    expect(submitted[0]).toMatchObject({
      template_key: "commerce.rating_submitted",
      template_version: 1,
      title: "Rating submitted",
    })
    expect(submitted[0]!.body).toContain("revealed when the Hivorr rating window allows")
    expect(submitted[0]!.body).not.toContain("private comment")

    const revealed = await notificationsForEvent(revealedId)
    expect(revealed.map((item) => item.recipient_account_id).sort()).toEqual(
      [buyer.accountId, seller.accountId].sort(),
    )
    expect(revealed[0]).toMatchObject({
      template_key: "commerce.rating_revealed",
      title: "Rating revealed",
    })

    const response = await notificationsForEvent(responseId)
    expect(response.map((item) => item.recipient_account_id)).toEqual([buyer.accountId])
    expect(response[0]!.body).not.toContain("private response body")

    const moderated = await notificationsForEvent(moderatedId)
    expect(moderated.map((item) => item.recipient_account_id).sort()).toEqual(
      [buyer.accountId, seller.accountId].sort(),
    )
    expect(moderated[0]).toMatchObject({
      template_key: "commerce.rating_moderated",
      title: "Rating moderation update",
    })
  })

  it("records a failed attempt, preserves the pinned template version on retry and keeps logs PII-free", async () => {
    const email = fakeEmailAdapter()
    const sms = fakeSmsAdapter()
    const worker = workerFor(email.adapter, sms.adapter)
    email.adapter.failWith = new Error(
      `provider leaked ${buyer.email} ${buyer.phone} secret body for 12 Marina Road`,
    )
    const eventId = await insertOutbox("errand.submitted", {
      errandId: "01900000-0000-7000-8000-00000000e001",
      requesterAccountId: buyer.accountId,
      itemSummary: "Private item",
      pickupAddress: { addressLine1: "12 Marina Road", phone: "+2348000000000" },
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
    expect(outbox.rows[0]?.last_error).not.toContain(buyer.email)
    expect(outbox.rows[0]?.last_error).not.toContain("secret")
    expect(outbox.rows[0]?.last_error).not.toContain("Marina")

    const notifications = await notificationsForEvent(eventId)
    expect(notifications).toHaveLength(1)
    const notification = notifications[0]!
    expect(notification).toMatchObject({
      recipient_account_id: buyer.accountId,
      template_key: "errand.submitted",
      template_version: 1,
      title: "Errand submitted",
      body: "Your errand request has been submitted. Open Hivorr to view its status.",
    })
    expect(await attemptsFor(notification.id)).toEqual([
      { channel: "email", status: "FAILED", attempt_number: 1, failure_code: "PROVIDER_ERROR" },
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(email.sent).toHaveLength(0)

    // Publish a newer template version. Replay must keep the notification and
    // its retried email on the pinned v1 copy (EP-03 L-09), even when the new
    // in-app template uses an unsupported placeholder.
    await db.query(
      `insert into messaging.notification_templates (key, version, channel, subject, body_template)
       values
         ('errand.submitted', 2, 'in_app', 'Hello {{email}}', 'Unsupported v2 body'),
         ('errand.submitted', 2, 'email', 'Errand v2 subject', 'Errand v2 email body'),
         ('errand.submitted', 2, 'sms', null, 'Errand v2 sms')`,
    )
    email.adapter.failWith = null
    await db.query("update platform.outbox set available_at = now() where id = $1", [eventId])
    const retriedRun = await worker.runOnce()
    expect(retriedRun.processed).toBeGreaterThanOrEqual(1)
    expect(await notificationsForEvent(eventId)).toHaveLength(1)
    const replayed = (await notificationsForEvent(eventId))[0]!
    expect(replayed).toMatchObject({
      template_key: "errand.submitted",
      template_version: 1,
      title: "Errand submitted",
      body: "Your errand request has been submitted. Open Hivorr to view its status.",
    })
    expect(await attemptsFor(notification.id)).toEqual([
      { channel: "email", status: "FAILED", attempt_number: 1, failure_code: "PROVIDER_ERROR" },
      { channel: "email", status: "SENT", attempt_number: 2, failure_code: null },
      { channel: "in_app", status: "SENT", attempt_number: 1, failure_code: null },
    ])
    expect(email.sent).toHaveLength(1)
    expect(email.sent[0]).toMatchObject({
      to: buyer.email,
      subject: "Your errand request was submitted",
    })
    expect(email.sent[0]?.text).toContain("Your errand request has been submitted")
    expect(email.sent[0]?.text).not.toContain("Errand v2")
    expect(sms.sent).toHaveLength(0)
  })
})
