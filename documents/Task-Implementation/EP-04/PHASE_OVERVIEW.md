# EP-04 — Phase Overview
## Three-Party Commerce Orchestration Engine

| Field | Value |
|---|---|
| **Phase ID** | `EP-04` |
| **Phase name** | Three-Party Commerce Orchestration Engine |
| **Roadmap phase served** | Phase 1 → 2 — anchor cluster launch to depth and repeat behaviour |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-04 — Three-Party Commerce Orchestration Engine.md` |
| **Phase record root** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/` |
| **Task documentation root** | `documents/Task-Implementation/EP-04/` |
| **Entry record** | `EP-04-ENTRY-RECORD.md` — `SIGNED`, 2026-12-21 |
| **G0 decisions** | `EP-04-G0-DECISIONS-2026-12-24.md` — D-04-09 (G0-01 ratings), D-04-10 (G0-10 cancellation boundary), D-04-11 (G0-03 POD photo + confirmation code), D-04-12 (G0-05 status-event tracking) |
| **Phase status at this overview** | **`Closed`** — G5 signed by founder 2026-12-26 via explicit written instruction `1` (Close EP-04 through G5, explicitly accepting/dispositioning `C18`/`C19` as partial and the recorded residual/condition register); 40 of 40 tasks `COMPLETED`; `C24` **Met**; final tally **22 Met / 2 Partial (`C18`, `C19` accepted as disclosed with conditions) / 0 N/A / 0 Unmet**; **EP-04 Closed through G5 on staging evidence**; `EP-05` not opened; production/G4 separate — EP-04-001 `COMPLETED` (entry gate 5 of 5 met; entry record signed 2026-12-21); EP-04-002 `COMPLETED` (shared contracts, capability alignment, error codes, OpenAPI components); EP-04-003 `COMPLETED` (`ep04-v1` dispatch/pricing/split specification, fixtures and pure engines); EP-04-010 `COMPLETED` (`market` schema, constraints, forced RLS, grants, schema baseline and PostgreSQL 17.12 probes); EP-04-011 `COMPLETED` (stores, seller-lane capability gates, product catalogue, taxonomy validation, public-media upload registry, allowlisted public projections and deterministic discovery); EP-04-012 `COMPLETED` (per-account cart, server-derived checkout summary via `ep04-v1`, idempotent order placement/items/events, buyer-only reads and pre-dispatch cancellation path); EP-04-013 `COMPLETED` (platform `GeoProvider` port/helpers/`GeoService`, Mapbox geocoding/static-map adapter with bounded timeout/retries, redacted logs and deterministic fake, exact §4A config/secret contract, boundary ban and processor/data-inventory record); EP-04-014 `COMPLETED` (`errands` migration with 3 forced-RLS tables and owner-only details, requester draft/review/submit/cancel-before-assignment/confirm/track workflow, server geo/fee quote via `ep04-v1`, safe pool projection, audit/outbox, 9 new OpenAPI paths, 28 new tests); EP-04-015 `COMPLETED` (`logistics` provider profile/availability schema with forced RLS and append-only history, additive order pool snapshot fields and narrow market read model, owner-only provider profile/availability API, shared delivery+errand request pool with activity+identity/logistics+KYC gate, acceptance payout eligibility helper, 5 new OpenAPI operations, 24 new tests); EP-04-020 `COMPLETED` (five additive migrations for dispatch eligibility lookups, market/errands dispatch context/linkage and `logistics.assignments` with forced RLS/constraints/partial-unique active-assignment indexes/definer helpers; deterministic `ep04-v1` geo-radius broadcast via platform `GeoService` with eligibility exclusions, geo outage fail-closed and in-transaction audit/outbox; owner-safe broadcast summary; provider assignment list/get/accept API with advisory-lock plus partial-unique single winner, idempotent replay, accept-time revalidation/expiry, competing-offer cancellation and self/non-participant denials; timeout/reassignment-hint worker seam; 4 new OpenAPI operations and 30 new tests incl. 8 PostgreSQL 17 integration); EP-04-021 `COMPLETED` (additive `logistics` delivery schema with 5 forced-RLS tables, constraints, ordering/validation/append-only/retain triggers and scan-queue definer functions; delivery created transactionally on assignment acceptance; rider-only staged progression, ordered stop completion and completion requiring CLEAN private proof-of-delivery evidence; participant-only delivery/events/proof reads with non-participant not-found; private-documents upload, asynchronous scan, CLEAN-only signed audited read; completion timestamp feeding release eligibility without ledger posting; 9 new OpenAPI operations; 18 new tests incl. 17 delivery tests with 3 PostgreSQL 17 integration); EP-04-022 `COMPLETED` (participant-only SSE tracking stream over the app session/audience with order/errand/delivery participant derivation, database-authoritative replay/tail and cursor/Last-Event-ID resume from append-only delivery events, strict allowlisted TrackingEvent frames with no labels/addresses/coordinates/PII, bounded wake-only in-memory fan-out, heartbeat/poll/timeout/event-count/frame-size and per-account/IP open-rate and connection limits, disconnect cleanup, audit on stream open, OpenAPI SSE operation with optional Last-Event-ID header and generated streaming client; 14 new tests incl. PostgreSQL 17 integration; no schema migration/baseline change, no realtime vendor or precise location/retention defaulting); EP-04-023 `COMPLETED` (one additive `errands` lifecycle migration with 4 pinned-search-path API-only definer functions and 2 definer select policies; assignment acceptance errand audit/outbox; delivery `PICK_UP` advances assignment `ACCEPTED→IN_PROGRESS` and errand `ASSIGNED→IN_PROGRESS`; delivery completion advances assignment `IN_PROGRESS→COMPLETED` and errand `IN_PROGRESS→DELIVERED` with server `delivered_at` and 48-hour auto-release eligibility; idempotent DB transitions and in-transaction audit/outbox with no ledger posting; participant-only `GET /v1/errands/{id}/lifecycle` minimal projection with append-only status history and D-04-06 release eligibility, non-participant not-found and no exact address/contact/description/account ids; shared pool/dispatch remains the single matching path with concurrent-accept single winner, self-accept denial and cancel-before-assignment `FULL_REFUND` route vs post-assignment dispute-only refusal; worker deferred acks for errand outbox; 1 new OpenAPI operation (215 paths); 12 new tests incl. real PostgreSQL 17 integration; schema baseline 125 tables / 1265 columns / 902 constraints / 407 indexes / 125 RLS / 267 policies / 1138 table-grants / 255 functions); EP-04-024 `COMPLETED` (one additive `market` migration: append-only `inventory_movements` stock ledger, participant-only idempotent `release_order_inventory` function, invoice-reference immutability trigger, `assign_order_rider` fulfilment DISPATCHED sync, 4 definer policies; seller order list/detail/events, atomic stock-reserving accept, dispatch-ready mark-ready with stock commit + outbox signal, pre-dispatch cancel with `FULL_REFUND` route + stock release, deterministic idempotent immutable invoice/reference; seller-lane capability gates with G0-09 continuation/non-owner 404/ETag/If-Match/rate limits; buyer cancel stock release/outbox; rider-accept dispatch audit/outbox/fulfilment dispatch; deferred market outbox worker acks; 8 new OpenAPI operations across 7 paths (222 paths); 5 new test files / 16 tests incl. real PostgreSQL 17 concurrent last-unit acceptance; schema baseline 126 tables / 1275 columns / 910 constraints / 411 indexes / 126 RLS / 273 policies / 1146 table-grants / 258 functions; no ledger/escrow/earnings/refund posting or UI); EP-04-030 `COMPLETED` (one additive `finance/profile/admin/market` migration: `finance.split_settlements` forced RLS/constraints/grants/triggers, ledger-derived participant statement and `admin.report.read` control reconciliation functions, boolean seller eligibility and open-dispute helpers, idempotent `market.record_order_delivery_completed`; shared split contracts/strict empty requests; pure `ep04-v1` split/rounding/posting domain and `SplitSettlementService`; buyer wallet→escrow funding and atomic seller/rider/platform split release on order/errand confirmation or auto-release seam with effective-dated configuration, sum invariant, payee account/activity/identity-lane/KYC-tier_1+/verified-payout gates, open-dispute block, locks/idempotency, persisted allocations/linkage, atomic denial audit/outbox, participant statements/control reconciliation; order delivery completion linkage; deferred worker acks; 6 new OpenAPI operations (228 paths); 20 new tests incl. 8 real PostgreSQL 17 integration tests; schema baseline 127 tables / 1298 columns / 939 constraints / 418 indexes / 127 RLS / 282 policies / 1154 table-grants / 264 functions; no ledger/provider rebuild, fee admin engine, earnings/withdrawal, refund/auto-release worker, disputes, notifications content or UI); EP-04-031 `COMPLETED` (one additive `market` write-path migration: reason metadata/constraints, overlap triggers, 4 narrow definer policies, 2 privileged reason-bearing append functions with pinned search_path and advisory-lock serialization; `FeeConfigService` fail-closed reads and privileged audited writes; single pure `split-arithmetic` facade over `ep04-v1` consumed by `EP-04-030`/errand quote; strict shared contracts and 3 new control OpenAPI operations (231 paths); labelled synthetic staging fixture; 4 new test files / 22 tests incl. 3 real PostgreSQL 17 integration tests; schema baseline 127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 286 policies / 1154 table-grants / 268 functions; DB probes 117 migrations; full tests 198 files passed / 33 skipped (1678 passed / 208 skipped)); EP-04-032 `COMPLETED` (ledger-derived seller/rider earnings read models from released split allocations and caller wallet release postings with conservation/equality fail-closed checks, period/cursor/limit validation and caller isolation; withdrawal eligibility projection from lane/identity/KYC tier_1+/verified payout destination/financial hold/balance/limit; withdrawal wrappers delegating to existing EP-02 `PayoutRequestService`/`PayoutExecutionService` with in-transaction payee authorization hook; 8 new OpenAPI operations (239 paths); 3 new test files / 19 tests incl. 3 real PostgreSQL 17 integration tests; DB probes 117 migrations with earnings ledger RLS probe; schema baseline unchanged 127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 286 policies / 1154 table-grants / 268 functions; full tests 200 files passed / 34 skipped (1694 passed / 211 skipped)); EP-04-042 `COMPLETED` (existing context-scoped messaging extended to order, errand and delivery with server-derived buyer/requester, seller/store owner and assigned rider participants; privileged participant refresh on assignment changes with stale-access denial; reused private attachment upload/scan/CLEAN-only signed reads/audit and idempotent sends with per-recipient body-free outbox; 3 new test files / 11 tests incl. 3 PostgreSQL 17 integration; DB probes 118 migrations; schema baseline 127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 290 policies / 1154 table-grants / 275 functions; OpenAPI 239 paths with context enum/descriptions regenerated; full tests 202 files passed / 35 skipped (1702 passed / 214 skipped)); EP-04-050 `COMPLETED` (11 Local Market (Buy) screens under `src/features/market` with `MarketShell`/`MarketScreen`, blue Buy accent and additive prototype-derived `--hivorr-gradient-buy` token; `MARKET_ROUTE_IDS`/`MARKET_ROUTES` under `/explore/market` with shared `ROUTE_IDS` and EP-01/EP-03 routes unchanged; generated-client reads/mutations via `expectResult`, `Idempotency-Key` on `placeOrder`/`fundOrder`, server-rendered NGN prices/cart totals/checkout summary/order events/settlement/balances/statement verbatim with no client arithmetic/ranking; explicit loading/empty/denial/error states; focus-trapped/Escape/focus-return dialogs and mobile drawer; Saved Products explicit unavailable state; unsupported prototype controls omitted and recorded; 31 new screen tests + route manifest tests; Playwright verification at 375/768/1280 for all 11 routes and filter/checkout/funding/dialog/drawer interactions; full tests 203 files passed / 35 skipped (1735 passed / 214 skipped)); EP-04-052 `COMPLETED` (Errand requester surfaces under `src/features/errands` with `ErrandShell`/`ErrandScreen`, orange accent and additive prototype-derived `--hivorr-gradient-errand`; `ERRAND_ROUTE_IDS`/`ERRAND_ROUTES` under `/explore/errands` with shared `ROUTE_IDS`/existing routes unchanged; generated-client create/update/review/submit/cancel/confirm/fund flows via `expectResult`, `Idempotency-Key` on `fundErrand`, server quotes/distance/weight/fees/status/lifecycle/settlement/wallet rendered verbatim with no client calculation; participant-only SSE tracking with query/Last-Event-ID cursor resume, de-duplicated minimal events and explicit connecting/live/ended/error/reconnect states; focus-trapped dialogs/drawer; 22 new screen tests + route tests; Playwright verification at 375/768/1280 for 8 routes plus create→review→submit, stream reconnect/cursor, funding, dialog/drawer interactions; full tests 204 files passed / 35 skipped (1759 passed / 214 skipped)); EP-04-033 `COMPLETED` (pre-dispatch buyer/seller order and requester errand full refunds to buyer wallet with zero payee payout, stock/state consistency and idempotent replay; post-dispatch/post-assignment refusal under D-04-10; dual-control held full/partial refunds and released full reversal on admin approval spine with self-decision/permission denial, conserved outcome allocations, payee eligibility recheck, exact mirrored ledger legs, atomic settlement/escrow updates, refund records and audit/outbox; additive forced-RLS `finance.split_refunds`, approval request/decide functions, reversal target, release-context lookups and lease/retry/backoff starvation-resistant 48-hour auto-release worker with open-dispute block and worker least-privilege grants; 2 new control OpenAPI operations (241 paths); 4 new test files / 24 tests incl. 9 PostgreSQL 17 integration; schema baseline 128 tables / 1328 columns / 967 constraints / 426 indexes / 128 RLS / 297 policies / 1165 table-grants / 282 functions; DB probes 119 migrations; full tests 207 files passed / 36 skipped (1774 passed / 223 skipped); all gates green); EP-04-034 `COMPLETED` — party-only order/errand dispute open/read/list with non-party not-found, funded held-escrow gating, delivery linkage and existing admin case/evidence/approval spine reuse; private `admin.dispute_evidence` (forced RLS, retain-and-hold, worker-only scan source, CLEAN-only signed audited reads, no keys/URLs in metadata/audit); dual-control `FULL_RELEASE`/`FULL_REFUND`/`PARTIAL_REFUND` outcomes with self-decision/permission refusal, server-derived/conserved amounts and atomic idempotent finance/order/errand execution plus audit/outbox/notification hooks; 13 new OpenAPI operations (251 paths); schema baseline 129 tables / 1342 columns / 980 constraints / 433 indexes / 129 RLS / 319 policies / 1172 table-grants / 299 functions (120 migrations); 3 new test files / 18 tests incl. 8 PostgreSQL 17 integration plus worker source test; DB probes 120 migrations; full tests 209 files passed / 37 skipped (1785 passed / 231 skipped); all gates green; EP-04-040 `COMPLETED` — D-04-09 double-blind order/errand ratings extending the EP-04-010 `market.order_ratings` placeholder plus new `market.order_rating_responses`, `errands.errand_ratings` and `errands.errand_rating_responses` (forced RLS, server-derived rater roles, 1–5 integer, 14-day window, pair matrix, immutable content/responses, pair-specific `BOTH_SUBMITTED`/`WINDOW_CLOSED` reveal, audited `admin.dispute.resolve` reason-bearing moderation, server-computed revealed non-moderated aggregates/views; `commerce.rating_*` outbox with deferred worker acks; strict shared contracts, services, controller and 10 OpenAPI operations across 8 paths (259 paths); schema baseline 132 tables / 1379 columns / 1012 constraints / 446 indexes / 132 RLS / 329 policies / 1212 table-grants / 311 functions (121 migrations); 4 new test files / 18 tests incl. 6 PostgreSQL 17 integration; DB probes 121 migrations; full tests 212 files passed / 38 skipped (1797 passed / 237 skipped); all gates green; EP-04-041 `COMPLETED` — caller-scoped merchant sales analytics (own store only; per-status placed-order counts; released-ledger-reconciled gross sales/seller fees/net payout; deterministic cursor-paginated best sellers from released order items) and caller-only rider performance (completed deliveries, documented 24-hour timestamp-derived on-time rate, exact combined lifetime D-04-09 revealed rating count/average, ledger-reconciled released earnings, cursor-paginated completed-delivery breakdown); strict period/range/limit/cursor validation; public finance/ratings interfaces only, no cross-schema joins or PII/other-account data; 2 OpenAPI operations (261 paths); 5 new test files / 15 tests incl. 3 PostgreSQL 17 integration; no migration/schema-baseline change; full tests 216 files passed / 39 skipped (1813 passed / 240 skipped); all gates green; no AI/forecast/surge/benchmarking/ranking; EP-04-043 `COMPLETED` — 37 EP-04 notification event types, 111 v1 templates, pinned-version idempotent dispatcher, `market.order_placed`/`order_paid`, migration/probes, schema baseline 132/1379/1012/446/132/329/1212/314 (122 migrations), OpenAPI 261 paths regenerated, full tests 217 files passed / 40 skipped (1819 passed / 245 skipped), targeted PostgreSQL regression 12 files / 65 tests, independent review final **PASS** (NB-01..NB-05 non-blocking), founder approval recorded 2026-12-25 (`FOUNDER-EP-04-043-2026-12-25`); `EP-04-067` completed 2026-12-25 with founder approval `FOUNDER-EP-04-067-2026-12-25` (additional specialist reviewer under Protocol v1.1 §17 approved; mandatory four-reviewer structure unchanged; Protocol v1.1/`AGENTS.md`/engineering standards/templates not modified; formal Agent Governance Layer incorporation considered separately after remaining specialist agents created and reviewed; target-document observations F-01–F-07 preserved/routed separately and not fixed/resolved/accepted by approval; no AI runtime implementation or AI-scope resolution); `EP-04-069` completed 2026-12-25 with founder approval `FOUNDER-EP-04-069-2026-12-25` as an additional specialist reviewer under Protocol v1.1 §17 (decisions 1–5 approved; mandatory four-reviewer structure unchanged; Protocol v1.1/`AGENTS.md`/engineering standards/OWASP standards/governance templates not modified; central Agent Governance Layer not yet authorised and considered separately after complete specialist organisation reviewed; no additional specialist agent authorised; F-01–F-13 preserved/routed separately and not fixed/resolved/accepted by approval; no business policy/fee/threshold/SLA/launch-city/geographic-expansion/legal position approved/established; AI scope remains `[OPEN]`; unresolved decisions retain existing status; approval records synchronized; no other task started automatically); 39 of 40 tasks completed, 0 `IN_PROGRESS`, 1 `REQUIRES_REVIEW` (`EP-04-063` — G5 closure draft prepared 2026-12-26; unsigned; awaiting explicit founder G5 decision; phase remains `In build`), 0 `PENDING`; `EP-04-062` completed 2026-12-26 with founder approval `FOUNDER-EP-04-062-2026-12-26` (residual conditions accepted/dispositioned; not phase closure); `EP-04-060` completed 2026-12-26 with founder approval `FOUNDER-EP-04-060-2026-12-26` (accepting/dispositioning recorded residual conditions; no unresolved BLOCKING/CRITICAL/HIGH); `EP-04-071` completed 2026-12-26 with founder approval `FOUNDER-EP-04-071-2026-12-26` (Agent Governance Layer static validation tooling and CI; Stage H; all six initial, second, focused round 1 and final focused round 2 reviews complete — round 2 all six **PASS**, no findings/conditions; five AGL documents updated to Founder-approved baseline status/version; `AGL-D07` read-only static validation tooling/CI implemented; `AGL-D05` deferred/`AGL-D09` unchanged; no Protocol/AGENTS/standards/templates/agent-content/application changes; approval does not authorise `AGL-D05`/`AGL-D09`, runtime/new agent, commit/push or another task); `EP-04-070` completed 2026-12-26 with founder approval `FOUNDER-EP-04-070-2026-12-26` (seven-component AGL layout adopted as governance/coordination documentation over the ten existing read-only specialist subagents; `AGL-D01`–`D04`/`D06`/`D08` approved; `D05`/`D07` deferred; `D09` unchanged; reviewed AGL files/final-checks frozen at recorded hashes; approval records synchronized; no implementation/tooling/normative amendments authorised); `EP-04-054` completed 2026-12-26 with founder approval `FOUNDER-EP-04-054-2026-12-26` (final verification digest `d1b8888f…5cbf5`; 223/40 files and 1950/247 tests; `test:slice` 57 total checks x 3 = 171; 237/237 identity aggregate `be8b0a50…f4d`; slice diff 0; gates 33/33; docs 158 IDs; `AR-01`/`AR-03` MEDIUM and recorded `SEC-02`/`SEC-03`/`CR-07` LOW accepted; baseline approval route confirmed via visible PR diff review; approval records synchronized); `EP-04-051` completed with founder approval `FOUNDER-EP-04-051-2026-12-25`; `EP-04-053` completed 2026-12-25 with founder approval `FOUNDER-EP-04-053-2026-12-25` (implementation, initial/second-round/final-review remediation, developer verification, PostgreSQL probes/integration (123 migrations; 8 files/29 tests), full suite (220 files/40 skipped; 1913 passed/247 skipped), 138-check browser verification (local mocked API fixtures), typecheck/lint/boundaries/format/config/secrets/migrations/gates/docs/build/OpenAPI determinism PASS; all four specialists selected with planning consultations recorded; initial, second and final focused verification reviews complete with no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM code-level findings; founder decisions/acceptances recorded 2026-12-25); staging `eb27830…` observed ready at entry; production/G4 and EP-05 are not opened |
| **Total tasks** | **40** (`001`–`071`, per the approved plan §10 with `EP-04-064`, `EP-04-065`, `EP-04-066`, `EP-04-067`, `EP-04-068`, `EP-04-069` and `EP-04-070` allocated 2026-12-25, and `EP-04-071` allocated 2026-12-26) |
| **Completed** | 40 (`EP-04-001`, `EP-04-002`, `EP-04-003`, `EP-04-010`, `EP-04-011`, `EP-04-012`, `EP-04-013`, `EP-04-014`, `EP-04-015`, `EP-04-020`, `EP-04-021`, `EP-04-022`, `EP-04-023`, `EP-04-024`, `EP-04-030`, `EP-04-031`, `EP-04-032`, `EP-04-033`, `EP-04-034`, `EP-04-040`, `EP-04-041`, `EP-04-042`, `EP-04-043`, `EP-04-050`, `EP-04-051`, `EP-04-052`, `EP-04-053`, `EP-04-054`, `EP-04-060`, `EP-04-061`, `EP-04-062`, `EP-04-063`, `EP-04-064`, `EP-04-065`, `EP-04-066`, `EP-04-067`, `EP-04-068`, `EP-04-069`, `EP-04-070`, `EP-04-071`) |
| **In progress** | 0 |
| **Requires review** | 0 |
| **Blocked** | 0 status-blocked; remaining dependencies: `EP-04-068` is `COMPLETED` under protocol v1.1 (governance task; did not block `EP-04-053`); `EP-04-069` is `COMPLETED` under protocol v1.1 (governance task; did not block `EP-04-053` or `EP-04-054`); `EP-04-070` is `COMPLETED` under protocol v1.1 with founder approval `FOUNDER-EP-04-070-2026-12-26` recorded 2026-12-26 (agent-governance design task; Stage H; all six initial/second/focused reviews complete — final focused confirmation all six PASS, no remaining findings, all conditions resolved; seven-component AGL layout adopted as governance/coordination documentation; `AGL-D01`–`D04`/`D06`/`D08` approved; `D05`/`D07` deferred; `D09` unchanged; reviewed AGL files/final-checks frozen at recorded hashes; approval records synchronized; no implementation/tooling/normative amendments authorised; did not block `EP-04-053` or `EP-04-054`); `EP-04-071` is `COMPLETED` under protocol v1.1 with founder approval `FOUNDER-EP-04-071-2026-12-26` recorded 2026-12-26 (static validation tooling + CI; Stage H; implementation/checks complete; all six initial, second, focused confirmation round 1 and final focused confirmation round 2 independent reviews complete; round 2 all six **PASS** with no findings/conditions; all record-only wording corrected; five AGL documents updated to Founder-approved baseline status/version; `AGL-D07` static validation tooling/CI approved; approval records synchronized; approval does not authorise `AGL-D05`/`AGL-D09`, runtime/new agent, commit/push or another task; reviewed implementation/AGL/evidence content unchanged; did not block other tasks); `EP-04-053` and `EP-04-054` are `COMPLETED` under protocol v1.1 (`EP-04-054` founder approval `FOUNDER-EP-04-054-2026-12-26` recorded 2026-12-26: completion approved; `AR-01`/`AR-03` MEDIUM and recorded `SEC-02`/`SEC-03`/`CR-07` LOW accepted; baseline approval route confirmed; final verification complete at digest `d1b8888f…5cbf5`); `060`–`063` phase staging/closure. G0-03 (D-04-11) fixes POD photo + confirmation-code rules, implemented additively in `EP-04-053`; G0-05 (D-04-12) fixes status-event-only tracking/no GPS. Numeric retention periods remain `[OPEN]` with counsel (retain-and-hold); G0-02 values operator-seeded |
| **Pending** | 0 |
| **Closure authority** | Founder, on the architect's recommendation, through G5 (`EP-04-063`) |

> **Why this file exists.** The phase plan defines what EP-04 must achieve. This overview, the
> tracker and the 40 task documents turn that plan into the execution record required by the
> development protocol. They do not sign G5, do not open EP-05 and do not settle an `[OPEN]`
> decision.

---

## 1. Phase objectives

EP-04 builds the orchestration engine that coordinates **buyer, seller and rider** in one flow,
settles **multiple payees from one payment**, and adds **Errand** on the same request and dispatch
substrate:

1. Local Market storefront, product catalogue, taxonomy bindings, media, inventory, cart, checkout,
   orders, order items and fulfilments.
2. Seller-lane enforcement on publishing, stock, fulfilment, invoicing and earnings.
3. Shared logistics request pool with separate `errands.request` and `logistics.provide` capability
   namespaces, serving both delivery and errand requests.
4. Geo (`platform`) capability behind `GeoProvider`, with the Mapbox adapter and deterministic fake.
5. Geo-radius broadcast dispatch with deterministic ordering, eligibility and concurrency-safe
   single assignment.
6. Errand requester lifecycle — create → review → submit → match → track → complete.
7. Delivery legs, ordered multi-stop stops, tracking events and private proof-of-delivery evidence.
8. Real-time tracking stream that is participant-only and cursor-resumable.
9. Multi-payee split settlement from one buyer payment to seller payout, rider payout and platform
   fee through the EP-02 ledger/escrow, with effective-dated fee configuration and server-computed
   arithmetic.
10. Seller and rider earnings and KYC-gated withdrawal through the shared wallet.
11. Cancellation, refund, 48-hour auto-release and dispute governance under D-04-06.
12. Buyer/seller/rider ratings, merchant analytics and rider performance.
13. Order/errand/delivery messaging and notifications through existing controls.
14. Buy, Sell, Errand and Logistics provider surfaces preserving the prototype's visual identity.
15. Staging evidence: full Buy and Errand cycles, every deny path, split invariant report,
    reconciliation statement and visual regression.

EP-04 does **not** enable advanced routing optimisation, fleet capacity planning, ETA optimisation,
external logistics-as-a-service API (EP-05), restaurant dining, AI ranking/matching/pricing/
moderation/assistance, subscriptions, promoted placement, multi-currency/FX, lending/credit/crypto
or production deployment/G4.

---

## 2. Scope

### 2.1 In scope

- **Local Market (`market`)** — stores, products, taxonomy bindings, product media, inventory,
  carts, cart items, orders, order items, fulfilments, seller order operations, invoices/
  references, merchant sales analytics and buyer/seller/rider ratings.
- **Errands (`errands`)** — errand requests, statuses, requester create/review/submit/cancel/track/
  complete flow, shared request-pool projection.
- **Logistics (`logistics`)** — provider profile, service area, transport type, availability,
  dispatch pool, assignments, delivery legs, multi-stop stops, tracking events, proof of delivery,
  rider performance and earnings.
- **Geo (`platform`)** — geocoding, distance and radius query capability behind `GeoProvider`,
  Mapbox adapter, deterministic test fake and configuration/key contract.
- **Finance integration** — one buyer payment held and split through the EP-02 ledger/escrow to
  seller payout, rider payout and platform fee; effective-dated fee configuration; seller/rider
  earnings; cancellation, refund, reversal, 48-hour auto-release and reconciliation visibility.
  EP-04 consumes `finance` through public interfaces; it does not rebuild the ledger or provider
  port.
- **Control and governance integration** — commerce/errand disputes, evidence links, approvals/
  dual control and audit access through the existing admin/CP spine; no second admin model.
- **Messaging and notifications** — order, errand and delivery context threads; order/errand/
  delivery notification events through the existing outbox/worker and template seam.
- **Frontend** — Local Market (Buy), Seller, Errand requester and Logistics provider surfaces plus
  shared order/errand/delivery/rating/dispute UI using prototype shells, approved tokens and
  primitives; responsive visual regression.
- **Staging and evidence** — Buy and Errand E2E cycles, deny paths, multi-payee reconciliation
  statement, split invariant report, visual regression, phase review and G5 closure record.

### 2.2 Out of scope — EP-04 must not build these

- Advanced routing optimisation, fleet capacity planning, delivery-time optimisation, demand
  forecasting/surge, provider incentive optimisation or external logistics-as-a-service API (EP-05).
- Restaurant dining coordination, airtime/data/utilities/subscription verticals, financial products
  or other future service categories.
- AI ranking, AI matching, AI pricing, AI moderation, AI assistance, automated decisions or any
  model call.
- Subscriptions, promoted placement, paid visibility or advertising.
- Multi-currency conversion or FX; only NGN is enabled (D-04-08).
- Lending, credit, crypto, digital assets or stored value beyond the approved EP-02 wallet/ledger.
- Rebuilding EP-01 identity/capability/audit/RLS/worker/outbox/design system, EP-02 verification/
  KYC/evidence/taxonomy/ledger/wallet/payout/provider/reconciliation, EP-03 services engine/
  reviews/messaging/notifications patterns, or the Control Portal case/evidence/approval spine.
- VFD or any new payment provider. VFD is retired; Paystack is the sole active provider.
- Production deployment or G4.
- Any edit to `src/app/App.tsx`, `VISUAL-IDENTITY.md`, the permission matrix, the database rules,
  the standards or `ARCHITECTURE.md`.

---

## 3. Functional and technical requirements

### 3.1 Functional

- A buyer browses stores/products, manages a cart, checks out with a delivery address, pays into
  escrow, is dispatched an approved eligible rider, tracks delivery, confirms (or auto-releases
  after 48 hours), reviews and rates.
- A seller-lane-approved seller manages a store/products/inventory, publishes products, fulfils
  orders without oversell, issues invoices/references, and views earnings/analytics; an unapproved
  seller can draft but cannot publish/fulfil/earn.
- An errand requester creates/reviews/submits/tracks/cancels/completes own errands through the
  shared request pool; an approved logistics provider accepts/progresses/completes and earns.
- An account cannot buy from its own store, accept its own errand, or occupy two roles on the same
  order/errand.
- Dispatch eligibility and ordering are deterministic from server inputs; no client score/weight/
  eligibility/distance/fee; no AI.
- One buyer payment is held and split atomically to seller payout, rider payout and platform fee
  from D-04-05; missing/ambiguous configuration denies; seller/rider payees are KYC-gated.
- Cancellation before dispatch refunds in full; post-dispatch cancellation is dispute-only;
  48-hour auto-release runs when delivered/complete with no open dispute; partial/full refunds
  require dual control and unwind atomically.
- Ratings, analytics and rider performance are server-computed from records/ledger; messaging is
  participant-only; notifications are idempotent and PII-free; disputes reuse the admin spine.

### 3.2 Technical (TG-01 – TG-20)

| ID | Technical goal | Measure |
|---|---|---|
| **TG-01** | Three-party invariant | Service and database tests reject self-dealing, a fourth party and any second seller/rider payee; every order/errand has exactly one buyer/requester, seller/provider-payee and rider. |
| **TG-02** | Seller-lane gate | A `market.sell` account without seller-lane approval can draft but cannot publish, receive orders or receive earnings; the deny is proven in service tests and RLS where applicable. |
| **TG-03** | Logistics-lane and dispatch gate | A provider without active `logistics.provide`, approved identity/logistics lane, KYC `tier_1`+ or verified payout destination cannot see or accept a dispatch; the deny is proven in service, DB probes and staging E2E. |
| **TG-04** | Deterministic dispatch | Given the same server inputs, radius ordering and assignment produce the same deterministic order; no client score/weight/eligibility or AI changes it. |
| **TG-05** | Geo provider port | `platform` exposes geocoding, distance and radius queries through `GeoProvider`; Mapbox adapter is the selected implementation; feature modules do not call the provider directly; tests use a deterministic fake. |
| **TG-06** | Shared request pool and errand flow | Errand and delivery requests share the request pool with separate `errands.request` and `logistics.provide` namespaces; errand create → review → submit → match → track → complete works with deny tests. |
| **TG-07** | Commerce state machines | Cart, order, order item, fulfilment and delivery transitions are validated by state machines and database constraints; illegal transitions fail. |
| **TG-08** | Delivery and tracking | Delivery legs, multi-stop stops, tracking events and proof of delivery are stored and readable only by parties/scoped admin; real-time tracking resumes from a cursor. |
| **TG-09** | Split arithmetic correctness | Gross, seller commission, delivery fee, rider payout, platform delivery margin and platform fee are server-computed from effective-dated configuration; half-up rounding is property-tested; sum invariant holds; missing/ambiguous configuration denies. |
| **TG-10** | Escrow and reconciliation | Buyer payment posts balanced idempotent ledger entries; split release posts to seller wallet, rider wallet and platform fee; reconciliation shows escrow in, seller/rider payout out and platform fee; refunds return ledger to balance. |
| **TG-11** | Fee configuration fail-closed | Seller commission, delivery fee formula parameters and rider/platform shares are effective-dated configuration rows; no rate/formula is hard-coded or seeded in code; missing/ambiguous configuration denies. |
| **TG-12** | KYC-gated payees and withdrawals | Seller and rider payees require active lane, approved verification, KYC `tier_1`+ and bound verified destination; `tier_0` receives nothing and cannot withdraw. |
| **TG-13** | Cancellation, refund and auto-release | Pre-dispatch cancellation returns full refund; 48-hour auto-release runs after delivered/complete if no dispute; disputes block release; partial/full refunds execute atomically with dual control. |
| **TG-14** | Ratings and performance | Ratings are accepted only after completion and are bounded/immutable/moderated per G0-01; merchant sales analytics and rider performance are server-derived and match ledger/order records. |
| **TG-15** | Messaging and notifications | Order/errand/delivery threads are participant-only; attachments private/scanned; outbox replay produces one notification/delivery; templates are versioned; no PII in logs/errors. |
| **TG-16** | Audit completeness | Every EP-04 mutation on the audit list emits an in-transaction event with actor, target, before/after summary, reason where required and correlation ID; missing events fail a test. |
| **TG-17** | RLS fails closed | Every new `market`, `errands`, `logistics` and EP-04 `platform`/`messaging` table has forced RLS, one policy per operation and allow/deny probes. |
| **TG-18** | No out-of-scope flow | Route manifest, import boundaries and tests prove EP-04 added no advanced routing optimisation, fleet capacity planning, external logistics API, subscriptions, promoted placement, AI, multi-currency or non-commerce vertical. |
| **TG-19** | Staging proof | The full Buy and Errand cycles and every deny path run against the deployed staging digest with Paystack test mode and Mapbox adapter test configuration, not a local build. |
| **TG-20** | Visual fidelity and honest gates | Buy/Sell/Errand/Logistics screens match the prototype at 375/768/1280; typecheck, lint, tests, contract, migration, RLS, visual, dependency and secret gates are blocking and proven to fail when seeded. |

---

## 4. Dependencies and prerequisites

### 4.1 Entry gate — met 2026-12-21 (5 of 5)

| Condition | State | Evidence |
|---|---|---|
| EP-03 exit through G5 | **Met** — signed 2026-12-21 | `EP-03-G5-CLOSURE.md`; `C24` met; tally 22 met / 2 partial (`C18`, `C19` accepted as disclosed with conditions) / 0 not applicable / 0 unmet; evidence index and review linked |
| Map / geo provider decided | **Met — decided 2026-12-21 (D-04-03)** | Mapbox behind `GeoProvider`; routing optimisation deferred EP-05; config/key contract in entry record §4A |
| Logistics verification lane operating within its SLA | **Met — recorded 2026-12-21 (D-04-04)** | Same SLA as trade lane — median ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours); founder attestation; staging timing evidence `EP-02-070` §5e (logistics case `CASE-B4487BF20` ~17 min); one synthetic sample limitation |
| BD-D04 launch configuration naming commerce and errand | **Met — decided 2026-12-21 (D-04-01)** | Buy (`market.buy`), Sell (`market.sell`), Errand (`errands.request`), Provide logistics (`logistics.provide`) in EP-04 scope and launch configuration; Hire/Offer remain live from EP-03; NGN only |
| Split arithmetic specified and signed off as a financial rule | **Met — decided 2026-12-21 (D-04-05)** | Full D-04-05 rule recorded: NGN only; 0→500 bps seller commission; delivery/errand fee formula; rider 80%/platform 20%; sum invariant; integer minors/half-up; KYC-gated payees; no code defaults; missing config denies |

