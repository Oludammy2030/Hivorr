import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { ApiConfig } from "../server/src/config"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import { evaluateReleaseTiming } from "../server/src/domain/ep04-split"
import type { ObjectStorage } from "../server/src/integrations/storage"
import {
  LogisticsDeliveryEvidenceService,
  LogisticsDeliveryService,
} from "../server/src/modules/logistics"
import { derivePodConfirmationCode } from "../server/src/modules/logistics/pod-confirmation"
import { createDeliveryForAcceptedAssignment } from "../server/src/modules/logistics/delivery.service"
import { EvidenceScanRepository } from "../server/src/worker/evidence-scan-repository"

/**
 * Delivery legs, ordered stops, tracking events and private proof-of-delivery
 * integration against PostgreSQL 17 with every migration applied (EP-04-021).
 * Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_delivery_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-delivery-integration",
  correlationId: "corr-delivery-integration",
}

const SHA = "b".repeat(64)
const POD_CONFIRMATION_KEY = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD="
const ASSIGNMENT_ID = "01900000-0000-7000-8000-00000000a301"
const CONTEXT_ID = "01900000-0000-7000-8000-00000000d301"

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let buyer: Account
let seller: Account
let rider: Account
let outsider: Account
let assignmentId = ASSIGNMENT_ID
let deliveryId = ""

const uploadCalls: { key: string; contentType: string; expiresIn: number }[] = []
const downloadCalls: { key: string; expiresIn: number }[] = []
const storage = {
  provider: "fake",
  configured: true,
  presignUpload(input: { key: string; contentType: string; expiresIn: number }) {
    uploadCalls.push(input)
    return {
      url: `https://storage.test/upload/${encodeURIComponent(input.key)}?expires=600`,
      expiresAt: "2026-12-23T00:10:00.000Z",
      headers: { "content-type": input.contentType },
    }
  },
  presignDownload(input: { key: string; expiresIn: number }) {
    downloadCalls.push(input)
    return {
      url: `https://storage.test/read/${encodeURIComponent(input.key)}?expires=300`,
      expiresAt: "2026-12-23T00:05:00.000Z",
    }
  },
  async head() {
    return { exists: true, sizeBytes: 2048, contentType: "image/jpeg" }
  },
  async openRead() {
    return { found: false as const }
  },
  async remove() {
    return undefined
  },
} as unknown as ObjectStorage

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

function deliveryService(keyId = "v1") {
  return new LogisticsDeliveryService(adapterFor("hivorr_api"), undefined, {
    podConfirmation: { key: POD_CONFIRMATION_KEY, keyId },
  } as unknown as ApiConfig)
}

function evidenceService() {
  return new LogisticsDeliveryEvidenceService(adapterFor("hivorr_api"), storage)
}

function actorFor(account: Account) {
  return { accountId: account.accountId, userId: account.userId, context }
}

function expectFailure(promise: Promise<unknown>, code: string, statusCode: number) {
  return expect(promise).rejects.toMatchObject({ code, statusCode })
}

async function seedAccount(
  label: string,
  options: { readonly activities?: readonly string[]; readonly lanes?: readonly string[] } = {},
): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier, status) values ($1, 'tier_1', 'active') returning id",
    [`Delivery ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `delivery-${label}-${RUN}@example.test`],
  )
  const userId = user.rows[0]!.id
  await db.query(
    "insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')",
    [userId, accountId],
  )
  for (const activity of options.activities ?? []) {
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, $2, 'ACTIVE')`,
      [accountId, activity],
    )
  }
  for (const lane of options.lanes ?? []) {
    await db.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'APPROVED')`,
      [accountId, lane],
    )
  }
  return { accountId, userId }
}

async function createAcceptedAssignmentAndDelivery(): Promise<{
  assignmentId: string
  deliveryId: string
}> {
  const inserted = await db.query<{ id: string }>(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED', now(), now() + interval '10 minutes')
     returning id`,
    [CONTEXT_ID, rider.accountId, buyer.accountId, seller.accountId],
  )
  assignmentId = inserted.rows[0]!.id
  await adapterFor("hivorr_api").withTransaction(
    { identity: { accountId: rider.accountId, userId: rider.userId } },
    async (transaction) => {
      await transaction.query(
        "update logistics.assignments set status = 'ACCEPTED' where id = $1",
        [assignmentId],
      )
    },
  )
  let createdDeliveryId = ""
  await adapterFor("hivorr_api").withTransaction(
    { identity: { accountId: rider.accountId, userId: rider.userId } },
    async (transaction) => {
      createdDeliveryId = await createDeliveryForAcceptedAssignment(transaction, {
        assignmentId,
        contextType: "order",
        contextId: CONTEXT_ID,
        requesterAccountId: buyer.accountId,
        providerAccountId: rider.accountId,
        pickupArea: "Lagos Storefront",
        dropoffArea: "Lagos, Lagos",
        podConfirmation: { key: POD_CONFIRMATION_KEY, keyId: "v1" },
      })
    },
  )
  return { assignmentId, deliveryId: createdDeliveryId }
}

async function auditCount(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function outboxForDelivery(id: string) {
  const result = await db.query<{
    event_type: string
    aggregate_type: string
    aggregate_id: string
    payload: Record<string, unknown>
  }>(
    `select event_type, aggregate_type, aggregate_id, payload
       from platform.outbox
      where aggregate_type = 'logistics_delivery' and aggregate_id = $1
      order by occurred_at asc, id asc`,
    [id],
  )
  return result.rows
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
  await db.query("grant hivorr_worker to postgres with set true")

  pool = new Pool({ connectionString: url.toString(), max: 12 })

  buyer = await seedAccount("buyer", {
    activities: ["market.buy", "errands.request"],
  })
  seller = await seedAccount("seller", {
    activities: ["market.sell"],
    lanes: ["identity", "seller"],
  })
  rider = await seedAccount("rider", {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', 'Delivery Rider', 'delivery rider',
             decode(repeat('cd', 32), 'hex'), 'test-key', '4321', $2,
             'verified', now())`,
    [rider.accountId, createHash("sha256").update(`delivery-rider-${RUN}`).digest("hex")],
  )
  outsider = await seedAccount("outsider", {
    activities: ["market.buy"],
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

describeIntegration("delivery legs, stops, tracking and proof-of-delivery integration", () => {
  it("creates a delivery on assignment acceptance and enforces participant-only reads and rider-only actions", async () => {
    const created = await createAcceptedAssignmentAndDelivery()
    deliveryId = created.deliveryId
    expect(deliveryId).toMatch(/^[0-9a-f-]{36}$/)

    const delivery = await deliveryService().getByAssignment({
      ...actorFor(buyer),
      assignmentId,
    })
    expect(delivery).toMatchObject({
      id: deliveryId,
      assignmentId,
      contextType: "order",
      contextId: CONTEXT_ID,
      status: "ASSIGNED",
      completedAt: null,
    })
    expect(delivery.stops.map((stop) => `${stop.sequence}:${stop.label}:${stop.status}`)).toEqual([
      "1:Lagos Storefront:PENDING",
      "2:Lagos, Lagos:PENDING",
    ])
    expect(delivery.legs).toEqual([
      {
        id: expect.any(String),
        deliveryId,
        sequence: 1,
        status: "PENDING",
        startedAt: null,
        completedAt: null,
      },
    ])
    await expect(deliveryService().getById({ ...actorFor(rider), deliveryId })).resolves.toEqual(
      delivery,
    )

    await expectFailure(
      deliveryService().getById({ ...actorFor(outsider), deliveryId }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      deliveryService().getByAssignment({
        ...actorFor(outsider),
        assignmentId,
      }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      deliveryService().progress({
        ...actorFor(buyer),
        deliveryId,
        action: "PICK_UP",
      }),
      "FORBIDDEN",
      403,
    )
    await expectFailure(
      evidenceService().beginUpload({
        ...actorFor(buyer),
        deliveryId,
        contentType: "image/jpeg",
        sizeBytes: 2048,
        sha256: SHA,
      }),
      "FORBIDDEN",
      403,
    )

    // RLS/grants: outsider sees no delivery/stops/legs/events/evidence and cannot mutate.
    const rls = await adapterFor("hivorr_api").withTransaction(
      { identity: { accountId: outsider.accountId, userId: outsider.userId } },
      async (transaction) => {
        const count = async (table: string) =>
          (
            await transaction.query<{ count: number }>(
              `select count(*)::int as count from logistics.${table}`,
            )
          ).rows[0]!.count
        const update = await transaction.query(
          "update logistics.deliveries set status = 'CANCELLED' where id = $1",
          [deliveryId],
        )
        return {
          deliveries: await count("deliveries"),
          stops: await count("delivery_stops"),
          legs: await count("delivery_legs"),
          events: await count("delivery_events"),
          evidence: await count("delivery_evidence"),
          updated: update.rowCount,
        }
      },
    )
    expect(rls).toEqual({
      deliveries: 0,
      stops: 0,
      legs: 0,
      events: 0,
      evidence: 0,
      updated: 0,
    })
  })

  it("enforces ordered multi-stop progression and rejects out-of-order/illegal transitions", async () => {
    const service = deliveryService()
    await expectFailure(
      service.completeStop({ ...actorFor(rider), deliveryId, stopId: "" }),
      "NOT_FOUND",
      404,
    )
    const initial = await service.getById({ ...actorFor(rider), deliveryId })
    const stopOneId = initial.stops[0]!.id
    const stopTwoId = initial.stops[1]!.id

    await expectFailure(
      service.completeStop({ ...actorFor(rider), deliveryId, stopId: stopOneId }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const picked = await service.progress({
      ...actorFor(rider),
      deliveryId,
      action: "PICK_UP",
    })
    expect(picked.status).toBe("PICKED_UP")
    expect(picked.stops[0]?.status).toBe("ARRIVED")

    await expectFailure(
      service.completeStop({ ...actorFor(rider), deliveryId, stopId: stopTwoId }),
      "DELIVERY_STOP_OUT_OF_ORDER",
      409,
    )
    // Database trigger independently refuses completing/arriving a later stop first.
    let dbOutOfOrder = false
    try {
      await adapterFor("hivorr_api").withTransaction(
        { identity: { accountId: rider.accountId, userId: rider.userId } },
        async (transaction) => {
          await transaction.query(
            "update logistics.delivery_stops set status = 'ARRIVED' where id = $1",
            [stopTwoId],
          )
        },
      )
    } catch (error) {
      dbOutOfOrder =
        (error as { code?: string }).code === "23514" &&
        String((error as Error).message).includes("delivery_stop_out_of_order")
    }
    expect(dbOutOfOrder).toBe(true)

    await expectFailure(
      service.progress({ ...actorFor(rider), deliveryId, action: "START_TRANSIT" }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const stopOne = await service.completeStop({
      ...actorFor(rider),
      deliveryId,
      stopId: stopOneId,
    })
    expect(stopOne.stops[0]?.status).toBe("COMPLETED")
    await expectFailure(
      service.progress({
        ...actorFor(rider),
        deliveryId,
        action: "PICK_UP",
        stopId: stopOneId,
      }),
      "VALIDATION_FAILED",
      400,
    )
    const transit = await service.progress({
      ...actorFor(rider),
      deliveryId,
      action: "START_TRANSIT",
    })
    expect(transit.status).toBe("IN_TRANSIT")
    expect(transit.legs[0]?.status).toBe("IN_PROGRESS")
    expect(transit.legs[0]?.startedAt).not.toBeNull()
    await expectFailure(
      service.progress({
        ...actorFor(rider),
        deliveryId,
        action: "ARRIVE",
        stopId: stopOneId,
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const arrived = await service.progress({
      ...actorFor(rider),
      deliveryId,
      action: "ARRIVE",
      stopId: stopTwoId,
    })
    expect(arrived.status).toBe("ARRIVED")
    expect(arrived.stops[1]?.status).toBe("ARRIVED")
    await expectFailure(
      service.complete({
        ...actorFor(rider),
        deliveryId,
        confirmationCode: derivePodConfirmationCode(POD_CONFIRMATION_KEY, deliveryId),
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )
    const stopTwo = await service.completeStop({
      ...actorFor(rider),
      deliveryId,
      stopId: stopTwoId,
    })
    expect(stopTwo.stops.every((stop) => stop.status === "COMPLETED")).toBe(true)
  })

  it("requires clean private proof, gates signing/audit and completes with release-eligibility timestamp", async () => {
    const reports = deliveryService()
    const evidence = evidenceService()

    const deliveryBeforeProof = await reports.getById({
      ...actorFor(rider),
      deliveryId,
    })
    expect(deliveryBeforeProof.status).toBe("ARRIVED")
    await expectFailure(
      reports.complete({
        ...actorFor(rider),
        deliveryId,
        confirmationCode: derivePodConfirmationCode(POD_CONFIRMATION_KEY, deliveryId),
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )

    const infectedUpload = await evidence.beginUpload({
      ...actorFor(rider),
      deliveryId,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      sha256: SHA,
    })
    expect(infectedUpload.scanState).toBe("PENDING")
    const storedInfected = await db.query<{
      id: string
      delivery_id: string
      uploader_account_id: string
      object_key: string
      content_type: string
      size_bytes: string
      sha256: string
      scan_attempts: number
      uploaded_at: string
      bucket: string
    }>(
      `select id, delivery_id, uploader_account_id, object_key, content_type,
              size_bytes::text, sha256, scan_attempts, uploaded_at::text, bucket
         from logistics.delivery_evidence where id = $1`,
      [infectedUpload.evidenceId],
    )
    expect(storedInfected.rows[0]).toMatchObject({
      delivery_id: deliveryId,
      uploader_account_id: rider.accountId,
      content_type: "image/jpeg",
      size_bytes: "2048",
      sha256: SHA,
      scan_attempts: 0,
      bucket: "private-documents",
    })
    expect(storedInfected.rows[0]!.object_key).toMatch(
      new RegExp(`^logistics/${deliveryId}/${rider.accountId}/`),
    )
    expect(uploadCalls.at(-1)).toMatchObject({
      key: storedInfected.rows[0]!.object_key,
      contentType: "image/jpeg",
      expiresIn: 600,
    })
    await expectFailure(
      evidence.signedRead({
        ...actorFor(buyer),
        deliveryId,
        evidenceId: infectedUpload.evidenceId,
      }),
      "CONFLICT",
      409,
    )

    // Worker role claims/decides the reference through narrow definer functions.
    const worker = await adapterFor("hivorr_worker").withTransaction({}, async (tx) => {
      const claimed = await tx.query<{ id: string; attempts: number }>(
        "select id, attempts from logistics.claim_evidence_for_scan($1, $2, $3)",
        ["worker-role", 10, 60_000],
      )
      const target = claimed.rows.find((row) => row.id === infectedUpload.evidenceId)
      expect(target?.attempts).toBe(1)
      const decided = await tx.query<{ state: string }>(
        "select logistics.record_evidence_scan($1, $2, $3, $4) as state",
        [infectedUpload.evidenceId, "worker-role", "INFECTED", "eicar test signature"],
      )
      return { claimedCount: claimed.rowCount, state: decided.rows[0]?.state }
    })
    expect(worker).toEqual({ claimedCount: 1, state: "INFECTED" })
    await expectFailure(
      reports.complete({
        ...actorFor(rider),
        deliveryId,
        evidenceIds: [infectedUpload.evidenceId],
        confirmationCode: derivePodConfirmationCode(POD_CONFIRMATION_KEY, deliveryId),
      }),
      "INVALID_STATE_TRANSITION",
      409,
    )

    const cleanUpload = await evidence.beginUpload({
      ...actorFor(rider),
      deliveryId,
      contentType: "image/png",
      sizeBytes: 4096,
      sha256: "c".repeat(64),
    })
    const repository = new EvidenceScanRepository(pool, "scan-worker-a", 60_000)
    const claimed = await repository.claim(50)
    const claimedRow = claimed.find((row) => row.id === cleanUpload.evidenceId)
    expect(claimedRow).toMatchObject({
      source: "logistics",
      accountId: rider.accountId,
      contentType: "image/png",
      sizeBytes: 4096,
      sha256: "c".repeat(64),
      attempts: 1,
    })
    await repository.record(cleanUpload.evidenceId, "CLEAN", "stream: OK", "logistics")
    const cleanRow = await db.query<{ scan_state: string; scanned_at: string | null }>(
      "select scan_state, scanned_at::text from logistics.delivery_evidence where id = $1",
      [cleanUpload.evidenceId],
    )
    expect(cleanRow.rows[0]!.scan_state).toBe("CLEAN")
    expect(cleanRow.rows[0]!.scanned_at).not.toBeNull()

    await expectFailure(
      evidence.signedRead({
        ...actorFor(outsider),
        deliveryId,
        evidenceId: cleanUpload.evidenceId,
      }),
      "NOT_FOUND",
      404,
    )
    const read = await evidence.signedRead({
      ...actorFor(buyer),
      deliveryId,
      evidenceId: cleanUpload.evidenceId,
    })
    expect(read.url).toMatch(/^https:\/\/storage\.test\/read\//)
    expect(downloadCalls.at(-1)).toMatchObject({ expiresIn: 300 })
    expect(
      await auditCount("logistics.proof_of_delivery_read_granted", cleanUpload.evidenceId),
    ).toBe(1)
    const readAudit = await db.query<{
      actor_id: string
      target_type: string
      after_summary: Record<string, unknown>
    }>(
      `select actor_id, target_type, after_summary from platform.audit_log
        where action = 'logistics.proof_of_delivery_read_granted' and target_id = $1`,
      [cleanUpload.evidenceId],
    )
    expect(readAudit.rows[0]).toMatchObject({
      actor_id: buyer.userId,
      target_type: "delivery_evidence",
      after_summary: { deliveryId, scanState: "CLEAN" },
    })
    expect(JSON.stringify(readAudit.rows[0])).not.toContain("logistics/")

    const view = await evidence.getProofView({ ...actorFor(buyer), deliveryId })
    expect(view.note).toBeNull()
    expect(view.recordedAt).toBeNull()
    expect(view.evidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          evidenceId: infectedUpload.evidenceId,
          scanState: "INFECTED",
        }),
        expect.objectContaining({
          evidenceId: cleanUpload.evidenceId,
          contentType: "image/png",
          sizeBytes: 4096,
          scanState: "CLEAN",
        }),
      ]),
    )
    const serializedView = JSON.stringify(view)
    expect(serializedView).not.toContain("logistics/")
    expect(serializedView).not.toContain("private-documents")

    const completed = await reports.complete({
      ...actorFor(rider),
      deliveryId,
      note: "  Left with the recipient  ",
      evidenceIds: [cleanUpload.evidenceId],
      confirmationCode: derivePodConfirmationCode(POD_CONFIRMATION_KEY, deliveryId),
    })
    expect(completed.status).toBe("DELIVERED")
    expect(completed.completedAt).not.toBeNull()
    expect(completed.legs[0]?.status).toBe("COMPLETED")
    expect(completed.legs[0]?.completedAt).not.toBeNull()

    const storedDelivery = await db.query<{
      status: string
      proof_note: string
      proof_recorded_at: Date | null
      proof_recorded_by_account_id: string
      completed_at: Date | null
    }>(
      `select status, proof_note, proof_recorded_at, proof_recorded_by_account_id, completed_at
         from logistics.deliveries where id = $1`,
      [deliveryId],
    )
    expect(storedDelivery.rows[0]).toMatchObject({
      status: "DELIVERED",
      proof_note: "Left with the recipient",
      proof_recorded_by_account_id: rider.accountId,
    })
    expect(storedDelivery.rows[0]!.proof_recorded_at).not.toBeNull()
    expect(storedDelivery.rows[0]!.completed_at).not.toBeNull()

    const outbox = await outboxForDelivery(deliveryId)
    expect(outbox.map((event) => event.event_type)).toContain("logistics.delivery_progressed")
    expect(
      outbox.filter((event) => event.event_type === "logistics.delivery_progressed"),
    ).toHaveLength(5)
    const completionEvent = outbox.find(
      (event) => event.event_type === "logistics.delivery_completed",
    )
    expect(completionEvent?.payload).toMatchObject({
      deliveryId,
      assignmentId,
      contextType: "order",
      contextId: CONTEXT_ID,
      requesterAccountId: buyer.accountId,
      providerAccountId: rider.accountId,
      completedAt: completed.completedAt,
      completedStops: 2,
      proofEvidenceCount: 1,
      proofEvidenceIds: [cleanUpload.evidenceId],
    })
    expect(JSON.stringify(outbox)).not.toContain("Lagos Storefront")
    expect(JSON.stringify(outbox)).not.toContain("Left with the recipient")

    expect(await auditCount("logistics.delivery_completed", deliveryId)).toBe(1)
    expect(await auditCount("logistics.delivery_stop_completed", deliveryId)).toBe(2)
    const completionAudit = await db.query<{
      actor_id: string
      capability: string | null
      after_summary: Record<string, unknown>
    }>(
      `select actor_id, capability, after_summary from platform.audit_log
        where action = 'logistics.delivery_completed' and target_id = $1`,
      [deliveryId],
    )
    expect(completionAudit.rows[0]).toMatchObject({
      actor_id: rider.userId,
      capability: "logistics.delivery.complete",
      after_summary: {
        status: "DELIVERED",
        completedStops: 2,
        proofEvidenceCount: 1,
        hasNote: true,
      },
    })
    expect(JSON.stringify(completionAudit.rows[0])).not.toContain("Left with the recipient")

    const proofAfter = await evidence.getProofView({
      ...actorFor(rider),
      deliveryId,
    })
    expect(proofAfter).toMatchObject({
      deliveryId,
      note: "Left with the recipient",
      recordedAt: completed.completedAt,
    })

    // Completion timestamp feeds D-04-06 release timing without any ledger posting.
    const timing = evaluateReleaseTiming({
      deliveredAt: completed.completedAt,
      confirmedAt: null,
      disputeOpen: false,
      now: completed.completedAt!,
    })
    expect(timing).toEqual({
      eligible: false,
      reason: "AWAITING_WINDOW",
      autoReleaseAt: new Date(
        Date.parse(completed.completedAt!) + 48 * 60 * 60 * 1_000,
      ).toISOString(),
    })
    const ledgerEntries = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    expect(ledgerEntries.rows[0]!.count).toBe(0)

    const events = await reports.listEvents({ ...actorFor(buyer), deliveryId })
    expect(events.map((event) => event.eventType)).toEqual([
      "DELIVERY_STATUS_CHANGED",
      "DELIVERY_PROGRESS",
      "STOP_COMPLETED",
      "DELIVERY_PROGRESS",
      "DELIVERY_PROGRESS",
      "STOP_COMPLETED",
      "DELIVERY_COMPLETED",
    ])
    expect(events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(JSON.stringify(events)).not.toContain("Lagos Storefront")
    await expectFailure(reports.listEvents({ ...actorFor(outsider), deliveryId }), "NOT_FOUND", 404)

    // Append-only and retained evidence: no delete path; decided evidence cannot be re-decided.
    let redecideRejected = false
    try {
      await adapterFor("hivorr_worker").withTransaction(
        { identity: { accountId: rider.accountId, userId: rider.userId } },
        async (transaction) => {
          await transaction.query("select logistics.record_evidence_scan($1, $2, $3, $4)", [
            cleanUpload.evidenceId,
            "worker-role",
            "FAILED",
            "too late",
          ])
        },
      )
    } catch (error) {
      redecideRejected =
        (error as { code?: string }).code === "23514" &&
        String((error as Error).message).includes("evidence_scan_already_decided")
    }
    expect(redecideRejected).toBe(true)
    let eventDeleteRejected = false
    try {
      await db.query("delete from logistics.delivery_events where delivery_id = $1", [deliveryId])
    } catch (error) {
      eventDeleteRejected =
        (error as { code?: string }).code === "42501" &&
        String((error as Error).message).includes("logistics_record_append_only")
    }
    expect(eventDeleteRejected).toBe(true)
    let deliveryDeleteRejected = false
    try {
      await db.query("delete from logistics.deliveries where id = $1", [deliveryId])
    } catch (error) {
      deliveryDeleteRejected =
        (error as { code?: string }).code === "42501" &&
        String((error as Error).message).includes("logistics_record_retained")
    }
    expect(deliveryDeleteRejected).toBe(true)
  })

  it("enforces recipient-only confirmation-code view, failed-attempt locking and consumed-code completion", async () => {
    const created = await createAcceptedAssignmentAndDelivery()
    const id = created.deliveryId
    const reports = deliveryService()
    const evidence = evidenceService()
    const code = derivePodConfirmationCode(POD_CONFIRMATION_KEY, id)

    const view = await reports.getRecipientConfirmationCode({
      ...actorFor(buyer),
      deliveryId: id,
    })
    expect(view).toEqual({ deliveryId: id, code })
    await expectFailure(
      reports.getRecipientConfirmationCode({ ...actorFor(rider), deliveryId: id }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      reports.getRecipientConfirmationCode({ ...actorFor(outsider), deliveryId: id }),
      "NOT_FOUND",
      404,
    )
    const viewAudit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'logistics.delivery_confirmation_code_viewed' and target_id = $1`,
      [id],
    )
    expect(viewAudit.rowCount).toBe(1)
    expect(JSON.stringify(viewAudit.rows[0])).not.toContain(code)

    await reports.progress({ ...actorFor(rider), deliveryId: id, action: "PICK_UP" })
    const delivery = await reports.getById({ ...actorFor(rider), deliveryId: id })
    const [stopOne, stopTwo] = delivery.stops
    await reports.completeStop({
      ...actorFor(rider),
      deliveryId: id,
      stopId: stopOne!.id,
    })
    await reports.progress({ ...actorFor(rider), deliveryId: id, action: "START_TRANSIT" })
    await reports.progress({
      ...actorFor(rider),
      deliveryId: id,
      action: "ARRIVE",
      stopId: stopTwo!.id,
    })
    await reports.completeStop({
      ...actorFor(rider),
      deliveryId: id,
      stopId: stopTwo!.id,
    })
    const upload = await evidence.beginUpload({
      ...actorFor(rider),
      deliveryId: id,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      sha256: SHA,
    })
    await expectFailure(
      evidence.beginUpload({
        ...actorFor(rider),
        deliveryId: id,
        contentType: "application/pdf",
        sizeBytes: 2048,
        sha256: SHA,
      }),
      "VALIDATION_FAILED",
      400,
    )
    const repository = new EvidenceScanRepository(pool, "scan-worker-b", 60_000)
    await repository.claim(50)
    await repository.record(upload.evidenceId, "CLEAN", "stream: OK", "logistics")

    // The completion trigger refuses DELIVERED without a consumed code.
    let unconsumedRejected = false
    try {
      await adapterFor("hivorr_api").withTransaction(
        { identity: { accountId: rider.accountId, userId: rider.userId } },
        async (transaction) => {
          await transaction.query(
            "update logistics.deliveries set status = 'DELIVERED', proof_note = null where id = $1",
            [id],
          )
        },
      )
    } catch (error) {
      unconsumedRejected =
        (error as { code?: string }).code === "23514" &&
        String((error as Error).message).includes("delivery_confirmation_not_consumed")
    }
    expect(unconsumedRejected).toBe(true)

    // Key-id mismatch fails closed for both the recipient view and completion.
    const mismatched = deliveryService("v0")
    await expectFailure(
      mismatched.getRecipientConfirmationCode({ ...actorFor(buyer), deliveryId: id }),
      "SERVICE_UNAVAILABLE",
      503,
    )
    await expectFailure(
      mismatched.complete({
        ...actorFor(rider),
        deliveryId: id,
        evidenceIds: [upload.evidenceId],
        confirmationCode: code,
      }),
      "SERVICE_UNAVAILABLE",
      503,
    )

    const wrong = code === "000000" ? "111111" : "000000"
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await expectFailure(
        reports.complete({
          ...actorFor(rider),
          deliveryId: id,
          evidenceIds: [upload.evidenceId],
          confirmationCode: wrong,
        }),
        "VALIDATION_FAILED",
        400,
      )
      const state = await db.query<{ failed_attempts: number; locked_until: Date | null }>(
        "select failed_attempts, locked_until from logistics.delivery_confirmation_codes where delivery_id = $1",
        [id],
      )
      expect(state.rows[0]?.failed_attempts).toBe(attempt)
      if (attempt === 5) {
        expect(state.rows[0]?.locked_until).not.toBeNull()
        const lockWindow = await db.query<{
          locked_until: Date | null
          at_least_14m: boolean
          at_most_16m: boolean
        }>(
          `select locked_until,
                  locked_until > now() + interval '14 minutes' as at_least_14m,
                  locked_until < now() + interval '16 minutes' as at_most_16m
             from logistics.delivery_confirmation_codes
            where delivery_id = $1`,
          [id],
        )
        expect(lockWindow.rows[0]?.at_least_14m).toBe(true)
        expect(lockWindow.rows[0]?.at_most_16m).toBe(true)
      }
    }
    await expectFailure(
      reports.complete({
        ...actorFor(rider),
        deliveryId: id,
        evidenceIds: [upload.evidenceId],
        confirmationCode: code,
      }),
      "VALIDATION_FAILED",
      400,
    )
    const stillLocked = await db.query<{
      failed_attempts: number
      locked_until: Date | null
    }>(
      "select failed_attempts, locked_until from logistics.delivery_confirmation_codes where delivery_id = $1",
      [id],
    )
    expect(stillLocked.rows[0]?.failed_attempts).toBe(5)
    expect(stillLocked.rows[0]?.locked_until).not.toBeNull()

    // Simulate the 15-minute lock window elapsing. This superuser test client
    // temporarily disables user triggers for the time-shift UPDATE only, then
    // restores them before the service call; direct reset/use denial and the
    // validation trigger guards are verified in scripts/test-db-migrations.mjs.
    await db.query("set session_replication_role = replica")
    try {
      await db.query(
        "update logistics.delivery_confirmation_codes set locked_until = now() - interval '1 second' where delivery_id = $1",
        [id],
      )
    } finally {
      await db.query("set session_replication_role = origin")
    }
    expect(
      (
        await db.query<{ role: string }>(
          "select current_setting('session_replication_role') as role",
        )
      ).rows[0]?.role,
    ).toBe("origin")
    const completed = await reports.complete({
      ...actorFor(rider),
      deliveryId: id,
      evidenceIds: [upload.evidenceId],
      confirmationCode: code,
    })
    expect(completed.status).toBe("DELIVERED")
    const confirmation = await db.query<{
      used_at: Date | null
      failed_attempts: number
      locked_until: Date | null
      code_hash: string
    }>(
      "select used_at, failed_attempts, locked_until, code_hash from logistics.delivery_confirmation_codes where delivery_id = $1",
      [id],
    )
    expect(confirmation.rows[0]?.used_at).not.toBeNull()
    expect(confirmation.rows[0]?.failed_attempts).toBe(0)
    expect(confirmation.rows[0]?.locked_until).toBeNull()
    expect(confirmation.rows[0]?.code_hash).not.toContain(code)
    await expect(
      reports.getRecipientConfirmationCode({ ...actorFor(buyer), deliveryId: id }),
    ).resolves.toEqual({ deliveryId: id, code: null })
  })
})
