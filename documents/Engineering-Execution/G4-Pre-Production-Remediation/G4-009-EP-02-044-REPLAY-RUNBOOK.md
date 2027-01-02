# G4-009 EP-02-044 - Webhook Inbox Replay and Operations Runbook

| Field | Value |
|---|---|
| **Task** | `G4-009` EP-02-044 durable Paystack webhook inbox |
| **Status** | Operational procedure for the implemented inbox; not acceptance/closure of EP-02-044 or `G4-009` |
| **Date** | 2027-01-02 |
| **Applies to** | `finance.webhook_inbox_events`, `finance.webhook_inbox_health()`, `finance.requeue_webhook_event(uuid)`, `WebhookProcessingWorker` |
| **Secret handling** | Read-only listing requires the migrator/owner credential (`MIGRATOR_DATABASE_URL` or an owner `DATABASE_URL`) because the inbox table has no app-role table grants. Replay (`--requeue`) works with the worker credential (`WORKER_DATABASE_URL`). Never paste connection strings, raw provider payloads or signatures into tickets/logs/docs. |

## 1. Normal operation

- API `POST /v1/webhooks/paystack` verifies the HMAC signature, stores the exact raw bytes in `finance.webhook_inbox_events` (dedupe key = SHA-256 of raw bytes) and returns HTTP 200 with `accepted: true, posted: false, reason: queued` (or `duplicate`).
- The worker (`WebhookProcessingWorker` inside `server/src/worker.ts`) polls with lease/`SKIP LOCKED`, verifies each transaction with Paystack (authority), posts through the existing idempotent deposit path, retries transient failures with backoff, and dead-letters exhausted/permanent failures.
- Worker health: private port `:3001` `GET /health/queue` (or `/health/ready`) includes `webhookInbox: { pending, processing, ignored, deadLettered, oldestPendingAt }`. It never exposes raw bodies, keys or account identifiers.

## 2. Read-only inspection (safe on staging/production)

Run from a trusted operator session with the **migrator/owner** environment (never in CI logs with secrets):

```bash
node scripts/webhook-inbox-ops.mjs --limit 20
```

The listing path uses `MIGRATOR_DATABASE_URL` (fallback owner `DATABASE_URL`) because the forced-RLS inbox table grants no direct SELECT to `hivorr_worker`; using the worker credential for listing returns `42501` and the script prints a clear hint. The output contains only counts and metadata (`id`, `provider`, `event_key`, `status`, `attempts`, `result_code`, `last_error`, timestamps, replay counters), plus a `storage` summary (`rows`, `totalBytes`, optional `maxBytes`/`overThreshold` from `MAX_WEBHOOK_INBOX_BYTES`), and never selects `raw_body`. Set `MAX_WEBHOOK_INBOX_BYTES` to a capacity alert threshold for operator/monitoring use.

Equivalent read-only SQL for a SQL console (no payload column):

```sql
select pending, processing, ignored, dead_lettered, oldest_pending_at
  from finance.webhook_inbox_health();

select id, provider, event_key, status, attempts, result_code, last_error,
       received_at, updated_at, processed_at, replay_count, replayed_at
  from finance.webhook_inbox_events
 where status in ('received', 'processing', 'dead_lettered', 'ignored')
 order by received_at asc
 limit 50;
```

`processing` with a stale `locked_until` is reclaimed automatically by the next claim (lease expiry). `received` with a future `available_at` is waiting for retry backoff. `dead_lettered` needs operator review before replay.

## 3. Replay procedure (worker-only control)

Use only after identifying a terminal `dead_lettered` (or intentionally `ignored`) event that should be reprocessed from its stored raw payload; `completed` deposits are safe to replay too because posting is idempotent on `(provider, provider_reference)` and the ledger idempotency key, but normally need no replay.

1. Confirm the worker is running this release and `/health/queue` is `200` with `webhookInbox` present.
2. Inspect the event with the read-only query/script and record its `id`, `provider`, `event_key`, `attempts`, `result_code`, and `last_error` in the incident/change record (no raw body).
3. Fix the underlying cause first (provider credential/mode, collection account, migration/grant, worker availability).
4. Requeue:

```bash
node scripts/webhook-inbox-ops.mjs --requeue <event-uuid>
```

or SQL:

```sql
select finance.requeue_webhook_event('<event-uuid>'::uuid);
```

The function only accepts terminal states (`completed`, `ignored`, `dead_lettered`), resets status to `received`/attempts to 0, clears the prior error, increments `replay_count`, records `replayed_at` and leaves the raw payload, digest and event key immutable. It returns `false` for non-terminal rows.
5. Watch `webhookInbox.pending`/`deadLettered` and worker logs (`webhook event processed` with `resultCode: posted`, or `webhook event dead-lettered`). Verify exactly one provider reference/ledger posting for the reference.

