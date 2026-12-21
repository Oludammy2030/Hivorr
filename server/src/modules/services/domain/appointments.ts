import type { AppointmentStatus } from "@hivorr/shared"

import {
  APPOINTMENT_NOTE_MAX_LENGTH,
  APPOINTMENT_REASON_MAX_LENGTH,
  APPOINTMENT_REASON_MIN_LENGTH,
  APPOINTMENT_REMINDER_LEAD_HOURS,
  AVAILABILITY_DAY_MAX,
  AVAILABILITY_DAY_MIN,
  LOCAL_TIME_PATTERN,
} from "@hivorr/shared"

/**
 * Appointment and advisory availability rules recorded at G0-06 (2026-12-20):
 * - timestamps are stored in UTC and carry a required IANA timezone;
 * - both engagement participants may create/reschedule/cancel while an
 *   appointment is SCHEDULED or RESCHEDULED; reschedule/cancel require a
 *   reason; no cancellation fee, reschedule cap or no-show penalty is invented;
 * - no overlapping active appointments for the same participant;
 * - availability windows are advisory IANA-local day/time records;
 * - one `appointment.reminder` outbox event is scheduled 24 hours before start;
 * - no map, geo-radius, routing or dispatch behaviour exists.
 */
export const APPOINTMENT_TRANSITIONS: Readonly<
  Record<AppointmentStatus, readonly AppointmentStatus[]>
> = {
  SCHEDULED: ["RESCHEDULED", "CANCELLED", "COMPLETED"],
  RESCHEDULED: ["RESCHEDULED", "CANCELLED", "COMPLETED"],
  CANCELLED: [],
  COMPLETED: [],
}

export const APPOINTMENT_ACTIVE_STATUSES: readonly AppointmentStatus[] = [
  "SCHEDULED",
  "RESCHEDULED",
]

export function canTransitionAppointment(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return from === to || APPOINTMENT_TRANSITIONS[from].includes(to)
}

export function isActiveAppointmentStatus(status: AppointmentStatus): boolean {
  return APPOINTMENT_ACTIVE_STATUSES.includes(status)
}

export class AppointmentValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "AppointmentValidationError"
  }
}

const IANA_ZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+$/
const MINUTE_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

/**
 * Validates an IANA timezone identifier without accepting fixed-offset
 * strings. Node's Intl accepts `+01:00` and `UTC+1` as timezones, so the
 * shape check runs first; `Etc/GMT±N` fixed-offset zones are refused too.
 */
export function isValidIanaTimeZone(value: string): boolean {
  const timezone = value.trim()
  if (timezone.length === 0 || timezone.length > 64) return false
  if (timezone !== "UTC" && !IANA_ZONE_PATTERN.test(timezone)) return false
  if (timezone.startsWith("Etc/GMT")) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(0)
    return true
  } catch {
    return false
  }
}

export interface ZonedDateTimeParts {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
}

/**
 * Converts a UTC instant to IANA-local calendar parts through Intl. This is
 * the only local-time conversion used for appointments; all arithmetic runs on
 * absolute instants, so DST transitions never shift a stored timestamp.
 */
export function toZonedDateTimeParts(instant: string, timeZone: string): ZonedDateTimeParts | null {
  const date = new Date(instant)
  if (Number.isNaN(date.getTime())) return null
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
    const parts = new Map(
      formatter
        .formatToParts(date)
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, Number(part.value)]),
    )
    const values = [
      parts.get("year"),
      parts.get("month"),
      parts.get("day"),
      parts.get("hour"),
      parts.get("minute"),
      parts.get("second"),
    ]
    if (values.some((part) => part === undefined || !Number.isFinite(part))) return null
    return {
      year: values[0]!,
      month: values[1]!,
      day: values[2]!,
      hour: values[3]!,
      minute: values[4]!,
      second: values[5]!,
    }
  } catch {
    return null
  }
}

export interface AppointmentWindowInput {
  readonly startsAt: string
  readonly endsAt: string
  readonly timezone: string
}

export interface NormalisedAppointmentWindow {
  readonly startsAt: string
  readonly endsAt: string
  readonly timezone: string
  readonly reminderAt: string
}

