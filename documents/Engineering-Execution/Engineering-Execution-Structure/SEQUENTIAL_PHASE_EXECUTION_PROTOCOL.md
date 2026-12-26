# Hivorr — Sequential Phase Execution Protocol

| Field | Value |
| --- | --- |
| **Document** | `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` |
| **Version** | 1.1 — four-specialist governance integration |
| **Date** | 25 December 2026 |
| **Status** | **APPROVED — 25 December 2026.** Binding. |
| **Owner** | Founder (AfriNova) for approval; Architect for technical content. |
| **Approved** | v1.0 approved by Founder (AfriNova), 25 December 2026 following independent review `GOVERNANCE-UPGRADE-2026-12-25`. v1.1 approved by Founder (AfriNova), 25 December 2026 — explicit written approval ("approved") in the implementation session following independent initial and second static reviews by `code-reviewer`, `architecture-reviewer`, `security-auditor` and `test-reviewer`; approval reference `FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25`. |
| **Applies to** | Every implementation task, every AI coding agent and every reviewer working on Hivorr. |
| **Authority** | Subordinate to `ENGINEERING_EXECUTION_STRUCTURE.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` and the approved `documents/Context/` documents. It adds task-level execution and specialist-review controls and changes no phase gate, `GOV-09` class, human approver requirement or production release rule. |

> **Governance update — v1.0 approved 25 December 2026; v1.1 four-specialist integration approved 25 December 2026.** This protocol consolidates and upgrades Hivorr's existing sequential task workflow with mandatory independent review, finding remediation, a second review and explicit founder task-completion approval. Version 1.1 integrates the four existing registered specialists — `code-reviewer`, `security-auditor`, `architecture-reviewer` and `test-reviewer` — into planning, implementation, testing, security assessment, remediation and release governance. It does not replace the Engineering Execution Structure (EES), the Engineering Security and Technical Standards, the permission model, the database rules or the architecture. Where this protocol and an approved governing document differ, the governing document wins and the conflict is recorded for the founder/architect rather than resolved silently.

---

## 1. Purpose and relationship to existing governance

This document defines how an authorised Hivorr phase is broken into tasks and how each task is planned, implemented, reviewed by the required independent specialists, remediated, re-reviewed, verified and approved. It preserves the existing repository conventions:

- phase plans in `documents/Engineering-Execution/Engineering-Phase-Plan/`;
- phase records in `documents/Engineering-Execution/Engineering-Phase-Records/`;
- task documentation in `documents/Task-Implementation/EP-<nn>/`;
- the task-tracker status vocabulary `PENDING`, `IN_PROGRESS`, `REQUIRES_REVIEW`, `BLOCKED`, `COMPLETED`, explicitly mapped to the EES §9.1 phase/work-package vocabulary in §15;
- the EES G0–G5 gates, `GOV-09` change classes, work-package identifier rules and evidence rule;
- the standards' no-self-approval and reviewer-independence requirements (`QUA-29`–`QUA-35`).

The mandatory independent specialist review in §4, coordinated across the four registered specialists in §17, is an **additional task-level review gate**. It does not replace:

- a human architect or named security reviewer required by `GOV-09`, `QUA-31` or `AUT-39`;
- an independent human security assessment, penetration test or regulatory/compliance verification;
- the founder's phase closure (G5) or production-release (G4) approval;
- recorded deviations and limitations, including `D-072-01`.

A reviewer verdict is a review outcome, not an approval. Only the founder may authorise a task to move to `COMPLETED`.

---

## 2. Preserve the sequential phase execution structure

Every authorised phase must be analysed before implementation begins. The main agent must:

1. understand the complete phase requirements;
2. inspect relevant existing implementation, tests and architecture;
3. decompose the phase into logical, ordered tasks;
4. identify task dependencies, including `[OPEN]` decisions and entry conditions;
5. define an implementation plan for each task;
6. identify affected files and components;
7. establish measurable acceptance criteria;
8. define task-specific completion criteria (Definition of Done);
9. identify risks, security/regression considerations and required verification;
10. establish a realistic execution sequence consistent with the approved phase plan.

Do not implement an entire phase at once. Execute one authorised task at a time. A task starts only when its dependencies are satisfied or explicitly recorded, its task document exists and the founder/architect has authorised it. Before starting a pre-existing task document created before this protocol, add any missing sections required by §3 and the task template.

The main agent remains Engineering Lead, Primary Developer and Team Coordinator. Before implementation begins it selects the required specialists under §17 and records the selection, rationale and review assignments in the task document; it coordinates all assignments and communication through structured assignments and reports (§6, §18–§20).

---

## 3. Standard task documentation structure

Preserve the established repository convention, adapted from the generic `task-implementation/` example:

