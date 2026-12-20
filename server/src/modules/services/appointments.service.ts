import { Inject, Injectable } from "@nestjs/common"
import type { Appointment, AppointmentStatus, AvailabilityWindow } from "@hivorr/shared"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { TransactionContext } from "../../db/transaction"
import {
  appendAudit,
  appendOutbox,
  replacePendingOutbox,
  supersedePendingOutbox,
} from "../platform"
import type { ServicesActor } from "./actor"
import {
  AppointmentValidationError,
  appointmentReminderAt,
  isActiveAppointmentStatus,
  normaliseAppointmentNote,
  normaliseAppointmentReason,
  validateAppointmentWindow,
  validateAvailabilityWindow,
  type NormalisedAppointmentWindow,
  type NormalisedAvailabilityWindow,
} from "./domain/appointments"
import { mapServicesError } from "./errors"

export interface AppointmentListInput extends ServicesActor {
  readonly engagementId: string
}

export interface AppointmentCreateInput extends ServicesActor {
  readonly engagementId: string
  readonly startsAt: string
  readonly endsAt: string
  readonly timezone: string
  readonly note?: string | undefined
}

export interface AppointmentReadInput extends ServicesActor {
  readonly appointmentId: string
}

export interface AppointmentRescheduleInput extends ServicesActor {
  readonly appointmentId: string
  readonly startsAt: string
  readonly endsAt: string
  readonly timezone: string
  readonly reason: string
}

export interface AppointmentCancelInput extends ServicesActor {
  readonly appointmentId: string
  readonly reason: string
}

export interface AvailabilityListInput extends ServicesActor {}

export interface AvailabilityCreateInput extends ServicesActor {
  readonly dayOfWeek: number
  readonly localStartTime: string
  readonly localEndTime: string
  readonly timezone: string
}

export interface AvailabilityUpdateInput extends ServicesActor {
  readonly windowId: string
  readonly dayOfWeek?: number | undefined
  readonly localStartTime?: string | undefined
  readonly localEndTime?: string | undefined
  readonly timezone?: string | undefined
  readonly active?: boolean | undefined
}

export const APPOINTMENT_AUDIT_ACTIONS = {
  created: "services.appointment_created",
  rescheduled: "services.appointment_rescheduled",
  cancelled: "services.appointment_cancelled",
} as const

export const AVAILABILITY_AUDIT_ACTIONS = {
  created: "services.availability_created",
  updated: "services.availability_updated",
} as const

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const APPOINTMENT_COLUMNS = `id, engagement_id, starts_at, ends_at, timezone, status, note,
  reschedule_reason, cancel_reason, created_by_account_id, created_at, updated_at`

const APPOINTMENT_COLUMNS_A = `a.id, a.engagement_id, a.starts_at, a.ends_at, a.timezone,
  a.status, a.note, a.reschedule_reason, a.cancel_reason, a.created_by_account_id,
  a.created_at, a.updated_at`

const AVAILABILITY_COLUMNS = `id, professional_account_id, day_of_week,
  to_char(local_start_time, 'HH24:MI') as local_start_time,
  to_char(local_end_time, 'HH24:MI') as local_end_time,
  timezone, active, created_at, updated_at`

interface EngagementRow {
  id: string
  client_account_id: string
  professional_account_id: string
}

interface AppointmentRow {
  id: string
  engagement_id: string
  starts_at: string | Date
  ends_at: string | Date
  timezone: string
  status: AppointmentStatus
  note: string | null
  reschedule_reason: string | null
  cancel_reason: string | null
  created_by_account_id: string
  created_at: string | Date
  updated_at: string | Date
}

