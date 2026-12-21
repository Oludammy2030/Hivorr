# EP-03-022 — Double-blind review and rating

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-022` |
| **Task title** | Double-blind review and rating |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` — review visibility, immutability and moderation rules |
| **Execution order** | 10 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Let the parties review a completed engagement under the approved double-blind and reveal rules, and expose aggregate ratings — creating trust signals without retaliation or early disclosure.

## 3. Scope

### 3.1 Included

- Review submission only after a completed engagement; one review per party per engagement (or the recorded cardinality); rating bounded and validated per the G0-04 scale; text content validated and unable to expose private evidence.
- Double-blind visibility: each review hidden from the counterparty until the recorded reveal rule is satisfied (for example both submitted or deadline passed); reveal state server-computed.
- Edit/delete/response/moderation rules exactly as recorded at G0-04; reviews are append-only/immutable where required, and no silent edit or delete.
- Aggregate rating read model per professional/service computed server-side from revealed reviews; no client calculation.
- Audit for submission, reveal, edit/response/moderation; outbox events; participant-only access and RLS allow/deny; OpenAPI contract; tests.

### 3.2 Excluded

- Milestone/deliverable workflow (EP-03-021) — consumed as completion precondition.
- Reviews for Buy/Sell/Errand/logistics (EP-04).
- Inventing rating scale, reveal timing, response rights or moderation policy while G0-04 is open.
- UI (EP-03-052).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only a completed engagement is reviewable. | EP-03 plan TG-09, §10 EP-03-022 |
| R-02 | Double-blind visibility follows the recorded G0-04 reveal rule; reviews are hidden from the counterparty until satisfied. | EP-03 plan TG-09; entry record G0-04 |
| R-03 | Ratings are bounded and validated; text cannot expose private evidence or personal data. | EP-03 plan §10 EP-03-022 |
| R-04 | Edit, delete, response and moderation follow the G0-04 decision; no silent edit/delete. | EP-03 plan TG-09; entry record G0-04 |
| R-05 | Aggregate ratings are server-computed from revealed reviews; no client calculation. | EP-03 plan TG-09; `AGENTS.md` Rule 4 |
| R-06 | Every mutation writes audit in-transaction and emits outbox events; RLS participant allow/deny. | EP-03 plan TG-14, TG-15 |

## 5. Dependencies

- **Task dependencies:** EP-03-021.
- **Decisions:** entry record signed; G0-04 review semantics (double-blind timing, rating scale, reveal trigger, response rights, editing, moderation); G0-08 retention.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-022, the entry record G0-04 and the completion states from EP-03-021.
2. Inspect the engagement/milestone schema and services, audit and outbox helpers.
3. Record the approved review rules; define states, visibility predicate and aggregate computation from them.
4. Implement domain, repository and service for review submission, reveal, edit/response/moderation per decision, and aggregate read model.
5. Add controller endpoints, OpenAPI contract, audit/outbox events.
6. Add tests: completion precondition, double-blind hiding until reveal, rating bounds, validation, immutability, aggregate correctness, non-party not-found, RLS probes, audit coverage.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/*` (EP-03-020/021) | Engagement and completion state |
| `server/src/modules/platform/audit.ts` | In-transaction audit |
| `server/src/worker/outbox.ts` | Outbox events |
| `packages/shared/src/services.ts` | Review contract |
| `tests/escrow-service.test.ts` | State/immutability test patterns |

Reuse check: no review implementation exists; reuse engagement, audit and outbox foundations.

## 8. Files and systems affected

- `server/src/modules/services/*` (review domain, service, repository, aggregate read model)
- `server/src/api/services-reviews.controller.ts` (new)
- `packages/shared/src/services.ts`, OpenAPI and generated client
- `supabase/migrations/*` only if forward-only amendment is required
- `tests/services-reviews*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Review submission is rejected for any non-completed engagement and accepted only for a completed one. | Deny/allow tests |
| DoD-02 | Reviews are hidden from the counterparty until the recorded reveal rule is met. | Visibility tests |
| DoD-03 | Rating bounds, text validation and no-private-evidence rule are enforced. | Validation tests |
| DoD-04 | Edit/delete/response/moderation follow G0-04; silent edit/delete is impossible. | Tests and audit |
| DoD-05 | Aggregate rating is server-computed from revealed reviews only. | Unit/read-model tests |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note and threat analysis recorded (reputation, personal data). | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A non-completed engagement cannot be reviewed; a completed one can be reviewed by each party per the recorded rule.
- The counterparty cannot read a hidden review before reveal; after reveal the rule is observable.
- A rating outside the approved scale is rejected.
- No API path silently edits or deletes a review; aggregates match revealed reviews.

## 11. Testing and validation

- Domain/visibility tests for reveal timing and hiding; validation tests for rating and text.
- Immutability tests; aggregate computation tests; non-party not-found; RLS probes; audit coverage.
- OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- Review semantics are undecided; no scale, reveal timing or moderation default may be coded before G0-04.
- Aggregates must exclude hidden/unrevealed reviews to prevent leakage.
- Free-text reviews are personal data; retention remains retain-and-hold, moderation rules must be approved.
- Retaliation risk requires the reveal rule to be enforced server-side, not in UI.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-022.md` |
| **Blocked by** | — |
| **Notes** | G0-04 double-blind reviews (1–5 rating, one review per party per completed engagement, 14-day window, reveal when both submit or window closes, one immutable response, immutable content, audited moderation), server-computed aggregate rating read model, forward-only review workflow migration, schema baseline, PostgreSQL 17 probes and OpenAPI/client (129 paths); 1139 tests passed. |
