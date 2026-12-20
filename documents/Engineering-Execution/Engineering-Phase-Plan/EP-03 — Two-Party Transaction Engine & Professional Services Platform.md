# EP-03 — Two-Party Transaction Engine & Professional Services Platform
## Engineering Phase Plan

**Planning basis:** `documents/Engineering-Execution/Engineering-Execution-Structure/ENGINEERING_EXECUTION_STRUCTURE.md` (approved 4 Nov 2026, §6.6), `documents/Context/AGENTS.md`, `ARCHITECTURE.md`, `Unified-Account-and-Activity-Permission-Matrix.md`, `Database-Migration-and-Supabase-Data-API-Rules.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`, `VISUAL-IDENTITY.md`, `Business-Development-Roadmap.md`, `VISION.md`, and the signed `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md`.

> **Phase status verdict: `Not started`.** EP-03 cannot become `Ready`. EP-02 exited through G5 on 2026-12-20 and its inherited capabilities are available, but EP-03’s entry gate is not met: **BD-D03** (escrow timing and dispute rules) and **BD-D04** (launch configuration naming services in scope) are not fully decided, the trade verification lane’s operating SLA is not recorded, and the ranking engine’s inputs are not yet documented as free of client-supplied authority. This plan also awaits approval and no EP-03 task documents have been issued.
>
> **Repository observation.** The ten-module skeleton, `services` and `messaging` schemas (empty module boundaries), identity, capability engine, audit, RLS and transaction patterns, worker/outbox seam, verification lanes, KYC tier inputs, taxonomies, ledger and escrow account structure, payout-account binding, Paystack provider port (VFD retired), payer-matched deposits, reconciliation and visual baseline already exist from EP-01 and EP-02. EP-03 consumes them and does not rebuild them. `services` and `messaging` currently contain no application tables or services. Staging runs against Paystack test mode; no real money has moved and production remains outside EP-03.

---

## 1. Phase definition

| Field | Detail |
| --- | --- |
| **Phase ID** | EP-03 |
| **Phase name** | Two-Party Transaction Engine & Professional Services Platform |
| **Roadmap phase served** | Phase 1 — anchor cluster launch |
| **Phase priority** | High — first revenue-capable flow |
| **Phase status** | `Not started` — entry gate not met |
| **Entry gate** | EP-02 exit; BD-D03 decided (escrow timing and dispute rules); BD-D04 decided (launch configuration naming services in scope); trade verification lane operating within its SLA; the ranking engine’s inputs documented and free of client-supplied authority. |
| **Exit gate** | A complete cycle runs on staging with the sandbox provider: professional publishes → requester discovers → contract → milestone → escrow → release → review. Every deny path is proven by test: unverified professional cannot publish; `tier_0` cannot withdraw; a non-party cannot read the contract. No financial calculation exists in client code. |
| **Evidence of completion** | E2E run of the full cycle on staging; the deny-path test set; the OpenAPI contract for the services module; a reconciliation statement showing escrow in, release out and platform fee; the visual regression pass for every touched screen. |
| **Closure authority** | Founder, on the architect’s recommendation, through G5. |
| **Duration** | Not estimated. A phase is a gate, not a date (ED-01). |
| **Production release** | Out of scope. EP-03 exits on staging; G4 is a later decision. |

---

## 2. Phase objective and business capability

### 2.1 Phase objective

Build the reusable **two-party transaction engine** and launch the **professional services flow** — one requester, one provider, no dispatch and no multi-party split. EP-03 delivers service listings and discovery, job posting and applications, deterministic server-side ranking and matching, the contract and milestone state machine, escrow funding and release through the EP-02 ledger governed by BD-D03, fee and earnings application governed by BD-D02, double-blind reviews and ratings, encrypted context-scoped messaging and notifications, scheduling and appointment management, portfolio and proof-of-work display, the services dispute flow, earnings visibility with KYC-gated withdrawal, and trade-lane enforcement on publish, apply and accept.

EP-03 is the first phase where a stranger-to-stranger transaction completes. It proves the EP-02 trust and ledger controls under a real two-party flow while the state space is still small enough to test exhaustively.

### 2.2 Business capability being enabled

EP-03 enables the **Phase 1 anchor cluster** for Hire (`services.hire`) and Offer services (`services.offer`):

- **Hire (Client)** — a requester discovers professionals, posts a job, reviews applications, hires a professional, funds milestones through escrow, reviews delivery, releases funds and reviews the completed work.
- **Offer services (Professional)** — a verified professional publishes services and a portfolio, finds and applies for work, delivers milestones, receives earnings within KYC limits and withdraws through the shared wallet.
- **Trust proposition** — the trade verification lane gates professional supply; KYC gates earnings and withdrawal; escrow, milestones and reviews make stranger-to-stranger work accountable.
- **Financial integrity** — funds move only through the EP-02 ledger and escrow structure; fees and earnings are server-computed, idempotent, reconciled and attributable to the services activity.
- **Operational governance** — services disputes reuse the admin case/evidence/approval spine, dual control and audit; no staff approval is invented for the ordinary user withdrawal path.
- **Platform reuse** — `discover` is a capability inside Hire, not an activity; Client and Professional are derived roles, not account types; one account may hold both activities without self-dealing.

EP-03 does **not** enable Buy, Sell, Errand, logistics, dispatch, multi-party split, AI assistance, subscriptions or promoted placement. Those belong to later phases or separate decisions.

---

## 3. Engineering objectives

1. **Two parties, one payee.** Exactly two accounts hold an interest in a transaction and exactly one payee is settled. Any flow needing a third party, dispatch or split belongs to EP-04.
2. **The trade lane gates supply and demand.** Publishing a service, applying to a job and accepting/delivering work require the active activity, approved identity and approved trade lane; drafting may exist before approval, but no public visibility, application or engagement is allowed until the lane is approved. Business-backed jobs additionally require the business lane and an authorised representative.
3. **No self-dealing.** An account cannot apply to its own job or be both parties to one engagement. Ownership is checked inside the transaction, not in the client.
4. **Discovery is deterministic and server-side.** Ranking and matching use documented, server-controlled inputs and tie-breakers. No client-supplied score, weight or eligibility claim is trusted; no AI is used.
5. **Contracts and milestones are state machines.** Every transition is validated in the service layer, constrained in the database, audited in the same transaction and readable only by the parties (or a scoped admin).
6. **Escrow obeys the approved policy.** EP-03 consumes the EP-02 ledger and escrow accounts; release, refund and dispute transitions exist only where BD-D03 defines them. An undecided transition stays disabled, never invented.
7. **Fees are configuration, not code.** The fee structure and effective-dated rates come from BD-D02 decisions. Gross, fee and net are server-computed; missing configuration denies rather than assuming zero or a default rate.
8. **Money is ledger entries.** No balance column, no client calculation, no half-posted state. Every funding, release, fee, reversal and withdrawal posting is idempotent, balanced per currency and reconciled.
9. **Reviews are double-blind and evidenced.** Only a completed engagement can be reviewed; the reveal, editing and moderation rules are recorded at G0. Reviews cannot be edited or deleted silently and cannot be used to expose private evidence.
10. **Disputes reuse governance.** A services dispute is a typed case in the existing admin spine with private evidence, procedural states, dual control where required and outcomes only per BD-D03.
11. **Messaging is private and context-scoped.** Threads are scoped to a job, engagement, milestone or dispute; only participants can read or send; attachments use the private evidence/document controls; encryption scope and retention are explicit decisions.
12. **Notifications are transactional and idempotent.** Outbox events drive notifications and delivery attempts; templates are versioned and rendered server-side; no PII enters logs or analytics payloads.
13. **KYC gates earnings.** `tier_0` receives nothing and cannot withdraw; earnings and withdrawal use the EP-02 tier and wallet controls.
14. **Every services mutation writes audit.** Audit and state commit or roll back together; missing events fail a test.
15. **The visual identity survives.** Client and Professional surfaces reuse the prototype shells, navigation, approved tokens and primitives; every touched screen is covered at 375 / 768 / 1280.
16. **Evidence rule.** No roadmap item moves above `Not started` without a linked artefact; a phase is not complete because its tasks are.

