# Branch Protection and Push Policy

**Status:** Implemented 2026-11-06. Branch model approved by the project lead on 2026-11-06.
**Scope:** Local Git, GitHub repository configuration, CI, staging and production deployment gates.
**Not a claim of server-side enforcement:** GitHub Free does not provide branch protection or
repository rulesets for this private repository. See §5.

> **Aligned with revision 3 — 2026-11-08.** The release workflows now build once, record a manifest
> of artifact digests, and promote the staging artifact to production without rebuilding. Production
> requires a founder `/approve-release <sha>` comment on a `release-candidate` Issue. See
> `RELEASE_PIPELINE.md`. The four-portal, eight-deployment target still has no hosted environment, so
> the rollout step remains unconfigured rather than simulated.

> **Main-change founder gate — 2026-12-16; auto-merge — 2026-12-20.** Every pull request targeting
> `main` creates a `main-change` Issue. The founder must comment `/approve-main <40-hex-head-sha>` on
> that Issue for the pull request's current head before it may merge into `main`. A new head SHA
> voids an earlier approval, and only `staging` may be the source branch. After a verified approval,
> the recheck workflow re-runs the gate and, when the exact approved head is unchanged and the
> required checks (`main-change-approval` and `ci-complete`) succeed on it, merges the pull request
> automatically; it closes the Issue as completed only after the merge succeeds. A failed or pending
> required check leaves the PR unmerged and the Issue open; a new head reopens it. Production
> deployment remains a separate founder-approved `/approve-release` gate. See §3.1.

## 1. Branch model

| Branch | Role | Direct push | Update path |
|---|---|---|---|
| `main` | Production/release | **Blocked locally; detected in CI** | Pull request from `staging`; founder accepts the linked `main-change` Issue |
| `staging` | Integration/staging | **Blocked locally; detected in CI** | Pull request from a working branch |
| `feature/*`, `fix/*`, `chore/*`, `docs/*`, `test/*` | Development | Allowed | Commit and push freely |
| `dependabot/*` | Bot updates | Allowed | Pull request into `staging` or `main` |

The canonical flow is:

```text
feature/*  --PR-->  staging  --PR-->  main
```

`main` and `staging` are listed once in `scripts/protected-branches.json`. The local hook and the
documentation read the same source.

Anything that comes to `main` — a pull request, a promotion from `staging`, a commit pushed by any
route — must be accompanied by a `main-change` Issue the founder has accepted for that exact head
SHA. The next section defines the gate and its honest limits.

## 2. Local pre-push control

`core.hooksPath` points at the committed `.githooks` directory. Enable it once per clone or worktree:

```sh
pnpm hooks:install
# or
git config --local core.hooksPath .githooks
```

`.githooks/pre-push` calls `scripts/pre-push.mjs`, which:

1. parses the refs Git is about to push;
2. rejects any create, update, force-push or deletion of `main` or `staging`;
3. rejects a non-fast-forward update to a protected branch;
4. runs the existing secret scan on every other push;
5. fails closed if Node is missing or the push description cannot be parsed.

Permitted work:

```sh
git switch -c feature/my-change
git add .
git commit -m "feat: my change"
git push origin HEAD:refs/heads/feature/my-change
```

Blocked work:

```sh
git push origin main          # rejected
git push origin staging       # rejected
git push --force origin main  # rejected
git push origin :main         # rejected
```

There is deliberately **no environment-variable bypass** in the hook. A bypass variable would be
disabled by the same accident it is meant to prevent, and an AI agent could set it. Emergency changes
use the documented GitHub UI path in §7.

## 3. CI-side guard (detection, not prevention)

GitHub Free cannot block the push at the server. `.github/workflows/branch-guard.yml` runs on every
push to `main` and `staging` and verifies that the pushed commit is associated with a **merged pull
request whose base is that branch**. If no such PR exists, the job fails.

This does not undo the push. It does:

- make a bypass visible in the Actions log and commit status;
- block the staging build/deployment gate, which depends on the same verification;
- block the production deployment workflow, which depends on it.

`scripts/verify-pr-merge.mjs` checks the **pushed commit itself** against the GitHub API. It
deliberately does not walk parent commits: a direct commit placed on top of a merged PR would
otherwise inherit that PR's association and pass. Merge-commit, squash-merge and rebase-merge
histories are handled because GitHub associates the resulting commit with the PR.

