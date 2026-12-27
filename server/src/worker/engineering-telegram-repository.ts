import type { Pool, PoolClient } from "pg"

export type EngineeringAlertType = "advisory" | "update" | "decision" | "source_health" | "digest"
export type EngineeringAlertSeverity = "critical" | "high" | "normal"

export interface EngineeringAlertDraft {
  readonly alertType: EngineeringAlertType
  readonly dedupeKey: string
  readonly severity: EngineeringAlertSeverity
  readonly bypassQuietHours: boolean
  readonly title: string
  readonly body: string
  readonly payload: Record<string, unknown>
}

export interface EngineeringAlertDelivery {
  readonly id: string
  readonly alertType: EngineeringAlertType
  readonly title: string
  readonly body: string
  readonly attempts: number
}

export interface AdvisoryAlertCandidate {
  readonly matchId: string
  readonly componentId: string
  readonly componentKey: string
  readonly componentName: string
  readonly installedVersion: string
  readonly advisoryId: string
  readonly summary: string
  readonly severity: "critical" | "high"
  readonly fixedVersion: string | null
  readonly environments: readonly string[]
}

export interface UpdateAlertCandidate {
  readonly componentId: string
  readonly componentKey: string
  readonly componentName: string
  readonly installedVersion: string
  readonly latestVersion: string
  readonly channel: "stable" | "prerelease"
  readonly environments: readonly string[]
}

export interface DecisionAlertCandidate {
  readonly decisionId: string
  readonly approvalReference: string
  readonly actionType: "engineering.update_decision" | "engineering.risk_acceptance"
  readonly componentId: string
  readonly componentName: string
  readonly installedVersion: string
  readonly targetVersion: string | null
  readonly advisoryCode: string | null
  readonly rationale: string
  readonly requestedAt: string
}

export interface SourceHealthAlertCandidate {
  readonly source: string
  readonly status: "degraded" | "failed"
  readonly lastErrorCode: string | null
  readonly consecutiveFailures: number
  readonly lastAttemptAt: string | null
  readonly lastSuccessAt: string | null
}

export interface EngineeringAlertCandidates {
  readonly advisories: readonly AdvisoryAlertCandidate[]
  readonly updates: readonly UpdateAlertCandidate[]
  readonly decisions: readonly DecisionAlertCandidate[]
  readonly sources: readonly SourceHealthAlertCandidate[]
}

export interface EngineeringDigestSnapshot {
  readonly activeHighAdvisories: number
  readonly pendingDecisions: number
  readonly unhealthySources: number
  readonly alertsToday: number
  readonly heldTotal: number
  readonly heldItems: readonly { readonly alertType: string; readonly title: string }[]
}

interface AdvisoryRow {
  match_id: string
  component_id: string
  component_key: string
  component_name: string
  installed_version: string
  advisory_id: string
  summary: string
  severity: string
  fixed_version: string | null
  environments: string[] | null
}

interface UpdateRow {
  component_id: string
  component_key: string
  component_name: string
  installed_version: string
  latest_version: string
  channel: string
  environments: string[] | null
}

interface DecisionRow {
  decision_id: string
  approval_reference: string
  action_type: string
  component_id: string
  component_name: string
  installed_version: string
  target_version: string | null
  advisory_code: string | null
  rationale: string
  requested_at: string | Date
}

interface SourceRow {
  source: string
  status: string
  last_error_code: string | null
  consecutive_failures: number
  last_attempt_at: string | Date | null
  last_success_at: string | Date | null
}

