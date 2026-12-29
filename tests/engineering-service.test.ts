import { describe, expect, it, vi } from "vitest"

import { ApiError } from "../server/src/common/errors"
import {
  createEngineeringDecisionRequest,
  engineeringOverviewResponse,
} from "../server/src/contracts/schemas"
import type { DatabaseService } from "../server/src/db/database.service"
import { EngineeringService } from "../server/src/modules/engineering"

function componentRows() {
  return [
    {
      id: "c1",
      component_key: "npm:example",
      name: "example",
      category: "library",
      owner_name: "Founder",
      criticality: "unknown",
      exposure: "unknown",
      lifecycle_status: "unknown",
      environment: "production",
      ecosystem: "npm",
      installed_version: "1.0.0",
      latest_version: "2.0.0",
      release_url: "https://www.npmjs.com/package/example/v/2.0.0",
      notes_url: null,
      latest_fetched_at: "2026-12-26T00:00:00.000Z",
      advisory_count: 1,
      last_seen_at: "2026-12-26T00:00:00.000Z",
    },
    {
      id: "c2",
      component_key: "npm:current",
      name: "current",
      category: "library",
      owner_name: "Founder",
      criticality: "high",
      exposure: "internet_facing",
      lifecycle_status: "supported",
      environment: "production",
      ecosystem: "npm",
      installed_version: "3.0.0",
      latest_version: "3.0.0",
      release_url: null,
      notes_url: null,
      latest_fetched_at: null,
      advisory_count: 0,
      last_seen_at: "2026-12-26T00:00:00.000Z",
    },
    {
      id: "c3",
      component_key: "npm:odd",
      name: "odd",
      category: "library",
      owner_name: "Founder",
      criticality: "unknown",
      exposure: "unknown",
      lifecycle_status: "unknown",
      environment: "staging",
      ecosystem: "npm",
      installed_version: "workspace:*",
      latest_version: "1.0.0",
      release_url: null,
      notes_url: null,
      latest_fetched_at: null,
      advisory_count: 0,
      last_seen_at: null,
    },
  ]
}

function advisoryRows() {
  return [
    {
      id: "ca1",
      component_name: "example",
      environment: "production, staging",
      installed_version: "1.0.0",
      advisory_id: "GHSA-active",
      summary: "Active advisory",
      severity: "high",
      match_status: "affected",
      affected_range: "introduced 0",
      fixed_version: "2.0.0",
      withdrawn_at: null,
      references_urls: ["https://example.test/advisory"],
      fetched_at: "2026-12-26T00:00:00.000Z",
      last_seen_at: "2026-12-26T00:00:00.000Z",
    },
    {
      id: "ca2",
      component_name: "example",
      environment: "production",
      installed_version: "1.0.0",
      advisory_id: "GHSA-withdrawn",
      summary: "Withdrawn advisory",
      severity: "critical",
      match_status: "withdrawn",
      affected_range: "introduced 0",
      fixed_version: null,
      withdrawn_at: "2026-11-18T15:38:56.000Z",
      references_urls: [],
      fetched_at: "2026-12-26T00:00:00.000Z",
      last_seen_at: "2026-12-26T00:00:00.000Z",
    },
  ]
}

function decisionRows() {
  return [
    {
      id: "d1",
      approval_request_id: "ar1",
      reference: "APR-TEST12345",
      action_type: "engineering.risk_acceptance",
      component_id: "c1",
      component_name: "example",
      component_key: "npm:example",
      installed_version: "1.0.0",
      target_version: null,
      advisory_id: "adv1",
      advisory_code: "GHSA-active",
      status: "pending",
      rationale: "Temporary acceptance pending remediation",
      requester_user_id: "u1",
      requester_name: "Founder",
      requester_email: "founder@example.test",
      requested_at: "2026-12-26T00:00:00.000Z",
      decided_at: null,
      decider_name: null,
      decision_reason: null,
      evidence: {
        component: {
          id: "c1",
          key: "npm:example",
          name: "example",
          category: "library",
          criticality: "unknown",
          lifecycleStatus: "unknown",
        },
        installed: { version: "1.0.0", environments: ["production"] },
        latestRelease: null,
        advisory: {
          id: "GHSA-active",
          severity: "high",
          summary: "Active advisory",
          withdrawnAt: null,
          fixedVersion: "2.0.0",
        },
        capturedAt: "2026-12-26T00:00:00.000Z",
      },
    },
  ]
}