The guard was tested with both a merged commit (`3b1def3`, passes) and a pushed commit with no PR
(`b2e97c5`, fails).

### 3.1 Main-change founder approval

The founder acceptance gate for `main` lives in `.github/workflows/main-change-gate.yml` and the
`scripts/*main-approval*` scripts.

1. **Issue creation.** On every `pull_request_target` event for a pull request whose base is `main`
   (`opened`, `synchronize`, `reopened`, `edited`, `ready_for_review`), `scripts/main-change-issue.mjs`
   ensures the `main-change` label exists and creates or updates one issue per pull request, linked
   by the hidden marker `<!-- main-change-pr:<number> -->`. The body records the PR number, URL,
   source and target branches and the current head SHA. When a new commit changes the head SHA, the
   body is updated and a comment records that any earlier approval is void. A closed issue whose
   approval is no longer valid for the current head is reopened; once the approval policy is
   satisfied for the current head, the issue is closed as completed.
2. **Policy check.** `scripts/verify-main-approval.mjs` runs as the `main-change-approval` PR check.
   It refuses unless the linked issue carries the `main-change` label, matches the PR number marker
   and references the current head SHA; the pull request targets `main` from `staging` in this
   repository (not a fork); and the latest founder comment command is exactly
   `/approve-main <40-hex-head-sha>` on its own first line for that current head. Another author is
   ignored. A new head SHA invalidates the earlier approval automatically. The linked issue is
   looked up across all states, so closing an approved issue does not weaken the merge or push
   checks.
3. **Approval recheck and automatic merge.** `issue_comment` (`created`) triggers
   `scripts/recheck-main-approval.mjs`. For a founder `/approve-main` command on a `main-change`
   issue, it re-evaluates the policy against the linked open PR and, only when satisfied, re-runs the
   latest `pull_request_target` gate run for that PR and waits for the rerun to complete successfully.
   It then waits for the required check runs (`main-change-approval` and CI's `ci-complete`
   aggregate) on the exact approved head SHA to complete with `conclusion: success`; unrelated
   workflow checks (for example staging deployment jobs) do not block a main promotion. It re-checks
   that the open PR still has the same `staging` head in this repository and `main` base, and merges it through
   the GitHub API with the approved head `sha` as a guard (`merge_method: "merge"`). The recheck closes
   the approval issue as completed only after the merge succeeds; a refused/failed gate run, failed
   or timed-out pending check, changed head or merge refusal exits non-zero, leaves the PR unmerged
   and leaves the issue open. Other comments are ignored without re-running anything. The lookup
   queries `pull_request_target` runs by event without a head-branch filter, pages through results,
   and selects the latest run linked to the PR. `pull_request_target` runs record the pull request's
   head branch (`staging`) in `head_branch`, not the base branch `main`. This path does not trigger
   production; the separate release gate in §4 still applies.
4. **Trusted execution.** The workflow runs from `main` (`pull_request_target` / `issue_comment`) and
   checks out the base branch only; it never checks out or executes pull request code. Pull request
   text reaches the scripts only through environment variables, and the issue title is stripped of
   HTML comment markers before rendering. The recheck job's write permissions (`contents: write`,
   `pull-requests: write`, `issues: write`, `actions: write`, `checks: read`) are scoped to that job
   only; the `main-approval` job retains read-only contents/pull-requests plus issue/action/check
   scope needed for the gate.
5. **After-merge detection.** On a push to `main`, `branch-guard.yml` runs
   `verify-main-approval.mjs --push`. It finds the merged pull request into `main` associated with
   the pushed commit and requires the same founder acceptance for that pull request's head. A main
   push without acceptance fails the guard. `deploy-production.yml` runs the same check for the
   release commit before any production promotion. Auto-merge uses the normal pull request merge
   endpoint, so the resulting merge commit is associated with the approved pull request and the
   guard still applies.
6. **Bootstrap.** `pull_request_target` runs the workflow definition from the base branch, so the
   gate cannot run for the very pull request that first introduces it. That promotion needs a
   manually created `main-change` Issue in the same format and a founder `/approve-main <head-sha>`
   comment before merge; afterwards the workflow creates issues automatically.

