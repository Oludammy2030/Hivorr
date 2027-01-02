import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError } from "../common/errors"
import { requestFingerprint, requireIdempotencyKey } from "../common/idempotency"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  createMessageAttachmentRequest,
  createMessageThreadRequest,
  markThreadReadRequest,
  sendMessageRequest,
} from "../contracts/schemas"
import { IdentityService, accessToken, requestContext } from "../modules/identity"
import { MessagingService } from "../modules/messaging"

/**
 * Context-scoped messaging API (EP-03-040, G0-05/G0-08 recorded 2026-12-20;
 * EP-04-042 commerce contexts).
 *
 * Threads are scoped to a job, engagement, milestone, services dispute, order,
 * errand or delivery and only derived participants may read or send;
 * non-participants receive not-found. Attachments are private-documents
 * references with pre-signed uploads, asynchronous scanning, short-lived
 * signed reads and audit. Encryption scope is transport (TLS) plus encrypted
 * storage at rest with server-side scanning access; no end-to-end encryption
 * is claimed.
 */
const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
  send: { windowMs: 60_000, max: 20 },
} as const

@Controller("messaging")
@Audience("app")
export class MessagingController {
  private readonly limiter = new FixedWindowRateLimiter("rate:messaging")

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(MessagingService) private readonly messaging: MessagingService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Get("threads")
  async listThreads(@Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.messaging.listThreads({
      accountId: session.accountId,
      userId: session.userId,
      context,
    })
  }

  @Post("threads")
  @HttpCode(201)
  async createThread(@Body() body: unknown, @Req() request: FastifyRequest) {
    const input = parseBody(createMessageThreadRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.messaging.createThread({
      accountId: session.accountId,
      userId: session.userId,
      context,
      contextType: input.contextType,
      contextId: input.contextId,
    })
  }

  @Get("threads/:threadId")
  async getThread(@Param("threadId") threadId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.messaging.getThread({
      accountId: session.accountId,
      userId: session.userId,
      context,
      threadId,
    })
  }

  @Get("threads/:threadId/messages")
  async listMessages(@Param("threadId") threadId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.messaging.listMessages({
      accountId: session.accountId,
      userId: session.userId,
      context,
      threadId,
    })
  }

  @Post("threads/:threadId/messages")
  @HttpCode(201)
  async sendMessage(
    @Param("threadId") threadId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(sendMessageRequest, body)
    const idempotencyKey = requireIdempotencyKey(request)
    const requestHash = requestFingerprint(
      "POST",
      `/v1/messaging/threads/${threadId}/messages`,
      body,
    )
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "send")
    return this.messaging.sendMessage({
      accountId: session.accountId,
      userId: session.userId,
      context,
      threadId,
      body: input.body,
      idempotencyKey,
      requestHash,
    })
  }

  @Get("threads/:threadId/read")
  async getReadState(@Param("threadId") threadId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.messaging.getReadState({
      accountId: session.accountId,
      userId: session.userId,
      context,
      threadId,
    })
  }

  @Post("threads/:threadId/read")
  @HttpCode(200)
  async markThreadRead(
    @Param("threadId") threadId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(markThreadReadRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.messaging.markThreadRead({
      accountId: session.accountId,
      userId: session.userId,
      context,
      threadId,
      lastReadMessageId: input.lastReadMessageId,
    })
  }

  @Post("messages/:messageId/attachments")
  @HttpCode(201)
  async beginAttachmentUpload(
    @Param("messageId") messageId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseBody(createMessageAttachmentRequest, body)
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "write")
    return this.messaging.beginAttachmentUpload({
      accountId: session.accountId,
      userId: session.userId,
      context,
      messageId,
      fileName: input.fileName,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
    })
  }

  @Get("messages/:messageId/attachments")
  async listAttachments(@Param("messageId") messageId: string, @Req() request: FastifyRequest) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.messaging.listAttachments({
      accountId: session.accountId,
      userId: session.userId,
      context,
      messageId,
    })
  }

  @Get("messages/:messageId/attachments/:attachmentId/read")
  async signedAttachmentRead(
    @Param("messageId") messageId: string,
    @Param("attachmentId") attachmentId: string,
    @Req() request: FastifyRequest,
  ) {
    const { session, context } = await this.loadSession(request)
    await this.limit(session.userId, "read")
    return this.messaging.signedAttachmentRead({
      accountId: session.accountId,
      userId: session.userId,
      context,
      messageId,
      attachmentId,
    })
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) {
      throw new ApiError("RATE_LIMITED", "Too many messaging requests. Try again later.", 429, {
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