function releaseEvidenceRows() {
  return [
    {
      id: "ev1",
      repository: "Oludammy2030/Hivorr",
      release_sha: "a".repeat(40),
      environment: "staging",
      evidence_type: "staging_verification",
      source_id: "run:123",
      fingerprint: "b".repeat(64),
      status: "success",
      title: "Staging verification succeeded: aaaaaaa",
      summary: "Staging deployment gate run #7 succeeded from staging.",
      url: "https://github.com/Oludammy2030/Hivorr/actions/runs/123",
      occurred_at: "2026-12-26T00:00:00.000Z",
      captured_at: "2026-12-26T00:05:00.000Z",
      payload: { runId: "123" },
    },
    {
      id: "ev2",
      repository: "Oludammy2030/Hivorr",
      release_sha: "a".repeat(40),
      environment: "release",
      evidence_type: "founder_approval",
      source_id: "issue:12:comment:456",
      fingerprint: "c".repeat(64),
      status: "approved",
      title: "Founder approval snapshot for aaaaaaa",
      summary: "Point-in-time snapshot of a founder approval comment.",
      url: "https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-456",
      occurred_at: "2026-12-26T01:00:00.000Z",
      captured_at: "2026-12-26T01:05:00.000Z",
      payload: { issueNumber: 12 },
    },
  ]
}

function fakeDatabase() {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("as advisory_total")) {
      return { rows: [{ advisory_total: 2, critical_or_high: 1, components_with_advisories: 1 }] }
    }
    if (sql.includes("string_agg(distinct i.environment")) {
      return { rows: advisoryRows() }
    }
    if (sql.includes("from engineering.list_decisions")) {
      return { rows: decisionRows() }
    }
    if (sql.includes("from engineering.release_evidence")) {
      return { rows: releaseEvidenceRows() }
    }
    if (sql.includes("from engineering.components c")) return { rows: componentRows() }
    if (sql.includes("from engineering.source_states")) {
      return {
        rows: [
          {
            source: "osv",
            status: "healthy",
            last_attempt_at: "2026-12-26T00:00:00.000Z",
            last_success_at: "2026-12-26T00:00:00.000Z",
            last_error_code: null,
            consecutive_failures: 0,
          },
        ],
      }
    }
    if (sql.includes("from engineering.source_sync_runs")) {
      return {
        rows: [
          {
            id: "run1",
            source: "osv",
            status: "succeeded",
            started_at: "2026-12-26T00:00:00.000Z",
            finished_at: "2026-12-26T00:00:01.000Z",
            records_observed: 2,
            error_code: null,
          },
        ],
      }
    }
    if (sql.includes("from engineering.job_leases")) {
      return {
        rows: [
          {
            job_key: "osv_advisories",
            next_run_at: "2026-12-26T04:00:00.000Z",
            lease_owner: null,
            lease_until: null,
            last_run_at: "2026-12-26T00:00:00.000Z",
            last_status: "succeeded",
            last_error_code: null,
          },
        ],
      }
    }
    throw new Error(`unexpected query: ${sql.slice(0, 60)}`)
  })
  const database = {
    withTransaction: vi.fn(async (_options: unknown, work: (tx: unknown) => Promise<unknown>) =>
      work({ query }),
    ),
  }
  return { database: database as unknown as DatabaseService, query }
}