**Result:** 5 of 5 entry conditions met. `EP-04-001` is `COMPLETED`; `EP-04-ENTRY-RECORD.md` is
`SIGNED`; EP-04 entered build on 2026-12-21 and is now `Closed` through G5 (2026-12-26). Task-level G0 items are registered in entry record §4/§6.1;
open ones block only dependent packages. Entry record: `EP-04-ENTRY-RECORD.md`.

### 4.2 Internal dependencies

- EP-03 G5 closure (hard prerequisite): two-party services patterns, deterministic ranking input
  pattern, contract/milestone state machine, escrow funding/release, fee/earnings and
  reconciliation patterns, reviews, context-scoped messaging/notifications, services disputes,
  audit/RLS patterns, Client/Professional UI primitives — consumed, not rebuilt.
- EP-02 verification, KYC tiers, private evidence scanning/signing, control review/dual control,
  taxonomies, ledger/escrow accounts, wallet/limits, payout accounts, Paystack provider port,
  payer-matched deposits and reconciliation — consumed.
- EP-01 identity, capability engine, audit, RLS, transaction foundation, worker/outbox, design
  tokens/primitives, OpenAPI/client, route manifest and visual baseline.
- CP-002/003/005/006/012 (admin authorisation, capability context, audit contract, admin schema,
  role administration) and CP-016/017/019/020 (case spine, evidence, review, approvals) — consumed
  for commerce/errand disputes.

