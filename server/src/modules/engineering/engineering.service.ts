import { Inject, Injectable } from "@nestjs/common"

import { ApiError } from "../../common/errors"
import { DatabaseService } from "../../db/database.service"
import type { RequestContext } from "../identity"
import { appendAudit } from "../platform"
import {
  isEngineeringCategory,
  isUpdateAvailable,
  normalizeSeverity,
  type EngineeringAdvisoryView,
  type EngineeringCategory,
  type EngineeringComponentInstallationView,
  type EngineeringDecisionAction,
  type EngineeringDecisionEvidence,
  type EngineeringDecisionStatus,
  type EngineeringDecisionView,
  type EngineeringJobLeaseView,
  type EngineeringLifecycleStatus,
  type EngineeringOverviewSummary,
  type EngineeringOverviewView,
  type EngineeringReleaseEvidenceView,
  type EngineeringSourceRunView,
  type EngineeringSourceStateView,
} from "./engineering"

interface Identity {
  readonly accountId: string
  readonly userId: string
}

interface ComponentRow {
  id: string
  component_key: string
  name: string
  category: string
  owner_name: string
  criticality: string
  exposure: string
  lifecycle_status: string
  environment: string | null
  ecosystem: string | null
  installed_version: string | null
  latest_version: string | null
  release_url: string | null
  notes_url: string | null
  advisory_count: number
  last_seen_at: string | Date | null
  latest_fetched_at: string | Date | null
}

interface AdvisoryRow {
  id: string
  component_name: string
  environment: string | null
  installed_version: string
  advisory_id: string
  summary: string
  severity: string
  match_status: string
  affected_range: string | null
  fixed_version: string | null
  withdrawn_at: string | Date | null
  references_urls: unknown
  fetched_at: string | Date
  last_seen_at: string | Date
}

interface SourceRow {
  source: string
  status: string
  last_attempt_at: string | Date | null
  last_success_at: string | Date | null
  last_error_code: string | null
  consecutive_failures: number
}

interface RunRow {
  id: string
  source: string
  status: string
  started_at: string | Date
  finished_at: string | Date | null
  records_observed: number
  error_code: string | null
}

interface LeaseRow {
  job_key: string
  next_run_at: string | Date
  lease_owner: string | null
  lease_until: string | Date | null
  last_run_at: string | Date | null
  last_status: string | null
  last_error_code: string | null
}

interface AdvisorySummaryRow {
  advisory_total: number
  critical_or_high: number
  components_with_advisories: number
}

interface ReleaseEvidenceRow {
  id: string
  repository: string
  release_sha: string
  environment: "staging" | "production"
  evidence_type: EngineeringReleaseEvidenceView["evidenceType"]
  source_id: string
  fingerprint: string
  status: string
  title: string
  summary: string
  url: string | null
  occurred_at: string | Date
  captured_at: string | Date
  payload: unknown
}

interface DecisionRow {
  id: string
  approval_request_id: string
  reference: string
  action_type: string
  component_id: string
  component_name: string
  component_key: string
  installed_version: string
  target_version: string | null
  advisory_id: string | null
  advisory_code: string | null
  status: string
  rationale: string
  requester_user_id: string
  requester_name: string | null
  requester_email: string | null
  requested_at: string | Date
  decided_at: string | Date | null
  decider_name: string | null
  decision_reason: string | null
  evidence: unknown
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function isoOrNull(value: string | Date | null): string | null {
  return value === null ? null : iso(value)
}

function strings(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === "string").slice(0, 50)
}

function asCategory(value: string): EngineeringCategory {
  return isEngineeringCategory(value) ? value : "unknown"
}