describe("EngineeringService.overview", () => {
  it("maps inventory, advisory and health rows truthfully and matches the response contract", async () => {
    const { database, query } = fakeDatabase()
    const service = new EngineeringService(database)
    const result = await service.overview({ accountId: "a", userId: "u" })

    expect(result.components).toHaveLength(3)
    expect(result.components[0]).toMatchObject({
      componentKey: "npm:example",
      updateAvailable: true,
      advisoryCount: 1,
    })
    expect(result.components[1].updateAvailable).toBe(false)
    expect(result.components[2].updateAvailable).toBeNull()
    expect(result.advisories).toHaveLength(2)
    expect(result.advisories[0]).toMatchObject({
      advisoryId: "GHSA-active",
      environment: "production, staging",
      matchStatus: "affected",
    })
    expect(result.advisories[1]).toMatchObject({
      advisoryId: "GHSA-withdrawn",
      matchStatus: "withdrawn",
      withdrawnAt: "2026-11-18T15:38:56.000Z",
    })
    expect(result.summary).toMatchObject({
      totalComponents: 3,
      installedComponents: 3,
      componentsWithUpdates: 1,
      componentsWithUnknownUpdateState: 1,
      componentsWithAdvisories: 1,
      criticalOrHighAdvisories: 1,
      unhealthySources: 0,
    })
    expect(result.advisoryTotal).toBe(2)
    expect(result.decisions).toHaveLength(1)
    expect(result.decisions[0]).toMatchObject({
      reference: "APR-TEST12345",
      actionType: "engineering.risk_acceptance",
      status: "pending",
      advisoryCode: "GHSA-active",
    })
    expect(result.decisions[0].evidence.advisory?.fixedVersion).toBe("2.0.0")
    expect(result.releaseEvidence).toHaveLength(2)
    expect(result.releaseEvidence?.[0]).toMatchObject({
      repository: "Oludammy2030/Hivorr",
      releaseSha: "a".repeat(40),
      environment: "staging",
      evidenceType: "staging_verification",
      status: "success",
      payload: { runId: "123" },
    })
    expect(result.releaseEvidence?.[1]).toMatchObject({
      environment: "release",
      evidenceType: "founder_approval",
      status: "approved",
    })
    const releaseEvidenceQuery = query.mock.calls
      .map(([sql]) => sql)
      .find((sql) => sql.includes("from engineering.release_evidence"))
    expect(releaseEvidenceQuery).toContain("order by captured_at desc, id desc")
    expect(releaseEvidenceQuery).toContain("limit 200")
    expect(engineeringOverviewResponse.parse(result)).toBeTruthy()
  })
})

const context = {
  audience: "control",
  environment: "staging",
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "engineering-decision-test",
} as const

function decisionHarness(
  outcome: {
    readonly rows?: unknown[]
    readonly error?: { readonly code: string; readonly message: string }
  } = {},
) {
  const calls: { readonly sql: string; readonly params: readonly unknown[] | undefined }[] = []
  const query = vi.fn(async (sql: string, params?: readonly unknown[]) => {
    calls.push({ sql, params })
    if (sql.includes("insert into platform.audit_log")) return { rows: [] }
    if (outcome.error) {
      throw Object.assign(new Error(outcome.error.message), { code: outcome.error.code })
    }
    return { rows: outcome.rows ?? [] }
  })
  const database = {
    withTransaction: vi.fn(
      async (
        _options: unknown,
        work: (transaction: {
          query: typeof query
          client: { query: typeof query }
        }) => Promise<unknown>,
      ) => work({ query, client: { query } }),
    ),
  } as unknown as DatabaseService
  return { service: new EngineeringService(database), calls, query }
}

