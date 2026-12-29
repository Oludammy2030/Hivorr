# Engineering Update Management - Operations Runbook

## Scope

Phase 1 monitoring is read-only. It does not install, approve, deploy or roll
back software. The worker runs `osv_advisories` (4-hour schedule) and
`npm_registry_releases` (24-hour schedule) jobs through `engineering.job_leases`.

Phase 2 adds governance-only engineering decision and risk-acceptance records.
Phase 3 adds founder Telegram alert delivery through a dedicated bot when
configured; alerts are informational and never change engineering records.
Phase 4 adds read-only GitHub release/deployment evidence capture when the
optional worker-only GitHub configuration is present; GitHub remains the release
and deployment authority.

Source target selection is deliberate: only current **npm** installations in
`staging` and `production` are polled. SBOM imports may also record `development`
and `test`, and the Control Portal shows those installations, but they are not
contacted for external advisory or release sync in Phase 1.

Each run processes at most 200 watched targets ordered by a stable
`name|version|component_id` cursor stored in `engineering.source_states.target_cursor`.
Within a batch, OSV `querybatch` requests are chunked to 100 targets per request.
A run that reaches its 20-minute deadline stops, records
`source_deadline_exceeded`, and keeps the cursor at the last attempted target;
the next run resumes after it. A clean batch that does not finish a full cycle is
continued after about one minute (`continuationDelayMs`); the normal 4-hour/24-hour
interval is used only once a completed cycle finishes. When the last page fits
within one batch, the cursor is cleared immediately.

Failed targets keep their previous observations and retry on the following full
cycle rather than blocking later targets. While a cycle has outstanding failures,
clean later batches keep the source health at degraded/failed (`cycle_has_failures`);
it resets to healthy only after a later complete cycle finishes without failures.

## Importing an SBOM

Use a CycloneDX JSON file produced by the pinned Syft image and a least-privilege
`WORKER_DATABASE_URL` connection. The CLI refuses to fall back to `DATABASE_URL`.

```text
WORKER_DATABASE_URL=... pnpm engineering:sbom-import \
  --file <sbom.cdx.json> --environment staging \
  --release-sha <40-hex-commit> --source-ref "<ci-run-or-artifact-reference>"
```

- The import is idempotent for the same environment, release SHA, source reference and digest.
- Re-importing a newer SBOM marks versions absent from the new snapshot non-current. Historical
  `component_advisories` rows are retained (no automatic deletion); the read models only include
  matches for current installations. `last_seen_at` is preserved on deactivation.
- Multiple versions of the same package may be current when the SBOM resolves them concurrently.
- The original `imported_by` of an idempotent import is retained; a re-import updates `imported_at`,
  `spec_version` and `component_count`.
- `engineering.import_sbom` is a `SECURITY DEFINER` function owned by the migration role. As with
  the other definer functions, confirm in each deployed environment that this role can operate
  under the forced-RLS tables before using the importer.
- No production SBOM should be imported until the founder authorises production use of the CLI.

### Staging manual import workflow

After the CLI is available on `staging`, a founder/maintainer can import the staging
commit's inventory manually through the existing staging deployment workflow:

```text
gh workflow run deploy-fly-staging.yml --ref staging -f import_sbom=true
```

The manual job runs only when `import_sbom` is explicitly true; push-based staging
deployments do not import an SBOM, and this dispatch skips the `verify-pr`/`deploy`
jobs, so it does not run migrations, build or redeploy staging. The job uses
`environment: staging` secrets, validates `WORKER_DATABASE_URL` against the
configured staging Supabase project with `scripts/verify-backend-target.mjs`,
confirms the credential uses the least-privilege `hivorr_worker_login` role, scans
the checked-out staging commit with the same pinned Syft digest as CI under
`--network none`, and runs `pnpm engineering:sbom-import` with
`--environment staging`, the staging commit SHA and a run-scoped source reference.
It never uses `DATABASE_URL` for the import and never touches production. The
generated SBOM and SHA-256 checksum are retained as the workflow artifact
`engineering-staging-sbom-<sha>` for 30 days.

