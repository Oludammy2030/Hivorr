import type { FastifyRequest } from "fastify"
import { describe, expect, it, vi } from "vitest"

import { EngineeringController } from "../server/src/api/engineering.controller"
import type { ApiConfig } from "../server/src/config"
import type { DatabaseService } from "../server/src/db/database.service"
import type { EngineeringOverviewView, EngineeringService } from "../server/src/modules/engineering"
import type { IdentityService } from "../server/src/modules/identity"

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const NOW = "2026-12-26T00:00:00.000Z"

function request(audience: "control" | "app" = "control"): FastifyRequest {
  const cookie = audience === "control" ? "__Host-hivorr_control_sid" : "__Host-hivorr_app_sid"
  return {
    audience,
    headers: {},
    cookies: { [cookie]: "session-token" },
    query: {},
    id: "request-1",
    correlationId: "request-1",
    ip: "127.0.0.1",
    url: "/v1/control/engineering/overview",
    method: "GET",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as FastifyRequest
}

const session = {
  accountId: ACCOUNT_ID,
  userId: USER_ID,
  kycTier: "tier_0",
  email: "founder@example.test",
  account: { displayName: "Founder" },
}
const identity = { getSession: async () => session } as unknown as IdentityService
const config = { environment: "staging", logLevel: "silent" } as unknown as ApiConfig

const overview = {
  generatedAt: NOW,
  summary: {
    totalComponents: 0,
    installedComponents: 0,
    componentsWithUpdates: 0,
    componentsWithUnknownUpdateState: 0,
    componentsWithAdvisories: 0,
    criticalOrHighAdvisories: 0,
    unhealthySources: 0,
  },
  advisoryTotal: 0,
  components: [],
  advisories: [],
  decisions: [],
  releaseEvidence: [
    {
      id: "ev1",
      repository: "Oludammy2030/Hivorr",
      releaseSha: "a".repeat(40),
      environment: "production",
      evidenceType: "production_deployment",
      sourceId: "run:200",
      fingerprint: "d".repeat(64),
      status: "success",
      title: "Production workflow run success on ref aaaaaaa",
      summary: "Production deployment run #8 is success for the workflow ref commit.",
      url: "https://github.com/Oludammy2030/Hivorr/actions/runs/200",
      occurredAt: NOW,
      capturedAt: NOW,
      payload: { runId: "200", shaBasis: "workflow_ref_head", releaseShaVerified: false },
    },
  ],
  sources: [],
  recentRuns: [],
  leases: [],
} satisfies EngineeringOverviewView

function harness(options: {
  readonly permissions?: readonly string[]
  readonly denials?: readonly string[]
}) {
  const auditCalls: unknown[][] = []
  const serviceOverview = vi.fn(async () => overview)
  const serviceRequest = vi.fn(async () => decision)
  const serviceDecide = vi.fn(async () => ({ ...decision, status: "approved" }))
  const service = {
    overview: serviceOverview,
    requestDecision: serviceRequest,
    decideDecision: serviceDecide,
  } as unknown as EngineeringService
  const query = vi.fn(async (sql: string, values?: readonly unknown[]) => {
    if (sql.includes("from identity.grants")) return { rows: [] }
    if (sql.includes("from profile.activity_activations")) return { rows: [] }
    if (sql.includes("from profile.verification_cases")) return { rows: [] }
    if (sql.includes("from identity.memberships")) return { rows: [{ present: false }] }
    if (sql.includes("from identity.accounts")) return { rows: [{ kyc_tier: "tier_0" }] }
    if (sql.includes("from admin.role_assignments ra")) {
      return {
        rows: (options.permissions ?? []).map((permission) => ({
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
        rows: (options.denials ?? []).map((permission) => ({
          permission_key: permission,
          scope_type: "platform",
          scope_id: null,
          expires_at: null,
        })),
      }
    }
    if (sql.includes("insert into platform.audit_log")) {
      auditCalls.push([...(values ?? [])])
      return { rows: [] }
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
    controller: new EngineeringController(identity, database, service, config),
    serviceOverview,
    serviceRequest,
    serviceDecide,
    auditCalls,
  }
}

const decision = {
  id: "d1",
  approvalRequestId: "ar1",
  reference: "APR-TEST12345",
  actionType: "engineering.risk_acceptance" as const,
  componentId: "c1",
  componentName: "example",
  componentKey: "npm:example",
  installedVersion: "1.0.0",
  targetVersion: null,
  advisoryId: "adv1",
  advisoryCode: "GHSA-active",
  status: "pending" as const,
  rationale: "Temporary acceptance pending remediation",
  requesterUserId: USER_ID,
  requesterName: "Founder",
  requesterEmail: "founder@example.test",
  requestedAt: NOW,
  decidedAt: null,
  deciderName: null,
  decisionReason: null,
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
    advisory: null,
    capturedAt: NOW,
  },
}

describe("EngineeringController.overview", () => {
  it("allows a control caller with platform admin.engineering.read and audits the read", async () => {
    const { controller, serviceOverview, auditCalls } = harness({
      permissions: ["admin.engineering.read"],
    })
    await expect(controller.overview(request())).resolves.toEqual(overview)
    expect(serviceOverview).toHaveBeenCalledWith({ accountId: ACCOUNT_ID, userId: USER_ID })
    expect(auditCalls).toHaveLength(1)
    expect(auditCalls[0][4]).toBe("engineering.overview_read")
    expect(auditCalls[0][15]).toBe("admin.engineering.read")
  })

  it("forbids a control caller without the platform permission before reading or auditing", async () => {
    const { controller, serviceOverview, auditCalls } = harness({ permissions: [] })
    await expect(controller.overview(request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    expect(serviceOverview).not.toHaveBeenCalled()
    expect(auditCalls).toHaveLength(0)
  })

  it("forbids an explicitly denied or non-control caller even when a permission row exists", async () => {
    const denied = harness({
      permissions: ["admin.engineering.read"],
      denials: ["admin.engineering.read"],
    })
    await expect(denied.controller.overview(request())).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect(denied.serviceOverview).not.toHaveBeenCalled()

    const wrongAudience = harness({ permissions: ["admin.engineering.read"] })
    await expect(wrongAudience.controller.overview(request("app"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    expect(wrongAudience.serviceOverview).not.toHaveBeenCalled()
  })

  it("gates engineering decision requests behind admin.engineering.request", async () => {
    const body = {
      actionType: "engineering.risk_acceptance",
      componentId: "01900000-0000-7000-8000-000000000001",
      installedVersion: "1.0.0",
      advisoryCode: "GHSA-active",
      rationale: "Temporary acceptance pending remediation",
    }
    const denied = harness({ permissions: ["admin.engineering.read"] })
    await expect(denied.controller.requestDecision(body, request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    expect(denied.serviceRequest).not.toHaveBeenCalled()
    await expect(
      denied.controller.requestDecision({ invalid: true }, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(denied.serviceRequest).not.toHaveBeenCalled()

    const allowed = harness({
      permissions: ["admin.engineering.request"],
    })
    await expect(allowed.controller.requestDecision(body, request())).resolves.toEqual(decision)
    expect(allowed.serviceRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        actionType: "engineering.risk_acceptance",
        componentId: "01900000-0000-7000-8000-000000000001",
        installedVersion: "1.0.0",
        advisoryCode: "GHSA-active",
        rationale: "Temporary acceptance pending remediation",
      }),
    )
  })

  it("gates engineering decision settlement behind admin.engineering.decide", async () => {
    const body = { decision: "approve", reason: "Risk accepted after review" }
    const denied = harness({ permissions: ["admin.engineering.read"] })
    await expect(denied.controller.decideDecision("ar1", body, request())).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    })
    expect(denied.serviceDecide).not.toHaveBeenCalled()
    await expect(
      denied.controller.decideDecision("ar1", { invalid: true }, request()),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 })
    expect(denied.serviceDecide).not.toHaveBeenCalled()

    const allowed = harness({ permissions: ["admin.engineering.decide"] })
    await expect(allowed.controller.decideDecision("ar1", body, request())).resolves.toMatchObject({
      status: "approved",
    })
    expect(allowed.serviceDecide).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: ACCOUNT_ID,
        userId: USER_ID,
        approvalRequestId: "ar1",
        decision: "approve",
        reason: "Risk accepted after review",
      }),
    )
  })
})
