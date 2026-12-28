# EP-03 — Phase Overview
## Two-Party Transaction Engine & Professional Services Platform

| Field | Value |
|---|---|
| **Phase ID** | `EP-03` |
| **Phase name** | Two-Party Transaction Engine & Professional Services Platform |
| **Roadmap phase served** | Phase 1 — anchor cluster launch |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-03 — Two-Party Transaction Engine & Professional Services Platform.md` |
| **Phase record root** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/` |
| **Task documentation root** | `documents/Task-Implementation/EP-03/` |
| **Entry record** | `EP-03-ENTRY-RECORD.md` — `SIGNED`, 2026-12-20 |
| **Phase status at this overview** | **`Closed`** — G5 signed by the founder 2026-12-21 via explicit written instruction "approved". 26 of 26 tasks completed; `C24` **Met**; evidence index tally **22 met, 2 partial (C18, C19 accepted as disclosed with conditions), 0 not applicable, 0 unmet**; EP-03 closed through G5 on staging evidence; `EP-04` not opened and remains subject to its own entry gate; production/G4 separate. Task-level G0 package recorded 2026-12-20 (G0-08/G0-09 interim only; open items carried) |
| **Total tasks** | **26** (`001`–`063`, per the approved plan §10) |
| **Completed** | 26 (`EP-03-001`, `EP-03-002`, `EP-03-003`, `EP-03-010`, `EP-03-011`, `EP-03-012`, `EP-03-013`, `EP-03-020`, `EP-03-021`, `EP-03-022`, `EP-03-023`, `EP-03-024`, `EP-03-030`, `EP-03-031`, `EP-03-032`, `EP-03-033`, `EP-03-040`, `EP-03-041`, `EP-03-050`, `EP-03-051`, `EP-03-052`, `EP-03-053`, `EP-03-060`, `EP-03-061`, `EP-03-062`, `EP-03-063`) |
| **In progress** | 0 |
| **Requires review** | 0 |
| **Blocked** | 0 |
| **Pending** | 0 |
| **Closure authority** | Founder, on the architect's recommendation, through G5 (`EP-03-063`) |

> **Why this file exists.** The phase plan defines what EP-03 must achieve. This overview, the tracker and the 26 task documents turn that plan into the execution record required by the development protocol. They do not open the phase and they settle no `[OPEN]` decision.

---

## 1. Phase objectives

EP-03 builds the reusable **two-party transaction engine** and launches the **professional services flow** — one requester, one provider, no dispatch and no multi-party split:

1. Service listings, professional portfolio and proof-of-work, public discovery and search.
2. Job posting and applications with ownership and no-self-dealing checks.
3. Deterministic, server-side ranking and matching with documented inputs — no AI and no client-supplied score or weight.
4. An engagement/contract state machine with exactly two parties and participant-only access.
5. Milestones, deliverables, proof-of-work submission and client decision states.
6. Escrow funding and release through the EP-02 ledger and escrow accounts, governed by BD-D03.
7. Effective-dated fee application and server-computed gross, fee and net earnings, governed by BD-D02.
8. Double-blind reviews and ratings under rules recorded at G0.
9. Scheduling and appointment management without map, geo-radius or dispatch.
10. Context-scoped encrypted messaging and idempotent transactional notifications.
11. Services disputes reusing the admin case/evidence/approval spine, dual control and audit.
12. Earnings visibility with KYC-gated withdrawal through the EP-02 shared wallet.
13. Client (Hire) and Professional (Offer services) surfaces that preserve the prototype's visual identity.
14. Staging evidence: the full cycle, every deny path, reconciliation statement and visual regression.

EP-03 does **not** enable Buy, Sell, Errand, logistics, dispatch, multi-party split, AI assistance, subscriptions or promoted placement. Those belong to EP-04 or later phases.

---

## 2. Scope

### 2.1 In scope

- **Professional Services (`services`)** — service listings, professional portfolio/proof-of-work, job posts, applications, engagements/contracts, milestones and deliverables, scheduling/appointments, double-blind reviews and ratings, deterministic discovery/ranking, services earnings read model, services dispute linkage.
- **Messaging and notifications (`messaging`)** — context-scoped threads, messages, read state, private attachments, notifications, delivery attempts and transactional email/SMS templates through the existing outbox/worker seam.
- **Finance integration** — escrow funding and release through the EP-02 ledger/escrow accounts; fee and earnings postings; KYC-gated earnings and withdrawal through the shared wallet; reconciliation visibility. EP-03 consumes `finance` through public interfaces; it does not rebuild the ledger or provider port.
- **Control and governance integration** — services dispute cases, evidence links, approvals/dual control and audit access through the existing admin/CP spine; no second admin model.
- **Frontend** — Client (Hire) and Professional (Offer services) discovery, listing, job, application, contract, milestone, review, dispute, earnings and messaging surfaces; financial-action dialogs and deny states; responsive visual regression.
- **Staging and evidence** — full-cycle E2E, deny-path tests, reconciliation statement, visual regression, phase review and G5 closure record.

