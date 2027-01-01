import { Injectable } from "@nestjs/common"
import type { PoolClient } from "pg"

import {
  isKnownApprovalAction,
  validateAiUsageEvent,
  type AiApprovalStatus,
  type AiUsageEventInput,
  type AiUsageEventRecord,
} from "../../domain/ai-foundation"
import {
  AiFoundationUnavailableError,
  UnconfiguredAiFoundationProvider,
  type AiFoundationProvider,
  type AiFoundationProviderStatus,
} from "../../integrations/ai/foundation"

export interface AiUsageEventView extends AiUsageEventRecord {
  readonly id: string
  readonly createdAt: string
}

export interface AiApprovalRequestInput {
  readonly accountId: string
  readonly requestedByUserId: string
  readonly action: string
  readonly summary: string
}

export interface AiApprovalRequestView {
  readonly id: string
  readonly accountId: string
  readonly requestedByUserId: string
  readonly action: string
  readonly status: AiApprovalStatus
  readonly summary: string
  readonly decidedByUserId: string | null
  readonly decidedAt: string | null
  readonly createdAt: string
}

interface UsageRow {
  id: string
  created_at: string | Date
}

interface ApprovalRow {
  id: string
  account_id: string
  requested_by_user_id: string
  action: string
  status: AiApprovalStatus
  summary: string
  decided_by_user_id: string | null
  decided_at: string | Date | null
  created_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function approvalView(row: ApprovalRow): AiApprovalRequestView {
  return {
    id: row.id,
    accountId: row.account_id,
    requestedByUserId: row.requested_by_user_id,
    action: row.action,
    status: row.status,
    summary: row.summary,
    decidedByUserId: row.decided_by_user_id,
    decidedAt: row.decided_at ? toIso(row.decided_at) : null,
    createdAt: toIso(row.created_at),
  }
}

/**
 * Shared AI foundation service seam (FND-003).
 *
 * The provider is permanently unconfigured in this slice: no provider SDK,
 * credential, network call or prompt execution exists. Usage and approval
 * records are written inside the caller's identity-scoped transaction so RLS
 * binds them to the session account. No provider content is stored.
 */
@Injectable()
export class AiFoundationService {
  private readonly provider: AiFoundationProvider = new UnconfiguredAiFoundationProvider()

  providerStatus(): AiFoundationProviderStatus {
    return this.provider.status()
  }

  assertExecutionAvailable(): never {
    throw new AiFoundationUnavailableError("not_configured")
  }

  async recordUsage(input: AiUsageEventInput, client: PoolClient): Promise<AiUsageEventView> {
    const record = validateAiUsageEvent(input)
    const result = await client.query<UsageRow>(
      `insert into platform.ai_usage_events
         (account_id, module, modality, provider, agent_identity, outcome,
          usage_units, unit_cost_micros, total_cost_micros)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, created_at`,
      [
        record.accountId,
        record.module,
        record.modality,
        record.provider,
        record.agentIdentity,
        record.outcome,
        record.usageUnits,
        record.unitCostMicros,
        record.totalCostMicros,
      ],
    )
    const row = result.rows[0]
    if (!row) throw new Error("AI usage event was not recorded.")
    return { ...record, id: row.id, createdAt: toIso(row.created_at) }
  }

  async createApprovalRequest(
    input: AiApprovalRequestInput,
    client: PoolClient,
  ): Promise<AiApprovalRequestView> {
    const summary = input.summary.trim()
    if (summary.length < 1 || summary.length > 500) {
      throw new RangeError("AI approval summary must be between 1 and 500 characters.")
    }
    if (!isKnownApprovalAction(input.action)) {
      throw new RangeError("This action does not use the AI human-approval seam.")
    }
    const result = await client.query<ApprovalRow>(
      `insert into platform.ai_approval_requests
         (account_id, requested_by_user_id, action, status, summary)
       values ($1, $2, $3, 'pending', $4)
       returning id, account_id, requested_by_user_id, action, status, summary,
                 decided_by_user_id, decided_at, created_at`,
      [input.accountId, input.requestedByUserId, input.action, summary],
    )
    const row = result.rows[0]
    if (!row) throw new Error("AI approval request was not created.")
    return approvalView(row)
  }

  async decideApprovalRequest(
    input: {
      readonly accountId: string
      readonly requestId: string
      readonly decidedByUserId: string
      readonly decision: "approved" | "rejected"
    },
    client: PoolClient,
  ): Promise<AiApprovalRequestView> {
    const result = await client.query<ApprovalRow>(
      `update platform.ai_approval_requests
          set status = $3, decided_by_user_id = $4, decided_at = now()
        where id = $2 and account_id = $1 and status = 'pending'
        returning id, account_id, requested_by_user_id, action, status, summary,
                  decided_by_user_id, decided_at, created_at`,
      [input.accountId, input.requestId, input.decision, input.decidedByUserId],
    )
    const row = result.rows[0]
    if (!row) throw new Error("AI approval request not found or already decided.")
    return approvalView(row)
  }
}
