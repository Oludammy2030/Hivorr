# EP-XX-YYY — <Task title>

> Template for `documents/Task-Implementation/EP-<nn>/tasks/EP-<nn>-<nnn> — <Task title>.md`.
> Replace every placeholder. Follow `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md`.
> This template applies under the Sequential Phase Execution Protocol v1.1 (approved 25 December 2026), including the four-specialist integration fields.

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-XX-YYY` |
| **Task title** | <short title> |
| **Parent phase** | `EP-XX` — <phase name> |
| **Priority** | <Critical / High / Medium / Low> |
| **GOV-09 class** | `[REVIEW]` — <why this class applies> |
| **Execution order** | <n> of <total> |
| **Governing plan** | EP-XX phase plan §<n>, Stage <letter> |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-XX/EP-XX-ENTRY-RECORD.md` |
| **Risk level** | <standard / high-risk per protocol §14> |
| **Selected specialists** | <code-reviewer (always); architecture-reviewer / security-auditor / test-reviewer as required by protocol §17> |
| **Selection rationale** | <why each selected specialist is relevant; why non-selected specialists are not required; any omission from a matrix-required category requires prior explicit founder approval with reference> |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope (files, requirements, risk context, revision/diff) | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | <mandatory review scope; files/requirements; revision/diff> | <n/a or consultation record> |
| `architecture-reviewer` | <scope or not selected + rationale> | <advisory output/date or n/a> |
| `security-auditor` | <scope or not selected + rationale> | <advisory output/date or n/a> |
| `test-reviewer` | <scope or not selected + rationale> | <n/a> |

Planning consultations are advisory records (scope, concerns, risks, recommendations, date) and never substitute for post-implementation independent review. Record any founder-approved omission from a matrix-required category with its approval reference.

## 2. Objective

<One paragraph: what is true after this task that is not true before.>

## 3. Background and requirements

<Why the task exists; governing decisions and constraints.>

| ID | Requirement | Source |
|---|---|---|
| R-01 | <requirement> | <plan/decision/standard reference> |

## 4. Scope and exclusions

### 4.1 Included

- <included item>

### 4.2 Excluded

- <explicit exclusion / out-of-scope item>

## 5. Dependencies

- **Task dependencies:** <IDs or none>
- **Decisions:** <decisions/OPEN items or none>
- **Evidence rule:** a dependency is satisfied only by a linked artefact, not a status sentence.

## 6. Implementation plan

1. Read this task document, the governing plan, applicable approved documents and existing implementation.
2. <inspect/reuse step>
3. <implementation step>
4. <tests/verification step>
5. Run required checks, update the execution record, tracker and task status; request independent review and founder approval.

## 7. Existing components and reusability

| Component | Use or reason not reused |
|---|---|
| <path/component> | <reuse inspection result> |

## 8. Expected affected files

- `<path>` — <change>
- <tests/docs affected>

## 9. Acceptance criteria

- <observable acceptance criterion>

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | <task-specific condition> | <artifact/test/command output> |
| DoD-02 | Required tests, typecheck and lint pass; targeted vs full scope stated. | Command output |
| DoD-03 | All required specialists completed independent review with recorded scoped verdicts bound to the final revision; no unresolved `BLOCKING`, `CRITICAL` or `HIGH` findings (these cannot be founder-accepted); `MEDIUM` findings corrected or explicitly founder-accepted with rationale/residual risk; `LOW`/`INFORMATIONAL` recorded; every confirmed defect correction has fail-before/pass-after regression-test evidence (or recorded founder-approved deviation; mandatory for security/financial fixes); required second reviews passed (or recorded `not required` per §9); every `PASS WITH CONDITIONS` condition resolved/re-reviewed or, only if `MEDIUM`/non-blocking, explicitly founder-accepted. | Specialist reports, verdicts, finding/condition dispositions, regression-test evidence and residual-risk references |
| DoD-04 | Execution record, specialist selection/assignment evidence, condition dispositions, final verification evidence, tracker and task status updated; explicit founder approval recorded before `COMPLETED` (the founder-approval condition is confirmed after approval, not before it is requested). | Links and approval reference |