### 4.3 External dependencies

| Dependency | Status |
|---|---|
| Mapbox provider adapter and API key | **Decided 2026-12-21 (D-04-03)** — key in secret store; staging test/limited configuration; no key in client bundles/logs/repo; adapter/contract in `EP-04-013` |
| Paystack test mode | Sole active provider; staging verified in test mode; VFD retired; no real money in EP-04 |
| Cloudflare R2 (`private-documents`, `public-media`) | Existing storage seams; private POD/dispute evidence signed/audited |
| Transactional email/SMS | Existing email adapter/outbox; SMS remains unconfigured (`[OPEN]` vendor approval) |
| Cloudflare / Fly.io staging | Existing topology; observed ready `eb27830…` at entry |
| Counsel on consumer protection, refund/dispute terms, KYC/AML applicability, retention, Mapbox cross-border/lawful basis | **Open** — no legal determination; retain-and-hold |

### 4.4 Inherited carry-overs — do not assume fixed

- **C18** RLS runtime role (`rolbypassrls = true`) — explicit participant filters mandatory;
  platform-wide role review open before production/G4.
- **C19** visual baseline/token approval route — no baseline change without approved diff.
- **M-07** expired dependency acceptance (`picomatch` 4.0.7 GHSA) — renewal/patch condition.
- **M-01–M-11 / L-01–L-13** EP-03 residuals — record/work around, do not claim fixed.
- **M-02** per-process rate limiter, **M-03** public webhook rate limit, **EP-02-044** async/raw
  storage deviation, **H-01** real-pool payout test depth, **L-02**, provisional KYC caps,
  unselected verification vendor.
- **D-072-01** reviewer non-independence; founder G5 remains closure authority.
- Legal/counsel items (`G0-08`/`G0-09` interim: retain-and-hold, no reporting path; consumer terms;
  SMS vendor; Mapbox cross-border/lawful basis) remain `[OPEN]`.

---

## 5. Task execution sequence