The staging GitHub environment must hold `WORKER_DATABASE_URL` (worker login role)
and `SUPABASE_PROJECT_REF`; missing or mismatched values fail closed before any
write. GitHub Free cannot enforce environment required reviewers, so dispatch
authority follows repository write permission and the enforced
`refs/heads/staging` guard.

The imported inventory is visible in Control Portal immediately; source health and
advisory data populate once the staging worker runs. Start the worker with
`scripts/staging-start.ps1` and then inspect Engineering → Update Management.

## Phase 3 founder Telegram alerting

Phase 3 uses **one dedicated founder-owned Telegram bot per environment**
(staging and production), each with its own bot token and chat ID, and a worker
job named `engineering_alerts` in `engineering.job_leases`. Tokens and chat IDs
must never be shared between environments. Delivery is **disabled** until both
environment secrets are supplied:

| Environment key | Classification | Purpose |
|---|---|---|
| `ENGINEERING_TELEGRAM_BOT_TOKEN` | secret | Environment's dedicated founder bot token; never logged or stored. |
| `ENGINEERING_TELEGRAM_CHAT_ID` | secret | That environment's founder chat destination (numeric chat id or `@channel`). |
| `ENGINEERING_TELEGRAM_POLL_INTERVAL_MS` | public | Poll/schedule interval; default `60000`. |
| `ENGINEERING_TELEGRAM_REQUEST_TIMEOUT_MS` | public | Per-request timeout; default `5000`. |
| `ENGINEERING_TELEGRAM_MAX_ATTEMPTS` | public | Delivery attempt cap before `failed`; default `5`. |
| `ENGINEERING_TELEGRAM_QUIET_START_HOUR` | public | Quiet start in WAT; default `22`. |
| `ENGINEERING_TELEGRAM_QUIET_END_HOUR` | public | Quiet end in WAT; default `7`. |
| `ENGINEERING_TELEGRAM_DIGEST_HOUR` | public | Daily digest hour in WAT; default `7`. |

Token and chat ID must be supplied as a pair. `pnpm config:check` fails if the
configuration contract or `.env.example` drifts. Optional Telegram configuration
is parsed separately from the core worker configuration: absent, partial or
malformed Telegram values disable only the alert worker and never stop the API
or unrelated worker services. The worker logs
`worker.engineering_telegram_disabled` when configuration is absent or invalid
and does not make any Telegram network call.

### Alert behaviour

- **Categories:** active critical/high advisories for current staging/production
  installations, newly observed semver updates, pending engineering decision
  requests and degraded/failed source health.
- **Minimisation:** messages contain bounded engineering metadata only. They do
  not include requester email/name, decision evidence, free-text decision
  rationale, advisory summary text or secrets.
- **Quiet hours:** 22:00-07:00 Africa/Lagos (WAT). Critical advisories bypass
  quiet hours and send immediately; other alerts created during quiet hours are
  stored as `held` and are **not** sent individually. Pending non-bypass alerts
  are also suppressed at delivery time during quiet hours and resume after 07:00
  WAT.
- **Daily digest:** configured `ENGINEERING_TELEGRAM_DIGEST_HOUR` (default 07:00
  WAT) must be outside quiet hours; configuration and staging preflight reject or
  disable a digest hour inside the quiet window. One digest is created per
  Africa/Lagos calendar day at or after the configured hour while outside quiet
  hours. If the worker is not running during that non-quiet window, that day's
  digest is skipped and held alerts roll into the next successful digest. The
  digest summarises current active critical/high advisories, pending decision
  requests, unhealthy sources, alerts recorded today and held items; held rows
  are marked `digested` only after the digest is successfully sent, so a failed
  digest leaves them available for the next digest.
