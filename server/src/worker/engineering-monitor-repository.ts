import type { Pool } from "pg"

import type { NpmLatestRelease, OsvMatchRecord } from "../integrations/engineering"

export interface EngineeringWatchTarget {
  readonly componentId: string
  readonly name: string
  readonly version: string
  readonly targetKey: string
}

export interface EngineeringTargetPage {
  readonly targets: readonly EngineeringWatchTarget[]
  readonly hasMore: boolean
}

export type EngineeringSourceKey = "osv" | "npm_registry"
export type EngineeringJobKey = "osv_advisories" | "npm_registry_releases"

interface TargetRow {
  component_id: string
  name: string
  version: string
  target_key: string
}

interface CursorRow {
  target_cursor: string | null
}

export class EngineeringMonitorRepository {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly leaseMs: number,
  ) {}

  async claimJob(jobKey: EngineeringJobKey): Promise<boolean> {
    const result = await this.pool.query(
      `insert into engineering.job_leases
         (job_key, next_run_at, lease_owner, lease_until, updated_at)
       values ($1, now(), $2, now() + ($3 * interval '1 millisecond'), now())
       on conflict (job_key) do update
         set lease_owner = excluded.lease_owner,
             lease_until = excluded.lease_until,
             updated_at = now()
       where (engineering.job_leases.lease_until is null
              or engineering.job_leases.lease_until <= now())
         and engineering.job_leases.next_run_at <= now()
       returning job_key`,
      [jobKey, this.workerId, this.leaseMs],
    )
    return result.rowCount === 1
  }

  async completeJob(
    jobKey: EngineeringJobKey,
    status: "succeeded" | "failed",
    nextRunAt: Date,
    errorCode: string | null,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `update engineering.job_leases
          set lease_owner = null,
              lease_until = null,
              next_run_at = $3,
              last_run_at = now(),
              last_status = $2,
              last_error_code = $4,
              updated_at = now()
        where job_key = $1
          and lease_owner = $5`,
      [jobKey, status, nextRunAt.toISOString(), errorCode, this.workerId],
    )
    return result.rowCount === 1
  }

  async beginRun(source: EngineeringSourceKey): Promise<string> {
    await this.pool.query(
      `insert into engineering.source_states (source)
       values ($1)
       on conflict (source) do nothing`,
      [source],
    )
    await this.pool.query(
      `update engineering.source_sync_runs
          set status = 'failed',
              finished_at = now(),
              error_code = 'run_stale'
        where source = $1
          and status = 'running'
          and started_at < now() - (greatest($2, 1) * interval '1 millisecond')`,
      [source, this.leaseMs * 2],
    )
    const result = await this.pool.query<{ id: string }>(
      `insert into engineering.source_sync_runs (source, status, started_at)
       values ($1, 'running', now())
       returning id`,
      [source],
    )
    const id = result.rows[0]?.id
    if (!id) throw new Error("The engineering source run could not be recorded.")
    return id
  }

  async finishRun(
    runId: string,
    status: "succeeded" | "failed",
    recordsObserved: number,
    errorCode: string | null,
  ): Promise<void> {
    await this.pool.query(
      `update engineering.source_sync_runs
          set status = $2,
              finished_at = now(),
              records_observed = $3,
              error_code = $4
        where id = $1`,
      [runId, status, Math.max(0, Math.trunc(recordsObserved)), errorCode],
    )
  }

  async recordSourceProgress(source: EngineeringSourceKey): Promise<void> {
    await this.pool.query(
      `insert into engineering.source_states
         (source, status, last_attempt_at, updated_at)
       values ($1, 'never_synced', now(), now())
       on conflict (source) do update
         set status = case
               when engineering.source_states.status = 'never_synced'
                 then 'healthy'
               else engineering.source_states.status
             end,
             last_attempt_at = now(),
             last_success_at = now(),
             updated_at = now()`,
      [source],
    )
  }

  async recordSourceSuccess(source: EngineeringSourceKey): Promise<void> {
    await this.pool.query(
      `insert into engineering.source_states
         (source, status, last_attempt_at, last_success_at, last_error_code,
          consecutive_failures, cycle_has_failures, updated_at)
       values ($1, 'healthy', now(), now(), null, 0, false, now())
       on conflict (source) do update
         set status = case
               when engineering.source_states.cycle_has_failures
                 then engineering.source_states.status
               else 'healthy'
             end,
             last_attempt_at = now(),
             last_success_at = now(),
             last_error_code = case
               when engineering.source_states.cycle_has_failures
                 then engineering.source_states.last_error_code
               else null
             end,
             consecutive_failures = case
               when engineering.source_states.cycle_has_failures
                 then engineering.source_states.consecutive_failures
               else 0
             end,
             cycle_has_failures = false,
             updated_at = now()`,
      [source],
    )
  }

  async recordSourceFailure(source: EngineeringSourceKey, errorCode: string): Promise<void> {
    await this.pool.query(
      `insert into engineering.source_states
         (source, status, last_attempt_at, last_error_code, consecutive_failures,
          cycle_has_failures, updated_at)
       values ($1, 'degraded', now(), $2, 1, true, now())
       on conflict (source) do update
         set status = case
               when engineering.source_states.consecutive_failures + 1 >= 2 then 'failed'
               else 'degraded'
             end,
             last_attempt_at = now(),
             last_error_code = $2,
             consecutive_failures = engineering.source_states.consecutive_failures + 1,
             cycle_has_failures = true,
             updated_at = now()`,
      [source, errorCode.slice(0, 80)],
    )
  }

  async getSourceCursor(source: EngineeringSourceKey): Promise<string | null> {
    const result = await this.pool.query<CursorRow>(
      `select target_cursor from engineering.source_states where source = $1`,
      [source],
    )
    return result.rows[0]?.target_cursor ?? null
  }

  async setSourceCursor(source: EngineeringSourceKey, cursor: string | null): Promise<void> {
    await this.pool.query(
      `update engineering.source_states
          set target_cursor = $2,
              updated_at = now()
        where source = $1`,
      [source, cursor],
    )
  }

  async listTargets(
    ecosystem: string,
    afterKey: string | null = null,
    limit = 200,
  ): Promise<EngineeringTargetPage> {
    const bounded = Math.max(1, Math.min(1_000, Math.trunc(limit)))
    const result = await this.pool.query<TargetRow>(
      `with targets as (
         select distinct i.component_id, c.name, i.version,
                c.name || '|' || i.version || '|' || i.component_id::text as target_key
           from engineering.installations i
           join engineering.components c on c.id = i.component_id
          where i.is_current
            and i.environment in ('staging', 'production')
            and i.ecosystem = $1
       )
       select component_id, name, version, target_key
         from targets
        where ($2::text is null or target_key > $2)
        order by target_key
        limit $3`,
      [ecosystem, afterKey, bounded + 1],
    )
    const rows = result.rows.slice(0, bounded)
    return {
      targets: rows.map((row) => ({
        componentId: row.component_id,
        name: row.name,
        version: row.version,
        targetKey: row.target_key,
      })),
      hasMore: result.rows.length > bounded,
    }
  }

  async replaceMatches(
    target: EngineeringWatchTarget,
    matches: readonly OsvMatchRecord[],
  ): Promise<number> {
    const client = await this.pool.connect()
    try {
      await client.query("begin")
      await client.query(
        `delete from engineering.component_advisories
          where component_id = $1 and installed_version = $2`,
        [target.componentId, target.version],
      )
      for (const match of matches) {
        const advisory = await client.query<{ id: string }>(
          `insert into engineering.advisories
             (source, advisory_id, summary, severity, published_at, modified_at,
              withdrawn_at, references_urls, raw_evidence, fetched_at)
           values
             ('osv', $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, now())
           on conflict (source, advisory_id) do update
             set summary = excluded.summary,
                 severity = excluded.severity,
                 published_at = excluded.published_at,
                 modified_at = excluded.modified_at,
                 withdrawn_at = excluded.withdrawn_at,
                 references_urls = excluded.references_urls,
                 raw_evidence = excluded.raw_evidence,
                 fetched_at = now()
           returning id`,
          [
            match.advisory.advisoryId,
            match.advisory.summary,
            match.advisory.severity,
            match.advisory.publishedAt,
            match.advisory.modifiedAt,
            match.advisory.withdrawnAt,
            JSON.stringify(match.advisory.references),
            JSON.stringify({
              id: match.advisory.advisoryId,
              severity: match.advisory.severity,
              publishedAt: match.advisory.publishedAt,
              modifiedAt: match.advisory.modifiedAt,
              withdrawnAt: match.advisory.withdrawnAt,
            }),
          ],
        )
        const advisoryRowId = advisory.rows[0]?.id
        if (!advisoryRowId) throw new Error("The advisory could not be recorded.")
        await client.query(
          `insert into engineering.component_advisories
             (component_id, advisory_id, installed_version, match_status,
              affected_range, fixed_version, last_seen_at)
           values ($1, $2, $3, $4, $5, $6, now())
           on conflict (component_id, advisory_id, installed_version) do update
             set match_status = excluded.match_status,
                 affected_range = excluded.affected_range,
                 fixed_version = excluded.fixed_version,
                 last_seen_at = now()`,
          [
            target.componentId,
            advisoryRowId,
            target.version,
            match.matchStatus,
            match.affectedRange,
            match.fixedVersion,
          ],
        )
      }
      await client.query("commit")
      return matches.length
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  async recordLatestRelease(release: NpmLatestRelease): Promise<void> {
    const client = await this.pool.connect()
    try {
      await client.query("begin")
      await client.query(
        `update engineering.releases
            set is_latest = false
          where component_id = $1
            and source = 'npm_registry'
            and version <> $2
            and is_latest`,
        [release.target.componentId, release.version],
      )
      await client.query(
        `insert into engineering.releases
           (component_id, source, version, channel, is_latest, release_url, notes_url, fetched_at)
         values ($1, 'npm_registry', $2, $3, true, $4, $5, now())
         on conflict (component_id, source, version) do update
           set channel = excluded.channel,
               is_latest = true,
               release_url = excluded.release_url,
               notes_url = excluded.notes_url,
               fetched_at = now()`,
        [
          release.target.componentId,
          release.version,
          release.channel,
          release.releaseUrl,
          release.notesUrl,
        ],
      )
      await client.query("commit")
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }
}
