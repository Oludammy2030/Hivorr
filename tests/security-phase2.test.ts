import { createHash } from "node:crypto"

import type { FastifyRequest } from "fastify"
import { describe, expect, it, vi } from "vitest"

import { SecurityController } from "../server/src/api/security.controller"
import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import { UnconfiguredAiProvider } from "../server/src/integrations/ai"
import { can } from "../server/src/domain/capabilities"
import type { ObjectStorage } from "../server/src/integrations/storage"
import type { IdentityService, RequestContext } from "../server/src/modules/identity"
import {
  SecurityService,
  canonicalSecurityJson,
  createSecurityEventFingerprint,
  defensiveResultForAction,
  evaluateSecurityDefense,
  hashNetworkIdentifier,
  isAllowedSecurityEvidenceContentType,
  isValidSecurityStorageKey,
  securityMetadataError,
  type SecurityEvidenceView,
} from "../server/src/modules/security"
import {
  EvidenceScanRepository,
  isMissingSecurityScanSource,
} from "../server/src/worker/evidence-scan-repository"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const NOW = "2026-12-29T00:00:00.000Z"
const EVIDENCE_ID = "33333333-3333-4333-8333-333333333333"
const REPLACEMENT_ID = "44444444-4444-4444-8444-444444444444"
const ACCESS_ID = "55555555-5555-4555-8555-555555555555"
const EVENT_ID = "66666666-6666-4666-8666-666666666666"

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

function evidenceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: EVIDENCE_ID,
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
    ...overrides,
  }
}

const evidenceView: SecurityEvidenceView = {
  id: EVIDENCE_ID,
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

function eventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: EVENT_ID,
    event_source: "api",
    event_type: "api.request_denied",
    category: "authorization",
    severity: "medium",
    classification: "internal",
    request_method: "POST",
    request_resource: "/v1/wallet/withdrawals",
    auth_result: "denied",
    rule_source: "capability-guard",
    defensive_action: "observed",
    defensive_result: "success",
    network_identifier_hash: "b".repeat(64),
    country_code: "NG",
    actor_user_id: USER_ID,
    correlation_id: "corr-1",
    evidence_ref: null,
    occurred_at: NOW,
    captured_at: NOW,
    metadata: { ruleVersion: 1 },
    ...overrides,
  }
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

  it("rejects secret-bearing, PII-bearing, overlong or incorrectly shaped metadata", () => {
    expect(securityMetadataError({ ruleVersion: 1, reasonCode: "rate_limit" })).toBeNull()
    expect(securityMetadataError({ password: "x" })).toContain("credential")
    expect(securityMetadataError({ nested: { apiKey: "x" } })).toContain("credential")
    expect(securityMetadataError({ user_password: "x" })).toContain("credential")
    expect(securityMetadataError({ client_secret: "x" })).toContain("credential")
    expect(securityMetadataError({ note: "token=abc123" })).toContain("credentials")
    expect(securityMetadataError({ note: "Bearer abcdef" })).toContain("credentials")
    expect(securityMetadataError({ note: "203.0.113.10" })).toContain("network identifier")
    expect(securityMetadataError({ note: "person@example.test" })).toContain("email")
    expect(securityMetadataError({ blob: "x".repeat(17000) })).toMatch(/overlong|16 KB/)
    expect(
      securityMetadataError({ nested: { a: { b: { c: { d: { e: { f: 1 } } } } } } }),
    ).toContain("deeply")
    expect(securityMetadataError([])).toContain("JSON object")
  })

  it("accepts only private security/ object keys and the security MIME allowlist", () => {
    expect(isValidSecurityStorageKey("security/2026/case-1/capture.bin")).toBe(true)
    expect(isValidSecurityStorageKey("security/../escape.bin")).toBe(false)
    expect(isValidSecurityStorageKey("public/capture.bin")).toBe(false)
    expect(isValidSecurityStorageKey("security//double.bin")).toBe(false)
    for (const type of [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "text/plain",
      "application/json",
      "application/zip",
      "application/gzip",
      "application/octet-stream",
    ]) {
      expect(isAllowedSecurityEvidenceContentType(type), type).toBe(true)
    }
    expect(isAllowedSecurityEvidenceContentType("text/html")).toBe(false)
    expect(isAllowedSecurityEvidenceContentType("application/x-msdownload")).toBe(false)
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

  it("recognises only missing security scan source errors for rollout isolation", () => {
    expect(isMissingSecurityScanSource({ code: "42883" })).toBe(true)
    expect(isMissingSecurityScanSource({ code: "42P01" })).toBe(true)
    expect(isMissingSecurityScanSource({ code: "3F000" })).toBe(true)
    expect(isMissingSecurityScanSource({ code: "42501" })).toBe(false)
    expect(isMissingSecurityScanSource(new Error("boom"))).toBe(false)
  })

  it("routes security repository record/release to the security functions and tolerates a pre-migration missing source", async () => {
    const calls: { sql: string; values: readonly unknown[] }[] = []
    const pool = {
      query: vi.fn(async (sql: string, values: readonly unknown[] = []) => {
        calls.push({ sql, values })
        if (sql.includes("security.claim_evidence_for_scan")) {
          throw Object.assign(
            new Error("function security.claim_evidence_for_scan does not exist"),
            {
              code: "42883",
            },
          )
        }
        return { rows: [] }
      }),
    }
    const repository = new EvidenceScanRepository(pool as never, "worker-a", 60_000)
    await expect(repository.claim(10)).resolves.toEqual([])
    await repository.record(EVIDENCE_ID, "CLEAN", "stream: OK", "security")
    await repository.release(EVIDENCE_ID, "transient", "security")
    expect(calls.some((call) => call.sql.includes("security.record_evidence_scan"))).toBe(true)
    expect(calls.some((call) => call.sql.includes("security.release_evidence_scan"))).toBe(true)
  })
})