interface DigestRow {
  active_high_advisories: number
  pending_decisions: number
  unhealthy_sources: number
  alerts_today: number
  held_total: number
  held_items: unknown
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function isoOrNull(value: string | Date | null): string | null {
  return value === null ? null : iso(value)
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

/**
 * Durable worker access for Phase 3 Telegram alerts.
 *
 * The worker owns alert inserts and delivery updates under forced RLS. The
 * service-role connection is intentionally not used by the API. Jobs are
 * lease-protected through the existing engineering.job_leases table.
 */
export class EngineeringTelegramRepository {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly leaseMs: number,
  ) {}

  async claimJob(): Promise<boolean> {
    const result = await this.pool.query(
      `insert into engineering.job_leases
         (job_key, next_run_at, lease_owner, lease_until, updated_at)
       values ('engineering_alerts', now(), $1,
               now() + ($2 * interval '1 millisecond'), now())
       on conflict (job_key) do update
         set lease_owner = excluded.lease_owner,
             lease_until = excluded.lease_until,
             updated_at = now()
       where (engineering.job_leases.lease_until is null
              or engineering.job_leases.lease_until <= now())
         and engineering.job_leases.next_run_at <= now()
       returning job_key`,
      [this.workerId, this.leaseMs],
    )
    return result.rowCount === 1
  }

  async completeJob(
    status: "succeeded" | "failed",
    nextRunAt: Date,
    errorCode: string | null,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `update engineering.job_leases
          set lease_owner = null,
              lease_until = null,
              next_run_at = $2,
              last_run_at = now(),
              last_status = $1,
              last_error_code = $3,
              updated_at = now()
        where job_key = 'engineering_alerts'
          and lease_owner = $4`,
      [status, nextRunAt.toISOString(), errorCode, this.workerId],
    )
    return result.rowCount === 1
  }

  async listCandidates(): Promise<EngineeringAlertCandidates> {
    const advisories = await this.pool.query<AdvisoryRow>(
      `select ca.id::text as match_id,
              c.id::text as component_id,
              c.component_key,
              c.name as component_name,
              ca.installed_version,
              a.advisory_id,
              a.summary,
              a.severity,
              ca.fixed_version,
              array(
                select distinct i.environment
                  from engineering.installations i
                 where i.component_id = ca.component_id
                   and i.version = ca.installed_version
                   and i.is_current
                   and i.environment in ('staging', 'production')
                 order by i.environment
              ) as environments
         from engineering.component_advisories ca
         join engineering.advisories a on a.id = ca.advisory_id
         join engineering.components c on c.id = ca.component_id
        where ca.match_status = 'affected'
          and a.withdrawn_at is null
          and a.severity in ('critical', 'high')
          and exists (
            select 1
              from engineering.installations i
             where i.component_id = ca.component_id
               and i.version = ca.installed_version
               and i.is_current
               and i.environment in ('staging', 'production')
          )
        order by case when a.severity = 'critical' then 0 else 1 end,
                 c.name, a.advisory_id, ca.installed_version
        limit 500`,
    )
    const updates = await this.pool.query<UpdateRow>(
      `select c.id::text as component_id,
              c.component_key,
              c.name as component_name,
              i.version as installed_version,
              r.version as latest_version,
              r.channel,
              array_agg(distinct i.environment order by i.environment) as environments
         from engineering.installations i
         join engineering.components c on c.id = i.component_id
         join engineering.releases r
           on r.component_id = c.id and r.is_latest
        where i.is_current
          and i.environment in ('staging', 'production')
          and r.version <> i.version
        group by c.id, c.component_key, c.name, i.version, r.version, r.channel
        order by c.name, i.version
        limit 500`,
    )
    const decisions = await this.pool.query<DecisionRow>(
      `select d.id::text as decision_id,
              d.approval_reference,
              d.action_type,
              c.id::text as component_id,
              c.name as component_name,
              d.installed_version,
              d.target_version,
              a.advisory_id as advisory_code,
              d.rationale,
              d.requested_at
         from engineering.decisions d
         join engineering.components c on c.id = d.component_id
         left join engineering.advisories a on a.id = d.advisory_id
        where d.status = 'pending'
        order by d.requested_at, d.id
        limit 200`,
    )
    const sources = await this.pool.query<SourceRow>(
      `select source, status, last_error_code, consecutive_failures,
              last_attempt_at, last_success_at
         from engineering.source_states
        where status in ('degraded', 'failed')
        order by source`,
    )

    return {
      advisories: advisories.rows.map((row) => ({
        matchId: row.match_id,
        componentId: row.component_id,
        componentKey: row.component_key,
        componentName: row.component_name,
        installedVersion: row.installed_version,
        advisoryId: row.advisory_id,
        summary: row.summary,
        severity: row.severity === "critical" ? "critical" : "high",
        fixedVersion: row.fixed_version,
        environments: row.environments ?? [],
      })),
      updates: updates.rows.map((row) => ({
        componentId: row.component_id,
        componentKey: row.component_key,
        componentName: row.component_name,
        installedVersion: row.installed_version,
        latestVersion: row.latest_version,
        channel: row.channel === "prerelease" ? "prerelease" : "stable",
        environments: row.environments ?? [],
      })),
      decisions: decisions.rows.map((row) => ({
        decisionId: row.decision_id,
        approvalReference: row.approval_reference,
        actionType:
          row.action_type === "engineering.risk_acceptance"
            ? "engineering.risk_acceptance"
            : "engineering.update_decision",
        componentId: row.component_id,
        componentName: row.component_name,
        installedVersion: row.installed_version,
        targetVersion: row.target_version,
        advisoryCode: row.advisory_code,
        rationale: row.rationale,
        requestedAt: iso(row.requested_at),
      })),
      sources: sources.rows.map((row) => ({
        source: row.source,
        status: row.status === "failed" ? "failed" : "degraded",
        lastErrorCode: row.last_error_code,
        consecutiveFailures: Number(row.consecutive_failures),
        lastAttemptAt: isoOrNull(row.last_attempt_at),
        lastSuccessAt: isoOrNull(row.last_success_at),
      })),
    }
  }

