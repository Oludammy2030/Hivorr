# EP-04-064 — Financial Systems Reviewer specialist agent

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-064` |
| **Task title** | Financial Systems Reviewer specialist agent |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — new independent specialist review configuration; no application code, dependency, database, financial rule, production authority or permission widening |
| **Execution order** | 33 of 33 |
| **Governing plan** | EP-04 phase plan §10, Stage G |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |
| **Risk level** | standard (governance/agent configuration; no runtime financial logic, application code or production access) |
| **Selected specialists** | `code-reviewer` (always); `architecture-reviewer`; `security-auditor`; `test-reviewer` |
| **Selection rationale** | `code-reviewer` is mandatory for every implementation task and checks document/config correctness and consistency with existing specialist conventions. `architecture-reviewer` is relevant because the new specialist is integrated into Hivorr's governance and review-team structure and must not duplicate or conflict with existing specialist responsibilities. `security-auditor` is relevant because the agent's read-only permissions, no-production-access boundary, unrestricted-financial-operations prohibition and safe verification constraints must be preserved. `test-reviewer` is relevant because the required OpenCode registration/permission checks and controlled read-only smoke-test evidence must be verifiable and honestly distinguished from static inspection. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope (files, requirements, risk context, revision/diff) | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Mandatory independent review of `.opencode/agents/financial-systems-reviewer.md`, phase-plan allocation, task document, execution record and tracker changes against R-01–R-11 and DoD-01–DoD-04; verify frontmatter, formatting conventions, no edits to existing four agents, no app code/dependency changes, approved protocol v1.1 compliance and evidence honesty. | n/a (requirements are fully stated by founder task) |
| `architecture-reviewer` | Review whether the financial-systems reviewer role is coherent and non-duplicative within Hivorr's existing specialist team and governance structure; verify it coordinates through the main agent with `security-auditor`, `database-reviewer` (when registered), `architecture-reviewer`, `test-reviewer` and `code-reviewer` without assuming peer-to-peer validation. | n/a |
| `security-auditor` | Review permission/independence boundaries: `mode: subagent`, `steps: 30`, `edit: deny`, `shell: ask`, no direct implementation authority, no independent production access, no unrestricted financial operations, no permanent shell approvals, no financial/database/config modifications, safe read-only verification boundaries and no weakening of existing specialist security controls. | n/a |
| `test-reviewer` | Review verification and evidence quality: frontmatter/file verification, OpenCode registration and effective-permission evidence, controlled read-only smoke test producing a structured financial-systems review, proof of no application-file modification or unnecessary privilege request, `docs:check`, and accurate recording of static-only evidence and limitations. | n/a |

Planning consultations are advisory records and never substitute for post-implementation independent review.

## 2. Objective

Create Hivorr's independent read-only `financial-systems-reviewer` specialist subagent at `.opencode/agents/financial-systems-reviewer.md`, following the existing registered-agent conventions, and verify its OpenCode registration, effective permissions, read-only structured review capability and compliance with the approved Sequential Phase Execution Protocol v1.1.

## 3. Background and requirements

Create a specialised financial systems engineering and independent review agent for Hivorr. The existing four registered specialists are `code-reviewer`, `security-auditor`, `architecture-reviewer` and `test-reviewer`; this task adds one new specialist without modifying them, implementing the Agent Governance Layer or changing application code/dependencies. Task ID `EP-04-064` is allocated through the approved EP-04 phase plan register (Stage G block `060`–`069`, next free identifier).

| ID | Requirement | Source |
|---|---|---|
| R-01 | Create `.opencode/agents/financial-systems-reviewer.md` with exact frontmatter conventions: `description`, `mode: subagent`, `steps: 30`, `permissions` with `edit` `deny` for `*` and `shell` `ask` for `*`; heading/body format consistent with existing registered agents. | Founder task §§4, 7; existing `.opencode/agents/*.md` |
| R-02 | Mission covers correctness, integrity, reliability, security and scalability of financial systems: digital wallets/balances, double-entry accounting/ledger, payment collection/disbursement, escrow and milestone payments, virtual accounts/provider integrations, deposits/withdrawals/transfers, refunds/reversals/chargebacks, settlement/reconciliation, idempotency/duplicate prevention, concurrent transactions/race conditions, fraud prevention, limits/financial controls, reporting/auditability, currency precision/rounding, retention/regulatory considerations and failure recovery/transaction consistency. | Founder task §1 |
| R-03 | Hivorr-specific responsibilities cover customers/buyers, sellers/merchants, professional service providers, errand providers, logistics partners, staff/authorised administrators and internal wallet/financial operations; recognise internal escrow/milestone logic even without native provider escrow APIs; examine cross-ecosystem transaction consistency. | Founder task §2 |
| R-04 | Review responsibilities cover financial requirements/designs, ledger/wallet implementations, payment integrations, escrow/settlement, refunds/reversals, database transaction integrity, financial API endpoints, financial tests/edge cases, reconciliation/audit mechanisms and financial incident recovery; special attention to money creation/loss, balance errors, duplicate entries, unbalanced ledger entries, unauthorised withdrawals, double spending, race conditions, incorrect escrow releases, incomplete refunds, settlement mismatches and privilege escalation. | Founder task §3 |
| R-05 | Preserve independence/permissions: `mode: subagent`, `edit: deny`, `shell: ask`, no direct implementation authority, no independent production access, no unrestricted financial operations, no permanent shell approvals; never modify application code, dependencies, database records or financial configurations. | Founder task §4; protocol v1.1 §5 |
| R-06 | Reporting standards: every review contains review objective/scope, files/components examined, financial assumptions, findings and evidence, severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFORMATIONAL`; protocol §6 `BLOCKING` also available), financial impact and exploitation/failure scenario, recommended remediation, outstanding uncertainties and verdict (`PASS`, `PASS WITH CONDITIONS`, `FAIL`); never report a financial vulnerability as confirmed without sufficient evidence; distinguish confirmed defects from potential risks and design recommendations. | Founder task §5; protocol v1.1 §§6–7 |
| R-07 | Independence/collaboration: cooperate through main-agent delegation; never assume another specialist validated conclusions; coordinate with `security-auditor` (financial cybersecurity), `database-reviewer` (data integrity, when registered), `architecture-reviewer` (system architecture) and `test-reviewer` (financial testing); retain independent judgement. | Founder task §6 |
| R-08 | Do not modify existing four specialist agents; do not create any other new agent; do not implement Agent Governance Layer; do not modify application source or dependencies; stop after reporting and await founder approval. | Founder task §§7, 9 |
| R-09 | Verification: (1) verify agent file/frontmatter, (2) confirm OpenCode registers it as subagent, (3) verify effective permissions, (4) conduct controlled read-only smoke test using existing Hivorr financial documentation/code, (5) confirm structured financial systems review output, (6) confirm no application file modification or unnecessary privilege request. | Founder task §8 |
| R-10 | Use existing task implementation structure under approved protocol v1.1: allocate ID through task register/plan, create task document and execution record, record evidence in tracker/overview and pass governance checks. | Founder task §§9; protocol v1.1 §§3, 11; EES §8.1 |
| R-11 | Record all changes and verification evidence; existing four agents unchanged; no application source/dependency/protocol modifications; report and await explicit founder approval before `COMPLETED`. | Founder task §§9; protocol v1.1 §§10–12 |

## 4. Scope and exclusions

### 4.1 Included

- Create `.opencode/agents/financial-systems-reviewer.md` with complete financial-systems mission, Hivorr-specific responsibilities, review scope, read-only permissions, reporting standards, verdict rules and collaboration boundaries.
- Allocate `EP-04-064` in the EP-04 phase plan Stage G and add the task implementation document, execution record, tracker and phase-overview entries.
- Verification evidence: file/frontmatter inspection, `opencode debug agents` registration/effective-permission check, controlled static read-only smoke test by the new specialist on existing financial specification/code, unchanged file-hash evidence, `pnpm docs:check` and targeted Git diff check for tracked files.
- Independent review by the four selected specialists, remediation of valid findings and second review where required.

### 4.2 Excluded

- Any modification to existing specialist agent files (`.opencode/agents/code-reviewer.md`, `security-auditor.md`, `architecture-reviewer.md`, `test-reviewer.md`).
- Creating any additional agent or implementing the Agent Governance Layer.
- Modifying the Sequential Phase Execution Protocol, governance instructions, application source, tests, dependencies, database records, migrations, financial configurations, environment/secrets or production/Cloudflare resources.
- Any change to financial rules, ledger/wallet logic, payment provider integration or production access.
- Marking the task `COMPLETED`, self-approving or beginning follow-on work without founder approval.
- Modifying `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md`, `AGENTS.md`, standards or templates to add the fifth specialist to the mandatory four-specialist review team, risk-based matrix or completion gates. The new specialist is an additional reviewer selectable under protocol §17's "may add reviewers" provision; it does not replace any §17-required specialist. Formal integration into those governance documents requires a separate founder-approved governance revision.

## 5. Dependencies

- **Task dependencies:** `EP-04-001` (phase entry/register); approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing four registered specialist agents as convention references.
- **Decisions:** none `[OPEN]`; no fee/escrow/financial rule changed.
- **Evidence rule:** a dependency is satisfied only by a linked artefact, not a status sentence.

## 6. Implementation plan

1. Read this task document, the approved protocol v1.1, existing specialist agent files and task documentation conventions.
2. Allocate `EP-04-064` in the EP-04 phase plan §10 Stage G and create this task document and execution record.
3. Create `.opencode/agents/financial-systems-reviewer.md` following exact existing frontmatter/formatting conventions and covering all required mission, Hivorr-specific, review, permission, reporting and collaboration responsibilities.
4. Verify file/frontmatter and existing four agents untouched; run OpenCode agent registration/permission check.
5. Run the controlled read-only smoke test using existing Hivorr financial documentation/code; confirm structured output and no file modifications or privilege requests.
6. Update execution record, tracker, overview and task status; run governance checks.
7. Request independent specialist reviews, remediate valid findings, obtain second reviews where required, perform final verification and report to the founder.

## 7. Existing components and reusability

| Component | Use or reason not reused |
|---|---|
| `.opencode/agents/code-reviewer.md`, `security-auditor.md`, `architecture-reviewer.md`, `test-reviewer.md` | Reused as the authoritative frontmatter, heading, permission, reporting and collaboration conventions; not modified. |
| `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` | Governing protocol v1.1; followed for task documentation, risk-based specialist selection, report format, severity/verdict rules and founder approval; not modified. |
| `documents/Task-Implementation/TASK_TEMPLATE.md` / `EXECUTION_RECORD_TEMPLATE.md` | Applied to this task's documentation structure; no new template created. |
| `documents/Engineering-Execution/EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md`, `server/src/domain/ep04-split.ts` | Existing financial specification and pure split implementation used as the read-only smoke-test target; not modified. |
| `opencode debug agents` | Existing OpenCode CLI capability used to verify registration and effective permissions; no new tooling/dependency added. |

## 8. Expected affected files

- `.opencode/agents/financial-systems-reviewer.md` — new specialist agent configuration.
- `documents/Engineering-Execution/Engineering-Phase-Plan/EP-04 — Three-Party Commerce Orchestration Engine.md` — allocate `EP-04-064` heading and Stage G roadmap note.
- `documents/Task-Implementation/EP-04/tasks/EP-04-064 — Financial Systems Reviewer specialist agent.md` — this task document.
- `documents/Task-Implementation/EP-04/execution-records/EP-04-064.md` — execution/verification evidence.
- `documents/Task-Implementation/EP-04/PHASE_EXECUTION_TRACKER.md` — task row, status history and §6.1 register entry.
- `documents/Task-Implementation/EP-04/PHASE_OVERVIEW.md` — task count/status summary and task-table entry.

## 9. Acceptance criteria

- `.opencode/agents/financial-systems-reviewer.md` exists with the exact required frontmatter and covers all founder-specified financial mission, Hivorr-specific, review, independence/permission, reporting and collaboration requirements.
- OpenCode lists `financial-systems-reviewer` as a non-hidden `subagent` with `steps: 30`, effective `edit` deny and `shell` ask permissions.
- Existing four specialist agent files are unchanged and no other agent is created.
- Controlled read-only smoke test on existing financial spec/code produces a structured financial-systems review containing task/scope, files/components, financial assumptions, findings/evidence, severity, impact/scenario, remediation/verification, uncertainties and a scoped verdict; no files are modified and no shell/privilege is requested or used.
- `EP-04-064` is registered in the EP-04 plan and task implementation structure; `pnpm docs:check` passes; execution record/tracker/overview are consistent.
- Independent specialist reviews complete with no unresolved `BLOCKING`/`CRITICAL`/`HIGH` findings; required second reviews passed; task remains `REQUIRES_REVIEW` pending explicit founder approval.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | `financial-systems-reviewer` agent file created with exact frontmatter/conventions and complete required financial-systems content; existing four agent files unchanged; no other new agent or Agent Governance Layer created; no application source/dependencies modified. | Agent file content, frontmatter/static check, file timestamps/hashes, Git status/diff record |
| DoD-02 | OpenCode registers the specialist as a `subagent` with effective `edit: deny` and `shell: ask`; controlled read-only smoke test produces a structured financial-systems review without modifying application files or requesting unnecessary privileges. | `opencode debug agents` output extract/permission table, smoke-test report, before/after hashes, smoke-test request/output record |
| DoD-03 | All required specialists completed independent review with recorded scoped verdicts bound to final revision; no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; `MEDIUM` corrected or explicitly founder-accepted with rationale/residual risk; `LOW`/`INFORMATIONAL` recorded; required second reviews passed (or recorded `not required` per protocol §9); conditions resolved/re-reviewed or only `MEDIUM`/non-blocking founder-accepted. | Specialist reports, verdicts, dispositions, regression-test/check evidence and residual-risk references |
| DoD-04 | Execution record, specialist selection/assignment evidence, condition dispositions, final verification evidence, tracker/plan/overview and task status updated; `pnpm docs:check` passes; explicit founder approval recorded before `COMPLETED` (founder-approval condition confirmed after approval). | Links, command output and approval reference |

## 11. Testing and verification requirements

- Static verify existing agent conventions and new file frontmatter/structure.
- `opencode debug agents` registration/effective-permission verification.
- Controlled static read-only smoke test using `.opencode/agents/financial-systems-reviewer.md` on `documents/Engineering-Execution/EP-04-DISPATCH-PRICING-SPLIT-SPECIFICATION.md` and `server/src/domain/ep04-split.ts`; preserve full request/report/tool-call evidence and confirm structured report, no file changes and no unnecessary privilege requests.
- `pnpm docs:check` (work-package ID/plan membership gate only; it does not validate agent frontmatter, registration, evidence fields or tracker/overview counts, which are verified separately); `git diff --check` for tracked modified files; inspect `git status`, branch/HEAD and relevant scope evidence.
- `pnpm typecheck` and `pnpm lint` run and recorded honestly (baseline results included even though no application code changed).
- Record actual results, limitations and static-only evidence honestly in the execution record; application tests are not required because no application source/dependencies changed.

## 12. Security and regression considerations

- The agent is read-only with `edit: deny`, `shell: ask`, no production access, no unrestricted financial operations and no permanent shell approvals; it must not modify application code, dependencies, database records or financial configurations.
- Existing four specialist agents and their permissions must remain unchanged; no privilege widening or authority creation.
- Smoke test must not execute financial operations or modify application files; before/after hashes and static inspection confirm read-only behaviour.
- No application source, tests, dependencies, database, financial rule or environment/secrets changes; regression risk limited to documentation/task-register consistency and agent registration.
- The new specialist's existing smoke-test findings are observations on pre-existing financial documentation/code, not defects introduced by this task; they are reported as smoke-test output only and do not authorise changes to those files.
- Governance integration limitation: `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` §4/§16/§17, `AGENTS.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` §10.6 and templates still enumerate the four-specialist review team. The new specialist is an additional reviewer selectable under protocol §17 "may add reviewers"; it does not replace any required specialist. Integrating it into those governance documents requires a separate founder-approved revision, recorded for founder disposition at approval.
- `pnpm docs:check` enforces work-package identifier/plan membership only; agent frontmatter, registration, effective permissions, hashes, smoke-test evidence and tracker/overview consistency are verified separately and recorded in the execution record.

## 13. Independent specialist review requirements

- Mandatory independent review by `code-reviewer`, plus `architecture-reviewer`, `security-auditor` and `test-reviewer` selected per protocol §17 for AI/agent integration and security-boundary governance (rationale in §1).
- Reviews are static/read-only unless a specific command is authorised; report fields follow protocol §6 and v1.1 format (task ID, revision/scope, files/components inspected, requirements, execution mode/commands, evidence, findings with six-class classification, scenario/impact, correction, verification, confidence/status, limitations and one verdict).
- Unresolved `BLOCKING`/`CRITICAL`/`HIGH` prevent completion and cannot be founder-accepted; `MEDIUM` requires correction or explicit founder acceptance with rationale/residual risk; `LOW`/`INFORMATIONAL` recorded and handled by relevance.
- Correct confirmed findings, add/update verification evidence where applicable, and obtain required second reviews from relevant specialists before final verification and founder approval.
- Governance integration limitation — founder disposition recorded 2026-12-25 (`FOUNDER-EP-04-064-2026-12-25`): `financial-systems-reviewer` is approved as an additional registered reviewer selectable under Protocol v1.1 §17 "may add reviewers"; it does not replace any §17-required specialist or alter the mandatory four-specialist gates. Modification of Protocol v1.1, `AGENTS.md`, engineering standards or governance templates to formally incorporate the fifth specialist into mandatory governance requirements was **NOT APPROVED YET**; the four-specialist mandatory structure remains unchanged for now, and the outstanding governance-integration limitation remains documented for consideration during the future Agent Governance Layer design. No protocol/governance-document change is made in this task.
- `pnpm docs:check` validates work-package identifier/plan membership only (5 plans, 152 IDs); it does not validate agent frontmatter, registration, evidence content or tracker/overview counts, which are checked separately. Application tests are not required (no app source/dependency change); `pnpm typecheck` and `pnpm lint` results are recorded in the execution record.
- The main agent must not self-approve; specialist edit permissions remain denied and shell approval-based.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-25 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-064.md` |
| **Specialist review completion** | All four selected specialists completed initial reviews, second reviews and focused re-verification; focused re-verification verdict **PASS** for all four |
| **Specialist verdicts** | Initial: `code-reviewer` PASS WITH CONDITIONS (FSR-01/FSR-02 MEDIUM; FSR-03 LOW; FSR-04–06 INFO); `architecture-reviewer` PASS WITH CONDITIONS (AR-01 MEDIUM; AR-04 LOW; AR-02/03 INFO); `security-auditor` PASS (EP-04-064-SEC-01 INFO); `test-reviewer` FAIL (TR-01 BLOCKING, TR-02 HIGH, TR-03 MEDIUM, TR-04–06 LOW). Second reviews: all four PASS WITH CONDITIONS on record-synchronization conditions (FSR2/C2/SEC2/SR), corrections applied. Focused re-verification: **PASS** for `code-reviewer`, `architecture-reviewer`, `security-auditor` and `test-reviewer` |
| **Conditions / dispositions** | Initial and second-review findings dispositioned/remediated in execution record §9/§10: FSR-01/02/AR-01/TR-01/02/03 corrected or limitation recorded; LOW/INFO recorded/handled; record-synchronization conditions corrected and re-verified PASS. Founder disposition 2026-12-25: approved as additional reviewer under Protocol v1.1 §17; four-specialist mandatory structure remains unchanged for now; formal protocol/AGENTS/standards/template incorporation NOT APPROVED YET and documented for future Agent Governance Layer design |
| **Accepted residual risks** | none; governance-integration limitation remains documented for future Agent Governance Layer consideration per founder disposition |
| **Founder approval** | `APPROVED` — 2026-12-25 — `FOUNDER-EP-04-064-2026-12-25` — approved creation/registration, verified read-only permissions/review results and availability as additional specialist reviewer under Protocol v1.1; formal governance incorporation not approved yet |
| **Blocked by** | none |
| **Notes** | Specialist agent file created; OpenCode registration/effective permissions verified; controlled static read-only smoke test produced a structured financial-systems review with full request/tool-log/report preserved; existing four agents unchanged; `pnpm docs:check` PASS (5 plans, 152 IDs; work-package gate only); `pnpm typecheck` PASS; `pnpm lint` PASS (20 known baseline, 0 new, 0 stale); tracker/task/record statuses synchronized; focused re-verification PASS for all four; founder approval recorded and task marked `COMPLETED` 2026-12-25 after approval records synchronized. |
