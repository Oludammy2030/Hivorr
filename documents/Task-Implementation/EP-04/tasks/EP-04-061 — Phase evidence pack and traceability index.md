# EP-04-061 — Phase evidence pack and traceability index

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-061` |
| **Task title** | Phase evidence pack and traceability index |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — phase evidence index and traceability record; documentation only |
| **Execution order** | 30 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage G |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Assemble an index mapping every EP-04 objective, work package and completion criterion (`C1`–`C24`)
to an inspectable artefact, with the requirement-to-control-to-evidence traceability register and
explicit gaps, so the exit gate is auditable by a third party rather than asserted.

## 3. Scope

### 3.1 Included

- `documents/Task-Implementation/EP-04/EP-04-EVIDENCE-INDEX.md` mapping:
  - all 32 work packages to execution records, code/migrations/tests/evidence or explicit gaps;
  - completion criteria `C1`–`C24` to artefacts with status Met / Partial / Not applicable / Unmet
    and an honest tally at preparation time;
  - phase objectives/TG-01–TG-20 to evidence and the plan §13 "what EP-04 deliberately does not
    prove".
- Requirement-to-control-to-evidence traceability register `REQ-###` with class R1–R5, source,
  control, test, evidence, owner, status, last verified and gaps; R1/R2 questions remain `[OPEN]`
  (retention, KYC/AML applicability, cross-border/lawful basis, consumer-protection terms).
- Partial/unmet register with owners and closing conditions (e.g. any `C` blocked pending
  G0-01/G0-03/G0-10, review/closure pending at preparation time); staging digest and test-mode
  limits; inherited EP-03/EP-02 carry-overs not claimed fixed.
- Explicit statement that the index is not closure, does not sign G5 and does not open EP-05.
- Link audit across task docs/execution records/evidence and `pnpm docs:check`.

### 3.2 Excluded

- Writing new implementation code/tests/migrations or fixing findings (`EP-04-062` remediation
  may follow separately).
- Security/quality review conclusions (`EP-04-062`).
- Founder G5 closure signature (`EP-04-063`); no closure or EP-05 opening claim.
- Editing `ARCHITECTURE.md`, `VISION.md`, matrix, database rules, standards, `VISUAL-IDENTITY.md`,
  `src/app/App.tsx`.
- Presenting staging test-mode/synthetic evidence as production proof.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Index maps all 32 EP-04 work packages to inspectable artefacts or explicit gaps. | EP-04 plan §10 EP-04-061 |
| R-02 | Index maps `C1`–`C24` with status and honest tally; a criterion without an artefact is unmet. | EP-04 plan §12; standards §19.8 |
| R-03 | Traceability register classifies requirements R1–R5 with source/control/test/evidence/owner/status/gaps; R1/R2 unresolved recorded `[OPEN]`. | Standards §19.2, §19.11 (`TRC-01`–`TRC-06`) |
| R-04 | Partial/unmet register names owner and closing condition; no criterion silently relabelled. | EP-03 evidence-index pattern; standards §19.11 |
| R-05 | Plan §13 non-proofs and staging test-mode/synthetic limitations explicitly recorded. | EP-04 plan §13; standards §19.6, `AUD-55` |
| R-06 | Inherited carry-overs (`C18`, `C19`, `M-07`, `M-01`–`M-11`/`L-01`–`L-13`, `M-02`/`M-03`/`EP-02-044`, R1/R2) shown as carried, not fixed. | Entry record §2.1; EP-03 closure |
| R-07 | Link audit verifies referenced paths exist; docs/format/secret/governance checks pass. | Standards §19.8; `scripts/check-work-packages.mjs` |
| R-08 | Explicit non-closure statement; no G5 signature; no production/G4 claim; no EP-05 opening. | EP-04 plan §14; EES §7.1 G5; protocol §12 |
| R-09 | Evidence identifiers stable, no secret/production personal data included. | Standards `AUD-53`–`AUD-56` |
| R-10 | Documentation only; no runtime/asset change. | Protocol §16; `AGENTS.md` §3 |

## 5. Dependencies

- **Task dependencies:** every EP-04 item (implementation, staging evidence, visual baseline).
  Review and closure (`EP-04-062`/`063`) are pending when the index is prepared and recorded as
  unmet criteria until completed.
