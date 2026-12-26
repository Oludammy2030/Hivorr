# EP-04-052 — Errand requester surfaces

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-052` |
| **Task title** | Errand requester surfaces |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — UI feature using the approved design system; prototype untouched |
| **Execution order** | 26 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Build the Errand requester surfaces — Errand Home, Create Errand, Review, My Errands, Active
Tracking, Payments and Profile — using the prototype shell and approved tokens, with
server-computed fee/status/tracking and explicit deny/empty states.

## 3. Scope

### 3.1 Included

- Errand shell using prototype `MarketShell`/Errand navigation and orange accent (`#F97316`) with
  signature gradient (`#B9380A → #EA580C → #FB7B32`), approved tokens/primitives; prototype
  untouched.
- Screens: Errand Home, Create Errand, Review Errand, My Errands/History, Active Tracking,
  Payments, Profile.
- Create/review/submit/cancel (before assignment)/confirm completion actions through generated
  client; server-returned fee inputs, fee/status, tracking events and lifecycle displayed verbatim
  (NGN); no client fee/distance/weight/status calculation.
- Tracking screen consuming participant-only tracking events/stream (`EP-04-022`) via cursor/resume
  with explicit reconnect/error states; no address/contact overexposure; no fake tracking data.
- Explicit loading/empty/deny/error states (inactive activity, missing config, non-owner/not-found,
  post-assignment cancel refused, tracking unavailable); no dead controls.
- Route table entries under `/explore/errands` in `src/app`; accessibility/keyboard focus;
  component/route/refusal tests and browser verification at 375/768/1280; visual baseline deferred
  to `EP-04-054`.

### 3.2 Excluded

- Backend errand lifecycle, dispatch, settlement, tracking stream (`EP-04-014`, `020`, `022`,
  `023`, `030`, `033` consumed).
- Logistics provider surfaces (`EP-04-053`), Buy/Seller surfaces (`EP-04-050`, `051`), shared
  detail/rating/dispute UI/visual baseline (`EP-04-054`).
- Client-side fee/distance/weight/status calculation; fake tracking/provider data.
- New colours/tokens/fonts/radii; `src/app/App.tsx`, `VISUAL-IDENTITY.md` edits.
- Routing optimisation/ETA prediction/AI; multi-currency/FX.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Screens match prototype at 375/768/1280 with approved tokens/primitives and orange Errand accent/gradient; prototype untouched. | EP-04 plan TG-20, §10 EP-04-052; `AGENTS.md` §2, §6 |
| R-02 | Create/review/submit/cancel/confirm actions call generated client; server-returned fee/status/tracking displayed verbatim (NGN); no client calculation. | EP-04 plan §10 EP-04-052; D-04-05, D-04-08 |
| R-03 | Tracking screen consumes participant-only events/stream with cursor/resume and explicit error/reconnect states. | EP-04 plan §10 EP-04-052, `EP-04-022`; G0-05 baseline |
| R-04 | Denial/empty/loading states explicit (activity inactive, config missing, non-owner, cancel after assignment refused, tracking unavailable); no dead controls. | EP-04 plan §10 EP-04-052 |
| R-05 | Routes registered under `/explore/errands`; existing routes unaffected; unreachable route check passes. | `ARCHITECTURE.md` §4.2; app-shell route manifest |
| R-06 | Accessibility/keyboard focus/dialog handling; no contrast alterations or new tokens. | `AGENTS.md` §2.11, §6 |
| R-07 | No client-side financial calculation, no fake tracking/demo data presented as real. | `AGENTS.md` Rule 4; EP-04 plan §10 EP-04-052 |
| R-08 | No new hex/font/size/radius/token; no edit to `src/app/App.tsx` or `VISUAL-IDENTITY.md`. | `AGENTS.md` §2.12; EP-04 plan §5.2 |
| R-09 | Tests: component/route/refusal tests, server-value/tracking rendering, reconnect/cursor state, keyboard/browser verification at 375/768/1280. | EP-04 plan TG-20 |
| R-10 | Audit-readiness impact note recorded; OWASP UI controls applied. | Standards §19.3; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-014`, `EP-04-023`, `EP-04-022`, `EP-04-030`; design system.
- **Decisions:** G0-05 baseline (minimal tracking data); G0-03 affects POD display; G0-04 confirmed
  (errand one payment/one rider); D-04-06.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-052, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md`
   errand sections and EP-03 surface patterns.
2. Inspect prototype `src/app/App.tsx` errand screens/tokens, `src/app` routes,
   `src/features/market`/`src/features/services/client` shell patterns, streaming client support and generated client.
3. Add Errand route table and `src/features/errands/*` shell/screens with approved tokens.
4. Implement create/review/submit/cancel/confirm screens calling generated client; render server
   fee/status verbatim; explicit deny/empty/error states.
5. Implement Active Tracking screen using the cursor-resumable stream with reconnect/error UI and
   minimal payload display; no client ETA/fee/status inference.
6. Add component/route/refusal tests and browser verification at 375/768/1280; baseline deferred to
   `EP-04-054`.