function serviceHarness(options?: {
  readonly eventRows?: readonly ReturnType<typeof eventRow>[]
  readonly evidenceRows?: readonly ReturnType<typeof evidenceRow>[]
  readonly registerRow?: ReturnType<typeof evidenceRow>
  readonly supersedeRow?: ReturnType<typeof evidenceRow>
  readonly storageConfigured?: boolean
  readonly presignError?: Error
  readonly defensiveRules?: readonly Record<string, unknown>[]
  readonly defensiveActionRows?: readonly Record<string, unknown>[]
  readonly appendInserted?: boolean
  readonly defenseStateRow?: {
    readonly defensive_action: string
    readonly defensive_result: string | null
    readonly rule_key: string | null
  }
  readonly failOn?: { readonly match: string; readonly error: unknown }
}) {
  const auditCalls: unknown[][] = []
  const appendEventCalls: unknown[][] = []
  const defenseActionCalls: unknown[][] = []
  const queryCalls: { sql: string; values: readonly unknown[] }[] = []
  const query = vi.fn(async (sql: string, values: readonly unknown[] = []) => {
    queryCalls.push({ sql, values })
    if (options?.failOn && sql.includes(options.failOn.match)) throw options.failOn.error
    if (sql.includes("security.get_defensive_rules")) {
      return { rows: [...(options?.defensiveRules ?? [])] }
    }
    if (sql.includes("security.get_event_defense_state")) {
      return { rows: options?.defenseStateRow ? [options.defenseStateRow] : [] }
    }
    if (sql.includes("from security.defensive_rules")) {
      return { rows: [...(options?.defensiveRules ?? [])] }
    }
    if (sql.includes("from security.defensive_actions")) {
      return { rows: [...(options?.defensiveActionRows ?? [])] }
    }
    if (sql.includes("security.record_defensive_action")) {
      defenseActionCalls.push([...values])
      return { rows: [{ record_defensive_action: "defense-action-1" }] }
    }
    if (sql.includes("from security.append_event")) {
      appendEventCalls.push([...values])
      return { rows: [{ event_id: EVENT_ID, inserted: options?.appendInserted ?? true }] }
    }
    if (sql.includes("from security.register_evidence")) {
      return { rows: [options?.registerRow ?? evidenceRow()] }
    }
    if (sql.includes("from security.supersede_evidence")) {
      return {
        rows: [
          options?.supersedeRow ??
            evidenceRow({
              id: REPLACEMENT_ID,
              status: "active",
              scan_state: "CLEAN",
              supersedes_id: EVIDENCE_ID,
            }),
        ],
      }
    }
    if (sql.includes("security.record_evidence_access")) {
      return { rows: [{ access_id: ACCESS_ID }] }
    }
    if (sql.includes("insert into platform.audit_log")) {
      auditCalls.push([...values])
      return { rows: [] }
    }
    if (sql.includes("from security.events")) {
      return { rows: [...(options?.eventRows ?? [])] }
    }
    if (sql.includes("from security.evidence")) {
      return { rows: [...(options?.evidenceRows ?? [evidenceRow()])] }
    }
    throw new Error(`unexpected query: ${sql.slice(0, 100)}`)
  })
  const transaction = { query, client: { query } }
  const database = {
    withTransaction: vi.fn(async (_options: unknown, work: (tx: typeof transaction) => unknown) =>
      work(transaction),
    ),
  } as unknown as DatabaseService
  const storage = {
    provider: "fake",
    configured: options?.storageConfigured ?? true,
    presignUpload: vi.fn((input: { key: string; contentType: string }) => {
      if (options?.presignError) throw options.presignError
      return {
        url: `https://r2.test/upload/${input.key}`,
        expiresAt: "2026-12-29T00:10:00.000Z",
        headers: { "content-type": input.contentType },
      }
    }),
  } as unknown as ObjectStorage
  const service = new SecurityService(database, storage, new UnconfiguredAiProvider())
  return {
    service,
    query,
    queryCalls,
    auditCalls,
    appendEventCalls,
    defenseActionCalls,
    storage,
  }
}

const registrationInput = {
  storageKey: "security/2026/case-1/capture.bin",
  fileName: "capture.bin",
  mimeType: "application/pdf",
  sizeBytes: 1024,
  sha256: "A".repeat(64),
  classification: "sensitive" as const,
  retentionClass: "standard" as const,
  legalHold: true,
  reason: "Preserve suspected attack evidence",
}

const defensiveRuleRow = {
  rule_key: "api_abuse.high.rate_limited",
  name: "Rate-limit high-severity API abuse",
  description: "Deterministically directive rate limiting for high or critical API abuse events",
  category: "api_abuse",
  event_type: null,
  min_severity: "high",
  action: "rate_limited",
  requires_approval: true,
  priority: 20,
  conditions: {},
}

