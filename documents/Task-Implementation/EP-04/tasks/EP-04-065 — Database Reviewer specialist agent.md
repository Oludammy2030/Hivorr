# EP-04-065 — Database Reviewer specialist agent

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-065` |
| **Task title** | Database Reviewer specialist agent |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — new independent specialist review configuration; no application code, dependency, database schema/records, financial rule, production authority or permission widening |
| **Execution order** | 34 of 34 |
| **Governing plan** | EP-04 phase plan §10, Stage G |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |
| **Risk level** | standard (governance/agent configuration; no runtime database logic, schema/migration execution, application code or production access) |
| **Selected specialists** | `code-reviewer` (mandatory); `architecture-reviewer`; `security-auditor`; `test-reviewer`; `financial-systems-reviewer` (additional reviewer under Protocol v1.1 §17, founder-approved 2026-12-25) |
| **Selection rationale** | `code-reviewer` is mandatory for every implementation task and checks agent/document correctness and conventions. `architecture-reviewer` is relevant for database architecture/domain boundaries and ensuring the role fits Hivorr's specialist team and governance model. `security-auditor` is relevant for database security/access-control/production-access boundaries and specialist permission controls. `test-reviewer` is relevant for verification evidence: registration, effective permissions, controlled read-only smoke test, unchanged files/database/config and structured review output. `financial-systems-reviewer` is selected as an additional specialist reviewer under Protocol v1.1 §17 because the role explicitly covers financial data consistency (wallet balances, immutable ledger entries, escrow and settlement records) and must coordinate with financial-systems-reviewer; it does not replace any mandatory four-specialist reviewer. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope (files, requirements, risk context, revision/diff) | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Mandatory independent review of `.opencode/agents/database-reviewer.md`, phase-plan allocation, task document, execution record, tracker/overview changes against R-01–R-11 and DoD-01–DoD-04; verify frontmatter, formatting conventions, explicit permission controls, no existing agent changes, no application/dependency/database changes and evidence honesty. | n/a (requirements fully stated by founder task) |
| `architecture-reviewer` | Review coherence/non-duplication of the database reviewer role within Hivorr's specialist team and domain/schema architecture governance; verify collaboration via main agent with architecture-reviewer, security-auditor, financial-systems-reviewer, code-reviewer and test-reviewer; verify no competing protocol and no governance-document changes. | n/a |
| `security-auditor` | Review permission/independence/security boundaries: `mode: subagent`, `steps: 30`, `edit: deny`, `shell: ask`, explicit `browser: deny` and browser-skill `deny`; no app/schema/migration/database-record changes, no production database access, no destructive DB commands, no permanent shell approvals; preserved security/reporting/verdict boundaries. | n/a |
| `test-reviewer` | Review verification/evidence quality: frontmatter/file verification, OpenCode registration/effective permissions, controlled read-only smoke test producing a structured database engineering review, tool-call/no-modification/no-database-access evidence, hashes and status checks, `docs:check`/typecheck/lint evidence and accurate static-only limitations. | n/a |
| `financial-systems-reviewer` | Additional reviewer under §17: verify database-reviewer responsibilities cover financial data consistency (wallet balances, immutable ledger entries, escrow/settlement relationships), collaboration boundary with financial-systems-reviewer and independent judgement; verify role does not weaken financial controls or replace mandatory reviewers. | n/a |

Planning consultations are advisory records and never substitute for post-implementation independent review.

## 2. Objective

Create Hivorr's independent read-only `database-reviewer` specialist subagent at `.opencode/agents/database-reviewer.md` following existing registered-specialist conventions and the founder-specified permission/browser/skill controls, and verify its OpenCode registration, effective permissions, read-only structured database engineering review capability and compliance with approved Sequential Phase Execution Protocol v1.1.

## 3. Background and requirements

Create a specialised database engineering and independent database review agent for Hivorr. The task adds one new specialist without modifying existing agent files, Protocol v1.1, application source/tests/dependencies, database schemas/records, production configuration or implementing the Agent Governance Layer. Task ID `EP-04-065` is allocated through the approved EP-04 phase plan register (Stage G block `060`–`069`, next free identifier after `064`).

| ID | Requirement | Source |
|---|---|---|
| R-01 | Create `.opencode/agents/database-reviewer.md` following existing registered-specialist frontmatter/formatting conventions: `description`, `mode: subagent`, `steps: 30`, `permissions` with `edit` `deny`, `shell` `ask`, `browser` `deny` and browser-skill `deny`. | Founder task §§4, 7; existing `.opencode/agents/*.md` |
| R-02 | Mission covers database correctness, integrity, security, performance, reliability, scalability and maintainability: relational architecture; schema/entity relationships; modelling/normalisation; primary/foreign key integrity; constraints/indexes; migrations/rollback; query optimization/execution plans; transaction management/isolation; concurrency/locking; deadlock prevention/recovery; consistency/integrity; backup/restoration; availability/disaster recovery; retention/archival; security/access control; connection pooling/resources; partitioning/scaling; lifecycle; observability/monitoring. | Founder task §1 |
| R-03 | Hivorr-specific responsibilities cover buyers/customers, sellers/merchants, professional providers, errand providers, logistics partners, staff/authorised administrators, wallets/transactions/financial records, orders/bookings/service requests/fulfilment, identity/KYC records, disputes/refunds/operational records, AI services/agent data; review relationships/ownership/integrity/isolation across domains; pay particular attention to financial data consistency and relationships between wallet balances, immutable ledger entries, escrow records and settlement records. | Founder task §2 |
| R-04 | Specialist review responsibilities cover the 12 listed areas and identify risks including orphaned/duplicate records, incorrect relationships, lost updates, dirty/inconsistent reads, unsafe migrations, missing indexes, excessive query complexity, cross-user/tenant leakage, inconsistent financial records, unrecoverable data loss and uncontrolled schema changes. | Founder task §3 |
| R-05 | Independence/permissions: `mode: subagent`, `edit: deny`, `shell: ask`, `browser: deny`, browser-skill `deny`; must not modify application code, database schemas, execute migrations, change database records, access production databases, run destructive database commands or obtain permanent shell approvals; remains independent read-only reviewer. | Founder task §4; Protocol v1.1 §5 |
| R-06 | Reporting: objective/scope, database technologies/components examined, schema/data-flow observations, evidence-backed findings, severity (`BLOCKING`, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFORMATIONAL`), data integrity/business impact, safe reproduction/verification procedure, remediation, confidence/verification status, outstanding uncertainties, scoped verdict (`PASS`, `PASS WITH CONDITIONS`, `FAIL`); distinguish confirmed defects from potential risks and architectural recommendations. | Founder task §5; Protocol v1.1 §§6–7 |
| R-07 | Collaboration through main-agent delegation with `architecture-reviewer` (database architecture), `security-auditor` (database security), `financial-systems-reviewer` (financial data integrity), `code-reviewer` (implementation quality) and `test-reviewer` (database testing); retain independent judgement and never assume another agent validated findings. | Founder task §6 |
| R-08 | Do not modify existing agent files, Protocol v1.1, application source/tests/dependencies, database schema/records or production configuration; do not implement Agent Governance Layer; do not create another new agent; stop after implementation, verification and reviews awaiting founder approval. | Founder task §§7, 9 |
| R-09 | Verification: file structure/frontmatter; OpenCode subagent registration; effective permissions; controlled read-only smoke test against relevant existing database documentation/code; structured database engineering review; confirm no files, database records or configurations modified; preserve smoke-test/verification evidence. | Founder task §8 |
| R-10 | Allocate through approved EP-04 task register; use existing task documentation/execution-record structure; update tracker/overview consistently; pass governance checks. | Founder task §§8–9; Protocol v1.1 §§3, 11; EES §8.1 |
| R-11 | Obtain required independent specialist reviews; correct valid findings; obtain second review/focused re-verification where needed; report and await explicit founder approval; do not mark `COMPLETED`. | Founder task §9; Protocol v1.1 §§8–12 |

## 4. Scope and exclusions

### 4.1 Included

- Create `.opencode/agents/database-reviewer.md` with complete database engineering mission, Hivorr-specific responsibilities, review scope/risk focus, read-only permissions, reporting/verdict rules and collaboration boundaries.
- Allocate `EP-04-065` in the EP-04 phase plan Stage G and add task document, execution record, tracker and overview entries.
- Verification evidence: file/frontmatter inspection, `opencode debug agents` registration/effective-permission check, controlled static read-only smoke test by the new specialist on existing database migration/database rules documentation, tool-call log/full report preservation, unchanged file hashes/timestamps, docs:check/typecheck/lint evidence.
- Independent reviews by `code-reviewer`, `architecture-reviewer`, `security-auditor`, `test-reviewer` and additional reviewer `financial-systems-reviewer` under §17, remediation and focused re-verification where required.

### 4.2 Excluded

- Any modification to existing agent files (including `financial-systems-reviewer`, `code-reviewer`, `security-auditor`, `architecture-reviewer`, `test-reviewer`).
- Creating any other new agent or implementing the Agent Governance Layer.
- Modifying Protocol v1.1, `AGENTS.md`, standards or templates; modifying application source, tests, dependencies, database schemas/migrations, database records or production configuration; executing migrations/queries against production or destructive commands.
- Any change to financial/system rules or production access.
- Marking the task `COMPLETED`, self-approving or beginning follow-on work without founder approval.

## 5. Dependencies

- **Task dependencies:** `EP-04-001` (phase entry/register); approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing specialist agents as conventions; founder-approved additional reviewer `financial-systems-reviewer` (`FOUNDER-EP-04-064-2026-12-25`) for financial-data-integrity review relevance.
- **Decisions:** none `[OPEN]`; no database schema/rule changed.
- **Evidence rule:** a dependency is satisfied only by a linked artefact, not a status sentence.

## 6. Implementation plan

1. Read task document, approved protocol v1.1, existing agent conventions and relevant database governance rules.
2. Allocate `EP-04-065` in EP-04 plan Stage G; create task doc and execution record.
3. Create `.opencode/agents/database-reviewer.md` with required frontmatter/permissions and complete responsibilities.
4. Verify file/frontmatter and existing agents unchanged; run `opencode debug agents` registration/effective-permission check.
5. Run controlled static read-only smoke test using existing `Database-Migration-and-Supabase-Data-API-Rules.md` and migration `supabase/migrations/20261223000700_logistics_add_assignment.sql`; preserve request/tool-call log/full report and confirm no file/database/config changes.
6. Update execution record, tracker and overview; run checks.
7. Obtain required independent specialist reviews; remediate valid findings; obtain second reviews/focused re-verification; final verification and report to founder.

## 7. Existing components and reusability

| Component | Use or reason not reused |
|---|---|
| `.opencode/agents/code-reviewer.md`, `security-auditor.md`, `architecture-reviewer.md`, `test-reviewer.md`, `financial-systems-reviewer.md` | Authoritative frontmatter/formatting, permission, reporting and collaboration conventions; not modified. |
| `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 | Governing task workflow/report/verdict/review rules; not modified. |
| `documents/Task-Implementation/TASK_TEMPLATE.md` / `EXECUTION_RECORD_TEMPLATE.md` | Applied to task/execution documentation; no new template created. |
| `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md`, `supabase/migrations/20261223000700_logistics_add_assignment.sql` | Existing database governance/migration used as read-only smoke-test target; not modified. |
| `opencode debug agents` / `opencode session export` | Existing OpenCode CLI tools used for registration/permission and session evidence verification; no new dependency. |

## 8. Expected affected files

- `.opencode/agents/database-reviewer.md` — new specialist agent configuration.
- `documents/Engineering-Execution/Engineering-Phase-Plan/EP-04 — Three-Party Commerce Orchestration Engine.md` — allocate `EP-04-065` heading/roadmap note.
- `documents/Task-Implementation/EP-04/tasks/EP-04-065 — Database Reviewer specialist agent.md` — task document.
- `documents/Task-Implementation/EP-04/execution-records/EP-04-065.md` — execution/verification evidence.
- `documents/Task-Implementation/EP-04/PHASE_EXECUTION_TRACKER.md` — task row, status history and §6.1 register entry.
- `documents/Task-Implementation/EP-04/PHASE_OVERVIEW.md` — task count/status summary and task-table entry.

## 9. Acceptance criteria

- `.opencode/agents/database-reviewer.md` exists with required frontmatter (`mode: subagent`, `steps: 30`, edit deny, shell ask, browser deny, browser-skill deny) and complete founder-specified mission/Hivorr/review/permission/reporting/collaboration content.
- OpenCode registers `database-reviewer` as non-hidden `subagent` with effective `edit` deny, `shell` ask, `browser` deny, browser-skill deny.
- Existing agent files are unchanged; no other agent/Agent Governance Layer/application code/tests/dependencies/database schema/records/production config modified.
- Controlled read-only smoke test on existing database rules/migration produces a structured database engineering review with required fields and scoped verdict; no files/database records/configs modified; no unnecessary privilege requests; full evidence preserved.
- `EP-04-065` is allocated/recorded consistently in plan/task/execution record/tracker/overview; `pnpm docs:check` passes; typecheck/lint recorded honestly; independent reviews complete with no unresolved BLOCKING/CRITICAL/HIGH; task remains `REQUIRES_REVIEW` pending explicit founder approval.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Database reviewer agent created with exact frontmatter/required content; existing specialist agents unchanged; no other new agent/AGL; no app source/tests/deps/database schema/records/prod config changes. | Agent file, static/frontmatter checks, hashes/timestamps, status/diff evidence |
| DoD-02 | OpenCode registers database-reviewer as subagent with effective edit deny/shell ask/browser deny/skill browser deny; controlled read-only smoke test produces structured database engineering review without modifying files/database/config or requesting unnecessary privileges. | `opencode debug agents` extract, session tool-call log/request/full report, before/after hashes, docs/checks |
| DoD-03 | All required specialists (`code-reviewer`, `architecture-reviewer`, `security-auditor`, `test-reviewer` + additional `financial-systems-reviewer`) complete independent review with recorded scoped verdicts; no unresolved BLOCKING/CRITICAL/HIGH; MEDIUM corrected/founder-accepted; LOW/INFO recorded; required second reviews/focused re-verification passed; conditions resolved. | Specialist reports, verdicts, dispositions, verification evidence |
| DoD-04 | Execution record, specialist selection/assignment evidence, condition dispositions, final verification evidence, tracker/plan/overview/status updated; docs:check passes; explicit founder approval recorded before `COMPLETED`. | Links, command output and approval reference |

## 11. Testing and verification requirements

- Static verify existing agent conventions and new file frontmatter/structure.
- `opencode debug agents` registration/effective-permission verification.
- Controlled static read-only smoke test using `.opencode/agents/database-reviewer.md` on `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md` and `supabase/migrations/20261223000700_logistics_add_assignment.sql`; preserve full request/report/tool-call evidence; confirm structured database review, no file/database/config changes and no unnecessary privileges.
- `pnpm docs:check` (work-package ID/plan membership only; agent frontmatter/registration/evidence/tracker consistency verified separately); `git diff --check` for tracked modified files; inspect `git status`, branch/HEAD and relevant scope evidence.
- `pnpm typecheck` and `pnpm lint` run and recorded honestly.
- Record actual results, limitations and static-only evidence honestly; application tests are not required because no application source/dependencies changed.

## 12. Security and regression considerations

- Agent is read-only with edit deny, shell ask, browser deny and browser-skill deny; no app code/schema/migration/database-record/production access, no destructive database commands, no permanent shell approvals.
- Five pre-existing agent files remain unchanged (six total agent files including new `database-reviewer.md`); no privilege widening/authority creation.
- Smoke test is static only: no SQL execution, database connection, migration, destructive command or file modification; before/after hashes and session tool-call log confirm.
- No application source, tests, dependencies, database schemas/records, financial/system rules or production config changed; regression risk limited to documentation/task-register consistency and agent registration.
- Smoke-test findings on existing database rules/migration are pre-existing observations, not defects in the new agent; no remediation of those files is authorised by this task. **Routing requirements recorded by founder disposition 2026-12-25:** F-DB-01 HIGH (five SECURITY DEFINER functions in the existing logistics migration) requires a dedicated security investigation; F-DB-02–F-DB-07 are preserved for appropriate technical investigation; the external lint failure (11 new violations in concurrent EP-04-053 work) is preserved, is not attributed to EP-04-065 and unrelated files were not modified. These findings must not be marked fixed or resolved without evidence.
- Governance integration/founder disposition recorded 2026-12-25 (`FOUNDER-EP-04-065-2026-12-25`): database-reviewer is approved as an additional specialist under Protocol v1.1 §17; the existing four-specialist mandatory review structure remains unchanged; modification of Protocol v1.1, `AGENTS.md`, engineering standards or governance templates to formally incorporate the sixth agent into mandatory governance requirements was **NOT APPROVED YET** and remains documented for future Agent Governance Layer consideration.

## 13. Independent specialist review requirements

- Mandatory independent review by `code-reviewer`, plus `architecture-reviewer`, `security-auditor`, `test-reviewer` and additional `financial-systems-reviewer` (founder-approved additional reviewer under §17; rationale in §1).
- Reviews static/read-only unless a command is authorised; report format follows protocol §6 (task ID, revision/scope, files/components, requirements, execution mode/commands, evidence, findings with six-class classification, scenario/impact, correction, verification, confidence/status, limitations, one verdict).
- Unresolved BLOCKING/CRITICAL/HIGH prevent completion and cannot be founder-accepted; MEDIUM requires correction or explicit founder acceptance; LOW/INFO recorded/handled.
- Correct confirmed findings, update evidence where required, and obtain required second reviews/focused re-verification before final verification and founder approval.
- The main agent must not self-approve; specialist edit permissions remain denied and shell approval-based.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-25 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-065.md` |
| **Specialist review completion** | All five selected specialists completed initial reviews, second reviews and focused re-verification; focused re-verification verdict **PASS** for all five |
| **Specialist verdicts** | Initial: `code-reviewer` PASS WITH CONDITIONS (DBR-01 MEDIUM overview; DBR-02 LOW wording); `architecture-reviewer` PASS WITH CONDITIONS (AR-DB-01 MEDIUM same overview; AR-DB-02 LOW R-01–R-12 typo; AR-DB-03/04 INFO); `security-auditor` PASS (SEC-DB-01 LOW tool log; SEC-DB-02/03 INFO); `test-reviewer` PASS WITH CONDITIONS (TR-01 MEDIUM overview; TR-02 LOW wording; TR-03 LOW F-DB-03 erratum; TR-04 INFO); `financial-systems-reviewer` PASS WITH CONDITIONS (FIN-01 LOW wording; FIN-02/03 INFO). Second reviews: `code-reviewer` PASS WITH CONDITIONS (record-sync); `architecture-reviewer` PASS WITH CONDITIONS (record-sync); `security-auditor` PASS (INFO record-sync); `test-reviewer` PASS WITH CONDITIONS (record-sync/docs); `financial-systems-reviewer` PASS WITH CONDITIONS (record-sync), corrections applied. Focused re-verification: **PASS** for all five |
| **Conditions / dispositions** | Initial and second-review findings dispositioned/remediated in execution record §8/§9/§10: overview/records/typo/erratum/tool-log/wording corrections applied and focused re-verified PASS. Founder disposition 2026-12-25: approved as additional specialist under Protocol v1.1 §17; four-specialist mandatory structure unchanged; formal Protocol/AGENTS/standards/templates incorporation NOT APPROVED YET; F-DB-01 HIGH dedicated security investigation, F-DB-02–07 preserved for technical investigation, external lint 11 violations in concurrent EP-04-053 preserved without attribution or unrelated edits; none marked fixed/resolved without evidence |
| **Accepted residual risks** | none; outstanding F-DB observations and external EP-04-053 lint violations preserved/routed separately and must not be marked fixed/resolved without evidence; formal governance integration deferred |
| **Founder approval** | `APPROVED` — 2026-12-25 — `FOUNDER-EP-04-065-2026-12-25` — approved creation/registration, verified read-only permission configuration, independent specialist reviews/focused re-verification and availability as additional specialist under Protocol v1.1 §17; formal governance incorporation NOT APPROVED YET |
| **Blocked by** | none |
| **Notes** | Database reviewer agent created; OpenCode registration/effective permissions verified; controlled static read-only smoke test produced structured database engineering review with full request/raw tool-call/report evidence preserved; five pre-existing agents unchanged (six total including new database-reviewer); `pnpm docs:check` PASS (5 plans, 153 IDs; work-package gate only); `pnpm typecheck` PASS; `pnpm lint` FAILED with 11 new violations in unrelated concurrent EP-04-053 files at 15:55:45 (no EP-04-065 app/test changes; external baseline preserved/routed); initial/second reviews and focused re-verification PASS for all five; founder approval recorded and task marked `COMPLETED` 2026-12-25 after approval records synchronized. |
