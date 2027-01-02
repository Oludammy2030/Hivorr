# Release Pipeline

**Status:** Release manifest generation, artifact verification, staging build-once, and founder
approval verification are implemented and tested. No hosted staging or production environment exists
yet, so rollout remains unconfigured. The pipeline verifies and records; it does not pretend to
deploy.

## 1. One release, one manifest

A release is one commit. It produces one `release-manifest.json` covering:

| Component | Source |
| --- | --- |
| `main` bundle | `dist/` excluding `dist/portals/` |
| `control` bundle | `dist/portals/control` |
| `staff` bundle | `dist/portals/staff` |
| `partner` bundle | `dist/portals/partner` |
| Backend source | `server/src` plus the API and worker entry-point digests |
| Migrations | `supabase/migrations` |

Each component records a SHA-256 tree digest, file count, and byte count. A tree digest hashes every
sorted relative path and the SHA-256 of its contents, so adding, deleting, renaming, or editing any
file changes the digest. A missing bundle directory is a failure, never an empty digest.

## 2. Commands

```bash
# Build the manifest for the current commit (CI uses this).
pnpm release:manifest --sha <40-hex> --ref staging

# Verify artifacts and source against a manifest.
pnpm release:verify --manifest release-manifest.json --sha <40-hex> --ref staging

# Verify founder approval for a production promotion.
GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo \
  RELEASE_SHA=<40-hex> FOUNDER_GITHUB_LOGIN=<login> \
  pnpm release:approval
```

`verify-release-manifest` recomputes every digest from what is on disk. Any difference refuses the
release. Production runs it on the **downloaded staging artifact** and on the release commit's
backend source and migrations.

## 3. Staging flow

`.github/workflows/deploy-staging.yml` runs on every `staging` push after the merged-PR guard.

1. Build all four bundles once with `pnpm build:all`.
2. Generate `release-manifest.json`.
3. Verify the manifest immediately against the build.
4. Upload `staging-build-<sha>` and `release-manifest-<sha>` for 90 days.
5. If `STAGING_DEPLOY_TARGET` is configured, verify the backend target and create the
   `release-candidate` Issue with the manifest digests.

The Issue is created only after the build and manifest checks pass. It is created once per SHA; the
workflow does not duplicate an existing release issue.

## 4. Founder approval

Two gates use founder comments from the account in the `FOUNDER_GITHUB_LOGIN` repository variable.

