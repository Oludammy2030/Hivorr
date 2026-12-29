import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { EngineeringOverview } from "../apps/control/src/api"
import {
  activeDecisionAdvisories,
  decisionConfirmLabel,
  EngineeringUpdatePage,
  releaseEvidenceStatusTone,
} from "../apps/control/src/EngineeringUpdatePage"

const overview: EngineeringOverview = {
  generatedAt: "2026-12-26T00:00:00.000Z",
  advisoryTotal: 2,
  summary: {
    totalComponents: 1,
    installedComponents: 1,
    componentsWithUpdates: 0,
    componentsWithUnknownUpdateState: 1,
    componentsWithAdvisories: 1,
    criticalOrHighAdvisories: 0,
    unhealthySources: 1,
  },
  components: [
    {
      componentId: "c1",
      componentKey: "npm:example",
      name: "example",
      category: "library",
      ownerName: "Founder",
      criticality: "high",
      exposure: "unknown",
      lifecycleStatus: "approaching_eol",
      environment: "production",
      ecosystem: "npm",
      installedVersion: "workspace:*",
      latestVersion: "1.0.0",
      updateAvailable: null,
      releaseUrl: null,
      notesUrl: null,
      advisoryCount: 1,
      lastSeenAt: "2026-12-26T00:00:00.000Z",
      latestFetchedAt: null,
    },
  ],
  advisories: [
    {
      id: "ca1",
      componentName: "example",
      environment: "production",
      installedVersion: "workspace:*",
      advisoryId: "GHSA-withdrawn",
      summary: "Withdrawn advisory",
      severity: "high",
      matchStatus: "withdrawn",
      affectedRange: "introduced 0",
      fixedVersion: null,
      withdrawnAt: "2026-11-18T15:38:56.000Z",
      references: [],
      fetchedAt: "2026-12-26T00:00:00.000Z",
      lastSeenAt: "2026-12-26T00:00:00.000Z",
    },
  ],
  decisions: [
    {
      id: "d1",
      approvalRequestId: "ar1",
      reference: "APR-TEST12345",
      actionType: "engineering.risk_acceptance",
      componentId: "c1",
      componentName: "example",
      componentKey: "npm:example",
      installedVersion: "workspace:*",
      targetVersion: null,
      advisoryId: "adv1",
      advisoryCode: "GHSA-withdrawn",
      status: "pending",
      rationale: "Temporary acceptance while upgrade is assessed",
      requesterUserId: "u1",
      requesterName: "Founder",
      requesterEmail: "founder@example.test",
      requestedAt: "2026-12-26T00:00:00.000Z",
      decidedAt: null,
      deciderName: null,
      decisionReason: null,
      evidence: {
        component: {
          id: "c1",
          key: "npm:example",
          name: "example",
          category: "library",
          criticality: "high",
          lifecycleStatus: "approaching_eol",
        },
        installed: { version: "workspace:*", environments: ["production"] },
        latestRelease: null,
        advisory: {
          id: "GHSA-withdrawn",
          severity: "high",
          summary: "Withdrawn advisory",
          withdrawnAt: "2026-11-18T15:38:56.000Z",
          fixedVersion: null,
        },
        capturedAt: "2026-12-26T00:00:00.000Z",
      },
    },
  ],
  releaseEvidence: [
    {
      id: "e1",
      repository: "Oludammy2030/Hivorr",
      releaseSha: "a".repeat(40),
      environment: "staging",
      evidenceType: "staging_verification",
      sourceId: "run:123",
      fingerprint: "b".repeat(64),
      status: "success",
      title: "Staging verification succeeded: aaaaaaa",
      summary: "Staging deployment gate run #7 succeeded from staging.",
      url: "https://github.com/Oludammy2030/Hivorr/actions/runs/123",
      occurredAt: "2026-12-26T00:00:00.000Z",
      capturedAt: "2026-12-26T00:05:00.000Z",
      payload: { runId: "123" },
    },
    {
      id: "e2",
      repository: "Oludammy2030/Hivorr",
      releaseSha: "a".repeat(40),
      environment: "release",
      evidenceType: "founder_approval",
      sourceId: "issue:12:comment:456",
      fingerprint: "c".repeat(64),
      status: "approved",
      title: "Founder approval snapshot for aaaaaaa",
      summary:
        "Point-in-time snapshot of a founder approval comment by founder on release issue #12.",
      url: "https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-456",
      occurredAt: "2026-12-26T01:00:00.000Z",
      capturedAt: "2026-12-26T01:05:00.000Z",
      payload: { issueNumber: 12 },
    },
  ],
  sources: [
    {
      source: "osv",
      status: "failed",
      lastAttemptAt: "2026-12-26T00:00:00.000Z",
      lastSuccessAt: null,
      lastErrorCode: "osv_query_failed",
      consecutiveFailures: 2,
    },
  ],
  recentRuns: [],
  leases: [],
}

