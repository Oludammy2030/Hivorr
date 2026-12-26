import { Inject, Injectable } from "@nestjs/common"

import { DatabaseService } from "../../db/database.service"
import {
  isUpdateAvailable,
  normalizeSeverity,
  type EngineeringAdvisoryView,
  type EngineeringCategory,
  type EngineeringComponentInstallationView,
  type EngineeringJobLeaseView,
  type EngineeringLifecycleStatus,
  type EngineeringOverviewSummary,
  type EngineeringOverviewView,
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
  return [
    "runtime",
    "framework",
    "library",
    "database",
    "storage",
    "infrastructure",
    "security_tool",
    "observability",
    "testing",
    "external_service",
    "unknown",
  ].includes(value)
    ? (value as EngineeringCategory)
    : "unknown"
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
             (select count(*)::int
                from engineering.component_advisories ca
                join engineering.installations i
                  on i.component_id = ca.component_id
                 and i.version = ca.installed_version
                 and i.is_current) as advisory_total,
             (select count(*)::int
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
          sources,
          recentRuns,
          leases,
        }
      },
    )
  }
}