| Order | Task | Title | Dependencies | Status |
|---:|---|---|---|---|
| 1 | `EP-04-001` | Entry gate closure and decision register | EP-03 G5; founder decisions D-04-01–08; plan §5.4 | **COMPLETED** — entry gate 5/5 met; entry record signed; D-04-01–08 transcribed; G0 register recorded; 32 task docs created |
| 2 | `EP-04-002` | Shared commerce, errand, logistics and split contracts | EP-04-001; EP-03 shared contracts | **COMPLETED** — shared geo/market/errands/logistics/split contracts, capability alignment (logistics identity/lane/KYC/payout), six error codes with denial copy, OpenAPI component schemas and regenerated client; 165 paths unchanged; full tests pass |
| 3 | `EP-04-003` | Deterministic dispatch, pricing and split specification | EP-04-001/002; D-04-03/05/06 | **COMPLETED** — `ep04-v1` specification, synthetic fixtures, pure dispatch/pricing/split/release/payee engines, property/replay tests, contract update; full tests pass |
| 4 | `EP-04-010` | Commerce schema, RLS and constraints | EP-04-002 | **COMPLETED** — `market` migration with 12 tables, constraints, indexes, forced RLS (33 one-per-operation policies), column-scoped and narrow readonly grants, append/retain triggers; schema baseline regenerated (111 tables); PostgreSQL 17.12 probes and gates pass; no service/endpoint/UI added |
| 5 | `EP-04-011` | Store, seller-lane and product catalogue | EP-04-010/002; EP-02 taxonomy | **COMPLETED** — store/product/media/catalogue services, taxonomy read interface, upload registry/guard migration, seller-lane gates, allowlisted public projections, deterministic cursor discovery, 19 new OpenAPI operations (183 paths), PostgreSQL 17.12 probes + integration tests; no UI added |
| 6 | `EP-04-012` | Cart, checkout and order workflow | EP-04-010/011/002/003 | **COMPLETED** — cart CRUD with server-derived totals/current price; checkout summary via `ep04-v1` engine with read-only fee/commission configuration and fail-closed distance seam; idempotent order placement with immutable item snapshots, events, cart conversion and audit; buyer-only list/detail/events/cancel path; 10 new OpenAPI operations (191 paths); PostgreSQL 17.12 probes + 24 unit/controller + 3 integration tests; no ledger movement/UI |
| 7 | `EP-04-013` | Platform geo capability and Mapbox adapter | EP-04-002; D-04-03; EP-01 platform | **COMPLETED** - platform `GeoProvider` port, pure distance/radius ordering helpers and `GeoService`; Mapbox geocoding/static-map client+adapter with bounded timeout/retries, fail-closed fixed errors and redacted logs; deterministic fake for CI; exact §4A config keys and secret-management/rotation update; boundary lint protects direct module imports; processor/data-inventory record with legal/cross-border `[OPEN]`; 27 new geo tests; full tests 168 files / 1526 passed / 171 skipped; 191 OpenAPI paths unchanged; no endpoint/migration/UI added |
| 8 | `EP-04-014` | Errands schema and requester workflow | EP-04-010/002/013 | **COMPLETED** — `errands` migration (`errand_requests`, owner-only `errand_request_details`, append-only `errand_events`) with 3 forced-RLS tables, 8 policies, column-scoped grants, status/quote/self-dealing/cancel-boundary and append/retain triggers; schema baseline 117 tables; requester draft/edit/review/submit/cancel-before-assignment/confirm/track/events APIs with `errands.request.*` capability gates, G0-09 deactivation continuation, owner-only not-found, server geodesic distance + effective-dated fee quote via `ep04-v1`, safe pool projection, audit/outbox, strict validation/ETag/rate limits; 9 new OpenAPI operations (198 paths); 28 new tests incl. 5 PostgreSQL 17.12 integration; full tests 171 files passed / 25 skipped (1551 passed / 176 skipped); no dispatch/assignment, ledger/refund posting or UI added |
| 9 | `EP-04-015` | Logistics provider profile and shared request pool | EP-04-010/012/014/002 | **COMPLETED** — additive `market.orders` delivery-pool snapshot columns/all-or-none/immutability guard/index/column grant and narrow `market.delivery_request_pool_page` security-definer read model; `logistics` migration (`provider_profiles`, append-only `provider_availability_events`) with 2 forced-RLS tables, 5 one-per-operation policies, 2 indexes, 5 triggers, validation/append-only/retain functions and column-scoped grants; schema baseline 119 tables / 1195 columns / 837 constraints / 381 indexes / 119 RLS / 236 policies / 1090 table-grants / 225 functions; owner-only provider profile/availability service/API with active `logistics.provide`, ETag/If-Match, availability history and audit; shared request-pool service/API merging market delivery and errands read models in one transaction with own/assigned exclusions, allowlisted fields, deterministic FIFO cursor and activity+identity/logistics+KYC gate; acceptance eligibility helper adds verified payout destination; 5 new OpenAPI operations (201 paths); 24 new logistics tests incl. 4 PostgreSQL 17.12 integration; full tests 175 files passed / 26 skipped (1573 passed / 180 skipped); no dispatch/assignment, delivery/tracking, ledger movement or UI added |
| 10 | `EP-04-020` | Geo-radius broadcast dispatch and assignment | EP-04-012/013/014/015/003 | **COMPLETED** — five additive migrations: `profile.public_logistics_eligibility` + `finance.public_verified_payout_account_ids` lookups, market/errands dispatch-context/assignment-linkage definer functions, `logistics.assignments` with forced RLS/constraints/partial-unique offered and active indexes/definer helpers; schema baseline 120 tables / 1210 columns / 852 constraints / 388 indexes / 120 RLS / 246 policies / 1098 table-grants / 238 functions; deterministic `ep04-v1` broadcast via platform `GeoService` with eligibility exclusions, geo outage fail-closed, owner-only dispatch eligibility, idempotent offers, scheduled timeout/audit/outbox; provider assignment list/get/accept API with pool visibility gate, advisory-lock + pure-UUID single winner, accept-time revalidation/expiry, idempotent replay, competing-offer cancellation, self/non-participant denials and audit/outbox; timeout/reassignment-hint worker handler; 4 new OpenAPI operations (205 paths); 30 new tests incl. 8 PostgreSQL 17 integration (concurrent accept, expiry replay, geo outage, denials); full tests 179 files passed / 27 skipped (1595 passed / 188 skipped); no delivery/tracking/POD, ledger/earnings/refund, notification delivery or UI added |
| 11 | `EP-04-021` | Delivery legs, proof of delivery and multi-stop | EP-04-020; EP-02 storage/evidence | **COMPLETED** — one additive `logistics` delivery migration (5 tables `deliveries`, `delivery_stops`, `delivery_legs`, append-only `delivery_events`, private `delivery_evidence`; forced RLS, constraints/ordering/evidence/append-only/retain triggers, definer scan queue functions, column-scoped grants); delivery created transactionally on assignment acceptance; rider-only staged progression and ordered stop completion with G0-09 open-obligation continuation; participant-only delivery/events/proof reads with non-participant 404; completion requiring CLEAN private proof, audit/outbox and timestamp feeding release eligibility without ledger posting; private-documents upload/scan/CLEAN-only signed audited read; 9 new OpenAPI operations (213 paths); 18 new tests incl. 17 delivery tests with 3 PostgreSQL 17 integration; no stream/ledger/earnings/refund/UI |
| 12 | `EP-04-022` | Real-time tracking stream | EP-04-021; EP-03 messaging/SSE seam | **COMPLETED** — participant-only SSE stream `GET /v1/logistics/tracking/stream/{contextType}/{contextId}` over existing app session/audience; buyer/requester and assigned rider/provider derivation from order/errand/delivery records with non-participant not-found; database-authoritative replay/tail from append-only delivery events with validated cursor/Last-Event-ID resume (no duplicates/gaps, invalid/foreign cursor 400); strict allowlisted TrackingEvent frames and generic error frame without labels/addresses/contacts/coordinates/PII; heartbeat/connected comments, poll/timeout/max-duration/max-event/frame-size limits, bounded wake-only in-memory fan-out, per-account/IP open-rate limits and account/IP/global connection caps with disconnect cleanup; audit `logistics.tracking_stream_opened`; OpenAPI SSE operation (optional Last-Event-ID header) and generated streaming client (214 paths); 14 new tests (service 5, API 5, PostgreSQL 17 integration 1, client 2, OpenAPI contract 1); no migration/schema-baseline change, no realtime vendor/SDK, no precise location/retention defaulting |
| 13 | `EP-04-023` | Errand matching, tracking and completion | EP-04-014/020/021 | **COMPLETED** — one additive `errands` lifecycle migration (4 pinned-search-path API-only definer functions for delivery progress/completion and participant lifecycle/events; 2 definer select policies + aligned insert policy); assignment acceptance errand audit/outbox; delivery `PICK_UP` advances assignment `ACCEPTED→IN_PROGRESS` and errand `ASSIGNED→IN_PROGRESS`; delivery completion advances assignment `IN_PROGRESS→COMPLETED` and errand `IN_PROGRESS→DELIVERED` with server `delivered_at` + 48-hour auto-release eligibility; idempotent transitions and in-transaction audit/outbox without ledger posting; participant-only `GET /v1/errands/{id}/lifecycle` minimal projection with append-only history and D-04-06 release eligibility (confirmation immediate, 48h window/due, dispute/cancel blocked), non-participant 404 and no exact address/contact/description/account ids; shared pool/dispatch single matching path (concurrent accept single winner, self-accept denial, cancel-before-assignment `FULL_REFUND` route vs post-assignment dispute-only refusal); deferred worker acks for errand outbox; 1 new OpenAPI operation (215 paths); 12 new tests incl. real PostgreSQL 17 integration; schema baseline 125 tables / 1265 columns / 902 constraints / 407 indexes / 125 RLS / 267 policies / 1138 table-grants / 255 functions; full tests 188 files passed / 30 skipped (1633 passed / 194 skipped); DB probes and gates green |
| 14 | `EP-04-024` | Commerce fulfilment and seller order operations | EP-04-011/012/020 | **COMPLETED** — one additive `market` migration (append-only `inventory_movements` stock ledger with forced RLS/check constraints/trigger/grants; 4 definer policies; `orders.invoice_reference` immutability trigger; participant-only idempotent `market.release_order_inventory(uuid)` definer function; `market.assign_order_rider` moves active fulfilment `READY_FOR_DISPATCH→DISPATCHED`); shared market outbox events/fulfilment/seller-detail/action contracts; seller-owned store order API (list/detail/events, accept with conditional atomic stock reservation, mark-ready with reserved-stock commit + dispatch-ready outbox signal, pre-dispatch cancel with `FULL_REFUND` route + stock release, invoice get/issue with deterministic `INV-<order UUID hex>` reference, idempotent replay, ETag/If-Match, rate limits, strict bodies); seller-lane capability gates with G0-09 open-obligation continuation after Sell deactivation and denial on expired lane/suspended store, non-owner 404; buyer cancel also releases stock and emits outbox; rider acceptance records `market.order_dispatched` audit/outbox and advances fulfilment; invoices server-generated/append-only/immutable with no money movement; deferred worker market outbox acks; 8 new OpenAPI operations across 7 paths (222 paths); 16 new tests incl. real PostgreSQL 17 concurrent last-unit acceptance + full cycle; schema baseline 126 tables / 1275 columns / 910 constraints / 411 indexes / 126 RLS / 273 policies / 1146 table-grants / 258 functions; full tests 192 files passed / 31 skipped (1646 passed / 197 skipped); DB probes and gates green |
| 15 | `EP-04-030` | Multi-party escrow funding and split settlement | EP-04-012/020/021/023/003; EP-02 ledger/escrow; D-04-05/06 | **COMPLETED** — `finance.split_settlements` + ledger-derived statement/control reconciliation + boolean seller/open-dispute lookups + order delivery linkage; pure `ep04-v1` split/rounding/posting + `SplitSettlementService`; order/errand fund/confirm/settlement/auto-release seam with configurable half-up split, sum invariant, payee eligibility/account-status/identity+lane/KYC/payout gates, open-dispute block, locks/idempotency, persisted allocations/linkage, atomic denial audit/outbox and deferred worker acks; 6 new OpenAPI operations (228 paths); 20 new tests incl. 8 PostgreSQL 17 integration; schema baseline 127 tables / 1298 columns / 939 constraints / 418 indexes / 127 RLS / 282 policies / 1154 table-grants / 264 functions |
| 16 | `EP-04-031` | Fee configuration and split arithmetic engine | EP-04-030; D-04-05; EP-04-003 | **COMPLETED** — additive `market` write-path migration (reason metadata/constraints, overlap triggers, 4 definer policies, 2 privileged append functions); `FeeConfigService` fail-closed reads + privileged reason-bearing audited writes; single pure `split-arithmetic` facade consumed by `EP-04-030`/errand quote; 3 control OpenAPI operations (231 paths); labelled synthetic staging fixture; 22 new tests incl. 3 PostgreSQL 17 integration; schema baseline 127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 286 policies / 1154 table-grants / 268 functions |
| 17 | `EP-04-032` | Seller and rider earnings and KYC-gated withdrawal | EP-04-031/030; EP-02 wallet/limits/payout | **COMPLETED** — ledger-derived seller/rider earnings (released split allocation + own wallet release posting, conservation/equality fail-closed, period/cursor/caller isolation); withdrawal eligibility projection (lane/identity/KYC tier_1+/verified payout/hold/balance/limit); withdrawal wrappers through existing EP-02 payout request/execution with in-transaction payee hook; 8 new OpenAPI operations (239 paths); 3 new test files / 19 tests incl. 3 PostgreSQL 17 integration; no schema objects added (baseline unchanged) |
| 18 | `EP-04-033` | Cancellation, refund and 48-hour auto-release | EP-04-030/031/021/023; D-04-06 | **COMPLETED** - pre-dispatch order/errand full refunds to buyer wallet with zero seller/rider/platform payout, stock/state release and idempotent replay; post-dispatch/post-assignment refusal under D-04-10; dual-control held full/partial refunds and exact released full reversal via admin approval spine, atomic mirrored ledger legs, payee eligibility recheck, forced-RLS `split_refunds` and audit/outbox; lease/retry/backoff starvation-resistant 48-hour auto-release worker with open-dispute block and worker least-privilege grants; 241 OpenAPI paths; 4 new test files / 24 tests incl. 9 PostgreSQL 17 integration; schema baseline 128/1328/967/426/128/297/1165/282; DB probes 119 migrations; full tests 207 files passed / 36 skipped (1774 passed / 223 skipped) |
| 19 | `EP-04-034` | Commerce and errand dispute flow | EP-04-030/031/033; EP-02 admin spine | **COMPLETED** - party-only order/errand dispute open/read/list and non-party not-found; held-escrow gating, delivery linkage, constrained procedural statuses and admin case/evidence/approval spine reuse; private forced-RLS `admin.dispute_evidence` with retain-and-hold, worker-only scan source and CLEAN-only signed audited reads; dual-control full release/full refund/conserved partial split with self-decision refusal, atomic idempotent finance/order/errand execution, payee eligibility, rollback and concurrency tests; 251 OpenAPI paths; 120 migrations; schema baseline 129/1342/980/433/129/319/1172/299; 3 new test files / 18 tests incl. 8 PostgreSQL 17 integration plus worker source test; DB probes; full tests 209 files passed / 37 skipped (1785 passed / 231 skipped) | 2026-12-24 | `execution-records/EP-04-034.md` |
| 20 | `EP-04-040` | Buyer, seller and rider ratings | EP-04-024/023/030; G0-01 | **COMPLETED** — D-04-09 double-blind order/errand ratings (completed-only, 1–5 integer, 14-day window, buyer↔seller/buyer↔rider/requester↔rider pairs, per-pair reveal, immutable response, reason/audit moderation, revealed non-moderated aggregates) over extended `market.order_ratings` plus new response/errand tables/functions/forced RLS; 8 paths / 10 OpenAPI operations (259 paths); schema baseline 132/1379/1012/446/132/329/1212/311 (121 migrations); 4 new test files / 18 tests incl. 6 PostgreSQL 17 integration; full tests 212 files passed / 38 skipped (1797 passed / 237 skipped); all gates green; no ranking/dispatch effect or AI |
| 21 | `EP-04-041` | Merchant analytics and rider performance | EP-04-024/032/040 | **COMPLETED** — caller-scoped merchant analytics (own store only; per-status order counts; ledger-reconciled released gross/fees/net; deterministic cursor-paginated released best sellers) and rider performance (completed deliveries; documented 24-hour timestamp on-time rule; exact combined D-04-09 revealed rating count/average; ledger-reconciled released earnings; cursor-paginated delivery breakdown); strict period/cursor/limit validation; public module interfaces only; no PII/other-account data or AI/forecast/ranking; 2 OpenAPI operations (261 paths); 5 new test files / 15 tests incl. 3 PostgreSQL 17 integration; no migration/schema-baseline change; full tests 216 files passed / 39 skipped (1813 passed / 240 skipped); all gates green |
| 22 | `EP-04-042` | Order, errand and delivery messaging | EP-04-012/014/020/021; EP-03 messaging | **COMPLETED** — order/errand/delivery contexts via owning-module public adapters, server-derived 2–3 party participants, privileged refresh on assignment change (H-02), reused private attachment scan/signed reads/audit and idempotent sends with per-recipient body-free outbox; additive migration, 3 new test files / 11 tests incl. 3 PostgreSQL 17 integration; schema baseline 127/1300/941/418/127/290/1154/275 |
| 23 | `EP-04-043` | Commerce, errand and delivery notifications | EP-04-012/014/020/021/030/033; EP-03 notifications | **COMPLETED** — 37 EP-04 notification event types + 111 v1 templates, pinned-version idempotent dispatcher, `market.order_placed`/`order_paid` outbox emission, migration/probes, schema baseline 132/1379/1012/446/132/329/1212/314 (122 migrations), OpenAPI 261 paths, full tests 217 files / 1819 passed / 245 skipped, targeted PostgreSQL regression 12 files / 65 tests; independent review **PASS** (NB-01..NB-05 non-blocking); founder approval `FOUNDER-EP-04-043-2026-12-25` |
| 24 | `EP-04-050` | Local Market (Buy) surfaces | EP-04-011/012/013/020/022/030; design system | **COMPLETED** — 11 Local Market screens, `MarketShell`/`MarketScreen`, blue Buy accent + additive prototype-derived `--hivorr-gradient-buy`; `MARKET_ROUTE_IDS`/`MARKET_ROUTES` under `/explore/market` with shared `ROUTE_IDS`/EP-01/EP-03 unchanged; generated-client reads/mutations via `expectResult`; server-rendered NGN prices/cart totals/checkout summary/order events/settlement/balances/statement verbatim with no client arithmetic/ranking; `Idempotency-Key` on `placeOrder`/`fundOrder`; explicit loading/empty/denial/error states; focus-trapped/Escape/focus-return dialogs/drawer; Saved Products explicit unavailable state; 31 new tests + route tests; Playwright verification at 375/768/1280; full tests 203 files passed / 35 skipped (1735 passed / 214 skipped) |
| 25 | `EP-04-051` | Seller (Sell) surfaces | EP-04-011/024/032/041; design system | **COMPLETED** — nine Seller screens under `/earn/sell` with `SellerShell`/`SellerScreen`, purple Seller accent + additive prototype-derived `--hivorr-gradient-seller`; `SELLER_ROUTE_IDS`/`SELLER_ROUTES` with shared `ROUTE_IDS`/existing routes unchanged; generated-client store/product/taxonomy/media/inventory/order/invoice/analytics/earnings/withdrawal flows via `expectResult`; server values rendered verbatim with no client financial/stock/eligibility calculation; drafts pre-approval and explicit server/disabled capability gates; order/invoice `If-Match` and withdrawal `Idempotency-Key`; G0-08/G0-09 handling; focus-trapped dialogs/drawer; 44 Seller tests + route tests; committed Playwright `scripts/e2e-seller.mjs` verification at 375/768/1280 (149 checks); initial and second `code-reviewer` reviews PASS WITH CONDITIONS, all confirmed findings remediated, third verification review PASS WITH CONDITIONS (no unresolved findings); founder approval `FOUNDER-EP-04-051-2026-12-25` | 2026-12-25 | `execution-records/EP-04-051.md` |
| 26 | `EP-04-052` | Errand requester surfaces | EP-04-014/023/022/030; design system | **COMPLETED** — 8 Errand screens/routes with `ErrandShell`/`ErrandScreen`, orange accent + additive prototype-derived `--hivorr-gradient-errand`; `ERRAND_ROUTE_IDS`/`ERRAND_ROUTES` under `/explore/errands` with existing routes unchanged; generated-client create/update/review/submit/cancel/confirm/fund flows via `expectResult`, `Idempotency-Key` on `fundErrand`, server quotes/distance/weight/fees/status/lifecycle/settlement/wallet verbatim; participant-only SSE tracking with cursor/Last-Event-ID resume, minimal events and reconnect/error states; focus-trapped dialogs/drawer; 22 new tests + route tests; Playwright verification at 375/768/1280; full tests 204 files passed / 35 skipped (1759 passed / 214 skipped) |
| 27 | `EP-04-053` | Logistics provider surfaces | EP-04-015/020/021/032/041; design system | **COMPLETED** — eight `/earn/logistics` provider surfaces with `LogisticsShell`/`LogisticsScreen`, green success tokens + additive prototype-derived `--hivorr-gradient-logistics`; server-verbatim values; explicit provider gate denials without dispatch data/accept controls; accept only addressed offers; idempotency on accept/progress/complete; additive D-04-11 confirmation-code/photo migration/API/client (forced-RLS `delivery_confirmation_codes` with column-scoped API grants + participant/rider RLS policies, no confirmation definer helper in logistics/new-replaced functions in private, keyed code/attempt lock/recipient-only `no-store` view/key-id fail-closed, 1–5 active/clean JPEG/PNG proof with 15-attempt lifetime upload cap, proof-view metadata max 15 retained rows, CLEAN-only signed reads, legacy PDFs excluded from signed read); dedicated `LOGISTICS_POD_CONFIRMATION_KEY` strict validation/API-only injection/key-id injection/rotation runbook; assignment cursor pagination/status-filtered active queries/G0-09 continuation; central session-change query-cache clear + account-scoped logistics keys; HTTPS storage URL validation; history continuation payout + explicit pagination message; OpenAPI/client 262 paths; schema baseline 133/1388/1020/448/133/335/1219/315; full tests 220 files/1913 passed/247 skipped; `test:db` 123 migrations PASS; 8 integration files/29 tests PASS; 138-check Playwright at 375/768/1280 (local mocked API fixtures); typecheck/lint/boundaries/format/config/secrets/migrations/gates/build PASS; all four specialists selected, planning consultations recorded, initial and second reviews complete, focused final addenda invoked (architecture AR3-01 HIGH fixed); all four final focused verification addenda complete (code-reviewer/architecture-reviewer/security-auditor PASS WITH CONDITIONS; test-reviewer PASS; AR3-01 resolved; no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM); founder decisions/acceptances recorded 2026-12-25; founder approval `FOUNDER-EP-04-053-2026-12-25` (2026-12-25); task marked COMPLETED |
| 28 | `EP-04-054` | Order, errand, delivery, rating and dispute UI with visual regression | EP-04-050–053/034/040/041; design system | **COMPLETED** — founder approval 2026-12-26 `FOUNDER-EP-04-054-2026-12-26` (completion approved; `AR-01`/`AR-03` MEDIUM and recorded `SEC-02`/`SEC-03`/`CR-07` LOW accepted; baseline approval route confirmed via visible PR diff review); shared commerce UI module `src/components/commerce` (UI composition, generated-client query/mutation orchestration and non-authoritative UI eligibility gate; server authority retained; recorded narrow boundary exception, deep-import ban): server-driven D-04-09 ratings/reviews, party-only disputes/private evidence signed reads (`canOpenCommerceDispute` server gating, default closed; expiry validation; placeholder with opener severed/closed on refusal; blocked-popup refusal), D-04-12 status-event tracking (single shared SSE owner; bounded sanitizer, `shouldOpenTrackingStream`, explicit inactive-stream state), D-04-11 explicit-reveal recipient-only confirmation code (+ explicit status-aware unavailable failure state; keyed/reset on deliveryId), shared workspaces in buyer/seller/errand details + new rider delivery-detail route (summary de-duplicated; context-keyed sections/reset tab); seller server rating aggregate; additive busy/Shift+Tab dialog focus containment; deterministic EP-04 fixtures/capture catalogue + baseline 79 screens x 3 widths = 237 PNGs (prior 96 hash-pinned/byte-identical; repeat captures 237/237 aggregate `be8b0a50…f4d` via `visual:identity` CI gate; clean/mutated seeded 1 px real-baseline proof in `test:gates` 33/33); full suite 223/40 files (1950/247 tests), `test:slice` 57 total checks x 3 widths = 171 (33 EP-04-specific + 24 pre-existing per width), slice visual diff 0, parity/design/typecheck/lint/boundaries/format/config/secrets/migrations/docs (158 IDs)/build PASS; advisory consultations completed (`architecture-reviewer`, `security-auditor`, `test-reviewer`); initial reviews complete (`code-reviewer` FAIL CR-01 HIGH/CR-02–04 MEDIUM/CR-05–07 LOW; `architecture-reviewer`/`security-auditor`/`test-reviewer` PASS WITH CONDITIONS); consolidated remediation, attempt 1 and fresh second-review round on `b725…64649` complete (all four PASS WITH CONDITIONS; new CR2-01/NEW-01/SEC2-01/TR3-01 LOW and NEW-02–04/TR3-02 INFO only); all corrections applied on digest `d1b8888f…5cbf5`; focused re-verification complete (`code-reviewer`/`security-auditor` PASS; `architecture-reviewer`/`test-reviewer` PASS WITH CONDITIONS limited to AR-01/AR-03 founder acceptance, recorded LOW residuals and corrected doc digest); final record-sync confirmation complete; founder approval recorded 2026-12-26 (`FOUNDER-EP-04-054-2026-12-26`); task `COMPLETED` |
| 29 | `EP-04-060` | EP-04 E2E suite and staging verification | EP-04 implementation packages; staging deployment | **COMPLETED** — founder approval 2026-12-26 `FOUNDER-EP-04-060-2026-12-26` (completion approved; recorded residual conditions accepted/dispositioned); final staging release `1ef2cf92497ce12b170ced3daf060b93943cf8e6` verified: 233 PASS / 0 FAIL E2E + seed 8 PASS / 0 FAIL + visual 237/237 byte-identical; initial four reviews FAIL, remediation PR #341/#343, all four second reviews PASS WITH CONDITIONS with no unresolved BLOCKING/CRITICAL/HIGH; evidence `evidence/EP-04-060-staging-run.md` with full 241 PASS lines |
| 30 | `EP-04-061` | Phase evidence pack and traceability index | Every EP-04 item | **COMPLETED** — founder approval 2026-12-26 `FOUNDER-EP-04-061-2026-12-26` (task completion approved; all four second independent reviews **PASS**; not closure) |
| 31 | `EP-04-062` | Phase security and quality review | EP-04-061; OWASP/standards checklists | **COMPLETED** — founder approval 2026-12-26 `FOUNDER-EP-04-062-2026-12-26` (task completion approved; recorded residual conditions accepted/dispositioned; `C23` Met; not phase closure) |
| 32 | `EP-04-063` | G5 phase closure record | EP-04-061/062 | **COMPLETED** — founder G5 signed `EP-04-G5-CLOSURE.md` 2026-12-26 via explicit written instruction `1` (Close EP-04 through G5, explicitly accepting/dispositioning `C18`/`C19` as partial and the recorded residual/condition register); `C24` **Met**; final tally 22 Met / 2 Partial (`C18`, `C19` accepted as disclosed with conditions) / 0 N/A / 0 Unmet; phase **`Closed` through G5 on staging evidence**; EP-05 not opened |
| 33 | `EP-04-064` | Financial Systems Reviewer specialist agent | EP-04-001; protocol v1.1; existing specialist agents | **COMPLETED** — created independent read-only `.opencode/agents/financial-systems-reviewer.md` with existing specialist conventions; OpenCode registration/effective permissions verified; controlled static read-only smoke test produced structured financial-systems review with full request/tool-log/report preserved; existing four agents unchanged; initial specialist reviews complete (`code-reviewer` PASS WITH CONDITIONS, `architecture-reviewer` PASS WITH CONDITIONS, `security-auditor` PASS, `test-reviewer` FAIL with TR-01 BLOCKING/TR-02 HIGH remediated); second reviews conditional on record synchronization corrected; focused re-verification **PASS** for all four; `pnpm docs:check` PASS (152 IDs; work-package gate only), typecheck/lint PASS; founder approval **APPROVED** 2026-12-25 `FOUNDER-EP-04-064-2026-12-25` as additional reviewer under Protocol v1.1 §17 (formal protocol/AGENTS/standards/template incorporation NOT APPROVED YET; limitation documented for future Agent Governance Layer) |
| 34 | `EP-04-065` | Database Reviewer specialist agent | EP-04-001; protocol v1.1; existing specialist agents | **COMPLETED** — created independent read-only `.opencode/agents/database-reviewer.md` with existing specialist conventions and explicit browser/browser-skill deny controls; OpenCode registration/effective permissions verified; controlled static read-only smoke test produced structured database engineering review with full request/raw tool-log/report preserved (`FAIL` scoped to pre-existing database rules/migration target; no target files/database/config modified); five pre-existing agent files unchanged (six total including new `database-reviewer.md`); initial specialist reviews complete (`code-reviewer` PASS WITH CONDITIONS, `architecture-reviewer` PASS WITH CONDITIONS, `security-auditor` PASS, `test-reviewer` PASS WITH CONDITIONS, additional `financial-systems-reviewer` PASS WITH CONDITIONS), corrections applied; all five second reviews returned PASS WITH CONDITIONS/security PASS on record-sync wording, corrections applied and focused re-verification **PASS** for all five; `pnpm docs:check` PASS (153 IDs; work-package gate only), `pnpm typecheck` PASS, `pnpm lint` FAILED with 11 new violations in unrelated concurrent EP-04-053 files at 15:55:45 (no EP-04-065 app/test changes; external baseline preserved/routed); founder approval **APPROVED** 2026-12-25 `FOUNDER-EP-04-065-2026-12-25` as additional specialist under Protocol v1.1 §17 (formal Protocol/AGENTS/standards/template incorporation NOT APPROVED YET; four-specialist mandatory structure unchanged; F-DB-01 HIGH dedicated security investigation, F-DB-02–07 preserved for technical investigation, external lint 11 EP-04-053 violations preserved without attribution or unrelated edits, none marked fixed/resolved without evidence) |
| 35 | `EP-04-066` | DevOps Platform Engineer specialist agent | EP-04-001; protocol v1.1; existing specialist agents | **COMPLETED** — founder approval `FOUNDER-EP-04-066-2026-12-25` 2026-12-25 (decisions 1–4 approved; decision 5 NOT APPROVED — no changes to Protocol/AGENTS/standards/templates modifying mandatory four-specialist review structure; four existing mandatory reviewers unchanged); created independent read-only `.opencode/agents/devops-platform-engineer.md` with existing specialist conventions and explicit browser/browser-skill deny controls; OpenCode registration/effective permissions verified (`subagent`, `steps: 30`, `edit: deny`, `shell: ask`, `browser: deny`, `skill browser: deny`); initial static smoke test (`ses_d5221c77effeGZOrP959dnhfgF`, 53 read-only calls) produced structured DevOps/platform review with full request/raw tool-call/full report preserved (`FAIL` scoped to pre-existing infrastructure findings F-01–F-10; no files/infrastructure/secrets modified); initial specialist reviews: `code-reviewer` **PASS** (RV-01 LOW), `architecture-reviewer` **PASS WITH CONDITIONS** (AR-066-01 MEDIUM, AR-066-02 LOW, AR-066-03/04 INFO), `security-auditor` **PASS WITH CONDITIONS** (SEC-DEV-01 MEDIUM, SEC-DEV-02 LOW, SEC-DEV-03 INFO), `test-reviewer` **PASS WITH CONDITIONS** (TR-066-01/02 LOW, TR-066-03/04 INFO), `database-reviewer` **PASS WITH CONDITIONS** (F-DB-01/02/03 LOW, F-DB-04 INFO), `financial-systems-reviewer` **PASS** (FSR-01 LOW, FSR-02 INFO); first test-reviewer attempt malformed/discarded, valid re-invocation `ses_d52018ec3ffeVGZIt6h7tS9huk`; corrections applied (agent risk-level/database-hosting-retention/financial-boundary wording; overview count; file manifest; F-01 separate-security-investigation routing; approval pairing; post-remediation report UTF-8 re-export and citation-drift annotation); post-remediation smoke test (`ses_d520bf27cffeH2hoVKWblky2Ms`, 73 read-only calls, explicit risk level) preserved; all six second reviews complete (`database-reviewer`/`financial-systems-reviewer` PASS; `code-reviewer`/`architecture-reviewer`/`security-auditor`/`test-reviewer` PASS WITH CONDITIONS on LOW/INFO record-sync items, corrected; §10.3/§15.7 added, §11 F-01 routing row added, status wording synchronized, post-sync confirmation recorded); final-tree checks recorded 2026-12-25T17:28:09+01:00 (docs:check PASS 154 IDs work-package gate only, typecheck PASS, lint PASS 20 baseline/0 new/0 stale); six pre-existing agents unchanged (seven total); F-01 HIGH dedicated security investigation, F-02–F-07 preserved for appropriate infrastructure and security investigations, F-08–F-10 preserved as documented technical observations, none fixed/resolved without evidence; availability as additional specialist under Protocol v1.1 §17 APPROVED (four mandatory reviewers unchanged; formal Protocol/AGENTS/standards/template incorporation NOT APPROVED); OpenCode permission anomaly approved for separate investigation with original reports/tool-call evidence preserved, cause determination, no permission weakening/permanent shell approvals/destructive testing, findings/safeguards reported separately; all six reviews, focused re-verification and final record-sync clean confirmation PASS; approval records synchronized; task COMPLETED 2026-12-25 |
| 36 | `EP-04-067` | AI Systems Reviewer specialist agent | EP-04-001; protocol v1.1; existing specialist agents | **COMPLETED** — founder approval `FOUNDER-EP-04-067-2026-12-25` 2026-12-25; approval records synchronized across task document, execution record, tracker and phase overview; created independent read-only `.opencode/agents/ai-systems-reviewer.md` with existing specialist conventions and explicit browser/browser-skill deny controls; OpenCode registration/effective permissions verified (`subagent`, `steps: 30`, `edit: deny`, `shell: ask`, `browser: deny`, `skill browser: deny`); initial controlled non-destructive static read-only smoke test (`ses_d51d8b939ffeb33HKQwoLo72HE`, 22 read-only calls) and post-remediation smoke test on revised agent hash `5BDDFDFA…B991` (`ses_d51c7b16effegSdLr4P81PrtTx`, 12 read-only calls) produced structured AI systems reports (`PASS` initial; `PASS WITH CONDITIONS` post-remediation scoped to target governance docs); all seven initial independent reviews complete (no BLOCKING/CRITICAL/HIGH/MEDIUM; LOW/INFO findings remediated/recorded); target-document observations F-01–F-07 preserved/routed separately; no files/systems/secrets modified; seven pre-existing agents unchanged (eight total including new); initial docs:check PASS (155 IDs; work-package gate only), typecheck PASS, lint PASS (20 baseline/0 new/0 stale); all seven second reviews complete with record-sync conditions corrected; final-tree checks completed 2026-12-25T18:36:55+01:00 and re-run 2026-12-25T18:45:44+01:00 after focused-review corrections (`EP-04-067-final-checks.txt`); focused re-verification round 1 conditions corrected and final focused confirmation round 2 complete — all seven specialists PASS, no remaining findings; availability as an additional specialist reviewer under Protocol v1.1 §17 approved (mandatory four-reviewer structure unchanged; Protocol v1.1/`AGENTS.md`/engineering standards/templates not modified; formal Agent Governance Layer incorporation considered separately after remaining specialist agents created and reviewed); target-document observations F-01–F-07 preserved/routed separately and not fixed/resolved/accepted by approval; no AI runtime implementation or AI-scope resolution |
| 37 | `EP-04-068` | Product UX Reviewer specialist agent | EP-04-001; protocol v1.1; existing specialist agents | **COMPLETED** — founder approval `FOUNDER-EP-04-068-2026-12-25` 2026-12-25; approval records synchronized across task document, execution record, tracker and phase overview; created independent read-only `.opencode/agents/product-ux-reviewer.md` with existing specialist conventions and explicit browser/browser-skill deny controls; OpenCode registration/effective permissions verified (`subagent`, `steps: 30`, `edit: deny`, `shell: ask`, `browser: deny`, `skill browser: deny`); controlled non-destructive static read-only smoke test (`ses_d5198fc25ffeE7lhz5plJf1ASb`, 23 messages, 79 read-only calls) on approved product/visual/experience context and route evidence produced structured Product UX report with overall risk `HIGH` and target verdict `FAIL` scoped to pre-existing target findings F-01 BLOCKING, F-02 HIGH, F-03 MEDIUM, F-04 LOW preserved/routed separately; no files/designs/systems/secrets modified by smoke; eight pre-existing agents unchanged (nine total including new); initial docs:check PASS (156 IDs; work-package gate only), typecheck PASS, lint PASS (20 baseline/0 new/0 stale); all six initial independent specialist reviews complete (PASS/PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH); record/evidence corrections and agent KYC/limits/safeguards hardening applied; revised agent hash `CEC86D40…1113`; post-remediation smoke `ses_d518a46faffeInvnQb4YuGMCkB` (19 messages, 58 read-only calls, all completed) produced structured report overall risk HIGH and target verdict FAIL scoped to F-01–F-12 preserved/routed; all six second independent reviews PASS (no remaining mandatory findings); final-tree checks completed 2026-12-25T19:41:54+01:00 (`EP-04-068-final-checks.txt`); focused re-verification complete — final focused confirmation round 2 all six specialists PASS, no remaining findings; founder approval `FOUNDER-EP-04-068-2026-12-25` recorded 2026-12-25; approval records synchronized and task marked `COMPLETED`; availability as an additional specialist reviewer under Protocol v1.1 §17 approved (mandatory four-reviewer structure unchanged; approval does not authorise modifications to Protocol v1.1, `AGENTS.md`, engineering standards or governance templates; formal Agent Governance Layer incorporation remains a separate future decision after remaining specialist agents are created and reviewed); target findings F-01–F-12 and stale matrix line 334 preserved as separately routed findings and not fixed/resolved/accepted by approval; F-01 BLOCKING activity-switcher issue and F-02/F-05 HIGH findings retain severity with separate investigation/remediation decisions; approval does not authorise application feature implementation, UI redesign, AI runtime implementation or resolution of any open AI-scope decision; all review reports, smoke-test evidence, hashes and final verification records preserved; concurrent EP-04-054 state preserved without alteration; no other task started automatically; permissions not weakened, no permanent shell approvals and protected application/governance scope not modified |
| 38 | `EP-04-069` | Business Domain Reviewer specialist agent | EP-04-001; protocol v1.1; existing specialist agents | **COMPLETED** — founder approval `FOUNDER-EP-04-069-2026-12-25` 2026-12-25 (decisions 1–5 approved: creation and registration of `.opencode/agents/business-domain-reviewer.md`; verified read-only permission configuration; completed smoke tests, eight-specialist independent reviews, remediation and final focused re-verification; completion of EP-04-069; availability of `business-domain-reviewer` as an additional specialist reviewer under Sequential Phase Execution Protocol v1.1 §17; governance boundaries 6–9: mandatory four-reviewer structure unchanged; no Protocol v1.1/`AGENTS.md`/engineering standards/OWASP standards/governance template modifications authorised; central Agent Governance Layer not yet authorised and considered separately after complete specialist organisation reviewed; no additional specialist agent authorised; outstanding findings 10–13: F-01–F-13 preserved/routed separately and not fixed/resolved/accepted by approval; no business policy/fee/threshold/SLA/launch-city/geographic-expansion/legal position approved/established; AI scope remains `[OPEN]`; unresolved decisions retain existing status; scope restrictions 14–17: no application feature implementation/UI redesign/AI runtime implementation/business-policy changes/unrelated-findings remediation; permissions not weakened/no permanent shell approvals; existing specialist agents/evidence and concurrent EP-04-054 state preserved; completion 18–21: approval reference recorded and synchronized across task document/execution record/tracker/overview; all reports/findings/smoke evidence/hashes/errata/final verification records preserved; no AGL or other task started automatically); approval records synchronized; task marked `COMPLETED` — implementation, registration, initial developer verification and initial smoke complete; all eight initial independent specialist reviews complete (no BLOCKING/CRITICAL/HIGH); remediation/record corrections and agent hardening applied on revised agent hash `B89F5F7A…8654`; post-remediation smoke complete; all eight second independent specialist reviews complete (all PASS, no remaining mandatory findings); final-tree checks complete (`EP-04-069-final-checks.txt`, 2026-12-25T22:18:53+01:00; docs:check/typecheck/lint PASS); focused re-verification round 1 complete (seven PASS; code-reviewer PASS WITH CONDITIONS on record-only C-01 corrected); final focused confirmation round 2 complete (all eight PASS, no findings); created independent read-only `.opencode/agents/business-domain-reviewer.md` covering all 22 founder-specified business-domain review areas with Hivorr-specific principles/context, implemented-vs-approved-vs-proposed-vs-unresolved discipline, nine peer-specialist boundaries/referral rules, policy-authority limits and explicit browser/browser-skill deny controls; OpenCode registration/effective permissions verified (`subagent`, `steps: 30`, `edit: deny`, `shell: ask`, `browser: deny`, `skill browser: deny`); controlled non-destructive static read-only smoke test (`ses_d51437de2ffexliO6tWAH4an6s`, 27 messages, 60 read-only calls: 39 read, 19 grep, 2 glob; all completed) on approved business/product/governance context and representative domain/state evidence produced structured Business Domain report initial smoke overall risk HIGH business scope/LOW smoke execution and scoped verdict PASS; initial smoke errata/clarifications recorded separately (`EP-04-069-smoke-evidence-errata.md`); revised-agent post-remediation smoke (`ses_d511e9932ffeq3lMJBSkcxyhGL`, 33 messages, 88 read-only calls; all completed; specialist step-limit limitation disclosed; scoped PASS; overall risk MEDIUM business/LOW execution) complete; pre-existing target observations F-01–F-13 preserved/routed separately; no files/designs/systems/secrets modified by smoke; nine pre-existing agents unchanged (ten total including new); initial docs:check PASS (157 IDs; work-package gate only), typecheck PASS, initial lint FAILED external at initial snapshot with 1 new violation in untracked concurrent `scripts/fixtures/ep04-visual-fixtures.mjs:56` (not EP-04-069; preserved/routed; external file later changed); final-tree checks complete (`EP-04-069-final-checks.txt`, 2026-12-25T22:18:53+01:00): docs:check PASS (157 IDs; work-package gate only), typecheck PASS, lint PASS (20 known baseline/0 new/0 stale), git diff --check clean, status/hashes/registration recorded; all eight initial independent specialist reviews complete (no BLOCKING/CRITICAL/HIGH; security-auditor PASS with LOW; seven PASS WITH CONDITIONS on non-blocking record/format/agent-wording items); all eight second independent specialist reviews complete (all PASS, no remaining mandatory findings); focused re-verification round 1 complete (seven PASS; code-reviewer PASS WITH CONDITIONS on record-only C-01 corrected); final focused confirmation round 2 complete (all eight PASS, no findings); founder approval `FOUNDER-EP-04-069-2026-12-25` recorded 2026-12-25; approval records synchronized; task `COMPLETED`; availability as an additional specialist reviewer under Protocol v1.1 §17 approved (mandatory four-reviewer structure unchanged; formal central Agent Governance Layer incorporation remains a separate future decision; F-01–F-13 preserved/routed and not fixed/resolved/accepted; no policy/fee/threshold/SLA/launch-city/geographic-expansion/legal position approved/established; AI scope remains `[OPEN]`; concurrent `EP-04-054` state preserved) |
| 39 | `EP-04-070` | Agent Governance Layer layout and draft baseline | EP-04-001; protocol v1.1; ten existing registered specialist subagents; founder approval of AGL layout proposal/design scope 2026-12-25; completion/layout adoption approval 2026-12-26 | **COMPLETED** — founder approval `FOUNDER-EP-04-070-2026-12-26` 2026-12-26 (completion approved on reviewed baseline; seven-component AGL layout adopted as governance/coordination documentation over ten existing read-only specialist subagents; `AGL-D01`–`AGL-D04`/`D06`/`D08` approved; `D05`/`D07` deferred; `D09` unchanged; reviewed AGL files/final-checks frozen at recorded hashes; no Protocol/AGENTS/standards/templates/existing agents/application changes; no AGL implementation/tooling/normative amendments authorised); Stage H allocation; five reviewed AGL documents under `documents/Engineering-Execution/Agent-Governance-Layer/`; all six initial independent reviews (all PASS WITH CONDITIONS, no BLOCKING/CRITICAL/HIGH), all six second independent reviews (security-auditor/business-domain-reviewer PASS; four PASS WITH CONDITIONS only on corrected record-only items), focused confirmation round 1 (all six PASS WITH CONDITIONS only on corrected record-only tracker/execution-record wording) and final focused confirmation round 2 (all six **PASS**, no remaining findings) complete; all conditions resolved; final-tree checks `EP-04-070-final-checks.txt` (2026-12-25T23:47:45+01:00; docs:check 158 IDs work-package gate only; typecheck PASS; lint 20 baseline/0 new/0 stale; plan diff-check clean); approval records synchronized; no other task started automatically |
| 40 | `EP-04-071` | Agent Governance Layer static validation tooling and CI | EP-04-070; protocol v1.1; ten existing specialist subagents; founder scope direction 2026-12-26 (AGL-D07 tooling+CI; update AGL docs; stage required inputs); founder completion approval 2026-12-26 | **COMPLETED** — founder approval `FOUNDER-EP-04-071-2026-12-26` recorded 2026-12-26 (complete `EP-04-071` on reviewed baseline; approve five AGL Founder-approved baseline status/version updates and `AGL-D07` static validation tooling/CI implementation; approval does not authorise `AGL-D05`/`AGL-D09`, runtime/new agent, commit/push or another task); Stage H allocation; hardened read-only static validator `scripts/check-agent-governance.mjs` (`pnpm agents:check`), package/verify/CI lint-job wiring, eight seeded fail-before/pass-after proofs, five AGL Founder-approved baseline docs updated with `AGL-D07` notes, and all six initial, second, focused confirmation round 1 and final focused confirmation round 2 independent reviews complete (second/focused round 1 conditions were record-only and corrected; final round 2 all six **PASS**, no findings/conditions); all record-only wording corrected; findings remediated/handled including founder-authorised `git add` staging of required baseline/governance/evidence inputs (no commit/push), strict frontmatter duplicate/unknown/permissions-block and symlink checks, redacted errors, Status-row marker check, overview count 39→40; refreshed final-tree checks PASS (`EP-04-071-final-checks.txt` 2026-12-26T06:00:42+01:00: agents:check PASS, test:gates 41/41, docs:check 5 plans/159 IDs, format/lint/typecheck/boundaries/secrets, plan diff-check clean); ten agent hashes unchanged; AGL-D05/D09 deferred/unchanged; no existing agents/Protocol/AGENTS/standards/templates/application changes; founder decision report prepared and presented; approval records synchronized; reviewed implementation/AGL/evidence content unchanged; no commit/push; concurrent EP-04-054 and external package/script/CI changes preserved |