---

## 4. Technical goals

| ID | Technical goal | Measure |
| --- | --- | --- |
| **TG-01** | Two-party invariant | Database and service tests reject a third party, self-engagement and any second payee on one engagement. |
| **TG-02** | Trade-lane gate | Unverified professional cannot publish a service or apply; a draft may exist without public visibility; the deny is proven in service tests and RLS where applicable. |
| **TG-03** | Deterministic ranking | Given the same approved inputs, ranking produces the same ordered result; no client-supplied score or weight is accepted; no AI is called. |
| **TG-04** | Discovery contract | Service/professional search is cursor-paginated, documented in OpenAPI and returns only public projections. |
| **TG-05** | Job and application ownership | Only the job owner can review applications; an account cannot apply to its own job; another account cannot read or mutate the job’s private applications. |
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

## 5. Scope guard

### 5.1 In scope

- **Professional Services (`services`)** — service listings, professional portfolio/proof-of-work, job posts, applications, engagements/contracts, milestones and deliverables, scheduling/appointments, double-blind reviews and ratings, deterministic discovery/ranking, services earnings read model, services dispute linkage.
- **Messaging and notifications (`messaging`)** — context-scoped threads, messages, read state, private attachments, notifications, delivery attempts and transactional email/SMS templates through the existing outbox/worker seam.
- **Finance integration** — escrow funding and release through the EP-02 ledger/escrow accounts; fee and earnings postings; KYC-gated earnings and withdrawal through the shared wallet; reconciliation visibility. EP-03 consumes `finance` through public interfaces; it does not rebuild the ledger or provider port.
- **Control and governance integration** — services dispute cases, evidence links, approvals/dual control and audit access through the existing admin/CP spine; no second admin model.
- **Frontend** — Client (Hire) and Professional (Offer services) discovery, listing, job, application, contract, milestone, review, dispute, earnings and messaging surfaces; financial-action dialogs and deny states; responsive visual regression.
- **Staging and evidence** — full-cycle E2E, deny-path tests, reconciliation statement, visual regression, phase review and G5 closure record.

### 5.2 Out of scope — EP-03 must not build these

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

### 5.3 Scope interpretations to confirm at G0

Recorded rather than resolved silently:

1. **Launch currency for services.** The prototype mixes USD on Hire/Professional screens with NGN elsewhere; the EP-02 ledger carries a currency dimension and staging runs NGN. EP-03-001 must confirm the single launch currency for services and prohibit mixed-currency display or conversion.
2. **Contracts and milestones at launch.** `VISION.md` §10 Q9 asks whether contracts and milestones are required at launch; EES §6.6 includes the contract/milestone state machine and exit cycle. EP-03-001 must record whether every engagement uses milestones and how a simple engagement is represented. No default is invented in code.
3. **Escrow release and dispute rules (BD-D03).** The release arrangements (daily, weekly, monthly, milestone and completion) are recorded, but dispute outcomes and refunds remain open. EP-03 builds only transitions the decision defines; undecided transitions stay disabled and tested as denied.
4. **Fee numbers (BD-D02).** The fee structure is recorded, while exact service rates remain open. Fee application reads effective-dated configuration; no rate is hard-coded and missing configuration denies.
5. **Ranking inputs and ordering.** EES §6.6 requires the ranking engine’s inputs to be documented and free of client-supplied authority. EP-03-001/003 must record the approved inputs, order/tie-breakers and exclusions before implementation. No AI, paid promotion or client score is accepted.
6. **Review semantics.** Double-blind timing, rating scale, reveal trigger, response rights, editing and moderation must be recorded at G0. Only completed engagements may be reviewed.
7. **Messaging encryption scope.** EES §6.6 requires encrypted messaging; `ARCHITECTURE.md` §9.11 requires context-scoped threads and private attachments. G0 must record whether encryption is transport/at-rest or end-to-end, the key/retention position and the attachment scanning rule; no end-to-end claim is made before that decision.
8. **Scheduling and appointments.** Availability, timezone, rescheduling and cancellation rules must be confirmed at G0. EP-03 adds no map, geo-radius or dispatch behaviour.
9. **Business-backed jobs.** A business-backed job uses the account’s verified `profile.businesses` profile and authorised representative; it is not a second account, wallet or login. The `business` lane is the only business status store.
10. **Contract/milestone screens.** `VISION.md` §4.1 records that contract and milestone artefacts are referenced by the prototype but not represented as dedicated screens. EP-03 uses the approved shells, navigation, tokens and primitives and records the composition at G0; it never edits `src/app/App.tsx` or invents a second visual language.
11. **Two-party boundary.** Exactly one requester and one provider; if a requirement needs a third party, dispatch or split, it is EP-04 work, not EP-03.
12. **Provider boundary.** Paystack is the sole active provider in test mode on staging; VFD is retired and no VFD work is in scope.

---

## 6. Required systems, modules and components

### 6.1 Systems

| System | Responsibility in EP-03 |
| --- | --- |
| **API** | Services discovery, listings, jobs, applications, engagements, milestones, scheduling, reviews, earnings, disputes, messaging and notification endpoints; capability enforcement inside transactions; OpenAPI contract. |
| **Worker** | Outbox consumers for notifications, scheduled escrow release checks, appointment reminders, delivery retries and reconciliation follow-up. |
| **PostgreSQL** | New `services` and `messaging` tables; RLS, grants, constraints and migrations; public interfaces to `profile`, `finance`, `admin`, `platform` and `identity`. |
| **Private/public object storage (R2)** | `private-documents` for contract attachments, dispute evidence and message attachments; `public-media` for approved portfolio images only. |
| **Paystack (sole active provider)** | Test-mode sandbox funding/payout integration inherited from EP-02; no new provider and no VFD. |
| **`control.` / `staff.`** | Services dispute review, approvals/dual control and audit views through the existing admin/CP spine. |
| **`web`** | Client (Hire) and Professional (Offer services) surfaces, shared wallet/earnings, messaging inbox and notifications. |
| **Secret store** | Existing deployment secrets only; no new provider secret in EP-03 unless a separately approved vendor is added. |
| **Observability** | Correlation IDs, redaction, outbox/queue health, payment/escrow release monitoring, notification delivery metrics. |
| **CI** | Typecheck, lint, tests, contract diff, migration lint, RLS tests, secret/dependency scanning, visual regression, seeded failure proofs. |

