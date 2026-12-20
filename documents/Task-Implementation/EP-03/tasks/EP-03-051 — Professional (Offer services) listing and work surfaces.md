# EP-03-051 — Professional (Offer services) listing and work surfaces

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-051` |
| **Task title** | Professional (Offer services) listing and work surfaces |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — UI feature using the approved design system; prototype untouched |
| **Execution order** | 20 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Build the Professional surfaces for Dashboard, Find Work, My Jobs, Messages, Earnings, Earnings Analysis and Profile, including service publishing and portfolio — a coherent supply-side flow with predictable server-returned earnings and no client financial calculation.

## 3. Scope

### 3.1 Included

- Professional (Offer services) screens using the prototype's Professional shell, navigation set and green accent (`#16A34A`, hero gradient `#116530 → #16A34A → #32B965`): Dashboard (`pro-home`), Find Work (`pro-discover`), My Jobs (`pro-jobs`), Messages (`pro-chat`), Earnings (`pro-earnings-overview`), Earnings Analysis (`pro-wallet`), Profile (`pro-profile`) including service listing publishing and portfolio management.
- Publish/draft/apply/engagement states display server-returned capability and denial reasons; unverified professional sees drafts and the required verification reason but cannot publish/apply.
- Earnings views show server-returned gross, fee and net and withdrawal eligibility (including `tier_0` block); no client calculation.
- Portfolio uses only public media and approved metadata; private evidence never projected.
- Responsive 375 / 768 / 1280; approved tokens only; keyboard focus visible; generated API client; route registration; UI tests.

### 3.2 Excluded

- Client surfaces (EP-03-050); contract/milestone/review/dispute UI (EP-03-052); visual baseline (EP-03-053).
- Editing `src/app/App.tsx`, `VISUAL-IDENTITY.md` or inventing tokens.
- Client-side fee/earning calculation or mock server data.
- Buy/Sell/Errand/logistics surfaces.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Professional shell matches the prototype and preserves the green Offer-services accent and approved tokens at 375 / 768 / 1280. | EP-03 plan TG-17; `AGENTS.md` §2, §6 |
| R-02 | Publish/apply/engagement states and earnings show server-returned values; no client financial calculation. | EP-03 plan §10 EP-03-051; `AGENTS.md` Rule 4 |
| R-03 | Portfolio uses public media only; private evidence is never projected. | EP-03 plan §10 EP-03-051; EP-03-024 |
| R-04 | Denial states are explicit; drafts allowed before approval with publish/apply gated. | EP-03 plan §10 EP-03-051; matrix §10.4 |
| R-05 | Keyboard focus visible; status not conveyed by colour alone; no dead controls. | `AGENTS.md` §2.11, §6 |
| R-06 | Routes registered; no prototype edit; tests cover allow/deny and server-returned values. | EP-03 plan TG-17, TG-18 |

## 5. Dependencies

- **Task dependencies:** EP-03-011; EP-03-012; EP-03-013; EP-03-024; EP-03-033; EP-03-040.
- **Decisions:** entry record signed; G0-01 launch currency; G0-07 screen composition; G0-10 payout destination count (fail-closed).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-051, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md`, matrix §10.2 and the entry record.
2. Inspect `src/app/App.tsx` Professional (`pro-*`) screens as read-only visual reference, design tokens/primitives, app shell routes and generated API client.
3. Map each Professional screen to its API endpoints and server-returned values; define deny/empty and `tier_0` states.
4. Build screens using approved tokens/primitives and the existing shell; register routes; wire the generated client.
5. Add UI tests for rendering, allow/deny states, earnings display from server values, portfolio public media only and no client calculation.
6. Verify at 375 / 768 / 1280; confirm prototype untouched.
7. Run typecheck, lint, tests, build; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/app/App.tsx` Professional (`pro-*`) screens | Visual authority — read-only reference |
| `packages/design/src/tokens.ts`, `primitives/*` | Approved tokens and primitives |
| `packages/app-shell/src/route-manifest.ts`, `routes.tsx` | Route registration |
| `packages/api-client/src/index.ts` | Generated API client |
| `tests/slice-screens.test.tsx`, `tests/wallet-tier-zero.test.tsx` | Screen/test patterns |

Reuse check: prototype screens, tokens, primitives and shell exist; reuse them; do not create a second component system.

## 8. Files and systems affected

- Professional screens/components under the app frontend
- `packages/app-shell/src/route-manifest.ts` and route registration
- UI tests for Professional surfaces
- No change to `src/app/App.tsx`, `VISUAL-IDENTITY.md` or token values

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All Professional screens listed exist, match the prototype's structure/tokens and are reachable via the route manifest. | Browser screenshots/tests |
| DoD-02 | Publish/apply/engagement states and earnings display server-returned values with no client calculation. | Code review and tests |
| DoD-03 | Portfolio displays only public media; private evidence never appears. | Tests and review |
| DoD-04 | Denial/empty/`tier_0` states are explicit; no dead controls; drafts work before approval. | UI tests |
| DoD-05 | 375 / 768 / 1280 layouts work; keyboard focus visible; no new hex/font/size/radius. | Browser verification and token check |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, build and boundaries pass. | Command output |
| DoD-07 | Audit-readiness impact note recorded; prototype untouched. | Impact note and diff |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A Professional can navigate Dashboard, Find Work, My Jobs, Messages, Earnings, Earnings Analysis and Profile.
- Publishing and applying are gated with explicit reasons; drafts work before approval.
- Earnings display server-returned gross, fee and net; `tier_0` cannot withdraw and sees the reason.
- Portfolio shows public media only; no private evidence or contract data.
- Layouts match the prototype at three widths with the green accent preserved.

## 11. Testing and validation

- Component/UI tests for each screen, allow/deny/`tier_0` states, server-returned values and no client calculation.
- Responsive browser verification at 375 / 768 / 1280; token check; portfolio privacy test.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build:all`, `pnpm lint:boundaries`.
- Visual baseline regression deferred to EP-03-053.

## 12. Risks and considerations

- Prototype Hire/Professional screens use USD; launch currency (G0-01) governs display and any divergence must be documented and approved.
- Do not hard-code earnings or fee arithmetic in components; render server responses.
- Portfolio media must be public bucket only; do not reuse private evidence URLs.
- Contract/milestone screens are not in the prototype; EP-03-052 handles them under G0-07.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-051.md` |
| **Blocked by** | — |
| **Notes** | Professional (Offer services) shell, app-shell route table under `/earn/services` (shared `ROUTE_IDS` unchanged) and all seven screens (Dashboard, Find Work, My Jobs, Messages, Earnings, Earnings Analysis, Profile & Settings including service listing and portfolio management) implemented with approved tokens/primitives and generated API client; green Offer accent and additive `--hivorr-gradient-offer` token (existing values unchanged); server-returned gross/fee/net, earnings entries, wallet balances and withdrawal eligibility rendered verbatim with no client calculation; explicit verification/activity/publish/apply/`tier_0` denial and empty states; drafts allowed before approval with publish/apply gated; portfolio uses only public-media signed uploads and never private evidence; shared `expectResult` refusal guard and existing context-scoped Messages workspace reused; 81 targeted tests, 1351 full-suite tests, 26 real-PostgreSQL integration tests, 16 worker tests, 101 DB migration probes and browser verification at 375/768/1280 passed; visual baseline deferred to EP-03-053, staging E2E to EP-03-060. |
