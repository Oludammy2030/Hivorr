# EP-04 — Entry Record

| Field | Value |
|---|---|
| **Record ID** | `EP-04-001` |
| **Record type** | Phase entry gate record and decision register |
| **Phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Task** | `EP-04-001` — Entry gate closure and decision register |
| **Record status** | **`SIGNED`** — entry gate met (5 of 5); phase opened |
| **Phase status** | `Ready` / `In build` — EP-04-001 `COMPLETED`; `EP-04-002` eligible |
| **Date** | 2026-12-21 |
| **Author** | AI implementation agent (drafting role) |
| **Approvers** | Architect and Founder — Prince Abidemi Oluwadamilare; roles recorded separately (`EES` §5.1); approval source in §10 |
| **Signature state** | `SIGNED` — founder phase authorisation and 2026-12-21 entry decisions recorded |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-04 — Three-Party Commerce Orchestration Engine.md` |
| **Authority** | `ENGINEERING_EXECUTION_STRUCTURE.md` §6.7, §7, §8, §9 |
| **Related phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-G5-CLOSURE.md` |

> **What this record is.** It verifies the EP-04 entry gate against the repository and the
> approved documents, records every EP-04 entry decision and G0 scope reading, records the
> carry-overs inherited from EP-03/EP-02 and the repository state observed at entry, and records
> the entry-gate outcome. It creates no runtime asset and changes no application, schema, migration,
> capability, configuration or prototype file.
>
> **Approval source.** The founder selected EP-04 for execution and issued the implementation
> instruction on 2026-12-21 with this phase plan, and the founder's explicit written answers of
> 2026-12-21 are recorded as D-04-01–D-04-08 in the plan §5.3. This record transcribes those
> decisions and does not invent any decision or sign on the founder's behalf. The same person holds
> the architect and founder roles; they are recorded separately (`EES` §5.1). No independent second
> reviewer exists (`D-072-01`).

---

## 1. Entry-gate verification

EP-04 §1 defines the entry gate as:

> EP-03 exit; map/geo provider decided (`ARCHITECTURE.md` §16.4 #18); logistics verification lane
> operating; BD-D04 naming commerce and errand in the launch configuration; the split arithmetic
> specified and signed off as a financial rule (`GOV-09` requires founder approval).

| # | Entry-gate condition | State | Evidence inspected | Owner |
|---|---|---|---|---|
| 1 | EP-03 exits through G5 | **MET** — signed 2026-12-21 | `EP-03-G5-CLOSURE.md` signed by the founder 2026-12-21; `EP-03-EVIDENCE-INDEX.md`; `EP-03-062-REVIEW.md`; EP-03 tracker and overview. `C24` **Met**; tally **22 met / 2 partial (`C18`, `C19` accepted as disclosed with conditions) / 0 not applicable / 0 unmet**; staging digest `3d66cc8` verified ready | Founder (closed) |
| 2 | Map / geo provider decided | **MET — decided 2026-12-21 (D-04-03)** | Founder decision in plan §5.3: **Mapbox** behind the platform `GeoProvider` port for geocoding, distance/radius queries and static map; routing optimisation deferred to EP-05; feature modules never call Mapbox directly; CI uses a deterministic fake adapter; key in the secret store only (§4A) | Founder (decided) |
| 3 | Logistics verification lane operating within its SLA | **MET — SLA recorded and evidence linked 2026-12-21 (D-04-04)** | SLA same as the trade lane: median submission-to-decision ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours, Mon–Fri 09:00–17:00). Founder attestation recorded via D-04-04. Staging timing evidence: `EP-02-070` §5e — logistics case `CASE-B4487BF20` submitted in the 2026-12-20 staging exit-gate run (~`05:50:33Z`) and approved by the founder at `2026-12-20T06:07:38.873Z` (~17 minutes), reason `satisfy`. Limitation: one synthetic staging sample; ongoing attainment is tracked from decision timestamps | Founder / operations (recorded) |
| 4 | BD-D04 launch configuration names commerce and errand in scope | **MET — decided 2026-12-21 (D-04-01)** | Founder decision: **Buy (`market.buy`), Sell (`market.sell`), Errand (`errands.request`) and Provide logistics (`logistics.provide`)** are all in EP-04 scope and the launch configuration; Hire/Offer remain live from EP-03; launch currency NGN only, no multi-currency or FX | Founder (decided) |
| 5 | Split arithmetic specified and signed off as a financial rule | **MET — decided 2026-12-21 (D-04-05)** | Founder-approved rule in plan §5.3 and §3.1: NGN only; `buyerPayment = itemSubtotal + deliveryFee`; `sellerCommission = roundHalfUp(itemSubtotal × sellerCommissionBps / 10000)` with **0 bps during the two-quarter launch zero-commission period then 500 bps (5%)**; `sellerPayout = itemSubtotal − sellerCommission`; effective-dated delivery/errand fee formula `baseFee + max(0, ceil(distanceKm − includedKm)) × perKmFee + max(0, ceil(weightKg − includedKg)) × perKgFee`; `riderPayout = roundHalfUp(deliveryFee × 8000 / 10000)` (80%); `platformDeliveryMargin = deliveryFee − riderPayout` (20%); `platformFee = sellerCommission + platformDeliveryMargin`; invariant `sellerPayout + riderPayout + platformFee = buyerPayment`; integer minor units (kobo), half-up per component, no floating point, no buyer-side fee, no code defaults; missing/ambiguous configuration denies; seller and rider payees require active lane, approved verification, KYC `tier_1`+ and verified bound payout destination; `tier_0` receives nothing | Founder (approved financial rule) |

