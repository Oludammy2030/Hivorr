# EP-04-054 — Order, errand, delivery, rating and dispute UI with visual regression

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-054` |
| **Task title** | Order, errand, delivery, rating and dispute UI with visual regression |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — shared UI using approved primitives and visual baseline extension |
| **Execution order** | 28 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Build the shared order/errand/delivery detail, tracking, rating/review, analytics and dispute
surfaces and financial-action dialogs, and extend the visual regression baseline to every EP-04
screen with parity proven at 375 / 768 / 1280.

## 3. Scope

### 3.1 Included

- Shared detail/workspace surfaces for order, errand and delivery (status, events, participants'
  permitted actions, messages/notifications links), tracking view, rating/review submission and
  display (per G0-01), merchant analytics/rider performance views, and dispute open/evidence/
  outcome-status UI (party-only, reusing admin-dispute presentation pattern).
- Financial action dialogs for permitted money actions (pay/confirm/release/cancel/refund where
  surfaced) using the approved dialog pattern: focus-in, Tab containment, Escape close, focus
  return, refusal/error display; keyboard/focus tests/browser verification.
- Render only actions permitted by server state/capabilities (no client inference, no client
  financial/rating/tracking calculation); denied/empty/loading/error states explicit.
- Extend `scripts/slice-e2e.mjs` / `visual/slice-baseline` with all EP-04 screens (Buy, Seller,
  Errand, Logistics, shared detail/tracking/ratings/analytics/dispute states) × 3 widths with
  deterministic fixtures; manifest updated; compose from existing shells/primitives/tokens; no
  new hex/font/size/radius.
- Deterministic screenshots and visual regression gate: seeded 1 px change on a copy of the real
  baseline fails at the configured threshold; repeat captures bit-identical; existing EP-01/EP-02/
  EP-03 baseline PNGs remain byte-identical (or difference explicitly approved); baseline
  approval recorded for visible PR diff review; `pnpm test:gates` / visual checks pass.
- Component/screen tests, keyboard/dialog tests, route tests, visual-regression manifest tests
  and documentation updates.

### 3.2 Excluded

- New features/endpoints/contracts beyond additive shared UI needs; backend logic owned by earlier
  tasks.
- New visual language, colours, fonts, sizes, radii, or edits to `src/app/App.tsx`,
  `VISUAL-IDENTITY.md`.
- Rating semantics beyond G0-01 (blocked UI rules follow the decision); proof-of-delivery media
  rules beyond G0-03; cancellation boundary beyond G0-10.
- Production deployment/G4 or approval of the baseline on the founder's behalf; the baseline
  approval route is recorded but no separate sign-off is fabricated.
- AI, subscriptions, promoted placement, multi-currency/FX.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only permitted actions render from server state/capabilities; no client calculation of fees, splits, ratings, ETA or eligibility. | EP-04 plan §10 EP-04-054; `AGENTS.md` Rule 4 |
| R-02 | Financial actions use the approved dialog with keyboard focus/Escape/Tab containment/focus return and refusal display. | EP-04 plan §10 EP-04-054; EP-03 dialog pattern |
| R-03 | Shared detail/tracking/rating/analytics/dispute screens match prototype/approved tokens and preserve activity accents; no new token/hex/font/size/radius. | EP-04 plan TG-20, TG-18; `AGENTS.md` §2 |
| R-04 | Visual baseline covers every EP-04 screen at 375/768/1280 with deterministic fixtures; repeat capture bit-identical; existing baselines preserved unless approved diff. | EP-04 plan §10 EP-04-054; EP-03 visual baseline method |
| R-05 | Seeded 1 px change fails the visual gate; `visual:check`/slice/design parity gates pass with documented threshold without weakening. | EP-04 plan TG-20 |
| R-06 | Rating UI follows G0-01 exactly once recorded; while open no rating submission/reveal/moderation rules are invented. | Entry record G0-01 |
| R-07 | Dispute UI is party-only and links private evidence via signed reads; refusal/non-party not-found; no PII overexposure. | EP-04 plan §10 EP-04-054; `EP-04-034` |
| R-08 | No dead controls/unreachable routes/duplicated primitives; keyboard visible focus; template routes registered in app-shell. | `AGENTS.md` §6; EP-04 plan TG-20 |
| R-09 | Baseline approval route recorded (visible PR diff review by founder/architect); no claim of separate sign-off if none exists. | EP-03 `C19` carry-over |
| R-10 | Audit-readiness impact note recorded; OWASP UI controls applied (no unsafe HTML, strict API/error handling). | Standards §19.3; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-050`, `051`, `052`, `053` (surfaces), `EP-04-034` (disputes),
  `EP-04-040` (ratings), `EP-04-041` (analytics); design system.
