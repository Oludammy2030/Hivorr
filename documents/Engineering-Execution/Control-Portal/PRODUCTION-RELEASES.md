# Control Portal — Production Release Record

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/Control-Portal/PRODUCTION-RELEASES.md` |
| **Date** | 15 November 2026 |
| **Purpose** | The `DEP-23` record for every production release, and where a `DEP-14` single-reviewer exception is signed |
| **Status** | **`07bc3e8` is released and recorded (§5).** `143cb3f` is signed, migrated and deployed (§6) |

> One entry per release. `DEP-15` applies: an entry authorises that release and no other.

---

## 1. What every entry must contain

`DEP-23` requires the approval, the time, the artifact digest and the outcome. An entry without any
one of those is not a release record.

| Field | Source |
|---|---|
| Release SHA and artifact digest | `deploy-production.yml` inputs and the release manifest |
| Staging verification | The merge commit's CI, Fly and staging-gate runs |
| Reviewer | The named `DEP-14` reviewer, **or** the signed exception in §3 |
| Approval time | UTC, the moment the workflow was dispatched |
| Migrations applied | The migration list, with `migrations:verify` output |
| Rehearsed rollback | Date of the `DEP-24` rehearsal and the digest it restored |
| Outcome | Deployed, rolled back, or aborted — with the reason |

## 2. Entry template

```markdown
### Release <sha8> — <YYYY-MM-DD HH:MM UTC>

| Field | Value |
|---|---|
| Artifact digest | sha256:<digest> |
| Staging verification | CI <run id>; Fly <release>; gate <run id> |
| Reviewer | <name>, independent of the deployer |
| Approved at | <UTC timestamp> |
| Migrations | <n> applied; history verified |
| Rollback rehearsal | <date>, restored <digest> |
| Open findings at release | <list, or "none"> |
| Outcome | <deployed / rolled back / aborted> — <reason> |
```

## 3. `DEP-14` single-reviewer exception

`DEP-14` requires a named reviewer who is not the deployer and has no ability to affect the release.
Where no such person exists, a release may proceed only with this exception signed by the founder and
recorded **in the release entry itself**. The exception is a risk acceptance. It is **not** compliance,
it does not amend `DEP-14`, and it may not be cited as satisfying it.

```markdown
#### DEP-14 exception — release <sha8>

- **Rule:** DEP-14 — a named reviewer, not the deployer, with no ability to affect the release.
- **Status: NOT MET.** No second qualified reviewer exists. The deployer is the only reviewer.
- **Compensating controls relied on:**
  - build-once promotion: the artifact verified on staging is the artifact released, by digest;
  - CI on the exact commit: typecheck, lint, format, migrations, eleven database suites, bundles,
    OpenAPI, secret and dependency scan;
  - independent review passes recorded per package (`REVIEW-BATCH-A/B/C.md`) with signed statuses;
  - founder-only dispatch, the confirmation phrase, release-candidate issue check and main ancestry;
  - smoke against the promoted host with the expected SHA;
  - rollback rehearsed and recorded before this entry.
- **Residual risk:** a defect that only a second reader would catch can reach production, and the
  deployer is the sole judge of readiness. This risk is accepted, not mitigated.
- **Accepted by:** <name>, founder — <date and time, UTC>
- **Expires:** at the next release (`DEP-15`), or 90 days from acceptance, whichever is sooner.
  Re-acceptance is required; a previous exception never carries forward.
