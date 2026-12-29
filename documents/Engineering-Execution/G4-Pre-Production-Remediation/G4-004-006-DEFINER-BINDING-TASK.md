# G4-004–G4-006 — Definer Binding and Deny Probes for Dispatch Context, Logistics Helpers and Rating Reveal Task Document

| Field | Value |
|---|---|
| **Task ID** | `G4-004–G4-006` (bundle; register items remain individually tracked) |
| **Task title** | Definer binding and deny probes for dispatch context, logistics helpers and rating reveal |
| **Parent programme** | `G4` — Pre-production remediation (cross-phase; not an opened EP phase) |
| **Register items** | `G4-004` / `M-06`; `G4-005` / `M-07`; `G4-006` / `M-08` in `documents/Engineering-Execution/G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — database privilege, `SECURITY DEFINER` caller binding, cross-account data-boundary and direct SQL deny-probe changes; no agent self-approval |
| **Risk level** | High-risk (authorisation/data boundary across market, errands, logistics, messaging and finance flows; migration/function/grant changes; staging deploy verification required) |
| **Status** | `REQUIRES_REVIEW` — executed 2026-12-29; final revision `375a1522499296333dbd331ea4dbd04c4648509b` (PR #425), CI `52461076074` all jobs passed, local `test:db` passed and `test:integration:ep04` 18 files/83 tests passed; independent specialist reviews complete (`database-reviewer` PASS; `security-auditor`/`test-reviewer`/`code-reviewer`/`architecture-reviewer` PASS WITH CONDITIONS — no BLOCKING/CRITICAL/HIGH; F-01 global refresh resolved by participant-scoped limit-100 refresh); **explicit founder completion approval and founder disposition of MEDIUM-01 (order-party revealed-rating RLS breadth) pending**; `G4-004`–`G4-006` remain `EVIDENCE PENDING`; `G4-007` untouched; no production/G4 approval; no EP-05 opening |
| **Created** | 2026-12-28 |
| **Founder instruction recorded** | Explicit written founder instruction **`go on`** (2026-12-28) authorises preparation of this scoped task document, implementation plan and approval request for `G4-004`–`G4-006`. It is **not** execution authorisation, not a `G4-007` convention ruling, not closure of `G4-004`–`G4-006`, not production/G4 approval and does not open `EP-05`. |
| **Governing references** | `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md`; `G4-REMEDIATION-EXECUTION-BRIEF.md` §3; `EP-04-062-REVIEW.md` §3 (`M-06`, `M-07`, `M-08`, `M-09`) and `DB-EP04-02`/`DB-EP04-06`/`DB-EP04-07`; `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md`; `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`; `documents/Context/OWASP_APPLICATION_SECURITY_STANDARD.md`; `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` |

> **Authority boundary.** `G4-004`, `G4-005` and `G4-006` are **OPEN** in the G4 register, and
> `G4-007` remains a separate founder ruling. This document only scopes `G4-004`–`G4-006` and
> requests execution authorisation. It does not change code, migrations, functions, grants, tests,
> staging or production state. Independent specialist review and explicit founder completion
> approval are required before any item is marked closed; no production/G4 approval and no EP-05
> opening.

---

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `G4-004–G4-006` |
| **Register items** | `G4-004` (`M-06`), `G4-005` (`M-07`), `G4-006` (`M-08`) |
| **Selected specialists** | `code-reviewer` (mandatory); `database-reviewer` (PostgreSQL function/grant/RLS/migration correctness); `security-auditor` (caller-binding, privilege-escalation and data-boundary analysis); `test-reviewer` (direct SQL allow/deny probes, integration/regression coverage, fail-before/pass-after evidence); `architecture-reviewer` (function boundary, module ownership, messaging/finance dependency impact) |
| **Selection rationale** | The changes are `SECURITY DEFINER` database function, grant and caller-context remediation across EP-04 schemas with direct-SQL probes; `database-reviewer` and `security-auditor` are required under Protocol v1.1 §17 for this high-risk database/privilege scope. `test-reviewer` verifies deny probes and regression evidence; `architecture-reviewer` verifies cross-module callers (market, errands, logistics, messaging, finance/worker). `devops-platform-engineer` is not initially selected because no secret/infrastructure change is expected; if CI/workflow/deploy changes are required, reassess before editing. `G4-007` (module-schema definer convention) is **not** included and remains a founder decision. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope (files, requirements, risk context, revision/diff) | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Mandatory review of the final diff: new forward-only migration(s), schema baseline if functions change, TypeScript callers, probe/test updates; verify no credential exposure and no weakening of privileges/RLS | n/a — post-implementation review required |
| `database-reviewer` | Function definitions, `SECURITY DEFINER`/`search_path`, caller-context checks, signatures/grants, RLS interaction, migration idempotency/history/checksum, probes | n/a — post-implementation review required |
| `security-auditor` | Cross-account access, direct SQL by API/worker/readonly/outsider through constrained runtime logins, privilege escalation, null/foreign context, PII-safe outputs, threat analysis | Advisory if requested; post-implementation review required |
| `test-reviewer` | Direct SQL allow/deny probes, seeded/fail-before evidence, integration/regression coverage, executed-vs-static distinction | n/a — post-implementation review required |
| `architecture-reviewer` | Module/function boundary, caller-context design (participant vs worker-safe projection), messaging/worker/finance dependencies, migration/rollback architecture, `G4-007` boundary not silently mixed in | n/a — post-implementation review required |

Planning consultations were not separately requested before scoping; implementation must begin with
the read-only caller/design inventory in §6 and may request advisory consultations under the protocol.

---

## 2. Objective

Close `M-06`, `M-07` and `M-08` by binding EP-04 `SECURITY DEFINER` dispatch-context, logistics
helper/dispatch and rating-reveal functions to legitimate caller/participant/worker relationships
(or replacing raw-row/cross-context helpers with worker-safe projections returning only the
minimum needed), and by adding direct SQL allow/deny probes that fail if the binding is removed. No
reduction in approved API/worker behaviour and no weakening of RLS, grants or audit controls.

## 3. Background and requirements

`EP-04-062` recorded three residual data-boundary findings (all Medium, all pre-production/G4
conditions):

- **M-06 / G4-004 (`DB-EP04-02`):** `market.order_dispatch_context(uuid)` and
  `errands.errand_dispatch_context(uuid)` (migrations `20261223000500` / `20261223000600`) are
  `SECURITY DEFINER` with pinned `search_path`, PUBLIC revoked and API-only execute, but they check
  only `platform.current_account_id() is not null` and return owner/seller/rider/provider ids,
  state and city/state areas for an arbitrary request UUID to any authenticated API caller. No
  direct client RPC is exposed; callers are service-controlled.
- **M-07 / G4-005 (`DB-EP04-06`):** in `20261223000700_logistics_add_assignment.sql`,
  `logistics.public_dispatch_provider_profiles()`,
  `logistics.public_active_assignment_provider_ids(uuid[])`,
  `logistics.public_context_active_assignment(text, uuid)`,
  `logistics.cancel_competing_dispatch_offers(uuid)` and
  `logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)` are definer helpers
  granted to `hivorr_api` (expiry also to `hivorr_worker`) without caller-context/role binding;
  `cancel_competing_dispatch_offers` checks only that the winning assignment is `ACCEPTED` and does
  not bind it to the calling provider. No direct HTTP RPC is currently exposed.
- **M-08 / G4-006 (`DB-EP04-07`):** `market.reveal_due_order_ratings(uuid)` and
  `errands.reveal_due_errand_ratings(uuid)` (`20261224000300_market_add_commerce_ratings.sql`) are
  `SECURITY DEFINER`, API-only execute, but check only that `platform.current_account_id()` is not
  null, accept null/foreign context and return raw rating rows across contexts to an API-role
  caller. Services call them only with caller order/errand context; no direct raw route is exposed.

Scoping observations (read-only inspection on `e64e25d…`/`origin/staging`, to be re-verified in
implementation):

- **Dispatch context callers:** `market/dispatch.ts` and `errands/dispatch.ts` call the context
  functions for dispatch evaluation/assignment; `logistics/dispatch-evaluation.ts` evaluates
  candidates through `market.order_dispatch_context`/`errands.errand_dispatch_context`; messaging
  definer functions in `20261223001300_messaging_add_commerce_contexts.sql` call both context
  functions (including a delivery-messaging seller lookup via `market.order_dispatch_context`) for
  participant resolution. A simple “participants only” check may break pre-assignment provider
  eligibility/broadcast evaluation (the provider is not yet a participant while accepting an offer)
  and must be designed against every caller; a worker-safe projection or explicit dispatch-eligible
  path may be needed. Function signatures/return shapes are depended on by services and messaging
  SQL.
- **Logistics helper callers:** `server/src/modules/logistics/dispatch-store.ts` wraps all five
  helpers; used by dispatch evaluation (request owner broadcast and provider acceptance),
  assignment accept/cancel, and worker timeout expiry (`server/src/worker/logistics-dispatch-handler.ts`
  via assignment expiry). `expire_due_dispatch_offers` is currently granted to both API and worker
  roles; `cancel_competing_dispatch_offers` is invoked after an offer is accepted by the winning
  provider (`assignment.service.ts`) and must bind to that provider/assignment. Existing probes in
  `scripts/test-db-migrations.mjs` (around lines 11412–11752) assert current function grants and
  dispatch/expiry behaviour and must be updated to the new binding/deny matrix.
- **Rating reveal callers:** `server/src/modules/market/ratings.service.ts` and
  `server/src/modules/errands/ratings.service.ts` call reveal with a specific order/errand id (or
  null in some paths to be confirmed) inside participant-guarded service flows, then audit/outbox
  each transitioned row as system actor. `market.order_rating_context` /
  `errands.errand_rating_context` already demonstrate participant-scoped context reads; a
  participant/counterparty binding and/or worker-system separate function returning only
  transitioned identifiers/fields should be evaluated without losing legitimate reveal paths or
  raw-row data minimisation. Existing probes in `scripts/test-db-migrations.mjs` (around lines
  8962–9344, 10442) call reveal functions directly as test actors and must be updated/extended
  with outsider/null/foreign-context deny probes.
- Applied migrations are immutable; any function/grant change must be delivered in new
  forward-only migration(s) with updated idempotency/checksum history and schema baseline/tests as
  applicable. `G4-007` (moving all module-schema definer helpers to `private` vs formal recorded
  deviation) is a separate convention decision and must not be silently mixed into this task.

| ID | Requirement | Source |
|---|---|---|
| R-01 | Read-only inventory of every caller (TypeScript, SQL definer functions, worker) of the nine functions in scope, with caller identity/context and required output; identify any caller that legitimately runs before a participant relationship exists. | `EP-04-062` M-06–M-08; DB Rules |
| R-02 | **G4-004:** bind `market.order_dispatch_context` and `errands.errand_dispatch_context` to the request’s legitimate caller context (participant/assigned provider/dispatch-eligible provider or a worker-safe projection that does not expose cross-account data to arbitrary authenticated callers); preserve service/messaging flows; reject arbitrary account/foreign UUID and unset context `42501`/documented safe denial. | Register `G4-004`; `DB-EP04-02` |
| R-03 | **G4-005:** restrict `logistics.public_dispatch_provider_profiles`, `public_active_assignment_provider_ids` and `public_context_active_assignment` to worker/dispatch-eligible or caller-bound use; bind `cancel_competing_dispatch_offers` to the winning provider/assignment and caller context; restrict `expire_due_dispatch_offers` to worker/authorised system path (revoke unnecessary API grant unless a service path proves otherwise); add non-provider/non-worker/foreign-assignment deny probes. | Register `G4-005`; `DB-EP04-06` |
| R-04 | **G4-006:** bind `market.reveal_due_order_ratings` and `errands.reveal_due_errand_ratings` to participant/counterparty context and/or a dedicated worker/system function returning only transitioned identifiers/minimal fields as designed; refuse null/foreign/outsider context; do not return raw rating rows across contexts to arbitrary API callers; preserve legitimate reveal + audit/outbox behaviour. | Register `G4-006`; `DB-EP04-07` |
| R-05 | Deliver all function/grant changes in new forward-only, idempotent migration(s) with pinned `search_path`, explicit `REVOKE`/`GRANT` least-privilege matrix, updatable schema baseline/history/checksum and no edits to applied migrations; no broad table grants or RLS weakening. | Database Rules; `EP-04-062` |
| R-06 | Preserve approved API/worker/messaging behaviour and error semantics where possible; update callers/tests if a caller must pass context or use a worker-safe projection; any deliberate contract change requires evidence and founder acceptance. | Register; task governance |
| R-07 | Add/extend direct SQL allow/deny probes under actual constrained logins (`hivorr_api_login`, `hivorr_worker_login`, readonly/outsider/postgres) covering participant and allowed callers, arbitrary signed-in accounts outside the request, null/foreign/mismatched context, non-provider/non-worker, revoked grants and worker-only paths; include fail-before/pass-after evidence for each confirmed defect correction. | `EP-04-062`; Protocol v1.1 §12 |
| R-08 | Keep `G4-007` out of scope; do not silently change module-schema definer convention or grant broad exemptions; record any related recommendation separately. No production/G4 approval; no EP-05 opening. | Register `G4-007`; authority boundary |
| R-09 | Update execution record, G4 register rows for `G4-004`–`G4-006`, EP-04 evidence/closure records only after verification + specialist review + explicit founder completion approval (per item or bundle as founder directs); items stay open/Partial until then. | Register; Protocol v1.1 |

## 4. Scope and exclusions

### 4.1 Included

- Read-only caller/identity inventory and design note for the nine functions in scope.
- New forward-only migration(s) changing function bodies, caller-context checks and grants for
  `G4-004`, `G4-005` and `G4-006` functions (plus minimal call-site adaptation in services/worker/SQL
  definer callers if required).
- Schema baseline, probe and integration/regression test updates, including direct SQL deny probes
  and seeded fail-before/pass-after evidence.
- Execution record and documentation/register updates after approved execution/review.

### 4.2 Excluded

- `G4-007` convention ruling/migration of all module-schema definer functions to `private`.
- `G4-001` follow-ups, `G4-003`, `G4-008`, `G4-009`–`G4-015` items.
- Production/staging secrets, roles, deployment or data changes beyond the normal approved staging
  deployment path if execution is authorised; no production/G4 approval; no EP-05 opening.
- Application feature/UI changes; audit catalogue changes; broad RLS/policy redesign; weakening any
  RLS, grant, audit or security control.
- Claiming `G4-004`–`G4-006` closed or `C18`/other criteria affected without founder approval.

## 5. Dependencies and decisions

- **Task dependencies:** `G4-001` (runtime roles/RLS) and `G4-002` (audit coverage) closures are
  context; no open blocker to scoping. `EP-04-062` and `EP-04-060` review evidence is baseline.
- **Design decisions to resolve in implementation with specialist review (not decided by this
  scope):** for each function, whether to bind directly to participants/assigned provider, add a
  dispatch-eligible/provider path for pre-assignment evaluation, or split into a worker-safe
  projection; whether `expire_due_dispatch_offers` becomes worker-only; whether rating reveal stays
  participant-bound or moves to a dedicated worker/system function; and whether any API behaviour or
  contract changes require explicit founder acceptance. Preferred outcomes are those in R-02–R-04
  with least privilege and preserved approved flows.
- **Decisions required before execution:** founder execution approval for this bundle (or a
  sequenced subset); if implementation finds broader caller/contract changes than scoped, stop and
  report before proceeding. `G4-007` ruling remains separately pending.
- **Evidence rule:** a dependency or acceptance criterion is satisfied only by linked artefact
  (migration diff, probe/test output, executed staging/CI evidence), not a status sentence.

## 6. Implementation plan (for execution once authorised)

1. Read this task, `EP-04-062-REVIEW.md` (`M-06`–`M-08`), register rows, Database Rules and current
   migrations/tests; re-run the read-only inventory of all callers (TypeScript, SQL definer
   functions, worker) and their identities.
2. Produce a short design/caller matrix in the execution record mapping each of the nine functions
   to its legitimate callers, proposed binding/projection, grant changes, expected deny outcomes and
   caller changes; confirm no approved flow is broken.
3. Write new forward-only migration(s) implementing the binding/projection and explicit
   `REVOKE`/`GRANT` least-privilege matrix (pinned `search_path`, PUBLIC revoked, no broad grants),
   plus minimal caller adaptations if required. Do not edit applied migrations.
4. Update schema baseline/tests/probes for the new functions/grants and add direct SQL allow/deny
   probes (participant/allowed vs arbitrary account/foreign/null/outsider/non-provider/non-worker,
   API vs worker vs readonly) and seeded fail-before/pass-after evidence.
5. Run the checks in §11, record actual results, failures/limitations and exact revision in
   `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-EXECUTION.md`.
6. Request independent specialist reviews (`code-reviewer`, `database-reviewer`, `security-auditor`,
   `test-reviewer`, `architecture-reviewer`), remediate confirmed findings, re-review and record
   verdicts bound to the final revision.
7. Present evidence to founder for explicit item/bundle completion approval; only then update
   register/EP-04 evidence. No production/G4 approval or EP-05 opening.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `supabase/migrations/20261223000500_market_add_dispatch_assignment.sql`, `20261223000600_errands_add_dispatch_assignment.sql` | Current dispatch-context and assign functions; new forward-only migration replaces/binds context functions |
| `supabase/migrations/20261223000700_logistics_add_assignment.sql` | Current logistics definer helpers/grants; new migration binds/restricts |
| `supabase/migrations/20261224000300_market_add_commerce_ratings.sql` | Current rating context/reveal functions; new migration binds/reveals safely |
| `supabase/migrations/20261223001300_messaging_add_commerce_contexts.sql` | Messaging definer callers of dispatch-context functions; must remain participant-safe |
| `server/src/modules/market/dispatch.ts`, `errands/dispatch.ts`, `logistics/dispatch-store.ts`, `logistics/dispatch-evaluation.ts`, `logistics/assignment.service.ts`, `worker/logistics-dispatch-handler.ts` | TypeScript/worker callers to preserve/adapt |
| `server/src/modules/market/ratings.service.ts`, `errands/ratings.service.ts` | Rating reveal callers and audit/outbox expectations |
| `scripts/test-db-migrations.mjs` | Existing function-grant/dispatch/rating probes; extend with deny/no-leak evidence |
| `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md` | Governance for migrations, `SECURITY DEFINER`, grants, RLS and Data API disabled |

## 8. Expected affected files (indicative)

- New `supabase/migrations/20261228...` forward-only migration(s) for dispatch-context binding,
  logistics helper/grant restrictions and rating-reveal binding/projection.
- `supabase/schema-baseline.txt` if function/grant snapshot includes these objects (update by the
  repo's baseline mechanism, not by hand if generated).
- Caller files in `server/src/modules/{market,errands,logistics,messaging?,finance?}`,
  `server/src/worker/logistics-dispatch-handler.ts` and SQL definer callers in messaging migration
  only if required by the design.
- `scripts/test-db-migrations.mjs`; related integration/unit tests (`logistics-dispatch-*`,
  `logistics-delivery-*`, `assignment`/`errands-lifecycle`, `market-*`, `ratings`, messaging
  contexts) and new direct SQL probe/regression tests.
- `documents/Engineering-Execution/G4-004-006-DEFINER-BINDING-TASK.md`,
  `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-EXECUTION.md` (new at execution), register/brief/EP-04 evidence at
  approved closure.
- No production/secret/role change; no dependency change expected.

## 9. Acceptance criteria

- Each of the nine functions in scope is reachable only by its intended participant/assigned/
  dispatch-eligible/worker/system caller context, with least-privilege grants and no arbitrary
  authenticated cross-account read/write/reveal.
- Direct SQL probes under actual constrained logins fail for arbitrary account, foreign/null/
  mismatched context, non-provider/non-worker and revoked-role cases, and pass for legitimate
  participant/worker flows; existing API/worker/messaging/rating behaviours remain intact.
- Changes are delivered in forward-only idempotent migrations with pinned `search_path`, PUBLIC
  revoked, updated baseline/probes/tests and migration/checksum history verified; no applied
  migration edited.
- All required tests/checks in §11 pass on the final revision (local/CI/staging deploy evidence as
  authorised); no secret/PII exposure; no RLS/audit weakening.
- Independent specialist reviews complete with no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; `MEDIUM`
  corrected or explicitly founder-accepted; explicit founder completion approval recorded before
  `G4-004`–`G4-006` closure; no production/G4 approval or EP-05 opening; `G4-007` unchanged.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Caller/identity matrix and task execution record documented; scope/no-overclaim accurate | Execution record + linked caller matrix |
| DoD-02 | Required tests/probes, migrations lint, typecheck/lint/format/docs/secrets and integration suites pass; targeted vs full scope stated; seeded fail-before/pass-after evidence recorded | Command outputs, CI/staging evidence, exact revision SHA |
| DoD-03 | Required independent specialist reviews complete on final revision; no unresolved blocking/high; medium corrected/accepted; low/info recorded; confirmed defect fixes have regression evidence | Specialist reports/verdicts and condition dispositions |
| DoD-04 | Execution record, register/task/EP-04 evidence updated only after verification/review; explicit founder completion approval recorded before closure | Links and approval reference |
| DoD-05 | No secret/PII exposure; no production change; no RLS/audit/security weakening; `G4-007` kept separate | Scope/secret-scan output and review confirmation |

## 11. Testing and verification requirements (once execution is authorised)

- Migration/lint/database: `pnpm lint:migrations`; `pnpm test:db` (full migration/probe suite,
  including updated function/grant/deny checks and idempotency/history/checksum verification).
- Integration/regression suites affected: `pnpm test:integration:ep04` (especially
  `logistics-dispatch-integration`, `logistics-integration`, `logistics-delivery-integration`,
  `errands-lifecycle-integration`, `errands-integration`, `market-orders-integration`,
  `market-fulfilment-integration`, `commerce-ratings-integration`, `messaging-commerce-integration`,
  `finance-split-settlement-integration`) plus targeted unit tests for changed callers.
- Quality gates: `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm format:check`,
  `pnpm docs:check`, `pnpm security:secrets`; CI and, if execution is authorised for staging,
  normal staging deploy preflight/health verification (no hand edits).
- Record actual results, failures, skips, baseline states, executed-vs-static distinction and exact
  revision SHA; no static-only claim for caller binding.

## 12. Security and regression considerations

- High-risk trust-boundary change: `SECURITY DEFINER` functions can read/write across RLS if caller
  binding is wrong; privilege escalation, cross-account PII/order/errand/rating disclosure, broken
  dispatch/assignment/worker expiry or rating reveal are primary risks. Design against the full
  caller matrix; never widen table grants or weaken RLS/audit to make probes pass; never introduce
  broad `PUBLIC` execute or owner-role runtime grants.
- Keep outputs minimal (no exact delivery address/contact/PII beyond approved fields; rating reveal
  should not return raw rows across contexts to arbitrary API callers).
- Use forward-only idempotent migrations with pinned `search_path`, explicit revoke/grant matrix and
  rollback/recovery analysis; verify migration history/checksums. No production/staging secrets in
  repo/logs/docs/chat; no real personal data.
- If a caller contract change is required (e.g. worker-only expiry, worker-safe projection, reveal
  caller change), document rationale and obtain founder acceptance before closing.

## 13. Independent specialist review requirements

Mandatory independent `code-reviewer`; plus `database-reviewer`, `security-auditor`,
`test-reviewer` and `architecture-reviewer` under Protocol v1.1 §17 for this high-risk
database/security scope. Reviews bind to final diff and executed evidence. Any CI/workflow/deploy
change adds `devops-platform-engineer`. No AI review substitutes for human assessment/VAPT; any
matrix omission needs prior founder approval reference. Findings/verdicts use `PASS`, `PASS WITH
CONDITIONS`, `FAIL` and severity `BLOCKING`/`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`/`INFORMATIONAL`;
unresolved blocking/high prevent completion.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `REQUIRES_REVIEW` — executed 2026-12-29; final revision `375a1522499296333dbd331ea4dbd04c4648509b` (PR #425), CI `52461076074` all jobs passed, local `test:db` passed and `test:integration:ep04` 18 files/83 tests passed; independent specialist reviews complete (`database-reviewer` PASS; `security-auditor`/`test-reviewer`/`code-reviewer`/`architecture-reviewer` PASS WITH CONDITIONS — no BLOCKING/CRITICAL/HIGH; F-01 global refresh resolved by participant-scoped limit-100 refresh); **explicit founder completion approval and founder disposition of MEDIUM-01 (order-party revealed-rating RLS breadth) pending**; `G4-004`–`G4-006` remain `EVIDENCE PENDING`; `G4-007` untouched; no production/G4 approval; no EP-05 opening |
| **Execution date** | 2026-12-29 |
| **Execution record** | `documents/Engineering-Execution/G4-Pre-Production-Remediation/G4-004-006-DEFINER-BINDING-EXECUTION.md` |
| **Specialist review completion** | Complete on final revision 375a152… incl. delta confirmations: `database-reviewer` PASS; `security-auditor`, `test-reviewer`, `code-reviewer`, `architecture-reviewer` PASS WITH CONDITIONS (conditions are docs refresh done here, founder disposition MEDIUM-01, LOW/informational notes); no BLOCKING/CRITICAL/HIGH |
| **Specialist verdicts** | `database-reviewer`: PASS after D-01/D-02/D-03/P-01 remediation; `security-auditor`: PASS WITH CONDITIONS (F-01 resolved; F-02/F-03 LOW, F-04/F-05 informational; MEDIUM-01 founder disposition); `test-reviewer`: PASS WITH CONDITIONS (docs/verdicts + MEDIUM-01 disposition; optional LOWs); `code-reviewer`: PASS WITH CONDITIONS (C-01/C-02 docs/verdicts + MEDIUM-01 disposition; L-03 response probes added); `architecture-reviewer`: PASS WITH CONDITIONS (HIGH-01/F-01 resolved; MEDIUM-01 founder disposition; MEDIUM-03 messaging coupling note and LOW deployment/role notes recorded in execution record) |
| **Conditions / dispositions** | Implementation conditions resolved: four forward-only migrations, schema baseline refresh, participant-scoped bounded refresh functions, participant rating RLS, constrained-login deny/allow probes, local `test:db` + `test:integration:ep04` 83/83 + CI `52461076074` all green. **Remaining:** explicit founder completion approval and founder disposition of MEDIUM-01 (order-party revealed-rating RLS breadth — accept or pair-level follow-up); `G4-004`–`G4-006` remain `EVIDENCE PENDING` until then. |
| **Accepted residual risks** | None accepted by founder yet; MEDIUM-01 pending disposition; LOW/informational notes recorded in execution record §3.1 (F-02/F-03/F-04/F-05, messaging coupling, deploy sequencing, worker role invariant, participant-scoped refresh lag) |
| **Founder approval** | Scoping `go on` (2026-12-28) and execution `continue` (2026-12-29) recorded; explicit completion approval and MEDIUM-01 disposition **pending**; no `G4-007` ruling recorded |
| **Blocked by** | Explicit founder completion approval and MEDIUM-01 disposition |
| **Notes** | Register rows `G4-004`–`G4-006` `EVIDENCE PENDING`; `G4-007` OPEN/unchanged; EP-04 tally 24 Met / 0 Partial / 0 N/A / 0 Unmet unchanged; no production/G4 approval; EP-05 not opened; no staging/production deployment performed |
