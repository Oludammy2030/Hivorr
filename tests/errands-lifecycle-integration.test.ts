import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import type { ObjectStorage } from "../server/src/integrations/storage"
import {
  computeGeoRadius,
  GeoProviderError,
  GeoService,
  type GeoProvider,
} from "../server/src/modules/platform"
import {
  ErrandsLifecycleService,
  ErrandsService,
  type ErrandStatus,
} from "../server/src/modules/errands"
import {
  LogisticsAssignmentService,
  LogisticsDeliveryEvidenceService,
  LogisticsDeliveryService,
  LogisticsDispatchService,
  LogisticsRequestPoolService,
} from "../server/src/modules/logistics"
import { derivePodConfirmationCode } from "../server/src/modules/logistics/pod-confirmation"
import { EvidenceScanRepository } from "../server/src/worker/evidence-scan-repository"
import { errandDraftInput, feeConfigurationRow } from "./helpers/errands-harness"

/**
 * Full errand lifecycle integration against PostgreSQL 17 with every
 * migration applied (EP-04-023). Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_errand_lifecycle_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-errand-lifecycle-integration",
  correlationId: "corr-errand-lifecycle-integration",
}

interface Account {
  accountId: string
  userId: string
}

interface AssignmentOfferRow {
  id: string
  provider_account_id: string
  status: string
}

let admin: Client
let db: Client
let pool: Pool
let requester: Account
let riderOne: Account
let riderTwo: Account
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

const LAGOS = { latitude: 6.45, longitude: 3.39 }
const ABUJA = { latitude: 9.0765, longitude: 7.3986 }
const geoProvider: GeoProvider = {
  provider: "fake",
  configured: true,
  async geocode(query: { address: string }) {
    const lower = query.address.toLowerCase()
    if (lower.includes("unknown")) throw new GeoProviderError("INVALID_RESPONSE")
    return {
      results: [
        {
          formattedAddress: query.address,
          coordinate: lower.includes("abuja") ? ABUJA : LAGOS,
          placeId: null,
        },
      ],
    }
  },
  async distance() {
    return { distanceMetres: 5_000 }
  },
  async radius(input: Parameters<typeof computeGeoRadius>[0]) {
    return computeGeoRadius(input)
  },
  async staticMap() {
    return { url: "https://geo.fake.invalid/errand-lifecycle.png", expiresAt: null }
  },
}
const geoService = new GeoService(geoProvider)

const storage: ObjectStorage = {
  provider: "fake",
  configured: true,
  presignUpload(input) {
    return {
      url: `https://storage.test/upload/${encodeURIComponent(input.key)}?expires=600`,
      expiresAt: "2026-12-23T00:10:00.000Z",
      headers: { "content-type": input.contentType },
    }
  },
  presignDownload(input) {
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
}

const POD_CONFIRMATION_KEY = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD="

function apiConfig(): ApiConfig {
  return {
    dispatch: { radiusMetres: 5_000, offerTtlSeconds: 120 },
    podConfirmation: { key: POD_CONFIRMATION_KEY, keyId: "v1" },
  } as unknown as ApiConfig
}

function errandsService() {
  return new ErrandsService(adapterFor("hivorr_api"), geoService)
}

function lifecycleService() {
  return new ErrandsLifecycleService(adapterFor("hivorr_api"))
}

function dispatchService() {
  return new LogisticsDispatchService(adapterFor("hivorr_api"), geoService, apiConfig())
}

function assignmentService() {
  return new LogisticsAssignmentService(adapterFor("hivorr_api"), geoService, apiConfig())
}

function poolService() {
  return new LogisticsRequestPoolService(adapterFor("hivorr_api"))
}

function deliveryService() {
  return new LogisticsDeliveryService(adapterFor("hivorr_api"), undefined, apiConfig())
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
  options: {
    readonly activities?: readonly string[]
    readonly lanes?: readonly string[]
  } = {},
): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier, status) values ($1, 'tier_1', 'active') returning id",
    [`Errand Lifecycle ${label}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, `errand-lifecycle-${label}-${RUN}@example.test`],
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

async function seedProvider(label: string): Promise<Account> {
  const account = await seedAccount(label, {
    activities: ["logistics.provide"],
    lanes: ["identity", "logistics"],
  })
  const fingerprint = createHash("sha256")
    .update(`errand-lifecycle-payout-${label}-${account.accountId}-${RUN}`)
    .digest("hex")
  await db.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '044', 'Access Bank', 'Errand Lifecycle Provider', 'errand lifecycle provider',
             decode(repeat('cd', 32), 'hex'), 'test-key', '4321', $2,
             'verified', now())`,
    [account.accountId, fingerprint],
  )
  await db.query(
    `insert into logistics.provider_profiles
       (account_id, display_name, service_area_text, transport_type, availability)
     values ($1, $2, 'Lagos Island', 'MOTORCYCLE', 'AVAILABLE')`,
    [account.accountId, `Errand Rider ${label}`],
  )
  return account
}

async function auditCount(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function errandOutbox(errandId: string) {
  const result = await db.query<{
    event_type: string
    aggregate_type: string
    aggregate_id: string
    payload: Record<string, unknown>
  }>(
    `select event_type, aggregate_type, aggregate_id, payload
       from platform.outbox
      where aggregate_type = 'errand_request' and aggregate_id = $1
      order by occurred_at asc, id asc`,
    [errandId],
  )
  return result.rows
}

async function assignmentOutbox(assignmentId: string) {
  const result = await db.query<{ event_type: string; payload: Record<string, unknown> }>(
    `select event_type, payload
       from platform.outbox
      where aggregate_type = 'logistics_assignment' and aggregate_id = $1
      order by occurred_at asc, id asc`,
    [assignmentId],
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

  pool = new Pool({ connectionString: url.toString(), max: 16 })

  requester = await seedAccount("requester", { activities: ["errands.request"] })
  riderOne = await seedProvider("rider-one")
  riderTwo = await seedProvider("rider-two")
  outsider = await seedAccount("outsider", { activities: ["errands.request"] })

  const fee = feeConfigurationRow()
  await db.query(
    `insert into market.delivery_fee_configurations
       (id, currency, base_fee, included_km, per_km_fee, included_kg, per_kg_fee,
        rider_share_bps, effective_from)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      fee.id,
      fee.currency,
      fee.base_fee,
      fee.included_km,
      fee.per_km_fee,
      fee.included_kg,
      fee.per_kg_fee,
      fee.rider_share_bps,
      fee.effective_from,
    ],
  )
}, 180_000)

afterAll(async () => {
  if (pool) await pool.end()
  if (db) await db.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}, 30_000)

describeIntegration("errand matching, tracking and completion integration", () => {
  it("runs the full errand cycle with concurrent provider acceptance, POD completion, release eligibility and confirmation", async () => {
    const errands = errandsService()
    const lifecycle = lifecycleService()
    const dispatch = dispatchService()
    const assignments = assignmentService()
    const pools = poolService()
    const deliveries = deliveryService()
    const evidence = evidenceService()
    const requesterActor = actorFor(requester)

    const draft = await errands.create({ ...requesterActor, ...errandDraftInput })
    expect(draft.status).toBe("DRAFT")
    const review = await errands.review({ ...requesterActor, errandId: draft.id })
    expect(review).toMatchObject({
      status: "DRAFT",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
    })
    const submitted = await errands.submit({ ...requesterActor, errandId: draft.id })
    expect(submitted.status).toBe("SUBMITTED")
    await expectFailure(
      errands.confirmCompletion({ ...requesterActor, errandId: draft.id }),
      "INVALID_STATE_TRANSITION",
      409,
    )

    // Approved rider sees the eligible errand in the shared pool only with safe fields.
    const poolPage = await pools.browse({
      ...actorFor(riderOne),
      kind: "errand",
      limit: 10,
    })
    expect(poolPage.data.map((item) => item.id)).toContain(submitted.id)
    const poolItem = poolPage.data.find((item) => item.id === submitted.id)!
    expect(poolItem).toMatchObject({
      kind: "errand",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      itemSummary: errandDraftInput.title,
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
    })
    const serializedPool = JSON.stringify(poolItem)
    expect(serializedPool).not.toContain(errandDraftInput.pickupAddress.addressLine1)
    expect(serializedPool).not.toContain(errandDraftInput.pickupAddress.phone)
    expect(serializedPool).not.toContain(errandDraftInput.description)

    const broadcast = await dispatch.broadcast({
      ...requesterActor,
      contextType: "errand",
      contextId: submitted.id,
    })
    expect(broadcast.summary).toMatchObject({
      contextType: "errand",
      contextId: submitted.id,
      offeredCount: 2,
    })
    const offers = await db.query<AssignmentOfferRow>(
      `select id, provider_account_id, status
         from logistics.assignments
        where context_type = 'errand' and context_id = $1
        order by provider_account_id asc`,
      [submitted.id],
    )
    expect(offers.rows.map((offer) => offer.status)).toEqual(["OFFERED", "OFFERED"])
    expect(offers.rows.map((offer) => offer.provider_account_id)).toEqual(
      expect.arrayContaining([riderOne.accountId, riderTwo.accountId]),
    )
    expect(offers.rows.some((offer) => offer.provider_account_id === requester.accountId)).toBe(
      false,
    )

    const offerOne = offers.rows.find((offer) => offer.provider_account_id === riderOne.accountId)!
    const offerTwo = offers.rows.find((offer) => offer.provider_account_id === riderTwo.accountId)!
    const settled = await Promise.allSettled([
      assignments.accept({ ...actorFor(riderOne), assignmentId: offerOne.id }),
      assignments.accept({ ...actorFor(riderTwo), assignmentId: offerTwo.id }),
    ])
    const fulfilled = settled.filter(
      (entry): entry is PromiseFulfilledResult<Awaited<ReturnType<typeof assignments.accept>>> =>
        entry.status === "fulfilled",
    )
    const rejected = settled.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    )
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0]!.reason).toMatchObject({
      code: "ASSIGNMENT_ALREADY_ACCEPTED",
      statusCode: 409,
    })
    const winnerAccount = settled[0]!.status === "fulfilled" ? riderOne : riderTwo
    const loserAccount = winnerAccount.accountId === riderOne.accountId ? riderTwo : riderOne
    const winnerActor = actorFor(winnerAccount)
    const accepted = fulfilled[0]!.value
    expect(accepted).toMatchObject({
      contextType: "errand",
      contextId: submitted.id,
      providerAccountId: winnerAccount.accountId,
      status: "ACCEPTED",
    })

    const assignedErrand = await db.query<{
      status: ErrandStatus
      assigned_provider_account_id: string
    }>("select status, assigned_provider_account_id from errands.errand_requests where id = $1", [
      submitted.id,
    ])
    expect(assignedErrand.rows[0]).toEqual({
      status: "ASSIGNED",
      assigned_provider_account_id: winnerAccount.accountId,
    })
    expect(await auditCount("errands.request_assigned", submitted.id)).toBe(1)
    const assignedAudits = await db.query<{
      capability: string | null
      after_summary: Record<string, unknown>
    }>(
      `select capability, after_summary from platform.audit_log
        where action = 'errands.request_assigned' and target_id = $1`,
      [submitted.id],
    )
    expect(assignedAudits.rows[0]).toMatchObject({
      capability: "logistics.assignment.accept",
      after_summary: { status: "ASSIGNED", previousStatus: "SUBMITTED" },
    })
    expect((await errandOutbox(submitted.id)).map((event) => event.event_type)).toEqual([
      "errand.draft_created",
      "errand.submitted",
      "errand.assigned",
    ])
    expect((await assignmentOutbox(accepted.id)).map((event) => event.event_type)).toContain(
      "logistics.assignment_accepted",
    )

    const delivery = await deliveries.getByAssignment({
      ...winnerActor,
      assignmentId: accepted.id,
    })
    expect(delivery).toMatchObject({
      contextType: "errand",
      contextId: submitted.id,
      status: "ASSIGNED",
      completedAt: null,
    })
    const stopIds = delivery.stops.map((stop) => stop.id)

    await expectFailure(
      lifecycle.getLifecycle({ ...actorFor(outsider), errandId: submitted.id }),
      "NOT_FOUND",
      404,
    )
    await expectFailure(
      lifecycle.getLifecycle({ ...actorFor(loserAccount), errandId: submitted.id }),
      "NOT_FOUND",
      404,
    )
    const assignedLifecycle = await lifecycle.getLifecycle({
      ...requesterActor,
      errandId: submitted.id,
    })
    await expect(
      lifecycle.getLifecycle({ ...winnerActor, errandId: submitted.id }),
    ).resolves.toEqual(assignedLifecycle)
    expect(assignedLifecycle).toMatchObject({
      status: "ASSIGNED",
      releaseEligibility: {
        eligible: false,
        reasonCode: "AWAITING_COMPLETION",
        autoReleaseAt: null,
      },
    })
    expect(assignedLifecycle.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
    ])

    await expectFailure(
      errands.cancel({
        ...requesterActor,
        errandId: submitted.id,
        reason: "Too late after provider assignment",
      }),
      "CANCELLATION_NOT_PERMITTED",
      409,
    )

    const picked = await deliveries.progress({
      ...winnerActor,
      deliveryId: delivery.id,
      action: "PICK_UP",
    })
    expect(picked.status).toBe("PICKED_UP")
    const inProgressErrand = await db.query<{ status: ErrandStatus }>(
      "select status from errands.errand_requests where id = $1",
      [submitted.id],
    )
    expect(inProgressErrand.rows[0]?.status).toBe("IN_PROGRESS")
    const startedAssignment = await db.query<{
      status: string
      started_at: Date | null
    }>("select status, started_at from logistics.assignments where id = $1", [accepted.id])
    expect(startedAssignment.rows[0]?.status).toBe("IN_PROGRESS")
    expect(startedAssignment.rows[0]?.started_at).not.toBeNull()
    expect(await auditCount("logistics.assignment_started", accepted.id)).toBe(1)
    expect(await auditCount("errands.request_progressed", submitted.id)).toBe(1)
    const progressAudit = await db.query<{
      capability: string | null
      after_summary: Record<string, unknown>
    }>(
      `select capability, after_summary from platform.audit_log
        where action = 'errands.request_progressed' and target_id = $1`,
      [submitted.id],
    )
    expect(progressAudit.rows[0]).toMatchObject({
      capability: "logistics.delivery.progress",
      after_summary: { status: "IN_PROGRESS", previousStatus: "ASSIGNED" },
    })
    expect(await auditCount("errands.request_progressed", submitted.id)).toBe(1)
    expect((await errandOutbox(submitted.id)).map((event) => event.event_type)).toContain(
      "errand.progressed",
    )
    expect((await assignmentOutbox(accepted.id)).map((event) => event.event_type)).toContain(
      "logistics.assignment_started",
    )
    const progressLifecycle = await lifecycle.getLifecycle({
      ...winnerActor,
      errandId: submitted.id,
    })
    expect(progressLifecycle).toMatchObject({
      status: "IN_PROGRESS",
      deliveredAt: null,
      releaseEligibility: {
        eligible: false,
        reasonCode: "AWAITING_COMPLETION",
        autoReleaseAt: null,
      },
    })
    expect(progressLifecycle.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
    ])

    await deliveries.completeStop({ ...winnerActor, deliveryId: delivery.id, stopId: stopIds[0]! })
    await deliveries.progress({ ...winnerActor, deliveryId: delivery.id, action: "START_TRANSIT" })
    await deliveries.progress({
      ...winnerActor,
      deliveryId: delivery.id,
      action: "ARRIVE",
      stopId: stopIds[1]!,
    })
    await deliveries.completeStop({ ...winnerActor, deliveryId: delivery.id, stopId: stopIds[1]! })

    const upload = await evidence.beginUpload({
      ...winnerActor,
      deliveryId: delivery.id,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      sha256: "d".repeat(64),
    })
    expect(upload.scanState).toBe("PENDING")
    const scanRepository = new EvidenceScanRepository(pool, "errand-lifecycle-worker", 60_000)
    const claimed = await scanRepository.claim(50)
    expect(claimed.some((row) => row.id === upload.evidenceId && row.source === "logistics")).toBe(
      true,
    )
    await scanRepository.record(upload.evidenceId, "CLEAN", "stream: OK", "logistics")

    const ledgerBefore = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    const completedDelivery = await deliveries.complete({
      ...winnerActor,
      deliveryId: delivery.id,
      evidenceIds: [upload.evidenceId],
      note: "Delivered to recipient",
      confirmationCode: derivePodConfirmationCode(POD_CONFIRMATION_KEY, delivery.id),
    })
    expect(completedDelivery.status).toBe("DELIVERED")
    expect(completedDelivery.completedAt).not.toBeNull()
    const deliveredRow = await db.query<{
      status: ErrandStatus
      delivered_at: Date | null
      confirmed_at: Date | null
      completed_at: Date | null
    }>(
      `select status, delivered_at, confirmed_at, completed_at
         from errands.errand_requests where id = $1`,
      [submitted.id],
    )
    expect(deliveredRow.rows[0]?.status).toBe("DELIVERED")
    expect(deliveredRow.rows[0]?.delivered_at).not.toBeNull()
    expect(deliveredRow.rows[0]?.confirmed_at).toBeNull()
    expect(deliveredRow.rows[0]?.completed_at).toBeNull()
    const completedAssignment = await db.query<{
      status: string
      started_at: Date | null
      completed_at: Date | null
    }>(
      `select status, started_at, completed_at
         from logistics.assignments where id = $1`,
      [accepted.id],
    )
    expect(completedAssignment.rows[0]?.status).toBe("COMPLETED")
    expect(completedAssignment.rows[0]?.started_at).not.toBeNull()
    expect(completedAssignment.rows[0]?.completed_at).not.toBeNull()
    expect(await auditCount("logistics.assignment_completed", accepted.id)).toBe(1)
    expect(await auditCount("errands.request_delivered", submitted.id)).toBe(1)
    const deliveredAudit = await db.query<{
      capability: string | null
      after_summary: Record<string, unknown>
    }>(
      `select capability, after_summary from platform.audit_log
        where action = 'errands.request_delivered' and target_id = $1`,
      [submitted.id],
    )
    expect(deliveredAudit.rows[0]).toMatchObject({
      capability: "logistics.delivery.complete",
      after_summary: {
        status: "DELIVERED",
        previousStatus: "IN_PROGRESS",
        releaseRule: "D-04-06_48_HOUR",
        moneyMoved: false,
      },
    })
    const deliveredOutbox = await errandOutbox(submitted.id)
    const deliveredEvent = deliveredOutbox.find((event) => event.event_type === "errand.delivered")
    expect(deliveredEvent?.payload).toMatchObject({
      errandId: submitted.id,
      requesterAccountId: requester.accountId,
      assignedProviderAccountId: winnerAccount.accountId,
      status: "DELIVERED",
      previousStatus: "IN_PROGRESS",
    })
    expect(typeof deliveredEvent?.payload.deliveredAt).toBe("string")
    expect(typeof deliveredEvent?.payload.autoReleaseAt).toBe("string")
    expect((await assignmentOutbox(accepted.id)).map((event) => event.event_type)).toEqual(
      expect.arrayContaining([
        "logistics.assignment_accepted",
        "logistics.assignment_started",
        "logistics.assignment_completed",
      ]),
    )

    const deliveredLifecycle = await lifecycle.getLifecycle({
      ...requesterActor,
      errandId: submitted.id,
    })
    await expect(
      lifecycle.getLifecycle({ ...winnerActor, errandId: submitted.id }),
    ).resolves.toEqual(deliveredLifecycle)
    expect(deliveredLifecycle.status).toBe("DELIVERED")
    expect(deliveredLifecycle.deliveredAt).not.toBeNull()
    const expectedAutoReleaseAt = new Date(
      Date.parse(deliveredLifecycle.deliveredAt!) + 48 * 60 * 60 * 1_000,
    ).toISOString()
    expect(deliveredLifecycle.releaseEligibility).toEqual({
      eligible: false,
      reasonCode: "AWAITING_WINDOW",
      autoReleaseAt: expectedAutoReleaseAt,
    })
    expect(deliveredLifecycle.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
    ])
    const serializedLifecycle = JSON.stringify(deliveredLifecycle)
    for (const secret of [
      errandDraftInput.pickupAddress.addressLine1,
      errandDraftInput.pickupAddress.phone,
      errandDraftInput.pickupAddress.recipientName,
      errandDraftInput.dropoffAddress.addressLine1,
      errandDraftInput.dropoffAddress.phone,
      errandDraftInput.description,
      requester.accountId,
      winnerAccount.accountId,
    ]) {
      expect(serializedLifecycle).not.toContain(secret)
    }

    // Simulate the 48-hour window elapsed on the stored delivery timestamp:
    // auto-release becomes due without moving money here.
    await db.query(
      `update errands.errand_requests
          set delivered_at = delivered_at - interval '49 hours'
        where id = $1`,
      [submitted.id],
    )
    const dueLifecycle = await lifecycle.getLifecycle({
      ...requesterActor,
      errandId: submitted.id,
    })
    expect(dueLifecycle.releaseEligibility).toEqual({
      eligible: true,
      reasonCode: "AUTO_RELEASE_DUE",
      autoReleaseAt: new Date(
        Date.parse(dueLifecycle.deliveredAt!) + 48 * 60 * 60 * 1_000,
      ).toISOString(),
    })

    const confirmed = await errands.confirmCompletion({
      ...requesterActor,
      errandId: submitted.id,
    })
    expect(confirmed.status).toBe("COMPLETED")
    expect(confirmed.completedAt).not.toBeNull()
    expect(await auditCount("errands.request_completed", submitted.id)).toBe(1)
    const confirmedLifecycle = await lifecycle.getLifecycle({
      ...requesterActor,
      errandId: submitted.id,
    })
    expect(confirmedLifecycle).toMatchObject({
      status: "COMPLETED",
      releaseEligibility: {
        eligible: true,
        reasonCode: "CONFIRMED",
        autoReleaseAt: null,
      },
    })
    expect(confirmedLifecycle.confirmedAt).not.toBeNull()
    expect(confirmedLifecycle.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "ASSIGNED",
      "IN_PROGRESS",
      "DELIVERED",
      "COMPLETED",
    ])
    const completedEvent = (await errandOutbox(submitted.id)).find(
      (event) => event.event_type === "errand.completed",
    )
    expect(completedEvent?.payload).toMatchObject({
      errandId: submitted.id,
      assignedProviderAccountId: winnerAccount.accountId,
      releaseRoute: "IMMEDIATE",
    })

    // An open dispute blocks release even after confirmation/completion.
    await db.query("update errands.errand_requests set status = 'DISPUTED' where id = $1", [
      submitted.id,
    ])
    const disputedLifecycle = await lifecycle.getLifecycle({
      ...requesterActor,
      errandId: submitted.id,
    })
    expect(disputedLifecycle.releaseEligibility).toEqual({
      eligible: false,
      reasonCode: "DISPUTE_OPEN",
      autoReleaseAt: null,
    })

    const ledgerAfter = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    expect(ledgerAfter.rows[0]?.count).toBe(ledgerBefore.rows[0]?.count)
    const allErrandOutbox = await errandOutbox(submitted.id)
    expect(JSON.stringify(allErrandOutbox)).not.toContain(
      errandDraftInput.pickupAddress.addressLine1,
    )
    expect(JSON.stringify(allErrandOutbox)).not.toContain(errandDraftInput.pickupAddress.phone)
    expect(JSON.stringify(allErrandOutbox)).not.toContain(errandDraftInput.description)
    const errandAudits = await db.query<{ after_summary: Record<string, unknown> | null }>(
      `select after_summary from platform.audit_log
        where target_type = 'errand_request' and target_id = $1`,
      [submitted.id],
    )
    expect(JSON.stringify(errandAudits.rows)).not.toContain(
      errandDraftInput.pickupAddress.addressLine1,
    )
    expect(JSON.stringify(errandAudits.rows)).not.toContain(errandDraftInput.description)
  })

  it("cancels a submitted errand before assignment with the full-refund route and retains history", async () => {
    const errands = errandsService()
    const lifecycle = lifecycleService()
    const requesterActor = actorFor(requester)
    const draft = await errands.create({ ...requesterActor, ...errandDraftInput })
    await errands.submit({ ...requesterActor, errandId: draft.id })
    const cancelled = await errands.cancel({
      ...requesterActor,
      errandId: draft.id,
      reason: "No longer needed",
    })
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      refundRoute: "FULL_REFUND",
    })
    expect(cancelled.cancelledAt).not.toBeNull()
    expect(await auditCount("errands.request_cancelled", draft.id)).toBe(1)
    const cancelledAudit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'errands.request_cancelled' and target_id = $1`,
      [draft.id],
    )
    expect(cancelledAudit.rows[0]?.after_summary).toMatchObject({
      status: "CANCELLED",
      previousStatus: "SUBMITTED",
      refundRoute: "FULL_REFUND",
      beforeProviderAssignment: true,
    })
    const outbox = await errandOutbox(draft.id)
    expect(outbox.find((event) => event.event_type === "errand.cancelled")?.payload).toMatchObject({
      errandId: draft.id,
      previousStatus: "SUBMITTED",
      refundRoute: "FULL_REFUND",
    })
    const cancelledLifecycle = await lifecycle.getLifecycle({
      ...requesterActor,
      errandId: draft.id,
    })
    expect(cancelledLifecycle.status).toBe("CANCELLED")
    expect(cancelledLifecycle.refundRoute).toBe("FULL_REFUND")
    expect(cancelledLifecycle.releaseEligibility).toEqual({
      eligible: false,
      reasonCode: "CANCELLED",
      autoReleaseAt: null,
    })
    expect(cancelledLifecycle.events.map((event) => event.status)).toEqual([
      "DRAFT",
      "SUBMITTED",
      "CANCELLED",
    ])
    const ledger = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    expect(ledger.rows[0]?.count).toBe(0)
  })
})
