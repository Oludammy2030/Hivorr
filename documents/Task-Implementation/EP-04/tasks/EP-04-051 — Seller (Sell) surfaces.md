# EP-04-051 — Seller (Sell) surfaces

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-051` |
| **Task title** | Seller (Sell) surfaces |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — UI feature using the approved design system; prototype untouched |
| **Execution order** | 25 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |
| **Risk level** | Standard — UI feature consuming existing approved design system, generated API client and server-owned seller capability/state/financial contracts; no backend/API/schema/migration/ledger/provider changes |
| **Selected specialists** | `code-reviewer` (mandatory under approved protocol v1.0, which continues to govern this in-progress task under the v1.1 transition rule) |
| **Selection rationale** | Protocol v1.1 four-specialist integration was approved 25 December 2026 (`FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25`), but `documents/Context/AGENTS.md` and the protocol provide that tasks already in progress under v1.0 remain governed by v1.0 unless the founder directs otherwise. EP-04-051 was already in progress/`REQUIRES_REVIEW` under v1.0 when v1.1 was approved, so `code-reviewer` remains the mandatory selected reviewer and no retroactive v1.1 specialist omission is asserted. The task adds frontend Seller screens/routes/shell/tests over existing approved server capabilities, generated client, design tokens and financial read/withdrawal endpoints; no new server module, API contract, database schema/migration, authentication/authorisation logic, ledger or provider integration is introduced. |

### 1.1 Review assignments and planning consultations

| Specialist | Assignment / scope (files, requirements, risk context, revision/diff) | Planning consultation recorded? |
|---|---|---|
| `code-reviewer` | Mandatory independent read-only review of R-01–R-10 and DoD-01–DoD-08 against the working-tree diff: `src/features/market/seller/*`, `src/app/shells/seller-shell.tsx`, route manifest/routes/shell exports, additive Seller gradient token, `tests/seller-screens.test.tsx`, `tests/app-shell.test.tsx`, `scripts/e2e-seller.mjs`, task/tracker/execution record; verify server-value rendering, no client calculation, capability/denial UX, G0-08/G0-09 handling, ETag/If-Match/idempotency, media flow, accessibility/focus, no dead controls and protected files untouched. Initial review PASS WITH CONDITIONS (CR-01–CR-12); second review PASS WITH CONDITIONS (CR-01–CR-04 resolved; NR-01 MEDIUM/COND-01, NR-02 LOW); third verification review PASS WITH CONDITIONS (COND-01/NR-01 resolved, NR-02 resolved; COND-02/NR-03 documentation-only reconciled); founder approval pending. Revision: current uncommitted working tree (no commit made). | n/a (post-implementation review) |
| `architecture-reviewer` | Not selected under approved protocol v1.0; no new architecture/module/schema/integration boundary introduced. v1.1 approval does not retroactively apply to this in-progress task absent founder direction. | n/a |
| `security-auditor` | Not selected under approved protocol v1.0; consumes existing server authorisation/capability/ownership/financial controls without changing trust boundaries. v1.1 approval does not retroactively apply to this in-progress task absent founder direction. | n/a |
| `test-reviewer` | Not selected under approved protocol v1.0; developer component/route/refusal/browser verification evidence is recorded in the execution record; mandatory `code-reviewer` independently inspects tests and evidence. v1.1 approval does not retroactively apply to this in-progress task absent founder direction. | n/a |

Planning consultations are advisory records and never substitute for post-implementation independent review. Under the v1.1 transition rule, this in-progress v1.0 task remains governed by the v1.0 `code-reviewer` baseline unless the founder directs otherwise.

## 2. Objective

Build the Seller surfaces — Overview, Products, Add Product, Orders, Inventory, Invoices, Sales
Analysis, Earnings and Profile — including draft/store/product publishing and stock management,
with explicit seller-lane gates and server-returned values.

## 3. Scope

### 3.1 Included

- Seller shell based on prototype `MarketShell`/Seller navigation with purple accent
  (`#8B5CF6`) and signature gradient (`#5B21B6 → #7C3AED → #9B66F3`) using approved tokens.
- Screens: Seller Overview, Products, Add Product/listing, Orders, Inventory, Invoices, Sales
  Analysis, Earnings, Profile (including business-backed store display via `EP-04-011` where
  available).
- Seller lane gating UX: drafts may be created before approval; publish/stock/fulfil/invoice/
  earnings actions show explicit denial reasons from capabilities; server remains authoritative.
- Server-returned values displayed verbatim: sales/revenue, fees, net/e earnings, order totals,
  invoices, order/stock states (NGN); no client financial/stock/eligibility calculation.
- Calls to generated client for store/products/taxonomy/media/publish/stock/order/invoice/
  analytics/earnings; ETag/If-Match and idempotency where required; explicit loading/empty/deny/
  error states; no dead controls.
- Route table entries under `/earn/sell` in `src/app`; shared `ROUTE_IDS` preserved;
  accessibility/keyboard focus on forms/dialogs; prototype untouched.
- Component/route tests, refusal/denial tests, browser verification at 375/768/1280; visual
  baseline deferred to `EP-04-054`.

### 3.2 Excluded

- Backend logic/contracts beyond additive UI needs (`EP-04-010`, `011`, `024`, `032`, `040`, `041`
  consumed).
- Buy, Errand and Logistics surfaces (`EP-04-050`, `052`, `053`) and shared detail/tracking/
  rating/dispute UI/visual baseline (`EP-04-054`).
- Client-side financial calculation or fabricated data; seller verification lane implementation.
- New colours/tokens/fonts/radii; `src/app/App.tsx`, `VISUAL-IDENTITY.md` edits.
- Subscriptions, promoted placement, AI pricing/forecasting/FX.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Screens match prototype at 375/768/1280 with approved tokens/primitives and purple Seller accent/gradient; prototype untouched. | EP-04 plan TG-20, §10 EP-04-051; `AGENTS.md` §2, §6 |
| R-02 | Draft creation allowed pre-approval; publish/stock/fulfil/invoice/earnings actions show/deny per seller-lane capability from server. | EP-04 plan §10 EP-04-051, TG-02; matrix §7.6 |
| R-03 | All financial/earnings/analytics/invoice values are server-returned verbatim (NGN); no client calculation. | EP-04 plan §10 EP-04-051; D-04-05, D-04-08 |
| R-04 | Actions call generated client with ETag/If-Match/idempotency where required; explicit loading/empty/deny/error states; no dead controls. | EP-04 plan §10 EP-04-051 |
| R-05 | Routes registered under `/earn/sell`; existing routes unaffected; unreachable route check passes. | `ARCHITECTURE.md` §4.2; app-shell route manifest |
| R-06 | Accessibility/focus visible/forms/dialogs keyboard operable; no contrast alterations/new tokens. | `AGENTS.md` §2.11, §6 |
| R-07 | Deactivation/business-backed store readings respected: open orders remain operable; business store shows verified profile without legal-name exposure. | G0-08, G0-09; matrix §12.5 |
| R-08 | No new hex/font/size/radius/token; no edit to `src/app/App.tsx` or `VISUAL-IDENTITY.md`. | `AGENTS.md` §2.12; EP-04 plan §5.2 |
| R-09 | Tests: component/route/refusal tests, server-value rendering, gate states, keyboard/browser verification at 375/768/1280. | EP-04 plan TG-20 |
| R-10 | Audit-readiness impact note recorded; OWASP UI controls applied. | Standards §19.3; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-011` (catalogue/store), `EP-04-024` (seller orders/fulfilment/
  invoices), `EP-04-032` (earnings/withdrawal), `EP-04-041` (analytics/performance); design system.
- **Decisions:** G0-08 confirmed business store reading; G0-09 confirmed deactivation reading;
  G0-01 affects rating display in analytics; G0-10 affects cancellation affordance boundary.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-051, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md`
   seller sections and EP-03 Professional surface patterns.
2. Inspect prototype `src/app/App.tsx` seller screens/tokens, `src/app` routes,
   `src/features/services/professional/*` shell/screens, `packages/design` primitives and generated client.
3. Add Seller route table and `src/features/market/seller/*` shell/navigation/frames with approved tokens.
4. Implement each screen calling generated client; render server values verbatim; explicit deny/
   empty/error/loading states; encode drafts allowed/pre-approval publish gate UI states.
5. Implement forms/dialogs with keyboard focus handling; media upload via signed `public-media`
   flow only; no private bucket references.
6. Add component/route/refusal tests and browser verification at 375/768/1280; baseline deferred to
   `EP-04-054`.
7. Run typecheck, lint, tests, design/route checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/app/App.tsx` | Visual authority for seller screens (read-only) |
| `packages/design/src/*`, `src/app/*` | Tokens/primitives/route patterns |
| `src/features/services/professional/*` (listings/portfolio panels, shell, ui) | Seller listing/portfolio/earnings UI patterns |
| `packages/design/src/primitives/financial-action-dialog.tsx`, `packages/shared/src/denials.ts` | Financial action dialog/denial patterns |
| `packages/api-client/src/index.ts` | Generated typed client |

Reuse check: EP-03 built Professional listing/portfolio/earnings screens over the same primitives;
reuse those structures and `MarketShell` tokens for Seller instead of creating new primitives.

## 8. Files and systems affected

- `src/app/route-manifest.ts`, `src/app/routes.tsx` (seller routes).
- `packages/shared/src/routes.ts` if approved route vocabulary additions are needed.
- `src/features/market/seller/*` (new: shell, screens, forms, result guard).
- `tests/seller-screens.test.tsx` (new), app-shell/route tests updated.
- Visual baseline in `EP-04-054` (not this task).

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All Seller screens match prototype at 375/768/1280 with approved tokens/primitives/purple accent; no new tokens/hex/font/size/radius. | Component/browser verification and diff |
| DoD-02 | Drafts available pre-approval; publish/stock/order/invoice/earnings actions gate exactly on server capabilities with explicit denial reasons. | Tests and refusal checks |
| DoD-03 | Server-returned totals/earnings/analytics/invoices displayed verbatim; no client calculation. | Tests and review |
| DoD-04 | Routes registered under `/earn/sell`; existing routes unaffected. | Route tests |
| DoD-05 | Forms/dialogs keyboard accessible; media upload uses public-media only; no dead controls. | Tests/browser check |
| DoD-06 | `src/app/App.tsx`/`VISUAL-IDENTITY.md` untouched; typecheck/lint/tests/design/route checks pass. | Command output and diff |
| DoD-07 | Audit-readiness impact note recorded; OWASP UI controls applied. | Impact note |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- An approved seller manages products/stock/orders/invoices and views earnings/analytics in the
  Seller shell matching the prototype at all widths.
- An unapproved seller can create drafts and sees explicit publish/stock denial reasons; no
  unapproved action succeeds.
- Financial/earnings/analytics figures come from server responses (NGN); no client calculation.
- No new visual tokens; prototype untouched; existing routes work; keyboard interaction verified.
- No dead controls or fabricated data; empty/error states explicit.

## 11. Testing and validation

- Component/route/refusal tests: gate states, server-value display, media upload, error handling,
  keyboard/focus.
- Browser verification at 375/768/1280; design/route parity checks.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`; baseline deferred to `EP-04-054`.

## 12. Risks and considerations

- Prototype seller screens include sample analytics/earnings; replace with real server responses and
  explicit empty states — never show sample values as real.
- Unapproved seller must not be blocked from the dashboard, only from publishing/stock/fulfilment;
  do not hide the shell.
- Client calculation of fees/earnings/margin is prohibited; only server values.
- No new tokens/colours; purple accent/gradient must match prototype.
- Business-backed store must not expose legal name publicly.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-25 |
| **Execution record** | `execution-records/EP-04-051.md` |
| **Specialist review completion** | `code-reviewer` assigned (mandatory v1.0; task started before v1.1 approval and remains v1.0-governed under transition rule); initial review PASS WITH CONDITIONS; second review PASS WITH CONDITIONS (NR-01 MEDIUM/COND-01; NR-02 LOW); third verification review PASS WITH CONDITIONS (COND-01/NR-01 resolved; NR-02 resolved; COND-02/NR-03 documentation-only reconciled); founder approval pending |
| **Specialist verdicts** | `code-reviewer` initial: PASS WITH CONDITIONS (MEDIUM CR-01–CR-04, LOW CR-05–CR-11, INFORMATIONAL CR-12); second: PASS WITH CONDITIONS (original findings resolved/recorded; NR-01 MEDIUM/COND-01, NR-02 LOW); third verification: PASS WITH CONDITIONS (COND-01 resolved, NR-02 resolved, COND-02 documentation-only reconciled; no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM); `architecture-reviewer` / `security-auditor` / `test-reviewer`: not selected under v1.0 transition rule |
| **Conditions / dispositions** | CR-01–CR-10 corrected with regression tests/evidence; CR-11 documentation/governance reconciled; CR-12 INFORMATIONAL recorded; NR-01/COND-01 resolved via partial-media retry helper/regression test; NR-02 resolved via visible Profile store reason; NR-03/COND-02 documentation-only reconciled in task/record/tracker/overview; no unresolved conditions |
| **Accepted residual risks** | None requiring founder acceptance; CR-09 LOW residual (generated-envelope casts + allow-listed input/period normalization) recorded; visual baseline deferred to `EP-04-054`; staging E2E deferred to `EP-04-060` |
| **Founder approval** | **APPROVED** — 2026-12-25, explicit founder written “continue” control instruction in implementation session; reference `FOUNDER-EP-04-051-2026-12-25` |
| **Blocked by** | None; dependencies `EP-04-011`, `EP-04-024`, `EP-04-032`, `EP-04-041` complete; visual baseline deferred to `EP-04-054` |
| **Notes** | Completed with initial/second/third independent reviews and no unresolved findings; implementation, remediation, tests, gates, build and committed browser verification complete. Next eligible task `EP-04-053` under founder `CONTINUE`. |

## 14. Independent specialist review requirements

- Mandatory independent read-only `code-reviewer` review under approved protocol v1.0 (25 December 2026). Protocol v1.1 was approved 25 December 2026 (`FOUNDER-HIVORR-GOVERNANCE-FOUR-AGENT-INTEGRATION-2026-12-25`); under its transition rule this task, already in progress under v1.0, remains governed by v1.0 unless the founder directs otherwise.
- Reviewer inspects actual repository diff and tests without modifying files; findings are recorded with the six-class scale (`BLOCKING`, `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFORMATIONAL`), disposition, correction/review evidence and scoped verdict.
- Confirmed defects are remediated with regression tests where applicable; any post-review edit requires re-verification and a second independent review. Initial review returned PASS WITH CONDITIONS; remediation complete. Second review returned PASS WITH CONDITIONS (NR-01 MEDIUM/COND-01; NR-02 LOW); both corrected with regression tests; third verification review requested.
- Founder approval is required before status may move to `COMPLETED`; the implementing agent must not self-approve.