function decisionEvidence(value: unknown): EngineeringDecisionEvidence {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      component: {
        id: "",
        key: "",
        name: "",
        category: "unknown",
        criticality: "unknown",
        lifecycleStatus: "unknown",
      },
      installed: { version: "", environments: [] },
      latestRelease: null,
      advisory: null,
      capturedAt: new Date(0).toISOString(),
    }
  }
  const record = value as Record<string, unknown>
  const component = (record.component ?? {}) as Record<string, unknown>
  const installed = (record.installed ?? {}) as Record<string, unknown>
  const release = record.latestRelease as Record<string, unknown> | null | undefined
  const advisory = record.advisory as Record<string, unknown> | null | undefined
  return {
    component: {
      id: String(component.id ?? ""),
      key: String(component.key ?? ""),
      name: String(component.name ?? ""),
      category: String(component.category ?? "unknown"),
      criticality: String(component.criticality ?? "unknown"),
      lifecycleStatus: String(component.lifecycleStatus ?? "unknown"),
    },
    installed: {
      version: String(installed.version ?? ""),
      environments: Array.isArray(installed.environments)
        ? installed.environments.filter((entry): entry is string => typeof entry === "string")
        : [],
    },
    latestRelease: release
      ? {
          version: String(release.version ?? ""),
          channel: String(release.channel ?? "stable"),
          releaseUrl: typeof release.releaseUrl === "string" ? release.releaseUrl : null,
          fetchedAt: typeof release.fetchedAt === "string" ? release.fetchedAt : null,
        }
      : null,
    advisory: advisory
      ? {
          id: String(advisory.id ?? ""),
          severity: String(advisory.severity ?? "unknown"),
          summary: String(advisory.summary ?? ""),
          withdrawnAt: typeof advisory.withdrawnAt === "string" ? advisory.withdrawnAt : null,
          fixedVersion: typeof advisory.fixedVersion === "string" ? advisory.fixedVersion : null,
        }
      : null,
    capturedAt: String(record.capturedAt ?? new Date(0).toISOString()),
  }
}

function toReleaseEvidenceView(row: ReleaseEvidenceRow): EngineeringReleaseEvidenceView {
  const payload =
    typeof row.payload === "object" && row.payload !== null && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {}
  return {
    id: row.id,
    repository: row.repository,
    releaseSha: row.release_sha,
    environment: row.environment === "production" ? "production" : "staging",
    evidenceType: row.evidence_type,
    sourceId: row.source_id,
    fingerprint: row.fingerprint,
    status: row.status,
    title: row.title,
    summary: row.summary,
    url: row.url,
    occurredAt: iso(row.occurred_at),
    capturedAt: iso(row.captured_at),
    payload,
  }
}

function toDecisionView(row: DecisionRow): EngineeringDecisionView {
  return {
    id: row.id,
    approvalRequestId: row.approval_request_id,
    reference: row.reference,
    actionType: row.action_type as EngineeringDecisionAction,
    componentId: row.component_id,
    componentName: row.component_name,
    componentKey: row.component_key,
    installedVersion: row.installed_version,
    targetVersion: row.target_version,
    advisoryId: row.advisory_id,
    advisoryCode: row.advisory_code,
    status: row.status as EngineeringDecisionStatus,
    rationale: row.rationale,
    requesterUserId: row.requester_user_id,
    requesterName: row.requester_name,
    requesterEmail: row.requester_email,
    requestedAt: iso(row.requested_at),
    decidedAt: isoOrNull(row.decided_at),
    deciderName: row.decider_name,
    decisionReason: row.decision_reason,
    evidence: decisionEvidence(row.evidence),
  }
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code
    return typeof value === "string" ? value : undefined
  }
  return undefined
}

function mapDecisionError(error: unknown): never {
  const message = error instanceof Error ? error.message : ""
  switch (codeOf(error)) {
    case "42501":
      throw new ApiError(
        "FORBIDDEN",
        message.includes("self_decision")
          ? "You cannot decide your own engineering decision request."
          : message.includes("request")
            ? "You do not have permission to request engineering decisions."
            : "You do not have permission to decide this engineering decision.",
        403,
      )
    case "P0002":
      throw new ApiError(
        "NOT_FOUND",
        message.includes("advisory_not_found")
          ? "The advisory was not found."
          : message.includes("component_not_found")
            ? "The component was not found."
            : "The engineering decision request was not found.",
        404,
      )
    case "23505":
      throw new ApiError(
        "CONFLICT",
        "A pending engineering decision already exists for this target.",
        409,
      )
    case "23514":
      throw new ApiError(
        "CONFLICT",
        message.includes("already_decided")
          ? "The engineering decision has already been decided."
          : message.includes("decisions_")
            ? "The engineering decision failed a data integrity check."
            : "The engineering decision is no longer pending.",
        409,
      )
    case "22023": {
      const text = message.includes("advisory_withdrawn")
        ? "A withdrawn advisory cannot be accepted as a risk."
        : message.includes("advisory_not_allowed")
          ? "An advisory cannot be attached to an update decision."
          : message.includes("advisory_match_unknown")
            ? "The advisory match state is unknown and cannot be accepted as a risk."
            : message.includes("advisory_not_linked")
              ? "The advisory is not linked to the current installed component version."
              : message.includes("version_not_current")
                ? "The installed version is not current for this component."
                : message.includes("target_version_required")
                  ? "A target version is required for an update decision."
                  : message.includes("target_not_allowed")
                    ? "A target version is not allowed for a risk acceptance."
                    : message.includes("advisory_required")
                      ? "An advisory is required for a risk acceptance."
                      : message.includes("rationale")
                        ? "A rationale of at least five characters is required."
                        : message.includes("immutable")
                          ? "The engineering decision record cannot be changed."
                          : message.includes("action_unsupported")
                            ? "The engineering decision action is not supported."
                            : "The engineering decision request is not valid for this action or target."
      throw new ApiError("VALIDATION_FAILED", text, 400)
    }
    case "22P02":
      throw new ApiError("VALIDATION_FAILED", "The request or target id is not valid.", 400)
    default:
      throw error instanceof Error ? error : new Error("The engineering decision action failed.")
  }
}