**Critical path:** `001 → 002 → 003 → 010 → 011 → 012 → 013 → 014 → 015 → 020 → 021 → 024 → 030 →
031 → 032 → 033 → 034 → 050 → 051 → 052 → 053 → 054 → 060 → 061 → 062 → 063`. Tracking (`022`),
errand completion (`023`), ratings (`040`), analytics (`041`), messaging (`042`) and notifications
(`043`) run off the critical path but are on the phase-exit path.

---

## 6. Architectural considerations

1. **Three parties, one payment.** Every Buy order and Errand has exactly one buyer/requester, one
   seller/provider-payee and one rider — three distinct accounts — with one buyer payment split to
   seller payout, rider payout and platform fee (D-04-07).
2. **Service layer authoritative; RLS second line.** A passing policy does not replace a service
   check; explicit participant filters are mandatory because the staging runtime role can bypass
   RLS (C18).
3. **Default deny.** Every endpoint, table, state transition and public projection starts closed.
4. **No client authority.** Dispatch order, distance, fees, split arithmetic, eligibility, escrow
   state, ratings and analytics are server-computed.
5. **No shared tables.** `market`, `errands`, `logistics` and extensions to `platform`/`finance`/
   `messaging`/`admin` use public interfaces/read models; no cross-schema feature joins.
