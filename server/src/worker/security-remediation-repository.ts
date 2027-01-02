import type { Pool } from "pg"

export interface RemediationIssueRequestRow {
  readonly id: string
  readonly incident_id: string
  readonly report_id: string
  readonly review_id: string
  readonly github_marker: string
  readonly title: string
  readonly body: string
  readonly status: string
  readonly github_issue_number: number | null
  readonly github_issue_url: string | null
  readonly attempts: number
  readonly last_error_code: string | null
}

/**
 * Restricted worker access for Phase 7 GitHub remediation issue requests.
 * The worker calls only the claim/complete definer functions; it has no direct
 * table grants and cannot mutate incidents or reviews.
 */
export class SecurityRemediationRepository {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
  ) {}

  async claimRequests(
    limit: number,
    leaseSeconds: number,
  ): Promise<readonly RemediationIssueRequestRow[]> {
    const result = await this.pool.query<RemediationIssueRequestRow>(
      "select * from security.claim_remediation_issue_requests($1, $2, $3)",
      [this.workerId, limit, leaseSeconds],
    )
    return result.rows
  }

  async completeRequest(input: {
    readonly requestId: string
    readonly outcome: "created" | "linked_existing" | "failed"
    readonly issueNumber: number | null
    readonly issueUrl: string | null
    readonly errorCode: string | null
  }): Promise<RemediationIssueRequestRow | null> {
    const result = await this.pool.query<RemediationIssueRequestRow>(
      "select * from security.complete_remediation_issue_attempt($1, $2, $3, $4, $5, $6)",
      [
        this.workerId,
        input.requestId,
        input.outcome,
        input.issueNumber,
        input.issueUrl,
        input.errorCode,
      ],
    )
    return result.rows[0] ?? null
  }
}
