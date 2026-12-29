# Engineering Update Management - Phase 4 Production Activation Checklist

| Field | Value |
|---|---|
| **Status** | Planning/readiness record - **production not activated**; this document is not production authorisation |
| **Recorded** | 29 December 2026 |
| **Scope** | Phase 4 read-only GitHub release-evidence capture on production |
| **Related** | `EP-UPD-006`, `EP-UPD-007`, `OPERATIONS-RUNBOOK.md`, `Founder-Decisions.md`, `documents/Context/ARCHITECTURE.md`, `documents/Engineering-Execution/Control-Portal/PRODUCTION-RELEASES.md` |

## 1. Purpose and authorisation boundary

This checklist records everything needed to activate Phase 4 read-only GitHub release-evidence capture
on production later. Nothing here authorises a production change: every production release, migration,
secret change and worker activation remains separately founder-authorised under the existing production
release controls, including `PRODUCTION-RELEASES.md`, `DEP-14`/`DEP-15`/`DEP-23`/`DEP-24` and the
`deploy-production.yml`/`migrate-production.yml` confirmation gates.

Production evidence remains informational correlation only. GitHub remains deployment authority; the
worker is GET-only against `https://api.github.com` and has no GitHub write, workflow dispatch,
promotion or deployment authority.

## 2. Current state snapshot (29 December 2026)

Re-verify dynamic facts when work resumes; do not assume these remain current.

| Item | Current state |
|---|---|
| Phase 4 code (`EP-UPD-006`) | Completed, merged to `staging` via PR #426 (`b2e71ee`, evidence `500284e`); migration `20261229000100_engineering_add_release_evidence.sql` is included. |
| Staging activation (`EP-UPD-007`) | Completed, merged to `staging` via PR #434 (`30b5660`, evidence `eaecbad`). |
| Staging GitHub values | GitHub `staging` environment has secret `ENGINEERING_GITHUB_TOKEN` and variables `ENGINEERING_GITHUB_REPOSITORY=Oludammy2030/Hivorr`, `ENGINEERING_GITHUB_FOUNDER_LOGIN=Oludammy2030` (secret values not recorded here). |
| Staging smoke test | Staging deployment workflow run succeeded; worker logs showed `engineeringGithub: true` and first poll `considered: 47, inserted: 47`; staging worker returned to scale zero after smoke. |
| Production code/migration | Production branch `main` is behind `staging` (last checked `origin/main` at `e70227c`); Phase 4 migration/code are not promoted to production yet. Apply the migration through `migrate-production.yml`, never by hand. |
| Production GitHub evidence values | Not configured. No production `ENGINEERING_GITHUB_*` secret/variables found in `production` environment or production worker. |
| Production worker | `hivorr-production-worker` (`fly.production.worker.toml`, region `fra`) runs the built worker; existing production worker promotion is separate from API deployment and must use the same verified artifact/digest (no rebuild). |
| Production Telegram | Not activated; requires separate production bot token/chat ID and secret injection/authorisation. |
| Retention (`D-UPD-06`) | Still `[OPEN]`; no deletion/retention implementation exists. |

## 3. Decisions needed before activation

1. **Production GitHub token**
   - Recommended: create a **separate** fine-grained read-only token for production, scoped to
     `Oludammy2030/Hivorr` with **Actions: read**, **Issues: read** and **Metadata: read** (Metadata is
     mandatory). Grant no write scopes.
   - The staging token would technically work because it reads the same repository, but sharing it means
     rotating/revoking staging also disables production capture and one compromise affects both.
   - Record only token metadata/owner/rotation owner, never the token value, in repository records.
2. **Production values**
   - `ENGINEERING_GITHUB_REPOSITORY=Oludammy2030/Hivorr`
   - `ENGINEERING_GITHUB_FOUNDER_LOGIN=Oludammy2030` (must match repository variable
     `FOUNDER_GITHUB_LOGIN`; verify before activation)
   - Optional tuning defaults if overridden: `ENGINEERING_GITHUB_POLL_INTERVAL_MS=900000`,
     `ENGINEERING_GITHUB_REQUEST_TIMEOUT_MS=10000`, `ENGINEERING_GITHUB_RUNS_LIMIT=20`