- **Delivery state:** `engineering.telegram_alerts` stores deduplicated bounded
  alert/digest rows with `pending`, `held`, `sent`, `failed` or `digested`
  status and a `digested_at` timestamp. Delivery attempts are leased with the
  full formula `max(5 minutes, WORKER_LEASE_MS, pollInterval × 5, batchSize × (requestTimeout + 1s) + 60s)`
  (minimum five minutes; default 300 seconds); failures record stable error codes
  and exponential backoff (rate-limit `retry_after` is honoured and stops the
  current batch). Delivery is at-least-once: a crash between Telegram acceptance
  and `markSent` can resend after the lease expires. No delete grant exists for
  the API, worker or readonly roles.

### Activating staging delivery

Staging uses **GitHub `staging` environment secrets as the authoritative source**
for the staging Telegram bot configuration. Do not set a competing pair
directly on Fly, and do not reuse the production bot token or chat ID.

1. Create/obtain the dedicated **staging** founder-owned bot token and staging
   chat ID outside the repository; never commit them.
2. Add `ENGINEERING_TELEGRAM_BOT_TOKEN` and `ENGINEERING_TELEGRAM_CHAT_ID` as
   staging GitHub environment secrets. Optional tuning values use repository
   variables with the defaults above. The staging preflight fails closed when
   only one secret is present or either value has invalid syntax/range; the
   deployment workflow stages them on `hivorr-staging-worker` only when both are
   present.
3. Redeploy the staging worker through the normal staging deployment workflow.
   The staging workflow scales the worker to zero; start it with
   `scripts/staging-start.ps1` when delivery/receipt is desired.
4. Confirm the worker log contains `worker.started` with
   `engineeringTelegram: true` (not `worker.engineering_telegram_disabled`), and
   confirm the founder bot receives a real alert or the next digest. A
   deterministic way to trigger an alert is to create a pending engineering
   decision request from the Control Portal. Inspect alert state without printing
   secrets:

```sql
select alert_type, status, last_error_code, attempts, created_at, sent_at, digested_at
  from engineering.telegram_alerts
 order by created_at desc, id desc
 limit 20;
```

Production Telegram activation, the separate production bot, and production
chat/bot secrets remain a separate founder-authorised deployment step. When
approved, production must use its own `ENGINEERING_TELEGRAM_BOT_TOKEN` and
`ENGINEERING_TELEGRAM_CHAT_ID` secrets, never the staging pair.

### Deactivation and rotation

- **Deactivate staging:** remove both Telegram GitHub environment secrets, merge
  the change through staging so the workflow preflight accepts disabled delivery,
  then immediately remove the previously staged Fly secrets on the worker app
  **without `--stage`** so the change applies to the app and its stopped/running
  Machines:
  `bash scripts/flyctl-ci.sh secrets unset --app hivorr-staging-worker ENGINEERING_TELEGRAM_BOT_TOKEN ENGINEERING_TELEGRAM_CHAT_ID ENGINEERING_TELEGRAM_POLL_INTERVAL_MS ENGINEERING_TELEGRAM_REQUEST_TIMEOUT_MS ENGINEERING_TELEGRAM_MAX_ATTEMPTS ENGINEERING_TELEGRAM_QUIET_START_HOUR ENGINEERING_TELEGRAM_QUIET_END_HOUR ENGINEERING_TELEGRAM_DIGEST_HOUR`
  (`flyctl-ci.sh` passes arguments directly; do not add `--stage`, which would
  defer the removal until a later deploy). Removing GitHub environment secrets alone does not
  clear stale Fly secrets because staging secret staging is snapshot-based.
  Verify the next worker start logs `worker.engineering_telegram_disabled`; if
  the bot was compromised, rotate/revoke it in Telegram BotFather as well.
- **Rotate:** update both GitHub secrets to the new pair, redeploy, restart the
  worker and verify a fresh alert/digest is delivered. Revoke the old token in
  Telegram BotFather after the new pair is confirmed.
- **Disable quickly:** scale the staging worker to zero (`scripts/staging-stop.ps1`
  if present, or `fly scale count 0 --app hivorr-staging-worker`) to stop all
  staging alert delivery immediately while preserving alert history.

