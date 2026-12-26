# EP-XX-YYY — Execution Record

> Template for `documents/Task-Implementation/EP-<nn>/execution-records/EP-<nn>-<nnn>.md`.
> Follow `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md`. Record actual evidence; never claim checks or reviews that did not occur.
> This template applies under the Sequential Phase Execution Protocol v1.1 (approved 25 December 2026), including the four-specialist integration fields.

| Field | Value |
|---|---|
| **Task** | `EP-XX-YYY` — <task title> |
| **Phase** | `EP-XX` — <phase name> |
| **Execution date** | <date(s)> |
| **Executed by** | <agent/human role> |
| **Final revision / commit** | <commit SHA or working-tree diff identity; branch> |
| **Current / final status** | `PENDING` / `IN_PROGRESS` / `REQUIRES_REVIEW` / `BLOCKED` / `COMPLETED` |
| **Founder approval status** | <pending / approved with source and date> |

---

## 1. Implementation summary

<What changed and why, within authorised scope. Main agent remains implementation owner.>

## 2. Files created or modified

| Action | Path |
|---|---|
| <Created/Modified/Regenerated/Updated> | `<path>` — <summary> |

## 3. Security, architecture and regression considerations

<Relevant trust boundaries, authorisation, data, money, error handling, logging, performance, compatibility and regression controls. Record limitations and `[OPEN]` items.>

## 4. Audit-readiness impact note (where applicable)

<Use the standards §19.3 fields when the task touches identity, money, personal data, trust boundaries, production infrastructure or the audit log; otherwise state why not applicable.>

## 5. Specialist selection and review assignments

| Specialist | Required / selected | Risk trigger or selection rationale | Assignment / scope / revision | Founder-approved omission ref | Completion and initial verdict | Report location |
|---|---|---|---|---|---|---|
| `code-reviewer` | Yes — mandatory | Every implementation task | <files/requirements/revision/scope> | n/a | <pending / PASS / PASS WITH CONDITIONS / FAIL> | <report section/link> |
| `architecture-reviewer` | <yes/no> | <new module, architecture, data/financial/integration/deployment risk or not applicable> | <scope/revision> | <n/a or approval reference> | <pending / verdict / not selected + rationale> | <section/link> |
| `security-auditor` | <yes/no> | <security exposure, research, trust/data/payment/AI/infra risk or not applicable> | <scope/revision> | <n/a or approval reference> | <pending / verdict / not selected + rationale> | <section/link> |
| `test-reviewer` | <yes/no> | <acceptance/regression/security/concurrency/financial/CI test risk or not applicable> | <scope/revision> | <n/a or approval reference> | <pending / verdict / not selected + rationale> | <section/link> |

Selection follows protocol §17. Omitted specialists must have a recorded reason; any omission of a matrix-required specialist requires prior explicit founder approval supported by a documented risk assessment and recorded reference. A required reviewer must not be removed merely to save time.

### 5.1 Planning consultations (advisory, not completion verdicts)

| Specialist | Scope / design or security question | Advisory output (concerns, risks, recommendations) | Date / record | Used in task design? |
|---|---|---|---|---|
| <specialist> | <scope> | <summary or full note> | <date/link> | <yes/no> |

Planning consultations are recorded advisory input only; they do not imply a completion verdict and never substitute for the post-implementation independent review.

## 6. Tests, typecheck, lint and project checks

| Check | Command | Revision / commit | Working tree | Result (exit status, counts, date/time, environment) | Evidence reference (log/artifact/CI/output) |
|---|---|---|---|---|---|
| Targeted tests | `<command>` | <commit/diff> | <clean/modified> | <Pass/Fail, counts, date> | <path/run/excerpt> |
| Full suite (where run) | `<command>` | <commit/diff> | <clean/modified> | <Pass/Fail, counts, skipped, baseline failures> | <path/run/excerpt> |
| Typecheck | `pnpm typecheck` | <commit/diff> | <clean/modified> | <result> | <path/run/excerpt> |
| Lint | `pnpm lint` | <commit/diff> | <clean/modified> | <result> | <path/run/excerpt> |
| Project-specific checks | `<command>` | <commit/diff> | <clean/modified> | <result> | <path/run/excerpt> |

State explicitly what was not run, why, and distinguish existing baseline failures from new failures. Evidence must be bound to the final revision: if any edit occurs after a check, re-run affected checks and update this table. This section records developer-executed checks; specialist static inspection and any separately authorised specialist commands must be recorded in the specialist report sections.

