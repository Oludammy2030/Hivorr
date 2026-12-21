import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { Client, Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import type { TransactionContext, TransactionOptions } from "../server/src/db/transaction"
import { ServicesAppointmentsService } from "../server/src/modules/services"

/**
 * Services appointment scheduling against a real PostgreSQL with every
 * migration applied (EP-03-023). Skipped when no test database is configured,
 * the same gate the other integration suites use.
 */
const baseUrl = process.env.IDENTITY_TEST_DATABASE_URL
const describeIntegration = baseUrl ? describe : describe.skip
const databaseName = `hivorr_services_appointments_test_${Date.now()}`
const RUN = Date.now()

const context = {
  audience: "app" as const,
  environment: "test" as const,
  ip: "127.0.0.1",
  userAgent: "vitest-integration",
  correlationId: "corr-appointments-integration",
}

interface Account {
  accountId: string
  userId: string
}

interface EngagementSeed {
  engagementId: string
}

let admin: Client
let db: Client
let pool: Pool
let client: Account
let secondClient: Account
let professional: Account
let outsider: Account
let engagementA: EngagementSeed
let engagementB: EngagementSeed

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

function serviceFor(): ServicesAppointmentsService {
  return new ServicesAppointmentsService(adapterFor(pool, "hivorr_api"))
}

async function seedAccount(email: string): Promise<Account> {
  const account = await db.query<{ id: string }>(
    "insert into identity.accounts (legal_name) values ($1) returning id",
    [`Appointment ${email}`],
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
     values ($1, $2, 'Appointment integration job', 5000.0000, 'NGN')
     returning id`,
    [engagementClient.accountId, `Appointment job ${label}`],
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
        `Appointment engagement ${label}`,
        `appointment-terms-${label}-${RUN}`,
      ],
    )
    await db.query(
      `insert into services.milestones (engagement_id, sequence, title, amount, currency)
       values ($1, 1, 'Full work', 5000.0000, 'NGN')`,
      [engagement.rows[0]!.id],
    )
    await db.query("set constraints all immediate")
    await db.query("commit")
    return { engagementId: engagement.rows[0]!.id }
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

async function reminderRows(appointmentId: string) {
  const result = await db.query<{
    id: string
    event_type: string
    payload: Record<string, unknown>
    available_at: Date
    processed_at: Date | null
    superseded_at: Date | null
  }>(
    `select id, event_type, payload, available_at, processed_at, superseded_at
       from platform.outbox
      where event_type = 'appointment.reminder' and aggregate_id = $1
      order by occurred_at asc, id asc`,
    [appointmentId],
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

  client = await seedAccount(`appointments-client-${RUN}@example.test`)
  secondClient = await seedAccount(`appointments-client2-${RUN}@example.test`)
  professional = await seedAccount(`appointments-pro-${RUN}@example.test`)
  outsider = await seedAccount(`appointments-outsider-${RUN}@example.test`)

  engagementA = await seedEngagement(client, professional, `a-${RUN}`)
  engagementB = await seedEngagement(secondClient, professional, `b-${RUN}`)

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

describeIntegration("services appointment scheduling integration", () => {
  it("creates a participant appointment around a DST change with audit and one reminder outbox event", async () => {
    const service = serviceFor()
    const appointment = await service.createAppointment({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagementA.engagementId,
      startsAt: "2026-03-08T06:30:00.000Z",
      endsAt: "2026-03-08T07:30:00.000Z",
      timezone: "America/New_York",
      note: "  First visit  ",
    })

    expect(appointment).toMatchObject({
      engagementId: engagementA.engagementId,
      startsAt: "2026-03-08T06:30:00.000Z",
      endsAt: "2026-03-08T07:30:00.000Z",
      timezone: "America/New_York",
      status: "SCHEDULED",
      note: "First visit",
      rescheduleReason: null,
      cancelReason: null,
    })
    expect(await countAudits("services.appointment_created", appointment.id)).toBe(1)

    const reminders = await reminderRows(appointment.id)
    expect(reminders).toHaveLength(1)
    expect(new Date(reminders[0]!.available_at).toISOString()).toBe("2026-03-07T06:30:00.000Z")
    expect(reminders[0]!.payload).toMatchObject({
      appointmentId: appointment.id,
      engagementId: engagementA.engagementId,
      startsAt: "2026-03-08T06:30:00.000Z",
      endsAt: "2026-03-08T07:30:00.000Z",
      timezone: "America/New_York",
      reminderAt: "2026-03-07T06:30:00.000Z",
    })

    await expect(
      service.getAppointment({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        appointmentId: appointment.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.listAppointments({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        engagementId: engagementA.engagementId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.createAppointment({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        engagementId: engagementA.engagementId,
        startsAt: "2026-03-09T10:00:00.000Z",
        endsAt: "2026-03-09T11:00:00.000Z",
        timezone: "Africa/Lagos",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("enforces no overlapping active appointment for either participant across engagements", async () => {
    const service = serviceFor()
    await expect(
      service.createAppointment({
        accountId: secondClient.accountId,
        userId: secondClient.userId,
        context,
        engagementId: engagementB.engagementId,
        startsAt: "2026-03-08T07:00:00.000Z",
        endsAt: "2026-03-08T08:00:00.000Z",
        timezone: "America/New_York",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const adjacent = await service.createAppointment({
      accountId: secondClient.accountId,
      userId: secondClient.userId,
      context,
      engagementId: engagementB.engagementId,
      startsAt: "2026-03-08T07:30:00.000Z",
      endsAt: "2026-03-08T08:30:00.000Z",
      timezone: "America/New_York",
    })
    expect(adjacent.status).toBe("SCHEDULED")

    await expect(
      service.createAppointment({
        accountId: client.accountId,
        userId: client.userId,
        context,
        engagementId: engagementA.engagementId,
        startsAt: "2026-03-10T10:00:00.000Z",
        endsAt: "2026-03-10T11:00:00.000Z",
        timezone: "+01:00",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("reschedules and cancels with reasons, moves or supersedes the reminder and keeps terminal rows immutable", async () => {
    const service = serviceFor()
    const list = await service.listAppointments({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      engagementId: engagementA.engagementId,
    })
    expect(list).toHaveLength(1)
    const appointmentId = list[0]!.id

    await expect(
      service.rescheduleAppointment({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        appointmentId,
        startsAt: "2026-03-11T10:00:00.000Z",
        endsAt: "2026-03-11T11:00:00.000Z",
        timezone: "Africa/Lagos",
        reason: "no",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const rescheduled = await service.rescheduleAppointment({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      appointmentId,
      startsAt: "2026-03-11T10:00:00.000Z",
      endsAt: "2026-03-11T11:00:00.000Z",
      timezone: "Africa/Lagos",
      reason: "  Client asked to move  ",
    })
    expect(rescheduled).toMatchObject({
      id: appointmentId,
      status: "RESCHEDULED",
      startsAt: "2026-03-11T10:00:00.000Z",
      endsAt: "2026-03-11T11:00:00.000Z",
      timezone: "Africa/Lagos",
      rescheduleReason: "Client asked to move",
    })
    expect(await countAudits("services.appointment_rescheduled", appointmentId)).toBe(1)

    let reminders = await reminderRows(appointmentId)
    expect(reminders).toHaveLength(1)
    expect(new Date(reminders[0]!.available_at).toISOString()).toBe("2026-03-10T10:00:00.000Z")
    expect(reminders[0]!.payload).toMatchObject({
      startsAt: "2026-03-11T10:00:00.000Z",
      timezone: "Africa/Lagos",
    })

    await expect(
      service.rescheduleAppointment({
        accountId: client.accountId,
        userId: client.userId,
        context,
        appointmentId,
        startsAt: "2026-03-08T07:00:00.000Z",
        endsAt: "2026-03-08T08:00:00.000Z",
        timezone: "America/New_York",
        reason: "Try to overlap the second engagement",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const cancelled = await service.cancelAppointment({
      accountId: client.accountId,
      userId: client.userId,
      context,
      appointmentId,
      reason: "  Client cancelled  ",
    })
    expect(cancelled).toMatchObject({
      id: appointmentId,
      status: "CANCELLED",
      cancelReason: "Client cancelled",
    })
    expect(await countAudits("services.appointment_cancelled", appointmentId)).toBe(1)

    reminders = await reminderRows(appointmentId)
    expect(reminders).toHaveLength(1)
    expect(reminders[0]!.superseded_at).not.toBeNull()
    expect(reminders[0]!.processed_at).toBeNull()

    await expect(
      service.rescheduleAppointment({
        accountId: client.accountId,
        userId: client.userId,
        context,
        appointmentId,
        startsAt: "2026-03-12T10:00:00.000Z",
        endsAt: "2026-03-12T11:00:00.000Z",
        timezone: "Africa/Lagos",
        reason: "Too late",
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
    await expect(
      service.cancelAppointment({
        accountId: client.accountId,
        userId: client.userId,
        context,
        appointmentId,
        reason: "Too late",
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })

    const replacement = await service.createAppointment({
      accountId: client.accountId,
      userId: client.userId,
      context,
      engagementId: engagementA.engagementId,
      startsAt: "2026-03-11T10:00:00.000Z",
      endsAt: "2026-03-11T11:00:00.000Z",
      timezone: "Africa/Lagos",
    })
    expect(replacement.status).toBe("SCHEDULED")
  })

  it("manages advisory availability windows with owner-only access and audit", async () => {
    const service = serviceFor()
    const created = await service.createAvailabilityWindow({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      dayOfWeek: 1,
      localStartTime: "09:00",
      localEndTime: "17:00",
      timezone: "Africa/Lagos",
    })
    expect(created).toMatchObject({
      professionalAccountId: professional.accountId,
      dayOfWeek: 1,
      localStartTime: "09:00",
      localEndTime: "17:00",
      timezone: "Africa/Lagos",
      active: true,
    })
    expect(await countAudits("services.availability_created", created.id)).toBe(1)

    expect(
      await service.listAvailability({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
      }),
    ).toHaveLength(1)
    expect(
      await service.listAvailability({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
      }),
    ).toHaveLength(0)

    const updated = await service.updateAvailabilityWindow({
      accountId: professional.accountId,
      userId: professional.userId,
      context,
      windowId: created.id,
      localStartTime: "10:00",
      active: false,
    })
    expect(updated).toMatchObject({
      localStartTime: "10:00",
      localEndTime: "17:00",
      active: false,
    })
    expect(await countAudits("services.availability_updated", created.id)).toBe(1)

    await expect(
      service.updateAvailabilityWindow({
        accountId: outsider.accountId,
        userId: outsider.userId,
        context,
        windowId: created.id,
        active: true,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.createAvailabilityWindow({
        accountId: professional.accountId,
        userId: professional.userId,
        context,
        dayOfWeek: 1,
        localStartTime: "17:00",
        localEndTime: "09:00",
        timezone: "Africa/Lagos",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })
})
