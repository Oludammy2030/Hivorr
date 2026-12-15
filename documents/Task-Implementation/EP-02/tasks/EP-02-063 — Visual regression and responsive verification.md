# EP-02-063 — Visual regression and responsive verification

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-02-063` |
| **Task title** | Visual regression and responsive verification |
| **Parent phase** | `EP-02` — Trust, Identity & Financial Integrity Engine |
| **Priority** | High |
| **GOV-09 class** | [REVIEW] (provisional; confirm at G0) |
| **Execution order** | 36 of 40 |
| **Governing plan** | EP-02 phase plan §10, Stage G |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-ENTRY-RECORD.md` |

## 2. Objective

Extend the visual regression baseline to every EP-02 screen at 375 / 768 / 1280 and prove parity.

## 3. Scope

### 3.1 Included

- Extend the visual regression baseline to every EP-02 screen at 375 / 768 / 1280 and prove parity.
- Visual regression coverage for every EP-02 screen.
- Pixel parity at 375 / 768 / 1280.
- No new colour, font family, size or radius.

### 3.2 Excluded

- Any Buy, Hire, Errand, Sell, Offer-services or Logistics transaction flow.
- Escrow release timing, dispute outcomes, refunds or cancellation policy while BD-D03 is open.
- Fee computation, take-rate application, commission or promoted placement.
- Multi-currency conversion or FX.
- Production deployment or G4.
- Any edit to `src/app/App.tsx`, `VISUAL-IDENTITY.md`, the permission matrix, the database rules or `ARCHITECTURE.md`.
- Marketplace dashboards or transaction screens.
- New colour, font, size, radius or shadow.
- Client-side financial calculation or authority.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | The task objective and scope in §2–§3 are implemented exactly. | Task document; EP-02 plan §10 |
| R-02 | Approved architecture, security and database rules are respected. | `AGENTS.md`; `ARCHITECTURE.md`; standards; database rules |
| R-03 | Existing modules, services and utilities are inspected and reused; no parallel implementation is introduced. | `AGENTS.md` §3; EES §8.4 |
| R-04 | The service layer remains authoritative and RLS remains defence in depth. | `ARCHITECTURE.md` §10.2; database rules §6.2 |
| R-05 | Relevant tests, including every deny path, are implemented and pass. | Standards §10; EP-02 plan §4 |
| R-06 | No marketplace transaction flow, production deployment or out-of-scope feature is added. | EP-02 plan §5.2 |
| R-07 | The expected outcome is: Deterministic screenshots cover verification and wallet states; a deliberate 1 px change fails; no new hex, font family, size or radius is introduced; the baseline is approved. | EP-02-063 |

## 5. Dependencies

- **Task dependencies:** EP-02-060/061/062; EP-01-050.
- **Phase prerequisite:** `EP-02-001` must record EP-01 G5 and every entry decision before this task is eligible.
- **Global prerequisites:** EP-01 G5; funds-custody register; VFD written scope; KYC ladder; verification vendor; second reviewer.
- **Evidence rule:** a dependency is satisfied only by a linked artefact, not by a status sentence.

## 6. Implementation plan

1. Read this task document, the approved phase plan, the EP-02 entry record and the relevant approved documents.
2. Inspect the prototype screens, design tokens and existing slice primitives.
3. Inspect the generated client and session/capability context.
4. Extract only the primitives the EP-02 screens need.
5. Wire the verification and wallet surfaces to real contracts.
6. Add denial, pending and empty states.
7. Run visual regression at 375 / 768 / 1280.
8. Produce the evidence, update this document, update the tracker and write the execution record.

## 7. Existing components and reusability

Inspect before creating. Reuse or extend the following; do not create a parallel implementation:

- `packages/design` tokens and primitives.
- `packages/api-client` generated client.
- `apps/web` route manifest and session context.
- `src/app/App.tsx` as visual reference only; never edited.
- EP-01 visual baseline and harness.

The task DoD must record what was inspected and why nothing existing served the need.

## 8. Files and systems affected

Anticipated paths; update this section if implementation reveals more.

- `packages/design/src/**`
- `apps/web/src/**`
- `apps/control/src/**` where a control surface is in scope
- `visual/baseline/**`
- `tests/design-parity*`, `tests/slice-parity*`

Revealed by implementation (recorded 2026-12-02):

- `scripts/slice-e2e.mjs`, `scripts/slice-screen-parity.mjs` — determinism recipes
- `scripts/vendor-fonts.mjs`, `scripts/fixtures/fonts/**` — vendored webfonts; Google Fonts was
  observed serving different CSS and woff2 builds per request, and a zero-threshold baseline
  cannot tolerate that
- `visual/slice-baseline/**` — the committed slice baseline (9 PNGs + manifest)
- `scripts/test-ci-gates.mjs`, `.github/workflows/ci.yml`, `.gitignore` — the gate, its CI wiring
  and its seeded-failure proof

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | The expected outcome is achieved: Deterministic screenshots cover verification and wallet states; a deliberate 1 px change fails; no new hex, font family, size or radius is introduced; the baseline is approved. | Linked artefact in the execution record |
| DoD-02 | Every dependency is satisfied or explicitly recorded as a blocker | Dependency table |
| DoD-03 | `pnpm typecheck`, `pnpm lint`, `pnpm test` and the relevant database/contract gates pass | Command output |
| DoD-04 | Every new allow path has a deny test where the task touches verification, finance, evidence or admin authority | Test names and results |
| DoD-05 | The audit-readiness impact note is recorded where the task touches identity, money, personal data or a trust boundary | Impact note |
| DoD-06 | No parallel implementation, duplicate vocabulary or unapproved dependency is introduced | Reuse check |
| DoD-07 | Task document, tracker and execution record are current | Links |
| DoD-08 | No production code or feature outside EP-02 scope is added | Diff review |

## 10. Acceptance criteria

- The behaviour described in the objective is observable on staging or in an automated test.
- A reviewer who did not write the change can inspect the evidence and reach the same conclusion.
- The deny path is proven, not asserted.
- No marketplace transaction flow is added.
- The change remains inside the approved phase scope.

## 11. Testing and validation

Planned tests; no run is claimed until the execution record records the result.

- Component tests for status, denial and empty states.
- Playwright visual regression at three widths.
- Keyboard focus and non-colour status checks.
- No-dead-control and route-reachability checks.

## 12. Risks and considerations

- Visual drift from the prototype.
- Client-side financial logic enters a component.
- A screen is added without its deny state.
- The phase entry gate may remain blocked; no implementation may start while `EP-02-001` is blocked.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-02 (built); 2026-12-15 (determinism and baseline re-proven) |
| **Execution record** | `execution-records/EP-02-063.md` |
| **Blocked by** | - (the EP-02 entry gate remains open at phase level; it is not a task DoD) |
| **Notes** | Every EP-02 screen — verification, wallet and a denial state — is captured at 375/768/1280 and compared in CI at zero threshold; a seeded single pixel fails the gate, proven in `test:gates`. Google Fonts was the noise source and is now vendored and served offline, so captures are bit-identical; a font that fails to load fails the run instead of entering a fallback. Sign-in parity against the prototype is CI-enforced. The prototype's statement dialog variant is not ported and therefore has no baseline; that is recorded as a product decision, not hidden. |