@Injectable()
export class EngineeringService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async overview(identity: Identity): Promise<EngineeringOverviewView> {
    return this.database.withTransaction(
      { identity: { accountId: identity.accountId, userId: identity.userId } },
      async (transaction) => {
        const componentsResult = await transaction.query<ComponentRow>(
          `select c.id, c.component_key, c.name, c.category, c.owner_name, c.criticality,
                  c.exposure, c.lifecycle_status,
                  i.environment, i.ecosystem, i.version as installed_version, i.last_seen_at,
                  r.version as latest_version, r.release_url, r.notes_url,
                  r.fetched_at as latest_fetched_at,
                  (select count(*)::int
                     from engineering.component_advisories ca
                     join engineering.advisories a on a.id = ca.advisory_id
                    where ca.component_id = c.id
                      and ca.installed_version = i.version
                      and a.withdrawn_at is null) as advisory_count
             from engineering.components c
             left join engineering.installations i
               on i.component_id = c.id and i.is_current
             left join engineering.releases r
               on r.component_id = c.id and r.is_latest
            order by c.name, i.environment nulls last, c.id`,
        )

        const components: EngineeringComponentInstallationView[] = componentsResult.rows.map(
          (row) => ({
            componentId: row.id,
            componentKey: row.component_key,
            name: row.name,
            category: asCategory(row.category),
            ownerName: row.owner_name,
            criticality: row.criticality as EngineeringComponentInstallationView["criticality"],
            exposure: row.exposure as EngineeringComponentInstallationView["exposure"],
            lifecycleStatus: row.lifecycle_status as EngineeringLifecycleStatus,
            environment: row.environment,
            ecosystem: row.ecosystem,
            installedVersion: row.installed_version,
            latestVersion: row.latest_version,
            updateAvailable: isUpdateAvailable(row.installed_version, row.latest_version),
            releaseUrl: row.release_url,
            notesUrl: row.notes_url,
            advisoryCount: Number(row.advisory_count ?? 0),
            lastSeenAt: isoOrNull(row.last_seen_at),
            latestFetchedAt: isoOrNull(row.latest_fetched_at),
          }),
        )

        const advisoriesResult = await transaction.query<AdvisoryRow>(
          `select ca.id, c.name as component_name,
                  string_agg(distinct i.environment, ', ' order by i.environment) as environment,
                  ca.installed_version, a.advisory_id, a.summary, a.severity,
                  case when a.withdrawn_at is not null then 'withdrawn' else ca.match_status end
                    as match_status,
                  ca.affected_range, ca.fixed_version, a.withdrawn_at,
                  a.references_urls, a.fetched_at, ca.last_seen_at
             from engineering.component_advisories ca
             join engineering.advisories a on a.id = ca.advisory_id
             join engineering.components c on c.id = ca.component_id
             join engineering.installations i
               on i.component_id = ca.component_id
              and i.version = ca.installed_version
              and i.is_current
            group by ca.id, c.name, a.id
            order by (a.withdrawn_at is not null),
                     case a.severity
                       when 'critical' then 0 when 'high' then 1 when 'medium' then 2
                       when 'low' then 3 when 'informational' then 4 else 5
                     end,
                     a.advisory_id, c.name
            limit 500`,
        )

        const summaryResult = await transaction.query<AdvisorySummaryRow>(
          `select
             (select count(distinct ca.id)::int
                from engineering.component_advisories ca
                join engineering.installations i
                  on i.component_id = ca.component_id
                 and i.version = ca.installed_version
                 and i.is_current) as advisory_total,
             (select count(distinct ca.id)::int
                from engineering.component_advisories ca
                join engineering.advisories a on a.id = ca.advisory_id
                join engineering.installations i
                  on i.component_id = ca.component_id
                 and i.version = ca.installed_version
                 and i.is_current
               where a.withdrawn_at is null
                 and a.severity in ('critical', 'high')) as critical_or_high,
             (select count(distinct ca.component_id)::int
                from engineering.component_advisories ca
                join engineering.advisories a on a.id = ca.advisory_id
                join engineering.installations i
                  on i.component_id = ca.component_id
                 and i.version = ca.installed_version
                 and i.is_current
               where a.withdrawn_at is null) as components_with_advisories`,
        )
        const advisorySummary = summaryResult.rows[0]

        const advisories: EngineeringAdvisoryView[] = advisoriesResult.rows.map((row) => ({
          id: row.id,
          componentName: row.component_name,
          environment: row.environment,
          installedVersion: row.installed_version,
          advisoryId: row.advisory_id,
          summary: row.summary,
          severity: normalizeSeverity(row.severity),
          matchStatus: row.match_status as EngineeringAdvisoryView["matchStatus"],
          affectedRange: row.affected_range,
          fixedVersion: row.fixed_version,
          withdrawnAt: isoOrNull(row.withdrawn_at),
          references: strings(row.references_urls),
          fetchedAt: iso(row.fetched_at),
          lastSeenAt: iso(row.last_seen_at),
        }))

        const sourcesResult = await transaction.query<SourceRow>(
          `select source, status, last_attempt_at, last_success_at, last_error_code,
                  consecutive_failures
             from engineering.source_states
            order by source`,
        )
        const sources: EngineeringSourceStateView[] = sourcesResult.rows.map((row) => ({
          source: row.source,
          status: row.status as EngineeringSourceStateView["status"],
          lastAttemptAt: isoOrNull(row.last_attempt_at),
          lastSuccessAt: isoOrNull(row.last_success_at),
          lastErrorCode: row.last_error_code,
          consecutiveFailures: row.consecutive_failures,
        }))

        const runsResult = await transaction.query<RunRow>(
          `select id, source, status, started_at, finished_at, records_observed, error_code
             from engineering.source_sync_runs
            order by started_at desc, id desc
            limit 20`,
        )
        const recentRuns: EngineeringSourceRunView[] = runsResult.rows.map((row) => ({
          id: row.id,
          source: row.source,
          status: row.status as EngineeringSourceRunView["status"],
          startedAt: iso(row.started_at),
          finishedAt: isoOrNull(row.finished_at),
          recordsObserved: row.records_observed,
          errorCode: row.error_code,
        }))

        const leasesResult = await transaction.query<LeaseRow>(
          `select job_key, next_run_at, lease_owner, lease_until, last_run_at,
                  last_status, last_error_code
             from engineering.job_leases
            order by job_key`,
        )
        const leases: EngineeringJobLeaseView[] = leasesResult.rows.map((row) => ({
          jobKey: row.job_key,
          nextRunAt: iso(row.next_run_at),
          leaseOwner: row.lease_owner,
          leaseUntil: isoOrNull(row.lease_until),
          lastRunAt: isoOrNull(row.last_run_at),
          lastStatus: row.last_status as EngineeringJobLeaseView["lastStatus"],
          lastErrorCode: row.last_error_code,
        }))

        const decisionsResult = await transaction.query<DecisionRow>(
          `select * from engineering.list_decisions($1)`,
          [identity.userId],
        )
        const decisions: EngineeringDecisionView[] = decisionsResult.rows.map(toDecisionView)

        const releaseEvidenceResult = await transaction.query<ReleaseEvidenceRow>(
          `select id, repository, release_sha, environment, evidence_type, source_id,
                  fingerprint, status, title, summary, url, occurred_at, captured_at, payload
             from engineering.release_evidence
            order by captured_at desc, id desc
            limit 200`,
        )
        const releaseEvidence: EngineeringReleaseEvidenceView[] =
          releaseEvidenceResult.rows.map(toReleaseEvidenceView)

        const componentIds = new Set(components.map((entry) => entry.componentId))
        const installed = new Set(
          components
            .filter((entry) => entry.installedVersion !== null)
            .map((entry) => entry.componentId),
        )
        const withUpdates = new Set(
          components
            .filter((entry) => entry.updateAvailable === true)
            .map((entry) => entry.componentId),
        )
        const unknownUpdate = new Set(
          components
            .filter((entry) => entry.installedVersion !== null && entry.updateAvailable === null)
            .map((entry) => entry.componentId),
        )
        const summary: EngineeringOverviewSummary = {
          totalComponents: componentIds.size,
          installedComponents: installed.size,
          componentsWithUpdates: withUpdates.size,
          componentsWithUnknownUpdateState: unknownUpdate.size,
          componentsWithAdvisories: Number(advisorySummary?.components_with_advisories ?? 0),
          criticalOrHighAdvisories: Number(advisorySummary?.critical_or_high ?? 0),
          unhealthySources: sources.filter(
            (source) => source.status === "failed" || source.status === "degraded",
          ).length,
        }

        return {
          generatedAt: new Date().toISOString(),
          summary,
          advisoryTotal: Number(advisorySummary?.advisory_total ?? advisories.length),
          components,
          advisories,
          decisions,
          releaseEvidence,
          sources,
          recentRuns,
          leases,
        }
      },
    )
  }

  async requestDecision(input: {
    accountId: string
    userId: string
    actionType: EngineeringDecisionAction
    componentId: string
    installedVersion: string
    targetVersion?: string
    advisoryCode?: string
    rationale: string
    context: RequestContext
  }): Promise<EngineeringDecisionView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DecisionRow>(
            `select * from engineering.request_decision($1, $2, $3, $4, $5, $6, $7)`,
            [
              input.userId,
              input.actionType,
              input.componentId,
              input.installedVersion,
              input.targetVersion ?? null,
              input.advisoryCode ?? null,
              input.rationale,
            ],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The engineering decision request was not returned.")
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action: "engineering.decision_requested",
            targetType: "engineering_component",
            targetId: input.componentId,
            afterSummary: {
              decisionId: row.id,
              approvalRequestId: row.approval_request_id,
              reference: row.reference,
              actionType: row.action_type,
              installedVersion: row.installed_version,
              targetVersion: row.target_version,
              advisoryCode: row.advisory_code,
            },
            reason: input.rationale,
            capability: "admin.engineering.request",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          return toDecisionView(row)
        },
      )
    } catch (error) {
      mapDecisionError(error)
    }
  }

  async decideDecision(input: {
    accountId: string
    userId: string
    approvalRequestId: string
    decision: "approve" | "reject"
    reason: string
    context: RequestContext
  }): Promise<EngineeringDecisionView> {
    try {
      return await this.database.withTransaction(
        { identity: { accountId: input.accountId, userId: input.userId } },
        async (transaction) => {
          const result = await transaction.query<DecisionRow>(
            `select * from engineering.decide_decision($1, $2, $3, $4)`,
            [input.userId, input.approvalRequestId, input.decision, input.reason],
          )
          const row = result.rows[0]
          if (!row) throw new Error("The decided engineering decision was not returned.")
          await appendAudit(transaction.client, {
            actorType: "admin",
            actorId: input.userId,
            actorAudience: input.context.audience,
            environment: input.context.environment,
            action:
              input.decision === "approve"
                ? "engineering.decision_approved"
                : "engineering.decision_rejected",
            targetType: "engineering_component",
            targetId: row.component_id,
            afterSummary: {
              decisionId: row.id,
              approvalRequestId: row.approval_request_id,
              reference: row.reference,
              status: row.status,
              actionType: row.action_type,
            },
            reason: input.reason,
            capability: "admin.engineering.decide",
            ip: input.context.ip,
            userAgent: input.context.userAgent,
            correlationId: input.context.correlationId,
          })
          return toDecisionView(row)
        },
      )
    } catch (error) {
      mapDecisionError(error)
    }
  }
}
