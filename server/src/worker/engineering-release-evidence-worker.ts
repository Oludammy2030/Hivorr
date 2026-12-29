import { createHash } from "node:crypto"

import {
  GitHubError,
  type GitHubComment,
  type GitHubIssue,
  type GitHubReleaseClient,
  type GitHubWorkflowRun,
} from "../integrations/github"
import type {
  EngineeringReleaseEvidenceDraft,
  EngineeringReleaseEvidenceRepository,
} from "./engineering-release-evidence-repository"

export interface EngineeringReleaseEvidenceLogger {
  info(entry: Record<string, unknown>): void
  warn(entry: Record<string, unknown>): void
  error(entry: Record<string, unknown>): void
}

export interface EngineeringReleaseEvidenceWorkerOptions {
  readonly pollIntervalMs: number
  readonly runsLimit: number
  readonly repository: string
  readonly founderLogin: string
  readonly logger: EngineeringReleaseEvidenceLogger
  readonly now?: () => Date
}

export interface EngineeringReleaseEvidenceRunResult {
  readonly claimedJob: boolean
  readonly inserted: number
}

export interface ReleaseEvidenceLeaseInput {
  readonly workerLeaseMs: number
  readonly pollIntervalMs: number
  readonly requestTimeoutMs: number
  readonly runsLimit: number
}

const SHA_PATTERN = /\b[0-9a-f]{40}\b/g
const APPROVAL_PATTERN = /^\/approve-release\s+([0-9a-f]{40})$/
const MAX_GITHUB_URL_LENGTH = 500

function oneLine(value: string, max: number): string {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (normalized.length <= max) return normalized
  return `${normalized.slice(0, Math.max(0, max - 3))}...`
}

function shortSha(sha: string): string {
  return sha.slice(0, 7)
}