### 6.2 Modules and disposition

| # | Module | Schema | EP-03 disposition |
| --- | --- | --- | --- |
| 1 | Identity & Authentication | `identity` | **Consumed.** Sessions, grants, audiences, capability context and account identity. EP-03 does not rebuild auth. |
| 2 | Profiles & Verification | `profile` | **Consumed.** KYC tier, legal name, business profile and verification lanes; trade lane approval and business lane approval are inputs. |
| 3 | Local Market | `market` | **Not built.** Out of scope. |
| 4 | Professional Services | `services` | **Implemented.** Listings, portfolio, jobs, applications, engagements, milestones, scheduling, reviews, ranking and earnings read model. |
| 5 | Errands | `errands` | **Not built.** Out of scope. |
| 6 | Logistics | `logistics` | **Not built.** Out of scope; no dispatch. |
| 7 | Wallet & Financial Operations | `finance` | **Consumed and integrated through public interfaces.** Ledger postings, escrow accounts, fees, earnings, wallet withdrawal and reconciliation; no ledger rewrite. |
| 8 | Messaging & Notifications | `messaging` | **Implemented.** Context-scoped threads, messages, attachments, notifications and delivery attempts. |
| 9 | Administration & Governance | `admin` | **Consumed/extended through CP.** Services dispute cases, evidence linkage, approvals/dual control and audit read models. |
| 10 | Shared Platform Services | `platform` | **Consumed.** Taxonomy read contracts, reference numbers, idempotency, audit, outbox and storage seams. |
| — | Provider integration | `integrations/paystack` | **Consumed.** Existing provider port and Paystack adapter; no new provider. |
| — | Frontend | `web`, `control` | **Implemented.** Client and Professional surfaces in `web`; services dispute/review surfaces in `control` through the existing CP shell. |

### 6.3 Key components

- Services schema, state machines and RLS policies.
- Deterministic ranking and matching pure engine with documented inputs.
- Service listing, discovery/search and public projection service.
- Job posting and application service with ownership and no-self-dealing checks.
- Engagement/contract state machine and milestone/deliverable workflow.
- Scheduling/appointment service and portfolio/proof-of-work projection.
- Double-blind review/rating service and aggregate read model.
- Escrow funding/release integration and fee/earnings service using EP-02 ledger interfaces.
- Services dispute adapter over the admin case/dispute/approval spine.
- Messaging thread/message/attachment service with participant checks.
- Notification/outbox consumer and versioned template renderer.
- Services audit emitters and traceability links.
- Client and Professional UI surfaces, dialogs and deny-state components.

### 6.4 Test stack

Vitest unit and property-based tests; PostgreSQL 17 migration, constraint, RLS and ledger integration probes; contract tests for OpenAPI and capability vocabulary; Playwright E2E for the complete cycle and deny paths; visual regression at 375 / 768 / 1280; seeded failing fixtures for every blocking gate.

---

## 7. Recommended engineering development order

No dates. Order is by dependency and by what produces evidence earliest.

| Stage | Work | Why this order |
| --- | --- | --- |
| **A — Entry and contracts** | EP-03-001 → 002 → 003 | Nothing starts until EP-02 exit is linked and every EP-03 entry decision is recorded. Shared contracts and ranking inputs prevent divergent vocabulary and client authority. |
| **B — Services core and discovery** | 010 → 011 → 012 → 013 | Schema and state constraints come before listings, jobs/applications and deterministic ranking. |
| **C — Contract, delivery and trust** | 020 → 021 → 022 → 023 → 024 | An engagement needs jobs/applications; milestones need the engagement; reviews need completion; scheduling and portfolio support delivery. |
| **D — Escrow, fees, disputes and earnings** | 030 → 031 → 032 → 033 | Funding/release consumes contracts and milestones; fees/earnings consume release; disputes and earnings visibility consume the ledger and admin spine. |
| **E — Messaging and notifications** | 040 → 041 | Threads need the context entities; notifications need the outbox events and contracts. |
| **F — Frontend** | 050 → 051 → 052 → 053 | UI waits for real contracts and denial semantics; visual regression closes the touched surfaces. |
| **G — Exit evidence and closure** | 060 → 061 → 062 → 063 | Evidence is produced by the running staging system, reviewed, then signed by the founder. |

### 7.1 Parallelism rules

- EP-03-001 blocks every other package; no implementation starts while EP-03 is `Not started` or the entry record is unsigned.
- EP-03-002 and EP-03-003 may overlap after 001; EP-03-010 waits for both.
- After 010, service listings (011) and job/application (012) may overlap; ranking (013) waits for 003 and the contracts in 011/012.
- After 020, scheduling (023) and portfolio (024) may overlap with milestones (021); reviews (022) wait for delivery completion semantics.
- Escrow funding/release (030) waits for 020/021 and BD-D03; fee/earnings (031) waits for 030 and BD-D02 configuration; disputes (032) and earnings visibility (033) follow the applicable decisions and ledger contract.
- Messaging (040) may start after 020/002; notifications (041) waits for the event contracts in 002 and the domain transitions it observes.
- Frontend extraction may begin once API contracts are generated, but no screen is accepted before its deny states and server-computed values exist.
- Exactly one phase may be `In build`; EP-03 does not run alongside EP-04 or any other phase.

### 7.2 Critical path

`001 → 002 → 003 → 010 → 011 → 012 → 013 → 020 → 021 → 030 → 031 → 040 → 050 → 051 → 052 → 060 → 061 → 062 → 063`

Reviews (`022`), scheduling (`023`), portfolio (`024`), disputes (`032`), earnings visibility (`033`), notifications (`041`) and visual regression (`053`) run off the critical path but are on the phase-exit path.

---

## 8. Dependencies

### 8.1 Internal dependencies

