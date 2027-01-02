import type { CapabilityId } from "@hivorr/shared"
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { ApiError, rateLimited, requireCapability } from "../common/errors"
import { FixedWindowRateLimiter } from "../common/rate-limiter"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  createSecurityIncidentRequest,
  investigationListQuerySchema,
  registerInvestigationRequest,
  registerSecurityEvidenceRequest,
  securityDefenseActionListQuerySchema,
  securityEventListQuerySchema,
  securityEvidenceListQuerySchema,
  securityEvidenceUploadRequest,
  securityIncidentListQuerySchema,
  securityIncidentTransitionListQuerySchema,
  submitInvestigationReportRequest,
  submitOyeReviewRequest,
  supersedeSecurityEvidenceRequest,
  transitionSecurityIncidentRequest,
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
  SecurityIncidentClassification,
  SecurityIncidentSeverity,
  SecurityIncidentState,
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
  private readonly limiter = new FixedWindowRateLimiter("rate:security")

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

  private async authorizeAny(
    request: FastifyRequest,
    capabilities: readonly CapabilityId[],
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
      const computed = computeCapabilities(withPlatformAuthority(access, authority))
      if (!capabilities.some((capability) => computed.has(capability))) {
        throw new ApiError("FORBIDDEN", "You do not have permission to perform this action.", 403)
      }
      if (companion) requireCapability(computed, companion)
    })
    return { context, identity }
  }

  private async limit(userId: string, action: keyof typeof LIMITS): Promise<void> {
    const result = await this.limiter.check(`${userId}:${action}`, LIMITS[action])
    if (!result.allowed) throw rateLimited(result.retryAfterSeconds)
  }

  @Get("events")
  async listEvents(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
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
    await this.limit(identity.userId, "read")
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
    await this.limit(identity.userId, "read")
    return this.security.listDefenseRules(identity, context)
  }

  @Get("defense/actions")
  async listDefenseActions(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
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
    await this.limit(identity.userId, "read")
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
    await this.limit(identity.userId, "write")
    const input = parseBody(registerInvestigationRequest, body)
    return this.security.registerInvestigation(identity, input, context)
  }

  @Get("investigations/:id")
  async getInvestigation(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
    return this.security.getInvestigation(identity, id, context)
  }

  @Get("investigations/:id/reports")
  async listInvestigationReports(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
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
    await this.limit(identity.userId, "write")
    const input = parseBody(submitInvestigationReportRequest, body)
    return this.security.submitInvestigationReport(identity, id, { report: input.report }, context)
  }

  @Get("investigations/:id/reviews")
  async listInvestigationReviews(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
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
    await this.limit(identity.userId, "write")
    const input = parseBody(submitOyeReviewRequest, body)
    return this.security.submitOyeReview(
      identity,
      id,
      { reportId: input.reportId, review: input.review },
      context,
    )
  }

  @Get("incidents")
  async listSecurityIncidents(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
    const query = parseQuery(securityIncidentListQuerySchema, request.query)
    return this.security.listSecurityIncidents(
      identity,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
        cursor: query.cursor,
        state: query.state as SecurityIncidentState | undefined,
      },
      context,
    )
  }

  @Post("incidents")
  @HttpCode(201)
  async createSecurityIncident(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(
      request,
      "admin.security.workflow",
      "admin.security.read",
    )
    await this.limit(identity.userId, "write")
    const input = parseBody(createSecurityIncidentRequest, body)
    return this.security.createSecurityIncident(
      identity,
      {
        eventIds: input.eventIds,
        evidenceIds: input.evidenceIds,
        caseId: input.caseId,
        runId: input.runId,
        classification: input.classification as SecurityIncidentClassification,
        severity: input.severity as SecurityIncidentSeverity,
        reason: input.reason,
      },
      context,
    )
  }

  @Get("incidents/:id")
  async getSecurityIncident(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
    return this.security.getSecurityIncident(identity, id, context)
  }

  @Get("incidents/:id/transitions")
  async listSecurityIncidentTransitions(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
    const query = parseQuery(securityIncidentTransitionListQuerySchema, request.query)
    return this.security.listSecurityIncidentTransitions(
      identity,
      id,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
        cursor: query.cursor,
      },
      context,
    )
  }

  @Post("incidents/:id/transitions")
  @HttpCode(200)
  async transitionSecurityIncident(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const { context, identity } = await this.authorizeAny(
      request,
      ["admin.security.workflow", "admin.security.investigate", "admin.security.review"],
      "admin.security.read",
    )
    await this.limit(identity.userId, "write")
    const input = parseBody(transitionSecurityIncidentRequest, body)
    return this.security.transitionSecurityIncident(
      identity,
      id,
      {
        targetState: input.targetState as SecurityIncidentState,
        reason: input.reason,
        runId: input.runId,
        reportId: input.reportId,
        reviewId: input.reviewId,
        evidenceIds: input.evidenceIds,
        verificationReference: input.verificationReference,
        validatedClassification: input.validatedClassification as
          | SecurityIncidentClassification
          | null
          | undefined,
        validatedSeverity: input.validatedSeverity as SecurityIncidentSeverity | null | undefined,
      },
      context,
    )
  }

  @Post("incidents/:id/remediation-issues")
  @HttpCode(201)
  async requestRemediationIssue(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(
      request,
      "admin.security.remediation",
      "admin.security.read",
    )
    await this.limit(identity.userId, "write")
    return this.security.requestRemediationIssue(identity, id, context)
  }

  @Get("incidents/:id/remediation-issues")
  async listRemediationIssues(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
    return this.security.listRemediationIssues(identity, id, context)
  }

  @Get("remediation-issues/:issueId")
  async getRemediationIssue(@Param("issueId") issueId: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
    return this.security.getRemediationIssue(identity, issueId, context)
  }

  @Post("remediation-issues/:issueId/retry")
  @HttpCode(200)
  async retryRemediationIssue(@Param("issueId") issueId: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(
      request,
      "admin.security.remediation",
      "admin.security.read",
    )
    await this.limit(identity.userId, "write")
    return this.security.retryRemediationIssue(identity, issueId, context)
  }

  @Get("evidence/:id")
  async getEvidence(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    await this.limit(identity.userId, "read")
    return this.security.getEvidence(identity, id, context)
  }

  @Post("evidence")
  @HttpCode(201)
  async registerEvidence(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.manage")
    await this.limit(identity.userId, "write")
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
    await this.limit(identity.userId, "write")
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
    await this.limit(identity.userId, "write")
    const input = parseBody(supersedeSecurityEvidenceRequest, body)
    return this.security.supersedeEvidence(identity, {
      evidenceId: id,
      replacementId: input.replacementId,
      reason: input.reason,
      context,
    })
  }
}
