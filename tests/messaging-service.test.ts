import { describe, expect, it } from "vitest"

import type { DisputeService } from "../server/src/modules/admin"
import type { DatabaseService } from "../server/src/db/database.service"
import type { ObjectStorage } from "../server/src/integrations/storage"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import {
  MESSAGING_AUDIT_ACTIONS,
  MESSAGING_ENCRYPTION_POSITION,
  MessagingService,
} from "../server/src/modules/messaging/messaging.service"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const PRO_USER_ID = "44444444-4444-4444-8444-444444444444"
const OUTSIDER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OUTSIDER_USER_ID = "66666666-6666-4666-8666-666666666666"
const THREAD_ID = "01900000-0000-7000-8000-000000000201"
const MESSAGE_ID = "01900000-0000-7000-8000-000000000202"
const ATTACHMENT_ID = "01900000-0000-7000-8000-000000000203"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const MILESTONE_ID = "01900000-0000-7000-8000-000000000041"
const JOB_ID = "01900000-0000-7000-8000-000000000011"
const DISPUTE_ID = "01900000-0000-7000-8000-000000000051"
const NOW = "2026-12-20T10:00:00.000Z"
const SHA256 = "a".repeat(64)

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-messaging",
}

const clientActor = {
  accountId: CLIENT_ACCOUNT_ID,
  userId: CLIENT_USER_ID,
  context,
}
const proActor = { accountId: PRO_ACCOUNT_ID, userId: PRO_USER_ID, context }
const outsiderActor = {
  accountId: OUTSIDER_ACCOUNT_ID,
  userId: OUTSIDER_USER_ID,
  context,
}

interface ThreadRow {
  id: string
  context_type: "job" | "engagement" | "milestone" | "dispute"
  context_id: string
  created_at: Date | string
  updated_at: Date | string
}

interface MessageRow {
  id: string
  thread_id: string
  sender_account_id: string
  body: string
  created_at: Date | string
}

interface AttachmentRow {
  id: string
  message_id: string
  owner_account_id: string
  object_key: string
  file_name: string
  content_type: string
  size_bytes: number
  sha256: string
  scan_state: "PENDING" | "CLEAN" | "INFECTED" | "FAILED"
  created_at: Date | string
}

interface HarnessOptions {
  readonly engagement?: { client_account_id: string; professional_account_id: string } | null
  readonly milestoneEngagement?: {
    client_account_id: string
    professional_account_id: string
  } | null
  readonly jobClientId?: string | null
  readonly jobProfessionalId?: string | null
  readonly jobCompletedProfessionalId?: string | null
  readonly jobAcceptedProfessionalId?: string | null
  readonly jobAcceptedProfessionalIds?: readonly string[]
  readonly dispute?: {
    openedByAccountId: string
    respondentAccountId: string | null
  } | null
  readonly threads?: readonly ThreadRow[]
  readonly participants?: Readonly<Record<string, readonly string[]>>
  readonly messages?: readonly MessageRow[]
  readonly attachments?: readonly AttachmentRow[]
  readonly storageConfigured?: boolean
  readonly presignError?: boolean
}