describe("EngineeringService decision workflow", () => {
  it("passes the advisory code server-side and audits a decision request", async () => {
    const row = decisionRows()[0]
    const { service, calls } = decisionHarness({ rows: [row] })
    const result = await service.requestDecision({
      accountId: "a1",
      userId: "u1",
      actionType: "engineering.risk_acceptance",
      componentId: "c1",
      installedVersion: "1.0.0",
      advisoryCode: "GHSA-active",
      rationale: "Temporary acceptance pending remediation",
      context,
    })

    expect(result).toMatchObject({
      reference: "APR-TEST12345",
      actionType: "engineering.risk_acceptance",
      advisoryCode: "GHSA-active",
      status: "pending",
    })
    expect(calls[0].sql).toContain("from engineering.request_decision($1, $2, $3, $4, $5, $6, $7)")
    expect(calls[0].params).toEqual([
      "u1",
      "engineering.risk_acceptance",
      "c1",
      "1.0.0",
      null,
      "GHSA-active",
      "Temporary acceptance pending remediation",
    ])
    const audit = calls.find((call) => call.sql.includes("insert into platform.audit_log"))
    expect(audit?.params?.[1]).toBe("u1")
    expect(audit?.params?.[4]).toBe("engineering.decision_requested")
    expect(audit?.params?.[5]).toBe("engineering_component")
    expect(audit?.params?.[6]).toBe("c1")
    expect(JSON.parse(String(audit?.params?.[8]))).toMatchObject({
      decisionId: "d1",
      approvalRequestId: "ar1",
      reference: "APR-TEST12345",
      advisoryCode: "GHSA-active",
    })
    expect(audit?.params?.[13]).toBe("Temporary acceptance pending remediation")
    expect(audit?.params?.[15]).toBe("admin.engineering.request")
  })

  it("returns the decided row without a read lookup and audits approval or rejection", async () => {
    for (const outcome of ["approve", "reject"] as const) {
      const row = {
        ...decisionRows()[0],
        status: outcome === "approve" ? "approved" : "rejected",
        decided_at: "2026-12-26T01:00:00.000Z",
        decider_name: "Approver",
        decision_reason: `Reviewed and ${outcome === "approve" ? "accepted" : "rejected"} after review`,
      }
      const { service, calls } = decisionHarness({ rows: [row] })
      const result = await service.decideDecision({
        accountId: "a1",
        userId: "approver-1",
        approvalRequestId: "ar1",
        decision: outcome,
        reason: row.decision_reason,
        context,
      })

      expect(result).toMatchObject({
        reference: "APR-TEST12345",
        status: outcome === "approve" ? "approved" : "rejected",
        deciderName: "Approver",
      })
      expect(calls[0].sql).toContain("from engineering.decide_decision($1, $2, $3, $4)")
      expect(calls[0].params).toEqual(["approver-1", "ar1", outcome, row.decision_reason])
      expect(calls.some((call) => call.sql.includes("engineering.get_decision"))).toBe(false)
      const audit = calls.find((call) => call.sql.includes("insert into platform.audit_log"))
      expect(audit?.params?.[4]).toBe(
        outcome === "approve" ? "engineering.decision_approved" : "engineering.decision_rejected",
      )
      expect(audit?.params?.[6]).toBe("c1")
      expect(audit?.params?.[15]).toBe("admin.engineering.decide")
    }
  })

  it("maps database refusals and validation failures to stable API errors", async () => {
    const cases: readonly {
      readonly input: { readonly code: string; readonly message: string }
      readonly code: string
      readonly status: number
      readonly message: string
    }[] = [
      {
        input: { code: "42501", message: "approval_self_decision_forbidden" },
        code: "FORBIDDEN",
        status: 403,
        message: "cannot decide your own",
      },
      {
        input: { code: "42501", message: "engineering_decision_request_forbidden" },
        code: "FORBIDDEN",
        status: 403,
        message: "request engineering decisions",
      },
      {
        input: { code: "42501", message: "approval_action_permission_required" },
        code: "FORBIDDEN",
        status: 403,
        message: "decide this engineering decision",
      },
      {
        input: { code: "P0002", message: "engineering_decision_advisory_not_found" },
        code: "NOT_FOUND",
        status: 404,
        message: "advisory was not found",
      },
      {
        input: { code: "P0002", message: "engineering_decision_component_not_found" },
        code: "NOT_FOUND",
        status: 404,
        message: "component was not found",
      },
      {
        input: { code: "P0002", message: "approval_not_found" },
        code: "NOT_FOUND",
        status: 404,
        message: "request was not found",
      },
      {
        input: { code: "23505", message: "engineering_decision_pending" },
        code: "CONFLICT",
        status: 409,
        message: "pending engineering decision already exists",
      },
      {
        input: { code: "23514", message: "approval_already_decided" },
        code: "CONFLICT",
        status: 409,
        message: "already been decided",
      },
      {
        input: { code: "23514", message: "decisions_evidence_check" },
        code: "CONFLICT",
        status: 409,
        message: "data integrity check",
      },
      {
        input: { code: "22023", message: "engineering_decision_immutable" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "record cannot be changed",
      },
      {
        input: { code: "22023", message: "engineering_decision_advisory_not_allowed" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "cannot be attached to an update decision",
      },
      {
        input: { code: "22023", message: "engineering_decision_advisory_withdrawn" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "withdrawn advisory",
      },
      {
        input: { code: "22023", message: "engineering_decision_advisory_match_unknown" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "match state is unknown",
      },
      {
        input: { code: "22023", message: "engineering_decision_advisory_not_linked" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "not linked to the current installed component version",
      },
      {
        input: { code: "22023", message: "engineering_decision_version_not_current" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "installed version is not current",
      },
      {
        input: { code: "22023", message: "engineering_decision_target_version_required" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "target version is required",
      },
      {
        input: { code: "22023", message: "engineering_decision_target_not_allowed" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "target version is not allowed",
      },
      {
        input: { code: "22023", message: "engineering_decision_advisory_required" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "advisory is required",
      },
      {
        input: { code: "22023", message: "engineering_decision_rationale_required" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "rationale of at least five characters",
      },
      {
        input: { code: "22023", message: "engineering_decision_action_unsupported" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "action is not supported",
      },
      {
        input: { code: "22P02", message: "invalid input syntax for type uuid" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "id is not valid",
      },
    ]

    for (const testCase of cases) {
      const { service, calls } = decisionHarness({ error: testCase.input })
      let failure: unknown
      try {
        await service.requestDecision({
          accountId: "a1",
          userId: "u1",
          actionType: "engineering.risk_acceptance",
          componentId: "c1",
          installedVersion: "1.0.0",
          advisoryCode: "GHSA-active",
          rationale: "Temporary acceptance pending remediation",
          context,
        })
      } catch (error) {
        failure = error
      }
      expect(failure, String((testCase.input as { message?: string }).message)).toBeInstanceOf(
        ApiError,
      )
      expect(failure).toMatchObject({
        code: testCase.code,
        statusCode: testCase.status,
      })
      expect((failure as ApiError).message).toContain(testCase.message)
      expect(calls.some((call) => call.sql.includes("insert into platform.audit_log"))).toBe(false)
    }
  })

  it("maps decideDecision failures and passes unmapped errors through", async () => {
    const cases: readonly {
      readonly input: { readonly code: string; readonly message: string }
      readonly code: string
      readonly status: number
      readonly message: string
    }[] = [
      {
        input: { code: "42501", message: "approval_self_decision_forbidden" },
        code: "FORBIDDEN",
        status: 403,
        message: "cannot decide your own",
      },
      {
        input: { code: "23514", message: "approval_already_decided" },
        code: "CONFLICT",
        status: 409,
        message: "already been decided",
      },
      {
        input: { code: "P0002", message: "engineering_decision_missing" },
        code: "NOT_FOUND",
        status: 404,
        message: "request was not found",
      },
      {
        input: { code: "22023", message: "engineering_decision_action_unsupported" },
        code: "VALIDATION_FAILED",
        status: 400,
        message: "action is not supported",
      },
    ]

    for (const testCase of cases) {
      const { service, calls } = decisionHarness({ error: testCase.input })
      let failure: unknown
      try {
        await service.decideDecision({
          accountId: "a1",
          userId: "approver-1",
          approvalRequestId: "ar1",
          decision: "approve",
          reason: "Reviewed and accepted after review",
          context,
        })
      } catch (error) {
        failure = error
      }
      expect(failure).toBeInstanceOf(ApiError)
      expect(failure).toMatchObject({ code: testCase.code, statusCode: testCase.status })
      expect((failure as ApiError).message).toContain(testCase.message)
      expect(calls.some((call) => call.sql.includes("insert into platform.audit_log"))).toBe(false)
    }

    const { service } = decisionHarness({
      error: { code: "XX000", message: "unexpected database failure" },
    })
    let passthrough: unknown
    try {
      await service.decideDecision({
        accountId: "a1",
        userId: "approver-1",
        approvalRequestId: "ar1",
        decision: "reject",
        reason: "Reviewed and rejected after review",
        context,
      })
    } catch (error) {
      passthrough = error
    }
    expect(passthrough).toBeInstanceOf(Error)
    expect(passthrough).not.toBeInstanceOf(ApiError)
    expect((passthrough as Error).message).toBe("unexpected database failure")
  })
})

describe("engineering decision request contract", () => {
  const valid = {
    actionType: "engineering.risk_acceptance" as const,
    componentId: "01900000-0000-7000-8000-000000000001",
    installedVersion: "1.0.0",
    advisoryCode: "GHSA-active",
    rationale: "Temporary acceptance pending remediation",
  }

  it("accepts advisoryCode and rejects legacy or client-supplied evidence fields", () => {
    expect(createEngineeringDecisionRequest.safeParse(valid).success).toBe(true)
    expect(
      createEngineeringDecisionRequest.safeParse({
        ...valid,
        advisoryCode: undefined,
        advisoryId: "GHSA-active",
      }).success,
    ).toBe(false)
    expect(
      createEngineeringDecisionRequest.safeParse({ ...valid, evidence: { forged: true } }).success,
    ).toBe(false)
  })

  it("enforces action-specific target and advisory fields", () => {
    const update = {
      ...valid,
      actionType: "engineering.update_decision" as const,
      targetVersion: "2.0.0",
      advisoryCode: undefined,
    }
    expect(createEngineeringDecisionRequest.safeParse(update).success).toBe(true)
    expect(
      createEngineeringDecisionRequest.safeParse({ ...update, targetVersion: undefined }).success,
    ).toBe(false)
    expect(
      createEngineeringDecisionRequest.safeParse({ ...update, advisoryCode: "GHSA-active" })
        .success,
    ).toBe(false)
    expect(
      createEngineeringDecisionRequest.safeParse({ ...valid, advisoryCode: undefined }).success,
    ).toBe(false)
    expect(
      createEngineeringDecisionRequest.safeParse({ ...valid, targetVersion: "2.0.0" }).success,
    ).toBe(false)
  })
})
