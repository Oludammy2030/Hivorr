# Engineering Update Management — Phase 1 Operations Runbook

## Scope

Phase 1 is read-only monitoring. It does not install, approve, deploy or roll back
software. The worker runs `osv_advisories` (4-hour schedule) and
`npm_registry_releases` (24-hour schedule) jobs through `engineering.job_leases`.

## Importing an SBOM

Use a CycloneDX JSON file produced by the pinned Syft image and a least-privilege
`WORKER_DATABASE_URL` connection. The CLI refuses to fall back to `DATABASE_URL`.

```text
WORKER_DATABASE_URL=... pnpm engineering:sbom-import \
  --file <sbom.cdx.json> --environment staging \
  --release-sha <40-hex-commit> --source-ref "<ci-run-or-artifact-reference>"
```

- The import is idempotent for the same environment, release SHA, source reference and digest.
- Re-importing a newer SBOM marks versions absent from the new snapshot non-current and removes
  advisory matches for versions that are no longer current.
- Multiple versions of the same package may be current when the SBOM resolves them concurrently.
- No production SBOM should be imported until the founder authorises production use of the CLI.

## Failure codes

| Code | Meaning | Action |
|---|---|---|
| `osv_query_failed` | OSV batch query failed or returned a malformed/truncated shape | Inspect source health; worker retries after bounded delay. Existing matches are not cleared. |
| `osv_detail_failed` | Advisory detail fetch failed or mismatched its ID | Same as above; no partial match replacement. |
| `npm_registry_failed` / `npm_registry_invalid` | A package latest-release lookup failed or returned an invalid version | Other packages still persist; source is marked partial/failed and retries. Check package name/registry status. |
| `npm_registry_partial` | Some npm targets failed while successful releases were stored | Review run history and the failing component names; source remains degraded until a clean run. |
| `source_deadline_exceeded` | A source run exceeded its 20-minute deadline (below the 30-minute lease) | Run history records the partial count where available; next scheduled retry completes the rest. |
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
- No automatic retention deletion exists. Retain all rows until the founder approves periods.

## CI supply-chain tools

All four images are digest-pinned in `.github/workflows/ci.yml`:

- `anchore/syft:v1.58.0` — CycloneDX SBOM artifact `engineering-sbom-<sha>` with checksum.
- `ghcr.io/google/osv-scanner:v2.8.1` — lockfile scan; High/Critical or malformed severity fails;
  Medium findings are reported but do not fail the OSV gate.
- `ghcr.io/gitleaks/gitleaks:v8.30.1` — working-tree secret scan using `.gitleaks.toml`; the
  allowlist names only the tracked test/document files with synthetic generic/Stripe fixtures.
- `aquasec/trivy:0.77.0` — Dockerfile misconfiguration scan, High/Critical block. Full filesystem
  and container-image vulnerability scanning is not yet gated.

To update a tool: review the upstream advisory/release, record the new version and digest in the
task/PR, update the digest in `ci.yml`, verify the scanner command and exit-code/report shape, and
keep the corresponding `tests/ci-pipeline.test.ts` pin assertion updated. A failed pull/rate-limit
is an operational failure; re-run or use a registry mirror rather than unpinning the image.
