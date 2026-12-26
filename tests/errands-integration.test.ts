import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import { ErrandsService } from "../server/src/modules/errands"
import { errandDraftInput, feeConfigurationRow, staticGeo } from "./helpers/errands-harness"

/**
 * Errand requester workflow integration against PostgreSQL 17 with every
 * migration applied (EP-04-014). Skipped when no test database is configured.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_errands_test_${Date.now()}`

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-errands-integration",
}

interface Account {
  accountId: string
  userId: string
}

let admin: Client
let db: Client
let pool: Pool
let requester: Account
let provider: Account
let outsider: Account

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

function servicesFor(geo = staticGeo(5_000).service) {
  const database = adapterFor(pool, "hivorr_api")
  return new ErrandsService(database, geo)
}

function actorFor(account: Account) {
  return {
    accountId: account.accountId,
    userId: account.userId,
    context,
  }
}

async function seedAccount(email: string, activity: string | null): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name, kyc_tier) values ($1, 'tier_1') returning id",
    [`Errand ${email}`],
  )
  const accountId = account.rows[0]!.id
  const user = await db.query<{ id: string }>(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, email],
  )
  const userId = user.rows[0]!.id
  await db.query(
    `insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')`,
    [userId, accountId],
  )
  if (activity) {
    await db.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, $2, 'ACTIVE')`,
      [accountId, activity],
    )
  }
  return { accountId, userId }
}

async function countAudits(action: string, targetId: string): Promise<number> {
  const result = await db.query<{ count: number }>(
    `select count(*)::int as count from platform.audit_log
      where action = $1 and target_id = $2`,
    [action, targetId],
  )
  return result.rows[0]!.count
}

async function outboxFor(aggregateId: string) {
  const result = await db.query<{
    event_type: string
    aggregate_type: string
    payload: Record<string, unknown>
  }>(
    `select event_type, aggregate_type, payload
       from platform.outbox
      where aggregate_type = 'errand_request' and aggregate_id = $1
      order by occurred_at asc, id asc`,
    [aggregateId],
  )
  return result.rows
}

let firstSubmittedId = ""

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

  const suffix = Date.now()
  requester = await seedAccount(`errand-requester-${suffix}@example.test`, "errands.request")
  provider = await seedAccount(`errand-provider-${suffix}@example.test`, "logistics.provide")
  outsider = await seedAccount(`errand-outsider-${suffix}@example.test`, "errands.request")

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

describeIntegration("errands requester workflow integration", () => {
  it("drafts, reviews, submits and projects only safe fields into the shared pool", async () => {
    const errands = servicesFor()
    const requesterActor = actorFor(requester)
    const outsiderActor = actorFor(outsider)

    const draft = await errands.create({ ...requesterActor, ...errandDraftInput })
    expect(draft).toMatchObject({
      requesterAccountId: requester.accountId,
      status: "DRAFT",
      quotedFeeAmount: null,
      quotedRiderPayout: null,
      distanceKm: null,
      currency: "NGN",
    })
    const detail = await errands.getDetail({ ...requesterActor, errandId: draft.id })
    expect(detail.pickupAddress).toEqual(errandDraftInput.pickupAddress)
    expect(detail.description).toBe(errandDraftInput.description)
    expect(await countAudits("errands.request_created", draft.id)).toBe(1)
    const createdOutbox = await outboxFor(draft.id)
    expect(createdOutbox.map((row) => row.event_type)).toEqual(["errand.draft_created"])
    expect(JSON.stringify(createdOutbox)).not.toContain(errandDraftInput.pickupAddress.addressLine1)
    expect(JSON.stringify(createdOutbox)).not.toContain(errandDraftInput.pickupAddress.phone)

    const updated = await errands.updateDraft({
      ...requesterActor,
      errandId: draft.id,
      title: "Deliver sealed envelope",
      description: "Updated envelope description",
      ifMatch: `"${draft.updatedAt}"`,
    })
    expect(updated.title).toBe("Deliver sealed envelope")
    expect(updated.updatedAt).not.toBe(draft.updatedAt)
    expect(await countAudits("errands.request_updated", draft.id)).toBe(1)

    const review = await errands.review({ ...requesterActor, errandId: draft.id })
    expect(review).toEqual({
      errandId: draft.id,
      status: "DRAFT",
      title: "Deliver sealed envelope",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
    })
    expect((await errands.getDetail({ ...requesterActor, errandId: draft.id })).status).toBe(
      "DRAFT",
    )

    const submitted = await errands.submit({
      ...requesterActor,
      errandId: draft.id,
      ifMatch: `"${updated.updatedAt}"`,
    })
    firstSubmittedId = submitted.id
    expect(submitted).toMatchObject({
      status: "SUBMITTED",
      distanceKm: "5.000",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      assignedProviderAccountId: null,
    })
    expect(submitted.submittedAt).not.toBeNull()
    expect(await countAudits("errands.request_submitted", submitted.id)).toBe(1)
    const submittedAudit = await db.query<{
      capability: string | null
      before_summary: Record<string, unknown> | null
      after_summary: Record<string, unknown> | null
    }>(
      `select capability, before_summary, after_summary from platform.audit_log
        where action = 'errands.request_submitted' and target_id = $1`,
      [submitted.id],
    )
    expect(submittedAudit.rows[0]?.capability).toBe("errands.request.create")
    expect(submittedAudit.rows[0]?.after_summary).toMatchObject({
      status: "SUBMITTED",
      quotedFeeAmount: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
    })
    expect(JSON.stringify(submittedAudit.rows[0])).not.toContain(
      errandDraftInput.pickupAddress.addressLine1,
    )
    expect(JSON.stringify(submittedAudit.rows[0])).not.toContain(
      errandDraftInput.pickupAddress.phone,
    )

    const submittedOutbox = await outboxFor(submitted.id)
    expect(submittedOutbox.map((row) => row.event_type)).toEqual([
      "errand.draft_created",
      "errand.draft_updated",
      "errand.submitted",
    ])
    expect(submittedOutbox[2]?.payload).toMatchObject({
      errandId: submitted.id,
      requesterAccountId: requester.accountId,
      itemSummary: "Deliver sealed envelope",
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
    })
    expect(JSON.stringify(submittedOutbox[2])).not.toContain(
      errandDraftInput.pickupAddress.addressLine1,
    )
    expect(JSON.stringify(submittedOutbox[2])).not.toContain(errandDraftInput.dropoffAddress.phone)

    const events = await errands.listEvents({ ...requesterActor, errandId: submitted.id })
    expect(events.map((event) => event.status)).toEqual(["DRAFT", "SUBMITTED"])
    expect(await countAudits("errands.request_submitted", submitted.id)).toBe(1)
    const replay = await errands.submit({ ...requesterActor, errandId: submitted.id })
    expect(replay).toEqual(submitted)
    expect(await countAudits("errands.request_submitted", submitted.id)).toBe(1)
    expect(await outboxFor(submitted.id)).toHaveLength(3)

    const poolItems = await errands.listPoolCandidates({
      ...actorFor(provider),
      limit: 10,
    })
    expect(poolItems).toHaveLength(1)
    expect(poolItems[0]).toMatchObject({
      id: submitted.id,
      kind: "errand",
      pickupArea: "Lagos, Lagos",
      dropoffArea: "Lagos, Lagos",
      itemSummary: "Deliver sealed envelope",
      weightKg: "1.500",
      distanceKm: "5.000",
      quotedDeliveryFee: "700.0000",
      quotedRiderPayout: "560.0000",
      currency: "NGN",
    })
    expect(Object.keys(poolItems[0]!).sort()).toEqual(
      [
        "id",
        "kind",
        "pickupArea",
        "dropoffArea",
        "itemSummary",
        "weightKg",
        "distanceKm",
        "quotedDeliveryFee",
        "quotedRiderPayout",
        "currency",
        "expiresAt",
        "createdAt",
      ].sort(),
    )
    expect(JSON.stringify(poolItems)).not.toContain(errandDraftInput.pickupAddress.addressLine1)
    expect(JSON.stringify(poolItems)).not.toContain(errandDraftInput.pickupAddress.phone)
    expect(JSON.stringify(poolItems)).not.toContain("Updated envelope description")
    expect(await errands.listPoolCandidates({ ...requesterActor, limit: 10 })).toEqual([])

    const page = await errands.listMine({ ...requesterActor, status: "SUBMITTED", limit: 1 })
    expect(page.data.map((item) => item.id)).toEqual([submitted.id])
    expect(page.page).toEqual({ hasMore: false, nextCursor: null })

    await expect(
      errands.getDetail({ ...outsiderActor, errandId: submitted.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      errands.updateDraft({ ...outsiderActor, errandId: submitted.id, title: "Hijack errand" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      errands.submit({ ...outsiderActor, errandId: submitted.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      errands.cancel({ ...outsiderActor, errandId: submitted.id, reason: "Hijack cancel" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      errands.listEvents({ ...outsiderActor, errandId: submitted.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("cancels before assignment with full-refund route and refuses cancellation after assignment", async () => {
    const errands = servicesFor()
    const requesterActor = actorFor(requester)
    const draft = await errands.create({ ...requesterActor, ...errandDraftInput })
    await errands.submit({ ...requesterActor, errandId: draft.id })
    const cancelled = await errands.cancel({
      ...requesterActor,
      errandId: draft.id,
      reason: "Changed my mind",
    })
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      refundRoute: "FULL_REFUND",
    })
    expect(cancelled.cancelledAt).not.toBeNull()
    const stored = await db.query<{
      status: string
      refund_route: string
      cancellation_reason: string
    }>(
      `select r.status, r.refund_route, d.cancellation_reason
         from errands.errand_requests r
         join errands.errand_request_details d on d.errand_id = r.id
        where r.id = $1`,
      [draft.id],
    )
    expect(stored.rows[0]).toEqual({
      status: "CANCELLED",
      refund_route: "FULL_REFUND",
      cancellation_reason: "Changed my mind",
    })
    expect(await countAudits("errands.request_cancelled", draft.id)).toBe(1)
    const outbox = await outboxFor(draft.id)
    expect(outbox.map((row) => row.event_type)).toContain("errand.cancelled")
    expect(outbox.find((row) => row.event_type === "errand.cancelled")?.payload).toMatchObject({
      errandId: draft.id,
      previousStatus: "SUBMITTED",
      refundRoute: "FULL_REFUND",
    })
    await errands.cancel({ ...requesterActor, errandId: draft.id, reason: "Changed my mind" })
    expect(await countAudits("errands.request_cancelled", draft.id)).toBe(1)
    expect(
      (await outboxFor(draft.id)).filter((row) => row.event_type === "errand.cancelled"),
    ).toHaveLength(1)

    const assignedDraft = await errands.create({ ...requesterActor, ...errandDraftInput })
    await errands.submit({ ...requesterActor, errandId: assignedDraft.id })
    await db.query(
      `update errands.errand_requests
          set status = 'ASSIGNED', assigned_provider_account_id = $2
        where id = $1`,
      [assignedDraft.id, provider.accountId],
    )
    await expect(
      errands.cancel({
        ...requesterActor,
        errandId: assignedDraft.id,
        reason: "Too late after assignment",
      }),
    ).rejects.toMatchObject({ code: "CANCELLATION_NOT_PERMITTED", statusCode: 409 })
    const unchanged = await db.query<{ status: string }>(
      "select status from errands.errand_requests where id = $1",
      [assignedDraft.id],
    )
    expect(unchanged.rows[0]?.status).toBe("ASSIGNED")
    await expect(
      db.query(
        "update errands.errand_requests set assigned_provider_account_id = $2 where id = $1",
        [assignedDraft.id, requester.accountId],
      ),
    ).rejects.toMatchObject({ code: "23514" })
  })

  it("confirms delivered completion idempotently with audit/outbox and no ledger posting", async () => {
    const errands = servicesFor()
    const requesterActor = actorFor(requester)
    const draft = await errands.create({ ...requesterActor, ...errandDraftInput })
    await errands.submit({ ...requesterActor, errandId: draft.id })
    await expect(
      errands.confirmCompletion({ ...requesterActor, errandId: draft.id }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    await db.query(
      `update errands.errand_requests
          set status = 'ASSIGNED', assigned_provider_account_id = $2
        where id = $1`,
      [draft.id, provider.accountId],
    )
    await db.query("update errands.errand_requests set status = 'IN_PROGRESS' where id = $1", [
      draft.id,
    ])
    await db.query("update errands.errand_requests set status = 'DELIVERED' where id = $1", [
      draft.id,
    ])
    const ledgerBefore = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    const completed = await errands.confirmCompletion({
      ...requesterActor,
      errandId: draft.id,
    })
    expect(completed.status).toBe("COMPLETED")
    expect(completed.completedAt).not.toBeNull()
    const stored = await db.query<{
      completed_at: Date | null
      confirmed_at: Date | null
    }>("select completed_at, confirmed_at from errands.errand_requests where id = $1", [draft.id])
    expect(stored.rows[0]?.completed_at).not.toBeNull()
    expect(stored.rows[0]?.confirmed_at).not.toBeNull()
    expect(await countAudits("errands.request_completed", draft.id)).toBe(1)
    const audit = await db.query<{ after_summary: Record<string, unknown> }>(
      `select after_summary from platform.audit_log
        where action = 'errands.request_completed' and target_id = $1`,
      [draft.id],
    )
    expect(audit.rows[0]?.after_summary).toMatchObject({
      status: "COMPLETED",
      releaseRoute: "IMMEDIATE",
      moneyMoved: false,
    })
    const outbox = await outboxFor(draft.id)
    expect(outbox.find((row) => row.event_type === "errand.completed")?.payload).toMatchObject({
      errandId: draft.id,
      assignedProviderAccountId: provider.accountId,
      releaseRoute: "IMMEDIATE",
    })
    const ledgerAfter = await db.query<{ count: number }>(
      "select count(*)::int as count from finance.journal_entries",
    )
    expect(ledgerAfter.rows[0]?.count).toBe(ledgerBefore.rows[0]?.count)

    await expect(
      errands.confirmCompletion({ ...requesterActor, errandId: draft.id }),
    ).resolves.toEqual(completed)
    expect(await countAudits("errands.request_completed", draft.id)).toBe(1)
    const events = await errands.listEvents({ ...requesterActor, errandId: draft.id })
    expect(events.map((event) => event.status)).toEqual(["DRAFT", "SUBMITTED", "COMPLETED"])
    await expect(
      errands.confirmCompletion({ ...actorFor(outsider), errandId: draft.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("blocks new work after deactivation while open obligations remain readable and actionable", async () => {
    const errands = servicesFor()
    const requesterActor = actorFor(requester)
    const draft = await errands.create({ ...requesterActor, ...errandDraftInput })
    const open = await errands.create({ ...requesterActor, ...errandDraftInput })
    await errands.submit({ ...requesterActor, errandId: open.id })

    await db.query(
      `update profile.activity_activations
          set state = 'INACTIVE', state_changed_at = now()
        where account_id = $1 and activity_id = 'errands.request'`,
      [requester.accountId],
    )
    try {
      await expect(
        errands.create({ ...requesterActor, ...errandDraftInput }),
      ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
      await expect(
        errands.updateDraft({ ...requesterActor, errandId: draft.id, title: "Blocked edit" }),
      ).rejects.toMatchObject({ code: "ACTIVITY_INACTIVE", statusCode: 403 })
      await expect(errands.submit({ ...requesterActor, errandId: draft.id })).rejects.toMatchObject(
        { code: "ACTIVITY_INACTIVE", statusCode: 403 },
      )
      expect((await errands.getDetail({ ...requesterActor, errandId: open.id })).status).toBe(
        "SUBMITTED",
      )
      const page = await errands.listMine({ ...requesterActor, limit: 100 })
      expect(page.data.map((item) => item.id)).toContain(open.id)
      const cancelled = await errands.cancel({
        ...requesterActor,
        errandId: open.id,
        reason: "Open obligation wind down",
      })
      expect(cancelled).toMatchObject({ status: "CANCELLED", refundRoute: "FULL_REFUND" })
    } finally {
      await db.query(
        `update profile.activity_activations
            set state = 'ACTIVE', state_changed_at = now()
          where account_id = $1 and activity_id = 'errands.request'`,
        [requester.accountId],
      )
    }
  })

  it("fails closed when effective-dated fee configuration is missing", async () => {
    await db.query("delete from market.delivery_fee_configurations")
    const errands = servicesFor()
    const requesterActor = actorFor(requester)
    const draft = await errands.create({ ...requesterActor, ...errandDraftInput })
    await expect(errands.review({ ...requesterActor, errandId: draft.id })).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
    })
    await expect(errands.submit({ ...requesterActor, errandId: draft.id })).rejects.toMatchObject({
      code: "CONFIGURATION_MISSING",
      statusCode: 409,
    })
    const stored = await db.query<{ status: string; quoted_fee_amount: string | null }>(
      "select status, quoted_fee_amount from errands.errand_requests where id = $1",
      [draft.id],
    )
    expect(stored.rows[0]).toEqual({ status: "DRAFT", quoted_fee_amount: null })
    expect(firstSubmittedId).toBeTruthy()
  })
})
