# EP-04-043 — Commerce, errand and delivery notifications

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-043` |
| **Task title** | Commerce, errand and delivery notifications |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — notification templates, outbox handlers and PII-safe delivery |
| **Execution order** | 23 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage E |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Add versioned notification templates and idempotent outbox handlers for order, payment, dispatch,
delivery, errand, cancellation, refund, payout and rating events — making state changes visible
through the existing outbox/worker seam without coupling domain transactions to providers or
leaking PII.

## 3. Scope

### 3.1 Included

- Versioned notification templates (server-rendered, immutable versions) for EP-04 events:
  order placed/paid, payment held/split/released, dispatch offered/assigned/expired, delivery
  progress/completed, errand submitted/matched/completed, cancellation, refund/reversal,
  seller/rider payout/earnings events, and rating events (per G0-01 where content depends on it).
- Outbox handlers for each event type: derive recipients server-side from authoritative records
  (buyer/requester, seller, rider, scoped admin where appropriate — never client-supplied);
  create one notification per event/recipient idempotently; per-channel delivery attempts
  (in-app, email via existing adapter, SMS remains unconfigured seam with no vendor/secret).
- Replay safety: re-delivering the same event produces one notification/delivery; retries/backoff
  on provider errors; terminal state handling; no duplicate emails/in-app records.
- Template rendering server-side with minimal data: no private evidence, exact address/contact
  where unnecessary, no secrets or tokens; PII-free logs/errors/analytics payloads (G0-05
  baseline; G0-03 media rules not defaulted).
- Owner-only notification feed/read-state reuse (existing notifications API extended to new
  events); audit/outbox events for notification delivery where required by EP-03 pattern.
- Migration for new templates/event types with constraints, forced RLS, grants, comments and
  probes; schema baseline update; worker/outbox handler tests; OpenAPI/client if API changes.

### 3.2 Excluded

- Rebuilding notification records, delivery attempts, template engine or email adapter (EP-03/EP-01
  consumed).
- SMS vendor selection/secret/configuration (remains unconfigured/open; no message sent by SMS).
- Push notifications (deferred until mobile, `[OPEN]`).
- Messaging threads/attachments (`EP-04-042`); rating semantics (`EP-04-040`); UI screens
  (`EP-04-050`–`054`).
- Marketing/promotional messaging, subscriptions or AI-personalised notifications.
- PII in logs, analytics payloads or evidence; retention/purge while retain-and-hold.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Templates are versioned, immutable and rendered server-side; each event maps to a recorded template version. | EP-04 plan §10 EP-04-043; `ARCHITECTURE.md` §9.11 |
| R-02 | Outbox handlers create one notification per event/recipient idempotently; replay produces one notification/delivery. | EP-04 plan TG-12, TG-15, §10 EP-04-043 |
| R-03 | Recipients are derived server-side from authoritative records; users see only own notifications; no client-supplied recipient. | EP-04 plan §10 EP-04-043; matrix §11.4 |
| R-04 | Email uses existing adapter; SMS stays an unconfigured seam with no vendor/secret; no direct provider call from domain transaction. | EP-04 plan §10 EP-04-043; EP-01/EP-02 adapters |
| R-05 | No PII in logs/errors/analytics; notification content minimised (no unnecessary address/contact/evidence); no secrets. | G0-05 baseline; `ARCHITECTURE.md` §9.11; standards §19.6 |
| R-06 | Retries/backoff and terminal states handled; worker starvation and pinned-version rendering (`L-09` carry-over pattern) respected. | EP-03 closure §4; `ARCHITECTURE.md` §9.11 |
| R-07 | New tables/templates have forced RLS, constraints, grants, comments and allow/deny probes. | EP-04 plan TG-17 |
| R-08 | Notifications for cancellation/refund/auto-release/dispute outcomes follow D-04-06 state; no payout/refund claims before server state. | D-04-06; EP-04 plan §9.3 |
| R-09 | Rating notification content follows G0-01 once decided; while open no reveal/moderation semantics are invented. | Entry record G0-01 |
| R-10 | Audit-readiness impact note and threat analysis recorded (notification spoofing, PII leakage, replay). | Standards §19.3–§19.4; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-012`, `EP-04-014`, `EP-04-020`, `EP-04-021`, `EP-04-030`,
  `EP-04-033`, EP-03 notifications; `EP-04-040` for rating events (content per G0-01).
- **Decisions:** G0-05 baseline (minimisation); G0-01 open for rating content; SMS vendor
  unconfigured; D-04-06 outcome language; retain-and-hold.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-043, `ARCHITECTURE.md` §9.11, EP-03 notification
   implementation and entry record.
2. Inspect `server/src/modules/messaging/notifications*`, notification migrations/templates/outbox
   handlers (`notification-dispatcher.ts`, `outbox-worker.ts`), email adapter and worker tests.
3. Define event catalogue and versioned templates for EP-04 events; recipient derivation via
   authoritative public interfaces; add additive migration with templates/constraints/RLS/grants.
4. Implement/extend outbox handlers per event type with idempotent notification creation, channel
   attempts, retry/backoff and pinned template version rendering.
5. Wire/emit declared outbox events from domain tasks (if missing) — do not call email provider
   from domain services; SMS seam remains unconfigured.
6. Extend owner-only notification feed/read endpoints only if needed; update contracts/OpenAPI/client.
7. Add tests: event→template→notification mapping, idempotent replay, recipient derivation and
   own-only feed, retry/backoff, email adapter capture, SMS unconfigured, PII-free logs/payloads,
   RLS/constraint probes, worker tests.
