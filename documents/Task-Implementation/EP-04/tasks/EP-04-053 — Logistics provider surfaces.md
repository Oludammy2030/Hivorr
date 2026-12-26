# EP-04-053 — Logistics provider surfaces

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-053` |
| **Task title** | Logistics provider surfaces |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — UI feature using the approved design system; prototype untouched |
| **Execution order** | 27 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage F |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Build the Logistics provider surfaces — Overview, Available Requests, Active Assignments, Delivery
History, Earnings, Analysis, Profile and Provider Details — using the prototype shell and approved
tokens, with dispatch eligibility, proof-of-delivery controls and explicit denial states.

## 3. Scope

### 3.1 Included

- Logistics provider shell using prototype `MarketShell`/Logistics navigation and green accent
  (`#16A34A`) with the logistics-specific gradient (`#0F5F5A → #0F766E → #16A34A`) — distinct from
  the Professional green gradient; approved tokens/primitives; prototype untouched.
- Screens: Logistics Overview, Available Requests (shared pool), Active Assignments, Delivery
  History, Earnings, Analysis, Profile, Provider Details (service area/transport/availability).
- Server-returned pool/assignment/delivery/earnings/performance values displayed verbatim (NGN);
  deterministic order shown from server; no client distance/ranking/fee/earnings calculation.
- Accept assignment with `Idempotency-Key`; progress delivery/stops and complete with proof-of-
  delivery upload/read through private controls (`private-documents` signed/scan status); explicit
  denial states for unapproved/identity/KYC/payout-ineligible providers (reason, not dispatch).
- Explicit loading/empty/deny/error states (pool empty, geo unavailable, already assigned, proof
  pending scan, tier_0 earnings); no dead controls; keyboard/focus accessibility; routes under
  `/earn/logistics` in `src/app`; component/route/refusal tests and browser verification
  at 375/768/1280; visual baseline deferred to `EP-04-054`.

### 3.2 Excluded

- Backend provider/pool/dispatch/delivery/earnings logic (`EP-04-015`, `020`, `021`, `032`, `041`
  consumed).
- Buy, Seller and Errand surfaces (`EP-04-050`–`052`), shared detail/rating/dispute UI and visual
  baseline (`EP-04-054`).
