import { describe, expect, it } from "vitest"

import {
  APPOINTMENT_ACTIVE_STATUSES,
  APPOINTMENT_TRANSITIONS,
  AppointmentValidationError,
  appointmentReminderAt,
  canTransitionAppointment,
  isActiveAppointmentStatus,
  isValidIanaTimeZone,
  normaliseAppointmentNote,
  normaliseAppointmentReason,
  toZonedDateTimeParts,
  validateAppointmentWindow,
  validateAvailabilityWindow,
} from "../server/src/modules/services/domain/appointments"

describe("services appointments domain — G0-06 scheduling rules", () => {
  it("accepts IANA timezones and rejects fixed offsets and invalid identifiers", () => {
    for (const zone of [
      "UTC",
      "Africa/Lagos",
      "America/New_York",
      "Europe/London",
      "Asia/Kolkata",
    ]) {
      expect(isValidIanaTimeZone(zone), zone).toBe(true)
    }
    for (const zone of [
      "+01:00",
      "-05:00",
      "UTC+1",
      "GMT+1",
      "Etc/GMT+5",
      "Lagos",
      "",
      "x".repeat(65),
    ]) {
      expect(isValidIanaTimeZone(zone), zone).toBe(false)
    }
  })

  it("stores UTC instants and handles DST transitions without local-time drift", () => {
    const beforeSpringForward = validateAppointmentWindow({
      startsAt: "2026-03-08T06:30:00.000Z",
      endsAt: "2026-03-08T07:30:00.000Z",
      timezone: "America/New_York",
    })
    expect(beforeSpringForward).toMatchObject({
      startsAt: "2026-03-08T06:30:00.000Z",
      endsAt: "2026-03-08T07:30:00.000Z",
      timezone: "America/New_York",
      reminderAt: "2026-03-07T06:30:00.000Z",
    })
    expect(
      toZonedDateTimeParts(beforeSpringForward.startsAt, beforeSpringForward.timezone),
    ).toEqual({
      year: 2026,
      month: 3,
      day: 8,
      hour: 1,
      minute: 30,
      second: 0,
    })
    expect(toZonedDateTimeParts(beforeSpringForward.endsAt, beforeSpringForward.timezone)).toEqual({
      year: 2026,
      month: 3,
      day: 8,
      hour: 3,
      minute: 30,
      second: 0,
    })

    const londonSummer = validateAppointmentWindow({
      startsAt: "2026-06-21T11:00:00+01:00",
      endsAt: "2026-06-21T12:00:00+01:00",
      timezone: "Europe/London",
    })
    expect(londonSummer.startsAt).toBe("2026-06-21T10:00:00.000Z")
    expect(londonSummer.endsAt).toBe("2026-06-21T11:00:00.000Z")
    expect(toZonedDateTimeParts(londonSummer.startsAt, "Europe/London")).toMatchObject({
      hour: 11,
      minute: 0,
    })
  })

  it("requires end after start and a valid IANA timezone", () => {
    expect(() =>
      validateAppointmentWindow({
        startsAt: "2026-12-20T10:00:00.000Z",
        endsAt: "2026-12-20T10:00:00.000Z",
        timezone: "Africa/Lagos",
      }),
    ).toThrow(AppointmentValidationError)
    expect(() =>
      validateAppointmentWindow({
        startsAt: "2026-12-20T10:00:00.000Z",
        endsAt: "2026-12-20T09:00:00.000Z",
        timezone: "Africa/Lagos",
      }),
    ).toThrow(AppointmentValidationError)
    expect(() =>
      validateAppointmentWindow({
        startsAt: "2026-12-20T10:00:00.000Z",
        endsAt: "2026-12-20T11:00:00.000Z",
        timezone: "+01:00",
      }),
    ).toThrow(AppointmentValidationError)
    expect(() =>
      validateAppointmentWindow({
        startsAt: "not-a-date",
        endsAt: "2026-12-20T11:00:00.000Z",
        timezone: "Africa/Lagos",
      }),
    ).toThrow(AppointmentValidationError)
  })

  it("schedules exactly one reminder 24 hours before start", () => {
    expect(appointmentReminderAt("2026-12-21T10:00:00.000Z")).toBe("2026-12-20T10:00:00.000Z")
  })

  it("normalises notes and requires a 3–1000 character reason", () => {
    expect(normaliseAppointmentNote(undefined)).toBeNull()
    expect(normaliseAppointmentNote("   ")).toBeNull()
    expect(normaliseAppointmentNote("  Bring the ladder  ")).toBe("Bring the ladder")
    expect(() => normaliseAppointmentNote("x".repeat(1001))).toThrow(AppointmentValidationError)
    expect(normaliseAppointmentReason("  Client asked to move  ")).toBe("Client asked to move")
    expect(() => normaliseAppointmentReason("  ")).toThrow(AppointmentValidationError)
    expect(() => normaliseAppointmentReason("no")).toThrow(AppointmentValidationError)
    expect(() => normaliseAppointmentReason("x".repeat(1001))).toThrow(AppointmentValidationError)
    expect(() => normaliseAppointmentReason("bad\u0000reason")).toThrow(AppointmentValidationError)
  })

  it("mirrors the approved appointment transitions without inventing fees or caps", () => {
    expect(APPOINTMENT_TRANSITIONS.SCHEDULED).toEqual(["RESCHEDULED", "CANCELLED", "COMPLETED"])
    expect(APPOINTMENT_TRANSITIONS.RESCHEDULED).toEqual(["RESCHEDULED", "CANCELLED", "COMPLETED"])
    expect(APPOINTMENT_TRANSITIONS.CANCELLED).toEqual([])
    expect(APPOINTMENT_TRANSITIONS.COMPLETED).toEqual([])
    expect(canTransitionAppointment("SCHEDULED", "RESCHEDULED")).toBe(true)
    expect(canTransitionAppointment("RESCHEDULED", "RESCHEDULED")).toBe(true)
    expect(canTransitionAppointment("CANCELLED", "RESCHEDULED")).toBe(false)
    expect(canTransitionAppointment("COMPLETED", "CANCELLED")).toBe(false)
    expect(APPOINTMENT_ACTIVE_STATUSES).toEqual(["SCHEDULED", "RESCHEDULED"])
    expect(isActiveAppointmentStatus("SCHEDULED")).toBe(true)
    expect(isActiveAppointmentStatus("CANCELLED")).toBe(false)
  })

  it("validates advisory IANA-local availability windows", () => {
    expect(
      validateAvailabilityWindow({
        dayOfWeek: 1,
        localStartTime: "09:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
      }),
    ).toEqual({
      dayOfWeek: 1,
      localStartTime: "09:00",
      localEndTime: "17:00",
      timezone: "Africa/Lagos",
    })
    for (const bad of [
      { dayOfWeek: 0, localStartTime: "09:00", localEndTime: "17:00", timezone: "Africa/Lagos" },
      { dayOfWeek: 8, localStartTime: "09:00", localEndTime: "17:00", timezone: "Africa/Lagos" },
      { dayOfWeek: 1, localStartTime: "17:00", localEndTime: "09:00", timezone: "Africa/Lagos" },
      { dayOfWeek: 1, localStartTime: "09:00", localEndTime: "09:00", timezone: "Africa/Lagos" },
      { dayOfWeek: 1, localStartTime: "9:00", localEndTime: "17:00", timezone: "Africa/Lagos" },
      { dayOfWeek: 1, localStartTime: "09:00", localEndTime: "17:00", timezone: "+01:00" },
    ]) {
      expect(() => validateAvailabilityWindow(bad), JSON.stringify(bad)).toThrow(
        AppointmentValidationError,
      )
    }
  })
})