## 7. Git status and diff summary

- <Final revision/commit, working-tree state, files changed, diff summary, confirmation only authorised files were modified; link commits/PR if applicable.>
- <Confirm the tested/reviewed revision matches the final task diff, or record re-checks/re-reviews after any post-test or post-review edit.>

## 8. Initial independent specialist reports

### 8.1 Report summary

| Specialist | Reviewer identity / task ID | Revision / diff reviewed | Scope and risk level | Files/components inspected | Requirements assessed | Mode (static/executed) | Commands executed / results | Tests not executed / why | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| `code-reviewer` | <task ID/scope> | <commit/diff> | <scope/risk> | <actual files> | <IDs> | <static / commands executed> | <results or none> | <list/reason> | `PASS` / `PASS WITH CONDITIONS` / `FAIL` |
| `architecture-reviewer` | <if selected> | <commit/diff> | <scope/risk> | <actual files> | <IDs> | <mode> | <results or none> | <list/reason> | <verdict or not selected> |
| `security-auditor` | <if selected> | <commit/diff> | <scope/risk> | <actual files> | <IDs> | <mode> | <results or none> | <list/reason> | <verdict or not selected> |
| `test-reviewer` | <if selected> | <commit/diff> | <scope/risk> | <actual files> | <IDs> | <mode> | <results or none> | <list/reason> | <verdict or not selected> |

### 8.2 Findings

