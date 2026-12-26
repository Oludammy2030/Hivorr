import { describe, expect, it, vi } from "vitest"

import {
  EngineeringSourceError,
  fetchNpmLatestReleases,
  fetchOsvMatches,
} from "../server/src/integrations/engineering"

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

describe("official engineering sources", () => {
  it("queries OSV, fetches details and keeps withdrawn advisories withdrawn", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url === "https://api.osv.dev/v1/querybatch") {
        return jsonResponse({
          results: [{ vulns: [{ id: "GHSA-test-1" }, { id: "GHSA-test-2" }] }],
        })
      }
      if (url === "https://api.osv.dev/v1/vulns/GHSA-test-1") {
        return jsonResponse({
          id: "GHSA-test-1",
          summary: "Example advisory",
          published: "2026-01-01T00:00:00Z",
          modified: "2026-01-02T00:00:00Z",
          withdrawn: "2026-01-03T00:00:00Z",
          database_specific: { severity: "HIGH" },
          affected: [
            {
              package: { ecosystem: "npm", name: "example" },
              ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "2.0.0" }] }],
            },
          ],
          references: [{ url: "https://example.test/advisory" }, { url: "http://unsafe.test" }],
        })
      }
      if (url === "https://api.osv.dev/v1/vulns/GHSA-test-2") {
        return jsonResponse({
          id: "GHSA-test-2",
          summary: "Active advisory",
          database_specific: { severity: "MODERATE" },
          affected: [
            {
              package: { ecosystem: "npm", name: "example" },
              ranges: [
                { type: "SEMVER", events: [{ introduced: "1.0.0" }, { last_affected: "1.5.0" }] },
              ],
            },
          ],
        })
      }
      throw new Error(`unexpected url ${url}`)
    })

    const matches = await fetchOsvMatches(
      [{ componentId: "c1", name: "example", version: "1.2.0" }],
      fetchMock as unknown as typeof fetch,
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(matches).toHaveLength(2)
    expect(matches[0]).toMatchObject({
      matchStatus: "withdrawn",
      fixedVersion: "2.0.0",
      advisory: {
        advisoryId: "GHSA-test-1",
        severity: "high",
        references: ["https://example.test/advisory"],
      },
    })
    expect(matches[1]).toMatchObject({
      matchStatus: "affected",
      fixedVersion: null,
      advisory: { advisoryId: "GHSA-test-2", severity: "medium" },
    })
    const init = (fetchMock.mock.calls[0] as unknown[])[1] as RequestInit
    expect(init.redirect).toBe("error")
    expect(init.method).toBe("POST")
  })

  it("does not call OSV when there are no watched targets", async () => {
    const fetchMock = vi.fn()
    await expect(fetchOsvMatches([], fetchMock as unknown as typeof fetch)).resolves.toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("maps upstream failures to stable source codes without response details", async () => {
    const fetchMock = vi.fn(async () => new Response("secret-like upstream body", { status: 500 }))
    await expect(
      fetchOsvMatches(
        [{ componentId: "c1", name: "example", version: "1.0.0" }],
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: "osv_query_failed" })
    try {
      await fetchOsvMatches(
        [{ componentId: "c1", name: "example", version: "1.0.0" }],
        fetchMock as unknown as typeof fetch,
      )
    } catch (error) {
      expect(error).toBeInstanceOf(EngineeringSourceError)
      expect((error as Error).message).not.toContain("secret-like")
    }
  })

  it("reads latest npm releases, isolates per-package failures and encodes scoped names", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes("missing-package")) return new Response("not found", { status: 404 })
      if (url.includes("beta")) return jsonResponse({ version: "2.0.0-rc.1" })
      return jsonResponse({ version: "2.0.0" })
    })
    const result = await fetchNpmLatestReleases(
      [
        { componentId: "c1", name: "@scope/pkg" },
        { componentId: "c2", name: "@scope/pkg" },
        { componentId: "c3", name: "missing-package" },
        { componentId: "c4", name: "beta" },
      ],
      fetchMock as unknown as typeof fetch,
    )
    const calledUrl = String((fetchMock.mock.calls[0] as unknown[])[0])
    expect(calledUrl).toBe("https://registry.npmjs.org/%40scope%2Fpkg/latest")
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result.failures).toEqual([{ name: "missing-package", code: "npm_registry_failed" }])
    expect(result.releases).toEqual([
      {
        target: { componentId: "c1", name: "@scope/pkg" },
        version: "2.0.0",
        channel: "stable",
        releaseUrl: "https://www.npmjs.com/package/%40scope%2Fpkg/v/2.0.0",
        notesUrl: null,
      },
      {
        target: { componentId: "c2", name: "@scope/pkg" },
        version: "2.0.0",
        channel: "stable",
        releaseUrl: "https://www.npmjs.com/package/%40scope%2Fpkg/v/2.0.0",
        notesUrl: null,
      },
      {
        target: { componentId: "c4", name: "beta" },
        version: "2.0.0-rc.1",
        channel: "prerelease",
        releaseUrl: "https://www.npmjs.com/package/beta/v/2.0.0-rc.1",
        notesUrl: null,
      },
    ])
  })

  it("fails OSV sync closed when the batch is truncated or the result shape is malformed", async () => {
    const shortBatch = vi.fn(async () => jsonResponse({ results: [] }))
    await expect(
      fetchOsvMatches(
        [{ componentId: "c1", name: "example", version: "1.0.0" }],
        shortBatch as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: "osv_query_failed" })

    const malformedResult = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith("/querybatch")) {
        return jsonResponse({ results: [{ vulns: "not-an-array" }] })
      }
      return jsonResponse({})
    })
    await expect(
      fetchOsvMatches(
        [{ componentId: "c1", name: "example", version: "1.0.0" }],
        malformedResult as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: "osv_query_failed" })
  })

  it("rejects an oversized OSV response before parsing", async () => {
    const oversized = vi.fn(
      async () =>
        new Response("x".repeat(2_000_001), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    )
    await expect(
      fetchOsvMatches(
        [{ componentId: "c1", name: "example", version: "1.0.0" }],
        oversized as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: "osv_query_failed" })
  })
})
