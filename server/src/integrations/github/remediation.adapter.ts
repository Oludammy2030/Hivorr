/**
 * Least-privilege GitHub remediation issue adapter (Phase 7).
 *
 * Separate from the read-only Engineering release-evidence GitHub client. It
 * contacts only the fixed https://api.github.com origin, refuses redirects,
 * bounds responses and errors, and exposes only issue search and issue create.
 * No issue edit/close/comment, pull request, code, merge, deployment or
 * repository-settings operation exists here.
 */

import {
  GITHUB_API_ORIGIN,
  GitHubError,
  MAX_GITHUB_RESPONSE_BYTES,
  isValidRepositoryName,
} from "./github.adapter"

const TOKEN_PATTERN = /^\S{1,500}$/
const MARKER_PATTERN = /^[A-Za-z0-9:_-]{10,120}$/
const ALLOWED_LABELS = new Set(["security-remediation"])
const MAX_FALLBACK_LIST_PAGES = 5

export interface GitHubRemediationIssue {
  readonly number: number
  readonly title: string
  readonly htmlUrl: string
  readonly state: string
  readonly body: string
}

export interface GitHubRemediationClient {
  readonly configured: boolean
  findIssueByMarker(marker: string): Promise<GitHubRemediationIssue | null>
  createIssue(input: {
    readonly title: string
    readonly body: string
    readonly labels: readonly string[]
  }): Promise<GitHubRemediationIssue>
}

export interface HttpGitHubRemediationClientOptions {
  readonly token: string
  readonly repository: string
  readonly timeoutMs: number
  readonly fetchImpl?: typeof fetch
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

async function readBoundedJson(response: Response): Promise<unknown> {
  if (!response.body) return null
  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > MAX_GITHUB_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined)
        throw new GitHubError("github_response_too_large")
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } catch {
    throw new GitHubError("github_response_invalid")
  }
}

function mapIssue(value: unknown, repository: string): GitHubRemediationIssue | null {
  if (!isRecord(value)) return null
  if (isRecord(value.pull_request)) return null
  const number = value.number
  const title = value.title
  const htmlUrl = value.html_url
  const state = value.state
  const body = value.body
  const issueUrl =
    typeof htmlUrl === "string"
      ? /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/[0-9]+$/.exec(
          htmlUrl,
        )
      : null
  const [owner, repo] = repository.split("/")
  if (
    typeof number !== "number" ||
    !Number.isInteger(number) ||
    number < 1 ||
    typeof title !== "string" ||
    title.length < 1 ||
    title.length > 500 ||
    typeof htmlUrl !== "string" ||
    !issueUrl ||
    htmlUrl.length > 500 ||
    htmlUrl.includes("..") ||
    issueUrl[1]?.toLowerCase() !== owner?.toLowerCase() ||
    issueUrl[2]?.toLowerCase() !== repo?.toLowerCase() ||
    typeof state !== "string" ||
    state.length > 40 ||
    (body !== null && typeof body !== "string")
  ) {
    return null
  }
  return {
    number,
    title,
    htmlUrl,
    state,
    body: typeof body === "string" ? body : "",
  }
}