The check is advisory on GitHub Free until rulesets can require it: a user with write access can
still click merge with a red check. The after-merge guard and production refusal detect the bypass
and block the release, but they cannot undo the commit on `main`. Do not merge a `main` pull request
without the founder's approval comment.

### 3.1.1 Actions workflow policy requirement

The repository Actions workflow policy must allow both `pull_request_target` and `issue_comment` for
`.github/workflows/main-change-gate.yml`. On 2026-12-18 the policy in force allowed only `push`,
`pull_request` and `workflow_dispatch`; the `pull_request_target` gate run `50240098032` ended in
`startup_failure` before any job ran, so no `main-change` Issue was created. On 2026-12-19 the policy
was changed with least privilege: policy `19410` excluded `.github/workflows/main-change-gate.yml`
while keeping its existing allowed events for all other workflows, and policy `36110` scoped only to
that workflow allows only `pull_request_target` and `issue_comment`. Policy changes to Actions must
preserve this exception or the gate cannot create its approval issue or re-run its check.

### 3.1.2 Approval recheck lookup defect — 2026-12-19

Before the correction, `scripts/recheck-main-approval.mjs` queried workflow runs with `branch=main`.
A `pull_request_target` run reports the pull request head branch (`staging`) as `head_branch`, so
the lookup returned no run. Founder approval comments on issue #264 for PR #263 caused failed
recheck runs `50457515959` and `50457663712`. The approval itself was valid: issue #264 comment
`7862804408` at `2026-12-19T07:03:29Z` matched head `a132944c39779e485cb24c650b3f2a6ccb40c206` and
`scripts/verify-main-approval.mjs` reported OK. Gate run `50456884662` was then manually rerun and
passed; this was not a gate bypass.

The lookup is now in `scripts/lib/main-approval-gate-runs.mjs`: it queries `pull_request_target` runs
by event without a head-branch filter, paginates, and selects the latest run linked to the pull
request. Regression checks are part of `pnpm test:main-approval`. Because the workflow executes
scripts from `main`, the fix takes effect only after promotion to `main`; if an automatic recheck
cannot find the run, verify the approval with `scripts/verify-main-approval.mjs` and manually rerun
the latest gate run, recording the run.

## 4. Staging and production gates

### Staging

`.github/workflows/deploy-staging.yml` runs only on `staging` pushes.

1. `verify-pr` must pass — the push must come from a merged PR into `staging`.
2. `build-staging-artifact` builds all four bundles **once**, writes `release-manifest.json`, verifies
   the manifest against the build, and uploads both the bundle artifact and the manifest for 90 days.
3. The `staging` environment is recorded as an audit marker.
4. If `STAGING_DEPLOY_TARGET` is configured, the backend target is verified and a
   `release-candidate` Issue is created. No staging host exists yet, so the current output states
   that the target is an EP-01 entry condition.

The gate is the approved-PR workflow plus the manifest. It does not invent a host or credentials.

### Production

`.github/workflows/deploy-production.yml` is **manual only** (`workflow_dispatch`). It **does not
build**. It requires all of the following:

1. the actor equals the repository variable `FOUNDER_GITHUB_LOGIN`;
2. the confirmation phrase is exactly `DEPLOY_PRODUCTION`;
3. `release_sha` is a 40-character lowercase hex commit;
4. the founder has commented `/approve-release <release_sha>` on the matching `release-candidate`
   Issue;
5. `release_sha` is an ancestor of `main`;
6. a successful `deploy-staging.yml` run exists for `release_sha`;
7. the downloaded staging artifact and the release commit's backend source and migrations match the
   staging manifest digests.

The `production` environment is recorded. No production host exists yet, so the workflow verifies
and records the promotion rather than deploying it.

## 5. GitHub Free capability findings

Tested against the live repository on 2026-11-06:

| Capability | Result |
|---|---|
| Repository visibility | Private |
| Account plan | User / Free |
| Branch protection API | `403 — Upgrade to GitHub Pro or make this repository public to enable this feature.` |
| Repository ruleset API | `403` with the same upgrade message |
| Environment required reviewers | `422 — Please ensure the billing plan supports the required reviewers protection rule.` |
| Environment creation without reviewers | Allowed |
| Dependabot alerts / dependency graph | Available |

