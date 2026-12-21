import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { DisputeService } from "../server/src/modules/admin"
import { EvidenceService } from "../server/src/modules/admin/evidence.service"
import { MessagingService } from "../server/src/modules/messaging"

/**
 * Context-scoped messaging against a real PostgreSQL with every migration
 * applied (EP-03-040). Skipped when no test database is configured, the same
 * gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_messaging_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-messaging-integration",
}

interface Account {
  accountId: string
  userId: string
}

interface EngagementSeed {
  engagementId: string
  milestoneId: string
  jobId: string
}

let admin: Client
let db: Client
let pool: Pool
let client: Account
let professional: Account
let outsider: Account
let engagementA: EngagementSeed
let engagementB: EngagementSeed
let threadAId: string
let messageAId: string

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

function fakeStorage(options: { configured?: boolean } = {}) {
  const uploadCalls: Record<string, unknown>[] = []
  const downloadCalls: Record<string, unknown>[] = []
  const storage = {
    provider: "fake",
    configured: options.configured ?? true,
    presignUpload(input: Record<string, unknown>) {
      uploadCalls.push(input)
      return {
        url: "https://storage.test/private-upload",
        expiresAt: "2026-12-20T10:10:00.000Z",
        headers: { "content-type": String(input.contentType) },
      }
    },
    presignDownload(input: Record<string, unknown>) {
      downloadCalls.push(input)
      return { url: "https://storage.test/private-read", expiresAt: "2026-12-20T10:05:00.000Z" }
    },
  } as unknown as ObjectStorage
  return { storage, uploadCalls, downloadCalls }
}

function serviceFor(storage = fakeStorage().storage): MessagingService {
  const database = adapterFor(pool, "hivorr_api")
  return new MessagingService(
    database,
    new DisputeService(database, new EvidenceService(database)),
    storage,
  )
}

async function seedAccount(email: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ($1) returning id",
    [`Messaging ${email}`],
  )
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [account.rows[0]!.id, email],
  )
  return { accountId: account.rows[0]!.id, userId: user.rows[0]!.id }
}

async function seedEngagement(
  engagementClient: Account,
  engagementProfessional: Account,
  label: string,
): Promise<EngagementSeed> {
  const job = await db.query<{ id: string }>(
    `insert into services.jobs
       (client_account_id, title, description, budget_amount, currency)
     values ($1, $2, 'Messaging integration job', 5000.0000, 'NGN')
     returning id`,
    [engagementClient.accountId, `Messaging job ${label}`],
  )
  await db.query("update services.jobs set status = 'OPEN' where id = $1", [job.rows[0]!.id])
  const application = await db.query<{ id: string }>(
    `insert into services.applications (job_id, professional_account_id, cover_note)
     values ($1, $2, 'Ready to work') returning id`,
    [job.rows[0]!.id, engagementProfessional.accountId],
  )
  await db.query("update services.applications set status = 'SUBMITTED' where id = $1", [
    application.rows[0]!.id,
  ])
  await db.query("update services.applications set status = 'ACCEPTED' where id = $1", [
    application.rows[0]!.id,
  ])
  await db.query("begin")
  try {
    const engagement = await db.query<{ id: string }>(
      `insert into services.engagements
         (job_id, application_id, client_account_id, professional_account_id, title,
          total_amount, currency, release_arrangement, terms_reference)
       values ($1, $2, $3, $4, $5, 5000.0000, 'NGN', 'milestone', $6)
       returning id`,
      [
        job.rows[0]!.id,
        application.rows[0]!.id,
        engagementClient.accountId,
        engagementProfessional.accountId,
        `Messaging engagement ${label}`,
        `messaging-terms-${label}-${RUN}`,
      ],
    )
    const milestone = await db.query<{ id: string }>(
      `insert into services.milestones (engagement_id, sequence, title, amount, currency)
       values ($1, 1, 'Full work', 5000.0000, 'NGN')
       returning id`,
      [engagement.rows[0]!.id],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
    return {
      engagementId: engagement.rows[0]!.id,
      milestoneId: milestone.rows[0]!.id,
      jobId: job.rows[0]!.id,
    }
  } catch (error) {
    await db.query("rollback")
    throw error
  }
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

  client = await seedAccount(`messaging-client-${RUN}@example.test`)
  professional = await seedAccount(`messaging-pro-${RUN}@example.test`)
  outsider = await seedAccount(`messaging-outsider-${RUN}@example.test`)

  engagementA = await seedEngagement(client, professional, `a-${RUN}`)
  engagementB = await seedEngagement(outsider, professional, `b-${RUN}`)

  pool = new Pool({ connectionString: url.toString(), max: 8 })
}, 120_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
})

describeIntegration("messaging integration", () => {
  it("opens context threads, exchanges messages, replays idempotent sends and marks read state", async () => {
    const service = serviceFor()
    const created = await service.createThread({
      accountId: client.accountId,
      userId: client.userId,
      context,
      contextType: "engagement",
      contextId: engagementA.engagementId,
    })
    threadAId = created.id
    expect(created).toMatchObject({
      contextType: "engagement",
      contextId: engagementA.engagementId,
    })
    expect(await countAudits("messaging.thread_created", created.id)).toBe(1)

    const replay = await service.createThread({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      contextType: "engagement",
      contextId: engagementA.engagementId,
    })
    expect(replay.id).toBe(created.id)

    const list = await service.listThreads({
      accountId: client.accountId,
      userId: client.userId,
      context,
    })
    expect(list.map((thread) => thread.id)).toContain(created.id)

    const jobThread = await service.createThread({
      accountId: client.accountId,
      userId: client.userId,
      context,
      contextType: "job",
      contextId: engagementA.jobId,
    })
    expect(jobThread).toMatchObject({ contextType: "job", contextId: engagementA.jobId })
    const milestoneThread = await service.createThread({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      contextType: "milestone",
      contextId: engagementA.milestoneId,
    })
    expect(milestoneThread).toMatchObject({
      contextType: "milestone",
      contextId: engagementA.milestoneId,
    })

    const threadB = await service.createThread({
      accountId: outsider.accountId,
      userId: outsider.userId,
      context,
      contextType: "engagement",
      contextId: engagementB.engagementId,
    })

    await expect(
      service.createThread({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        contextType: "engagement",
        contextId: engagementA.engagementId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.getThread({
        accountId: client.accountId,
        userId: client.userId,
        context,
        threadId: threadB.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const idempotencyKey = `message-integration-${RUN}`.slice(0, 60)
    const message = await service.sendMessage({
      accountId: client.accountId,
      userId: client.userId,
      context,
      threadId: created.id,
      body: "  Hello professional  ",
      idempotencyKey,
      requestHash: "integration-hash-1",
    })
    messageAId = message.id
    expect(message).toMatchObject({
      threadId: created.id,
      senderAccountId: client.accountId,
      body: "Hello professional",
    })
    expect(await countAudits("messaging.message_sent", message.id)).toBe(1)

    const sentReplay = await service.sendMessage({
      accountId: client.accountId,
      userId: client.userId,
      context,
      threadId: created.id,
      body: "Hello professional",
      idempotencyKey,
      requestHash: "integration-hash-1",
    })
    expect(sentReplay.id).toBe(message.id)
    await expect(
      service.sendMessage({
        accountId: client.accountId,
        userId: client.userId,
        context,
        threadId: created.id,
        body: "Different body",
        idempotencyKey,
        requestHash: "integration-hash-2",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    const stored = await db.query<{ count: number }>(
      "select count(*)::int as count from messaging.messages where thread_id = $1",
      [created.id],
    )
    expect(stored.rows[0]!.count).toBe(1)

    const outbox = await db.query<{ event_type: string; payload: Record<string, unknown> }>(
      `select event_type, payload from platform.outbox
        where event_type = 'message.received' and aggregate_id = $1`,
      [message.id],
    )
    expect(outbox.rowCount).toBe(1)
    expect(outbox.rows[0]!.payload).toEqual({
      messageId: message.id,
      threadId: created.id,
      senderAccountId: client.accountId,
      recipientAccountId: professional.accountId,
    })
    expect(JSON.stringify(outbox.rows[0]!.payload)).not.toContain("Hello professional")

    const reply = await service.sendMessage({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      threadId: created.id,
      body: "Hello client",
      idempotencyKey: `reply-integration-${RUN}`.slice(0, 60),
      requestHash: "integration-hash-reply",
    })
    expect(reply.senderAccountId).toBe(professional.accountId)

    const history = await service.listMessages({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      threadId: created.id,
    })
    expect(history.map((item) => item.body)).toEqual(["Hello professional", "Hello client"])

    const marked = await service.markThreadRead({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      threadId: created.id,
      lastReadMessageId: message.id,
    })
    expect(marked).toMatchObject({
      threadId: created.id,
      accountId: professional.accountId,
      lastReadMessageId: message.id,
    })
    expect(await countAudits("messaging.thread_read_marked", created.id)).toBe(1)
    await expect(
      service.listMessages({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        threadId: created.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("stores attachments privately, gates signed reads on scanning and audits access", async () => {
    const { storage, uploadCalls, downloadCalls } = fakeStorage()
    const service = serviceFor(storage)
    const upload = await service.beginAttachmentUpload({
      accountId: client.accountId,
      userId: client.userId,
      context,
      messageId: messageAId,
      fileName: "  plans.pdf  ",
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: "a".repeat(64),
    })
    expect(upload).toMatchObject({
      uploadUrl: "https://storage.test/private-upload",
      headers: { "content-type": "application/pdf" },
      scanState: "PENDING",
    })
    expect(uploadCalls).toHaveLength(1)
    expect(String(uploadCalls[0]?.key)).toMatch(
      new RegExp(`^messaging/${threadAId}/${messageAId}/[0-9a-f-]{36}$`),
    )
    expect(await countAudits("messaging.attachment_upload_granted", upload.attachmentId)).toBe(1)

    const stored = await db.query<{
      bucket: string
      object_key: string
      scan_state: string
      file_name: string
    }>(
      "select bucket, object_key, scan_state, file_name from messaging.message_attachments where id = $1",
      [upload.attachmentId],
    )
    expect(stored.rows[0]).toMatchObject({
      bucket: "private-documents",
      scan_state: "PENDING",
      file_name: "plans.pdf",
    })

    const metadata = await service.listAttachments({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      messageId: messageAId,
    })
    expect(metadata).toHaveLength(1)
    expect(metadata[0]).not.toHaveProperty("objectKey")
    expect(JSON.stringify(metadata)).not.toContain("messaging/")

    await expect(
      service.signedAttachmentRead({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        messageId: messageAId,
        attachmentId: upload.attachmentId,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(downloadCalls).toHaveLength(0)

    await expect(
      service.beginAttachmentUpload({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        messageId: messageAId,
        fileName: "other.pdf",
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: "a".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      service.listAttachments({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        messageId: messageAId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const claimed = await db.query<{ id: string }>(
      "select id from messaging.claim_attachments_for_scan($1, 10, 60000)",
      ["integration-worker"],
    )
    expect(claimed.rows.map((row) => row.id)).toContain(upload.attachmentId)
    const recorded = await db.query<{ state: string }>(
      "select messaging.record_attachment_scan($1, $2, 'CLEAN', 'integration') as state",
      [upload.attachmentId, "integration-worker"],
    )
    expect(recorded.rows[0]?.state).toBe("CLEAN")

    const signed = await service.signedAttachmentRead({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      messageId: messageAId,
      attachmentId: upload.attachmentId,
    })
    expect(signed).toEqual({
      url: "https://storage.test/private-read",
      expiresAt: "2026-12-20T10:05:00.000Z",
    })
    expect(downloadCalls).toHaveLength(1)
    expect(downloadCalls[0]).toMatchObject({
      expiresIn: 300,
      contentType: "application/pdf",
      contentDisposition: 'attachment; filename="plans.pdf"',
    })
    expect(await countAudits("messaging.attachment_read_granted", upload.attachmentId)).toBe(1)
  })

  it("revokes a stale job thread after the engagement is cancelled and the job is re-accepted", async () => {
    const service = serviceFor()
    const stale = await seedEngagement(client, professional, `stale-${RUN}`)
    const jobThread = await service.createThread({
      accountId: client.accountId,
      userId: client.userId,
      context,
      contextType: "job",
      contextId: stale.jobId,
    })
    expect(jobThread).toMatchObject({ contextType: "job", contextId: stale.jobId })

    await db.query("update services.engagements set status = 'CANCELLED' where id = $1", [
      stale.engagementId,
    ])
    await expect(
      service.createThread({
        accountId: client.accountId,
        userId: client.userId,
        context,
        contextType: "job",
        contextId: stale.jobId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const replacement = await db.query<{ id: string }>(
      `insert into services.applications (job_id, professional_account_id, cover_note)
       values ($1, $2, 'Replacement professional') returning id`,
      [stale.jobId, outsider.accountId],
    )
    await db.query("update services.applications set status = 'SUBMITTED' where id = $1", [
      replacement.rows[0]!.id,
    ])
    await db.query("update services.applications set status = 'ACCEPTED' where id = $1", [
      replacement.rows[0]!.id,
    ])

    for (const actor of [client, professional]) {
      await expect(
        service.getThread({ ...actor, context, threadId: jobThread.id }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
      await expect(
        service.listMessages({ ...actor, context, threadId: jobThread.id }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
      await expect(
        service.sendMessage({
          ...actor,
          context,
          threadId: jobThread.id,
          body: "Stale job thread message",
          idempotencyKey: `stale-job-${RUN}-${actor.accountId}`.slice(0, 60),
          requestHash: "stale-job-hash",
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
      const threads = await service.listThreads({ ...actor, context })
      expect(threads.map((thread) => thread.id)).not.toContain(jobThread.id)
    }
    await expect(
      service.createThread({
        accountId: client.accountId,
        userId: client.userId,
        context,
        contextType: "job",
        contextId: stale.jobId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.createThread({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        contextType: "job",
        contextId: stale.jobId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.getThread({ ...outsider, context, threadId: jobThread.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})