  async insertAlerts(
    drafts: readonly EngineeringAlertDraft[],
    quietHours: boolean,
  ): Promise<number> {
    let inserted = 0
    for (const batch of chunks(drafts, 200)) {
      const records = batch.map((draft) => ({
        alert_type: draft.alertType,
        dedupe_key: draft.dedupeKey,
        severity: draft.severity,
        bypass_quiet_hours: draft.bypassQuietHours,
        title: draft.title,
        body: draft.body,
        payload: draft.payload,
      }))
      const result = await this.pool.query(
        `insert into engineering.telegram_alerts
           (alert_type, dedupe_key, severity, bypass_quiet_hours,
            title, body, payload, status)
         select x.alert_type, x.dedupe_key, x.severity, x.bypass_quiet_hours,
                x.title, x.body, x.payload,
                case
                  when x.bypass_quiet_hours or not $2::boolean then 'pending'
                  else 'held'
                end
           from jsonb_to_recordset($1::jsonb) as x(
             alert_type text, dedupe_key text, severity text,
             bypass_quiet_hours boolean, title text, body text, payload jsonb
           )
         on conflict (dedupe_key) do nothing`,
        [JSON.stringify(records), quietHours],
      )
      inserted += result.rowCount ?? 0
    }
    return inserted
  }

  async digestSnapshot(
    dayStart: Date,
    dayEnd: Date,
    cutoff: Date,
  ): Promise<EngineeringDigestSnapshot> {
    const result = await this.pool.query<DigestRow>(
      `select
         (select count(distinct ca.id)::int
            from engineering.component_advisories ca
            join engineering.advisories a on a.id = ca.advisory_id
           where ca.match_status = 'affected'
             and a.withdrawn_at is null
             and a.severity in ('critical', 'high')
             and exists (
               select 1 from engineering.installations i
                where i.component_id = ca.component_id
                  and i.version = ca.installed_version
                  and i.is_current
                  and i.environment in ('staging', 'production')
             )) as active_high_advisories,
         (select count(*)::int from engineering.decisions
           where status = 'pending') as pending_decisions,
         (select count(*)::int from engineering.source_states
           where status in ('degraded', 'failed')) as unhealthy_sources,
         (select count(*)::int from engineering.telegram_alerts
           where created_at >= $1::timestamptz
             and created_at < $2::timestamptz) as alerts_today,
         (select count(*)::int from engineering.telegram_alerts
           where status = 'held'
             and created_at <= $3::timestamptz) as held_total,
         (select coalesce(jsonb_agg(jsonb_build_object(
                    'alertType', h.alert_type,
                    'title', h.title
                  ) order by h.created_at, h.id), '[]'::jsonb)
            from (
              select alert_type, title, created_at, id
                from engineering.telegram_alerts
               where status = 'held'
                 and created_at <= $3::timestamptz
               order by created_at, id
               limit 10
            ) h) as held_items`,
      [dayStart.toISOString(), dayEnd.toISOString(), cutoff.toISOString()],
    )
    const row = result.rows[0]
    const heldItems = Array.isArray(row?.held_items)
      ? row.held_items
          .filter(
            (item): item is { alertType: string; title: string } =>
              typeof item === "object" &&
              item !== null &&
              typeof (item as { alertType?: unknown }).alertType === "string" &&
              typeof (item as { title?: unknown }).title === "string",
          )
          .map((item) => ({ alertType: item.alertType, title: item.title }))
      : []
    return {
      activeHighAdvisories: Number(row?.active_high_advisories ?? 0),
      pendingDecisions: Number(row?.pending_decisions ?? 0),
      unhealthySources: Number(row?.unhealthy_sources ?? 0),
      alertsToday: Number(row?.alerts_today ?? 0),
      heldTotal: Number(row?.held_total ?? 0),
      heldItems,
    }
  }

