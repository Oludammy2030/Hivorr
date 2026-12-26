# EP-04 — Three-Party Commerce Orchestration Engine
## Engineering Phase Plan

**Planning basis:** `documents/Engineering-Execution/Engineering-Execution-Structure/ENGINEERING_EXECUTION_STRUCTURE.md` (approved 4 Nov 2026, §6.7), `documents/Context/AGENTS.md`, `ARCHITECTURE.md`, `Unified-Account-and-Activity-Permission-Matrix.md`, `Database-Migration-and-Supabase-Data-API-Rules.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`, `OWASP_APPLICATION_SECURITY_STANDARD.md`, `VISUAL-IDENTITY.md`, `Business-Development-Roadmap.md`, `VISION.md`, the signed `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-G5-CLOSURE.md`, and the founder decisions recorded for EP-04 entry on 2026-12-21 (§5.3).

> **Phase status verdict: `Not started`.** EP-03 exited through G5 on 2026-12-21 and its reusable foundations are available. The EP-04 entry decisions are recorded in §1.1 and §5.3 from the founder's explicit written answers of 2026-12-21: BD-D04 launch configuration (Buy, Sell, Errand, Provide logistics), shared logistics pool for errands, Mapbox behind a `GeoProvider` port, logistics-lane SLA matching the trade lane, the multi-payee split financial rule, and the 48-hour auto-release/cancellation rule. EP-04 remains `Not started` until this plan is approved and `EP-04-001` records the signed entry record with the logistics-lane operating evidence/attestation and the task-level G0 decisions. No EP-04 task documents have been issued.
>
> **Repository observation.** EP-01 and EP-02 provide identity, capability engine, audit, RLS, transaction patterns, worker/outbox, verification lanes, KYC tier inputs, taxonomies, ledger, escrow accounts, limits, idempotency, payout-account binding, Paystack test-mode provider port, payer-matched deposits, reconciliation and visual baseline. EP-03 provides the two-party transaction engine, deterministic ranking input pattern, contract/milestone state machine, escrow funding/release, fee/earnings and reconciliation patterns, reviews, context-scoped messaging/notifications, services disputes, audit/RLS patterns and Client/Professional UI primitives. `market`, `errands` and `logistics` currently have empty module boundaries and no application tables or services. Staging runs against Paystack test mode; no real money has moved and production remains outside EP-04.

---

## 1. Phase definition

| Field | Detail |
| --- | --- |
| **Phase ID** | EP-04 |
| **Phase name** | Three-Party Commerce Orchestration Engine |
| **Roadmap phase served** | Phase 1 → 2 — anchor cluster launch to depth and repeat behaviour |
| **Phase priority** | High — increases transaction frequency and addressable market |
| **Phase status** | `Not started` — entry decisions recorded 2026-12-21; plan approval and EP-04-001 entry record pending |
| **Entry gate** | EP-03 exit; map/geo provider decided (`ARCHITECTURE.md` §16.4 #18); logistics verification lane operating; BD-D04 naming commerce and errand in the launch configuration; split arithmetic specified and signed off as a financial rule |
| **Exit gate** | Buy: order → payment → dispatch → delivery → split → settlement reconciles to the ledger, with platform fee, seller payout and rider payout each proven by invariant tests. Errand: create → match → complete → settle, with the same evidence. Cancellation and refund paths return the ledger to balance. A rider without an `APPROVED` logistics lane cannot see or accept a dispatch. |
| **Evidence of completion** | E2E runs for Buy and Errand on staging; split invariant report; reconciliation statement for a multi-payee order/errand; deny-path tests for seller and logistics lanes; dispatch eligibility tests; visual regression pass for every touched screen |
| **Closure authority** | Founder, on the architect's recommendation, through G5 |
| **Duration** | Not estimated. A phase is a gate, not a date (ED-01). |
| **Production release** | Out of scope. EP-04 exits on staging; G4 is a later decision. |

### 1.1 Entry gate status at planning

| Condition | Status at planning | Evidence / remaining action |
| --- | --- | --- |
| EP-03 exit through G5 | **Met** | `EP-03-G5-CLOSURE.md` signed 2026-12-21; EP-03 `Closed` through G5; C24 met; C18/C19 partial accepted as disclosed with conditions |
| Map and geo provider decided | **Decided 2026-12-21** | Founder decision D-04-03: Mapbox behind the platform `GeoProvider` port; routing optimisation deferred to EP-05 |
| Logistics verification lane operating | **SLA decided 2026-12-21; operating evidence pending EP-04-001** | Founder decision D-04-04: same as trade lane — median submission-to-decision ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours); founder attestation and staging timing evidence to be recorded at EP-04-001 |
| BD-D04 launch configuration naming commerce and errand | **Decided 2026-12-21** | Founder decision D-04-01: Buy (`market.buy`), Sell (`market.sell`), Errand (`errands.request`) and Provide logistics (`logistics.provide`) in EP-04 scope and launch configuration; Hire/Offer remain live from EP-03 |
| Split arithmetic specified and signed off as a financial rule | **Decided 2026-12-21** | Founder decision D-04-05: multi-payee split rule in §5.3; NGN only; seller commission 0% during the two-quarter launch period then 5%; delivery/errand fee formula from effective-dated configuration; rider 80% / platform delivery margin 20%; sum invariant; KYC-gated payees |
| Release, auto-release and cancellation rule | **Decided 2026-12-21** | Founder decision D-04-06: buyer/requester confirmation or 48-hour auto-release after delivered/complete; disputes while held; cancellation before dispatch full refund; after dispatch via dispute; dual control for partial/full refunds |
| Errand supply model | **Decided 2026-12-21** | Founder decision D-04-02: shared logistics request pool; logistics-approved providers serve delivery and errand requests; no separate errand provider lane |
| Plan approval and entry record | **Pending** | Plan approval and `EP-04-001` signed entry record; task-level G0 decisions recorded there |

---

## 2. Phase objective and business capability

### 2.1 Phase objective

Build the orchestration engine that coordinates **buyer, seller and rider** in one flow, settles **multiple payees from one payment**, and adds **Errand** on the same request and dispatch substrate. EP-04 delivers the Local Market storefront, product catalogue, cart, checkout, order and fulfilment workflow; seller-lane enforcement on publishing and stock; geo-radius broadcast dispatch with logistics-lane enforcement before any dispatch is visible; the shared errand/logistics request pool; the errand create → match → track → complete flow; real-time delivery tracking; multi-stop delivery within one order; multi-payee split settlement to seller, rider and platform fee with every payee KYC-gated; cancellation, refund and dispute paths; buyer/seller/rider ratings; merchant analytics and rider performance tracking; and the Buy, Sell, Errand and Logistics provider surfaces.

EP-04 is the point where multi-party settlement is added on top of the EP-03 two-party escrow model. A failure here must be a splitting or dispatch defect, not a payment-foundation defect: the phase consumes the EP-02 ledger/escrow and the EP-03 transaction, review, messaging and audit patterns rather than rebuilding them.

### 2.2 Business capability enabled

EP-04 enables the **Phase 1 → 2 commerce and physical-movement capability** for four activities:

- **Buy (Local Market)** — a buyer browses stores and products, manages a cart, checks out, tracks an order and delivery, confirms completion, rates the seller and rider, and has refund/cancellation protection.
- **Sell (Seller)** — a seller-lane-approved account manages a store, product drafts, publishing, stock, orders, fulfilment, invoices, sales analysis and earnings.
- **Errand (Errand requester)** — a requester creates, reviews, submits and tracks an errand, matches a logistics-approved provider, confirms completion, and settles through the same split substrate.
- **Provide logistics (Logistics provider)** — a logistics-lane-approved provider with KYC tier_1+ and a verified payout destination browses the shared request pool, accepts dispatch, progresses delivery legs, records proof of delivery, tracks earnings and performance.

**Trust proposition:** seller and logistics lanes gate supply; KYC gates payees and withdrawals; one buyer payment is held and split atomically; delivery tracking and proof of delivery make fulfilment accountable; ratings and performance signals make repeat behaviour legible.

**Financial integrity:** NGN only; money moves only through the EP-02 ledger and escrow structure; split arithmetic is server-computed from effective-dated configuration; missing or ambiguous configuration denies; every split, refund and reversal is balanced, idempotent, reconciled and attributable to its activity.

**Operational governance:** commerce and errand disputes reuse the admin case/evidence/approval spine, dual control and audit; no second admin model; no staff approval for ordinary buyer/seller/rider actions.

**Platform reuse:** one unified account across all six activities; `market.buy`, `market.sell`, `errands.request` and `logistics.provide` are activity capabilities; Seller, Buyer, Errand requester and Logistics provider are derived roles, not account types; one shared wallet, one inbox and one identity.

EP-04 does **not** enable advanced routing optimisation or fleet capacity planning (EP-05), an external logistics-as-a-service API (EP-05), subscriptions or promoted placement, AI assistance, multi-currency/FX, lending/credit/crypto, or restaurant dining coordination.

---

## 3. Engineering objectives

1. **Three-party invariant.** Every Buy order and Errand has exactly one buyer/requester, one seller/provider-payee and one rider (logistics provider) — three distinct accounts — with one buyer payment split to seller payout, rider payout and platform fee. No multi-seller, multi-rider or extra payee exists in EP-04.
2. **Seller and logistics lanes gate supply.** A seller with `market.sell` active but no seller-lane approval may open the Seller dashboard and create drafts but cannot publish products, receive orders or receive earnings. A logistics provider with `logistics.provide` active but no approved identity/logistics lane and KYC tier_1+ cannot see or accept a dispatch or receive earnings.
3. **No self-dealing.** An account cannot buy from its own store, cannot accept its own errand request, and cannot occupy two of the three roles on the same order/errand. Ownership and participant checks run inside the transaction and in RLS where applicable.
4. **Deterministic dispatch and pricing.** Dispatch eligibility, radius ordering and fee calculation use documented, server-controlled inputs and tie-breakers. No client-supplied score, weight, fee, distance, eligibility or amount authority is trusted; no AI is used.
5. **Geo is a platform capability.** Geocoding, distance and radius queries live in the `platform` module behind a `GeoProvider` port; Mapbox is the selected adapter. Errands and logistics consume the port and never call the provider directly.
6. **Shared request pool, separate capability namespaces.** Errand requests and delivery requests share one request pool and dispatch substrate, while `errands.request` (requester) and `logistics.provide` (provider) remain distinct capability namespaces.
7. **Commerce state machines are constrained.** Cart, order, order item, fulfilment, dispatch, delivery leg, errand request and assignment transitions are validated in the service layer, constrained in the database, audited in the same transaction and readable only by their parties or scoped admin.
8. **Delivery is tracked and provable.** Delivery legs, staged progression, tracking events, multi-stop stops and proof-of-delivery evidence are stored and projected safely; proof of delivery uses private storage, scanning where applicable and audited signed reads.
9. **Multi-payee split is exact.** Gross, seller commission, delivery fee, rider payout, platform delivery margin and platform fee are server-computed in integer minor units from effective-dated configuration; half-up rounding applies per component; `sellerPayout + riderPayout + platformFee = buyerPayment`; missing/ambiguous configuration denies; no client calculation.
10. **Escrow and ledger are reused.** One buyer payment is held through the EP-02 ledger/escrow structure and released to seller, rider and platform fee atomically; refunds and reversals unwind the split without half-posted state; reconciliation shows escrow in, payouts out and platform fee.
11. **KYC gates payees.** Seller and rider payees require active lane, approved identity/logistics lane, KYC tier_1+ and a verified bound payout destination; `tier_0` receives nothing and cannot withdraw; payouts reuse the EP-02 wallet/payout path.
12. **Release, cancellation and disputes follow the recorded rule.** Buyer/requester confirmation releases immediately; otherwise 48-hour auto-release after delivered/complete when no dispute is open; cancellation before dispatch returns a full refund; post-dispatch cancellation is via dispute; partial/full refunds require dual control; no payout before completion or auto-release.
13. **Ratings and performance are server-computed.** Buyer/seller/rider ratings are accepted only after completion, bounded, immutable and moderated under recorded rules; merchant analytics and rider performance are derived from server records and ledger data, not client calculations.
14. **Messaging and notifications are context-scoped and idempotent.** Order, errand and delivery threads are participant-only; attachments are private and scanned; notifications are versioned, idempotent, PII-free and delivered through the outbox/worker seam.
15. **Audit and RLS are complete.** Every EP-04 mutation on the audit list emits an in-transaction event with actor, target, before/after summary, reason where required and correlation ID; every new table has forced RLS, one policy per operation and allow/deny probes.
16. **Visual identity survives.** Buy, Sell, Errand and Logistics provider surfaces use the prototype shells, navigation, approved tokens and primitives at 375 / 768 / 1280; no new visual language; `src/app/App.tsx` is never edited.
17. **Evidence rule.** No roadmap item moves above `Not started` without a linked artefact; a phase is not complete because its tasks are complete; staging proof, review and founder G5 close the phase.

