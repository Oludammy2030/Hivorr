# EP-03-021 — Milestone and deliverable workflow

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-021` |
| **Task title** | Milestone and deliverable workflow |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — state machine, party-restricted actions and evidence references |
| **Execution order** | 9 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Add milestones, deliverables, proof-of-work submission, client review and approval/rejection/revision states within an engagement — connecting real service delivery to escrow release without letting either party self-authorise an outcome.

## 3. Scope

### 3.1 Included

- Milestones within an engagement (amount, currency, sequence, description, acceptance criteria, state), with the representation of a simple engagement confirmed at G0-02.
- Deliverables/proof-of-work submission: only the provider submits (`services.engagement.deliver`, provider party check); deliverables reference private storage objects (evidence references, scanned/signed) and approved metadata.
- Client review decisions: only the Client approves, rejects or requests revision; decisions and reasons recorded; transitions constrained in domain and database.
- Release eligibility derived from milestone/deliverable state and BD-D03 (the decision defines which state permits release); release execution itself is EP-03-030 and remains disabled until BD-D03.
- Audit for every transition; outbox events for notifications (EP-03-041 consumes); OpenAPI contract; RLS participant allow/deny; tests for provider-only submit, client-only decision, revision loops and illegal transitions.

### 3.2 Excluded

- Engagement creation (EP-03-020); escrow funding/release postings (EP-03-030); fees/earnings (EP-03-031); reviews (EP-03-022); disputes (EP-03-032).
- Inventing release/refund/cancellation policy while BD-D03 is open.
- Messaging and notification delivery (EP-03-040/041); UI (EP-03-052).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only the provider submits deliverables; only the Client approves, rejects or requests revision; checks run inside the transaction. | EP-03 plan §10 EP-03-021; matrix §9.3 |
| R-02 | Milestone and deliverable transitions are constrained in domain and database; illegal transitions fail. | EP-03 plan TG-06 |
| R-03 | Release eligibility follows BD-D03 only; no release/refund outcome is invented or enabled while open. | EP-03 plan §3 objective 6, TG-07; entry record B-01 |
| R-04 | Deliverables reference private storage and never expose private evidence publicly; access is signed and audited. | `ARCHITECTURE.md` §9.12; EP-03 plan §9.3 |
| R-05 | Every transition writes in-transaction audit and emits the transactional outbox event for notification. | EP-03 plan TG-14, TG-12 |
| R-06 | Participants only; non-participants receive not-found semantics; RLS allow/deny probes exist. | EP-03 plan TG-15 |
| R-07 | Endpoints are documented in OpenAPI; unknown fields and client-supplied release authority are rejected. | `ARCHITECTURE.md` §9.9; EP-03 plan R4 |

## 5. Dependencies

- **Task dependencies:** EP-03-020.
- **Decisions:** entry record signed; G0-02 contract/milestone requirement; BD-D03 release triggers and holding/inspection window.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-021, the entry record (G0-02, BD-D03) and matrix §9.3.
2. Inspect the engagement schema/service from EP-03-020, storage/evidence controls, audit and outbox seams.
3. Define the milestone/deliverable state machine from the approved decisions only; leave release/refund outcomes disabled until BD-D03.
4. Implement domain, repository and service with provider-only submission, client-only decision and evidence reference handling.
5. Add controller endpoints, OpenAPI contract, audit events and outbox events.
6. Add tests: provider-only submit, client-only approve/reject/revision, revision loop, illegal transitions, non-party not-found, release eligibility disabled, audit and outbox coverage, RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/services/*` (EP-03-020) | Engagement schema and service |
| `server/src/integrations/storage/*`, `server/src/modules/profile/verification-evidence.service.ts` | Private evidence upload/scan/signed-read pattern |
| `server/src/modules/platform/audit.ts` | In-transaction audit |
| `server/src/worker/outbox.ts` | Transactional outbox events |
| `server/src/modules/finance/index.ts` | Escrow eligibility boundary (no direct table access) |

Reuse check: no milestone/deliverable code exists; reuse engagement, evidence, audit and outbox foundations.

## 8. Files and systems affected

- `server/src/modules/services/*` (milestone/deliverable domain, service, repository)
- `server/src/api/services-milestones.controller.ts` (new)
- `packages/shared/src/services.ts`, OpenAPI and generated client
- `supabase/migrations/*` only if forward-only amendment is required
- `tests/services-milestones*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Only the provider can submit a deliverable; only the Client can approve, reject or request revision. | Deny tests |
| DoD-02 | Milestone/deliverable transitions are constrained in domain and database; illegal transitions fail. | Tests and probes |
| DoD-03 | Release eligibility follows BD-D03; no undecided transition executes; release remains disabled if BD-D03 is incomplete. | Tests and decision reference |
| DoD-04 | Evidence is referenced privately and accessed through signed, audited reads; no private data is projected. | Tests and review |
| DoD-05 | Every transition emits in-transaction audit and outbox event; outbox replay is safe. | Audit/outbox tests |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note and threat analysis recorded. | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- The provider submits proof-of-work; the Client approves, rejects or requests revision; neither party can perform the other's action.
- A revision loop works and leaves an auditable history.
- A non-party cannot read or mutate milestones or deliverables.
- Release eligibility cannot be triggered by a client-supplied flag; undecided transitions fail closed.
- Every transition emits audit and outbox events.

## 11. Testing and validation

- Domain/state-machine tests; service/API deny tests for wrong-party actions.
- PostgreSQL 17 constraint and RLS probes; audit coverage and outbox event tests.
- Evidence access test (private reference, signed read, audit); OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- The biggest risk is inventing release policy; only implement transitions BD-D03 defines.
- Physical-work evidence (before/after) and client approval must not bypass the evidence scanning/private access controls.
- Milestone amounts and currency must follow the single launch currency decision and ledger conventions.
- Revision loops must not allow duplicate approval or double release.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-021.md` |
| **Blocked by** | — |
| **Notes** | Provider-only deliverable submission, client-only approve/reject/request-revision, revision loop, pure BD-D03 release eligibility (no execution), private signed/audited delivery evidence with clean-scan gate, transactional audit/outbox, worker scan queue extension, forward-only evidence workflow migration, schema baseline, PostgreSQL 17 probes and OpenAPI/client (125 paths); 1109 tests passed. |
