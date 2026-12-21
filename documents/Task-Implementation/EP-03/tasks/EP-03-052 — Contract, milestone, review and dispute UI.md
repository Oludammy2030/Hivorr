# EP-03-052 — Contract, milestone, review and dispute UI

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-052` |
| **Task title** | Contract, milestone, review and dispute UI |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — new screen composition using approved shells/tokens; prototype untouched; deliberate divergence requires approval |
| **Execution order** | 21 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Build contract, milestone, review, scheduling and dispute surfaces and financial-action dialogs using the approved design system and shell patterns — making the two-party lifecycle usable and safe without adding authority or a second visual language.

## 3. Scope

### 3.1 Included

- Surfaces for engagement/contract, milestones and deliverables (submit, approve, reject, request revision), review (submit/reveal), scheduling/appointments (reschedule/cancel per decision), dispute (open, evidence, status) and financial-action dialogs (escrow fund/release where BD-D03 permits) using the approved `FinancialActionDialog` pattern and deny-state UX.
- Only permitted actions render from server state/capabilities; no client calculation of fees, eligibility, release or balances.
- Contract/milestone composition follows the G0-07 design note (the prototype references contract and milestone artefacts but has no dedicated screens); reuse Client and Professional shells, navigation, approved tokens and primitives; no edit to `src/app/App.tsx`; no second visual language.
- Keyboard focus, focus return, Escape and Tab containment in dialogs; status labels paired with colour; responsive 375 / 768 / 1280; generated API client; route registration; UI tests.

### 3.2 Excluded

- Domain/API work (EP-03-020/021/022/023/030/032 consumed).
- Client/Professional main surfaces (EP-03-050/051).
- Visual baseline and parity gate (EP-03-053).
- Editing `src/app/App.tsx`, `VISUAL-IDENTITY.md` or introducing new tokens/colours/fonts/sizes/radii.
- Designing new policy (release, cancellation, refund, review reveal) — only approved decisions render.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only permitted actions render from server state/capability; financial actions use the approved dialog/deny-state pattern. | EP-03 plan §10 EP-03-052; EP-02-062 pattern |
| R-02 | Keyboard focus, focus return, Escape and Tab containment work; visible focus ring; status not colour-only. | `AGENTS.md` §2.11, §6; EP-02-062 |
| R-03 | Contract/milestone composition follows the G0-07 design note and approved shells/tokens; prototype untouched. | EP-03 plan §5.3 #10; entry record G0-07 |
| R-04 | No client calculation; server returns fees, eligibility, state and release permissions. | EP-03 plan §1 exit gate; `AGENTS.md` Rule 4 |
| R-05 | Responsive at 375 / 768 / 1280; no new hex, font, size or radius. | EP-03 plan TG-17 |
| R-06 | Deny and error states explain the reason; no dead controls; deliberate divergences documented and approved. | `AGENTS.md` §6; EP-03 plan §10 EP-03-052 |

## 5. Dependencies

- **Task dependencies:** EP-03-020; EP-03-021; EP-03-022; EP-03-023; EP-03-030; EP-03-032; design system.
- **Decisions:** entry record signed; G0-07 composition design note; G0-01 currency; G0-02 milestones; G0-04 review semantics; G0-06 scheduling; BD-D03 release/dispute outcomes.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-052, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md` and the entry record.
2. Inspect the G0-07 design note, prototype's `FinancialActionDialog`/deny patterns, design tokens/primitives, app shell routes and generated client.
3. Compose each surface from approved shell, tokens and primitives; map server states to permitted actions and deny states.
4. Implement dialogs with focus-in, focus ring, Tab containment, Escape handling (unless busy), focus return and refusal display.
5. Add UI tests for server-state action visibility, deny states, dialog keyboard behaviour, no client calculation and responsive layout.
6. Verify at 375 / 768 / 1280; confirm prototype untouched and no new tokens.
7. Run typecheck, lint, tests, build; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/app/App.tsx` `FinancialActionDialog`, `PrototypeDialog`, shell components | Visual/behaviour reference — read-only |
| `packages/design/src/tokens.ts`, `primitives/*` | Approved tokens and primitives |
| `packages/app-shell/src/route-manifest.ts`, `routes.tsx` | Route registration |
| `packages/api-client/src/index.ts` | Generated API client |
| `tests/financial-dialog.test.tsx`, `tests/slice-screens.test.tsx` | Dialog/focus and screen test patterns |

Reuse check: dialog patterns, tokens, primitives and shells exist; reuse them; do not create a second dialog or visual system.

## 8. Files and systems affected

- Contract/milestone/review/scheduling/dispute screens and dialog components under the app frontend
- `packages/app-shell/src/route-manifest.ts` and route registration
- UI tests for the new surfaces
- No change to `src/app/App.tsx`, `VISUAL-IDENTITY.md` or token values

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All listed surfaces and financial-action dialogs exist and render actions only from server state. | UI tests and review |
| DoD-02 | Dialog keyboard focus-in, visible ring, Tab containment, Escape and focus return are proven. | Browser/UI tests |
| DoD-03 | Composition follows G0-07; approved shells/tokens only; no prototype edit; no new hex/font/size/radius. | Diff and token check |
| DoD-04 | No client calculation of fees, eligibility, release or balances; deny states explain the reason. | Code review and tests |
| DoD-05 | 375 / 768 / 1280 layouts work; status paired with label/icon. | Browser verification |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, build and boundaries pass. | Command output |
| DoD-07 | Audit-readiness impact note recorded; any divergence documented and approved. | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- Contract, milestone, review, scheduling and dispute surfaces are reachable and render server-provided state.
- A client cannot see an approve/fund/release action when the server state denies it; the denial reason is shown.
- Dialogs trap focus, close on Escape unless busy, return focus, and show a visible focus ring.
- No financial figure is computed in the browser.
- Layouts match the approved tokens/shells at three widths; prototype untouched.

## 11. Testing and validation

- Component/UI tests for action visibility from server state, deny states, dialog keyboard behaviour and no client calculation.
- Responsive browser verification at 375 / 768 / 1280; token check; prototype diff empty.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build:all`, `pnpm lint:boundaries`.
- Visual baseline regression deferred to EP-03-053.

## 12. Risks and considerations

- No dedicated contract/milestone screens exist in the prototype; G0-07 composition is required before implementation and any divergence must be approved.
- Release/refund actions must remain hidden/disabled until BD-D03 permits them; UI must not offer undecided transitions.
- Do not introduce new visual tokens or copy a second palette; resolve all colours through approved tokens.
- Dialog focus management is a tested requirement, not an enhancement (EP-02-062 precedent).

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-052.md` |
| **Blocked by** | — |
| **Notes** | Shared contract workspace composed from existing Client and Professional shells, approved tokens and primitives (no prototype edit, no new tokens) with routes `/explore/hire/contracts` and `/earn/services/contracts` and links from both My Jobs/Dashboard surfaces. Tabs for Overview (terms, schedule, parties, pre-funding cancel dialog), Milestones (deliverable submit with optional private scanned evidence for the professional; approve via approved dialog, reject/request revision via reason form for the client; server state/capability action visibility), Escrow (server statement; fund/release only when capability/state/BD-D03 eligibility permits, with `FinancialActionDialog` and Idempotency-Key; release denial reason shown), Scheduling (UTC + IANA timezone create/reschedule/cancel with required reasons), Reviews (server window/canSubmit, double-blind state, one response), and Disputes (open on active disputable milestone, private evidence upload/read, server status/outcome only). No client fee/eligibility/balance calculation; no private evidence projection in unrelated surfaces; 93 targeted tests, 1366 full-suite tests, 26 real-PostgreSQL integration tests, 16 worker tests, 101 DB migration probes and browser verification at 375/768/1280 (including dialog focus-in/Tab containment/Escape/focus return and refusal) passed; visual baseline deferred to EP-03-053, staging E2E to EP-03-060. |
