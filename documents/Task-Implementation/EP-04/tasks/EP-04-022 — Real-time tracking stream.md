# EP-04-022 — Real-time tracking stream

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-022` |
| **Task title** | Real-time tracking stream |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — participant-only realtime stream, personal location data and connection controls |
| **Execution order** | 12 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Expose a participant-only real-time tracking stream (SSE or cursor-resumable stream) for order,
errand and delivery status/location events so buyers/requesters and providers see live progress
without leaking tracking data to non-parties or adding a separate realtime stack.

## 3. Scope

### 3.1 Included

- A participant-authorised stream endpoint (SSE over the existing API/session audience) that
  replays and tails append-only delivery/tracking events for one order, errand or delivery
  context.
- Authorization: caller must be the buyer/requester, assigned rider or scoped admin as permitted;
  non-participants receive not-found before the stream opens; participant derivation from the
  three-party records.
- Cursor resumability: client reconnects with a cursor/`Last-Event-ID` and receives events after
  the cursor without duplication or gaps; unknown/invalid cursor rejected.
- Minimal event payload: status/leg/stop progression and only tracking data the parties need for
  the active context; no exact address or contact details where not needed; no PII in logs or
  error payloads (G0-05 baseline; precision/frequency remains open).
- Heartbeat, connection timeout, event size/count limits, per-account/IP rate/connection limits;
  bounded in-memory fan-out with database-authoritative replay so a restart resumes from the
  stored cursor.
- Audit/declaration for stream access where required; no new realtime vendor or SDK; tests for
  replay/resume, non-participant denial, cross-context isolation, redaction and load/rate limits.

### 3.2 Excluded

- Delivery state transitions, tracking event creation and proof of delivery (`EP-04-021`).
- Order/errand lifecycle (`EP-04-012`, `014`, `023`, `024`).
- Notifications delivery (`EP-04-043`) and messaging threads (`EP-04-042`).
- Tracking UI screens (`EP-04-050`, `052`, `053`, `054`).
- Routing optimisation, ETA prediction, geofencing or location history analytics (EP-05).
- Exact location precision/frequency or retention policy while G0-05/retention remain open.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Stream is authorised per order/errand/delivery participant; non-participants receive not-found; no "view all" path outside scoped admin. | EP-04 plan TG-08, §10 EP-04-022; matrix §11.4 |
| R-02 | Reconnect resumes from a cursor/`Last-Event-ID` with no duplicate or skipped event; cursor is server-validated. | EP-04 plan TG-08, §10 EP-04-022; `ARCHITECTURE.md` §9.11 |
| R-03 | Events are minimal and redact contact/address data not needed for active tracking; no PII in logs. | G0-05 baseline; EP-04 plan §10 EP-04-022 |
| R-04 | Connection count/duration, event size and rate limits apply; stream cannot exhaust server resources. | EP-04 plan §10 EP-04-022; standards §8 |
| R-05 | No separate realtime stack/vendor; reuse existing API/session and messaging/realtime seam where present. | `ARCHITECTURE.md` §9.9, §9.11; `AGENTS.md` §3 |
| R-06 | Replay source is the append-only tracking events store; in-memory fan-out cannot be the source of truth. | `ARCHITECTURE.md` §9.11; EP-04 plan TG-08 |
| R-07 | Tests cover participant allow/deny, replay/resume, duplicate suppression, cross-account/context isolation, redaction and limits. | EP-04 plan §10 EP-04-022 |
| R-08 | Precision/frequency and retention remain per G0-05/entry record; retain-and-hold; no purge path. | Entry record G0-05; retention carry-over |
| R-09 | Application security baseline applied: input validation, header/audience checks, no injection, no unsafe sink, rate limiting. | `AGENTS.md` §4A; OWASP baseline |
| R-10 | Audit-readiness impact note and threat analysis recorded (location data, stream hijacking, enumeration). | Standards §19.3–§19.4 |

## 5. Dependencies

- **Task dependencies:** `EP-04-021` (tracking events/delivery), EP-03 messaging/realtime seam where
  applicable, `EP-04-002` (contracts).
- **Decisions:** G0-05 baseline decided (minimisation); precision/frequency and retention `[OPEN]`
  — implement minimal status/progress events and leave precise-location payload behind the
  recorded decision.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-022, TG-08, `ARCHITECTURE.md` §9.9–§9.11, entry
   record G0-05 and standards §19.
2. Inspect `EP-04-021` tracking event store/participant derivation, `server/src/common/*`
   (rate limiter, correlation, validation), session/auth guards, notification cursor feed and
   OpenAPI streaming conventions.
3. Define stream contract: context id, cursor, event schema (allowlisted fields) in shared
   vocabulary; add SSE/stream controller with participant check before opening.
4. Implement cursor repository read + polling/tail and bounded in-memory fan-out; heartbeat,
   keep-alive, timeouts and connection caps.
5. Apply rate limits, redaction, no-PII logging and optional audit of stream access.
6. Add tests: participant/non-participant, cross-order isolation, resume from cursor, duplicate
   suppression, invalid cursor, redaction, connection limit, disconnect cleanup.
7. Run typecheck, lint, tests, OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/logistics/*` (`EP-04-021`) | Delivery/tracking event repository and participant check |
| `server/src/modules/messaging/*` | Cursor-based read/feed and session-scoped pattern |
| `server/src/common/rate-limiter.ts`, `correlation.ts`, `logger.ts` | Rate limit, correlation and redaction |
| `server/src/modules/platform/audit.ts` | Audit where required |
| `packages/shared/src/logistics.ts`, `messaging.ts` | Event/cursor contracts |
| `tests/notifications-api.test.ts`, `messaging-api.test.ts` | Cursor/participant test patterns |

Reuse check: notifications use a cursor feed; no realtime SSE endpoint exists yet, so add one
stream surface over the existing API rather than introducing a broker, WebSocket stack or vendor.

## 8. Files and systems affected

- `server/src/api/logistics-tracking-stream.controller.ts` (new).
- `server/src/modules/logistics/tracking-stream.service.ts`, `tracking-cursor.ts`, `index.ts`.
- `packages/shared/src/logistics.ts` additive stream/event/cursor contracts.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated if endpoint is documented).
- `tests/logistics-tracking-stream-*.test.ts`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Only buyer/requester, assigned rider or scoped admin can open a stream; non-participants get not-found. | Allow/deny tests |
| DoD-02 | Reconnect with cursor resumes without duplicates or gaps; database replay is authoritative. | Replay/resume tests |
| DoD-03 | Events expose only minimal tracking fields; no address/contact/PII in logs or errors. | Payload/log tests |
| DoD-04 | Connection/event/rate limits and cleanup on disconnect are enforced. | Limit tests |
| DoD-05 | No new realtime stack/vendor introduced; existing auth/session/stream conventions used. | Review |
| DoD-06 | G0-05 precision/retention not defaulted; retain-and-hold; no purge path. | Review against decision |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, OpenAPI gates pass; audit impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- A participant opens the stream for an active order/errand/delivery and receives events; a
  non-participant receives not-found and no event.
- Disconnect and reconnect from a cursor returns only later events exactly once.
- A stream for another order/context does not leak events from a different context.
- Limits stop excessive connections/requests; logs/errors contain no address/contact PII.
- No new realtime stack is added and stored events remain authoritative.

## 11. Testing and validation

- Service/HTTP tests: participant/non-participant, cross-context isolation, cursor resume,
  duplicate suppression, invalid cursor, heartbeat/timeout, connection cap, redaction.
- Contract tests and OpenAPI coverage; rate-limit tests.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

## 12. Risks and considerations

- Tracking data is location/personal data; over-sharing to non-parties or logs is a privacy harm.
- SSE connections consume server resources; bound counts/timeouts per account and IP and account
  for multi-instance scheduling (rate-limit store `M-02` remains per-process).
- In-memory fan-out loses live push on restart; replay from the event store must restore state.
- G0-05 precision/frequency and retention are open; do not ship high-precision continuous location
  or retention/purge logic before the decision.
- Non-participant responses must be not-found, not forbidden, to avoid existence oracles.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-23 |
| **Execution record** | `execution-records/EP-04-022.md` |
| **Blocked by** | — (G0-05 precision/frequency/retention remains open; only minimised status/progress tracking events are streamed) |
| **Notes** | Complete — participant-only SSE endpoint `GET /v1/logistics/tracking/stream/{contextType}/{contextId}` over existing app session/audience; database-authoritative replay/tail from append-only `logistics.delivery_events` with `cursor`/`Last-Event-ID` resume, bounded in-memory wake fan-out, heartbeat/poll/timeout, event count/frame size, per-account/IP open-rate and connection caps, disconnect cleanup, audit on open (`logistics.tracking_stream_opened`), strict allowlisted TrackingEvent payloads and generic error frames; participant derivation for order/errand/delivery records (buyer/requester and assigned rider/provider; non-participants not-found); OpenAPI SSE operation + optional Last-Event-ID header + generated streaming client (214 paths); 14 new tests (service 5, API 5, PostgreSQL 17 integration 1, generated client 2, OpenAPI contract 1); no new realtime vendor/SDK, no schema migration/baseline change (125 tables etc. unchanged), no precise location/retention defaulting; full suite 184 files passed / 29 skipped (1623 tests passed / 192 skipped); all gates green |
