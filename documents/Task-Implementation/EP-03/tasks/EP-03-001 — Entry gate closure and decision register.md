# EP-03-001 — Entry gate closure and decision register

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-001` |
| **Task title** | Entry gate closure and decision register |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — phase gate record; any decision that widens authority or settles a business rule remains `[FOUNDER]` |
| **Execution order** | 1 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage A |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Verify EP-02's G5 closure evidence and record every EP-03 entry decision and G0 scope reading before any package becomes `Ready`. The task outcome is either a signed entry record that opens EP-03, or a `BLOCKED` record naming every unmet condition and owner.

## 3. Scope

### 3.1 Included

- Verification of EP-02's G5 closure evidence: closure record, evidence index, review record and tracker; confirm the inherited capabilities and carry-overs.
- Recording the entry-gate verification for the five EP-03 entry conditions: EP-02 exit; BD-D03; BD-D04; trade verification lane SLA; ranking engine input authority.
- Recording every EP-03 decision with its owning register, state, owner and effect — including BD-D02 fee structure/rates, BD-D07/currency, contract/milestone requirement, review semantics, messaging encryption scope, scheduling rules, retention, KYC/AML applicability, reviewer independence, payout destination count and self-dealing exceptions.
- Recording the twelve plan §5.3 G0 scope readings, including a proposed ranking-input set that requires founder/architect approval (not a decision).
- Recording the inherited EP-02 carry-overs and repository observations (empty `services`/`messaging` modules, existing shared contracts, finance/escrow state, frontend baseline).
- Creating the EP-03 phase overview, execution tracker, 26 task implementation plans and DoDs, and the execution record.
- Setting EP-03 to `Ready` only if every entry condition is evidenced; otherwise recording `BLOCKED` with named owners and closure evidence.

### 3.2 Excluded

- Making any founder or architect decision or choosing a default for an `[OPEN]` item.
- Signing the entry record or EP-03's G5.
- Implementing any services, messaging, finance, frontend or staging task.
- Editing `src/app/App.tsx`, `ARCHITECTURE.md`, `VISION.md`, the permission matrix, the database rules or the visual identity document.
- Creating a second decision register; `ARCHITECTURE.md` §16.4 remains the single consolidated register.
- Treating a verbal position or a recommendation as a recorded decision.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | EP-02 exits through G5 with a signed closure record; the closure and its evidence index are linked, not inferred from commit activity. | EP-03 plan §1, §8.1; `EP-02-G5-CLOSURE.md` |
| R-02 | BD-D03 is decided in full: release triggers, holding/inspection window, dispute outcomes, refunds, cancellation, partial release, failed payment and chargeback handling. | EP-03 plan §1, §5.3 #3; roadmap §21 BD-D03; `ARCHITECTURE.md` §16.4 #11 |
| R-03 | BD-D04 is decided and names the services activities (`services.hire`, `services.offer`) in the launch configuration. | EP-03 plan §1; roadmap §18/§21 BD-D04; `ARCHITECTURE.md` §16.4 #3 |
| R-04 | The trade verification lane is recorded as operating within its SLA, with a measurement method and evidence. | EP-03 plan §1, §8.3 |
| R-05 | The ranking engine's inputs are documented and free of client-supplied authority; no client score/weight, AI or paid promotion is accepted. | EP-03 plan §1, §4 TG-03, §5.3 #5; EES §6.6 |
| R-06 | Every G0 scope reading in plan §5.3 (items 1–12) is recorded, with its status and owner. | EP-03 plan §5.3 |
| R-07 | Every decision is recorded with its owning register, owner, state and blocking effect; no decision is invented, defaulted or attributed to an agent. | EES §5.6; `AGENTS.md` §4A; standards §19.2 |
| R-08 | Inherited EP-02 carry-overs are carried forward explicitly; none is assumed fixed. | EP-02 closure §4–§5 |
| R-09 | Phase status is `Ready` only when every entry condition is evidenced; otherwise `Not started` / `BLOCKED` with named owners and closure evidence. | EP-03 plan §1; EES §7.1, §9.1 |
| R-10 | All 26 EP-03 task documents exist, trace to the phase plan, carry a DoD, and pass `pnpm docs:check`; no application code or schema changes. | Protocol §2–§4; EES §8.1 |

## 5. Dependencies

| Dependency | State at execution |
|---|---|
| `EP-02-073` G5 closure | **Met** — signed 2026-12-20; `EP-02-G5-CLOSURE.md`; `C24` met; `C14` Not applicable — VFD retired; tally 23 / 0 / 1 / 0 |
| EP-02 evidence index and review | **Met** — `EP-02-EVIDENCE-INDEX.md`, `EP-02-072-REVIEW.md` present |
| BD-D03 | **Met — decided 2026-12-20** — acceptance + 7-day auto-release; disputes while held; full release/full refund/partial split via dual control; refunds to wallet; cancellation, failed payment and chargeback rules recorded in `EP-03-ENTRY-RECORD.md` §3.1 |
| BD-D04 | **Met — decided 2026-12-20** — `services.hire` and `services.offer` included in the launch configuration; other activities decided separately (`EP-03-ENTRY-RECORD.md` §3.1) |
| Trade verification lane operating SLA | **Met — recorded 2026-12-20** — median ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours); founder attestation; staging timing evidence (`EP-02-070` §5e) |
| Ranking engine input authority | **Met — approved 2026-12-20** — server-controlled inputs and deterministic order approved (`EP-03-ENTRY-RECORD.md` §3.1, §4A); EP-03-003 writes the specification |
| Task-level G0 decisions | **Open** — launch currency, contracts/milestones, fee numbers, review semantics, messaging encryption, scheduling, screen composition, retention, KYC/AML applicability, payout destination count and self-dealing exceptions must be recorded before their dependent packages |

## 6. Implementation plan

1. Read the approved EP-03 plan, EES §6.6, §7, §8, §9, `AGENTS.md`, `VISION.md` §10, roadmap §18/§21 and `ARCHITECTURE.md` §16.4.
2. Inspect `EP-02-G5-CLOSURE.md`, `EP-02-EVIDENCE-INDEX.md`, `EP-02-072-REVIEW.md`, the EP-02 tracker and the EP-02 entry record; do not infer closure from commits or staging activity.
3. Inspect the repository: the ten module boundaries, empty `services`/`messaging` modules and schemas, shared contracts, capability rules, finance/escrow state, worker/outbox, storage/scanner and frontend slice.
4. Verify each of the five entry-gate conditions against its owning document; record the evidence inspected and the state.
5. Record every open decision and G0 reading with its owning register, state, owner and blocking effect; record the proposed ranking inputs as a proposal requiring approval.
6. Record the inherited EP-02 carry-overs and the task-level dependency map.
7. Create `PHASE_OVERVIEW.md`, `PHASE_EXECUTION_TRACKER.md` and all 26 task documents using the standard 13-section format.
8. Write `EP-03-ENTRY-RECORD.md` as a `BLOCKED` record; do not sign it.
9. Run `pnpm docs:check` (or `node scripts/check-work-packages.mjs`), trace every task document to a plan heading, and confirm no application code changed.
10. Write the execution record, update this task document and the tracker.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-ENTRY-RECORD.md` | Entry-record structure, decision register and blocker matrix |
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md` | EP-02 closure verification and inherited conditions |
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-01/EP-01-ENTRY-RECORD.md` | Entry-record structure, G0 rulings and signature limitations |
| `documents/Task-Implementation/EP-02/PHASE_OVERVIEW.md`, `PHASE_EXECUTION_TRACKER.md`, `tasks/EP-02-001*.md` | Documentation format and status vocabulary |
| `documents/Engineering-Execution/Engineering-Execution-Structure/ENGINEERING_EXECUTION_STRUCTURE.md` | §6.6 phase definition, §7 gates, §8 work-package protocol, §9 status vocabulary |
| `documents/Business-Roadmap/Business-Development-Roadmap.md` | BD-D02, BD-D03, BD-D04, BD-D07, BD-D10 and the decision register |
| `documents/Context/ARCHITECTURE.md` §16.4 | Single consolidated open-decision register |
| `documents/Context/Unified-Account-and-Activity-Permission-Matrix.md` | Capabilities, lanes, KYC and derived roles |
| `packages/shared/src/*`, `server/src/domain/capabilities.ts`, `server/src/modules/*/index.ts` | Verified repository starting position; no parallel implementation created |
| `scripts/check-work-packages.mjs` | Phase-plan/task-document governance gate; already supports EP-03 stage blocks |

