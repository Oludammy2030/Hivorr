import { createHash } from "node:crypto"

import type {
  GitHubComment,
  GitHubIssue,
  GitHubReleaseClient,
  GitHubWorkflowRun,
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
  readonly batchSize: number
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

const SHA_PATTERN = /\b[0-9a-f]{40}\b/g
const APPROVE_RELEASE_PATTERN = /\/approve-release\s+([0-9a-f]{40})\b/gi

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

function releaseShasInIssue(issue: GitHubIssue): readonly string[] {
  const found = new Set<string>()
  for (const match of `${issue.title}\n${issue.body}`.matchAll(SHA_PATTERN)) {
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
  return {
    repository,
    releaseSha: run.headSha,
    environment: "staging",
    evidenceType: "staging_verification",
    sourceId: `run:${run.id}`,
    fingerprint: fingerprintOf({
      status: run.status,
      conclusion: run.conclusion,
      updatedAt: run.updatedAt,
      headSha: run.headSha,
      event: run.event,
      headBranch: run.headBranch,
    }),
    status: run.conclusion,
    title: oneLine(`Staging verification succeeded: ${shortSha(run.headSha)}`, 200),
    summary: oneLine(
      `${run.workflowName || "Staging deployment gate"} run #${run.runNumber} succeeded from ${run.headBranch ?? "unknown branch"}.`,
      1000,
    ),
    url: run.htmlUrl.startsWith("https://github.com/") ? run.htmlUrl.slice(0, 500) : null,
    occurredAt: run.updatedAt,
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
  const status = run.conclusion ?? run.status
  if (!status) return null
  return {
    repository,
    releaseSha: run.headSha,
    environment: "production",
    evidenceType: "production_deployment",
    sourceId: `run:${run.id}`,
    fingerprint: fingerprintOf({
      status: run.status,
      conclusion: run.conclusion,
      updatedAt: run.updatedAt,
      headSha: run.headSha,
      event: run.event,
    }),
    status: oneLine(status, 80),
    title: oneLine(`Production deployment ${status}: ${shortSha(run.headSha)}`, 200),
    summary: oneLine(
      `${run.workflowName || "Production deployment"} run #${run.runNumber} is ${status}.`,
      1000,
    ),
    url: run.htmlUrl.startsWith("https://github.com/") ? run.htmlUrl.slice(0, 500) : null,
    occurredAt: run.updatedAt,
    payload: {
      runId: run.id,
      runNumber: run.runNumber,
      workflowName: oneLine(run.workflowName, 120),
      event: oneLine(run.event, 80),
    },
  }
}

function issueDraft(
  repository: string,
  issue: GitHubIssue,
  sha: string,
): EngineeringReleaseEvidenceDraft {
  return {
    repository,
    releaseSha: sha,
    environment: "staging",
    evidenceType: "release_candidate",
    sourceId: `issue:${issue.number}`,
    fingerprint: fingerprintOf({
      state: issue.state,
      title: issue.title,
      updatedAt: issue.updatedAt,
      sha,
    }),
    status: oneLine(issue.state, 80),
    title: oneLine(`Release issue #${issue.number}: ${issue.title}`, 200),
    summary: oneLine(`GitHub release-candidate issue #${issue.number} is ${issue.state}.`, 1000),
    url: issue.htmlUrl.startsWith("https://github.com/") ? issue.htmlUrl.slice(0, 500) : null,
    occurredAt: issue.updatedAt,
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
): EngineeringReleaseEvidenceDraft {
  return {
    repository,
    releaseSha: sha,
    environment: "staging",
    evidenceType: "founder_approval",
    sourceId: `issue:${issue.number}:comment:${comment.id}`,
    fingerprint: fingerprintOf({
      sha,
      commentId: comment.id,
      author: comment.authorLogin,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    }),
    status: "approved",
    title: oneLine(`Founder approved release ${shortSha(sha)}`, 200),
    summary: oneLine(
      `Founder approval comment by ${comment.authorLogin} on release issue #${issue.number}.`,
      1000,
    ),
    url: comment.htmlUrl.startsWith("https://github.com/") ? comment.htmlUrl.slice(0, 500) : null,
    occurredAt: comment.createdAt,
    payload: {
      issueNumber: issue.number,
      commentId: comment.id,
      author: oneLine(comment.authorLogin, 80),
    },
  }
}

function approvalShas(comment: GitHubComment, issueShas: readonly string[]): readonly string[] {
  const found = new Set<string>()
  for (const match of comment.body.matchAll(APPROVE_RELEASE_PATTERN)) {
    const sha = match[1].toLowerCase()
    if (issueShas.includes(sha)) found.add(sha)
  }
  return [...found].slice(0, 5)
}

/**
 * Phase 4 read-only GitHub release evidence worker.
 *
 * Captures bounded immutable snapshots of staging verification, release issues,
 * founder release approvals and production deployment runs. It never writes to
 * GitHub, dispatches workflows or deploys anything.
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

    const now = this.now()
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
        const shas = releaseShasInIssue(issue)
        if (shas.length === 0) continue
        for (const sha of shas) drafts.push(issueDraft(this.options.repository, issue, sha))
        const comments = await this.client.listIssueComments(issue.number)
        for (const comment of comments) {
          if (comment.authorLogin.toLowerCase() !== founder) continue
          for (const sha of approvalShas(comment, shas)) {
            drafts.push(approvalDraft(this.options.repository, issue, comment, sha))
          }
        }
      }

      const inserted = await this.repository.insertEvidence(drafts)
      await this.repository.completeJob(
        "succeeded",
        new Date(now.getTime() + this.options.pollIntervalMs),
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
      await this.repository
        .completeJob("failed", new Date(now.getTime() + this.options.pollIntervalMs), code)
        .catch(() => undefined)
      this.options.logger.warn({
        message: "engineering.release_evidence_failed",
        errorCode: code,
        repository: this.options.repository,
      })
      return { claimedJob: true, inserted: 0 }
    }
  }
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
