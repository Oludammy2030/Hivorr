import { describe, expect, it, vi } from "vitest"

import { engineeringOverviewResponse } from "../server/src/contracts/schemas"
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
    const { database } = fakeDatabase()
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
    expect(engineeringOverviewResponse.parse(result)).toBeTruthy()
  })
})
