# EP-04-042 — Order, errand and delivery messaging

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-042` |
| **Task title** | Order, errand and delivery messaging |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — context-scoped messaging with three-party participants and private attachments |
| **Execution order** | 22 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage E |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Extend the existing context-scoped messaging to order, errand and delivery contexts with
participants derived server-side from the three-party records, reusing private attachment
scanning, signed reads and audit, with no cross-context exposure.

## 3. Scope

### 3.1 Included

- Extend messaging context types/constraints to include order, errand and delivery contexts
  (alongside existing job/engagement/milestone/dispute contexts), with a thread scoped to exactly
  one context.
- Server-side participant derivation from the three-party records: buyer/requester, seller/store
  owner and assigned rider (and scoped admin where permitted); participants cannot be supplied by
  the client; non-participants receive not-found; no "view all" path outside scoped admin.
- Reuse existing thread/message/read-state/private attachment controls: `private-documents`
  upload, scanning, CLEAN-only signed reads and audit; no inline blobs or public URLs; retain-
  and-hold; messaging scope remains TLS/at-rest with no end-to-end claim (EP-03 G0-05).
- Idempotent message sends, rate limits, append-only messages, read state, strict schemas,
  OpenAPI paths and generated client.
- Context-derivation adapters from `market` orders, `errands` requests and `logistics`
  assignments/deliveries through public interfaces (no cross-schema joins); context lifecycle
  changes (e.g. assignment) update participant derivation safely; no stale participant lists
  (EP-03 H-02 lesson).
- Audit/outbox events for thread/message/attachment mutations; tests for participant allow/deny,
  cross-context isolation, stale-participant regression, attachment privacy/scan/audit, idempotent
  send, rate limit, RLS/constraint probes.

### 3.2 Excluded

- Notifications/templates/delivery (`EP-04-043`).
- New messaging stack, encryption scheme or E2EE claim (EP-03 G0-05 decision carried).
- Dispute threads? Existing dispute context handles services; commerce disputes may use existing
  admin evidence spine/thread pattern per `EP-04-034`; this task adds order/errand/delivery
  coordination threads.
- UI screens (`EP-04-050`–`054`); messaging UI reuse/extension remains with surface tasks.
- Public contact detail sharing or address exposure; retention/purge while retain-and-hold.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Threads are scoped to exactly one order, errand or delivery context; no free-floating or cross-context thread. | EP-04 plan §10 EP-04-042; `ARCHITECTURE.md` §9.11 |
| R-02 | Participants are derived server-side from the three-party records (buyer/requester, seller, assigned rider); client-supplied participants rejected. | EP-04 plan §10 EP-04-042; D-04-07 |
| R-03 | Only participants can read/send; non-participants get not-found; no "view all" path outside scoped admin. | EP-04 plan TG-15; matrix §11.4 |
| R-04 | Private attachments reuse `private-documents` scanning, CLEAN-only signed reads and audit; no inline/public path. | `ARCHITECTURE.md` §9.12; EP-04 plan §10 EP-04-042 |
| R-05 | Idempotent sends (`Idempotency-Key`), rate limits, append-only messages, strict schemas. | EP-04 plan TG-15, TG-16 |
| R-06 | Participant derivation stays correct after assignment/cancellation/completion changes; no stale participants. | EP-03 H-02 lesson; `ARCHITECTURE.md` §9.11 |
| R-07 | No cross-account/context leakage; no PII (addresses/contacts) required in messaging payloads or logs; retain-and-hold. | G0-05/G0-08 EP-03 carry-overs; EP-04 plan §9.3 |
| R-08 | Every thread/message/attachment mutation audited in-transaction and outboxed where required; RLS/constraints/probes pass. | EP-04 plan TG-15, TG-16, TG-17 |
| R-09 | Encryption claim remains TLS/at-rest only; no E2EE claim; no new storage/scanning system. | EP-03 G0-05 carried; `AGENTS.md` §4A |
| R-10 | Audit-readiness impact note and threat analysis recorded (message privacy, attachment malware, participant oracle). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-012` (orders), `EP-04-014` (errands), `EP-04-020` (assignment),
  `EP-04-021` (delivery), EP-03 messaging (`messaging` schema/service/attachment controls).
- **Decisions:** EP-03 G0-05 encryption scope carried (TLS/at-rest, no E2EE claim); G0-05
  minimisation baseline; retain-and-hold.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-042, `ARCHITECTURE.md` §9.11–§9.12, EP-03 messaging
   implementation/G0-05 and entry record.
2. Inspect `server/src/modules/messaging/*`, EP-03 messaging migrations, context derivation
   (`services/messaging-context.ts`), attachment upload/scan/signed-read service and tests.
3. Write additive migration extending context types/constraints/RLS/participant derivation helpers
   for order/errand/delivery; update schema baseline.