```text
documents/Task-Implementation/EP-<nn>/
  PHASE_OVERVIEW.md
  PHASE_EXECUTION_TRACKER.md
  tasks/
    EP-<nn>-<nnn> — <Task title>.md
  execution-records/
    EP-<nn>-<nnn>.md
```

The canonical templates are:

- `documents/Task-Implementation/TASK_TEMPLATE.md`
- `documents/Task-Implementation/EXECUTION_RECORD_TEMPLATE.md`
- `documents/Task-Implementation/PHASE_EXECUTION_TRACKER_TEMPLATE.md`

Every task document must contain:

- task identification;
- objective and background;
- requirements;
- scope and exclusions;
- dependencies;
- implementation plan;
- existing components and reusability check (where applicable);
- expected affected files;
- acceptance criteria;
- Definition of Done;
- testing and verification requirements;
- security and regression considerations;
- specialist selection, selection rationale and review assignments;
- independent specialist review requirements;
- current status, including review completion, specialist verdicts and founder approval state.

Execution records must document actual implementation, files modified, tests and actual results bound to the final revision/commit and working-tree diff, typecheck/lint results, Git diff summary, planning consultations, specialist selection and review assignments (including any founder-approved omission), the initial reports and verdicts of every required specialist, confirmed/rejected/unresolved findings, reviewer disagreements and their investigation, corrections and regression-test evidence, condition dispositions, the second-review reports of the relevant specialists, final verification evidence, accepted residual risks and founder approval status. A task is not complete merely because implementation has finished.

---

## 4. Mandatory independent specialist review team

Every implementation task **must** undergo independent review. The four registered specialists are the Hivorr AI engineering review team:

- **`code-reviewer`** (`.opencode/agents/code-reviewer.md`) — independent code, architecture and security reviewer. **Mandatory for every implementation task.** Primary responsibilities: implementation correctness; code quality and maintainability; defect and regression detection; unsafe implementation patterns; code-level security weaknesses; standards and architectural consistency; independent review of developer changes.
- **`security-auditor`** (`.opencode/agents/security-auditor.md`) — independent cybersecurity research, threat intelligence, vulnerability assessment and defence specialist. Primary responsibilities: current cybersecurity research; threat intelligence and advisories; vulnerability discovery and assessment; attack-surface assessment; attacker techniques and defensive tool research; application/API, infrastructure/Cloudflare/deployment, identity/privilege/account, financial/fraud/wallet/payment/escrow, database/data/privacy, supply-chain/dependency, AI/agent and human/operational security; security remediation recommendations; security retesting and production readiness assessments. The security-auditor is not restricted to authentication or application-code review.
- **`architecture-reviewer`** (`.opencode/agents/architecture-reviewer.md`) — independent software architecture reviewer. Primary responsibilities: system/application architecture; domain boundaries and module design; frontend/backend separation; data architecture and database integrity; API and integration architecture; financial architecture; wallet/ledger/escrow design; scalability, maintainability and extensibility; deployment/environment architecture; architectural trade-offs and migration risks. It recommends the simplest adequate architecture and avoids unnecessary complexity.
- **`test-reviewer`** (`.opencode/agents/test-reviewer.md`) — independent software test and quality assurance reviewer. Primary responsibilities: unit, integration, component and end-to-end testing; test strategy and coverage quality; acceptance-criteria verification; regression testing; boundary conditions and failure handling; concurrency/asynchronous behaviour; security-control testing; financial transaction testing; test isolation and determinism; missing tests and verification gaps. It must distinguish tests actually executed from static inspection.

The main developer agent must not approve its own implementation or claim that it independently reviewed its own work. It must not rewrite or suppress specialist findings, treat a specialist's PASS as approval of the entire system, or assume specialists can communicate directly with one another. The main agent coordinates all collaboration through structured assignments and reports (§6, §20).

**Selection is risk-based (§17).** `code-reviewer` always participates. `architecture-reviewer`, `security-auditor` and `test-reviewer` participate when required by the task category or when actual risk warrants it. The main agent may add reviewers; it must not remove a necessary reviewer merely to save execution time.

The selected specialists must independently inspect, proportional to task risk:

- the original task requirements, acceptance criteria and Definition of Done;
- the actual code, test and documentation changes;
- relevant existing implementation, architecture, callers, dependencies and contracts;
- API routes, schemas, contracts and validation;
- authentication, sessions, authorisation, RBAC and capability enforcement;
- database integrity, migrations, grants, RLS and transaction behaviour;
- wallet, ledger, payment, payout, refund, settlement and escrow logic where relevant;
- KYC, identity verification and personal/financial data protection where relevant;
- error handling and failure modes;
- logging, observability, secret/PII leakage and redaction;
- performance and resource bounds;
- test quality, deny paths, coverage and regression tests;
- dependency, supply-chain, infrastructure, deployment, AI-agent and operational security where relevant;
- architectural boundaries, duplication, maintainability, scalability and migration risks where relevant;
- regression risks, unintended behaviour, security implications and abuse cases.