Sources: GitHub REST responses recorded in the EP-00 evidence and this document. No billing change was
made, and the repository was not made public.

## 6. Limitations under GitHub Free

These are stated so no reader mistakes the local hook for a server-side control:

1. A user with repository **write/admin** permission can push directly through the GitHub API, a
   different clone, or by disabling the local hook. GitHub Free will accept it.
2. A user can force-push or delete `main`/`staging` through the API. The local hook only sees local
   git pushes.
3. The CI guard detects a bypass after the fact; it cannot prevent it or undelete a branch.
4. Environment reviewer protection is unavailable, so the production workflow's founder check is
   **procedural**: it depends on `FOUNDER_GITHUB_LOGIN` and the founder keeping the account secure.
   An admin can change the variable.
5. Branch protection, required status checks and no-force-push rules become genuinely enforceable only
   with GitHub Pro, a GitHub Team/Enterprise plan, or a host that provides them for private
   repositories.
6. A commit SHA, a local secret or a hook cannot prove authorisation. Authorisation is the PR review
   and the founder decision.
7. GitHub Free cannot require the `main-change-approval` check before merge. A privileged actor can
   merge a `main` pull request before the founder accepts its `main-change` Issue; the after-merge
   branch guard and the production gate fail that change, but the merge itself is not prevented.
   The automatic merge path checks the gate and the required checks (`main-change-approval` and
   `ci-complete`) on the approved head through the GitHub API before it merges; that does not create
   server-side required checks or prevent a privileged manual merge. This is why the founder
   instructs agents not to merge to `main` without approval, and why the local hook, CI checks and
   documented procedure are all required together.

The controls in this repository are therefore **defence in depth against accidental pushes**, not a
guarantee against a determined privileged actor.

## 7. Authorised maintainer management

- Normal change: working branch → pull request → review → `staging` → `main` pull request with a
  founder-accepted `main-change` Issue for the current head SHA → merge.
- Staging: merge the working PR into `staging`; the staging gate runs automatically.
- Main: open the `staging → main` pull request. The gate creates the `main-change` Issue; the founder
  comments `/approve-main <40-hex-head-sha>` on that Issue for the current PR head. A new commit on
  the PR voids the earlier approval and reopens the Issue. After a verified approval the recheck
  workflow waits for the gate and the required checks (`main-change-approval` and `ci-complete`) on
  the exact head to succeed and merges the PR automatically; if a required check fails or stays
  pending, the gate fails, the head changes, or the merge is refused, the PR stays unmerged and the
  approval Issue stays open. A verified approval closes the Issue as completed after the merge
  succeeds.
- Production: merge `staging` into `main` by PR; approve the `release-candidate` Issue with
  `/approve-release <sha>` from the founder account; run the production workflow with that SHA and the
  confirmation phrase. The workflow promotes the staging artifact without rebuilding.
- Emergency only: a maintainer may use the GitHub UI merge path. Record the reason, the affected
  commit, the approver and the follow-up in the phase record. Do not disable the local hook as a
  shortcut, and do not force-push.
- If branch protection is later purchased or the host changes, apply the settings in
  `EP-00-007` and keep this local hook as an additional guard, not a replacement.

## 8. Tests and evidence

