# HSI-006 - Phase 6 deterministic workflow and incident lifecycle foundation

| Field | Value |
|---|---|
| **Task ID** | `HSI-006` |
| **Task title** | Phase 6 - Deterministic security workflow, incident lifecycle and human escalation foundation |
| **Programme** | Hivorr Security Intelligence (HSI) |
| **Status** | **COMPLETED - internal deterministic security workflow and incident lifecycle foundation implemented, verified, final specialist confirmations recorded and explicit founder completion approval `FOUNDER-HSI-006-2027-01-01` granted 1 January 2027; merged to `staging` via PR #509 at `7f66f6c` (2 January 2027); no external AI provider calls/credentials, production or Phase 7+ changes** |
| **Date** | 1 January 2027 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` - forward migration, incident lifecycle/state model, append-only workflow transitions, new capability, human escalation and closure controls |
| **Risk level** | High - lifecycle integrity, authorisation boundaries, separation of duties, immutability, escalation/closure/reopen correctness, integration with immutable investigation reports and reviews |
| **Execution order** | Phase 6 of 11 (follows completed and merged HSI-002, HSI-003, HSI-004 and HSI-005; Phase 7 and later remain separately authorised) |
| **Governing documents** | `PHASE-1-ARCHITECTURE-ASSESSMENT.md` Sections 16-18, `IDENTITY-REGISTRY.md`, `ARCHITECTURE.md` (HSI module), `Unified-Account-and-Activity-Permission-Matrix.md`, `Database-Migration-and-Supabase-Data-API-Rules.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`, `OWASP_APPLICATION_SECURITY_STANDARD.md`, `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer` |
| **Not selected** | `ai-systems-reviewer` - Phase 6 is deterministic workflow/state enforcement only; no AI provider, model, prompt, tool execution, agent orchestration runtime or untrusted model output handling is added. Any later live invocation/orchestration task must select it. |

## 1. Objective

Establish the deterministic Phase 6 foundation that enforces the security incident lifecycle and
state-transition rules around the existing immutable OGBON investigation and OYE review records.
After this task, an incident can be recorded, moved only through explicitly allowed states by
authorised actors, linked to its evidence, investigation runs/reports and OYE reviews, and escalated
to a human with an append-only, auditable transition history. Invalid transitions, unauthorised
transitions, silent discarding of rejection/disagreement, cycle-limit bypass, premature closure and
automatic closure from notification or external issue state fail closed at both the service and
database boundaries.

**No external AI provider/model call, credential, prompt execution, live OGBON/OYE/ORACLE
invocation, GitHub write/issue creation, ORACLE/Telegram notification, Control Room UI/Attack
Watch, automated blocking/firewall action, retention deletion or production change is included.**

## 2. Background

- Phase 2 (merged): append-only security events, scanned private evidence metadata and access audit.
- Phase 3 (merged): deterministic defensive rule catalogue and action decisions; no enforcement.
- Phase 4 (merged): registered investigation runs and immutable validated report versions; no AI
  invocation; fail-closed provider seam.
- Phase 5 (merged): immutable OYE review records with exact decisions (`ACCEPTED`,
  `NEEDS REVISION`, `REJECTED`), 3-round bound, deterministic escalation flag, separation of duties
  and terminal report blocking.
- Phase 6 (this brief) is the deterministic workflow/state layer that consumes those records.
  It does not re-implement report validation, review validation or defensive rules, and it does not
  let any agent or AI model decide state, permission, escalation or closure.

Phase 1 assessment Sections 17.2 and 18 propose the lifecycle states and bounded-cycle/escalation
semantics. Phase 5 implemented the review-cycle enforcement at review-record level; Phase 6 must
bind incident state to those records without reopening or mutating them.

## 3. Phase 6 foundation parameters (require founder approval before implementation)

| # | Parameter | Proposed default | Founder decision required |
|---|---|---|---|
| P-01 | Incident record spine | Add `security.incidents` owned by `security`; optionally link `admin.cases` (`case_id`) for governance/audit but do not duplicate case findings/recommendations/approvals. Security lifecycle state is authoritative; generic `admin.cases` closure cannot close a security incident. | Confirm security-owned incident table plus optional case link, or direct extension of `admin.cases`. |
| P-02 | Lifecycle states | Use the Phase 1 Section 18 proposal (`DETECTED`, `EVIDENCE_PRESERVED`, `INVESTIGATION_INITIATED`, `PRIMARY_INVESTIGATION_COMPLETED`, `INDEPENDENT_REVIEW_INITIATED`, `REVIEW_ACCEPTED`, `REVIEW_NEEDS_REVISION`, `REVIEW_REJECTED`, `ESCALATED_TO_HUMAN`, `REMEDIATION_INITIATED`, `REMEDIATION_VERIFIED`, `INCIDENT_RESOLVED`, `INCIDENT_CLOSED`, `REOPENED`), excluding `VALIDATED_FINDING_ISSUE` and `FOUNDER_NOTIFIED` until their Phase 7/8 implementations exist. | Confirm final state set and whether remediation/verification states are in Phase 6 or deferred. |
| P-03 | Transitions | Explicit allow-list matrix enforced by one DB definer function plus service pre-check; every transition appends an immutable `security.workflow_transitions` row with from/to state, actor type/id, reason, report/review references, validation result, correlation id and timestamp. No state mutation without a transition record. | Approve the proposed transition matrix (Section 4.1). |
| P-04 | Report/review binding | `PRIMARY_INVESTIGATION_COMPLETED` requires an existing validated latest report version; `INDEPENDENT_REVIEW_INITIATED` requires an active latest report; review decisions map deterministically from Phase 5 `security.investigation_reviews` (`ACCEPTED` -> `REVIEW_ACCEPTED`, `NEEDS REVISION` -> `REVIEW_NEEDS_REVISION`, `REJECTED` -> `REVIEW_REJECTED`); `NEEDS REVISION` returns to `INVESTIGATION_INITIATED` only while a review round remains and otherwise escalates; `REJECTED` always escalates. No manual override of a review-derived transition. | Confirm deterministic mapping and that Phase 6 does not alter Phase 5 review rows or rules. |
| P-05 | Bounded cycles | Reuse the founder-confirmed Phase 5 3-round bound; no second counter that can diverge. Phase 6 derives remaining rounds from existing review records/run and rejects transitions that bypass exhaustion. | Confirm 3 rounds remains the bound for Phase 6/7 lifecycle. |
| P-06 | Capability model | Reuse `admin.security.read`, `admin.security.investigate` and `admin.security.review`; add one workflow capability, proposed `admin.security.workflow`, seeded to founder and governance_admin only, required together with `admin.security.read` for incident creation, manual transitions, assignment, escalation handling, closure and reopen. Review-decision transitions remain driven by `admin.security.review`; investigation transitions by `admin.security.investigate` where applicable. | Confirm capability name, role seeding and whether closure requires a second distinct actor (dual control). |
| P-07 | Human escalation/closure | `ESCALATED_TO_HUMAN` requires an explicit human actor and recorded reason; rejection/exhaustion always forces escalation and cannot be skipped. Closure requires an authorised human closure decision with recorded closure basis/verification reference; no automatic close on notification, issue state or elapsed time. Reopen creates a traceable new cycle (`REOPENED` transition) while preserving all prior state and history. | Confirm who may close/reopen, whether closure/reopen requires dual control/founder-only, and required closure evidence fields. |
| P-08 | Severity and classification | Record an initial candidate at incident creation and a validated classification/severity only from approved OGBON report/review conclusions or explicit human decision; never let a candidate be presented as a confirmed conclusion. Values restricted to the existing approved security taxonomy. | Confirm whether Phase 6 owns severity/classification fields or reads them only from reports. |
| P-09 | API and UI boundary | Control-only internal capability-gated, audited, rate-limited API; no public endpoint, no Control Room UI, no notification dispatch and no GitHub call. Outbox/notification/issue-intent records are not created in Phase 6 (deferred to Phase 7/8). | Confirm API-only scope and the proposed endpoint list (Section 6). |
| P-10 | Retention and deletion | Retain all incident/transition records; no deletion, retention expiry or legal-hold release in Phase 6. | Confirm no retention change. |

**Founder approval:** `FOUNDER-HSI-006-2027-01-01`, recorded 1 January 2027. The founder approved
this work package and parameters P-01 to P-10 (proposed defaults) and authorised implementation on
branch `feat/hsi-phase-6-workflow-foundation`. Founder completion approval is still required before
HSI-006 is marked `COMPLETED` or merged to `staging`.

## 4. Proposed scope

### 4.1 Proposed transition matrix (P-03)

| From | Allowed to | Authority / precondition |
|---|---|---|
| (new) | `DETECTED` | `admin.security.workflow` + `admin.security.read`; event/evidence/case refs valid |
| `DETECTED` | `EVIDENCE_PRESERVED` | Workflow actor or system; linked active clean evidence exists |
| `EVIDENCE_PRESERVED` | `INVESTIGATION_INITIATED` | Workflow actor; valid active evidence refs; assignment scope recorded |
| `INVESTIGATION_INITIATED` | `PRIMARY_INVESTIGATION_COMPLETED` | Existing validated latest report version for the linked run; report not superseded |
| `PRIMARY_INVESTIGATION_COMPLETED` | `INDEPENDENT_REVIEW_INITIATED` | Latest validated report version; separate review actor assignment recorded |
| `INDEPENDENT_REVIEW_INITIATED` | `REVIEW_ACCEPTED` / `REVIEW_NEEDS_REVISION` / `REVIEW_REJECTED` | Derived from the corresponding Phase 5 review decision for the latest report version; no manual override |
| `REVIEW_NEEDS_REVISION` | `INVESTIGATION_INITIATED` | Only while the 3-round bound has not been exhausted; new report version required before review re-initiation |
| `REVIEW_NEEDS_REVISION` | `ESCALATED_TO_HUMAN` | Automatically required when the bound is exhausted; human actor/reason required |
| `REVIEW_REJECTED` | `ESCALATED_TO_HUMAN` | Mandatory; no other transition allowed |
| `REVIEW_ACCEPTED` | `REMEDIATION_INITIATED` | Workflow actor; accepted review and validated report recorded |
| `REVIEW_ACCEPTED` | `INCIDENT_RESOLVED` | Only when no remediation is required; recorded justification/verification reference |
| `ESCALATED_TO_HUMAN` | `INVESTIGATION_INITIATED` / `REMEDIATION_INITIATED` / `INCIDENT_RESOLVED` / `INCIDENT_CLOSED` | Human workflow actor with recorded decision/reason; cannot bypass evidence/review requirements |
| `REMEDIATION_INITIATED` | `REMEDIATION_VERIFIED` | Independent verification record/reference required |
| `REMEDIATION_VERIFIED` | `INCIDENT_RESOLVED` | Resolution summary/verification reference required |
| `INCIDENT_RESOLVED` | `INCIDENT_CLOSED` | Authorised human closure decision; closure basis recorded |
| `INCIDENT_CLOSED` | `REOPENED` | Authorised human actor; reason required; preserves all prior history and creates new cycle |
| `REOPENED` | `INVESTIGATION_INITIATED` | New cycle with preserved prior records; no history mutation |

Any transition not listed is rejected with a deterministic error. The matrix may be refined during
design review only with founder approval before implementation.

### 4.2 Included

- Forward migration (next free timestamp after the implementation baseline, proposed name
  `YYYYMMDDHHMMSS_security_add_workflow_foundation.sql`):
  - `security.incidents`: incident reference, current state, truthful status/severity/classification
    fields (per P-08), optional `case_id` link to `admin.cases`, linked event/evidence refs and
    investigation run/report/review references, cycle metadata, created/updated actor and timestamps,
    append-only constraints as applicable, forced RLS and least-privilege grants.
  - `security.workflow_transitions`: append-only immutable transition history with from/to state,
    actor type (`user`/`system`) and actor id, reason, report/review/verification references,
    validation result, correlation id, created_at; update/delete/truncate guards; forced RLS.
  - Optional append-only human decision/escalation record if needed by P-07; exact schema to be
    settled in design review with the database-reviewer and security-auditor.
  - Actor-bound definer function(s) enforcing `platform.current_user_id()`, required capabilities,
    valid state matrix, evidence/report/review preconditions, bounded cycles, mandatory escalation,
    closure/reopen authority and immutable transition append. No direct table writes for
    `hivorr_api`/`hivorr_worker`; `hivorr_readonly` no access.
  - New capability `admin.security.workflow` (P-06) seeded to founder and governance_admin only.
- `server/src/modules/security/workflow.ts` (or equivalent in the `security` module): pure state
  matrix, transition validation, deterministic review-decision mapping, bounded-cycle derivation,
  semantic helpers and error codes. No AI provider or model usage.
- Service/controller/contracts/OpenAPI/client for the approved internal API (Section 6), including
  audit and rate limiting consistent with existing HSI endpoints.
- Tests:
  - exhaustive transition matrix (allowed and denied pairs), invalid/unknown state rejection;
  - capability denial (`admin.security.workflow`, companion `admin.security.read`, investigate/review
    boundaries), actor binding, separation/dual-control if approved, RLS/grants/immutability/truncate;
  - report/review binding: latest/validated report, exact review-decision mapping, stale report,
    terminal decision, no manual override of derived transitions;
  - cycle exhaustion and escalation (3 rounds), rejection escalation, reopen preserving history,
    closure/reopen authority, no closure from notification/issue state, no history mutation;
  - service/controller error mapping, pagination/ordering, audit entries, rate limiting;
  - OpenAPI contract/route coverage/audience/workspace contract updates;
  - DB migration assertions in `scripts/test-db-migrations.mjs` and schema baseline regeneration.
- Documentation updates: `OPERATIONS-RUNBOOK.md`, `ARCHITECTURE.md` HSI section, `IDENTITY-REGISTRY.md`
  status where applicable, execution record `HSI-006.md`, and task status.

### 4.3 Excluded

No external AI model/provider calls or credentials, no prompt execution, no model
selection/routing/cost runtime, no agent orchestration/execution engine, no live OGBON/OYE/ORACLE
invocation, no ORACLE/Telegram notification or delivery records, no GitHub issue creation/writes,
no Control Room UI/Attack Watch, no automated blocking/firewall/WAF action, no retention deletion or
legal-hold release, no production changes, no modification of Phase 2-5 immutable records except
creating referencing workflow transitions through approved functions, and no Phase 7+ implementation.

## 5. Dependencies

- **Task dependencies:** HSI-002, HSI-003, HSI-004, HSI-005 all merged to `staging` before the Phase 6
  branch is created; Phase 6 branch must be rebased on current `staging` and the migration timestamp
  allocated after checking existing migrations.
- **Evidence rule:** dependency satisfaction is evidenced by merged PRs/commits and linked
  migration/schema baseline, not status sentences.
- **Decisions:** Section 3 parameters P-01 to P-10 require explicit founder approval; Phase 7
  (GitHub writes), Phase 8 (ORACLE notifications) and Phase 9 (Control Room UI) are separate tasks.
- **Operational pre-condition:** staging/production migration ordering with `expected_pending` and
  post-deploy definer/trigger ownership probe follow the existing HSI runbook pattern.

## 6. Proposed API surface (control-only; exact shape to be design-reviewed)

All endpoints require an authenticated internal control actor; reads require `admin.security.read`;
writes require the applicable capability plus `admin.security.read`; every read/write is audited and
writes are bounded/rate-limited. No endpoint accepts an AI/model instruction or arbitrary state
payload without validation.

- `GET /v1/control/security/incidents` - bounded cursor/state listing.
- `POST /v1/control/security/incidents` - create incident record (`admin.security.workflow`); links
  existing event/evidence/case refs.
- `GET /v1/control/security/incidents/{id}` - incident detail with current state and references.
- `GET /v1/control/security/incidents/{id}/transitions` - append-only transition history, ordered.
- `POST /v1/control/security/incidents/{id}/transitions` - request an allowed transition
  (`admin.security.workflow`, or capability derived from the transition type as approved); body
  names target state, reason, and required report/review/verification references; rejected invalid
  transitions fail closed with deterministic error mapping.

No endpoint is added for notification, GitHub issue creation, evidence download/deletion, blocking
action or UI.

## 7. Existing components and reusability

| Component | Use or reason not reused |
|---|---|
| `security.investigation_runs` / `investigation_reports` / `investigation_reviews` | Read-only references and deterministic decision/cycle derivation; do not mutate or duplicate them. |
| `security.events` / `evidence` / `evidence_access` / `defensive_rules` / `defensive_actions` | Read-only evidence/event references; no changes to Phase 2/3 data or behaviour. |
| `admin.cases` (`security_incident`/`investigation` case types) | Optional governance link only; do not duplicate case approvals/findings or allow generic case closure to close security incidents without Phase 6 controls. |
| `server/src/modules/security/review.ts` and `security.service.ts` | Reuse decision constants/error/validation patterns; extend service with workflow methods without changing Phase 4/5 behaviour. |
| `server/src/api/security.controller.ts`, `contracts/schemas.ts`, `operations.ts` | Reuse control-only routing, capability checks, audit, rate limiting and OpenAPI patterns. |
| `platform.audit_log`, `admin` governance/approval spine | Reuse audit append and approval patterns where approved; do not introduce a parallel general case system. |
| `scripts/test-db-migrations.mjs`, `supabase/schema-baseline.txt`, OpenAPI generators | Extend Phase 2-5 DB assertions and regenerate contract/schema baseline consistently. |

## 8. Expected affected files

- New forward migration for the `security` workflow lifecycle tables/functions/capability and
  corresponding migration references/tests.
- `server/src/modules/security/` (workflow helpers, service methods, exports), `server/src/api/security.controller.ts`, contracts/schemas/OpenAPI operations.
- `openapi/openapi.json`, `packages/api-client/src/index.ts`, `supabase/schema-baseline.txt` (regenerated).
- Tests (new Phase 6 unit/DB/controller/contract tests; existing security/OpenAPI/workspace tests as needed) and `scripts/test-db-migrations.mjs`.
- `documents/Engineering-Execution/Hivorr-Security-Intelligence/OPERATIONS-RUNBOOK.md`, `ARCHITECTURE.md` HSI section, `IDENTITY-REGISTRY.md` if status changes, new execution record `HSI-006.md`, and this task document status.
- Capability definitions/tests (`packages/shared/src/capabilities.ts`, `server/src/domain/capabilities.ts`, `tests/workspace-contracts.test.ts`) if `admin.security.workflow` is approved.

## 9. Acceptance criteria

- Incident lifecycle states and transition matrix (P-02/P-03) are enforced identically at service and
  database boundaries; every accepted transition appends exactly one immutable history row and
  there is no mutation path without a transition record.
- Review decisions deterministically drive the review-related states; manual override, stale report
  use, cycle-limit bypass, missing evidence/report, skipped rejection escalation and invalid
  closure/reopen are rejected with deterministic errors.
- Every state mutation is actor-bound to an authenticated control user with the approved capability;
  unauthorised actors/roles, direct table writes, update/delete/truncate and RLS bypass fail closed.
- Escalation, closure, reopen and (if approved) dual-control paths are tested for allowed and denied
  cases; prior history is preserved across reopen.
- No AI provider/model call, notification, GitHub write, UI, blocking action, retention deletion or
  production change exists in the diff.
- OpenAPI/client/schema baseline are consistent; targeted and full verification pass; documentation
  and execution record updated.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Approved parameters P-01 to P-10 implemented within Phase 6 internal scope | Approved parameter record and execution record/diff |
| DoD-02 | DB/unit/API/contract/OpenAPI tests and full verification pass (targeted and full scope recorded) | Command output and execution record |
| DoD-03 | Independent specialists (`code-reviewer`, `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer`) complete initial, second and final review; no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; `MEDIUM` corrected or founder-accepted with rationale; every confirmed defect correction has fail-before/pass-after regression evidence | Review reports, verdicts bound to final revision, condition/finding dispositions and regression evidence |
| DoD-04 | Execution record, specialist selection/assignment evidence, condition dispositions, final verification evidence, tracker and task status updated; explicit founder completion approval recorded before `COMPLETED`/merge | Links and approval reference |

## 11. Testing and verification requirements

- Exhaustive allowed/denied transition matrix tests at pure helper, service and DB levels.
- DB tests: RLS, grants, actor binding, append-only transition guards, update/delete/truncate
  guards, definer ownership/setting checks, report/review reference validation, cycle/escalation,
  terminal states, reopen history, concurrency/idempotency behaviour where applicable.
- Service/controller tests: capability and companion read enforcement, error mapping, audit log
  entries, rate limiting, pagination/ordering, strict body rejection of extra/unknown fields.
- Contract tests: OpenAPI generation/route coverage/audience/workspace contract updates.
- `pnpm format`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations`, `pnpm typecheck`,
  targeted tests, `pnpm test:db` on disposable PostgreSQL 17, schema baseline verification, and full
  `pnpm verify` on the final rebased revision.
