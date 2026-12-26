# EP-04 — G0 Decision Addendum (2026-12-24)

| Field | Value |
|---|---|
| **Phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Recorded** | 2026-12-24 |
| **Authority** | Founder/architect decision during implementation session (recorded verbatim from chosen options) |
| **Amends** | `EP-04-ENTRY-RECORD.md` open G0 items G0-01, G0-03, G0-05 precision and G0-10 |
| **Still open** | Numeric retention periods and legal/counsel questions; G0-02 production fee values/dates (operator-seeded); G0-06 carry-overs |

This addendum records founder/architect decisions for the four EP-04 G0 items that blocked
remaining implementation tasks. It does not make an R1/R2 legal determination or invent numeric
retention periods; retain-and-hold remains the interim retention position until counsel sets
periods.

## D-04-09 — G0-01 Rating/review semantics (decided 2026-12-24)

**Decision:** Reuse the EP-03 double-blind review pattern for commerce and errands.

- **Scale and fields:** integer rating `1–5`; optional comment up to 2000 characters;
  private-evidence references, storage links, addresses, contacts and PII are rejected/absent.
- **Timing:** only completed orders/errands are reviewable; one rating per rater per target role per
  completed transaction within a 14-day window from the recorded completion timestamp.
- **Allowed rating pairs:**
  - Order: buyer↔seller and buyer↔rider. Seller and rider do not rate each other.
  - Errand: requester↔rider.
- **Reveal:** each counterparty pair stays hidden until both sides submit or the 14-day window
  closes, then both sides are revealed together (double-blind).
- **Responses and immutability:** one immutable response per revealed rating from the reviewed
  party; submitted ratings are immutable; no edit/delete.
- **Moderation:** scoped moderation hides a rating with a recorded reason and in-transaction audit;
  no AI moderation/sentiment analysis.
- **Aggregates:** server-computed from revealed, non-moderated ratings only; no client calculation.
- **No ranking effect:** ratings do not alter dispatch, matching, search ranking, paid placement or
  provider ordering unless separately decided later.
- **Outbox/audit/RLS:** rating submit/reveal/response/moderation are audited in-transaction with
  declared outbox events; new tables use forced RLS/column-scoped grants and probes.

**Unblocks:** `EP-04-040` (ratings), and rating aggregates in `EP-04-041` after `040`.

## D-04-10 — G0-10 Cancellation boundary (decided 2026-12-24)

**Decision:** "Before dispatch" means **before a rider/provider accepts assignment**.

- **Order cancellation (full-refund route):** allowed while no rider is assigned — statuses
  `PENDING_PAYMENT`, `PAID`, `ACCEPTED`, `READY_FOR_DISPATCH`.
- **Order after rider/provider acceptance:** once the rider accepts (`DISPATCHED`) and in every
  later state (`DELIVERED`, `COMPLETED`, `DISPUTED`, etc.), buyer/seller cancellation is refused;
  only the dispute route applies.
- **Errand cancellation (full-refund route):** allowed in `DRAFT` and `SUBMITTED` (before provider
  assignment).
- **Errand after provider acceptance:** once assigned (`ASSIGNED`) and in every later state
  (`IN_PROGRESS`, `DELIVERED`, `COMPLETED`, `DISPUTED`, etc.), cancellation is refused; only the
  dispute route applies.
- **Refund/posting rule:** pre-dispatch cancellation follows D-04-06 full refund to the
  buyer/requester wallet with zero seller/rider/platform payout and stock release; post-dispatch
  cancellation is dispute-only. No rider compensation rule is created beyond D-04-06.
- The boundary matches EP-04-012/020/024 service and UI behaviour already implemented.

**Unblocks:** `EP-04-033`; `EP-04-034` after `EP-04-033`; final cancellation paths in `EP-04-060`.

## D-04-11 — G0-03 Proof-of-delivery media and confirmation code (decided 2026-12-24)

**Decision:** A delivery requires a mandatory proof photo **and** a single-use app-generated
confirmation code supplied by the recipient to the rider at handoff.

- **Confirmation code:**
  - server-generated random 6-digit numeric code at delivery creation;
  - stored only as a keyed hash, never plaintext;
  - shown only to the recipient account (buyer/requester) in the app; the rider/provider API never
    returns the code;
  - single-use, bound to the delivery, invalidated on delivery completion, failure or
    cancellation;
  - rider submits the code with proof evidence to complete delivery; wrong code returns a generic
    refusal with no attempt/secret disclosure;
  - 5 failed verification attempts lock code verification for 15 minutes (then the same unexpired
    code may be retried; no code reuse across deliveries);
  - never logged, emitted in audit/outbox/notification payloads, or returned in participant
    projections other than the recipient's own code view.
- **Scope:** one delivery-level code is required for final delivery completion; multi-stop per-stop
  completion remains status-only per G0-04.
- **Proof media:** at least one CLEAN `image/jpeg` or `image/png` photo is mandatory; 1–5 photos
  allowed; optional note (existing 1000-character bound); no PDF and no separate signature pad
  (a photographed signature is acceptable).
- **Storage/read/retention:** continue using `private-documents`, asynchronous malware scanning,
  CLEAN-only short-lived signed audited reads; retain-and-hold until counsel sets numeric retention
  periods.

**Implementation note:** EP-04-021 was completed under the pre-decision baseline (required CLEAN
evidence from JPEG/PNG/PDF, no confirmation code). This decision is an additive acceptance-rule
change to be implemented with the POD/logistics surface work (`EP-04-053` / `EP-04-054` and
`EP-04-060` proof path), including migration/API/client/tests for code generation, recipient-only
code read, hashed storage, attempt limiting and mandatory-photo verification.

**Unblocks:** final POD UX/rules in `EP-04-053`/`EP-04-054`; `EP-04-060` proof path once surfaces
are built.

## D-04-12 — G0-05 Tracking precision and frequency (decided 2026-12-24)

**Decision:** Status-event tracking only; no GPS/coordinate tracking.

- **Events:** append-only minimal delivery status/stop events — assignment, pickup, transit,
  arrival, stop completion, delivered, failed, assignment cancelled — with status, event type,
  sequence, optional stop sequence and timestamps.
- **No precise location:** no coordinates, continuous device location, address labels or contact
  details in tracking events, public projections, logs, notifications or analytics.
- **Frequency/delivery:** event-driven SSE stream with heartbeat/poll recovery and cursor resume;
  participant-only access (buyer/requester, assigned rider/provider).
- **Retention:** retain-and-hold until counsel sets numeric retention periods; no new location
  collection consent/retention determination made here.

**Unblocks:** tracking content decisions for `EP-04-043` (notifications) and `EP-04-053`/`EP-04-054`
(tracking UI); `EP-04-022` remains aligned with this decision.

## Consequences for task eligibility (after 2026-12-24)

- **Eligible next:** `EP-04-033` (cancellation/refund/auto-release; execution order 18) and
  `EP-04-040` (ratings; execution order 20).
- **Still dependent on another task:** `EP-04-034` (after `033`), `EP-04-041` (after `040`),
  `EP-04-043` (after `033`), `EP-04-051`/`053` (after `041`), `EP-04-054` (after `051`–`053`, `034`,
  `040`, `041`), `EP-04-060`–`063` (after implementation packages).
- **Still open / not decided here:** numeric retention periods (counsel R1/R2), G0-02 production
  fee values/effective dates (operator-seeded), G0-06 carried EP-02/EP-03 residuals, legal
  consumer-protection/KYC/AML positions.