**Result:** **5 of 5 entry conditions met.** EP-03 is closed through G5; the geo provider, the
logistics-lane SLA, the launch configuration and the split financial rule are recorded; the release,
auto-release and cancellation rule is recorded as D-04-06. EP-04 is **`Ready`**; `EP-04-001` is
`COMPLETED`; `EP-04-002` is the next eligible task and `EP-04-003` follows it. Remaining task-level
G0 decisions are recorded in §6.1; open ones block only their dependent packages.

### 1.1 EP-03 exit verification

EP-03 exited through G5 on **2026-12-21**
(`documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-G5-CLOSURE.md`), signed by
the founder on the architect's recommendation:

- **Criteria:** `C1`–`C17` and `C20`–`C24` met; `C18` (RLS runtime role) and `C19` (visual baseline /
  additive token approval) remain **Partial**, accepted as disclosed at G5 with the conditions in
  that record §1.1. Tally **22 met / 2 partial / 0 not applicable / 0 unmet**.
- **Evidence index:** `documents/Task-Implementation/EP-03/EP-03-EVIDENCE-INDEX.md` maps all 26 work
  packages and `C1`–`C24` to artefacts.
- **Review:** `EP-03-062-REVIEW.md` — no critical finding; `H-01` (dispute-release financial-hold
  bypass) and `H-02` (stale job-context messaging participants) mitigated in separate PR #313 with
  unit and real-PostgreSQL tests; medium residuals `M-01`–`M-11` and low residuals `L-01`–`L-13`
  recorded and accepted/carried; reviewer non-independence recorded as `D-072-01`.
- **Staging evidence:** EP-03-060 E2E on staging `b39a40705fdbf0a46c196b2702b2a7ee45f7e855` — 80 PASS
  lines, 0 FAIL, Paystack test mode, database ok, reconciliation escrow in `1000.0000` / released
  `1000.0000` / platform fee `100.0000` NGN. EP-03 remediation PR #313 (`bac7e11`) is covered by CI
  and integration tests; the closure record discloses that no fresh full staging E2E ran on `bac7e11`.
- **What the closure does not do:** it closes EP-03 on staging evidence only; it does not approve
  production, does not satisfy G4, and **does not open EP-04**. EP-04 opens only through this entry
  record.

---

## 2. EP-03 / EP-02 position and inherited capabilities

EP-04 consumes and must not rebuild:

1. **Identity, capabilities, audit, RLS, transactions, worker/outbox** — sessions and audiences,
   pure capability computation, in-transaction audit, deny-by-default RLS patterns, lease-based
   outbox delivery, reconciliation worker, evidence-scan worker (EP-01).
2. **Profiles, verification and KYC** — six independent verification lanes (`identity`, `kyc`,
   `trade`, `seller`, `logistics`, `business`), immutable decisions, private/audited evidence,
   control review, dual control, KYC tier inputs and financial gating (EP-02).
3. **Taxonomy** — Profession and Product registry and read contracts (EP-02/EP-03).
4. **Finance** — append-only double-entry ledger and posting engine, escrow account structure,
   derived wallet/statement views, effective-dated limits, idempotency and provider references,
   payer-name-matched deposits, payout account binding and execution, reconciliation, Paystack test
   mode as sole active provider, and the VFD retirement (EP-02).
5. **Two-party transaction patterns and platform services** — deterministic ranking inputs,
   contract/milestone state machine, escrow funding/release, fee/earnings and reconciliation
   patterns, double-blind reviews, context-scoped messaging, notifications and outbox handlers
   (EP-03), design tokens, primitives, generated API client and visual baseline (EP-01/EP-03).

EP-04 must still build: Local Market (`market`) store, catalogue, cart, checkout, order, fulfilment
and seller operations; Errands (`errands`) requester flow; Logistics (`logistics`) provider profile,
shared request pool, geo-radius dispatch, assignments, delivery legs, multi-stop, tracking, proof of
delivery and rider performance; platform `GeoProvider` and Mapbox adapter; multi-payee split
settlement and fee configuration; seller/rider earnings and KYC-gated withdrawal; cancellation,
refund and 48-hour auto-release; commerce/errand dispute flow; ratings, analytics, messaging and
notifications extensions; and the Buy, Sell, Errand and Logistics provider surfaces.

### 2.1 Inherited EP-03 / EP-02 carry-overs — do not assume fixed