describe("deterministic defensive controls (Phase 3)", () => {
  it("evaluates rules deterministically by priority, category, event type and severity threshold", () => {
    const rules = [
      {
        ruleKey: "malware.detected.quarantined",
        name: "Quarantine malware",
        description: "Quarantine malware events",
        category: "malware" as const,
        eventType: null,
        minSeverity: "medium" as const,
        action: "quarantined" as const,
        requiresApproval: false,
        priority: 10,
        conditions: {},
      },
      {
        ruleKey: "api_abuse.high.rate_limited",
        name: "Rate limit API abuse",
        description: "Rate limit high API abuse",
        category: "api_abuse" as const,
        eventType: null,
        minSeverity: "high" as const,
        action: "rate_limited" as const,
        requiresApproval: false,
        priority: 20,
        conditions: {},
      },
      {
        ruleKey: "api_abuse.specific.rejected",
        name: "Reject specific API event",
        description: "Reject exact event type",
        category: "api_abuse" as const,
        eventType: "api.exact_event",
        minSeverity: "high" as const,
        action: "rejected" as const,
        requiresApproval: false,
        priority: 5,
        conditions: {},
      },
      {
        ruleKey: "infrastructure.critical.observed",
        name: "Observe critical infrastructure",
        description: "Observe critical infrastructure events",
        category: "infrastructure" as const,
        eventType: null,
        minSeverity: "critical" as const,
        action: "observed" as const,
        requiresApproval: true,
        priority: 40,
        conditions: {},
      },
    ]

    expect(
      evaluateSecurityDefense(
        { category: "api_abuse", eventType: "api.other", severity: "high" },
        rules,
      ),
    ).toMatchObject({ ruleKey: "api_abuse.high.rate_limited", action: "rate_limited" })
    expect(
      evaluateSecurityDefense(
        { category: "api_abuse", eventType: "api.exact_event", severity: "critical" },
        rules,
      ),
    ).toMatchObject({ ruleKey: "api_abuse.specific.rejected", action: "rejected" })
    expect(
      evaluateSecurityDefense(
        { category: "api_abuse", eventType: "api.other", severity: "medium" },
        rules,
      ),
    ).toBeNull()
    expect(
      evaluateSecurityDefense(
        { category: "malware", eventType: "malware.detected", severity: "medium" },
        rules,
      ),
    ).toMatchObject({ action: "quarantined" })
    expect(
      evaluateSecurityDefense(
        { category: "infrastructure", eventType: "infra.down", severity: "critical" },
        rules,
      ),
    ).toMatchObject({ action: "observed", requiresApproval: true })
    expect(
      evaluateSecurityDefense(
        { category: "infrastructure", eventType: "infra.down", severity: "high" },
        rules,
      ),
    ).toBeNull()
    for (const action of ["none", "observed"] as const) {
      expect(defensiveResultForAction(action)).toBe("not_applicable")
    }
    for (const action of ["rejected", "rate_limited", "blocked", "quarantined"] as const) {
      expect(defensiveResultForAction(action)).toBe("unknown")
    }
    expect(
      evaluateSecurityDefense(
        { category: "malware", eventType: "malware.detected", severity: "critical" },
        [{ ...rules[0]!, conditions: { untrusted: "condition" } }],
      ),
    ).toBeNull()
    expect(
      evaluateSecurityDefense(
        { category: "not_a_category" as never, eventType: "x.event", severity: "high" },
        rules,
      ),
    ).toBeNull()
    expect(
      evaluateSecurityDefense({ category: "api_abuse", eventType: "", severity: "high" }, rules),
    ).toBeNull()
    const tieBreak = evaluateSecurityDefense(
      { category: "other", eventType: "other.event", severity: "high" },
      [
        {
          ...rules[0]!,
          ruleKey: "z.rule",
          category: "other",
          eventType: null,
          minSeverity: "high",
          action: "observed",
          priority: 1,
        },
        {
          ...rules[0]!,
          ruleKey: "a.rule",
          category: "other",
          eventType: null,
          minSeverity: "high",
          action: "rejected",
          priority: 1,
        },
      ],
    )
    expect(tieBreak?.ruleKey).toBe("a.rule")
  })

  it("applies a matched rule to event action/result and appends a deduplicated defensive action", async () => {
    const { service, appendEventCalls, defenseActionCalls } = serviceHarness({
      defensiveRules: [defensiveRuleRow],
    })
    const result = await service.recordEvent({
      eventSource: "api",
      eventType: "api.rate_limit_probe",
      category: "api_abuse",
      severity: "high",
      requestMethod: "GET",
      requestResource: "/v1/wallet/statement",
      authResult: "authenticated",
      defensiveAction: "observed",
      defensiveResult: "success",
      networkIdentifier: "203.0.113.20",
      actorUserId: USER_ID,
      correlationId: "corr-defense-1",
      occurredAt: NOW,
      metadata: { ruleVersion: 1 },
    })
    expect(result).toMatchObject({
      eventId: EVENT_ID,
      inserted: true,
      defensiveAction: "rate_limited",
      defensiveResult: "unknown",
      ruleKey: "api_abuse.high.rate_limited",
    })
    const sent = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(sent.defensiveAction).toBe("rate_limited")
    expect(sent.defensiveResult).toBe("unknown")
    expect(defenseActionCalls).toHaveLength(1)
    expect(defenseActionCalls[0]?.slice(0, 5)).toEqual([
      EVENT_ID,
      "api_abuse.high.rate_limited",
      "rate_limited",
      "unknown",
      "network_identifier",
    ])
    expect(defenseActionCalls[0]?.[5]).toBe(hashNetworkIdentifier("203.0.113.20"))
    const actionMetadata = JSON.parse(String(defenseActionCalls[0]?.[8])) as Record<string, unknown>
    expect(actionMetadata.requiresApproval).toBe(true)
  })

  it("ignores caller-supplied non-observed action/result when no rule matches", async () => {
    const { service, appendEventCalls, defenseActionCalls } = serviceHarness()
    const result = await service.recordEvent({
      eventSource: "api",
      eventType: "api.unmatched",
      category: "other",
      severity: "low",
      defensiveAction: "blocked",
      defensiveResult: "success",
      actorUserId: USER_ID,
      occurredAt: NOW,
    })
    expect(result).toMatchObject({
      defensiveAction: "none",
      defensiveResult: "not_applicable",
      ruleKey: null,
    })
    const sent = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(sent.defensiveAction).toBe("none")
    expect(sent.defensiveResult).toBe("not_applicable")
    expect(defenseActionCalls).toHaveLength(0)
  })

  it("records matched observed/approval-required rules in the action audit", async () => {
    const observedRule = {
      rule_key: "infrastructure.critical.observed",
      name: "Escalate critical infrastructure events",
      description:
        "Record critical infrastructure events for human review before any containment change",
      category: "infrastructure",
      event_type: null,
      min_severity: "critical",
      action: "observed",
      requires_approval: true,
      priority: 40,
      conditions: {},
    }
    const { service, defenseActionCalls } = serviceHarness({
      defensiveRules: [observedRule],
    })
    const result = await service.recordEvent({
      eventSource: "worker",
      eventType: "infra.power_loss",
      category: "infrastructure",
      severity: "critical",
      actorUserId: USER_ID,
      occurredAt: NOW,
    })
    expect(result).toMatchObject({
      defensiveAction: "observed",
      defensiveResult: "not_applicable",
      ruleKey: "infrastructure.critical.observed",
    })
    expect(defenseActionCalls).toHaveLength(1)
    expect(defenseActionCalls[0]?.slice(0, 8)).toEqual([
      EVENT_ID,
      "infrastructure.critical.observed",
      "observed",
      "not_applicable",
      "actor_user",
      createHash("sha256").update(USER_ID, "utf8").digest("hex"),
      observedRule.description.slice(0, 500),
      null,
    ])
    const metadata = JSON.parse(String(defenseActionCalls[0]?.[8])) as Record<string, unknown>
    expect(metadata.requiresApproval).toBe(true)
  })

  it("hashes actor targets and uses system target when no network/actor target exists", async () => {
    const { service, defenseActionCalls } = serviceHarness({
      defensiveRules: [defensiveRuleRow],
    })
    await service.recordEvent({
      eventSource: "api",
      eventType: "api.rate_limit_probe",
      category: "api_abuse",
      severity: "high",
      actorUserId: USER_ID,
      occurredAt: NOW,
    })
    expect(defenseActionCalls[0]?.[4]).toBe("actor_user")
    expect(defenseActionCalls[0]?.[5]).toBe(
      createHash("sha256").update(USER_ID, "utf8").digest("hex"),
    )
    expect(String(defenseActionCalls[0]?.[5])).not.toBe(USER_ID)

    const systemHarness = serviceHarness({ defensiveRules: [defensiveRuleRow] })
    await systemHarness.service.recordEvent({
      eventSource: "api",
      eventType: "api.rate_limit_probe",
      category: "api_abuse",
      severity: "high",
      occurredAt: NOW,
    })
    expect(systemHarness.defenseActionCalls[0]?.[4]).toBe("system")
    expect(systemHarness.defenseActionCalls[0]?.[5]).toBeNull()
  })

  it("returns stored event/action truth when a duplicate event is not inserted", async () => {
    const { service, defenseActionCalls } = serviceHarness({
      defensiveRules: [defensiveRuleRow],
      appendInserted: false,
      defenseStateRow: {
        defensive_action: "observed",
        defensive_result: "not_applicable",
        rule_key: "infrastructure.critical.observed",
      },
    })
    const result = await service.recordEvent({
      eventSource: "api",
      eventType: "api.rate_limit_probe",
      category: "api_abuse",
      severity: "high",
      occurredAt: NOW,
    })
    expect(result).toEqual({
      eventId: EVENT_ID,
      inserted: false,
      defensiveAction: "observed",
      defensiveResult: "not_applicable",
      ruleKey: "infrastructure.critical.observed",
    })
    expect(defenseActionCalls).toHaveLength(0)
  })

  it("lists approved rules and defensive actions with audit and cursor pagination", async () => {
    const actionRow = {
      id: ACCESS_ID,
      rule_key: defensiveRuleRow.rule_key,
      event_id: EVENT_ID,
      action: "rate_limited",
      result: "unknown",
      target_kind: "network_identifier",
      target_hash: "b".repeat(64),
      reason: defensiveRuleRow.description,
      correlation_id: "corr-defense-1",
      recorded_by_service: "security_service",
      metadata: { requiresApproval: true },
      occurred_at: NOW,
    }
    const olderActionRow = {
      ...actionRow,
      id: REPLACEMENT_ID,
      action: "observed",
      result: "not_applicable",
      occurred_at: "2026-12-28T23:00:00.000Z",
    }
    const { service, auditCalls, queryCalls } = serviceHarness({
      defensiveRules: [defensiveRuleRow],
      defensiveActionRows: [actionRow, olderActionRow],
    })
    const rules = await service.listDefenseRules(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      context,
    )
    expect(rules.rules).toHaveLength(1)
    expect(rules.rules[0]).toMatchObject({
      ruleKey: defensiveRuleRow.rule_key,
      action: "rate_limited",
      requiresApproval: true,
    })
    expect(auditCalls[0]?.[4]).toBe("security.defense_rules_read")

    const actions = await service.listDefenseActions(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 1, ruleKey: defensiveRuleRow.rule_key },
      context,
    )
    expect(actions.actions).toHaveLength(1)
    expect(actions.nextCursor).toBe(`${NOW}|${ACCESS_ID}`)
    expect(actions.actions[0]).toMatchObject({
      id: ACCESS_ID,
      ruleKey: defensiveRuleRow.rule_key,
      action: "rate_limited",
      result: "unknown",
    })
    expect(auditCalls[1]?.[4]).toBe("security.defense_actions_read")
    const actionQuery = queryCalls.find((call) =>
      call.sql.includes("from security.defensive_actions"),
    )
    expect(actionQuery?.values).toContain(defensiveRuleRow.rule_key)
    expect(actionQuery?.values).toContain(2)
    expect(actionQuery?.sql).toContain("order by occurred_at desc, id desc")

    const nextPage = await service.listDefenseActions(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 1, cursor: `${NOW}|${ACCESS_ID}`, ruleKey: defensiveRuleRow.rule_key },
      context,
    )
    expect(nextPage.actions).toHaveLength(1)
    const secondQuery = queryCalls.filter((call) =>
      call.sql.includes("from security.defensive_actions"),
    )[1]
    expect(secondQuery?.sql).toContain("(occurred_at, id) <")
    expect(secondQuery?.values).toContain("2026-12-29T00:00:00.000Z")
    expect(secondQuery?.values).toContain(ACCESS_ID)

    for (const filters of [
      { limit: 0 },
      { limit: 101 },
      { cursor: "bad-cursor" },
      { ruleKey: "Bad Rule" },
    ]) {
      await expect(
        service.listDefenseActions({ accountId: ACCOUNT_ID, userId: USER_ID }, filters, context),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
  })
})