/** Validates absolute ordering, IANA timezone and DST-safe instant conversion. */
export function validateAppointmentWindow(
  input: AppointmentWindowInput,
): NormalisedAppointmentWindow {
  const startMs = Date.parse(input.startsAt)
  const endMs = Date.parse(input.endsAt)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    throw new AppointmentValidationError("Appointment start and end must be valid timestamps.")
  }
  if (endMs <= startMs) {
    throw new AppointmentValidationError("An appointment must end after it starts.")
  }
  const timezone = input.timezone.trim()
  if (!isValidIanaTimeZone(timezone)) {
    throw new AppointmentValidationError("The appointment timezone must be a valid IANA timezone.")
  }
  const startsAt = new Date(startMs).toISOString()
  const endsAt = new Date(endMs).toISOString()
  if (
    toZonedDateTimeParts(startsAt, timezone) === null ||
    toZonedDateTimeParts(endsAt, timezone) === null
  ) {
    throw new AppointmentValidationError("The appointment timezone could not be applied.")
  }
  return {
    startsAt,
    endsAt,
    timezone,
    reminderAt: appointmentReminderAt(startsAt),
  }
}

/** One reminder is scheduled 24 hours before the appointment start. */
export function appointmentReminderAt(startsAt: string): string {
  const startMs = Date.parse(startsAt)
  if (!Number.isFinite(startMs)) {
    throw new AppointmentValidationError("The appointment start is not a valid timestamp.")
  }
  return new Date(startMs - APPOINTMENT_REMINDER_LEAD_HOURS * 60 * 60 * 1000).toISOString()
}

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
      return true
    }
  }
  return false
}

export function normaliseAppointmentNote(note: string | null | undefined): string | null {
  if (note === undefined || note === null) return null
  const trimmed = note.trim()
  if (trimmed.length === 0) return null
  if (trimmed.length > APPOINTMENT_NOTE_MAX_LENGTH) {
    throw new AppointmentValidationError("The appointment note is too long.")
  }
  if (hasControlCharacters(trimmed)) {
    throw new AppointmentValidationError("The appointment note contains unsupported characters.")
  }
  return trimmed
}

export function normaliseAppointmentReason(reason: string): string {
  const trimmed = reason.trim()
  if (trimmed.length < APPOINTMENT_REASON_MIN_LENGTH) {
    throw new AppointmentValidationError("A reschedule or cancellation reason is required.")
  }
  if (trimmed.length > APPOINTMENT_REASON_MAX_LENGTH) {
    throw new AppointmentValidationError("The appointment reason is too long.")
  }
  if (hasControlCharacters(trimmed)) {
    throw new AppointmentValidationError("The appointment reason contains unsupported characters.")
  }
  return trimmed
}

export interface AvailabilityWindowInput {
  readonly dayOfWeek: number
  readonly localStartTime: string
  readonly localEndTime: string
  readonly timezone: string
}

export interface NormalisedAvailabilityWindow {
  readonly dayOfWeek: number
  readonly localStartTime: string
  readonly localEndTime: string
  readonly timezone: string
}

function minutesOfLocalTime(value: string): number | null {
  const match = MINUTE_PATTERN.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function validateAvailabilityWindow(
  input: AvailabilityWindowInput,
): NormalisedAvailabilityWindow {
  if (
    !Number.isInteger(input.dayOfWeek) ||
    input.dayOfWeek < AVAILABILITY_DAY_MIN ||
    input.dayOfWeek > AVAILABILITY_DAY_MAX
  ) {
    throw new AppointmentValidationError(
      "Availability dayOfWeek must be an ISO weekday from 1 (Monday) to 7 (Sunday).",
    )
  }
  const localStartTime = input.localStartTime.trim()
  const localEndTime = input.localEndTime.trim()
  const startMinutes = minutesOfLocalTime(localStartTime)
  const endMinutes = minutesOfLocalTime(localEndTime)
  if (startMinutes === null || endMinutes === null) {
    throw new AppointmentValidationError("Availability times must use HH:mm in 24-hour form.")
  }
  if (endMinutes <= startMinutes) {
    throw new AppointmentValidationError("An availability window must end after it starts.")
  }
  const timezone = input.timezone.trim()
  if (!isValidIanaTimeZone(timezone)) {
    throw new AppointmentValidationError("The availability timezone must be a valid IANA timezone.")
  }
  if (!LOCAL_TIME_PATTERN.test(localStartTime) || !LOCAL_TIME_PATTERN.test(localEndTime)) {
    throw new AppointmentValidationError("Availability times must use HH:mm in 24-hour form.")
  }
  return {
    dayOfWeek: input.dayOfWeek,
    localStartTime,
    localEndTime,
    timezone,
  }
}
