import type { CapabilityId } from "@hivorr/shared"
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common"
import type { FastifyRequest } from "fastify"

import { Audience } from "../common/audience"
import { requireCapability } from "../common/errors"
import { parseBody, parseQuery } from "../common/validation"
import { API_CONFIG, type ApiConfig } from "../config"
import {
  recordSecurityEvidenceAccessRequest,
  registerSecurityEvidenceRequest,
  securityEventListQuerySchema,
  securityEvidenceListQuerySchema,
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
  SecurityAccessResult,
  SecurityAccessType,
  SecurityEventCategory,
  SecurityEventSource,
  SecurityEvidenceStatus,
  SecuritySeverity,
} from "../modules/security"

/**
 * Internal Control Portal HSI telemetry/evidence read surface (Phase 2).
 *
 * Capability-gated and audited, control audience only. There is no public
 * ingestion endpoint, no Attack Watch UI and no evidence download endpoint in
 * Phase 2; the read model exists for the later Control Room implementation.
 */
@Controller("control/security")
@Audience("control")
export class SecurityController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(SecurityService) private readonly security: SecurityService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  private async authorize(request: FastifyRequest, capability: CapabilityId) {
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
      requireCapability(computeCapabilities(withPlatformAuthority(access, authority)), capability)
    })
    return { context, identity }
  }

  @Get("events")
  async listEvents(@Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    const query = parseQuery(securityEventListQuerySchema, request.query)
    return this.security.listEvents(
      identity,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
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
    const query = parseQuery(securityEvidenceListQuerySchema, request.query)
    return this.security.listEvidence(
      identity,
      {
        limit: query.limit === undefined ? undefined : Number(query.limit),
        status: query.status as SecurityEvidenceStatus | undefined,
      },
      context,
    )
  }

  @Get("evidence/:id")
  async getEvidence(@Param("id") id: string, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    return this.security.getEvidence(identity, id, context)
  }

  @Post("evidence")
  @HttpCode(201)
  async registerEvidence(@Body() body: unknown, @Req() request: FastifyRequest) {
    const { context, identity } = await this.authorize(request, "admin.security.manage")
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

  @Post("evidence/:id/supersede")
  @HttpCode(200)
  async supersedeEvidence(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const { context, identity } = await this.authorize(request, "admin.security.manage")
    const input = parseBody(supersedeSecurityEvidenceRequest, body)
    return this.security.supersedeEvidence(identity, {
      evidenceId: id,
      replacementId: input.replacementId,
      reason: input.reason,
      context,
    })
  }

  @Post("evidence/:id/access")
  @HttpCode(200)
  async recordAccess(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const { context, identity } = await this.authorize(request, "admin.security.read")
    const input = parseBody(recordSecurityEvidenceAccessRequest, body)
    return this.security.recordEvidenceAccess(identity, {
      evidenceId: id,
      accessType: input.accessType as SecurityAccessType,
      result: input.result as SecurityAccessResult,
      purpose: input.purpose,
      correlationId: input.correlationId,
      context,
    })
  }
}