| Item | State carried into EP-04 |
|---|---|
| `C18` RLS runtime role | Staging API runtime role has `rolbypassrls = true`; EP-03 explicit participant filters compensate; platform-wide runtime-role review/remediation remains open before production/G4. EP-04 services must add explicit participant filters as a second line alongside RLS. |
| `C19` visual baseline / token approval | Additive EP-03 tokens (`--hivorr-gradient-*`, on-brand definitions) are in the 96-image baseline; baseline approval has been visible PR diff review; founder/architect confirmation is a carried condition; no baseline image changes without a deliberate approved diff. |
| `M-07` dependency acceptance | Dev-only `picomatch` 4.0.7 `GHSA-fc5q-39xc-vjpf` acceptance expired 2026-12-18; written renewal or patched release required before production/G4. |
| `EP-03-062` residuals | `M-01`–`M-11` and `L-01`–`L-13` remain recorded with owners; EP-04 must not assume them fixed (e.g. worker starvation, release-time account-status checks, scan-worker role functions, signed-read metadata, query-cache clearing, fee assessment point). |
| EP-02 carry-overs | `M-02` per-process rate limiter (shared store before multi-instance), `M-03` public webhook rate limit, `EP-02-044` raw-storage/async deviation, `H-01` real-pool payout concurrency test depth, `L-02` payout request row, provisional naira tier caps, unselected verification vendor. |
| Legacy provider | VFD is retired; Paystack is the sole active provider in test mode on staging; no VFD work and no new payment provider. |
| Legal/counsel items | Retention periods (`G0-08` interim retain-and-hold; no purge path), KYC/AML applicability (`G0-09` interim: no reporting path; applicability open), consumer-protection/refund terms, SMS vendor approval — all `[OPEN]` with founder/counsel. No legal determination is made. |
| Reviewer independence | No independent second reviewer; `D-072-01` recorded limitation; founder G5 remains the closure authority. |
| Production / G4 | Outside EP-04. Staging test-mode and synthetic evidence only; no production release or real money movement is approved. |

---

## 3. Decision register

No row is decided by this record except where it transcribes a founder decision recorded on
2026-12-21. `ARCHITECTURE.md` §16.4 remains the single consolidated register; this record does not
create a second decision register.

| # | Decision | Owning register | State | Effect on EP-04 | Owner |
|---|---|---|---|---|---|
| 1 | **BD-D04** — launch configuration | Roadmap §18/§21; `ARCHITECTURE.md` §16.4 #3 | **DECIDED 2026-12-21 (D-04-01)** — Buy, Sell, Errand and Provide logistics are in EP-04 scope and the launch configuration; Hire/Offer remain live from EP-03; NGN only | Opens EP-04 scope; unblocks all EP-04 packages | Founder (decided) |
| 2 | **Errand supply model** | EES §6.6/§6.7; matrix §4.2 | **DECIDED 2026-12-21 (D-04-02)** — shared logistics request pool; logistics-approved providers serve delivery and errand requests; requester uses `errands.request`, provider uses `logistics.provide` + approved identity/logistics lane + KYC `tier_1`+; no self-accept; no separate errand-only lane | Shapes EP-04-010/014/015/020/023/050/052/053 | Founder (decided) |
| 3 | **Map / geo provider** | `ARCHITECTURE.md` §16.4 #18; §9.14 | **DECIDED 2026-12-21 (D-04-03)** — Mapbox behind the platform `GeoProvider` port; routing optimisation deferred to EP-05; feature modules never call Mapbox; CI deterministic fake; key in secret store only | Unblocks EP-04-002/003/013/020; configuration contract in §4A | Founder (decided) |
| 4 | **Logistics verification lane SLA** | EP-04 plan §8.2; BD-D10 | **RECORDED 2026-12-21 (D-04-04)** — same as trade lane: median ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours); founder attestation; staging timing evidence `EP-02-070` §5e (logistics case approved in ~17 minutes); one synthetic sample limitation | Unblocks phase entry and review operations | Founder / operations (recorded) |
| 5 | **Multi-payee split financial rule** | Roadmap §18/§21 BD-D02; EP-04 plan §3.1/§5.3 | **DECIDED 2026-12-21 (D-04-05)** — full rule transcribed in §3.1; integer minor units, half-up per component; 0 bps → 500 bps seller commission; delivery fee formula; rider 80% / platform delivery margin 20%; sum invariant; KYC-gated payees; no code defaults; missing/ambiguous configuration denies | Unblocks EP-04-003/030/031/032/033/034/043/060 | Founder (approved financial rule) |
| 6 | **Release, auto-release and cancellation** | EP-04 plan §5.3; BD-D03 pattern | **DECIDED 2026-12-21 (D-04-06)** — buyer/requester confirmation releases immediately; otherwise 48-hour auto-release after delivered/complete if no dispute open; disputes while held; cancellation before dispatch full refund; after dispatch only via dispute; partial/full refunds and dispute outcomes require dual control; no seller/rider payout before completion or auto-release; refunds/reversals unwind the split atomically | Unblocks EP-04-003/021/023/030/033/034/043/060 | Founder (decided) |
| 7 | **Three-party boundary** | EP-04 plan §5.3; matrix §9.4 | **DECIDED 2026-12-21 (D-04-07)** — exactly one buyer/requester, one seller/provider-payee and one rider/logistics provider per order/errand, all distinct accounts; one buyer payment; no fourth party or extra payee; no self-dealing; seller and rider payees KYC-gated | Structural invariant for every EP-04 package | Founder (decided) |
| 8 | **Currency** | Roadmap BD-D07; `ARCHITECTURE.md` §16.4 #8 | **DECIDED 2026-12-21 (D-04-08)** — NGN only; no multi-currency display, conversion or FX | Shapes all contracts, fees, ledger postings and UI | Founder (decided) |
| 9 | **BD-D03** — two-party escrow release/dispute rules | EP-03 entry record §3.1 | **DECIDED 2026-12-20** — consumed for the two-party pattern; EP-04 applies D-04-06 to three-party flows and does not alter EP-03 rules | Consumed; no EP-03 rebuild | Founder (decided) |
| 10 | **Business as profile on the account** | `ARCHITECTURE.md` §16.4 #5; matrix §7.5 | **DECIDED 27 November 2026** — verified profile on the account, not a second account/wallet/login; one business per account; legal name never public | Confirmed reading G0-08; shapes EP-04-011/015/051/053 | Founder (decided) |
| 11 | **KYC tier ladder and limits** | `ARCHITECTURE.md` §16.4 #6; matrix §7.4 | **DECIDED 26 November 2026** — `tier_0` zero limits; `tier_1`–`tier_3`; naira caps provisional configuration rows, not code defaults | Consumed for payee/withdrawal gating | Founder / counsel |
| 12 | **Retention periods** | `ARCHITECTURE.md` §16.4 #7; standards §19.6 | **INTERIM (G0-08 position carried)** — retain-and-hold; no deletion or purge path; numeric periods open with founder/counsel | Proof-of-delivery, tracking, chat, dispute evidence retain-and-hold | Founder / counsel (open) |
| 13 | **KYC/AML applicability** | Standards §16 #25; §19.7 | **INTERIM (carried)** — no AML reporting path built; no legal/regulatory sufficiency claimed; applicability open with founder/counsel | No reporting path built on assumption | Founder / counsel (open) |
| 14 | **Self-dealing exceptions** | `ARCHITECTURE.md` §16.4 #23; matrix §9.4 | **DECIDED 2026-12-20 (EP-03 G0-11)** — no exceptions; enforced structurally in service and database | Applied to Buy/Sell (own store), Errand ↔ Logistics (own request), and distinct-role invariant | Founder (decided) |
| 15 | **AI scope** | `ARCHITECTURE.md` §16.4 #20 | **OPEN in register; EP-04 explicitly excludes AI** — no AI ranking, matching, pricing, moderation, assistance or model call | EP-04 remains deterministic | Founder (excluded from phase) |
| 16 | **Reviewer independence** | Standards §13.3; `D-072-01` | **RECORDED LIMITATION** — no independent second reviewer; founder G5 is closure authority | Applies to EP-04 review and closure | Founder |
| 17 | **Funds custody** | `ARCHITECTURE.md` §16.4 #2; `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md` | **DECIDED 15 November 2026** — pooled collection/settlement account with internal wallets and internal escrow; counsel confirmation of licensing/safeguarding/reporting remains open | Consumed; not rebuilt | Founder / counsel |

