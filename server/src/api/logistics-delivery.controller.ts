import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from "@nestjs/common"
import type { FastifyReply, FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { requestFingerprint, requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  completeDeliveryRequest,
  completeDeliveryStopRequest,
  progressDeliveryRequest,
  proofOfDeliveryUploadRequest,
  trackingEventListQuerySchema,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import {
  LogisticsDeliveryEvidenceService,
  LogisticsDeliveryService,
  PodConfirmationConfigurationError,
  podConfirmationCodeFingerprint,
} from "../modules/logistics"

/**
 * Participant delivery, proofs and tracking-history API (EP-04-021).
 *
 * Buyer/requester and assigned rider are the only participants; non-participants
 * receive not-found. Only the assigned rider may progress, complete stops,
 * complete the delivery or upload proof-of-delivery evidence. Proof evidence is
 * private metadata only: uploads use a pre-signed private-documents PUT, reads
 * issue short-lived signed GETs only when scanned CLEAN and every grant is
 * audited. No exact address/contact or file bytes are accepted or returned.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

@Controller("logistics/deliveries")
@Audience("app")
export class LogisticsDeliveryController {
  private readonly limiter = new FixedWindowRateLimiter("rate:logistics.delivery")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LogisticsDeliveryService) private readonly deliveries: LogisticsDeliveryService,
    @Inject(LogisticsDeliveryEvidenceService)
    private readonly evidence: LogisticsDeliveryEvidenceService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("assignment/:assignmentId")
  async getByAssignment(
    @Param("assignmentId") assignmentId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.deliveries.getByAssignment({
      accountId: session.accountId,
      userId: session.userId,
      context,
      assignmentId,
    })
  }

  @Get(":id/confirmation-code")
  async getConfirmationCode(
    @Param("id") deliveryId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    reply.header("cache-control", "no-store")
    return this.deliveries.getRecipientConfirmationCode({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
    })
  }

  @Get(":id")
  async getById(@Param("id") deliveryId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.deliveries.getById({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
    })
  }

  @Post(":id/progress")
  @HttpCode(200)
  async progress(
    @Param("id") deliveryId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(progressDeliveryRequest, body)
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint(request.method, request.url, input)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.deliveries.progress({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
      action: input.action,
      stopId: input.stopId,
      idempotencyKey,
      requestHash,
    })
  }

  @Post(":id/stops/complete")
  @HttpCode(200)
  async completeStop(
    @Param("id") deliveryId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(completeDeliveryStopRequest, body)
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint(request.method, request.url, input)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.deliveries.completeStop({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
      stopId: input.stopId,
      idempotencyKey,
      requestHash,
    })
  }

  @Post(":id/complete")
  @HttpCode(200)
  async complete(
    @Param("id") deliveryId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(completeDeliveryRequest, body ?? {})
    const idempotencyKey = requireIdempotencyKey(request)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    let codeFingerprint: string
    try {
      codeFingerprint = podConfirmationCodeFingerprint(
        this.config.podConfirmation.key,
        deliveryId,
        input.confirmationCode,
      )
    } catch (error) {
      if (error instanceof PodConfirmationConfigurationError) {
        throw new ApiError("SERVICE_UNAVAILABLE", "Delivery confirmation is not configured.", 503)
      }
      throw error
    }
    const requestHash = requestFingerprint(request.method, request.url, {
      note: input.note,
      evidenceIds: input.evidenceIds,
      confirmationCodeFingerprint: codeFingerprint,
    })
    return this.deliveries.complete({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
      note: input.note,
      evidenceIds: input.evidenceIds,
      confirmationCode: input.confirmationCode,
      idempotencyKey,
      requestHash,
    })
  }

  @Get(":id/events")
  async listEvents(@Param("id") deliveryId: string, @Req() request: FastifyRequest) {
    const query = parseQuery(trackingEventListQuerySchema, request.query)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.deliveries.listEvents({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Post(":id/proof-of-delivery")
  @HttpCode(201)
  async uploadProof(
    @Param("id") deliveryId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(proofOfDeliveryUploadRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.evidence.beginUpload({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
    })
  }

  @Get(":id/proof-of-delivery")
  async proofView(@Param("id") deliveryId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.evidence.getProofView({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
    })
  }

  @Get(":id/proof-of-delivery/:evidenceId/read")
  async readProof(
    @Param("id") deliveryId: string,
    @Param("evidenceId") evidenceId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.evidence.signedRead({
      accountId: session.accountId,
      userId: session.userId,
      context,
      deliveryId,
      evidenceId,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many delivery requests. Try again later.", 429, {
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
