# G4-002 — Audit Catalogue and Coverage Remediation for EP-04 Namespaces Task Document

| Field | Value |
|---|---|
| **Task ID** | `G4-002` |
| **Task title** | Audit catalogue and coverage remediation for EP-04 namespaces (`market.*`, `errands.*`, `logistics.*`) |
| **Parent programme** | `G4` — Pre-production remediation (cross-phase; not an opened EP phase) |
| **Register item** | `G4-002` / `C18` / `M-01` in `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — audit contract, coverage enforcement and security/audit-evidence control across EP-04 mutations; no agent self-approval |
| **Risk level** | High-risk (audit evidence integrity across commerce/errands/logistics/finance/worker paths; potential to break live mutations if declarations do not match actual call sites) |
| **Status** | `COMPLETED` — founder written instruction `approved` (2026-12-28) closed `G4-002` and updated `C18` to **Met**, accepting M1/M2 as documented residual limitations; implementation final `aa9fb4224b2633bf73065240eaa553e5f19a24c1` (logic `4c17bb4…` + tests/comments `aa9fb42…`), CI run `52376629466`/`52380964858` green, specialist reviews complete (2 PASS, 2 PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH); EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**; EP-04 remains Closed through G5; no production/G4 approval; no EP-05 opening |
| **Created** | 2026-12-27 |
| **Founder instruction recorded** | Explicit written founder selection **`Scope G4-002 first`** (2026-12-27, in response to the authorisation-scope question) authorises preparation of this task document, implementation plan and approval request for `G4-002` only. It is **not** execution authorisation, not `C18` closure, not production/G4 approval and does not open `EP-05`. |
| **Governing references** | `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md`; `G4-REMEDIATION-EXECUTION-BRIEF.md` §4; `EP-04-062-REVIEW.md` §3 (`M-01`) and `C18`; `EP-04-G5-CLOSURE.md` §1.1/§2; `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` §11.3/§19; `documents/Context/OWASP_APPLICATION_SECURITY_STANDARD.md`; `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md`; `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` |

> **Authority boundary.** `C18` is currently **Partial** and `G4-002` is **OPEN** in the G4 register
> (EP-04 current tally 23 Met / 1 Partial (`C18`) / 0 N/A / 0 Unmet after `G4-001`/`C19` closure).
> This document only scopes the work and requests execution authorisation. It does not change code,
> tests, migrations, audit declarations, production state or any closure status. Independent
> specialist review and explicit founder completion approval are required before execution is
> marked `COMPLETED` or `C18` is changed.

---

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `G4-002` |
| **Task title** | Audit catalogue and coverage remediation for EP-04 namespaces |
| **Register item** | `G4-002` (`C18` / `M-01`) |
| **Selected specialists** | `code-reviewer` (mandatory); `security-auditor` (audit trail / security evidence integrity); `test-reviewer` (coverage-test adequacy, fail-before/pass-after evidence, executed-vs-static proof); `architecture-reviewer` (audit contract and module-boundary impact) |
| **Selection rationale** | Audit action declarations and coverage/shape enforcement are a security/audit-evidence control spanning market, errands, logistics, finance and worker paths; `security-auditor` and `test-reviewer` are required for audit-control and coverage-test depth; `architecture-reviewer` verifies the catalogue/contract boundary and avoids cross-module regressions. `database-reviewer` is not initially selected because **no schema or migration change is expected**; if implementation finds a database change is strictly necessary, pause and request database-reviewer/additional approval before proceeding. `devops-platform-engineer` is not selected because no secret/deploy/infrastructure change is expected; if CI workflow wiring changes, reassess before editing. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope (files, requirements, risk context, revision/diff) | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Mandatory review of the final diff: `server/src/modules/platform/audit-actions.ts`, `audit.ts`, EP-04 call sites if changed, and audit tests; verify no hidden audit bypass, no weakened checks, no secret exposure | n/a — post-implementation review required |
| `security-auditor` | Audit-evidence integrity: declaration accuracy (authority/target/reason/prior-state), no new bypass for EP-04 mutations, no privilege/RLS weakening, no PII/secrets in audit summaries | Advisory only if requested after execution authorisation; post-implementation review required |
| `test-reviewer` | Coverage-test design: bidirectional coverage, false-positive exclusions, fail-before/pass-after regression evidence, integration/execute-vs-static distinction | n/a — post-implementation review required |
| `architecture-reviewer` | Audit contract boundary: catalogue as source of truth, `appendAudit` enforcement, module ownership of EP-04 actions, compatibility with EP-02/EP-04/worker flows | n/a — post-implementation review required |

Planning consultations were not separately requested before scoping; implementation must begin with
the read-only inventory in §6 and may request advisory consultations under the protocol.

---

## 2. Objective

Close the confirmed `M-01`/`C18` gap so every genuine EP-04 audit action in the `market.*`,
`errands.*` and `logistics.*` namespaces is declared in the platform audit catalogue with an accurate
target type, authority, reason posture and prior-state posture, and so the automated coverage suite
enforces both directions (an emitted EP-04 action without a declaration fails; a declaration without
an emit site fails) and `appendAudit` shape enforcement applies to these actions. No claim is made
today that missing EP-04 audit events fail a test — the confirmed defect is the automated
catalogue/coverage/shape contract gap.

## 3. Background and requirements

`EP-04-062` (`M-01`) recorded that inspected EP-04 mutations emit in-transaction audit rows and key
flows/tests assert rows, but the EP-02 audit catalogue/coverage does not cover
`market.*`/`errands.*`/`logistics.*` and `assertDeclared` skips undeclared actions. `C18` is
therefore **Partial** in the closure record. `G4-002` requires extending the catalogue declarations
and bidirectional coverage/shape enforcement (or recording a founder-approved compensating control)
before production/G4.

Scoping observations (read-only inspection on `685736f…`/`origin/staging`, to be re-verified and
inventoried during implementation):

- `server/src/modules/platform/audit-actions.ts` already declares EP-04 dispute and rating actions
  under `commerce.dispute_*`/`commerce.rating_*` (EP-04-034/040), but has no `market.*`,
  `errands.*` or `logistics.*` action declarations.
- `tests/audit-coverage.test.ts` defines `EP02_PREFIXES` for EP-02 namespaces only; `market.*`,
  `errands.*` and `logistics.*` literals are not scanned. `NON_ACTION_STRINGS` currently excludes
  three non-action identifiers.
- `server/src/modules/platform/audit.ts` `assertDeclared` returns silently when an action is not
  declared; `requiresReason` falls back to `REASON_REQUIRED_ACTIONS` then the declaration. Once
  declared, target type, authority/capability, outcome summary, prior-state summary and reason are
  enforced before insert.
- The literal-string source scan for `market.*`/`errands.*`/`logistics.*` finds both genuine audit
  action names and non-action identifiers — capability/activity ids (for example `market.buy`,
  `market.sell`, `errands.request`, `logistics.provide`), capability keys such as
  `market.catalog.browse`, and notification/scan lookup values. A blind prefix expansion would
  create false positives; implementation must distinguish audit actions from documented non-action
  identifiers without weakening real coverage. Exact counts and classifications are the first
  implementation step, not asserted here.
- EP-04 actions are emitted from multiple modules (market, errands, logistics, finance
  settlement/earnings/escrow, worker auto-release/dispatch/evidence-scan, admin/messaging
  notifications). Authority and prior-state posture must be derived from the actual call site and
  authorising capability/system context, not guessed.

| ID | Requirement | Source |
|---|---|---|
| R-01 | Inventory every quoted `market.*`/`errands.*`/`logistics.*` action candidate in `server/src` and every actual `appendAudit` call site across modules/workers; classify each as a genuine audit action or a documented non-action identifier (capability key/activity id/lookup value), with evidence. | `EP-04-062` M-01; audit contract |
| R-02 | Declare every genuine EP-04 action in `audit-actions.ts` exactly once with accurate `targetType`, `authority` (`capability` with real capability key / `self_service` note / `system` note), `reason` and `beforeSummary` postures; follow existing EP-04 declaration conventions; do not invent authority. | `audit-actions.ts` contract; `assertDeclared` |
| R-03 | Extend `tests/audit-coverage.test.ts` so bidirectional coverage enforces EP-04 namespaces: every emitted EP-04 action must be declared, every declared EP-04 action must have an emit site, no duplicate declarations, valid target type/reason/before-state posture and real capability for capability-authorised actions. Non-action exclusions must be explicit, commented and minimal; prefer deriving capability keys/activity ids from authoritative lists or context-aware emit extraction where possible. | `EP-04-062` M-01 closing condition; `tests/audit-coverage.test.ts` |
| R-04 | Ensure `assertDeclared`/`requiresReason` enforce the declared shape for all EP-04 actions and that existing call sites satisfy declarations (or correct call sites to supply the required capability/reason/prior-state/after-summary) without dropping audit rows or weakening validation. No silent skip/allowlist for genuine actions. | `audit.ts`; EP-04 services/workers |
| R-05 | Add fail-before/pass-after regression tests proving: an undeclared EP-04 action fails coverage; a declared-but-unemitted EP-04 action fails coverage; wrong target type, missing/wrong capability, missing outcome summary, missing required prior-state summary and missing required reason are rejected by `appendAudit` for EP-04 declared actions. | Protocol v1.1 §12; `tests/audit-enforcement.test.ts`, `tests/audit-reason.test.ts` |
| R-06 | Preserve existing EP-02/EP-04/worker audit behaviour, RLS/grants and API contracts; no production/staging deployment, schema migration, secret, role or configuration change is expected. If a schema/migration or CI workflow change proves necessary, stop and obtain separate approval/additional specialist selection. | Task/legal scope; standards |
| R-07 | Update the execution record, G4 register/`C18`/EP-04 evidence only after verification + specialist review + explicit founder completion approval; `C18` stays **Partial** until the complete condition is verified and founder-approved. No production/G4 approval; no EP-05 opening. | Register; Protocol v1.1 |

## 4. Scope and exclusions

### 4.1 Included

- Read-only inventory/classification of EP-04 audit action candidates and call sites.
- Catalogue declarations in `server/src/modules/platform/audit-actions.ts` for `market.*`,
  `errands.*` and `logistics.*` audit actions (and any correction to EP-04 `commerce.*`
  declarations found necessary, with evidence).
- Coverage-test expansion and shape/reason enforcement regression tests; call-site shape
  corrections where an existing EP-04 mutation does not satisfy its accurate declaration.
- Execution record and documentation updates for `G4-002`/`C18` after approved execution and review.

### 4.2 Excluded

- `G4-004`–`G4-007` definer-binding/caller-context fixes and `G4-007` convention ruling.
- `G4-003`/`G4-008` residuals; `G4-009`–`G4-015` items.
- Production/staging database, secret, role, deployment or configuration changes; production/G4
  approval; EP-05 opening.
- Application feature/UI changes; audit-log schema/table/policy redesign unless separately approved;
  weakening any audit, RLS, grant or security control.
- Claiming that missing EP-04 events currently fail a test or that `C18` is already Met.

## 5. Dependencies and decisions

- **Task dependencies:** `G4-001` closure recorded 2026-12-27 (`C19` Met) is independent context; no
  open dependency blocks scoping. `EP-04-062` review/evidence is the baseline.
- **Decisions required before execution:** founder execution approval for `G4-002` (including any
  agreed split if catalogue expansion and shape enforcement cannot be completed atomically — a
  split must keep `C18` Partial with the partial state recorded honestly). If implementation finds
  a schema/migration or CI/DevOps change is genuinely required, separate founder approval and
  additional specialist selection are required before that change.
- **Evidence rule:** a dependency or acceptance criterion is satisfied only by a linked artefact
  (test output, coverage failure/pass proof, reviewed diff), not a status sentence.

## 6. Implementation plan (for execution once authorised)

1. Read this task document, `EP-04-062-REVIEW.md` (`M-01`, `C18`), `G4-REMEDIATION-EXECUTION-BRIEF.md`
   §4 and the current audit implementation/tests.
2. Run the read-only inventory: extract every `market.*`/`errands.*`/`logistics.*` quoted literal in
   `server/src`, every `appendAudit` call site (including dynamic/action-helper paths) and the
   existing declarations; classify genuine audit actions vs non-action identifiers (capability
   keys, capability activity ids, notification/scan lookup values, domain constants); record the
   inventory and classification in the execution record.
3. For every genuine EP-04 action, inspect its call sites to determine accurate `targetType`,
   `authority` (capability key or self-service/system note), `reason` and `beforeSummary` posture;
   note any call site that cannot satisfy the accurate declaration and whether it needs a
   localised call-site correction.
4. Implement catalogue declarations and any evidenced call-site shape corrections. Keep changes
   additive/consistent with EP-02/EP-04 conventions; do not weaken or bypass existing checks.
5. Extend `tests/audit-coverage.test.ts` for the EP-04 namespaces (including explicit, justified
   non-action exclusions or context-aware extraction so capability ids/activity ids do not create
   false positives). Add regression tests in `tests/audit-enforcement.test.ts`/new/existing audit
   tests for EP-04 shape/reason/prior-state/capability failures and coverage seeded failures.
6. Run the targeted/full checks in §11 and record actual results, diffs, seeded fail-before/pass-
   after evidence and any limitations in `G4-002-AUDIT-COVERAGE-EXECUTION.md` (new).
7. Request independent specialist reviews (`code-reviewer`, `security-auditor`, `test-reviewer`,
   `architecture-reviewer`), remediate findings, obtain required re-reviews and record verdicts.
8. Present evidence to the founder for explicit completion approval; only then update `G4-002`
   register state/`C18`/EP-04 evidence per governing closure rules. Keep `C18` Partial until then;
   no production/G4/EP-05 action.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/platform/audit-actions.ts` | Single audit catalogue contract; add EP-04 declarations following existing `commerce.dispute_*`/`commerce.rating_*` patterns |