export class HttpGitHubRemediationClient implements GitHubRemediationClient {
  readonly configured = true
  private readonly token: string
  private readonly repository: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(options: HttpGitHubRemediationClientOptions) {
    if (!isValidRepositoryName(options.repository)) {
      throw new GitHubError("github_repository_invalid")
    }
    if (!TOKEN_PATTERN.test(options.token)) throw new GitHubError("github_token_invalid")
    this.token = options.token
    this.repository = options.repository
    this.timeoutMs = options.timeoutMs
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: Record<string, unknown>,
  ): Promise<unknown> {
    let response: Response
    try {
      response = await this.fetchImpl(`${GITHUB_API_ORIGIN}${path}`, {
        method,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${this.token}`,
          "content-type": "application/json",
          "x-github-api-version": "2022-11-28",
          "user-agent": "hivorr-security-remediation-worker",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: "error",
      })
    } catch (error) {
      const name = error instanceof Error ? error.name : ""
      throw new GitHubError(
        name === "TimeoutError" || name === "AbortError"
          ? "github_timeout"
          : "github_network_failed",
      )
    }
    if (!response.ok) {
      let retryAfterSeconds: number | undefined
      if (response.status === 403 || response.status === 429) {
        const retryAfter = response.headers.get("retry-after")
        const reset = response.headers.get("x-ratelimit-reset")
        if (retryAfter && /^[0-9]+$/.test(retryAfter)) {
          retryAfterSeconds = Math.max(1, Math.min(3_600, Number(retryAfter)))
        } else if (reset && /^[0-9]+$/.test(reset)) {
          const delta = Number(reset) - Math.floor(Date.now() / 1000)
          if (delta > 0) retryAfterSeconds = Math.max(1, Math.min(3_600, delta))
        }
      }
      throw new GitHubError(
        response.status === 429 || retryAfterSeconds !== undefined
          ? "github_rate_limited"
          : response.status === 403
            ? "github_forbidden"
            : response.status === 404
              ? "github_not_found"
              : response.status === 422
                ? "github_validation_failed"
                : "github_http_failed",
        retryAfterSeconds,
      )
    }
    try {
      return await readBoundedJson(response)
    } catch (error) {
      if (error instanceof GitHubError) throw error
      const name = error instanceof Error ? error.name : ""
      throw new GitHubError(
        name === "TimeoutError" || name === "AbortError"
          ? "github_timeout"
          : "github_response_invalid",
      )
    }
  }

  async findIssueByMarker(marker: string): Promise<GitHubRemediationIssue | null> {
    if (!MARKER_PATTERN.test(marker)) throw new GitHubError("github_marker_invalid")
    const query = encodeURIComponent(`repo:${this.repository} is:issue in:body "${marker}"`)
    const raw = await this.request("GET", `/search/issues?q=${query}&per_page=10`)
    if (!isRecord(raw) || !Array.isArray(raw.items)) {
      throw new GitHubError("github_response_invalid")
    }
    if (raw.incomplete_results === true) {
      throw new GitHubError("github_search_incomplete")
    }
    for (const item of raw.items) {
      const issue = mapIssue(item, this.repository)
      if (issue && issue.body.includes(marker)) return issue
    }
    // Search is eventually consistent; check the labelled repository issues
    // directly before deciding no issue exists. Bound pagination to avoid an
    // unbounded read while covering realistic remediation issue volume.
    for (let page = 1; page <= MAX_FALLBACK_LIST_PAGES; page += 1) {
      const listed = await this.request(
        "GET",
        `/repos/${this.repository}/issues?labels=security-remediation&state=all&per_page=100&page=${page}`,
      )
      if (!Array.isArray(listed)) throw new GitHubError("github_response_invalid")
      for (const item of listed) {
        const issue = mapIssue(item, this.repository)
        if (issue && issue.body.includes(marker)) return issue
      }
      if (listed.length < 100) break
    }
    return null
  }

  async createIssue(input: {
    readonly title: string
    readonly body: string
    readonly labels: readonly string[]
  }): Promise<GitHubRemediationIssue> {
    if (typeof input.title !== "string" || input.title.length < 5 || input.title.length > 200) {
      throw new GitHubError("github_issue_invalid")
    }
    if (typeof input.body !== "string" || input.body.length < 10 || input.body.length > 8000) {
      throw new GitHubError("github_issue_invalid")
    }
    if (
      !Array.isArray(input.labels) ||
      input.labels.length < 1 ||
      input.labels.some((label) => !ALLOWED_LABELS.has(label))
    ) {
      throw new GitHubError("github_issue_invalid")
    }
    const raw = await this.request("POST", `/repos/${this.repository}/issues`, {
      title: input.title,
      body: input.body,
      labels: [...input.labels],
    })
    const issue = mapIssue(raw, this.repository)
    if (!issue) throw new GitHubError("github_response_invalid")
    return issue
  }
}

export class UnconfiguredGitHubRemediationClient implements GitHubRemediationClient {
  readonly configured = false

  async findIssueByMarker(): Promise<GitHubRemediationIssue | null> {
    throw new GitHubError("github_not_configured")
  }

  async createIssue(): Promise<GitHubRemediationIssue> {
    throw new GitHubError("github_not_configured")
  }
}
