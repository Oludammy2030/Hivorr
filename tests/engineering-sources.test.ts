import { describe, expect, it, vi } from "vitest"

import {
  fetchNpmLatestReleases,
  fetchOsvMatches,
  MAX_OSV_BATCH_TARGETS,
  MAX_SOURCE_RESPONSE_BYTES,
  targetKeyOf,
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

    const result = await fetchOsvMatches(
      [{ componentId: "c1", name: "example", version: "1.2.0" }],
      fetchMock as unknown as typeof fetch,
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result.failures).toEqual([])
    expect(result.matches).toHaveLength(2)
    expect(result.matches[0]).toMatchObject({
      matchStatus: "withdrawn",
      fixedVersion: "2.0.0",
      advisory: {
        advisoryId: "GHSA-test-1",
        severity: "high",
        references: ["https://example.test/advisory"],
      },
    })
    expect(result.matches[1]).toMatchObject({
      matchStatus: "affected",
      fixedVersion: null,
      advisory: { advisoryId: "GHSA-test-2", severity: "medium" },
    })
    expect(result.completedTargetKeys).toEqual([
      targetKeyOf({ componentId: "c1", name: "example", version: "1.2.0" }),
    ])
    const init = (fetchMock.mock.calls[0] as unknown[])[1] as RequestInit
    expect(init.redirect).toBe("error")
    expect(init.method).toBe("POST")
  })

  it("does not call OSV when there are no watched targets", async () => {
    const fetchMock = vi.fn()
    const result = await fetchOsvMatches([], fetchMock as unknown as typeof fetch)
    expect(result).toEqual({
      matches: [],
      failures: [],
      attemptedTargetKeys: [],
      failedTargetKeys: [],
      completedTargetKeys: [],
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("records a stable failure code without leaking upstream details", async () => {
    const fetchMock = vi.fn(async () => new Response("secret-like upstream body", { status: 500 }))
    const result = await fetchOsvMatches(
      [{ componentId: "c1", name: "example", version: "1.0.0" }],
      fetchMock as unknown as typeof fetch,
    )
    expect(result.matches).toEqual([])
    expect(result.failures).toEqual([
      {
        code: "osv_query_failed",
        targetKeys: ["example|1.0.0|c1"],
        advisoryId: null,
      },
    ])
    expect(result.failedTargetKeys).toEqual(["example|1.0.0|c1"])
    expect(JSON.stringify(result.failures)).not.toContain("secret-like")
  })

  it("isolates a failing advisory detail to its target and keeps other matches", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url === "https://api.osv.dev/v1/querybatch") {
        return jsonResponse({
          results: [{ vulns: [{ id: "GHSA-ok" }] }, { vulns: [{ id: "GHSA-bad" }] }],
        })
      }
      if (url.endsWith("/GHSA-ok")) {
        return jsonResponse({
          id: "GHSA-ok",
          summary: "Working detail",
          database_specific: { severity: "HIGH" },
        })
      }
      return new Response("upstream secret", { status: 500 })
    })
    const result = await fetchOsvMatches(
      [
        { componentId: "c1", name: "good", version: "1.0.0" },
        { componentId: "c2", name: "bad", version: "1.0.0" },
      ],
      fetchMock as unknown as typeof fetch,
    )
    expect(result.matches).toHaveLength(1)
    expect(result.matches[0].advisory.advisoryId).toBe("GHSA-ok")
    expect(result.completedTargetKeys).toEqual(["good|1.0.0|c1"])
    expect(result.failedTargetKeys).toEqual(["bad|1.0.0|c2"])
    expect(result.failures).toEqual([
      { code: "osv_detail_failed", targetKeys: ["bad|1.0.0|c2"], advisoryId: "GHSA-bad" },
    ])
  })

  it("chunks OSV querybatch requests to a bounded batch size", async () => {
    const total = MAX_OSV_BATCH_TARGETS + 25
    const calls: number[] = []
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { queries: unknown[] }
      calls.push(body.queries.length)
      return jsonResponse({ results: body.queries.map(() => ({})) })
    })
    const targets = Array.from({ length: total }, (_, index) => ({
      componentId: `c${index}`,
      name: `package-${index}`,
      version: "1.0.0",
    }))
    const result = await fetchOsvMatches(targets, fetchMock as unknown as typeof fetch)
    expect(calls).toEqual([MAX_OSV_BATCH_TARGETS, 25])
    expect(result.failures).toEqual([])
    expect(result.completedTargetKeys).toHaveLength(total)
  })

  it("fails a truncated or malformed OSV batch without clearing other results", async () => {
    const shortBatch = vi.fn(async () => jsonResponse({ results: [] }))
    const shortResult = await fetchOsvMatches(
      [{ componentId: "c1", name: "example", version: "1.0.0" }],
      shortBatch as unknown as typeof fetch,
    )
    expect(shortResult.matches).toEqual([])
    expect(shortResult.failures[0]).toMatchObject({ code: "osv_query_failed" })
    expect(shortResult.failedTargetKeys).toEqual(["example|1.0.0|c1"])

    const malformedResult = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith("/querybatch")) {
        return jsonResponse({ results: [{ vulns: "not-an-array" }] })
      }
      return jsonResponse({})
    })
    const malformed = await fetchOsvMatches(
      [{ componentId: "c1", name: "example", version: "1.0.0" }],
      malformedResult as unknown as typeof fetch,
    )
    expect(malformed.matches).toEqual([])
    expect(malformed.failures[0]).toMatchObject({ code: "osv_query_failed" })
  })

  it("stops reading an oversized streamed OSV response as soon as the cap is crossed", async () => {
    let canceled = false
    let pulled = 0
    const oversized = vi.fn(async () => {
      const chunk = new Uint8Array(1_200_000)
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            pulled += 1
            controller.enqueue(chunk)
          },
          cancel() {
            canceled = true
          },
        },
        { highWaterMark: 0 },
      )
      return new Response(body, {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    })
    const result = await fetchOsvMatches(
      [{ componentId: "c1", name: "example", version: "1.0.0" }],
      oversized as unknown as typeof fetch,
    )
    expect(MAX_SOURCE_RESPONSE_BYTES).toBe(2_000_000)
    expect(result.failures[0]).toMatchObject({ code: "osv_query_failed" })
    expect(canceled).toBe(true)
    expect(pulled).toBeLessThanOrEqual(2)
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
    expect(result.attemptedNames).toEqual(["@scope/pkg", "missing-package", "beta"])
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

  it("reports invalid npm versions and stops before a deadline without calling upstream", async () => {
    const invalid = await fetchNpmLatestReleases(
      [{ componentId: "c1", name: "bad-version" }],
      vi.fn(async () => jsonResponse({ version: "" })) as unknown as typeof fetch,
    )
    expect(invalid.failures).toEqual([{ name: "bad-version", code: "npm_registry_invalid" }])
    expect(invalid.attemptedNames).toEqual(["bad-version"])

    const fetchMock = vi.fn()
    const expired = await fetchNpmLatestReleases(
      [{ componentId: "c1", name: "example" }],
      fetchMock as unknown as typeof fetch,
      { deadlineAt: Date.now() - 1 },
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(expired.failures).toEqual([{ name: "example", code: "source_deadline_exceeded" }])
    expect(expired.attemptedNames).toEqual([])
  })

  it("stops before an expired OSV deadline without calling upstream or marking targets attempted", async () => {
    const fetchMock = vi.fn()
    const result = await fetchOsvMatches(
      [{ componentId: "c1", name: "example", version: "1.0.0" }],
      fetchMock as unknown as typeof fetch,
      { deadlineAt: Date.now() - 1 },
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.attemptedTargetKeys).toEqual([])
    expect(result.completedTargetKeys).toEqual([])
    expect(result.failures).toEqual([
      {
        code: "source_deadline_exceeded",
        targetKeys: ["example|1.0.0|c1"],
        advisoryId: null,
      },
    ])
  })

  it("retries a rate-limited npm request once within the deadline", async () => {
    let calls = 0
    const fetchMock = vi.fn(async () => {
      calls += 1
      if (calls === 1) {
        return new Response("slow down", {
          status: 429,
          headers: { "retry-after": "0" },
        })
      }
      return jsonResponse({ version: "3.0.0" })
    })
    const result = await fetchNpmLatestReleases(
      [{ componentId: "c1", name: "example" }],
      fetchMock as unknown as typeof fetch,
    )
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.failures).toEqual([])
    expect(result.releases[0]?.version).toBe("3.0.0")
  })
})