6. **Migrations self-contained.** Each migration creates columns, keys, constraints, indexes, RLS,
   policies, grants and comments together; forward-only, expand/contract.
7. **Every RLS policy has a deny test.** Allow-only coverage is untested.
8. **Money is decimal/minor-unit exact and ledger-backed.** `numeric(20,4)` plus currency; no
   balance column; correction is a reversal; every money mutation is idempotent; split arithmetic
   is a pure function from effective-dated configuration; missing/ambiguous config denies.
9. **Geo is behind a port.** Mapbox calls only through `GeoProvider`; feature modules and UI never
   call the provider; provider outage fails closed for dispatch.
10. **Delivery evidence is referenced, never stored in the database.** Proof of delivery uses
    `private-documents`, scanning and signed audited reads.
11. **Messaging is context-scoped.** Participant checks are enforced in service and RLS; no
    "view all" path outside scoped admin.
12. **Outbox events are transactional.** Notification and auto-release side effects are written in
    the same transaction and consumed idempotently.
13. **Three-party boundary is structural.** A flow needing a fourth party, extra payee, multi-
    seller split or dispatch optimisation is rejected or deferred to EP-05.
14. **Extraction is not redesign.** Buy/Sell/Errand/Logistics screens use existing shells,
    navigation, tokens and primitives; no new visual language; `src/app/App.tsx` is never edited.
15. **Evidence is an artefact a third party can inspect.** A status sentence is not evidence.

### 6.1 Existing repository foundation to consume (not rebuild)

- `server/src/modules/logistics/index.ts` and schema `logistics` are implemented by `EP-04-015`
  (owner-managed provider profiles and append-only availability events with forced RLS, shared
  request-pool read model and acceptance-eligibility helper); `market` is implemented by
  `EP-04-010`–`012` and `EP-04-015` (stores, products, media, inventory, carts, orders,
  fulfilments, ratings; store/product/media/catalogue/cart/checkout/order services,
  pricing-config read interface, public discovery and the safe order delivery-pool snapshot/read
  model); `errands` is implemented by `EP-04-014` (requester workflow, forced RLS and pool-safe
  read interface); and `platform` exposes the `GeoProvider` port, `GeoService`, helpers and Mapbox
  adapter contract from `EP-04-013`.
- `packages/shared/src` holds activities (all six), capabilities (market/errands/logistics IDs
  registered), errors, finance, labels, messaging, pagination, ranking, routes, services,
  taxonomy, verification. EP-04 adds market/errands/logistics/geo contracts and extends finance/
  messaging/errors.
- `server/src/domain/capabilities.ts` is pure/default-deny; EP-04-002 aligns `market.order.place`
  KYC-above-threshold, `logistics.pool.browse`/dispatch visibility per D-04-02 and other rules.
- `server/src/modules/finance` exposes ledger, escrow (`ESCROW_ACTIVITIES` already includes
  `market.buy`, `services.hire`, `errands.request`), wallet, limits, payout accounts/requests/
  execution, reconciliation, idempotency and provider references.
- `server/src/modules/profile` exposes verification lanes, KYC tier, business profile and evidence
  services; `admin` exposes governance/case/evidence/approval/dispute spine; `platform` exposes
  audit, idempotency, outbox, taxonomy, payment-provider settings and the `GeoProvider` port/
  `GeoService`/pure distance-radius helpers (EP-04-013); feature modules consume only the platform
  public interface.
- `server/src/worker` provides outbox, reconciliation, evidence-scan and services-release workers;
  `server/src/integrations` provides Paystack, R2 storage, ClamAV scanner, ZeptoMail email, SMS
  seam and the Mapbox adapter behind `GeoProvider` plus its deterministic CI/test fake (EP-04-013).
- `src/app`, `packages/design`, `src/features/{services/client,services/professional,services/contracts,finance}` and
  `visual/slice-baseline` hold EP-01/EP-03 UI foundations and the 96-image baseline;
  `src/app/App.tsx` contains the Buy/Sell/Errand/Logistics prototype screens that are the visual
  authority.

### 6.2 Task-level G0 decisions at entry (details in `EP-04-ENTRY-RECORD.md` §4/§6.1)

| ID | Decision | State | Blocks |
|---|---|---|---|
| G0-01 | Rating/review semantics for commerce and errands | **DECIDED 2026-12-24 — D-04-09** | 040 `COMPLETED`; 041/054 consume the recorded 1–5 integer scale, 14-day window, pair-specific double-blind reveal, one immutable response, audited moderation and revealed non-moderated aggregates (no ranking effect) |
| G0-02 | Fee configuration values/effective dates | **Rule decided (D-04-05); exact production values operator-seeded; staging synthetic only** | Production/G4 configuration, not engine implementation |
| G0-03 | Proof-of-delivery media rules and retention | **DECIDED 2026-12-24 — D-04-11** — mandatory CLEAN JPEG/PNG photo (1–5, optional note, no PDF/signature pad) + server-generated single-use 6-digit confirmation code (keyed hash, recipient-only view, 5 tries/15-min lock, one code per delivery for final completion; per-stop status-only); retention retain-and-hold until counsel sets periods; additive implementation in 053/054/060 | Final POD rules/UX in 053/054; 060 proof path; 021 remaining POD implementation |
| G0-04 | Multi-stop semantics | **Confirmed reading** — one payment/one rider/ordered stops/per-stop completion; no per-stop split | Unblocks 020/021/054 |
| G0-05 | Tracking precision/frequency and retention | **Precision DECIDED 2026-12-24 — D-04-12** — status events only, no GPS/coordinates or exact addresses/contacts in events/logs/notifications/analytics; event-driven SSE with cursor resume; retention retain-and-hold until counsel sets periods | 022 aligned; 053/054 tracking UI; 043 content |
| G0-06 | Carried EP-03/EP-02 residuals | **Recorded carry-overs, not fixed** | Cross-cutting pre-production/G4 |
| G0-07 | Mapbox configuration and key management | **Recorded contract** (entry record §4A) | Unblocks 013/020/060 |
| G0-08 | Business-backed stores | **Confirmed reading** — verified business profile + authorised representative; not second account | Shapes 011/015/051/053 |
| G0-09 | Activity deactivation with open obligations | **Confirmed reading for EP-04** — open obligations completable; new work blocked | Shapes 011/014/024 |
| G0-10 | Cancellation boundary (before vs after dispatch) | **DECIDED 2026-12-24 — D-04-10** — boundary at rider/provider acceptance: orders cancellable in `PENDING_PAYMENT`/`PAID`/`ACCEPTED`/`READY_FOR_DISPATCH`, errands in `DRAFT`/`SUBMITTED`; from `DISPATCHED`/`ASSIGNED` onward dispute-only | 012/020/024/033/034 aligned; 060 cancellation path |

---

## 7. Documentation method

- `PHASE_OVERVIEW.md` and `PHASE_EXECUTION_TRACKER.md` cover all 40 tasks (32 original plan tasks plus allocated governance tasks `EP-04-064`, `EP-04-065`, `EP-04-066`, `EP-04-067`, `EP-04-068`, `EP-04-069`, `EP-04-070` and `EP-04-071`).
- Every task has a document in `tasks/` using the standard 13-section format with its own
  implementation plan, DoD, acceptance criteria and test plan.
- `EP-04-001` was executed first and is `COMPLETED`: entry gate met 5/5; entry record signed;
  G0 register recorded; 32 task documents issued and passing `pnpm docs:check`.
- `EP-04-002` is `COMPLETED`: shared commerce/errand/logistics/geo/split contracts, capability
  alignment, EP-04 error codes and OpenAPI components implemented and validated; full tests and
  gates passed; no DB/endpoint/UI added.
- `EP-04-003` is `COMPLETED`: `ep04-v1` dispatch/pricing/split specification, synthetic fixtures
  and pure engines (`server/src/domain/ep04-dispatch.ts`, `ep04-split.ts`) implemented with
  property/replay tests; shared dispatch contract updated; full tests and gates passed.
- `EP-04-010` is `COMPLETED`: `market` schema migration, constraints, indexes, forced RLS with one
  policy per operation, column-scoped API grants, narrow readonly catalogue access, append/retain
  triggers, schema baseline and PostgreSQL 17.12 probes; no service/endpoint/UI added.
- `EP-04-011` is `COMPLETED`: seller store/product/media/catalogue services, platform taxonomy read
  interface, owned public-media upload registry/guard migration, seller-lane capability gates,
  allowlisted public projections and deterministic cursor discovery; 19 new OpenAPI operations
  (183 paths); PostgreSQL 17.12 probes and integration tests passed.
- `EP-04-012` is `COMPLETED`: per-account cart, server-derived checkout summary through `ep04-v1`,
  read-only effective-dated fee/commission tables, idempotent order placement with immutable item
  snapshots/events/audit, buyer-only order reads and pre-dispatch cancellation path; 10 new OpenAPI
  operations (191 paths); PostgreSQL 17.12 probes and integration tests passed; no ledger movement.
- `EP-04-013` is `COMPLETED`: platform `GeoProvider` port/pure geodesic-radius helpers/`GeoService`,
  Mapbox geocoding and server-side static-map adapter with bounded timeout/retries, fail-closed
  fixed errors and redacted logs, deterministic fake for CI/tests, exact §4A config contract and
  secret-management update, boundary lint ban on direct module Mapbox imports, and a separate
  Mapbox processor/data-inventory record with legal/cross-border matters `[OPEN]`; 27 new geo tests
  passed; no API endpoint, migration, routing/ETA/AI or UI added.
- `EP-04-020` is `COMPLETED`: deterministic geo-radius broadcast using platform `GeoService` and
  `ep04-v1` inputs, candidate eligibility and self-dealing exclusions, geo outage fail-closed,
  per-provider offers with forced-RLS assignment schema/partial-unique single active assignment,
  provider assignment visibility and accept API with revalidation, advisory-lock serialization,
  idempotent accept, competing-offer cancellation, in-transaction audit/outbox and a timeout/
  reassignment-hint worker seam; 4 new OpenAPI operations (205 paths), 30 new tests incl. 8
  PostgreSQL 17 integration; no delivery/tracking/POD, ledger movement or UI added.
- `EP-04-021` is `COMPLETED`: additive `logistics` delivery schema (`deliveries`, ordered
  `delivery_stops`, `delivery_legs`, append-only `delivery_events`, private `delivery_evidence`)
  with forced RLS, transition/ordering/evidence/append-only/retain triggers, scan-queue definer
  functions and column-scoped grants; transactional delivery creation on assignment acceptance;
  rider-only staged progression, ordered stop completion and completion requiring CLEAN private
  proof-of-delivery evidence with G0-09 open-obligation continuation; participant-only reads with
  non-participant not-found; private-documents upload, asynchronous scan and CLEAN-only signed
  audited read; completion audit/outbox and timestamp feeding 48-hour release eligibility without
  ledger posting; 9 new OpenAPI operations (213 paths), 18 new tests incl. 17 delivery tests with 3
  PostgreSQL 17 integration; no stream/ledger/earnings/refund/notification delivery/UI added.
- `EP-04-022` is `COMPLETED`: participant-only SSE tracking stream over the existing app API/session
  (buyer/requester and assigned rider/provider derived from order/errand/delivery records;
  non-participants not-found before opening); database-authoritative replay and tail of append-only
  tracking events with server-validated cursor/`Last-Event-ID` resume; strict allowlisted
  TrackingEvent frames/heartbeats/generic error frames with no addresses, contacts, labels or
  coordinates; bounded wake-only in-memory fan-out, heartbeat/timeout/max-duration/event-count/
  frame-size limits, per-account/IP open-rate and connection caps and disconnect cleanup; audit on
  stream open; OpenAPI SSE operation with optional `Last-Event-ID` header and generated streaming
  client (214 paths); 14 new tests incl. real PostgreSQL 17 integration; no migration/schema
  baseline change, no realtime stack/vendor and no precise location/retention defaulting.
- `EP-04-023` is `COMPLETED`: full errand lifecycle over the shared request pool, deterministic
  dispatch/assignment and delivery/tracking/POD substrate with no separate matching algorithm or
  AI; additive `errands` lifecycle migration with 4 pinned-search-path API-only definer functions
  (delivery progress/completion and participant lifecycle/events) and 2 definer select policies;
  assignment side effects, delivery-driven errand/assignment progression and completion with
  server `delivered_at` and 48-hour release eligibility (requester confirmation immediate,
  auto-release due after 48 hours, disputes/cancellations blocked), all idempotent with
  in-transaction audit/outbox and no ledger posting; participant-only minimal lifecycle endpoint
  with append-only status history, non-participant not-found and no exact addresses/contacts/
  descriptions/account ids; cancel-before-assignment `FULL_REFUND` route and post-assignment
  dispute-only refusal; deferred worker acknowledgements for errand outbox events; 1 new OpenAPI
  operation (215 paths), 12 new tests incl. real PostgreSQL 17 integration; schema baseline 125
  tables / 1265 columns / 902 constraints / 407 indexes / 125 RLS / 267 policies / 1138
  table-grants / 255 functions; no ledger/escrow/earnings/refund posting, disputes, ratings,
  analytics, messaging, notifications or UI added.
