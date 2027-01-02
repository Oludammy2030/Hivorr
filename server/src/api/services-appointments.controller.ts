import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  cancelAppointmentRequest,
  createAppointmentRequest,
  createAvailabilityWindowRequest,
  rescheduleAppointmentRequest,
  updateAvailabilityWindowRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { ServicesAppointmentsService } from "../modules/services"

/**
 * Scheduling and appointment API (EP-03-023, G0-06 decided 2026-12-20).
 *
 * Appointments are participant-only within an engagement; non-participants
 * receive not-found semantics. Both participants may create, reschedule and
 * cancel while the appointment is SCHEDULED or RESCHEDULED, with a reason
 * required for reschedule/cancellation. Availability windows are advisory
 * caller-owned IANA-local records. Reminder events use the transactional
 * outbox; there is no map, geo, routing or dispatch behaviour.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller()
export class ServicesAppointmentsController {
  private readonly limiter = new FixedWindowRateLimiter("rate:services.appointments")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ServicesAppointmentsService)
    private readonly appointments: ServicesAppointmentsService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("services/engagements/:id/appointments")
  @Audience("app")
  async listEngagementAppointments(
    @Param("id") engagementId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.appointments.listAppointments({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
    })
  }

  @Post("services/engagements/:id/appointments")
  @HttpCode(201)
  @Audience("app")
  async createAppointment(
    @Param("id") engagementId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createAppointmentRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.appointments.createAppointment({
      accountId: session.accountId,
      userId: session.userId,
      context,
      engagementId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      timezone: input.timezone,
      note: input.note,
    })
  }

  @Get("services/appointments/:appointmentId")
  @Audience("app")
  async getAppointment(
    @Param("appointmentId") appointmentId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.appointments.getAppointment({
      accountId: session.accountId,
      userId: session.userId,
      context,
      appointmentId,
    })
  }

  @Post("services/appointments/:appointmentId/reschedule")
  @HttpCode(200)
  @Audience("app")
  async rescheduleAppointment(
    @Param("appointmentId") appointmentId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(rescheduleAppointmentRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.appointments.rescheduleAppointment({
      accountId: session.accountId,
      userId: session.userId,
      context,
      appointmentId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      timezone: input.timezone,
      reason: input.reason,
    })
  }

  @Post("services/appointments/:appointmentId/cancel")
  @HttpCode(200)
  @Audience("app")
  async cancelAppointment(
    @Param("appointmentId") appointmentId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(cancelAppointmentRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.appointments.cancelAppointment({
      accountId: session.accountId,
      userId: session.userId,
      context,
      appointmentId,
      reason: input.reason,
    })
  }

  @Get("services/availability")
  @Audience("app")
  async listAvailability(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.appointments.listAvailability({
      accountId: session.accountId,
      userId: session.userId,
      context,
    })
  }

  @Post("services/availability")
  @HttpCode(201)
  @Audience("app")
  async createAvailabilityWindow(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(createAvailabilityWindowRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.appointments.createAvailabilityWindow({
      accountId: session.accountId,
      userId: session.userId,
      context,
      dayOfWeek: input.dayOfWeek,
      localStartTime: input.localStartTime,
      localEndTime: input.localEndTime,
      timezone: input.timezone,
    })
  }

  @Patch("services/availability/:windowId")
  @HttpCode(200)
  @Audience("app")
  async updateAvailabilityWindow(
    @Param("windowId") windowId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(updateAvailabilityWindowRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.appointments.updateAvailabilityWindow({
      accountId: session.accountId,
      userId: session.userId,
      context,
      windowId,
      dayOfWeek: input.dayOfWeek,
      localStartTime: input.localStartTime,
      localEndTime: input.localEndTime,
      timezone: input.timezone,
      active: input.active,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many appointment requests. Try again later.", 429, {
        "retry-after": String(result.retryAfterSeconds),
      })
    }
  }

  private async loadSession(request: FastifyRequest) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    return { session, context }
  }
}