## Phase 4 read-only GitHub release evidence

Phase 4 captures bounded, immutable, informational snapshots of GitHub release and
deployment activity in `engineering.release_evidence` and surfaces them in Control
Portal's **Release evidence** tab. GitHub remains the deployment authority: this
integration performs GET requests only and adds no workflow dispatch, approval
write, promotion, deployment, release modification or automated change action.

The worker job is named `engineering_release_evidence` in `engineering.job_leases`.
Capture is **disabled** until all three required worker-only values are configured
with valid syntax; absent, partial or malformed configuration disables only this
worker and logs `worker.engineering_github_disabled` without making any GitHub
network call.

| Environment key | Classification | Purpose |
|---|---|---|
| `ENGINEERING_GITHUB_REPOSITORY` | public | `owner/repository` to read; for example `Oludammy2030/Hivorr`. |
| `ENGINEERING_GITHUB_TOKEN` | secret | Worker-only read-only GitHub token; fine-grained read access to Actions and Issues (Metadata read is mandatory), never write scopes. Never logged, stored in evidence or exposed to clients/API. |
| `ENGINEERING_GITHUB_FOUNDER_LOGIN` | public | Founder GitHub login used to correlate `/approve-release <sha>` comments; must match the repository's `FOUNDER_GITHUB_LOGIN` used by release workflows. |
| `ENGINEERING_GITHUB_POLL_INTERVAL_MS` | public | Capture interval; default `900000` (15 minutes). |
| `ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS` | public | Per-request timeout; default `10000`. |
| `ENGINEERING_GITHUB_RUNS_LIMIT` | public | Maximum recent workflow runs/issues read per poll; default `20`, maximum `50`. |

The token is only parsed on the worker role; the API role always sees the feature
disabled. The adapter contacts only `https://api.github.com`, refuses redirects,
bounds response reads to 2 MB and uses stable sanitised error codes.

### Activating staging capture

Staging uses **GitHub `staging` environment secrets/variables as the authoritative
source**. The staging deployment workflow preflight fails closed when only part of
the required trio is supplied or any value has invalid syntax/ranges, and stages
the values only on `hivorr-staging-worker` when all three required values exist.
staging capture therefore requires either (a) a separately founder-authorised
deployment workflow change to preflight and stage the GitHub values, or (b) with
founder authorisation, manually staging the required Fly secrets on the staging
worker, restarting it and running `scripts/staging-start.ps1` (the staging deploy
scales the worker to zero). Do not commit the token or set it in client code.
Production worker deployment/activation is manual and separately authorised. See
`PRODUCTION-ACTIVATION-CHECKLIST.md` for the recorded production plan and
prerequisites; production remains inactive until separately authorised.

1. Create a dedicated **fine-grained read-only GitHub token** scoped to the
   `Oludammy2030/Hivorr` repository with **Actions: read**, **Issues: read** and
   **Metadata: read** (Metadata is mandatory); grant no write scopes.
2. Add the staging GitHub environment values (do not commit or paste the token
   into chat/code). `gh secret set` prompts for the value interactively:

```text
gh secret set ENGINEERING_GITHUB_TOKEN --env staging
gh variable set ENGINEERING_GITHUB_REPOSITORY --env staging --body "Oludammy2030/Hivorr"
gh variable set ENGINEERING_GITHUB_FOUNDER_LOGIN --env staging --body "Oludammy2030"
```

Optional tuning variables default to `900000`, `10000` and `20` and may be set as
staging environment variables if different values are needed.
3. Merge the normal staging deployment change so preflight passes, the values are
   staged on `hivorr-staging-worker`, and the worker image deploys. The staging
   workflow then scales the worker to zero; start it with
   `scripts/staging-start.ps1` when capture is desired.
4. Confirm `worker.started` logs `engineeringGithub: true` (and not
   `worker.engineering_github_disabled`) — for example with
   `fly logs -a hivorr-staging-worker` — then wait for the first poll (or restart
   after one poll interval) and inspect evidence without printing credentials:

```sql
select repository, release_sha, environment, evidence_type, status,
       source_id, occurred_at, captured_at
  from engineering.release_evidence
 order by captured_at desc, id desc
 limit 20;
```

Also confirm the Control Portal **Release evidence** tab shows recent bounded rows
with GitHub links and no promote/dispatch/deploy action. Scale the staging worker
back to zero with `scripts/staging-stop.ps1` when finished if idle capture is not
wanted.

### Evidence behaviour

- **Categories:** successful `deploy-staging.yml` workflow runs
  (`staging_verification`, environment `staging`), `release-candidate` issues whose
  body references a full 40-character commit SHA (`release_candidate`, environment
  `release`), matching founder `/approve-release <sha>` issue comments
  (`founder_approval`, environment `release`) and recent `deploy-production.yml`
  workflow runs (`production_deployment`, environment `production`).
- **Approval correlation:** matches the canonical founder release gate: the founder
  command must be the trimmed first line of the comment with exact
  `/approve-release <sha>` and no trailing text, the issue body must reference that
  SHA, and the latest founder command per issue wins. Comments are retrieved in
  ascending server order with bounded last-page pagination (up to three requests
  per issue) to read the newest up to 100 comments; older comments are not
  considered. Captured approval rows are point-in-time snapshots and never replace
  the GitHub release gate. The production gate script independently evaluates
  approvals; for issues with more than 100 comments the worker's bounded
  pagination may observe a newer founder comment than the gate's current
  first-100 fetch, so evidence must never substitute for the gate.
- **Production SHA caveat:** for `deploy-production.yml` (`workflow_dispatch`),
  GitHub REST does not expose the dispatched `inputs.release_sha`; the workflow run
  `head_sha` is the dispatched ref commit. Production rows are therefore keyed to
  the observed ref commit, labelled as a workflow run rather than a verified
  deployed release SHA, and include `shaBasis: "workflow_ref_head"` and
  `releaseShaVerified: false` in the bounded payload. Verify the promoted release
  input in GitHub; exact production SHA correlation would require a separately
  authorised workflow change to expose the input.
- **Storage:** rows are append-only and immutable; `update`, `delete` and
  `truncate` are refused by triggers. Evidence type and environment must be
  consistent (staging verification→staging, production deployment→production,
  release candidate/founder approval→release) and founder approval status must be
  `approved`. Rows are deduplicated by repository, SHA, evidence type, source id
  and SHA-256 fingerprint through the bounded worker-only append function
  `engineering.append_release_evidence(jsonb)` (max 200 records per call,
  `ON CONFLICT DO NOTHING`) so an identical snapshot is captured once; changed
  GitHub state produces a new immutable snapshot. The worker holds insert-only
  table access plus execute on the append function; readers require
  `admin.engineering.read`.
- **Bounded content:** titles, summaries and payload objects are sanitised and
  size-bounded; only bounded GitHub URLs are kept as source links (over-long URLs
  become null). Malformed records (invalid timestamp, over-long source id) are
  skipped rather than failing the batch. Tokens and raw GitHub response bodies are
  never persisted or logged.
- **Correlation only:** captured rows never approve, authorise, promote, dispatch
  or deploy a release, and do not replace GitHub release workflow checks. Control
  Portal shows up to the 200 most recently captured rows and discloses that limit.
- **Inspection:** without printing credentials or tokens, inspect recent evidence:

```sql
select repository, release_sha, environment, evidence_type, status,
       source_id, occurred_at, captured_at
  from engineering.release_evidence
 order by captured_at desc, id desc
 limit 20;
```

### Disabling and rotating

