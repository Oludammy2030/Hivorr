# Engineering Update Management — Phase 1 Operations Runbook

## Scope

Phase 1 is read-only monitoring. It does not install, approve, deploy or roll
back software. The worker runs `osv_advisories` (4-hour schedule) and
`npm_registry_releases` (24-hour schedule) jobs through `engineering.job_leases`.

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

## Recovery and constraints

- Stuck job lease: wait for expiry (30 minutes) or have the founder authorise a controlled SQL
  update to clear that job's lease after confirming no worker is active.
- Lost lease ownership: the worker logs `engineering.lease_lost` and does not mark the source
  healthy; the winning worker's run remains authoritative.
- Worker health endpoint covers outbox health; engineering source health, runs and leases are
  exposed on the Control Portal Monitoring Health tab. Telegram and external alerting are Phase 3.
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
