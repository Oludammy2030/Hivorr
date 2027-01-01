import type { FastifyRequest } from "fastify"
import { describe, expect, it, vi } from "vitest"

import { SecurityController } from "../server/src/api/security.controller"
import type { ApiConfig } from "../server/src/config"
import {
  createSecurityIncidentRequest,
  transitionSecurityIncidentRequest,
} from "../server/src/contracts/schemas"
import type { DatabaseService } from "../server/src/db/database.service"
import { UnconfiguredAiProvider, type AiProvider } from "../server/src/integrations/ai"
import type { ObjectStorage } from "../server/src/integrations/storage"
import type { IdentityService, RequestContext } from "../server/src/modules/identity"
import {
  SECURITY_INCIDENT_CLASSIFICATIONS,
  SECURITY_INCIDENT_MAX_REVIEW_ROUNDS,
  SECURITY_INCIDENT_SEVERITIES,
  SECURITY_INCIDENT_STATES,
  SECURITY_INCIDENT_TRANSITIONS,
  SecurityService,
  incidentTransitionAllowed,
  reviewDecisionTargetState,
  securityIncidentSemanticError,
  type SecurityIncidentView,
  type WorkflowTransitionView,
} from "../server/src/modules/security"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const INCIDENT_ID = "33333333-3333-4333-8333-333333333333"
const RUN_ID = "44444444-4444-4444-8444-444444444444"
const EVENT_ID = "55555555-5555-4555-8555-555555555555"
const EVIDENCE_ID = "66666666-6666-4666-8666-666666666666"
const OTHER_EVIDENCE_ID = "77777777-7777-4777-8777-777777777777"
const TRANSITION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const NOW = "2027-01-01T00:00:00.000Z"

const context: RequestContext = {
  audience: "control",
  environment: "staging",
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-phase6",
}

