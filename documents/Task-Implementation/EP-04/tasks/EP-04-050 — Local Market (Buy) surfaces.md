# EP-04-050 — Local Market (Buy) surfaces

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-050` |
| **Task title** | Local Market (Buy) surfaces |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — UI feature using the approved design system; prototype untouched |
| **Execution order** | 24 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Build the Local Market buyer surfaces — Home, Browse, Saved, Cart, Checkout, My Orders, Payments
and Profile (with product detail/order detail flow) — using the prototype shell and approved
tokens, with server-computed prices/fees/status and explicit deny/empty states.

## 3. Scope

### 3.1 Included

- `MarketShell`-based Local Market surfaces: Market Home, Browse Products, Saved Products,
  Product Detail, Cart, Checkout, Order Confirmation, My Orders, Order Detail, Payments, Profile.
- Blue Local Market accent (`#2D3FE7`) and prototype navigation set; approved tokens/primitives;
  match prototype layout, colours, typography, radii, shadows, responsive behaviour at
  375 / 768 / 1280; prototype untouched (`src/app/App.tsx` never edited).
- Server-returned values displayed verbatim: product prices, cart line totals, item subtotal,
  delivery fee, total (NGN), order status/events, fee/split and payment state; no client
  price/fee/total/eligibility calculation.
- Create/manage cart and checkout actions calling generated client with `Idempotency-Key`; order
  tracking/status display; explicit loading/empty/deny/error states (missing config, unauthenticated,
  own-store block, non-owner order); no dead controls.
- Saved Products: use an approved contract if available; otherwise render an explicit empty/
  unavailable state without inventing backend authority or client persistence as authority.
- Route table entries under `/explore/market` (and shared `/messages`, `/profile` as appropriate)
  in `src/app`; shared `ROUTE_IDS` extended without breaking EP-01/EP-03 routes.
- Confirmation/dialog accessibility: visible keyboard focus, Escape/Tab containment/focus return
  for destructive/checkout confirmation; no new hex/font/size/radius/token without founder
  approval; component/route tests and browser verification; deterministic visual baseline deferred
  to `EP-04-054`.

### 3.2 Excluded

- New backend logic or contracts beyond additive UI needs; seller/buyer APIs not yet built
  (`EP-04-011`, `012`, `020`, `030` consumed).
- Seller, Errand and Logistics surfaces (`EP-04-051`–`053`); shared detail/tracking/rating/dispute
  UI and visual regression baseline (`EP-04-054`).
- Client-side financial calculation, fake server state or demo data treated as real.
- New colours/tokens/fonts/radius; `src/app/App.tsx`, `VISUAL-IDENTITY.md` edits.
- Subscriptions, promoted placement, AI features or FX.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Screens match prototype at 375/768/1280 using approved tokens/primitives and `MarketShell` blue accent/navigation; prototype untouched. | EP-04 plan TG-20, §10 EP-04-050; `AGENTS.md` §2, §6 |
| R-02 | Prices, subtotal, delivery fee, total, order status and payments are server-returned verbatim (NGN); no client financial/eligibility calculation. | EP-04 plan TG-09, §10 EP-04-050; D-04-08 |
| R-03 | Cart/checkout/order actions call the generated client; strict error envelopes handled; no dead controls. | EP-04 plan §10 EP-04-050; EP-03 UI pattern |
| R-04 | Denial/empty/loading states are explicit (unauthenticated, own-store block, missing config, not-found, empty cart/orders). | EP-04 plan §10 EP-04-050 |
| R-05 | Routes registered in `src/app` under `/explore/market` without breaking existing routes; unreachable route check passes. | `ARCHITECTURE.md` §4.2; `src/app/route-manifest.ts` |
| R-06 | Accessibility: focus visible, dialogs focus-trapped/Escape/focus-return, reduced motion respected; no contrast alteration outside approved tokens. | `AGENTS.md` §2.11, §6; EP-03 dialog pattern |
| R-07 | No new hex/font/size/radius/token; colours resolve to approved tokens; no edits to `src/app/App.tsx` or `VISUAL-IDENTITY.md`. | `AGENTS.md` §2.12; EP-04 plan §5.2 |
| R-08 | Saved Products does not invent backend authority; explicit state if no contract. | EP-04 plan §5.1–§5.2; `AGENTS.md` §3 |
| R-09 | Tests: component/route tests, keyboard/refusal tests, server-value rendering, strict error handling; browser verification at 375/768/1280. | EP-04 plan TG-20 |
| R-10 | Audit-readiness impact note recorded for UI trust boundary changes; OWASP UI controls applied (no unsafe HTML, strict API handling). | Standards §19.3; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-011`, `EP-04-012`, `EP-04-013` (geo/static map placeholder if used),
  `EP-04-020`, `EP-04-022`, `EP-04-030`; design system (`packages/design`, `src/app`,
  generated API client).
- **Decisions:** D-04-08 NGN only; G0-05 tracking minimisation baseline; G0-10 cancellation boundary
  affects which cancel affordance is shown/offered.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-050, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md`
   relevant sections and EP-03 Hire surface patterns.
2. Inspect prototype `src/app/App.tsx` market screens/tokens, `src/app` routes,
   `src/features/services/client/*` shell/screens, `expectResult`/result guards and finance dialog patterns.
3. Add Local Market route table and feature module `src/features/market/*` with shell/navigation
   reusing design primitives/tokens.
4. Implement screens and API bindings from the generated client; render server values verbatim and
   explicit deny/empty/error states; implement cart/checkout/order flows without client math.
5. Implement confirmation/dialog focus management; no dead controls; Saved explicit state.
6. Add component/route/refusal tests and browser verification at 375/768/1280; leave visual baseline
   capture/approval to `EP-04-054`.
