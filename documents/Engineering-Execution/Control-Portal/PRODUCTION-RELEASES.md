# Control Portal — Production Release Record

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/Control-Portal/PRODUCTION-RELEASES.md` |
| **Date** | 15 November 2026 |
| **Purpose** | The `DEP-23` record for every production release, and where a `DEP-14` single-reviewer exception is signed |
| **Status** | **Draft entry for `07bc3e8`, awaiting the founder's signature and the rollback rehearsal.** No production release has happened |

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

## 5. Release `07bc3e8` — draft, not yet authorised

This entry is prepared for the founder's signature. It does **not** authorise the release until the
exception in §5.1 is signed, the rollback rehearsal in §5.2 is recorded, and the migrations are
applied in the user-present window. Until then production stays on `b15780c1`.

### Release 07bc3e8 — pending founder approval

| Field | Value |
|---|---|
| Artifact digest | `sha256:9e45c1b6866e3c5a059243b245500e112fb0fb7d1674b07c53261bc246b0f72c` (verified locally against `release-manifest.json`; the workflow re-checks it at promotion) |
| Staging verification | CI run [47663074489](https://github.com/Oludammy2030/Hivorr/actions/runs/47663074489) (`Staging deployment gate`, success); Fly staging release `v183`; exit gate 13/13 checks, 6/6 lanes on `07bc3e8`; `smoke:staging` green with `--expect-sha 07bc3e8` |
| Reviewer | **Not appointed.** `DEP-14` is not met; the exception in §5.1 applies |
| Approved at | *Pending — founder, UTC* |
| Migrations applied | **Not yet.** `20261202000100` and `20261205000100` are on staging only; production still has the previous set. Applied in the user-present migrator window with `migrations:verify` |
| Rehearsed rollback | **Not yet performed.** See §5.2 |
| Open findings at release | `minimatch` low advisory 115 (quarantine ends 7 December 2026); control-review, deposit match/mismatch and VFD legs recorded as blockers in `EP-02-070`; production ClamAV still sized `2048 MB / 1 cpu` until scaled |
| Outcome | *Pending — deployed, rolled back, or aborted, with the reason* |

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
  - rollback rehearsed and recorded before this entry is signed.
- **Residual risk:** a defect that only a second reader would catch can reach production, and the
  deployer is the sole judge of readiness. This risk is accepted, not mitigated.
- **Accepted by:** ______________________, founder — ______________ UTC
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