- **Disable:** remove the staging GitHub environment token/secret and repository/
  founder variables (or at least one required value), merge/redeploy so workflow
  preflight accepts disabled capture, then immediately remove the previously staged
  Fly secrets on the worker **without `--stage`** so the change applies to the
  stopped/running Machine:
  `bash scripts/flyctl-ci.sh secrets unset --app hivorr-staging-worker ENGINEERING_GITHUB_REPOSITORY ENGINEERING_GITHUB_TOKEN ENGINEERING_GITHUB_FOUNDER_LOGIN ENGINEERING_GITHUB_POLL_INTERVAL_MS ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS ENGINEERING_GITHUB_RUNS_LIMIT`
  Removing the GitHub environment values alone does not clear stale Fly secrets
  because staging secret staging is snapshot-based. Perform the manual unset
  before starting the worker. Restart the worker and verify the next start
  logs `worker.engineering_github_disabled`. Scale the worker to zero
  (`scripts/staging-stop.ps1`) to stop polling immediately while preserving
  captured evidence.
- **Rotate:** issue a new read-only GitHub token, update the staging environment
  secret, redeploy, start the worker and verify a successful poll, then revoke the
  old token. Do not grant the worker write scopes.
- **No deletion path:** there is deliberately no retention deletion for release
  evidence until the founder approves category retention periods.

## Failure codes

| Code | Meaning | Action |
|---|---|---|
| `osv_query_failed` | An OSV batch chunk failed or returned a malformed/truncated shape | Other chunks/targets still persist; failed targets keep old matches and retry next cycle. |
| `osv_detail_failed` | Advisory detail fetch failed or mismatched its ID | That target is skipped (old matches retained) while other targets persist; retry next cycle. |
| `osv_partial` | Some OSV chunks/advisories failed while the run persisted successful targets | Review bounded failure sample in logs; failed targets retry next cycle. |
| `npm_registry_failed` / `npm_registry_invalid` | A package latest-release lookup failed or returned an invalid version | Other packages still persist; the failing package names/codes are logged (first 10) and retried next cycle. |
| `npm_registry_partial` | Some npm targets failed while successful releases were stored | Review `engineering.npm_registry_partial` log sample for failing names/codes. |
| `source_deadline_exceeded` | The 20-minute run deadline was reached before the batch completed | Run history records partial progress and the cursor remains at the last attempted target; the next run continues. |
| `run_stale` | A previous `running` row was older than twice the lease and was reaped on the next claim | Investigate worker restart/crash; no manual data edit is required. |
| `engineering_sync_failed` | Unexpected internal failure | Inspect worker logs by code; source and job remain retryable. |
| `engineering.monitor_poll_failed` | Database/job infrastructure failed before a source run | Worker logs at most once per minute and keeps retrying; check database/migrations. |
| `telegram_http_failed` / `telegram_network_failed` / `telegram_timeout` | Telegram Bot API delivery failed | Alert stays pending with bounded backoff; inspect worker logs and network/Telegram status. |
| `telegram_rate_limited` | Telegram returned HTTP 429 | Retry honours `retry_after` up to the attempt cap; no token is logged. |
| `telegram_response_invalid` / `telegram_response_too_large` / `telegram_message_too_long` | Telegram response or message shape was invalid/unbounded | Treat as a delivery defect; inspect adapter/template bounds and alert state. |
| `telegram_delivery_failed` | Unexpected adapter failure | Generic code only; inspect worker logs (no provider detail is exposed). |
| `telegram_max_attempts_exceeded` | A claimed alert exceeded the configured attempt cap | Alert is marked `failed`; review token/chat configuration and Telegram availability. |
| `engineering_alert_worker_failed` | Engineering alert worker database/planning failure | Job lease records `failed`; inspect worker logs and database migrations. |
| `engineering_alert_claim_failed` | Alert worker could not claim the `engineering_alerts` job lease | Worker logs `engineering.telegram_claim_failed`; inspect engineering job lease table, grants and migrations. |
| `github_http_failed` / `github_network_failed` / `github_timeout` | Read-only GitHub evidence poll failed | Evidence worker lease records `failed`; review token/permissions, repository and GitHub availability, then retry on the next poll. No token is logged. |
| `github_rate_limited` | GitHub rate limit or secondary limit reached | Worker honours the bounded `retry_after`/reset hint by delaying the next run up to at least the poll interval (capped at 1 hour); review token scope/rate budget. |
| `github_response_invalid` / `github_response_too_large` | GitHub returned an invalid or unbounded response | Treat as an adapter/GitHub shape defect; response reads are capped at 2 MB. |
| `github_repository_invalid` / `github_token_invalid` / `github_workflow_invalid` / `github_issue_invalid` | Invalid evidence worker configuration or request input | Disables only the evidence worker while misconfigured; correct configuration. |
| `engineering_release_evidence_claim_failed` | Evidence worker could not claim the `engineering_release_evidence` job lease | Worker logs `engineering.release_evidence_claim_failed`; inspect job leases, grants and migrations. |
| `engineering_release_evidence_failed` | Unexpected evidence worker failure | Job lease records `failed`; inspect worker logs and database migrations. |