## 11. Testing and verification requirements

- <targeted tests>
- <full/contract/database/security/visual checks as required by risk>
- `pnpm typecheck`, `pnpm lint`, and project-specific checks applicable to this task
- Record actual results, skips, baseline failures and limitations in the execution record.

## 12. Security and regression considerations

- <security/authorisation/data/financial/regression risks>
- High-risk tasks require explicit abuse-case, failure-mode and authorisation-boundary review; AI review does not replace human security assessment, penetration testing or compliance verification.

## 13. Independent specialist review requirements

- Mandatory independent review by the registered read-only `code-reviewer` subagent for every implementation task; select `security-auditor`, `architecture-reviewer` and/or `test-reviewer` using the risk-based matrix in protocol §17 and record why each is relevant.
- `architecture-reviewer`: design, domain boundaries, dependencies, data/financial/integration/deployment architecture and migration risks where relevant.
- `security-auditor`: application/API, infrastructure, identity/privilege, financial/fraud, data, supply-chain, AI and operational security; threat-intelligence research enters the task/tracking process without automatically authorising implementation or upgrades.
- `test-reviewer`: test strategy, acceptance-criteria verification, assertion quality, regression/security/financial tests, isolation and deterministic evidence; distinguish executed tests from static inspection.
- Review the original requirements, actual diff, callers/dependencies, security/authorisation boundaries, database integrity, error handling, logging, performance, tests and regression risks where applicable.
- Record planning-stage consultations (advisory concerns/risks/recommendations, date) in the task document/execution record; they do not imply a completion verdict and never substitute for post-implementation review.
- Record every report with task ID, reviewed revision/commit, scope, files/components inspected, requirements assessed, execution mode (static/executed) and commands/results where applicable, evidence, finding classification (`BLOCKING`, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFORMATIONAL`), impact/failure scenario, correction, verification, confidence/verification status, threat-intelligence source/reference/publication date/affected versions where used, and limitations.
- Investigate disagreements through evidence; preserve unresolved findings. Unresolved `BLOCKING`, `CRITICAL` or `HIGH` findings prevent completion and cannot be founder-accepted (a review containing them must return `FAIL`); `MEDIUM` findings require correction or explicit founder acceptance with rationale and residual risk; `LOW`/`INFORMATIONAL` findings are recorded and handled by relevance. `PASS WITH CONDITIONS` is limited to non-blocking conditions/limitations.
- Confirm or reject each finding with evidence; correct confirmed defects; add regression tests that fail before the fix and pass after for every confirmed defect correction (or record a founder-approved deviation; mandatory for security controls, deny paths and financial logic); then obtain mandatory second reviews from the relevant specialists (or record `not required` per §9 with rationale).
- Each specialist verdict must be recorded as `PASS`, `PASS WITH CONDITIONS` or `FAIL`, scoped to the reviewed work and bound to the reviewed revision.
- Bind test/review evidence to the final revision; any post-review edit requires re-verification and affected re-reviews. Any omission of a matrix-required specialist requires prior explicit founder approval reference.
- The main agent must not self-approve or claim independent review of its own implementation; specialist edit permissions remain denied and shell permissions approval-based (`Allow once`, no permanent approval without founder authorisation).

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `PENDING` / `IN_PROGRESS` / `REQUIRES_REVIEW` / `BLOCKED` / `COMPLETED` |
| **Execution date** | <date or —> |
| **Execution record** | <link> |
| **Specialist review completion** | <assigned specialist(s), completion status, initial/second-review pending or complete> |
| **Specialist verdicts** | <code-reviewer / security-auditor / architecture-reviewer / test-reviewer: PASS / PASS WITH CONDITIONS / FAIL or not selected> |
| **Conditions / dispositions** | <condition refs and resolved+re-reviewed or `MEDIUM`/non-blocking founder-accepted reference; none if no conditions> |
| **Accepted residual risks** | <none or references to founder-accepted `MEDIUM`/non-blocking conditions> |
| **Founder approval** | <pending / approved with reference / rejected> |
| **Blocked by** | <none or blocker> |
| **Notes** | <notes> |