- `EP-04-024` is `COMPLETED`: seller order operations over the owning store with seller-lane
  capability gates (`market.order.fulfil`/`market.invoice.issue`), G0-09 open-obligation
  continuation after Sell deactivation, non-owner not-found, deterministic pagination and
  append-only events; accept reserves stock atomically (`available → reserved`) with stable
  conflict on oversell; mark-ready commits the reservation and emits the dispatch-ready outbox
  signal while rider assignment stays owned by EP-04-020; rider acceptance advances order and
  fulfilment to DISPATCHED with audit/outbox; pre-dispatch buyer/seller cancellation releases stock
  and records the D-04-06 `FULL_REFUND` route without money movement; post-dispatch cancellation
  is refused dispute-only; invoices are deterministic, server-totals-only, server-generated,
  idempotent, append-only and immutable with `orders.invoice_reference` immutability enforced;
  additive `market` migration adds the append-only `inventory_movements` stock ledger, 4 definer
  policies, the participant-only idempotent `release_order_inventory` function, the invoice
  reference immutability trigger and `assign_order_rider` fulfilment sync; deferred worker acks
  for market outbox events; 8 new OpenAPI operations across 7 paths (222 paths), 16 new tests
  incl. real PostgreSQL 17 concurrency/full-cycle integration; schema baseline 126 tables / 1275
  columns / 910 constraints / 411 indexes / 126 RLS / 273 policies / 1146 table-grants / 258
  functions; no ledger/escrow/earnings/refund posting, dispatch algorithm/AI, delivery rebuild,
  notifications, messaging, ratings, analytics or UI added.
- `EP-04-030` is `COMPLETED`: multi-party escrow funding and split settlement on the existing
  EP-02 ledger/escrow. One additive `finance/profile/admin/market` migration creates
  `finance.split_settlements` (forced RLS, one API policy per operation, shape/sum/allocation/
  linkage constraints, immutable funding/released-row trigger, no delete/truncate), ledger-derived
  `finance.split_settlement_summary`, `admin.report.read`-gated
  `finance.list_split_settlement_reconciliation`, boolean `profile.public_seller_eligibility` and
  `admin.activity_has_open_dispute` lookups, and idempotent
  `market.record_order_delivery_completed`. Shared split vocabulary/statement and strict empty
  funding/confirmation requests; pure `ep04-v1` split/rounding/posting/reference domain and
  `SplitSettlementService` post buyer wallet→escrow hold and atomic seller/rider/platform fee
  release on buyer/requester confirmation or due 48-hour auto-release seam, using effective-dated
  configuration, integer minor units/half-up, sum invariant, payee active account/activity/
  identity+lane/KYC `tier_1`+/verified payout gates at funding/release, open-dispute block,
  advisory/row locks + idempotency preventing double release, persisted allocations/linkage,
  participant statements and control reconciliation; denied attempts roll back state/money and
  commit audit/outbox denial evidence; order delivery completion moves order/fulfilment to
  `DELIVERED`; transaction outbox events `escrow.split_*` and `market.order_*` use deferred worker
  acks. 6 new OpenAPI operations (228 paths); 4 new test files / 20 tests incl. 8 real PostgreSQL
  17 integration tests (funding replay, concurrent double confirmation, tier_0/suspended/payout
  denial, missing config, open dispute, errand/auto-release, reconciliation, delivery linkage);
  schema baseline 127 tables / 1298 columns / 939 constraints / 418 indexes / 127 RLS / 282
  policies / 1154 table-grants / 264 functions; DB probes 116 migrations; full tests 195 files
  passed / 32 skipped (1659 passed / 205 skipped); no ledger/provider rebuild, fee admin engine
  (`031`), earnings/withdrawal (`032`), refund/auto-release worker (`033`), disputes (`034`),
  notifications content (`043`) or UI added.
- `EP-04-031` is `COMPLETED`: effective-dated NGN delivery/errand fee and seller-commission/
  rider-share configuration administration and one pure split arithmetic engine. One additive
  `market` migration adds nullable reason metadata/constraints, half-open overlap triggers, four
  narrow definer policies and two privileged append functions (pinned `search_path`,
  `admin.configuration.write`, reason/parameter/window checks, advisory-lock serialization,
  API-only execute) with no seed and no API table write grant. `FeeConfigService` provides
  fail-closed effective-date reads/list (`admin.configuration.read`) and privileged
  reason-bearing audited writes; the single `finance/split-arithmetic` facade over `ep04-v1` is
  consumed by `EP-04-030` settlement and errand quote paths with duplicate rounding/allocation
  removed and errand zero-subtotal reversal symmetry fixed. Strict shared contracts and 3 new
  control OpenAPI operations (231 paths); labelled synthetic staging fixture (not production, no
  code default); 4 new test files / 22 tests incl. 3 real PostgreSQL 17 integration tests; schema
  baseline 127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 286 policies /
  1154 table-grants / 268 functions; DB probes 117 migrations; full tests 198 files passed / 33
  skipped (1678 passed / 208 skipped); all gates and PostgreSQL regression green; no production
  values/dates seeded, no ledger/provider rebuild, earnings/withdrawal (`032`), refund/auto-release
  worker (`033`), disputes (`034`), notifications content (`043`) or UI added.
- `EP-04-032` is `COMPLETED`: seller and rider earnings read models and KYC-gated withdrawal
  integration over existing EP-04-030 ledger/settlement records and EP-02 payout path.
  `FinanceEarningsService` reads released `finance.split_settlements` rows joined to the caller's
  own wallet release debit posting, derives gross/fee/net with conservation and allocation-equality
  checks that fail closed on mismatch, validates half-open period and keyset cursor/limit strictly,
  scopes seller/rider entries to the session account with foreign/missing details returning
  not-found, and projects withdrawal eligibility from active lane, identity/logistics lane,
  KYC tier_1+, verified payout destination, financial hold, withdrawable balance and configured
  withdrawal limit. Seller/market and rider/logistics controllers expose statements, per-order/
  errand details, eligibility projections and withdrawal endpoints; withdrawals delegate to the
  existing EP-02 `PayoutRequestService`/`PayoutExecutionService` with an optional in-transaction
  payee authorization hook and preserve destination, hold, limit, balance, provider and idempotent
  replay behavior. 8 new OpenAPI operations (239 paths), 3 new test files / 19 tests incl. 3 real
  PostgreSQL 17 integration tests; no new table/view/function/migration (schema baseline unchanged
  127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 286 policies / 1154
  table-grants / 268 functions), DB probes 117 migrations with earnings ledger RLS probe; full
  tests 200 files passed / 34 skipped (1694 passed / 211 skipped); all gates and targeted
  PostgreSQL regression green; no new ledger/provider/earnings table/refund/dispute/UI added.
- `EP-04-042` is `COMPLETED`: extended existing context-scoped messaging to `order`, `errand` and
  `delivery` contexts. One additive migration extends the context check and participant invariants
  (existing contexts remain exactly two; commerce contexts allow two or three), adds a narrow
  `logistics.delivery_messaging_context` read, and adds pinned-search-path derivation/sync functions
  calling owning modules' public context functions (`market.order_dispatch_context`,
  `errands.errand_dispatch_context`, delivery context) with API-only execute and four narrow
  definer policies. Market/errands/logistics `messaging-context` adapters derive participants
  server-side (buyer/requester, seller/store owner, assigned rider); `createThread`, `listThreads`,
  reads, sends and attachment operations re-derive/refresh membership with uniform not-found for
  non-participants and stale participants (H-02), audited via new
  `messaging.thread_participants_synced` alongside existing thread/message/read/attachment audit
  actions. Sends remain idempotent and rate-limited with one body-free `message.received` outbox
  event per other participant; private attachment scanning/CLEAN-only signed reads/audit and
  TLS/at-rest scope (no E2EE claim) are reused unchanged. 3 new test files / 11 tests incl. 3 real
  PostgreSQL 17 integration tests (three-party order, reassignment refresh/stale denial, errand
  and delivery isolation, private attachment scan/read); DB probes 118 migrations; schema baseline
  127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 290 policies / 1154
  table-grants / 275 functions; OpenAPI 239 paths with context enum/descriptions and client
  regenerated; full tests 202 files passed / 35 skipped (1702 passed / 214 skipped); all gates and
  targeted PostgreSQL regression (10 files / 42 tests) green; no new stack, notification
  templates/delivery, admin view-all path or UI screens added.
- Each executed task has an execution record in `execution-records/`.
- Status vocabulary: `PENDING`, `IN_PROGRESS`, `COMPLETED`, `BLOCKED`, `REQUIRES_REVIEW` (approved
  protocol §15 and EES §9.1 mapping, 25 December 2026).
- A task moves to `COMPLETED` only when its task-specific DoD is satisfied and validated, its
  execution record exists, and—under the approved protocol—independent review, any required second
  review, condition disposition and explicit founder approval are recorded. A status sentence is not
  evidence.

---

## 8. Related documentation

- `documents/Context/AGENTS.md`
- `documents/Context/VISION.md`
- `documents/Context/ARCHITECTURE.md`
- `documents/Context/Unified-Account-and-Activity-Permission-Matrix.md`
- `documents/Context/Database-Migration-and-Supabase-Data-API-Rules.md`
- `documents/Context/ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`
- `documents/Context/OWASP_APPLICATION_SECURITY_STANDARD.md`
- `documents/Context/VISUAL-IDENTITY.md`
- `documents/Business-Roadmap/Business-Development-Roadmap.md`
- `documents/Engineering-Execution/Engineering-Execution-Structure/ENGINEERING_EXECUTION_STRUCTURE.md`
- `documents/Engineering-Execution/Engineering-Phase-Plan/EP-04 — Three-Party Commerce Orchestration Engine.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-G5-CLOSURE.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md`
- `documents/Engineering-Execution/Platform-Architecture/PAYMENT-WALLET-ESCROW-ARCHITECTURE.md`
- `documents/Engineering-Execution/Platform-Runbooks/SECRET_MANAGEMENT.md`
- `documents/Engineering-Execution/Phase-Specifications/EP-04-MAPBOX-PROCESSOR-DATA-INVENTORY.md`
- `documents/Engineering-Execution/Phase-Specifications/EP-03-RANKING-SPECIFICATION.md`
- `documents/Task-Implementation/EP-03/EP-03-EVIDENCE-INDEX.md`

---