| Dependency | Effect |
| --- | --- |
| **EP-02 G5 closure** | Hard prerequisite. `EP-02-G5-CLOSURE.md` signed 2026-12-20; EP-02 phase outcome `Closed`, `C24` Met, `C14` Not applicable — VFD retired. EP-03-001 links the closure and its evidence index. |
| **EP-02 verification, KYC, evidence and control review** | Consumed for trade/business lane checks, tier inputs, private evidence, dispute evidence and dual control; EP-03 does not rebuild them. |
| **EP-02 ledger, escrow accounts, limits, idempotency and provider port** | Consumed for escrow funding/release, fees, earnings, withdrawals and reconciliation. Paystack is the sole active provider; VFD is retired. |
| **EP-02 wallet and payout accounts** | Consumed for earnings visibility and KYC-gated withdrawal; `tier_0` remains blocked and payout destination rules remain in force. |
| **EP-02 taxonomy, audit, RLS and outbox patterns** | Consumed for service categories/profession binding, in-transaction audit, deny-by-default policies and notifications. |
| **EP-01 identity, capability engine, worker, outbox, design system and visual baseline** | Consumed for sessions, capabilities, worker delivery and UI tokens/shells. |
| **CP-002 / CP-003 / CP-005 / CP-006 / CP-012** | Admin authorisation, capability context, audit contract, admin schema and role administration. |
| **CP-016 / CP-017 / CP-019 / CP-020** | Case spine, evidence, review and approvals for services disputes and high-risk actions. |
| **EP-02 closure carry-overs** | `M-02` per-process rate limits, `M-03` unthrottled public webhook, `EP-02-044` raw-storage/async deviation with pre-public-launch condition, `PAYOUT_ACCOUNT_MAX_ACTIVE` `[OPEN]` fail-closed, no live/sandbox payout certification claimed, and retention/KYC-AML counsel items remain recorded carry-overs. EP-03 must not assume they are fixed. |
| **Reviewer independence** | No independent second reviewer exists; `D-072-01` remains a recorded limitation. The founder’s G5 signature remains the phase closure authority. |

### 8.2 External dependencies

| Dependency | Needed by | Status |
| --- | --- | --- |
| Paystack test mode | Staging escrow/payout integration | Active provider; staging verified in test mode; VFD retired and not pursued |
| Cloudflare R2 buckets (`private-documents`, `public-media`) | Evidence, attachments, portfolio images | Existing EP-02/EP-01 storage seams; private reads signed and audited |
| Transactional email/SMS providers | Notifications | Existing EP-01/EP-02 adapters and outbox seam |
| Cloudflare / Fly.io staging | E2E, visual and staging verification | Existing EP-01 topology; staging currently deployed |
| Counsel on consumer protection, dispute/refund terms, KYC/AML applicability and retention | BD-D03, legal review, retention | **Open** — founder/counsel |
| BD-D04 launch configuration | Phase entry and launch scope | **Open** — founder |
| Trade verification lane operating SLA | Phase entry | **Not recorded** — founder/operations |
| Ranking input authority documentation | Phase entry and EP-03-003 | **Not recorded** — founder/architect |

### 8.3 Open decisions that block or shape EP-03

| Decision | Register | Effect |
| --- | --- | --- |
| Escrow timing, release and dispute rules (BD-D03) | Roadmap §21; `ARCHITECTURE.md` §16.4 #11 | Entry gate; release/refund/dispute transitions |
| Launch configuration naming services in scope (BD-D04) | Roadmap §21 | Entry gate; launch scope |
| Trade verification lane operating SLA | EP-03 entry gate | Entry gate; review operations |
| Ranking engine inputs and authority | EP-03 entry gate | Entry gate; EP-03-003/013 |
| Fee numbers (BD-D02) | Roadmap §21 | Fee application and earnings configuration |
| Currency model (BD-D07) | `ARCHITECTURE.md` §16.4 #8 | Services display and ledger currency; no FX |
| Contract/milestone requirement at launch | `VISION.md` §10 Q9 | Engagement/milestone model and UI |
| Review semantics and reveal rules | `VISION.md` §10 Q11 | Reviews/rating workflow |
| Messaging encryption scope | EES §6.6; `ARCHITECTURE.md` §9.11 | Messaging design and retention |
| Scheduling and appointment rules | EES §6.6 | Scheduling scope and cancellation/reschedule policy |
| Retention periods | `ARCHITECTURE.md` §16.4 #7 | Chat/dispute/contract retention; retain-and-hold until decided |
| KYC/AML applicability | Standards §16 #25 | No reporting path on assumption |
| Second reviewer / reviewer independence | Standards §13.3; `D-072-01` | Review limitation; founder G5 authority |
| Approved payout destination count (`PAYOUT_ACCOUNT_MAX_ACTIVE`) | EP-02 closure §4.3 | Withdrawal destination binding remains fail-closed while unset |

---

## 9. Risks, assumptions and engineering considerations

### 9.1 Risks

| # | Risk | Impact | Mitigation | Owner |
| --- | --- | --- | --- | --- |
| R1 | **Entry decisions are open.** BD-D03, BD-D04, trade-lane SLA and ranking inputs are not recorded. | EP-03 cannot start or would encode assumptions. | EP-03-001 records each decision; dependent packages remain `Not started`; no implementation while the entry gate is unmet. | Founder / architect |
| R2 | **Escrow or fee policy is invented.** Undecided release, refund or fee values become code defaults. | Wrong money movement or misleading earnings. | Configuration/state machines honour only approved decisions; undecided transitions disabled; missing config denies. | Founder / architect |
| R3 | **Trade-lane bypass or self-dealing.** An unverified professional publishes/applies or an account hires itself. | Trust failure and fraud exposure. | Capability checks inside transaction; business-lane check; no-self-apply/self-engagement constraint; RLS and service deny tests. | Architect |
| R4 | **Client-supplied ranking or financial authority.** Client sends score, fee, eligibility or amount authority. | Manipulated discovery or wrong money calculation. | Server-computed inputs and outputs; documented ranking inputs; no client-supplied score/weight; contract tests reject unknown fields. | Architect |
| R5 | **Contract or message data leaks to a non-party.** Another account reads a contract, milestone, message or attachment. | Privacy and commercial harm. | Participant/owner checks in service and RLS; not-found semantics; signed private reads audited; deny tests. | Architect |
| R6 | **Double release or duplicate money posting.** Retry or concurrent release posts twice. | Ledger and escrow corruption. | Idempotency keys, row/advisory locks, unique constraints, property and concurrency tests, reconciliation. | Architect |
| R7 | **Ledger/reconciliation defects compound.** Fee, release and withdrawal flows diverge from provider evidence. | Unreconciled balances. | Reuse EP-02 ledger and reconciliation; balanced entries; reconcile staging flow and record exceptions. | Architect |
| R8 | **Dispute outcomes exceed authority.** Refund or release outcome invented without BD-D03. | Wrong resolution or inconsistent policy. | Reuse admin dispute/approval spine; dual control on refunds; outcomes limited to decided transitions; audit. | Founder / architect |
| R9 | **Review abuse or retaliation.** Reviews are edited, deleted, revealed early or used to expose private evidence. | Trust and privacy harm. | Double-blind reveal rule; completion precondition; append-only/audited review path; moderation decision at G0. | Architect |
| R10 | **Messaging privacy or encryption gap.** Claim of encryption exceeds implementation; attachments leak or retain indefinitely. | Sensitive personal data exposure. | Record encryption scope at G0; private bucket, scanning, signed audited reads; no PII logs; retention `[OPEN]` retain-and-hold. | Architect / counsel |
| R11 | **Notification flood or duplicate delivery.** Outbox replay or webhook retries spam users. | Abuse and delivery cost. | Idempotent outbox consumer, delivery attempts, rate limits, versioned templates and test replays. | Architect |
| R12 | **Scope creep into three-party commerce.** Dispatch, Buy/Sell/Errand or multi-party split enters EP-03. | Phase boundary collapse and unapproved scope. | Two-party invariant; module boundaries and route checks; out-of-scope list; route/import tests. | Architect |
| R13 | **Frontend drift or client calculation.** New screens invent styles or compute fees/eligibility. | Visual and financial integrity failure. | Prototype shells/tokens; no client calculations; server-returned values; baseline at three widths; G0 composition for new screens. | Developer |
| R14 | **EP-02 carry-overs are forgotten.** Per-process limits, webhook amplification, durable webhook replay and destination cap remain open. | Production-readiness gaps. | Carry the EP-02 closure §4 items as recorded pre-production conditions; do not claim them fixed. | Architect |
| R15 | **Phase declared done without evidence.** Tasks are marked complete without artefacts or staging proof. | Repeats v1 failure mode. | Evidence index; deny tests; staging E2E; review and founder G5. | Founder / architect |