- Client-side distance/ranking/fee/earnings calculation; client eligibility inference from routes.
- New tokens/colours/fonts/radii; `src/app/App.tsx`, `VISUAL-IDENTITY.md` edits.
- Routing optimisation, fleet planning, ETA prediction or AI.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Screens match prototype at 375/768/1280 with approved tokens/primitives and logistics green accent/gradient (distinct from Professional); prototype untouched. | EP-04 plan TG-20, §10 EP-04-053; `AGENTS.md` §2, §6 |
| R-02 | Pool/assignment/delivery/earnings/performance values are server-returned verbatim (NGN); no client distance/ranking/fee/earnings calculation. | EP-04 plan §10 EP-04-053; `AGENTS.md` Rule 4 |
| R-03 | Unapproved/identity/logistics-lane/tier_0/no-payout-destination providers see explicit denial reasons, not dispatch details or accept controls. | EP-04 plan TG-03, §10 EP-04-053; D-04-02 |
| R-04 | Accept/progress/complete actions call generated client with idempotency; proof-of-delivery upload/read uses private controls with scan status and signed access only. | EP-04 plan §10 EP-04-053, TG-08 |
| R-05 | Explicit empty/loading/error/deny states (pool empty, geo outage, already assigned, proof pending); no dead controls. | EP-04 plan §10 EP-04-053 |
| R-06 | Routes registered under `/earn/logistics`; existing routes unaffected; keyboard/focus accessible. | `ARCHITECTURE.md` §4.2; app-shell route manifest |
| R-07 | Minimal display of addresses/contacts/tracking per G0-05 baseline; no private data leakage or fake data. | G0-05 baseline; `ARCHITECTURE.md` §10 |
| R-08 | No new hex/font/size/radius/token; no edit to `src/app/App.tsx` or `VISUAL-IDENTITY.md`. | `AGENTS.md` §2.12; EP-04 plan §5.2 |
| R-09 | Tests: component/route/refusal tests, server-value rendering, proof-upload/scan states, keyboard/browser verification at 375/768/1280. | EP-04 plan TG-20 |
| R-10 | Audit-readiness impact note recorded; OWASP UI controls applied (upload validation, no unsafe HTML). | Standards §19.3; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-015` (profile/pool), `EP-04-020` (assignment), `EP-04-021`
  (delivery/POD), `EP-04-032` (earnings), `EP-04-041` (performance); design system.
- **Decisions:** G0-03 open for final POD media UX (baseline upload/scan/read controls used);
  G0-04 confirmed multi-stop; G0-05 baseline; G0-09 deactivation reading.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-053, `AGENTS.md` §2/§6, `VISUAL-IDENTITY.md`
   logistics sections and EP-03 surface patterns.
2. Inspect prototype `src/app/App.tsx` logistics screens/tokens, `src/app` routes,
   `src/features/market`/`src/features/services/contracts` shell/evidence/dialog patterns and generated client.
3. Add Logistics route table and `src/features/logistics/*` shell/screens with approved tokens and
   logistics gradient.
4. Implement requests pool/assignment/delivery/earnings/analysis/profile screens calling generated
   client; render server values verbatim; explicit denial/empty/error states; acceptance
   idempotency.
5. Implement proof-of-delivery upload/read UI over private controls with scan-state display (no
   public links); apply G0-03 once decided.
6. Add component/route/refusal tests and browser verification at 375/768/1280; baseline deferred to
   `EP-04-054`.
7. Run typecheck, lint, tests, design/route checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `src/app/App.tsx` | Visual authority for logistics screens (read-only) |
| `packages/design/src/*`, `src/app/*` | Tokens/primitives/route patterns |
| `src/features/market/*` (`EP-04-050`), `src/features/services/contracts/*` | Shell/evidence-panel/result patterns |
| `packages/design/src/primitives/financial-action-dialog.tsx`, `packages/shared/src/denials.ts` | Dialog/denial copy |
| `packages/api-client/src/index.ts` | Generated typed client |

Reuse check: reuse `MarketShell` family, tokens, evidence upload/scan UI patterns and result guard;
EP-04-053 adds logistics screens only.

## 8. Files and systems affected

- `src/app/route-manifest.ts`, `src/app/routes.tsx` (logistics routes).
- `packages/shared/src/routes.ts` if approved route vocabulary additions needed.
- `src/features/logistics/*` (new: shell, screens, POD upload/read view, result guard, ui).
- `tests/logistics-screens.test.tsx` (new), route/app-shell tests updated.
- Visual baseline in `EP-04-054` (not this task).

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All Logistics surfaces match prototype at 375/768/1280 with approved tokens/primitives and distinct logistics green gradient; no new token/hex/font/size/radius. | Component/browser verification and diff |
| DoD-02 | Server-returned pool/assignment/delivery/earnings/performance values shown verbatim; no client calculation. | Tests and review |
| DoD-03 | Unapproved/ineligible providers get explicit denial reasons, no dispatch details/accept controls. | Refusal tests |
| DoD-04 | Accept/progress/complete use idempotent client calls; POD uses private scan/signed-read controls and shows scan state. | Tests |
| DoD-05 | Empty/loading/error/deny states explicit; no dead controls; keyboard/focus accessible; routes under `/earn/logistics`. | Tests and route checks |
| DoD-06 | `src/app/App.tsx`/`VISUAL-IDENTITY.md` untouched; typecheck/lint/tests/design/route checks pass. | Command output and diff |
| DoD-07 | Audit-readiness impact note recorded; OWASP controls applied. | Impact note |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- An approved eligible provider browses the shared pool, accepts an assignment, progresses a
  delivery and completes it with private proof in the Logistics shell matching the prototype.
- An unapproved/tier_0 provider sees denial reasons, not dispatch data or accept controls.
- Earnings/performance/pool values come from server responses (NGN), with no client calculation or
  demo data.
- Proof-of-delivery files upload/read privately with scan state; no public URL.
- No new visual tokens; prototype untouched; existing routes work; keyboard verified.

## 11. Testing and validation

- Component/route/refusal tests: provider gates, pool/assignment rendering, POD upload/scan/read,
  earnings display, empty/error states, keyboard.
- Browser verification at 375/768/1280; design/route parity checks.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`; baseline in `EP-04-054`.

## 12. Risks and considerations

- Prototype logistics screens include sample earnings/deliveries; replace with real server
  responses/empty states — never present demo data as real.
- Proof-of-delivery UI must not bypass scan state or expose private URLs (EP-03 `M-05` lesson).
- Do not confuse logistics green gradient with Professional green; keep distinct tokens.
- Unapproved providers must not see dispatch details; UI denial must mirror server denial.
- Tracking/address data minimised per G0-05; no new tokens.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-25 |
| **Execution record** | `execution-records/EP-04-053.md` |
| **Blocked by** | None — dependencies `EP-04-015`, `020`, `021`, `032`, `041` complete; G0-03/G0-05 decided 2026-12-24 (D-04-11/D-04-12); visual baseline deferred to `EP-04-054` |
| **Notes** | Started under protocol v1.1 (approved 25 December 2026). Implemented eight `/earn/logistics` provider surfaces, additive D-04-11 POD confirmation-code/photo migration/API/client/tests, recipient-only code read, idempotency-key enforcement on accept/progress/complete and generated client regeneration (262 paths). Advisory planning consultations received from `architecture-reviewer` and `security-auditor`. All four initial independent specialist reviews completed (verdicts: `code-reviewer` FAIL, `architecture-reviewer` FAIL, `security-auditor` PASS WITH CONDITIONS, `test-reviewer` provisional FAIL/incomplete); confirmed findings were remediated (column-scoped API grants + forced-RLS policies replacing confirmation definer functions, active/clean photo slots plus 15-attempt lifetime upload cap, strict POD key/worker/key-id/rotation hardening, assignment cursor/G0-09 continuation, central session-change query-cache clear + account-scoped keys, HTTPS URL validation, legacy PDF read exclusion, UI label/denial/loading/history-payout fixes, expanded tests/probes). All four second independent reviews were invoked (code-reviewer PASS WITH CONDITIONS; architecture-reviewer PASS WITH CONDITIONS; security-auditor PASS WITH CONDITIONS with new SEC2-01 MEDIUM; test-reviewer provisional PASS WITH CONDITIONS/incomplete); second-review findings were remediated (history continuation payout + neutral pagination message, 15-attempt lifetime upload cap, recipient state check, real-service lock-window integration assertion, DB photo-cap/lifetime probes, record wording/count corrections). Focused final re-reviews were invoked (code-reviewer PASS WITH CONDITIONS; architecture-reviewer FAIL with new AR3-01 HIGH; security-auditor PASS WITH CONDITIONS; test-reviewer PASS); AR3-01 (proof-view response schema maximum raised to 15 retained upload-attempt metadata entries) was fixed with service/component/e2e coverage and OpenAPI regeneration. Full suite 220 files/1913 passed/247 skipped; `test:db` 123 migrations PASS; 8 integration files/29 tests PASS; 138-check browser verification (local mocked API fixtures); typecheck/lint/boundaries/format/config/secrets/migrations/gates/build PASS; schema baseline 133/1388/1020/448/133/335/1219/315; OpenAPI 262 paths deterministic. Final focused verification addenda complete (code-reviewer/architecture-reviewer/security-auditor PASS WITH CONDITIONS; test-reviewer PASS; AR3-01 resolved; no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM code-level findings). Founder decisions/acceptances recorded 2026-12-25 (deterministic HMAC derivation confirmed; single-key drain runbook accepted with keyring follow-up; metadata-only image validation accepted with pre-production processor requirement; shared-scope cache-clear ratified; uniform G0-09 continuation for INACTIVE/RESTRICTED/SUSPENDED confirmed; cap-exhausted delivery residual accepted with ops/dispute policy before production). Explicit founder completion approval recorded 2026-12-25 `FOUNDER-EP-04-053-2026-12-25` (interactive founder approval session selecting approve/mark `COMPLETED`); task marked `COMPLETED`; no later task started automatically. Founder decisions/acceptance required for deterministic keyed derivation interpretation of D-04-11, single-key drain-rotation limitation, metadata-only image validation, shared-scope session-cache remediation authorisation, and G0-09 RESTRICTED/SUSPENDED continuation interpretation; cap-exhausted delivery operational/dispute handling recorded as residual. |

## 14. Specialist selection and review assignments (protocol v1.1)

Selected before implementation under `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 §17 and recorded in the tracker §6.1 register.

| Specialist | Selection / rationale | Planned assignment |
|---|---|---|
| `code-reviewer` | Mandatory for every implementation task (§4, §17). | Initial independent read-only review of all implementation files, additive POD migration/API/client changes, tests, route/shell integration and evidence; second review after remediation. |
| `architecture-reviewer` | Selected: new module/major feature, logistics workflows, additive schema/migration and API/contract boundary changes (D-04-11 POD confirmation code/photo rules) (§17 rows "New module or major feature", "Errands and logistics workflows", "Database schema or migrations"). | Advisory planning consultation on the additive POD schema/API/client boundary and module placement; independent initial review of architecture/contract/RLS consistency; second review after remediation. |
| `security-auditor` | Selected: authentication/authorisation/provider gates, personal/sensitive/financial data (earnings, addresses/contacts minimisation, proof-of-delivery media), additive migration and keyed confirmation-code handling (§17 rows "Authentication and authorisation", "Personal, sensitive or financial data handling", "Database schema or migrations", "Errands and logistics workflows — security where trust or sensitive data is involved"). | Advisory planning consultation on keyed-hash confirmation code design, attempt limiting, private evidence controls and provider denial boundaries; independent initial security review; second review after remediation. |
| `test-reviewer` | Selected: errands/logistics workflows, provider refusal tests, POD upload/scan/read and idempotency/keyboard/browser verification (§17 rows "Errands and logistics workflows", "Personal, sensitive or financial data handling"). | Independent initial review of component/route/refusal/API/migration tests and 375/768/1280 browser verification evidence; second review after remediation. |

Planning consultations were received (advisory only, not completion verdicts): `architecture-reviewer` and `security-auditor` reviewed the additive POD design, deterministic keyed derivation trade-off, idempotency fingerprint/attempt-persistence pitfalls, confirmation-state table boundary, config/rotation requirements, proof-media narrowing and provider gates; their recommendations were applied (domain-separated derivation, keyed idempotency fingerprint, committed failed attempts via discriminated outcome, dedicated confirmation table, strict key validation/config contract, photo-only 1–5 rules, signed-read binding, `Cache-Control: no-store` recipient view). Post-implementation independent review changed the confirmation-table boundary: the four security-definer helpers were removed and replaced with column-scoped API grants and forced-RLS participant/rider policies (no confirmation security-definer helper in `logistics`; new/replaced functions in `private`; pre-existing earlier-task logistics definer functions remain out of scope F-DB-01; service layer keeps explicit checks). All four specialists remain read-only (`edit: deny`, `shell: ask`). Any omission from a matrix-required category would require prior explicit founder approval; no omission is requested or recorded. The shared-scope session-cache remediation in `src/app/session-context.tsx` (required to resolve the initial HIGH finding) is presented to the founder for authorisation/ratification with final approval.

## 15. Audit-readiness impact note (DoD-07)

- **Trust boundary:** Browser -> generated API client -> app-audience controllers (`/v1/logistics/*`) -> logistics module services -> PostgreSQL forced-RLS tables. The browser never supplies actor identity, eligibility, provider account, payout/earnings values, distance/fee/payout, delivery status authority, scan state or confirmation-code hashes; it supplies only strict allowlisted request bodies/headers.
- **New/changed controls:** Additive `logistics` forced-RLS `delivery_confirmation_codes` table with column-scoped API grants (select hash/key/attempt/lock/use/invalidation metadata; insert delivery/hash/key; update attempt/lock/use/invalidation only) and participant/rider RLS policies using existing `private` delivery helpers — no confirmation security-definer helper in `logistics` (new/replaced functions in `private`; pre-existing earlier-task logistics definer functions remain out of scope F-DB-01), no delete/truncate, no plaintext code; server-owned D-04-11 keyed code hash, key version, failed attempts, 15-minute lock, consumption and terminal invalidation; deterministic HMAC-derived 6-digit code under dedicated `LOGISTICS_POD_CONFIRMATION_KEY` with keyed hash bound to delivery id and constant-time verification; recipient-only `GET /v1/logistics/deliveries/{id}/confirmation-code` (`Cache-Control: no-store`, non-recipient not-found, key-id mismatch fail-closed 503, null after terminal, audit without code); mandatory JPEG/PNG-only 1–5 active/clean proof photos with a hard 15-attempt lifetime upload cap per delivery and CLEAN-only completion, retained failed/infected rows not consuming slots, and private `private-documents` upload/scan/CLEAN-only signed audited reads bound to JPEG/PNG content type and attachment disposition (legacy PDFs retained but excluded from proof view/completion/signed read); provider gate denials surfaced without dispatch detail; idempotency on accept/progress/complete via existing `platform.idempotency_keys` with keyed confirmation-code fingerprint for completion; strict upload type/size validation; HTTPS-only storage URL validation in the browser; central non-session query-cache clear on authenticated identity change/sign-out plus account-scoped logistics query keys; assignment list cursor pagination, explicit active-status queries and G0-09 non-offered continuation; no secrets/code/hash/object keys in logs, audit, outbox or UI; no raw HTML/dangerouslySetInnerHTML.
- **OWASP UI controls:** no unsafe HTML; client-side upload validation mirrors server limits (JPEG/PNG only, 1–5 active/clean photos, bounded size) but server remains authoritative; denial copy uses approved `denialFor` mapping; focus-trapped dialogs with Escape/focus return; HTTPS storage URL validation; no client financial/distance/ranking calculation; no dead controls; session/loading/error/empty/deny states explicit.
- **Existing controls preserved:** forced RLS, column-scoped grants, retain-and-hold/append-only triggers, audit/outbox transactional writes, rate limits, generated client envelope handling, `App.tsx` and `VISUAL-IDENTITY.md` untouched.
