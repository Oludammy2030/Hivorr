# EP-03-050 — Client (Hire) discovery and job surfaces

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-050` |
| **Task title** | Client (Hire) discovery and job surfaces |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — UI feature using the approved design system; prototype untouched |
| **Execution order** | 19 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Build the Client surfaces for Find Services, Post a Job, My Jobs, Applications, Messages, Payments and Profile using the prototype shell and approved tokens — server-computed ranking/eligibility and explicit deny states, with no client calculation.

## 3. Scope

### 3.1 Included

- Client (Hire) screens using the prototype's Client shell, navigation set and blue accent (`#2D3FE7`, hero gradient `#1727BE → #2D3FE7 → #5263F4`): Dashboard, Find Services (`emp-discover`), Post a Job (`emp-postjob`), My Jobs (`emp-jobs`), Applications (`emp-applications`), Messages (`emp-chat`), Payments (`emp-payments-overview`), Profile (`emp-profile`).
- Screens call the generated API client; ranking, eligibility, fees, balances and statuses come from server responses; no client-side calculation or eligibility inference.
- Explicit deny and empty states (verification required, activity inactive, KYC required, not-found) using the approved financial-action/deny-state pattern; no dead controls; drafts allowed before approval with publish gated.
- Responsive behaviour at 375 / 768 / 1280 using the existing shell and breakpoints; approved tokens only; no new hex/font/size/radius; keyboard focus visible.
- Route registration in the app route manifest for the Client screens; no unreachable screens; tests for screen behaviour and denial states.

### 3.2 Excluded

- Professional surfaces (EP-03-051); contract/milestone/review/dispute UI (EP-03-052); visual baseline (EP-03-053).
- Editing `src/app/App.tsx`, `VISUAL-IDENTITY.md` or inventing a second visual language.
- Client-side business logic, fee calculation or mock server data.
- Buy/Sell/Errand/logistics screens.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Screens match the prototype at 375 / 768 / 1280; preserve the Hire accent and approved tokens; no new hex, font, size or radius. | EP-03 plan TG-17; `AGENTS.md` §2, §6 |
| R-02 | Screens call the generated client; server-returned ranking and eligibility are displayed without client calculation. | EP-03 plan §10 EP-03-050; `AGENTS.md` Rule 4 |
| R-03 | Denial and empty states are explicit; no dead controls; drafts may exist before approval with publish gated. | EP-03 plan §10 EP-03-050; matrix §10.4 |
| R-04 | Keyboard focus is visible; contrast follows the prototype; status is not conveyed by colour alone. | `AGENTS.md` §2.11, §6 |
| R-05 | Routes are registered and reachable through the approved route manifest; no prototype edit. | EP-03 plan TG-18; `ARCHITECTURE.md` §8.12 |
| R-06 | UI tests cover allow/deny states and server-returned values; no client financial calculation exists. | EP-03 plan TG-17, TG-18 |

## 5. Dependencies

- **Task dependencies:** EP-03-011; EP-03-012; EP-03-013; EP-03-040; design system.
- **Decisions:** entry record signed; G0-01 launch currency; G0-07 screen composition; G0-04 review semantics where displayed.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-050, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md`, matrix §10.2 and the entry record.
2. Inspect `src/app/App.tsx` Client screens as the visual reference (read-only), `packages/design` tokens/primitives, `packages/app-shell` routes, existing slice screens and generated API client.
3. Map each Client screen to its API endpoints and server-returned values; define deny/empty states.
4. Build the screens using approved tokens/primitives and the existing shell; register routes; wire the generated client.
5. Add UI tests for rendering, allow/deny states, no client calculation and responsive layout assertions.
6. Verify at 375 / 768 / 1280 in a browser; confirm prototype untouched.
7. Run typecheck, lint, tests, build; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/app/App.tsx` Client (`emp-*`) screens | Visual authority — read-only reference |
| `packages/design/src/tokens.ts`, `primitives/*` | Approved tokens and primitives |
| `packages/app-shell/src/route-manifest.ts`, `routes.tsx` | Route registration |
| `packages/api-client/src/index.ts` | Generated API client |
| `apps/*`, `src/styles/theme.css` | Existing app bundles and CSS tokens |
| Existing slice screens/tests (`tests/slice-screens.test.tsx`, `tests/wallet-tier-zero.test.tsx`) | Screen/test patterns |
| `packages/design` README | Design-system usage rules |