### 9.2 Assumptions

1. EP-02 is closed through G5 on 2026-12-20; EP-03 starts only after EP-03-001 records its own entry gate.
2. Paystack is the sole active provider; staging uses test mode; VFD is retired and no VFD work is in scope.
3. The approved launch currency is configured in the ledger; EP-03 does not add multi-currency or FX.
4. BD-D03 release/dispute rules and BD-D02 fee numbers are decided before their transitions are enabled; undecided transitions remain disabled.
5. NGN is the staging/test currency; no real money moves in EP-03 staging evidence.
6. Exactly two accounts hold an interest in a transaction and exactly one payee is settled.
7. `services` and `messaging` schemas and module boundaries exist and are empty; no prior application tables need migration.
8. Staging uses synthetic identities, service data and evidence; no real personal data is used.
9. The prototype is the visual authority; where a dedicated contract/milestone screen does not exist, approved tokens and existing shells govern and G0 records the composition.
10. No AI is used for ranking, matching, pricing, moderation or assistance.
11. Existing CP case/evidence/approval/dispute foundations remain available and are consumed rather than rebuilt.
12. Retention remains retain-and-hold until counsel sets periods; no purge is built.
13. No production deployment or G4 occurs in EP-03.
14. Reviewer independence remains recorded as `D-072-01`; founder G5 remains the closure authority.

### 9.3 Engineering considerations

- **Default deny.** Every new endpoint, table, state transition and public projection starts closed.
- **Service layer is authoritative.** RLS is a second line; a passing policy does not replace a service check.
- **No client authority.** Ranking, eligibility, fees, escrow state, milestone state and review reveal are server-computed.
- **No shared tables.** `services` and `messaging` use public module interfaces/read models for `profile`, `finance`, `admin`, `platform` and `identity`; no cross-schema feature joins.
- **Migrations are self-contained.** Each migration creates columns, keys, constraints, indexes, RLS, policies, grants and comments together; forward-only, expand/contract.
- **Every RLS policy needs a deny test.** Allow-only coverage is untested.
- **Money is decimal string and ledger-backed.** `numeric(20,4)` plus currency; no balance column; correction is a reversal; every money mutation is idempotent.
- **Escrow release is policy-driven.** No release, refund or dispute outcome runs until BD-D03 defines it; the worker/API refuse unknown transitions.
- **Evidence is referenced, never stored in the database.** Private documents use signed short-lived reads and audit; public portfolio media uses only `public-media`.
- **Messaging is context-scoped.** Participant checks are enforced in service and RLS; no "view all" path outside scoped admin.
- **Outbox events are transactional.** Notification and release side effects are written in the same transaction and consumed idempotently.
- **Ranking is deterministic and auditable.** Approved inputs, tie-breakers and exclusions are documented; no AI or paid placement.
- **Two-party boundary is structural.** A flow needing a third party, dispatch or split is rejected or deferred to EP-04.
- **Extraction is not redesign.** Client/Professional screens use existing shells, navigation and tokens; no new visual language.
- **Evidence is an artefact a third party can inspect.** A status sentence is not evidence.

---

## 10. Roadmap items

Each item is a candidate work package under the EES §8 protocol. Before G0 it must still be elaborated with class, scope-in/out, reuse check, test plan, evidence, audit-readiness impact, rollback and approver. The fields below are planning-level, not a G0 record.

**Reasoning levels:** *Planning* = reasoning needed to define the package at G0. *Coding* = reasoning needed to implement and verify it. Use the higher level when a security, financial or architectural property is involved.

---

### Stage A — Entry and contracts

#### EP-03-001 — Entry gate closure and decision register
- **Objective:** Verify EP-02’s G5 closure evidence and record every EP-03 entry decision and G0 scope reading before any package becomes `Ready`.
- **Engineering purpose:** Prevents building services transactions on undecided escrow, dispute, fee, ranking or launch assumptions.
- **Dependencies:** EP-02 G5 closure; founder/architect decisions; `VISION.md` §10; roadmap §21.
- **Expected outcome:** A signed entry record or a `BLOCKED` record naming every unmet condition and owner. It records BD-D03, BD-D04, trade-lane SLA, ranking input authority, contract/milestone requirement, review rules, messaging encryption scope, scheduling rules and launch currency.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-03-002 — Shared services contracts, capability inputs and error semantics
- **Objective:** Extend `@hivorr/shared` with services and messaging states, capability inputs, ranking inputs, fee/earnings and error semantics; publish the services OpenAPI contract.
- **Engineering purpose:** One vocabulary across API, worker and clients; prevents divergent enums and client-side authority.
- **Dependencies:** EP-03-001; EP-02 shared contracts.
- **Expected outcome:** Shared contracts cover Hire/Offer activities, trade/business/KYC inputs, job/application/engagement/milestone/review/dispute/messaging states, ranking inputs and stable error codes; contract tests reject unknown fields and client-supplied authority.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-03-003 — Deterministic ranking and matching specification
- **Objective:** Document the ranking and matching inputs, ordering, tie-breakers and exclusions, and define the pure deterministic engine contract.
- **Engineering purpose:** Makes discovery defensible and testable without AI or client-supplied scoring.
- **Dependencies:** EP-03-001; EP-03-002.
- **Expected outcome:** An approved specification and fixture set proving identical inputs produce identical ordered results; no AI, paid promotion or client weight enters the engine.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Very High · Coding — Medium

---

### Stage B — Services core and discovery

