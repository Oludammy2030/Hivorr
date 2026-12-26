# EP-04-021 — Delivery legs, proof of delivery and multi-stop

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-021` |
| **Task title** | Delivery legs, proof of delivery and multi-stop |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — private proof-of-delivery evidence, participant-sensitive delivery data and state machine |
| **Execution order** | 11 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Add delivery legs, staged delivery progression, ordered multi-stop stops, append-only tracking
events and private proof-of-delivery evidence for Buy orders and Errands, with rider-only
progression, participant-only reads and completion feeding release eligibility.

## 3. Scope

### 3.1 Included

- `logistics` tables: delivery legs per assignment, multi-stop stops in order, delivery/tracking
  events (append-only), proof-of-delivery metadata; constraints for legal leg/stop states, stop
  ordering, one active leg/assignment, participant references; forced RLS, policies, grants,
  comments and probes.
- Delivery state machine: rider-only staged progression (for example assigned → picked up →
  in transit → delivered / completed per shared contract) through
  `logistics.delivery.progress` (active + identity + logistics lane) and completion through
  `logistics.delivery.complete` (proof of delivery required).
- Multi-stop semantics (G0-04): one buyer payment, one rider assignment, ordered stops with
  per-stop completion; stops complete in order; no multi-seller or per-stop payee split.
- Proof of delivery: `private-documents` upload, asynchronous scanning, short-lived signed read,
  audit on read; storage reference only (never inline bytes in DB); acceptance rules (photo/
  signature/note, mandatory photo) follow G0-03 once decided; until then baseline private/scanned/
  signed/audited applies and no media policy is invented; retain-and-hold.
- Buyer/requester and rider see only their order's/errand's delivery; non-participants get
  not-found; explicit participant filters plus RLS.
- Completion event and timestamp feed release eligibility (`EP-04-030`/`033`); delivery completion
  audited in-transaction and outbox event declared; no payout posted in this task.
- Controllers/OpenAPI paths, generated client; tests including scan/clean gate, signed read/audit,
  stop ordering, non-rider denial, non-party not-found, RLS/constraint probes.

### 3.2 Excluded

- Real-time tracking stream/SSE (`EP-04-022`).
- Errand requester matching/completion workflow UI (`EP-04-023`, `052`).
- Escrow split, earnings, refunds and auto-release postings/worker (`EP-04-030`, `031`, `032`,
  `033`).
- Disputes (`EP-04-034`), ratings (`EP-04-040`).
- Delivery UI screens (`EP-04-053`, `054`).
- Routing optimisation, multi-stop route optimisation, ETA or fleet planning (EP-05).
- Retention/deletion policy while G0-08/retention are open.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only the assigned rider (with active `logistics.provide` + identity + logistics lane) progresses/completes the delivery; non-rider/other account denied or not-found. | EP-04 plan §10 EP-04-021; matrix §9.3 |
| R-02 | Multi-stop: one buyer payment, one rider assignment, ordered stops completed in sequence; illegal skip/out-of-order transitions fail. | G0-04; EP-04 plan §5.4 #4 |
| R-03 | Delivery leg/stop state machine constrained in service and database; transitions audited in-transaction. | EP-04 plan TG-07, TG-16; `ARCHITECTURE.md` §9.4 |
| R-04 | Proof-of-delivery evidence is referenced in `private-documents` only, scanned, signed short-lived on read and audited; clean-scan gate before use. | EP-04 plan TG-08, §9.3; `ARCHITECTURE.md` §9.12 |
| R-05 | G0-03 (photo/signature/note, mandatory photo) is not assumed; baseline private/scanned/signed/audited implemented, media acceptance rules applied when decided. | Entry record G0-03; plan §5.4 #3 |
| R-06 | Buyer/requester and rider see only their order's/errand's delivery; non-participants get not-found; explicit participant filters + RLS. | EP-04 plan TG-08; matrix §11.4; C18 carry-over |
| R-07 | Completion timestamp events feed release eligibility (48-hour auto-release/confirmation per D-04-06); no payout in this task. | D-04-06; EP-04 plan §10 EP-04-021 |
| R-08 | Tracking/delivery events are append-only, minimised and redact exact address/contact from logs; G0-05 precision/retention not defaulted. | G0-05 baseline; standards §19.6 |
| R-09 | New tables have forced RLS, constraints, grants and allow/deny probes; evidence tables follow private-evidence pattern. | EP-04 plan TG-17 |
| R-10 | Audit-readiness impact note and threat analysis recorded (proof-of-delivery photos/signatures, location, participant access). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-020` (assignment); EP-02 storage/evidence/scanning controls.
- **Decisions:** G0-04 confirmed (multi-stop); G0-03 open (POD media rules); G0-05 baseline/open
  (tracking precision/retention); retention retain-and-hold; D-04-06 release timing.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-021, D-04-06, entry record G0-03/G0-04/G0-05 and
   `ARCHITECTURE.md` §9.12.
2. Inspect `logistics` assignment module, EP-02 verification evidence upload/scan/signed-read
   service, scanner worker, storage adapter, audit/outbox and services deliverable evidence pattern.
3. Write additive migration for delivery legs, stops, delivery events and proof-of-delivery
   metadata with constraints, forced RLS, policies, grants and comments; update schema baseline.
4. Implement pure delivery/stop state machine and service: rider-only progression, ordered stops,
   completion precondition (POD required), completion event/timestamp.