describe("EngineeringUpdatePage truthfulness", () => {
  it("shows loading state before data arrives", () => {
    const html = renderToStaticMarkup(<EngineeringUpdatePage />)
    expect(html).toContain("Loading engineering inventory")
  })

  it("never displays an unknown update state as up to date", () => {
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage initialData={overview} initialTab="inventory" />,
    )
    expect(html).toContain("Update state unknown")
    expect(html).toContain("Approaching end of life")
    expect(html).toContain("Showing 1 of 1 inventory rows")
    expect(html).not.toContain(">Up to date</span>")
  })

  it("marks withdrawn advisories and discloses truncated advisory lists", () => {
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage initialData={overview} initialTab="advisories" />,
    )
    expect(html).toContain("Withdrawn advisory")
    expect(html).toContain("Showing 1 of 2 current advisory observations")
    expect(html).toContain("withdrawn")
  })

  it("shows failed source health rather than an all-clear", () => {
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage initialData={overview} initialTab="health" />,
    )
    expect(html).toContain("osv_query_failed")
    expect(html).toContain("chip chip-danger")
  })

  it("shows read-only release evidence with GitHub source links and no deployment action", () => {
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage initialData={overview} initialTab="evidence" />,
    )
    expect(html).toContain("Release evidence")
    expect(html).toContain("Staging verification succeeded: aaaaaaa")
    expect(html).toContain("Staging verification")
    expect(html).toContain("Founder approval snapshot")
    expect(html).toContain("Founder approval")
    expect(html).toContain(">Release</td>")
    expect(html).toContain("Open on GitHub")
    expect(html).toContain("https://github.com/Oludammy2030/Hivorr/actions/runs/123")
    expect(html).toContain("GitHub remains the deployment authority")
    expect(html).toContain("cannot approve, promote, dispatch or deploy a release")
    expect(html).toContain("Rows are point-in-time snapshots")
    expect(html).toContain("Shows up to 200 most recently captured evidence rows")
    expect(html).not.toContain('type="submit"')
  })

  it("explains empty release evidence without implying capture is disabled", () => {
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={{ ...overview, releaseEvidence: [] }}
        initialTab="evidence"
      />,
    )
    expect(html).toContain("No GitHub release evidence has been captured yet")
    expect(html).toContain("an empty list may also mean no qualifying GitHub release activity")
    expect(html).not.toContain("Evidence capture is disabled until")

    const omitted = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={{ ...overview, releaseEvidence: undefined }}
        initialTab="evidence"
      />,
    )
    expect(omitted).toContain("No GitHub release evidence has been captured yet")
    expect(omitted).toContain("Check the evidence job lease and worker logs")
  })

  it("renders a dash and no source anchor when evidence has no GitHub URL", () => {
    const base = overview.releaseEvidence![0]
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={{
          ...overview,
          releaseEvidence: [{ ...base, url: null, sourceId: "run:no-url" }],
        }}
        initialTab="evidence"
      />,
    )
    expect(html).toContain("<td>-</td>")
    expect(html).not.toContain("Open on GitHub")
  })

  it("tones production evidence by terminal state rather than flagging in-progress runs as danger", () => {
    const base = overview.releaseEvidence![0]
    expect(
      releaseEvidenceStatusTone({
        ...base,
        evidenceType: "production_deployment",
        environment: "production",
        status: "success",
      }),
    ).toBe("chip chip-ok")
    expect(
      releaseEvidenceStatusTone({
        ...base,
        evidenceType: "production_deployment",
        environment: "production",
        status: "failure",
      }),
    ).toBe("chip chip-danger")
    expect(
      releaseEvidenceStatusTone({
        ...base,
        evidenceType: "production_deployment",
        environment: "production",
        status: "in_progress",
      }),
    ).toBe("chip")
    expect(
      releaseEvidenceStatusTone({
        ...base,
        evidenceType: "founder_approval",
        environment: "release",
        status: "approved",
      }),
    ).toBe("chip chip-ok")
  })

  it("shows decisions with evidence and truthful non-deployment wording", () => {
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={overview}
        initialTab="decisions"
        capabilities={["admin.engineering.read", "admin.engineering.request"]}
      />,
    )
    expect(html).toContain("APR-TEST12345")
    expect(html).toContain("Risk acceptance")
    expect(html).toContain("Temporary acceptance while upgrade is assessed")
    expect(html).toContain("Evidence snapshot")
    expect(html).toContain("never installs an update")
    expect(html).toContain("Request decision")
    expect(html).not.toContain(">Approve</button>")
  })

  it("requires both approval permission and engineering decision capability to decide", () => {
    const engineeringOnly = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={overview}
        initialTab="decisions"
        capabilities={["admin.engineering.read", "admin.engineering.decide"]}
      />,
    )
    expect(engineeringOnly).not.toContain(">Approve</button>")
    expect(engineeringOnly).not.toContain(">Reject</button>")
    expect(engineeringOnly).toContain(
      "Deciding a request requires both approval and engineering decision permissions",
    )

    const approvalOnly = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={overview}
        initialTab="decisions"
        capabilities={["admin.engineering.read"]}
        permissions={["admin.approval.decide"]}
      />,
    )
    expect(approvalOnly).not.toContain(">Approve</button>")
    expect(approvalOnly).toContain(
      "Deciding a request requires both approval and engineering decision permissions",
    )

    const both = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={overview}
        initialTab="decisions"
        capabilities={["admin.engineering.read", "admin.engineering.decide"]}
        permissions={["admin.approval.decide"]}
      />,
    )
    expect(both).toContain(">Approve</button>")
    expect(both).toContain(">Reject</button>")
    expect(both).toContain("does not include engineering decision request")
    expect(both).not.toContain("Deciding a request requires both approval")
    expect(both).toContain('aria-label="Approve APR-TEST12345"')
    expect(both).toContain('aria-label="Reject APR-TEST12345"')
  })

  it("prevents the requester from deciding their own request and discloses limits", () => {
    const html = renderToStaticMarkup(
      <EngineeringUpdatePage
        initialData={overview}
        initialTab="decisions"
        currentUserId="u1"
        capabilities={[
          "admin.engineering.read",
          "admin.engineering.request",
          "admin.engineering.decide",
        ]}
        permissions={["admin.approval.decide"]}
      />,
    )
    expect(html).toContain("Your request - another approver must decide")
    expect(html).not.toContain('aria-label="Approve APR-TEST12345"')
    expect(html).toContain("Shows up to 200 decisions")
    expect(html).toContain("older decisions beyond 200 are not listed")
    expect(html).toContain("Complete the required fields to enable the request")
    expect(html).toContain("Only current SBOM installations are listed")
    expect(html).toContain("5 to 2000 characters")
    expect(html).toContain("Raw evidence JSON for APR-TEST12345")
    expect(html).toContain("withdrawn")
  })

  it("offers only active advisories linked to the selected component and installed version", () => {
    const withdrawn = overview.advisories[0]
    const active = {
      ...withdrawn,
      id: "ca-active",
      advisoryId: "GHSA-active",
      matchStatus: "affected",
      withdrawnAt: null,
    }
    const withdrawnMatch = {
      ...active,
      id: "ca-withdrawn-match",
      advisoryId: "GHSA-withdrawn-match",
      matchStatus: "withdrawn",
    }
    const oldVersion = {
      ...active,
      id: "ca-old-version",
      advisoryId: "GHSA-old-version",
      installedVersion: "0.9.0",
    }
    const otherComponent = {
      ...active,
      id: "ca-other-component",
      advisoryId: "GHSA-other-component",
      componentName: "other",
    }
    const unknownMatch = {
      ...active,
      id: "ca-unknown-match",
      advisoryId: "GHSA-unknown-match",
      matchStatus: "unknown",
    }
    const target = { name: "example", installedVersion: "workspace:*" }

    expect(
      activeDecisionAdvisories(
        [withdrawn, active, withdrawnMatch, oldVersion, otherComponent, unknownMatch],
        target,
      ).map((advisory) => advisory.advisoryId),
    ).toEqual(["GHSA-active"])
    expect(activeDecisionAdvisories([active], null)).toEqual([])
    expect(
      activeDecisionAdvisories([active], { name: "other", installedVersion: "1.0.0" }),
    ).toEqual([])
  })

  it("aligns confirm decision accessible names with their visible labels", () => {
    expect(decisionConfirmLabel("approve", "APR-TEST12345")).toBe("Confirm approval APR-TEST12345")
    expect(decisionConfirmLabel("reject", "APR-TEST12345")).toBe("Confirm rejection APR-TEST12345")
  })
})
