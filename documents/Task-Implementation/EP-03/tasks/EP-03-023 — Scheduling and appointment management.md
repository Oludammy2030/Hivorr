# EP-03-023 — Scheduling and appointment management

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-023` |
| **Task title** | Scheduling and appointment management |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Medium |
| **GOV-09 class** | `[REVIEW]` — participant-only scheduling data and timezone handling |
| **Execution order** | 11 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Add availability and appointment records for services engagements, with timezone-safe scheduling and the approved reschedule/cancellation rules — supporting professional services delivery without introducing dispatch or geo matching.

## 3. Scope

### 3.1 Included

- Availability records for professionals (windows per approved scheduling rules) and appointment records scoped to an engagement; only participants manage an appointment.
- Timezone-safe storage in UTC (`timestamptz`) with explicit IANA timezone on display/input; validation of start/end ordering and overlap rules per G0-06.
- Reschedule and cancellation transitions per the G0-06 decision; no invented policy; constraints in domain and database.
- Reminder events emitted through the transactional outbox for EP-03-041 to deliver.
- Audit for every mutation; participant-only access and RLS allow/deny; OpenAPI contract; tests.

### 3.2 Excluded

- Map, geo-radius, dispatch or routing behaviour (out of scope for EP-03; no geo provider).
- Messaging (EP-03-040) and notification delivery (EP-03-041).
- Engagement creation (EP-03-020); UI (EP-03-052).
- Inventing availability, reschedule or cancellation rules while G0-06 is open.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only participants manage an appointment; non-participants receive not-found semantics. | EP-03 plan §10 EP-03-023 |
| R-02 | Storage is timezone-safe (UTC `timestamptz`) with explicit IANA timezone handling; no local-time ambiguity. | EP-03 plan §10 EP-03-023; `ARCHITECTURE.md` §9.4 |
| R-03 | Reschedule/cancellation transitions follow the G0-06 decision; no policy is invented. | EP-03 plan §10 EP-03-023; entry record G0-06 |
| R-04 | Reminders use the notification seam (outbox event) rather than direct provider calls. | EP-03 plan §10 EP-03-023; `ARCHITECTURE.md` §9.11 |
| R-05 | No map, geo-radius or dispatch behaviour is added. | EP-03 plan §5.3 #8, §5.2 |
| R-06 | Every mutation writes audit in-transaction; RLS allow/deny probes exist. | EP-03 plan TG-14, TG-15 |

## 5. Dependencies

- **Task dependencies:** EP-03-020; EP-03-002.
- **Decisions:** entry record signed; G0-06 scheduling rules (availability, timezone, reschedule, cancellation).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-023 and the entry record G0-06.
2. Inspect the engagement schema/service, shared contracts and outbox seam.
3. Record the approved scheduling rules; define availability and appointment states/transitions from them.
4. Implement domain, repository and service with UTC storage, timezone validation and participant checks.
5. Add controller endpoints, OpenAPI contract, audit events and reminder outbox events.
6. Add tests: participant allow/non-participant deny, timezone/DST-safe validation, reschedule/cancel per decision, overlap/ordering rules, no dispatch behaviour, audit coverage, RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/*` (EP-03-020) | Engagement schema/service |
| `server/src/modules/platform/audit.ts` | Audit |
| `server/src/worker/outbox.ts` | Reminder events |
| `packages/shared/src/services.ts` | Appointment contract |
| `tests/services-engagements*.test.ts` | Participant/RLS test patterns |

Reuse check: no scheduling implementation exists; reuse engagement, audit and outbox foundations; no geo component is introduced.

## 8. Files and systems affected

- `server/src/modules/services/*` (availability/appointment domain, service, repository)
- `server/src/api/services-appointments.controller.ts` (new)
- `packages/shared/src/services.ts`, OpenAPI and generated client
- `supabase/migrations/*` only if forward-only amendment is required
- `tests/services-appointments*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Only participants can create, read, reschedule or cancel an appointment; outsiders get not-found. | Deny tests and RLS probes |
| DoD-02 | Timestamps are stored UTC with explicit timezone validation; DST boundary tests pass. | Unit/DB tests |
| DoD-03 | Reschedule/cancellation transitions match G0-06; no invented rule. | Tests and decision reference |
| DoD-04 | Reminder events are written to the outbox in the same transaction; no direct provider call. | Outbox tests |
| DoD-05 | No map, geo or dispatch behaviour is present. | Code review and boundary checks |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note recorded (personal data, scheduling). | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- Participants manage an appointment; a non-participant cannot read or mutate it.
- An appointment around a DST change or timezone difference is stored and returned correctly.
- Reschedule/cancel actions follow only the approved rules.
- A reminder produces an outbox event; no direct email/SMS call is made by the service.

## 11. Testing and validation

- Domain/validation tests for timezone, DST and ordering; state transition tests per G0-06.
- API allow/deny and not-found tests; RLS probes; audit coverage; outbox event test.
- OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- Scheduling rules are undecided; no-show, grace period, reschedule limit or cancellation fee must not be invented.
- Timezone handling must rely on IANA identifiers, not fixed offsets.
- Appointment data is personal data; access limited to participants and scoped admin where authorised.
- Reminder delivery is EP-03-041; this task only emits the event.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-023.md` |
| **Blocked by** | — |
| **Notes** | G0-06 scheduling rules recorded 2026-12-20. Participant-only appointments with UTC timestamps, required IANA timezone, DST-safe validation, required reschedule/cancel reasons, no overlapping active appointments for either participant across engagements, terminal immutability, one 24-hour `appointment.reminder` outbox event (replaced on reschedule, superseded on cancel), owner-only advisory availability windows, audit for every mutation and forced RLS. Forward-only migration `20261220001500_services_add_appointment_scheduling.sql`, OpenAPI/client (149 paths), schema baseline, PostgreSQL 17 probes; 1238 tests + 4 new real-PostgreSQL integration tests passed. No map, geo, routing or dispatch behaviour added; reminder delivery remains EP-03-041; retain-and-hold under G0-08 interim. |