- **Decisions:** G0-01, G0-03, G0-05 (precision) and G0-10 recorded 2026-12-24 as D-04-09,
  D-04-10, D-04-11 and D-04-12 in `EP-04-G0-DECISIONS-2026-12-24.md`; apply those recorded
  decisions exactly. No blocked semantics are defaulted or invented.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-054, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md` and
   EP-03-053 visual baseline method.
2. Inspect EP-03 `src/features/services/contracts/*` shared workspace, `packages/design/src/primitives/financial-action-dialog.tsx`,
   `scripts/slice-e2e.mjs`, `scripts/visual-diff.mjs`, `scripts/slice-screen-parity.mjs` and
   `visual/slice-baseline/manifest.json`.
3. Implement shared order/errand/delivery detail/tracking/rating/dispute analytics UI components
   using approved primitives/tokens and generated client; render only server-permitted actions.
4. Wire financial action dialog interactions/keyboard handling and refusal states; apply G0-01/
   G0-03/G0-10 rules only once recorded.
5. Extend `scripts/slice-e2e.mjs` fixtures/screen catalogue for all EP-04 screens and widths; add
   baseline manifest entries and deterministic screenshots.
6. Run captures repeatedly for determinism; verify existing baseline PNGs byte-identical or record
   approved diff; run seeded 1 px failure proof on a baseline copy; record threshold unchanged.
7. Add component/screen/keyboard/route tests; run `pnpm test:slice`, `pnpm visual:check`,
   `pnpm test:slice-parity`, `pnpm test:design-parity`, `pnpm test:gates`, full tests/gates.
8. Update docs/tracker/execution record with baseline counts, digests, commands and results.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/features/services/contracts/*` | EP-03 shared workspace/tabs/dialog/evidence UI patterns |
| `packages/design/src/primitives/financial-action-dialog.tsx`, `packages/shared/src/denials.ts` | Approved financial action dialog and denial copy |
| `src/features/services/client/*`, `src/features/services/professional/*`, `src/features/market/*`, `src/features/market/seller/*`, `src/features/errands/*`, `src/features/logistics/*` | Shells and screens to compose from |
| `packages/design/src/*`, `src/app/*` | Tokens, primitives, route manifest |
| `scripts/slice-e2e.mjs`, `visual-diff.mjs`, `slice-screen-parity.mjs`, `test-ci-gates.mjs` | Visual baseline/capture/diff/parity/gate harness |
| `visual/slice-baseline/manifest.json`, existing PNGs | Existing 96-image EP-01/02/03 baseline |

Reuse check: EP-03 built a shared contract workspace, dialog accessibility and a deterministic
96-image baseline harness; EP-04 extends that harness and composes surfaces from existing shells
and primitives rather than creating new UI infrastructure.

## 8. Files and systems affected

- `src/features/market/*` and `src/features/errands/*`, or extension of existing feature modules, for shared order/errand/
  delivery/rating/dispute/analytics UI (new/extended).
- `packages/design/src/primitives/financial-action-dialog.tsx` only if additive behaviour needed (no visual change
  outside tokens).
- `src/app/routes.tsx`, `src/app/route-manifest.ts` for shared detail routes.
- `scripts/slice-e2e.mjs`, `scripts/slice-screen-parity.mjs`, `scripts/test-ci-gates.mjs` if
  screen catalogue/fixtures extend.
- `visual/slice-baseline/manifest.json` and new deterministic PNGs.
- `tests/commerce-ui-*.test.tsx`, `tests/financial-dialog.test.tsx`, `tests/slice-screens.test.tsx`.
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/evidence/` for visual evidence.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Shared detail/tracking/rating/analytics/dispute/financial-action UI renders only server-permitted actions; no client calculation. | Tests and review |
| DoD-02 | Financial dialogs pass keyboard focus/Tab containment/Escape/focus return/refusal tests. | Component/browser tests |
| DoD-03 | Every EP-04 screen captured deterministically at 375/768/1280; manifest updated; repeat captures bit-identical. | Captures/manifest and comparison logs |
| DoD-04 | Seeded 1 px change fails the visual gate; existing baselines preserved or approved diff recorded; threshold not weakened. | Failure-proof log and diff review |
| DoD-05 | No new hex/font/size/radius/token; `src/app/App.tsx` and `VISUAL-IDENTITY.md` untouched. | Diff review |
| DoD-06 | G0-01/G0-03/G0-10-dependent UI does not invent semantics; blocked parts recorded. | Review against decisions |
| DoD-07 | `pnpm test:slice`, `visual:check`, `slice-parity`, `design-parity`, `test:gates`, `typecheck`, `lint`, `test`, `docs:check` pass. | Command output |
| DoD-08 | Baseline approval route and audit-readiness impact note recorded. | Notes/links |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- Shared order/errand/delivery/tracking/rating/analytics/dispute screens and financial dialogs use
  approved shells/primitives/tokens and show only server-permitted actions/values.
- Dialog interactions work with keyboard (focus, Tab containment, Escape, focus return) and
  refusal states display server errors.
- Deterministic visual baseline includes all EP-04 screens at three widths; repeated captures are
  identical; a seeded 1 px change fails; prior baselines unchanged unless approved.
- No new visual token or prototype edit; ratings/POD/cancellation UI respects open decisions.

## 11. Testing and validation

- Component/screen/keyboard/route/refusal tests.
- `pnpm test:slice` captures, `pnpm visual:check`, `pnpm test:slice-parity`,
  `pnpm test:design-parity`, `pnpm test:gates`; seeded 1 px failure proof.
- Full `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`; browser verification
  375/768/1280.

## 12. Risks and considerations

- Baseline nondeterminism from fonts/loader/rounded-edge rasterization; EP-03's
  `--disable-partial-raster` and deterministic fixtures must be retained, not weakened.
- Editing existing baseline PNGs requires an approved visible diff; do not regenerate silently.
- Ratings/POD/cancellation/tracking UI follows the recorded D-04-09/D-04-10/D-04-11/D-04-12
  decisions; no new rating semantics, media rules, cancellation boundary or GPS tracking is invented.
- Dialog focus bugs/refusal bypass are accessibility/security issues; test thoroughly.
- No new tokens/hex/font/size/radius; prototype untouched.
- Baseline approval is not a separate founder sign-off unless recorded; state honestly.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` — founder approval 2026-12-26 `FOUNDER-EP-04-054-2026-12-26` |
| **Execution date** | 2026-12-25 (final remediation/verification 2026-12-26; founder approval 2026-12-26) |
| **Execution record** | `execution-records/EP-04-054.md` |
| **Blocked by** | None — dependencies `EP-04-050`–`053`, `EP-04-034`, `EP-04-040`, `EP-04-041` complete; G0 decisions recorded 2026-12-24 (D-04-09 ratings, D-04-10 cancellation boundary, D-04-11 POD photo/confirmation code, D-04-12 status-event tracking) |
| **Notes** | Started under protocol v1.1 (approved 25 December 2026). Implemented shared commerce UI surfaces in `src/components/commerce` (UI composition, generated-client query/mutation orchestration and non-authoritative UI eligibility gating; server authority retained; recorded narrow exception to ARCHITECTURE §14.3, separate from dormant `src/components/ui`, enforced in `scripts/lint-boundaries.mjs`): server-driven D-04-09 ratings/reviews (canSubmit/availableTargetRoles/window/one response, escaped text, no client aggregation), party-only D-04-034 disputes (generic non-party not-found, metadata-only private evidence, CLEAN-only signed reads with HTTPS/expiry validation, synchronous blank placeholder with opener severed/closed on refusal, blocked-popup refusal, no URL in DOM/state, signed upload PUT through server headers, server outcome/status only, no admin controls/PII), D-04-12 status-event-only tracking (shared `useTrackingStream`/pure helpers reused by Errand tracking, cursor resume, context-filtered events, no GPS/ETA; explicit inactive-stream state when the host disables the stream), D-04-11 explicit-reveal recipient-only confirmation code (lazy direct fetch, memory-only, keyed by `deliveryId` with request-token reset, cleared on hide/unmount, never fetched/rendered for rider or seller; signed-link expiry validation; evidence upload focusable button), and shared workspace tabs embedded in buyer order detail, seller order detail, errand tracking detail and a new rider delivery-detail route (`/earn/logistics/history/:assignmentId`, linked from history). Seller analytics now shows the server-computed `asSeller` rating aggregate. `FinancialActionDialog` gained additive Shift+Tab/panel-edge containment without visual change. Extended `scripts/slice-e2e.mjs` with deterministic `ep04-visual-fixtures.mjs` and importable `ep04-visual-captures.mjs` covering all 37 EP-04 route screens plus 10 shared dialog/tracking/ratings/disputes states (47 captures × 375/768/1280 = 141 new PNGs; total baseline 79 screens/237 PNGs; baseline/current aggregate SHA-256 `be8b0a50…f4d`); existing 96 EP-01/02/03 PNGs remain byte-identical; two full captures are 237/237 byte-identical; seeded 1 px mutation of a copy of the real baseline fails both visual-diff and `pnpm visual:identity` while the clean copy passes (`pnpm test:gates` 33/33); prior 96 PNG hashes pinned in `visual/slice-baseline/prior-sha256.json`; the CI workflow runs `pnpm visual:identity` after `test:slice`. Advisory planning consultations completed with `architecture-reviewer`, `security-auditor` and `test-reviewer`. All four initial independent specialist reviews completed: `code-reviewer` FAIL (`CR-01` HIGH `CR-02`–`CR-04` MEDIUM `CR-05`–`CR-07` LOW; first attempt incomplete at step limit), `architecture-reviewer` PASS WITH CONDITIONS (`AR-01`–`AR-03` MEDIUM, `AR-04`–`AR-05` LOW, `AR-06`–`AR-07` INFO), `security-auditor` PASS WITH CONDITIONS (`SEC-01` MEDIUM, `SEC-02`–`SEC-03` LOW, `SEC-04a`–`SEC-04f` LOW/INFO) and `test-reviewer` PASS WITH CONDITIONS (`TR-01`–`TR-07` MEDIUM, `TR-08`–`TR-12` LOW/INFO); consolidated remediation applied (`canOpenCommerceDispute` eligibility gating, busy-dialog focus containment, requester-derived errand viewer, `externalStream` single SSE owner, explicit confirmation-code failure-state note, rider summary de-duplication, deep-import lint ban, signed URL/fetch hardening, tracking sanitisation/cap, ratings `windowOpen`/`REVEALED` filtering, identifier minimisation, remaining test/harness/evidence gaps, plus second-review remediation: `signedLinkExpiryDenial`, tracking sanitizer bounds, `shouldOpenTrackingStream`, focusable evidence-upload button, cursor-filtered reconnect fixture/exact assertions, non-default-star payload check, explicit `PRIMARY_CAPTURE_FOR_ROUTE` map, SSR-only dialog-test wording). Mandatory second-review attempt 1 on `2eacf33d…683c` returned `test-reviewer` PASS WITH CONDITIONS (`TR2-01`–`TR2-04` LOW; `TR2-05` INFO) and incomplete attempts from the other three (preliminary observations only); all corrected on `b725…64649`. Fresh mandatory second reviews on `b725…64649` returned `code-reviewer`/`architecture-reviewer`/`security-auditor`/`test-reviewer` PASS WITH CONDITIONS with new LOW/INFO only (`CR2-01` blocked popup, `NEW-01` inactive-stream state, `SEC2-01` state reset, `TR3-01` count wording; `NEW-02`–`NEW-04`/`TR3-02` INFO); all corrected on digest `d1b8888f…5cbf5`. Current verification on `d1b8888f…5cbf5` complete (full suite 223 files passed/40 skipped, 1950 passed/247 skipped; `test:slice` 57 total checks per width × 3 widths = 171 checks, of which 33 EP-04-specific per width = 99 and 24 pre-existing per width = 72; slice visual diff 0 at threshold 0/tolerance 2; `visual:identity` 237/237 byte-identical aggregate `be8b0a50…f4d`; typecheck/lint/boundaries/format/config/secrets/migrations/docs (158 IDs)/build/parity PASS; legacy prototype `visual:check` shows only pre-existing F-44 `login-375.png` 0.126% difference). Focused re-verification of final corrections is complete (`code-reviewer`/`security-auditor` PASS; `architecture-reviewer`/`test-reviewer` PASS WITH CONDITIONS limited to AR-01/AR-03 founder acceptance, recorded LOW residuals and a corrected doc-only digest transcription); final record-sync confirmation is complete; final verification is complete. Founder approval received 2026-12-26 (`FOUNDER-EP-04-054-2026-12-26`): completion approved; `AR-01` (narrow commerce UI-module exception, scoped as above) and `AR-03` (confirmation-code `deliveryId` SSE dependency; status-aware unavailable state; no contract change) MEDIUM residuals, and recorded LOW limitations `SEC-02`/`SEC-03`/`CR-07`, accepted; baseline approval route (visible PR diff review; no separate baseline sign-off fabricated) confirmed. Approval records synchronized across task document, execution record, tracker and phase overview; task marked `COMPLETED`. No new backend/API/contract/migration or `src/app/App.tsx`/`VISUAL-IDENTITY.md` change; no claim of “secure” or “compliant”. |

## 14. Specialist selection and review assignments (protocol v1.1)

Selected before implementation under `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 §17 and recorded in the tracker §6.1 register.

| Specialist | Selection / rationale | Planned assignment |
|---|---|---|
| `code-reviewer` | Mandatory for every implementation task (§4, §17). | Initial independent read-only review of all shared UI, route/shell integration, tests, visual-baseline harness/fixtures and evidence; second review after remediation. |
| `architecture-reviewer` | Selected: new shared commerce UI composition across existing feature shells, shared route/workspace boundary and visual-harness extension (§17 rows "New module or major feature", "Errands and logistics workflows"; architecture-reviewer advised on structural changes). | Advisory planning consultation on compliant shared-module placement, route composition and harness extension; independent initial review of architecture/boundary/reuse consistency; second review after remediation. |
| `security-auditor` | Selected: personal/sensitive/financial data handling in ratings, party-only disputes with private evidence, recipient-only D-04-11 confirmation-code UI, financial-action dialogs/refusals and client authority boundaries (§17 rows "Personal, sensitive or financial data handling", "Errands and logistics workflows — security where trust or sensitive data is involved"). | Advisory planning consultation on signed-read handling, confirmation-code exposure, non-party denial and PII minimisation; independent initial security review; second review after remediation. |
| `test-reviewer` | Selected: visual regression determinism, seeded 1 px failure proof, keyboard/dialog/browser verification, route/manifest parity and refusal tests (§17 rows "Personal, sensitive or financial data handling", "Errands and logistics workflows", CI/test gates). | Advisory planning consultation on test and evidence completeness; independent initial review of component/keyboard/route/visual-manifest/browser tests and baseline preservation; second review after remediation. |

Planning consultations completed (advisory only, not completion verdicts):
`architecture-reviewer` recommended a recorded narrow exception for `src/components/commerce` separated from
the dormant shadcn kit with boundary/source-discipline tests, keeping existing route families with the
dynamic delivery-detail route at the end and updating exact route assertions, one SSE implementation
shared rather than duplicated, account-scoped query keys, explicit fixture role dispatch/reset, fixed
SSE completion and SHA-256 byte-identity proof for the prior 96 PNGs. `security-auditor` required
explicit-reveal recipient-only code fetch/render with no rider path, no code/URL in DOM/storage/logs/
errors, HTTPS signed upload/read URL validation, generic non-party dispute denial, metadata-only
evidence with CLEAN-only signed read on user action, server-driven escaped rating text and one-response
rule, bounded SSE context validation/cursor resume/cleanup, additive dialog Shift+Tab containment, and
synthetic fixtures/screenshots. `test-reviewer` required an importable capture catalogue + manifest/
PNG-dimension tests, a real-baseline seeded 1 px proof using exact CI args in `pnpm test:gates`,
two full bit-identical captures, forward/backward Tab focus checks, explicit refusal/evidence/rider/
seller boundary browser checks and scope-limited token/unsafe-HTML/arithmetic scans. All recommendations
were applied; all four specialists remain read-only (`edit: deny`, `shell: ask`). No omission from a
matrix-required category is requested or recorded.

Initial independent reviews were completed on the pre-remediation revision (digest `98629953…`):
`code-reviewer` **FAIL** (`CR-01` HIGH; `CR-02`–`CR-04` MEDIUM; `CR-05`–`CR-07` LOW; a first attempt
ended incomplete at the step limit without a verdict), `architecture-reviewer` **PASS WITH
CONDITIONS** (`AR-01`–`AR-03` MEDIUM; `AR-04`–`AR-05` LOW; `AR-06`–`AR-07` INFORMATIONAL),
`security-auditor` **PASS WITH CONDITIONS** (`SEC-01` MEDIUM; `SEC-02`–`SEC-03` LOW;
`SEC-04a`–`SEC-04f` LOW/INFORMATIONAL) and `test-reviewer` **PASS WITH CONDITIONS** (`TR-01`–`TR-07`
MEDIUM; `TR-08`–`TR-12` LOW/INFORMATIONAL). All confirmed findings were remediated (see execution
record §9). Mandatory second-review attempt 1 was bound to digest `2eacf33d…683c`: `test-reviewer`
returned **PASS WITH CONDITIONS** (`TR2-01`–`TR2-04` LOW; `TR2-05` INFO); `code-reviewer`,
`architecture-reviewer` and `security-auditor` ended incomplete at the step limit without formal
verdicts, recording preliminary checks/observations only (including the `CR-06` expiry discrepancy,
single-stream browser regression, keyboard evidence-upload trigger, sanitizer bounds and UI-gate
wording). All confirmed conditions/observations were corrected and the revision re-verified
(execution record §1.2/§9.1) on `b725…64649`. Fresh mandatory second reviews on `b725…64649`
returned **PASS WITH CONDITIONS** from all four specialists with only new LOW/INFORMATIONAL items:
`code-reviewer` (`CR2-01` LOW blocked-popup handling), `architecture-reviewer` (`NEW-01` LOW
inactive-stream state; `NEW-02`–`NEW-04` INFORMATIONAL wording/route comments),
`security-auditor` (`SEC2-01` LOW state reset across delivery/context changes) and `test-reviewer`
(`TR3-01` LOW count-wording; `TR3-02` INFORMATIONAL storage dump). All were corrected on digest
`d1b8888f…5cbf5` with developer re-verification (execution record §1.3/§9.2/§10). Focused
re-verification returned `code-reviewer` PASS, `security-auditor` PASS, `architecture-reviewer`
PASS WITH CONDITIONS and `test-reviewer` PASS WITH CONDITIONS (doc-only full-digest transcription
corrected; remaining conditions are AR-01/AR-03 founder acceptance and recorded LOW residuals).
`AR-01` (narrow commerce UI-module exception, scoped to shared UI composition,
generated-client query/mutation orchestration and non-authoritative UI eligibility display;
server authority retained) and `AR-03` (confirmation-code `deliveryId` SSE dependency; explicit
status-aware failure-state note added, no contract change) were accepted as MEDIUM residuals by the
founder on 2026-12-26 (`FOUNDER-EP-04-054-2026-12-26`), and `SEC-02`/`SEC-03`/`CR-07` residual LOW
limitations are recorded and accepted. Final record-sync confirmation and final verification are
complete; founder approval `FOUNDER-EP-04-054-2026-12-26` recorded 2026-12-26; task marked
`COMPLETED` with approval records synchronized across task document, execution record, tracker and
phase overview. No claim of “secure” or “compliant” is made.

## 15. Audit-readiness impact note (DoD-08)

- **Trust boundary:** Browser UI composes `@hivorr/design` primitives/tokens with the generated API client. Every displayed value and permitted control derives from server-returned state/capabilities; the browser supplies only strict allowlisted request bodies and performs no fee/split/rating/eligibility/ETA calculation.
- **Sensitive flows:** Ratings UI follows D-04-09 server double-blind state (`canSubmit`, `availableTargetRoles`, `windowOpen`, `myRatings`, `receivedRatings`) and one-response rule; disputes UI is party-only, shows generic not-found denials to non-parties, uploads private evidence only through server-issued signed URLs/headers (focusable button + hidden input, HTTPS/no-embedded-credential validation, expiry validation) and issues signed reads only for `CLEAN` evidence with valid future expiry via a synchronous blank placeholder whose opener is severed before awaiting and which closes on refusal or blocked popup; tracking UI renders status-event-only minimised bounded events (D-04-12, no GPS/coordinates/address/contact) and an explicit inactive-stream state when the host disables tracking; recipient confirmation-code view is fetched only for the buyer/requester on explicit reveal (D-04-11), lives only in component memory keyed by `deliveryId` with request-token reset, is cleared on hide/unmount/context change and is never exposed to the rider or seller view; financial actions use the approved focus-trapped refusal dialog with additive Shift+Tab/busy containment (SSR-only dialog markup test plus browser focus/busy checks).
- **OWASP UI controls:** React escaping only (no unsafe HTML), strict generated client + `expectResult`/`denialFrom`, no secret/PII in synthetic fixtures, no signed URL persistence (storage checks dump explicit key/value pairs), no dead controls, explicit loading/empty/error/denied/inactive-stream states, keyboard focus/Escape/Tab containment/focus return, token-only styles. Shared commerce UI composition lives in `src/components/commerce` under a recorded narrow exception (separate from dormant `src/components/ui`, enforced by `scripts/lint-boundaries.mjs` and source-discipline tests); the module also holds generated-client query/mutation orchestration and a non-authoritative UI eligibility gate, server authority retained; no new design primitive/palette/font/size/radius/token.
- **Existing controls preserved:** `src/app/App.tsx` and `VISUAL-IDENTITY.md` untouched; existing EP-01/02/03 baseline PNGs remain byte-identical (only `visual/slice-baseline/manifest.json` changed and new PNGs added); no claim of “secure” or “compliant” is made.
- **Visual baseline approval route (DoD-08):** Baseline lives in `visual/slice-baseline/` (79 screens × 375/768/1280 = 237 PNGs + manifest; prior 32-screen/96-PNG baseline preserved with SHA-256 pins in `visual/slice-baseline/prior-sha256.json`, 47 new captures/141 new PNGs; baseline/current aggregate SHA-256 `be8b0a507a1bd726f20958ab4b2caf7f9a0ba92ea6208ea9f1ce6923f8558f4d`). Captures use pinned Playwright/Chromium, `--disable-partial-raster`, vendored fonts, fixed synthetic fixtures and fixed SSE bodies; two full captures are 237/237 byte-identical (`pnpm visual:identity`, also run in CI after `test:slice`); a seeded 1 px mutation of a copy of the real baseline fails both visual-diff and the identity gate at `--threshold 0 --pixel-tolerance 2 --fail-on-diff` (`pnpm test:gates` 33/33) without weakening thresholds; 57 total slice checks per width × 3 widths = 171 checks (33 EP-04-specific per width = 99; 24 pre-existing per width = 72); aggregate evidence is persisted in `EP-04-054-visual-evidence.json`. Approval route is visible PR diff review by the founder/architect (per EP-02-063/EP-03-053); no separate baseline sign-off has been fabricated or recorded. The founder confirmed this baseline approval route on 2026-12-26 (`FOUNDER-EP-04-054-2026-12-26`) together with completion approval.
