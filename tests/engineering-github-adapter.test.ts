import { describe, expect, it, vi } from "vitest"

import {
  HttpGitHubClient,
  GitHubError,
  MAX_GITHUB_RESPONSE_BYTES,
  UnconfiguredGitHubReleaseClient,
} from "../server/src/integrations/github"

const TOKEN = "readonly-github-token-for-tests-1234567890"
const REPOSITORY = "Oludammy2030/Hivorr"

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

describe("HttpGitHubClient", () => {
  it("reads workflow runs from the fixed GitHub origin with GET and no redirects", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe(
        "https://api.github.com/repos/Oludammy2030/Hivorr/actions/workflows/deploy-staging.yml/runs?per_page=10",
      )
      expect(init?.method).toBe("GET")
      expect(init?.redirect).toBe("error")
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      expect(init?.headers).toMatchObject({
        accept: "application/vnd.github+json",
        authorization: `Bearer ${TOKEN}`,
        "x-github-api-version": "2022-11-28",
      })
      return jsonResponse({
        workflow_runs: [
          {
            id: 123,
            name: "Staging deployment gate",
            run_number: 7,
            status: "completed",
            conclusion: "success",
            html_url: "https://github.com/Oludammy2030/Hivorr/actions/runs/123",
            head_sha: "a".repeat(40),
            event: "push",
            head_branch: "staging",
            created_at: "2026-12-26T00:00:00.000Z",
            updated_at: "2026-12-26T00:05:00.000Z",
          },
          { id: 124, name: "Malformed" },
        ],
      })
    })
    const client = new HttpGitHubClient({
      token: TOKEN,
      repository: REPOSITORY,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    const runs = await client.listWorkflowRuns("deploy-staging.yml", 10)
    expect(runs).toEqual([
      {
        id: "123",
        workflowName: "Staging deployment gate",
        runNumber: 7,
        status: "completed",
        conclusion: "success",
        htmlUrl: "https://github.com/Oludammy2030/Hivorr/actions/runs/123",
        headSha: "a".repeat(40),
        event: "push",
        headBranch: "staging",
        createdAt: "2026-12-26T00:00:00.000Z",
        updatedAt: "2026-12-26T00:05:00.000Z",
      },
    ])
    expect(client.configured).toBe(true)
  })

  it("lists release-candidate issues and excludes pull requests", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      expect(String(input)).toBe(
        "https://api.github.com/repos/Oludammy2030/Hivorr/issues?labels=release-candidate&state=all&sort=updated&direction=desc&per_page=5",
      )
      return jsonResponse([
        {
          number: 12,
          state: "open",
          title: "Release candidate aaaaaaa",
          html_url: "https://github.com/Oludammy2030/Hivorr/issues/12",
          body: "Release " + "a".repeat(40),
          created_at: "2026-12-26T00:00:00.000Z",
          updated_at: "2026-12-26T00:05:00.000Z",
        },
        {
          number: 13,
          state: "open",
          title: "A pull request",
          html_url: "https://github.com/Oludammy2030/Hivorr/pull/13",
          body: "",
          created_at: "2026-12-26T00:00:00.000Z",
          updated_at: "2026-12-26T00:05:00.000Z",
          pull_request: { url: "https://api.github.com/..." },
        },
      ])
    })
    const client = new HttpGitHubClient({
      token: TOKEN,
      repository: REPOSITORY,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    const issues = await client.listReleaseCandidateIssues(5)
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ number: 12, state: "open", pullRequest: false })
  })

  it("reads the newest bounded issue comments via Link last-page pagination", async () => {
    const calls: string[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      calls.push(url)
      const page = new URL(url).searchParams.get("page")
      if (url.includes("/issues/12/comments?per_page=100") && page === null) {
        const first = Array.from({ length: 100 }, (_, index) => ({
          id: 1 + index,
          body: "old comment",
          html_url: `https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-${1 + index}`,
          user: { login: "someone" },
          created_at: "2026-12-26T00:00:00.000Z",
          updated_at: "2026-12-26T00:00:00.000Z",
        }))
        return new Response(JSON.stringify(first), {
          status: 200,
          headers: {
            "content-type": "application/json",
            link: '<https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100&page=3>; rel="last", <https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100&page=2>; rel="next"',
          },
        })
      }
      if (page === "3") {
        const last = Array.from({ length: 50 }, (_, index) => ({
          id: 250 + index,
          body: index === 49 ? "/approve-release " + "a".repeat(40) : "comment",
          html_url: `https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-${250 + index}`,
          user: { login: "Oludammy2030" },
          created_at: `2026-12-26T03:${String(index % 60).padStart(2, "0")}:00.000Z`,
          updated_at: `2026-12-26T03:${String(index % 60).padStart(2, "0")}:00.000Z`,
        }))
        return jsonResponse(last)
      }
      if (page === "2") {
        const previous = Array.from({ length: 100 }, (_, index) => ({
          id: 150 + index,
          body: "comment",
          html_url: `https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-${150 + index}`,
          user: { login: "someone" },
          created_at: "2026-12-26T02:00:00.000Z",
          updated_at: "2026-12-26T02:00:00.000Z",
        }))
        return jsonResponse(previous)
      }
      throw new Error(`unexpected URL ${url}`)
    })
    const client = new HttpGitHubClient({
      token: TOKEN,
      repository: REPOSITORY,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    const comments = await client.listIssueComments(12)
    expect(calls).toEqual([
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100",
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100&page=3",
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100&page=2",
    ])
    expect(comments).toHaveLength(100)
    expect(comments[0].id).toBe("200")
    expect(comments.at(-1)?.id).toBe("299")
    expect(comments.at(-1)?.body).toBe("/approve-release " + "a".repeat(40))
    await expect(client.listIssueComments(0)).rejects.toMatchObject({
      code: "github_issue_invalid",
    })
    await expect(client.listWorkflowRuns("../secrets.yml", 5)).rejects.toMatchObject({
      code: "github_workflow_invalid",
    })
  })

  it("returns a single page when GitHub reports no next or last page", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse([
        {
          id: 1,
          body: "only comment",
          html_url: "https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-1",
          user: { login: "someone" },
          created_at: "2026-12-26T00:00:00.000Z",
          updated_at: "2026-12-26T00:00:00.000Z",
        },
      ]),
    )
    const client = new HttpGitHubClient({
      token: TOKEN,
      repository: REPOSITORY,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    await expect(client.listIssueComments(12)).resolves.toHaveLength(1)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("merges page 1 with a partial last page for issues with 101-199 comments", async () => {
    const calls: string[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      calls.push(url)
      if (new URL(url).searchParams.get("page") === null) {
        const first = Array.from({ length: 100 }, (_, index) => ({
          id: 1 + index,
          body: index === 69 ? "/approve-release " + "a".repeat(40) : "old comment",
          html_url: `https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-${1 + index}`,
          user: { login: index === 69 ? "Oludammy2030" : "someone" },
          created_at: "2026-12-26T00:00:00.000Z",
          updated_at: "2026-12-26T00:00:00.000Z",
        }))
        return new Response(JSON.stringify(first), {
          status: 200,
          headers: {
            "content-type": "application/json",
            link: '<https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100&page=2>; rel="last"',
          },
        })
      }
      if (url.includes("page=2")) {
        const last = Array.from({ length: 50 }, (_, index) => ({
          id: 101 + index,
          body: "newer comment",
          html_url: `https://github.com/Oludammy2030/Hivorr/issues/12#issuecomment-${101 + index}`,
          user: { login: "someone" },
          created_at: "2026-12-27T00:00:00.000Z",
          updated_at: "2026-12-27T00:00:00.000Z",
        }))
        return jsonResponse(last)
      }
      throw new Error(`unexpected URL ${url}`)
    })
    const client = new HttpGitHubClient({
      token: TOKEN,
      repository: REPOSITORY,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    const comments = await client.listIssueComments(12)
    expect(calls).toEqual([
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100",
      "https://api.github.com/repos/Oludammy2030/Hivorr/issues/12/comments?per_page=100&page=2",
    ])
    expect(comments).toHaveLength(100)
    expect(comments[0].id).toBe("51")
    expect(comments.at(-1)?.id).toBe("150")
    expect(comments.some((comment) => comment.body === "/approve-release " + "a".repeat(40))).toBe(
      true,
    )
  })

  it("clamps requested list limits to the bounded maximum", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      expect(String(input)).toBe(
        "https://api.github.com/repos/Oludammy2030/Hivorr/actions/workflows/deploy-staging.yml/runs?per_page=50",
      )
      return jsonResponse({ workflow_runs: [] })
    })
    const client = new HttpGitHubClient({
      token: TOKEN,
      repository: REPOSITORY,
      timeoutMs: 5000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    await expect(client.listWorkflowRuns("deploy-staging.yml", 1000)).resolves.toEqual([])
  })

  it("rejects invalid repository and token configuration without exposing the token", () => {
    for (const repository of [
      "not-a-repository",
      "../..",
      "owner/..",
      "owner/repo.",
      ".owner/repo",
      "owner/repo..name",
    ]) {
      let failure: unknown
      try {
        new HttpGitHubClient({
          token: TOKEN,
          repository,
          timeoutMs: 5000,
        })
      } catch (error) {
        failure = error
      }
      expect(failure).toBeInstanceOf(GitHubError)
      expect(failure).toMatchObject({ code: "github_repository_invalid" })
      expect(String(failure)).not.toContain(TOKEN)
    }
    let tokenFailure: unknown
    try {
      new HttpGitHubClient({
        token: "bad token with spaces",
        repository: REPOSITORY,
        timeoutMs: 5000,
      })
    } catch (error) {
      tokenFailure = error
    }
    expect(tokenFailure).toBeInstanceOf(GitHubError)
    expect(tokenFailure).toMatchObject({ code: "github_token_invalid" })
    expect(String(tokenFailure)).not.toContain(TOKEN)
  })

  it("returns stable sanitised errors for HTTP, rate-limit, invalid, oversized and network failures", async () => {
    const cases: readonly {
      readonly response?: () => Response
      readonly throwError?: () => Error
      readonly code: string
      readonly retryAfter?: number
    }[] = [
      {
        response: () => new Response("upstream failure", { status: 500 }),
        code: "github_http_failed",
      },
      {
        response: () => new Response("redirect refused", { status: 301 }),
        code: "github_http_failed",
      },
      {
        response: () =>
          new Response("rate limited", { status: 429, headers: { "retry-after": "120" } }),
        code: "github_rate_limited",
        retryAfter: 120,
      },
      {
        response: () =>
          new Response("rate limited", {
            status: 403,
            headers: { "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 60) },
          }),
        code: "github_rate_limited",
      },
      {
        response: () => new Response("forbidden", { status: 403 }),
        code: "github_http_failed",
      },
      {
        response: () => new Response("not-json", { status: 200 }),
        code: "github_response_invalid",
      },
      {
        response: () => new Response('{"repository":[]}', { status: 200 }),
        code: "github_response_invalid",
      },
      {
        response: () => new Response("x".repeat(MAX_GITHUB_RESPONSE_BYTES + 1), { status: 200 }),
        code: "github_response_too_large",
      },
      {
        throwError: () => new Error("socket closed"),
        code: "github_network_failed",
      },
      {
        throwError: () => new Error(`upstream rejected ${TOKEN}`),
        code: "github_network_failed",
      },
      {
        throwError: () => Object.assign(new Error("timed out"), { name: "TimeoutError" }),
        code: "github_timeout",
      },
    ]

    for (const testCase of cases) {
      const client = new HttpGitHubClient({
        token: TOKEN,
        repository: REPOSITORY,
        timeoutMs: 5000,
        fetchImpl: (async () => {
          if (testCase.throwError) throw testCase.throwError()
          return testCase.response!()
        }) as unknown as typeof fetch,
      })
      let failure: unknown
      try {
        await client.listWorkflowRuns("deploy-production.yml", 5)
      } catch (error) {
        failure = error
      }
      expect(failure).toBeInstanceOf(GitHubError)
      expect(failure).toMatchObject({ code: testCase.code })
      if (testCase.retryAfter !== undefined) {
        expect(failure).toMatchObject({ retryAfterSeconds: testCase.retryAfter })
      }
      expect(String(failure)).not.toContain(TOKEN)
    }
  })

  it("keeps the unconfigured client disabled and callable without network access", async () => {
    const client = new UnconfiguredGitHubReleaseClient()
    expect(client.configured).toBe(false)
    await expect(client.listWorkflowRuns("deploy-staging.yml", 5)).rejects.toMatchObject({
      code: "github_not_configured",
    })
    await expect(client.listReleaseCandidateIssues(5)).rejects.toMatchObject({
      code: "github_not_configured",
    })
    await expect(client.listIssueComments(12)).rejects.toMatchObject({
      code: "github_not_configured",
    })
  })
})