8. Run typecheck, lint, tests, worker/DB/OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/messaging/notifications.ts`, `notifications.service.ts`, `notification-dispatcher.ts` | Notification records, templates, delivery attempts, dispatcher |
| `server/src/worker/outbox-worker.ts`, `outbox.ts`, `outbox-repository.ts` | Lease-based outbox processing and retries |
| `server/src/integrations/email/*`, `sms/*` | Email adapter/templates and unconfigured SMS seam |
| `server/src/modules/platform/audit.ts`, `outbox.ts` | Audit and transactional outbox emission |
| `supabase/migrations/20261220001700_messaging_create_tables.sql`, `01800_messaging_add_notifications.sql` | Notification schema/policies/template seeds pattern |
| `tests/notifications-*.test.ts`, `worker-outbox.test.ts` | Dispatcher/worker test patterns |

Reuse check: EP-03 already built notifications/templates/delivery/outbox workers; EP-04 adds event
templates/handlers and recipient derivation, not a new notification system or mail adapter.

## 8. Files and systems affected

- `supabase/migrations/<timestamp>_messaging_add_commerce_notifications.sql` (new); schema baseline.
- `server/src/modules/messaging/notifications.ts`, `notifications.service.ts`,
  `notification-dispatcher.ts`, `commerce-notifications.ts`, `index.ts`.
- `server/src/worker/outbox.ts`/`notification-dispatcher.ts` handlers.
- `server/src/modules/platform/outbox.ts` callers in domain tasks as needed.
- `packages/shared/src/messaging.ts` notification event/template contracts.
- `server/src/api/notifications.controller.ts` additive endpoint changes if needed.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated if API changes).
- `tests/notifications-commerce-*.test.ts`, `tests/notifications-commerce-integration.test.ts`,
  `tests/notifications-dispatcher.test.ts`, `scripts/test-db-migrations.mjs`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Versioned templates cover order/payment/dispatch/delivery/errand/cancel/refund/payout/rating events. | Migration/templates and tests |
| DoD-02 | Replaying an event produces one notification/delivery per recipient; retries/backoff correct. | Worker/idempotency tests |
| DoD-03 | Recipients derived server-side; owner-only feed; no client recipient authority. | Tests |
| DoD-04 | Email via existing adapter; SMS unconfigured seam with no vendor/secret. | Tests and config review |
| DoD-05 | No PII/secrets in logs/errors/payloads; content minimised; rating semantics follow G0-01. | Privacy tests/review |
| DoD-06 | New tables/templates forced RLS, constraints, grants and probes pass; pinned version rendering honoured. | Probes/tests |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, worker/DB/OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- Each listed event produces the correct versioned notification for the correct recipients, once
  per event/recipient even on replay.
- Delivery attempts record in-app/email outcomes; SMS remains unconfigured without a vendor/secret.
- A user sees only own notifications; content contains no secret/unnecessary personal data; logs
  contain no PII.
- No domain transaction calls the email provider directly; outbox/worker seam is used.
- RLS/constraint probes and worker tests pass.

## 11. Testing and validation

- Unit/service tests: event/template mapping, recipient derivation, own-only feed, minimisation.
- Worker/dispatcher tests: idempotent replay, retry/backoff, pinned template version, channel
  attempts, email capture, SMS unconfigured.
- PostgreSQL 17 constraint/RLS probes; OpenAPI coverage if endpoints change.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Notification payloads/logs can leak addresses, contact details or evidence; minimise and redact.
- Replay/duplicate emails are a trust risk; idempotency and one-notification-per-event/recipient
  are mandatory.
- EP-03 `L-09` (retry rendering latest template version) must be avoided by pinning the template
  version on the notification.
- SMS vendor approval remains `[OPEN]`; do not configure or call one.
- Rating notification content depends on G0-01; do not invent reveal/moderation wording.
- Retain-and-hold; no purge.

## 12.1 Independent review requirements

- Independent read-only `code-reviewer` review is mandatory before any completion decision (approved
  `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md`, 25 December 2026).
- Blocking findings must be remediated and re-reviewed; the reviewer verdict is not founder
  approval. Only explicit founder approval may move this task to `COMPLETED`.
- Review status, verdicts and founder approval are recorded in the execution record and the phase
  tracker §6 register.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-25 |
| **Execution record** | `documents/Task-Implementation/EP-04/execution-records/EP-04-043.md` |
| **Blocked by** | — (dependencies complete; G0-01/G0-03/G0-05/G0-10 decided 2026-12-24) |
| **Reviewer status** | Initial pass incomplete (step limit, no verdict); continuation/second review completed with **PASS** — no blocking findings; NB-01..NB-05 non-blocking recommendations |
| **Founder approval** | `APPROVED` — 2026-12-25, explicit founder written approval ("approved") in implementation session; reference `FOUNDER-EP-04-043-2026-12-25` |
| **Notes** | Completed 2026-12-25 after independent review `PASS` and founder approval. Implemented 37 EP-04 notification event types (market, errand, logistics, split settlement, ratings) + `market.order_placed`/`order_paid` outbox emissions, 111 immutable v1 templates, pinned-version replay rendering, idempotent dispatcher delivery, owner-only feed reuse, migration/constraint/grants/probes and tests. Full suite 217 passed / 40 skipped (1819 passed / 245 skipped); DB probes 122 migrations; schema baseline 132/1379/1012/446/132/329/1212/314; OpenAPI 261 paths unchanged (event enum regenerated). |