```

Two conditions make the exception void, and both are checked before it is signed:

1. a second qualified person has become available — then appoint them and delete the exception;
2. any High or Medium review finding is open against a package this release changes — then the
   exception cannot cover it, and the release waits.

## 4. What the exception does not cover

- **Migration review.** `DEP-18` requires migrations to be read as SQL by someone other than the
  author. The release entry names who read them; if that is the founder, the exception states it.
- **Financial-control or data-protection scope.** If real customer money or identity data is in
  production, an accountant or adviser should hold the seat for that scope rather than an exception
  being reused.
- **Disaster recovery.** A restore drill is evidence, not an approval, and is never waived by an
  exception.

## 5. Release `07bc3e8` — signed, migrations applied, deployed to production

The `D-P0-1B` exception in §5.1 was signed on 2026-12-09 09:33 UTC, and the two migrations were applied at
13:47 UTC (§5.4). The release is authorised and the database is ready, but production is still on
`b15780c1`: the deploy has not been dispatched and the `DEP-24` rehearsal is not recorded. The remaining
window is steps 2–7 of §5.3.

### Release 07bc3e8 — authorised by exception

| Field | Value |
|---|---|
| Artifact digest | `sha256:9e45c1b6866e3c5a059243b245500e112fb0fb7d1674b07c53261bc246b0f72c` (verified locally against `release-manifest.json`; the workflow re-checks it at promotion) |
| Staging verification | CI run [47663074489](https://github.com/Oludammy2030/Hivorr/actions/runs/47663074489) (`Staging deployment gate`, success); Fly staging release `v183`; exit gate 13/13 checks, 6/6 lanes on `07bc3e8`; `smoke:staging` green with `--expect-sha 07bc3e8` |
| Reviewer | **Not appointed.** `DEP-14` is not met; the exception in §5.1 applies |
| Approved at | 2026-12-09 09:33 UTC — founder, `D-P0-1B` (§5.1) |
| Migrations applied | **Yes — 2026-12-09 13:47 UTC**, by `Production migrations` run [48316187977](https://github.com/Oludammy2030/Hivorr/actions/runs/48316187977). Plan: `2 pending, 76 applied`. Applied both. Re-run: `0 applied, 78 already present`. `migrations:verify: OK - 78 applied, 78 file(s)` |
| Rehearsed rollback | **Not yet performed.** See §5.2 |
| Open findings at release | `minimatch` low advisory 115 — **below the High/Critical dependency gate**, so it does not block; the fix version was inside the release-age quarantine until 7 December 2026 and PR #214 clears it in the next release. Control-review, deposit match/mismatch and VFD legs recorded as blockers in `EP-02-070`; production ClamAV still sized `2048 MB / 1 cpu` until scaled |
| Outcome | **Deployed — 2026-12-10 06:28:15 UTC**, by `Production deployment` run [48487270307](https://github.com/Oludammy2030/Hivorr/actions/runs/48487270307). Six dispatches were needed; five findings are recorded in §5.5, including a ten-minute window in which production claimed `07bc3e8` while still running `b15780c1`. Production now reports `ready` on `07bc3e8` and **both** machines — API and worker — run `hivorr-staging-api:staging-07bc3e8…`, digest `sha256:afcb7d81…`, the same repository, tag and digest staging runs. The worker and the scanner were brought to the release on 2026-12-11 (§5.6), and the `DEP-24` rollback rehearsal was performed the same day: down in 38 s, restored in 25 s (§5.2). The rehearsal also established that the previous release is **not** a functionally safe rollback target for account writes, because this release revoked the table grant it depends on — so the operative fallback is fix-forward |

**Why the candidate moved from `8ed9ae3` to `07bc3e8`.** Pre-flighting the promotion found
`smoke-staging.mjs` asserting `status: "ok"` on `/v1/health/ready` while the API reports `ready`, so
the workflow's smoke step would have failed and blocked the release. The fix has to live in the
release commit, because the workflow checks that commit out to run the smoke. `8ed9ae3` therefore
became `07bc3e8` and was gated again; the entry names the digest that is actually released.

### 5.1 `DEP-14` exception — release `07bc3e8` (`D-P0-1B`)

- **Rule:** `DEP-14` — a named reviewer, not the deployer, with no ability to affect the release.
- **Status: NOT MET.** No second qualified reviewer exists. The deployer is the only reviewer.
- **Compensating controls relied on:**
  - build-once promotion: the artifact verified on staging is the artifact released, by digest;
  - CI on the exact commit: typecheck, lint, format, migrations, database suites, bundles, OpenAPI,
    secret and dependency scan;
  - independent review passes recorded per package (`REVIEW-BATCH-A/B/C.md`) with signed statuses;
  - founder-only dispatch, the confirmation phrase, release-candidate issue check and main ancestry;
  - the exit gate run against the deployed digest, twice on the code commit and once on the candidate;
  - smoke against the promoted host with the expected SHA;
  - rollback rehearsed and recorded in the same window, before this entry is closed.
- **Residual risk:** a defect that only a second reader would catch can reach production, and the
  deployer is the sole judge of readiness. This risk is accepted, not mitigated.
- **Accepted by:** Prince Abidemi Oluwadamilare, founder — 2026-12-09 09:33 UTC

> **Timestamp correction, 2026-12-09.** The time above was read from this workstation's clock, which was
> **3 h 21 m behind true UTC**: the same command reported `10:33` while `api.github.com` reported
> `13:54 UTC`. The real signing time was therefore approximately **12:54 UTC**, not 09:33. The signed line
> is left exactly as written rather than edited after the fact; this note is the correction. No condition
> in this entry depends on the absolute time — the migrations were applied afterwards at 13:47 UTC (§5.4),
> which holds either way.
- **Expires:** at the next release (`DEP-15`), or 90 days from acceptance, whichever is sooner.
  Re-acceptance is required; a previous exception never carries forward.

### 5.2 Rollback rehearsal — required before signature

`DEP-24`: redeploy the previous digest and record the time it took to serve again. The previous
production digest is `b15780c18123519cecc3cd9c6bbd769884183909`. The rehearsal is performed in the
release window with the founder present, because it touches production:

1. record the current production `/v1/health/live` digest and the Fly release version;
2. redeploy the previous image (`registry.fly.io/hivorr-staging-api:staging-b15780c1…` if it exists,
   otherwise the image the current production release was built from);
3. confirm `/v1/health/ready` returns `ready` and `/v1/health/live` reports the previous digest;
4. redeploy the release image and confirm it reports `07bc3e8`;
5. record the wall-clock time for each direction in this entry.

Staging already proves the mechanism in the cheap direction: every deploy in this line rolled
forward from a known image, and `scripts/staging-start.ps1` restores the worker and scanner after a
deploy scales them to zero.

**Ordering, stated plainly.** §3 lists the rehearsal among the conditions that precede an entry, but the
rehearsal cannot precede the signature: step 4 has to redeploy the release image and confirm it reports
`07bc3e8`, which only exists after the dispatch. The signature therefore comes first by necessity, and the
entry is not complete until the rehearsal times and the Outcome are recorded. Until then the exception's
last compensating control is asserted, not evidenced.

**Rehearsal performed — 2026-12-11.** Both directions were timed against production, and both legs ended
with `/v1/health/ready` returning `ready` and `/v1/health/live` reporting the digest actually running.

| Leg | Image | Started | Ready and truthful | Elapsed |
|---|---|---|---|---|
| Down | `staging-b15780c1…` | 07:11:50 UTC | 07:12:28 UTC | **38 s** |
| Up | `staging-07bc3e8…` | 07:14:01 UTC | 07:14:26 UTC | **25 s** |

Production was on the older release for 118 seconds, most of which was the gap between the two legs rather
than the deploy itself. It ended on `staging-07bc3e8…`, digest `sha256:afcb7d81…`, release `v29`.

**One change to the method, and why.** The stamp was set with `flyctl secrets set --stage`, which applies
the value at the *next* deploy instead of restarting the machines immediately. The pipeline's order — stamp,
then deploy — is what produced the ten-minute false identity in §5.5, because a stamp restart boots the
*current* image with the *next* release's identity. Staging the secret removes that window without changing
the deploy order. Verified directly: after staging `b15780c1`, `/v1/health/live` still reported `07bc3e8`.

**What the down-leg actually proves, and what it does not.** It proves the previous image still serves,
becomes `ready`, and can be reached in under a minute. It does **not** prove the previous release is
functionally safe to run, because this release's migration made that impossible:

```sql
-- supabase/migrations/20261202000100_identity_grant_account_write_columns.sql
revoke insert, update on identity.accounts from hivorr_api;
grant insert (id) on identity.accounts to hivorr_api;
```

`b15780c1` writes that table directly — `update identity.accounts set financial_hold_reason = …` at
`server/src/modules/identity/identity.service.ts:1713` — so for the 118 seconds it ran, the over-cap-deposit
path that sets the KYC-upgrade hold would have failed with `permission denied for table accounts`. The
grant change cannot be undone by redeploying old code, which is the definition of a forward-only migration.

A live `has_table_privilege` probe was attempted during the window to evidence the denial directly and did
not complete: the new database connection timed out (see the finding below). The claim above therefore rests
on the migration statement and the old image's own code, both quoted, not on an observed failed request.

**New finding, recorded rather than explained: new database connections from Fly are intermittently slow.**
Three measurements, same host and credentials:

| Time (UTC) | New connection from the worker machine | Pooled traffic |
|---|---|---|
| 06:47 | `timeout expired` for **both** credentials | worker failing both pollers |
| 06:56 | connected in 85 ms and 149 ms | polls healthy |
| 07:12 | `timeout expired` | polls healthy throughout |

So the worker's established pool was working while a fresh connection hung past its timeout. TCP to the
pooler resolved and connected in the same period, so this is not DNS or routing. The suspicion is connection
budget at the pooler (each app bounds its pool at 10) but that has not been measured, so it is not asserted.
What is asserted is the observation: new connections intermittently exceed 8 seconds while pooled ones do
not, and nothing in the worker logs corresponds to the failed probes because the worker was not the client.

### 5.3 Dispatch window — pre-flight checked 2026-12-09

Everything that can be checked without production access was checked on 9 December 2026. Each row is a
command result, not an intention.

| Pre-flight | Result |
|---|---|
| Release issue | #209 open, labelled `release-candidate`, body carries the full SHA `07bc3e86b4f1aee88984849dad1cf9f656334bcf` |
| Ancestry | `07bc3e8` is an ancestor of `main` at `75a0449`, so `verify-release-ancestry` will pass |
| Staging smoke | `smoke:staging` **OK, 13/13** — `health/live` reports `07bc3e8`, `health/ready` is `ready`, the three portal hosts challenge through Access, CSP/HSTS/nosniff served |
| Deployment target | `PRODUCTION_DEPLOY_TARGET=hivorr-production-api` set on the `production` environment. It was **unset**, which made `deploy-api` skip silently and would have produced a green run that deployed nothing |
| Environment protection | `production` has no required-reviewer rule. The gate is entirely workflow-level: founder actor, `DEPLOY_PRODUCTION`, `/approve-release <sha>`, ancestry |
| Founder approval comment | **Present.** [#209 comment 7553289977](https://github.com/Oludammy2030/Hivorr/issues/209#issuecomment-7553289977) by `Oludammy2030` at `2026-12-09T13:54:14Z`, first line exactly `/approve-release 07bc3e86b4f1aee88984849dad1cf9f656334bcf`. Re-checked with the gate's own script: `verify-founder-approval: OK — issue #209, founder Oludammy2030`. Posted by the assistant under the founder's explicit instruction, which is recorded rather than implied |
| E2E credentials | Repository secrets `E2E_EMAIL` / `E2E_PASSWORD` are **not set**, so `e2e-staging` runs unauthenticated and proves the public slice only. It does not fail, and it does not cover signed-in behaviour |
| Pending migrations | Exactly two: `20261202000100_identity_grant_account_write_columns` and `20261205000100_profile_add_evidence_scan_backoff`. `20261207000100` belongs to PR #213 and is **not** in this candidate |
| Migration path | **There was none.** `deploy-production.yml` verifies a release's migrations against the staging manifest but never applies them, so every production release had to be migrated by a human holding the migrator password. Three hand-run attempts on 2026-12-09 failed without touching the database: Supabase's template URI that still read `[YOUR-DATABASE-PASSWORD]`; the IPv6-only direct host (`no IPv4 address for db.ahyizcwidkwyowroeqfp.supabase.co`); and the correct session-pooler host with a rejected password (`password authentication failed for user "postgres"`). `.github/workflows/migrate-production.yml` replaces that path and **worked on 2026-12-09 13:47 UTC** (§5.4) |
| Local production flyctl scope | This workstation's `flyctl` token is **not authorised** for `hivorr-production-worker` or `hivorr-production-clamav`, so the post-deploy scaling runs from the founder's authenticated `flyctl` or with `FLY_API_TOKEN_WORKER` / `FLY_API_TOKEN_CLAMAV` exported |