Specialists must examine actual repository evidence. They must not approve an implementation merely because the developer agent claims it works or because it compiles. Test claims require actual command evidence; static inspection must be identified as static. For security-auditor research, sources, dates and applicability to Hivorr's actual stack must be evidenced and distinguished from confirmed exposure.

---

## 5. Specialist independence, permissions and authorization boundaries

All four specialists must remain independent and read-only. None may:

- edit source files, tests, documentation or other project files;
- write, patch, create, delete or rename files;
- install or update dependencies;
- modify databases, configurations, environment variables, secrets or credentials;
- deploy applications or modify Cloudflare/production systems;
- modify another specialist's work or reports.

Every specialist configuration must keep edit permission `deny` and shell permission `ask`. Specialists have no unauthorized production access and must not perform destructive testing or unauthorized security scanning or exploitation. Specialists may inspect files and perform appropriate verification within those permissions. The main agent remains responsible for implementation and remediation and must never ask a specialist to modify files or weaken permissions.

Shell approval is not automatic permission to execute arbitrary commands. The founder must explicitly authorise shell commands when requested; use one-time approvals (`Allow once`) for review operations. Do not use `Always Allow` or create permanent shell approvals without explicit founder authorisation. If permission behaviour is uncertain (for example, a command appears to run without an approval decision), stop and report the issue rather than bypassing or assuming permission.

The **security-auditor** additionally operates under these safe-testing boundaries: remain read-only by default; prefer passive research and static analysis; no destructive testing, production exploitation, credential attacks, phishing, denial-of-service testing or unauthorised scans. Any active scanning or penetration testing requires a separately defined scope, authorised target, testing window, safeguards and explicit founder approval; use staging or a dedicated authorised lab where possible. Never scan third-party systems without authorisation and never claim a system is secure merely because a scanner reports no findings.

---

## 6. Required review report

Every specialist report must use a common reporting format while preserving the specialist's role-specific depth:

