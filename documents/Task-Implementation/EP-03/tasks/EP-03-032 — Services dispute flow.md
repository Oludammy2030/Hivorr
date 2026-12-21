# EP-03-032 — Services dispute flow

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-032` |
| **Task title** | Services dispute flow |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | High |
| **GOV-09 class** | `[FOUNDER]` / `[REVIEW]` — dispute outcomes, refunds and dual control; outcome rules require founder decision |
| **Execution order** | 15 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage D |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Let a party open a services dispute on an engagement/milestone, link evidence, and route it through the admin case/approval spine with dual control where required — a structured, evidenced remedy without inventing refund outcomes or a second governance system.

## 3. Scope

### 3.1 Included

- A services dispute typed case on the existing admin spine (`DisputeService`, case/evidence/approval tables), linked to an engagement/milestone and escrow reservation where one exists; party-only open/read (client or professional); non-parties receive not-found semantics.
- Private evidence linkage using the existing private-documents storage, scanning and signed audited reads; no inline blobs or public URLs.
- Constrained procedural statuses and transitions (reuse EP-02 `DISPUTE_STATUSES`; no invented resolved/refunded/rejected/closed states until BD-D03 defines outcomes).
- Outcome actions only where BD-D03 defines them; refunds/releases require the approved rule and dual control on the approvals spine; no staff approval invented for the ordinary user withdrawal path.
- Audit for open, evidence access and every transition; notifications emitted through the outbox seam; RLS allow/deny; OpenAPI contract; tests for party-only access, evidence privacy, dual control and outcome limits.

### 3.2 Excluded

- A second admin/case/evidence/approval system (EP-02/CP spine consumed).
- Inventing dispute outcomes, refunds, partial release or cancellation rules while BD-D03 is open.
- Ordinary user withdrawal approval (founder decision 14: self-service).
- Buy/Sell/Errand/logistics disputes (EP-04).
- UI (EP-03-052).

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Only a party can open/read a services dispute; non-parties receive not-found semantics. | EP-03 plan §10 EP-03-032 |
| R-02 | Evidence is private, scanned where applicable, signed and audited; no public projection. | `ARCHITECTURE.md` §9.12; EP-03 plan §10 EP-03-032 |
| R-03 | Dispute status transitions are constrained; no outcome state is invented while BD-D03 is open. | EP-03 plan TG-10; entry record B-01 |
| R-04 | Refunds/outcomes require the approved BD-D03 rule and dual control where required; no self-approval. | EP-03 plan TG-10; matrix §14; `ARCHITECTURE.md` §10.5 |
| R-05 | Reuse the existing admin case/evidence/approval spine; no second governance model. | EP-03 plan §10 EP-03-032, §6.2; `AGENTS.md` §3 |
| R-06 | Every mutation/read of private evidence emits audit in-transaction; notifications are emitted through the outbox. | EP-03 plan TG-14; `ARCHITECTURE.md` §9.11 |
| R-07 | RLS and service checks both deny non-party access. | EP-03 plan TG-15 |

## 5. Dependencies

- **Task dependencies:** EP-03-030; EP-03-031; EP-02 dispute/admin spine; BD-D03.
- **Decisions:** entry record signed; B-01 BD-D03 dispute outcomes and refund rules; G0-08 retention.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-032, EP-02 closure §4–§5, `server/src/modules/admin/dispute.service.ts`, finance escrow state and the entry record.
2. Inspect the admin case/evidence/approval services, private storage/scanner controls, audit catalogue and outbox seam.
3. Define the services dispute adapter over the existing spine: link to engagement/milestone/escrow, party check, evidence linkage, procedural states.
4. Implement outcome actions only where BD-D03 defines them, gated by dual control and the admin permission; keep undecided outcomes disabled and denied.
5. Add endpoints, OpenAPI contract, audit events and outbox notification events.
6. Add tests: party open/read allow, non-party not-found, evidence private/signed/audited, illegal transitions, undecided outcome denied, dual control/no self-approval, audit coverage, RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/admin/dispute.service.ts`, `cases.service.ts`, `evidence.service.ts`, `approvals.service.ts` | Existing dispute/case/evidence/approval spine |
| `server/src/modules/finance/escrow.service.ts` | Escrow hold/dispute state and approved transitions |
| `server/src/integrations/storage/*`, `server/src/integrations/scanner/*` | Private evidence storage and scanning |
| `packages/shared/src/finance.ts` | `DISPUTE_STATUSES`, dispute schema |
| `server/src/modules/platform/audit.ts`, `server/src/worker/outbox.ts` | Audit and notifications |

Reuse check: EP-02 already provides a typed dispute, procedural statuses, case/evidence/approval spine and dual control; reuse them; do not create a second dispute model.

## 8. Files and systems affected

- `server/src/modules/services/*` (services dispute adapter)
- `server/src/modules/admin/*` only through public interface additions if needed
- `server/src/api/services-disputes.controller.ts` (new)
- `packages/shared/src/services.ts`, OpenAPI and generated client
- `tests/services-disputes*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Only a party can open/read a services dispute; non-parties get not-found. | Allow/deny tests and RLS probes |
| DoD-02 | Evidence is private, scanned, signed and audited; no public access path exists. | Tests and review |
| DoD-03 | Procedural transitions are constrained; undecided BD-D03 outcomes are denied. | Tests and decision reference |
| DoD-04 | Approved outcomes require dual control and cannot be self-approved. | Approval/dual-control tests |
| DoD-05 | Every mutation/private read emits audit; notifications use the outbox. | Audit/outbox tests |
| DoD-06 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-07 | Audit-readiness impact note and threat analysis recorded (disputes, personal data, financial outcomes). | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A party opens a dispute linked to an engagement/milestone and attaches private evidence; a non-party cannot see it.
- The dispute appears on the existing admin case/approval spine with audited access.
- An outcome not defined by BD-D03 cannot be executed; an approved outcome requires dual control.
- Notifications are emitted once per state change; audit records every action.

## 11. Testing and validation

- Service/API allow/deny tests for party and non-party; evidence access tests; transition constraint tests.
- Dual-control/no-self-approval tests; undecided outcome deny tests; audit coverage; outbox idempotency test.
- PostgreSQL 17 RLS/constraint probes; OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- Dispute outcomes and refunds are open under BD-D03; the default must be disabled, not "release/refund to client" or "release to provider".
- Evidence may contain sensitive personal/commercial data; minimise, sign short-lived reads and audit every read.
- Dual control must use the existing approval spine and must not introduce a second governance path.
- Retention remains retain-and-hold until G0-08.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-032.md` |
| **Blocked by** | — |
| **Notes** | Party-only services dispute on the admin case/dispute/evidence/approval spine with private scanned/signed/audited evidence; constrained procedural statuses (OPENED/UNDER_REVIEW/AWAITING_EVIDENCE) and BD-D03 outcomes (full release, full refund, partial split) via dual control (requester cannot decide; approver requires `admin.approval.decide` + `admin.case.approve`); atomic ledger/escrow/milestone/earnings execution; BD-D03 escrow transitions enabled in shared/DB; admin/services migrations, schema baseline, PostgreSQL 17 probes and OpenAPI/client (143 paths); 1218 tests + 12 real-PostgreSQL integration tests passed. Retention remains retain-and-hold (G0-08 open); funded pre-submission cancellation transition enabled but no dedicated cancellation endpoint added in this task. |
