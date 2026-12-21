# EP-03-061 — Phase evidence pack and traceability index

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-061` |
| **Task title** | Phase evidence pack and traceability index |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — evidence index; no runtime change |
| **Execution order** | 24 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage G |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Assemble an index mapping every EP-03 objective and completion criterion to an inspectable artefact — making the exit gate auditable by a third party rather than asserted.

## 3. Scope

### 3.1 Included

- `EP-03-EVIDENCE-INDEX.md` mapping all 26 work packages and the 24 phase completion criteria (C1–C24) to inspectable artefacts: services tests, ledger/reconciliation evidence, messaging/notification tests, visual baseline, audit samples, staging run, OpenAPI contract and every criterion with an artefact or an explicit gap.
- Requirement-to-control-to-evidence traceability per standards §19.11, with requirement classes R1–R5, owners and review dates; explicit list of what EP-03 does not prove (plan §13).
- Tally of criteria: met / partial / not applicable / unmet, each unmet row naming the condition that closes it; explicit statement that the index is not a closure and does not sign G5.

### 3.2 Excluded

- New implementation or fixes (use EP-03-062/remediation if gaps exist).
- Signing closure or changing task statuses without evidence.
- Production evidence or G4.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | One index links every EP-03 objective and completion criterion C1–C24 to an inspectable artefact or an explicit gap. | EP-03 plan §10 EP-03-061, §12 |
| R-02 | The index states what EP-03 does not prove (plan §13) and does not present a status sentence as evidence. | EP-03 plan §13; EES §7.2 |
| R-03 | Traceability records requirement class, control and evidence per standards §19.11; R1/R2 unknowns remain `[OPEN]`. | Standards §19.11–§19.12 |
| R-04 | Every work package's execution record and artefact is linked; unmet criteria name the closing condition. | EP-03 plan §12; EP-02-071 pattern |
| R-05 | The index is not a closure record and does not claim compliance or certification. | Standards §19.13; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** every EP-03 item.
- **Decisions:** entry record signed; all criteria evidence available or gaps recorded.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §11–§13, standards §19.11–§19.13 and `EP-02-EVIDENCE-INDEX.md` for format.
2. Collect execution records and artefacts for all 26 work packages; verify each link resolves to a real file, test, CI run or staging record.
3. Build the criterion table C1–C24 with state, evidence and closing condition for any unmet/partial row.
4. Add the work-package table, traceability register and "what EP-03 does not prove" section.
5. Verify no unsubstantiated claim and no secret/production personal data appears; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `documents/Task-Implementation/EP-02/EP-02-EVIDENCE-INDEX.md` | Index format, tally and traceability pattern |
| `documents/Task-Implementation/EP-03/execution-records/*` | Work-package evidence links |
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/` | Phase evidence root |
| Standards §19.11–§19.13 | Traceability and evidence rules |

Reuse check: EP-02 evidence index format exists; reuse it without creating a second structure.

## 8. Files and systems affected

- `documents/Task-Implementation/EP-03/EP-03-EVIDENCE-INDEX.md` (new)
- `documents/Task-Implementation/EP-03/execution-records/EP-03-061.md`
- Task document, tracker
- No runtime code or configuration

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All 26 work packages and 24 criteria are indexed with a working link or explicit gap. | Evidence index |
| DoD-02 | Each unmet/partial criterion names the condition that closes it and its owner. | Index |
| DoD-03 | Traceability register records requirement class, control and evidence; R1/R2 unknowns remain `[OPEN]`. | Index |
| DoD-04 | "What EP-03 does not prove" is stated. | Index |
| DoD-05 | No unsubstantiated compliance/certification claim; no secret or production personal data. | Review |
| DoD-06 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A third party can follow every criterion to an artefact without trusting the author.
- Gaps are explicit and are not hidden by status wording.
- The index is clearly not a closure record and does not claim the phase is complete.

## 11. Testing and validation

- Link check: every referenced path exists; every test/command result matches the execution record.
- Cross-check criterion tally against execution records and staging evidence.
- `pnpm docs:check`; secret/PII review of the index.

## 12. Risks and considerations

- A stale or broken link is an unmet criterion; verify paths at assembly time.
- Do not convert partial evidence into "met"; the EP-02 C14 VFD retirement precedent shows not-applicable is not met.
- No production evidence; staging test-mode only.
- Keep the index factual and free of legal/compliance assertions.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` for the evidence-index artefact — not phase closure |
| **Execution date** | 2026-12-21 |
| **Execution record** | `documents/Task-Implementation/EP-03/execution-records/EP-03-061.md` |
| **Blocked by** | — |
| **Notes** | `documents/Task-Implementation/EP-03/EP-03-EVIDENCE-INDEX.md` created with all 26 work packages, C1–C24 criterion evidence and status, partial/unmet register with owners and closing conditions, `REQ-001`–`REQ-022` R1–R5 traceability register (R1/R2 `[OPEN]`), run/probe index, plan §13 non-proofs and non-closure statement. Tally: **20 met, 2 partial (C18 RLS runtime-role gap; C19 additive tokens/baseline approval route), 0 not applicable, 2 unmet (C23 review pending `EP-03-062`; C24 closure pending `EP-03-063`)**. All referenced paths checked; docs/format/secret/governance checks passed. No runtime, test, migration, token or prototype change. **This index is not closure and does not sign G5; `EP-03-062` is next.** |
