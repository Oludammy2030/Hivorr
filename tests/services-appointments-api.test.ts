import { describe, expect, it } from "vitest"
import type { FastifyRequest } from "fastify"

import { ServicesAppointmentsController } from "../server/src/api/services-appointments.controller"
import type { ApiConfig } from "../server/src/config"
import type { IdentityService } from "../server/src/modules/identity"
import type { ServicesAppointmentsService } from "../server/src/modules/services"

const CLIENT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const CLIENT_USER_ID = "22222222-2222-4222-8222-222222222222"
const PRO_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
const ENGAGEMENT_ID = "01900000-0000-7000-8000-000000000031"
const APPOINTMENT_ID = "01900000-0000-7000-8000-000000000091"
const WINDOW_ID = "01900000-0000-7000-8000-000000000101"
const AT = "2026-12-21T10:00:00.000Z"
const ENDS = "2026-12-21T11:00:00.000Z"

const appointment = {
  id: APPOINTMENT_ID,
  engagementId: ENGAGEMENT_ID,
  startsAt: AT,
  endsAt: ENDS,
  timezone: "Africa/Lagos",
  status: "SCHEDULED" as const,
  note: "Bring the ladder",
  rescheduleReason: null,
  cancelReason: null,
  createdAt: AT,
  updatedAt: AT,
}

const availabilityWindow = {
  id: WINDOW_ID,
  professionalAccountId: PRO_ACCOUNT_ID,
  dayOfWeek: 1,
  localStartTime: "09:00",
  localEndTime: "17:00",
  timezone: "Africa/Lagos",
  active: true,
  createdAt: AT,
  updatedAt: AT,
}

