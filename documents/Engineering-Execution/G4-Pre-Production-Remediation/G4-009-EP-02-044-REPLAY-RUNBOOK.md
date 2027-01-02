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

The listing path uses `MIGRATOR_DATABASE_URL` (fallback owner `DATABASE_URL`) because the forced-RLS inbox table grants no direct SELECT to `hivorr_worker`; using the worker credential for listing returns `42501` and the script prints a clear hint. The output contains only counts and metadata (`id`, `provider`, `event_key`, `status`, `attempts`, `result_code`, `last_error`, timestamps, replay counters) and never selects `raw_body`.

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

- `webhookInbox.deadLettered > 0` on any worker health probe (page/investigate).
- `webhookInbox.pending` rising or `oldestPendingAt` older than a few minutes while provider traffic is expected.
- Repeated `webhook inbox poll failed` logs (database connectivity/grant/migration problem; the worker polls every second when idle).
- Startup warning `worker.webhook_paystack_key_missing` when neither Paystack key is configured; also check `worker.started` fields `paystackKeyTestConfigured`/`paystackKeyLiveConfigured`, `workerId` and `releaseSha`, and `/health/queue` (`workerId`/`releaseSha`). Both API and worker must have the key for the active mode (`PAYSTACK_SECRET_KEY_TEST` in staging; the approved live key in production) so intake signature verification and worker transaction verification both work.

## 5. Deployment, rollback and retention conditions

- **Migration before deploy:** apply `20270102000200_finance_add_webhook_inbox.sql` (and all release migrations) before the API/worker that call the inbox functions. Staging workflow already applies/verifies migrations inline; production release must verify migration state before API/worker promotion.
- **Worker must run this release:** API intake only stores events; without a worker on this release (or with the worker scaled to zero), deposits remain `received` and are not posted. Production release workflow currently promotes the API only; rolling/verifying the production worker is a recorded pre-production condition until the release pipeline is hard-gated. Staging worker scales to zero after deploy and must be started (`scripts/staging-start.ps1`) for async verification/operation.
- **Rollback:** the migration is additive; old code ignores the inbox table. If rolling back the API/worker after new API rows were queued, keep or restore a worker that processes the inbox (new worker tolerates an empty inbox) and inspect `webhook_inbox_health()` before/after; if a worker rollback strands `received` rows, redeploy the new worker and replay as above once fixed. No schema rollback is required.
- **Retention:** raw payloads are retained indefinitely and no purge/deletion path exists while `ARCHITECTURE.md` §16.4 #7 is open (DAT-34/AUD-35). The table has a no-delete/no-truncate immutability trigger; retention changes need an authorised forward migration. Monitor row count/table size (`pg_total_relation_size('finance.webhook_inbox_events')`) and decide retention/archival through founder/counsel change control before storage growth matters.
- **Residuals recorded for this task:** replay trace records `replay_count`/`replayed_at` but no actor in `platform.audit_log` (operator incident record required); actor attribution keeps deposit audit events as the resolved account user while `finance.entry_posted` is system, linked by `correlation_id = inbox event id`; intake still reads the active provider setting before signature verification and rate-limits after body buffering; a batch lease is not refreshed per event during sequential processing (idempotent posting prevents double credit); full-table health aggregate costs grow with retained history.
- **No secrets or payloads in logs:** never log `raw_body`, signatures or provider keys; `last_error` is truncated/sanitised and the worker health payload is counts/timestamps plus worker metadata only.