### 3.1 Recorded entry decisions — 2026-12-21

**Approval source.** The founder's explicit written answers of 2026-12-21, recorded in the EP-04
phase plan §5.3, and the founder's instruction to execute EP-04 with that plan. The same person
holds the architect and founder roles; the roles are recorded separately (`EES` §5.1). Folding these
decisions into the owning registers (`ARCHITECTURE.md` §16.4, roadmap §21, SLA record) remains a
separate founder/architect act because EP-04-001 must not edit those documents.

#### D-04-01 — BD-D04 launch configuration

- **All four in EP-04 scope and launch configuration:** Buy (`market.buy`), Sell (`market.sell`),
  Errand (`errands.request`) and Provide logistics (`logistics.provide`).
- Hire (`services.hire`) and Offer services (`services.offer`) remain live from EP-03.
- Launch currency is **NGN only**; no multi-currency or FX.

#### D-04-02 — Errand supply model

- **Shared logistics request pool.** Logistics-approved providers serve both delivery and errand
  requests.
- Requester uses `errands.request`; provider uses `logistics.provide` plus approved
  identity/logistics lane and KYC `tier_1`+.
- No self-accept; no separate errand-only provider lane.

#### D-04-03 — Map / geo provider

- **Mapbox** behind the platform `GeoProvider` port for geocoding, distance/radius queries and
  static map.
- Routing optimisation is deferred to EP-05.
- Feature modules never call Mapbox directly; CI uses a deterministic fake adapter; key in secret
  store only (§4A).

#### D-04-04 — Logistics verification lane SLA

- **Same as the trade lane:** median submission-to-decision ≤ 1 business day; 90th percentile
  ≤ 3 business days (WAT business hours, Mon–Fri 09:00–17:00); measured submission timestamp to
  recorded decision timestamp.
- **Founder attestation:** recorded via this decision that the logistics verification lane operates
  within the SLA.
- **Staging timing evidence:** `EP-02-070` §5e — logistics case `CASE-B4487BF20` submitted in the
  2026-12-20 staging exit-gate run (~`05:50:33Z`) and approved by the founder at
  `2026-12-20T06:07:38.873Z` (~17 minutes), reason `satisfy`.
- **Limitation:** one synthetic staging sample; ongoing attainment is tracked from real decision
  timestamps.

#### D-04-05 — Multi-payee split financial rule (Founder-approved)