3. **Production Telegram** (separate decision): separate production bot token and chat ID, never the
   staging pair; production activation separately authorised.
4. **Retention periods** (`D-UPD-06`): category retention periods remain unset; no deletion.
5. **Production evidence SHA limitation**: `deploy-production.yml` is `workflow_dispatch` with
   `inputs.release_sha`; GitHub REST does not expose dispatch inputs to the read-only client. Production
   rows are keyed to the workflow run `head_sha` (dispatched ref commit) with
   `payload.shaBasis="workflow_ref_head"` and `payload.releaseShaVerified=false`. If exact promoted-SHA
   correlation is required, a separate founder-authorised promotion-workflow change must expose the
   release SHA in run metadata; otherwise document/accept the ref-commit basis.

## 4. Production activation sequence (when authorised)

### Step 1 - Promote verified code to `main` / production release

Follow `PRODUCTION-RELEASES.md` and `documents/Context/ARCHITECTURE.md` §12; do not bypass the release
pipeline.

1. Confirm staging CI, `Staging deployment gate`, `Staging Fly deployment` and required checks are green
   for the release commit.
2. Promote `staging` to `main` through the approved `staging -> main` process and record the resulting
   release SHA. `migrate-production.yml`/`deploy-production.yml` only accept a release SHA that is an
   ancestor of `origin/main` and has successful staging verification.
3. Create the normal release-candidate issue with the release manifest; founder posts the exact
   `/approve-release <release_sha>` comment from `FOUNDER_GITHUB_LOGIN` (production gate requires first
   line exact command, issue body SHA reference and latest founder command).
4. Apply production migrations via `migrate-production.yml` workflow_dispatch:
   - `release_sha`: promoted merge/sha
   - `confirmation`: `APPLY_PRODUCTION_MIGRATIONS`
   - `expected_pending`: declare the expected pending migration(s), including
     `20261229000100_engineering_add_release_evidence` (comma-separated; use `none` only if none).
   - Verify the workflow plan matches the declared set and that migration history verification passes.
5. Dispatch `Production deployment` (`deploy-production.yml`) with `release_sha`, confirmation
   `DEPLOY_PRODUCTION`, and staging gate passed. Record the release in `PRODUCTION-RELEASES.md`
   including artifact digest, approval time, migrations, rollback rehearsal and outcome.
6. Promote the same verified image/digest to `hivorr-production-worker` using the existing production
   worker release procedure; no rebuild. Record the worker/scanner promotion in the release record.
   (If production worker promotion mechanics have changed since the last release, verify against
   `PRODUCTION-RELEASES.md` before dispatch.)

### Step 2 - Configure production GitHub evidence secrets

Current production workflows do **not** preflight or stage `ENGINEERING_GITHUB_*`; only staging
`deploy-fly-staging.yml` has that wiring. Choose one founder-authorised path:

- **Option A (preferred for repeatability):** a separate small production workflow change to preflight
  and stage `ENGINEERING_GITHUB_*` on `hivorr-production-worker` only (mirroring staging, fail-closed
  trio/range validation, no API exposure), then deploy/restart the production worker through the
  authorised process.
- **Option B (manual founder-authorised secret injection):** set the production worker secrets directly
  on `hivorr-production-worker` using the existing approved Fly secret procedure, without putting the
  token in shell history/logs/chat. Required configuration keys on the production worker:
  - `ENGINEERING_GITHUB_REPOSITORY=Oludammy2030/Hivorr`
  - `ENGINEERING_GITHUB_TOKEN=<production read-only token>` (secret)
  - `ENGINEERING_GITHUB_FOUNDER_LOGIN=Oludammy2030`
  - optional tuning keys/defaults as above.

