# EP-04-001 — Entry gate closure and decision register

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-001` |
| **Task title** | Entry gate closure and decision register |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — phase gate record; every decision that widens authority or settles a financial rule remains `[FOUNDER]` |
| **Execution order** | 1 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage A |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Verify EP-03's G5 closure evidence and record every EP-04 entry decision and G0 scope reading before
any implementation package becomes eligible. The outcome is either a signed entry record opening
EP-04 or a `BLOCKED` record naming every unmet condition and owner.

## 3. Scope

### 3.1 Included

- Verification of EP-03's G5 closure evidence: closure record, evidence index, review record, task
  records and tracker; confirmation of inherited capabilities and carry-overs.
- Recording the entry-gate verification for the five EP-04 entry conditions: EP-03 exit; map/geo
  provider decided; logistics verification lane operating within its SLA; BD-D04 naming commerce
  and errand in the launch configuration; split arithmetic specified and signed off as a financial
  rule.
- Recording every EP-04 decision with its owning register, state, owner and effect — including
  D-04-01–D-04-08 (launch configuration, shared logistics request pool, Mapbox behind
  `GeoProvider`, logistics-lane SLA, multi-payee split rule, 48-hour auto-release/cancellation
  rule, three-party boundary, NGN only) and inherited decisions (BD-D03, business profile, KYC
  ladder, custody, retention, KYC/AML, self-dealing, AI exclusion, reviewer independence).
- Recording the ten plan §5.4 G0 scope readings with status, owner and blocking effect; keeping
  genuinely undecided items `[OPEN]` rather than defaulting them.
- Recording the Mapbox/`GeoProvider` configuration contract and key-management rules.
- Recording inherited EP-03/EP-02 carry-overs and repository observations.
- Creating the EP-04 phase overview, execution tracker, all 32 task implementation plans and DoDs,
  and the execution record.
- Setting EP-04 to `Ready` only if every entry condition is evidenced; otherwise recording
  `BLOCKED` with named owners and closure evidence.

### 3.2 Excluded

- Making any founder or architect decision or choosing a default for an `[OPEN]` item.
- Signing the entry record or EP-04's G5 on the founder's behalf; creating a runtime asset.
- Implementing any EP-04 contract, schema, migration, service, endpoint, worker, integration or UI.
- Editing `src/app/App.tsx`, `ARCHITECTURE.md`, `VISION.md`, the permission matrix, the database
  rules, the standards or `VISUAL-IDENTITY.md`.
- Creating a second decision register; `ARCHITECTURE.md` §16.4 remains the single register.
- Treating an agent recommendation as a recorded decision.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | EP-03 exits through G5 with a signed closure record; the closure, evidence index and review are linked, not inferred from commit activity. | EP-04 plan §1, §8.1; `EP-03-G5-CLOSURE.md` |
| R-02 | The map/geo provider is decided: Mapbox behind the platform `GeoProvider` port; routing optimisation deferred to EP-05. | EP-04 plan §1, §5.3 D-04-03; `ARCHITECTURE.md` §16.4 #18 |
| R-03 | The logistics verification lane is recorded as operating within its SLA, with attestation and staging timing evidence. | EP-04 plan §1, §5.3 D-04-04, §8.2 |
| R-04 | BD-D04 records Buy, Sell, Errand and Provide logistics in EP-04 scope and the launch configuration, NGN only; Hire/Offer remain live from EP-03. | EP-04 plan §5.3 D-04-01, D-04-08 |
| R-05 | The multi-payee split arithmetic is specified and signed off as a financial rule (0→5% seller commission, delivery/errand fee formula, 80/20 rider/platform, integer minor units, half-up, sum invariant, KYC-gated payees, no code defaults, fail-closed configuration). | EP-04 plan §3.1, §5.3 D-04-05 |
| R-06 | Release, auto-release and cancellation rules follow D-04-06 (immediate confirmation, 48-hour auto-release, dispute block, pre-dispatch full refund, post-dispatch dispute-only, dual control, atomic unwind). | EP-04 plan §5.3 D-04-06 |
| R-07 | Every plan §5.4 G0 scope reading is recorded with a state, owner and blocking effect; no undecided item is defaulted. | EP-04 plan §5.4; `AGENTS.md` §4A; standards §19.2 |
| R-08 | The Mapbox configuration contract records key classification, secret handling, failure behaviour, retention and scope boundary without creating a runtime secret or client exposure. | EP-04 plan §5.3 D-04-03, §5.4 #7; `AGENTS.md` §4A |
| R-09 | Inherited EP-03/EP-02 carry-overs are recorded and not assumed fixed. | `EP-03-G5-CLOSURE.md` §1.1, §4, §5 |
| R-10 | All 32 EP-04 task documents exist, trace to the phase plan, carry a DoD, and pass `pnpm docs:check`; no application code, schema, migration or prototype file changes. | Protocol §3; EES §8.1; `scripts/check-work-packages.mjs` |

## 5. Dependencies

| Dependency | State at execution |
|---|---|
| `EP-03-063` G5 closure | **Met** — signed 2026-12-21; `C24` met; tally 22 met / 2 partial (`C18`, `C19`, accepted as disclosed) / 0 not applicable / 0 unmet |
| EP-03 evidence index, review and tracker | **Met** — `EP-03-EVIDENCE-INDEX.md`, `EP-03-062-REVIEW.md`, `PHASE_EXECUTION_TRACKER.md` present |
| Map/geo provider decision | **Met — D-04-03 decided 2026-12-21** — Mapbox behind `GeoProvider` |
| Logistics-lane SLA and evidence | **Met — D-04-04 recorded 2026-12-21** — same as trade lane; attestation; staging timing evidence `EP-02-070` §5e (logistics case `CASE-B4487BF20`, ~17 minutes) |
| BD-D04 launch configuration | **Met — D-04-01/D-04-08 decided 2026-12-21** — Buy, Sell, Errand, Provide logistics; NGN only |
| Multi-payee split financial rule | **Met — D-04-05 decided 2026-12-21** — full rule recorded |
| Release/auto-release/cancellation rule | **Met — D-04-06 decided 2026-12-21** |
| Task-level G0 decisions | **Recorded; G0-01, G0-03, G0-05 precision/retention and G0-10 remain open** for their dependent packages only (not entry blockers) |

## 6. Implementation plan

1. Read the EP-04 plan, EES §6.7–§9, `AGENTS.md`, `VISION.md`, roadmap, `ARCHITECTURE.md` §9 and
   §16.4, the permission matrix, database rules, engineering standards and OWASP baseline.
2. Inspect `EP-03-G5-CLOSURE.md`, `EP-03-EVIDENCE-INDEX.md`, `EP-03-062-REVIEW.md`, the EP-03
   tracker and closure task record; do not infer closure from commits.
3. Inspect the repository: empty `market`/`errands`/`logistics` modules and schemas, shared
   contracts and capability rules, finance/escrow interfaces, platform/audit/outbox, messaging and
   admin spine, worker/integration adapters, route manifest, prototype screens and staging
   readiness.
4. Verify each of the five entry-gate conditions against its evidence and record its state.
5. Record D-04-01–D-04-08 and inherited decisions with owning register, state, owner and effect.
6. Record the ten plan §5.4 G0 readings; keep undecided items `[OPEN]` with owners and blocking
   effects; record the Mapbox configuration contract.
7. Record inherited carry-overs and repository observations.
8. Create the EP-04 phase overview, execution tracker and all 32 task documents in the standard
   13-section format with task-specific implementation plans and DoDs.
9. Write `EP-04-ENTRY-RECORD.md`; mark `SIGNED` only because the five entry conditions are met
   from the founder's recorded decisions and linked evidence.
10. Run `pnpm docs:check`, trace every task filename to a plan heading, verify no application code
    changed, and write the execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` | Entry-record structure, decision register, G0 register, approval source |
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-G5-CLOSURE.md` | EP-03 closure and inherited carry-overs |
| `documents/Task-Implementation/EP-03/PHASE_OVERVIEW.md`, `PHASE_EXECUTION_TRACKER.md`, `tasks/EP-03-*.md`, `execution-records/EP-03-001.md` | Documentation format, status vocabulary, execution records |
| `documents/Engineering-Execution/Engineering-Phase-Plan/EP-04 — Three-Party Commerce Orchestration Engine.md` | Governing plan: §1–§14, D-04-01–D-04-08, 32 work packages |
| `documents/Context/ARCHITECTURE.md` §9, §16.4 | Module ownership, contract conventions, open decision register |
| `documents/Context/Unified-Account-and-Activity-Permission-Matrix.md` | Capability matrix §9.3, cross-activity boundaries §9.4, deactivation §12.5 |
| `packages/shared/src/*`, `server/src/domain/capabilities.ts`, `server/src/modules/*/index.ts` | Verified repository starting position; no parallel implementation created |
| `scripts/check-work-packages.mjs` | Phase-plan/task-document governance gate; already supports EP-04 stage blocks |

No new decision register is created. `ARCHITECTURE.md` §16.4 remains the single consolidated
register. No existing runtime component is duplicated.

## 8. Files and systems affected

| Path | State |
|---|---|
| `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` | Created — signed entry record |
| `documents/Task-Implementation/EP-04/PHASE_OVERVIEW.md` | Created — phase overview |
| `documents/Task-Implementation/EP-04/PHASE_EXECUTION_TRACKER.md` | Created — 32-task tracker |
| `documents/Task-Implementation/EP-04/tasks/EP-04-001 — Entry gate closure and decision register.md` | This document |
| `documents/Task-Implementation/EP-04/tasks/EP-04-002 — EP-04-063*.md` (31 files) | Created — pending task documents |
| `documents/Task-Implementation/EP-04/execution-records/EP-04-001.md` | Created — execution record |

No application code, schema, migration, capability, configuration, dependency or prototype file
was changed.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | EP-03 G5 is verified from the closure record, evidence index and review, not from commit activity | Entry record §1–§1.1 with linked closure and evidence index |
| DoD-02 | Each of the five entry-gate conditions is verified with state, evidence and owner | Entry record §1 |
| DoD-03 | Every entry decision is recorded with owning register, state, owner and effect; D-04-01–D-04-08 transcribed exactly | Entry record §3, §3.1 |
| DoD-04 | Every plan §5.4 G0 scope reading is recorded with status; open items stay `[OPEN]` | Entry record §4, §6.1 |
| DoD-05 | Mapbox/`GeoProvider` configuration contract recorded without exposing or creating a secret | Entry record §4A |
| DoD-06 | Inherited EP-03/EP-02 carry-overs are recorded and not assumed fixed | Entry record §2.1 |
| DoD-07 | Phase status is `Ready` (or `BLOCKED` with named owners); entry record is `SIGNED` only on evidenced entry | Entry record §1, §6; tracker |
| DoD-08 | No decision is invented, defaulted or attributed to an agent | Review of entry record §3–§4 |
| DoD-09 | All 32 EP-04 task documents exist, trace to plan headings and pass `pnpm docs:check` | Command output; heading trace |
| DoD-10 | Task document, tracker, overview and execution record are current; no application code/schema/prototype changed | `git status` and record links |

**DoD result: met.** All ten applicable DoD conditions are satisfied: the entry gate is met 5 of 5
from the founder's recorded 2026-12-21 decisions and linked EP-03 closure evidence; the 32 task
documents pass the work-package governance gate; no runtime file changed. Task is `COMPLETED`.

## 10. Acceptance criteria

- A third party can inspect the entry record and see, for each entry condition, whether it is met,
  the evidence inspected and the owner.
- The record states D-04-01–D-04-08 with their approval source and records remaining task-level G0
  items with owners, status and blocking effect; no `[OPEN]` item is presented as decided.
- The Mapbox configuration contract is explicit and contains no secret value.
- EP-03 closure status and inherited carry-overs are visible; production/G4 are explicitly not opened.
- EP-04 is `Ready`, `EP-04-001` is `COMPLETED`, `EP-04-002` is next eligible; all 32 task documents
  exist in the standard 13-section format and the governance gate passes.

## 11. Testing and validation

| Test | Method | Result |
|---|---|---|
| T-01 | Inspect `EP-03-G5-CLOSURE.md`, `EP-03-EVIDENCE-INDEX.md`, `EP-03-062-REVIEW.md` | **Pass** — G5 signed 2026-12-21; `C24` met; 22 met / 2 partial (`C18`, `C19`) / 0 NA / 0 unmet; evidence index and review present |
| T-02 | Verify the five entry conditions against plan §5.3, EP-02/EP-03 evidence and staging timing record | **Pass** — 5/5 met; D-04-01–D-04-08 recorded; logistics timing `EP-02-070` §5e |
| T-03 | Inspect modules, shared contracts, capability rules, finance interfaces, worker/integrations and frontend route manifest | **Pass** — empty market/errands/logistics boundaries and schemas; finance escrow/ledger/payout interfaces present; no GeoProvider/Mapbox adapter yet; EP-04 vocabulary absent |
| T-04 | Verify current staging readiness and digest | **Pass** — `GET https://staging.hivorr.com/api/v1/health/ready` at `2026-12-21T05:05:30.635Z` returned `releaseSha: eb278301708721883f40b21390f5fa1882617988`, `status: ready`, `configuration: ok`, `database: ok` |
| T-05 | Trace every EP-04 task filename to a plan heading | **Pass** — 32 plan headings, 32 task documents |
| T-06 | `pnpm docs:check` (`node scripts/check-work-packages.mjs`) | **Pass** — `work-package governance: PASS (5 phase plans, 151 allocated identifiers)` |
| T-07 | `node scripts/format-check.mjs` | **Pass** — `format:check: OK — 195 changed file(s) formatted` |
| T-08 | Confirm no application code, schema, migration or prototype change | **Pass** — documentation only (`git status`) |