function request(
  method = "POST",
  url = `/v1/services/engagements/${ENGAGEMENT_ID}/appointments`,
): FastifyRequest {
  return {
    audience: "app",
    headers: { "user-agent": "vitest" },
    cookies: { "__Host-hivorr_app_sid": "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url,
    method,
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

function harness() {
  const calls: { method: string; input: Record<string, unknown> }[] = []
  const session = {
    accountId: CLIENT_ACCOUNT_ID,
    userId: CLIENT_USER_ID,
    kycTier: "tier_1",
    email: "user@example.test",
    account: { displayName: "Test User" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const record = (method: string, result: unknown) => async (input: Record<string, unknown>) => {
    calls.push({ method, input })
    return result
  }
  const appointments = {
    listAppointments: record("listAppointments", [appointment]),
    createAppointment: record("createAppointment", appointment),
    getAppointment: record("getAppointment", appointment),
    rescheduleAppointment: record("rescheduleAppointment", {
      ...appointment,
      status: "RESCHEDULED",
      rescheduleReason: "Client asked to move",
    }),
    cancelAppointment: record("cancelAppointment", {
      ...appointment,
      status: "CANCELLED",
      cancelReason: "Client asked to cancel",
    }),
    listAvailability: record("listAvailability", [availabilityWindow]),
    createAvailabilityWindow: record("createAvailabilityWindow", availabilityWindow),
    updateAvailabilityWindow: record("updateAvailabilityWindow", {
      ...availabilityWindow,
      active: false,
    }),
  } as unknown as ServicesAppointmentsService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new ServicesAppointmentsController(identity, appointments, config),
    calls,
    session,
  }
}

describe("services appointments controller — appointment routes", () => {
  it("lists, creates and reads appointments with session identity", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.listEngagementAppointments(ENGAGEMENT_ID, request("GET")),
    ).resolves.toEqual([appointment])
    await expect(
      controller.createAppointment(
        ENGAGEMENT_ID,
        {
          startsAt: AT,
          endsAt: ENDS,
          timezone: "Africa/Lagos",
          note: "Bring the ladder",
        },
        request(),
      ),
    ).resolves.toEqual(appointment)
    await expect(
      controller.getAppointment(
        APPOINTMENT_ID,
        request("GET", `/v1/services/appointments/${APPOINTMENT_ID}`),
      ),
    ).resolves.toEqual(appointment)

    expect(calls.map((call) => call.method)).toEqual([
      "listAppointments",
      "createAppointment",
      "getAppointment",
    ])
    expect(calls[0]?.input).toMatchObject({
      accountId: CLIENT_ACCOUNT_ID,
      userId: CLIENT_USER_ID,
      engagementId: ENGAGEMENT_ID,
      context: { audience: "app", environment: "staging" },
    })
    expect(calls[1]?.input).toMatchObject({
      startsAt: AT,
      endsAt: ENDS,
      timezone: "Africa/Lagos",
      note: "Bring the ladder",
    })
    expect(calls[2]?.input).toMatchObject({ appointmentId: APPOINTMENT_ID })
  })

  it("rejects unknown or client-authority fields on appointment creation", async () => {
    const { controller } = harness()
    const body = { startsAt: AT, endsAt: ENDS, timezone: "Africa/Lagos" }
    for (const bad of [
      { ...body, engagementId: ENGAGEMENT_ID },
      { ...body, status: "CANCELLED" },
      { ...body, createdByAccountId: CLIENT_ACCOUNT_ID },
      { ...body, timezone: "" },
      { ...body, note: "x".repeat(1001) },
    ]) {
      await expect(
        controller.createAppointment(ENGAGEMENT_ID, bad, request()),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })

  it("reschedules and cancels with required reasons and strict bodies", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.rescheduleAppointment(
        APPOINTMENT_ID,
        {
          startsAt: "2026-12-22T10:00:00.000Z",
          endsAt: "2026-12-22T11:00:00.000Z",
          timezone: "Africa/Lagos",
          reason: "Client asked to move",
        },
        request("POST", `/v1/services/appointments/${APPOINTMENT_ID}/reschedule`),
      ),
    ).resolves.toMatchObject({ status: "RESCHEDULED", rescheduleReason: "Client asked to move" })
    await expect(
      controller.cancelAppointment(
        APPOINTMENT_ID,
        { reason: "Client asked to cancel" },
        request("POST", `/v1/services/appointments/${APPOINTMENT_ID}/cancel`),
      ),
    ).resolves.toMatchObject({ status: "CANCELLED", cancelReason: "Client asked to cancel" })
    expect(calls.map((call) => call.method)).toEqual(["rescheduleAppointment", "cancelAppointment"])
    expect(calls[0]?.input).toMatchObject({
      appointmentId: APPOINTMENT_ID,
      reason: "Client asked to move",
    })
    expect(calls[1]?.input).toMatchObject({
      appointmentId: APPOINTMENT_ID,
      reason: "Client asked to cancel",
    })

    for (const bad of [
      {
        startsAt: AT,
        endsAt: ENDS,
        timezone: "Africa/Lagos",
      },
      {
        startsAt: AT,
        endsAt: ENDS,
        timezone: "Africa/Lagos",
        reason: "no",
      },
      {
        startsAt: AT,
        endsAt: ENDS,
        timezone: "Africa/Lagos",
        reason: "Client asked to move",
        status: "CANCELLED",
      },
    ]) {
      await expect(
        controller.rescheduleAppointment(APPOINTMENT_ID, bad, request()),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    for (const bad of [
      {},
      { reason: "no" },
      { reason: "Client asked to cancel", cancelledBy: CLIENT_ACCOUNT_ID },
    ]) {
      await expect(
        controller.cancelAppointment(APPOINTMENT_ID, bad, request()),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
  })
})

describe("services appointments controller — availability routes", () => {
  it("lists, creates and updates the caller's advisory availability windows", async () => {
    const { controller, calls } = harness()
    await expect(
      controller.listAvailability(request("GET", "/v1/services/availability")),
    ).resolves.toEqual([availabilityWindow])
    await expect(
      controller.createAvailabilityWindow(
        {
          dayOfWeek: 1,
          localStartTime: "09:00",
          localEndTime: "17:00",
          timezone: "Africa/Lagos",
        },
        request("POST", "/v1/services/availability"),
      ),
    ).resolves.toEqual(availabilityWindow)
    await expect(
      controller.updateAvailabilityWindow(
        WINDOW_ID,
        { active: false },
        request("PATCH", `/v1/services/availability/${WINDOW_ID}`),
      ),
    ).resolves.toMatchObject({ active: false })
    expect(calls.map((call) => call.method)).toEqual([
      "listAvailability",
      "createAvailabilityWindow",
      "updateAvailabilityWindow",
    ])
    expect(calls[1]?.input).toMatchObject({
      dayOfWeek: 1,
      localStartTime: "09:00",
      localEndTime: "17:00",
      timezone: "Africa/Lagos",
    })
    expect(calls[2]?.input).toMatchObject({ windowId: WINDOW_ID, active: false })

    for (const bad of [
      {
        dayOfWeek: 0,
        localStartTime: "09:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
      },
      {
        dayOfWeek: 1,
        localStartTime: "09:00",
        localEndTime: "17:00",
        timezone: "Africa/Lagos",
        professionalAccountId: PRO_ACCOUNT_ID,
      },
    ]) {
      await expect(controller.createAvailabilityWindow(bad, request())).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        statusCode: 400,
      })
    }
    for (const bad of [
      { professionalAccountId: PRO_ACCOUNT_ID },
      { dayOfWeek: 8 },
      { localStartTime: "25:00" },
      { active: "yes" },
    ]) {
      await expect(
        controller.updateAvailabilityWindow(WINDOW_ID, bad, request("PATCH")),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })
})