#### EP-03-010 — Services schema, RLS and constraints
- **Objective:** Create the `services` tables for service listings, portfolios, jobs, applications, engagements, milestones, deliverables, appointments, reviews and earnings read models, with constraints, indexes, RLS, grants and comments.
- **Engineering purpose:** Makes ownership, two-party boundaries and legal transitions structural, not conventional.
- **Dependencies:** EP-03-002.
- **Expected outcome:** Every table has forced RLS, deny tests and constraints; one active application/engagement/milestone rule is enforced; schema baseline and PostgreSQL 17 probes pass.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — Very High · Coding — Very High

#### EP-03-011 — Service listing, discovery and search
- **Objective:** Let an approved professional create, draft, publish and manage service listings and portfolio projections; expose public discovery/search with cursor pagination.
- **Engineering purpose:** Gives requesters a trustworthy catalogue without granting publish authority before trade approval.
- **Dependencies:** EP-03-010; EP-03-002.
- **Expected outcome:** Drafts may exist before approval; publish requires `services.service.publish` (active Offer, identity and trade approved); public projections expose no private data; search is server-side, cursor-paginated and contract-tested.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-03-012 — Job posting and applications
- **Objective:** Let a Client post personal or business-backed jobs, review applications and manage job state; let a trade-approved professional draft and submit applications.
- **Engineering purpose:** Proves the Hire/Offer demand-supply handshake with ownership, no-self-dealing and trade-lane enforcement.
- **Dependencies:** EP-03-010; EP-03-002.
- **Expected outcome:** Personal jobs require `services.job.post`; business-backed jobs require `services.job.post.business` and the business lane; applications require `services.job.apply`; an account cannot apply to its own job; only the job owner reviews applications; all transitions audited.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-03-013 — Deterministic ranking and matching engine
- **Objective:** Implement the pure server-side ranking and matching engine for discovering professionals and open work.
- **Engineering purpose:** Turns the approved ranking specification into deterministic, testable behaviour without AI or client authority.
- **Dependencies:** EP-03-003; EP-03-010; EP-03-011; EP-03-012.
- **Expected outcome:** Ranking uses only documented server inputs and tie-breakers; identical inputs produce identical order; unapproved/inactive profiles and jobs are excluded; tests cover ties, exclusions and deterministic replay.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

---

### Stage C — Contract, delivery and trust

#### EP-03-020 — Engagement and contract state machine
- **Objective:** Create an engagement/contract when a Client hires a professional from an application, with a server-owned state machine and participant-only access.
- **Engineering purpose:** Makes the two-party agreement explicit and prevents non-party access, self-engagement or illegal transitions.
- **Dependencies:** EP-03-010; EP-03-012.
- **Expected outcome:** Exactly one requester and one provider; one account cannot be both parties; non-party reads return not-found; state transitions are constrained and audited; contract references link to immutable terms/records.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-03-021 — Milestone and deliverable workflow
- **Objective:** Add milestones, deliverables, proof-of-work submission, client review and approval/rejection/revision states within an engagement.
- **Engineering purpose:** Connects real service delivery to escrow release without letting the client or provider self-authorise an outcome.
- **Dependencies:** EP-03-020.
- **Expected outcome:** Only the provider submits deliverables; only the Client approves/rejects/requests revision; every transition is constrained and audited; release eligibility follows BD-D03 and never invents a policy.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-03-022 — Double-blind review and rating
- **Objective:** Let the parties review a completed engagement under the approved double-blind and reveal rules, and expose aggregate ratings.
- **Engineering purpose:** Creates trust signals without retaliation or early disclosure.
- **Dependencies:** EP-03-021.
- **Expected outcome:** Only a completed engagement is reviewable; both sides are hidden until the recorded reveal rule is satisfied; ratings are bounded and validated; edit/delete/response/moderation rules follow the G0 decision; reviews cannot expose private evidence.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Medium

#### EP-03-023 — Scheduling and appointment management
- **Objective:** Add availability and appointment records for services engagements, with timezone-safe scheduling and the approved reschedule/cancellation rules.
- **Engineering purpose:** Supports professional services delivery without introducing dispatch or geo matching.
- **Dependencies:** EP-03-020; EP-03-002.
- **Expected outcome:** Only participants manage an appointment; timezone-safe storage and display; reschedule/cancel transitions follow the G0 decision; reminders use the notification seam; no map or dispatch behaviour.
- **Priority:** Medium · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — Medium

#### EP-03-024 — Portfolio and proof-of-work display
- **Objective:** Let a professional maintain portfolio items and display approved proof-of-work/project outcomes with privacy controls.
- **Engineering purpose:** Gives discovery credible evidence of capability without leaking private engagement or identity evidence.
- **Dependencies:** EP-03-011; EP-03-020.
- **Expected outcome:** Portfolio media uses only public storage and approved metadata; private evidence and non-public contract data are never projected; publication is permission-gated and audited; responsive presentation follows the prototype language.
- **Priority:** Medium · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — Medium

---

### Stage D — Escrow, fees, disputes and earnings

#### EP-03-030 — Escrow funding and release integration
- **Objective:** Fund an engagement/milestone through the EP-02 ledger and escrow accounts and release funds according to BD-D03.
- **Engineering purpose:** Proves the ledger and escrow controls under a real two-party flow without rebuilding finance.
- **Dependencies:** EP-03-020; EP-03-021; EP-02 ledger/escrow interfaces; BD-D03.
- **Expected outcome:** Funding and release post balanced, idempotent ledger entries; only approved transitions execute; the release worker/API is idempotent and fails closed; reconciliation shows escrow in, release out and fee; `tier_0` and unauthorised callers are denied.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-03-031 — Fee application and earnings
- **Objective:** Apply the approved effective-dated fee configuration to completed services transactions and post platform fee and professional earnings to the ledger.
- **Engineering purpose:** Makes take-home pay predictable and auditable without client calculation.
- **Dependencies:** EP-03-030; BD-D02 fee configuration.
- **Expected outcome:** Gross, fee and net are server-computed from effective-dated configuration; missing configuration denies; `services.earnings.receive` requires active Offer, identity, trade and KYC; `tier_0` receives nothing; postings are idempotent, balanced and reconciled.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Very High

#### EP-03-032 — Services dispute flow
- **Objective:** Let a party open a services dispute on an engagement/milestone, link evidence, and route it through the admin case/approval spine with dual control where required.
- **Engineering purpose:** Provides a structured, evidenced remedy without inventing refund outcomes or a second governance system.
- **Dependencies:** EP-03-030; EP-03-031; EP-02 dispute/admin spine; BD-D03.
- **Expected outcome:** Only a party can open/read a dispute; evidence is private and audited; status transitions are constrained; refunds/outcomes require the approved BD-D03 rule and dual control; non-parties cannot read; notifications are emitted.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-03-033 — Earnings visibility and withdrawal integration
- **Objective:** Expose per-engagement/milestone earnings (gross, fee, net) and connect KYC-gated withdrawal to the EP-02 shared wallet.
- **Engineering purpose:** Gives professionals a legible earnings view while keeping money and eligibility server-authoritative.
- **Dependencies:** EP-03-031; EP-02 wallet/limits/payout accounts.
- **Expected outcome:** Earnings are derived from ledger postings and attributed to the services activity; no client calculation; `tier_0` cannot withdraw or receive; `tier_1+` withdraws within configured limits to a bound verified destination through the existing EP-02 path.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Medium