Reuse check: prototype screens, tokens, primitives and shell exist; reuse them and do not create a second component system or visual language.

## 8. Files and systems affected

- Client screens and components under the app frontend (`src/` or `apps/` per existing structure)
- `packages/app-shell/src/route-manifest.ts` and route registration
- `tests/*hire*.test.tsx` / UI tests
- No change to `src/app/App.tsx`, `VISUAL-IDENTITY.md`, `theme.css` token values or the permission matrix

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All Client screens listed in the objective exist, match the prototype's structure/tokens and are reachable via the route manifest. | Browser screenshots/tests |
| DoD-02 | Screens call the generated client; ranking/eligibility/financial values are server-returned with no client calculation. | Code review and tests |
| DoD-03 | Deny/empty states are explicit; no dead controls; drafts work before approval with publish gated. | UI tests |
| DoD-04 | 375 / 768 / 1280 layouts work; keyboard focus visible; no new hex/font/size/radius. | Browser verification and token check |
| DoD-05 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, build and boundaries pass. | Command output |
| DoD-06 | Audit-readiness impact note recorded (UI/deny states); prototype untouched. | Impact note and diff |
| DoD-07 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A Client can navigate Dashboard, Find Services, Post a Job, My Jobs, Applications, Messages, Payments and Profile.
- Discovery displays server-returned ordered results; no ranking is computed in the browser.
- A gated action shows the server denial reason and does not proceed; empty states are clear.
- Layouts match the prototype at all three widths with the blue Hire accent preserved.
- No prototype file or visual token is changed.

## 11. Testing and validation

- Component/UI tests for each screen, allow/deny states, server-returned values and no client calculation.
- Responsive browser verification at 375 / 768 / 1280; token check for no new raw hex.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build:all`, `pnpm lint:boundaries`.
- Visual baseline regression deferred to EP-03-053; record any deliberate divergence.

## 12. Risks and considerations

- Prototype mixes USD on Hire screens with NGN elsewhere; the launch currency decision (G0-01) governs display and is a possible deliberate divergence that must be recorded and approved, never silently changed.
- Do not copy inline styles/hex literals from the prototype; resolve to approved tokens.
- Contract/milestone screens are not in the prototype; EP-03-052 handles them under G0-07.
- Avoid client-side eligibility logic; render server capability/denial responses.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-050.md` |
| **Blocked by** | — |
| **Notes** | Client shell, route registration and all eight Client screens (Dashboard, Find Services, Post a Job, My Jobs, Applications, Messages, Payments, Profile) implemented with approved tokens/primitives and the generated API client; server-returned values rendered verbatim (`NGN` per G0-01), no client ranking/financial calculation; explicit allow/deny/empty states and confirmation dialogs; `expectResult` guard treats expected 4xx error envelopes as refusals; additive Hire/on-brand token definitions in `theme.css`/`tokens.ts` (existing values unchanged); shared `ROUTE_IDS` unchanged, app-shell `CLIENT_ROUTES` added; deliberate divergences recorded (no remote hero photography, public listing cards limited to API fields, Post a Job omits API-rejected prototype fields, Messages lacks phone/video/attachment/more and realtime, Profile read-only, Payments has no saved-card UI, NGN replaces USD). 61 targeted tests, 1331 full-suite tests, 26 real-PostgreSQL integration tests, 16 worker tests, 101 DB migration probes and browser verification at 375/768/1280 passed; visual baseline deferred to EP-03-053, staging E2E to EP-03-060. |