- Task ID and change/commit scope;
- review scope and risk level;
- files, components and environment elements inspected;
- requirements and acceptance criteria assessed;
- research sources with references, publication/update dates and affected versions where threat intelligence or current advisories were used;
- findings, each with:
  - finding ID;
  - standardized severity classification — `BLOCKING`, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` or `INFORMATIONAL`;
  - affected component and exact file path/line reference, or exact environment/configuration reference;
  - description and evidence supporting the finding;
  - attack scenario, abuse case or concrete failure scenario;
  - potential impact;
  - recommended correction or mitigation;
  - verification procedure;
  - confidence level and verification status (confirmed, likely, potential, theoretical/threat intelligence — general advisory, not confirmed exposure — or unverified);
- limitations, untested areas, unverified assumptions and tools/sources that could not be accessed;
- one verdict from §7.

**Mandatory six-class classification scale.** Every finding must use one of the following classifications, with criteria:

- **`BLOCKING`** — confirmed defect, missing mandatory requirement, control bypass, broken review/approval gate or absent mandatory evidence that prevents acceptance of the reviewed scope; it must be resolved before any verdict other than `FAIL`.
- **`CRITICAL`** — confirmed vulnerability or defect with a realistic likelihood of severe security compromise, financial loss, data corruption, privilege escalation or major availability harm; it must be resolved and re-reviewed.
- **`HIGH`** — confirmed or strongly supported defect/risk likely to cause material security exposure, financial error, privacy breach, compliance breach or major regression; it must be resolved and re-reviewed.
- **`MEDIUM`** — moderate defect, risk, ambiguity or evidence gap that requires correction or explicit founder acceptance with documented rationale and residual risk.
- **`LOW`** — minor defect, quality issue or improvement with limited impact; it is recorded and handled according to relevance.
- **`INFORMATIONAL`** — observation, general threat intelligence, defensive recommendation or note requiring no mandatory correction; it is recorded and handled according to relevance.

**Precedence with specialist role instructions.** This protocol's six-class scale and report format govern every specialist review. Where a specialist's existing agent instruction file enumerates a narrower severity scale or omits a required report field, all six classifications remain available to that specialist and the required fields must still be reported; a role-specific term may be mapped to the scale but must not omit a class or field. Aligning the role instruction files with this section is a separate founder-approved configuration change and does not change any specialist's identity, responsibilities or permissions.

**Threat-intelligence findings.** A finding based on threat intelligence, an advisory or a theoretical attack path must state the source/reference, publication or update date, affected technology/versions and applicability to Hivorr's stack, and must be distinguished from confirmed exposure. It still uses the same six-class scale based on realistic impact if exploited, together with its verification status.

The specialist must clearly distinguish:

- **confirmed defects/vulnerabilities**;
- **likely defects/vulnerabilities**;
- **potential defects/exposures requiring reproduction**;
- **threat intelligence or theoretical attack scenarios**;
- **false positives** (with reasoning);
- **non-blocking recommendations**;
- **areas it could not verify**.

The specialist must never invent findings, sources, CVEs or test results, or claim a test passed without evidence. Existing baseline failures and pre-existing issues must be identified separately from regressions introduced by the task. Static inspection must be distinguished from tests actually executed. The specialist's agent-specific instructions may add role-specific fields but must not weaken this format.

---

## 7. Review verdicts

Every review must return exactly one of these verdicts:

**PASS** — No blocking findings remain within the reviewed scope. Required review criteria have been satisfied.

**PASS WITH CONDITIONS** — The implementation is acceptable only after specified non-blocking conditions or documented limitations are addressed or explicitly accepted; no unresolved `BLOCKING`, `CRITICAL` or `HIGH` finding may be present in a `PASS WITH CONDITIONS` verdict.

**FAIL** — Confirmed blocking defects, unresolved `BLOCKING`/`CRITICAL`/`HIGH` findings, missing essential requirements or insufficient evidence prevent acceptance.

**Verdict–severity mapping.** A review with any unresolved `BLOCKING`, `CRITICAL` or `HIGH` finding must return `FAIL`. Such a finding cannot be converted into a condition or accepted by the founder; it must be corrected and re-reviewed. `PASS WITH CONDITIONS` is limited to non-blocking conditions/limitations: `MEDIUM` items requiring correction or explicit founder acceptance with documented rationale and residual risk, and recorded `LOW`/`INFORMATIONAL` items. Founder acceptance under this protocol applies only to `MEDIUM` findings and non-blocking conditions/limitations; it never authorises completion with an unresolved `BLOCKING`, `CRITICAL` or `HIGH` finding.

A PASS applies only to the reviewed scope and is not certification of the entire Hivorr system. A reviewer must never issue PASS merely because the implementation compiles or the developer reports success.

A `PASS WITH CONDITIONS` verdict must list every condition and limitation with a stable condition/finding reference. Before a task may become `COMPLETED`, each condition must be either resolved and re-reviewed by the independent reviewer, or — only where it is a `MEDIUM` finding or non-blocking condition/limitation — explicitly accepted by the founder in the task-completion approval with its reference recorded in the execution record and tracker. Unresolved, unaccepted conditions prevent `COMPLETED`; `BLOCKING`/`CRITICAL`/`HIGH` conditions must be resolved and re-reviewed and cannot be founder-accepted.

**Unresolved `BLOCKING`, `CRITICAL` or `HIGH` findings prevent task completion.** `MEDIUM` findings require correction or explicit founder acceptance with documented rationale and residual risk. `LOW` and `INFORMATIONAL` findings must be recorded and handled according to their relevance. When specialists disagree, the main agent must investigate the disagreement using evidence rather than silently discard a finding; unresolved disagreements are escalated to the founder for disposition (§8, §20).

---

## 8. Mandatory finding remediation

When findings are returned, the main agent must:

1. examine every finding and record which specialist raised it;
2. verify whether it is genuine;
3. reproduce defects where reasonably possible;
4. record each finding as confirmed, rejected or requiring further investigation;
5. obtain authorisation before expanding the approved task scope;
6. correct confirmed defects and record each correction against the changed files and revision;
7. add regression tests for every confirmed defect correction that fail against the original implementation and pass after the correction; a correction without such a test requires a founder-approved deviation under the standards, and tests are mandatory for security controls, authorisation/deny paths and financial logic (standards `QUA-18`, `QUA-36`, `AUD-59`), recording the test ID/command/result on the final revision;
8. document any rejected finding with technical reasoning and evidence;
9. preserve unresolved findings visibly in the execution record and tracker.

The main agent must not silently ignore valid reviewer findings or rewrite/suppress a specialist's report. A rejected finding is recorded in the execution record with the evidence and reasoning; a risk acceptance requires founder approval under the standards. `LOW` and `INFORMATIONAL` findings are still recorded and handled according to relevance. `MEDIUM` findings require correction or explicit founder acceptance with rationale and residual risk. Any disagreement between specialists must be investigated and documented; unresolved `BLOCKING`, `CRITICAL` or `HIGH` findings prevent completion and cannot be founder-accepted.

---

## 9. Mandatory second review

After any correction or remediation, after an incomplete or `FAIL` initial review, or when a change affects a reviewed area, the main agent must invoke the relevant independent specialist or specialists again — at minimum `code-reviewer`, plus every specialist whose finding required correction and any specialist whose area is affected by the correction. If all required initial specialist reviews return `PASS` with no findings and no implementation/document changes occur after those reviews, no second review is required; record `not required` with the rationale in the execution record and tracker. Any post-review edit requires re-verification and re-review of the affected scope.

The second review must:

- inspect the actual corrections, relevant files and final revision/commit;
- explicitly verify with evidence whether each original finding has been addressed;
- check for regressions or unintended behaviour introduced by the corrections;
- reassess affected tests, coverage, security boundaries or architecture as relevant, distinguishing commands executed from static inspection;
- identify any remaining issues;
- produce a new independent verdict from §7 for each participating specialist, bound to the reviewed revision.

The developer agent's statement that an issue is fixed is not sufficient evidence. If the second review identifies new `BLOCKING`, `CRITICAL` or `HIGH` findings, return to remediation and repeat the review cycle until every required specialist verdict is satisfactory.

---

## 10. Final verification gate

Before requesting founder approval, the main agent must:

1. run the relevant targeted tests and record each command, revision/commit, result, date/time, environment and evidence reference (log/artifact/CI/output location);
2. run the appropriate full test suite when practical and required by task risk;
3. run typecheck;
4. run lint;
5. run other required project-specific checks (for example boundaries, migrations, OpenAPI, format, configuration contract, secret scan, documentation governance where applicable);
6. confirm every confirmed defect correction has regression-test evidence that fails against the original implementation and passes on the final revision, or a recorded founder-approved deviation; confirm security-control, authorisation/deny-path and financial-logic fixes include mandatory tests;
7. inspect Git status and the complete task diff against the final revision/commit and working-tree state;
8. confirm only authorised files were modified;
9. confirm the tested and reviewed revision matches the final task diff; if any edit occurred after a test or review, re-run affected checks and obtain affected re-reviews;
10. verify every acceptance criterion and Definition of Done item within the agent's control, excluding the final founder-approval condition (which is confirmed and recorded after approval under §12);
11. confirm all required specialists were selected, any omission from a matrix-required category has prior explicit founder approval recorded, their initial reviews are complete, and any second reviews required by §9 are complete (or recorded as `not required` with rationale);
12. confirm every specialist's final scoped verdict, unresolved findings, disagreements, condition dispositions and `MEDIUM`-risk dispositions are recorded;
13. confirm no unresolved `BLOCKING`, `CRITICAL` or `HIGH` findings remain;
14. confirm required planning consultations were recorded and were not treated as substitutes for post-implementation independent review;
15. record limitations, baseline failures, accepted residual risks and outstanding issues.

Do not claim full verification when only targeted tests were executed. Existing baseline failures must be distinguished from newly introduced failures. A failed required check is a stop unless a recorded deviation/limitation is approved.

---

## 11. Task execution record

Update the task execution record with:

- implementation summary;
- files created or modified;
- final revision/commit and working-tree/diff identity;
- planning consultations (scope, advisory output and rationale);
- specialist selection, selection rationale and review assignments, including any founder-approved omission reference;
- review completion status for every selected specialist;
- tests executed and actual results bound to the final revision (targeted/full, including skips, baseline failures, evidence references and no post-test edits left unverified);
- typecheck and lint results;
- other project check results;
- Git diff summary and confirmation the tested/reviewed revision matches the final diff;
- initial reports and scoped verdicts of every selected specialist (revision, scope, files/components inspected, requirements, execution mode, findings, classifications, evidence, sources/dates/versions for threat intelligence, limitations);
- disposition of every finding (confirmed/rejected/needs investigation), including reviewer disagreements and main-agent investigation;
- corrections made and regression-test evidence (fail-before/pass-after, test ID/command/result or recorded founder-approved deviation);
- condition dispositions (resolved and re-reviewed or `MEDIUM`/non-blocking founder acceptance with reference);
- second-review reports and verdicts of the relevant specialists (or recorded `not required` rationale);
- final verification evidence and reconciliation of test, Git and review records;
- accepted residual risks and `MEDIUM`-risk founder acceptance references;
- remaining limitations and outstanding risks;
- founder approval status.

Keep the phase execution tracker synchronized with actual progress. Each task row and status-history entry records the task status, selected specialists and concise review/verdict summary, and links to the tracker's specialist-review and founder-approval register entry; the register (dedicated or inline) holds specialist selection and rationale, review assignments/completion, individual specialist verdicts, findings/classifications and remediation, condition dispositions, second-review results, final verification evidence, accepted residual risks and founder approval reference. Full reports and raw evidence live in the execution record. In a pre-existing tracker whose historical rows predate this protocol, a dedicated specialist-review/founder-approval register may hold those fields provided every new task row and status-history entry after approval links to that register and historical rows are clearly marked as pre-protocol.

---

## 12. Task completion authorization

A task cannot be marked `COMPLETED` merely because implementation has finished. Completion requires all of:

- implementation complete within the authorised scope;
- required tests passed (and limitations recorded honestly), with evidence bound to the final revision and no unverified post-test edits;
- regression tests exist for every confirmed defect correction (fail-before/pass-after, or recorded founder-approved deviation; mandatory for security controls, authorisation/deny paths and financial logic);
- all specialists required by §17 completed independent review with recorded scoped verdicts, and any omission from a matrix-required category has prior explicit founder approval recorded;
- no unresolved `BLOCKING`, `CRITICAL` or `HIGH` findings remain; these cannot be founder-accepted;
- `MEDIUM` findings are corrected or explicitly accepted by the founder with documented rationale and residual risk;
- `LOW` and `INFORMATIONAL` findings are recorded and handled according to relevance;
- required second reviews by relevant specialists passed and original findings were explicitly verified on the final revision (or `not required` with rationale where §9 permits);
- reviewer disagreements and unresolved questions are documented and escalated where unresolved;
- every `PASS WITH CONDITIONS` condition or limitation is resolved and re-reviewed, or — only where it is `MEDIUM`/non-blocking — explicitly accepted by the founder in the task-completion approval with its reference recorded;
- acceptance criteria and Definition of Done satisfied (the founder-approval condition is satisfied by the approval itself and recorded after it is granted);
- execution record and tracker updated with final revision/evidence reconciliation;
- explicit founder approval received and recorded.

The main agent must report the complete evidence and wait for founder approval. Do not self-authorise completion. Until approval is recorded, a task awaiting review remains `REQUIRES_REVIEW` or `IN_PROGRESS` as appropriate, never `COMPLETED`.

---

## 13. Phase execution control commands

The existing control commands remain in force:

- **CONTINUE** — Proceed to the next authorised task only after the current task satisfies all completion requirements, including required specialist reviews, second reviews, unresolved-finding rules and founder authorisation.
- **STATUS** — Report current phase, task, implementation progress, selected specialists and assignments, specialist review status/verdicts, tests, outstanding issues and founder approval state.
- **PAUSE** — Stop execution safely and document the current state and any pending specialist reviews.
- **REVIEW** — Main agent assigns the relevant independent specialist(s) under §17 to review the current implementation or requested scope.
- **FIX** — Investigate and correct authorised, confirmed findings; obtain required second reviews afterward.
- **RESTART TASK** — Reassess and restart the current task from its documented requirements, including specialist selection.

Do not interpret `CONTINUE` as permission to bypass required independent specialist reviews, unresolved `BLOCKING`/`CRITICAL`/`HIGH` findings, `PASS WITH CONDITIONS` dispositions or founder approval. Control commands do not override `GOV-09`, the EES gates or production release authority. The founder retains final authority over task acceptance and completion.

---

## 14. High-risk task requirements

Apply enhanced review depth, stronger test evidence and explicit examination of abuse cases, failure modes and authorisation boundaries to tasks involving:

- authentication and account security;
- authorisation and role-based access control;
- wallet and ledger operations;
- payments and fund movement;
- escrow and milestone settlement;
- KYC and identity verification;
- personal and financial data;
- administrative privileges;
- database migrations and integrity;
- external integrations;
- production infrastructure.

High-risk tasks require stronger test evidence, explicit abuse-case/failure-mode/authorisation-boundary review and the specialists required by §17. All four specialists are mandatory for wallet/ledger/payments/escrow and prelaunch security readiness; any omission from an all-four requirement requires prior explicit founder approval supported by a documented risk assessment (specialist omitted, task category/risk, why not required, compensating controls/tests, impact/residual risk, date/owner) recorded with the approval reference in the task document, execution record and tracker register. The main agent cannot self-approve such an omission; absence of a recorded founder approval reference prevents completion. AI specialist review does not replace required independent human security assessment, penetration testing or regulatory compliance verification.

---

## 15. Status vocabulary mapping

The Task-Implementation trackers use task-level workflow labels. They do not replace or redefine the EES §9.1 phase/work-package vocabulary; the mapping below is approved by the founder on 25 December 2026 and is also recorded in EES §9.1. Phase status remains governed by EES §9.1.

| Task tracker status | EES §9.1 equivalent | Meaning and constraints |
|---|---|---|
| `PENDING` | `Not started` (or `Ready` once G0/task entry conditions are satisfied) | Task not started; readiness is shown by dependencies/G0, not a separate tracker status. |
| `IN_PROGRESS` | `In build` | Implementation or authorised remediation is underway. |
| `REQUIRES_REVIEW` | `In review` | Implementation awaits independent review, correction/second review, or the founder's task-completion decision. A `FAIL` verdict returns the work to `IN_PROGRESS` for remediation. |
| `BLOCKED` | `Blocked` | Cannot proceed; blocker and owner must be recorded. |
| `COMPLETED` | `Verified` at work-package level | Task DoD, tests, reviews and founder task-completion approval are satisfied. It never implies `Released`, production G4 approval or phase G5 closure. |

`Released` is a G4 production status and is never a task-tracker status. `Reserved` and `Conditional` are phase-level EES statuses; `Cancelled` is retained in the phase plan/record if a work package is cancelled. Any change to this mapping is a governance change requiring founder approval.

---

## 16. Templates, adoption and change control

- Use `TASK_TEMPLATE.md`, `EXECUTION_RECORD_TEMPLATE.md` and `PHASE_EXECUTION_TRACKER_TEMPLATE.md` for new task documentation and for bringing an existing pre-protocol task document up to the required structure before work begins. Version 1.1 templates capture specialist selection/rationale, review assignments/completion, individual verdicts, findings/remediation, second reviews, accepted residual risks, final verification and founder approval.
- Existing completed tasks remain historical records; do not rewrite their historical evidence. The four-specialist integration fields apply to tasks started after v1.1 approval on 25 December 2026; tasks already in progress under the approved v1.0 baseline remain governed by v1.0 unless the founder directs otherwise. Recorded pre-v1.1 limitations or deviations in historical records are retained as history and are not precedent for post-v1.1 tasks.
- The four registered specialist configurations are `.opencode/agents/code-reviewer.md`, `.opencode/agents/security-auditor.md`, `.opencode/agents/architecture-reviewer.md` and `.opencode/agents/test-reviewer.md`. Each must stay read-only with edit denied and shell approval-based. No additional specialist agent is created by this protocol. Their current role instructions are preserved; where their existing severity lists or report fields are narrower than §6, §6 governs as stated there, and aligning the role instruction files is a separate founder-approved configuration change that must not alter identities, responsibilities or permissions.
- Changes to this protocol require founder approval and a recorded revision. Proposed amendments must be labelled `PROPOSED — awaiting founder approval` and must not be represented as approved before approval is recorded.

**Approval status:** v1.0 `APPROVED — 25 December 2026`; v1.1 four-specialist governance integration `APPROVED — 25 December 2026` (Founder AfriNova; reference `FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25`).

---

## 17. Risk-based specialist selection

Do not invoke all four specialists for every small task. The main agent must select specialists using this minimum framework, record the selection and reasons in the task document and execution record, and may add reviewers where actual risk warrants it. It must not remove a necessary reviewer merely to save execution time.

| Task category | Required specialist participation |
|---|---|
| Small UI or component change | `code-reviewer` |
| New module or major feature | `architecture-reviewer`, `code-reviewer` |
| Authentication and authorisation | `security-auditor`, `code-reviewer`, `test-reviewer` |
| RBAC and administrative privileges | `security-auditor`, `architecture-reviewer`, `code-reviewer`, `test-reviewer` |
| KYC and identity verification | `security-auditor`, `code-reviewer`, `test-reviewer`; `architecture-reviewer` where schema, integration or architecture changes are involved |
| Personal, sensitive or financial data handling | `security-auditor`, `code-reviewer`, `test-reviewer`; `architecture-reviewer` where data architecture or schema changes are involved |
| Wallet, ledger, payments and escrow | All four |
| Database schema or migrations | `architecture-reviewer`, `security-auditor`, `code-reviewer`; all four where data integrity is affected |
| External APIs and webhooks | `architecture-reviewer`, `security-auditor`, `code-reviewer`, `test-reviewer` |
| Errands and logistics workflows | `architecture-reviewer`, `code-reviewer`, `test-reviewer`; `security-auditor` where trust or sensitive data is involved |
| AI features and agent integrations | `security-auditor`, `architecture-reviewer`, `code-reviewer`, `test-reviewer` |
| Infrastructure, Cloudflare and deployment | `architecture-reviewer`, `security-auditor`; `code-reviewer` where implementation changes are involved; `test-reviewer` where CI, build, test gates or deployment verification changes are involved |
| Security remediation | `security-auditor`, `code-reviewer`, `test-reviewer`; `architecture-reviewer` where structural changes are involved |
| Prelaunch security readiness | All four |

`code-reviewer` participates in every implementation task. The main agent may add reviewers where actual risk warrants it. The main agent must not self-approve an omission of any specialist required by this matrix or omit a necessary reviewer merely to save execution time. Any omission of a matrix-required specialist requires prior explicit founder approval supported by a documented risk assessment (specialist omitted, task category/risk, why not required, compensating controls/tests, impact/residual risk, date/owner) recorded with the approval reference in the task document, execution record and tracker register; a missing approval reference prevents completion. The final task document lists selected specialists, reasons, assignments, completion and verdicts.

---

## 18. Integrated task lifecycle

Every task follows the existing phase/task conventions with these integrated stages:

1. **Requirements and planning:** The main agent examines the task, acceptance criteria and dependencies; consults `architecture-reviewer` when design decisions or domain boundaries are involved and `security-auditor` when the task introduces meaningful security exposure. Planning consultations are a distinct advisory assignment: record their scope, concerns, risks, recommendations and date in the task document/execution record. A planning consultation does not imply a task-completion verdict unless it is explicitly requested as a scoped design review under §6–§7, and it never substitutes for the post-implementation independent review. The main agent selects all other required specialists per §17 and records selection, rationale and review assignments.
2. **Implementation:** The main agent performs the approved implementation within authorised scope and maintains task documentation and progress tracking. Specialists remain independent and do not modify implementation files.
3. **Developer verification:** The main agent runs applicable tests, typecheck, lint and other verification and records actual command results with revision/commit, date/time, environment and evidence reference; failed checks are never hidden or represented as successful.
4. **Independent specialist review:** Selected specialists independently inspect the implementation and produce structured reports bound to the reviewed revision/diff. The main agent records all findings, report verdicts, sources/dates/versions for threat intelligence, execution mode and limitations.
5. **Remediation:** The main agent addresses valid findings, documents each correction against the changed files/revision with regression-test evidence, resolves or escalates disagreements and keeps unresolved findings visible.
6. **Independent second review:** Relevant specialists inspect the corrected implementation and final revision, explicitly verify prior findings, and report regressions, reassessed tests and remaining risks under §9; record `not required` with rationale only where §9 permits.
7. **Final verification:** The main agent repeats required checks and reconciles test evidence, Git changes, specialist reports/verdicts, condition dispositions and outstanding risks against the final revision under §10.
8. **Founder approval:** The main agent presents the complete evidence and waits for founder approval. Only after approval may the task be marked `COMPLETED`.

---

## 19. Security-auditor ongoing research and threat-intelligence governance

The `security-auditor` has responsibilities extending beyond ordinary task reviews. Its research and threat-intelligence function is integrated into ongoing engineering governance and is available for:

- new technology and dependency security assessments;
- emerging CVE and security-advisory research;
- attack-surface assessments and threat modelling;
- defensive security-tools evaluation;
- periodic security reviews when requested by the founder;
- security remediation verification;
- prelaunch security readiness.

Security findings must enter the existing task implementation and tracking system. Each standalone research or periodic review request must be tied to an existing task or a recorded founder-authorised research assignment tracked through the existing task document, execution record and tracker structure with a task/assignment ID; findings receive finding IDs and tracker linkage, and no separate report register or parallel workflow is created. Research findings must not automatically authorise implementation or dependency upgrades; any resulting change requires normal task authorization and review. Active scanning and penetration testing require separately authorised scope, targets, testing window, safeguards and explicit founder approval. AI-based security review does not replace professional penetration testing, independent human assessment or regulatory compliance work.

---

## 20. Main agent coordination responsibilities

The main agent remains Engineering Lead, Primary Developer and Team Coordinator. It must:

1. understand the task and acceptance criteria;
2. determine task risk and complexity;
3. select the required specialist agents under §17 and explain why each selected specialist is relevant;
4. delegate clear independent review assignments for the stated revision/diff with task ID, scope, files/requirements, risk context, read-only constraints and expected report/verdict format;
5. collect and evaluate specialist reports, binding findings and verdicts to the reviewed revision;
6. investigate and resolve conflicting findings through evidence and record the outcome;
7. implement approved corrections and maintain implementation ownership;
8. request independent second reviews from relevant specialists;
9. perform final verification and reconcile test, Git and review evidence;
10. update task documents, execution records and trackers;
11. present complete results and limitations to the founder for approval.

The main agent must not claim to have independently reviewed its own implementation, rewrite or suppress specialist findings, mark a task complete without applicable review gates, treat any specialist PASS as approval of the entire system, or assume specialists can communicate directly. The main agent coordinates all collaboration through structured assignments and reports; it preserves independent findings and escalates unresolved disagreements to the founder.