| `server/src/modules/platform/audit.ts` | `appendAudit`, `assertDeclared`, `requiresReason`; verify shape/reason enforcement without weakening |
| `tests/audit-coverage.test.ts` | Existing bidirectional source-scan coverage test; extend for EP-04 namespaces with justified exclusions/context-aware extraction |
| `tests/audit-enforcement.test.ts`, `tests/audit-reason.test.ts`, `tests/audit-trace-integration.test.ts`, `tests/audit.test.ts` | Existing shape/reason/trace assertions; extend with EP-04 fail-before/pass-after cases |
| EP-04 service/worker modules (`market`, `errands`, `logistics`, `finance` settlement/earnings/escrow, `worker` auto-release/dispatch/evidence-scan, `admin`/`messaging`) | Emit sites whose declarations/classifications must match actual authority/context |
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-062-REVIEW.md` §3 `M-01`, `EP-04-G5-CLOSURE.md` | Baseline finding/C18 condition and closure record references |

## 8. Expected affected files (indicative)

- `server/src/modules/platform/audit-actions.ts` — EP-04 audit action declarations.
- `server/src/modules/platform/audit.ts` — only if evidence shows enforcement/reason handling needs
  correction for EP-04 declarations (no weakening).
- EP-04 call sites in `server/src/modules/{market,errands,logistics,finance,admin,messaging}` and
  `server/src/worker` — only where shape/authority/reason/prior-state evidence requires local
  correction.
- `tests/audit-coverage.test.ts`; `tests/audit-enforcement.test.ts`; `tests/audit-reason.test.ts`
  and/or new EP-04 audit regression tests; possibly existing EP-04 integration tests where seeded
  gaps are proven.
- Documentation: `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-002-AUDIT-COVERAGE-EXECUTION.md` (new at
  execution), `G4-002-AUDIT-COVERAGE-TASK.md` (status updates), `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md`,
  `G4-REMEDIATION-EXECUTION-BRIEF.md`, EP-04 evidence/closure records only at approved closure.
- No DB migration, dependency, secret or deployment config expected.

## 9. Acceptance criteria

- Every genuine `market.*`/`errands.*`/`logistics.*` audit action has exactly one accurate
  catalogue declaration and at least one emit site; no genuine action is silently excluded.
- `tests/audit-coverage.test.ts` enforces bidirectional coverage for EP-04 namespaces (and existing
  EP-02/EP-04 namespaces remain covered); seeded omissions/missing declarations fail as intended.
- `appendAudit` enforces target type, authority/capability, outcome summary, required prior-state
  summary and reason for every declared EP-04 action; negative regression tests fail before and
  pass after the change.
- All existing audit/EP-04/integration/quality checks pass on the final diff; no weakening of
  existing audit tests, RLS/grants or security controls; no secret/PII exposure or production change.
- Independent specialist reviews complete with no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; `MEDIUM`
  corrected or explicitly founder-accepted; explicit founder completion approval recorded before
  `G4-002` closure/`C18` update; `C18` remains Partial until then; no production/G4/EP-05 action.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Task/evidence recorded; inventory and declaration classification documented; no overclaim (missing EP-04 events are not claimed to fail tests before the change; C18 stays Partial until approved closure) | `G4-002-AUDIT-COVERAGE-EXECUTION.md` + inventory + linked test outputs |
| DoD-02 | Required tests, typecheck, lint, format, docs and secret checks pass (targeted vs full scope stated); seeded fail-before/pass-after regression evidence recorded | Command outputs and exact revision SHA |
| DoD-03 | Required independent specialists complete review; no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; `MEDIUM` corrected or founder-accepted with rationale/residual risk; `LOW`/`INFORMATIONAL` recorded; confirmed defect corrections have fail-before/pass-after evidence; second/focused reviews as required | Specialist reports/verdicts bound to final revision and finding/condition dispositions |
| DoD-04 | Execution record, tracker/task/register records updated; explicit founder completion approval recorded before `COMPLETED`/`C18` change; no production/G4 approval or EP-05 opening | Links and founder approval reference |
| DoD-05 | No secret/PII exposure; no production change; no weakening of audit/RLS/security controls; scope check confirms no out-of-scope change | Scope/secret-scan output and review confirmation |

## 11. Testing and verification requirements (once execution is authorised)

- Targeted: `pnpm exec vitest run tests/audit-coverage.test.ts tests/audit-enforcement.test.ts
  tests/audit-reason.test.ts tests/audit-trace-integration.test.ts tests/audit.test.ts` (and any new
  EP-04 audit tests); seeded-failure proof for coverage and shape/reason regressions.
- Database/integration as applicable: `pnpm test:db`, `pnpm test:integration:ep04` (full EP-04
  integration suite) and any affected market/errands/logistics/finance/worker integration tests.
- Quality gates: `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm format:check`,
  `pnpm docs:check`, `pnpm security:secrets`; `pnpm build`/CI gates where quick and applicable.
- Record actual results, failures, skips, limitations and exact revision SHA; no static-only claim
  for runtime audit behaviour.

## 12. Security and regression considerations

- High-risk control: audit declarations and coverage tests are evidence controls. Incorrect
  declarations could either reject legitimate EP-04 mutations at runtime (`appendAudit` throws
  before insert) or let wrong shape/capability evidence be written; false-positive non-action
  exclusions could hide a genuine unaudited action. Inventory and review each action/call site
  from actual context; do not guess authority or exclude namespaces/actions to make tests pass.
- Preserve existing audit rows and in-transaction semantics; no audit-row dropping, no silent
  fallback, no broad exemption for `market./errands./logistics.` prefixes.
- Audit summaries must remain PII-free/secret-free; do not log credentials or sensitive data.
- Do not touch RLS, grants, roles, policies, secrets, production/staging resources, or unrelated
  modules. If evidence shows a genuine mutation currently emits no audit row, record the finding
  and include a regression test/fix within this task only if within the approved audit-coverage
  scope; otherwise stop and report before altering business logic.

## 13. Independent specialist review requirements

Mandatory independent `code-reviewer`; plus `security-auditor`, `test-reviewer` and
`architecture-reviewer` under Protocol v1.1 §17 for this audit/security control. Reviews bind to the
final diff and executed evidence. Any scope change involving database schema/migrations adds
`database-reviewer`; any CI/workflow/deployment change adds `devops-platform-engineer`. No AI
review substitutes for human assessment/VAPT; any matrix omission needs prior founder approval
reference. Findings/verdicts use `PASS`, `PASS WITH CONDITIONS`, `FAIL` and severity
`BLOCKING`/`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`/`INFORMATIONAL`; unresolved blocking/high prevent
completion.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` — founder written instruction `approved` (2026-12-28) closed `G4-002` and updated `C18` to **Met**, accepting M1/M2 as documented residual limitations; implementation final `aa9fb4224b2633bf73065240eaa553e5f19a24c1` (logic `4c17bb4…` + tests/comments `aa9fb42…`), CI run `52376629466`/`52380964858` green, specialist reviews complete (2 PASS, 2 PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH); EP-04 tally **24 Met / 0 Partial / 0 N/A / 0 Unmet**; EP-04 remains Closed through G5; no production/G4 approval; no EP-05 opening |
| **Execution date** | 2026-12-27 |
| **Execution record** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-002-AUDIT-COVERAGE-EXECUTION.md` |
| **Specialist review completion** | Complete on final revision `aa9fb42…` (incl. delta re-confirmations): `code-reviewer` PASS, `security-auditor` PASS, `test-reviewer` PASS WITH CONDITIONS, `architecture-reviewer` PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH |
| **Specialist verdicts** | `code-reviewer`: PASS; `security-auditor`: PASS; `test-reviewer`: PASS WITH CONDITIONS (MEDIUM M1 literal-presence emit-site scan; MEDIUM M2 19-action continuation optional-capability surface); `architecture-reviewer`: PASS WITH CONDITIONS (same M1/M2 founder disposition; M-03 evidence boundary resolved by `aa9fb42` commit/CI; L-01/L-02 fixed) |
| **Conditions / dispositions** | Implementation conditions resolved: 56 declarations, additive `alternatives`/`continuation` + strict `assertDeclared`, product-update capability fix, EP-04 coverage/shape tests, exclusion-disjointness guard, EP-04 outcome-summary negative test, corrected exclusion comments/docstrings, seeded evidence, CI runs `52376629466`/`52380964858` all green. **M1** (literal-presence emit-site scan) and **M2** (19-action capability-optional continuation surface) accepted by founder written instruction `approved` 2026-12-28 as documented residual limitations (tracked for any later hardening). |
| **Accepted residual risks** | M1 and M2 (audit-invariant/test-strength limitations; no access-control bypass) accepted by founder written instruction `approved` 2026-12-28; tracked for later hardening; not production/G4 approval |
| **Founder approval** | Scoping `Scope G4-002 first` (2026-12-27), execution `execute G4-002` (2026-12-27), and **completion `approved` (2026-12-28)** recorded (`G4-002` closed; `C18` Met; EP-04 tally 24/0/0/0; M1/M2 accepted) |
| **Blocked by** | None for `G4-002`; M1/M2 tracked for any later hardening; other G4 items remain open; no production/G4 approval; no EP-05 opening |
| **Notes** | Register row `G4-002` `CLOSED — VERIFIED`; `C18` **Met**; EP-04 tally 24 Met / 0 Partial / 0 N/A / 0 Unmet; execution record §6 founder confirmation; no deployment/secret/schema/migration change by task; PR #411 merged to staging; no production/G4 approval; EP-05 not opened |