7. Run typecheck, lint, tests, design/route checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/app/App.tsx` | Visual authority for errand screens (read-only) |
| `packages/design/src/*`, `src/app/*` | Tokens/primitives/route patterns |
| `src/features/market/*` (`EP-04-050`), `src/features/services/client/*` | Shell/result-guard screen patterns |
| `packages/design/src/primitives/financial-action-dialog.tsx`, `packages/shared/src/denials.ts` | Dialog/denial copy patterns |
| `packages/api-client/src/index.ts` | Generated typed client |

Reuse check: reuse `MarketShell`-family shell, tokens, result guard, dialog and route registration;
EP-04-052 adds Errand screens only, no new design system or state layer.

## 8. Files and systems affected

- `src/app/route-manifest.ts`, `src/app/routes.tsx` (errand routes).
- `packages/shared/src/routes.ts` if approved route vocabulary additions needed.
- `src/features/errands/*` (new: shell, screens, tracking view, result guard, ui).
- `tests/errand-screens.test.tsx` (new), route/app-shell tests updated.
- Visual baseline manifest in `EP-04-054` (not this task).

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All Errand surfaces match prototype at 375/768/1280 with approved tokens/primitives/orange accent; no new token/hex/font/size/radius. | Component/browser verification and diff |
| DoD-02 | Create/review/submit/cancel/confirm call generated client; server-returned fee/status/tracking shown verbatim; no client calculation. | Tests and review |
| DoD-03 | Tracking consumes participant-only stream/cursor with reconnect/error handling and minimal data display. | Tests |
| DoD-04 | Denial/empty/loading/error states explicit; cancel-after-assignment refusal shown from server state; no dead controls. | Refusal tests |
| DoD-05 | Routes under `/explore/errands`; existing routes unaffected; keyboard/focus accessible. | Route/keyboard tests |
| DoD-06 | `src/app/App.tsx`/`VISUAL-IDENTITY.md` untouched; typecheck/lint/tests/design/route checks pass. | Command output and diff |
| DoD-07 | Audit-readiness impact note recorded; OWASP UI controls applied. | Impact note |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A requester creates, reviews, submits, tracks and confirms an errand in the Errand shell matching
  the prototype at all three widths.
- Fee/status/tracking shown come from server responses (NGN), with no client fee/distance/weight
  calculation or demo data.
- Tracking resumes after reconnect; non-participant/denied states are explicit.
- No new visual tokens; prototype untouched; existing routes work; keyboard interaction verified.

## 11. Testing and validation

- Component/route/refusal tests: create/review/submit/cancel/confirm, tracking cursor/reconnect,
  server-value display, error/empty states, keyboard.
- Browser verification at 375/768/1280; design/route parity checks.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`; baseline in `EP-04-054`.

## 12. Risks and considerations

- Prototype errand screens include sample fees/tracking; replace with server values and explicit
  empty states — never present demo data as real.
- Tracking display must respect G0-05 minimisation; avoid address/contact overexposure.
- Client-side fee/distance/weight or ETA calculation is prohibited.
- No new tokens/colours; orange accent/gradient matches prototype.
- Tracking stream outages need clear reconnect/error state without inventing events.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-24 |
| **Execution record** | [`execution-records/EP-04-052.md`](../execution-records/EP-04-052.md) |
| **Blocked by** | — (visual baseline in `EP-04-054`) |
| **Notes** | Implemented the Errand requester surfaces under `src/features/errands` with `ErrandShell`/`ErrandScreen` (orange `#F97316` accent and prototype-derived additive `--hivorr-gradient-errand`): Errand Home, Create Errand, Review Errand, My Errands, Active Tracking landing/detail, Payments and Profile. Registered `ERRAND_ROUTE_IDS`/`ERRAND_ROUTES` under `/explore/errands` while keeping shared `ROUTE_IDS` and EP-01/EP-03/EP-04-050 routes unchanged. Create draft/update/review/submit/cancel-before-assignment/confirm-completion/fund actions use the generated client through `expectResult`; server quotes, distance, weight, fees/status, lifecycle events, settlement and wallet values render verbatim with no client fee/distance/weight/status/ETA calculation. `fundErrand` sends `Idempotency-Key`; tracking consumes the participant-only SSE stream with query/Last-Event-ID cursor resume, de-duplicated minimal events, explicit connecting/live/ended/error/reconnect states and no address/contact overexposure. Explicit loading/empty/denial/inactive-activity/missing-config/non-owner/post-assignment-cancellation-closed states; accessible focus-trapped dialogs and drawer. Added 22 tests in `tests/errand-screens.test.tsx` plus route tests; browser verification at 375/768/1280 for all eight routes plus create→review→submit, stream reconnect/cursor, funding/idempotency, dialogs and mobile drawer passed; full suite and gates green. Visual baseline remains deferred to `EP-04-054`; no backend/contract/migration/OpenAPI or `App.tsx`/`VISUAL-IDENTITY.md` change. |
