# EP-03-040 — Encrypted messaging

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-040` |
| **Task title** | Encrypted messaging |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — new messaging schema, participant-only access, private attachments and encryption scope |
| **Execution order** | 17 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage E |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Implement context-scoped threads, messages, read state and private attachments for jobs, engagements, milestones and disputes — safe coordination between the two parties without exposing messages across contexts or accounts.

## 3. Scope

### 3.1 Included

- `messaging` schema tables: threads scoped to a context (job, engagement, milestone or dispute), participants join table, messages, read state, attachments as private storage references; one inbox across activities.
- Only thread participants can read/send; non-participants receive not-found semantics; no "view all" path outside scoped admin; participant checks enforced in service and RLS.
- Private attachments use the `private-documents` bucket with upload validation, asynchronous scanning where applicable, signed short-lived reads and audited access; no inline blobs or public URLs.
- Encryption scope exactly as recorded at G0-05 (transport/at-rest vs end-to-end; key and retention position); no end-to-end claim is made before the decision; if only transport/at-rest, state it explicitly.
- Rate limits on sends, audit for thread/message/attachment mutations, idempotency for message sends, OpenAPI contract, tests for participant allow/deny, attachment privacy, scanning and audit.

### 3.2 Excluded

- Notification records and delivery attempts (EP-03-041).
- Threads for Buy/Sell/Errand/logistics (EP-04).
- A second evidence/storage system (EP-02 storage/scanner controls consumed).
- End-to-end encryption claims without the G0-05 decision; retention/purge while G0-08 is open (retain-and-hold).
- UI (EP-03-050/051).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only thread participants can read or send; non-participants receive not-found semantics in service and RLS. | EP-03 plan TG-11; `ARCHITECTURE.md` §9.11; database rules §12.10 |
| R-02 | Threads are scoped to a context (job, engagement, milestone, dispute); no free-floating thread. | `ARCHITECTURE.md` §9.11; database rules §12.10 |
| R-03 | Attachments are private storage references, scanned where applicable, signed short-lived and audited; never inline blobs or public URLs. | EP-03 plan TG-11; `ARCHITECTURE.md` §9.12 |
| R-04 | Encryption scope follows G0-05; no end-to-end claim before the decision; key/retention position recorded. | EP-03 plan §5.3 #7; entry record G0-05 |
| R-05 | Every thread/message/attachment mutation writes audit in-transaction; rate limits and idempotency apply. | EP-03 plan TG-11, TG-14, TG-16 |
| R-06 | Retention remains retain-and-hold; no purge built while G0-08 is open; no PII in logs. | EP-02 closure §4.3; `ARCHITECTURE.md` §9.11 |
| R-07 | Every new `messaging` table has forced RLS, grants, constraints, comments and allow/deny probes. | EP-03 plan TG-15 |

## 5. Dependencies

- **Task dependencies:** EP-03-002; EP-03-020; EP-02 storage/evidence controls.
- **Decisions:** entry record signed; G0-05 messaging encryption scope; G0-08 retention.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-040, `ARCHITECTURE.md` §9.11–§9.12, database rules §12.10 and the entry record G0-05.
2. Inspect the messaging module boundary, storage/scanner adapters, verification evidence service, audit helpers and rate limiter.
3. Write the self-contained migration for threads, participants, messages, read state and attachments with forced RLS, grants, constraints and comments.
4. Implement domain, repository and service with context scoping, participant checks, message send idempotency and attachment upload/read through private storage.
5. Apply the recorded encryption scope; document explicitly what is and is not encrypted.
6. Add controller endpoints, OpenAPI contract, audit events, rate limits and tests.
7. Add tests: participant allow/non-participant not-found, cross-context denial, attachment privacy/scan/signed read/audit, idempotent send, rate limit, unknown fields rejected, RLS probes.
8. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/messaging/index.ts` | Empty module boundary to implement |
| `server/src/integrations/storage/*`, `server/src/integrations/scanner/*` | Private attachment storage and scanning |
| `server/src/modules/profile/verification-evidence.service.ts` | Private upload/signed-read/audit pattern |
| `server/src/common/rate-limiter.ts` | Rate limits (note `M-02` per-process limitation) |
| `server/src/modules/platform/audit.ts` | Audit |
| `server/src/modules/services/*` (EP-03-020/021/032) | Context entities (job, engagement, milestone, dispute) |
| `packages/shared/src/index.ts` | Add `messaging.ts` contract export |

Reuse check: messaging schema and module are empty; reuse existing storage, scanner, audit and rate-limit foundations. Do not create a second storage adapter or evidence path.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_messaging_*.sql` (new migration)
- `supabase/schema-baseline.txt` (updated)
- `server/src/modules/messaging/*` (domain, service, repository)
- `server/src/api/messaging.controller.ts` (new)
- `packages/shared/src/messaging.ts`, `packages/shared/src/index.ts`, OpenAPI and generated client
- `tests/messaging*.test.ts`, `scripts/test-db-migrations.mjs` probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Threads are context-scoped; only participants read/send; non-participants get not-found in service and RLS. | Allow/deny tests and probes |
| DoD-02 | Attachments use private storage with scanning, signed reads and audit; no public/inline path. | Tests and review |
| DoD-03 | Encryption scope matches G0-05 exactly; no unsupported end-to-end claim; key/retention position recorded. | Review against decision |
| DoD-04 | Every mutation emits audit; rate limits and idempotency apply; no PII in logs. | Tests and log review |
| DoD-05 | Every new table has forced RLS, grants, constraints, comments and allow/deny probes. | Migration and probes |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note and threat analysis recorded (personal data, attachments, encryption). | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A participant opens a context thread and exchanges messages; a non-participant cannot read or send and receives not-found.
- A message cannot be posted into a context the account is not party to.
- An attachment is stored privately, scanned, served via signed short-lived read and audited.
- Replaying a send with the same idempotency key creates one message.
- The stated encryption scope is accurate and no broader claim is made.

## 11. Testing and validation

- Service/API allow/deny tests for participants/non-participants and cross-context access.
- Attachment upload/scan/signed-read/audit tests; rate limit and idempotency tests; unknown-field contract tests.
- PostgreSQL 17 RLS/constraint probes; audit coverage; OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- Encryption scope is undecided; do not claim end-to-end encryption without the G0-05 decision and key-management design.
- Retention is retain-and-hold; no purge path may be built.
- `M-02` per-process rate limiting weakens under horizontal scaling; record as inherited condition.
- Attachments may contain sensitive personal data; scanning, signed reads and audit are mandatory.
- Thread context foreign keys must not create cross-module joins; resolve through public interfaces/read models.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-040.md` |
| **Blocked by** | — |
| **Notes** | G0-05/G0-08 recorded 2026-12-20. Context-scoped threads for job/engagement/milestone/dispute with server-derived exactly two participants, participant-only service + forced RLS, append-only messages, required `Idempotency-Key` send replay, read markers, private-documents attachments with sender-only pre-signed upload, asynchronous evidence-worker scanning (CLEAN-only signed reads with attachment disposition and audit), five declared audit actions and minimal `message.received` outbox. Encryption scope is TLS + encrypted storage at rest with server-side scanning access; no end-to-end encryption claim. Forward-only migration `20261220001700_messaging_create_tables.sql`, OpenAPI/client (163 paths), schema baseline, PostgreSQL 17 probes; 1282 tests + 2 new real-PostgreSQL integration tests passed. Retain-and-hold under G0-08 interim; no purge path. |