### 2.2 Out of scope — EP-03 must not build these

- Buy, Sell, Errand, logistics, dispatch, delivery tracking, carts, stores, seller inventory, or any EP-04/EP-05 activity.
- Multi-party orders, multi-payee splits, platform orchestration of third-party fulfilment or any flow where more than two accounts hold the transaction interest.
- AI ranking, AI matching, AI assistance, automated decisions or any model call.
- Subscriptions, promoted placement, paid visibility or advertising.
- Fee numbers, escrow holding periods, dispute outcomes, refund rules or cancellation policies not decided under BD-D02/BD-D03. Undecided transitions stay disabled.
- Multi-currency conversion or FX; only the approved launch currency may be enabled.
- Lending, credit, crypto, digital assets or stored value beyond the approved EP-02 wallet/ledger model.
- Rebuilding EP-01 identity/capability/audit/RLS/worker/outbox, EP-02 verification/KYC/evidence/taxonomy/ledger/wallet/payout/provider/reconciliation, or the Control Portal case/evidence/approval spine. Those are consumed as dependencies.
- VFD or any new payment provider. VFD is retired by the founder decision of 2026-12-20; Paystack is the sole active provider.
- Production deployment or G4.
- Any edit to `src/app/App.tsx`, `VISUAL-IDENTITY.md`, the permission matrix, the database rules or `ARCHITECTURE.md`.

---

## 3. Functional and technical requirements

### 3.1 Functional

- A trade-approved professional publishes a service and portfolio; a Client discovers it, posts a job or hires from an application, funds milestones through escrow, reviews delivery, releases funds and reviews the completed work.
- An unverified professional cannot publish a service, apply to a job or accept work; drafts remain private until approval.
- Personal jobs require `services.hire` active; business-backed jobs require the verified business profile and an authorised representative.
- An account cannot apply to its own job or be both parties to one engagement.
- Deterministic ranking produces the same ordered result from the same approved server inputs.
- Contract and milestone transitions are validated in the service layer and constrained in the database.
- Escrow funding and release post balanced, idempotent ledger entries through EP-02 interfaces; only BD-D03-approved transitions execute.
- Gross, fee and net earnings are server-computed from effective-dated configuration; missing configuration denies; `tier_0` receives nothing and cannot withdraw.
- Reviews are accepted only after completion and follow the recorded double-blind and reveal rules.
- Messaging threads are context-scoped and readable only by participants; attachments are private, scanned and audited.
- Notifications are idempotent, versioned and PII-free in logs and analytics payloads.
- Services disputes are party-only, evidenced and routed through the admin case/approval spine.

### 3.2 Technical (TG-01 – TG-20)