---

## 4. Technical goals

| ID | Technical goal | Measure |
| --- | --- | --- |
| **TG-01** | Three-party invariant | Service and database tests reject self-dealing, a fourth party and any second seller/rider payee; every order/errand has exactly one buyer/requester, seller/provider and rider. |
| **TG-02** | Seller-lane gate | A `market.sell` account without seller-lane approval can draft but cannot publish, receive orders or receive earnings; the deny is proven in service tests and RLS where applicable. |
| **TG-03** | Logistics-lane and dispatch gate | A provider without active `logistics.provide`, approved identity/logistics lane, KYC tier_1+ or verified payout destination cannot see or accept a dispatch; the deny is proven in service, DB probes and staging E2E. |
| **TG-04** | Deterministic dispatch | Given the same server inputs, radius ordering and assignment produce the same deterministic order; no client score/weight/eligibility or AI changes it. |
| **TG-05** | Geo provider port | `platform` exposes geocoding, distance and radius queries through `GeoProvider`; Mapbox adapter is the selected implementation; feature modules do not call the provider directly; tests use a deterministic fake. |
| **TG-06** | Shared request pool and errand flow | Errand and delivery requests share the request pool with separate `errands.request` and `logistics.provide` namespaces; errand create → review → submit → match → track → complete works with deny tests. |
| **TG-07** | Commerce state machines | Cart, order, order item, fulfilment and delivery transitions are validated by state machines and database constraints; illegal transitions fail. |
| **TG-08** | Delivery and tracking | Delivery legs, multi-stop stops, tracking events and proof of delivery are stored and readable only by parties/scoped admin; real-time tracking resumes from a cursor. |
| **TG-09** | Split arithmetic correctness | Gross, seller commission, delivery fee, rider payout, platform delivery margin and platform fee are server-computed from effective-dated configuration; half-up rounding is property-tested; sum invariant holds; missing/ambiguous configuration denies. |
| **TG-10** | Escrow and reconciliation | Buyer payment posts balanced idempotent ledger entries; split release posts to seller wallet, rider wallet and platform fee; reconciliation shows escrow in, seller/rider payout out and platform fee; refunds return ledger to balance. |
| **TG-11** | Fee configuration fail-closed | Seller commission, delivery fee formula parameters and rider/platform shares are effective-dated configuration rows; no rate/formula is hard-coded or seeded in code; missing/ambiguous configuration denies. |
| **TG-12** | KYC-gated payees and withdrawals | Seller and rider payees require active lane, approved verification, KYC tier_1+ and bound verified destination; `tier_0` receives nothing and cannot withdraw. |
| **TG-13** | Cancellation, refund and auto-release | Pre-dispatch cancellation returns full refund; 48-hour auto-release runs after delivered/complete if no dispute; disputes block release; partial/full refunds execute atomically with dual control. |
| **TG-14** | Ratings and performance | Ratings are accepted only after completion and are bounded/immutable/moderated; merchant sales analytics and rider performance are server-derived and match ledger/order records. |
| **TG-15** | Messaging and notifications | Order/errand/delivery threads are participant-only; attachments private/scanned; outbox replay produces one notification/delivery; templates are versioned; no PII in logs/errors. |
| **TG-16** | Audit completeness | Every EP-04 mutation on the audit list emits an in-transaction event with actor, target, before/after summary, reason where required and correlation ID; missing events fail a test. |
| **TG-17** | RLS fails closed | Every new `market`, `errands`, `logistics` and EP-04 `platform`/`messaging` table has forced RLS, one policy per operation and allow/deny probes. |
| **TG-18** | No out-of-scope flow | Route manifest, import boundaries and tests prove EP-04 added no advanced routing optimisation, fleet capacity planning, external logistics API, subscriptions, promoted placement, AI, multi-currency or non-commerce vertical. |
| **TG-19** | Staging proof | The full Buy and Errand cycles and every deny path run against the deployed staging digest with Paystack test mode and Mapbox adapter test configuration, not a local build. |
| **TG-20** | Visual fidelity and honest gates | Buy/Sell/Errand/Logistics screens match the prototype at 375 / 768 / 1280; typecheck, lint, tests, contract, migration, RLS, visual, dependency and secret gates are blocking and proven to fail when seeded. |

---

## 5. Scope guard

### 5.1 In scope

- **Local Market (`market`)** — stores, products, taxonomy bindings, product media, inventory, carts, cart items, orders, order items, fulfilments, seller order operations, invoices/references, merchant sales analytics and buyer/seller/rider ratings.
- **Errands (`errands`)** — errand requests, request statuses, shared request-pool projection, requester create/review/submit/cancel/track/complete flow.
- **Logistics (`logistics`)** — provider profile, service area, transport type, availability, dispatch pool, assignment, delivery legs, multi-stop stops, tracking events, proof of delivery, rider performance and earnings.
- **Geo (`platform`)** — geocoding, distance and radius query capability behind `GeoProvider`, with the Mapbox adapter and a deterministic test fake.
- **Finance integration** — one buyer payment held and split through the EP-02 ledger/escrow accounts to seller payout, rider payout and platform fee; effective-dated fee configuration; seller/rider earnings; cancellation, refund, reversal, 48-hour auto-release and reconciliation visibility. EP-04 consumes `finance` through public interfaces; it does not rebuild the ledger or provider port.
- **Control and governance integration** — commerce/errand disputes, evidence links, approvals/dual control and audit access through the existing admin/CP spine; no second admin model.
- **Messaging and notifications** — order, errand and delivery context threads; order/errand/delivery notification events through the existing outbox/worker and template seam.
- **Frontend** — Local Market (Buy), Seller, Errand requester and Logistics provider surfaces plus shared order/errand/delivery/rating/dispute UI using the prototype shells, approved tokens and primitives; responsive visual regression.
- **Staging and evidence** — Buy and Errand E2E cycles, deny paths, multi-payee reconciliation statement, split invariant report, visual regression, phase review and G5 closure record.

### 5.2 Out of scope — EP-04 must not build these

- Advanced routing optimisation, fleet capacity planning, delivery-time optimisation, demand forecasting/surge, provider incentive optimisation or external logistics-as-a-service API — EP-05 scope.
- Restaurant dining coordination, airtime/data/utilities/subscription verticals, financial products or other future service categories.
- AI ranking, AI matching, AI pricing, AI moderation, AI assistance, automated decisions or any model call.
- Subscriptions, promoted placement, paid visibility or advertising.
- Multi-currency conversion or FX; only NGN is enabled.
- Lending, credit, crypto, digital assets or stored value beyond the approved EP-02 wallet/ledger model.
- Rebuilding EP-01 identity/capability/audit/RLS/worker/outbox/design system, EP-02 verification/KYC/evidence/taxonomy/ledger/wallet/payout/provider/reconciliation, EP-03 services engine/reviews/messaging/notifications patterns, or the Control Portal case/evidence/approval spine. Those are consumed as dependencies.
- VFD or any new payment provider. VFD is retired; Paystack is the sole active provider.
- Production deployment or G4.
- Any edit to `src/app/App.tsx`, `VISUAL-IDENTITY.md`, the permission matrix, the database rules or `ARCHITECTURE.md`.

### 5.3 Founder decisions recorded for EP-04 entry (2026-12-21)

These decisions were given by the founder in the planning session on 2026-12-21. They are recorded here for `EP-04-001` to transcribe into the signed entry record; they do not themselves open EP-04.

| ID | Decision | Recorded decision |
| --- | --- | --- |
| **D-04-01** | BD-D04 launch configuration | **All four in EP-04 scope and launch configuration:** Buy (`market.buy`), Sell (`market.sell`), Errand (`errands.request`) and Provide logistics (`logistics.provide`). Hire/Offer remain live from EP-03. Launch currency is NGN only; no multi-currency or FX. |
| **D-04-02** | Errand supply model | **Shared logistics request pool.** Logistics-approved providers serve both delivery and errand requests; requester uses `errands.request`, provider uses `logistics.provide` plus approved identity/logistics lane and KYC tier_1+; no self-accept; no separate errand-only provider lane. |
| **D-04-03** | Map / geo provider | **Mapbox** behind the platform `GeoProvider` port for geocoding, distance/radius queries and static map. Routing optimisation is deferred to EP-05; feature modules never call Mapbox directly; CI uses a deterministic fake adapter. |
| **D-04-04** | Logistics verification lane SLA | **Same as the trade lane:** median submission-to-decision ≤ 1 business day; 90th percentile ≤ 3 business days (WAT business hours). Founder attestation and staging timing evidence are recorded at EP-04-001. |
| **D-04-05** | Multi-payee split financial rule | **Founder-approved rule:** NGN only; `buyerPayment = itemSubtotal + deliveryFee`; `sellerCommission = roundHalfUp(itemSubtotal × sellerCommissionBps / 10000)` with 0 bps during the two-quarter launch zero-commission period then 500 bps (5%) from effective-dated configuration; `sellerPayout = itemSubtotal − sellerCommission`; `deliveryFee` from day one using an effective-dated distance/weight formula (`baseFee + max(0, ceil(distanceKm − includedKm)) × perKmFee + max(0, ceil(weightKg − includedKg)) × perKgFee`); `riderPayout = roundHalfUp(deliveryFee × 8000 / 10000)` (80%); `platformDeliveryMargin = deliveryFee − riderPayout` (20%); `platformFee = sellerCommission + platformDeliveryMargin`; invariant `sellerPayout + riderPayout + platformFee = buyerPayment`. Errand uses the same delivery/errand fee formula and split. Integer minor units (kobo), half-up per component, no floating point, no buyer-side fee, no code defaults; missing/ambiguous configuration denies. Seller and rider payees require active lane, approved verification, KYC tier_1+ and a verified bound payout destination; `tier_0` receives nothing. |
| **D-04-06** | Release, auto-release and cancellation | **48-hour auto-release:** buyer/requester confirmation releases immediately; otherwise auto-release 48 hours after delivered/complete if no dispute is open. Disputes may open while escrow is held; cancellation before dispatch gives a full refund; cancellation after dispatch is only through a dispute; partial/full refunds and dispute outcomes require dual control; no seller or rider payout occurs before completion or auto-release; refunds/reversals unwind the split atomically. |
| **D-04-07** | Three-party boundary | Exactly one buyer/requester, one seller/provider-payee and one rider/logistics provider per order/errand, all distinct accounts; one buyer payment; no fourth party or extra payee; no self-dealing; seller and rider payees are KYC-gated. |
| **D-04-08** | Currency | NGN only; no multi-currency display, conversion or FX. |

### 5.4 Scope interpretations to confirm at G0

Recorded rather than resolved silently:

1. **Rating/review semantics for commerce and errands.** EP-03 G0-04 recorded double-blind review semantics for completed services engagements. EP-04-001 must confirm the equivalent rules for buyer/seller and requester/rider ratings (scale, timing, reveal, responses, moderation, whether rider ratings are double-blind or post-delivery only) before `EP-04-040` is ready.
2. **Fee configuration values and effective dates.** D-04-05 fixes the arithmetic and the 5% seller rate after the two-quarter zero-commission period; exact `baseFee`, `includedKm`, `perKmFee`, `includedKg`, `perKgFee`, rider share and effective dates are operator-seeded effective-dated rows, not code defaults. Staging seeds synthetic rows for test-mode E2E only.
3. **Proof-of-delivery evidence and retention.** Proof of delivery uses `private-documents` with scanning and audited signed reads; retention remains retain-and-hold until G0-08 is decided by counsel. EP-04-001 records the media rules (photo/signature/note) and whether delivery photos are mandatory.
4. **Multi-stop semantics.** Multi-stop delivery within one order means one buyer payment and one rider assignment with ordered stops and per-stop completion; no multi-seller or multi-payee split per stop is introduced in EP-04.
5. **Tracking data minimisation.** Location/tracking events expose only what the parties need for the active order/errand/delivery; exact addresses and contact details are not exposed in public projections, logs, notifications or analytics. Retention and precision are recorded at G0.
6. **Carried EP-03 residuals and decisions.** C18 runtime RLS-role condition, C19 visual confirmation, M-07 dependency renewal/patch, M-01–M-11/L-01–L-13 residuals, M-02/M-03/EP-02-044 carry-overs, and R1/R2 counsel items remain recorded carry-overs; EP-04 must not assume they are fixed.
7. **Mapbox cost/configuration and key management.** Mapbox API key is an environment secret; no key in client bundles or logs; staging uses test-mode/limited configuration; provider outage fails closed for dispatch radius while existing orders remain readable. EP-04-001 records the exact configuration contract.
8. **Business-backed stores.** A business store uses the verified `profile.businesses` profile and authorised representative, consistent with business-backed jobs; a business is not a second account, wallet or login.
9. **Activity deactivation with open obligations.** Existing orders/errands/deliveries remain completable; deactivation blocks new work but does not cancel open obligations (matrix §12.5).
10. **Cancellation edge cases.** EP-04-001 records the exact boundary for “before dispatch” versus “after dispatch” (order accepted/paid but no rider assigned; rider assigned; rider picked up; delivered) so the full-refund path and dispute path are deterministic.

---

## 6. Required systems, modules and components

### 6.1 Systems

| System | Responsibility in EP-04 |
| --- | --- |
| **API** | Commerce storefront/cart/checkout/order endpoints; seller product/inventory/order/analytics endpoints; errand requester endpoints; logistics provider/request-pool/dispatch/delivery endpoints; geo query endpoints; rating/analytics endpoints; capability enforcement inside transactions; OpenAPI contract. |
| **Worker** | Outbox consumers for notifications, 48-hour auto-release, dispatch timeouts/reassignment hints, tracking/status events, payment/refund reconciliation follow-up and evidence scanning. |
| **PostgreSQL** | New `market`, `errands` and `logistics` schemas; EP-04 tables, RLS, grants, constraints and migrations; public interfaces to `platform`, `profile`, `identity`, `finance`, `messaging` and `admin`; no cross-schema feature joins. |
| **Geo / Mapbox** | Platform `GeoProvider` adapter for geocoding, distance/radius and static map; deterministic test fake; provider key in secret store only. |
| **Private/public object storage (R2)** | `public-media` for product/store images; `private-documents` for proof of delivery and dispute evidence; signed short-lived reads and audit. |
| **Paystack (sole active provider)** | Test-mode sandbox funding/payout integration inherited from EP-02; no new provider and no VFD. |
| **`control.` / `staff.`** | Commerce/errand dispute review, approvals/dual control, dispatch exceptions and audit views through the existing admin/CP spine. |
| **`web`** | Local Market (Buy), Seller, Errand requester and Logistics provider surfaces; shared wallet/earnings, messaging, notifications, ratings and tracking. |
| **Secret store** | Existing deployment secrets plus the Mapbox API key; no secret in client bundles, logs or repository. |
| **Observability** | Correlation IDs, redaction, outbox/queue health, dispatch/assignment health, auto-release monitoring, notification delivery metrics, geo provider error metrics. |
| **CI** | Typecheck, lint, tests, contract diff, migration lint, RLS tests, secret/dependency scanning, visual regression, seeded failure proofs. |

### 6.2 Modules and disposition

| # | Module | Schema | EP-04 disposition |
| --- | --- | --- | --- |
| 1 | Identity & Authentication | `identity` | **Consumed.** Sessions, grants, audiences, account identity. EP-04 does not rebuild auth. |
| 2 | Profiles & Verification | `profile` | **Consumed.** KYC tier, legal name, business profile, seller/logistics/identity verification lanes. EP-04 does not rebuild verification. |
| 3 | Local Market | `market` | **Implemented.** Stores, products, taxonomy bindings, media, inventory, carts, orders, order items, fulfilments, ratings/analytics read models. |
| 4 | Professional Services | `services` | **Consumed.** Reuses deterministic ranking pattern, transaction state-machine, reviews, dispute and earnings patterns; EP-04 does not rebuild services. |
| 5 | Errands | `errands` | **Implemented.** Errand requests, requester workflow, shared request-pool projection and statuses. |
| 6 | Logistics | `logistics` | **Implemented.** Provider profile/availability, dispatch pool, assignments, delivery legs, stops, tracking events, proof of delivery, rider performance. |
| 7 | Wallet & Financial Operations | `finance` | **Consumed and integrated through public interfaces.** Ledger postings, escrow accounts, multi-payee split, fees, earnings, refunds, wallet withdrawal and reconciliation; no ledger rewrite. |
| 8 | Messaging & Notifications | `messaging` | **Extended.** Context types for order, errand and delivery; order/errand/delivery notification templates and outbox handlers; existing thread/message/attachment controls reused. |
| 9 | Administration & Governance | `admin` | **Consumed/extended through CP.** Commerce/errand dispute cases, evidence linkage, approvals/dual control and audit read models. |
| 10 | Shared Platform Services | `platform` | **Consumed/extended.** Taxonomy read contracts, reference numbers, idempotency, audit, outbox, storage seams and the new `GeoProvider` capability. |
| — | Provider integration | `integrations/mapbox` | **Implemented.** Mapbox adapter behind `GeoProvider`; no direct feature-module calls. |
| — | Frontend | `web`, `control` | **Implemented.** Buy, Sell, Errand and Logistics provider surfaces in `web`; dispute/control surfaces through the existing CP shell. |

### 6.3 Key components

- Commerce schema, state machines and RLS policies.
- Store/profile, product catalogue, taxonomy bindings, product media and inventory service.
- Cart, checkout, order and fulfilment service with server-derived totals and idempotency.
- Platform geo capability and Mapbox adapter with deterministic test fake.
- Errand request service and shared request-pool projection.
- Logistics provider profile, availability, dispatch eligibility and geo-radius broadcast assignment service.
- Delivery leg, multi-stop, tracking event and proof-of-delivery service.
- Multi-party split arithmetic pure engine and effective-dated fee configuration service.
- Escrow funding, split release, refund/reversal and 48-hour auto-release worker.
- Seller/rider earnings projection and KYC-gated withdrawal integration.
- Commerce/errand dispute adapter over the admin case/approval spine.
- Buyer/seller/rider rating service and merchant analytics/rider performance read models.
- Order/errand/delivery messaging and notification handlers.
- Commerce/errand audit emitters and traceability links.
- Buy, Sell, Errand and Logistics provider UI surfaces, tracking and financial-action dialogs.

### 6.4 Test stack

Vitest unit and property-based tests; PostgreSQL 17 migration, constraint, RLS and ledger integration probes; contract tests for OpenAPI and capability vocabulary; split-arithmetic property and boundary tests; dispatch race/concurrency tests; Playwright E2E for the Buy and Errand cycles and deny paths; visual regression at 375 / 768 / 1280; seeded failing fixtures for every blocking gate.

---

## 7. Recommended engineering development order

No dates. Order is by dependency and by what produces evidence earliest.

| Stage | Work | Why this order |
| --- | --- | --- |
| **A — Entry, decisions and contracts** | EP-04-001 → 002 → 003 | Nothing starts until EP-03 exit is linked, the entry decisions are recorded and the shared vocabulary, dispatch inputs and split arithmetic are specified. |
| **B — Commerce, geo and request pool** | 010 → 011 → 012 → 013 → 014 → 015 | Schema and constraints come before catalogue, orders, geo, errands and logistics provider/pool foundations. |
| **C — Dispatch, delivery and tracking** | 020 → 021 → 022 → 023 → 024 | Dispatch needs the request pool, geo and order/errand foundations; delivery/tracking needs assignment; errand completion and seller fulfilment consume both. |
| **D — Multi-party split, fees, earnings and refunds** | 030 → 031 → 032 → 033 → 034 | Split settlement needs orders/errands and delivery completion; fees/earnings/refunds/disputes consume the split and ledger interfaces. |
| **E — Trust, messaging, notifications and analytics** | 040 → 041 → 042 → 043 | Ratings/analytics need completed transactions; messaging/notifications need the domain events and context entities. |
| **F — Frontend and visual regression** | 050 → 051 → 052 → 053 → 054 | UI waits for real contracts, server-computed values and deny semantics; visual regression closes every touched surface. |
| **G — Exit evidence and closure** | 060 → 061 → 062 → 063; 064 (financial-systems reviewer capability); 065 (database reviewer capability); 066 (DevOps platform engineer capability); 067 (AI systems reviewer capability); 068 (Product UX reviewer capability); 069 (Business Domain reviewer capability) | Evidence is produced by the running staging system, reviewed, then signed by the founder; 064, 065, 066, 067, 068 and 069 add the independent financial-systems, database, DevOps/platform, AI-systems, product-UX and business-domain review capabilities that support financial, integrity, operational, AI-assurance, usability/accessibility, business-rule and closure evidence. |
| **H — Agent governance** | 070 (Agent Governance Layer layout and draft baseline); 071 (AGL static validation tooling and CI) | Defines and adopts the documentation-only Agent Governance Layer layout over the ten existing read-only specialist subagents — registry, routing/overlap rules, review orchestration, permission controls, evidence/approval model, change control and conformance — then implements static read-only conformance validation and CI plus approved-baseline documentation updates, without modifying Protocol v1.1, `AGENTS.md`, standards, templates, existing agents or application code. |

### 7.1 Parallelism rules

- `EP-04-001` blocks every other package; no implementation starts while EP-04 is `Not started` or the entry record is unsigned.
- `EP-04-002` and `EP-04-003` may overlap after `001`; `EP-04-010` waits for both.
- After `010`, commerce catalogue (`011`), geo (`013`), errands (`014`) and logistics provider/pool (`015`) may overlap; cart/order (`012`) waits for `011` and contracts.
- Dispatch (`020`) waits for `012`, `013`, `014` and `015`; delivery (`021`), tracking (`022`), errand completion (`023`) and seller fulfilment (`024`) follow `020`.
- Split funding/settlement (`030`) waits for `012`, `020`, `021` and `023`; fee configuration/arithmetic (`031`) waits for `030` and the split rule; earnings (`032`), cancellation/refund (`033`) and disputes (`034`) follow the applicable decisions and ledger contract.
- Ratings (`040`), analytics (`041`), messaging (`042`) and notifications (`043`) may overlap after completion events exist; UI extraction may begin once API contracts are generated, but no screen is accepted before its deny states and server-computed values exist.
- Exactly one phase may be `In build`; EP-04 does not run alongside EP-05 or any other phase.

### 7.2 Critical path

`001 → 002 → 003 → 010 → 011 → 012 → 013 → 014 → 015 → 020 → 021 → 024 → 030 → 031 → 032 → 033 → 034 → 050 → 051 → 052 → 053 → 054 → 060 → 061 → 062 → 063`

Tracking (`022`), errand completion (`023`), ratings (`040`), analytics (`041`), messaging (`042`) and notifications (`043`) run off the critical path but are on the phase-exit path.

---

## 8. Dependencies

### 8.1 Internal dependencies