Do not run SQL `UPDATE`/`DELETE` on the inbox table as an operator: the table is forced-RLS/definer-only and has an immutability/no-delete trigger. Do not add a public/admin read or replay API without a separate authorised task.

## 4. Alerts and thresholds to watch

- Automated monitor: `.github/workflows/monitor-production-worker.yml` runs every 15 minutes (and manual dispatch) against the production worker private `/health/queue` via `FLY_API_TOKEN_WORKER`, compares its `releaseSha` with the production API `/v1/health/live`, and runs `node scripts/check-worker-health.mjs --expect-sha ... --environment production --max-oldest-pending-minutes 10`. A failed run is the alert: dead-lettered webhook events (`deadLettered > 0`), oldest pending older than 10 minutes (configurable), release drift from API, missing `webhookInbox`, or unreachable worker health endpoint.
- Monitor operational prerequisites: the scheduled workflow must run from the repository default branch, the GitHub `production` environment must not require manual reviewer/wait-timer approval that would leave scheduled runs pending, and someone/a notification integration must watch failed Actions runs (a failed run does not by itself send an external message). During a rollout, worker-before-API promotion can briefly report release drift; the next successful API promotion clears it. Keep the production worker running (not scaled to zero) so the SSH health probe can reach it.
- Manual/CI check: `node scripts/check-worker-health.mjs --file worker-health.json --expect-sha <sha> --environment production --max-oldest-pending-minutes 10` (also supports `--url` or `--json`; prints counts/metadata only, never raw payloads). Production and staging deploy workflows run the same check during deploy before scaling staging down.
- `webhookInbox.deadLettered > 0` on any worker health probe (page/investigate).
- `webhookInbox.pending` rising or `oldestPendingAt` older than a few minutes while provider traffic is expected.
- Repeated `webhook inbox poll failed` logs (database connectivity/grant/migration problem; the worker polls every second when idle).
- Storage growth: `node scripts/webhook-inbox-ops.mjs` includes `storage.rows`/`storage.totalBytes`; alert when `totalBytes` crosses the operator-chosen `MAX_WEBHOOK_INBOX_BYTES` threshold or rows grow unexpectedly (no purge while retention is open).
- Startup warning `worker.webhook_paystack_key_missing` when neither Paystack key is configured; also check `worker.started` fields `paystackKeyTestConfigured`/`paystackKeyLiveConfigured`, `workerId` and `releaseSha`, and `/health/queue` (`workerId`/`releaseSha`). Both API and worker must have the key for the active mode (`PAYSTACK_SECRET_KEY_TEST` in staging; the approved live key in production) so intake signature verification and worker transaction verification both work.

## 5. Deployment, rollback and retention procedures (P-1..P-4 hardened)

