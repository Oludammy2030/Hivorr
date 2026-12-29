import type { FastifyRequest } from "fastify"
import { describe, expect, it, vi } from "vitest"

import { SecurityController } from "../server/src/api/security.controller"
import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import { can } from "../server/src/domain/capabilities"
import type { IdentityService, RequestContext } from "../server/src/modules/identity"
import {
  SecurityService,
  canonicalSecurityJson,
  createSecurityEventFingerprint,
  hashNetworkIdentifier,
  isValidSecurityStorageKey,
  securityMetadataError,
  type SecurityEvidenceView,
} from "../server/src/modules/security"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const NOW = "2026-12-29T00:00:00.000Z"

const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_0",
  email: "founder@example.test",
  account: { displayName: "Founder" },
}
const identity = { getSession: async () => session } as unknown as IdentityService
const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

function request(audience: "control" | "app" = "control"): FastifyRequest {
  const cookie = audience === "control" ? "__Host-hivorr_control_sid" : "__Host-hivorr_app_sid"
  return {
    audience,
    headers: { "user-agent": "vitest" },
    cookies: { [cookie]: "session-token" },
    query: {},
    id: "request-security-1",
    correlationId: "request-security-1",
    ip: "127.0.0.1",
    url: "/v1/control/security/events",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const context: RequestContext = {
  audience: "control",
  environment: "staging",
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "request-security-1",
}

const evidenceRow = {
  id: "33333333-3333-4333-8333-333333333333",
  file_name: "capture.bin",
  mime_type: "application/pdf",
  size_bytes: "1024",
  sha256: "a".repeat(64),
  classification: "sensitive",
  retention_class: "unset",
  legal_hold: false,
  status: "quarantined",
  scan_state: "PENDING",
  scan_detail: null,
  scan_attempts: 0,
  scanned_at: null,
  supersedes_id: null,
  source_event_id: null,
  source_case_id: null,
  registered_by: USER_ID,
  registered_by_service: null,
  registered_at: NOW,
  integrity_digest_version: 1,
}

const evidenceView: SecurityEvidenceView = {
  id: evidenceRow.id,
  fileName: "capture.bin",
  mimeType: "application/pdf",
  sizeBytes: 1024,
  sha256: "a".repeat(64),
  classification: "sensitive",
  retentionClass: "unset",
  legalHold: false,
  status: "quarantined",
  scanState: "PENDING",
  scanDetail: null,
  scanAttempts: 0,
  scannedAt: null,
  supersedesId: null,
  sourceEventId: null,
  sourceCaseId: null,
  registeredBy: USER_ID,
  registeredByService: null,
  registeredAt: NOW,
  integrityDigestVersion: 1,
}

describe("security domain validation", () => {
  it("hashes network identifiers and creates deterministic fingerprints", () => {
    const hash = hashNetworkIdentifier(" 203.0.113.10 ")
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hashNetworkIdentifier("203.0.113.10")).toBe(hash)
    expect(hash).not.toContain("203.0.113.10")

    const input = {
      eventSource: "api" as const,
      eventType: "api.rate_limited",
      category: "api_abuse" as const,
      severity: "high" as const,
      requestMethod: "GET" as const,
      requestResource: "/v1/wallet/statement",
      authResult: "authenticated" as const,
      ruleSource: "api-rate-limit",
      defensiveAction: "observed" as const,
      defensiveResult: "success" as const,
      networkIdentifierHash: hash,
      countryCode: "NG",
      occurredAt: NOW,
      metadata: { b: 2, a: 1 },
    }
    expect(createSecurityEventFingerprint(input)).toBe(createSecurityEventFingerprint(input))
    expect(createSecurityEventFingerprint({ ...input, severity: "critical" })).not.toBe(
      createSecurityEventFingerprint(input),
    )
    expect(canonicalSecurityJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}')
  })

  it("rejects secret-bearing, overlong or incorrectly shaped metadata", () => {
    expect(securityMetadataError({ ruleVersion: 1, reasonCode: "rate_limit" })).toBeNull()
    expect(securityMetadataError({ password: "x" })).toContain("credential")
    expect(securityMetadataError({ nested: { apiKey: "x" } })).toContain("credential")
    expect(securityMetadataError({ note: "Bearer abcdef" })).toContain("credentials")
    expect(securityMetadataError({ blob: "x".repeat(17000) })).toMatch(/overlong|16 KB/)
    expect(securityMetadataError([])).toContain("JSON object")
  })

  it("accepts only private security/ object keys", () => {
    expect(isValidSecurityStorageKey("security/2026/case-1/capture.bin")).toBe(true)
    expect(isValidSecurityStorageKey("security/../escape.bin")).toBe(false)
    expect(isValidSecurityStorageKey("public/capture.bin")).toBe(false)
    expect(isValidSecurityStorageKey("security//double.bin")).toBe(false)
  })

  it("registers control-only security capabilities", () => {
    const base = {
      authenticated: true,
      audience: "control" as const,
      environment: "staging" as const,
      grants: [],
    }
    expect(can(base, "admin.security.read")).toBe(false)
    expect(can({ ...base, adminPermissions: ["admin.security.read"] }, "admin.security.read")).toBe(
      true,
    )
    expect(
      can(
        { ...base, audience: "app", adminPermissions: ["admin.security.read"] },
        "admin.security.read",
      ),
    ).toBe(false)
    expect(
      can(
        {
          ...base,
          adminPermissions: ["admin.security.manage"],
          deniedPermissions: ["admin.security.manage"],
        },
        "admin.security.manage",
      ),
    ).toBe(false)
  })
})

function serviceHarness(options?: {
  readonly permissions?: readonly string[]
  readonly evidenceRow?: typeof evidenceRow
}) {
  const auditCalls: unknown[][] = []
  const appendEventCalls: unknown[][] = []
  const query = vi.fn(async (sql: string, values?: readonly unknown[]) => {
    if (sql.includes("from admin.role_assignments ra")) {
      return {
        rows: (options?.permissions ?? []).map((permission) => ({
          source: "role",
          role_key: "founder",
          permission_key: permission,
          scope_type: "platform",
          scope_id: null,
          expires_at: null,
        })),
      }
    }
    if (sql.includes("from admin.access_denials")) return { rows: [] }
    if (sql.includes("from security.append_event")) {
      appendEventCalls.push([...(values ?? [])])
      return { rows: [{ event_id: "event-1", inserted: true }] }
    }
    if (sql.includes("from security.register_evidence")) {
      return { rows: [options?.evidenceRow ?? evidenceRow] }
    }
    if (sql.includes("insert into platform.audit_log")) {
      auditCalls.push([...(values ?? [])])
      return { rows: [] }
    }
    if (sql.includes("from security.events")) {
      return { rows: [] }
    }
    if (sql.includes("from security.evidence")) {
      return { rows: [options?.evidenceRow ?? evidenceRow] }
    }
    throw new Error(`unexpected query: ${sql.slice(0, 100)}`)
  })
  const transaction = { query, client: { query } }
  const database = {
    withTransaction: vi.fn(async (_options: unknown, work: (tx: typeof transaction) => unknown) =>
      work(transaction),
    ),
  } as unknown as DatabaseService
  const service = new SecurityService(database)
  return { service, query, auditCalls, appendEventCalls }
}

function controllerHarness(options?: {
  readonly permissions?: readonly string[]
  readonly denials?: readonly string[]
}) {
  const serviceEvents = vi.fn(async () => ({
    generatedAt: NOW,
    limit: 50,
    events: [],
  }))
  const serviceRegister = vi.fn(async () => evidenceView)
  const security = {
    listEvents: serviceEvents,
    listEvidence: vi.fn(),
    getEvidence: vi.fn(),
    registerEvidence: serviceRegister,
    supersedeEvidence: vi.fn(),
    recordEvidenceAccess: vi.fn(),
  } as unknown as SecurityService
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("from identity.grants")) return { rows: [] }
    if (sql.includes("from profile.activity_activations")) return { rows: [] }
    if (sql.includes("from profile.verification_cases")) return { rows: [] }
    if (sql.includes("from identity.memberships")) return { rows: [{ present: false }] }
    if (sql.includes("from identity.accounts")) return { rows: [{ kyc_tier: "tier_0" }] }
    if (sql.includes("from admin.role_assignments ra")) {
      return {
        rows: (options?.permissions ?? []).map((permission) => ({
          source: "role",
          role_key: "founder",
          permission_key: permission,
          scope_type: "platform",
          scope_id: null,
          expires_at: null,
        })),
      }
    }
    if (sql.includes("from admin.access_denials")) {
      return {
        rows: (options?.denials ?? []).map((permission) => ({
          permission_key: permission,
          scope_type: "platform",
          scope_id: null,
          expires_at: null,
        })),
      }
    }
    throw new Error(`unexpected query: ${sql.slice(0, 80)}`)
  })
  const database = {
    withTransaction: vi.fn(
      async (
        _options: unknown,
        work: (transaction: { client: { query: typeof query } }) => Promise<unknown>,
      ) => work({ client: { query } }),
    ),
  } as unknown as DatabaseService
  return {
    controller: new SecurityController(identity, database, security, config),
    serviceEvents,
    serviceRegister,
  }
}