No application test suite was run because no application code was changed. No test result is
claimed for unimplemented tasks.

## 12. Risks and considerations

| Risk | Impact | Handling |
|---|---|---|
| Entry decisions remain open | EP-04 cannot start | Record each blocker and owner — **closed 2026-12-21**: 5/5 conditions met |
| An open G0 decision is defaulted | Implementation encodes an assumption about ratings, POD media, tracking precision or cancellation boundary | Kept `[OPEN]` in entry record §4/§6.1; blocks only dependent packages; proposals labelled |
| Logistics-lane SLA evidence is a single synthetic sample | Overreading operating status | Limitation recorded; ongoing attainment tracked from real decision timestamps |
| Mapbox key or address data leaks | Privacy and cost harm | Server-only `MAPBOX_ACCESS_TOKEN` secret classification; no client calls; redacted logs; deterministic fake in CI |
| Money rule misinterpreted | Wrong split/rounding | D-04-05 transcribed verbatim; property/invariant tests required in `EP-04-003`/`031` |
| EP-03 carry-overs forgotten | Pre-production controls assumed fixed | Carried in entry record §2.1 and tracker §5; EP-04 adds explicit participant filters |
| Staging test-mode evidence overread | False readiness claim | Test-mode and synthetic scope recorded; production/G4 explicitly excluded |

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` — entry gate met (5/5); phase `Ready`; entry record signed |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-001.md` |
| **Blocked by** | — (B-01–B-05 closed 2026-12-21) |
| **Next action** | Begin `EP-04-002` (shared commerce, errand, logistics and split contracts) |
