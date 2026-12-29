# G4 Remediation — Decision Briefs and Scoped Work Plan

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-REMEDIATION-EXECUTION-BRIEF.md` |
| **Status** | **Planning / decision brief — no implementation authorised by this document alone** |
| **Date** | 2026-12-26 |
| **Companion register** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Scope** | Scoped options, evidence requirements, review needs and decision ownership for the open G4 register items; no production/G4 approval, no EP-05 opening, no application/schema/infrastructure change by this brief |

> **Authority boundary.** This brief supports the founder/architect decisions needed to authorise
> remediation tasks. It does not choose legal positions, engage external reviewers, grant
> production access, accept residual risk or authorise changes to staging/production credentials
> or database roles. Any implementation requires its own approved task document and the applicable
> protocol v1.1 specialist reviews.

---

## 1. Decision summary

| Item | Recommended direction | Decision needed | Why it matters |
|---|---|---|---|
| **`G4-001` runtime-role RLS** | **Option A — remediate to a constrained runtime DB role without `BYPASSRLS`** (Option B compensating control only if A is infeasible with recorded scope/owner/expiry and re-review) | Founder/Architect approve role target, transition/rollback plan and staging verification window | Platform-wide runtime RLS enforcement; inherited EP-03/EP-02/EP-04 condition |
| **`G4-004`–`G4-006` definer binding** | Fix in database functions with caller-context/participant/worker-eligibility checks and direct SQL deny probes | Approve scoped migration task(s) and review requirements | Prevents arbitrary authenticated-call data exposure/helper misuse |
| **`G4-007` module-schema definer convention** | **Formal deviation recorded 2026-12-29** (founder selection `Record formal deviation (Recommended)`): existing module-schema `SECURITY DEFINER` helpers accepted under mandatory conditions (pinned search_path, PUBLIC revoked + least-privilege grants, caller-context binding, Data API disabled, forced RLS/definer policies, new-helper checklist, re-review at production/G4); not migrated to `private` | Deviation record `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-007-MODULE-SCHEMA-DEFINER-DEVIATION.md`; conditions remain in force | `G4-007` CLOSED — VERIFIED; no silent expansion |
| **`G4-002` audit coverage** | Extend audit catalogue declarations and bidirectional coverage/shape enforcement for `market.*`/`errands.*`/`logistics.*` | Approve scoped catalogue/test task | Ensures future omitted events fail coverage tests |
| **`G4-003` partial-refund earnings** | Define/implement representation and tests (preferred); residual acceptance only by explicit founder decision | Product/Architect decision on reporting semantics and task scope | Reporting correctness (no money loss reported) |
| **`G4-008` low residuals** | Resolve or record explicit G4 residual acceptance item-by-item | Founder accepts remaining low items only if not fixed | Honest residual register |
| **`G4-009`/`G4-010` inherited carry-overs** | Verify current status; fix or record explicit founder acceptance | Founder/Architect disposition | Avoid assuming EP-04 closure fixed EP-03/EP-02 items |
| **`G4-011` R1/R2 counsel** | Founder instructs counsel; agent prepares factual question/evidence pack only | Founder/counsel legal positions | Cannot be decided by AI/agent |
| **`G4-012` independent assurance** | Founder decides whether to commission external review/VAPT or record explicit limitation/risk acceptance | Founder procurement/decision | `D-072-01` non-independence; no VAPT exists |
| **`G4-013` visual refresh** | Re-run visual identity/visual check on the G4 candidate digest and record evidence | Architect/QA schedule; no visual baseline edit without approved diff | Current visual evidence tied to `1ef2cf9…` |
| **`G4-014`/`G4-015` production/G4 evidence** | Refresh current production state and produce missing AR-4/release-gate evidence (restore drill, vulnerability triage, release manifest, reviewer exception, rollback rehearsal, production config/monitoring, retention, branch controls) | Founder/Architect/DevOps evidence owners; G4 release decision remains founder-only | G4 production release gate is separate from EP-04 closure |

## 2. `G4-001` runtime RLS role — decision brief

### Problem
The inherited staging API runtime database connection has `rolbypassrls = true`; table RLS,
policies, grants and `hivorr_api` probes exist, and service participant filters are a second line,
but runtime RLS is not enforced. This affects platform-wide data-boundary claims, not only EP-04.

**Status (2026-12-26/27):** Founder approved **Option A** direction (`approved`) and execution
go-ahead (`execute G4-00`); scoped task document and runbook at
`G4-001-RUNTIME-RLS-REMEDIATION-TASK.md` and `G4-001-RUNTIME-RLS-REMEDIATION-RUNBOOK.md`. Option A
was executed on staging: constrained `hivorr_api_login`/`hivorr_worker_login` runtime roles
(`LOGIN INHERIT ... NOBYPASSRLS`), worker credential separation, credential recovery/rotation
rehearsal, reproducible password-free provisioning migration, direct RLS probes and final combined
staging E2E (233 PASS / 0 FAIL + seed 8 PASS / 0 FAIL on `28f583b…`) are recorded in
`G4-001-RUNTIME-RLS-REMEDIATION-EXECUTION.md`. Review-condition remediation (API runtime-role
preflight guard, probe TLS certificate verification, full-membership drift assertion, corrected
docs) deployed on staging release `e59b204…`; round-2 hardening (PR #399 strict shared role guard
refusing query/fragment overrides + `verify-backend-target` preflight, merged `451da11…`; PR #401
probe client-TLS observation and reverse-membership assertions, merged `9319a88…`) was deployed to
staging HEAD `8a26e10…`, where final hardened probes passed API **26/0** and worker **18/0** with
observed client TLS verification (`TLSv1.3`; backend `pg_stat_ssl=false` under Session Pooler
disclosed). Staging HEAD also includes the unrelated EP-UPD-004 merge (`a384af0`, migration
`20261227000100`); G4-001's own diff remains workflow/scripts/tests. Focused specialist re-reviews
are complete against the final revision: `code-reviewer` and `database-reviewer` **PASS**;
`devops-platform-engineer`, `architecture-reviewer`, `security-auditor` and `test-reviewer`
**PASS WITH CONDITIONS**; no BLOCKING/CRITICAL/HIGH finding. **Founder written instruction
`approve` 2026-12-27** closed `G4-001` (`CLOSED — VERIFIED`), updated `C19` to **Met** (current
EP-04 tally **23 Met / 1 Partial (`C18`) / 0 N/A / 0 Unmet**; `EP-04-G5-CLOSURE.md` §9), accepted
E2E runtime-equivalence on `28f583b…` for G4-001's tooling-only diff, and recorded the following
follow-ups as tracked before production/G4: staging `DATABASE_SSL_CA` (`F-08`), production workflow
role-guard gap, runtime pool URL-override hardening, privileged fixture seeding and E2E/visual
refresh for later digests. These follow-ups are not waived for production/G4. No production/G4
approval and no EP-05 opening; `C18` and other G4 items remain open.

### Options

**Option A (recommended): constrained runtime role without `BYPASSRLS`.**
- Establish/verify a non-owner runtime role for API (and worker as applicable) with explicit
  grants and `NOBYPASSRLS`; keep migration/DDL on the separate migrator role.
- Update the runtime connection secret through the pipeline/secret process (never in repository),
  deploy/restart API/worker, and verify role attributes and grants in staging.
- Re-run RLS allow/deny probes, staging non-party checks, health/readiness and the full staging
  E2E (with synthetic accounts) on the exact deployed digest; verify worker/outbox/scan behavior.
- Roll back by restoring the prior role/secret path only under a recorded rollback plan; do not
  bypass RLS silently as a rollback.

**Option B: documented compensating control.**
- Only if A is technically blocked or causes an approved operational constraint. Must record the
  exact role/scope, compensating service filters, monitoring/tests, owner, expiry/review date,
  residual risk accepted by founder, and re-review condition. Must not claim RLS is enforced.
- Even if B is selected, continue to treat `C19` as Partial and keep the register item open until
  the acceptance is recorded.

### Acceptance evidence for task
- Evidence of role attributes (`rolsuper=false`, `rolbypassrls=false`, non-owner) and grants for
  runtime roles; no secrets printed.
- PostgreSQL probes for table/policy/grant behavior and API/worker DB behavior; existing
  `tests/rls-policy.test.ts` and `scripts/test-db-migrations.mjs` updated/extended if needed.
- Staging deployment health + E2E evidence on exact SHA; non-party API checks; worker/outbox scan.
- Specialist review: `security-auditor`, `database-reviewer`, `code-reviewer`, `architecture-reviewer`,
  `test-reviewer` as applicable; no unresolved BLOCKING/CRITICAL/HIGH before closing.

### Dependencies/risks
- Requires staging/production credential ownership and coordinated deployment; agent must not
  expose secrets or change production directly.
- Supabase/managed Postgres role administration may differ from local Postgres; validate actual
  role membership and extension/function execution privileges before rollout.
- Rollback and zero-downtime considerations require architect/devops sign-off.

### Open decision requested
Approve **Option A**, designate role/secret owner and staging window, and authorise a scoped task
under the governing protocol. If Option A is rejected, record why and choose Option B with scope,
owner and review date.

## 3. Definer-binding group (`G4-004`–`G4-007`)

**Status (2026-12-29):** scoped under `go on` (2026-12-28) and executed under founder written instruction `continue` (2026-12-29); final implementation revision `bad54240921d8a79ddcb8c916ec36be7ccc9a2a6` (PR #425; merge of staging, migrations `20261229000500`–`000800`; logic `9710ac0`/`375a152`). Four forward-only migrations bind dispatch context (`G4-004`), logistics helpers/cancel/expiry (`G4-005`) and rating reveal with participant-scoped limit-100 refresh + revealed-rating RLS (`G4-006`); schema baseline refresh, constrained-login deny/allow probes, local `test:db`/`test:integration:ep04` (83/83), 517 targeted unit tests and CI `52464094570` all passed. Independent specialist reviews complete: `database-reviewer` PASS; `security-auditor`/`test-reviewer`/`code-reviewer`/`architecture-reviewer` PASS WITH CONDITIONS (no BLOCKING/CRITICAL/HIGH; F-01 global refresh resolved; MEDIUM-01 order-party revealed-rating RLS breadth pending founder disposition; LOW/informational notes recorded). **Founder written instruction `let do it now` (2026-12-29) closed `G4-004`, `G4-005` and `G4-006` (`CLOSED — VERIFIED`) and accepted MEDIUM-01** (order-party visibility of revealed order ratings/responses as the documented boundary); `G4-007` OPEN/pending founder ruling and untouched; no production/G4 approval; EP-05 not opened.

### In scope from EP-04-062 review
- `G4-004` `market.order_dispatch_context`, `errands.errand_dispatch_context`: bind caller to the
  participant/assigned-provider/dispatch relationship or return a worker-safe projection; add
  direct SQL deny probes for arbitrary authenticated accounts/foreign request UUIDs.
- `G4-005` logistics helpers (`public_dispatch_provider_profiles`,
  `public_active_assignment_provider_ids`, `public_context_active_assignment`, API-role expiry/
  cancel functions): enforce worker/participant eligibility and deny non-provider/non-worker
  callers; add probes.
- `G4-006` rating reveal functions: bind to participant/counterparty context or use a dedicated
  worker function returning only transitioned identifiers; add outsider/null-context probes and
  verify no raw-row leakage.
- `G4-007` module-schema `SECURITY DEFINER` convention conflict (Database Rules §7.4/§11.5;
  existing mitigations pinned `search_path`, revoked PUBLIC, API-only grants, definer-only
  policies and Data API disabled): decide between migration to `private`/conformant helpers or a
  formal recorded deviation. **Ruling 2026-12-29:** founder selected `Record formal deviation (Recommended)` — formal deviation recorded with mandatory conditions in `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-007-MODULE-SCHEMA-DEFINER-DEVIATION.md`; `G4-007` closed; no migration to `private` authorised; conditions remain in force and re-review occurs at production/G4 decision.

### Task/migration constraints
- Prefer additive, forward-only migrations with precise function signatures/grants and rollback
  analysis; do not grant broad table access or alter unrelated policies.
- Preserve function callers' API behavior/error semantics unless an approved contract change is
  recorded; update service/API tests where callers must pass context.
- Include direct SQL probes (allow/deny, null/foreign/mismatched actor, non-provider, non-worker,
  non-participant), integration tests and existing test-db suite updates.
- Review path: required protocol v1.1 specialists plus database and security depth; HITL/founder
  acceptance for any deliberate behavior change.

## 4. Audit coverage (`G4-002` / `M-01`)

- **Status (2026-12-27):** scoped under founder instruction `Scope G4-002 first` and executed under
  founder instruction `execute G4-002` on implementation revision `4c17bb4…` (PR #411). All 56
  genuine EP-04 `market.*`/`errands.*`/`logistics.*` audit actions are declared; additive capability
  `alternatives`/`continuation` rules and strict `assertDeclared` enforcement are in place; EP-04
  bidirectional coverage, non-action exclusions and EP-04 shape/continuation regression tests were
  added; seeded fail-before/pass-after evidence and CI run `52370522787` (all jobs passed) are
  recorded in `G4-002-AUDIT-COVERAGE-EXECUTION.md`. Final revision `aa9fb42…` (tests/comments
  delta) CI run `52376629466` all jobs passed; independent reviews: `code-reviewer` PASS,
  `security-auditor` PASS, `test-reviewer` PASS WITH CONDITIONS (M1 literal-presence emit-site
  scan; M2 19-action continuation optional-capability surface), `architecture-reviewer` PASS WITH
  CONDITIONS (same M1/M2 disposition); no BLOCKING/CRITICAL/HIGH. **Founder written instruction `approved` (2026-12-28) closed `G4-002` and updated `C18` to
  Met** (EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**, EP-04 remains Closed through G5),
  accepting M1/M2 as documented residual limitations tracked for later hardening; no schema/migration/deployment/secret change; no production/G4 approval; EP-05 not
  opened.
- Extend EP-02 audit action declarations/catalogue for EP-04 `market.*`, `errands.*`, `logistics.*`
  actions and make `appendAudit` shape enforcement fail for undeclared actions. Scoping observation:
  `audit-actions.ts` already declares EP-04 `commerce.dispute_*`/`commerce.rating_*` actions but no
  `market.*`/`errands.*`/`logistics.*` declarations; `tests/audit-coverage.test.ts` prefixes omit
  EP-04 namespaces, and prefix expansion needs justified non-action handling for capability
  keys/activity ids/lookup values.
- Add bidirectional coverage test: every declared audited EP-04 action has a reachable mutation
  check and every inspected mutation has a declared audited action; keep key flows asserting rows.
- If full catalogue expansion is split from shape enforcement, record partial state honestly and
  keep `C18` Partial until the whole condition is verified.
- Acceptance evidence: updated catalogue/tests/probes, test failures for seeded omission/missing
  declaration, no weakening of existing audit tests; specialist review (`code-reviewer`,
  `security-auditor`, `test-reviewer`, `architecture-reviewer`) and explicit founder completion
  approval before `C18`/register update; no production/G4 approval; EP-05 not opened.

## 5. Other EP-04 residuals (`G4-003`, `G4-008`)

**Status (2026-12-29):** decision/scoping brief prepared at `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-003-G4-008-DECISIONS-TASK.md` — **no implementation authorised; founder decisions pending** for `G4-003` (Option A reporting representation vs Option B residual acceptance) and `G4-008` (fix vs residual acceptance per item). `G4-003`/`G4-008` remain OPEN/carried; no code/test/migration change.

**Status update (2026-12-29):** founder written instruction `fix all G4-008 except accept L-08` was recorded for `G4-008`: `L-01`, `L-02`, `L-04`, `L-05`, `L-06`, `L-07` are fixed and `L-08` is accepted as residual/monitor; implementation/verification is recorded at `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-008-LOW-RESIDUALS-EXECUTION.md`; specialist reviews are complete and CI run `52482252992` on `dfbeb87` passed all jobs; founder written instruction `Approve G4-008 closure` (2026-12-29) recorded closure of `G4-008` (`CLOSED - VERIFIED`, L-08 accepted residual/monitor; PR #441 merged as `584efb3...`; staging deploy run `52484324576` succeeded). Founder decision `G4-003 Option A` (2026-12-29) is implemented on branch `fix/g4-003-partial-refund-earnings` (PR #451; commits `cf5484d`/`187fb32`/`d5c02a4`/`8c502db`): realized net-of-refund earnings/analytics representation, nullable bps only for dual-control partial outcomes, fail-closed NULL-safe ledger/refund validation, OpenAPI/client regeneration, tests and refreshed slice baseline/evidence aggregate; specialist reviews complete (`code-reviewer` APPROVE; financial/architecture/test APPROVE WITH MINOR after remediation); execution record `G4-003-PARTIAL-REFUND-EARNINGS-EXECUTION.md`; `G4-003` merged to staging as `7f78288...` with merged CI `52515596896` and Staging Fly deployment `52515596925` green (health `releaseSha=7f78288...`, 0 pending migrations); founder written instruction `Approve G4-003 closure` recorded 2026-12-29 closed `G4-003` as `CLOSED — VERIFIED`; `G4-010` verification recorded and founder instruction `Approve G4-010 closure` closed it `CLOSED — VERIFIED`; `G4-009` Wave A executed and accepted/closed as `CLOSED — VERIFIED` under founder instructions `execute G4-009 Wave A`/`Accept/close G4-009 Wave A`, with `G4-009` remaining OPEN for Wave B/C/policy decisions (`Execute G4-009 Wave B` recorded 2026-12-29).

- **`G4-003` / `M-02`:** Option A selected 2026-12-29 - dual-control `PARTIAL_REFUND` payouts now
  appear in earnings/analytics on the explicit realized net-of-refund basis with fail-closed
  validation and tests; founder instruction `Approve G4-003 closure` recorded 2026-12-29 closed
  `G4-003` as `CLOSED — VERIFIED`; see `G4-003-PARTIAL-REFUND-EARNINGS-EXECUTION.md`.
- **`G4-008` low residuals:** individually decide fix vs explicit founder residual acceptance;
  record in register; examples include rider page-summary label, `getRiderRatingStats` caller
  parameter trust, test-gates proof wording, POD code column-grant hardening, finance/admin
  coupling, worker placeholder DI and auto-release denial audit noise. No item is resolved by
  editing this brief.

## 6. Non-code / founder-owned tracks

### `G4-011` R1/R2 counsel pack (agent may prepare factual pack; counsel decides)
Questions for founder/counsel:
1. Native retention/deletion periods under `G0-08`; interim retain-and-hold scope; legal hold
   implementation requirements.
2. KYC/AML applicability under `G0-09`; whether current tiered controls satisfy any applicable
   obligations; reporting/recordkeeping requirements.
3. Consumer-protection terms and required disclosures for market/errands/logistics; cancellation,
   dispute and refund terms.
4. Mapbox cross-border data transfer/lawful basis and processor terms; whether current data
   minimisation/region choices suffice.
5. SMS vendor approval, consent/opt-out and DPA requirements; whether SMS remains disabled until
   approved.
No legal conclusion should be recorded until founder/counsel provides it.

### `G4-012` independent review/VAPT decision
- Record founder decision: commission independent security review/VAPT (scope, vendor, timing,
  environment/credentials handling) or explicitly accept the current non-independent review
  limitation for production/G4 with residual risk recorded.
- Do not represent `D-072-01` specialist AI reviews as independent human assurance.

### `G4-013` visual refresh
- Re-run visual identity/visual check on the G4 release candidate digest; compare approved
  baseline 237 screens; record exact digest/run/result.
- No baseline update without deliberate approved diff; preserve approved visual identity.

### `G4-014`/`G4-015` production-readiness evidence refresh
Refresh current state from authoritative release/config records; produce/verify as applicable:
- Release candidate manifest/build-once digests and staging verification on exact SHA.
- Restore drill record (backup restore time/result) and rollback rehearsal (`DEP-24`).
- Vulnerability/dependency triage including any open exception/expiry.
- Named reviewer / documented single-reviewer exception (`DEP-14`) as applicable.
- Production configuration/secrets validation (without printing secret values), TLS, monitoring/
  error sink, worker/outbox readiness.
- Legal hold/retention implementation status (`G0-08` decision vs implementation).
- Branch-protection/compensating controls and release approval record (`DEP-15`/`DEP-23`).
- Explicit founder G4 decision record; G4 remains unapproved until then.

## 7. Suggested execution waves and gates

| Wave | Contents | Entry condition | Exit evidence |
|---|---|---|---|
| **0 — Decisions** | Founder/architect approve G4-001 option and G4-004–007 scope; assign owners; open counsel/VAPT tracks | Founder approval recorded | Approved task documents/decisions; no code yet |
| **1 — Boundary hardening** | G4-001 role/secret remediation (or approved control), G4-004–G4-007 definer bindings/ruling, G4-002 audit coverage | Scoped tasks approved | Migrations/code/tests/probes, specialist reviews, staging E2E on exact SHA |
| **2 — Correctness/residuals** | G4-003 reporting, G4-008 low residuals, G4-009/010 inherited verification | Decisions recorded | Tests/evidence or explicit founder residual acceptance |
| **3 — G4 evidence** | G4-011 counsel outcomes, G4-012 independent review decision, G4-013 visual refresh, G4-014/015 release evidence | Founder/counsel/DevOps inputs | Current evidence pack for candidate digest |
| **4 — Founder G4 decision** | Production release decision (separate workflow) and then EP-05 planning/entry evaluation | All applicable G4 evidence/dispositions recorded | Founder G4 record; EP-05 still subject to own entry conditions |

## 8. Explicitly not done / not authorised by this brief

- No code, schema/migration, role/grant/secret or configuration change.
- No production/G4 approval, production deployment or EP-05 opening.
- No legal/counsel position, DPA approval, vendor selection or VAPT engagement.
- No item marked closed/accepted/fixed; register remains the source of truth for status.
- No independent assurance or compliance/certification claim.

## 9. Immediate founder decision checklist

- [x] Approve `G4-001` Option A (constrained runtime role without `BYPASSRLS`) and name role/secret
      owner/window (`approved` + `execute G4-00`, 2026-12-26; staging execution/evidence recorded).
      Founder written instruction `approve` 2026-12-27 closed `G4-001` and updated `C19` to **Met**
      (current EP-04 tally 23 Met / 1 Partial (`C18`) / 0 N/A / 0 Unmet); recorded follow-ups remain
      tracked before production/G4; no production/G4 approval and no EP-05 opening.
- [x] Scope and execute `G4-002` implementation task — scoping `Scope G4-002 first` and execution
      `execute G4-002` (2026-12-27); task/plan `G4-002-AUDIT-COVERAGE-TASK.md`; implementation
      `4c17bb4…` (PR #411) and CI `52370522787` all green recorded in
      `G4-002-AUDIT-COVERAGE-EXECUTION.md`; independent specialist reviews complete (2 PASS, 2 PASS
      WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH); final `aa9fb42…` CI `52376629466` green;
      **founder written instruction `approved` (2026-12-28) closed `G4-002` and updated `C18` to Met** (EP-04 tally 24/0/0/0; M1/M2 accepted as documented residual limitations); other G4 items remain open; no production/G4 approval; EP-05 not opened.
- [x] Scope and execute `G4-004`–`G4-006` implementation task — scoping `go on` (2026-12-28),
      execution `continue` (2026-12-29); final `bad54240921d8a79ddcb8c916ec36be7ccc9a2a6` (PR #425; merge of staging), CI `52464094570` green, execution record `G4-004-006-DEFINER-BINDING-EXECUTION.md`; independent specialist
      reviews complete (no BLOCKING/CRITICAL/HIGH); **founder written instruction `let do it now`
      (2026-12-29) closed `G4-004`–`G4-006` and accepted MEDIUM-01**; `G4-007` formal deviation
      recorded 2026-12-29 (closed); no production/G4 approval; EP-05 not opened.
- [x] Decide `G4-003` and `G4-008` fix vs residual acceptance - `G4-003` Option A implemented/reviewed and closed `CLOSED — VERIFIED` 2026-12-29 (`Approve G4-003 closure`); `G4-008` closed `CLOSED — VERIFIED` 2026-12-29; `G4-010` closed `CLOSED — VERIFIED` 2026-12-29; `G4-009` Wave A accepted/closed, `G4-009` remains OPEN for Wave B/C/policy decisions.
- [ ] Start R1/R2 counsel pack (`G4-011`) and decide independent review/VAPT (`G4-012`).
- [ ] Schedule visual refresh (`G4-013`) and assign G4 evidence owners (`G4-014`/`G4-015`).