- **Currency:** NGN only.
- **Buyer payment:** `buyerPayment = itemSubtotal + deliveryFee`. No buyer-side fee.
- **Seller commission:** `sellerCommission = roundHalfUp(itemSubtotal × sellerCommissionBps / 10000)`
  with **0 bps during the two-quarter launch zero-commission period**, then **500 bps (5%)** from
  effective-dated configuration.
- **Seller payout:** `sellerPayout = itemSubtotal − sellerCommission`.
- **Delivery/errand fee:** effective-dated distance/weight formula from day one:
  `baseFee + max(0, ceil(distanceKm − includedKm)) × perKmFee + max(0, ceil(weightKg − includedKg)) × perKgFee`.
- **Rider payout:** `riderPayout = roundHalfUp(deliveryFee × 8000 / 10000)` (80%).
- **Platform delivery margin:** `platformDeliveryMargin = deliveryFee − riderPayout` (20%).
- **Platform fee:** `platformFee = sellerCommission + platformDeliveryMargin`.
- **Invariant:** `sellerPayout + riderPayout + platformFee = buyerPayment`.
- Errand uses the same delivery/errand fee formula and split.
- Integer minor units (kobo), half-up per component, no floating point, no buyer-side fee, no code
  defaults; missing/ambiguous configuration denies.
- Seller and rider payees require active lane, approved verification, KYC `tier_1`+ and a verified
  bound payout destination; `tier_0` receives nothing.

#### D-04-06 — Release, auto-release and cancellation

- **Immediate release:** buyer/requester confirmation releases immediately.
- **48-hour auto-release:** otherwise auto-release 48 hours after delivered/complete if no dispute is
  open.
- **Disputes:** may open while escrow is held; an open dispute blocks auto-release.
- **Cancellation before dispatch:** full refund.
- **Cancellation after dispatch:** only through a dispute.
- **Partial/full refunds and dispute outcomes:** require dual control.
- **No payout before completion or auto-release** occurs to seller or rider.
- **Refunds/reversals** unwind the split atomically.

#### D-04-07 — Three-party boundary

- Exactly one buyer/requester, one seller/provider-payee and one rider/logistics provider per
  order/errand, all distinct accounts; one buyer payment; no fourth party or extra payee; no
  self-dealing; seller and rider payees are KYC-gated.

#### D-04-08 — Currency

- NGN only; no multi-currency display, conversion or FX.

---

## 4. G0 scope readings (plan §5.4) — recorded positions

The plan records ten readings for confirmation at EP-04 entry. This record confirms the readings
fixed by the recorded decisions/approved documents and keeps genuinely open items `[OPEN]` with
owners and blocking effects rather than inventing an answer.