  async insertDigest(draft: EngineeringAlertDraft, cutoff: Date): Promise<boolean> {
    const client = await this.pool.connect()
    try {
      await client.query("begin")
      const inserted = await this.insertDraft(client, draft, true)
      if (inserted) {
        await client.query(
          `update engineering.telegram_alerts
              set status = 'digested'
            where status = 'held'
              and created_at <= $1::timestamptz`,
          [cutoff.toISOString()],
        )
      }
      await client.query("commit")
      return inserted
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  private async insertDraft(
    client: PoolClient,
    draft: EngineeringAlertDraft,
    pending: boolean,
  ): Promise<boolean> {
    const result = await client.query(
      `insert into engineering.telegram_alerts
         (alert_type, dedupe_key, severity, bypass_quiet_hours,
          title, body, payload, status, available_at)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, now())
       on conflict (dedupe_key) do nothing`,
      [
        draft.alertType,
        draft.dedupeKey,
        draft.severity,
        draft.bypassQuietHours,
        draft.title,
        draft.body,
        JSON.stringify(draft.payload),
        pending ? "pending" : "held",
      ],
    )
    return result.rowCount === 1
  }

  async claimDeliveries(limit: number): Promise<readonly EngineeringAlertDelivery[]> {
    const bounded = Math.max(1, Math.min(100, Math.trunc(limit)))
    const result = await this.pool.query<{
      id: string
      alert_type: string
      title: string
      body: string
      attempts: number
    }>(
      `with due as (
         select id
           from engineering.telegram_alerts
          where status = 'pending'
            and available_at <= now()
          order by available_at, created_at, id
          limit $1
          for update skip locked
       )
       update engineering.telegram_alerts a
          set attempts = a.attempts + 1,
              last_attempt_at = now(),
              available_at = now() + ($2 * interval '1 millisecond')
         from due
        where a.id = due.id
        returning a.id, a.alert_type, a.title, a.body, a.attempts`,
      [bounded, this.leaseMs],
    )
    return result.rows.map((row) => ({
      id: row.id,
      alertType: row.alert_type as EngineeringAlertType,
      title: row.title,
      body: row.body,
      attempts: Number(row.attempts),
    }))
  }

  async markSent(id: string, telegramMessageId: string): Promise<boolean> {
    const result = await this.pool.query(
      `update engineering.telegram_alerts
          set status = 'sent',
              sent_at = now(),
              telegram_message_id = $2,
              last_error_code = null
        where id = $1
          and status = 'pending'`,
      [id, telegramMessageId.slice(0, 80)],
    )
    return result.rowCount === 1
  }

  async markFailed(
    id: string,
    errorCode: string,
    availableAt: Date,
    deadLetter: boolean,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `update engineering.telegram_alerts
          set status = case when $4::boolean then 'failed' else 'pending' end,
              last_error_code = $2,
              available_at = case
                when $4::boolean then available_at
                else $3::timestamptz
              end
        where id = $1
          and status = 'pending'`,
      [id, errorCode.slice(0, 80), availableAt.toISOString(), deadLetter],
    )
    return result.rowCount === 1
  }
}