**Overview status:** current to 2026-12-26. EP-04 is `Closed` through G5 on staging evidence with 40 of 40 tasks `COMPLETED`
(`EP-04-001`–`EP-04-003`, `EP-04-010`–`EP-04-015`, `EP-04-020`–`EP-04-024`, `EP-04-030`–`EP-04-034`,
`EP-04-040`–`EP-04-043`, `EP-04-050`, `EP-04-051`, `EP-04-052`, `EP-04-053`, `EP-04-054`, `EP-04-060`, `EP-04-061`, `EP-04-062`, `EP-04-064`, `EP-04-065`, `EP-04-066`, `EP-04-067`, `EP-04-068`, `EP-04-069`, `EP-04-070`, `EP-04-071`),
0 `IN_PROGRESS`, 0 `REQUIRES_REVIEW` and 0 tasks `PENDING`; `EP-04-063` G5 closure signed by founder 2026-12-26 via explicit written instruction `1` (`C24` Met; tally 22 Met / 2 Partial (`C18`, `C19` accepted as disclosed with conditions) / 0 N/A / 0 Unmet; phase `Closed` through G5 on staging evidence; EP-05 not opened; production/G4 separate); `EP-04-062` completed 2026-12-26 with founder approval `FOUNDER-EP-04-062-2026-12-26` (phase security/quality review complete; `C23` Met; recorded Medium/Low residuals accepted/dispositioned for task completion/G5 progression; `C18`/`C19` Partial, `C24` Unmet at that task's approval; not phase closure);
`EP-04-061` completed 2026-12-26 with founder approval `FOUNDER-EP-04-061-2026-12-26` (documentation-only evidence pack
and traceability index; all four second independent reviews **PASS**; not phase closure); `EP-04-060` completed 2026-12-26 with founder approval
`FOUNDER-EP-04-060-2026-12-26` (accepting/dispositioning recorded residual conditions from all four PASS WITH CONDITIONS second reviews; no unresolved BLOCKING/CRITICAL/HIGH); `EP-04-054` completed 2026-12-26 with founder approval
`FOUNDER-EP-04-054-2026-12-26` (accepting `AR-01`/`AR-03` MEDIUM and recorded `SEC-02`/`SEC-03`/`CR-07`
LOW limitations; baseline approval route confirmed via visible PR diff review; final verification
complete at digest `d1b8888f…5cbf5`); `EP-04-070` completed 2026-12-26 with founder approval `FOUNDER-EP-04-070-2026-12-26` (seven-component AGL layout adopted as governance/coordination documentation over the ten existing read-only specialist subagents; `AGL-D01`–`D04`/`D06`/`D08` approved; `D05`/`D07` deferred; `D09` unchanged; reviewed AGL files/final-checks frozen at recorded hashes; approval records synchronized; no implementation/tooling/normative amendments authorised); the plan
was extended with `EP-04-064` (Financial Systems Reviewer specialist agent), `EP-04-065` (Database
Reviewer specialist agent), `EP-04-066` (DevOps Platform Engineer specialist agent), `EP-04-067`
(AI Systems Reviewer specialist agent), `EP-04-068` (Product UX Reviewer specialist agent) and `EP-04-069` (Business Domain Reviewer specialist agent) and `EP-04-070` (Agent Governance Layer layout and draft baseline, Stage H) on 2026-12-25; `EP-04-071` (Agent Governance Layer static validation tooling and CI, Stage H) allocated 2026-12-26; G0-01/G0-03/G0-05/G0-10 decisions were recorded 2026-12-24
(D-04-09–D-04-12); `EP-04-043` completed with independent review `PASS` and founder approval
`FOUNDER-EP-04-043-2026-12-25`; `EP-04-051` completed with initial/second/third `code-reviewer` reviews
PASS WITH CONDITIONS and founder approval `FOUNDER-EP-04-051-2026-12-25`; `EP-04-064` completed with
initial/second/focused specialist reviews PASS and founder approval `FOUNDER-EP-04-064-2026-12-25` as
an additional specialist reviewer under Protocol v1.1 §17 (formal protocol/AGENTS/standards/template
incorporation NOT APPROVED YET; four-specialist mandatory structure unchanged for now;
governance-integration limitation documented for future Agent Governance Layer design);
`EP-04-065` completed with initial/second/focused reviews PASS and founder approval
`FOUNDER-EP-04-065-2026-12-25` as an additional specialist under Protocol v1.1 §17 (formal
protocol/AGENTS/standards/template incorporation NOT APPROVED YET; four-specialist mandatory structure
unchanged; F-DB-01 HIGH dedicated security investigation, F-DB-02–07 preserved for technical
investigation, external lint 11 EP-04-053 violations preserved without attribution to EP-04-065 or
unrelated-file edits, none marked fixed/resolved without evidence); `EP-04-066` completed with
initial/second/focused reviews and final record-sync clean confirmation PASS and founder approval
`FOUNDER-EP-04-066-2026-12-25` as an additional specialist under Protocol v1.1 §17 (decisions 1–4
approved; decision 5 NOT APPROVED — no changes to Protocol v1.1/`AGENTS.md`/standards/templates
modifying mandatory four-specialist structure; four existing mandatory reviewers unchanged; F-01 HIGH
dedicated security investigation, F-02–F-07 preserved for appropriate infrastructure and security
investigations, F-08–F-10 preserved as documented technical observations, none fixed/resolved without
evidence; OpenCode permission anomaly approved for separate investigation with original
reports/tool-call evidence preserved, cause determination, no permission weakening/permanent shell
approvals/destructive testing, separate findings/recommended safeguards report; approval records
synchronized); `EP-04-067` completed 2026-12-25 with founder approval `FOUNDER-EP-04-067-2026-12-25`;
created independent read-only `.opencode/agents/ai-systems-reviewer.md`; OpenCode registration/effective
permissions verified (`subagent`, `steps: 30`, `edit: deny`, `shell: ask`, `browser: deny`,
`skill browser: deny`); initial (`ses_d51d8b939ffeb33HKQwoLo72HE`, 22 read-only calls) and
post-remediation (`ses_d51c7b16effegSdLr4P81PrtTx`, 12 read-only calls) non-destructive static read-only
smoke tests completed (`PASS` initial; `PASS WITH CONDITIONS` post-remediation scoped to target
governance docs) with target-document observations F-01–F-07 preserved/routed separately and not
considered fixed/resolved/accepted merely by this approval; all seven initial and second independent
reviews complete (no agent/boundary BLOCKING/CRITICAL/HIGH/MEDIUM findings; LOW/INFO findings
remediated/recorded on revised agent hash `5BDDFDFA828F1374F899B7171EE77CFAB371F4D85089C98C921EB9FEEB98B991`;
second-review record-sync conditions corrected); final-tree checks completed 2026-12-25T18:36:55+01:00
and re-run 2026-12-25T18:45:44+01:00 after focused-review corrections (`EP-04-067-final-checks.txt`);
focused re-verification round 1 conditions corrected and final focused confirmation round 2 complete —
all seven specialists PASS with no remaining findings; approval records synchronized across task
document, execution record, tracker and overview and task marked `COMPLETED`; availability as an
additional specialist reviewer under Protocol v1.1 §17 APPROVED (mandatory four-reviewer structure
unchanged; Protocol v1.1/`AGENTS.md`/engineering standards/templates not modified; formal Agent
Governance Layer incorporation considered separately after remaining specialist agents are created
and reviewed); approval does not authorise AI runtime implementation or resolve any AI-scope decision
(AI scope decisions remain `[OPEN]` and no AI capability was implemented).

`EP-04-068` is `COMPLETED` (2026-12-25, founder approval `FOUNDER-EP-04-068-2026-12-25`): approval
records synchronized across task document, execution record, tracker and phase overview; implementation,
registration and initial developer verification complete; all six initial independent specialist
reviews complete (PASS/PASS WITH CONDITIONS; no BLOCKING/CRITICAL/HIGH); remediation/record-sync
corrections applied and agent hardened for KYC-tier/limits/holds/non-weakening financial safeguards
on revised hash `CEC86D40…1113`; initial smoke (`ses_d5198fc25ffeE7lhz5plJf1ASb`, 23 messages, 79
read-only calls; 78 completed/1 read error corrected) and post-remediation smoke
(`ses_d518a46faffeInvnQb4YuGMCkB`, 19 messages, 58 read-only calls, all completed) on approved
product/visual/experience context and route evidence produced structured Product UX reports with
overall risk `HIGH` and target verdict `FAIL` scoped to pre-existing target findings F-01–F-12
preserved/routed separately and not fixed/resolved by this task; eight pre-existing agents unchanged
(nine total including new); initial docs:check PASS (156 IDs; work-package gate only), typecheck PASS,
lint PASS (20 baseline/0 new/0 stale); all six second independent reviews returned PASS with no
remaining mandatory findings; final-tree checks completed 2026-12-25T19:41:54+01:00
(`EP-04-068-final-checks.txt`: docs:check 156 IDs PASS [work-package gate only], typecheck PASS,
lint 20 baseline/0 new/0 stale); focused re-verification complete — final focused confirmation round 2
all six specialists PASS, no remaining findings; availability as an additional specialist reviewer
under Protocol v1.1 §17 approved (mandatory four-reviewer structure unchanged; approval does not
authorise modifications to Protocol v1.1, `AGENTS.md`, engineering standards or governance templates;
formal Agent Governance Layer incorporation remains a separate future decision after remaining
specialist agents are created and reviewed); target findings F-01–F-12 and stale matrix line 334
preserved as separately routed findings and not fixed/resolved/accepted by approval; F-01 BLOCKING
activity-switcher issue and F-02/F-05 HIGH findings retain severity with separate investigation/
remediation decisions; approval does not authorise application feature implementation, UI redesign,
AI runtime implementation or resolution of any open AI-scope decision; all review reports, smoke-test
evidence, hashes and final verification records preserved; no other task started automatically;
permissions not weakened, no permanent shell approvals and protected application/governance scope
not modified.

`EP-04-069` is `COMPLETED` (2026-12-25, founder approval `FOUNDER-EP-04-069-2026-12-25`): approval
records synchronized across task document, execution record, tracker and phase overview;
implementation, registration, initial developer verification and initial smoke complete; all eight
initial independent specialist reviews complete (no BLOCKING/CRITICAL/HIGH; `security-auditor` PASS
with LOW; seven PASS WITH CONDITIONS on non-blocking record/format/agent-wording items); produced
independent read-only `.opencode/agents/business-domain-reviewer.md` covering all 22 founder-specified
business-domain review areas with Hivorr-specific principles/context, implemented-vs-approved-vs-
proposed-vs-unresolved discipline, explicit boundaries with all nine peer specialists, four-portal
context, policy-authority limits and read-only permissions (`subagent`, `steps: 30`, edit deny, shell
ask, browser deny, browser-skill deny); `opencode debug agents` registration/effective permissions
verified; initial smoke (`ses_d51437de2ffexliO6tWAH4an6s`, 27 messages, 60 read-only calls; all
completed; scoped verdict `PASS`) and revised-agent post-remediation smoke
(`ses_d511e9932ffeq3lMJBSkcxyhGL`, 33 messages, 88 read-only calls: 45 read, 32 grep, 11 glob; all
completed; specialist step-limit limitation disclosed; scoped verdict `PASS`; overall risk `MEDIUM`
business/`LOW` execution) on approved business/product/governance context and representative
domain/state evidence produced structured Business Domain reports; initial smoke errata/clarifications
recorded separately (`EP-04-069-smoke-evidence-errata.md`); pre-existing target observations F-01–F-13
preserved/routed separately and not fixed/resolved/accepted by this task; nine pre-existing agents
unchanged (ten total including new); initial docs:check PASS (157 IDs; work-package gate only),
typecheck PASS; lint FAILED external at initial snapshot with 1 new violation in untracked concurrent
`scripts/fixtures/ep04-visual-fixtures.mjs:56` (external to EP-04-069; preserved/routed; external file
changed; final-tree checks complete in `EP-04-069-final-checks.txt` at 2026-12-25T22:18:53+01:00 with docs:check/typecheck/lint PASS and clean diff-check); remediation/record corrections and agent hardening applied on
revised agent hash `B89F5F7A…8654` (Roadmap labels, four portals, financial boundary/no positive
financial assurance, expanded database boundary, complete finding fields/categories, policy-authority
wording); all eight second independent specialist reviews complete (all PASS, no remaining
mandatory findings); final-tree checks complete (`EP-04-069-final-checks.txt`); focused re-verification
round 1 complete (seven PASS; code-reviewer PASS WITH CONDITIONS on record-only C-01 corrected);
final focused confirmation round 2 complete (all eight PASS, no findings); founder approval
`FOUNDER-EP-04-069-2026-12-25` recorded 2026-12-25; approval records synchronized; task marked
`COMPLETED`; availability as an additional specialist reviewer under Protocol v1.1 §17 approved
(mandatory four-reviewer structure unchanged; approval does not authorise modifications to Protocol
v1.1, `AGENTS.md`, engineering standards, OWASP standards or governance templates; central Agent
Governance Layer not yet authorised and will be considered separately after complete specialist
organisation reviewed; no additional specialist agent authorised); F-01–F-13 preserved as separately
routed observations and not fixed/resolved/accepted by approval; no business policy, fee, threshold,
SLA, launch-city decision, geographic expansion rule or legal position approved/established; AI
scope remains `[OPEN]`; unresolved founder/legal/operational/architectural decisions retain existing
status; approval does not authorise application feature implementation, UI redesign, AI runtime
implementation, business-policy changes or remediation of unrelated findings; permissions not
weakened, no permanent shell approvals, existing specialist agents/evidence and concurrent
`EP-04-054` state preserved without alteration; all reports, findings, smoke evidence, hashes, errata
and final verification records preserved; no Agent Governance Layer or other task started
automatically.

`EP-04-070` is `COMPLETED` (2026-12-25/2026-12-26; founder approval `FOUNDER-EP-04-070-2026-12-26` recorded 2026-12-26; Agent Governance Layer layout and draft baseline): founder-approved documentation-only design task allocated in new EP-04 Stage H (block 070–079; ten-wide stage-block requirement; Stage G covers 060–069); task document and initial execution record prepared before implementation; five draft AGL documents created under `documents/Engineering-Execution/Agent-Governance-Layer/` (index/status, layout/charter, ten-agent registry with hashes/permission baseline, routing/overlap guidance, evidence/approval model), reviewed and frozen at recorded hashes; all six selected specialists' initial independent reviews complete — all PASS WITH CONDITIONS with no BLOCKING/CRITICAL/HIGH findings; record/wording/evidence findings remediated (overview status/count, draft AGL wording/authority/AI boundary additions, registry peer observation, task-doc plan diff-check wording); final-tree checks complete (`EP-04-070-final-checks.txt`, 2026-12-25T23:47:45+01:00: docs:check 158 IDs work-package gate only; typecheck; lint 20 baseline/0 new/0 stale; plan diff-check clean; scoped status/AGL+agent hashes/effective-permission extract); six selected specialists (`code-reviewer`, `architecture-reviewer`, `security-auditor`, `test-reviewer` mandatory plus additional `ai-systems-reviewer` and `business-domain-reviewer` under §17); documentation-only scope; no Protocol/AGENTS/standards/templates/existing agents/application changes; all six second independent reviews complete — `security-auditor` and `business-domain-reviewer` PASS; `code-reviewer` (`R2-070-01`), `architecture-reviewer` (`AR2-070-01`), `test-reviewer` (`TR2-070-01`/`02`) and `ai-systems-reviewer` (`F-05`) PASS WITH CONDITIONS only on corrected record-only execution-record §5 table/citation items; focused confirmation round 1 complete — all six PASS WITH CONDITIONS (`R3-070-01`/`AR3-070-01`/`SEC-070-03`/`TR3-070-01`/`F-06` MEDIUM; `BD-070-04` LOW) only on shared record-only tracker §6.1 row stale pending/outcome detail and architecture-reviewer stale execution-record line 151 observation, corrected with no AGL/final-checks/agent/governance/application changes; final focused confirmation round 2 (2026-12-26) complete — all six specialists **PASS**, no remaining findings, all conditions resolved. Founder approval: seven-component AGL layout adopted as governance/coordination documentation over the ten existing read-only specialist subagents; `AGL-D01`–`AGL-D04`, `AGL-D06`, `AGL-D08` approved; `AGL-D05` (agent-file normalisation) and `AGL-D07` (tooling/CI) deferred; `AGL-D09` unchanged; reviewed AGL files/final-checks unchanged; approval records synchronized; task `COMPLETED`; no AGL implementation/rollout/tooling/agent normalisation authorised; existing `[OPEN]` decisions/AI scope unchanged; no other task started automatically; no commit/push performed.

`EP-04-071` is `COMPLETED` (2026-12-26; Agent Governance Layer static validation tooling and CI; founder approval `FOUNDER-EP-04-071-2026-12-26` recorded 2026-12-26): founder scope direction in session 2026-12-26 authorised implementation of deferred `AGL-D07` static validation tooling + CI under new `EP-04-071`, update of five AGL documents to Founder-approved baseline status/version, and staging of required baseline/governance/evidence inputs (no commit/push); allocated EP-04 Stage H (block 070–079); task document and initial execution record prepared before implementation; hardened read-only static validator `scripts/check-agent-governance.mjs` (`pnpm agents:check`, `--root` fixture support, strict duplicate/unknown/permissions-block and symlink checks, redacted errors, Status-row marker check), package/verify/CI lint-job wiring, eight seeded fail-before/pass-after proofs in `scripts/test-ci-gates.mjs`, and five AGL documents updated to Founder-approved baseline status/version with `AGL-D07` notes complete; all six selected specialists (`code-reviewer`, `architecture-reviewer`, `security-auditor`, `test-reviewer` mandatory plus additional `devops-platform-engineer` and `ai-systems-reviewer` under §17) completed initial, second, focused confirmation round 1 and final focused confirmation round 2 independent reviews (initial: `code-reviewer` PASS; `architecture-reviewer`/`security-auditor` PASS WITH CONDITIONS; `test-reviewer` PASS; `devops-platform-engineer` initial FAIL with blocking untracked-CI-input finding later resolved via founder-authorised staging; `ai-systems-reviewer` PASS; second: `code-reviewer`/`architecture-reviewer`/`security-auditor` PASS WITH CONDITIONS on shared record-only §5 cells corrected, `test-reviewer` PASS, `devops-platform-engineer` PASS, `ai-systems-reviewer` PASS with AI2-071-01 LOW same cells corrected; focused round 1: all six PASS WITH CONDITIONS only on shared record-only execution-record §9 and overview line 19 wording, corrected; final round 2: all six **PASS**, no findings/conditions); all confirmed findings remediated/handled including founder-authorised `git add` staging of required baseline/governance/evidence inputs (no commit/push) and overview count 39→40; refreshed final-tree checks PASS (`EP-04-071-final-checks.txt` 2026-12-26T06:00:42+01:00: agents:check PASS, test:gates 41/41, docs:check 5 plans/159 IDs, format/lint/typecheck/boundaries/secrets, plan diff-check clean); ten existing agent hashes unchanged; founder decision report prepared and presented; founder approval `FOUNDER-EP-04-071-2026-12-26` recorded 2026-12-26; task `COMPLETED`; approval records synchronized; reviewed implementation/AGL/evidence content unchanged; approval does not authorise `AGL-D05`/`AGL-D09`, runtime/new agent, commit/push or another task; `AGL-D05` agent-file normalisation and `AGL-D09` normative amendments remain deferred/unchanged; no existing agents/Protocol/AGENTS/standards/templates/application changes; concurrent `EP-04-054` and external package/script/CI changes preserved.

`EP-04-054` is `COMPLETED` (started 2026-12-25; final second-review remediation/verification 2026-12-26; founder approval 2026-12-26 `FOUNDER-EP-04-054-2026-12-26`): started under protocol v1.1; all four specialists selected per §17 and recorded in the task document §14/execution record §5/tracker §6.1; advisory planning consultations completed with `architecture-reviewer`, `security-auditor` and `test-reviewer`; implementation complete (shared `src/components/commerce` UI, new rider delivery-detail route, seller rating aggregate, additive dialog focus containment, deterministic baseline 79 screens/237 PNGs, prior 96 PNGs hash-pinned/byte-identical, repeat captures 237/237 identical aggregate `be8b0a50…f4d` via `visual:identity` CI gate, seeded 1 px real-baseline clean/mutated proof 33/33 gates, full suite 223/40 files and 1950/247 tests, `test:slice` 57 total checks x 3 widths = 171 (33 EP-04-specific + 24 pre-existing per width), slice visual diff 0, docs 158 IDs); all four initial independent specialist reviews complete (`code-reviewer` FAIL with CR-01 HIGH + CR-02–04 MEDIUM + CR-05–07 LOW, first attempt incomplete at step limit; `architecture-reviewer` PASS WITH CONDITIONS AR-01–03 MEDIUM/AR-04–05 LOW/AR-06–07 INFO; `security-auditor` PASS WITH CONDITIONS SEC-01 MEDIUM/SEC-02–03 LOW/SEC-04a–f LOW/INFO; `test-reviewer` PASS WITH CONDITIONS TR-01–07 MEDIUM/TR-08–12 LOW/INFO); consolidated remediation, attempt 1 second reviews (`test-reviewer` PASS WITH CONDITIONS TR2-01–04 LOW/TR2-05 INFO; other three incomplete with preliminary observations only) and fresh second-review round on `b725…64649` complete (all four PASS WITH CONDITIONS, new LOW/INFO only); new findings/conditions corrected and current developer verification PASS on digest `d1b8888f…5cbf5`; focused re-verification complete (`code-reviewer`/`security-auditor` PASS; `architecture-reviewer`/`test-reviewer` PASS WITH CONDITIONS limited to AR-01/AR-03 founder acceptance, recorded LOW residuals and corrected doc digest); final record-sync confirmation complete; founder approval received 2026-12-26 `FOUNDER-EP-04-054-2026-12-26` (completion approved; `AR-01` MEDIUM narrow commerce UI-module exception with scope: shared UI composition, generated-client orchestration and non-authoritative UI eligibility display; server authority retained; `AR-03` MEDIUM confirmation-code `deliveryId` SSE dependency with explicit status-aware failure-state UI added, no contract change; recorded `SEC-02`/`SEC-03`/`CR-07` LOW; baseline approval route confirmed via visible PR diff review; approval records synchronized across task document, execution record, tracker and phase overview); task marked `COMPLETED`; no claim of “secure” or “compliant”.
`EP-04-053` is `COMPLETED` (2026-12-25, founder approval `FOUNDER-EP-04-053-2026-12-25`):
implementation, initial/second-round/final-review remediation, developer verification, PostgreSQL
probes/integration (123 migrations; 8 files/29 tests), full suite (220 files passed/40 skipped;
1913 passed/247 skipped), 138-check browser verification (local mocked API fixtures), typecheck/lint/
boundaries/format/config/secrets/migrations/gates/docs/build and OpenAPI determinism complete; all
four specialists selected with planning consultations recorded; initial, second and final focused
verification reviews complete with no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM code-level findings;
founder decisions/acceptances recorded 2026-12-25 (deterministic derivation confirmed; single-key
drain runbook accepted; metadata-only image validation accepted with pre-production processor
requirement; shared-scope cache clear ratified; uniform G0-09 continuation confirmed; cap-exhausted
delivery residual accepted with ops/dispute policy before production); task document, execution
record, tracker and overview synchronized; no later task started automatically. Task statuses
change only through the tracker and an execution record.
