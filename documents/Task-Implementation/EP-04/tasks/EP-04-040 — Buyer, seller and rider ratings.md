# EP-04-040 — Buyer, seller and rider ratings

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-040` |
| **Task title** | Buyer, seller and rider ratings |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — trust/rating rules and moderation; semantics depend on G0-01 (founder/architect) |
| **Execution order** | 20 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage E |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Let parties rate/review a completed order/errand under the G0-confirmed commerce/errand rating
rules, expose server-computed aggregate ratings and keep ratings immutable, bounded and free of
private evidence/PII.

## 3. Scope

### 3.1 Included

- Rating/review domain for completed Buy orders and Errands: buyer rates seller/rider, seller
  rates buyer, requester rates rider; rider rates buyer/requester — exact allowed directions,
  scale, timing, reveal, response and moderation rules follow **G0-01** once recorded.
- Only a completed transaction is reviewable; one rating per party per order/errand; bounded
  integer scale and strict fields; no free-form private evidence or contact/address data; no
  private-document references.
- Immutable submitted ratings; permitted response/moderation actions exactly as G0-01 records;
  moderation audited with reason under scoped admin.
- Server-computed aggregate rating read models (from revealed, non-moderated ratings only per
  G0-01); no client calculation; no PII exposure; seller/rider/buyer aggregates available to
  contract consumers.
- Schema/RLS/constraints, service/repository, controllers/OpenAPI/client, audit/outbox,
  moderation endpoints, RLS/constraint probes and tests.
- Until G0-01 is recorded, the task stays `PENDING`/blocked for rule-specific implementation; no
  rating semantics are assumed.

### 3.2 Excluded

- Analytics dashboards and rider performance (`EP-04-041`); ratings feed into them once available.
- Ratings/dispute UI (`EP-04-054`).
- Private evidence or dispute data in ratings.
- Rating-based dispatch ordering while G0-01/ranking change not approved (no hidden ranking
  weight).
- AI moderation or sentiment analysis (no AI in EP-04).
- Editing/deleting submitted ratings beyond the recorded moderation rule.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only a completed order/errand is reviewable; incomplete/cancelled transactions reject ratings. | EP-04 plan §10 EP-04-040; plan §5.4 #1 |
| R-02 | One rating per party per order/errand; allowed raters/targets and roles follow the three-party boundary and G0-01. | D-04-07; plan §10 EP-04-040; G0-01 |
| R-03 | Rating scale is bounded integer per G0-01; strict schemas reject out-of-range/unknown fields. | G0-01; EP-04-002 |
| R-04 | Reveal, response, moderation, timing and immutability follow G0-01 exactly; no rule is invented while open. | Entry record G0-01; plan §5.4 #1 |
| R-05 | Ratings are immutable after submission except the recorded moderation action, which is audited with reason and role. | G0-01; EP-04 plan §10 EP-04-040 |
| R-06 | No private evidence, addresses, contacts or PII in ratings/aggregates/logs; strict projection allowlist. | EP-04 plan §10 EP-04-040; `ARCHITECTURE.md` §10 |
| R-07 | Aggregates are server-computed from revealed non-moderated ratings only; no client calculation. | G0-01; EP-04 plan §10 EP-04-040 |
| R-08 | Every rating/moderation mutation audited in-transaction and emits declared outbox events; RLS/constraints/probes apply. | EP-04 plan TG-16, TG-17 |
| R-09 | No AI moderation, sentiment, hidden ranking weight or paid promotion. | EP-04 plan §5.2; `ARCHITECTURE.md` §16.4 #20 |
| R-10 | Audit-readiness impact note and threat analysis recorded (reputation integrity, retaliation/privacy risk); no R1/R2 claim. | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-024` (seller order fulfilment), `EP-04-023` (errand completion),
  `EP-04-030` (completion/settlement context), `EP-04-002` (contracts).
- **Decision:** **G0-01 decided 2026-12-24 (D-04-09)** — reuse EP-03 per-pair double-blind
  reviews for commerce/errands: integer 1–5; one rating per rater per target role per completed
  transaction; 14-day window from completion; order pairs buyer↔seller and buyer↔rider; errand
  pair requester↔rider; reveal each pair when both submit or the window closes; one immutable
  response after reveal; immutable ratings; moderation hides with reason + audit; aggregates use
  revealed non-moderated ratings only; no dispatch/ranking effect. Recorded in
  `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-G0-DECISIONS-2026-12-24.md`.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-040 and §5.4 #1, entry record G0-01, EP-03
  double-blind review pattern (`reviews.service.ts`, `domain/reviews.ts`).
2. Wait for/consume the recorded G0-01 decision; derive the exact rating directions, scale,
   window, reveal, response and moderation rules from it.
3. Inspect `market`/`errands` completed order/errand read interfaces, schema/RLS/constraint test
   harness, audit/outbox and moderation patterns.
4. Write additive migration(s) for rating tables/constraints/RLS/grants/comments (module-owned
   tables, no cross-schema join); update schema baseline.