- Record actual results, skips, pre-existing failures and limitations in the execution record; do
  not claim unattested staging/production verification.

## 12. Security and regression considerations

- **Lifecycle integrity:** invalid transitions, manual review-decision override, skipped escalation,
  cycle-limit bypass, premature closure, closure from external/notification state and history
  mutation are the primary abuse cases; all must fail closed and be covered by negative tests.
- **Authorisation:** new capability and companion read checks must be enforced at controller,
  service and DB definer boundaries; no self-approval/dual-control bypass; `hivorr_api` gets only
  approved select/execute grants and no write tables; `hivorr_worker`/`hivorr_readonly` remain
  without access unless explicitly approved.
- **Data minimisation/immutability:** reasons and references must be bounded and reject secret-like
  values; never store credentials, raw evidence payloads or sensitive PII; append-only history and
  prior Phase 4/5 records must remain unchanged.
- **No hidden authority:** no AI/model output, notification or external issue state may advance a
  security incident state or close an incident. Deterministic code and authorised humans only.
- **Rollback/conditions:** apply migration before deploying API code using new endpoints; post-merge
  verify definer/trigger ownership and migration history on staging; production rollout follows the
  separate approved migration/rollout process.

## 13. Independent specialist review requirements

- `code-reviewer`: mandatory end-to-end diff review (state machine, service/controller, DB
  functions, tests, contracts).
