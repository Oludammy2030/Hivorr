import { GitHubError, type GitHubRemediationClient } from "../integrations/github"
import type { SecurityRemediationRepository } from "./security-remediation-repository"

export interface SecurityRemediationLogger {
  info(entry: Record<string, unknown>): void
  warn(entry: Record<string, unknown>): void
  error(entry: Record<string, unknown>): void
}

export interface SecurityRemediationWorkerOptions {
  readonly pollIntervalMs: number
  readonly leaseSeconds: number
  readonly logger: SecurityRemediationLogger
}

export interface SecurityRemediationRunResult {
  readonly claimed: number
  readonly created: number
  readonly linkedExisting: number
  readonly failed: number
}

const REMEDIATION_LABEL = "security-remediation"

function errorCodeOf(error: unknown): string {
  const code = error instanceof GitHubError ? error.code : "github_unexpected_error"
  return code.length > 100 ? code.slice(0, 100) : code
}

/**
 * Processes durable remediation issue requests on a bounded poll loop.
 * Search-before-create prevents duplicate issues across retries/restarts;
 * every outcome is recorded through the restricted complete function.
 */
export class SecurityRemediationWorker {
  private readonly timers = new Set<NodeJS.Timeout>()
  private inFlight: Promise<void> | undefined
  private stopped = true

  constructor(
    private readonly repository: SecurityRemediationRepository,
    private readonly client: GitHubRemediationClient,
    private readonly options: SecurityRemediationWorkerOptions,
  ) {}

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

  async runOnce(): Promise<SecurityRemediationRunResult> {
    const result = { claimed: 0, created: 0, linkedExisting: 0, failed: 0 }
    if (!this.client.configured) return result
    let requests
    try {
      // Claim one request per lease so the lease always covers the sequential
      // search/create calls and cannot expire mid-batch under another worker.
      requests = await this.repository.claimRequests(1, this.options.leaseSeconds)
    } catch {
      this.options.logger.error({
        message: "security.remediation_claim_failed",
        errorCode: "security_remediation_claim_failed",
      })
      return result
    }
    for (const request of requests) {
      result.claimed += 1
      try {
        const existing = await this.client.findIssueByMarker(request.github_marker)
        if (existing) {
          await this.repository.completeRequest({
            requestId: request.id,
            outcome: "linked_existing",
            issueNumber: existing.number,
            issueUrl: existing.htmlUrl,
            errorCode: null,
          })
          result.linkedExisting += 1
          this.options.logger.info({
            message: "security.remediation_issue_linked",
            requestId: request.id,
            issueNumber: existing.number,
          })
          continue
        }
        const created = await this.client.createIssue({
          title: request.title,
          body: request.body,
          labels: [REMEDIATION_LABEL],
        })
        await this.repository.completeRequest({
          requestId: request.id,
          outcome: "created",
          issueNumber: created.number,
          issueUrl: created.htmlUrl,
          errorCode: null,
        })
        result.created += 1
        this.options.logger.info({
          message: "security.remediation_issue_created",
          requestId: request.id,
          issueNumber: created.number,
        })
      } catch (error) {
        const errorCode = errorCodeOf(error)
        try {
          await this.repository.completeRequest({
            requestId: request.id,
            outcome: "failed",
            issueNumber: null,
            issueUrl: null,
            errorCode,
          })
        } catch {
          this.options.logger.error({
            message: "security.remediation_complete_failed",
            requestId: request.id,
            errorCode: "security_remediation_complete_failed",
          })
        }
        result.failed += 1
        this.options.logger.warn({
          message: "security.remediation_issue_failed",
          requestId: request.id,
          errorCode,
        })
      }
    }
    return result
  }
}