**Main change.** Every pull request targeting `main` gets a `main-change` Issue. Before merge the
founder's first-line comment must be exactly `/approve-main <40-character-head-sha>` for that pull
request's current head SHA. A new head voids earlier approval; the source branch must be `staging`.
After a verified approval, the recheck workflow re-runs the approval gate and merges the pull request
into `main` automatically only when the exact approved head SHA is unchanged and the required
checks (`main-change-approval` and CI's `ci-complete`) succeed on it. A failed or pending required
check, changed head or merge refusal leaves the PR unmerged and the Issue open; unrelated staging
deployment checks do not block a main promotion. Auto-merge does not trigger production; production
remains the separate founder-approved release gate below. See `BRANCH_PROTECTION.md` §3.1.

**Production release.** Approval is a comment on the `release-candidate` Issue, whose first line is
exactly:

```
/approve-release <40-character-release-sha>
```

The verification rules are:

- the Issue must carry the `release-candidate` label and reference the requested SHA in its body;
- a comment from any other account is ignored, even if it uses the command;
- a short SHA, extra words on the line, or the command on a later line is not accepted;
- the **latest** founder approval command wins, so a later approval of a different SHA supersedes an
  earlier one;
- approval of one release never authorises another.

## 5. Production flow

`.github/workflows/deploy-production.yml` is manual and **does not build**. A merge to `main`,
including the automatic merge after `/approve-main`, never triggers production; the separate
`/approve-release <sha>` founder comment and manual dispatch below are still required.

1. Require the founder actor, `DEPLOY_PRODUCTION`, and a 40-hex `release_sha`.
2. Verify the founder approval comment through the GitHub API.
3. Require the founder-accepted `main-change` Issue for the pull request that carried `release_sha`
   into `main`.
4. Require `release_sha` to be an ancestor of `main`.
5. Resolve the successful `deploy-staging.yml` run for that exact SHA.
6. Download `staging-build-<sha>` and `release-manifest-<sha>` from that run.
7. Verify the downloaded artifact, backend source, and migrations against the staging manifest.
8. If `PRODUCTION_DEPLOY_TARGET` is configured, verify the production backend target.
9. Verify the release migrations are already applied (`verify-migration-history.mjs` with the production migrator credential; pending/drift refuses promotion — G4-009 P-3).
10. Verify Paystack key/mode consistency (`verify-paystack-key-mode.mjs`; production forbids the test key, active live mode requires a live key on both apps; the workflow stages `PAYSTACK_SECRET_KEY_LIVE` to both API and worker when supplied — G4-009 P-2).
11. Record the verified promotion.
12. Promote the same staging-built image to `hivorr-production-worker` first (`deploy-worker`, `FLY_API_TOKEN_WORKER`, `PAYSTACK_SECRET_KEY_LIVE` when supplied), stamping `RELEASE_SHA` and verifying private `/health/queue` through `check-worker-health.mjs` with the release SHA and inbox thresholds (G4-009 P-1).
13. Only after worker verification, promote the image to `hivorr-production-api` (`deploy-api`, `FLY_API_TOKEN_API`, `PAYSTACK_SECRET_KEY_LIVE` when supplied), stamping `RELEASE_SHA`, verifying the API database role, and polling `/v1/health/ready` until it returns `ready` **and** that SHA.

Production promotion now requires `FLY_API_TOKEN_API` and `FLY_API_TOKEN_WORKER`, plus
`MIGRATOR_DATABASE_URL` for the migration/Paystack preflights. Worker deployment and identity
verification gate the API promotion; a failed worker deploy/smoke leaves the API on the previous
release. The private production worker health monitor runs every 15 minutes
(`monitor-production-worker.yml`) and alerts on dead-lettered webhook events, stale backlog, or
release drift from the API (G4-009 P-4).

Readiness is the gate rather than liveness: it touches the database, so a release that boots but cannot
reach Postgres fails the deploy instead of passing it.

Production never rebuilds. The artifact it verifies is byte-for-byte the artifact staging produced, and
the image it deploys is the one staging built.

### 5.1 Migrations

`deploy-production.yml` verifies a release's migrations against the staging manifest; it never applies
them, and nothing else did either. That was a gap: applying them meant a human holding the migrator
password, and Supabase's direct host (`db.<ref>.supabase.co`) is IPv6-only, so neither the workstation nor
a GitHub runner can reach it. The first attempt to close the release that way failed with
`no IPv4 address for db.<ref>.supabase.co` before it touched anything.

`.github/workflows/migrate-production.yml` closes it. It is manual, founder-only, and requires the phrase
`APPLY_PRODUCTION_MIGRATIONS`, a 40-hex `release_sha` that is an ancestor of `main`, and a declared
`expected_pending` set. It checks out that commit, so the file set is exactly the release's, then runs
`verify-backend-target.mjs` against `secrets.MIGRATOR_DATABASE_URL` — which refuses if the URI belongs to
staging or to any project other than the production reference — and only then plans, applies, applies
again to prove idempotency, and verifies the history and checksums. The credential never leaves the
`production` environment and is never printed.

The declared set is compared against the plan before a single statement runs. That guard exists because a
plan listing far more than declared does not mean more migrations are ready — it means production's
history table is incomplete, typically because migrations were applied by hand in the SQL editor, and
replaying them all would fail part-way.

It shares the `production` concurrency group with the deploy, so a migration run and a deploy never
overlap. Migrations run **before** the deploy dispatch: the new image expects the new schema, and if the
deploy then fails, the additive migrations stay in place while the previous image keeps running.

## 6. Rollback

A rollback is a promotion of the previous release's recorded artifact and manifest, not a rebuild.
The previous manifest is the rollback target; the same SHA, digest, and founder approval rules apply.

## 7. Tests

`pnpm test:release` builds a temporary artifact tree and proves:

- all four bundles, backend source, and migrations are recorded;
- digests are deterministic across runs;
- an edited bundle, an extra file, edited source, an extra migration, a wrong SHA, or missing
  artifacts are refused;
- approval parsing rejects short SHAs, trailing words, and later-line commands;
- non-founder approvals, wrong-SHA approvals, superseded approvals, unlabelled issues, and plain
  comments are refused;
- production Paystack key/mode preflight accepts test-mode fail-closed production and live mode with
  a live key, and refuses a test key in production / wrong prefix / live key in staging;
- worker `/health/queue` policy accepts a healthy matching release and refuses release mismatch,
  dead-lettered events, stale pending backlog and missing `webhookInbox`;
- `deploy-production.yml` has worker promotion before API promotion, migration/Paystack preflights,
  and the production worker health monitor is present.

CI runs this in the `test` job. `pnpm verify` also runs it.

## 8. Not yet implemented

- The staging API and worker are deployed on Fly and answer on their `fly.dev` hostnames, but no
  custom hostname, DNS record, Cloudflare Access policy, or frontend Pages deployment exists yet.
- Production has no host, DNS, Fly.io app, Cloudflare Access policy, or R2 bucket.
- The rollout step is intentionally absent; the workflows stop at verified promotion.
- `STAGING_DEPLOY_TARGET`, `PRODUCTION_DEPLOY_TARGET`, and `FOUNDER_GITHUB_LOGIN` are unset, so the
  staging release request and production target check are skipped rather than simulated.
- The eight-host topology is recorded in `config/environments.json` and checked by
  `pnpm topology:verify`. `TEC-12` is approved for staging; Fly apps and Pages projects exist, but no
  hostname resolves and no deployment exists. The sequence is in `STAGING_PROVISIONING.md`.
- There is no alerting on a failed manifest verification. The job fails closed; a human must act.
