import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import {
  APPOINTMENT_AUDIT_ACTIONS,
  AVAILABILITY_AUDIT_ACTIONS,
  ServicesAppointmentsService,
} from "../server/src/modules/services/appointments.service"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const PRO_USER_ID = "44444444-4444-4444-8444-444444444444"
const OTHER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const APPOINTMENT_ID = "01900000-0000-7000-8000-000000000091"
const WINDOW_ID = "01900000-0000-7000-8000-000000000101"
const NOW = "2026-12-20T00:00:00.000Z"
const STARTS = "2026-12-21T10:00:00.000Z"
const ENDS = "2026-12-21T11:00:00.000Z"

const appContext = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-appointment",
}

const clientActor = {
  accountId: CLIENT_ACCOUNT_ID,
  userId: CLIENT_USER_ID,
  context: appContext,
}

const proActor = {
  accountId: PRO_ACCOUNT_ID,
  userId: PRO_USER_ID,
  context: appContext,
}

const otherActor = {
  accountId: OTHER_ACCOUNT_ID,
  userId: OTHER_USER_ID,
  context: appContext,
}

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
}

interface AppointmentRow {
  id: string
  engagement_id: string
  starts_at: Date | string
  ends_at: Date | string
  timezone: string
  status: "SCHEDULED" | "RESCHEDULED" | "CANCELLED" | "COMPLETED"
  note: string | null
  reschedule_reason: string | null
  cancel_reason: string | null
  created_by_account_id: string
  created_at: Date | string
  updated_at: Date | string
}

interface AvailabilityRow {
  id: string
  professional_account_id: string
  day_of_week: number
  local_start_time: string
  local_end_time: string
  timezone: string
  active: boolean
  created_at: Date | string
  updated_at: Date | string
}

interface HarnessOptions {
  readonly engagement?: EngagementRow | null
  readonly appointments?: readonly AppointmentRow[]
  readonly availability?: readonly AvailabilityRow[]
  readonly pendingReminder?: boolean
  readonly triggerOverlapError?: boolean
}