| Test | Expected | Evidence |
|---|---|---|
| Install hook | `core.hooksPath=.githooks` | `pnpm hooks:install` output |
| Push a permitted feature branch | Succeeds | Temporary bare-remote transcript |
| Push `main` directly | Rejected | Hook transcript |
| Push `staging` directly | Rejected | Hook transcript |
| Force-push `main` | Rejected | Hook transcript |
| Delete `main` | Rejected | Hook transcript |
| Secret-shaped content on a feature branch | Rejected by the secret scan | Existing EP-00 transcript |
| CI direct-push detection | Fails `verify-pr` | Guard test on unmerged `b2e97c5`; local transcript |
| PR-merged staging push | Passes `verify-pr` and builds artifact | Protected branch guard run 42264089981; Staging deployment gate run 42264089978 |
| PR-merged staging push (negative control) | Merged commit `3b1def3` passes the guard | `verify-pr-merge.mjs` output |
| Production without founder/confirmation | Refused | Manual workflow test |
| Main-change approval policy | Accepts exact founder `/approve-main <head-sha>` and refuses another author, stale head SHA, wrong branch, fork, wrong label, wrong PR marker or missing issue | `pnpm test:main-approval` output |
| Main-change auto-merge decision | Allows merge only for a verified approval, successful gate run, open/non-draft/non-merged PR with exact approved head in this repository from `staging` to `main`, and successful required checks (`main-change-approval` and `ci-complete`); refuses failed, pending (reported pending), empty, missing-check, wrong-head, wrong-branch, fork, unmergeable or already-merged cases; unrelated staging deployment checks do not block | `pnpm test:main-approval` output |
| Main-change approval recheck lookup | Queries `pull_request_target` runs by event without a head-branch filter; selects the latest run linked to the PR and ignores comment-triggered or other-PR runs | `pnpm test:main-approval` output |
| Main-change issue rendering | Carries the PR marker, head SHA and command; neutralises comment markers from the title; explains auto-merge after verified approval and the separate production release gate | `pnpm test:main-approval` output |
| Main-change issue lifecycle | Approved open issue closes as completed; approved closed issue stays closed; closed issue without valid approval reopens; open issue without approval stays open | `pnpm test:main-approval` output |

## 9. Applied evidence — 2026-11-06

| Evidence | Result |
|---|---|
| `staging` created at `c7dd301`, the same SHA as `main` | No history rewritten; branch created through the GitHub API |
| PR #14 — `feature/push-protection` → `staging` | Merged as `3b1def3`; CI green 42263718088; guard 42264089981; staging gate 42264089978 |
| PR #15 — `fix/branch-guard-parent-walk` → `staging` | Merged as `708dad2`; CI green 42266139189; guard 42266769874; staging gate 42266769990 |
| PR #16 — `staging` → `main` | Merged as `d3b60d7`; CI green 42268369387; main guard 42268369409 |
| Permitted feature push | Succeeded (`test/evidence-permitted`, SHA `8fd53aa`), then branch deleted |
| Direct `main` push attempt | Rejected locally with `BLOCKED - direct update to a protected branch`; transcript retained |
| Guard on merged staging commit | Passed (`708dad2`) |
| Guard on unmerged commit | Blocked (`8fd53aa`) |
| Unit tests | 18 passed |
| Integration harness | 6/6 checks passed |

Sanitized transcripts are in
`documents/Engineering-Execution/evidence/branch-protection/`. They include the hook install, the
rejection, the permitted feature push, the merged/unmerged guard checks and the branch list.

The merged PRs confirm that the approved flow was used for this implementation itself: feature →
staging → main, with no direct push to either protected branch.

### 9.1 Applied evidence — 2026-12-19 main-change gate and promotion

| Evidence | Result |
|---|---|
| Gate startup failure before policy remediation | `pull_request_target` run `50240098032` for PR #263 at `a132944` ended in `startup_failure`, so no approval Issue was created |
| Actions policy remediation | Policy `19410` excluded `main-change-gate.yml`; policy `36110` scoped to that workflow allows only `pull_request_target` and `issue_comment`; read-back confirmed both |
| Gate issue lookup race | Run `50456734286` created issue #264 and then failed verification because the issue-list lookup ran before the new issue was visible; body-edit run `50457931156` passed `main-change-approval` |
| Gate issue lookup race recurrence | Run `50462204580` created issue #272 for PR #271 and failed the same-run lookup (`no main-change issue was found`), recorded on PR #271 comment `7863461028`; rerun passed after founder approval verification. Residual: a new issue is not always visible to the same run's issue-list lookup |
| Founder approval verification | Issue #264 comment `7862804408` by `Oludammy2030` at `2026-12-19T07:03:29Z` approved head `a132944c39779e485cb24c650b3f2a6ccb40c206`; `verify-main-approval.mjs` printed OK |
| Automatic recheck defect | Recheck runs `50457515959` and `50457663712` failed on the `branch=main` lookup; fixed in `scripts/lib/main-approval-gate-runs.mjs` with checks in `pnpm test:main-approval` (39 pass) |
| Gate check after verified approval | Gate run `50456884662` manually rerun after approval verification: `main-change-approval` passed; fresh run `50457931156` passed |
| PR #263 promotion | `staging` → `main` merged at `2026-12-19T07:07:38Z` with `--match-head-commit a132944c39779e485cb24c650b3f2a6ccb40c206`; merge commit `730f1ab73938fe5a2cd8797e3bd6a9008495a543` |
| Post-merge detection and CI | Protected branch guard run `50458045608` passed both checks; main CI run `50458045613` at `730f1ab` passed all jobs including secret and dependency scan, database migrations, tests, visual regression and build |
| Approval issue lifecycle | Open approved issues #258, #264 and #268 closed as completed on 2026-12-19 after verified approval and merge; gate and recheck now close an approved issue and reopen it when approval is required |
| PR #271 promotion | Lifecycle fix approved on issue #272 (comment `7863510384` at `2026-12-19T07:59:06Z` for head `53ce067e095fb8cae948dd65c7cb3043c787a9ca`); recheck run `50462645243` and gate run `50462204580` passed; merged at `2026-12-19T08:00:43Z` with `--match-head-commit 53ce067e095fb8cae948dd65c7cb3043c787a9ca` as `9e8f1704b0ddc320156dcccec858581bccb8613f` |
| Approval issue #272 closure | Closed as completed with comment `7863534909`; its approval predated the fix reaching `main`, so live auto-close applies to approval issues created after the merge |
| Post-merge detection and main CI | Protected branch guard run `50462800925` at `9e8f170` passed both checks; main CI run `50462800875` passed all jobs including database migrations, secret and dependency scan, tests, visual regression and build |
| Production | Untouched; production remains at `143cb3f` (`/v1/health/ready` `ready`, configuration `ok`, database `ok`) and no production deployment was run |