- `architecture-reviewer`: lifecycle design vs Phase 1 assessment, `admin.cases` reuse boundary,
  Phase 4/5 integration, API/module boundaries.
- `security-auditor`: authorisation, escalation/closure abuse cases, separation/dual control,
  immutability, data minimisation and no-hidden-authority guarantees.
- `database-reviewer`: migration, constraints, RLS, grants, definer functions, append-only guards,
  concurrency/idempotency and schema baseline.
- `test-reviewer`: matrix/negative test adequacy, DB/service/contract coverage, regression evidence.
- `devops-platform-engineer`: migration ordering, staging/post-merge verification and rollout
  conditions.
- `ai-systems-reviewer` not selected because no AI provider/model/prompt/orchestration path is in
  scope; any later task adding invocation/orchestration must select it.
- Follow the sequential protocol: implementation, verification, independent reviews, remediation,
  mandatory second reviews, founder completion approval before `COMPLETED`/merge.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` - founder completion approval recorded 1 January 2027; merged to `staging` via PR #509 at `7f66f6c` (2 January 2027) |
| **Execution date** | 1 January 2027 |
| **Execution record** | to be created at `execution-records/HSI-006.md` |
| **Specialist review completion** | not started |
| **Specialist verdicts** | not started |
| **Conditions / dispositions** | none yet |
| **Accepted residual risks** | none yet |
| **Founder approval** | work package/parameters P-01 to P-10 approved 1 January 2027 and completion approval granted 1 January 2027 (`FOUNDER-HSI-006-2027-01-01`), including acceptance of recorded residual LOW/INFO items for staging merge |
| **Blocked by** | none |
| **Notes** | Implementation complete on `feat/hsi-phase-6-workflow-foundation` (final code revision `0dfffd2`; migration `20270101000300_security_add_workflow_foundation.sql`; 152-migration baseline). See `execution-records/HSI-006.md` for verification and review dispositions; residual LOW/INFO items are presented for founder acceptance in completion approval. Phase 7 (GitHub writes), Phase 8 (ORACLE/Telegram notifications) and Phase 9 (Control Room UI) remain separately authorised. |