- **Open decisions:** G0-01/G0-03/G0-10 and any resulting blocked evidence recorded as gaps, not
  hidden.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-061, §11–§14, EP-03 evidence index pattern and
   standards §19.8, §19.11.
2. Gather all EP-04 execution records, task statuses, staging evidence (`EP-04-060`), visual
   evidence (`EP-04-054`), migration/test/CI references and review records available.
3. Build the evidence index: work-package map, `C1`–`C24` map with tally and partial/unmet
   register, requirement traceability `REQ-###` (R1–R5), carry-over register, tests/evidence
   references, plan §13 non-proofs and non-closure statement.
4. Verify every referenced path exists (link audit) and no secret/production personal data is
   present; record evidence dates/digests/environment accurately.
5. Run `pnpm docs:check`, format/secret checks; update task doc, tracker and execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `documents/Task-Implementation/EP-03/EP-03-EVIDENCE-INDEX.md` | Evidence-index structure, tally, partial/unmet register, `REQ-###` traceability |
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-062-REVIEW.md` | Criteria/evidence references and non-independence wording |
| `documents/Task-Implementation/EP-04/PHASE_EXECUTION_TRACKER.md` | Status/records source |
| `documents/Task-Implementation/EP-04/execution-records/*` | Work-package evidence |
| `scripts/check-work-packages.mjs`, `scripts/secret-scan.mjs`, `scripts/format-check.mjs` | Governance/doc/secret checks |

Reuse check: EP-03's evidence index and traceability register already establish the format and
level of evidence; EP-04 extends that template to its 32 packages and `C1`–`C24` without inventing
a new register structure.

## 8. Files and systems affected

- `documents/Task-Implementation/EP-04/EP-04-EVIDENCE-INDEX.md` (new).
- This task document and `documents/Task-Implementation/EP-04/execution-records/EP-04-061.md`.
- Tracker status/links updated by execution protocol; no application, schema, contract, config or
  prototype changes.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All 32 work packages mapped to artefacts or explicit gaps. | Evidence index |
| DoD-02 | `C1`–`C24` mapped with honest status and tally; partial/unmet register with owners/closing conditions. | Evidence index |
| DoD-03 | `REQ-###` traceability register with R1–R5 classification, source/control/test/evidence/owner/status/gaps; R1/R2 `[OPEN]`. | Evidence index |
| DoD-04 | Plan §13 non-proofs and staging test-mode limitations stated; carry-overs shown not fixed. | Evidence index |
| DoD-05 | Link audit passes and docs/format/secret checks pass; no secrets/production personal data. | Command output |
| DoD-06 | Explicit non-closure statement; no G5 signature or EP-05 opening claim. | Evidence index |
| DoD-07 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A third party can follow the index from any objective/criterion/work package to a concrete
  artefact or an explicit gap with owner and closing condition.
- The tally is honest (including partial/unmet criteria such as review/closure pending at
  preparation time) and not overstated.
- Traceability register classifies requirements and keeps unresolved R1/R2 questions `[OPEN]`.
- Non-proofs, test-mode limits and carried residuals are explicit; the index states it is not
  closure.
- All referenced links resolve and checks pass.

## 11. Testing and validation

- Link audit over every referenced path; `pnpm docs:check`, `node scripts/format-check.mjs`,
  `pnpm security:secrets`.
- Spot-check evidence identifiers/dates/digests against execution records.
- Record actual results in the execution record.

## 12. Risks and considerations

- Overstating criteria or marking pending review/closure as met would repeat the v1 failure mode;
  keep unmet/partial honest.
- Evidence must be contemporary, not reconstructed; use recorded execution outputs and dates.
- Do not include secrets or production personal data in evidence.
- EP-04 may have blocked criteria due to G0-01/G0-03/G0-10; record them explicitly rather than
  implying completion.
- The index is a governance artefact, not a founder signature or production claim.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `PENDING` |
| **Execution date** | — |
| **Execution record** | — |
| **Blocked by** | — (depends on execution evidence from all packages; records gaps honestly) |
| **Notes** | Runs after `EP-04-060`; precedes `EP-04-062` |