### 9.2 Applied evidence — 2026-12-20 main-change auto-merge

| Evidence | Result |
|---|---|
| Auto-merge implementation (PR #297) | `feat/main-auto-merge` implementation `ec2af3b` merged to `staging` as `b6dc1de`; local `pnpm test:main-approval` (69 checks after refinement), `pnpm test:release`, `pnpm test:gates` 27/27, `pnpm test` 115 files/954 tests, typecheck, lint, boundaries, format, docs and secret checks passed |
| Staging deploy observation | At `b6dc1de` the staging Fly deployment run `50618357387` failed only on creating the worker standby machine (Fly token verification timeout); staging CI/gate/guard passed and `/api/v1/health/ready` reported `ready` at `b6dc1de`. This showed that unrelated staging deployment check runs must not block a main promotion when `main-change-approval` and `ci-complete` are green |
| Required-check refinement (PR #299) | Implementation `9155802` merged to `staging` as `eba4041`; staging runs `50619690965` (Fly deployment), `50619690970` (guard), `50619690964` (staging deployment gate) and `50619691010` (CI) all passed; `/api/v1/health/ready` reported `ready` at `eba40411c5ebb1034eaf1c341a86c78f49f03db8` with configuration `ok` and database `ok` at `2026-12-20T11:37:13.352Z` |
| Live automatic merge | Not yet claimed for the promotion PR that introduces the workflow; because `issue_comment` runs the workflow from `main`, this bootstrap promotion still follows the existing approval/manual merge path. The auto-merge path becomes active for subsequent main-change PRs after that promotion |
| Production | Untouched; no production deployment was run and `/approve-release` remains a separate founder gate |

## 10. Rollback

- Remove the hook wiring: `git config --local --unset core.hooksPath`.
- Revert `.githooks/pre-push`, `scripts/pre-push.mjs`, `scripts/lib/push-policy.mjs`,
  `scripts/protected-branches.json`, `scripts/install-git-hooks.mjs` and the branch-guard/deployment
  workflows.
- Remove the main-change gate: `.github/workflows/main-change-gate.yml`,
  `scripts/lib/main-approval.mjs`, `scripts/lib/main-approval-gate-runs.mjs`,
  `scripts/main-change-issue.mjs`, `scripts/verify-main-approval.mjs`,
  `scripts/recheck-main-approval.mjs`, `scripts/test-main-approval.mjs`, the `--push` check in
  `branch-guard.yml`, and the `verify-main-change-approval` job in `deploy-production.yml`. Removing
  this gate is itself a change to `main` and requires the founder's acceptance on a `main-change`
  Issue.
- Deleting `staging` is a structure change and requires approval. It is not part of a routine rollback.

No history is rewritten by any control in this document.