| # | Reading | Status | Recorded position | Owner | Blocking effect |
|---|---|---|---|---|---|
| 1 | **Rating/review semantics for commerce and errands** | **OPEN — G0-01** | Plan §5.4 #1 requires confirmation of scale, timing, reveal, responses, moderation and whether rider ratings are double-blind or post-delivery only before `EP-04-040` is ready. **No rule is assumed.** A proposal will be prepared with EP-04-040; it is not decided here. | Founder / architect | `EP-04-040`, rating aggregates in `EP-04-041`, rating UI in `EP-04-054` |
| 2 | **Fee configuration values and effective dates** | **Rule DECIDED (D-04-05); exact values OPEN — G0-02** | Arithmetic and rate path fixed: 0 bps during the two-quarter launch zero-commission period then 500 bps; delivery/errand formula and 80/20 rider/platform share. Exact `baseFee`, `includedKm`, `perKmFee`, `includedKg`, `perKgFee`, rider share and effective dates are operator-seeded effective-dated rows; **no code default**; staging seeds synthetic rows for test-mode E2E only. | Founder / operations | Production/G4 configuration; not engine implementation (staging uses labelled synthetic rows) |
| 3 | **Proof-of-delivery evidence and retention** | **OPEN — G0-03** | Media rules (photo/signature/note) and whether photos are mandatory are not decided. Fixed baseline: `private-documents` storage, scanning where applicable, short-lived signed audited reads; retention remains retain-and-hold until G0-08 is decided by counsel. | Founder / architect; counsel for retention | Final proof-of-delivery acceptance rules in `EP-04-021`; `EP-04-053`/`054` proof UX; final `EP-04-060` proof path |
| 4 | **Multi-stop semantics** | **CONFIRMED READING — G0-04** | From D-04-07 and plan §5.4 #4: multi-stop delivery within one order means **one buyer payment and one rider assignment** with **ordered stops and per-stop completion**; no multi-seller or multi-payee split per stop is introduced in EP-04. | Founder / architect (recorded) | Unblocks `EP-04-020`, `021`, `054` |
| 5 | **Tracking data minimisation** | **Baseline DECIDED; precision/retention OPEN — G0-05** | Only what the parties need for the active order/errand/delivery is exposed; exact addresses and contact details are not exposed in public projections, logs, notifications or analytics; events are participant-only. Exact location precision/frequency and retention are not decided; retention is retain-and-hold. | Founder / architect; counsel for retention | Final tracking precision/retention in `EP-04-022`; notification content in `EP-04-043`; chat context in `EP-04-042` |
| 6 | **Carried EP-03 residuals and decisions** | **RECORDED CARRY-OVERS — G0-06** | `C18`, `C19`, `M-07`, `M-01`–`M-11`, `L-01`–`L-13`, `M-02`/`M-03`/`EP-02-044`, and R1/R2 counsel items remain recorded carry-overs (see §2.1); EP-04 must not assume they are fixed and adds explicit participant filters as a second line. | Architect / founder | Cross-cutting; conditions before production/G4 |
| 7 | **Mapbox cost/configuration and key management** | **RECORDED — G0-07** | Mapbox API token is a secret in the configuration contract and deployment secret store only; never in client bundles, logs or repository; staging uses a limited/test token; CI uses the deterministic fake; provider outage fails closed for dispatch radius while existing orders remain readable. Exact contract in §4A. | Founder / architect (recorded via D-04-03) | Unblocks `EP-04-013`, `020`, `060` |
| 8 | **Business-backed stores** | **CONFIRMED READING — G0-08** | A business store uses the verified `profile.businesses` profile and an authorised representative consistent with business-backed jobs; a business is not a second account, wallet or login; legal name is never public (`ARCHITECTURE.md` §16.4 #5; matrix §7.5). | Founder / architect (recorded decision) | Shapes `EP-04-011`, `015`, `051`, `053` |
| 9 | **Activity deactivation with open obligations** | **CONFIRMED READING for EP-04 — G0-09** | Existing orders/errands/deliveries remain completable; deactivation blocks new work but does not cancel open obligations (matrix §12.5 permitted reading; plan §5.4 #9). The matrix's own `[OPEN]` note remains until folded by the founder/architect; EP-04 does not edit the matrix. | Founder / architect (recorded) | Shapes `EP-04-011`, `014`, `024`; folding into matrix is separate |
| 10 | **Cancellation edge cases** | **OPEN — G0-10** | Plan §5.4 #10 requires the exact "before dispatch" vs "after dispatch" boundary (paid/accepted with no rider assigned; rider assigned; rider picked up; delivered). **Not decided here.** A proposal will be prepared with `EP-04-033`; it is not settled by this record. Fixed baseline from D-04-06: before dispatch = full refund; after dispatch = dispute only. | Founder / architect | Final cancellation logic in `EP-04-012`, `020`, `024`, `033`, `034`; full cancellation path in `EP-04-060` |

### 4A. Mapbox / `GeoProvider` configuration contract (G0-07)

Recorded at EP-04 entry from D-04-03 and plan §5.4 #7; implemented by `EP-04-013` and consumed by
`errands`/`logistics` only through the platform `GeoProvider` interface.

| Aspect | Contract |
|---|---|
| **Port** | `GeoProvider` in the `platform` module: geocoding, distance, radius query and static map. No feature module imports Mapbox or constructs a provider client. |
| **Adapter** | Mapbox adapter in `server/src/integrations/mapbox/*`; deterministic test fake for CI and unit/integration tests. |
| **Secret key** | `MAPBOX_ACCESS_TOKEN` — source `config`; classification **`secret`**; `requiredIn: []` (boot must not require it so the API/worker still starts; geo/dispatch refuses closed when unset). Injected by the deployment secret store (Fly secret for API/worker) only; never in client bundles, source, logs, error payloads, analytics or evidence. |
| **Base URL** | `MAPBOX_BASE_URL` — source `config`; classification `public`; validated `https://` URL; default `https://api.mapbox.com`. |
| **Timeout** | `MAPBOX_REQUEST_TIMEOUT_MS` — source `config`; classification `public`; integer, default `5000`, range `500`–`30000`. |
| **Retries** | `MAPBOX_MAX_RETRIES` — source `config`; classification `public`; integer, default `1`, range `0`–`3`, bounded backoff; no unbounded retry. Exact keys to be added to `config/configuration-contract.json` by `EP-04-013`. |
| **Key management** | Token rotation is a routine secret rotation; no token is ever committed, printed, logged or copied into evidence. If a token is exposed, report location/type only and rotate. |
| **Staging/CI** | Staging uses a limited/test token and synthetic addresses. CI uses the deterministic fake and makes no live provider call. No production key or production address data is used in EP-04. |
| **Failure behaviour** | Timeout/malformed/5xx/429/provider-unavailable → stable fail-closed error (`GEO_PROVIDER_UNAVAILABLE` family) on geo queries; dispatch radius broadcast refuses to run; existing orders/errands/deliveries remain readable. No silent fallback distance, mock result or cached stale radius. |
| **Privacy** | Address/coordinate values are redacted from logs and errors; only the parties/scoped admin see delivery details through participant-scoped projections; no exact address in notifications, analytics or public projections (G0-05). |
| **Scope boundary** | Geocoding, distance/radius and static map only. No routing optimisation, fleet planning, optimisation, ETA optimisation or provider incentive logic (EP-05). No AI. |
| **Processor/legal** | Mapbox is an external data-receiving processor; standards §19.6 (`AUD-32`–`AUD-38`) obligations apply: record the processor/data inventory when the adapter is enabled. Cross-border transfer/lawful-basis questions remain `[OPEN]` with founder/counsel; this record asserts no legal basis. |

---

## 5. Repository observations at entry

Inspected on 2026-12-21; no application code was changed by this task.

| Area | Observed state |
|---|---|
| **Modules and schemas** | Ten-module skeleton exists. `server/src/modules/market/index.ts`, `errands/index.ts` and `logistics/index.ts` are empty module boundaries; `market`, `errands` and `logistics` schemas exist empty in `supabase/migrations/20261107000100_initial_schemas.sql` with no application tables. `platform` has no `GeoProvider`. `finance`, `profile`, `admin`, `messaging` and `services` are implemented and consumable through public interfaces. |
| **Shared contracts** | `packages/shared/src` holds activities (all six including `market.buy`, `market.sell`, `errands.request`, `logistics.provide`), capabilities (IDs registered for market/errands/logistics), errors, finance, labels, messaging, pagination, ranking, routes, services, taxonomy, verification. EP-04 commerce/errand/logistics/geo/split contracts do not exist yet. |
| **Capability computation** | `server/src/domain/capabilities.ts` is pure and default-deny. Current rules to align in EP-04-002: `market.order.place` uses unconditional `kyc: true` whereas matrix §9.3 requires activity + KYC **above threshold** (finance limit evaluates threshold); `logistics.pool.browse` is activity-only whereas D-04-02/EP-04 plan TG-03 require approved identity/logistics lane + KYC `tier_1`+ for dispatch pool visibility/acceptance; `logistics.assignment.accept` already requires activity + logistics lane + KYC. Errand create/cancel/track match matrix (activity only). Seller publish/inventory/fulfil/invoice/earnings match matrix (seller lane; earnings adds KYC). |
| **Finance** | `server/src/modules/finance/index.ts` exposes `LedgerService`, `EscrowService` (`ESCROW_ACTIVITIES` already includes `market.buy`, `services.hire`, `errands.request`), `WalletService`, `FinanceLimitService`, `PayoutAccountService` (including `hasVerifiedPayoutDestinationInTransaction`), `PayoutRequestService`, `PayoutExecutionService`, `ReconciliationService` and idempotency/provider-reference interfaces. Escrow transitions enabled for BD-D03 (`held → released/refunded/cancelled`, `disputed → released/refunded`); no multi-payee split, delivery/errand fee configuration, seller/rider earnings schedule or 48-hour three-party auto-release exists yet. Paystack is the sole active provider; VFD retired. |
| **Profile / admin / platform** | Six verification lanes, business profile (`getBusinessForAccount`), KYC tier and evidence controls exist. `admin` exposes governance, dispute and approval/case/evidence spine. `platform` exposes audit, idempotency, outbox, taxonomy and payment-provider settings; no geo. |
| **Worker / integrations** | Lease-based outbox worker, reconciliation worker, evidence-scan worker and services release worker exist. Integrations provide Paystack, R2 storage (`private-documents`, `public-media`), ClamAV scanner, ZeptoMail email adapter/templates and unconfigured SMS seam. No Mapbox adapter. |
| **Frontend** | `src/app/App.tsx` contains prototype screens for Local Market (`market-*`, `product-detail`, `cart`, `checkout`, `order-confirmation`, `orders`, `order-detail`), Seller (`seller-*`), Errand (`errand-*`) and Logistics (`logistics-*`), with `MarketShell`/`Sidebar`/`TopBar`. `src/app` currently registers only EP-01 slice plus EP-03 Client/Professional routes; `src/features/services/{client,professional,contracts}` and `src/features/finance` provide the EP-03 UI patterns. `src/app/App.tsx` remains the visual authority and is never edited. |
| **Governance and gates** | `scripts/check-work-packages.mjs` recognises EP-04 stage-block identifiers. At entry `pnpm docs:check` = `work-package governance: PASS (5 phase plans, 151 allocated identifiers)`; `format:check` OK. Existing gates: typecheck, lint, boundaries, migrations, contract, OpenAPI, RLS/DB probes, visual regression, secret/dependency scan, seeded failure proofs. |
| **Staging / production** | `GET https://staging.hivorr.com/api/v1/health/ready` observed `2026-12-21T05:05:30.635Z`: `releaseSha: eb278301708721883f40b21390f5fa1882617988`, `status: ready`, `configuration: ok`, `database: ok` (the EP-04 plan merge commit). Staging runs Paystack test mode and synthetic data; EP-03 closure evidence is on `3d66cc8`/`bac7e11`. Production was not changed and no real money has moved. |

---

## 6. Entry-gate blockers and owners

| ID | Blocker | Owner | Effect | Closure evidence | State |
|---|---|---|---|---|---|
| **B-01** | EP-03 exit through G5 not evidenced | Founder | Phase cannot open | `EP-03-G5-CLOSURE.md` signed 2026-12-21; `C24` met; tally 22 / 2 partial accepted / 0 NA / 0 unmet; evidence index and review linked | **CLOSED 2026-12-21** |
| **B-02** | Map / geo provider undecided | Founder | Dispatch and errands blocked | D-04-03 Mapbox behind `GeoProvider`; routing optimisation deferred EP-05; contract §4A | **CLOSED 2026-12-21** |
| **B-03** | Logistics verification lane operating and SLA unrecorded | Founder / operations | Phase cannot open | D-04-04 SLA same as trade lane; founder attestation; staging timing evidence `EP-02-070` §5e (`CASE-B4487BF20` ~17 min) | **CLOSED 2026-12-21** |
| **B-04** | BD-D04 launch configuration does not name commerce and errand | Founder | Scope ambiguous | D-04-01 Buy/Sell/Errand/Provide logistics in scope and launch configuration; NGN only | **CLOSED 2026-12-21** |
| **B-05** | Split arithmetic not specified/signed off | Founder | Multi-payee settlement blocked | D-04-05 full financial rule recorded in §3.1 | **CLOSED 2026-12-21** |

All entry-gate blockers are closed. Task-level G0 items in §6.1 are not phase-entry blockers; each
blocks only its dependent packages.

### 6.1 Task-level G0 decisions (required before the affected task)

| ID | Decision | Owner | State | Blocks |
|---|---|---|---|---|
| **G0-01** | Rating/review semantics for commerce and errands | Founder / architect | **OPEN** — no default; proposal with EP-04-040 | EP-04-040, 041, 054 |
| **G0-02** | Fee configuration values/effective dates | Founder / operations | **Rule DECIDED (D-04-05); exact values operator-seeded; staging synthetic only** | Production/G4 configuration; not engine implementation |
| **G0-03** | Proof-of-delivery media rules and retention | Founder / architect; counsel | **OPEN** — fixed baseline private/scanned/signed/audited + retain-and-hold; photo/signature/note rules undecided | EP-04-021 final acceptance rules, 053/054 proof UX, 060 proof path |
| **G0-04** | Multi-stop semantics | Founder / architect | **CONFIRMED READING** — one buyer payment, one rider assignment, ordered stops, per-stop completion; no per-stop split | Unblocks EP-04-020, 021, 054 |
| **G0-05** | Tracking precision/frequency and retention | Founder / architect; counsel | **Baseline DECIDED; precision/retention OPEN** — parties only, no addresses/contacts in public projections/logs/notifications/analytics; retain-and-hold | EP-04-022 final precision, 042/043 content |
| **G0-06** | Carried EP-03/EP-02 residuals | Architect / founder | **RECORDED CARRY-OVERS** — not fixed | Cross-cutting; pre-production/G4 conditions |
| **G0-07** | Mapbox configuration and key management | Founder / architect | **RECORDED** — §4A contract | Unblocks EP-04-013, 020, 060 |
| **G0-08** | Business-backed stores | Founder / architect | **CONFIRMED READING** — verified business profile + authorised representative; not second account | Shapes EP-04-011, 015, 051, 053 |
| **G0-09** | Activity deactivation with open obligations | Founder / architect | **CONFIRMED READING for EP-04** — open orders/errands/deliveries remain completable; deactivation blocks new work | Shapes EP-04-011, 014, 024; matrix folding separate |
| **G0-10** | Cancellation boundary (before vs after dispatch) | Founder / architect | **OPEN** — no default; proposal with EP-04-033 | EP-04-012, 020, 024, 033, 034 final cancellation logic; 060 cancellation path |

---

## 7. What this record does not do

- It does not mark any implementation task ready or completed; `EP-04-002` is the next eligible task.
- It does not decide G0-01, G0-03, G0-05 precision/retention or G0-10; those remain `[OPEN]` with
  owners and blocking effects. It does not decide production fee values, retention periods,
  KYC/AML applicability or consumer-protection terms; no legal or compliance conclusion is made.
- It does not edit `ARCHITECTURE.md`, `VISION.md`, the permission matrix, the database rules, the
  standards, `VISUAL-IDENTITY.md` or `src/app/App.tsx`.
- It does not create a second decision register; `ARCHITECTURE.md` §16.4 remains the single
  consolidated register.
- It does not create application code, schema, migration, capability, configuration, dependency or
  runtime secret.
- It does not assert that the phase plan was separately signed as a document; the founder's
  instruction to execute EP-04 and the 2026-12-21 recorded entry decisions opened the phase.
- It does not approve production, satisfy G4, or claim EP-03 residuals are fixed.
- It does not claim compliance, certification, audit-readiness or production readiness.

---

## 8. Next action

1. **`EP-04-002` — Shared commerce, errand, logistics and split contracts** is eligible: extend
   `@hivorr/shared` with the EP-04 vocabulary, capability inputs, error semantics and OpenAPI
   components; align capability rules with matrix §9.3 and D-04-02/TG-03.
2. **`EP-04-003` — Deterministic dispatch, pricing and split specification** follows EP-04-002;
   write the deterministic dispatch/pricing/split specification and fixture set from D-04-03/D-04-05/D-04-06.
3. Before `EP-04-040`, `EP-04-021` final proof rules, `EP-04-022` final precision and `EP-04-033`
   final cancellation logic, the corresponding owner must record G0-01, G0-03, G0-05 and G0-10.
4. Operator seeding of fee configuration remains a separate act; staging uses labelled synthetic
   rows only and no code default is allowed.

---

## 9. Amendment log

| Version | Date | Change | Approval |
|---|---|---|---|
| 0.1 | 2026-12-21 | Initial entry record: EP-03 G5 verification, entry decisions D-04-01–D-04-08 transcribed from plan §5.3, G0 readings, Mapbox configuration contract, repository observations, blockers closed, task-level G0 register. Phase entry gate met 5/5; EP-04 opened; EP-04-001 completed. | Founder phase authorisation and 2026-12-21 entry decisions recorded in the EP-04 plan §5.3 |