| ID | Technical goal | Measure |
| --- | --- | --- |
| **TG-01** | Two-party invariant | Database and service tests reject a third party, self-engagement and any second payee on one engagement. |
| **TG-02** | Trade-lane gate | Unverified professional cannot publish a service or apply; a draft may exist without public visibility; the deny is proven in service tests and RLS where applicable. |
| **TG-03** | Deterministic ranking | Given the same approved inputs, ranking produces the same ordered result; no client-supplied score or weight is accepted; no AI is called. |
| **TG-04** | Discovery contract | Service/professional search is cursor-paginated, documented in OpenAPI and returns only public projections. |
| **TG-05** | Job and application ownership | Only the job owner can review applications; an account cannot apply to its own job; another account cannot read or mutate the job's private applications. |
| **TG-06** | Contract and milestone integrity | Every contract and milestone transition is validated by a state machine and database constraint; illegal transitions fail. |
| **TG-07** | Escrow release integrity | Funding and release post balanced ledger entries through the EP-02 ledger; release is idempotent and only a BD-D03-approved transition can execute. |
| **TG-08** | Fee and earnings correctness | Platform fee and net earnings are computed server-side from effective-dated configuration; property tests cover rounding and reversal; missing configuration denies. |
| **TG-09** | Double-blind reviews | A review is accepted only after completion, hidden from the counterparty until the reveal rule is met, and protected from silent edit/delete. |
| **TG-10** | Dispute governance | A services dispute links to the admin case/evidence/approval spine; dual control is enforced where required; outcomes are limited to approved BD-D03 transitions. |
| **TG-11** | Messaging privacy | Only thread participants can read/send; non-participants receive not-found semantics; attachments are private, scanned where applicable and audited. |
| **TG-12** | Notification idempotency | Replaying an outbox event produces one notification/delivery attempt; templates are versioned; no PII appears in logs. |
| **TG-13** | Earnings and withdrawal gating | `tier_0` receives no earnings and cannot withdraw; `tier_1+` operates within configured limits and bound destination rules from EP-02. |
| **TG-14** | Audit completeness | Every services and messaging mutation on the EP-03 audit list emits an in-transaction event with actor, target, before/after summary, reason where required and correlation ID. |
| **TG-15** | RLS fails closed | Every new `services` and `messaging` table has `FORCE ROW LEVEL SECURITY`, one policy per operation and both allow and deny tests. |
| **TG-16** | Idempotency | Client idempotency keys and provider/outbox events apply once; replay returns the original result without a second ledger or state effect. |
| **TG-17** | Visual fidelity | Client and Professional surfaces match the prototype and approved tokens at 375 / 768 / 1280; no new hex, font, size or radius. |
| **TG-18** | No out-of-scope flow | Route manifest, import boundaries and tests prove EP-03 added no Buy/Sell/Errand/logistics/dispatch/multi-party split/AI/subscription/promoted flow. |
| **TG-19** | Staging proof | The full cycle and deny paths run against the deployed staging digest with the sandbox provider, not a local build. |
| **TG-20** | Quality gates honest | Typecheck, lint, tests, contract, migration, RLS, visual, dependency and secret gates are blocking and proven to fail when seeded. |

---

## 4. Dependencies and prerequisites

### 4.1 Entry gate — met, 2026-12-20

| Condition | State | Evidence |
|---|---|---|
| EP-02 exit through G5 | **Met** — 2026-12-20 | `EP-02-G5-CLOSURE.md` signed; `C24` met; `C14` Not applicable — VFD retired; tally 23 met / 0 partial / 1 not applicable / 0 unmet |
| BD-D03 decided (escrow timing and dispute rules) | **Met — decided 2026-12-20** | Client acceptance releases immediately; 7-day auto-release after deliverable submission if no Client action and no open dispute; disputes while held; outcomes full release, full refund to wallet or partial split via dual control; refunds to internal wallet; cancellation before deliverable full refund, after submission only via dispute; failed payment never funds; chargeback/reversal triggers finance hold/manual review and blocks auto-release (`EP-03-ENTRY-RECORD.md` §3.1) |
| BD-D04 decided (launch configuration naming services in scope) | **Met — decided 2026-12-20** | `services.hire` and `services.offer` included in the launch configuration; Buy, Errand, Sell and Logistics decided separately in their own phases (`EP-03-ENTRY-RECORD.md` §3.1) |
| Trade verification lane operating within its SLA | **Met — recorded 2026-12-20** | Median submission→decision ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours); founder attestation; staging evidence 2026-12-20 trade submitted ~05:50:33Z, approved 06:02:09Z (~12 min), all six lanes decided 06:02–06:07Z (`EP-02-070` §5e) |
| Ranking engine inputs documented and free of client-supplied authority | **Met — approved 2026-12-20** | Server-controlled inputs, deterministic order, tie-breakers and exclusions approved (`EP-03-ENTRY-RECORD.md` §3.1, §4A); no client score/weight/eligibility, no AI, no paid promotion; EP-03-003 writes the specification and fixtures |

**Result:** 5 of 5 entry conditions met. EP-03 is **`Closed` through G5 on staging evidence (2026-12-21)**; 26 of 26 tasks are `COMPLETED` (`EP-03-001`–`EP-03-063`). The founder signed `EP-03-G5-CLOSURE.md` via explicit written instruction "approved" on 2026-12-21. `C24` is **Met**; `C18`/`C19` remain partial accepted as disclosed with conditions; evidence index tally is **22 met, 2 partial (C18, C19), 0 not applicable, 0 unmet**. The task-level G0 package was recorded 2026-12-20 in `EP-03-ENTRY-RECORD.md` §3.2: G0-03 (10% after two-quarter zero-commission period; operator seeding; no code default), G0-05 (TLS/at-rest, server-side scanning/abuse access, no E2EE claim), G0-06 (scheduling rules), G0-07 (screen composition), G0-08 interim (retain-and-hold; numeric periods open with founder/counsel), G0-09 interim (no AML reporting path; applicability open with founder/counsel), G0-10 (1 active verified payout destination; fail-closed until configured) and the portfolio publication/privacy rule. G0-01 (NGN only), G0-02 (contracts/milestones), G0-04 (review semantics) and G0-11 (no self-dealing exceptions) were decided 2026-12-20. `EP-03-062` review records `C23` met, H-01/H-02 mitigated in PR #313, residuals accepted/carried at G5, and `D-072-01` non-independence. **EP-04 is not opened** and remains subject to its own entry gate; production/G4 are separate; `main` remains `e70227c7133f7656429eaad2c9dec289ec981e3a`.