7. Run typecheck, lint, tests, route/design checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/app/App.tsx` | Visual authority for market screens (read-only, never edited) |
| `packages/design/src/tokens.ts`, `primitives/*` | Approved tokens and primitives |
| `src/app/route-manifest.ts`, `src/app/routes.tsx` | Route table pattern from EP-03 surfaces |
| `src/features/services/client/*`, `src/features/services/professional/*`, `src/features/services/contracts/*` | Screen/shell/result-guard/dialog patterns |
| `packages/design/src/primitives/financial-action-dialog.tsx`, `packages/shared/src/denials.ts` | Financial action dialog/denial copy patterns |
| `packages/api-client/src/index.ts` | Generated typed client |

Reuse check: EP-03 built Client/Professional surface shells and UI patterns over the same
primitives; EP-04 reuses `MarketShell`/tokens/primitives, `expectResult`, action dialog and route
registration rather than adding a second design system.

## 8. Files and systems affected

- `src/app/route-manifest.ts`, `src/app/routes.tsx` (market routes).
- `packages/shared/src/routes.ts` only if route vocabulary additions are approved (shared route IDs
  preserved).
- `src/features/market/*` (shell, screens, result guard, ui) (new).
- `tests/market-screens.test.tsx` (new), route/app-shell tests updated.
- Later `EP-04-054` visual baseline/manifest (not this task).

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All Local Market screens match prototype at 375/768/1280 with approved tokens/primitives and blue accent; no new token/hex/font/size/radius. | Component/browser verification and diff review |
| DoD-02 | Server-returned totals/fees/status/order data rendered verbatim; no client financial calculation. | Tests and code review |
| DoD-03 | Cart/checkout/order actions call generated client with idempotency; errors/denials explicit; no dead controls. | Tests and refusal paths |
| DoD-04 | Routes registered under `/explore/market`; existing routes/EP-01/EP-03 unaffected. | Route tests |
| DoD-05 | Keyboard focus/dialog accessibility verified; Saved has explicit approved-contract or empty state. | Keyboard tests/browser check |
| DoD-06 | `src/app/App.tsx` and `VISUAL-IDENTITY.md` untouched; typecheck/lint/tests/design/route checks pass. | Command output and diff |
| DoD-07 | Audit-readiness impact note recorded; OWASP UI controls applied. | Impact note |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- Buyer browses products, manages cart, checks out and views orders in a Local Market shell that
  visually matches the prototype at all three widths.
- Displayed item subtotal, delivery fee and total come from the API (NGN) and never client math;
  a request with client amounts is rejected by API and UI does not offer it.
- Denial/empty/error states are explicit; no dead controls; Saved does not fabricate data.
- No new colours/fonts/sizes/radii; `App.tsx` untouched; existing routes still work.
- Keyboard focus/dialog interaction works and is tested.

## 11. Testing and validation

- Component/route tests: rendering, server-value display, error/denial/empty states, no client
  calculation, keyboard/dialog focus.
- Browser verification at 375/768/1280; design/route parity checks.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`; visual baseline to `EP-04-054`.

## 12. Risks and considerations

- Prototype fidelity vs convenience: do not "correct" prototype colours/sizes/placeholders to
  accessibility guidelines; record gaps only.
- Client calculation drift would violate Rule 4; ensure totals/fees come from server responses only.
- Saved Products has no approved backend contract in EP-04 scope; avoid building client-authority
  persistence; use explicit empty state.
- Prototype shows sample/placeholder values; never present demo data as real server state.
- Focus/dialog traps must be verified; no new tokens.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | [`execution-records/EP-04-050.md`](../execution-records/EP-04-050.md) |
| **Blocked by** | — (visual baseline in `EP-04-054`) |
| **Notes** | Implemented the 11 Local Market (Buy) screens (Home, Browse, Saved, Product Detail, Cart, Checkout, Order Confirmation, My Orders, Order Detail, Payments, Profile) under `src/features/market` with `MarketShell`/`MarketScreen` in `src/app/shells/market-shell.tsx`, blue Buy accent (`#2D3FE7`) and prototype-derived additive `--hivorr-gradient-buy` token; registered `MARKET_ROUTE_IDS`/`MARKET_ROUTES` under `/explore/market` while keeping the shared 21-ID `ROUTE_IDS` and EP-01/EP-03 routes unchanged. All reads/mutations use the generated client through `expectResult`; server values (NGN prices, cart line subtotals, item subtotal, delivery fee, buyer payment, order status/events, settlement/split fields, balances/statement rows) render verbatim with no client price/fee/total/eligibility/ranking arithmetic. `placeOrder` and `fundOrder` send `Idempotency-Key`; cart update/remove, checkout summary/place, funding, receipt confirmation and pre-dispatch cancellation expose explicit loading/empty/denial states; confirmation/filter/drawer dialogs trap focus, close on Escape and return focus. Saved Products renders an explicit unavailable state because no approved saved-products contract exists; media keys render token surfaces because no public-media URL contract is exposed; unsupported prototype controls (ratings/price/condition/availability filters, saved cards, delivery methods, profile editing, fake ETA) are omitted and documented. `pnpm typecheck`, `pnpm lint`, `pnpm test` (203 files passed / 35 skipped; 1735 tests passed / 214 skipped), `pnpm test:gates` (30/30), boundaries/format/docs/config/migrations/secrets and Playwright browser verification across all 11 routes at 375/768/1280 passed; `src/app/App.tsx` and `VISUAL-IDENTITY.md` untouched. Visual baseline remains deferred to `EP-04-054`. |
