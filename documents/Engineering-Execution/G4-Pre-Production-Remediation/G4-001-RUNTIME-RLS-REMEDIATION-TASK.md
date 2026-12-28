# G4-001 — Runtime Database Role RLS Remediation Task Document

| Field | Value |
|---|---|
| **Task ID** | `G4-001` |
| **Task title** | Runtime database role RLS remediation (Option A — constrained runtime role) |
| **Parent programme** | `G4` — Pre-production remediation (cross-phase; not an opened EP phase) |
| **Register item** | `G4-001` in `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` (`C19` / `M-10`) |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — high-risk database privilege/RLS, deployment and security change; no agent self-approval |
| **Risk level** | High-risk (authorisation/data boundary, database roles/secret operations, staging deployment) |
| **Status** | `COMPLETED` — founder written instruction `approve` 2026-12-27 closed `G4-001` and updated `C19` to **Met**; Option A executed on staging 2026-12-26; constrained runtime roles, direct probes, worker separation, credential recovery rehearsal, role provisioning migration and final combined staging E2E (233 PASS / 0 FAIL + seed 8 PASS / 0 FAIL on `28f583b…`) complete; 2026-12-27 review-condition remediation (`e59b204…`), round-2 guard/TLS hardening (PR #399/#401, merged `451da11…`/`9319a88…`) and final probes on staging HEAD `8a26e10…` (API 26/0, worker 18/0, TLS client-verified) complete; focused specialist re-review complete (no BLOCKING/CRITICAL/HIGH; 2 PASS, 4 PASS WITH CONDITIONS); recorded follow-ups tracked before production/G4; no production/G4 approval; no EP-05 opening |
| **Created** | 2026-12-26 |
| **Governing references** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md`; `G4-REMEDIATION-EXECUTION-BRIEF.md`; `G4-001-RUNTIME-RLS-REMEDIATION-RUNBOOK.md`; `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md`; `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` §19; `documents/Context/OWASP_APPLICATION_SECURITY_STANDARD.md`; `documents/Engineering-Execution/Platform-Runbooks/STAGING_PROVISIONING.md`; `documents/Engineering-Execution/Platform-Runbooks/BACKEND_ENVIRONMENT_SETUP.md`; `EP-04-G5-CLOSURE.md` |

> **Founder direction recorded (2026-12-26):** explicit founder written instruction
> **`approved`** approved `G4-001` **Option A** (remediate the runtime DB role to a constrained
> role without `BYPASSRLS`) and preparation of this task document and runbook. This approval is
> for Option A direction and documentation preparation; it is **not** a production/G4 approval,
> does not open EP-05 and does not itself authorise execution until the staging window, owner and
> execution go-ahead are confirmed.

## 1. Review assignments and planning consultations

| Specialist | Assignment / scope | Review status (rounds) |
|---|---|---|
| `code-reviewer` (mandatory) | Review any repo diff, secret/deployment scripts, probes and rollback changes; verify no hardcoded credentials and no privilege weakening | Initial + round-2 reviews completed (findings remediated); focused re-review on final revision **PASS** |
| `architecture-reviewer` | Runtime role design, separation of migrator/API/worker privileges, staging deployment/rollback architecture and dependency impact | Initial + round-2 reviews completed (conditions remediated); focused re-review on final revision **PASS WITH CONDITIONS** (production/G4 follow-up dispositions + LOW doc items) |
| `security-auditor` | RLS/BYPASSRLS boundary, privilege escalation paths, secret handling, staging non-party checks, threat analysis | Initial + round-2 reviews completed (findings remediated); focused re-review on final revision **PASS WITH CONDITIONS** (founder confirmation; F-08 and production guard-gap disposition) |
| `test-reviewer` | Test/probe adequacy, direct SQL allow/deny assertions, staging E2E verification and executed-vs-static evidence | Initial + round-2 reviews completed (conditions remediated); focused re-review on final revision **PASS WITH CONDITIONS** (MEDIUM: founder acceptance of E2E runtime-equivalence on `28f583b…` for tooling-only diff, or fresh E2E on `8a26e10…`) |
| `database-reviewer` (additional under Protocol v1.1 §17) | PostgreSQL role attributes/membership, schema/table/function grants, forced RLS/policies, migration/probe correctness | Initial + round-2 reviews completed (findings remediated); focused re-review on final revision **PASS** |
| `devops-platform-engineer` (additional under Protocol v1.1 §17) | GitHub/Fly secret update path, staging deploy/restart/rollback, safe operational commands and no-production guard | Initial + round-2 reviews completed (conditions remediated); focused re-review on final revision **PASS WITH CONDITIONS** (production workflow guard gap disposition; recorded follow-ups; read-only attestation limits) |

Planning-consultation advisories were not separately requested before execution; independent
specialist reviews were performed against the implemented staging evidence and initial findings
were remediated before focused re-review. Final verdicts, condition dispositions and review-to-
revision binding are recorded in the execution record §7 and task §14.

## 2. Objective

Ensure the staging API/worker runtime database connections use constrained login roles with
`NOBYPASSRLS` (and non-superuser/non-owner) so PostgreSQL RLS is enforced at runtime instead of
being bypassed by the deployment credential, with verified allow/deny probes and no reduction in
approved service functionality.

## 3. Background and requirements

EP-04 G5 accepted `C19` **Partial** with the condition that the runtime DB role is remediated (or a
founder-approved compensating control recorded) before production/G4. Production-readiness notes
record constrained login roles in production; staging runtime role still reports `rolbypassrls =
true`. This task implements the approved **Option A** staging remediation and evidence.

| ID | Requirement | Source |
|---|---|---|
| R-01 | Runtime API (and worker, where separate) DB login role must have `rolsuper=false`, `rolbypassrls=false`, `rolcreatedb=false`, `rolcreaterole=false` and must not own application tables; RLS must apply at runtime. | `G4-001` Option A; Database Rules §6.9/§7; Standards §19 |
| R-02 | Keep privileged migration/DDL on the separate migrator credential; runtime role gets only explicit schema usage/table/function grants required by migrations; no broad `PUBLIC` execute/table privileges and no `BYPASSRLS`. | `STAGING_PROVISIONING.md` §5.1; Database Rules |
| R-03 | Update runtime connection secret through the approved secret/deployment path only; never commit/print/log secrets or place them in command history/evidence. | `SECRET_MANAGEMENT.md`; `BACKEND_ENVIRONMENT_SETUP.md` |
| R-04 | Verify direct PostgreSQL role attributes/membership/grants, forced RLS/policy/deny probes under the constrained role, and staging API/worker health + E2E non-party checks on the exact deployed SHA. | `G4-001` acceptance evidence; EP-04 E2E |
| R-05 | Provide and verify rollback to the prior credential path without silently re-enabling `BYPASSRLS`; no production changes. | Change/rollback governance |
| R-06 | Record evidence in `G4-001` register/closure addendum/evidence index; status updates only after specialist review and explicit founder confirmation. | `G4-001` register; Protocol v1.1 review discipline |

## 4. Scope and exclusions

### 4.1 Included

- Read-only preflight audit of current staging runtime roles, attributes, memberships, schema/table/
  function grants and RLS-status evidence (no secret output).
- Provisioning/verifying constrained login roles for staging API and worker (names confirmed in
  preflight; candidate `hivorr_api_login` / `hivorr_worker_login`, subject to actual role audit).
- Updating staging environment secrets and triggering approved staging rollout through the normal
  deployment path; verifying API/worker health and role identity.
- Extending/using database probes and staging verification to prove runtime RLS enforcement and
  non-party denials; recording exact digests/results.
- Rollback procedure and evidence; updating G4/closure records (documentation only).

### 4.2 Excluded

- Production/G4 approval or production deployment/secret/role changes (separate founder decision).
- Opening EP-05 or implementing EP-05 scope.
- Application feature/UI changes; schema/RLS-policy redesign except where preflight proves a
  missing grant/policy required for the constrained role (must be separately justified/reviewed).
- Changing financial/legal policy, accepting residual risk or bypassing review.

## 5. Dependencies and decisions

- **Approved direction:** `G4-001` Option A (founder instruction `approved`, 2026-12-26).
- **Decision required before execution:** confirm target login role names, credential/DB-role owner,
  staging deployment window and execution go-ahead; confirm whether worker connection is distinct
  and must be remediated in the same change.
- **Evidence rule:** prior staging readiness/E2E is not proof of the new runtime role; verification
  must be bound to the post-change deployed digest and actual constrained role connection.

## 6. Implementation plan

1. Review this task, register row, brief and runbook; obtain advisory consultations from selected
   specialists if required by protocol.
2. Execute runbook preflight read-only: record current runtime role attributes/membership/grants
   (redacted) and identify target constrained login roles; do not print secrets.
3. Obtain execution go-ahead/window confirmation; prepare role changes and staging secret update
   plan with rollback values held only in secure secret storage.
4. Create/verify constrained login roles and grants with migrator credential; verify attributes and
   membership read-only.
5. Update staging runtime secret(s) through approved secret path and deploy/restart via normal
   staging workflow; verify configured API/worker connection identity and `/api/v1/health/ready`.
6. Run database probes (`pnpm test:db`, `pnpm test:integration:ep04` where relevant), `pnpm
   lint:migrations` if migrations change, and staging E2E bound to exact release SHA with synthetic
   accounts; capture allow/deny/non-party/reconciliation results.
7. Verify rollback procedure is documented/ready; if any failure, execute rollback and record.
8. Update execution record, G4 register, closure/evidence index only with actual evidence; request
   mandatory specialist reviews and focused re-reviews per Protocol v1.1; founder confirmation
   required before marking complete/closing `G4-001`.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `scripts/check-database.mjs` (`pnpm db:check --expect-role ...`) | Verify actual connection role/identity/TLS; extend only if needed for role-attribute proof (no secrets output) |
| `scripts/test-db-migrations.mjs` / `pnpm test:db` | Existing role-attribute, grant and RLS allow/deny probes; extend for constrained login evidence if needed |
| `scripts/staging-start.ps1`, staging E2E harness (`scripts/e2e-ep04.mjs`, `e2e-ep04-seed.mjs`) | Safe staging worker start/stop and synthetic-account E2E; no production path |
| `.github/workflows/deploy-fly-staging.yml`, `STAGING_PROVISIONING.md`, `BACKEND_ENVIRONMENT_SETUP.md`, `SECRET_MANAGEMENT.md` | Approved secret/deployment/rollback path and existing role model |
| `PR #351` deployment workflow / staging operational patterns | Prior staging deployment/health/smoke evidence patterns |

No parallel database role/deployment/secret mechanism is to be invented.

## 8. Expected affected files / resources

- **External/managed (not committed):** staging Postgres login roles/membership/grants; staging
  GitHub environment secrets `DATABASE_URL` and (if distinct) `WORKER_DATABASE_URL`; Fly staging
  secrets/deployment state.
- **Repository (only if required by preflight):** `scripts/check-database.mjs`,
  `scripts/test-db-migrations.mjs` or tests for constrained-login/role-attribute probes; deployment
  documentation/runbook/records. No application source is expected to change unless preflight
  finds an app dependency on the privileged role (requires separate review).
- **Documentation:** execution record, G4 register, EP-04 closure/evidence addendum, this task/runbook.

## 9. Acceptance criteria

- Actual staging runtime connection(s) authenticated as constrained non-owner, non-superuser,
  `NOBYPASSRLS` login role(s); evidence captured without secrets.
- Runtime API/worker operations, migrations-by-migrator separation, RLS probes, queue/outbox/scan
  behavior and staging E2E pass on the exact deployed release SHA; non-party/deny checks pass with
  runtime RLS enforced.
- No secret/credential appears in repository/log/evidence; rollback plan verified/documented.
- All required specialist reviews complete with no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; medium
  conditions corrected or explicit founder acceptance recorded; evidence linked; founder
  confirmation recorded before `G4-001` is marked closed/resolved.
- No production change, no G4 approval, no EP-05 opening, no compliance/secure claim.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Task/runbook/evidence and actual results recorded; no overclaim of role/RLS status | Execution record + linked probe/E2E outputs |
| DoD-02 | Required tests, probes, typecheck/lint/checks pass (targeted vs full scope stated) | Command outputs and exact SHA |
| DoD-03 | All required specialists complete independent review; no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; confirmed defect fixes have regression evidence; second/focused reviews as required | Review records/verdicts bound to final revision |
| DoD-04 | G4 register/closure/evidence/tracker records updated; explicit founder confirmation before completion | Links + founder confirmation |
| DoD-05 | Rollback verified/documented; no secret exposure; no production change | Rollback record/check + scope check |

## 11. Testing and verification requirements

- Direct SQL role-attribute/membership/privilege probes and RLS allow/deny probes under actual
  constrained login role; targeted and full `pnpm test:db`; `pnpm test:integration:ep04` as
  applicable; `pnpm typecheck`, `pnpm lint`, `pnpm lint:migrations` (if migrations), staging health
  and E2E bound to exact release SHA; docs/format/secrets/link checks for record updates.
- Record actual results, skips, baseline failures and limitations; no static-only claim for runtime
  role enforcement.

## 12. Security and regression considerations

- High-risk changes: runtime DB role/secret operations can break API/worker availability or leave
  unintended privileges. Must verify schema `USAGE`, table/view/function `EXECUTE/SELECT/INSERT/
  UPDATE` grants, `search_path`, default privileges, ownership and `FORCE ROW LEVEL SECURITY`
  behavior; never grant `BYPASSRLS`/superuser to runtime; never weaken RLS to make tests pass.
- Maintain least privilege and separation of migrator/API/worker; no secret values in logs,
  command history, PRs or evidence. Staging-only synthetic accounts/data; no production access.
- Account for managed Postgres/Supabase role administration; test actual connection/TLS; verify
  worker scan/outbox and API auth paths after switch.

## 13. Independent specialist review requirements

Mandatory `code-reviewer`; select `architecture-reviewer`, `security-auditor`, `test-reviewer` plus
additional `database-reviewer` and `devops-platform-engineer` under Protocol v1.1 §17 for this
high-risk role/secret/deployment change. Reviews must bind to final revision/diff and executed
evidence; no AI review substitutes for independent human assessment/VAPT; any matrix omission needs
prior founder approval reference.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` — founder written instruction `approve` 2026-12-27 records `G4-001` closed and `C19` Met; Option A executed on staging 2026-12-26; constrained runtime roles, direct probes, worker separation, credential recovery rehearsal, role provisioning migration and final combined staging E2E (233 PASS / 0 FAIL on `28f583b…`) complete; round-1 and round-2 specialist findings remediated (PRs #396/#399/#401); final probes on staging HEAD `8a26e10…` passed API 26/0 and worker 18/0 with TLS client verification; focused specialist re-review complete (no BLOCKING/CRITICAL/HIGH; 2 PASS, 4 PASS WITH CONDITIONS whose remaining items are founder-dispositioned recorded follow-ups tracked before production/G4); no production/G4 approval; no EP-05 opening |
| **Execution date** | 2026-12-26 (staging implementation/verification); 2026-12-27 (review-condition remediation, round-2 hardening, final probes, focused re-review) |
| **Execution record** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-001-RUNTIME-RLS-REMEDIATION-EXECUTION.md` |
| **Specialist review completion** | Initial, round-2 and focused (round-3) reviews completed on final revision `9319a88…` code / `8a26e10…` staging; verdicts recorded in execution record §7 |
| **Specialist verdicts** | Initial round: `code-reviewer` FAIL, `database-reviewer` FAIL, `devops-platform-engineer` FAIL; `architecture-reviewer`/`security-auditor`/`test-reviewer` PASS WITH CONDITIONS. Round-2 findings (role-guard query-override bypass, probe attestation/membership gaps) remediated in PR #399/#401. Focused re-review on final revision: `code-reviewer` **PASS**, `database-reviewer` **PASS**, `devops-platform-engineer` **PASS WITH CONDITIONS**, `architecture-reviewer` **PASS WITH CONDITIONS**, `security-auditor` **PASS WITH CONDITIONS**, `test-reviewer` **PASS WITH CONDITIONS**; no BLOCKING/CRITICAL/HIGH finding |
| **Conditions / dispositions** | Initial conditions remediated 2026-12-26: direct runtime probes and login-role tests (PR #382), worker credential separation (PR #387), recovery/rollback rehearsal and runbook (runbook §6), reviewed password-free role provisioning migration (PR #390), cleanup attestation, final combined staging E2E evidence. 2026-12-27 round 1: API runtime-role preflight guard + tests (PR #396, merged `e59b204…`), TLS certificate verification in probe script and TLS-verified probes on `28f583b…`, full-membership drift assertion, seed output provenance/hash retained, corrected Session Pooler attribution/diagnostics, no-concurrent-deploy E2E rule, docs/checklists refreshed. Round 2: strict shared role guard refusing query/fragment/whitespace with exact `<role>.<project-ref>` pooler URL + backend-target preflight (PR #399, merged `451da11…`), explicit probe connection config, client-TLS observation/derived verification and reverse-membership assertions (PR #401, merged `9319a88…`), `rolreplication=false` and membership-edge tests; deploy `52147465726` and final probes API 26/0, worker 18/0 on `8a26e10…`. Focused re-review remaining conditions (founder decisions/follow-ups, not code defects in G4-001 staging scope): explicit founder completion confirmation; acceptance of E2E runtime-equivalence on `28f583b…` for G4-001's tooling-only diff or fresh EP-04 E2E on `8a26e10…`; founder disposition/acceptance or dedicated follow-up before production/G4 for staging `DATABASE_SSL_CA` (`F-08`), production workflow strict runtime-role guard gap, runtime pool `server/src/db/pool.ts` URL `sslmode`/query-override hardening, privileged fixture-seeding procedure, E2E/visual refresh for later digests; LOW doc/test notes recorded (probe CLI UUID parameterization, TLS minimum-version policy, worker negative-case parity, harness fixture attribute pinning, automated negative probe-check tests, duplicated worker env name, connection-length metadata). No condition requires G4-001 code rework. **Founder written instruction `approve` 2026-12-27** closed `G4-001` and updated `C19` to **Met** (EP-04 tally 23 Met / 1 Partial (`C18`) / 0 N/A / 0 Unmet; execution record §8); recorded follow-ups remain tracked before production/G4; no production/G4 approval; no EP-05 opening |
| **Accepted residual risks** | None accepted for production/G4; recorded follow-ups remain tracked conditions before production/G4: `F-08` staging `DATABASE_SSL_CA`, production workflow role-guard gap, runtime pool URL-override hardening, privileged fixture seeding, E2E/visual refresh for later candidate digests. E2E runtime-equivalence on `28f583b…` for G4-001's tooling-only diff accepted by founder instruction `approve` 2026-12-27 |
| **Founder approval** | Option A + task/runbook preparation approved 2026-12-26 (`approved`); execution go-ahead 2026-12-26 (`execute G4-00`); **completion confirmed 2026-12-27 via explicit written instruction `approve`** (`G4-001` closed; `C19` Met; EP-04 tally 23 Met / 1 Partial (`C18`) / 0 N/A / 0 Unmet; execution record §8) |
| **Blocked by** | None for `G4-001` completion; recorded follow-ups remain tracked before production/G4; no production/G4 approval and no EP-05 opening |
| **Notes** | Runbook: `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-001-RUNTIME-RLS-REMEDIATION-RUNBOOK.md`; execution evidence: `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-001-RUNTIME-RLS-REMEDIATION-EXECUTION.md`; register: `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