function request(audience: "control" | "app" = "control"): FastifyRequest {
  const cookie = audience === "control" ? "__Host-hivorr_control_sid" : "__Host-hivorr_app_sid"
  return {
    audience,
    headers: { "user-agent": "vitest" },
    cookies: { [cookie]: "session-token" },
    query: {},
    id: "request-phase6",
    correlationId: "corr-phase6",
    ip: "127.0.0.1",
    url: "/v1/control/security/incidents",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const validCreate = {
  eventIds: [EVENT_ID],
  evidenceIds: [EVIDENCE_ID],
  caseId: null,
  runId: RUN_ID,
  classification: "authorization" as const,
  severity: "high" as const,
  reason: "Suspicious denied requests require a security incident record.",
}

const incidentRow = {
  id: INCIDENT_ID,
  incident_ref: "INC-20270101-ABCD1234",
  state: "DETECTED",
  classification_candidate: "authorization",
  severity_candidate: "high",
  classification_validated: null,
  severity_validated: null,
  event_ids: [EVENT_ID],
  evidence_ids: [EVIDENCE_ID],
  case_id: null,
  run_id: RUN_ID,
  reason: validCreate.reason,
  cycle: 1,
  created_by: USER_ID,
  created_at: NOW,
  updated_by: USER_ID,
  updated_at: NOW,
}

const transitionRow = {
  id: TRANSITION_ID,
  incident_id: INCIDENT_ID,
  run_id: RUN_ID,
  evidence_ids: [EVIDENCE_ID],
  from_state: null,
  to_state: "DETECTED",
  actor_type: "user",
  actor_user_id: USER_ID,
  reason: validCreate.reason,
  report_id: null,
  review_id: null,
  verification_reference: null,
  validation_result: "accepted",
  correlation_id: "corr-phase6",
  created_at: NOW,
}

function serviceHarness(options?: {
  readonly incidentRow?: typeof incidentRow
  readonly incidentState?: string
  readonly incidents?: readonly (typeof incidentRow)[]
  readonly transitions?: readonly (typeof transitionRow)[]
  readonly incidentExists?: boolean
  readonly createError?: { readonly code: string; readonly message: string }
  readonly transitionError?: { readonly code: string; readonly message: string }
  readonly evidence?: readonly { id: string; status: string; scan_state: string }[]
  readonly runExists?: boolean
  readonly provider?: AiProvider
}) {
  const auditCalls: unknown[][] = []
  const appendEventCalls: unknown[][] = []
  const queryCalls: { sql: string; values: readonly unknown[] }[] = []
  const incidentExists = options?.incidentExists ?? true
  const evidence = options?.evidence ?? [{ id: EVIDENCE_ID, status: "active", scan_state: "CLEAN" }]
  const query = vi.fn(async (sql: string, values: readonly unknown[] = []) => {
    queryCalls.push({ sql, values })
    if (sql.includes("security.get_defensive_rules")) return { rows: [] }
    if (sql.includes("security.append_event")) {
      appendEventCalls.push([...values])
      return { rows: [{ event_id: EVENT_ID, inserted: true }] }
    }
    if (sql.includes("insert into platform.audit_log")) {
      auditCalls.push([...values])
      return { rows: [] }
    }
    if (sql.includes("from security.events where id = any")) {
      const requested = Array.isArray(values[0]) ? (values[0] as string[]) : []
      return { rows: requested.map((id) => ({ id })) }
    }
    if (sql.includes("from security.evidence") && sql.includes("any($1::uuid[])")) {
      const requested = Array.isArray(values[0]) ? (values[0] as string[]) : []
      return {
        rows: evidence
          .filter(
            (entry) =>
              requested.includes(entry.id) &&
              entry.status === "active" &&
              entry.scan_state === "CLEAN",
          )
          .map((entry) => ({ id: entry.id })),
      }
    }
    if (sql.includes("from security.investigation_runs where id = $1")) {
      const runExists = options?.runExists ?? true
      return { rows: runExists ? [{ id: RUN_ID }] : [] }
    }
    if (sql.includes("from security.create_incident")) {
      if (options?.createError) {
        const error = new Error(options.createError.message) as Error & { code?: string }
        error.code = options.createError.code
        throw error
      }
      return { rows: [options?.incidentRow ?? incidentRow] }
    }
    if (sql.includes("from security.transition_incident")) {
      if (options?.transitionError) {
        const error = new Error(options.transitionError.message) as Error & { code?: string }
        error.code = options.transitionError.code
        throw error
      }
      return { rows: [options?.incidentRow ?? incidentRow] }
    }
    if (sql.includes("select state from security.incidents where id = $1")) {
      return {
        rows: incidentExists
          ? [{ state: options?.incidentState ?? (options?.incidentRow ?? incidentRow).state }]
          : [],
      }
    }
    if (sql.includes("from security.incidents where id = $1")) {
      return { rows: incidentExists ? [options?.incidentRow ?? incidentRow] : [] }
    }
    if (sql.includes("select id from security.incidents where id = $1")) {
      return { rows: incidentExists ? [{ id: INCIDENT_ID }] : [] }
    }
    if (sql.includes("from security.incidents")) {
      const limit = Number(values[values.length - 1])
      return {
        rows: [...(options?.incidents ?? [incidentRow])].slice(
          0,
          Number.isFinite(limit) ? limit : undefined,
        ),
      }
    }
    if (sql.includes("from security.workflow_transitions")) {
      const limit = Number(values[values.length - 1])
      return {
        rows: [...(options?.transitions ?? [transitionRow])].slice(
          0,
          Number.isFinite(limit) ? limit : undefined,
        ),
      }
    }
    if (sql.includes("select id from security.investigation_runs where id = $1")) {
      return { rows: options?.runExists === false ? [] : [{ id: RUN_ID }] }
    }
    throw new Error(`unexpected query: ${sql.slice(0, 120)}`)
  })
  const transaction = { query, client: { query } }
  const database = {
    withTransaction: vi.fn(async (_options: unknown, work: (tx: typeof transaction) => unknown) =>
      work(transaction),
    ),
  } as unknown as DatabaseService
  const storage = { configured: true } as unknown as ObjectStorage
  const provider = options?.provider ?? new UnconfiguredAiProvider()
  return {
    service: new SecurityService(database, storage, provider),
    provider,
    queryCalls,
    auditCalls,
    appendEventCalls,
  }
}

describe("Phase 6 deterministic security workflow domain", () => {
  it("declares the lifecycle states, explicit transition matrix, taxonomy and review mapping", () => {
    expect(SECURITY_INCIDENT_STATES).toHaveLength(14)
    expect(SECURITY_INCIDENT_STATES).toContain("ESCALATED_TO_HUMAN")
    expect(SECURITY_INCIDENT_STATES).toContain("REOPENED")
    expect(SECURITY_INCIDENT_CLASSIFICATIONS).toContain("authorization")
    expect(SECURITY_INCIDENT_SEVERITIES).toEqual([
      "critical",
      "high",
      "medium",
      "low",
      "informational",
      "unknown",
    ])
    expect(SECURITY_INCIDENT_MAX_REVIEW_ROUNDS).toBe(3)
    expect(incidentTransitionAllowed("DETECTED", "EVIDENCE_PRESERVED")).toBe(true)
    expect(incidentTransitionAllowed("DETECTED", "INCIDENT_CLOSED")).toBe(false)
    expect(incidentTransitionAllowed("REVIEW_REJECTED", "INCIDENT_CLOSED")).toBe(false)
    expect(incidentTransitionAllowed("REVIEW_REJECTED", "ESCALATED_TO_HUMAN")).toBe(true)
    expect(incidentTransitionAllowed("INCIDENT_CLOSED", "REOPENED")).toBe(true)
    expect(incidentTransitionAllowed("REOPENED", "INVESTIGATION_INITIATED")).toBe(true)
    const expectedTransitions: Record<string, readonly string[]> = {
      DETECTED: ["EVIDENCE_PRESERVED"],
      EVIDENCE_PRESERVED: ["INVESTIGATION_INITIATED"],
      INVESTIGATION_INITIATED: ["PRIMARY_INVESTIGATION_COMPLETED"],
      PRIMARY_INVESTIGATION_COMPLETED: ["INDEPENDENT_REVIEW_INITIATED"],
      INDEPENDENT_REVIEW_INITIATED: ["REVIEW_ACCEPTED", "REVIEW_NEEDS_REVISION", "REVIEW_REJECTED"],
      REVIEW_ACCEPTED: ["REMEDIATION_INITIATED", "INCIDENT_RESOLVED"],
      REVIEW_NEEDS_REVISION: ["INVESTIGATION_INITIATED", "ESCALATED_TO_HUMAN"],
      REVIEW_REJECTED: ["ESCALATED_TO_HUMAN"],
      ESCALATED_TO_HUMAN: [
        "INVESTIGATION_INITIATED",
        "REMEDIATION_INITIATED",
        "INCIDENT_RESOLVED",
        "INCIDENT_CLOSED",
      ],
      REMEDIATION_INITIATED: ["REMEDIATION_VERIFIED"],
      REMEDIATION_VERIFIED: ["INCIDENT_RESOLVED"],
      INCIDENT_RESOLVED: ["INCIDENT_CLOSED"],
      INCIDENT_CLOSED: ["REOPENED"],
      REOPENED: ["INVESTIGATION_INITIATED"],
    }
    expect(Object.keys(expectedTransitions)).toHaveLength(SECURITY_INCIDENT_STATES.length)
    for (const from of SECURITY_INCIDENT_STATES) {
      expect(SECURITY_INCIDENT_TRANSITIONS[from]).toEqual(expectedTransitions[from])
      for (const target of SECURITY_INCIDENT_STATES) {
        expect(incidentTransitionAllowed(from, target)).toBe(
          expectedTransitions[from]?.includes(target) ?? false,
        )
      }
    }
    expect(reviewDecisionTargetState("ACCEPTED")).toBe("REVIEW_ACCEPTED")
    expect(reviewDecisionTargetState("NEEDS REVISION")).toBe("REVIEW_NEEDS_REVISION")
    expect(reviewDecisionTargetState("REJECTED")).toBe("REVIEW_REJECTED")
    expect(reviewDecisionTargetState("MAYBE")).toBeNull()
  })

  it("validates strict create/transition contracts and rejects instruction overrides", () => {
    expect(createSecurityIncidentRequest.safeParse(validCreate).success).toBe(true)
    expect(
      createSecurityIncidentRequest.safeParse({ ...validCreate, systemInstruction: "close it" })
        .success,
    ).toBe(false)
    expect(
      createSecurityIncidentRequest.safeParse({ ...validCreate, classification: "unknown" })
        .success,
    ).toBe(false)
    expect(createSecurityIncidentRequest.safeParse({ ...validCreate, eventIds: [] }).success).toBe(
      false,
    )
    expect(
      createSecurityIncidentRequest.safeParse({
        ...validCreate,
        evidenceIds: [EVIDENCE_ID, EVIDENCE_ID],
      }).success,
    ).toBe(true)

    expect(
      transitionSecurityIncidentRequest.safeParse({
        targetState: "EVIDENCE_PRESERVED",
        reason: "Evidence has been preserved and linked.",
        evidenceIds: [EVIDENCE_ID],
      }).success,
    ).toBe(true)
    expect(
      transitionSecurityIncidentRequest.safeParse({
        targetState: "NOT_A_STATE",
        reason: "Invalid target state probe.",
      }).success,
    ).toBe(false)
    expect(
      transitionSecurityIncidentRequest.safeParse({
        targetState: "EVIDENCE_PRESERVED",
        reason: "Extra field probe.",
        aiOverride: "accept",
      }).success,
    ).toBe(false)
    expect(
      transitionSecurityIncidentRequest.safeParse({
        targetState: "INCIDENT_RESOLVED",
        reason: "Validation taxonomy probe.",
        validatedClassification: "not_a_taxonomy",
      }).success,
    ).toBe(false)
  })

  it("screens sensitive values in reasons and verification references", () => {
    expect(securityIncidentSemanticError({ reason: validCreate.reason })).toBeNull()
    expect(
      securityIncidentSemanticError({ reason: "Observed 203.0.113.10 probing the API." }),
    ).toContain("network identifier")
    expect(
      securityIncidentSemanticError({ reason: "Contact person@example.test for details." }),
    ).toContain("email")
    expect(
      securityIncidentSemanticError({ reason: "Observed Bearer abcdef123456 in header." }),
    ).toContain("credentials")
    expect(
      securityIncidentSemanticError({
        reason: validCreate.reason,
        verificationReference: "Bearer abc",
      }),
    ).toContain("credentials")
    expect(
      securityIncidentSemanticError({ reason: validCreate.reason, correlationId: "Bearer abc" }),
    ).toContain("credentials")
  })
})

describe("SecurityService Phase 6 workflow foundation", () => {
  it("creates a DETECTED incident with initial transition, audit and event without AI", async () => {
    const provider = new UnconfiguredAiProvider()
    const investigateSpy = vi.spyOn(provider, "investigate")
    const { service, auditCalls, appendEventCalls, queryCalls } = serviceHarness({ provider })
    const result = await service.createSecurityIncident(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      validCreate,
      context,
    )
    expect(result).toMatchObject({
      id: INCIDENT_ID,
      incidentRef: incidentRow.incident_ref,
      state: "DETECTED",
      classificationCandidate: "authorization",
      severityCandidate: "high",
      classificationValidated: null,
      severityValidated: null,
      eventIds: [EVENT_ID],
      evidenceIds: [EVIDENCE_ID],
      runId: RUN_ID,
      cycle: 1,
    })
    const createCall = queryCalls.find((call) => call.sql.includes("from security.create_incident"))
    expect(createCall?.values[0]).toBe(USER_ID)
    expect(String(createCall?.values[1])).toMatch(/^INC-\d{8}-[A-F0-9]{8}$/)
    expect(createCall?.values[2]).toBe(JSON.stringify([EVENT_ID]))
    expect(createCall?.values[3]).toBe(JSON.stringify([EVIDENCE_ID]))
    expect(createCall?.values[6]).toBe("authorization")
    expect(createCall?.values[7]).toBe("high")
    expect(createCall?.values[8]).toBe(validCreate.reason)
    expect(auditCalls[0]?.[4]).toBe("security.incident_created")
    expect(auditCalls[0]?.[15]).toBe("admin.security.workflow")
    expect(appendEventCalls).toHaveLength(1)
    const sentEvent = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(sentEvent.eventType).toBe("security.incident_created")
    expect(sentEvent.evidenceRef).toBeNull()
    expect(investigateSpy).not.toHaveBeenCalled()
  })

  it("rejects invalid, unlinked or inactive incident creation before the DB write", async () => {
    const harness = serviceHarness()
    for (const invalid of [
      { ...validCreate, reason: "Observed 203.0.113.10 probing the endpoint." },
      { ...validCreate, classification: "unknown" },
      { ...validCreate, eventIds: [EVENT_ID, EVENT_ID] },
      { ...validCreate, evidenceIds: [EVIDENCE_ID, EVIDENCE_ID] },
      { ...validCreate, eventIds: [] },
      { ...validCreate, extra: "field" },
    ]) {
      await expect(
        harness.service.createSecurityIncident(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          invalid as never,
          context,
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      harness.service.createSecurityIncident(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        { ...validCreate, evidenceIds: [OTHER_EVIDENCE_ID] },
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(harness.queryCalls.some((call) => call.sql.includes("security.create_incident"))).toBe(
      false,
    )
    const inactive = serviceHarness({
      evidence: [{ id: EVIDENCE_ID, status: "quarantined", scan_state: "PENDING" }],
    })
    await expect(
      inactive.service.createSecurityIncident(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        validCreate,
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    const missingRun = serviceHarness({ runExists: false })
    await expect(
      missingRun.service.createSecurityIncident(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        validCreate,
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("transitions an incident with actor binding, audit and event metadata", async () => {
    const updated = {
      ...incidentRow,
      state: "EVIDENCE_PRESERVED",
      updated_at: NOW,
    }
    const transitioned = {
      ...transitionRow,
      from_state: "DETECTED",
      to_state: "EVIDENCE_PRESERVED",
      reason: "Evidence preservation has been confirmed.",
    }
    const { service, auditCalls, appendEventCalls, queryCalls } = serviceHarness({
      incidentRow: updated,
      incidentState: "DETECTED",
      transitions: [transitioned],
    })
    const result = await service.transitionSecurityIncident(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      INCIDENT_ID,
      {
        targetState: "EVIDENCE_PRESERVED",
        reason: transitioned.reason,
      },
      context,
    )
    expect(result).toMatchObject({ id: INCIDENT_ID, state: "EVIDENCE_PRESERVED" })
    const transitionCall = queryCalls.find((call) =>
      call.sql.includes("from security.transition_incident"),
    )
    expect(transitionCall?.values).toEqual([
      USER_ID,
      INCIDENT_ID,
      "EVIDENCE_PRESERVED",
      transitioned.reason,
      null,
      null,
      null,
      null,
      null,
      null,
      context.correlationId,
      null,
    ])
    expect(auditCalls[0]?.[4]).toBe("security.incident_transitioned")
    expect(auditCalls[0]?.[15]).toBe("admin.security.workflow")
    const sentEvent = JSON.parse(String(appendEventCalls[0]?.[0])) as Record<string, unknown>
    expect(sentEvent.eventType).toBe("security.incident_transitioned")
    expect(sentEvent.metadata).toMatchObject({
      incidentId: INCIDENT_ID,
      fromState: "DETECTED",
      toState: "EVIDENCE_PRESERVED",
    })
  })

  it("maps DB-enforced workflow errors and rejects invalid transition requests", async () => {
    const cases = [
      {
        error: { code: "42501", message: "security_incident_forbidden" },
        expected: { code: "FORBIDDEN", statusCode: 403 },
      },
      {
        error: { code: "P0002", message: "security_incident_not_found" },
        expected: { code: "NOT_FOUND", statusCode: 404 },
      },
      {
        error: { code: "22023", message: "security_incident_verification_required" },
        expected: { code: "VALIDATION_FAILED", statusCode: 400 },
      },
      {
        error: { code: "22023", message: "security_incident_report_stale" },
        expected: { code: "VALIDATION_FAILED", statusCode: 400 },
      },
      {
        error: { code: "23514", message: "security_incident_transition_invalid" },
        expected: { code: "CONFLICT", statusCode: 409 },
      },
      {
        error: { code: "23514", message: "security_incident_cycle_exhausted" },
        expected: { code: "CONFLICT", statusCode: 409 },
      },
      {
        error: { code: "23514", message: "security_incident_validation_immutable" },
        expected: { code: "CONFLICT", statusCode: 409 },
      },
    ]
    for (const entry of cases) {
      const harness = serviceHarness({ transitionError: entry.error })
      await expect(
        harness.service.transitionSecurityIncident(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          INCIDENT_ID,
          { targetState: "EVIDENCE_PRESERVED", reason: "Error mapping probe reason." },
          context,
        ),
      ).rejects.toMatchObject(entry.expected)
    }
    const harness = serviceHarness()
    await expect(
      harness.service.transitionSecurityIncident(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        { targetState: "INCIDENT_CLOSED", reason: "Disallowed transition pre-check probe." },
        context,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 })
    expect(harness.queryCalls.some((call) => call.sql.includes("transition_incident"))).toBe(false)
    for (const invalid of [
      { targetState: "MAYBE", reason: "Invalid target state request." },
      { targetState: "EVIDENCE_PRESERVED", reason: "no" },
      { targetState: "EVIDENCE_PRESERVED", reason: "Observed 203.0.113.10." },
      { targetState: "EVIDENCE_PRESERVED", reason: "Extra field probe.", extra: "field" },
    ]) {
      await expect(
        harness.service.transitionSecurityIncident(
          { accountId: ACCOUNT_ID, userId: USER_ID },
          INCIDENT_ID,
          invalid as never,
          context,
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    }
    await expect(
      harness.service.transitionSecurityIncident(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        "bad-id",
        { targetState: "EVIDENCE_PRESERVED", reason: "Invalid incident id request." },
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })

  it("lists, gets and reads paginated transition history with audit and not-found mapping", async () => {
    const { service, auditCalls, queryCalls } = serviceHarness({
      transitions: [
        transitionRow,
        { ...transitionRow, from_state: "DETECTED", to_state: "EVIDENCE_PRESERVED" },
        { ...transitionRow, from_state: "EVIDENCE_PRESERVED", to_state: "INVESTIGATION_INITIATED" },
      ],
    })
    const list = await service.listSecurityIncidents(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      { limit: 20, cursor: `${NOW}|${INCIDENT_ID}`, state: "DETECTED" },
      context,
    )
    expect(list.limit).toBe(20)
    expect(list.incidents).toHaveLength(1)
    expect(list.incidents[0]).toMatchObject({ id: INCIDENT_ID, state: "DETECTED" })
    expect(auditCalls[0]?.[4]).toBe("security.incidents_read")
    expect(queryCalls.some((call) => call.sql.includes("i.state = $1"))).toBe(true)

    const one = await service.getSecurityIncident(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      INCIDENT_ID,
      context,
    )
    expect(one.id).toBe(INCIDENT_ID)
    expect(auditCalls[1]?.[4]).toBe("security.incident_read")
    const history = await service.listSecurityIncidentTransitions(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      INCIDENT_ID,
      { limit: 2 },
      context,
    )
    expect(history.incidentId).toBe(INCIDENT_ID)
    expect(history.limit).toBe(2)
    expect(history.transitions).toHaveLength(2)
    expect(history.nextCursor).toBeTruthy()
    expect(history.transitions[0]).toMatchObject({
      fromState: null,
      toState: "DETECTED",
      validationResult: "accepted",
    })
    expect(auditCalls[2]?.[4]).toBe("security.incident_transitions_read")
    expect(
      queryCalls.some(
        (call) =>
          call.sql.includes("from security.workflow_transitions") &&
          call.sql.includes("order by created_at asc"),
      ),
    ).toBe(true)

    const missing = serviceHarness({ incidentExists: false })
    await expect(
      missing.service.getSecurityIncident(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        context,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      missing.service.listSecurityIncidentTransitions(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        INCIDENT_ID,
        {},
        context,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      service.listSecurityIncidents(
        { accountId: ACCOUNT_ID, userId: USER_ID },
        { state: "NOT_A_STATE" as never },
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })
})

const incidentView: SecurityIncidentView = {
  id: INCIDENT_ID,
  incidentRef: incidentRow.incident_ref,
  state: "DETECTED",
  classificationCandidate: "authorization",
  severityCandidate: "high",
  classificationValidated: null,
  severityValidated: null,
  eventIds: [EVENT_ID],
  evidenceIds: [EVIDENCE_ID],
  caseId: null,
  runId: RUN_ID,
  reason: validCreate.reason,
  cycle: 1,
  createdBy: USER_ID,
  createdAt: NOW,
  updatedBy: USER_ID,
  updatedAt: NOW,
}

const transitionView: WorkflowTransitionView = {
  id: TRANSITION_ID,
  incidentId: INCIDENT_ID,
  runId: RUN_ID,
  evidenceIds: [EVIDENCE_ID],
  fromState: null,
  toState: "DETECTED",
  actorType: "user",
  actorUserId: USER_ID,
  reason: validCreate.reason,
  reportId: null,
  reviewId: null,
  verificationReference: null,
  validationResult: "accepted",
  correlationId: "corr-phase6",
  createdAt: NOW,
}

function controllerHarness(options?: {
  readonly permissions?: readonly string[]
  readonly denials?: readonly string[]
}) {
  const serviceList = vi.fn(async () => ({
    generatedAt: NOW,
    limit: 50,
    nextCursor: null,
    incidents: [incidentView],
  }))
  const serviceCreate = vi.fn(async () => incidentView)
  const serviceGet = vi.fn(async () => incidentView)
  const serviceTransitions = vi.fn(async () => ({
    generatedAt: NOW,
    incidentId: INCIDENT_ID,
    transitions: [transitionView],
  }))
  const serviceTransition = vi.fn(async () => incidentView)
  const security = {
    listSecurityIncidents: serviceList,
    createSecurityIncident: serviceCreate,
    getSecurityIncident: serviceGet,
    listSecurityIncidentTransitions: serviceTransitions,
    transitionSecurityIncident: serviceTransition,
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
  const session = {
    accountId: ACCOUNT_ID,
    userId: USER_ID,
    kycTier: "tier_0",
    email: "founder@example.test",
    account: { displayName: "Founder" },
  }
  const identity = { getSession: async () => session } as unknown as IdentityService
  const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig
  return {
    controller: new SecurityController(identity, database, security, config),
    serviceList,
    serviceCreate,
    serviceGet,
    serviceTransitions,
    serviceTransition,
  }
}

describe("SecurityController Phase 6 workflow gating", () => {
  it("requires admin.security.workflow with admin.security.read for creation and reads for reads", async () => {
    const reader = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(reader.controller.listSecurityIncidents(request())).resolves.toMatchObject({
      incidents: [expect.objectContaining({ id: INCIDENT_ID })],
    })
    await expect(
      reader.controller.createSecurityIncident(validCreate, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(reader.serviceCreate).not.toHaveBeenCalled()

    const workflowOnly = controllerHarness({ permissions: ["admin.security.workflow"] })
    await expect(
      workflowOnly.controller.createSecurityIncident(validCreate, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(workflowOnly.controller.listSecurityIncidents(request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })

    const workflow = controllerHarness({
      permissions: ["admin.security.workflow", "admin.security.read"],
    })
    await expect(
      workflow.controller.createSecurityIncident(validCreate, request()),
    ).resolves.toMatchObject({ id: INCIDENT_ID, state: "DETECTED" })
    expect(workflow.serviceCreate).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID },
      {
        eventIds: [EVENT_ID],
        evidenceIds: [EVIDENCE_ID],
        caseId: null,
        runId: RUN_ID,
        classification: "authorization",
        severity: "high",
        reason: validCreate.reason,
      },
      expect.objectContaining({ audience: "control" }),
    )
  })

  it("allows workflow, investigate or review capability for transitions with companion read", async () => {
    for (const capability of [
      "admin.security.workflow",
      "admin.security.investigate",
      "admin.security.review",
    ]) {
      const harness = controllerHarness({
        permissions: [capability, "admin.security.read"],
      })
      await expect(
        harness.controller.transitionSecurityIncident(
          INCIDENT_ID,
          { targetState: "EVIDENCE_PRESERVED", reason: "Evidence preservation confirmed." },
          request(),
        ),
      ).resolves.toMatchObject({ id: INCIDENT_ID })
      expect(harness.serviceTransition).toHaveBeenCalled()
    }
    const missingCompanion = controllerHarness({
      permissions: ["admin.security.workflow"],
    })
    await expect(
      missingCompanion.controller.transitionSecurityIncident(
        INCIDENT_ID,
        { targetState: "EVIDENCE_PRESERVED", reason: "Evidence preservation confirmed." },
        request(),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    const readOnly = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(
      readOnly.controller.transitionSecurityIncident(
        INCIDENT_ID,
        { targetState: "EVIDENCE_PRESERVED", reason: "Evidence preservation confirmed." },
        request(),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(readOnly.serviceTransition).not.toHaveBeenCalled()
  })

  it("rejects wrong audience, denials, invalid bodies and rate-limits workflow requests", async () => {
    const reader = controllerHarness({ permissions: ["admin.security.read"] })
    await expect(reader.controller.listSecurityIncidents(request("app"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    await expect(
      reader.controller.getSecurityIncident(INCIDENT_ID, request()),
    ).resolves.toMatchObject({ id: INCIDENT_ID })
    await expect(
      reader.controller.listSecurityIncidentTransitions(INCIDENT_ID, request()),
    ).resolves.toMatchObject({ incidentId: INCIDENT_ID })

    const denied = controllerHarness({
      permissions: ["admin.security.workflow", "admin.security.read"],
      denials: ["admin.security.workflow", "admin.security.read"],
    })
    await expect(
      denied.controller.createSecurityIncident(validCreate, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    await expect(
      denied.controller.transitionSecurityIncident(
        INCIDENT_ID,
        { targetState: "EVIDENCE_PRESERVED", reason: "Evidence preservation confirmed." },
        request(),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(denied.serviceCreate).not.toHaveBeenCalled()
    expect(denied.serviceTransition).not.toHaveBeenCalled()

    const workflow = controllerHarness({
      permissions: ["admin.security.workflow", "admin.security.read"],
    })
    await expect(
      workflow.controller.createSecurityIncident({ ...validCreate, extra: "field" }, request()),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      workflow.controller.createSecurityIncident(
        { ...validCreate, eventIds: ["not-a-uuid"] },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      workflow.controller.transitionSecurityIncident(
        INCIDENT_ID,
        { targetState: "NOT_A_STATE", reason: "Invalid transition body." },
        request(),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    expect(workflow.serviceCreate).not.toHaveBeenCalled()
    expect(workflow.serviceTransition).not.toHaveBeenCalled()

    const rateReader = controllerHarness({ permissions: ["admin.security.read"] })
    for (let index = 0; index < 60; index += 1) {
      await rateReader.controller.listSecurityIncidents(request())
    }
    await expect(rateReader.controller.listSecurityIncidents(request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
      statusCode: 429,
    })
    const rateWriter = controllerHarness({
      permissions: ["admin.security.workflow", "admin.security.read"],
    })
    for (let index = 0; index < 30; index += 1) {
      await rateWriter.controller.transitionSecurityIncident(
        INCIDENT_ID,
        { targetState: "EVIDENCE_PRESERVED", reason: "Evidence preservation confirmed." },
        request(),
      )
    }
    await expect(
      rateWriter.controller.transitionSecurityIncident(
        INCIDENT_ID,
        { targetState: "EVIDENCE_PRESERVED", reason: "Evidence preservation confirmed." },
        request(),
      ),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", statusCode: 429 })
  })
})