### 4.2 Internal dependencies

- EP-02 G5 closure (hard prerequisite): verification lanes, KYC tiers, private evidence storage and scanning, control review and dual control, taxonomies, ledger, escrow structure, wallet views, limits, idempotency, payer-matched deposits, payout accounts, reconciliation, Paystack provider port and adapters, audit and RLS patterns.
- EP-01 identity, capability engine, audit, RLS, transaction foundation, worker/outbox seam, design system, visual baseline, generated OpenAPI client and route manifest.
- CP-002 / CP-003 / CP-005 / CP-006 / CP-012 (admin authorisation, capability context, audit contract, admin schema, role administration) and CP-016 / CP-017 / CP-019 / CP-020 (case spine, evidence, review, approvals).

### 4.3 External dependencies

- Paystack test mode — sole active provider; staging verified in test mode; VFD retired and not pursued.
- Cloudflare R2 buckets `private-documents` and `public-media` — existing storage seams; private reads signed and audited.
- Transactional email/SMS providers — existing EP-01/EP-02 adapters and outbox seam.
- Cloudflare / Fly.io staging — existing EP-01 topology; staging currently deployed.
- Counsel on consumer protection, dispute/refund terms, KYC/AML applicability and numeric retention periods — **open**; G0-08/G0-09 interim positions are retain-and-hold and no reporting path, not legal determinations.
- BD-D04 launch configuration, trade-lane SLA and ranking input authority — **recorded 2026-12-20** (`EP-03-ENTRY-RECORD.md` §3.1).

### 4.4 EP-02 carry-overs inherited — do not assume fixed

