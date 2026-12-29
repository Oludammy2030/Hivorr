/**
 * Read-only GitHub release evidence adapter (Phase 4).
 *
 * Only the fixed https://api.github.com origin is contacted. The token is
 * worker-only, sent as a bearer header, and never included in an error, log or
 * persisted evidence row. Redirects are refused, response reads are bounded and
 * this client exposes no write methods.
 */

export const GITHUB_API_ORIGIN = "https://api.github.com"
export const MAX_GITHUB_RESPONSE_BYTES = 2_000_000

const REPOSITORY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/
const TOKEN_PATTERN = /^\S{1,500}$/

export function isValidRepositoryName(value: string): boolean {
  return REPOSITORY_PATTERN.test(value) && !value.includes("..") && !/\.($|\/)/.test(value)
}

export class GitHubError extends Error {
  constructor(
    readonly code: string,
    readonly retryAfterSeconds?: number,
  ) {
    super("GitHub read failed.")
    this.name = "GitHubError"
  }
}

export interface GitHubWorkflowRun {
  readonly id: string
  readonly workflowName: string
  readonly runNumber: number
  readonly status: string
  readonly conclusion: string | null
  readonly htmlUrl: string
  readonly headSha: string
  readonly event: string
  readonly headBranch: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface GitHubIssue {
  readonly number: number
  readonly state: string
  readonly title: string
  readonly htmlUrl: string
  readonly body: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly pullRequest: boolean
}

export interface GitHubComment {
  readonly id: string
  readonly body: string
  readonly htmlUrl: string
  readonly authorLogin: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface GitHubReleaseClient {
  readonly configured: boolean
  listWorkflowRuns(workflowFile: string, limit: number): Promise<readonly GitHubWorkflowRun[]>
  listReleaseCandidateIssues(limit: number): Promise<readonly GitHubIssue[]>
  listIssueComments(issueNumber: number): Promise<readonly GitHubComment[]>
}

export interface HttpGitHubClientOptions {
  readonly token: string
  readonly repository: string
  readonly timeoutMs: number
  readonly fetchImpl?: typeof fetch
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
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

function mapRun(value: unknown): GitHubWorkflowRun | null {
  if (!isRecord(value)) return null
  const id = typeof value.id === "number" ? String(value.id) : stringValue(value.id)
  const headSha = stringValue(value.head_sha)
  const htmlUrl = stringValue(value.html_url)
  const createdAt = stringValue(value.created_at)
  const updatedAt = stringValue(value.updated_at)
  if (!id || !headSha || !htmlUrl || !createdAt || !updatedAt) return null
  return {
    id,
    workflowName: stringValue(value.name),
    runNumber: numberValue(value.run_number),
    status: stringValue(value.status),
    conclusion: optionalString(value.conclusion),
    htmlUrl,
    headSha,
    event: stringValue(value.event),
    headBranch: optionalString(value.head_branch),
    createdAt,
    updatedAt,
  }
}

function mapIssue(value: unknown): GitHubIssue | null {
  if (!isRecord(value)) return null
  const number = numberValue(value.number)
  const htmlUrl = stringValue(value.html_url)
  const title = stringValue(value.title)
  const createdAt = stringValue(value.created_at)
  const updatedAt = stringValue(value.updated_at)
  if (number <= 0 || !htmlUrl || !title || !createdAt || !updatedAt) return null
  return {
    number,
    state: stringValue(value.state),
    title,
    htmlUrl,
    body: stringValue(value.body),
    createdAt,
    updatedAt,
    pullRequest: value.pull_request !== undefined && value.pull_request !== null,
  }
}

function mapComment(value: unknown): GitHubComment | null {
  if (!isRecord(value)) return null
  const id = typeof value.id === "number" ? String(value.id) : stringValue(value.id)
  const htmlUrl = stringValue(value.html_url)
  const createdAt = stringValue(value.created_at)
  const updatedAt = stringValue(value.updated_at)
  const user = isRecord(value.user) ? value.user : {}
  if (!id || !htmlUrl || !createdAt || !updatedAt) return null
  return {
    id,
    body: stringValue(value.body),
    htmlUrl,
    authorLogin: stringValue(user.login),
    createdAt,
    updatedAt,
  }
}

function lastPageFromLink(linkHeader: string | null): number | null {
  if (!linkHeader) return null
  for (const part of linkHeader.split(",")) {
    const match = /<([^>]+)>;\s*rel="last"/.exec(part)
    if (!match) continue
    try {
      const page = Number(new URL(match[1]).searchParams.get("page"))
      if (Number.isInteger(page) && page > 1 && page <= 1_000_000) return page
    } catch {
      return null
    }
  }
  return null
}

function mapComments(raw: unknown): readonly GitHubComment[] {
  if (!Array.isArray(raw)) throw new GitHubError("github_response_invalid")
  return raw.map(mapComment).filter((comment): comment is GitHubComment => comment !== null)
}

export class HttpGitHubClient implements GitHubReleaseClient {
  readonly configured = true
  private readonly token: string
  private readonly repository: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(options: HttpGitHubClientOptions) {
    if (!isValidRepositoryName(options.repository)) {
      throw new GitHubError("github_repository_invalid")
    }
    if (!TOKEN_PATTERN.test(options.token)) throw new GitHubError("github_token_invalid")
    this.token = options.token
    this.repository = options.repository
    this.timeoutMs = options.timeoutMs
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private async getJson(
    path: string,
  ): Promise<{ readonly data: unknown; readonly link: string | null }> {
    let response: Response
    const fetchImpl = this.fetchImpl
    try {
      response = await fetchImpl(`${GITHUB_API_ORIGIN}${path}`, {
        method: "GET",
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${this.token}`,
          "x-github-api-version": "2022-11-28",
          "user-agent": "hivorr-engineering-worker",
        },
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
        response.status === 429 || (response.status === 403 && retryAfterSeconds !== undefined)
          ? "github_rate_limited"
          : "github_http_failed",
        retryAfterSeconds,
      )
    }

    const link = response.headers.get("link")
    try {
      return { data: await readBoundedJson(response), link }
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

  async listWorkflowRuns(
    workflowFile: string,
    limit: number,
  ): Promise<readonly GitHubWorkflowRun[]> {
    if (!/^[A-Za-z0-9._-]+\.ya?ml$/.test(workflowFile)) {
      throw new GitHubError("github_workflow_invalid")
    }
    const bounded = Math.max(1, Math.min(50, Math.trunc(limit)))
    const { data: raw } = await this.getJson(
      `/repos/${this.repository}/actions/workflows/${workflowFile}/runs?per_page=${bounded}`,
    )
    if (!isRecord(raw) || !Array.isArray(raw.workflow_runs)) {
      throw new GitHubError("github_response_invalid")
    }
    return raw.workflow_runs
      .map(mapRun)
      .filter((run): run is GitHubWorkflowRun => run !== null)
      .slice(0, bounded)
  }

  async listReleaseCandidateIssues(limit: number): Promise<readonly GitHubIssue[]> {
    const bounded = Math.max(1, Math.min(50, Math.trunc(limit)))
    const { data: raw } = await this.getJson(
      `/repos/${this.repository}/issues?labels=release-candidate&state=all&sort=updated&direction=desc&per_page=${bounded}`,
    )
    if (!Array.isArray(raw)) throw new GitHubError("github_response_invalid")
    return raw
      .map(mapIssue)
      .filter((issue): issue is GitHubIssue => issue !== null && !issue.pullRequest)
      .slice(0, bounded)
  }

  async listIssueComments(issueNumber: number): Promise<readonly GitHubComment[]> {
    if (!Number.isInteger(issueNumber) || issueNumber < 1) {
      throw new GitHubError("github_issue_invalid")
    }
    const basePath = `/repos/${this.repository}/issues/${issueNumber}/comments?per_page=100`
    const first = await this.getJson(basePath)
    const firstComments = mapComments(first.data)
    const lastPage = lastPageFromLink(first.link)
    if (lastPage === null) return firstComments.slice(-100)

    const last = await this.getJson(`${basePath}&page=${lastPage}`)
    const lastComments = mapComments(last.data)
    if (lastComments.length >= 100) return lastComments.slice(-100)
    const previousComments =
      lastPage === 2
        ? firstComments
        : mapComments((await this.getJson(`${basePath}&page=${lastPage - 1}`)).data)
    return [...previousComments, ...lastComments].slice(-100)
  }
}

export class UnconfiguredGitHubReleaseClient implements GitHubReleaseClient {
  readonly configured = false

  async listWorkflowRuns(): Promise<readonly GitHubWorkflowRun[]> {
    throw new GitHubError("github_not_configured")
  }

  async listReleaseCandidateIssues(): Promise<readonly GitHubIssue[]> {
    throw new GitHubError("github_not_configured")
  }

  async listIssueComments(): Promise<readonly GitHubComment[]> {
    throw new GitHubError("github_not_configured")
  }
}