function harness(options: HarnessOptions = {}) {
  const threads = new Map<string, ThreadRow>()
  for (const row of options.threads ?? []) threads.set(row.id, { ...row })
  const participants = new Map<string, string[]>()
  for (const [threadId, accounts] of Object.entries(options.participants ?? {})) {
    participants.set(threadId, [...accounts])
  }
  if (options.threads && !options.participants) {
    for (const thread of options.threads) {
      participants.set(thread.id, [CLIENT_ACCOUNT_ID, PRO_ACCOUNT_ID])
    }
  }
  const messages = new Map<string, MessageRow>()
  for (const row of options.messages ?? []) messages.set(row.id, { ...row })
  const attachments = new Map<string, AttachmentRow>()
  for (const row of options.attachments ?? []) attachments.set(row.id, { ...row })
  const readStates = new Map<
    string,
    { last_read_message_id: string | null; last_read_at: Date | string | null }
  >()
  const idempotency = new Map<
    string,
    { request_hash: string; response_status: number | null; response_body: unknown }
  >()
  const audits: unknown[][] = []
  const outbox: unknown[][] = []
  const presignUploadCalls: Record<string, unknown>[] = []
  const presignDownloadCalls: Record<string, unknown>[] = []
  const inserts: { text: string; values: readonly unknown[] }[] = []
  let messageCounter = 0
  let threadCounter = 0
  let attachmentCounter = 0

  const storage = {
    provider: "fake",
    configured: options.storageConfigured ?? true,
    presignUpload(input: Record<string, unknown>) {
      presignUploadCalls.push(input)
      if (options.presignError) throw new Error("storage failed")
      return {
        url: "https://storage.test/upload",
        expiresAt: NOW,
        headers: { "content-type": String(input.contentType) },
      }
    },
    presignDownload(input: Record<string, unknown>) {
      presignDownloadCalls.push(input)
      return { url: "https://storage.test/read", expiresAt: NOW }
    },
  } as unknown as ObjectStorage

  const adminDisputes = {
    async getPartyServicesDisputeInTransaction() {
      if (!options.dispute) return null
      return {
        id: DISPUTE_ID,
        engagementId: ENGAGEMENT_ID,
        openedByAccountId: options.dispute.openedByAccountId,
        respondentAccountId: options.dispute.respondentAccountId,
      }
    },
  } as unknown as DisputeService

  const client = {
    async query(text: string, values: readonly unknown[] = []) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push([...values])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("insert into platform.outbox")) {
        outbox.push([...values])
        return { rows: [{ id: `outbox-${outbox.length}` }], rowCount: 1 }
      }
      if (text.includes("insert into platform.idempotency_keys")) {
        const key = String(values[0])
        if (!idempotency.has(key)) {
          idempotency.set(key, {
            request_hash: String(values[2]),
            response_status: null,
            response_body: null,
          })
          return { rows: [], rowCount: 1 }
        }
        return { rows: [], rowCount: 0 }
      }
      if (text.includes("from platform.idempotency_keys")) {
        const row = idempotency.get(String(values[0]))
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (text.includes("update platform.idempotency_keys")) {
        const row = idempotency.get(String(values[0]))
        if (row) {
          row.response_status = Number(values[1])
          row.response_body = JSON.parse(String(values[2]))
        }
        return { rows: [], rowCount: row ? 1 : 0 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  async function handle(text: string, values: readonly unknown[] = []) {
    if (text.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 }

    // Services context resolver queries (public helper, not direct messaging access).
    if (text.includes("from services.engagements") && text.includes("where id = $1")) {
      const row = options.engagement
      return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
    }
    if (text.includes("from services.milestones m")) {
      const row = options.milestoneEngagement
      return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
    }
    if (text.includes("from services.jobs")) {
      const row = options.jobClientId ? { client_account_id: options.jobClientId } : null
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
    }
    if (text.includes("from services.engagements") && text.includes("where job_id = $1")) {
      const professionalId = text.includes("status = 'COMPLETED'")
        ? options.jobCompletedProfessionalId
        : options.jobProfessionalId
      const row = professionalId ? { professional_account_id: professionalId } : null
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
    }
    if (text.includes("from services.applications") && text.includes("job_id = $1")) {
      const ids =
        options.jobAcceptedProfessionalIds ??
        (options.jobAcceptedProfessionalId ? [options.jobAcceptedProfessionalId] : [])
      const rows = ids.map((professional_account_id) => ({ professional_account_id }))
      return { rows, rowCount: rows.length }
    }

    if (text.includes("insert into messaging.threads")) {
      inserts.push({ text, values })
      threadCounter += 1
      const id = `01900000-0000-7000-8000-${String(500 + threadCounter).padStart(12, "0")}`
      const row: ThreadRow = {
        id,
        context_type: String(values[0]) as ThreadRow["context_type"],
        context_id: String(values[1]),
        created_at: new Date(NOW),
        updated_at: new Date(NOW),
      }
      threads.set(id, row)
      return { rows: [{ ...row }], rowCount: 1 }
    }
    if (text.includes("insert into messaging.thread_participants")) {
      inserts.push({ text, values })
      const threadId = String(values[0])
      const accounts = [String(values[1]), String(values[2])]
      participants.set(threadId, accounts)
      return { rows: [], rowCount: 2 }
    }
    if (
      text.includes("from messaging.threads t") &&
      text.includes("join messaging.thread_participants p")
    ) {
      if (text.includes("where p.account_id = $1")) {
        const accountId = String(values[0])
        const rows = [...threads.values()]
          .filter((thread) => (participants.get(thread.id) ?? []).includes(accountId))
          .map((thread) => ({ ...thread }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("where t.id = $1 and p.account_id = $2")) {
        const thread = threads.get(String(values[0]))
        if (!thread || !(participants.get(thread.id) ?? []).includes(String(values[1]))) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [{ ...thread }], rowCount: 1 }
      }
    }
    if (text.includes("from messaging.threads t") && text.includes("where t.context_type = $1")) {
      const thread = [...threads.values()].find(
        (row) => row.context_type === values[0] && row.context_id === values[1],
      )
      return { rows: thread ? [{ ...thread }] : [], rowCount: thread ? 1 : 0 }
    }
    if (text.includes("update messaging.threads set updated_at")) {
      return { rows: [], rowCount: 1 }
    }
    if (
      text.includes("from messaging.thread_participants") &&
      text.includes("where thread_id = $1") &&
      !text.includes("account_id <> $2") &&
      text.includes("order by account_id asc")
    ) {
      const accounts = [...(participants.get(String(values[0])) ?? [])].sort()
      const rows = accounts.map((account_id) => ({ account_id }))
      return { rows, rowCount: rows.length }
    }
    if (text.includes("from messaging.thread_participants") && text.includes("account_id <> $2")) {
      const accounts = (participants.get(String(values[0])) ?? []).filter(
        (account) => account !== values[1],
      )
      const rows = accounts.map((account_id) => ({ account_id }))
      return { rows, rowCount: rows.length }
    }
    if (text.includes("insert into messaging.messages")) {
      inserts.push({ text, values })
      messageCounter += 1
      const id = `01900000-0000-7000-8000-${String(600 + messageCounter).padStart(12, "0")}`
      const row: MessageRow = {
        id,
        thread_id: String(values[0]),
        sender_account_id: String(values[1]),
        body: String(values[2]),
        created_at: new Date(NOW),
      }
      messages.set(id, row)
      return { rows: [{ ...row }], rowCount: 1 }
    }
    if (
      text.includes("from messaging.messages m") &&
      text.includes("join messaging.thread_participants p")
    ) {
      const message = messages.get(String(values[0]))
      const accountId = String(values[1])
      if (!message || !(participants.get(message.thread_id) ?? []).includes(accountId)) {
        return { rows: [], rowCount: 0 }
      }
      const thread = threads.get(message.thread_id)
      return {
        rows: [
          {
            ...message,
            context_type: thread?.context_type ?? "engagement",
            context_id: thread?.context_id ?? ENGAGEMENT_ID,
          },
        ],
        rowCount: 1,
      }
    }
    if (text.includes("from messaging.messages m") && text.includes("where m.thread_id = $1")) {
      const rows = [...messages.values()]
        .filter((message) => message.thread_id === values[0])
        .map((message) => ({ ...message }))
      return { rows, rowCount: rows.length }
    }
    if (text.includes("select id from messaging.messages where id = $1 and thread_id = $2")) {
      const message = messages.get(String(values[0]))
      const found = message && message.thread_id === values[1]
      return { rows: found ? [{ id: message.id }] : [], rowCount: found ? 1 : 0 }
    }
    if (text.includes("insert into messaging.thread_read_states")) {
      const key = `${String(values[0])}:${String(values[1])}`
      const row = { last_read_message_id: String(values[2]), last_read_at: new Date(NOW) }
      readStates.set(key, row)
      return {
        rows: [
          {
            thread_id: String(values[0]),
            account_id: String(values[1]),
            ...row,
          },
        ],
        rowCount: 1,
      }
    }
    if (text.includes("from messaging.thread_read_states")) {
      const key = `${String(values[0])}:${String(values[1])}`
      const row = readStates.get(key)
      return {
        rows: row
          ? [
              {
                thread_id: String(values[0]),
                account_id: String(values[1]),
                ...row,
              },
            ]
          : [],
        rowCount: row ? 1 : 0,
      }
    }
    if (text.includes("insert into messaging.message_attachments")) {
      inserts.push({ text, values })
      attachmentCounter += 1
      const id = `01900000-0000-7000-8000-${String(700 + attachmentCounter).padStart(12, "0")}`
      const row: AttachmentRow = {
        id,
        message_id: String(values[0]),
        owner_account_id: String(values[1]),
        object_key: String(values[2]),
        file_name: String(values[3]),
        content_type: String(values[4]),
        size_bytes: Number(values[5]),
        sha256: String(values[6]),
        scan_state: "PENDING",
        created_at: new Date(NOW),
      }
      attachments.set(id, row)
      return { rows: [{ id, scan_state: "PENDING" }], rowCount: 1 }
    }
    if (
      text.includes("select object_key, file_name, content_type, scan_state") &&
      text.includes("from messaging.message_attachments")
    ) {
      const row = attachments.get(String(values[0]))
      if (!row || row.message_id !== values[1]) return { rows: [], rowCount: 0 }
      return {
        rows: [
          {
            object_key: row.object_key,
            file_name: row.file_name,
            content_type: row.content_type,
            scan_state: row.scan_state,
          },
        ],
        rowCount: 1,
      }
    }
    if (
      text.includes("from messaging.message_attachments") &&
      text.includes("where message_id = $1")
    ) {
      const rows = [...attachments.values()]
        .filter((row) => row.message_id === values[0])
        .map((row) => ({
          id: row.id,
          message_id: row.message_id,
          file_name: row.file_name,
          content_type: row.content_type,
          size_bytes: row.size_bytes,
          sha256: row.sha256,
          scan_state: row.scan_state,
          created_at: row.created_at,
        }))
      return { rows, rowCount: rows.length }
    }
    return { rows: [], rowCount: 0 }
  }

  const transaction = { client, query: handle }
  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  return {
    service: new MessagingService(database, adminDisputes, storage),
    threads,
    participants,
    messages,
    attachments,
    audits,
    outbox,
    inserts,
    presignUploadCalls,
    presignDownloadCalls,
  }
}

function defaultHarness(options: HarnessOptions = {}) {
  return harness({
    engagement: {
      client_account_id: CLIENT_ACCOUNT_ID,
      professional_account_id: PRO_ACCOUNT_ID,
    },
    milestoneEngagement: {
      client_account_id: CLIENT_ACCOUNT_ID,
      professional_account_id: PRO_ACCOUNT_ID,
    },
    jobClientId: CLIENT_ACCOUNT_ID,
    jobProfessionalId: PRO_ACCOUNT_ID,
    threads: [
      {
        id: THREAD_ID,
        context_type: "engagement",
        context_id: ENGAGEMENT_ID,
        created_at: new Date(NOW),
        updated_at: new Date(NOW),
      },
    ],
    participants: { [THREAD_ID]: [CLIENT_ACCOUNT_ID, PRO_ACCOUNT_ID] },
    messages: [
      {
        id: MESSAGE_ID,
        thread_id: THREAD_ID,
        sender_account_id: CLIENT_ACCOUNT_ID,
        body: "Hello",
        created_at: new Date(NOW),
      },
    ],
    attachments: [
      {
        id: ATTACHMENT_ID,
        message_id: MESSAGE_ID,
        owner_account_id: CLIENT_ACCOUNT_ID,
        object_key: `messaging/${THREAD_ID}/${MESSAGE_ID}/01900000-0000-7000-8000-000000000210`,
        file_name: "plans.pdf",
        content_type: "application/pdf",
        size_bytes: 2048,
        sha256: SHA256,
        scan_state: "PENDING",
        created_at: new Date(NOW),
      },
    ],
    ...options,
  })
}

describe("messaging service — threads, participants and context scoping", () => {
  it("lists only threads the caller participates in", async () => {
    const h = defaultHarness()
    const list = await h.service.listThreads(clientActor)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      id: THREAD_ID,
      contextType: "engagement",
      contextId: ENGAGEMENT_ID,
    })
    await expect(h.service.listThreads(outsiderActor)).resolves.toEqual([])
  })

  it("opens a context thread for a participant and returns the existing thread on replay", async () => {
    const h = defaultHarness({ threads: [], participants: {} })
    const created = await h.service.createThread({
      ...clientActor,
      contextType: "engagement",
      contextId: ENGAGEMENT_ID,
    })
    expect(created).toMatchObject({ contextType: "engagement", contextId: ENGAGEMENT_ID })
    expect(h.participants.get(created.id)).toEqual([CLIENT_ACCOUNT_ID, PRO_ACCOUNT_ID])
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.threadCreated)

    const replay = await h.service.createThread({
      ...clientActor,
      contextType: "engagement",
      contextId: ENGAGEMENT_ID,
    })
    expect(replay.id).toBe(created.id)
    expect(h.audits).toHaveLength(1)
    expect(h.inserts.filter((entry) => entry.text.includes("messaging.threads"))).toHaveLength(1)
  })

  it("hides and denies a job thread when the job's current professional changed", async () => {
    const staleThreadId = "01900000-0000-7000-8000-000000000299"
    const h = harness({
      jobClientId: CLIENT_ACCOUNT_ID,
      jobProfessionalId: OUTSIDER_ACCOUNT_ID,
      threads: [
        {
          id: staleThreadId,
          context_type: "job",
          context_id: JOB_ID,
          created_at: new Date(NOW),
          updated_at: new Date(NOW),
        },
      ],
      participants: { [staleThreadId]: [CLIENT_ACCOUNT_ID, PRO_ACCOUNT_ID] },
      messages: [
        {
          id: MESSAGE_ID,
          thread_id: staleThreadId,
          sender_account_id: PRO_ACCOUNT_ID,
          body: "Message from the previous professional",
          created_at: new Date(NOW),
        },
      ],
    })

    for (const actor of [proActor, clientActor]) {
      await expect(
        h.service.getThread({ ...actor, threadId: staleThreadId }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
      await expect(
        h.service.listMessages({ ...actor, threadId: staleThreadId }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
      await expect(
        h.service.sendMessage({
          ...actor,
          threadId: staleThreadId,
          body: "Still here?",
          idempotencyKey: "stale-job-thread-0001",
          requestHash: "stale-job-thread-hash",
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
      await expect(
        h.service.listAttachments({ ...actor, messageId: MESSAGE_ID }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
      await expect(h.service.listThreads(actor)).resolves.toEqual([])
    }

    await expect(
      h.service.getThread({ ...outsiderActor, threadId: staleThreadId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.createThread({ ...clientActor, contextType: "job", contextId: JOB_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("resolves job, milestone and dispute contexts and denies non-parties", async () => {
    const job = harness({
      jobClientId: CLIENT_ACCOUNT_ID,
      jobAcceptedProfessionalId: PRO_ACCOUNT_ID,
    })
    await expect(
      job.service.createThread({ ...proActor, contextType: "job", contextId: JOB_ID }),
    ).resolves.toMatchObject({ contextType: "job", contextId: JOB_ID })
    expect(job.participants.values().next().value).toEqual([CLIENT_ACCOUNT_ID, PRO_ACCOUNT_ID])

    const jobNoPro = harness({ jobClientId: CLIENT_ACCOUNT_ID })
    await expect(
      jobNoPro.service.createThread({ ...clientActor, contextType: "job", contextId: JOB_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const milestone = harness({
      milestoneEngagement: {
        client_account_id: CLIENT_ACCOUNT_ID,
        professional_account_id: PRO_ACCOUNT_ID,
      },
    })
    await expect(
      milestone.service.createThread({
        ...clientActor,
        contextType: "milestone",
        contextId: MILESTONE_ID,
      }),
    ).resolves.toMatchObject({ contextType: "milestone", contextId: MILESTONE_ID })

    const dispute = harness({
      dispute: { openedByAccountId: CLIENT_ACCOUNT_ID, respondentAccountId: PRO_ACCOUNT_ID },
    })
    await expect(
      dispute.service.createThread({
        ...clientActor,
        contextType: "dispute",
        contextId: DISPUTE_ID,
      }),
    ).resolves.toMatchObject({ contextType: "dispute", contextId: DISPUTE_ID })

    const outsider = defaultHarness()
    await expect(
      outsider.service.createThread({
        ...outsiderActor,
        contextType: "engagement",
        contextId: ENGAGEMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      outsider.service.createThread({
        ...clientActor,
        contextType: "engagement",
        contextId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("hides thread reads and message history from non-participants", async () => {
    const h = defaultHarness()
    await expect(
      h.service.getThread({ ...clientActor, threadId: THREAD_ID }),
    ).resolves.toMatchObject({
      id: THREAD_ID,
    })
    await expect(
      h.service.listMessages({ ...proActor, threadId: THREAD_ID }),
    ).resolves.toHaveLength(1)
    await expect(
      h.service.getThread({ ...outsiderActor, threadId: THREAD_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.listMessages({ ...outsiderActor, threadId: THREAD_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.getThread({ ...clientActor, threadId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})

describe("messaging service — message send, idempotency and read state", () => {
  it("sends one participant message, emits audit and a body-free outbox event, and replays idempotently", async () => {
    const h = defaultHarness()
    const input = {
      ...clientActor,
      threadId: THREAD_ID,
      body: "  Hello there  ",
      idempotencyKey: "message-key-000001",
      requestHash: "hash-1",
    }
    const sent = await h.service.sendMessage(input)
    expect(sent).toMatchObject({
      threadId: THREAD_ID,
      senderAccountId: CLIENT_ACCOUNT_ID,
      body: "Hello there",
    })
    expect(h.messages.size).toBe(2)
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.messageSent)
    expect(h.outbox).toHaveLength(1)
    expect(h.outbox[0]?.slice(0, 3)).toEqual(["message.received", "message", sent.id])
    expect(JSON.parse(String(h.outbox[0]?.[3]))).toEqual({
      messageId: sent.id,
      threadId: THREAD_ID,
      senderAccountId: CLIENT_ACCOUNT_ID,
      recipientAccountId: PRO_ACCOUNT_ID,
    })
    expect(JSON.stringify(h.audits[0])).not.toContain("Hello there")
    expect(JSON.stringify(h.outbox[0])).not.toContain("Hello there")

    const replay = await h.service.sendMessage(input)
    expect(replay).toEqual(sent)
    expect(h.messages.size).toBe(2)
    expect(h.audits).toHaveLength(1)
    expect(h.outbox).toHaveLength(1)

    await expect(
      h.service.sendMessage({ ...input, body: "Different body", requestHash: "hash-2" }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })

  it("denies non-participant sends and invalid bodies", async () => {
    const h = defaultHarness()
    await expect(
      h.service.sendMessage({
        ...outsiderActor,
        threadId: THREAD_ID,
        body: "Hello",
        idempotencyKey: "message-key-outsider",
        requestHash: "hash-out",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    for (const body of ["", "   ", "x".repeat(4001), "bad\u0000body"]) {
      await expect(
        h.service.sendMessage({
          ...clientActor,
          threadId: THREAD_ID,
          body,
          idempotencyKey: "message-key-invalid",
          requestHash: "hash-invalid",
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })

  it("marks and reads a participant's read state with audit and thread-message validation", async () => {
    const h = defaultHarness()
    await expect(h.service.getReadState({ ...proActor, threadId: THREAD_ID })).resolves.toEqual({
      threadId: THREAD_ID,
      accountId: PRO_ACCOUNT_ID,
      lastReadMessageId: null,
      lastReadAt: null,
    })
    const marked = await h.service.markThreadRead({
      ...proActor,
      threadId: THREAD_ID,
      lastReadMessageId: MESSAGE_ID,
    })
    expect(marked).toMatchObject({
      threadId: THREAD_ID,
      accountId: PRO_ACCOUNT_ID,
      lastReadMessageId: MESSAGE_ID,
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.threadReadMarked)
    await expect(
      h.service.getReadState({ ...proActor, threadId: THREAD_ID }),
    ).resolves.toMatchObject({ lastReadMessageId: MESSAGE_ID })

    await expect(
      h.service.markThreadRead({
        ...proActor,
        threadId: THREAD_ID,
        lastReadMessageId: "01900000-0000-7000-8000-000000000999",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.service.markThreadRead({
        ...outsiderActor,
        threadId: THREAD_ID,
        lastReadMessageId: MESSAGE_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})

describe("messaging service — private attachments, scanning gate and signed reads", () => {
  it("issues a private-documents upload only for the message sender and lists metadata without keys", async () => {
    const h = defaultHarness()
    const upload = await h.service.beginAttachmentUpload({
      ...clientActor,
      messageId: MESSAGE_ID,
      fileName: "  plans.pdf  ",
      contentType: "application/pdf",
      sizeBytes: 2048,
      sha256: SHA256,
    })
    expect(upload).toMatchObject({
      uploadUrl: "https://storage.test/upload",
      headers: { "content-type": "application/pdf" },
      scanState: "PENDING",
    })
    expect(h.presignUploadCalls).toHaveLength(1)
    expect(h.presignUploadCalls[0]).toMatchObject({
      contentType: "application/pdf",
      expiresIn: 600,
    })
    expect(String(h.presignUploadCalls[0]?.key)).toMatch(
      new RegExp(`^messaging/${THREAD_ID}/${MESSAGE_ID}/[0-9a-f-]{36}$`),
    )
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.attachmentUploadGranted)
    expect(JSON.stringify(h.audits[0])).not.toContain("plans.pdf")
    expect(JSON.stringify(h.audits[0])).not.toContain("messaging/")

    const metadata = await h.service.listAttachments({ ...proActor, messageId: MESSAGE_ID })
    expect(metadata).toHaveLength(2)
    expect(metadata[0]).not.toHaveProperty("objectKey")
    expect(metadata[0]).not.toHaveProperty("bucket")
    expect(JSON.stringify(metadata)).not.toContain("messaging/")

    await expect(
      h.service.beginAttachmentUpload({
        ...proActor,
        messageId: MESSAGE_ID,
        fileName: "plans.pdf",
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: SHA256,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      h.service.listAttachments({ ...outsiderActor, messageId: MESSAGE_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("refuses invalid files and unconfigured storage before signing", async () => {
    const h = defaultHarness()
    for (const bad of [
      { fileName: "x.svg", contentType: "image/svg+xml", sizeBytes: 1024, sha256: SHA256 },
      { fileName: "x.pdf", contentType: "application/pdf", sizeBytes: 0, sha256: SHA256 },
      {
        fileName: "x.pdf",
        contentType: "application/pdf",
        sizeBytes: 25 * 1024 * 1024 + 1,
        sha256: SHA256,
      },
      { fileName: "../x.pdf", contentType: "application/pdf", sizeBytes: 1024, sha256: SHA256 },
      { fileName: "x.pdf", contentType: "application/pdf", sizeBytes: 1024, sha256: "short" },
    ]) {
      await expect(
        h.service.beginAttachmentUpload({ ...clientActor, messageId: MESSAGE_ID, ...bad }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(h.presignUploadCalls).toHaveLength(0)

    const unconfigured = defaultHarness({ storageConfigured: false })
    await expect(
      unconfigured.service.beginAttachmentUpload({
        ...clientActor,
        messageId: MESSAGE_ID,
        fileName: "plans.pdf",
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: SHA256,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
    await expect(
      unconfigured.service.signedAttachmentRead({
        ...clientActor,
        messageId: MESSAGE_ID,
        attachmentId: ATTACHMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
  })

  it("serves signed reads only after CLEAN scan, forces attachment disposition and audits access", async () => {
    const pending = defaultHarness()
    await expect(
      pending.service.signedAttachmentRead({
        ...proActor,
        messageId: MESSAGE_ID,
        attachmentId: ATTACHMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(pending.presignDownloadCalls).toHaveLength(0)

    const h = defaultHarness({
      attachments: [
        {
          id: ATTACHMENT_ID,
          message_id: MESSAGE_ID,
          owner_account_id: CLIENT_ACCOUNT_ID,
          object_key: `messaging/${THREAD_ID}/${MESSAGE_ID}/01900000-0000-7000-8000-000000000210`,
          file_name: "plans.pdf",
          content_type: "application/pdf",
          size_bytes: 2048,
          sha256: SHA256,
          scan_state: "CLEAN",
          created_at: new Date(NOW),
        },
      ],
    })
    const read = await h.service.signedAttachmentRead({
      ...proActor,
      messageId: MESSAGE_ID,
      attachmentId: ATTACHMENT_ID,
    })
    expect(read).toEqual({ url: "https://storage.test/read", expiresAt: NOW })
    expect(h.presignDownloadCalls).toHaveLength(1)
    expect(h.presignDownloadCalls[0]).toMatchObject({
      expiresIn: 300,
      contentType: "application/pdf",
      contentDisposition: 'attachment; filename="plans.pdf"',
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(MESSAGING_AUDIT_ACTIONS.attachmentReadGranted)
    expect(JSON.stringify(h.audits[0])).not.toContain("messaging/")

    await expect(
      h.service.signedAttachmentRead({
        ...outsiderActor,
        messageId: MESSAGE_ID,
        attachmentId: ATTACHMENT_ID,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("states the recorded G0-05 scope and declares every messaging audit action", () => {
    expect(MESSAGING_ENCRYPTION_POSITION).toEqual({
      scope: "transport_and_storage_at_rest",
      endToEndEncryptionClaimed: false,
    })
    for (const action of Object.values(MESSAGING_AUDIT_ACTIONS)) {
      expect(findEp02AuditAction(action), action).toBeDefined()
    }
  })
})