4. Implement context adapters using `market`/`errands`/`logistics` public interfaces to derive
   participants at send/read time (no stale list); extend service/controller endpoints.
5. Reuse attachment flow (private upload, scan queue, CLEAN-only signed read, audit), rate limits
   and idempotency; add audit/outbox events.
6. Add tests: participant allow/deny, non-participant not-found, cross-context isolation,
   assignment-change participant refresh (H-02 regression), attachment privacy/scan/audit,
   idempotent send, rate limit, strict schemas, RLS/constraint probes.
7. Run typecheck, lint, tests, DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/messaging/messaging.service.ts`, `domain.ts`, `notifications.service.ts` | Threads, messages, read state, attachments |
| `server/src/modules/services/messaging-context.ts` | Context-to-participants derivation pattern |
| `server/src/modules/profile/verification-evidence.service.ts`, `server/src/integrations/storage/*`, `scanner/*` | Private attachment flow |
| `server/src/common/rate-limiter.ts`, `idempotency.ts` | Send rate limit/idempotency |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit/outbox |
| `supabase/migrations/20261220001700_messaging_create_tables.sql`, `01800` | Messaging schema/RLS/notification constraints |

Reuse check: EP-03 messaging is complete for two-party contexts; EP-04 extends context types and
participant derivation rather than creating a second messaging or attachment system.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_messaging_add_commerce_contexts.sql` (new); schema baseline.
- `server/src/modules/messaging/messaging.service.ts`, `domain.ts`, `commerce-context.ts`, `index.ts`.
- `server/src/modules/market/*`, `errands/*`, `logistics/*` public participant-read helpers as needed.
- `server/src/api/messaging.controller.ts` additive endpoints (if context-scoped routes added).
- `packages/shared/src/messaging.ts` additive context/recipient contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/messaging-commerce-*.test.ts`, `tests/messaging-commerce-integration.test.ts`,
  `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Order/errand/delivery threads are context-scoped and participant-only; non-participants not-found. | Service/API/RLS tests |
| DoD-02 | Participants are derived server-side from three-party records; client-supplied participants rejected; assignment changes refresh participants. | Tests and H-02 regression |
| DoD-03 | Private attachments reuse scanning/signed reads/audit; no public/inline path. | Tests |
| DoD-04 | Sends are idempotent, rate-limited and append-only; strict schemas. | Tests |
| DoD-05 | No cross-context/account leakage; no PII in logs; retain-and-hold; TLS/at-rest scope accurate. | Tests/review |
| DoD-06 | Audit/outbox emitted; RLS/constraint probes pass. | Tests/probes |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- Buyer/requester, seller and rider participants exchange order/errand/delivery messages in a
  context-scoped thread; a non-participant cannot read or send (not-found).
- Participant change (e.g. new assignment) is reflected without stale access; a snooping account
  cannot guess another context.
- Attachments are private, scanned, signed-read and audited; replaying a send creates one message.
- Cross-context messages cannot leak; audit/outbox and RLS probes pass.
- No E2EE claim or new messaging/encryption system is introduced.

## 11. Testing and validation

- Unit/service/API tests: participant derivation, allow/deny, cross-context isolation, stale
  participant regression, attachment flow, idempotent send, rate limit, strict schemas, audit.
- PostgreSQL 17 integration and RLS/constraint probes.
- OpenAPI route coverage and generated client determinism.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- EP-03 `H-02` (stale participants when context changed) must not recur; derive participants
  dynamically from authoritative three-party records.
- Attachment paths must not expose private documents or skip clean-scan; reuse existing controls.
- Non-participant responses must be uniform not-found to avoid existence oracles.
- C18 RLS runtime-role bypass; explicit participant filters required.
- Retention retain-and-hold; do not build purge.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | [`execution-records/EP-04-042.md`](../execution-records/EP-04-042.md) |
| **Blocked by** | — |
| **Notes** | Follows `EP-04-012`/`014`/`020`/`021` and EP-03 messaging. Extended existing context-scoped messaging to `order`, `errand` and `delivery` contexts through owning-module public adapters (no cross-schema table joins), server-derived 2–3 party participants and privileged participant sync on assignment changes (no stale access/H-02); reused private attachment scanning/CLEAN-only signed reads/audit and existing thread/message/read-state controls; idempotent sends rate-limited with per-recipient body-free `message.received` outbox; new audit action `messaging.thread_participants_synced`; additive migration with context/participant constraints, delivery context read and derivation/sync functions; 3 new test files / 11 tests incl. 3 real PostgreSQL 17 integration tests; DB probes 118 migrations; schema baseline 127 tables / 1300 columns / 941 constraints / 418 indexes / 127 RLS / 290 policies / 1154 table-grants / 275 functions; OpenAPI 239 paths (context enum/descriptions regenerated); full tests 202 files passed / 35 skipped (1702 passed / 214 skipped); no new stack/E2EE claim/notifications/UI screens. |