No new decision register is created. `ARCHITECTURE.md` §16.4 remains the single consolidated register.

## 8. Files and systems affected

| Path | State |
|---|---|
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` | Created — `BLOCKED` |
| `documents/Task-Implementation/EP-03/PHASE_OVERVIEW.md` | Created — phase status and entry blockers |
| `documents/Task-Implementation/EP-03/PHASE_EXECUTION_TRACKER.md` | Created — 26 tasks, `EP-03-001` `BLOCKED` |
| `documents/Task-Implementation/EP-03/tasks/EP-03-001 — Entry gate closure and decision register.md` | This document |
| `documents/Task-Implementation/EP-03/tasks/EP-03-002 … EP-03-063*.md` | Created — 25 pending task documents |
| `documents/Task-Implementation/EP-03/execution-records/EP-03-001.md` | Created — execution record |

No application code, schema, migration, capability, configuration, dependency or prototype file was changed.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | EP-02 G5 is verified from the closure record and evidence index, not from commit or staging activity | Entry record §1–§2 with linked `EP-02-G5-CLOSURE.md` and `EP-02-EVIDENCE-INDEX.md` |
| DoD-02 | Each of the five entry-gate conditions is verified with state, evidence and owner | Entry record §1 |
| DoD-03 | Every relevant decision is recorded with its owning register, state, owner and effect | Entry record §3 |
| DoD-04 | Every plan §5.3 G0 scope reading is recorded with its status; no default invented | Entry record §4 |
| DoD-05 | Inherited EP-02 carry-overs are recorded and not assumed fixed | Entry record §5 and overview §4.4 |
| DoD-06 | Phase status is `Ready` or `BLOCKED` with named owners and closure evidence | Entry record §6 and tracker |
| DoD-07 | No decision is invented, defaulted or attributed to an agent; entry record is unsigned where the gate is unmet | Review of the record |
| DoD-08 | All 26 EP-03 task documents exist, trace to the plan and carry DoD, acceptance criteria and test plans | `pnpm docs:check` output; heading trace |
| DoD-09 | Task document, tracker and execution record are current | Links |
| DoD-10 | No application code, schema, migration or prototype file changed | `git diff --stat` review |

**DoD result: met.** All ten DoD conditions are satisfied: the entry record is signed on the founder's recorded 2026-12-20 decisions, the entry gate is met (5/5), the phase is `Ready`, and the 26 task documents pass the governance gate. The task is `COMPLETED`.

## 10. Acceptance criteria

- A third party can inspect the entry record and see, for each entry condition, whether it is met, the evidence inspected and the owner of any gap.
- The record names every entry decision with its approval source, and records the remaining task-level G0 decisions with owners and closing conditions.
- No `[OPEN]` decision is presented as decided or defaulted; recorded decisions carry their approval source.
- EP-03 is `Ready`, `EP-03-001` is `COMPLETED`, and `EP-03-002`/`EP-03-003` are eligible; the remaining implementation tasks stay `PENDING` until their dependencies and G0 decisions are met.
- All 26 task documents are present, use the standard 13-section format and pass the work-package governance gate.
- The entry record states what EP-03 does not do (no production release, no marketplace implementation, no second decision register).

## 11. Testing and validation

| Test | Method | Result |
|---|---|---|
| T-01 | Inspect `EP-02-G5-CLOSURE.md`, `EP-02-EVIDENCE-INDEX.md`, `EP-02-072-REVIEW.md` | **Pass** — G5 signed 2026-12-20; 23 met / 0 partial / 1 not applicable (`C14`) / 0 unmet; evidence index present |
| T-02 | Inspect roadmap §18/§21 BD-D03, `EP-02-ENTRY-RECORD.md` decision 8, `ARCHITECTURE.md` §16.4 #11; founder decision 2026-12-20 | **Pass** — BD-D03 decided 2026-12-20 (release timing, 7-day auto-release, disputes, refunds, cancellation, chargeback); recorded in entry record §3.1 |
| T-03 | Inspect roadmap §18/§21 BD-D04, `ARCHITECTURE.md` §16.4 #3, matrix §18 #3, database rules §13 #6; founder decision 2026-12-20 | **Pass** — BD-D04 decided 2026-12-20 naming `services.hire` and `services.offer` in scope; recorded in entry record §3.1 |
| T-04 | Trade-lane SLA decision and staging timing evidence | **Pass** — median ≤ 1 business day / 90th percentile ≤ 3 business days (WAT business hours) recorded 2026-12-20; staging evidence 2026-12-20 trade submitted ~05:50:33Z, approved 06:02:09Z (`EP-02-070` §5e) |
| T-05 | Ranking input approval 2026-12-20 | **Pass** — server-controlled inputs and deterministic order approved; recorded in entry record §3.1 and §4A |
| T-06 | Inspect `services` and `messaging` modules and initial schema migration | **Pass** — empty boundaries and empty schemas; no prior application tables |
| T-07 | Trace every EP-03 task filename to a plan heading | **Pass** — 26 task headings, 26 task documents |
| T-08 | Run `pnpm docs:check` | **Pass** — work-package governance passes with EP-03 stage-block identifiers |
| T-09 | Confirm no application code, schema or prototype change | **Pass** — documentation only |

## 12. Risks and considerations

| Risk | Impact | Handling |
|---|---|---|
| Entry decisions remain open | EP-03 cannot start; every task stays `PENDING` | Record each blocker and owner; re-execute this task after decisions are recorded — **resolved 2026-12-20**: all four entry decisions recorded |
| An open decision is defaulted | Implementation encodes an assumption about money, disputes, ranking or reviews | Record as `[OPEN]`; no implementation until the owner decides; proposals labelled as proposals |
| BD-D04 Explore-first recommendation excludes Offer services | EP-03's Earn side could be out of launch scope | Record explicitly that any decision must name both `services.hire` and `services.offer`, or state that Offer services is out of the launch configuration — **resolved**: both services activities recorded in launch scope |
| Ranking inputs are approved informally | Client-supplied score/weight or undisclosed ordering enters discovery | Require an approved written specification with inputs, order, tie-breakers and exclusions; contract tests reject unknown fields |
| EP-02 carry-overs are forgotten | Pre-production controls such as shared rate limiting and webhook limits are assumed fixed | Carry them in the entry record and overview; reference them in affected tasks |
| The phase plan awaits formal approval | Documentation could be mistaken for phase approval | Record that the founder's instruction to execute EP-03 and the recorded entry decisions opened the phase; the plan document's own status line is unchanged |
| `services` capabilities already registered differ from matrix §9.3 | Unverified or unapproved professionals could pass a capability check | Record the gaps in the entry record; EP-03-002 aligns the rules with allow/deny tests |
| Task documents are mistaken for implementation | Status could be overstated | Status vocabulary and evidence rule enforced; all implementation tasks remain `PENDING` |

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` — entry gate met; phase `Ready` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-001.md` |
| **Blocked by** | — (B-01–B-04 closed 2026-12-20) |
| **Next action** | Begin `EP-03-002` (and `EP-03-003` may overlap) |