| Dependency | Effect |
| --- | --- |
| **EP-03 G5 closure** | Hard prerequisite. `EP-03-G5-CLOSURE.md` signed 2026-12-21; EP-03 `Closed` through G5; C18/C19 partial accepted with conditions. EP-04-001 links the closure and its evidence index. |
| **EP-03 two-party transaction engine** | Consumed for deterministic ranking input pattern, contract/milestone state machine, escrow funding/release, fee/earnings and reconciliation patterns, review semantics, context-scoped messaging/notifications, services dispute integration, audit/RLS and UI primitives. |
| **EP-02 ledger, escrow accounts, limits, idempotency and provider port** | Consumed for buyer payment hold, multi-payee split, refunds/reversals, earnings and withdrawals. Paystack is the sole active provider; VFD is retired. |
| **EP-02 verification, KYC, evidence and control review** | Consumed for seller/logistics lane checks, tier inputs, private proof-of-delivery/dispute evidence and dual control. EP-04 does not rebuild them. |
| **EP-02 wallet, payout accounts and reconciliation** | Consumed for seller/rider earnings and KYC-gated withdrawal; `tier_0` remains blocked and payout destination rules remain in force. |
| **EP-02 taxonomy, audit, RLS and outbox patterns** | Consumed for product taxonomy bindings, in-transaction audit, deny-by-default policies and notifications. |
| **EP-01 identity, capability engine, worker, outbox, design system and visual baseline** | Consumed for sessions, capabilities, worker delivery and UI tokens/shells. |
| **CP-002 / CP-003 / CP-005 / CP-006 / CP-012** | Admin authorisation, capability context, audit contract, admin schema and role administration. |
| **CP-016 / CP-017 / CP-019 / CP-020** | Case spine, evidence, review and approvals for commerce/errand disputes and high-risk actions. |
| **EP-03 carry-overs** | C18 runtime RLS-role condition, C19 visual confirmation, M-07 dependency renewal/patch, M-01–M-11/L-01–L-13 residuals, M-02/M-03/EP-02-044 and R1/R2 counsel items remain recorded carry-overs. EP-04 must not assume they are fixed. |
| **Reviewer independence** | No independent second reviewer exists; `D-072-01` remains a recorded limitation. The founder's G5 signature remains the phase closure authority. |

### 8.2 External dependencies

| Dependency | Needed by | Status |
| --- | --- | --- |
| Mapbox provider adapter and API key | Geo queries, dispatch radius, static map | **Decided 2026-12-21** — Mapbox selected; key in secret store; staging test configuration; no key in client bundles |
| Paystack test mode | Staging funding, split payout integration and reconciliation | Active provider; staging verified in test mode; VFD retired |
| Cloudflare R2 buckets (`private-documents`, `public-media`) | Product media, proof of delivery, dispute evidence | Existing EP-02/EP-01 storage seams; private reads signed and audited |
| Transactional email/SMS providers | Notifications | Existing EP-01/EP-02 adapters and outbox seam; SMS vendor approval remains open |
| Cloudflare / Fly.io staging | E2E, visual and staging verification | Existing EP-01 topology; staging deployed |
| Counsel on consumer protection, dispute/refund terms, KYC/AML applicability and retention | Legal review, retention, consumer terms | **Open** — founder/counsel |
| Logistics verification lane operating evidence | Phase entry | **SLA recorded 2026-12-21**; attestation/staging timing evidence to be recorded at EP-04-001 |

### 8.3 Open decisions that block or shape EP-04

| Decision | Register | Effect |
| --- | --- | --- |
| Commerce/errand rating and review semantics | EP-04 entry / G0-04 pattern | EP-04-040 reveal, response, moderation and rider-rating rules |
| Fee configuration values and effective dates | D-04-05; BD-D02 | Operator-seeded delivery fee parameters, seller commission effective dates and rider share rows; no code defaults |
| Retention periods | `ARCHITECTURE.md` §16.4 #7; G0-08 | Proof-of-delivery, tracking, chat and dispute retention; retain-and-hold until decided |
| KYC/AML applicability | Standards §16 #25; G0-09 | No reporting path on assumption |
| Consumer-protection and refund/dispute terms | Roadmap BD-D03; counsel | Legal terms and refund policy; D-04-06 is an operational rule only |
| SMS vendor approval | EP-01/EP-02 carry-over | SMS remains unconfigured; email/in-app only |
| EP-03 residual carry-overs | `EP-03-G5-CLOSURE.md` §1.1/§4 | C18/C19, M-07, M-01–M-11/L-01–L-13 and R1/R2 remain recorded; EP-04 must not assume they are fixed |
| Business-backed stores | Matrix §7.1; EP-02 business profile | Business store uses verified business profile and authorised representative; no second account |
| Activity deactivation with open obligations | Matrix §12.5 | Open orders/errands remain completable; no new work |

---

## 9. Risks, assumptions and engineering considerations

### 9.1 Risks

| # | Risk | Impact | Mitigation | Owner |
| --- | --- | --- | --- | --- |
| R1 | **Entry decisions are open or unrecorded.** Plan approval, logistics-lane operating evidence or G0 interpretations are missing. | EP-04 cannot start or encodes assumptions. | EP-04-001 records each decision and attestation; dependent packages remain `Not started`; no implementation while the entry gate is unmet. | Founder / architect |
| R2 | **Split arithmetic or rounding defect.** Seller payout + rider payout + platform fee does not equal buyer payment or ledger does not balance. | Wrong money movement, reconciliation failure. | Pure split engine with property/boundary tests; integer minor units and half-up; sum invariant; balanced ledger entries; effective-dated config; missing config denies. | Architect |
| R3 | **Lane bypass or self-dealing.** Unapproved seller publishes, unapproved rider sees/accepts dispatch, or account occupies two roles. | Trust failure, fraud exposure. | Capability checks inside transaction; seller/logistics lane gates; no-self-dealing constraints in service and DB; RLS and deny tests. | Architect |
| R4 | **Dispatch race or over-assignment.** Two riders accept one request or a request is assigned twice. | Duplicate delivery, provider dispute. | Advisory locks/conditional assignment; unique active assignment constraint; concurrency tests; idempotent transitions. | Architect |
| R5 | **Geo provider outage, cost or data leak.** Mapbox unavailable, key exposed or address data overexposed. | Dispatch outage, cost or privacy harm. | `GeoProvider` port with deterministic fake; fail-closed dispatch radius; key in secret store; data minimisation; no provider calls from feature modules; logs redact addresses/coordinates. | Architect |
| R6 | **Client-supplied fee, distance or eligibility authority.** Client sends price, fee, distance, rider share or eligibility. | Manipulated prices or payouts. | Server computes distance, fee, split and eligibility from owned data; strict schemas reject unknown fields; no client calculation. | Architect |
| R7 | **Double release, refund or auto-release.** Retry/worker/race posts twice or releases before completion. | Ledger/escrow corruption. | Idempotency keys, row/advisory locks, unique constraints, 48-hour window check, dispute block, property/concurrency tests and reconciliation. | Architect |
| R8 | **Refund unwind fails across payees.** Partial/full refund leaves seller/rider/platform legs inconsistent. | Unreconciled balances. | Atomic multi-leg reversal entries; dual control; ledger invariant tests; reconciliation statement; fail-closed rollback. | Architect |
| R9 | **Auto-release worker starvation.** Persistently failing orders occupy the oldest batch (EP-03 M-01 pattern). | Eligible orders not released. | Filter ineligible payees before due query or persist retry/backoff/cursor; >batchSize starvation test. | Architect |
| R10 | **Suspended or tier_0 payee receives funds.** Eligibility checks miss account status or KYC tier. | Financial-control breach. | Active lane + identity/logistics approval + KYC tier_1+ + verified payout destination; carry EP-03 M-02; deny tests and staging evidence. | Architect |
| R11 | **RLS runtime role bypasses policies.** Staging API role has `rolbypassrls = true` (EP-03 C18). | Cross-account data exposure. | Explicit participant/owner filters in service; RLS as second line; platform-wide runtime-role review condition before production/G4. | Architect |
| R12 | **Tracking or proof-of-delivery data leaks.** Location, contact details or delivery photos exposed to non-parties or logs. | Privacy and safety harm. | Participant-only service/RLS; private bucket/signed reads/audit; data minimisation; SSE authorization; no PII in logs/notifications/analytics. | Architect |
| R13 | **Order/errand state explosion.** Too many states or unconstrained transitions. | Illegal transitions, support burden. | Explicit state machines and DB constraints; one active review/assignment rule; audited transitions; comprehensive deny tests. | Architect |
| R14 | **Frontend drift or client calculation.** New surfaces invent styles or calculate fees/earnings. | Visual and financial integrity failure. | Prototype shells/tokens/primitives; server-returned values; no client calculations; baseline at three widths; G0 composition for new screens. | Developer |
| R15 | **Scope creep into EP-05 or AI.** Routing optimisation, fleet planning, external API, AI or promoted placement enters EP-04. | Phase boundary collapse. | Out-of-scope list; module/route/import checks; no AI; no promoted placement; EP-05 entry gate separate. | Architect |
| R16 | **Carry-overs forgotten.** EP-03 C18/C19, M-07, M-01–M-11/L-01–L-13, M-02/M-03/EP-02-044 and R1/R2 remain open. | Production-readiness gaps. | Carry as recorded pre-production/G4 conditions; do not claim fixed; closure record records accepted/carried items. | Architect |
| R17 | **Staging test-mode evidence overread.** Paystack test mode, Mapbox test configuration or synthetic data treated as production proof. | False readiness claim. | Closure record states staging-only limits; no production/G4 claim; no real money; record test-mode provider and synthetic data. | Founder / architect |
| R18 | **Phase declared done without evidence.** Tasks complete without artefacts or staging proof. | Repeats v1 failure mode. | Evidence index; deny tests; split invariant report; staging E2E; review and founder G5. | Founder / architect |

### 9.2 Assumptions

1. EP-03 is closed through G5 on 2026-12-21; EP-04 starts only after EP-04-001 records its own entry gate.
2. Paystack is the sole active payment provider; staging uses test mode; VFD is retired and no VFD work is in scope.
3. Mapbox is the selected `GeoProvider` adapter; no production key is committed or placed in client bundles; CI uses a deterministic fake.
4. NGN is the only launch currency; no multi-currency or FX is built.
5. D-04-01 through D-04-08 are the approved entry decisions; any change is a founder decision recorded in the entry record or amendment log.
6. Seller commission is 0% during the two-quarter launch zero-commission period then 5% from effective-dated configuration; no code default.
7. Delivery/errand fee formula parameters, included distance/weight and rider share are effective-dated configuration; no code default; staging seeds synthetic test values only.
8. Every order/errand has three distinct accounts: buyer/requester, seller/provider-payee and rider; no fourth party or extra payee.
9. Seller and rider payees require active lane, approved verification, KYC tier_1+ and a verified bound payout destination; `tier_0` receives nothing.
10. Buyer payment is held through the EP-02 ledger/escrow structure; no real money moves in EP-04 staging evidence.
11. Proof of delivery and dispute evidence use `private-documents` with scanning and audited signed reads; product/store media use `public-media`.
12. Retention remains retain-and-hold until counsel sets periods; no purge is built.
13. No AI is used for ranking, dispatch, pricing, moderation or assistance.
14. Existing CP case/evidence/approval/dispute foundations remain available and are consumed rather than rebuilt.
15. Reviewer independence remains recorded as `D-072-01`; founder G5 remains the closure authority.
16. No production deployment or G4 occurs in EP-04.

### 9.3 Engineering considerations

- **Default deny.** Every new endpoint, table, state transition and public projection starts closed.
- **Service layer is authoritative.** RLS is a second line; a passing policy does not replace a service check.
- **No client authority.** Dispatch order, distance, fees, split arithmetic, eligibility, escrow state and ratings are server-computed.
- **No shared tables.** `market`, `errands` and `logistics` use public module interfaces/read models for `profile`, `finance`, `admin`, `platform`, `identity` and `messaging`; no cross-schema feature joins.
- **Migrations are self-contained.** Each migration creates columns, keys, constraints, indexes, RLS, policies, grants and comments together; forward-only, expand/contract.
- **Every RLS policy needs a deny test.** Allow-only coverage is untested.
- **Money is decimal string and ledger-backed.** `numeric(20,4)` plus currency; no balance column; correction is a reversal; every money mutation is idempotent.
- **Split arithmetic is a pure function.** One pure engine computes delivery fee and split from effective-dated config; property tests cover rounding, boundaries, sum invariant and missing/ambiguous config.
- **Geo is behind a port.** Mapbox calls only through `GeoProvider`; feature modules and UI never call the provider; provider outage fails closed for dispatch.
- **Delivery evidence is referenced, never stored in the database.** Proof of delivery uses private storage, scanning and signed audited reads.
- **Messaging is context-scoped.** Participant checks are enforced in service and RLS; no "view all" path outside scoped admin.
- **Outbox events are transactional.** Notification and auto-release side effects are written in the same transaction and consumed idempotently.
- **Three-party boundary is structural.** A flow needing a fourth party, extra payee, multi-seller split or dispatch optimisation is rejected or deferred to EP-05.
- **Extraction is not redesign.** Buy/Sell/Errand/Logistics screens use existing shells, navigation and tokens; no new visual language.
- **Evidence is an artefact a third party can inspect.** A status sentence is not evidence.