function fingerprintOf(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function validIso(value: string): string | null {
  if (!value) return null
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return null
  return new Date(parsed).toISOString()
}

function githubUrl(value: string): string | null {
  if (!value.startsWith("https://github.com/")) return null
  if (value.length > MAX_GITHUB_URL_LENGTH) return null
  return value
}

function sourceIdWithinBound(value: string): boolean {
  return value.length >= 1 && value.length <= 200
}

/**
 * Mirrors the canonical founder release-approval policy
 * (`scripts/lib/founder-approval.mjs`): the command must be the trimmed first
 * line of the comment, lowercase 40-hex SHA, with no extra words.
 */
export function parseApprovalCommand(body: string): string | null {
  if (typeof body !== "string") return null
  const firstLine = body.trim().split(/\r?\n/, 1)[0].trim()
  const match = APPROVAL_PATTERN.exec(firstLine)
  return match ? match[1] : null
}

function issueBodyShas(issue: GitHubIssue): readonly string[] {
  const found = new Set<string>()
  for (const match of issue.body.matchAll(SHA_PATTERN)) {
    found.add(match[0])
  }
  return [...found].slice(0, 20)
}

function stagingDraft(
  repository: string,
  run: GitHubWorkflowRun,
): EngineeringReleaseEvidenceDraft | null {
  if (!/^[0-9a-f]{40}$/.test(run.headSha)) return null
  if (run.status !== "completed" || run.conclusion !== "success") return null
  const sourceId = `run:${run.id}`
  const occurredAt = validIso(run.updatedAt)
  const status = oneLine(run.conclusion, 80)
  if (!sourceIdWithinBound(sourceId) || !occurredAt || !status) return null
  return {
    repository,
    releaseSha: run.headSha,
    environment: "staging",
    evidenceType: "staging_verification",
    sourceId,
    fingerprint: fingerprintOf({
      status: run.status,
      conclusion: run.conclusion,
      updatedAt: run.updatedAt,
      headSha: run.headSha,
      event: run.event,
      headBranch: run.headBranch,
    }),
    status,
    title: oneLine(`Staging verification succeeded: ${shortSha(run.headSha)}`, 200),
    summary: oneLine(
      `${run.workflowName || "Staging deployment gate"} run #${run.runNumber} succeeded from ${run.headBranch ?? "unknown branch"}.`,
      1000,
    ),
    url: githubUrl(run.htmlUrl),
    occurredAt,
    payload: {
      runId: run.id,
      runNumber: run.runNumber,
      workflowName: oneLine(run.workflowName, 120),
      event: oneLine(run.event, 80),
      headBranch: run.headBranch ? oneLine(run.headBranch, 120) : null,
    },
  }
}

function productionDraft(
  repository: string,
  run: GitHubWorkflowRun,
): EngineeringReleaseEvidenceDraft | null {
  if (!/^[0-9a-f]{40}$/.test(run.headSha)) return null
  const sourceId = `run:${run.id}`
  const occurredAt = validIso(run.updatedAt)
  const status = oneLine(run.conclusion ?? run.status, 80)
  if (!sourceIdWithinBound(sourceId) || !occurredAt || !status) return null
  return {
    repository,
    releaseSha: run.headSha,
    environment: "production",
    evidenceType: "production_deployment",
    sourceId,
    fingerprint: fingerprintOf({
      status: run.status,
      conclusion: run.conclusion,
      updatedAt: run.updatedAt,
      headSha: run.headSha,
      event: run.event,
      shaBasis: "workflow_ref_head",
    }),
    status,
    title: oneLine(`Production workflow run ${status} on ref ${shortSha(run.headSha)}`, 200),
    summary: oneLine(
      `${run.workflowName || "Production deployment"} run #${run.runNumber} is ${status} for the workflow ref commit. GitHub REST does not expose the dispatched release_sha input to this read-only client; verify the promoted release input on GitHub.`,
      1000,
    ),
    url: githubUrl(run.htmlUrl),
    occurredAt,
    payload: {
      runId: run.id,
      runNumber: run.runNumber,
      workflowName: oneLine(run.workflowName, 120),
      event: oneLine(run.event, 80),
      shaBasis: "workflow_ref_head",
      releaseShaVerified: false,
    },
  }
}

function issueDraft(
  repository: string,
  issue: GitHubIssue,
  sha: string,
): EngineeringReleaseEvidenceDraft | null {
  const sourceId = `issue:${issue.number}`
  const occurredAt = validIso(issue.updatedAt)
  if (!sourceIdWithinBound(sourceId) || !occurredAt) return null
  const status = oneLine(issue.state, 80) || "unknown"
  const title = oneLine(`Release issue #${issue.number}: ${issue.title}`, 200)
  if (!title) return null
  return {
    repository,
    releaseSha: sha,
    environment: "release",
    evidenceType: "release_candidate",
    sourceId,
    fingerprint: fingerprintOf({
      state: issue.state,
      title: issue.title,
      updatedAt: issue.updatedAt,
      sha,
    }),
    status,
    title,
    summary: oneLine(`GitHub release-candidate issue #${issue.number} is ${status}.`, 1000),
    url: githubUrl(issue.htmlUrl),
    occurredAt,
    payload: {
      issueNumber: issue.number,
      state: oneLine(issue.state, 40),
    },
  }
}

function approvalDraft(
  repository: string,
  issue: GitHubIssue,
  comment: GitHubComment,
  sha: string,
): EngineeringReleaseEvidenceDraft | null {
  const sourceId = `issue:${issue.number}:comment:${comment.id}`
  const occurredAt = validIso(comment.createdAt)
  if (!sourceIdWithinBound(sourceId) || !occurredAt) return null
  return {
    repository,
    releaseSha: sha,
    environment: "release",
    evidenceType: "founder_approval",
    sourceId,
    fingerprint: fingerprintOf({
      sha,
      commentId: comment.id,
      author: comment.authorLogin,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    }),
    status: "approved",
    title: oneLine(`Founder approval snapshot for ${shortSha(sha)}`, 200),
    summary: oneLine(
      `Point-in-time snapshot of a founder approval comment by ${comment.authorLogin} on release issue #${issue.number}; verify current approval state in GitHub.`,
      1000,
    ),
    url: githubUrl(comment.htmlUrl),
    occurredAt,
    payload: {
      issueNumber: issue.number,
      commentId: comment.id,
      author: oneLine(comment.authorLogin, 80),
      edited: comment.updatedAt !== comment.createdAt,
    },
  }
}

function commentOrder(a: GitHubComment, b: GitHubComment): number {
  const timeDelta = (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0)
  if (timeDelta !== 0) return timeDelta
  return a.id.localeCompare(b.id, undefined, { numeric: true })
}

/**
 * Phase 4 read-only GitHub release evidence worker.
 *
 * Captures bounded immutable snapshots of staging verification, release issues,
 * latest founder release approvals and production workflow runs. It never writes
 * to GitHub, dispatches workflows or deploys anything.
 */
export class EngineeringReleaseEvidenceWorker {
  private readonly timers = new Set<NodeJS.Timeout>()
  private readonly now: () => Date
  private inFlight: Promise<void> | undefined
  private stopped = true

  constructor(
    private readonly repository: EngineeringReleaseEvidenceRepository,
    private readonly client: GitHubReleaseClient,
    private readonly options: EngineeringReleaseEvidenceWorkerOptions,
  ) {
    this.now = options.now ?? (() => new Date())
  }

  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.schedule(0)
  }

  async stop(): Promise<void> {
    this.stopped = true
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
    await this.inFlight?.catch(() => undefined)
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      void this.tick()
    }, delayMs)
    this.timers.add(timer)
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.inFlight) return
    this.inFlight = this.runOnce()
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        this.inFlight = undefined
        this.schedule(this.options.pollIntervalMs)
      })
  }

  private async completeJob(
    status: "succeeded" | "failed",
    nextRunAt: Date,
    errorCode: string | null,
  ): Promise<void> {
    try {
      const completed = await this.repository.completeJob(status, nextRunAt, errorCode)
      if (!completed) {
        this.options.logger.warn({
          message: "engineering.lease_lost",
          jobKey: "engineering_release_evidence",
        })
      }
    } catch {
      this.options.logger.error({
        message: "engineering.release_evidence_complete_failed",
        errorCode: "engineering_release_evidence_complete_failed",
      })
    }
  }

  async runOnce(): Promise<EngineeringReleaseEvidenceRunResult> {
    const skipped: EngineeringReleaseEvidenceRunResult = { claimedJob: false, inserted: 0 }
    if (!this.client.configured) return skipped
    try {
      if (!(await this.repository.claimJob())) return skipped
    } catch {
      this.options.logger.error({
        message: "engineering.release_evidence_claim_failed",
        errorCode: "engineering_release_evidence_claim_failed",
      })
      return skipped
    }

    let inserted = 0
    try {
      const drafts: EngineeringReleaseEvidenceDraft[] = []
      const stagingRuns = await this.client.listWorkflowRuns(
        "deploy-staging.yml",
        this.options.runsLimit,
      )
      for (const run of stagingRuns) {
        const draft = stagingDraft(this.options.repository, run)
        if (draft) drafts.push(draft)
      }

      const productionRuns = await this.client.listWorkflowRuns(
        "deploy-production.yml",
        this.options.runsLimit,
      )
      for (const run of productionRuns) {
        const draft = productionDraft(this.options.repository, run)
        if (draft) drafts.push(draft)
      }

      const issues = await this.client.listReleaseCandidateIssues(this.options.runsLimit)
      const founder = this.options.founderLogin.toLowerCase()
      for (const issue of issues) {
        const shas = issueBodyShas(issue)
        if (shas.length === 0) continue
        if (!validIso(issue.updatedAt) || !sourceIdWithinBound(`issue:${issue.number}`)) continue
        for (const sha of shas) {
          const draft = issueDraft(this.options.repository, issue, sha)
          if (draft) drafts.push(draft)
        }
        const comments = await this.client.listIssueComments(issue.number)
        const founderCommands = comments
          .filter((comment) => comment.authorLogin.toLowerCase() === founder)
          .sort(commentOrder)
          .map((comment) => ({ comment, sha: parseApprovalCommand(comment.body) }))
          .filter(
            (entry): entry is { readonly comment: GitHubComment; readonly sha: string } =>
              entry.sha !== null,
          )
        const latest = founderCommands.at(-1)
        if (latest && shas.includes(latest.sha)) {
          const draft = approvalDraft(this.options.repository, issue, latest.comment, latest.sha)
          if (draft) drafts.push(draft)
        }
      }

      inserted = await this.repository.insertEvidence(drafts)
      await this.completeJob(
        "succeeded",
        new Date(this.now().getTime() + this.options.pollIntervalMs),
        null,
      )
      this.options.logger.info({
        message: "engineering.release_evidence_processed",
        considered: drafts.length,
        inserted,
        repository: this.options.repository,
      })
      return { claimedJob: true, inserted }
    } catch (error) {
      const code = errorCodeOf(error)
      const retryMs = retryDelayMs(error, this.options.pollIntervalMs)
      await this.completeJob("failed", new Date(this.now().getTime() + retryMs), code)
      this.options.logger.warn({
        message: "engineering.release_evidence_failed",
        errorCode: code,
        repository: this.options.repository,
      })
      return { claimedJob: true, inserted }
    }
  }
}

export function releaseEvidenceLeaseMs(input: ReleaseEvidenceLeaseInput): number {
  const issues = Math.max(1, Math.min(50, Math.trunc(input.runsLimit)))
  const requests = 3 + issues * 3
  const workBudgetMs = requests * (Math.max(1, input.requestTimeoutMs) + 1000) + 60_000
  return Math.max(input.workerLeaseMs, input.pollIntervalMs * 2, workBudgetMs)
}

function retryDelayMs(error: unknown, pollIntervalMs: number): number {
  if (
    error instanceof GitHubError &&
    typeof error.retryAfterSeconds === "number" &&
    Number.isFinite(error.retryAfterSeconds)
  ) {
    const hintMs = Math.max(1, Math.min(3_600, Math.trunc(error.retryAfterSeconds))) * 1000
    return Math.max(pollIntervalMs, hintMs)
  }
  return pollIntervalMs
}

interface CodedError {
  readonly code?: unknown
}

function errorCodeOf(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as CodedError).code
    if (typeof code === "string" && /^[a-z0-9_]{1,80}$/.test(code)) return code
  }
  if (error instanceof Error && /^[a-z0-9_]{1,80}$/.test(error.name)) {
    return error.name
  }
  return "engineering_release_evidence_failed"
}
