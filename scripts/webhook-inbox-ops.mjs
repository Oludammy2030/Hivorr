#!/usr/bin/env node
// Read-only inspection and replay helper for finance.webhook_inbox_events
// (EP-02-044). Never selects or prints raw_body. Uses WORKER_DATABASE_URL (or
// DATABASE_URL for local/owner use); the requeue operation calls the
// security-definer function and should be run with a worker/owner credential.
import { Client } from "pg"

const args = process.argv.slice(2)
const requeueIndex = args.indexOf("--requeue")
const requeueId = requeueIndex >= 0 ? args[requeueIndex + 1] : null
const limitIndex = args.indexOf("--limit")
const limit = limitIndex >= 0 ? Number(args[limitIndex + 1]) : 20

if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
  console.error("--limit must be an integer between 1 and 200")
  process.exit(1)
}
if (
  requeueId !== null &&
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requeueId)
) {
  console.error("--requeue requires a UUID")
  process.exit(1)
}

// --requeue executes the worker-only definer function (worker credential is
// correct). Listing reads metadata directly, which is intentionally owner-only
// because the inbox table has no app-role grants; use the migrator credential.
const connectionString = requeueId
  ? (process.env.WORKER_DATABASE_URL ?? process.env.DATABASE_URL)
  : (process.env.MIGRATOR_DATABASE_URL ?? process.env.DATABASE_URL)
if (!connectionString) {
  console.error(
    requeueId
      ? "WORKER_DATABASE_URL or DATABASE_URL is required for --requeue"
      : "MIGRATOR_DATABASE_URL or owner DATABASE_URL is required for read-only listing",
  )
  process.exit(1)
}

const client = new Client({ connectionString })
try {
  await client.connect()
  if (requeueId) {
    const result = await client.query(
      "select finance.requeue_webhook_event($1::uuid) as requeued",
      [requeueId],
    )
    const requeued = result.rows[0]?.requeued === true
    console.log(JSON.stringify({ eventId: requeueId, requeued }))
    if (!requeued) process.exitCode = 2
  } else {
    const health = await client.query(
      "select pending, processing, ignored, dead_lettered, oldest_pending_at from finance.webhook_inbox_health()",
    )
    const events = await client.query(
      `select id, provider, event_key, status, attempts, result_code, last_error,
              received_at, updated_at, processed_at, replay_count, replayed_at
         from finance.webhook_inbox_events
        where status in ('received', 'processing', 'dead_lettered', 'ignored')
        order by case status when 'dead_lettered' then 0 when 'received' then 1
                 when 'processing' then 2 else 3 end, received_at asc
        limit $1`,
      [limit],
    )
    const storage = await client.query(
      `select count(*)::int as rows,
              pg_total_relation_size('finance.webhook_inbox_events')::bigint as total_bytes
         from finance.webhook_inbox_events`,
    )
    const totalBytes = Number(storage.rows[0]?.total_bytes ?? 0)
    const maxBytesEnv = process.env.MAX_WEBHOOK_INBOX_BYTES?.trim()
    const maxBytesConfigured = maxBytesEnv !== undefined && maxBytesEnv !== ""
    const maxBytes = maxBytesConfigured ? Number(maxBytesEnv) : null
    const invalidMaxBytes =
      maxBytesConfigured &&
      (!/^\d+$/.test(maxBytesEnv) || !Number.isFinite(maxBytes) || maxBytes < 0)
    const storageResult = {
      rows: Number(storage.rows[0]?.rows ?? 0),
      totalBytes,
      maxBytes: invalidMaxBytes ? null : maxBytes,
      maxBytesConfigured,
      invalidMaxBytes,
      overThreshold: !invalidMaxBytes && maxBytes !== null && totalBytes > maxBytes,
    }
    console.log(
      JSON.stringify(
        { health: health.rows[0] ?? null, storage: storageResult, events: events.rows },
        null,
        2,
      ),
    )
    if (invalidMaxBytes) {
      console.error(
        "MAX_WEBHOOK_INBOX_BYTES must be a non-negative integer; refusing to report storage as within threshold",
      )
      process.exitCode = 2
    } else if (storageResult.overThreshold) {
      console.error(
        `webhook inbox storage ${totalBytes} bytes exceeds MAX_WEBHOOK_INBOX_BYTES=${maxBytes}; review retention/capacity`,
      )
      process.exitCode = 3
    }
  }
} catch (error) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined
  if (code === "42501" && !requeueId) {
    console.error(
      "permission denied: read-only listing requires the migrator/owner credential (MIGRATOR_DATABASE_URL or owner DATABASE_URL); WORKER_DATABASE_URL is only for --requeue",
    )
  } else {
    console.error(error instanceof Error ? error.message : "webhook inbox operation failed")
  }
  process.exitCode = 1
} finally {
  await client.end().catch(() => undefined)
}