---

## 10. Roadmap items

Each item is a candidate work package under the EES §8 protocol. Before G0 it must still be elaborated with class, scope-in/out, reuse check, test plan, evidence, audit-readiness impact, rollback and approver. The fields below are planning-level, not a G0 record.

**Reasoning levels:** *Planning* = reasoning needed to define the package at G0. *Coding* = reasoning needed to implement and verify it. Use the higher level when a security, financial or architectural property is involved.

---

### Stage A — Entry, decisions and contracts

#### EP-04-001 — Entry gate closure and decision register
- **Objective:** Verify EP-03's G5 closure evidence and record every EP-04 entry decision and G0 scope reading before any package becomes `Ready`.
- **Engineering purpose:** Prevents building three-party commerce on undecided launch configuration, geo provider, logistics SLA, split arithmetic or release rules.
- **Dependencies:** EP-03 G5 closure; founder decisions D-04-01–D-04-08; logistics-lane operating evidence; `VISION.md`; roadmap; EES §6.7.
- **Expected outcome:** A signed entry record or a `BLOCKED` record naming every unmet condition and owner. It records BD-D04, Mapbox/GeoProvider, logistics-lane SLA and attestation, split financial rule, release/cancellation rule, shared errand pool, NGN-only currency and task-level G0 decisions.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-002 — Shared commerce, errand, logistics and split contracts
- **Objective:** Extend `@hivorr/shared` with commerce, errand, logistics, dispatch, delivery, rating, analytics and split states; capability inputs; error semantics; publish the EP-04 OpenAPI contract.
- **Engineering purpose:** One vocabulary across API, worker and clients; prevents divergent enums and client-side authority.
- **Dependencies:** EP-04-001; EP-03 shared contracts.
- **Expected outcome:** Shared contracts cover Buy/Sell/Errand/Logistics activities, seller/logistics/KYC inputs, store/product/cart/order/fulfilment/errand/assignment/delivery states, dispatch inputs, split/fee inputs and stable error codes; contract tests reject unknown fields and client-supplied authority.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-003 — Deterministic dispatch, pricing and split specification
- **Objective:** Document the dispatch eligibility/order inputs, tie-breakers and exclusions, the delivery/errand fee formula and the multi-payee split arithmetic, and define the pure engines.
- **Engineering purpose:** Makes dispatch and money calculations defensible and testable without AI or client-supplied scoring/pricing.
- **Dependencies:** EP-04-001; EP-04-002; D-04-03; D-04-05; D-04-06.
- **Expected outcome:** An approved specification and fixture set proving identical inputs produce identical dispatch order and split results; fee formula, rounding, sum invariant, missing-config denial, self-dealing exclusions and three-party boundary are documented; no AI, paid promotion or client weight enters the engines.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Very High · Coding — Medium

---

### Stage B — Commerce, geo and request pool

#### EP-04-010 — Commerce schema, RLS and constraints
- **Objective:** Create the `market` tables for stores, products, product media, inventory, carts, cart items, orders, order items, fulfilments, ratings and analytics read models, with constraints, indexes, RLS, grants and comments.
- **Engineering purpose:** Makes ownership, seller-lane boundaries, three-party relationships and legal transitions structural, not conventional.
- **Dependencies:** EP-04-002.
- **Expected outcome:** Every table has forced RLS, deny tests and constraints; one active cart per buyer, one active fulfilment/dispatch per order and order/fulfilment state constraints are enforced; schema baseline and PostgreSQL 17 probes pass.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — Very High · Coding — Very High

#### EP-04-011 — Store, seller-lane and product catalogue
- **Objective:** Let a seller-lane-approved account manage a store, product drafts, taxonomy bindings, public media, publish/unpublish and inventory; expose public store/product projections and discovery.
- **Engineering purpose:** Gives buyers a trustworthy catalogue without granting publish authority before seller-lane approval.
- **Dependencies:** EP-04-010; EP-04-002; EP-02 taxonomy.
- **Expected outcome:** Drafts may exist before approval; publish/stock changes require `market.sell` + seller lane `APPROVED`; public projections expose only allowlisted fields and public media; taxonomy bindings are validated; cursor-paginated discovery is server-side and contract-tested.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-012 — Cart, checkout and order workflow
- **Objective:** Let a buyer manage a cart, check out with a delivery address, place an order and track order status; expose server-derived totals and idempotent order creation.
- **Engineering purpose:** Proves the buyer-side commerce handshake with strict server authority and no client-supplied price/fee/eligibility.
- **Dependencies:** EP-04-010; EP-04-011; EP-04-002.
- **Expected outcome:** Cart is per account; checkout derives item subtotal, delivery fee and total server-side; order placement is idempotent; an account cannot buy from its own store; only the buyer reads own orders; order state machine and audit are in place; totals/fees are not calculated in client code.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-013 — Platform geo capability and Mapbox adapter
- **Objective:** Add the platform `GeoProvider` port for geocoding, distance/radius and static map, implement the Mapbox adapter and deterministic test fake, and expose geo query helpers to errands/logistics.
- **Engineering purpose:** Keeps geo provider-agnostic and shared, and prevents direct provider coupling or client-side distance/radius authority.
- **Dependencies:** EP-04-002; D-04-03; EP-01 platform module.
- **Expected outcome:** `GeoProvider` is defined and consumed through public interfaces; Mapbox adapter handles geocoding/distance/radius with timeouts, fail-closed errors and redacted logs; test fake is deterministic; API key stays in secret store; no feature module calls Mapbox directly.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-014 — Errands schema and requester workflow
- **Objective:** Create `errands` tables and the errand requester flow — draft, create, review, submit, cancel before assignment, track and complete.
- **Engineering purpose:** Delivers the errand capability on the shared request pool substrate with requester-only ownership and server-derived status.
- **Dependencies:** EP-04-010; EP-04-002; EP-04-013.
- **Expected outcome:** Requester with `errands.request` can create/submit/cancel/track own errands; cancel before provider assignment returns full-refund path; requester cannot accept own errand; statuses/transitions are constrained and audited; errand requests project into the shared request pool for logistics providers.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-015 — Logistics provider profile and shared request pool
- **Objective:** Create `logistics` provider profile/availability tables and the shared request-pool read model for delivery and errand requests with logistics-lane enforcement.
- **Engineering purpose:** Gives approved providers a single supply-side entry point while keeping `logistics.provide` and `errands.request` namespaces separate.
- **Dependencies:** EP-04-010; EP-04-012; EP-04-014; EP-04-002.
- **Expected outcome:** Provider profile/service area/transport/availability are owner-managed; pool visibility requires active `logistics.provide` + approved identity/logistics lane + KYC tier_1+; unapproved providers cannot see or accept dispatch; no self-accept; request-pool projections expose no private buyer/requester contact details.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

---

### Stage C — Dispatch, delivery and tracking

#### EP-04-020 — Geo-radius broadcast dispatch and assignment
- **Objective:** Implement server-side geo-radius broadcast dispatch and rider assignment for Buy delivery and Errand requests with deterministic ordering, eligibility and concurrency safety.
- **Engineering purpose:** Coordinates buyer/requester and rider on the shared pool without exposing unapproved providers or allowing double assignment.
- **Dependencies:** EP-04-012; EP-04-013; EP-04-014; EP-04-015; EP-04-003.
- **Expected outcome:** Dispatch only considers active, approved logistics-lane, KYC tier_1+ providers with verified payout destination and service-area match; distance/radius and tie-breakers are deterministic; assignment is idempotent and serialized; one active assignment per request/order; unapproved rider cannot see or accept; no self-accept; audit/outbox emitted.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-04-021 — Delivery legs, proof of delivery and multi-stop
- **Objective:** Add delivery legs, staged progression, multi-stop stops, tracking events and proof-of-delivery evidence for Buy orders and Errands.
- **Engineering purpose:** Makes physical delivery observable and accountable, with private evidence and a constrained state machine.
- **Dependencies:** EP-04-020; EP-02 storage/evidence controls.
- **Expected outcome:** Rider-only delivery progression; multi-stop stops complete in order within one order/assignment; proof-of-delivery uses private-documents upload/scan/signed read/audit; buyer/requester and rider see only their order's delivery; delivery completion feeds release eligibility; tracking events are append-only/audited.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-022 — Real-time tracking stream
- **Objective:** Expose a participant-only real-time tracking stream (SSE or cursor-resumable stream) for order, errand and delivery status/location events.
- **Engineering purpose:** Gives buyers/requesters and providers live progress without leaking tracking data to non-parties or adding a separate realtime stack.
- **Dependencies:** EP-04-021; EP-03 messaging/SSE seam.
- **Expected outcome:** Stream is authorized per order/errand/delivery participant; reconnect resumes from a cursor; events are minimal and redact contact/address data where not needed; non-participants receive not-found; no PII in logs; load/rate limits and tests cover replay/resume.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

#### EP-04-023 — Errand matching, tracking and completion
- **Objective:** Complete the errand flow — create → review → submit → match provider → track → complete — on the shared request pool and dispatch substrate.
- **Engineering purpose:** Proves Errand as a first-class Explore activity using the same dispatch/delivery/ledger controls as Buy.
- **Dependencies:** EP-04-014; EP-04-020; EP-04-021.
- **Expected outcome:** Requester sees own errand lifecycle; approved rider sees eligible errand requests and accepts one; progress/completion and 48-hour release eligibility follow D-04-06; cancel before assignment full refund; non-participants not-found; all transitions audited/outboxed.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-024 — Commerce fulfilment and seller order operations
- **Objective:** Let a seller-lane-approved seller manage incoming orders, reserve/decrement stock, fulfil/dispatch orders, issue invoices/references and view order status.
- **Engineering purpose:** Completes the seller-side order lifecycle and connects product stock to dispatch.
- **Dependencies:** EP-04-011; EP-04-012; EP-04-020.
- **Expected outcome:** Only seller-lane-approved store owner sees own orders; accept/fulfil/dispatch transitions are constrained and audited; stock is reserved/decremented without oversell; order cancellation before dispatch follows D-04-06; invoice/reference is server-generated; no client calculation.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

---

### Stage D — Multi-party split, fees, earnings and refunds

#### EP-04-030 — Multi-party escrow funding and split settlement
- **Objective:** Hold one buyer payment through the EP-02 ledger/escrow accounts and settle it to seller payout, rider payout and platform fee when an order/errand completes or auto-releases.
- **Engineering purpose:** Proves the multi-payee split engine on the proven EP-02 ledger without rebuilding finance.
- **Dependencies:** EP-04-012; EP-04-020; EP-04-021; EP-04-023; EP-02 ledger/escrow interfaces; D-04-05; D-04-06.
- **Expected outcome:** Buyer payment posts balanced idempotent escrow hold; release posts balanced fee-split entries to seller wallet, rider wallet and platform fee; no payout before completion/auto-release; `tier_0`/unapproved payees denied; advisory locks and idempotency prevent double release; reconciliation shows escrow in, seller/rider payout out and platform fee; audit/outbox atomic.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-04-031 — Fee configuration and split arithmetic engine
- **Objective:** Implement effective-dated delivery/errand fee configuration and seller commission/rider share configuration, and the pure split arithmetic engine with property tests.
- **Engineering purpose:** Makes fees and multi-payee splits predictable, configurable and auditable without client calculation or hard-coded rates.
- **Dependencies:** EP-04-030; D-04-05; EP-04-003.
- **Expected outcome:** Fee configuration rows are effective-dated and operator-seeded; missing/ambiguous configuration denies with `CONFIGURATION_MISSING`; integer minor-unit half-up split engine satisfies sum invariant, boundaries and reversal properties; seller commission 0% during launch period then 5% per config; delivery fee formula and 80/20 rider/platform share per config; no code defaults; tests cover rounding/edge cases.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-04-032 — Seller and rider earnings and KYC-gated withdrawal
- **Objective:** Expose seller and rider earnings (gross, fee, net) per order/errand and integrate KYC-gated withdrawal through the EP-02 shared wallet.
- **Engineering purpose:** Gives both payees legible earnings while keeping money and eligibility server-authoritative.
- **Dependencies:** EP-04-031; EP-04-030; EP-02 wallet/limits/payout accounts.
- **Expected outcome:** Earnings are derived from ledger postings and attributed to seller/rider activity; no client calculation; `tier_0` cannot receive or withdraw; seller/rider require active lane, approved verification, KYC tier_1+ and verified payout destination; withdrawal reuses EP-02 path within limits; audit/outbox.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Medium