## Recovery and constraints

- Stuck job lease: wait for expiry (30 minutes) or have the founder authorise a controlled SQL
  update to clear that job's lease after confirming no worker is active.
- Lost lease ownership: the worker logs `engineering.lease_lost` and does not mark the source
  healthy; the winning worker's run remains authoritative.
- Worker health endpoint covers outbox health; engineering source health, runs and leases are
  exposed on the Control Portal Monitoring Health tab. Phase 3 Telegram delivery state is stored
  in `engineering.telegram_alerts` and inspected through the SQL query above; no Control Portal
  alert-management UI is part of Phase 3.
- Stuck alert lease: the default alert job lease is five minutes (sized as
  `max(5 minutes, WORKER_LEASE_MS, pollInterval × 5, batchSize × (requestTimeout + 1s) + 60s)`);
  wait for expiry or have the founder authorise a controlled SQL update to clear the
  `engineering_alerts` lease after confirming no worker is active. Do not delete alert history;
  inspect `engineering.telegram_alerts` pending/failed rows and `last_error_code`/`attempts`, then
  allow the worker to retry or investigate the stable error code.
- Stuck release-evidence lease: the evidence worker lease is sized to at least twice
  its poll interval (default 30 minutes); wait for expiry or have the founder
  authorise a controlled SQL update to clear the `engineering_release_evidence`
  lease after confirming no worker is active. Never delete or truncate
  `engineering.release_evidence`; captured rows are append-only.
- No automatic retention deletion exists for advisory observations, runs or source history.
  Retain all rows until the founder approves periods.

## CI supply-chain tools

All four images are digest-pinned in `.github/workflows/ci.yml`:

- `anchore/syft:v1.58.0` — CycloneDX SBOM artifact `engineering-sbom-<sha>` with SHA-256 and
  90-day retention; uploaded even when a later security step fails.
- `ghcr.io/google/osv-scanner:v2.8.1` — lockfile scan; High/Critical or malformed/unknown severity
  or malformed report containers fail; Medium findings are reported but do not fail the OSV gate.
  A clean scan returns `{"results":[]}` and passes. The CI step rejects scanner operational exit
  codes other than 0/1.
- `ghcr.io/gitleaks/gitleaks:v8.30.1` — working-tree secret scan using `.gitleaks.toml`; the
  allowlist names only the 13 tracked test/document files with synthetic generic/Stripe fixtures.
  Those named files are exempt for those two rules, so review changes to them carefully. Untracked
  local `artifacts/e2e` files can appear in local scans; CI checks out a clean tree.
- `aquasec/trivy:0.77.0` — Dockerfile misconfiguration scan, High/Critical block. Full filesystem
  and container-image vulnerability scanning is not yet gated.

All scanner containers run with read-only source mounts, `--cap-drop=ALL` and
`no-new-privileges`. To update a tool: review the upstream advisory/release, record the new version
and digest in the task/PR, update the digest in `ci.yml`, verify the scanner command and
exit-code/report shape, and keep the corresponding `tests/ci-pipeline.test.ts` pin assertion
updated. A failed pull/rate-limit is an operational failure; re-run or use a registry mirror rather
than unpinning the image.