describe("SecurityService internal ingestion and evidence", () => {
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
    expect(result).toEqual({
      eventId: EVENT_ID,
      inserted: true,
      defensiveAction: "none",
      defensiveResult: "not_applicable",
      ruleKey: null,
    })
    const sent = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(sent.defensiveAction).toBe("none")
    expect(sent.defensiveResult).toBe("not_applicable")
    expect(sent.networkIdentifierHash).toBe(hashNetworkIdentifier("203.0.113.10"))
    expect(JSON.stringify(sent)).not.toContain("203.0.113.10")
    expect(sent.countryCode).toBe("NG")
    expect(sent.dedupeFingerprint).toMatch(/^[0-9a-f]{64}$/)
  })

  it("rejects invalid event source, future timestamp, secret metadata and unsafe resources", async () => {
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
      service.recordEvent({ ...base, metadata: { note: "203.0.113.10" } }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.recordEvent({ ...base, requestResource: "/v1/x?token=abc" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.recordEvent({ ...base, requestResource: "/v1/x\ninjected" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      service.recordEvent({
        ...base,
        networkIdentifier: "203.0.113.10",
        networkIdentifierHash: "f".repeat(64),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(appendEventCalls).toHaveLength(0)
  })

  it("records map errors without leaking SQLSTATE details", async () => {
    const conflict = serviceHarness({
      failOn: {
        match: "security.append_event",
        error: Object.assign(new Error("dupe"), { code: "23505" }),
      },
    })
    await expect(
      conflict.service.recordEvent({
        eventSource: "api",
        eventType: "api.denied",
        category: "other",
        severity: "low",
        occurredAt: NOW,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })

    const codeCases: readonly [string, string, number, string][] = [
      ["P0002", "NOT_FOUND", 404, "record not found"],
      ["23514", "CONFLICT", 409, "state conflict"],
      ["22023", "VALIDATION_FAILED", 400, "invalid value"],
      ["22001", "VALIDATION_FAILED", 400, "overlong value"],
    ]
    for (const [sqlCode, expectedCode, expectedStatus, message] of codeCases) {
      const harness = serviceHarness({
        failOn: {
          match: "security.append_event",
          error: Object.assign(new Error(message), { code: sqlCode }),
        },
      })
      await expect(
        harness.service.recordEvent({
          eventSource: "api",
          eventType: "api.denied",
          category: "other",
          severity: "low",
          occurredAt: NOW,
        }),
      ).rejects.toMatchObject({ code: expectedCode, statusCode: expectedStatus })
    }

    const missingFk = serviceHarness({
      failOn: {
        match: "from security.register_evidence",
        error: Object.assign(new Error("fk"), { code: "23503" }),
      },
    })
    await expect(
      missingFk.service.registerEvidence(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        registrationInput,
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })

    const forbidden = serviceHarness({
      failOn: {
        match: "security.append_event",
        error: Object.assign(new Error("denied"), { code: "42501" }),
      },
    })
    await expect(
      forbidden.service.recordEvent({
        eventSource: "api",
        eventType: "api.denied",
        category: "other",
        severity: "low",
        occurredAt: NOW,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
  })

  it("registers evidence with normalized MIME/SHA, audit and a deterministic internal event", async () => {
    const { service, auditCalls, appendEventCalls, queryCalls } = serviceHarness()
    const result = await service.registerEvidence(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { ...registrationInput, mimeType: "application/pdf; charset=UTF-8" },
      context,
    )
    expect(result.id).toBe(EVIDENCE_ID)
    const registerCall = queryCalls.find((call) =>
      call.sql.includes("from security.register_evidence"),
    )
    expect(registerCall?.values[3]).toBe("application/pdf")
    expect(registerCall?.values[5]).toBe("a".repeat(64))
    expect(auditCalls).toHaveLength(1)
    expect(auditCalls[0]?.[4]).toBe("security.evidence_registered")
    expect(auditCalls[0]?.[15]).toBe("admin.security.manage")
    expect(appendEventCalls).toHaveLength(1)
    const event = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(event.eventSource).toBe("security_service")
    expect(event.eventType).toBe("security.evidence_registered")
    expect(event.evidenceRef).toBe(EVIDENCE_ID)
  })

  it("rejects invalid evidence metadata before calling the database", async () => {
    const { service, auditCalls } = serviceHarness()
    for (const override of [
      { storageKey: "security/../escape.bin" },
      { sha256: "not-a-digest" },
      { mimeType: "text/html" },
      { sizeBytes: 0 },
      { sizeBytes: 104857601 },
      { reason: "no" },
      { sourceEventId: "not-a-uuid" },
      { legalHold: "yes" as never },
    ]) {
      await expect(
        service.registerEvidence(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          { ...registrationInput, ...override } as never,
          context,
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    expect(auditCalls).toHaveLength(0)
  })

  it("lists events with bounded cursor pagination and audit", async () => {
    const secondEvent = eventRow({
      id: REPLACEMENT_ID,
      occurred_at: "2026-12-28T23:00:00.000Z",
    })
    const firstEvent = eventRow()
    const { service, auditCalls, queryCalls } = serviceHarness({
      eventRows: [firstEvent, secondEvent],
    })
    const result = await service.listEvents(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 1 },
      context,
    )
    expect(result.events).toHaveLength(1)
    expect(result.nextCursor).toBe(`${NOW}|${EVENT_ID}`)
    expect(auditCalls[0]?.[4]).toBe("security.events_read")
    const queryCall = queryCalls.find((call) => call.sql.includes("from security.events"))
    expect(queryCall?.values.at(-1)).toBe(2)

    const nextPage = await service.listEvents(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 1, cursor: `${NOW}|${EVENT_ID}`, source: "api", severity: "medium" },
      context,
    )
    expect(nextPage.events).toHaveLength(1)
    const secondQuery = queryCalls.filter((call) => call.sql.includes("from security.events"))[1]
    expect(secondQuery?.sql).toContain("(occurred_at, id) <")
    expect(secondQuery?.values).toContain("api")
    for (const limit of [0, 101, 1.5]) {
      await expect(
        service.listEvents({ accountId: ACCOUNT_ID, userId: USER_ID }, { limit }, context),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED" })
    }
    await expect(
      service.listEvents(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        { cursor: "not-a-cursor" },
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" })
  })

  it("lists evidence metadata, records one metadata_read access row per returned record and audits", async () => {
    const secondEvidence = evidenceRow({
      id: REPLACEMENT_ID,
      registered_at: "2026-12-28T23:00:00.000Z",
    })
    const { service, auditCalls, queryCalls } = serviceHarness({
      evidenceRows: [evidenceRow(), secondEvidence],
    })
    const result = await service.listEvidence(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 1, status: "quarantined" },
      context,
    )
    expect(result.evidence).toHaveLength(1)
    expect(result.nextCursor).toBe(`${NOW}|${EVIDENCE_ID}`)
    const accessCalls = queryCalls.filter((call) =>
      call.sql.includes("security.record_evidence_access"),
    )
    expect(accessCalls).toHaveLength(1)
    expect(accessCalls[0]?.sql).toContain("'metadata_read'")
    expect(accessCalls[0]?.values).toEqual([
      USER_ID,
      EVIDENCE_ID,
      "control portal security evidence metadata list read",
      "request-security-1",
    ])
    expect(auditCalls[0]?.[4]).toBe("security.evidence_listed")
  })

  it("reads one evidence record, records metadata_read and audits, and maps not-found", async () => {
    const found = serviceHarness()
    const result = await found.service.getEvidence(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      EVIDENCE_ID,
      context,
    )
    expect(result).toEqual(evidenceView)
    const accessCall = found.queryCalls.find((call) =>
      call.sql.includes("security.record_evidence_access"),
    )
    expect(accessCall?.sql).toContain("'metadata_read'")
    expect(accessCall?.values).toEqual([
      USER_ID,
      EVIDENCE_ID,
      "control portal security evidence metadata read",
      "request-security-1",
    ])
    expect(found.auditCalls[0]?.[4]).toBe("security.evidence_accessed")

    const missing = serviceHarness({ evidenceRows: [] })
    await expect(
      missing.service.getEvidence({ accountId: ACCOUNT_ID, userId: USER_ID }, EVIDENCE_ID, context),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(missing.auditCalls).toHaveLength(0)
    await expect(
      found.service.getEvidence({ accountId: ACCOUNT_ID, userId: USER_ID }, "bad-id", context),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" })
  })

  it("supersedes evidence with audit/event and rejects invalid input", async () => {
    const { service, auditCalls, appendEventCalls, queryCalls } = serviceHarness()
    const result = await service.supersedeEvidence(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      {
        evidenceId: EVIDENCE_ID,
        replacementId: REPLACEMENT_ID,
        reason: "Correction preserves original evidence",
        context,
      },
    )
    expect(result.supersedesId).toBe(EVIDENCE_ID)
    expect(auditCalls[0]?.[4]).toBe("security.evidence_superseded")
    expect(auditCalls[0]?.[15]).toBe("admin.security.manage")
    expect(appendEventCalls).toHaveLength(1)
    const supersedeCall = queryCalls.find((call) =>
      call.sql.includes("from security.supersede_evidence"),
    )
    expect(supersedeCall?.values).toEqual([
      USER_ID,
      EVIDENCE_ID,
      REPLACEMENT_ID,
      "Correction preserves original evidence",
    ])
    await expect(
      service.supersedeEvidence(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        { evidenceId: EVIDENCE_ID, replacementId: REPLACEMENT_ID, reason: "no", context },
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" })
    await expect(
      service.supersedeEvidence(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        { evidenceId: "bad", replacementId: REPLACEMENT_ID, reason: "Enough reason", context },
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" })
    expect(auditCalls).toHaveLength(1)
  })

  it("begins a private upload with generated security key and fails closed when storage is unconfigured", async () => {
    const { service, auditCalls, appendEventCalls, queryCalls, storage } = serviceHarness()
    const upload = await service.beginEvidenceUpload(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      {
        fileName: "capture.json",
        mimeType: "application/json",
        sizeBytes: 512,
        sha256: "c".repeat(64),
        classification: "sensitive",
        retentionClass: "standard",
        legalHold: false,
        reason: "Capture security evidence",
      },
      context,
    )
    expect(upload.evidenceId).toBe(EVIDENCE_ID)
    expect(upload.scanState).toBe("PENDING")
    expect(upload.uploadUrl).toContain("https://r2.test/upload/security/")
    expect(auditCalls[0]?.[4]).toBe("security.evidence_registered")
    expect(appendEventCalls).toHaveLength(1)
    const registerCall = queryCalls.find((call) =>
      call.sql.includes("from security.register_evidence"),
    )
    expect(String(registerCall?.values[1])).toMatch(/^security\/\d{8}\/[0-9a-f-]{36}$/)
    expect(storage.presignUpload).toHaveBeenCalledWith(
      expect.objectContaining({ contentType: "application/json", expiresIn: 600 }),
    )

    const unconfigured = serviceHarness({ storageConfigured: false })
    await expect(
      unconfigured.service.beginEvidenceUpload(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        {
          fileName: "capture.json",
          mimeType: "application/json",
          sizeBytes: 512,
          sha256: "c".repeat(64),
          classification: "sensitive",
          reason: "Capture security evidence",
        },
        context,
      ),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 })
    expect(unconfigured.auditCalls).toHaveLength(0)

    const presignFails = serviceHarness({ presignError: new Error("r2 presign failed") })
    await expect(
      presignFails.service.beginEvidenceUpload(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        {
          fileName: "capture.json",
          mimeType: "application/json",
          sizeBytes: 512,
          sha256: "c".repeat(64),
          classification: "sensitive",
          reason: "Capture security evidence",
        },
        context,
      ),
    ).rejects.toThrow("r2 presign failed")
  })
})

function controllerHarness(options?: {
  readonly permissions?: readonly string[]
  readonly denials?: readonly string[]
}) {
  const serviceEvents = vi.fn(async () => ({
    generatedAt: NOW,
    limit: 50,
    nextCursor: null,
    events: [],
  }))
  const serviceDefenseRules = vi.fn(async () => ({
    generatedAt: NOW,
    rules: [],
  }))
  const serviceDefenseActions = vi.fn(async () => ({
    generatedAt: NOW,
    limit: 50,
    nextCursor: null,
    actions: [],
  }))
  const serviceEvidence = vi.fn(async () => ({
    generatedAt: NOW,
    limit: 50,
    nextCursor: null,
    evidence: [],
  }))
  const serviceGetEvidence = vi.fn(async () => evidenceView)
  const serviceRegister = vi.fn(async () => evidenceView)
  const serviceUpload = vi.fn(async () => ({
    evidenceId: EVIDENCE_ID,
    uploadUrl: "https://r2.test/upload/security/20261229/key",
    headers: { "content-type": "application/pdf" },
    expiresAt: "2026-12-29T00:10:00.000Z",
    scanState: "PENDING" as const,
  }))
  const serviceSupersede = vi.fn(async () => ({
    ...evidenceView,
    id: REPLACEMENT_ID,
    status: "active" as const,
    scanState: "CLEAN" as const,
    supersedesId: EVIDENCE_ID,
  }))
  const security = {
    listEvents: serviceEvents,
    listDefenseRules: serviceDefenseRules,
    listDefenseActions: serviceDefenseActions,
    listEvidence: serviceEvidence,
    getEvidence: serviceGetEvidence,
    registerEvidence: serviceRegister,
    beginEvidenceUpload: serviceUpload,
    supersedeEvidence: serviceSupersede,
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
    serviceDefenseRules,
    serviceDefenseActions,
    serviceEvidence,
    serviceGetEvidence,
    serviceRegister,
    serviceUpload,
    serviceSupersede,
  }
}

const uploadBody = {
  fileName: "capture.bin",
  mimeType: "application/pdf",
  sizeBytes: 1024,
  sha256: "a".repeat(64),
  classification: "sensitive",
  reason: "Preserve suspected attack evidence",
}
const registerBody = { ...uploadBody, storageKey: "security/2026/case-1/capture.bin" }

describe("SecurityController capability gating and rate limiting", () => {
  it("allows a control caller with admin.security.read and passes bounded event filters", async () => {
    const { controller, serviceEvents } = controllerHarness({
      permissions: ["admin.security.read"],
    })
    await controller.listEvents(request())
    expect(serviceEvents).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      {
        limit: undefined,
        cursor: undefined,
        source: undefined,
        category: undefined,
        severity: undefined,
        correlationId: undefined,
      },
      expect.objectContaining({ audience: "control", environment: "staging" }),
    )
  })

  it("forbids missing permission, explicit denial and non-control audiences before service calls", async () => {
    for (const [action, missing, denied, wrong] of [
      [
        "events",
        controllerHarness({ permissions: [] }),
        controllerHarness({
          permissions: ["admin.security.read"],
          denials: ["admin.security.read"],
        }),
        controllerHarness({ permissions: ["admin.security.read"] }),
      ],
      [
        "evidence",
        controllerHarness({ permissions: [] }),
        controllerHarness({
          permissions: ["admin.security.read"],
          denials: ["admin.security.read"],
        }),
        controllerHarness({ permissions: ["admin.security.read"] }),
      ],
      [
        "get",
        controllerHarness({ permissions: [] }),
        controllerHarness({
          permissions: ["admin.security.read"],
          denials: ["admin.security.read"],
        }),
        controllerHarness({ permissions: ["admin.security.read"] }),
      ],
    ] as const) {
      const missingCall =
        action === "events"
          ? missing.controller.listEvents(request())
          : action === "evidence"
            ? missing.controller.listEvidence(request())
            : missing.controller.getEvidence(EVIDENCE_ID, request())
      await expect(missingCall).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
      const deniedCall =
        action === "events"
          ? denied.controller.listEvents(request())
          : action === "evidence"
            ? denied.controller.listEvidence(request())
            : denied.controller.getEvidence(EVIDENCE_ID, request())
      await expect(deniedCall).rejects.toMatchObject({ code: "FORBIDDEN" })
      const wrongCall =
        action === "events"
          ? wrong.controller.listEvents(request("app"))
          : action === "evidence"
            ? wrong.controller.listEvidence(request("app"))
            : wrong.controller.getEvidence(EVIDENCE_ID, request("app"))
      await expect(wrongCall).rejects.toMatchObject({ code: "FORBIDDEN" })
    }
    const missing = controllerHarness({ permissions: [] })
    expect(missing.serviceEvents).not.toHaveBeenCalled()
    expect(missing.serviceEvidence).not.toHaveBeenCalled()
    expect(missing.serviceGetEvidence).not.toHaveBeenCalled()
  })

  it("gates deterministic defense rule/action reads behind admin.security.read", async () => {
    const missing = controllerHarness({ permissions: [] })
    await expect(missing.controller.listDefenseRules(request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    await expect(missing.controller.listDefenseActions(request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    expect(missing.serviceDefenseRules).not.toHaveBeenCalled()
    expect(missing.serviceDefenseActions).not.toHaveBeenCalled()

    const denied = controllerHarness({
      permissions: ["admin.security.read"],
      denials: ["admin.security.read"],
    })
    await expect(denied.controller.listDefenseRules(request())).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    const wrongAudience = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(wrongAudience.controller.listDefenseActions(request("app"))).rejects.toMatchObject(
      {
        code: "FORBIDDEN",
      },
    )

    const reader = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(reader.controller.listDefenseRules(request())).resolves.toMatchObject({
      rules: [],
    })
    const actionRequest = request()
    actionRequest.query = {
      limit: "10",
      ruleKey: "api_abuse.high.rate_limited",
    } as FastifyRequest["query"]
    await expect(reader.controller.listDefenseActions(actionRequest)).resolves.toMatchObject({
      actions: [],
    })
    expect(reader.serviceDefenseActions).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 10, cursor: undefined, ruleKey: "api_abuse.high.rate_limited" },
      expect.objectContaining({ audience: "control" }),
    )
    const invalidQuery = request()
    invalidQuery.query = { limit: "abc" } as FastifyRequest["query"]
    await expect(reader.controller.listDefenseActions(invalidQuery)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      statusCode: 400,
    })
  })

  it("delegates evidence list/get with expected identity and context", async () => {
    const { controller, serviceEvidence, serviceGetEvidence } = controllerHarness({
      permissions: ["admin.security.read"],
    })
    const listRequest = request()
    listRequest.query = { limit: "10", status: "active" } as FastifyRequest["query"]
    await controller.listEvidence(listRequest)
    expect(serviceEvidence).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 10, cursor: undefined, status: "active" },
      expect.objectContaining({ audience: "control" }),
    )
    await expect(controller.getEvidence(EVIDENCE_ID, request())).resolves.toEqual(evidenceView)
    expect(serviceGetEvidence).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      EVIDENCE_ID,
      expect.objectContaining({ correlationId: "request-security-1" }),
    )
  })

  it("gates registration, upload and supersede behind admin.security.manage", async () => {
    const readOnly = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(
      readOnly.controller.registerEvidence(registerBody, request()),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    await expect(
      readOnly.controller.beginEvidenceUpload(uploadBody, request()),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    await expect(
      readOnly.controller.supersedeEvidence(
        EVIDENCE_ID,
        { replacementId: REPLACEMENT_ID, reason: "Correction preserves original" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(readOnly.serviceRegister).not.toHaveBeenCalled()
    expect(readOnly.serviceUpload).not.toHaveBeenCalled()
    expect(readOnly.serviceSupersede).not.toHaveBeenCalled()

    const manager = controllerHarness({ permissions: ["admin.security.manage"] })
    await expect(manager.controller.registerEvidence(registerBody, request())).resolves.toEqual(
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
    await expect(
      manager.controller.beginEvidenceUpload(uploadBody, request()),
    ).resolves.toMatchObject({
      evidenceId: EVIDENCE_ID,
      scanState: "PENDING",
    })
    await expect(
      manager.controller.beginEvidenceUpload(
        { ...uploadBody, storageKey: "security/extra.bin" },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(manager.serviceUpload).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      expect.objectContaining({ mimeType: "application/pdf", fileName: "capture.bin" }),
      expect.objectContaining({ audience: "control" }),
    )
    await expect(
      manager.controller.supersedeEvidence(
        EVIDENCE_ID,
        { replacementId: REPLACEMENT_ID, reason: "Correction preserves original" },
        request(),
      ),
    ).resolves.toMatchObject({ supersedesId: EVIDENCE_ID })
    expect(manager.serviceSupersede).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      expect.objectContaining({
        evidenceId: EVIDENCE_ID,
        replacementId: REPLACEMENT_ID,
        reason: "Correction preserves original",
      }),
    )
  })

  it("rate-limits repeated control reads and writes", async () => {
    const reader = controllerHarness({ permissions: ["admin.security.read"] })
    for (let index = 0; index < 60; index += 1) {
      await reader.controller.listEvidence(request())
    }
    await expect(reader.controller.listEvidence(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
    })

    const writer = controllerHarness({ permissions: ["admin.security.manage"] })
    for (let index = 0; index < 30; index += 1) {
      await writer.controller.registerEvidence(registerBody, request())
    }
    await expect(writer.controller.registerEvidence(registerBody, request())).rejects.toMatchObject(
      {
        code: "RATE_LIMITED",
        statusCode: 429,
      },
    )
  })
})