#### EP-04-033 — Cancellation, refund and 48-hour auto-release
- **Objective:** Implement pre-dispatch cancellation with full refund, post-dispatch dispute-only cancellation, 48-hour auto-release after delivered/complete, and refund/reversal postings across the split.
- **Engineering purpose:** Makes the D-04-06 lifecycle deterministic and returns the ledger to balance on cancellation/refund.
- **Dependencies:** EP-04-030; EP-04-031; EP-04-021; EP-04-023; D-04-06.
- **Expected outcome:** Cancel before dispatch posts full refund to buyer wallet and zero seller/rider/platform payout; after dispatch cancellation routes to dispute; auto-release worker releases after 48 hours when no dispute is open and payees remain eligible; refund/reversal reverses all split legs atomically; no double release; fail-closed worker; tests cover boundaries/races/refunds.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-04-034 — Commerce and errand dispute flow
- **Objective:** Let a party open a commerce/errand/delivery dispute, link private evidence, and route it through the admin case/approval spine with dual control for refund/release/partial split outcomes.
- **Engineering purpose:** Provides an evidenced remedy across all three parties without inventing a second governance system.
- **Dependencies:** EP-04-030; EP-04-031; EP-04-033; EP-02 dispute/admin spine; D-04-06.
- **Expected outcome:** Only buyer/requester, seller or rider party can open/read a dispute; evidence is private/scanned/signed/audited; statuses constrained; outcomes limited to approved full release/full refund/partial split via dual control; non-parties not-found; atomic ledger/escrow/order/errand/earnings execution; notifications emitted.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

---

### Stage E — Trust, messaging, notifications and analytics

#### EP-04-040 — Buyer, seller and rider ratings
- **Objective:** Let parties rate/review a completed order/errand under the G0-confirmed commerce/errand rating rules, and expose aggregate ratings.
- **Engineering purpose:** Creates trust signals for buyers, sellers and riders without retaliation or early disclosure.
- **Dependencies:** EP-04-024; EP-04-023; EP-04-030; G0 rating rules.
- **Expected outcome:** Only a completed transaction is reviewable; one rating per party per order/errand; bounded scale; reveal/response/moderation rules follow the EP-04-001 G0 decision; immutable/audited; no private evidence or PII exposed; seller/rider aggregates are server-computed.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Medium

#### EP-04-041 — Merchant analytics and rider performance
- **Objective:** Provide server-computed merchant sales reporting (orders, revenue, fees, net, best sellers) and rider performance tracking (completed deliveries, on-time rate, ratings, earnings).
- **Engineering purpose:** Gives sellers and riders useful performance signals without client calculations or exposing other parties' data.
- **Dependencies:** EP-04-024; EP-04-032; EP-04-040.
- **Expected outcome:** Seller sees only own store analytics; rider sees only own performance; aggregates derive from orders/ledger/ratings and match records; no PII or other-account data; cursor/period validation; read models tested and audited where required.
- **Priority:** Medium · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — Medium

#### EP-04-042 — Order, errand and delivery messaging
- **Objective:** Extend context-scoped messaging to order, errand and delivery contexts with participant derivation from the three-party records.
- **Engineering purpose:** Enables safe coordination between buyer/requester, seller and rider without cross-context exposure.
- **Dependencies:** EP-04-012; EP-04-014; EP-04-020; EP-04-021; EP-03 messaging.
- **Expected outcome:** Threads are context-scoped to order/errand/delivery; participants are derived server-side and non-participants get not-found; existing private attachment scanning/signed reads/audit are reused; no cross-account leakage; idempotent sends and rate limits; audit/outbox.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-043 — Commerce, errand and delivery notifications
- **Objective:** Add versioned notification templates and idempotent outbox handlers for order, payment, dispatch, delivery, errand, cancellation, refund, payout and rating events.
- **Engineering purpose:** Makes state changes visible through the existing outbox/worker seam without coupling domain transactions to providers or leaking PII.
- **Dependencies:** EP-04-012; EP-04-014; EP-04-020; EP-04-021; EP-04-030; EP-04-033; EP-03 notifications.
- **Expected outcome:** Outbox replay produces one notification/delivery; templates are versioned and server-rendered; recipients see only own notifications; email/in-app path uses existing adapters; SMS remains unconfigured seam; no PII in logs/errors; audit/outbox events covered by tests.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

---

### Stage F — Frontend and visual regression

#### EP-04-050 — Local Market (Buy) surfaces
- **Objective:** Build the Local Market buyer surfaces — Home, Browse, Saved, Cart, Checkout, My Orders, Payments and Profile — using the prototype shell and approved tokens.
- **Engineering purpose:** Gives buyers the commerce flow with server-computed prices/fees/eligibility and explicit deny states.
- **Dependencies:** EP-04-011; EP-04-012; EP-04-013; EP-04-020; EP-04-022; EP-04-030; design system.
- **Expected outcome:** Screens match the prototype at 375 / 768 / 1280; drafts/cart/checkout/orders call the generated client; server-returned totals/fees/status are displayed without client calculation; denial/empty states are explicit; no dead controls; prototype untouched.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

#### EP-04-051 — Seller (Sell) surfaces
- **Objective:** Build the Seller surfaces — Overview, Products, Add Product, Orders, Inventory, Invoices, Sales Analysis, Earnings and Profile — including store/product publishing and stock management.
- **Engineering purpose:** Gives seller-lane-approved sellers a coherent supply-side flow with predictable earnings.
- **Dependencies:** EP-04-011; EP-04-024; EP-04-032; EP-04-041; design system.
- **Expected outcome:** Seller shell matches the prototype; publish/stock/order states and earnings show server-returned values; drafts allowed before approval with publish gated; denial states explicit; no client financial calculation; prototype untouched.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

#### EP-04-052 — Errand requester surfaces
- **Objective:** Build the Errand requester surfaces — Errand Home, Create Errand, My Errands, Active Tracking, Payments and Profile — using the prototype shell and approved tokens.
- **Engineering purpose:** Gives requesters the errand lifecycle with server-computed matching, fees, status and tracking.
- **Dependencies:** EP-04-014; EP-04-023; EP-04-022; EP-04-030; design system.
- **Expected outcome:** Errand shell matches the prototype; create/review/submit/cancel/track actions call generated client; server-returned fee/status/tracking are displayed without client calculation; deny/empty states explicit; prototype untouched.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

#### EP-04-053 — Logistics provider surfaces
- **Objective:** Build the Logistics provider surfaces — Overview, Available Requests, Active Assignments, Delivery History, Earnings, Analysis, Profile and Provider Details.
- **Engineering purpose:** Gives approved providers a single supply-side flow across delivery and errand requests with dispatch eligibility and deny states.
- **Dependencies:** EP-04-015; EP-04-020; EP-04-021; EP-04-032; EP-04-041; design system.
- **Expected outcome:** Logistics shell matches the prototype; pool/assignment/delivery/earnings show server-returned values; unapproved providers see denial reasons not dispatch; proof-of-delivery upload/read uses private controls; no client calculation; prototype untouched.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

#### EP-04-054 — Order, errand, delivery, rating and dispute UI with visual regression
- **Objective:** Build shared order/errand/delivery detail, tracking, rating/review, analytics and dispute surfaces and financial-action dialogs; extend the visual baseline to every EP-04 screen and prove parity at 375 / 768 / 1280.
- **Engineering purpose:** Makes the three-party lifecycle usable and safe without adding authority or a second visual language, and preserves visual identity as new surfaces are added.
- **Dependencies:** EP-04-050; EP-04-051; EP-04-052; EP-04-053; EP-04-034; EP-04-040; EP-04-041; design system.
- **Expected outcome:** Only permitted actions render from server state; financial actions use approved dialog/deny-state pattern with keyboard focus/Escape/Tab containment/focus return; no client calculation; deterministic screenshots cover Buy, Sell, Errand, Logistics, tracking, ratings, analytics and dispute states; seeded 1 px change fails; no new hex/font/size/radius; baseline approved.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

---

### Stage G — Exit evidence and closure

