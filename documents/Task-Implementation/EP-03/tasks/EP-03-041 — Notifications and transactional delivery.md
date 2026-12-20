# EP-03-041 — Notifications and transactional delivery

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-041` |
| **Task title** | Notifications and transactional delivery |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — new notification tables/consumer, PII-free templates and delivery |
| **Execution order** | 18 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage E |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Deliver in-app notifications and transactional email/SMS through the outbox/worker seam with versioned templates and delivery attempts — making state changes visible without coupling domain transactions to providers or leaking PII.

## 3. Scope

### 3.1 Included

- `messaging` notification tables: one notification per recipient, delivery attempts per channel, versioned server-rendered templates, read state; in-app feed plus email/SMS adapters where configured.
- Outbox handlers registered on the existing `OutboxHandlers` registry for EP-03 domain events (job, application, engagement, milestone, escrow, review, dispute, appointment reminders, message); idempotent by event id so replay produces one notification and one delivery attempt per channel.
- Templates are versioned and rendered server-side; recipients see only their own notifications; no PII in logs or analytics payloads; SSE/cursor seam defined where used.
- Audit for notification state changes where applicable; OpenAPI contract for notification reads/mark-read; RLS owner-only; tests for replay idempotency, template versioning, own-notifications-only and PII absence.

### 3.2 Excluded

- Messaging threads/messages/attachments (EP-03-040).
- Domain event emission itself (owned by EP-03-012/020/021/022/023/030/032; this task consumes).
- Push notifications (deferred until mobile, `ARCHITECTURE.md` §9.11).
- A new vendor/provider without founder approval; reuse existing adapters (`ZeptoMail` email, configured SMS adapter/outbox seam).
- UI screens (EP-03-050/051/052).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Outbox replay produces one notification and one delivery attempt per channel; handlers are idempotent by event id. | EP-03 plan TG-12; `ARCHITECTURE.md` §9.11 |
| R-02 | Templates are versioned and rendered server-side; no PII in logs or analytics payloads. | EP-03 plan TG-12; `ARCHITECTURE.md` §9.11 |
| R-03 | Recipients see only their own notifications; RLS owner-only allow/deny. | Matrix §9.3 `notification.read`; database rules §12.10 |
| R-04 | Delivery path is state change → outbox event → worker → provider adapter → delivery attempt record, with retries and backoff. | `ARCHITECTURE.md` §9.11; `server/src/worker/outbox.ts` |
| R-05 | SSE/cursor seam is defined where used; no new realtime stack beyond the approved seam. | EP-03 plan §10 EP-03-041; `ARCHITECTURE.md` §9.9 |
| R-06 | No new provider or secret is introduced without approval; existing adapters are reused. | EP-03 plan §6.1; `AGENTS.md` §4A |
| R-07 | Retention remains retain-and-hold; no purge built while G0-08 is open. | EP-02 closure §4.3 |

## 5. Dependencies

- **Task dependencies:** EP-03-002; EP-03-020; EP-03-021; EP-03-030; EP-01 outbox/email adapters.
- **Decisions:** entry record signed; G0-05 encryption scope (notification payload minimisation); G0-08 retention.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-041, `ARCHITECTURE.md` §9.11, `WORKER_AND_OUTBOX.md` and the entry record.
2. Inspect `server/src/worker/outbox.ts`, outbox repository, email adapter/templates, any SMS adapter, audit and RLS patterns.
3. Write the migration for notifications, delivery attempts and template versions with forced RLS and grants.
4. Implement notification domain/service, template renderer (versioned, server-side, PII-free), outbox handlers per event type and delivery adapter invocation with retry/backoff via the worker.
5. Add read/mark-read endpoints, OpenAPI contract, SSE/cursor seam if used, audit where applicable.
6. Add tests: outbox replay creates one notification/delivery; own-notifications-only; template versioning; no PII in logs/payloads; retry/backoff; unknown event ignored safely; RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/worker/outbox.ts`, `outbox-worker.ts`, `outbox-repository.ts` | Lease-based at-least-once outbox delivery and handler registry |
| `server/src/integrations/email/*` | ZeptoMail adapter and template layout/pattern |
| `server/src/modules/messaging/index.ts` | Module boundary |
| `server/src/modules/platform/audit.ts` | Audit |
| `packages/shared/src/messaging.ts` | Notification contracts |
| `tests/worker-outbox.test.ts` | Idempotency/retry test patterns |

Reuse check: outbox worker and email adapter already exist; reuse them and do not create a second queue, notification system or provider integration.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_messaging_add_notifications.sql` (new migration)
- `supabase/schema-baseline.txt` (updated)
- `server/src/modules/messaging/*` (notification service, templates, handlers)
- `server/src/api/notifications.controller.ts` (new)
- `packages/shared/src/messaging.ts`, OpenAPI and generated client
- `server/src/worker.ts` / `outbox-worker.ts` handler registration
- `tests/notifications*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Outbox replay produces exactly one notification and one delivery attempt per channel. | Replay/idempotency tests |
| DoD-02 | Templates are versioned and server-rendered; logs and payloads contain no PII. | Tests and log review |
| DoD-03 | Recipients see only their own notifications; RLS allow/deny probes pass. | Deny tests and probes |
| DoD-04 | Delivery path uses the existing outbox/worker seam with retries/backoff and delivery attempt records. | Worker tests |
| DoD-05 | SSE/cursor seam defined where used; no new provider or unapproved dependency. | Review |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note recorded (personal data in notifications, third-party delivery). | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A domain transition writes an outbox event; the worker produces one notification for the recipient and one delivery attempt per configured channel.
- Replaying the same event produces no duplicate notification or delivery attempt.
- A user cannot read another user's notifications.
- Logs and analytics payloads contain no PII.
- Templates are versioned and rendered server-side.

## 11. Testing and validation

- Outbox handler idempotency and replay tests; retry/backoff tests; template version rendering tests.
- RLS owner-only allow/deny probes; PII redaction test; OpenAPI route coverage.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- At-least-once outbox delivery means handlers must be idempotent; duplicate delivery is the expected failure mode.
- Notification payloads must minimise personal data; email/SMS providers receive only what is needed and are existing approved vendors.
- No SMS adapter may exist; if absent, do not add a new vendor without founder approval — use the existing seam or record the limitation.
- Retention is retain-and-hold; no purge path.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-041.md` |
| **Blocked by** | — |
| **Notes** | G0-05/G0-08 recorded 2026-12-20. `messaging` notification tables (versioned templates seeded v1 for 16 event types × 3 channels, one notification per event/recipient, delivery attempts per channel/attempt), forced owner-only RLS and worker-only security-definer functions; `identity.notification_contact` narrow contact lookup; `NotificationDispatcher` consuming all 16 EP-03 event types through the existing outbox/worker with idempotent replay, SENT-channel skip, template versioning, CONTACT_MISSING and PROVIDER_ERROR attempts, generic PII-free errors and outbox retry/backoff; email via existing ZeptoMail/capture adapter, unconfigured SMS seam with no vendor/secret; owner-only cursor feed and mark-read API with `notification.read_marked` audit; additive recipient account ids on existing domain event payloads; forward-only migration `20261220001800_messaging_add_notifications.sql`, OpenAPI/client (165 paths), schema baseline, PostgreSQL 17 probes; 1307 tests + 5 real-PostgreSQL integration tests passed. Retain-and-hold under G0-08 interim; no purge path. |
