import type { CapabilityId } from "@hivorr/shared"
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { rateLimited, requireCapability } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  investigationListQuerySchema,
  registerInvestigationRequest,
  registerSecurityEvidenceRequest,
  securityDefenseActionListQuerySchema,
  securityEventListQuerySchema,
  securityEvidenceListQuerySchema,
  securityEvidenceUploadRequest,
  submitInvestigationReportRequest,
  submitOyeReviewRequest,
  supersedeSecurityEvidenceRequest,
} from "../contracts/schemas"
import { DatabaseService } from "../db/database.service"
import { computeCapabilities } from "../domain/capabilities"
import { loadAdminAuthority, withPlatformAuthority } from "../modules/admin"
import {
  IdentityService,
  accessToken,
  loadAccessContext,
  requestContext,
} from "../modules/identity"
import { SecurityService } from "../modules/security"
import type {
  InvestigationRunStatus,
  SecurityEventCategory,
  SecurityEventSource,
  SecurityEvidenceStatus,
  SecuritySeverity,
} from "../modules/security"

const LIMITS = {
  read: { windowMs: 60_000, max: 60 },
  write: { windowMs: 15 * 60_000, max: 30 },
} as const

/**
 * Internal Control Portal HSI telemetry/evidence surface (Phase 2).
 *
 * Capability-gated, rate-limited and audited; control audience only. There is
 * no public ingestion endpoint, no Attack Watch UI and no evidence download
 * endpoint in Phase 2. Metadata reads are audited automatically and no endpoint
 * lets a caller author an access outcome.
 */
@Controller("control/security")
@Audience("control")
export class SecurityController {
  private readonly limiter = new FixedWindowRateLimiter()

  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(SecurityService) private readonly security: SecurityService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  private async authorize(
    request: FastifyRequest,
    capability: CapabilityId,
    companion?: CapabilityId,
  ) {
    const context = requestContext(this.config, request)
    const session = await this.identity.getSession(accessToken(request, context), context)
    const identity = { accountId: session.accountId, userId: session.userId }
    await this.database.withTransaction({ identity }, async (transaction) => {
      const access = await loadAccessContext(transaction.client, {
        ...identity,
        audience: context.audience,
        environment: context.environment,
      })
      const authority = await loadAdminAuthority(transaction.client, session.userId)
      const capabilities = computeCapabilities(withPlatformAuthority(access, authority))
      requireCapability(capabilities, capability)
      if (companion) requireCapability(capabilities, companion)
    })
    return { context, identity }
  }

  private limit(userId: string, action: keyof typeof LIMITS): void {
    const result = this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) throw rateLimited(result.retryAfterSeconds)
  }

  @Get("events")
  async listEvents(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    const query = parseQuery(securityEventListQuerySchema, request.query)
    return this.security.listEvents(
      identity,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
        cursor: query.cursor,
        source: query.source as SecurityEventSource | undefined,
        category: query.category as SecurityEventCategory | undefined,
        severity: query.severity as SecuritySeverity | undefined,
        correlationId: query.correlationId,
      },
      context,
    )
  }

  @Get("evidence")
  async listEvidence(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    const query = parseQuery(securityEvidenceListQuerySchema, request.query)
    return this.security.listEvidence(
      identity,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
        cursor: query.cursor,
        status: query.status as SecurityEvidenceStatus | undefined,
      },
      context,
    )
  }

  @Get("defense/rules")
  async listDefenseRules(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    return this.security.listDefenseRules(identity, context)
  }

  @Get("defense/actions")
  async listDefenseActions(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    const query = parseQuery(securityDefenseActionListQuerySchema, request.query)
    return this.security.listDefenseActions(
      identity,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
        cursor: query.cursor,
        ruleKey: query.ruleKey,
      },
      context,
    )
  }

  @Get("investigations")
  async listInvestigations(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    const query = parseQuery(investigationListQuerySchema, request.query)
    return this.security.listInvestigations(
      identity,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
        cursor: query.cursor,
        status: query.status as InvestigationRunStatus | undefined,
      },
      context,
    )
  }

  @Post("investigations")
  @HttpCode(201)
  async registerInvestigation(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.investigate")
    this.limit(identity.userId, "write")
    const input = parseBody(registerInvestigationRequest, body)
    return this.security.registerInvestigation(identity, input, context)
  }

  @Get("investigations/:id")
  async getInvestigation(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    return this.security.getInvestigation(identity, id, context)
  }

  @Get("investigations/:id/reports")
  async listInvestigationReports(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    return this.security.listInvestigationReports(identity, id, context)
  }

  @Post("investigations/:id/reports")
  @HttpCode(201)
  async submitInvestigationReport(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const { context, identity } = await this.authorize(request, "admin.security.investigate")
    this.limit(identity.userId, "write")
    const input = parseBody(submitInvestigationReportRequest, body)
    return this.security.submitInvestigationReport(identity, id, { report: input.report }, context)
  }

  @Get("investigations/:id/reviews")
  async listInvestigationReviews(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    return this.security.listInvestigationReviews(identity, id, context)
  }

  @Post("investigations/:id/reviews")
  @HttpCode(201)
  async submitOyeReview(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const { context, identity } = await this.authorize(
      request,
      "admin.security.review",
      "admin.security.read",
    )
    this.limit(identity.userId, "write")
    const input = parseBody(submitOyeReviewRequest, body)
    return this.security.submitOyeReview(
      identity,
      id,
      { reportId: input.reportId, review: input.review },
      context,
    )
  }

  @Get("evidence/:id")
  async getEvidence(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    this.limit(identity.userId, "read")
    return this.security.getEvidence(identity, id, context)
  }

  @Post("evidence")
  @HttpCode(201)
  async registerEvidence(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.manage")
    this.limit(identity.userId, "write")
    const input = parseBody(registerSecurityEvidenceRequest, body)
    return this.security.registerEvidence(
      identity,
      {
        storageKey: input.storageKey,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        sha256: input.sha256,
        classification: input.classification,
        retentionClass: input.retentionClass,
        legalHold: input.legalHold,
        sourceEventId: input.sourceEventId,
        sourceCaseId: input.sourceCaseId,
        reason: input.reason,
      },
      context,
    )
  }

  @Post("evidence/upload")
  @HttpCode(201)
  async beginEvidenceUpload(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.manage")
    this.limit(identity.userId, "write")
    const input = parseBody(securityEvidenceUploadRequest, body)
    return this.security.beginEvidenceUpload(
      identity,
      {
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        sha256: input.sha256,
        classification: input.classification,
        retentionClass: input.retentionClass,
        legalHold: input.legalHold,
        sourceEventId: input.sourceEventId,
        sourceCaseId: input.sourceCaseId,
        reason: input.reason,
      },
      context,
    )
  }

  @Post("evidence/:id/supersede")
  @HttpCode(200)
  async supersedeEvidence(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const { context, identity } = await this.authorize(request, "admin.security.manage")
    this.limit(identity.userId, "write")
    const input = parseBody(supersedeSecurityEvidenceRequest, body)
    return this.security.supersedeEvidence(identity, {
      evidenceId: id,
      replacementId: input.replacementId,
      reason: input.reason,
      context,
    })
  }
}