#### EP-04-060 — EP-04 E2E suite and staging verification
- **Objective:** Run the full Buy and Errand cycles and every deny branch against deployed staging.
- **Engineering purpose:** Proves the deployed system, not a local build, satisfies the phase exit gate.
- **Dependencies:** EP-04-011/012/013/014/015/020/021/022/023/024/030/031/032/033/034/040/041/042/043/050/051/052/053/054; staging deployment.
- **Expected outcome:** A recorded staging digest runs buyer browse → cart → checkout → payment → dispatch → delivery → split → seller/rider payout → rating and requester create → match → track → complete → settle; deny paths prove unapproved seller cannot publish, unapproved rider cannot see/accept dispatch, `tier_0`/unapproved payee cannot receive/withdraw, non-party cannot read order/errand/delivery/messages/dispute, client cannot supply fee/distance/eligibility/amount, cancellation/refund returns ledger to balance; reconciliation shows escrow in, seller payout, rider payout and platform fee; no client financial calculation.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-04-061 — Phase evidence pack and traceability index
- **Objective:** Assemble an index mapping every EP-04 objective and completion criterion to an inspectable artefact.
- **Engineering purpose:** Makes the exit gate auditable by a third party rather than asserted.
- **Dependencies:** Every EP-04 item.
- **Expected outcome:** One index links commerce/errand/logistics tests, split invariant report, ledger/reconciliation evidence, messaging/notification tests, visual baseline, audit samples, staging run and every criterion with an artefact or explicit gap; it states what EP-04 does not prove.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-062 — Phase security and quality review
- **Objective:** Conduct the end-of-phase review of three-party authorisation, seller/logistics gates, dispatch privacy, split correctness, escrow/refund integrity, messaging privacy, dispute governance, RLS, audit and test adequacy.
- **Engineering purpose:** Catches systemic gaps before the founder signs closure.
- **Dependencies:** EP-04-061; OWASP and standards checklists.
- **Expected outcome:** A review record with findings, remediation or recorded deviations; no unmitigated critical or high finding; residual risks named; non-independence recorded where applicable.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-063 — G5 phase closure record
- **Objective:** Present the EP-04 evidence pack and review outcome to the founder for closure or a documented hold.
- **Engineering purpose:** Makes closure an explicit founder decision, not an inference from completed tasks.
- **Dependencies:** EP-04-061; EP-04-062.
- **Expected outcome:** A signed closure record states the phase outcome, staging digest, accepted residual risks and EP-05 entry conditions, or records a documented decision to hold. The agent never signs on the founder's behalf.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-064 — Financial Systems Reviewer specialist agent
- **Objective:** Create the independent read-only `financial-systems-reviewer` specialist subagent and verify its registration, permissions and structured financial-systems review output.
- **Engineering purpose:** Adds dedicated independent financial-systems engineering review capability for Hivorr's wallets, double-entry ledger, payment collection/disbursement, internal escrow and milestone logic, deposits/withdrawals/transfers, refunds/reversals/chargebacks, settlement, reconciliation, idempotency, concurrency, fraud controls, financial reporting, currency precision and financial failure recovery.
- **Dependencies:** EP-04-001; approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing registered specialist agents as formatting/permission conventions.
- **Expected outcome:** `.opencode/agents/financial-systems-reviewer.md` exists with the existing specialist frontmatter conventions (`mode: subagent`, `steps: 30`, `edit` deny, `shell` ask), complete financial-systems mission, Hivorr-specific ecosystem responsibilities, review and reporting standards, independence boundaries and collaboration rules; the existing four specialist agents remain unmodified; OpenCode registers the agent as a read-only subagent; a controlled static smoke test produces a structured financial-systems review without modifying application files or requesting unnecessary privileges.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-065 — Database Reviewer specialist agent
- **Objective:** Create the independent read-only `database-reviewer` specialist subagent and verify its registration, permissions and structured database engineering review output.
- **Engineering purpose:** Adds dedicated independent database engineering review capability for Hivorr's relational architecture, schema/relationships, data modelling, keys/constraints/indexes, migrations/rollback, query performance/execution plans, transactions/isolation/concurrency/locking/deadlocks, integrity, backup/recovery, retention/archival, database security/RLS/grants, pooling/scaling, lifecycle and observability, with particular attention to financial data consistency across wallets, immutable ledger entries, escrow and settlement records.
- **Dependencies:** EP-04-001; approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing registered specialist agents as formatting/permission conventions (including additional `financial-systems-reviewer` under §17 additional-reviewer provision).
- **Expected outcome:** `.opencode/agents/database-reviewer.md` exists with existing specialist frontmatter conventions (`mode: subagent`, `steps: 30`, `edit` deny, `shell` ask, plus explicit `browser` and browser-skill deny controls), complete database engineering mission, Hivorr-specific domain/data-isolation responsibilities, review/reporting standards, independence boundaries and collaboration rules; existing specialist agents remain unmodified; OpenCode registers the agent as a read-only subagent; a controlled static smoke test produces a structured database engineering review without modifying files, database records or configurations and without requesting unnecessary privileges.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-066 — DevOps Platform Engineer specialist agent
- **Objective:** Create the independent read-only `devops-platform-engineer` specialist subagent and verify its registration, permissions and structured DevOps/platform engineering review output.
- **Engineering purpose:** Adds dedicated independent DevOps, platform engineering, infrastructure and reliability review capability for Hivorr's cloud/Cloudflare infrastructure, DNS/domain/Zero Trust/Access, environment isolation and configuration, secrets/credential management, CI/CD and release integrity, branch protection/deployment approvals, rollback/traceability/artifact integrity, monitoring/logging/alerting/incident management, backup/restore/disaster recovery, high availability, capacity/cost efficiency, container/runtime configuration and operational readiness, including safe scaling from the initial Akure deployment to additional cities and broader operations.
- **Dependencies:** EP-04-001; approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing registered specialist agents as formatting/permission conventions (including additional `financial-systems-reviewer` and `database-reviewer` under §17 additional-reviewer provision).
- **Expected outcome:** `.opencode/agents/devops-platform-engineer.md` exists with existing specialist frontmatter conventions (`mode: subagent`, `steps: 30`, `edit` deny, `shell` ask, plus explicit `browser` and browser-skill deny controls), complete DevOps/platform engineering mission, Hivorr-specific current/planned environment responsibilities (hivorr.com, staff/control/partner hosts, staging, Cloudflare Zero Trust, MFA, GitHub staging workflow, future AI services), structured review/reporting standards, independence/security boundaries and collaboration rules; existing specialist agents remain unmodified; OpenCode registers the agent as a read-only subagent; a controlled static smoke test produces a structured DevOps/platform review without modifying files or infrastructure and without requesting unnecessary privileges.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-067 — AI Systems Reviewer specialist agent
- **Objective:** Create the independent read-only `ai-systems-reviewer` specialist subagent and verify its registration, permissions and structured AI-systems review output.
- **Engineering purpose:** Adds dedicated independent technical review capability for Hivorr's AI systems and future AI-powered ecosystem — AI architecture and integration; LLM providers/model selection/routing/fallback/portability; agents/subagents/orchestration/multi-agent collaboration; agent identity/permissions/tool access/execution boundaries; prompts/system instructions/context management; RAG/embeddings/vector databases/knowledge retrieval; AI data privacy/sensitive information/retention; prompt injection/jailbreaks/exfiltration/indirect instruction attacks; tool abuse/excessive agency/privilege escalation/unsafe autonomous actions; output reliability/hallucination/validation/confidence limitations; human approval for financial, administrative and other high-impact actions; monitoring/observability/audit/incident investigation; model availability/latency/rate limits/token consumption/cost controls; evaluation/benchmarking/regression testing/quality assurance; deployment/versioning/model updates/rollback; AI-specific regulatory/ethical/responsible-use considerations; scalability/resilience; and future AI capabilities relevant to Hivorr's long-term ecosystem (operational, accounting, auditing, investigation, customer-support and other specialist agents), while distinguishing implemented capabilities from planned capabilities.
- **Dependencies:** EP-04-001; approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing registered specialist agents as formatting/permission conventions (including additional `financial-systems-reviewer`, `database-reviewer` and `devops-platform-engineer` under §17 additional-reviewer provision).
- **Expected outcome:** `.opencode/agents/ai-systems-reviewer.md` exists with existing specialist frontmatter conventions (`mode: subagent`, `steps: 30`, `edit` deny, `shell` ask, plus explicit `browser` and browser-skill deny controls), complete AI systems review mission, Hivorr-specific AI/high-impact-action/data/privacy/approval responsibilities, structured review/reporting standards, independence/security boundaries and collaboration rules; existing specialist agents remain unmodified; OpenCode registers the agent as a read-only subagent; a controlled non-destructive static smoke test produces a structured AI systems review without modifying files, systems or configurations and without requesting unnecessary privileges.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-068 — Product UX Reviewer specialist agent
- **Objective:** Create the independent read-only `product-ux-reviewer` specialist subagent and verify its registration, permissions and structured product UX review output.
- **Engineering purpose:** Adds dedicated independent product experience review capability for Hivorr's product usability and user-centred design; user journeys, navigation and information architecture; onboarding, registration, account setup and progressive KYC; unified-account multi-activity experience; buyer, seller, professional service provider, customer, errand and logistics experiences; responsive design across mobile, tablet and desktop; accessibility, inclusive design, readability and interaction accessibility; visual hierarchy, consistency, design systems and reusable components; forms, validation, feedback, loading states and error recovery; search, discovery, filtering, recommendations and category navigation; trust signals, safety communication, transparency and user confidence; wallet, payment, escrow, transaction-history and financial-interaction usability; service booking, order placement, fulfilment, cancellation, disputes and refunds; notifications, messaging and communication workflows; privacy and consent in interface design; empty, offline, slow-network and degraded experiences; retention, friction reduction and appropriate conversion optimisation; consistency across the main application and relevant staff, control and partner interfaces; usability implications of AI-powered features and human-approval workflows; and UX scalability as Hivorr expands from Akure to other cities and service categories.
- **Dependencies:** EP-04-001; approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing registered specialist agents as formatting/permission conventions (including additional `financial-systems-reviewer`, `database-reviewer`, `devops-platform-engineer` and `ai-systems-reviewer` under §17 additional-reviewer provision).
- **Expected outcome:** `.opencode/agents/product-ux-reviewer.md` exists with existing specialist frontmatter conventions (`mode: subagent`, `steps: 30`, `edit` deny, `shell` ask, plus explicit `browser` and browser-skill deny controls), complete product UX review mission covering all 20 founder-specified areas, Hivorr-specific product principles and implemented-versus-planned/prototype discipline, structured review/reporting/severity/verdict standards, prototype-fidelity and accessibility-record boundaries, independence/security boundaries and collaboration rules; existing specialist agents remain unmodified; OpenCode registers the agent as a read-only subagent; a controlled non-destructive static smoke test produces a structured product UX review without modifying files, designs, systems or configurations and without requesting unnecessary privileges.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-069 — Business Domain Reviewer specialist agent
- **Objective:** Create the independent read-only `business-domain-reviewer` specialist subagent and verify its registration, permissions and structured business-domain review output.
- **Engineering purpose:** Adds dedicated independent business-domain review capability for Hivorr's business domain architecture and boundaries; domain entities, relationships, ownership and lifecycle definitions; business rules, constraints, invariants and exception handling; user roles, responsibilities, eligibility and accountability; buyer, seller, professional, client, errand provider and logistics workflows; commerce, ordering, fulfilment, cancellation and return processes; professional service discovery, booking, delivery and completion; errand request, assignment, execution, verification and completion; logistics dispatch, pickup, tracking, delivery and failed-delivery processes; business onboarding, provider qualification and service eligibility; dispute resolution, complaints, refunds, cancellations and escalation; service-level expectations, operational handovers and accountability; business fraud risks, abuse cases and policy loopholes; operational responsibilities across users, staff, partners and administrators; business lifecycle states, state transitions and invalid transitions; cross-domain dependencies and conflicting business rules; business reporting, auditability and operational performance requirements; geographic expansion and location-dependent business rules; business implications of wallet, payment, escrow and settlement workflows while respecting the financial-systems-reviewer boundary; business implications of AI-assisted workflows and human decision-making while respecting the ai-systems-reviewer boundary; business continuity, exceptions, service failures and recovery procedures; and future domain extensibility as Hivorr introduces additional professional and household services.
- **Dependencies:** EP-04-001; approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); existing registered specialist agents as formatting/permission conventions (including founder-approved additional specialists `product-ux-reviewer`, `financial-systems-reviewer`, `database-reviewer` and `ai-systems-reviewer` for review collaboration under §17 additional-reviewer provision).
- **Expected outcome:** `.opencode/agents/business-domain-reviewer.md` exists with existing specialist frontmatter conventions (`mode: subagent`, `steps: 30`, `edit` deny, `shell` ask, plus explicit `browser` and browser-skill deny controls), complete business-domain review mission covering all 22 founder-specified areas, Hivorr-specific ecosystem/business principles and implemented-versus-approved-versus-proposed-versus-unresolved discipline, structured review/reporting/severity/verdict standards, explicit boundaries and referral rules for all nine peer specialists, independence/security boundaries and collaboration rules; existing specialist agents remain unmodified; OpenCode registers the agent as a read-only subagent; a controlled non-destructive static smoke test produces a structured business-domain review without modifying files, systems or configurations and without requesting unnecessary privileges.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

### Stage H — Agent governance

