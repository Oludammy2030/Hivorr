import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { EngineeringOverview } from "../apps/control/src/api"
import { EngineeringUpdatePage } from "../apps/control/src/EngineeringUpdatePage"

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
})