**Sequence.** Step 1 is done (§5.4). Steps 4, 6 and 7 are mine to run; steps 2, 3 and 5 need the founder
account or founder-held credentials.

1. ~~Founder dispatches `Production migrations`~~ — **done 2026-12-09 13:47 UTC**, run
   [48316187977](https://github.com/Oludammy2030/Hivorr/actions/runs/48316187977). It applied
   `20261202000100` and `20261205000100` and verified `78 applied, 78 file(s)` (§5.4). This was
   deliberately first: the migrations are additive, so the current image kept running throughout.
2. Founder comments on #209, first line exactly:
   `/approve-release 07bc3e86b4f1aee88984849dad1cf9f656334bcf`
3. Founder dispatches `Production deployment` with
   `release_sha=07bc3e86b4f1aee88984849dad1cf9f656334bcf` and `confirmation=DEPLOY_PRODUCTION`. Only the
   account in `FOUNDER_GITHUB_LOGIN` can start it.
4. Watch `deploy-api`. It sets `RELEASE_SHA`, deploys `registry.fly.io/hivorr-staging-api:staging-<sha>`
   to `hivorr-production-api` and waits for `/v1/health/ready` to report `ready` **and** that SHA.
5. Post-deploy, which the workflow does **not** do: scale the scanner to
   `flyctl scale vm shared-cpu-2x --vm-memory=4096 -a hivorr-production-clamav`, then deploy and start the
   worker from `fly.production.worker.toml` and confirm its machine is running.
6. Rehearse the rollback per §5.2 and record the wall-clock times.
7. Verify `https://hivorr-production-api.fly.dev/v1/health/live` reports `07bc3e8` and
   `/v1/health/ready` reports `ready`, then fill **Outcome** in the §5 table.

**Abort rule.** If step 4 fails after the migrations are applied, production stays on the previous release:
the migrations are additive and already applied there, and the previous image keeps running. If step 5
fails, uploads fail closed (`503` at the scanner) rather than being accepted unscanned — record it and fix
forward; do not widen the scanner check.

### 5.4 Migration result — 2026-12-09 13:47 UTC

Step 1 is done. `Production migrations` run [48316187977](https://github.com/Oludammy2030/Hivorr/actions/runs/48316187977)
completed successfully, against `release_sha` `07bc3e8`:

```
apply-migrations: PLAN — 2 pending, 76 applied
  pending 20261202000100_identity_grant_account_write_columns.sql
  pending 20261205000100_profile_add_evidence_scan_backoff.sql
apply-migrations: applied 20261202000100_identity_grant_account_write_columns.sql
apply-migrations: applied 20261205000100_profile_add_evidence_scan_backoff.sql
apply-migrations: OK — 2 applied, 76 already present
apply-migrations: OK — 0 applied, 78 already present
migrations:verify: OK - 78 applied, 78 file(s)
```

Two facts worth keeping. First, the history was **intact before this ran** — `76 applied, 2 pending`, no
SQL-editor drift — so the declared-set guard was comparing against a clean database, not a reconstruction.
Second, the stored `MIGRATOR_DATABASE_URL` is **valid and IPv4-reachable**, which is why the hand-run
attempts failed and this did not: the stored URI is not the IPv6 direct host.

**One dispatch failed first, and it is recorded rather than hidden.** Run
[48314733702](https://github.com/Oludammy2030/Hivorr/actions/runs/48314733702) listed the same two
migrations and then refused, because the plan prints filenames with `.sql` and the declared set omitted it.
Nothing was applied: the guard runs before any DDL. The comparison now strips a trailing `.sql` on both
sides, and the declaration above is accepted either way. That is a defect in the workflow, not in the
database, and it cost one run rather than a half-applied schema.

### 5.5 Deploy attempts — blocked on a production secret, 2026-12-10

Step 3 has been dispatched twice and has not reached production either time. Production is **unchanged**:
`/v1/health/ready` still reports `ready` on `b15780c1`.

| Attempt | Outcome |
|---|---|
| [48321223473](https://github.com/Oludammy2030/Hivorr/actions/runs/48321223473) | Founder gate, ancestry, staging smoke, e2e slice and artifact digest all **pass**. `verify-backend-target` refuses: `DATABASE_URL does not belong to SUPABASE_PROJECT_REF`. Nothing promoted |
| [48474725950](https://github.com/Oludammy2030/Hivorr/actions/runs/48474725950) | Identical, after #218 improved the message on `main` — because the deploy runs the policy script from `ref: inputs.release_sha`, so `07bc3e8` executes its own older copy (#219, #220) |

That second point is a general property, not a one-off: **a frozen release is judged by the policy that
shipped with it, and fixing `main` does not change what it executes.** Useful for build-once integrity,
unhelpful when a refusal needs diagnosing.

**The cause, measured rather than guessed.** Diagnostic runs
[48475804967](https://github.com/Oludammy2030/Hivorr/actions/runs/48475804967) and
[48477649776](https://github.com/Oludammy2030/Hivorr/actions/runs/48477649776) ran the current policy
against the `production` environment. The second, after #220, reports:

```
verify-backend-target: REFUSED
- connection: length=166 strict-parse=rejected claims-url=yes whitespace=yes invalid-percent-escape=no
- driver view: unparseable
- finding: the driver cannot parse this value either
```

The `driver view: unparseable` line is the finding. It is not the strict WHATWG parser being fussy: `pg`
itself cannot parse this value, and #220 reproduces `pg-connection-string`'s exact pre-encoding ladder
(`encodeURI` for spaces and invalid escapes, then parse relative to `postgres://base`) and was
cross-checked against `pg` on eleven shapes. A string `pg` cannot parse cannot open a connection, so this
secret is **not** the value the API runs on — the production API is healthy and connects. It is a copy
that was never exercised, and the reason it was never exercised is that `deploy-api` skipped silently
until `PRODUCTION_DEPLOY_TARGET` was set (§5.3).

So the release is blocked on a **founder-held secret value**, not on code: the `production`
`DATABASE_URL` must be replaced with a connection string that both the guard and `pg` accept — the session
pooler URI in `<role>.<projectRef>` form, which preserves the least-privilege role recorded in
`PRODUCTION-READINESS.md` §4a. The value is deliberately not written, echoed, or inferred anywhere.

Two hypotheses are consistent with the markers above and neither is proven: a stray space inside the
authority (the only realistic way a `pg`-rejected string arises after repair), or a placeholder committed
from a document rather than from the dashboard. The fix is the same either way, so the window does not
wait on distinguishing them.

A third possibility was ruled out: the value is not a valid libpq `host=... user=...` conninfo string
either, since `pg` does not support that form — it reads the whole value as a database name on host
`base`, which would never have connected.

**The secret was then replaced, and the guard passed** — `verify-backend-target: OK —
environment=production projectRef=ahyizcwidkwyowroeqfp`, run
[48481476278](https://github.com/Oludammy2030/Hivorr/actions/runs/48481476278). Two attempts to set it
were recorded rather than glossed over: the first changed nothing (`updatedAt` still
`2026-11-29T19:56:33Z`), and the second stored a 16-character value with no scheme — `length=16`,
`claims-url=no` — which the local pre-check added afterwards would have refused. The third set the
secret at `05:41:12Z` and the gate agreed.

**Dispatch three was green and deployed nothing.** Run
[48481595873](https://github.com/Oludammy2030/Hivorr/actions/runs/48481595873) reports
`completed / success` with all five gates passing and **`deploy-api` skipped**. That is the second time
this workflow has reported success without touching production, and this time the variable it depends on
was set.

The mechanism, proved by that run rather than assumed: inside `promote-release`, the step
`Verify the production backend target` carries the same expression, `vars.PRODUCTION_DEPLOY_TARGET != ''`,
and it **ran**; the job `deploy-api` carries it at job level and was **skipped**. Environment-scoped
configuration variables resolve in a step but not in `jobs.<id>.if`, because the environment is applied
when the job starts, after the condition is evaluated. So the variable set on 9 December (§5.3) could
never have enabled the job: `if` read an empty string, which is exactly the silent skip §5.3 recorded as
fixed.

The fix removes the job-level condition and moves the requirement into the job's first step, where the
variable does resolve, and makes it **fail** instead of skip:

```
if [ -z "$PRODUCTION_DEPLOY_TARGET" ]; then
  echo "::error::PRODUCTION_DEPLOY_TARGET is empty: this job would deploy nothing. Refusing to pass."
  exit 1
fi
```

`deploy-api` also now passes `--app "$PRODUCTION_DEPLOY_TARGET"` instead of the hardcoded
`hivorr-production-api`, so the declared target and the deployed app cannot drift apart. The workflow file
is read from the dispatched ref, not the release, so this takes effect without re-cutting `07bc3e8`.

**Correction, 2026-12-11: the staging comparison written here was wrong.** An earlier revision of this
paragraph said `deploy-staging.yml` used the same job-level condition to guard a *deploy* job. It is wrong on
both counts, and the correction is recorded rather than quietly deleted.

The Fly staging deploy is a different workflow, `deploy-fly-staging.yml` (`Staging Fly deployment`). It has no
such guard, and on 2026-12-11 it deployed `staging-8c4da0b…` in full — `Apply staging migrations`,
`Build the image once`, `Deploy the API`, `Deploy the worker`, `Smoke test the API and its release identity`,
`Record the worker`, `Scale staging to its idle shape`, all green. So the deploy path was never inert.

`deploy-staging.yml` is `Staging deployment gate`: it builds and verifies the release artifact and deploys the
Pages portals. The condition does appear there, twice, and run
[48735600537](https://github.com/Oludammy2030/Hivorr/actions/runs/48735600537) measured exactly what it does:

| Step or job | Level | Result |
|---|---|---|
| `Verify the staging backend target` | step | **skipped** |
| `create release request` | job | **skipped** |

Both read `vars.STAGING_DEPLOY_TARGET`, which is declared at no scope. The consequence is not cosmetic: the
staging backend-target check never runs inside the gate, and no `release-candidate` issue is filed
automatically for a staging-verified commit. That job is what the production approval gate expects to find
when it verifies the founder's command, so the next release needs either the variable set or the condition
removed.

Not changed here. It is staging tooling, it is outside the release window, and the correct fix depends on
whether the gate is meant to be conditional at all — the variable names a deploy target, not a feature
switch, so the honest reading is that the condition was copied from the production job without the reasoning
travelling with it.

**Dispatches four and five: the deploy credential, then a false release identity.** With the job no longer
skipping, the real deploy was attempted twice.

Run [48483139514](https://github.com/Oludammy2030/Hivorr/actions/runs/48483139514) reached the deploy step
and stopped at the first command:

```
Error: Authenticate: token validation error (Request ID: 01M9F8CQVZG1MSXW7CXPRW4TVX-iad)
```

`FLY_API_TOKEN_API` was present but rejected by Fly — expired, revoked, or never valid. Nothing was
stamped and nothing was deployed; the step failed before its first effect. The stored token was replaced
with an **org-scoped** token (`AfriNova` / `personal`), created with a one-year expiry, validated against
Fly before being stored, and never printed.

Run [48485007664](https://github.com/Oludammy2030/Hivorr/actions/runs/48485007664) then got further and
exposed a design defect. The first command, `secrets set RELEASE_SHA`, **succeeded and rolled the
machines** — `Updating existing machines in 'hivorr-production-api' … update succeeded` — and only then the
image failed to pull:

```
Error: failed to fetch an image or build from source: failed to run resolve_image: Not authorized to access this imageref
```

So for **06:10:32 → 06:20:20 UTC** production ran the `b15780c1` image while `/v1/health/live` and
`/v1/health/ready` both reported `07bc3e86b4f1aee88984849dad1cf9f656334bcf`, with `status: ready`. Any
check that trusts `releaseSha` — including this workflow's own smoke step — would have passed on a
release that was never deployed. The identity was restored to
`b15780c18123519cecc3cd9c6bbd769884183909` at 06:20:20 UTC and production reports truthfully again.

The reason for the pull failure is scope, not staleness: the image lives in
`registry.fly.io/hivorr-staging-api`, and an app-scoped token for the production app cannot read another
app's registry. Cross-app promotion needs read on the source app, which is why the credential is now
org-scoped. That is broader than least privilege and is a deliberate, recorded trade: the alternative is
either pushing a copy into the production registry or teaching the pipeline to promote by digest within
one app.

The workflow now prevents a repeat of the false identity: it captures the live `releaseSha` before
stamping, and a `if: steps.deploy.outcome == 'failure'` step restores it if the deploy fails. The revert
is scoped to the deploy step, not to the job, because a healthy image whose smoke test fails has the
*right* identity and must not be reverted.

**Dispatch six deployed.** With the org-scoped token and the corrected job, run
[48487270307](https://github.com/Oludammy2030/Hivorr/actions/runs/48487270307) completed successfully. The
steps that matter:

```
Capture the live release identity                         success   (b15780c1…)
Stamp the release and deploy the promoted image           success
Restore the previous release identity if the deploy failed skipped   (nothing to undo)
Smoke the production API                                  success   Production is ready on 07bc3e8…
```

`Restore … skipped` is the correct result and is recorded as such: the rollback step exists for a failure
that did not happen.

**Verified independently of the claim.** `releaseSha` is the field that lied for ten minutes, so it is not
the evidence used here. The machine itself reports:

| App | Repository | Tag | Digest |
|---|---|---|---|
| `hivorr-production-api` | `hivorr-staging-api` | `staging-07bc3e8…` | `sha256:afcb7d81…` |
| `hivorr-staging-api` | `hivorr-staging-api` | `staging-07bc3e8…` | `sha256:afcb7d81…` |

Same repository, same tag, same digest: the promoted image is the one staging built. `/v1/health/ready`
returns `ready` with `database: ok` at 06:34:29 UTC.

The release artifact digest `sha256:9e45c1b6…` is **not** the container digest and never was: it is a
content digest over the release artifact, computed by `verify-release-manifest.mjs`. The two hashes are
different things, which is worth stating so the difference is not mistaken for drift later. A direct
registry check of the manifest list was attempted and not obtained — `401` with the token as a bearer
header, `404` with it as basic auth — so no claim is made about the image index beyond the tag-and-digest
identity above.

### 5.6 Worker and scanner - brought to the release, 2026-12-11

The API was on `07bc3e8` and the worker was not. The machine list, not a document, showed it:

| App | Machine | Image before | Image after |
|---|---|---|---|
| `hivorr-production-api` | `8edd239b335328` | `staging-07bc3e8…` | `staging-07bc3e8…` |
| `hivorr-production-worker` | `2870014a6e53e8` | `staging-27b3e483…` | `staging-07bc3e8…` |

**Worker.** Deployed the same promoted image with `fly.production.worker.toml` — no rebuild, because the
image serves both entry points. The machine now reports repository `hivorr-staging-api`, tag
`staging-07bc3e8…`, digest `sha256:afcb7d81…`, identical to the API's. The migrations between the two
releases were additive, which is why the five-day gap had not failed anything; it was still a release
identity mismatch in production.

**A real outage during the first minutes, recorded rather than smoothed over.** The new worker started at
06:33:00 and both pollers failed every six seconds from then until **06:50:24**:

```
outbox poll failed          Connection terminated due to connection timeout
evidence scan poll failed   Connection terminated due to connection timeout
```

The first hypothesis was a bad `WORKER_DATABASE_URL`. It was wrong, and the checks that disproved it are
worth keeping:

- the secret parses to the same session pooler the API uses — `aws-1-eu-west-3.pooler.supabase.com:5432`,
  user `hivorr_worker_login.<projectRef>`, 168 characters, password present;
- from the same machine, **both** credentials timed out — including `DATABASE_URL`, which the API was
  using successfully at that moment. So the credential was not the variable;
- DNS resolved the pooler to its EU-West-3 IPv4 addresses, and a raw TCP connect to port 5432 returned
  `ETIMEDOUT`.

At 06:56 the same raw connect succeeded, and both credentials then connected in **85 ms** and **149 ms**.
So this was a transient outbound failure from a freshly booted machine, lasting on the order of fifteen
minutes, that cleared without intervention. The worker retried for the whole period and recovered by
itself; no event was lost because the outbox is durable and the evidence-scan leases expire and requeue.

**Two things this run ruled out, both of which had been assumed:**

- `hivorr_worker_login` **exists and works**. It was never verified before, because the worker had never
  been started from this image in production.
- Falling back to `DATABASE_URL` is **not** an equivalent fix, which is why it was not used as one:
  `hivorr_worker` holds `execute` on `platform.outbox_health()` and on the three evidence-scan functions,
  while `hivorr_api` does not. A fallback would have polled the outbox and then failed on evidence
  scanning with a permission error — a quieter failure than the one being fixed.

**End-to-end proof** is the worker's own health listener, which queries the database as the worker role:

```
GET /health/queue  200  {"status":"ok","environment":"production","pending":0,"leased":0,"deadLettered":0,"oldestPendingAt":null}
```

**Scanner.** `fly.production.clamav.toml` has declared `memory = "4gb"`, `cpus = 2` with a comment
recording that a 2 GB machine was OOM-killed at 1.9 GB during a signature reload — but the machine was
created before that commit and was still `shared-cpu-1x:2048MB`. Scaled to `shared-cpu-2x` / 4096 MB; the
machine restarted once at 06:56:59 and `/proc/meminfo` now reports `MemTotal: 4013288 kB`.

The engine, exercised through the same private-network INSTREAM path the worker uses:

| Check | Payload | Result |
|---|---|---|
| Clean | 25 bytes | `stream: OK` |
| Malware | EICAR standard test string | `stream: Eicar-Test-Signature FOUND` |
| Oversize | 26 MB | `stream: OK` |
| Oversize | 110 MB | `INSTREAM size limit exceeded. ERROR` |

The two oversize rows are recorded because the first was expected to fail and did not: `StreamMaxLength`
is commented out in the image's `clamd.conf`, so the default is the binary's, which is above 26 MB. Rather
than assert 25 MB, the entry states what was measured — accepted at 26 MB, rejected at 110 MB. The
rejection is a **terminal** error, which the worker maps to `FAILED` and does not retry; the same
classification is tested at `tests/clamav-scanner.test.ts` (declared-size overflow raises
`TerminalScanError`) and `tests/evidence-scan-worker.test.ts` (a `TerminalScanError` finishes as `FAILED`).

Engine version and signatures at the time of the checks: `ClamAV 1.5.5/28208/Fri Dec 11 06:28:04 2026`.

## 6. Release `143cb3f` — signed, migrations applied, deployed to production

`DEP-15` applies: this entry authorises `143cb3f` and no other release. The exception in §6.1 was signed at
2026-12-11 08:21 UTC, the four migrations were applied at 08:23 UTC (§6.4), and the release was deployed at
08:27 UTC (§6.6). Production was on `07bc3e8` before the window; it now runs `143cb3f` on both the API and
the worker, and the `DEP-24` rehearsal for this pair took 36 s down and 36 s up (§6.5).

### Release 143cb3f — authorised by exception

| Field | Value |
|---|---|
| Artifact digest | `sha256:244285f9d6a0c38860f1f5e34e7ef1e966ce3f9e095c4693fa0e0e88abdbf260` — recomputed from the downloaded `release-manifest.json` and identical to the `release-digest-143cb3f…` artifact the gate produced; the workflow re-checks it at promotion |
| Staging verification | Gate run [48741313677](https://github.com/Oludammy2030/Hivorr/actions/runs/48741313677) success — `Verify the staging backend target` **ran and passed** (`projectRef=hkswhaltyqfqkgswukfs`) and `create release request` filed issue #229. Fly deployment run [48741313672](https://github.com/Oludammy2030/Hivorr/actions/runs/48741313672) success; staging release `v186`, image `registry.fly.io/hivorr-staging-api:staging-143cb3f…`, and the staging host reports `143cb3f…`. CI run [48741313778](https://github.com/Oludammy2030/Hivorr/actions/runs/48741313778) success on the same commit |
| Reviewer | **Not appointed.** `DEP-14` is not met; the exception in §6.1 applies |
| Approved at | 2026-12-11 08:21 UTC — founder, `D-P0-1B` (§6.1) |
| Migrations applied | **Yes — 2026-12-11 08:23 UTC**, by `Production migrations` run [48744369351](https://github.com/Oludammy2030/Hivorr/actions/runs/48744369351). Plan: `4 pending, 78 applied`; all four applied; re-run `0 applied, 82 already present`; `migrations:verify: OK - 82 applied, 82 file(s)`. The declared set was the four filenames, not a count (§6.4) |
| Rehearsed rollback | **Performed 2026-12-11 08:34–08:36 UTC** (§6.5): down to `staging-07bc3e8…` in **36 s**, restored to `staging-143cb3f…` in **36 s**. Both legs ended with `/v1/health/ready` `ready` and `/v1/health/live` truthful. All four migrations are additive, so `07bc3e8` **is** a functionally safe down-leg, unlike the `b15780c1` down-leg in §5.2 |
| Open findings at release | `minimatch` low advisory 115 is cleared: the override is `11.0.10` and the dependency scan passed on `143cb3f`. **EP-02-055 ships inert**: no `PAYSTACK_SECRET_KEY_TEST` or `_LIVE` exists as a Fly secret or a GitHub environment secret, and both are `.optional()` in `config.ts`, so the app boots and reconciliation has no provider credential to query. `E2E_EMAIL` / `E2E_PASSWORD` are still unset, so e2e proves the public slice only. The intermittent new-connection timeout recorded in §5.2 is unexplained and unchanged. Control-review, deposit match/mismatch and VFD legs remain recorded as blockers in `EP-02-070` |
| Outcome | **Deployed — 2026-12-11 08:27 UTC**, by `Production deployment` run [48744837245](https://github.com/Oludammy2030/Hivorr/actions/runs/48744837245). API and worker both run `registry.fly.io/hivorr-staging-api:staging-143cb3f…`, repository `hivorr-staging-api`, digest `sha256:e41008f4…`. `/v1/health/live` reports `143cb3f…`, `/v1/health/ready` is `ready` with `database: ok`, and the worker's `/health/queue` is `ok` with `pending: 0`. The workflow deploys the API only; the worker was redeployed to the same image afterwards. Its first start reproduced the new-connection window for 3 m 40 s and then cleared (§6.6); no work was lost |

**What the release carries.** Four merged pull requests since `07bc3e8`:

- **EP-02-055 settlement reconciliation** — a provider-neutral `SettlementSource` port, a pure
  comparison against ledger rows, idempotent runs keyed by provider reference, and a worker that settles
  nothing it cannot match. **Unproven against a live provider**: there is no Paystack key in any
  environment, so it is built and tested, not exercised.
- **EP-02-056 audit trace** — a declared catalogue of 31 actions, pre-insert enforcement, prior-state
  reads, a correlation-keyed trace and a truncate guard. Verification decisions gain a read-only
  security-definer context function and `afterSummary`; an unknown status throws instead of producing
  an undeclared `verification.<status>` event.
- **`minimatch` 11.0.10** — clears advisory 115, which was inside its release-age quarantine at the
  previous release.
- **The staging gate fix** — `Verify the staging backend target` now runs unconditionally against
  `secrets.DATABASE_URL`, and `create release request` requires only `vars.FOUNDER_GITHUB_LOGIN`.
  Issue #229 exists because the fixed job filed it on its first real run, not because it was created
  by hand.

**The application code is the code staging tested at `8c4da0b`.** `git diff --stat 8c4da0b 143cb3f`
reports exactly one file: `.github/workflows/deploy-staging.yml`, 13 insertions and 3 deletions. The
finance and audit code, the four migrations and the bundles are byte-identical to the staging-verified
`8c4da0b`; the only delta is CI configuration, which does not ship in the image.

### 6.1 `DEP-14` exception — release `143cb3f` (`D-P0-1B`)

- **Rule:** `DEP-14` — a named reviewer, not the deployer, with no ability to affect the release.
- **Status: NOT MET.** No second qualified reviewer exists. The deployer is the only reviewer.
- **Compensating controls relied on:**
  - build-once promotion: the artifact verified on staging is the artifact released, by digest, and the
    application code is unchanged from `8c4da0b`, which staged and passed;
  - CI on the exact commit: typecheck, lint, format, migrations, database suites, bundles, OpenAPI,
    secret and dependency scan;
  - independent review passes recorded per package (`REVIEW-BATCH-A/B/C.md`), with the finding-to-package
    check in §6.2;
  - founder-only dispatch, the confirmation phrase, release-candidate issue check and main ancestry;
  - smoke against the promoted host with the expected SHA, and image-digest verification independent of
    the `releaseSha` field that lied in §5.5;
  - rollback rehearsed against this pair and recorded in §6.5, before this entry is closed.
- **Residual risk:** a defect that only a second reader would catch can reach production, and the
  deployer is the sole judge of readiness. This risk is accepted, not mitigated.
- **Accepted by:** Prince Abidemi Oluwadamilare, founder — 2026-12-11 08:21 UTC
- **Expires:** at the next release (`DEP-15`), or 90 days from acceptance, whichever is sooner.
  Re-acceptance is required; a previous exception never carries forward.

### 6.2 The two voiding conditions, checked

**1. A second qualified person has become available.** No. The founder remains the only reviewer, and
the deployer is the same person. The exception is still the only route, and it may not be cited as
satisfying `DEP-14`.

**2. A High or Medium finding is open against a package this release changes.** Checked finding by
finding, against the diff rather than against the tracker:

| Batch | Package scope | Finding | Severity | Package changed by `143cb3f`? |
|---|---|---|---|---|
| A | `CP-002`–`CP-008`, governance authorization | F-A-01 scoped permissions on two endpoints | Medium | **No.** The only `identity.service.ts` change adds `beforeSummary: { tier: … }` to a KYC tier audit event; no authorization path |
| A | same | F-A-02 explicit denials cannot be created | Medium | **No.** Permission and denial tables are untouched |
| B | `CP-010`–`CP-015`, staff, roles, account governance | F-B-01 offboarding leaves grants | Medium | **No.** Staff lifecycle code is not in the diff |
| B | same | F-B-02 staff status has no last-manager guard | Medium | **No.** Same |
| C | `CP-016`, case spine | F-C-01 case access has no resource scope | **High** | **No.** `cases.service.ts` is not in the diff |
| C | `CP-017`, evidence | F-C-02 evidence readable with the case permission | **High** | **No.** `evidence.service.ts` is not in the diff |
| C | `CP-018`, case decisions | F-C-03 recommend is gated by assign | Medium | **No.** `admin.request_case_decision` is untouched; the modified `admin/verification.service.ts` is the verification decision, a different boundary |

The changed packages are finance reconciliation, the audit platform, and the verification decision
context — and no High or Medium finding is open against those. The two Highs are in the case spine and
evidence, neither of which this release modifies. The exception therefore covers this release.

This is not a sign-off. "No package signed off" remains true for all three batches, and the exception is
a recorded risk acceptance rather than a review. If the mapping above is disputed for any finding, the
release waits until it is resolved.

**One correction to the planning note, recorded rather than silently fixed.** An earlier note said
`expected_pending=4`. The workflow's input is a **comma-separated filename list**, and it compares the
list to the plan before running a single statement; a bare count would be refused. The list is in the
entry table and in §6.4.

### 6.3 Dispatch window — pre-flight checked 2026-12-11

| Pre-flight | Result |
|---|---|
| Release issue | #229 open, labelled `release-candidate`, body carries the full SHA `143cb3f7f4ec54b8ca63636c82d2fdcce4b5737a` |
| Ancestry | `143cb3f` is in `main`'s history at `6851af0` (`git rev-list origin/main` lists it), so `verify-release-ancestry` will pass |
| Staging smoke | Gate run 48741313677 green, including smoke against the staging host; staging `/v1/health/live` reports `143cb3f…` |
| Deployment target | `PRODUCTION_DEPLOY_TARGET=hivorr-production-api` is set, and since §5.5 `deploy-api` fails closed if it is empty instead of skipping |
| Environment protection | `production` still has no required-reviewer rule; the gate is workflow-level — founder actor, `DEPLOY_PRODUCTION`, `/approve-release <sha>`, ancestry |
| Founder approval comment | **Pending.** It must be the first line of a comment on #229: `/approve-release 143cb3f7f4ec54b8ca63636c82d2fdcce4b5737a` |
| E2E credentials | Still unset, so the e2e leg proves the public slice only and does not fail on the missing login |
| Pending migrations | Exactly four, and they are listed by filename above. `20261207000100` was excluded from the previous release as "belongs to PR #213 and is not in this candidate"; it is in this candidate |
| Migration path | `.github/workflows/migrate-production.yml` worked on 2026-12-09 (§5.4) and is pinned by `release_sha` |
| Local `flyctl` scope | The token is org-scoped and can act on `hivorr-production-api`, `-worker` and `-clamav`; the worker and scanner steps do not need founder-held credentials |
| Artifact availability | `registry.fly.io/hivorr-staging-api:staging-143cb3f…` exists and is the image the staging machine runs; cross-app read is covered by the org-scoped token |

**Sequence.** Steps 1–3 need the founder account; 4–7 are mine to run.

1. Founder comments on #229, first line exactly:
   `/approve-release 143cb3f7f4ec54b8ca63636c82d2fdcce4b5737a`
2. Founder dispatches `Production migrations` with
   `release_sha=143cb3f7f4ec54b8ca63636c82d2fdcce4b5737a`,
   `confirmation=APPLY_PRODUCTION_MIGRATIONS`, and `expected_pending` set to the four filenames above.
   The plan must read `4 pending, 78 applied`; a larger plan means the history table is incomplete and
   the run stops before any DDL.
3. Founder dispatches `Production deployment` with
   `release_sha=143cb3f7f4ec54b8ca63636c82d2fdcce4b5737a` and `confirmation=DEPLOY_PRODUCTION`.
4. Watch `deploy-api`. It stamps `RELEASE_SHA`, deploys
   `registry.fly.io/hivorr-staging-api:staging-143cb3f…`, and waits for `/v1/health/ready` to report
   `ready` **and** that SHA. `releaseSha` is not the evidence: read the machine's repository, tag and
   digest, as §5.6 did.
5. Redeploy the **worker** to the same image. The workflow deploys the API only, and after the previous
   release the worker lagged the API by five days (§5.6). The scanner needs no change: its image, memory
   and CPU are already the ones §5.6 recorded.
6. Rehearse the rollback for this pair: down to `staging-07bc3e8…` (digest `sha256:afcb7d81…`), then up
   to `143cb3f`, recording wall-clock times and confirming `/v1/health/live` truthfully reports the digest
   running at each end. Record in §6.5.
7. Verify `/v1/health/live`, `/v1/health/ready` and the worker's `/health/queue`, then fill **Outcome**.

**Abort rule.** If step 4 fails, production stays on `07bc3e8`: the four migrations are additive, so the
running image keeps working — this is the first release since `07bc3e8` where that sentence is true
without qualification. The workflow restores the previous `RELEASE_SHA` on a failed deploy; a smoke
failure after a healthy deploy is not reverted, because the identity is then correct. If the worker
cannot be started, evidence scanning fails closed (`503` at the scanner) and the outbox remains durable;
record it and fix forward.

### 6.4 Migration result — 2026-12-11 08:23 UTC

`Production migrations` run [48744369351](https://github.com/Oludammy2030/Hivorr/actions/runs/48744369351)
completed successfully against `release_sha` `143cb3f7f4ec54b8ca63636c82d2fdcce4b5737a`:

```
apply-migrations: PLAN — 4 pending, 78 applied
  pending 20261207000100_finance_add_reconciliation_write_path.sql
  pending 20261208000100_admin_add_verification_decision_context.sql
  pending 20261208000200_platform_add_audit_log_truncate_guard.sql
  pending 20261208000300_finance_add_audit_trace.sql
apply-migrations: applied 20261207000100_finance_add_reconciliation_write_path.sql
apply-migrations: applied 20261208000100_admin_add_verification_decision_context.sql
apply-migrations: applied 20261208000200_platform_add_audit_log_truncate_guard.sql
apply-migrations: applied 20261208000300_finance_add_audit_trace.sql
apply-migrations: OK — 4 applied, 78 already present
apply-migrations: OK — 0 applied, 82 already present
migrations:verify: OK - 82 applied, 82 file(s)
```

The plan listed exactly the declared set — no more, no fewer — so the history table was intact before the
run and the guard did not have to refuse. The re-run and `migrations:verify` prove the run is idempotent
and that the applied history matches the 82 files the release carries.

**Additivity, checked before the rehearsal.** Reading all four files for `revoke`, `drop`, `alter column`
and `set not null` finds none against existing objects: they create new tables, functions and indexes, and
their `revoke` statements are on the **new** functions only. `07bc3e8` therefore does not need them and
is not broken by them, which is what §6.5 relies on.

### 6.5 Rollback rehearsal — performed 2026-12-11

`DEP-24` for `143cb3f` → `07bc3e8`. Both directions were timed against production, and both legs ended with
`/v1/health/ready` returning `ready` with `database: ok` and `/v1/health/live` reporting the digest actually
running:

| Leg | Image | Started | Ready and truthful | Elapsed |
|---|---|---|---|---|
| Down | `staging-07bc3e8…` | 08:34:53 UTC | 08:35:29 UTC | **36 s** |
| Up | `staging-143cb3f…` | 08:35:37 UTC | 08:36:13 UTC | **36 s** |

Production was on the older release for 44 seconds, measured from the down-leg becoming ready to the up-leg
starting. The stamp was set with `flyctl secrets set --stage` and the identity applied at the deploy rather
than restarting the machine under the current image, as in §5.2. Verified directly: after staging
`07bc3e8`, `/v1/health/live` still reported `143cb3f` until the down image started.

**The up-leg is the one that matters.** It restored the release and reported it truthfully, so the fallback
is not merely documented — it was executed and timed in this window. The down-leg is functionally safe for a
reason the previous pair did not have: no migration removes a privilege or a column the older image uses.

### 6.6 Outcome — deployed 2026-12-11 08:27 UTC

`Production deployment` run [48744837245](https://github.com/Oludammy2030/Hivorr/actions/runs/48744837245)
completed successfully. The steps that matter:

| Step | Result |
|---|---|
| `Require the production deploy target` | success — the job fails closed rather than skipping (§5.5) |
| `Require the app deploy credential` | success |
| `Capture the live release identity` | success — previous SHA `07bc3e8…` |
| `Stamp the release and deploy the promoted image` | success |
| `Restore the previous release identity if the deploy failed` | skipped — correct, there was nothing to undo |
| `Smoke the production API` | success — ready on `143cb3f…` |

**Verified independently of `releaseSha`,** which is the field that lied for ten minutes in §5.5:

| App | Repository | Tag | Digest |
|---|---|---|---|
| `hivorr-production-api` | `hivorr-staging-api` | `staging-143cb3f…` | `sha256:e41008f4…` |
| `hivorr-production-worker` | `hivorr-staging-api` | `staging-143cb3f…` | `sha256:e41008f4…` |

The workflow deploys the API only. The worker was redeployed to the same image afterwards with
`fly.production.worker.toml` and `--image`, and its own listener proves it can query the database as the
worker role:

```
GET /health/queue  200  {"status":"ok","environment":"production","pending":0,"leased":0,"deadLettered":0,"oldestPendingAt":null}
```

**The new-connection window recurred on the worker's first start, and this time it was bounded.** From the
machine's first start at 08:28:32 until the last failure at 08:32:12 — **3 m 40 s** — both pollers failed
every six seconds:

```
outbox poll failed          Connection terminated due to connection timeout
evidence scan poll failed   Connection terminated due to connection timeout
```

At 08:34 the same machine connected with `pg` in **123 ms**, and the API connected in **114 ms** from its
own machine. A raw TCP connect to the pooler had succeeded while the pollers were failing, so this is not
DNS, routing or a credential. This is the fourth observation of the same signature (§5.2 records three), and
it tracks a **freshly booted machine**, not this release: the connection path is unchanged, the API on the
same image was ready in 36 s, and both rehearsal deploys that restarted the API caused no worker failures
because its pool was already established.

The suspicion remains pooler connection budget at startup — Supavisor queues new clients, and `pg` gives up
after its 5 s `connectionTimeoutMillis` (`server/src/db/pool.ts`) while two pollers each fill a pool bounded
at 10 — but it is still unmeasured, so it is recorded as an observation with a hypothesis rather than a
cause. Nothing was lost: the outbox is durable and evidence-scan leases expire and requeue, which is why the
worker recovered without intervention and `pending` is `0`. Because this is now a repeat rather than a
one-off, sizing the pools against the provider's connection budget is the next engineering task, not another
release note.

**Update, 2026-12-11, after the entry closed: staging gained the test key, production did not.** The
"Open findings" row above describes the release moment, when no Paystack credential existed anywhere.
Later that morning `PAYSTACK_SECRET_KEY_TEST` was staged on `hivorr-staging-api` and
`hivorr-staging-worker`, and the scheduled worker completed a real test-mode reconciliation (run
`01a26459-9a3a-726e-91fe-f28340218129`, `matched`, zero totals). Production is still `paystack` / `test`
with no key, so its collections fail closed; `PAYSTACK_SECRET_KEY_LIVE` is set nowhere and the mode has
not been switched. The register is `SECRET_MANAGEMENT.md` §2, and what the test key does and does not
prove is recorded in `EP-02-055.md` §7 row 15.