#### EP-04-070 — Agent Governance Layer layout and draft baseline
- **Objective:** Define and document the proposed Agent Governance Layer (AGL) layout over Hivorr's ten registered read-only specialist subagents, as a documentation-only draft design baseline under `documents/Engineering-Execution/Agent-Governance-Layer/`.
- **Engineering purpose:** Consolidates the governance arrangements around the mandatory four and six additional specialist subagents — registry and capability catalogue, selection/routing and overlap rules, review orchestration and case lifecycle, permission and safe-execution controls, evidence/findings/approval model, change/versioning/drift control and conformance reporting — without modifying Protocol v1.1, `AGENTS.md`, engineering standards, OWASP standards, governance templates, existing specialist agents, application code, dependencies, infrastructure, database or production configuration.
- **Dependencies:** EP-04-001; approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); the ten existing registered read-only specialist subagents in `.opencode/agents/` and their recorded approvals (mandatory four under Protocol v1.1 §4; additional six under §17 via `FOUNDER-EP-04-064` … `FOUNDER-EP-04-069-2026-12-25`); founder approval of the AGL layout proposal and formal design task/scope in session 2026-12-25.
- **Expected outcome:** Draft AGL baseline documents under `documents/Engineering-Execution/Agent-Governance-Layer/` (index/status, layout/charter, specialist registry with current ten-agent metadata/hashes/permissions, routing and overlap guidance, and evidence/approval model) explicitly marked draft/pending founder approval; all ten existing agent files unchanged; Protocol v1.1/`AGENTS.md`/standards/templates unchanged; no application/runtime/tooling/dependency/infrastructure/database/production changes; documentation checks and independent specialist reviews completed; task remains `REQUIRES_REVIEW` pending explicit founder approval.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-04-071 — Agent Governance Layer static validation tooling and CI
- **Objective:** Implement the founder-authorised AGL-D07 static, read-only validation tooling and CI gate for the ten-agent specialist registry, permission/frontmatter baseline, approval/evidence references and Founder-approved AGL baseline, and update the five AGL documents from draft/pending to Founder-approved baseline status and implementation notes under `documents/Engineering-Execution/Agent-Governance-Layer/`.
- **Engineering purpose:** Turns the adopted Agent Governance Layer from documentation into an inspectable, non-mutating conformance check: validates the ten existing specialist files, mandatory-four/additional-six classification, registry SHA-256/length alignment, frontmatter permission baseline, approval/evidence references and AGL baseline metadata locally and in CI, with seeded fail-before/pass-after proofs; reports drift only and never edits agents, permissions, tasks or evidence.
- **Dependencies:** `EP-04-070` (`COMPLETED`; founder approval `FOUNDER-EP-04-070-2026-12-26` adopting the AGL baseline and deferring `AGL-D07`); approved `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 (25 December 2026); the ten existing `.opencode/agents/*.md` files (unchanged); founder scope direction in session 2026-12-26 authorising static validation tooling + CI under new `EP-04-071` and the five-document AGL status/version update.
- **Expected outcome:** `scripts/check-agent-governance.mjs` read-only static validator with `--root` fixture support, `pnpm agents:check` script, CI lint-job invocation and seeded failure/pass proofs in `scripts/test-ci-gates.mjs`; five AGL documents updated to Founder-approved baseline status/version with `AGL-D07` static validation implementation notes and approval references; all ten existing agent files unchanged; no Protocol v1.1/`AGENTS.md`/standards/templates/application/runtime changes; `AGL-D05` agent-file normalisation and `AGL-D09` normative amendments remain deferred/unchanged; task remains `REQUIRES_REVIEW` pending explicit founder approval.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Medium

---

## 11. Expected phase outcome

EP-04 succeeds when the following are true, demonstrated on staging, not described:

1. **A complete Buy cycle runs.** A buyer browses a storefront, adds products to a cart, checks out, pays through the ledger/escrow, a logistics-approved rider is dispatched, delivery completes with proof, the buyer confirms or 48-hour auto-release runs, and the payment splits to seller payout, rider payout and platform fee.
2. **A complete Errand cycle runs.** A requester creates, reviews and submits an errand, an approved logistics provider is matched, tracks and completes it, and the same split/release rules settle it.
3. **Seller and logistics lanes gate supply.** Unapproved sellers can draft but cannot publish/fulfil/earn; unapproved riders cannot see or accept dispatch or earn; drafts remain private until approval.
4. **Three-party boundaries hold.** Buyer/requester, seller and rider are distinct accounts; self-dealing is blocked; a non-party cannot read an order, errand, delivery, message or dispute.
5. **Dispatch is deterministic and geo-safe.** Geo-radius broadcast uses documented server inputs and Mapbox behind `GeoProvider`; identical inputs produce identical dispatch order; no client authority or AI.
6. **The shared request pool works.** Errand and delivery requests share the pool with separate `errands.request` and `logistics.provide` capability namespaces.
7. **Commerce and errand state machines hold.** Cart, order, fulfilment, dispatch, delivery leg, errand request and assignment transitions are constrained and audited.
8. **Split arithmetic is exact.** Gross, seller commission, delivery fee, rider payout, platform delivery margin and platform fee are server-computed from effective-dated configuration; sum invariant holds; missing configuration denies; no client calculation.
9. **Escrow and reconciliation hold.** One buyer payment is held; release posts balanced entries to seller, rider and platform fee; refunds/cancellations return the ledger to balance; reconciliation shows escrow in, payouts out and platform fee.
10. **Release, cancellation and disputes follow D-04-06.** Pre-dispatch cancellation returns full refund; 48-hour auto-release runs after delivered/complete when no dispute is open; disputes use dual control and private evidence; no payout before completion or auto-release.
11. **Payees are KYC-gated.** `tier_0` receives nothing and cannot withdraw; seller and rider require active lane, approved verification, KYC tier_1+ and verified payout destination.
12. **Ratings and analytics are server-computed.** Buyer/seller/rider ratings follow recorded rules; merchant analytics and rider performance derive from server records and ledger data.
13. **Messaging and notifications are private and idempotent.** Order/errand/delivery threads are participant-only; attachments private/scanned; outbox delivery is idempotent and PII-free.
14. **Audit and RLS are complete.** Every EP-04 mutation emits an in-transaction audit event; every new table has forced RLS and allow/deny probes.
15. **The visual identity survives.** Buy, Sell, Errand and Logistics surfaces match the prototype/approved tokens at 375 / 768 / 1280; no out-of-scope flow exists.
16. **The phase evidence is inspectable.** The evidence index, review and signed G5 record link every criterion to an artefact.

---

## 12. Phase completion criteria

EP-04 is complete only when all of the following hold, each with a linked artefact in EP-04-061.

| # | Criterion | Evidence |
| --- | --- | --- |
| C1 | Entry gate satisfied | Signed EP-04-001 record; EP-03 G5 linked; D-04-01–D-04-08 recorded; logistics-lane SLA/attestation; task-level G0 decisions recorded |
| C2 | Shared commerce/errand/logistics/geo/split contracts | Shared contracts and OpenAPI cover activities, states, capability inputs, error semantics, dispatch/fee/split inputs; contract tests pass |
| C3 | Seller-lane and logistics-lane enforcement proven | Unapproved seller cannot publish/fulfil/earn; unapproved rider cannot see/accept dispatch/earn; drafts private; deny tests pass |
| C4 | Store, product catalogue and taxonomy | Store CRUD, product drafts/publish/stock, taxonomy bindings, public projections and media rules pass allow/deny tests |
| C5 | Cart, checkout and order workflow | Cart per account, server-derived totals, idempotent order placement, no self-purchase, buyer-only order reads and constrained order states pass tests |
| C6 | Geo capability and Mapbox adapter | `GeoProvider` port, Mapbox adapter and deterministic fake; geocoding/distance/radius, timeout/redaction and no direct feature calls verified |
| C7 | Shared request pool and errand workflow | Errand create/review/submit/cancel/track/complete with separate capability namespaces and shared pool projection; deny tests pass |
| C8 | Dispatch eligibility and assignment | Geo-radius broadcast ordering, logistics-lane/KYC/payout eligibility, no self-accept, single assignment under concurrency, audit/outbox |
| C9 | Delivery legs, proof of delivery and multi-stop | Staged delivery progression, multi-stop stops, tracking events, private scanned/signed/audited proof of delivery, participant-only reads |
| C10 | Multi-payee split arithmetic | Effective-dated fee config, integer minor-unit half-up computation, seller commission 0%→5%, delivery fee formula, rider 80%/platform 20%, sum invariant, missing-config denial, property tests |
| C11 | Escrow funding, split release and reconciliation | Balanced idempotent ledger/escrow postings for buyer payment, seller payout, rider payout and platform fee; reconciliation statement; no double release |
| C12 | Seller/rider earnings and KYC-gated withdrawal | Earnings derived from ledger postings; `tier_0` blocked; active lane/verification/KYC tier_1+/verified destination gates; EP-02 withdrawal path reused |
| C13 | Cancellation, refund and 48-hour auto-release | Pre-dispatch full refund; post-dispatch dispute-only; 48-hour auto-release; atomic multi-leg refund/reversal; worker idempotency/starvation tests |
| C14 | Commerce/errand dispute flow | Party-only dispute on admin spine; private evidence; constrained statuses; dual control; atomic outcome execution; non-party not-found |
| C15 | Buyer/seller/rider ratings | Completed-transaction precondition; bounded, immutable, moderated ratings under G0 rules; seller/rider aggregates server-computed; no private data leak |
| C16 | Merchant analytics and rider performance | Seller-only sales reporting and rider-only performance metrics derived from server records/ledger; no client calculation or cross-account exposure |
| C17 | Messaging and notifications | Order/errand/delivery participant-only threads, private attachments, idempotent PII-free notifications and versioned templates |
| C18 | Audit complete | Every EP-04 mutation on the audit list emits in-transaction audit; missing event fails a test; append-only audit/outbox |
| C19 | RLS fails closed | Every new `market`/`errands`/`logistics`/EP-04 `platform`/`messaging` table has forced RLS, grants and allow/deny probes |
| C20 | Visual identity preserved | Buy/Sell/Errand/Logistics and shared UI match prototype/approved tokens at 375/768/1280; deterministic baseline; no new visual language |
| C21 | No out-of-scope flow | Route/import/module-boundary/tests prove no advanced routing/fleet optimisation, external logistics API, subscription, promoted placement, AI, multi-currency or non-commerce vertical |
| C22 | Staging E2E green and quality gates honest | EP-04-060 full Buy and Errand cycles and deny paths on deployed staging digest with Paystack test mode and Mapbox test configuration; reconciliation and split invariant report; typecheck/lint/tests/contract/migration/RLS/visual/dependency/secret gates blocking and seeded failure proofs |
| C23 | Review complete | EP-04-062 record with no unmitigated critical or high finding; residuals recorded |
| C24 | Closure signed | EP-04-063 founder G5 signature with artefacts and accepted residual risks, or documented hold |

**A criterion without an artefact is unmet. A phase is not `Completed` because its tasks are `Completed`.**

---

## 13. What EP-04 deliberately does not prove

Recorded so the exit gate is not overread:

- That advanced routing optimisation, fleet capacity planning, delivery-time optimisation, demand forecasting/surge, provider incentive optimisation or an external logistics-as-a-service API works — those are EP-05 scope.
- That restaurant dining coordination, airtime/data/utilities/subscription verticals, financial products or other future service categories work — future scope.
- That AI ranking, matching, pricing, moderation or assistance works — no AI is built.
- That subscriptions, promoted placement, paid visibility or advertising work — out of scope.
- That fees, delivery prices, refunds or dispute outcomes beyond the recorded D-04-05/D-04-06 rules and operator-seeded configuration work — no undecided rate or policy is invented.
- That multi-currency or FX works — NGN only.
- That the platform is production-ready — EP-04 exits on staging; G4 is later.
- That Paystack production behaviour matches test mode or that real money has moved — staging evidence is test-mode evidence with synthetic data.
- That Mapbox production SLA/cost is proven or routing optimisation works — only the provider adapter and radius/distance behaviour are in scope.
- That KYC/AML obligations are satisfied — applicability remains an R1/R2 counsel question.
- That retention/deletion periods are settled — G0-08 retain-and-hold remains until counsel decides.
- That an independent review or penetration test occurred — reviewer independence remains a recorded limitation unless separately appointed.
- That EP-03's accepted residuals are fixed — C18/C19, M-07, M-01–M-11/L-01–L-13, M-02/M-03/EP-02-044 and R1/R2 remain recorded carry-overs.

---

## 14. Transition handed to EP-05

EP-05 inherits, and must not need to rebuild: the shared request pool and dispatch substrate, geo provider port and Mapbox adapter, delivery legs/tracking/proof-of-delivery, multi-stop pattern, multi-payee split and reconciliation patterns, seller/rider earnings and KYC-gated withdrawals, commerce/errand dispute integration, audit and RLS patterns, and the approved Buy/Sell/Errand/Logistics UI primitives.

EP-05 must still build: multi-stop routing and delivery optimisation, fleet capacity and availability planning, geo-radius broadcast tuning, delivery analytics/SLA monitoring and provider benchmarking, demand forecasting and surge handling, provider incentive and earnings optimisation, delivery quality assurance and loss prevention, internal logistics performance dashboards, and the separately decided external partner API. EP-04 does not pre-build any of them.

EP-05 entry requires EP-04 exit, sustained order density in at least one cluster and a measured delivery time/cost baseline. A separate production release decision (G4) is required with its own evidence, main-change approval and production verification.

---

**Plan status:** prepared for founder approval on 2026-12-21. No EP-04 task documents have been issued and no EP-04 implementation has started. EP-04-001 must record the signed entry gate and decision register before any package becomes `Ready`. Until then EP-04 remains `Not started`.