5. Implement proof-of-delivery upload/read via the existing private evidence path (owned registry,
   scan queue, CLEAN-only signed read, audit), with media-rule hook for G0-03.
6. Add controllers/OpenAPI operations and audit/outbox declarations; strict schemas; participant
   filtering.
7. Extend PostgreSQL 17 probes (constraints/RLS) and worker scan queue if needed; add tests.
8. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/logistics/*` (`EP-04-015`, `020`) | Provider/assignment module and delivery context |
| `server/src/modules/profile/verification-evidence.service.ts` | Private evidence upload/sign/read pattern |
| `server/src/integrations/storage/*`, `scanner/*` | `private-documents` storage and scanning |
| `server/src/worker/evidence-scan-worker.ts`, `evidence-scan-repository.ts` | Scan queue and clean-state transitions |
| `server/src/modules/services/evidence.service.ts`, `domain/deliverables.ts` | Deliverable/evidence state gate pattern |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit/outbox |
| `packages/shared/src/logistics.ts` | Delivery/stop/POD contract vocabulary |

Reuse check: private evidence, scanning, signed read, audit and outbox infrastructure already
exist; do not create a second storage path or evidence table pattern. New delivery schema is
required because `logistics` is empty.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_logistics_add_delivery.sql` (new); `supabase/schema-baseline.txt`.
- `server/src/modules/logistics/delivery.service.ts`, `delivery-evidence.service.ts`,
  `domain/delivery.ts`, `index.ts`.
- `server/src/api/logistics-delivery.controller.ts` (new).
- `packages/shared/src/logistics.ts` additive refinements.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/logistics-delivery-*.test.ts`, `tests/logistics-delivery-integration.test.ts`,
  `scripts/test-db-migrations.mjs`, worker scan probes if needed.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Only assigned rider can progress/complete; participant-only reads; non-participants not-found. | Service/API/RLS tests |
| DoD-02 | Staged delivery and ordered multi-stop transitions are constrained; illegal/out-of-order transitions fail. | State-machine tests and probes |
| DoD-03 | Proof-of-delivery uses private storage, scanning, CLEAN-only signed reads and audit; no public/inline path. | Tests and review |
| DoD-04 | G0-03 media rules not defaulted; baseline implemented and decision hook documented. | Review against G0-03 |
| DoD-05 | Completion event/timestamp feeds release eligibility without posting money; audit/outbox emitted. | Tests |
| DoD-06 | Tracking/event payload is minimal; no exact address/contact in logs; retention retain-and-hold. | Tests and log review |
| DoD-07 | New tables have forced RLS, constraints, grants and allow/deny probes. | Migration and DB probes |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- An assigned rider progresses a delivery through legal states and completes ordered stops within
  one assignment/order; an out-of-order stop or unrelated account is rejected.
- Completion requires proof of delivery; evidence is uploaded privately, scanned, read via
  short-lived signed URL and audited; pending/rejected scan cannot be used as proof.
- Completion feeds the release-eligibility timestamp; no ledger posting occurs in this task.
- A non-participant cannot read delivery/stops/evidence; participant filters and RLS probes pass.
- No multi-payee split per stop is introduced (one payment/one rider).

## 11. Testing and validation

- Unit/service/API tests: state transitions, stop ordering, multi-stop one-assignment invariant,
  rider-only access, non-party not-found, POD upload/scan/signed-read/audit, audit/outbox.
- PostgreSQL 17 integration/RLS/constraint probes; scanner worker interaction tests.
- OpenAPI route coverage and client generation.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Proof-of-delivery photos/signatures and exact locations are sensitive personal data; scanning,
  signed reads, audit and minimisation are mandatory. Wrong scan state must not be bypassed by UI
  actions (EP-03 `M-05` pattern).
- G0-03 and G0-05 precision remain open; implement only the baseline and do not invent media
  rules or precision/retention.
- Multi-stop does not create a second payee; keep one buyer payment/one rider assignment invariant.
- Staging API role may bypass RLS (C18); explicit participant filters are mandatory.
- Retain-and-hold: no deletion/purge.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | `execution-records/EP-04-021.md` |
| **Blocked by** | — (G0-03 final POD media acceptance rules remain open; baseline private-documents/scanned/CLEAN-signed/audited/retain-and-hold implemented without inventing media policy) |
| **Notes** | Complete — one additive migration (`logistics.deliveries`, `delivery_stops`, `delivery_legs`, `delivery_events`, `delivery_evidence` with forced RLS, constraints, triggers, definer scan queue functions and column-scoped grants); delivery created transactionally on assignment acceptance; rider-only staged progression/ordered stop completion via `logistics.delivery.progress` and completion via `logistics.delivery.complete` requiring CLEAN private proof; participant-only reads/tracking; signed audited CLEAN-only POD reads; completion timestamp feeds release eligibility without ledger posting; 9 new OpenAPI operations (213 paths); 18 new tests incl. 17 delivery tests + 1 logistics scan-worker source test (3 PostgreSQL 17 integration tests); schema baseline 125 tables / 1265 columns / 902 constraints / 407 indexes / 125 RLS / 265 policies / 1138 table-grants / 251 functions; full suite 182 files passed / 28 skipped (1610 tests passed / 191 skipped); all gates green; no stream/SSE, ledger/earnings/refund, notification delivery or UI |
