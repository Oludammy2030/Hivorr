# EP-03-053 — Visual regression and responsive verification

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-053` |
| **Task title** | Visual regression and responsive verification |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — visual baseline and CI gate |
| **Execution order** | 22 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Extend the visual baseline to every EP-03 screen and prove parity at 375 / 768 / 1280 — preserving the visual identity as the first marketplace surfaces are added.

## 3. Scope

### 3.1 Included

- Deterministic screenshots covering Client and Professional discovery, jobs, applications, contract/milestone, reviews, messaging, earnings and dispute states at 375 / 768 / 1280.
- Baseline committed under `visual/` with a manifest; comparison wired into the existing visual harness (`scripts/slice-e2e.mjs`, `scripts/visual-diff.mjs`, `scripts/visual-capture.mjs`) and the CI visual gate at zero threshold.
- A seeded 1 px change proof showing the gate fails when a pixel moves; verification that no new hex, font, size or radius was introduced.
- Baseline approval recorded by the founder/architect; deterministic capture (vendored fonts, stable data/synthetic identities) so repeated runs are bit-identical.

### 3.2 Excluded

- New screens or design changes (EP-03-050/051/052).
- Editing `src/app/App.tsx` or `VISUAL-IDENTITY.md`.
- Staging E2E of business flows (EP-03-060) — this task is the visual/responsive gate.
- Production deployment.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Deterministic screenshots cover every EP-03 screen and state listed, at 375 / 768 / 1280. | EP-03 plan §10 EP-03-053 |
| R-02 | A seeded 1 px change fails the gate; CI gate is blocking at zero threshold. | EP-03 plan TG-20, §10 EP-03-053; EP-02-063 pattern |
| R-03 | No new hex, font, size or radius is introduced; approved tokens only; prototype untouched. | EP-03 plan TG-17; `AGENTS.md` §2 |
| R-04 | Baseline is approved and stored with a manifest; repeated captures are bit-identical. | EP-03 plan §10 EP-03-053 |
| R-05 | Tests run in CI and are recorded in the execution record with the capture environment. | Standards §10; EES §7.2 |

## 5. Dependencies

- **Task dependencies:** EP-03-050; EP-03-051; EP-03-052.
- **Decisions:** entry record signed; G0-01 currency; G0-07 composition note (affects baseline).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-053, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md` and the EP-02-063 baseline method.
2. Inspect `visual/slice-baseline/`, `scripts/visual-capture.mjs`, `scripts/visual-diff.mjs`, `scripts/slice-e2e.mjs` and CI workflow.
3. Extend the harness to capture every EP-03 screen/state at the three widths with deterministic data and vendored fonts.
4. Generate and commit the baseline with manifest; wire the comparison into the blocking CI visual gate at threshold 0.
5. Prove the gate fails with a seeded 1 px change, then revert; verify two consecutive captures are bit-identical.
6. Record baseline approval and evidence; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `scripts/visual-capture.mjs`, `scripts/visual-diff.mjs`, `scripts/slice-e2e.mjs` | Existing capture/compare harness |
| `visual/slice-baseline/` | Existing baseline convention and manifest |
| `tests/ci-gates` / `scripts/test-ci-gates.mjs` | Seeded failure proof pattern |
| Vendored fonts and `src/styles/theme.css` | Determinism and token checks |

Reuse check: EP-02-063 already built deterministic capture, zero-threshold diff and seeded-failure proof; extend it rather than creating a new visual harness.

## 8. Files and systems affected

- `visual/ep03-baseline/` (new PNGs + manifest) or extended baseline per existing convention
- `scripts/visual-capture.mjs`, `scripts/visual-diff.mjs`, `scripts/slice-e2e.mjs` (extend capture list)
- CI visual gate workflow (if screen list is configured there)
- `tests/*visual*` or `scripts/test-ci-gates.mjs` seeded proof

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Deterministic screenshots cover discovery, jobs, applications, contract/milestone, reviews, messaging, earnings and dispute states at 375 / 768 / 1280. | Baseline files and manifest |
| DoD-02 | A seeded 1 px change fails the gate; gate is blocking in CI at zero threshold. | Seeded-failure log and CI config |
| DoD-03 | No new hex, font, size or radius; prototype untouched. | Token/diff check |
| DoD-04 | Two captures are bit-identical and match the committed baseline; baseline approved. | Capture logs and approval note |
| DoD-05 | `pnpm visual:check`, `pnpm test:gates` and CI visual job pass. | Command output |
| DoD-06 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- Every EP-03 screen has deterministic baselines at the three widths.
- A single pixel change causes the visual gate to fail, proven and recorded.
- Repeated captures are identical; no token drift or prototype change exists.
- The baseline is approved and the gate is blocking in CI.

## 11. Testing and validation

- Run `pnpm visual:capture` twice and compare for bit-identical output; run `pnpm visual:check`.
- Seed a 1 px change and confirm `pnpm visual:check`/`pnpm test:gates` fails; revert.
- Token/diff check against `src/app/App.tsx` and `theme.css`; CI run evidence.
- `pnpm docs:check`.

## 12. Risks and considerations

- Dynamic data, network fonts or animation cause non-deterministic captures; use synthetic fixtures and vendored fonts as in EP-02-063.
- New screens without prototype equivalents (contract/milestone) rely on G0-07 composition approval before baseline is meaningful.
- Any deliberate divergence (for example currency display) must be documented and approved before baseline approval.
- Do not lower the threshold to pass; fix determinism instead.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-053.md` |
| **Blocked by** | — |
| **Notes** | Extended `scripts/slice-e2e.mjs` and `visual/slice-baseline/` to cover 29 EP-03 screens (15 Client + 14 Professional) plus the existing 3 EP-02 screens = 32 screens × 3 widths = 96 deterministic PNGs with updated manifest; deterministic synthetic fixtures in `scripts/fixtures/ep03-visual-fixtures.mjs`; Chromium `--disable-partial-raster` fixes rounded-edge re-rasterization nondeterminism without lowering the gate; three consecutive captures bit-identical and the existing 9 baseline PNGs byte-identical; seeded 1 px change on a copy of the real baseline fails at `--threshold 0 --pixel-tolerance 2`; `pnpm test:gates` 27/27 and slice `pnpm visual:check` pass; no prototype, token, API, migration or CI workflow change. Baseline approval route recorded as visible PR diff review per EP-02-063; the known inherited local-only `F-44` prototype emoji glyph difference at `login-375.png` is documented and the prototype baseline was not changed. Next: `EP-03-060` staging E2E/verification |