5. Implement pure eligibility/reveal/aggregate rules and services for submit/read/response/
   moderate; enforce completed-transaction and one-rating-per-party constraints.
6. Add controllers/OpenAPI paths, strict schemas, projections and audit/outbox events.
7. Add tests: incomplete/cancelled deny, duplicate deny, bound/scale rejection, reveal/window/
   response/moderation per G0-01, immutability, aggregate correctness, no private data, audit,
   RLS/constraint probes.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/reviews.service.ts`, `domain/reviews.ts` | EP-03 review/reveal/moderation/aggregate pattern |
| `server/src/modules/market/orders.service.ts`, `server/src/modules/errands/*` | Completed transaction state/readiness |
| `server/src/modules/admin/dispute.service.ts` / moderation controls | Scoped moderation audit |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit/outbox |
| `scripts/test-db-migrations.mjs`, `supabase/schema-baseline.txt` | RLS/constraint probes and baseline |
| `packages/shared/src/services.ts`, `market.ts`, `errands.ts` | Review/rating contract pattern |

Reuse check: EP-03 already built double-blind reviews, immutable responses and audited moderation;
EP-04 adapts the proven pattern to three-party order/errand ratings per G0-01 rather than
inventing a new review subsystem.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_market_add_ratings.sql` / errand rating tables as module-owned;
  `supabase/schema-baseline.txt`.
- `server/src/modules/market/ratings.service.ts`, `server/src/modules/errands/ratings.service.ts`
  (or shared rating public interface), `domain/ratings.ts`, `index.ts`.
- `server/src/api/market-ratings.controller.ts`, `errands-ratings.controller.ts` or shared
  ratings controller (new).
- `packages/shared/src/market.ts`, `errands.ts` rating/aggregate contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/market-ratings-*.test.ts`, `tests/errands-ratings-*.test.ts`,
  `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | G0-01 recorded and implemented exactly; no rating rule invented. | Decision reference and tests |
| DoD-02 | Only completed transactions reviewable; one rating per party per transaction; illegal/duplicate denied. | Tests |
| DoD-03 | Scale/fields bounded and strict; no private data/PII in ratings or aggregates. | Tests and projection review |
| DoD-04 | Reveal/response/moderation/immutability match G0-01; moderation audited with reason. | Tests |
| DoD-05 | Aggregates server-computed from allowed ratings only; no client calculation. | Tests |
| DoD-06 | Audit/outbox in-transaction; new tables forced RLS, constraints, grants and probes pass. | Tests/probes |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A party can submit one rating for a completed order/errand; a second rating or a rating on an
  incomplete transaction is rejected.
- Reveal/response/moderation behaviour matches the recorded G0-01 decision; moderation is audited.
- Aggregates are server-computed and exclude hidden/moderated/private data.
- No non-party or other account can read unpublished/private rating data; RLS/constraint probes pass.
- No rating-based dispatch weight or AI moderation is added.

## 11. Testing and validation

- Unit/service/API tests: completed-only, one-per-party, bounds, strict schema, reveal/response/
  moderation per G0-01, immutability, aggregate computation, audit/outbox.
- PostgreSQL 17 constraint/RLS probes.
- OpenAPI route coverage and generated client determinism.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- G0-01 is decided (D-04-09, 2026-12-24): consume the recorded pair matrix, double-blind reveal
  and moderation rules exactly; do not add dispatch/ranking weight beyond the decision.
- Retaliation/privacy risk: ensure reveal rules prevent early disclosure and no contact/address
  leaks; allowed directions per decision.
- Moderation must be scoped-admin-only with reason and audit, not silent edit/delete.
- Aggregates could become an unapproved ranking input; no use in dispatch until separately
  approved.
- Staging runtime role RLS bypass (C18); explicit filters needed.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-25 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-040.md` |
| **Blocked by** | — (G0-01 decided 2026-12-24, D-04-09) |
| **Notes** | Completed under D-04-09: order/errand ratings for completed transactions only, buyer↔seller/buyer↔rider and requester↔rider pairs, integer 1–5, one rating per rater per target role, 14-day window, pair-specific double-blind reveal when both submit or window closes, one immutable response, immutable submitted content, audited `admin.dispute.resolve` moderation with reason, server-computed aggregates/views from revealed non-moderated ratings only; no PII/private evidence, no ranking/dispatch effect or AI. Additive migration extends the EP-04-010 placeholder + adds response/errand tables/functions/forced RLS; 121 migrations; schema baseline 132 tables / 1379 columns / 1012 constraints / 446 indexes / 132 RLS / 329 policies / 1212 table-grants / 311 functions; 259 OpenAPI paths; 4 new test files / 18 tests incl. 6 PostgreSQL 17 integration; DB probes and full suite (212 files passed / 38 skipped; 1797 tests passed / 237 skipped) green; numeric retention/legal terms remain `[OPEN]` |