describe("SecurityService internal ingestion", () => {
  it("validates, hashes and deduplicates deterministic events", async () => {
    const { service, appendEventCalls } = serviceHarness()
    const input = {
      eventSource: "api" as const,
      eventType: "api.request_denied",
      category: "authorization" as const,
      severity: "medium" as const,
      requestMethod: "POST" as const,
      requestResource: "/v1/wallet/withdrawals",
      authResult: "denied" as const,
      ruleSource: "capability-guard",
      defensiveAction: "observed" as const,
      defensiveResult: "success" as const,
      networkIdentifier: "203.0.113.10",
      countryCode: "ng",
      actorUserId: USER_ID,
      correlationId: "corr-1",
      occurredAt: NOW,
      metadata: { ruleVersion: 1 },
    }
    const result = await service.recordEvent(input)
    expect(result).toEqual({ eventId: "event-1", inserted: true })
    const sent = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(sent.networkIdentifierHash).toBe(hashNetworkIdentifier("203.0.113.10"))
    expect(JSON.stringify(sent)).not.toContain("203.0.113.10")
    expect(sent.countryCode).toBe("NG")
    expect(sent.dedupeFingerprint).toMatch(/^[0-9a-f]{64}$/)
  })

  it("rejects invalid event source, future timestamp, secret metadata and raw query strings", async () => {
    const { service, appendEventCalls } = serviceHarness()
    const base = {
      eventSource: "api" as const,
      eventType: "api.request_denied",
      category: "authorization" as const,
      severity: "medium" as const,
      occurredAt: NOW,
    }
    await expect(
      service.recordEvent({ ...base, eventSource: "cloudflare" as never }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.recordEvent({ ...base, occurredAt: "2999-01-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.recordEvent({ ...base, metadata: { token: "secret" } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.recordEvent({ ...base, requestResource: "/v1/x?token=abc" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(appendEventCalls).toHaveLength(0)
  })

  it("registers quarantined evidence, records audit and appends a deterministic internal event", async () => {
    const { service, auditCalls, appendEventCalls } = serviceHarness()
    const result = await service.registerEvidence(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      {
        storageKey: "security/2026/case-1/capture.bin",
        fileName: "capture.bin",
        mimeType: "application/pdf",
        sizeBytes: 1024,
        sha256: "A".repeat(64),
        classification: "sensitive",
        retentionClass: "standard",
        legalHold: true,
        reason: "Preserve suspected attack evidence",
      },
      context,
    )
    expect(result.id).toBe(evidenceRow.id)
    expect(auditCalls).toHaveLength(1)
    expect(auditCalls[0]?.[4]).toBe("security.evidence_registered")
    expect(auditCalls[0]?.[15]).toBe("admin.security.manage")
    expect(appendEventCalls).toHaveLength(1)
    const event = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(event.eventSource).toBe("security_service")
    expect(event.eventType).toBe("security.evidence_registered")
    expect(event.evidenceRef).toBe(evidenceRow.id)
  })

  it("rejects invalid evidence metadata before calling the database", async () => {
    const { service, auditCalls } = serviceHarness()
    await expect(
      service.registerEvidence(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        {
          storageKey: "security/../escape.bin",
          fileName: "capture.bin",
          mimeType: "application/pdf",
          sizeBytes: 1024,
          sha256: "a".repeat(64),
          classification: "sensitive",
          reason: "Preserve suspected attack evidence",
        },
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.registerEvidence(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        {
          storageKey: "security/2026/case-1/capture.bin",
          fileName: "capture.bin",
          mimeType: "application/pdf",
          sizeBytes: 1024,
          sha256: "not-a-digest",
          classification: "sensitive",
          reason: "Preserve suspected attack evidence",
        },
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(auditCalls).toHaveLength(0)
  })
})

describe("SecurityController capability gating", () => {
  it("allows a control caller with admin.security.read and passes bounded filters", async () => {
    const { controller, serviceEvents } = controllerHarness({
      permissions: ["admin.security.read"],
    })
    await controller.listEvents(request())
    expect(serviceEvents).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      {
        limit: undefined,
        source: undefined,
        category: undefined,
        severity: undefined,
        correlationId: undefined,
      },
      expect.objectContaining({ audience: "control", environment: "staging" }),
    )
  })

  it("forbids missing permission, explicit denial and non-control audiences before service calls", async () => {
    const missing = controllerHarness({ permissions: [] })
    await expect(missing.controller.listEvents(request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    expect(missing.serviceEvents).not.toHaveBeenCalled()

    const denied = controllerHarness({
      permissions: ["admin.security.read"],
      denials: ["admin.security.read"],
    })
    await expect(denied.controller.listEvents(request())).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    expect(denied.serviceEvents).not.toHaveBeenCalled()

    const wrongAudience = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(wrongAudience.controller.listEvents(request("app"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    expect(wrongAudience.serviceEvents).not.toHaveBeenCalled()
  })

  it("gates evidence registration behind admin.security.manage", async () => {
    const body = {
      storageKey: "security/2026/case-1/capture.bin",
      fileName: "capture.bin",
      mimeType: "application/pdf",
      sizeBytes: 1024,
      sha256: "a".repeat(64),
      classification: "sensitive",
      reason: "Preserve suspected attack evidence",
    }
    const readOnly = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(readOnly.controller.registerEvidence(body, request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    expect(readOnly.serviceRegister).not.toHaveBeenCalled()

    const manager = controllerHarness({ permissions: ["admin.security.manage"] })
    await expect(manager.controller.registerEvidence(body, request())).resolves.toEqual(
      evidenceView,
    )
    expect(manager.serviceRegister).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      expect.objectContaining({
        storageKey: "security/2026/case-1/capture.bin",
        fileName: "capture.bin",
        classification: "sensitive",
      }),
      expect.objectContaining({ audience: "control" }),
    )
  })
})
