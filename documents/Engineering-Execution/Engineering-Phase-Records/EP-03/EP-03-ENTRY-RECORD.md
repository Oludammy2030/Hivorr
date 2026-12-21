# EP-03 — Entry Record

| Field | Value |
|---|---|
| **Record ID** | `EP-03-001` |
| **Record type** | Phase entry gate record and decision register |
| **Phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Task** | `EP-03-001` — Entry gate closure and decision register |
| **Record status** | **`SIGNED`** — entry gate met; phase opened |
| **Phase status** | `Ready` |
| **Date** | 2026-12-20 |
| **Author** | AI implementation agent (drafting role) |
| **Approvers** | Architect and Founder — Prince Abidemi Oluwadamilare; roles recorded separately (`EES` §5.1); approval source in §10 |
| **Signature state** | `SIGNED` — founder entry decisions and phase opening recorded 2026-12-20 |
| **Governing plan** | `documents/Engineering-Execution/Engineering-Phase-Plan/EP-03 — Two-Party Transaction Engine & Professional Services Platform.md` |
| **Authority** | `ENGINEERING_EXECUTION_STRUCTURE.md` §6.6, §7, §8, §9 |
| **Related phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md` |

> **What this record is.** It verifies the EP-03 entry gate against the repository and the approved documents, records every decision EP-03 depends on, records the plan §5.3 G0 scope readings, and records the entry-gate outcome. It creates no runtime asset.
>
> **Update — 2026-12-20 (decision session).** The founder answered the four entry-decision questions explicitly in the implementation session on 2026-12-20 (BD-D03 release timing and full dispute/refund/cancellation/chargeback policy; BD-D04 launch configuration naming services in scope; trade verification lane operating SLA; ranking inputs and ordering). The decisions are recorded in §3.1. All five entry-gate conditions are now met, the four blockers are closed, and EP-03 is `Ready`. The remaining task-level G0 decisions in §4 and §6.1 are still open and must be recorded before their dependent packages; they are not phase-entry blockers. **G0-01 (launch currency for services) was decided NGN-only on 2026-12-20 during EP-03-011 and is recorded in §3.1 and §4.**

---

## 1. Entry-gate verification

EP-03 §1 defines the entry gate as:

> EP-02 exit; BD-D03 decided (escrow timing and dispute rules); BD-D04 decided (launch configuration naming services in scope); trade verification lane operating within its SLA; the ranking engine's inputs documented and free of client-supplied authority.

| # | Entry-gate condition | State | Evidence inspected | Owner |
|---|---|---|---|---|
| 1 | EP-02 exit through G5 | **MET** — signed 2026-12-20 | `EP-02-G5-CLOSURE.md`; `EP-02-EVIDENCE-INDEX.md`; `EP-02-072-REVIEW.md`; `PHASE_EXECUTION_TRACKER.md`. `C24` met; `C14` Not applicable — VFD retired; tally 23 met / 0 partial / 1 not applicable / 0 unmet; staging digest `fd90732a9ec43e07e6395b77a47dd0efb2595e94`; fresh exit gate passed 12 `PASS` lines, 6/6 lanes, `database: ok` | Founder (closed) |
| 2 | BD-D03 decided (escrow timing and dispute rules) | **MET — decided 2026-12-20** | Release timing, 7-day auto-release inspection window, dispute outcomes, refunds, cancellation, failed payment and chargeback rules recorded in §3.1 from the founder's explicit answers in the 2026-12-20 decision session; builds on the 2026-11-21 release arrangements | Founder (decided) |
| 3 | BD-D04 decided (launch configuration naming services in scope) | **MET — decided 2026-12-20** | `services.hire` and `services.offer` recorded in the launch configuration; Buy, Errand, Sell and Logistics decided separately in their own phases (§3.1) | Founder (decided) |
| 4 | Trade verification lane operating within its SLA | **MET — SLA recorded 2026-12-20** | Median ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours), measured submission→decision; founder attestation of operating status; staging evidence 2026-12-20 trade submitted ~05:50:33Z, approved 06:02:09Z (~12 minutes), all six lanes decided 06:02–06:07Z (`EP-02-070` §5e) (§3.1) | Founder / operations (recorded) |
| 5 | Ranking engine's inputs documented and free of client-supplied authority | **MET — approved 2026-12-20** | Server-controlled inputs, ordering, tie-breakers and exclusions approved in §3.1 and §4A; no client score/weight/eligibility, no AI, no paid promotion; EP-03-003 writes the specification and fixture set | Founder / architect (approved) |

**Result:** 5 of 5 entry conditions met. EP-02 is closed; BD-D03 and BD-D04 are decided; the trade-lane SLA is recorded; the ranking inputs are approved. EP-03 is `Ready`, `EP-03-001` is `COMPLETED`, and `EP-03-002` and `EP-03-003` are eligible. Task-level G0 decisions in §4/§6.1 remain open for their dependent packages.

### 1.1 EP-02 exit verification

EP-02 exited through G5 on **2026-12-20** (`documents/Engineering-Execution/Engineering-Phase-Records/EP-02/EP-02-G5-CLOSURE.md`), signed by the founder on the architect's recommendation:

- **Criteria:** `C1`–`C13` and `C15`–`C24` met; `C14` **Not applicable — VFD retired**, not "Met". Tally **23 met / 0 partial / 1 not applicable / 0 unmet**.
- **Evidence index:** `documents/Task-Implementation/EP-02/EP-02-EVIDENCE-INDEX.md` maps all 40 work packages and 24 criteria to artefacts.
- **Review:** `EP-02-072-REVIEW.md` — no unmitigated critical or high finding; `H-01` (concurrent payout overdraw) and `M-01` (wallet-write rate limits) mitigated with tests; reviewer non-independence recorded as `D-072-01`.
- **Staging:** digest `fd90732a9ec43e07e6395b77a47dd0efb2595e94` verified via `/v1/health/ready`; fresh `pnpm e2e:exit-gate` passed 12 `PASS` lines, 6/6 lanes, `database: ok` at `2026-12-20T09:49:56.894Z`; six real founder portal approvals on `00b4383` established `C16`; deposit path proven end to end in Paystack test mode (`EP-02-070` §5b).
- **Partial work packages:** `EP-02-042`, `043`, `044`, `050` and `053` remain `IN PROGRESS` on accepted partial scope; `EP-02-045` remains `PENDING` as not applicable after VFD retirement. They are not converted to `COMPLETED`.
- **What the closure does not do:** it closes EP-02 on staging evidence only; it does not approve production, does not satisfy G4 and **does not open EP-03**.

---

## 2. EP-02 position and inherited capabilities

EP-03 inherits and must not rebuild:

1. **Verification and KYC** — six independent verification lanes and state machines, immutable decisions, private/audited evidence storage and scanning, control-review queue and dual-control pattern, KYC tier input and financial gating (`profile` module, `packages/shared/src/verification.ts`).
2. **Taxonomy** — Profession and Product registry, versioned admin API/control surface and read contracts (`platform` module, `packages/shared/src/taxonomy.ts`).
3. **Ledger and finance** — append-only double-entry ledger and posting engine, derived wallet views/statement, escrow account structure (dispute enabled; release/refund/cancelled disabled), financial limits and idempotency/provider-reference model, payer-matched deposits and reconciliation (`finance` module public interface).
4. **Payouts** — payout-account binding with field-level encryption and name match, payout eligibility enforced in service and RLS, and the self-service withdrawal execution path with reserve/reversal/idempotency; active destination count and live payout certification remain open.
5. **Provider boundary** — provider-agnostic `PaymentProvider` port; **Paystack is the sole active provider** and VFD is retired (founder decision 2026-12-20); dormant VFD code/config are historical and not an active path.
6. **Governance and audit** — admin case/evidence/approval spine, in-transaction audit, audit trace/correlation, RLS/security-definer patterns, migration/schema-baseline discipline, CI gates, visual baseline and generated OpenAPI/client contracts.

EP-03 must still build: the two-party services flow, contract/milestone state machine, reviews, scheduling, portfolio, messaging/notifications, escrow funding/release integration, fee/earnings, services disputes, earnings visibility and Client/Professional surfaces. It must not assume any EP-02 carry-over is fixed.

### 2.1 Inherited EP-02 carry-overs

| Item | State / condition |
|---|---|
| `M-02` shared rate-limit store | Per-process limiter; shared store required before multi-instance API |
| `M-03` public webhook rate limit | Public Paystack webhook unthrottled; add edge rule/shared limiter before public launch |
| `EP-02-044` raw storage / async processing | Accepted deviation with a pre-public-launch durable replay/async condition |
| `H-01` residual test depth | Real-pool two-session payout concurrency test before production |
| `L-02` payout request row | Refused execution leaves `REQUESTED` row with no cancel/expiry; no money moves |
| `PAYOUT_ACCOUNT_MAX_ACTIVE` | `[OPEN]`, fail-closed; unset refuses binding |
| Retention periods | `[OPEN]` — retain-and-hold; no deletion or purge path |
| KYC/AML applicability | `[OPEN]` — no reporting path built |
| KYC tier caps | Provisional pending counsel; configuration rows, not code defaults |
| Verification vendor | Not formally selected; delivered path is the control review queue |
| Reviewer independence | No independent second reviewer; `D-072-01` recorded limitation; founder G5 is closure authority |
| Live/sandbox payout certification | Not claimed; staging evidence is Paystack test-mode evidence |

---

## 3. Decision register

No row is decided by this record. `ARCHITECTURE.md` §16.4 remains the single consolidated register; roadmap §18 and §21 own the business decisions.

| # | Decision | Owning register | State | Effect on EP-03 | Owner |
|---|---|---|---|---|---|
| 1 | **BD-D03** — escrow holding/inspection period, release triggers, dispute outcomes, refunds, cancellation, partial release, failed payment and chargeback rules | Roadmap §18/§21 BD-D03; `ARCHITECTURE.md` §16.4 #11; EP-02 entry decision 8 | **DECIDED 2026-12-20** — client acceptance releases immediately; 7-day auto-release after deliverable submission if no client action and no open dispute; disputes while held; outcomes full release, full refund to client wallet or partial split via dual control; refunds to internal wallet; cancellation before deliverable full refund, after submission only via dispute; failed payment never funds; chargeback/reversal triggers finance hold/manual review and blocks auto-release (§3.1) | Unblocks phase entry and EP-03-021, 030, 032, 052; EP-03-030 enables only the approved transitions | Founder (decided) |
| 2 | **BD-D04** — launch configuration naming services in scope | Roadmap §18/§21 BD-D04; `ARCHITECTURE.md` §16.4 #3; matrix §18 #3; database rules §13 #6 | **DECIDED 2026-12-20** — `services.hire` and `services.offer` are included in the launch configuration; Buy, Errand, Sell and Logistics are decided separately in their own phases (§3.1) | Unblocks phase entry and confirms EP-03's services scope | Founder (decided) |
| 3 | **Trade verification lane operating SLA** | EP-03 plan §8.3; BD-D10; EP-02 closure §4.3 | **RECORDED 2026-12-20** — median submission→decision ≤ 1 business day and 90th percentile ≤ 3 business days (WAT business hours, Mon–Fri 09:00–17:00); founder attestation of operating status; staging evidence 2026-12-20 trade submitted ~05:50:33Z, approved 06:02:09Z (~12 min) (§3.1) | Unblocks phase entry and review operations | Founder / operations (recorded) |
| 4 | **Ranking engine inputs, ordering, tie-breakers and exclusions** | EP-03 plan §5.3 #5; EES §6.6 | **APPROVED 2026-12-20** — server-controlled inputs and deterministic order approved as proposed in §4A: exact taxonomy match → availability → revealed aggregate rating desc → completed engagements desc → recency desc → UUIDv7 asc; exclusions for ineligible/unpublished/self/out-of-scope; no client score/weight/eligibility, no AI, no paid promotion (§3.1) | Unblocks phase entry and EP-03-003, 013 | Founder / architect (approved) |
| 5 | **BD-D02** — fee structure and exact rates | Roadmap §18/§21 BD-D02; EP-02 entry decision 9 | **DECIDED 2026-12-20 (G0-03)** — structure decided 3 Nov 2026: delivery/errand fees day one; zero transaction commission for the first two quarters; then 8–10% on Hire/Offer services and 5–8% seller-side; no buyer-side fee; promoted placement Phase 2. Founder selected **10% (1000 bps)** for Hire/Offer after a **two-quarter zero-commission period starting at launch**; effective-dated rows inserted by an operator once the launch date is fixed; no rate hard-coded or seeded in code/migrations; missing configuration denies (§3.2) | EP-03-031, 033 implemented config-read with fail-closed denial; operator seeding remains a separate act | Founder (decided) |
| 6 | **BD-D07 / #8** — currency model and launch currency for services | `ARCHITECTURE.md` §16.4 #8; roadmap §18 BD-D07; `VISION.md` §10 Q7 | **DECIDED 2026-12-20** — NGN only for services at launch; listings, jobs, applications, milestones, disputes, fee configuration and earnings use NGN only; the API rejects other currencies; no mixed-currency display and no FX conversion; the prototype's USD Hire/Professional screens are a documented visual divergence for later UI tasks (§3.1) | Unblocks EP-03-002, 011, 012, 030, 031, 050, 051, 052 | Founder (decided) |
| 7 | **Contracts and milestones at launch** | `VISION.md` §10 Q9 | **DECIDED 2026-12-20 (G0-02)** — every engagement has a contract and at least one milestone; a simple engagement is one milestone covering the full agreed amount; milestone amounts sum to the engagement total and share its currency; enforced structurally in the services schema | Unblocks EP-03-010, 020, 021, 052 | Founder / architect (decided) |
| 8 | **Review semantics** | EP-03 plan §5.3 #6; `VISION.md` §10 Q11 | **DECIDED 2026-12-20 (G0-04)** — integer rating 1–5; one review per party per completed engagement; 14-day window; hidden until both submit or the window closes; one immutable response; immutable reviews; audited moderation; aggregates from revealed non-moderated reviews | Unblocks EP-03-010, 022, 052 | Founder / architect (decided) |
| 9 | **Messaging encryption scope** | EES §6.6; `ARCHITECTURE.md` §9.11; EP-03 plan §5.3 #7 | **DECIDED 2026-12-20 (G0-05)** — transport encryption (TLS) and encrypted storage at rest; server-side access for scanning/abuse handling; **no end-to-end encryption claim** at launch; private attachments scanned, signed and audited; retain-and-hold (§3.2) | Unblocks EP-03-040, 041 | Founder / architect (decided; counsel retention position remains open) |
| 10 | **Scheduling and appointments rules** | EES §6.6; EP-03 plan §5.3 #8 | **DECIDED 2026-12-20 (G0-06)** — UTC `timestamptz` storage with required IANA timezone; both engagement participants may create/reschedule/cancel appointments while SCHEDULED/RESCHEDULED; reason required; no cancellation fee, reschedule cap or no-show penalty at launch; no overlapping active appointments for one participant; optional professional availability windows are advisory IANA-local windows; one `appointment.reminder` outbox event 24h before start; no map/geo/dispatch (§3.2) | Unblocks EP-03-023, 052 | Founder / architect (decided) |
| 11 | **Business as profile on the account (#5)** | `ARCHITECTURE.md` §16.4 #5; matrix §7.5; EP-02-010 | **DECIDED 27 Nov 2026** — verified profile on the account, not a second account/wallet/login; one business per account (`profile.businesses`); `identity.memberships` are its members; `business` lane case is the only status store; registered legal name stored and never public, trading name public | Confirmed reading in §4 #9; shapes EP-03-012, 020 | Founder (decided) |
| 12 | **`discover` as capability inside Hire (#12)** | `ARCHITECTURE.md` §16.4 #12; matrix §4.2 | **DECIDED 3 Nov 2026** — browse step inside Hire, not an activity | EP-03 treats `discover` as Hire browse; not an activation | Founder (decided) |
| 13 | **Funds custody (#2)** | `ARCHITECTURE.md` §16.4 #2; `PAYMENT-WALLET-ESCROW-ARCHITECTURE.md` | **DECIDED 15 Nov 2026** — pooled collection/settlement account, internal wallets and internal escrow; legal/regulatory confirmation remains open | Consumed; not rebuilt. Counsel item carried open | Founder / counsel |
| 14 | **KYC tier ladder (#6)** | `ARCHITECTURE.md` §16.4 #6; EP-02 entry decision 3 | **DECIDED 26 Nov 2026** — three-tier CBN ladder (`tier_0` zero limits; `tier_1`–`tier_3` Levels 1–3); naira caps provisional pending counsel; configuration rows, not code defaults | Consumed for earnings/withdrawal gating; caps remain configuration | Founder / counsel |
| 15 | **VFD retired; Paystack sole active provider** | EP-02 entry decision 16 (2026-12-20) | **DECIDED 2026-12-20** — VFD retired; Paystack sole active provider in test mode on staging; no VFD work or new provider | Provider boundary for EP-03; no VFD work | Founder (decided) |
| 16 | **Retention periods (#7)** | `ARCHITECTURE.md` §16.4 #7; `DAT-34`, `AUD-47` | **INTERIM 2026-12-20 (G0-08)** — retain-and-hold; no deletion or purge path is built; numeric retention periods remain open with founder/counsel and this is not a legal determination (§3.2) | Retention-specific design in messaging, disputes and contracts proceeds on retain-and-hold only | Founder / counsel (interim; periods open) |
| 17 | **KYC/AML applicability** | Standards §16 #25; `AUD-07`, `AUD-33` | **INTERIM 2026-12-20 (G0-09)** — no AML reporting path is built; no legal/regulatory sufficiency claimed; applicability remains open with founder/counsel (§3.2) | EP-03 does not build a reporting path on assumption | Founder / counsel (interim; applicability open) |
| 18 | **Reviewer independence / second reviewer** | Standards §13.3; `D-072-01`; EP-02 closure §4.1 | **RECORDED LIMITATION** — no independent second reviewer; founder G5 is closure authority; review is not a second opinion | Applies to EP-03 review and closure; no second reviewer invented | Founder |
| 19 | **Approved payout destination count (`PAYOUT_ACCOUNT_MAX_ACTIVE`)** | EP-02 closure §4.3 | **DECIDED 2026-12-20 (G0-10)** — **1 active verified payout destination** at launch; binding remains fail-closed until configured; no code default invented (§3.2) | EP-03-033 delivered fail-closed eligibility/withdrawal; staging/closure configuration must set 1 | Founder (decided) |
| 20 | **Self-dealing exceptions (#23)** | `ARCHITECTURE.md` §16.4 #23; matrix §9.4 | **DECIDED 2026-12-20 (G0-11)** — no exceptions; an account cannot apply to its own job or be both parties to one engagement; enforced structurally in service and database; no admin exception path in EP-03 | EP-03-012, 020 implement default deny; no exception built | Founder (decided) |
| 21 | **AI scope (#20)** | `ARCHITECTURE.md` §16.4 #20 | **OPEN** in the register; EP-03 plan explicitly excludes AI | No AI ranking, matching, pricing, moderation or assistance in EP-03 | Founder |
| 22 | **Portfolio publication and privacy rule** | EP-03 plan §10 EP-03-024; matrix §9.3; `ARCHITECTURE.md` §9.12 | **DECIDED 2026-12-20** — publication gate active Offer + identity approved + trade approved; portfolio items are self-authored title/description/profession/skills and `public-media` images only; no client identity, contract terms, private messages/evidence or engagement-derived proof-of-work at launch; no `private-documents` keys in public projections (§3.2) | Unblocks EP-03-024, 051 | Founder / architect (decided) |

### 3.1 Recorded entry decisions — 2026-12-20

**Approval source.** The founder answered the four entry-decision questions explicitly in the implementation session on 2026-12-20 (written selections approving the recommended options) and thereby recorded the decisions below. The same person holds the architect and founder roles; the roles are recorded separately (`EES` §5.1). No independent second reviewer exists (`D-072-01`). These decisions are recorded in this entry record; folding them into the owning registers (`ARCHITECTURE.md` §16.4, roadmap §21, BD-D10/SLA record) is a separate founder/architect act because EP-03-001 must not edit those documents.

#### BD-D03 — escrow release timing, disputes, refunds, cancellation and chargeback (DECIDED 2026-12-20)

- **Release arrangements retained:** daily, weekly, monthly, milestone and completion schedules from the 2026-11-21 founder record, with client review of before-and-after evidence.
- **Release trigger:** Client acceptance of a milestone or completion releases that milestone/completion immediately.
- **Inspection window and auto-release:** if the Client does not act within **7 calendar days** after the provider submits the deliverable and no dispute is open, the milestone auto-releases. An open dispute blocks auto-release.
- **Dispute window:** a party may open a dispute only while funds are held (before release). No post-release clawback exists in EP-03.
- **Dispute outcomes:** through the admin dispute/approval spine with dual control: full release to the provider, full refund to the Client's wallet, or a partial release/refund split.
- **Refunds:** reverse the escrow reservation to the Client's internal wallet; no external provider refund path in EP-03.
- **Cancellation:** before any deliverable is submitted, a full refund to the Client's wallet; after submission, cancellation only through a dispute outcome.
- **Failed payment:** never funds escrow; no ledger effect.
- **Chargeback/reversal:** a provider chargeback or reversal on a deposit triggers a finance hold and manual review and blocks auto-release; no automated clawback in EP-03.
- **Implementation boundary:** `held → released`, `held → refunded`, `held → cancelled` (cancellation before submission), `disputed → released` and `disputed → refunded` are the approved transitions; the existing disabled flags in `packages/shared/src/finance.ts` and the database are enabled only by the implementing task (EP-03-010/021/030/032) with tests. Partial outcomes post the approved release/refund amounts; no third payee is created.

#### BD-D04 — launch configuration (DECIDED 2026-12-20)

- **`services.hire` (Hire) and `services.offer` (Offer services) are included in the launch configuration.**
- Buy, Errand, Sell and Logistics are decided separately in their own phases; this decision does not approve them.
- EP-03 scope remains the two services activities only.

#### Trade verification lane operating SLA (RECORDED 2026-12-20)

- **SLA:** median submission-to-decision **≤ 1 business day** and 90th percentile **≤ 3 business days**, measured in WAT business hours (Monday–Friday 09:00–17:00).
- **Measurement:** submission timestamp to recorded decision timestamp; attainment is tracked from decision timestamps.
- **Operating status:** founder attestation that the trade verification lane is operating within this SLA.
- **Evidence:** staging run of 2026-12-20 — trade lane submitted around `05:50:33Z`, approved at `06:02:09.443Z` (about 12 minutes); all six lanes decided `06:02:09Z`–`06:07:51Z` (`EP-02-070` §5e). Limitation: one synthetic staging sample; ongoing attainment is tracked from real decision timestamps.
- **Owner:** founder / operations.

#### Ranking inputs and ordering (APPROVED 2026-12-20)

- **Approved inputs and order:** server-controlled inputs only, as recorded in §4A — eligibility/exclusions (active `services.offer` + identity approved + trade approved; published listing/job; active account; not the caller's own record; in-scope activity); exact taxonomy match; availability; revealed aggregate rating descending; completed engagement count descending; recency descending; UUIDv7 ascending as the final stable tie-breaker. Versioned as `rankingVersion`.
- **Explicitly prohibited:** client-supplied score, weight, eligibility or ordering; AI/model calls; paid promotion or advertising; random ordering; hidden personalisation; geo-radius matching.
- **Fixture requirement:** identical inputs produce identical order; ties resolve by the final stable key; every exclusion has a fixture; replay is deterministic.
- **Next step:** EP-03-003 turns this approval into the written ranking specification and fixture set; EP-03-013 implements the pure engine.

#### G0-01 — launch currency for services (DECIDED 2026-12-20)

- **Decision:** **NGN only** for services at launch. Listings, jobs, applications, milestones, disputes, fee configuration and earnings use NGN only; the API rejects any other currency. No mixed-currency display and no FX conversion.
- **Prototype divergence:** the prototype displays USD on the Hire/Professional screens. This is recorded as a visual divergence from the approved NGN-only API and must be documented and approved for the later UI tasks (`EP-03-050`, `EP-03-051`, `EP-03-052`); it does not enable a second currency or a conversion path.
- **Implementation:** `SERVICES_LAUNCH_CURRENCY = "NGN"` and `servicesCurrencySchema` in `packages/shared/src/services.ts`; the listing, job, application, milestone, dispute, fee and earnings contracts reject non-NGN values. Applied by EP-03-011.
- **Owner:** founder (decided).

### 3.2 Recorded task-level G0 decisions — 2026-12-20

**Approval source.** The founder selected the recommended package in the implementation session on 2026-12-20 (explicit written selection approving the recommendations). The same individual holds the architect and founder roles; no independent second reviewer exists (`D-072-01`). Legal/regulatory questions (retention periods, KYC/AML applicability, consumer-protection terms) remain open with founder/counsel; the G0-08 and G0-09 entries below are interim operational positions, not legal determinations. Folding these decisions into the owning registers remains a separate founder/architect act because EP-03 tasks do not edit `ARCHITECTURE.md` or the roadmap.

#### G0-03 — BD-D02 fee rates (DECIDED 2026-12-20)

- **Rate:** **10% (1000 bps)** on Hire/Offer services after the zero-commission period; no buyer-side fee.
- **Zero-commission period:** the first **two quarters starting at launch**; exact effective dates are set when the launch date is fixed.
- **Configuration:** effective-dated rows in `services.fee_configurations` are inserted by an operator once the launch date is fixed; no rate is hard-coded or seeded in code/migrations; missing/ambiguous configuration denies (`CONFIGURATION_MISSING`).
- **Implementation status:** `EP-03-031` implements config-read, fee computation and fail-closed denial; operator seeding remains a separate approved act.
- **Owner:** founder (decided).

#### G0-05 — messaging encryption scope (DECIDED 2026-12-20)

- **Scope:** transport encryption (TLS) and encrypted storage at rest; server-side access is retained for scanning and abuse handling; **no end-to-end encryption is claimed** at launch.
- **Attachments:** private-documents storage only; asynchronous scanning where applicable; short-lived signed reads and audited access; no inline blobs or public URLs.
- **Retention:** retain-and-hold per the G0-08 interim position; no purge path.
- **Owner:** founder / architect (decided); retention periods remain with founder/counsel.

#### G0-06 — scheduling and appointments rules (DECIDED 2026-12-20)

- **Time:** store UTC `timestamptz` with a required IANA timezone; validate start/end ordering and DST-safe local times; no fixed offsets.
- **Availability:** optional professional availability windows stored as IANA-local day/time windows; advisory at launch (no calendar-sync or dispatch integration).
- **Create/reschedule/cancel:** both engagement participants may create, reschedule or cancel an appointment while `SCHEDULED` or `RESCHEDULED`; a reason is required for reschedule/cancellation; no cancellation fee, no reschedule cap and no no-show penalty at launch.
- **Conflicts:** no overlapping active appointments for the same participant; appointment must be scoped to the engagement.
- **Reminders:** one `appointment.reminder` outbox event 24 hours before start; no direct email/SMS call from the service; delivery belongs to EP-03-041.
- **Out of scope:** maps, geo-radius, routing and dispatch.
- **Owner:** founder / architect (decided).

#### G0-07 — screen composition note (DECIDED 2026-12-20)

- **Visual authority:** `src/app/App.tsx` remains the visual authority and is never edited; existing shells, navigation, tokens and primitives are used; no new hex, font, size or radius.
- **Client/Professional surfaces:** follow the prototype composition at 375/768/1280 with NGN replacing the prototype USD where the approved API is NGN-only; the USD divergence is documented for UI tasks.
- **Contract/milestone/review/scheduling/dispute surfaces:** compose from the existing shell and primitives in the owning UI tasks (`EP-03-050`–`053`) without inventing a second visual language.
- **Control surfaces:** reuse the existing control shell and governance patterns.
- **Owner:** founder / architect (decided).

#### G0-08 — retention periods (INTERIM POSITION 2026-12-20)

- **Interim rule:** continue **retain-and-hold**; no deletion or purge path is built for identity, KYC, chat, disputes, contracts, ledger or audit records.
- **Status:** numeric retention periods remain open with founder/counsel; this interim position is not a legal determination and does not prevent tasks from proceeding on retain-and-hold.
- **Owner:** founder / counsel (periods open; interim recorded).

#### G0-09 — KYC/AML applicability (INTERIM POSITION 2026-12-20)

- **Interim rule:** no AML reporting path is built on assumption; the existing KYC tier ladder and capability gates remain the operating controls.
- **Status:** applicability remains open with founder/counsel; no legal/regulatory sufficiency is claimed.
- **Owner:** founder / counsel (applicability open; interim recorded).

#### G0-10 — payout destination count (DECIDED 2026-12-20)

- **Count:** **1 active verified payout destination** at launch (`PAYOUT_ACCOUNT_MAX_ACTIVE = 1` when configured for an environment).
- **Fail-closed:** while the value is unset, payout-account binding continues to refuse with `SERVICE_UNAVAILABLE`; no code default is introduced.
- **Owner:** founder (decided).

#### Portfolio publication and privacy rule (DECIDED 2026-12-20)

- **Publication gate:** active Offer + identity approved + trade approved (the existing `services.service.publish` capability).
- **Allowed content:** self-authored portfolio title, description, profession/category link, skills and `public-media` images only.
- **Prohibited at launch:** client identity, contract terms, private messages, private evidence, `private-documents` keys and engagement-derived proof-of-work metadata. Any future engagement-linked proof-of-work requires a separately recorded consent/privacy rule.
- **Public projection:** explicit allowlist only; non-owner reads of private portfolio data return not-found; unpublishing may not immediately remove CDN copies (operational caveat recorded for UI/ops).
- **Owner:** founder / architect (decided).

---

## 4. G0 scope readings

The approved plan §5.3 records twelve readings that need confirmation before implementation. This record does not resolve them.

| # | Reading | Status | Recorded position | Owner | Blocking effect |
|---|---|---|---|---|---|
| 1 | **Launch currency for services** | **DECIDED 2026-12-20** (G0-01) | NGN only for services at launch. Listings, jobs, applications, milestones, disputes, fee configuration and earnings use NGN only; the API rejects other currencies; no mixed-currency display and no FX conversion. The prototype's USD Hire/Professional screens are a documented visual divergence for later UI tasks. Implemented as `SERVICES_LAUNCH_CURRENCY = "NGN"` | Founder (decided) | Unblocked; EP-03-002, 011, 012, 030, 031, 050, 051, 052 |
| 2 | **Contracts and milestones at launch** | **DECIDED 2026-12-20** (G0-02) | Every engagement has a contract and at least one milestone. A simple engagement is one milestone covering the full agreed amount; larger work uses multiple milestones. Milestone amounts sum to the engagement total and share its currency; escrow funding, deliverables, release, disputes and reviews link to milestones; the engagement completes when all milestones complete. Enforced structurally in the services schema. | Founder (decided) | Unblocked; EP-03-010, 020, 021, 052 |
| 3 | **Escrow release and dispute rules (BD-D03)** | **DECIDED 2026-12-20** | Client milestone/completion acceptance releases immediately; 7-day auto-release after deliverable submission if the Client does not act and no dispute is open; disputes only while held; outcomes full release, full refund to wallet or partial split via dual control; refunds to internal wallet; cancellation before deliverable full refund, after submission only via dispute; failed payment never funds; chargeback/reversal triggers finance hold/manual review and blocks auto-release. Full text in §3.1 | Founder (decided) | Unblocked; EP-03-021, 030, 032, 052 may proceed under the recorded policy |
| 4 | **Fee numbers (BD-D02)** | **DECIDED 2026-12-20** (G0-03) | Two-quarter zero-commission period starting at launch, then **10% (1000 bps)** on Hire/Offer services; no buyer-side fee. Effective-dated rows inserted by an operator once the launch date is fixed; fee application reads configuration, no rate is hard-coded or seeded, and missing configuration denies rather than assuming zero or a default. Full text in §3.2 | Founder (decided) | Unblocked; EP-03-031, 033 implemented config-read with fail-closed denial; operator seeding remains separate |
| 5 | **Ranking inputs and ordering** | **APPROVED 2026-12-20** | Server-controlled inputs, ordering, tie-breakers and exclusions approved in §3.1 and §4A; no AI, paid promotion or client score/weight/eligibility accepted. EP-03-003 writes the specification and fixture set; EP-03-013 implements the pure engine | Founder / architect (approved) | Unblocked; EP-03-003, 013 |
| 6 | **Review semantics** | **DECIDED 2026-12-20** (G0-04) | Integer rating 1–5 (matches the prototype's 5-star display). One review per party per completed engagement. 14-day review window from engagement completion. Each review hidden from the counterparty until both submit or the window closes, then both revealed together. The counterparty may post one immutable response. Reviews are immutable after submission (no edit/delete); moderation may hide a review with a reason and audit. Aggregates use revealed, non-moderated reviews only. Enforced structurally in the services schema. | Founder (decided) | Unblocked; EP-03-010, 022, 052 |
| 7 | **Messaging encryption scope** | **DECIDED 2026-12-20** (G0-05) | Transport encryption (TLS) and encrypted storage at rest; server-side access retained for scanning and abuse handling; **no end-to-end encryption claim** at launch; private attachments scanned, signed and audited; retain-and-hold (G0-08 interim). Full text in §3.2 | Founder / architect (decided) | Unblocked; EP-03-040, 041 |
| 8 | **Scheduling and appointments** | **DECIDED 2026-12-20** (G0-06) | UTC `timestamptz` with required IANA timezone; both engagement participants may create/reschedule/cancel while SCHEDULED/RESCHEDULED with a reason; no cancellation fee, reschedule cap or no-show penalty at launch; no overlapping active appointments per participant; optional advisory professional availability windows; one `appointment.reminder` outbox event 24h before start; no map/geo/dispatch. Full text in §3.2 | Founder / architect (decided) | Unblocked; EP-03-023, 052 |
| 9 | **Business-backed jobs** | **CONFIRMED READING** of recorded decision #5 | Business is a verified profile on the account, not a second account, wallet or login (`ARCHITECTURE.md` §16.4 #5 decided 27 Nov 2026; matrix §7.5; EP-02-010). One business per account (`profile.businesses`); `identity.memberships` are its members; the `business` lane case is the only status store; registered legal name stored and never projected publicly, trading name public. A business-backed job uses the account's verified business profile and an authorised representative; `services.job.post.business` requires `services.hire` active and `business` lane APPROVED; no second account/wallet/login | — (recorded decision) | Shapes EP-03-012, 020 |
| 10 | **Contract/milestone screens** | **DECIDED 2026-12-20** (G0-07) | `VISION.md` §4.1 records that contract and milestone artefacts are referenced by the prototype but not represented as dedicated screens. `src/app/App.tsx` remains the visual authority and is never edited; use existing shells, navigation, tokens and primitives; Client/Professional surfaces follow prototype composition at 375/768/1280 with NGN replacing prototype USD; contract/milestone/review/scheduling/dispute surfaces compose from existing shell/primitives in EP-03-050–053; control reuses the control shell; no new hex, font, size or radius. Full text in §3.2 | Founder / architect (decided) | Unblocked; EP-03-050, 051, 052, 053 |
| 11 | **Two-party boundary** | **CONFIRMED** (decided in EES §6.6 and EP-03 plan) | Exactly one requester and one provider; exactly one payee is settled. Self-application and self-engagement are blocked. No dispatch or multi-party split; a requirement needing a third party is EP-04 work | — (decided) | All EP-03 tasks |
| 12 | **Provider boundary** | **CONFIRMED** (decided 2026-12-20) | Paystack is the sole active provider in test mode on staging; VFD is retired and no VFD work is in scope; no new provider; no live/sandbox payout certification is claimed | — (decided) | EP-03-030, 031, 060 |

### 4A. Approved ranking inputs — recorded 2026-12-20

The founder/architect approved the following server-controlled ranking inputs and ordering on 2026-12-20 (§3.1). EP-03-003 turns this approval into the written specification and fixture set; EP-03-013 implements the pure engine.

| Category | Approved input / rule |
|---|---|
| **Eligibility and exclusions** | Exclude inactive/suspended/restricted accounts; professionals without active `services.offer` + identity approved + trade approved; unpublished/draft/archived listings or jobs; out-of-scope activities; the caller's own listing/job; expired records. |
| **Match inputs** | Exact profession/category match via the platform taxonomy; recorded skills overlap where present; service area/location text where recorded (no geo provider, no radius, no dispatch). |
| **Quality inputs** | Revealed aggregate rating (from EP-03-022; omitted explicitly if review semantics are not available at launch); completed engagement count; availability flag; recency of update/publication. |
| **Proposed order** | Exact taxonomy match → availability → revealed aggregate rating descending → completed engagement count descending → recency descending → UUIDv7 ascending as the final stable tie-breaker. All inputs server-loaded; versioned (`rankingVersion`). |
| **Explicitly prohibited** | Client-supplied score, weight, eligibility or order; AI/model calls; paid promotion or advertising; random ordering; hidden personalisation; geo-radius matching. |
| **Fixture requirement** | Identical inputs produce identical order; ties resolve by the final stable key; each exclusion has a fixture; replay is deterministic. |

**Status:** **approved 2026-12-20** (§3.1). EP-03-003 must produce the written specification and fixture set before EP-03-013 implements the engine; any later input or ordering change requires a recorded review.

---

## 5. Repository observations

Inspected on 2026-12-20; no application code was changed by this task.

| Area | Observed state |
|---|---|
| **Modules and schemas** | Ten-module skeleton exists. `server/src/modules/services/index.ts` and `server/src/modules/messaging/index.ts` are empty boundaries; `services` and `messaging` schemas exist empty in `supabase/migrations/20261107000100_initial_schemas.sql` with no application tables |
| **Shared contracts** | `packages/shared/src` holds activities, capabilities, errors, finance, labels, pagination, routes, taxonomy and verification contracts. `services.*` capability IDs are already registered; `services`/`messaging` state and transport contracts do not exist yet |
| **Capability computation** | `server/src/domain/capabilities.ts` is pure, default-deny and already accepts activity, verification, KYC, business, membership and payout inputs. Current `services.*` rules differ from matrix §9.3: `services.job.apply` and `services.engagement.deliver` omit trade; `services.service.publish` omits identity; `services.earnings.receive` omits identity; `services.engagement.fund` uses KYC but the threshold is configuration. EP-03-002 must align these rules with allow/deny tests |
| **Finance** | Ledger, posting engine, wallet derived views, escrow account model/state machine (dispute enabled; release/refund/cancelled disabled in `ESCROW_TRANSITIONS` and database), limits, idempotency, provider references, payer-name match, deposits, payout accounts/requests/execution, reconciliation and Paystack adapters exist. Consumed through `server/src/modules/finance/index.ts`; not rebuilt |
| **Profile / admin / platform** | Six verification lanes, evidence upload/scan/signed read, business profile and KYC tiers exist. Admin exposes governance authorisation and `DisputeService` over the case/evidence/approval spine. Platform exposes audit with the EP-02 action catalogue, idempotency, taxonomy and payment-provider settings |
| **Worker / integrations / storage** | Lease-based outbox worker, reconciliation worker and evidence-scan worker exist. Integrations provide Paystack, R2 storage (`private-documents`, `public-media`), ClamAV scanner and ZeptoMail email adapter/templates |
| **Frontend** | Prototype `src/app/App.tsx` contains Client (`emp-*`) and Professional (`pro-*`) screens; design tokens/primitives in `packages/design`; app-shell route manifest currently exposes only the EP-01 slice; visual baseline in `visual/slice-baseline/` gated by `scripts/slice-e2e.mjs`/`scripts/visual-diff.mjs` |
| **Governance tooling** | `scripts/check-work-packages.mjs` already recognises EP-03 stage-block identifiers; `pnpm docs:check` passes with the 26 EP-03 task documents created by this task |
| **Staging / production** | Staging runs Paystack test mode; no real money has moved; production is untouched. EP-02 closure staging digest is `fd90732…`; EP-03 has not been deployed. No production release or G4 is approved by this record |

---

## 6. Entry-gate blockers and owners

| ID | Blocker | Owner | Effect | Closure evidence | State |
|---|---|---|---|---|---|
| **B-01** | BD-D03 — escrow holding/inspection window, release triggers, dispute outcomes, refunds, cancellation, partial release, failed payment and chargeback rules | Founder (+ counsel) | Phase cannot open; EP-03-021, 030, 032, 052 blocked | Recorded decision in §3.1 (2026-12-20): acceptance + 7-day auto-release; disputes while held; full release/full refund/partial split via dual control; refunds to wallet; cancellation rules; failed payment and chargeback handling | **CLOSED 2026-12-20** |
| **B-02** | BD-D04 — launch configuration does not record services in scope | Founder | Phase cannot open; launch scope ambiguous | Recorded decision in §3.1 (2026-12-20): `services.hire` and `services.offer` in launch configuration; other activities decided separately | **CLOSED 2026-12-20** |
| **B-03** | Trade verification lane operating SLA is not recorded and operating attainment is not evidenced | Founder / operations | Phase cannot open; review operations unmeasured | Recorded SLA in §3.1 (2026-12-20): median ≤ 1 business day, 90th percentile ≤ 3 business days (WAT business hours); founder attestation; staging timing evidence (`EP-02-070` §5e) | **CLOSED 2026-12-20** |
| **B-04** | Ranking engine inputs, ordering, tie-breakers and exclusions are not documented/approved | Founder / architect | Phase cannot open; EP-03-003, 013 blocked | Approved inputs and ordering recorded in §3.1 and §4A (2026-12-20); EP-03-003 writes the specification and fixtures | **CLOSED 2026-12-20** |

All four entry-gate blockers are closed. The task-level G0 decisions in §6.1 are not phase-entry blockers; each must be recorded before its dependent package starts.

### 6.1 Task-level G0 decisions (not phase-entry blockers, but required before the affected task)

| ID | Decision | Owner | Blocks |
|---|---|---|---|
| G0-01 | Launch currency for services; no mixed-currency display or conversion | Founder | **DECIDED 2026-12-20** — NGN only at launch; no mixed-currency display or FX conversion; API rejects other currencies; prototype USD Hire/Professional screens recorded as a later UI divergence | EP-03-002, 011, 012, 030, 031, 050, 051, 052 |
| G0-02 | Contracts and milestones at launch; simple-engagement representation | Founder / architect | **DECIDED 2026-12-20** — every engagement has at least one milestone; simple engagement = one milestone for the full amount; multiple milestones allowed; sum equals engagement total and shares currency | EP-03-010, 020, 021, 052 |
| G0-03 | BD-D02 fee numbers / effective-dated configuration (zero-commission period and rates) | Founder | **DECIDED 2026-12-20** — two-quarter zero-commission period starting at launch, then 10% (1000 bps) on Hire/Offer; no buyer-side fee; operator inserts effective-dated rows once launch date fixed; no rate hard-coded/seeded; missing configuration denies | EP-03-031, 033 |
| G0-04 | Review semantics — double-blind timing, rating scale, reveal trigger, response rights, editing and moderation | Founder / architect | **DECIDED 2026-12-20** — 1–5 stars; one review per party per completed engagement; 14-day window; hidden until both submit or window closes, then revealed; one immutable response; immutable reviews; audited moderation; aggregates from revealed non-moderated reviews | EP-03-010, 022, 052 |
| G0-05 | Messaging encryption scope — transport/at-rest vs end-to-end, key/retention position, attachment scanning rule | Founder / architect (+ counsel) | **DECIDED 2026-12-20** — TLS + encrypted storage at rest; server-side scanning/abuse access; no end-to-end encryption claim at launch; private attachments scanned, signed, audited; retain-and-hold | EP-03-040, 041 |
| G0-06 | Scheduling rules — availability, timezone, rescheduling, cancellation | Founder / architect | **DECIDED 2026-12-20** — UTC storage + required IANA timezone; both participants create/reschedule/cancel while SCHEDULED/RESCHEDULED with reason; no fee/reschedule cap/no-show penalty at launch; no overlapping active appointments per participant; optional advisory availability windows; 24h outbox reminder; no map/geo/dispatch | EP-03-023, 052 |
| G0-07 | Contract/milestone/review/scheduling/dispute screen composition using approved shells, tokens and primitives; prototype untouched | Architect | **DECIDED 2026-12-20** — `src/app/App.tsx` remains visual authority and is never edited; existing shells/navigation/tokens/primitives; prototype composition at 375/768/1280 with NGN replacing USD; control reuses control shell; no new tokens | EP-03-050, 051, 052, 053 |
| G0-08 | Retention periods | Founder / counsel | **INTERIM 2026-12-20** — retain-and-hold; no deletion/purge path; numeric periods remain open with founder/counsel and are not a legal determination | EP-03-032, 040, 041, 024 (retain-and-hold only) |
| G0-09 | KYC/AML applicability | Founder / counsel | **INTERIM 2026-12-20** — no AML reporting path built; no legal/regulatory sufficiency claimed; applicability remains open with founder/counsel | No reporting path built on assumption |
| G0-10 | Approved payout destination count (`PAYOUT_ACCOUNT_MAX_ACTIVE`) | Founder | **DECIDED 2026-12-20** — 1 active verified payout destination at launch; binding remains fail-closed until configured; no code default | EP-03-033, 060 |
| G0-11 | Self-dealing exceptions | Founder | **DECIDED 2026-12-20** — no exceptions; an account cannot apply to its own job or be both parties to one engagement; enforced structurally in service and database; no admin exception path in EP-03 | EP-03-012, 020 |
| Portfolio rule | Portfolio publication and privacy rule | Founder / architect | **DECIDED 2026-12-20** — publication gate active Offer + identity + trade approved; self-authored title/description/profession/skills + `public-media` images only; no client identity, contract terms, private messages/evidence or engagement-derived proof-of-work at launch; no `private-documents` keys in public projections | EP-03-024, 051 |

---

## 7. What this record does not do

- It opens EP-03 on the founder's recorded entry decisions: the phase is `Ready` and `EP-03-001` is `COMPLETED`. It does not mark any implementation task `Ready` or `COMPLETED`; `EP-03-002` and `EP-03-003` are eligible and the remaining packages stay `PENDING` until their dependencies are met.
- It does not decide any `[OPEN]` legal or regulatory item; the G0-08 retention periods and G0-09 KYC/AML applicability are recorded interim positions only (retain-and-hold; no reporting path) and remain open with founder/counsel. No legal, regulatory or contractual obligation is asserted.
- It does not edit `ARCHITECTURE.md`, `VISION.md`, the permission matrix, the database rules, the standards, `VISUAL-IDENTITY.md` or `src/app/App.tsx`.
- It does not create a second decision register; `ARCHITECTURE.md` §16.4 remains the single consolidated register.
- It does not claim EP-02's closure is a production release or a marketplace implementation; no production change or G4 is approved.
- It does not claim compliance, certification, audit-readiness or production readiness.
- It does not create any application code, schema, migration, capability, configuration or dependency.
- It does not assert that the phase plan was separately signed as a document; the founder's instruction to execute EP-03 and the recorded entry decisions opened the phase. The plan document's own status line is unchanged by this record.

---

## 8. Next action

1. ~~Founder/architect record **B-01** (BD-D03 full rules), **B-02** (BD-D04 naming services in scope), **B-03** (trade-lane SLA and attainment evidence) and **B-04** (ranking input specification) in their owning registers.~~ — **closed 2026-12-20**; decisions recorded in §3.1. Folding them into the owning registers remains a separate founder/architect act.
2. EP-03 is `Ready`; `EP-03-002` (shared services contracts, capability inputs and error semantics) and `EP-03-003` (deterministic ranking and matching specification) are eligible and may overlap after `EP-03-001`.
3. Task-level G0 decisions recorded in §3.2 on 2026-12-20 (G0-03, G0-05, G0-06, G0-07, G0-10, portfolio rule; interim G0-08/G0-09 positions). Retention periods and KYC/AML applicability remain open with founder/counsel.
4. `EP-03-023` (scheduling) is eligible next under the recorded G0-06 rules; `EP-03-024` (portfolio) is eligible under the recorded portfolio rule and retain-and-hold; messaging/notifications proceed under G0-05 and retain-and-hold.

**Signature:** recorded 2026-12-20 — see §10.

---

## 9. Audit-readiness impact note (AR-0, standards §19.3)

| Field | Entry |
|---|---|
| **Change** | A governance record that verifies the entry gate, records decisions and scope readings and blocks phase opening; no code, schema, API or configuration |
| **Requirement classes engaged** | `R3` internal Hivorr standards; anything legal, regulatory or contractual is `[OPEN]` — no obligation asserted |
| **Data touched** | None processed at runtime; governance identities only (approver/owner roles) |
| **Money movement** | None; EP-03's future money movement is blocked on BD-D03 |
| **Identity and access** | None implemented; the record documents future capability gaps in `services.*` for EP-03-002 |
| **Third parties** | Paystack test mode and existing storage/email seams recorded as inherited; no new provider |
| **Audit events** | None at runtime; the record itself is the evidence artefact |
| **Retention** | No records created with undecided retention; retention remains `[OPEN]` carry-over |
| **Evidence to produce** | This record, the phase overview, tracker, 26 task documents and the execution record |
| **AR gate** | `AR-0` supports G0; entry-gate conditions are met and decisions are recorded. Per-work-package AR-0 analysis remains required before each implementation task |
| **Open questions** | Consumer protection/dispute/refund terms, numeric retention periods (G0-08) and KYC/AML applicability (G0-09) remain `[OPEN]` with founder/counsel; G0-08/G0-09 interim positions are retain-and-hold and no reporting path. Task-level G0 decisions recorded 2026-12-20 in §3.2 |
| **Owner** | Founder / architect |

---

## 10. Signature and approval record

| Role | Name | Decision | Scope | Date |
|---|---|---|---|---|
| Architect / project technical owner | Prince Abidemi Oluwadamilare | **Approved — recommends entry** | Fidelity of this record, the entry-gate verification and the recorded decisions | 2026-12-20 |
| Founder | Prince Abidemi Oluwadamilare (AfriNova) | **Approved — entry gate met; EP-03 opened** | BD-D03 release/dispute/refund/cancellation/chargeback rules; BD-D04 launch configuration naming `services.hire` and `services.offer`; trade verification lane operating SLA; ranking inputs and ordering; phase opening | 2026-12-20 |
| Founder / architect | Prince Abidemi Oluwadamilare (AfriNova) | **Approved — task-level G0 package** | G0-03 fee rates (10% after two-quarter zero-commission period; operator seeding); G0-05 messaging encryption (TLS/at-rest, no E2EE claim); G0-06 scheduling rules; G0-07 screen composition note; G0-08 interim retain-and-hold; G0-09 interim no reporting path; G0-10 one active payout destination; portfolio publication/privacy rule | 2026-12-20 |

**Approval source: explicit written founder answers in the implementation session on 2026-12-20** to the four entry-decision questions (BD-D03 release timing; BD-D03 dispute/refund/cancellation/chargeback policy; BD-D04 launch configuration; trade verification lane SLA; ranking inputs), selecting the recommended options, together with the founder's instruction to execute EP-03 and continue; and the founder's explicit selection of the recommended task-level G0 package in the implementation session on 2026-12-20 (§3.2).

**Signature limitation.** The same individual holds the architect and founder roles; the roles are recorded separately and are not merged (`EES` §5.1). No independent second reviewer exists; `D-072-01` remains a recorded limitation, and this record is not a second opinion. The agent drafted the record and did not decide any business rule.

**Record update.** Entry-gate conditions verified 2026-12-20; decisions recorded 2026-12-20; task-level G0 package recorded 2026-12-20 in §3.2; `PHASE_OVERVIEW.md`, `PHASE_EXECUTION_TRACKER.md`, the `EP-03-001` task document and the `EP-03-001` execution record updated in the same change.

---

**Record status:** `SIGNED` — entry gate met; EP-03 is `Ready`. No production change was made and no implementation beyond the first eligible tasks was authorised by this record.