function appointmentRow(overrides: Partial<AppointmentRow> = {}): AppointmentRow {
  return {
    id: APPOINTMENT_ID,
    engagement_id: ENGAGEMENT_ID,
    starts_at: new Date(STARTS),
    ends_at: new Date(ENDS),
    timezone: "Africa/Lagos",
    status: "SCHEDULED",
    note: null,
    reschedule_reason: null,
    cancel_reason: null,
    created_by_account_id: CLIENT_ACCOUNT_ID,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function availabilityRow(overrides: Partial<AvailabilityRow> = {}): AvailabilityRow {
  return {
    id: WINDOW_ID,
    professional_account_id: PRO_ACCOUNT_ID,
    day_of_week: 1,
    local_start_time: "09:00",
    local_end_time: "17:00",
    timezone: "Africa/Lagos",
    active: true,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

function harness(options: HarnessOptions = {}) {
  const engagements = new Map<string, EngagementRow>()
  const engagement =
    options.engagement === undefined
      ? {
          id: ENGAGEMENT_ID,
          client_account_id: CLIENT_ACCOUNT_ID,
          professional_account_id: PRO_ACCOUNT_ID,
        }
      : options.engagement
  if (engagement) engagements.set(engagement.id, engagement)

  const appointments = new Map<string, AppointmentRow>()
  for (const row of options.appointments ?? []) appointments.set(row.id, { ...row })

  const availability = new Map<string, AvailabilityRow>()
  for (const row of options.availability ?? []) availability.set(row.id, { ...row })

  const audits: unknown[][] = []
  const outboxInserts: unknown[][] = []
  const outboxUpdates: unknown[][] = []
  const outboxSuperseded: unknown[][] = []
  const pendingReminders = new Map<
    string,
    { id: string; payload: string; availableAt: string; superseded: boolean }
  >()
  if (options.pendingReminder) {
    pendingReminders.set(APPOINTMENT_ID, {
      id: "reminder-1",
      payload: "{}",
      availableAt: STARTS,
      superseded: false,
    })
  }

  let appointmentCounter = 0
  let availabilityCounter = 0

  async function handle(text: string, values: readonly unknown[] = []) {
    if (text.includes("insert into platform.audit_log")) {
      audits.push([...values])
      return { rows: [], rowCount: 1 }
    }
    if (text.includes("insert into platform.outbox")) {
      outboxInserts.push([...values])
      const appointmentId = String(values[2])
      pendingReminders.set(appointmentId, {
        id: `reminder-insert-${outboxInserts.length}`,
        payload: String(values[3]),
        availableAt: String(values[4]),
        superseded: false,
      })
      return { rows: [{ id: `outbox-${outboxInserts.length}` }], rowCount: 1 }
    }
    if (text.includes("set payload = $4::jsonb")) {
      outboxUpdates.push([...values])
      const appointmentId = String(values[2])
      const pending = pendingReminders.get(appointmentId)
      if (pending && !pending.superseded) {
        pending.payload = String(values[3])
        pending.availableAt = String(values[4])
        return { rows: [{ id: pending.id }], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    }
    if (text.includes("set superseded_at = now()")) {
      outboxSuperseded.push([...values])
      const appointmentId = String(values[2])
      const pending = pendingReminders.get(appointmentId)
      if (pending && !pending.superseded) {
        pending.superseded = true
        return { rows: [], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    }
    if (text.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 }

    if (text.includes("services.appointment_overlap_exists")) {
      const [clientId, professionalId, startsAt, endsAt, excludeId] = values
      const start = Date.parse(String(startsAt))
      const end = Date.parse(String(endsAt))
      const overlaps = [...appointments.values()].some((row) => {
        if (row.status !== "SCHEDULED" && row.status !== "RESCHEDULED") return false
        if (excludeId !== null && excludeId !== undefined && row.id === excludeId) return false
        const rowEngagement = engagements.get(row.engagement_id)
        if (!rowEngagement) return false
        const participants = [
          rowEngagement.client_account_id,
          rowEngagement.professional_account_id,
        ]
        if (
          !participants.includes(String(clientId)) &&
          !participants.includes(String(professionalId))
        ) {
          return false
        }
        const rowStart = Date.parse(
          row.starts_at instanceof Date ? row.starts_at.toISOString() : row.starts_at,
        )
        const rowEnd = Date.parse(
          row.ends_at instanceof Date ? row.ends_at.toISOString() : row.ends_at,
        )
        return rowStart < end && rowEnd > start
      })
      return { rows: [{ overlaps }], rowCount: 1 }
    }

    if (text.includes("from services.engagements")) {
      if (text.includes("and (client_account_id = $2 or professional_account_id = $2)")) {
        const row = engagements.get(String(values[0]))
        if (!row) return { rows: [], rowCount: 0 }
        const accountId = String(values[1])
        if (row.client_account_id !== accountId && row.professional_account_id !== accountId) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [{ ...row }], rowCount: 1 }
      }
      const row = engagements.get(String(values[0]))
      return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
    }

    if (text.includes("insert into services.appointments")) {
      if (options.triggerOverlapError) {
        throw Object.assign(new Error("appointment_overlap"), { code: "23P01" })
      }
      appointmentCounter += 1
      const id = `01900000-0000-7000-8000-${String(900 + appointmentCounter).padStart(12, "0")}`
      const row: AppointmentRow = {
        id,
        engagement_id: String(values[0]),
        starts_at: String(values[1]),
        ends_at: String(values[2]),
        timezone: String(values[3]),
        status: "SCHEDULED",
        note: (values[4] as string | null) ?? null,
        reschedule_reason: null,
        cancel_reason: null,
        created_by_account_id: String(values[5]),
        created_at: new Date(NOW),
        updated_at: new Date(NOW),
      }
      appointments.set(id, row)
      return { rows: [{ ...row }], rowCount: 1 }
    }

    if (text.includes("from services.appointments")) {
      if (text.includes("where engagement_id = $1")) {
        const rows = [...appointments.values()]
          .filter((row) => row.engagement_id === values[0])
          .sort(
            (left, right) =>
              Date.parse(String(left.starts_at)) - Date.parse(String(right.starts_at)),
          )
          .map((row) => ({ ...row }))
        return { rows, rowCount: rows.length }
      }
      const row = appointments.get(String(values[0]))
      if (!row) return { rows: [], rowCount: 0 }
      if (text.includes("join services.engagements")) {
        const rowEngagement = engagements.get(row.engagement_id)
        const accountId = String(values[1])
        if (
          !rowEngagement ||
          (rowEngagement.client_account_id !== accountId &&
            rowEngagement.professional_account_id !== accountId)
        ) {
          return { rows: [], rowCount: 0 }
        }
      }
      return { rows: [{ ...row }], rowCount: 1 }
    }

    if (text.includes("update services.appointments")) {
      const row = appointments.get(String(values[0]))
      if (!row) return { rows: [], rowCount: 0 }
      if (text.includes("set starts_at = $2::timestamptz")) {
        row.starts_at = String(values[1])
        row.ends_at = String(values[2])
        row.timezone = String(values[3])
        row.status = "RESCHEDULED"
        row.reschedule_reason = String(values[4])
        row.updated_at = new Date(NOW)
      } else if (text.includes("set status = 'CANCELLED'")) {
        row.status = "CANCELLED"
        row.cancel_reason = String(values[1])
        row.updated_at = new Date(NOW)
      }
      return { rows: [{ ...row }], rowCount: 1 }
    }

    if (text.includes("insert into services.availability_windows")) {
      availabilityCounter += 1
      const id = `01900000-0000-7000-8000-${String(700 + availabilityCounter).padStart(12, "0")}`
      const row: AvailabilityRow = {
        id,
        professional_account_id: String(values[0]),
        day_of_week: Number(values[1]),
        local_start_time: String(values[2]).slice(0, 5),
        local_end_time: String(values[3]).slice(0, 5),
        timezone: String(values[4]),
        active: true,
        created_at: new Date(NOW),
        updated_at: new Date(NOW),
      }
      availability.set(id, row)
      return { rows: [{ id }], rowCount: 1 }
    }

    if (text.includes("from services.availability_windows")) {
      if (text.includes("where professional_account_id = $1")) {
        const rows = [...availability.values()]
          .filter((row) => row.professional_account_id === values[0])
          .map((row) => ({ ...row }))
        return { rows, rowCount: rows.length }
      }
      if (text.includes("where id = $1 and professional_account_id = $2")) {
        const row = availability.get(String(values[0]))
        if (!row || row.professional_account_id !== values[1]) return { rows: [], rowCount: 0 }
        return { rows: [{ ...row }], rowCount: 1 }
      }
      const row = availability.get(String(values[0]))
      return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
    }

    if (text.includes("update services.availability_windows")) {
      const row = availability.get(String(values[0]))
      if (!row || row.professional_account_id !== values[6]) return { rows: [], rowCount: 0 }
      row.day_of_week = Number(values[1])
      row.local_start_time = String(values[2]).slice(0, 5)
      row.local_end_time = String(values[3]).slice(0, 5)
      row.timezone = String(values[4])
      row.active = Boolean(values[5])
      row.updated_at = new Date(NOW)
      return { rows: [{ id: row.id }], rowCount: 1 }
    }

    return { rows: [], rowCount: 0 }
  }

  const client = { query: handle }
  const transaction = { client, query: handle }
  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  return {
    service: new ServicesAppointmentsService(database),
    appointments,
    availability,
    audits,
    outboxInserts,
    outboxUpdates,
    outboxSuperseded,
    pendingReminders,
  }
}

describe("services appointments service — create, read and participant access", () => {
  it("creates a UTC appointment for a participant with audit and a 24-hour reminder outbox event", async () => {
    const h = harness()
    const appointment = await h.service.createAppointment({
      ...clientActor,
      engagementId: ENGAGEMENT_ID,
      startsAt: "2026-12-21T11:00:00+01:00",
      endsAt: "2026-12-21T12:00:00+01:00",
      timezone: "Africa/Lagos",
      note: "  Bring the ladder  ",
    })

    expect(appointment).toMatchObject({
      engagementId: ENGAGEMENT_ID,
      startsAt: STARTS,
      endsAt: ENDS,
      timezone: "Africa/Lagos",
      status: "SCHEDULED",
      note: "Bring the ladder",
      rescheduleReason: null,
      cancelReason: null,
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(APPOINTMENT_AUDIT_ACTIONS.created)
    expect(h.audits[0]?.[5]).toBe("service_appointment")
    expect(h.outboxInserts).toHaveLength(1)
    expect(h.outboxInserts[0]?.slice(0, 3)).toEqual([
      "appointment.reminder",
      "appointment",
      appointment.id,
    ])
    expect(JSON.parse(String(h.outboxInserts[0]?.[3]))).toMatchObject({
      appointmentId: appointment.id,
      engagementId: ENGAGEMENT_ID,
      clientAccountId: CLIENT_ACCOUNT_ID,
      professionalAccountId: PRO_ACCOUNT_ID,
      startsAt: STARTS,
      endsAt: ENDS,
      timezone: "Africa/Lagos",
      reminderAt: "2026-12-20T10:00:00.000Z",
    })
    expect(h.outboxInserts[0]?.[4]).toBe("2026-12-20T10:00:00.000Z")
  })

  it("allows either participant to create and read, and returns not-found to outsiders", async () => {
    const h = harness()
    const created = await h.service.createAppointment({
      ...proActor,
      engagementId: ENGAGEMENT_ID,
      startsAt: STARTS,
      endsAt: ENDS,
      timezone: "Africa/Lagos",
    })
    expect(created.status).toBe("SCHEDULED")

    await expect(
      h.service.listAppointments({ ...clientActor, engagementId: ENGAGEMENT_ID }),
    ).resolves.toHaveLength(1)
    await expect(
      h.service.getAppointment({ ...clientActor, appointmentId: created.id }),
    ).resolves.toMatchObject({ id: created.id })

    await expect(
      h.service.listAppointments({ ...otherActor, engagementId: ENGAGEMENT_ID }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.getAppointment({ ...otherActor, appointmentId: created.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.createAppointment({
        ...otherActor,
        engagementId: ENGAGEMENT_ID,
        startsAt: STARTS,
        endsAt: ENDS,
        timezone: "Africa/Lagos",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.listAppointments({ ...clientActor, engagementId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })

  it("rejects invalid timezones, ordering, notes and overlapping active appointments", async () => {
    const h = harness({
      appointments: [appointmentRow({ starts_at: STARTS, ends_at: ENDS })],
    })
    for (const bad of [
      { startsAt: STARTS, endsAt: ENDS, timezone: "+01:00" },
      { startsAt: ENDS, endsAt: STARTS, timezone: "Africa/Lagos" },
      { startsAt: STARTS, endsAt: STARTS, timezone: "Africa/Lagos" },
      { startsAt: STARTS, endsAt: ENDS, timezone: "Africa/Lagos", note: "x".repeat(1001) },
    ]) {
      await expect(
        h.service.createAppointment({
          ...clientActor,
          engagementId: ENGAGEMENT_ID,
          ...bad,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }

    await expect(
      h.service.createAppointment({
        ...proActor,
        engagementId: ENGAGEMENT_ID,
        startsAt: "2026-12-21T10:30:00.000Z",
        endsAt: "2026-12-21T11:30:00.000Z",
        timezone: "Africa/Lagos",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(h.audits).toHaveLength(0)
    expect(h.outboxInserts).toHaveLength(0)

    const dbConflict = harness({ triggerOverlapError: true })
    await expect(
      dbConflict.service.createAppointment({
        ...clientActor,
        engagementId: ENGAGEMENT_ID,
        startsAt: STARTS,
        endsAt: ENDS,
        timezone: "Africa/Lagos",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })
})

describe("services appointments service — reschedule and cancellation", () => {
  it("reschedules with a required reason, audits it and updates the pending reminder", async () => {
    const h = harness({
      appointments: [appointmentRow()],
      pendingReminder: true,
    })
    const moved = await h.service.rescheduleAppointment({
      ...proActor,
      appointmentId: APPOINTMENT_ID,
      startsAt: "2026-12-22T10:00:00.000Z",
      endsAt: "2026-12-22T11:00:00.000Z",
      timezone: "America/New_York",
      reason: "  Client asked to move  ",
    })

    expect(moved).toMatchObject({
      id: APPOINTMENT_ID,
      status: "RESCHEDULED",
      startsAt: "2026-12-22T10:00:00.000Z",
      endsAt: "2026-12-22T11:00:00.000Z",
      timezone: "America/New_York",
      rescheduleReason: "Client asked to move",
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(APPOINTMENT_AUDIT_ACTIONS.rescheduled)
    expect(h.audits[0]?.[13]).toBe("Client asked to move")
    expect(h.outboxUpdates).toHaveLength(1)
    expect(h.outboxUpdates[0]?.slice(0, 3)).toEqual([
      "appointment.reminder",
      "appointment",
      APPOINTMENT_ID,
    ])
    expect(h.outboxUpdates[0]?.[4]).toBe("2026-12-21T10:00:00.000Z")
    expect(JSON.parse(String(h.outboxUpdates[0]?.[3]))).toMatchObject({
      appointmentId: APPOINTMENT_ID,
      startsAt: "2026-12-22T10:00:00.000Z",
      timezone: "America/New_York",
    })
    expect(h.outboxInserts).toHaveLength(0)
  })

  it("inserts a fresh reminder when no pending reminder exists on reschedule", async () => {
    const h = harness({ appointments: [appointmentRow()], pendingReminder: false })
    await h.service.rescheduleAppointment({
      ...clientActor,
      appointmentId: APPOINTMENT_ID,
      startsAt: "2026-12-22T10:00:00.000Z",
      endsAt: "2026-12-22T11:00:00.000Z",
      timezone: "Africa/Lagos",
      reason: "Provider unavailable",
    })
    expect(h.outboxUpdates).toHaveLength(1)
    expect(h.outboxInserts).toHaveLength(1)
  })

  it("rejects reschedule/cancel without a reason, after a terminal state, on overlap or for outsiders", async () => {
    for (const status of ["CANCELLED", "COMPLETED"] as const) {
      const terminal = harness({ appointments: [appointmentRow({ status })] })
      await expect(
        terminal.service.rescheduleAppointment({
          ...clientActor,
          appointmentId: APPOINTMENT_ID,
          startsAt: "2026-12-22T10:00:00.000Z",
          endsAt: "2026-12-22T11:00:00.000Z",
          timezone: "Africa/Lagos",
          reason: "Client asked",
        }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
      await expect(
        terminal.service.cancelAppointment({
          ...clientActor,
          appointmentId: APPOINTMENT_ID,
          reason: "Client asked",
        }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION", statusCode: 409 })
      expect(terminal.audits).toHaveLength(0)
    }

    const invalid = harness({ appointments: [appointmentRow()] })
    await expect(
      invalid.service.rescheduleAppointment({
        ...clientActor,
        appointmentId: APPOINTMENT_ID,
        startsAt: "2026-12-22T10:00:00.000Z",
        endsAt: "2026-12-22T11:00:00.000Z",
        timezone: "Africa/Lagos",
        reason: "no",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      invalid.service.cancelAppointment({
        ...clientActor,
        appointmentId: APPOINTMENT_ID,
        reason: "",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const outsider = harness({ appointments: [appointmentRow()] })
    await expect(
      outsider.service.rescheduleAppointment({
        ...otherActor,
        appointmentId: APPOINTMENT_ID,
        startsAt: "2026-12-22T10:00:00.000Z",
        endsAt: "2026-12-22T11:00:00.000Z",
        timezone: "Africa/Lagos",
        reason: "Client asked",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      outsider.service.cancelAppointment({
        ...otherActor,
        appointmentId: APPOINTMENT_ID,
        reason: "Client asked",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })

    const overlap = harness({
      appointments: [
        appointmentRow(),
        appointmentRow({
          id: "01900000-0000-7000-8000-000000000092",
          starts_at: "2026-12-22T10:30:00.000Z",
          ends_at: "2026-12-22T11:30:00.000Z",
        }),
      ],
    })
    await expect(
      overlap.service.rescheduleAppointment({
        ...clientActor,
        appointmentId: APPOINTMENT_ID,
        startsAt: "2026-12-22T10:00:00.000Z",
        endsAt: "2026-12-22T11:00:00.000Z",
        timezone: "Africa/Lagos",
        reason: "Client asked",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
  })

  it("cancels an active appointment with a required reason, audits it and supersedes the reminder", async () => {
    const h = harness({
      appointments: [appointmentRow({ status: "RESCHEDULED", reschedule_reason: "Moved" })],
      pendingReminder: true,
    })
    const cancelled = await h.service.cancelAppointment({
      ...clientActor,
      appointmentId: APPOINTMENT_ID,
      reason: "  Client no longer needs the visit  ",
    })

    expect(cancelled).toMatchObject({
      id: APPOINTMENT_ID,
      status: "CANCELLED",
      cancelReason: "Client no longer needs the visit",
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(APPOINTMENT_AUDIT_ACTIONS.cancelled)
    expect(h.audits[0]?.[13]).toBe("Client no longer needs the visit")
    expect(h.outboxSuperseded).toHaveLength(1)
    expect(h.outboxSuperseded[0]).toEqual(["appointment.reminder", "appointment", APPOINTMENT_ID])
    expect(h.pendingReminders.get(APPOINTMENT_ID)?.superseded).toBe(true)
  })
})

describe("services appointments service — advisory availability windows", () => {
  it("creates, lists and updates only the caller's own IANA-local windows", async () => {
    const h = harness()
    const created = await h.service.createAvailabilityWindow({
      ...proActor,
      dayOfWeek: 1,
      localStartTime: "09:00",
      localEndTime: "17:00",
      timezone: "Africa/Lagos",
    })
    expect(created).toMatchObject({
      professionalAccountId: PRO_ACCOUNT_ID,
      dayOfWeek: 1,
      localStartTime: "09:00",
      localEndTime: "17:00",
      timezone: "Africa/Lagos",
      active: true,
    })
    expect(h.audits[0]?.[4]).toBe(AVAILABILITY_AUDIT_ACTIONS.created)

    await expect(h.service.listAvailability(proActor)).resolves.toHaveLength(1)
    await expect(h.service.listAvailability(clientActor)).resolves.toHaveLength(0)

    const updated = await h.service.updateAvailabilityWindow({
      ...proActor,
      windowId: created.id,
      localStartTime: "10:00",
      active: false,
    })
    expect(updated).toMatchObject({
      localStartTime: "10:00",
      localEndTime: "17:00",
      active: false,
    })
    expect(h.audits[1]?.[4]).toBe(AVAILABILITY_AUDIT_ACTIONS.updated)
    expect(h.audits[1]?.[7]).toContain("active")
    expect(h.audits[1]?.[8]).toContain("active")
  })

  it("validates windows, rejects empty updates and hides non-owned windows", async () => {
    const h = harness({ availability: [availabilityRow()] })
    for (const bad of [
      { dayOfWeek: 0, localStartTime: "09:00", localEndTime: "17:00", timezone: "Africa/Lagos" },
      { dayOfWeek: 1, localStartTime: "17:00", localEndTime: "09:00", timezone: "Africa/Lagos" },
      { dayOfWeek: 1, localStartTime: "09:00", localEndTime: "17:00", timezone: "+01:00" },
      { dayOfWeek: 1, localStartTime: "9:00", localEndTime: "17:00", timezone: "Africa/Lagos" },
    ]) {
      await expect(
        h.service.createAvailabilityWindow({ ...proActor, ...bad }),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      h.service.updateAvailabilityWindow({ ...proActor, windowId: WINDOW_ID }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.service.updateAvailabilityWindow({
        ...clientActor,
        windowId: WINDOW_ID,
        active: false,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.updateAvailabilityWindow({
        ...proActor,
        windowId: "not-a-uuid",
        active: false,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
  })
})