Every finding uses the standardized classification: `BLOCKING`, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFORMATIONAL`. Verification/status distinguishes confirmed, likely, potential, theoretical/threat intelligence (general advisory, not confirmed exposure), false positive, non-blocking recommendation or unverified.

| Reviewer / specialist | Finding ID | Severity / classification | Affected component | File/line or environment reference | Description | Evidence | Attack/failure scenario | Impact | Recommended correction | Verification procedure | Confidence / verification status | Threat-intelligence source / publication date / affected versions (where applicable) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| <specialist> | F-01 | <classification> | <component> | `<path:line>` | <description> | <evidence> | <scenario> | <impact> | <correction> | <procedure> | <high/medium/low; confirmed/potential/etc.> | <source, date, versions or n/a> |

**Specialist limitations, untested areas and assumptions:**

- `code-reviewer`: <limitations; static vs executed>
- `architecture-reviewer`: <limitations if selected; static vs executed>
- `security-auditor`: <limitations if selected; research sources actually accessed/unavailable; static vs executed>
- `test-reviewer`: <limitations if selected; tests executed vs inspected>

**Verbatim or faithful verdict summaries:** <quote/preserve each specialist's verdict and scope; do not broaden it.>

## 9. Finding disposition, disagreements and remediation

| Finding | Reviewer | Severity / classification | Disposition (confirmed/rejected/needs investigation) | Main-agent investigation / evidence | Disagreement or unresolved question | Scope-expansion authorisation | Correction revision + regression-test evidence | Residual risk / founder acceptance ref |
|---|---|---|---|---|---|---|---|---|
| F-01 | <specialist> | <classification> | <disposition> | <investigation> | <none or detail/escalation> | <reference or none> | <change/commit; test ID/command/fail-before/pass-after result, or deviation ref> | <none or reference> |

Rules: do not silently ignore or rewrite/suppress valid findings. `BLOCKING`/`CRITICAL`/`HIGH` must be resolved and re-reviewed before completion and cannot be founder-accepted. `MEDIUM` requires correction or explicit founder acceptance with rationale and residual risk. `LOW`/`INFORMATIONAL` remain recorded and handled by relevance. Every confirmed defect correction requires a regression test that fails against the original implementation and passes after the fix (or a recorded founder-approved deviation; mandatory for security controls, deny paths and financial logic).

## 10. Mandatory second independent specialist review reports

If all required initial specialist reviews returned `PASS` with no findings and no implementation/document changes occurred after those reviews, record **Not required** here with the rationale (no corrections/findings/affected changes per protocol §9). Any post-review edit triggers re-verification and re-review of the affected scope.

### 10.1 Second-review summary

| Specialist | Corrections / revision inspected | Original findings verified | Regression check | Tests/areas reassessed | Mode (static/executed) | Commands executed / results | Verdict |
|---|---|---|---|---|---|---|---|
| `code-reviewer` | <commit/diff> | <F-01 resolved/not resolved> | <what checked> | <evidence> | <static / commands executed> | <results or none> | `PASS` / `PASS WITH CONDITIONS` / `FAIL` / not required |
| <other relevant specialist> | <commit/diff> | <findings verified> | <what checked> | <evidence> | <static / commands executed> | <results or none> | <verdict / not required> |

### 10.2 Second-review findings

| Reviewer / specialist | Finding ID | Severity / classification | Affected component | File/line or environment reference | Description | Evidence | Attack/failure scenario | Impact | Recommended correction | Verification procedure | Confidence / verification status | Threat-intelligence source / publication date / affected versions (where applicable) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| <specialist> | F2-01 | <classification> | <component> | `<path:line>` | <description> | <evidence> | <scenario> | <impact> | <correction> | <procedure> | <confidence/status> | <source, date, versions or n/a> |

**Condition / limitation dispositions (for `PASS WITH CONDITIONS`):**

| Condition / finding ref | Specialist | Severity / type | Disposition | Re-reviewed by | Founder acceptance ref | Record |
|---|---|---|---|---|---|---|
| C-01 | <specialist> | <MEDIUM/non-blocking or other> | <resolved and re-reviewed / explicitly accepted / open> | <reviewer/date or —> | <approval source or pending> | <link> |

Only `MEDIUM` findings and non-blocking conditions/limitations may be explicitly accepted by the founder. Any `BLOCKING`, `CRITICAL` or `HIGH` finding/condition must be resolved and re-reviewed and cannot be founder-accepted; an unresolved one prevents completion and requires a `FAIL` verdict.

**Second-review limitations and unverified areas:** <list; static vs executed>

**Verbatim or faithful second-review verdict summaries:** <quote/preserve scoped verdicts bound to reviewed revision.>

## 11. Final verification gate

| Gate item | Result |
|---|---|
| Relevant targeted tests | <Pass/Fail + revision + evidence ref> |
| Full suite where practical/required | <result or not run reason> |
| Typecheck | <result> |
| Lint | <result> |
| Project-specific checks | <result> |
| Regression tests for every confirmed defect correction (fail-before/pass-after; security/financial mandatory; deviations recorded) | <result + evidence refs or none> |
| Evidence bound to final revision/commit; no unverified post-test or post-review edits | <result + revision ref> |
| Planning consultations recorded and not substituted for post-implementation review | <result or n/a> |
| Required specialists selected; any matrix omission has prior explicit founder approval | <result + selection rationale/approval refs> |
| Initial specialist reviews complete and bound to final revision | <result> |
| Required second reviews complete, or recorded `not required` per §9 with rationale | <result> |
| All specialist initial/second-review verdicts recorded | <result> |
| No unresolved `BLOCKING`/`CRITICAL`/`HIGH` findings | <result> |
| `MEDIUM` findings corrected or founder-accepted with residual risk | <result + refs> |
| `LOW`/`INFORMATIONAL` findings recorded and handled | <result> |
| `PASS WITH CONDITIONS` conditions resolved/re-reviewed or only `MEDIUM`/non-blocking founder-accepted with references | <result + refs> |
| Reviewer disagreements investigated/escalated | <result> |
| Git status and complete task diff inspected | <result + revision> |
| Only authorised files modified | <result> |
| Acceptance criteria and DoD verified within agent control (founder-approval DoD condition confirmed after §14) | <result> |
| Limitations, baseline failures and outstanding risks recorded | <result> |

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | <condition> | <Met/Not met + evidence> |

## 13. Outstanding issues, residual risks and accepted conditions

- <open decisions, carried limitations, unverified areas, baseline failures>
- <`MEDIUM` findings accepted by founder with rationale/residual risk references, or none>

## 14. Founder approval and completion

| Field | Value |
|---|---|
| **Founder approval status** | `PENDING` / `APPROVED` / `REJECTED` — <date/source> |
| **Approval scope** | <exact task/diff/revision approved> |
| **Conditions accepted (if any)** | <`MEDIUM`/non-blocking condition refs and founder acceptance reference, or none; `BLOCKING`/`CRITICAL`/`HIGH` conditions are not eligible for acceptance> |
| **Task status after approval** | `COMPLETED` only when approved and all completion requirements are met; otherwise `PENDING`/`IN_PROGRESS`/`REQUIRES_REVIEW`/`BLOCKED` |
| **Next authorised action** | <await CONTINUE / remediation / hold> |

Per protocol, execution stops after the report and waits for the founder's explicit approval/control instruction. Do not self-authorise `COMPLETED`. On recorded founder approval, confirm the founder-approval DoD condition and mark the task `COMPLETED` in the task document and tracker.