interface AvailabilityRow {
  id: string
  professional_account_id: string
  day_of_week: number | string
  local_start_time: string
  local_end_time: string
  timezone: string
  active: boolean
  created_at: string | Date
  updated_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toAppointment(row: AppointmentRow): Appointment {
  return {
    id: row.id,
    engagementId: row.engagement_id,
    startsAt: toIso(row.starts_at),
    endsAt: toIso(row.ends_at),
    timezone: row.timezone,
    status: row.status,
    note: row.note,
    rescheduleReason: row.reschedule_reason,
    cancelReason: row.cancel_reason,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

function toAvailabilityWindow(row: AvailabilityRow): AvailabilityWindow {
  return {
    id: row.id,
    professionalAccountId: row.professional_account_id,
    dayOfWeek: Number(row.day_of_week),
    localStartTime: row.local_start_time,
    localEndTime: row.local_end_time,
    timezone: row.timezone,
    active: row.active,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

function validationError(error: unknown): never {
  if (error instanceof AppointmentValidationError) {
    throw new ApiError("VALIDATION_FAILED", error.message, 400)
  }
  throw error
}

@Injectable()
export class ServicesAppointmentsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /** Participant-only list of appointments for one engagement. */
  async listAppointments(input: AppointmentListInput): Promise<readonly Appointment[]> {
    const engagementId = input.engagementId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          await this.loadParticipantEngagement(transaction, engagementId, input.accountId)
          const result = await transaction.query<AppointmentRow>(
            `select ${APPOINTMENT_COLUMNS}
               from services.appointments
              where engagement_id = $1
              order by starts_at asc, id asc`,
            [engagementId],
          )
          return result.rows.map(toAppointment)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Create an appointment scoped to an engagement; either participant may act. */
  async createAppointment(input: AppointmentCreateInput): Promise<Appointment> {
    const engagementId = input.engagementId.trim()
    if (!UUID_PATTERN.test(engagementId)) {
      throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    }
    let window: NormalisedAppointmentWindow
    let note: string | null
    try {
      window = validateAppointmentWindow({
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timezone: input.timezone,
      })
      note = normaliseAppointmentNote(input.note)
    } catch (error) {
      validationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const engagement = await this.loadParticipantEngagement(
            transaction,
            engagementId,
            input.accountId,
          )
          await this.lockParticipants(transaction, engagement)
          await this.assertNoOverlap(transaction, engagement, window, null)

          const inserted = await transaction.query<AppointmentRow>(
            `insert into services.appointments
               (engagement_id, starts_at, ends_at, timezone, note, created_by_account_id)
             values ($1, $2::timestamptz, $3::timestamptz, $4, $5, $6)
             returning ${APPOINTMENT_COLUMNS}`,
            [engagementId, window.startsAt, window.endsAt, window.timezone, note, input.accountId],
          )
          const row = inserted.rows[0]
          if (!row) {
            throw new ApiError("INTERNAL_ERROR", "The appointment could not be created.", 500)
          }

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: APPOINTMENT_AUDIT_ACTIONS.created,
            targetType: "service_appointment",
            targetId: row.id,
            afterSummary: {
              engagementId: row.engagement_id,
              startsAt: window.startsAt,
              endsAt: window.endsAt,
              timezone: row.timezone,
              status: row.status,
              hasNote: note !== null,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          await appendOutbox(transaction.client, {
            eventType: "appointment.reminder",
            aggregateType: "appointment",
            aggregateId: row.id,
            payload: this.reminderPayload(row, engagement),
            availableAt: window.reminderAt,
          })

          return toAppointment(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Participant-only appointment read; outsiders receive not-found. */
  async getAppointment(input: AppointmentReadInput): Promise<Appointment> {
    const appointmentId = input.appointmentId.trim()
    if (!UUID_PATTERN.test(appointmentId)) {
      throw new ApiError("NOT_FOUND", "The appointment was not found.", 404)
    }
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<AppointmentRow>(
            `select ${APPOINTMENT_COLUMNS_A}
               from services.appointments a
               join services.engagements e on e.id = a.engagement_id
              where a.id = $1
                and (e.client_account_id = $2 or e.professional_account_id = $2)`,
            [appointmentId, input.accountId],
          )
          const row = result.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The appointment was not found.", 404)
          return toAppointment(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Reschedule an active appointment with a required reason (G0-06). */
  async rescheduleAppointment(input: AppointmentRescheduleInput): Promise<Appointment> {
    const appointmentId = input.appointmentId.trim()
    if (!UUID_PATTERN.test(appointmentId)) {
      throw new ApiError("NOT_FOUND", "The appointment was not found.", 404)
    }
    let window: NormalisedAppointmentWindow
    let reason: string
    try {
      window = validateAppointmentWindow({
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timezone: input.timezone,
      })
      reason = normaliseAppointmentReason(input.reason)
    } catch (error) {
      validationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await this.lockParticipantAppointment(
            transaction,
            appointmentId,
            input.accountId,
          )
          if (!isActiveAppointmentStatus(current.status)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a scheduled or rescheduled appointment can be rescheduled.",
              409,
            )
          }
          const engagement = await this.loadEngagement(transaction, current.engagement_id)
          await this.lockParticipants(transaction, engagement)
          await this.assertNoOverlap(transaction, engagement, window, current.id)

          const updated = await transaction.query<AppointmentRow>(
            `update services.appointments
                set starts_at = $2::timestamptz,
                    ends_at = $3::timestamptz,
                    timezone = $4,
                    status = 'RESCHEDULED',
                    reschedule_reason = $5
              where id = $1
              returning ${APPOINTMENT_COLUMNS}`,
            [current.id, window.startsAt, window.endsAt, window.timezone, reason],
          )
          const row = updated.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The appointment was not found.", 404)

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: APPOINTMENT_AUDIT_ACTIONS.rescheduled,
            targetType: "service_appointment",
            targetId: row.id,
            beforeSummary: {
              status: current.status,
              startsAt: toIso(current.starts_at),
              endsAt: toIso(current.ends_at),
              timezone: current.timezone,
            },
            afterSummary: {
              status: row.status,
              engagementId: row.engagement_id,
              startsAt: window.startsAt,
              endsAt: window.endsAt,
              timezone: row.timezone,
            },
            reason,
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          await replacePendingOutbox(transaction.client, {
            eventType: "appointment.reminder",
            aggregateType: "appointment",
            aggregateId: row.id,
            payload: this.reminderPayload(row, engagement),
            availableAt: window.reminderAt,
          })

          return toAppointment(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Cancel an active appointment with a required reason (G0-06). */
  async cancelAppointment(input: AppointmentCancelInput): Promise<Appointment> {
    const appointmentId = input.appointmentId.trim()
    if (!UUID_PATTERN.test(appointmentId)) {
      throw new ApiError("NOT_FOUND", "The appointment was not found.", 404)
    }
    let reason: string
    try {
      reason = normaliseAppointmentReason(input.reason)
    } catch (error) {
      validationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const current = await this.lockParticipantAppointment(
            transaction,
            appointmentId,
            input.accountId,
          )
          if (!isActiveAppointmentStatus(current.status)) {
            throw new ApiError(
              "INVALID_STATE_TRANSITION",
              "Only a scheduled or rescheduled appointment can be cancelled.",
              409,
            )
          }

          const updated = await transaction.query<AppointmentRow>(
            `update services.appointments
                set status = 'CANCELLED',
                    cancel_reason = $2
              where id = $1
              returning ${APPOINTMENT_COLUMNS}`,
            [current.id, reason],
          )
          const row = updated.rows[0]
          if (!row) throw new ApiError("NOT_FOUND", "The appointment was not found.", 404)

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: APPOINTMENT_AUDIT_ACTIONS.cancelled,
            targetType: "service_appointment",
            targetId: row.id,
            beforeSummary: {
              status: current.status,
              startsAt: toIso(current.starts_at),
              endsAt: toIso(current.ends_at),
              timezone: current.timezone,
            },
            afterSummary: {
              status: row.status,
              engagementId: row.engagement_id,
              startsAt: toIso(row.starts_at),
              endsAt: toIso(row.ends_at),
              timezone: row.timezone,
            },
            reason,
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          await supersedePendingOutbox(transaction.client, {
            eventType: "appointment.reminder",
            aggregateType: "appointment",
            aggregateId: row.id,
          })

          return toAppointment(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Caller's advisory availability windows. */
  async listAvailability(input: AvailabilityListInput): Promise<readonly AvailabilityWindow[]> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<AvailabilityRow>(
            `select ${AVAILABILITY_COLUMNS}
               from services.availability_windows
              where professional_account_id = $1
              order by day_of_week asc, local_start_time asc, id asc`,
            [input.accountId],
          )
          return result.rows.map(toAvailabilityWindow)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Create one advisory availability window for the caller. */
  async createAvailabilityWindow(input: AvailabilityCreateInput): Promise<AvailabilityWindow> {
    let window: NormalisedAvailabilityWindow
    try {
      window = validateAvailabilityWindow({
        dayOfWeek: input.dayOfWeek,
        localStartTime: input.localStartTime,
        localEndTime: input.localEndTime,
        timezone: input.timezone,
      })
    } catch (error) {
      validationError(error)
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const inserted = await transaction.query<{ id: string }>(
            `insert into services.availability_windows
               (professional_account_id, day_of_week, local_start_time, local_end_time, timezone)
             values ($1, $2, $3::time, $4::time, $5)
             returning id`,
            [
              input.accountId,
              window.dayOfWeek,
              `${window.localStartTime}:00`,
              `${window.localEndTime}:00`,
              window.timezone,
            ],
          )
          const id = inserted.rows[0]?.id
          if (!id) {
            throw new ApiError(
              "INTERNAL_ERROR",
              "The availability window could not be created.",
              500,
            )
          }
          const row = await this.loadAvailabilityWindow(transaction, id)

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: AVAILABILITY_AUDIT_ACTIONS.created,
            targetType: "service_availability_window",
            targetId: row.id,
            afterSummary: {
              professionalAccountId: row.professional_account_id,
              dayOfWeek: Number(row.day_of_week),
              localStartTime: row.local_start_time,
              localEndTime: row.local_end_time,
              timezone: row.timezone,
              active: row.active,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return toAvailabilityWindow(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  /** Update or deactivate one of the caller's advisory availability windows. */
  async updateAvailabilityWindow(input: AvailabilityUpdateInput): Promise<AvailabilityWindow> {
    const windowId = input.windowId.trim()
    if (!UUID_PATTERN.test(windowId)) {
      throw new ApiError("NOT_FOUND", "The availability window was not found.", 404)
    }
    if (
      input.dayOfWeek === undefined &&
      input.localStartTime === undefined &&
      input.localEndTime === undefined &&
      input.timezone === undefined &&
      input.active === undefined
    ) {
      throw new ApiError(
        "VALIDATION_FAILED",
        "At least one availability field must be provided.",
        400,
      )
    }

    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const currentResult = await transaction.query<AvailabilityRow>(
            `select ${AVAILABILITY_COLUMNS}
               from services.availability_windows
              where id = $1 and professional_account_id = $2
              for update`,
            [windowId, input.accountId],
          )
          const current = currentResult.rows[0]
          if (!current) {
            throw new ApiError("NOT_FOUND", "The availability window was not found.", 404)
          }

          let window: NormalisedAvailabilityWindow
          try {
            window = validateAvailabilityWindow({
              dayOfWeek: input.dayOfWeek ?? Number(current.day_of_week),
              localStartTime: input.localStartTime ?? current.local_start_time,
              localEndTime: input.localEndTime ?? current.local_end_time,
              timezone: input.timezone ?? current.timezone,
            })
          } catch (error) {
            validationError(error)
          }
          const active = input.active ?? current.active

          const updated = await transaction.query<{ id: string }>(
            `update services.availability_windows
                set day_of_week = $2,
                    local_start_time = $3::time,
                    local_end_time = $4::time,
                    timezone = $5,
                    active = $6
              where id = $1 and professional_account_id = $7
              returning id`,
            [
              windowId,
              window.dayOfWeek,
              `${window.localStartTime}:00`,
              `${window.localEndTime}:00`,
              window.timezone,
              active,
              input.accountId,
            ],
          )
          if (!updated.rows[0]) {
            throw new ApiError("NOT_FOUND", "The availability window was not found.", 404)
          }
          const row = await this.loadAvailabilityWindow(transaction, windowId)

          await appendAudit(transaction.client, {
            actorType: "user",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: AVAILABILITY_AUDIT_ACTIONS.updated,
            targetType: "service_availability_window",
            targetId: row.id,
            beforeSummary: {
              dayOfWeek: Number(current.day_of_week),
              localStartTime: current.local_start_time,
              localEndTime: current.local_end_time,
              timezone: current.timezone,
              active: current.active,
            },
            afterSummary: {
              professionalAccountId: row.professional_account_id,
              dayOfWeek: Number(row.day_of_week),
              localStartTime: row.local_start_time,
              localEndTime: row.local_end_time,
              timezone: row.timezone,
              active: row.active,
            },
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })

          return toAvailabilityWindow(row)
        },
      )
    } catch (error) {
      mapServicesError(error)
    }
  }

  private async loadParticipantEngagement(
    transaction: TransactionContext,
    engagementId: string,
    accountId: string,
  ): Promise<EngagementRow> {
    const result = await transaction.query<EngagementRow>(
      `select id, client_account_id, professional_account_id
         from services.engagements
        where id = $1
          and (client_account_id = $2 or professional_account_id = $2)`,
      [engagementId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    return row
  }

  private async loadEngagement(
    transaction: TransactionContext,
    engagementId: string,
  ): Promise<EngagementRow> {
    const result = await transaction.query<EngagementRow>(
      `select id, client_account_id, professional_account_id
         from services.engagements
        where id = $1`,
      [engagementId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The engagement was not found.", 404)
    return row
  }

  private async lockParticipantAppointment(
    transaction: TransactionContext,
    appointmentId: string,
    accountId: string,
  ): Promise<AppointmentRow> {
    const result = await transaction.query<AppointmentRow>(
      `select ${APPOINTMENT_COLUMNS_A}
         from services.appointments a
         join services.engagements e on e.id = a.engagement_id
        where a.id = $1
          and (e.client_account_id = $2 or e.professional_account_id = $2)
        for update of a`,
      [appointmentId, accountId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The appointment was not found.", 404)
    return row
  }

  private async lockParticipants(
    transaction: TransactionContext,
    engagement: EngagementRow,
  ): Promise<void> {
    const accountIds = [
      ...new Set([engagement.client_account_id, engagement.professional_account_id]),
    ].sort()
    for (const accountId of accountIds) {
      await transaction.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [accountId])
    }
  }

  private async assertNoOverlap(
    transaction: TransactionContext,
    engagement: EngagementRow,
    window: { readonly startsAt: string; readonly endsAt: string },
    excludeAppointmentId: string | null,
  ): Promise<void> {
    const result = await transaction.query<{ overlaps: boolean }>(
      `select services.appointment_overlap_exists(
                $1::uuid, $2::uuid, $3::timestamptz, $4::timestamptz, $5::uuid
              ) as overlaps`,
      [
        engagement.client_account_id,
        engagement.professional_account_id,
        window.startsAt,
        window.endsAt,
        excludeAppointmentId,
      ],
    )
    if (result.rows[0]?.overlaps) {
      throw new ApiError(
        "CONFLICT",
        "The appointment overlaps another active appointment for a participant.",
        409,
      )
    }
  }

  private reminderPayload(
    appointment: AppointmentRow,
    engagement: EngagementRow,
  ): Record<string, unknown> {
    const startsAt = toIso(appointment.starts_at)
    return {
      appointmentId: appointment.id,
      engagementId: appointment.engagement_id,
      clientAccountId: engagement.client_account_id,
      professionalAccountId: engagement.professional_account_id,
      startsAt,
      endsAt: toIso(appointment.ends_at),
      timezone: appointment.timezone,
      reminderAt: appointmentReminderAt(startsAt),
    }
  }

  private async loadAvailabilityWindow(
    transaction: TransactionContext,
    windowId: string,
  ): Promise<AvailabilityRow> {
    const result = await transaction.query<AvailabilityRow>(
      `select ${AVAILABILITY_COLUMNS}
         from services.availability_windows
        where id = $1`,
      [windowId],
    )
    const row = result.rows[0]
    if (!row) throw new ApiError("NOT_FOUND", "The availability window was not found.", 404)
    return row
  }
}