- **Migration before deploy (P-3):** `deploy-production.yml` checks out the release commit and runs `verify-migration-history.mjs` as the production migrator before promotion; any pending migration, missing release migration or checksum drift refuses the promotion. `migrate-production.yml` remains the manual founder-only apply workflow and shares the production concurrency group. Staging applies/verifies migrations inline before deploy.
- **Worker and API promotion (P-1):** `deploy-production.yml` declares `deploy-worker` (requires `FLY_API_TOKEN_WORKER` and `vars.PRODUCTION_WORKER_DEPLOY_TARGET` default `hivorr-production-worker`), verifies the worker database role, deploys the same `registry.fly.io/hivorr-staging-api:staging-<release_sha>` image with `fly.production.worker.toml`, stamps `RELEASE_SHA`, and smokes worker `/health/queue` with `check-worker-health.mjs --expect-sha <release_sha> --environment production --max-oldest-pending-minutes 10`. `deploy-api` depends on `deploy-worker`, so the API promotion is not complete unless the same release is verified on the worker. Staging also smokes worker `/health/queue` with release identity before scaling to idle. The worker must still be running this release for async processing; staging scales the worker to zero after deploy and requires `scripts/staging-start.ps1`.
- **Paystack key/mode preflight (P-2):** promotion runs `verify-paystack-key-mode.mjs` with the production migrator connection and the production environment's `PAYSTACK_SECRET_KEY_TEST`/`PAYSTACK_SECRET_KEY_LIVE` secrets: production forbids the test key, active live mode requires a live key (`sk_live_`) present on both apps, and the deploy steps stage `PAYSTACK_SECRET_KEY_LIVE` to both API and worker when provided. Staging forbids the live key/mode. The script queries `platform.payment_provider_setting` and prints only provider/mode/configured booleans, never key values. A production mode switch to live must be preceded by setting the production environment live key and running a deploy/preflight so both apps carry it; production starts/continues in `paystack/test` with no key (collections fail closed 503) until that go-live step. The preflight checks the GitHub `production` secret and the database mode, not the actual secret set on the Fly apps; any stray `PAYSTACK_SECRET_KEY_TEST` on a production Fly app is not inspected (and is inert because runtime selects by mode without fallback). Verify Fly secret names during go-live/rotation and treat runtime secret-state verification as a residual until a post-deploy inspection is added.
- **Production environment prerequisites (confirmation by founder/operator before dispatch):** the GitHub `production` environment must provide `FLY_API_TOKEN_API`, `FLY_API_TOKEN_WORKER`, `MIGRATOR_DATABASE_URL`, `WORKER_DATABASE_URL` (least-privilege worker login), `DATABASE_URL` (least-privilege API login), `PRODUCTION_DEPLOY_TARGET`, `PRODUCTION_SUPABASE_PROJECT_REF`, and `PAYSTACK_SECRET_KEY_LIVE` before the live-mode switch. Missing values fail closed; they cannot be provisioned from the repository.
- **Alerting and retention (P-4):** `.github/workflows/monitor-production-worker.yml` checks production worker health/release/backlog/dead-letter every 15 minutes; `check-worker-health.mjs` fails on release drift, dead-lettered events, oldest pending over the threshold, missing `webhookInbox`, or unreachable worker. `webhook-inbox-ops.mjs` reports table rows/bytes and optional `MAX_WEBHOOK_INBOX_BYTES` threshold.
- **Rollback:** the migration is additive; old code ignores the inbox table. `deploy-production.yml` promotes worker before API; if the worker deploy fails, `deploy-api` does not run and production stays on the previous API. If worker deployment succeeds but its release/inbox health smoke fails, `deploy-api` still does not run, but the worker is already on the new image while the API remains on the previous release: inspect `/health/queue` and logs, then either fix/redeploy the worker or perform an operator rollback to the previously approved release (the workflow does not automatically roll the worker back). The API deploy step captures the previous API release SHA before deploying and restores `RELEASE_SHA` only when the deploy step itself fails (using `failure()`); a smoke failure after a successful API deploy is handled by operator rollback. The restore uses `flyctl secrets set --detach`, which may not restart already-running machines on its own; after a failed deploy verify `/v1/health/live` and `/v1/health/ready` report the intended SHA and manually roll back/restart if the restored value did not take effect. If no previous SHA could be captured, the restore step emits a warning and leaves the stamp unchanged, so treat the failed deploy as requiring manual identity/rollback verification. The worker deploy stages `RELEASE_SHA` only for the next deploy (`--stage`), so a failed worker deploy leaves the previous machine reporting its previous release identity; a successful worker deploy followed by a failed smoke leaves the worker on the new release and requires the operator rollback above. If a rollback is required after new API rows were queued, keep/restore a worker on this release while the API rolls back (new worker tolerates an empty inbox) and inspect `webhook_inbox_health()` before/after; if a worker rollback strands `received` rows, redeploy the new worker and replay as above once fixed. No schema rollback is required. Production rollback targets must be signed/approved releases per `RELEASE_PIPELINE.md` §6; record the previous release SHA and worker identity (`/health/queue` `releaseSha`) before and after.
- **Retention:** raw payloads are retained indefinitely and no purge/deletion path exists while `ARCHITECTURE.md` §16.4 #7 is open (DAT-34/AUD-35). The table has a no-delete/no-truncate immutability trigger; retention changes need an authorised forward migration. Monitor row count/table size (`pg_total_relation_size('finance.webhook_inbox_events')`) and decide retention/archival through founder/counsel change control before storage growth matters.
- **Residuals recorded for this task:** replay trace records `replay_count`/`replayed_at` but no actor in `platform.audit_log` (operator incident record required); actor attribution keeps deposit audit events as the resolved account user while `finance.entry_posted` is system, linked by `correlation_id = inbox event id`; intake still reads the active provider setting before signature verification and rate-limits after body buffering; a batch lease is not refreshed per event during sequential processing (idempotent posting prevents double credit); full-table health aggregate costs grow with retained history.
- **No secrets or payloads in logs:** never log `raw_body`, signatures or provider keys; `last_error` is truncated/sanitised and the worker health payload is counts/timestamps plus worker metadata only.