---

### Stage E — Messaging and notifications

#### EP-03-040 — Encrypted messaging
- **Objective:** Implement context-scoped threads, messages, read state and private attachments for jobs, engagements, milestones and disputes.
- **Engineering purpose:** Enables safe coordination between the two parties without exposing messages across contexts or accounts.
- **Dependencies:** EP-03-002; EP-03-020; EP-02 storage/evidence controls.
- **Expected outcome:** Only thread participants can read/send; non-participants get not-found semantics; attachments use private storage, scanning where applicable and audited signed reads; encryption scope follows the G0 decision; rate limits and audit cover mutations; retention stays retain-and-hold.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-03-041 — Notifications and transactional delivery
- **Objective:** Deliver in-app notifications and transactional email/SMS through the outbox/worker seam with versioned templates and delivery attempts.
- **Engineering purpose:** Makes state changes visible without coupling domain transactions to providers or leaking PII.
- **Dependencies:** EP-03-002; EP-03-020; EP-03-021; EP-03-030; EP-01 outbox/email adapters.
- **Expected outcome:** Outbox replay produces one notification/delivery; templates are versioned and server-rendered; recipients see only their own notifications; logs contain no PII; SSE/cursor seam is defined where used.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

---

### Stage F — Frontend

#### EP-03-050 — Client (Hire) discovery and job surfaces
- **Objective:** Build the Client surfaces for Find Services, Post a Job, My Jobs, Applications, Messages, Payments and Profile using the prototype shell and approved tokens.
- **Engineering purpose:** Gives requesters the Hire flow with server-computed ranking/eligibility and explicit deny states.
- **Dependencies:** EP-03-011; EP-03-012; EP-03-013; EP-03-040; design system.
- **Expected outcome:** Screens match the prototype at 375 / 768 / 1280; drafts/posts/applications call the generated client; server-returned ranking and eligibility are displayed without client calculation; denial and empty states are explicit; no dead controls.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

#### EP-03-051 — Professional (Offer services) listing and work surfaces
- **Objective:** Build the Professional surfaces for Dashboard, Find Work, My Jobs, Messages, Earnings, Earnings Analysis and Profile, including service publishing and portfolio.
- **Engineering purpose:** Gives trade-approved professionals a coherent supply-side flow with predictable earnings.
- **Dependencies:** EP-03-011; EP-03-012; EP-03-013; EP-03-024; EP-03-033; EP-03-040.
- **Expected outcome:** Professional shell matches the prototype; publish/apply/engagement states and earnings show server-returned values; portfolio uses public media only; denial states are explicit; no client financial calculation.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — High

#### EP-03-052 — Contract, milestone, review and dispute UI
- **Objective:** Build contract, milestone, review, scheduling and dispute surfaces and financial-action dialogs using the approved design system and shell patterns.
- **Engineering purpose:** Makes the two-party lifecycle usable and safe on the client without adding authority or a second visual language.
- **Dependencies:** EP-03-020; EP-03-021; EP-03-022; EP-03-023; EP-03-030; EP-03-032; design system.
- **Expected outcome:** Only permitted actions render from server state; financial actions use the approved dialog/deny-state pattern; keyboard focus, focus return, Escape and Tab containment work; contract/milestone composition follows the G0 design note; no client calculation; prototype untouched.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-03-053 — Visual regression and responsive verification
- **Objective:** Extend the visual baseline to every EP-03 screen and prove parity at 375 / 768 / 1280.
- **Engineering purpose:** Preserves the visual identity as the first marketplace surfaces are added.
- **Dependencies:** EP-03-050; EP-03-051; EP-03-052.
- **Expected outcome:** Deterministic screenshots cover discovery, jobs, applications, contract/milestone, reviews, messaging, earnings and dispute states; a seeded 1 px change fails; no new hex, font, size or radius; baseline approved.
- **Priority:** High · **Status:** `Not started`
- **Reasoning:** Planning — Medium · Coding — Medium

---

### Stage G — Exit evidence and closure

#### EP-03-060 — EP-03 E2E suite and staging verification
- **Objective:** Run the full two-party professional-services cycle and every deny branch against deployed staging.
- **Engineering purpose:** Proves the deployed system, not a local build, satisfies the phase exit gate.
- **Dependencies:** EP-03-011/012/013/020/021/022/030/031/032/033/040/041/050/051/052; staging deployment.
- **Expected outcome:** A recorded staging digest runs professional publishes → requester discovers → contract → milestone → escrow → release → review; deny paths prove unverified professional cannot publish/apply/accept, `tier_0` cannot receive/withdraw, non-party cannot read contract/messages, client cannot supply rank/fee/eligibility, and no client financial calculation exists; reconciliation shows escrow in, release out and platform fee.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — High

#### EP-03-061 — Phase evidence pack and traceability index
- **Objective:** Assemble an index mapping every EP-03 objective and completion criterion to an inspectable artefact.
- **Engineering purpose:** Makes the exit gate auditable by a third party rather than asserted.
- **Dependencies:** Every EP-03 item.
- **Expected outcome:** One index links services tests, ledger/reconciliation evidence, messaging/notification tests, visual baseline, audit samples, staging run and every criterion with an artefact or an explicit gap; it states what EP-03 does not prove.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-03-062 — Phase security and quality review
- **Objective:** Conduct the end-of-phase review of services authorisation, two-party privacy, escrow/fee correctness, messaging privacy, dispute governance, RLS, audit and test adequacy.
- **Engineering purpose:** Catches systemic gaps before the founder signs closure.
- **Dependencies:** EP-03-061; OWASP and standards checklists.
- **Expected outcome:** A review record with findings, remediation or recorded deviations; no unmitigated critical or high finding; residual risks named; non-independence recorded where applicable.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

#### EP-03-063 — G5 phase closure record
- **Objective:** Present the EP-03 evidence pack and review outcome to the founder for closure or a documented hold.
- **Engineering purpose:** Makes closure an explicit founder decision, not an inference from completed tasks.
- **Dependencies:** EP-03-061; EP-03-062.
- **Expected outcome:** A signed closure record states the phase outcome, staging digest, accepted residual risks and EP-04 entry conditions, or records a documented decision to hold. The agent never signs on the founder’s behalf.
- **Priority:** Critical · **Status:** `Not started`
- **Reasoning:** Planning — High · Coding — Low

---

## 11. Expected phase outcome

EP-03 succeeds when the following are true, demonstrated on staging, not described:

1. **A complete two-party cycle runs.** A trade-approved professional publishes a service; a Client discovers it, hires, funds escrow, receives a milestone, releases funds and reviews the engagement.
2. **The trade lane gates supply.** An unverified professional cannot publish a service, apply to a job or accept work; drafts remain private until approval.
3. **Two-party boundaries hold.** Self-application and self-engagement are blocked; a non-party cannot read a contract, milestone, message or dispute.
4. **Discovery is deterministic.** Server-side ranking produces the same ordered result from the same approved inputs; no client score, paid placement or AI changes it.
5. **Contracts and milestones are state machines.** Illegal transitions fail in service and database; every transition is audited.
6. **Escrow follows policy.** Funding and release post balanced idempotent ledger entries; only BD-D03-approved transitions execute; reconciliation shows escrow in, release out and fee.
7. **Fees and earnings are predictable.** Gross, fee and net are server-computed from effective-dated configuration; missing configuration denies; `tier_0` receives nothing and cannot withdraw.
8. **Reviews are double-blind.** Only completed engagements are reviewable and the reveal rule is enforced.
9. **Messaging and notifications are private.** Only participants read/send; attachments are private and audited; outbox delivery is idempotent and PII-free.
10. **Disputes are governed.** A services dispute reuses the admin spine, private evidence and dual control; outcomes follow BD-D03.
11. **Audit is complete.** Every services/messaging mutation emits an in-transaction event; a missing event fails a test.
12. **RLS fails closed.** Every new table has forced RLS and allow/deny probes.
13. **The visual identity is preserved.** Every touched screen matches the prototype/approved tokens at 375 / 768 / 1280.
14. **No out-of-scope flow exists.** No Buy, Sell, Errand, logistics, dispatch, multi-party split, AI, subscription or promoted placement is added.
15. **The phase evidence is inspectable.** The evidence index, review and signed G5 record link every criterion to an artefact.

---

## 12. Phase completion criteria

EP-03 is complete only when all of the following hold, each with a linked artefact in EP-03-061.

| # | Criterion | Evidence |
| --- | --- | --- |
| C1 | Entry gate satisfied | Signed EP-03-001 record; EP-02 G5 linked; BD-D03, BD-D04, trade-lane SLA and ranking-input authority recorded |
| C2 | Services contracts and capability inputs | Shared contracts and OpenAPI cover services/messaging states, capability inputs and error semantics; contract tests pass |
| C3 | Trade-lane enforcement proven | Unverified professional denied publish/apply/accept; drafts private; business-backed job requires business lane; tests pass |
| C4 | Service listing, discovery and search | Listing CRUD, public projections, search and cursor pagination pass allow/deny tests |
| C5 | Deterministic ranking and matching | Documented inputs; identical inputs produce identical order; no client authority or AI; tests pass |
| C6 | Job posting and applications | Personal/business job post, application, owner-only review, no self-apply; tests pass |
| C7 | Engagement and contract state machine | Exactly two parties; non-party not-found; constrained transitions; audit sample |
| C8 | Milestone and deliverable workflow | Deliverable submission, client decision, revision states and constrained transitions; tests pass |
| C9 | Scheduling and appointment management | Timezone-safe appointments, participant-only access and approved reschedule/cancel rules |
| C10 | Portfolio and proof-of-work display | Public portfolio projection uses public media only; private evidence never projected |
| C11 | Double-blind review and rating | Completion precondition, reveal rule, validation, moderation/immutability per G0 decision |
| C12 | Escrow funding and release integration | Balanced idempotent ledger postings; BD-D03-approved transitions; reconciliation statement; deny tests |
| C13 | Fee application and earnings | Effective-dated configuration; gross/fee/net server-computed; missing config denies; `tier_0` receives nothing; ledger/reconciliation evidence |
| C14 | Services dispute flow | Party-only open/read; private evidence; constrained states; dual control where required; BD-D03 outcomes |
| C15 | Earnings visibility and withdrawal | Server-derived earnings; KYC-gated withdrawal via EP-02 wallet; `tier_0` blocked; no client calculation |
| C16 | Encrypted messaging and notifications | Participant-only threads; private attachments; encryption scope recorded; idempotent outbox delivery; no PII logs |
| C17 | Audit complete | Every EP-03 action emits an event in the same transaction; missing event fails a test |
| C18 | RLS fails closed | Every new `services`/`messaging` table has forced RLS, grants and allow/deny probes |
| C19 | Visual identity preserved | Baseline approved; pixel parity at 375 / 768 / 1280; no new visual tokens |
| C20 | No out-of-scope flow | Route, import, module-boundary and test checks prove no Buy/Sell/Errand/logistics/dispatch/multi-party/AI/subscription/promoted flow |
| C21 | Staging E2E green | EP-03-060 full cycle and deny paths against the recorded staging digest |
| C22 | Quality gates honest | Typecheck, lint, tests, contract, migration, RLS, visual, dependency and secret gates blocking and seeded failure proofs |
| C23 | Review complete | EP-03-062 record with no unmitigated critical or high finding; residuals recorded |
| C24 | Closure signed | EP-03-063 founder G5 signature with artefacts and accepted residual risks, or documented hold |

**A criterion without an artefact is unmet. A phase is not `Completed` because its tasks are `Completed`.**

---

## 13. What EP-03 deliberately does not prove

Recorded so the exit gate is not overread:

- That Buy, Sell, Errand, logistics, dispatch, delivery tracking or multi-party split works — those are EP-04/EP-05 scope.
- That AI ranking, matching, pricing, moderation or assistance works — no AI is built.
- That fees, escrow holding periods, refunds or dispute outcomes beyond approved decisions work — BD-D02/BD-D03 undecided values remain disabled.
- That multi-currency or FX works — only the approved launch currency is enabled.
- That the platform is production-ready — EP-03 exits on staging; G4 is later.
- That Paystack production behaviour matches test mode or that real money has moved — staging evidence is test-mode evidence.
- That KYC/AML obligations are satisfied — applicability remains an R1/R2 counsel question.
- That an independent review or penetration test occurred — reviewer independence remains a recorded limitation unless separately appointed.
- That retention/deletion periods are settled — retain-and-hold remains until counsel decides.

## 14. Transition handed to EP-04

EP-04 inherits, and must not need to rebuild: the reusable two-party transaction engine, deterministic ranking input pattern, contract/milestone state machine, escrow funding/release integration, fee/earnings and reconciliation patterns, double-blind review pattern, context-scoped messaging/notifications, services dispute integration, audit and RLS patterns, and the approved Client/Professional UI primitives.

EP-04 must still build the three-party commerce orchestration (Buy, Sell, Errand, logistics), dispatch pool, multi-payee split, seller and logistics flows, map/geo provider integration and related verification/financial controls. EP-03 does not pre-build any of them.

---

**Plan status:** complete for EP-03 only. No EP-03 task documents have been issued, no implementation documentation has been produced, and no production code has been written.

**Before this becomes actionable:** the phase plan must be approved; EP-03-001 must record the entry gate and decision register; BD-D03 and BD-D04 must be decided; the trade verification lane must be recorded as operating within its SLA; the ranking engine’s inputs must be documented and free of client-supplied authority; and task documents and G0 records must be approved. Until then EP-03 remains `Not started`.