Because production worker has no `--stage` deployment toggle, apply/restart deliberately during an
authorised window and confirm no unintended restart of unrelated production services.

### Step 3 - Verify production activation

1. Confirm production worker logs contain `worker.started` with `engineeringGithub: true` and not
   `worker.engineering_github_disabled`. Use the production log process; never print token values.
2. Wait for the first poll (default 15 minutes) or restart after one poll interval, then confirm logs
   contain `engineering.release_evidence_processed` with stable counts; investigate
   `engineering.release_evidence_failed`/`engineering.release_evidence_claim_failed` codes if present.
3. Inspect evidence through authorised production read access without printing credentials:

```sql
select repository, release_sha, environment, evidence_type, status,
       source_id, occurred_at, captured_at
  from engineering.release_evidence
 order by captured_at desc, id desc
 limit 20;
```

4. Confirm Control Portal **Release evidence** tab shows bounded rows and GitHub source links, with
   truthful wording; confirm production deployment rows carry the documented `shaBasis` /
   `releaseShaVerified: false` payload disclosure.
5. Re-run production migration history verification (`migrations:verify`) and record production smoke
   outcome in `PRODUCTION-RELEASES.md`. Do not state exact promoted-SHA correlation unless the
   workflow-input limitation is resolved separately.

### Step 4 - Post-activation checks

- If production worker has a scale-to-zero/restart policy, ensure it remains running according to
  `fly.production.worker.toml` expectations; confirm worker health and outbox/evidence jobs unaffected.
- Verify no token appears in logs, database rows, API responses or client bundles.
- Record approval reference, workflow run IDs, production release record entry and smoke results.

## 5. Disable / rollback production capture

1. Remove or rotate the production GitHub token/values from the production worker via the authorised
   production secret procedure (and revoke the token in GitHub if compromised).
2. Apply/restart the production worker during an authorised window; confirm logs show
   `worker.engineering_github_disabled` and `engineeringGithub: false` on `worker.started`.
3. Do not delete or truncate `engineering.release_evidence`; rows are append-only and retention remains
   pending founder decision. No retention deletion path exists.
4. Roll back code/migration only through the established production release/rollback process; never
   hand-edit production data or truncate evidence.

## 6. Quick command/reference index

- Staging activation/rotation/disable instructions: `OPERATIONS-RUNBOOK.md` Phase 4 section.
- Evidence schema/limits/RLS/append function: `supabase/migrations/20261229000100_engineering_add_release_evidence.sql`.
- Worker config keys/contract: `config/configuration-contract.json`, `server/src/config.ts`.
- Worker/adapter implementation: `server/src/worker/engineering-release-evidence-*.ts`,
  `server/src/integrations/github/*`.
- Production release/migration controls: `.github/workflows/deploy-production.yml`,
  `.github/workflows/migrate-production.yml`, `documents/Engineering-Execution/Control-Portal/PRODUCTION-RELEASES.md`.
- Production worker topology: `fly.production.worker.toml` (`hivorr-production-worker`, `fra`).
- Prior activation evidence: `execution-records/EP-UPD-006.md`, `execution-records/EP-UPD-007.md`.

## 7. Open items tracker

| Item | Owner | Status |
|---|---|---|
| Production GitHub token decision (separate token recommended) | Founder | Pending |
| Promote staging code to main/release | Founder/release process | Pending |
| Apply `20261229000100_engineering_add_release_evidence` to production via migration workflow | Founder | Pending |
| Production GitHub secrets on `hivorr-production-worker` / optional production workflow wiring | Founder | Pending |
| Production worker promotion/restart and smoke verification | Founder/operator | Pending |
| Production Telegram bot/token/chat ID activation | Founder | Pending (separate) |
| Retention periods `D-UPD-06` | Founder | `[OPEN]` |
| Optional exact production release-SHA evidence correlation workflow change | Founder | Pending decision |

At the time of recording, production Phase 4 evidence capture is **not active** and no production
changes have been made for Phase 4.