| Item | State |
|---|---|
| `M-02` shared rate-limit store | Per-process limiter; move to shared store before multi-instance API. Open pre-production condition |
| `M-03` public webhook rate limit | No rate limit on public Paystack webhook; add before public launch. Open pre-production condition |
| `EP-02-044` raw storage / async processing | Accepted deviation with a pre-public-launch durable replay/async condition |
| `H-01` residual test depth | Real-pool two-session payout concurrency integration test before production |
| `L-02` payout request row | Refused execution leaves `REQUESTED` row with no cancel/expiry; no money moves |
| `PAYOUT_ACCOUNT_MAX_ACTIVE` | Decided 2026-12-20 as 1 active verified payout destination at launch; binding remains fail-closed until configured |
| Retention periods (`DAT-34`, `AUD-47`, register #7) | G0-08 **interim** 2026-12-20 — retain-and-hold; no deletion or purge path; numeric periods remain open with founder/counsel |
| KYC/AML applicability (`AUD-07`, `AUD-33`, standards §16 #25) | G0-09 **interim** 2026-12-20 — no AML reporting path built; applicability remains open with founder/counsel |
| KYC tier caps | Provisional pending counsel; configuration rows, not code defaults |
| Verification vendor | Not formally selected; delivered path is the control review queue |
| Reviewer independence | No independent second reviewer; `D-072-01` recorded limitation; founder G5 is closure authority |
| Live/sandbox payout certification | Not claimed; staging evidence is Paystack test-mode evidence |
| `EP-02-042`/`043`/`044`/`050`/`053` | Remain `IN PROGRESS` on partial scope accepted at G5; not converted to `COMPLETED` |

---

## 5. Task execution sequence

| Order | Task | Title | Dependencies | Status |
|---:|---|---|---|---|
| 1 | `EP-03-001` | Entry gate closure and decision register | EP-02 G5; founder/architect decisions; `VISION.md` §10; roadmap §21 | **COMPLETED** — entry gate met 2026-12-20; BD-D03/BD-D04 decided, trade-lane SLA recorded, ranking inputs approved; entry record signed |
| 2 | `EP-03-002` | Shared services contracts, capability inputs and error semantics | EP-03-001; EP-02 shared contracts | **COMPLETED** — shared services/messaging/ranking contracts, aligned `services.*` capability rules, five error codes with denial copy, OpenAPI component schemas published |
| 3 | `EP-03-003` | Deterministic ranking and matching specification | EP-03-001; EP-03-002 | **COMPLETED** — specification `ep03-v1`, exclusion/filter vocabulary, engine contract and fixture set with deterministic validation |
| 4 | `EP-03-010` | Services schema, RLS and constraints | EP-03-002 | **COMPLETED** — 14 services tables + earnings view, forced RLS, constraints/triggers/grants; PostgreSQL 17 probes pass |
| 5 | `EP-03-011` | Service listing, discovery and search | EP-03-010; EP-03-002 | **COMPLETED** — G0-01 NGN only; listing service/controller, publish gate, ownership, ETag/If-Match, audit declarations, deterministic cursor search, public projections, forward-only engagement-count helper and PostgreSQL 17 probes |
| 6 | `EP-03-012` | Job posting and applications | EP-03-010; EP-03-002 | **COMPLETED** — personal/business job lifecycle, deterministic job discovery, application draft/submit/withdraw, owner-only review, self-apply block, audit declarations, ETag/If-Match, rate limits, RLS probes and OpenAPI/client |
| 7 | `EP-03-013` | Deterministic ranking and matching engine | EP-03-003; EP-03-010; EP-03-011; EP-03-012 | **COMPLETED** — pure `ep03-v1` engine (`prepare`/`rank`), keyset cursor, eligibility read-model lookups, listing/job discovery integration, three forward-only migrations, schema baseline and PostgreSQL 17 probes |
| 8 | `EP-03-020` | Engagement and contract state machine | EP-03-010; EP-03-012 | **COMPLETED** — hire from accepted application, immutable versioned terms snapshot, G0-02 milestone schedule, participant-only reads/mutations, idempotent creation, engagement state machine, audit declarations, forward-only terms migration, schema baseline and PostgreSQL 17 probes |
| 9 | `EP-03-021` | Milestone and deliverable workflow | EP-03-020 | **COMPLETED** — provider-only deliverable submission, client-only approve/reject/request-revision, revision loop, pure BD-D03 release eligibility, private signed/audited evidence with clean-scan gate, audit/outbox declarations, worker scan queue extension, forward-only evidence-workflow migration, schema baseline and PostgreSQL 17 probes |
| 10 | `EP-03-022` | Double-blind review and rating | EP-03-021 | **COMPLETED** — G0-04 review workflow, double-blind reveal, immutable responses, audited moderation, server-computed rating read model, forward-only review workflow migration, schema baseline and PostgreSQL 17 probes |
| 11 | `EP-03-023` | Scheduling and appointment management | EP-03-020; EP-03-002 | **COMPLETED** — G0-06 scheduling rules; participant-only UTC appointments with required IANA timezone/DST-safe validation, required reschedule/cancel reasons, no overlapping active appointments for either participant across engagements, 24-hour `appointment.reminder` outbox (replace/supersede), owner-only advisory availability windows, audit declarations, forward-only migration, schema baseline, PostgreSQL 17 probes, OpenAPI/client (149 paths) |
| 12 | `EP-03-024` | Portfolio and proof-of-work display | EP-03-011; EP-03-020 | **COMPLETED** — portfolio publication/privacy rule; owner-only CRUD and publish gate, public-media-only upload signing with owned registry, explicit public allowlist projection, private-reference guards, audit declarations, forward-only migration, schema baseline, PostgreSQL 17 probes, OpenAPI/client (157 paths) |
| 13 | `EP-03-030` | Escrow funding and release integration | EP-03-020; EP-03-021; EP-02 ledger/escrow interfaces; BD-D03 | **COMPLETED** — BD-D03 funding/release through EP-02 ledger/escrow, advisory-lock balance and concurrent-release protection, worker auto-release loop with least-privilege role, ledger-derived escrow statement with fee handoff slot, forward-only migration, schema baseline and PostgreSQL 17 probes |
| 14 | `EP-03-031` | Fee application and earnings | EP-03-030; BD-D02 fee configuration | **COMPLETED** — effective-dated fee configuration read (no seeded/hard-coded rate; missing/ambiguous denies), integer minor-unit half-up fee math with property-tested rounding/reversal, `services.earnings.receive` gate with `tier_0` denial, balanced fee-split release postings, idempotent append-only earnings projection, caller-only `GET /v1/services/earnings`, forward-only migration, schema baseline and PostgreSQL 17 probes |
| 15 | `EP-03-032` | Services dispute flow | EP-03-030; EP-03-031; EP-02 dispute/admin spine; BD-D03 | **COMPLETED** — party-only dispute on admin case/dispute/evidence/approval spine, private scanned/signed/audited evidence, constrained procedural statuses, BD-D03 outcomes via dual control (self-decision refused), atomic fee-split release/refund ledger and escrow/milestone/earnings execution, BD-D03 escrow transitions enabled, admin/services migrations, schema baseline, PostgreSQL 17 probes, OpenAPI/client (143 paths); retention retain-and-hold |
| 16 | `EP-03-033` | Earnings visibility and withdrawal integration | EP-03-031; EP-02 wallet/limits/payout accounts | **COMPLETED** — per-engagement/milestone earnings read model (professional-only), caller earnings view with server-computed gross/fee/net, withdrawal eligibility projection, shared EP-02 withdrawal path reuse with tier/limit/destination/balance gates, finance payout-destination read helper, OpenAPI/client (135 paths); `PAYOUT_ACCOUNT_MAX_ACTIVE` decided 1 active verified destination at launch, binding fail-closed until configured |
| 17 | `EP-03-040` | Encrypted messaging | EP-03-002; EP-03-020; EP-02 storage/evidence controls | **COMPLETED** — G0-05 scope; context-scoped threads/participants/messages/read state/private attachments, participant-only service + forced RLS, idempotent sends, scanner worker source, CLEAN-only signed reads/audit, forward-only migration, schema baseline, PostgreSQL 17 probes, OpenAPI/client (163 paths) |
| 18 | `EP-03-041` | Notifications and transactional delivery | EP-03-002; EP-03-020; EP-03-021; EP-03-030; EP-01 outbox/email adapters | **COMPLETED** — G0-05/G0-08 interim; versioned templates (16 events × 3 channels), one notification per event/recipient, per-channel delivery attempts, owner-only RLS + worker-only functions, outbox handlers for all 16 event types with idempotent replay and retry/backoff, email via existing adapter + unconfigured SMS seam, owner-only cursor feed/mark-read API with audit, additive recipient ids on domain events, forward-only migration, schema baseline, PostgreSQL 17 probes, OpenAPI/client (165 paths) |
| 19 | `EP-03-050` | Client (Hire) discovery and job surfaces | EP-03-011; EP-03-012; EP-03-013; EP-03-040; design system | **COMPLETED** — Client shell, app-shell Client route table (shared `ROUTE_IDS` unchanged) and all eight screens (Dashboard, Find Services, Post a Job, My Jobs, Applications, Messages, Payments, Profile) using approved tokens/primitives and generated client; server-returned values verbatim (NGN), no client ranking/financial calculation; explicit deny/empty states and confirmation dialogs; `expectResult` guard for returned error envelopes; additive Hire/on-brand token definitions with existing values unchanged; 61 targeted tests, 1331 full-suite tests, 26 real-PostgreSQL integration tests, 16 worker tests, 101 DB migration probes and browser verification at 375/768/1280 passed |
| 20 | `EP-03-051` | Professional (Offer services) listing and work surfaces | EP-03-011; EP-03-012; EP-03-013; EP-03-024; EP-03-033; EP-03-040 | **COMPLETED** — Professional shell, app-shell route table under `/earn/services` (shared `ROUTE_IDS` unchanged) and all seven screens (Dashboard, Find Work, My Jobs, Messages, Earnings, Earnings Analysis, Profile & Settings with service listing and portfolio management); green Offer accent with additive `--hivorr-gradient-offer` token (existing values unchanged); server-returned gross/fee/net, earnings entries, wallet balances and withdrawal eligibility verbatim with no client calculation; explicit verification/activity/publish/apply/`tier_0` denial and empty states; drafts allowed before approval with publish/apply gated; portfolio public-media-only signed upload with no private evidence; shared `expectResult` guard and context-scoped Messages workspace reused; 81 targeted tests, 1351 full-suite tests, 26 real-PostgreSQL integration tests, 16 worker tests, 101 DB migration probes and browser verification at 375/768/1280 passed |
| 21 | `EP-03-052` | Contract, milestone, review and dispute UI | EP-03-020; EP-03-021; EP-03-022; EP-03-023; EP-03-030; EP-03-032; design system | **COMPLETED** — shared contract workspace in existing Client/Professional shells per G0-07 (no prototype edit, no new tokens); routes `/explore/hire/contracts` and `/earn/services/contracts` linked from Dashboard/My Jobs; Overview/Milestones/Escrow/Scheduling/Reviews/Disputes tabs; server-state/capability action visibility; approved `FinancialActionDialog` fund/release/approve/cancel with Idempotency-Key and browser-verified focus/Tab/Escape/focus-return/refusal; private evidence upload/read; double-blind reviews and party disputes; no client financial calculation; 93 targeted tests, 1366 full-suite tests, 26 real-PostgreSQL integration tests, 16 worker tests, 101 DB migration probes and browser verification at 375/768/1280 passed |
| 22 | `EP-03-053` | Visual regression and responsive verification | EP-03-050; EP-03-051; EP-03-052 | **COMPLETED** — extended existing `slice-e2e.mjs`/`visual/slice-baseline` with 29 EP-03 screens + 3 existing EP-02 screens = 32 screens × 3 widths = 96 deterministic PNGs and 32-screen manifest; synthetic fixtures; `--disable-partial-raster` determinism fix without lowering the threshold; three consecutive captures bit-identical and existing 9 baseline PNGs byte-identical; seeded 1 px change on a copy of the real baseline fails at `--threshold 0 --pixel-tolerance 2`; `pnpm test:gates` 27/27, slice `pnpm visual:check` no visual change, sign-in/design parity and full gates passed; no prototype/token/API/migration/CI change; baseline approval route recorded as visible PR diff review; inherited local-only `F-44` prototype login emoji difference documented |
| 23 | `EP-03-060` | EP-03 E2E suite and staging verification | EP-03-011/012/013/020/021/022/030/031/032/033/040/041/050/051/052; staging deployment | **COMPLETED** — deployed staging `b39a40705fdbf0a46c196b2702b2a7ee45f7e855` ran EP-03 E2E (80 PASS, 0 FAIL): full two-party cycle and every deny path, Paystack test mode, database ok; reconciliation escrow in 1000.0000 / released 1000.0000 / platform fee 100.0000 NGN from staging postings; fixed explicit participant filters for contract/milestone/dispute-list reads (staging role bypasses RLS), native select capture relayout and schema baseline; evidence `evidence/EP-03-060-staging-run.md`; no production change or real money movement |
| 24 | `EP-03-061` | Phase evidence pack and traceability index | Every EP-03 item | **COMPLETED** for the index artefact — maps all 26 work packages and C1–C24 to repository-relative evidence or explicit gaps; tally 20 met, 2 partial (C18 RLS runtime-role gap; C19 additive tokens/baseline approval route), 0 not applicable, 2 unmet (C23 review pending `EP-03-062`; C24 closure pending `EP-03-063`); partial/unmet register with owners/closing conditions; `REQ-001`–`REQ-022` R1–R5 traceability register with R1/R2 `[OPEN]`; plan §13 non-proofs and explicit non-closure statement; link audit and docs/format/secret/governance checks passed; documentation only; not closure and does not sign G5 |
| 25 | `EP-03-062` | Phase security and quality review | EP-03-061; OWASP and standards checklists | **COMPLETED** — review record `EP-03-062-REVIEW.md`; no critical finding; H-01 dispute-release financial-hold bypass and H-02 stale job-context messaging participants mitigated in separate PR #313 with unit/real-PostgreSQL tests; medium residuals M-01–M-11 and low residuals L-01–L-13 recorded with owners; `C23` met; non-independence `D-072-01`; C18/C19 partial and R1/R2 `[OPEN]`; not closure and G5 unsigned |
| 26 | `EP-03-063` | G5 phase closure record | EP-03-061; EP-03-062 | **COMPLETED** — founder signed `EP-03-G5-CLOSURE.md` on 2026-12-21 via explicit written instruction "approved"; `C24` **Met**; `C18`/`C19` partial accepted as disclosed with conditions; tally 22 met / 2 partial / 0 not applicable / 0 unmet; EP-03 **Closed** through G5 on staging evidence; EP-04 not opened; production/G4 separate |

Critical path: `001 → 002 → 003 → 010 → 011 → 012 → 013 → 020 → 021 → 030 → 031 → 040 → 050 → 051 → 052 → 060 → 061 → 062 → 063`. Off the critical path but on the phase-exit path: `022`, `023`, `024`, `032`, `033`, `041`, `053`.

---

## 6. Architectural considerations

1. **Two parties, one payee.** Exactly two accounts hold an interest in a transaction and exactly one payee is settled. Any flow needing a third party, dispatch or split belongs to EP-04.
2. **Service layer authoritative; RLS second line.** A passing policy does not replace a service check.
3. **Default deny.** Every new endpoint, table, state transition and public projection starts closed.
4. **No client authority.** Ranking, eligibility, fees, escrow state, milestone state and review reveal are server-computed.
5. **No shared tables.** `services` and `messaging` use public module interfaces/read models for `profile`, `finance`, `admin`, `platform` and `identity`; no cross-schema feature joins.
6. **Migrations are self-contained.** Each migration creates columns, keys, constraints, indexes, RLS, policies, grants and comments together; forward-only, expand/contract.
7. **Every RLS policy needs a deny test.** Allow-only coverage is untested.
8. **Money is decimal string and ledger-backed.** `numeric(20,4)` plus currency; no balance column; correction is a reversal; every money mutation is idempotent.
9. **Escrow release is policy-driven.** No release, refund or dispute outcome runs until BD-D03 defines it; the worker/API refuse unknown transitions.
10. **Evidence is referenced, never stored in the database.** Private documents use signed short-lived reads and audit; public portfolio media uses only `public-media`.
11. **Messaging is context-scoped.** Participant checks are enforced in service and RLS; no "view all" path outside scoped admin.
12. **Outbox events are transactional.** Notification and release side effects are written in the same transaction and consumed idempotently.
13. **Ranking is deterministic and auditable.** Approved inputs, tie-breakers and exclusions are documented; no AI or paid placement.
14. **Extraction is not redesign.** Client/Professional screens use existing shells, navigation and tokens; no new visual language; `src/app/App.tsx` is never edited.
15. **Evidence is an artefact a third party can inspect.** A status sentence is not evidence.

### 6.1 Existing repository foundation to consume (not rebuild)

- `server/src/modules/services/index.ts` and `server/src/modules/messaging/index.ts` are empty module boundaries; the `services` and `messaging` schemas exist in `supabase/migrations/20261107000100_initial_schemas.sql` with no application tables.
- `packages/shared/src` holds activities, capabilities, errors, finance, pagination, routes, taxonomy and verification contracts. Services capabilities are already registered in `CAPABILITY_IDS`; EP-03-002 must align their requirement rules with matrix §9.3 (the current rules omit trade for `services.job.apply` and `services.engagement.deliver`, identity for `services.service.publish` and `services.earnings.receive`).
- `server/src/domain/capabilities.ts` computes capabilities purely from server inputs and already accepts activity, verification and KYC inputs.
- `server/src/modules/finance` exposes `LedgerService`, `EscrowService`, `WalletService`, `FinanceLimitService`, `PayoutRequestService`, `PayoutExecutionService`, `ReconciliationService` and idempotency/provider-reference interfaces. Escrow release/refund/cancelled transitions are disabled in `packages/shared/src/finance.ts` and the database.
- `server/src/modules/profile` exposes activity, verification-lane and evidence services; `server/src/modules/admin` exposes governance authorisation and `DisputeService`; `server/src/modules/platform` exposes audit, idempotency, taxonomy and payment-provider settings.
- `server/src/worker` provides the lease-based outbox worker, reconciliation worker and evidence-scan worker; `server/src/integrations` provides Paystack, R2 storage, ClamAV scanner and ZeptoMail email adapters.
- `packages/app-shell`, `packages/design` and `apps/*` hold the route manifest, tokens, primitives and slice screens; `src/app/App.tsx` contains the Client (`emp-*`) and Professional (`pro-*`) prototype screens that are the visual authority.
- `scripts/check-work-packages.mjs` already recognises EP-03 as a stage-block plan.

---

## 7. Documentation method

- `PHASE_OVERVIEW.md` and `PHASE_EXECUTION_TRACKER.md` cover all 26 tasks.
- Every task has a document in `tasks/` using the standard 13-section format with its own implementation plan, DoD, acceptance criteria and test plan.
- `EP-03-001` was the first executed task and is `COMPLETED`: the founder's 2026-12-20 entry decisions met all five entry-gate conditions and opened EP-03.
- Each executed task has an execution record in `execution-records/`.
- Status vocabulary: `PENDING`, `IN_PROGRESS`, `COMPLETED`, `BLOCKED`, `REQUIRES_REVIEW` (approved protocol §15 and EES §9.1 mapping, 25 December 2026).
- A task moves to `COMPLETED` only when its task-specific DoD is satisfied and validated, its execution record exists, and—under the approved protocol—independent review, any required second review, condition disposition and explicit founder approval are recorded. A status sentence is not evidence.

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
- `documents/Engineering-Execution/Engineering-Phase-Plan/EP-03 — Two-Party Transaction Engine & Professional Services Platform.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-ENTRY-RECORD.md`
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md`
- `documents/Engineering-Execution/Platform-Architecture/PAYMENT-WALLET-ESCROW-ARCHITECTURE.md`
- `documents/Task-Implementation/EP-02/EP-02-EVIDENCE-INDEX.md`

---

**Overview status:** current to 2026-12-21. EP-03 is **Closed through G5** on staging evidence; task statuses change only through the tracker and an execution record.
