# EP-XX — Phase Execution Tracker

> Template for `documents/Task-Implementation/EP-<nn>/PHASE_EXECUTION_TRACKER.md`.
> Follow `documents/Engineering-Execution/Engineering-Execution-Structure/SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md`.
> This template applies under the Sequential Phase Execution Protocol v1.1 (approved 25 December 2026), including the four-specialist integration fields.

| Field | Value |
|---|---|
| **Phase** | `EP-XX` — <phase name> |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-XX — <phase name>.md` |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-XX/EP-XX-ENTRY-RECORD.md` |
| **Tracker updated** | <date> |
| **Phase status** | <status and evidence summary> |
| **Tasks total** | <n> |
| **Completed** | <n> — founder-approved only |
| **In progress** | <n> |
| **Requires review** | <n> |
| **Blocked** | <n> |
| **Pending** | <n> |

> **Status rule.** A task moves to `COMPLETED` only when its task-specific DoD is satisfied and validated, targeted/full checks are recorded honestly with evidence bound to the final revision, every specialist required by protocol §17 has completed independent review with a recorded scoped verdict, any required second review by the relevant specialists is recorded (or `not required` with rationale per §9), no unresolved `BLOCKING`, `CRITICAL` or `HIGH` findings remain (these cannot be founder-accepted), `MEDIUM` findings are corrected or explicitly accepted by the founder with documented rationale and residual risk, `LOW`/`INFORMATIONAL` findings are recorded and handled by relevance, every confirmed defect correction has fail-before/pass-after regression-test evidence (or a recorded founder-approved deviation), reviewer disagreements are investigated and documented, every `PASS WITH CONDITIONS` condition is resolved/re-reviewed or — only if `MEDIUM`/non-blocking — explicitly founder-accepted with references recorded, any matrix-required specialist omission has prior explicit founder approval, the execution record exists, and **explicit founder approval is recorded**. Existing code or a developer completion claim is never sufficient. A criterion without an artefact is unmet.
>
> **Review rule.** Every implementation task requires independent review by the read-only `code-reviewer` subagent; `architecture-reviewer`, `security-auditor` and `test-reviewer` participate according to the risk-based selection matrix in protocol §17 and any additional risk warranted by the task. The main agent must not self-approve, claim it independently reviewed its own implementation, suppress specialist findings, self-approve an omission of a required specialist, or remove a necessary reviewer merely to save time. Record specialist selection and reasons, review assignments and completion, each specialist's exact verdict (`PASS`, `PASS WITH CONDITIONS` or `FAIL`) bound to the reviewed revision, findings and classifications (`BLOCKING`, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFORMATIONAL`), remediation and regression-test evidence, condition dispositions, second-review results, final verification evidence, accepted residual risks and founder approval in this tracker's §6 register and execution record. `REQUIRES_REVIEW` is not complete. For an existing pre-protocol tracker whose historical table cannot be altered, a dedicated register may hold these fields if every new task row and status-history entry links to it.
>
> **Register authority.** The §6 register is the authoritative summary for specialist-review and founder-approval evidence; task rows and status-history entries carry status plus a concise summary and link to the register entry. Full reports and raw evidence live in the execution record. Planning consultations are recorded in the task document/execution record and are advisory only, never a substitute for post-implementation review.
>
> **Status vocabulary.** `PENDING`, `IN_PROGRESS`, `REQUIRES_REVIEW`, `BLOCKED`, `COMPLETED` map to EES §9.1 as defined in protocol §15; `COMPLETED` is work-package `Verified`, never `Released` or phase G5 closure.

---

## 1. Tracker

| # | Task | Title | Dependencies | Status | Specialists selected | Review / verdict summary | Founder approval | Completed | Record |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | `EP-XX-YYY` | <title> | <deps> | `PENDING` / `IN_PROGRESS` / `REQUIRES_REVIEW` / `BLOCKED` / `COMPLETED` | <code-reviewer + others selected per §17; rationale in §6> | <see §6 register — concise status: initial/second-review state and verdicts> | <pending / approved reference> | <date or —> | `execution-records/EP-XX-YYY.md` |

---

## 2. Next eligible task

<Next task only after current completion requirements, required specialist reviews, condition dispositions and founder authorisation are satisfied.>

---

## 3. Entry-gate conditions and decisions

<Entry gate conditions and task-level G0 decisions.>

---

## 4. Status history

| Date | Task | From | To | Specialist review / verdict summary | Founder approval | Record |
|---|---|---|---|---|---|---|
| <date> | `EP-XX-YYY` | `PENDING` | `IN_PROGRESS` / `REQUIRES_REVIEW` / `BLOCKED` / `COMPLETED` | <link §6 register entry; concise review/verdict summary> | <pending / reference> | `execution-records/EP-XX-YYY.md` |

---

## 5. Carry-overs and limitations

<Carried risks, `[OPEN]` decisions, review limitations and baseline failures.>

---

## 6. Specialist review and founder approval register

> Authoritative summary for tasks started after the protocol approval date (or after v1.1 approval for the specialist-specific fields). Full reports and evidence live in the execution record. Record planning consultations in the task document/execution record. Any omission of a matrix-required specialist must show its prior founder approval reference. Any post-review edit must be re-verified and affected scope re-reviewed before the row shows the final verdict.

| Task | Selected specialists and rationale | Assignments / scope and completion | Initial verdicts (per specialist, revision-bound) | Findings and classifications | Remediation (revision + regression-test evidence) | Second-review results (or `not required` per §9) | Conditions / dispositions | Final verification evidence (revision-bound) | Accepted residual risks (`MEDIUM`/non-blocking only) | Founder approval | Execution record |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `EP-XX-YYY` | <code-reviewer (mandatory) — always; architecture-reviewer — why; security-auditor — why; test-reviewer — why; non-selected rationale and any founder-approved omission ref> | <task ID, scope, files/requirements per specialist; pending/complete> | <code-reviewer: PASS/PASS WITH CONDITIONS/FAIL; security-auditor: ...; architecture-reviewer: ...; test-reviewer: ...> | <IDs, severity (`BLOCKING`, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFORMATIONAL`), evidence refs> | <confirmed findings corrected with revision + fail-before/pass-after test evidence; rejected findings with reasoning> | <relevant specialist second-review verdicts, prior-finding verification, new findings or `not required` rationale> | <condition refs resolved/re-reviewed, or `MEDIUM`/non-blocking founder-accepted refs; `BLOCKING`/`CRITICAL`/`HIGH` resolved only> | <checks rerun on final revision, evidence refs, Git diff reconciliation, gate results> | <none or founder-accepted `MEDIUM`/non-blocking residual risks with rationale and ref> | <PENDING / APPROVED reference / REJECTED> | `execution-records/EP-XX-YYY.md` |

---

**Tracker status:** current to <date>. Every later status change requires a task document, an execution record and this table, with specialist selection, review completion/verdicts, findings/remediation, condition dispositions, second-review results, final verification, accepted residual risks and founder approval recorded in §6 before `COMPLETED`. For a pre-existing tracker using a linked register, every new row and status-history entry must link to that register.
