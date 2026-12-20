# EP-03-010 — Services schema, RLS and constraints

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-010` |
| **Task title** | Services schema, RLS and constraints |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new schema and migration; two-reviewer rule applies where available |
| **Execution order** | 4 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Create the `services` tables for service listings, portfolios, jobs, applications, engagements, milestones, deliverables, appointments, reviews and earnings read models, with constraints, indexes, RLS, grants and comments so ownership, two-party boundaries and legal transitions are structural.

## 3. Scope

### 3.1 Included

- Self-contained forward-only migration(s) under `supabase/migrations/` creating `services` tables: service listings, portfolio items, jobs, applications, engagements/contracts, contract terms/immutable references, milestones, deliverables, appointments/availability, reviews (and response/moderation records as required by G0-04), and services earnings read model/views derived from finance interfaces.
- Ownership/party columns (`owner_account_id`, `client_account_id`, `professional_account_id`) indexed as leading columns; `client_account_id <> professional_account_id` check; exactly one requester and one provider per engagement; one active application rule; one active engagement/milestone rule where the decision requires it.
- Explicit status enums with legal-transition check constraints/triggers matching the domain state machines; no release/refund outcome states until BD-D03 defines them.
- `FORCE ROW LEVEL SECURITY`, one policy per operation (select/insert/update/delete as applicable), deny-by-default, participant/owner/public-projection scoping, least-privilege grants, `search_path` safety and table/column comments.
- Indexes on all policy-filtered columns; no cross-schema feature joins; references to private storage are object references only.
- PostgreSQL 17 probes for constraints, RLS allow/deny, append-only/immutability rules and schema baseline update.

### 3.2 Excluded

- Service listing/job/application/engagement service logic (EP-03-011, 012, 020, 021, 022, 023, 024).
- `messaging` schema (EP-03-040).
- Ledger, escrow and wallet tables (EP-02; consumed through public interfaces).
- Escrow release/refund outcomes while BD-D03 is open.
- Any client calculation, balance column or mutable ledger mirror.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Every new table has forced RLS, one policy per operation, grants and comments in the same migration. | Database rules §6, §9.4; EP-03 plan TG-15; `AGENTS.md` §4A |
| R-02 | Two-party boundary is structural: exactly one requester and one provider; an account cannot be both parties to one engagement; no third-party payee column. | EP-03 plan TG-01, §3 objective 1; matrix §9.4 |
| R-03 | Ownership and party columns are indexed; non-party reads fail closed; no "view all" path outside scoped admin. | Database rules §12.7–§12.8 |
| R-04 | Status values and legal transitions are constrained in the database and mirror the domain; illegal transitions fail. | `ARCHITECTURE.md` §9.4; EP-03 plan TG-06 |
| R-05 | Money columns, where present, are `numeric(20,4)` plus currency; no balance column; no update/delete path for financial/audit records. | Database rules §12.9; `ARCHITECTURE.md` §9.10 |
| R-06 | Evidence/attachments are object references to private storage, never inline blobs or public URLs. | `ARCHITECTURE.md` §9.12; database rules §12.10 |
| R-07 | Migrations are self-contained, forward-only, lint-clean and update the schema baseline with `db:diff` showing no drift. | Database rules §9; EP-03 plan §9.3 |
| R-08 | Reviews are append-only/immutable where G0-04 requires; review semantics are not invented in schema defaults. | EP-03 plan TG-09; entry record G0-04 |

## 5. Dependencies

- **Task dependencies:** EP-03-002 (completed 2026-12-20).
- **Decisions:** entry record signed; G0-02 (contracts/milestones — one milestone minimum, simple engagement = one milestone for full amount), G0-04 (review semantics — 5-star double-blind, 14-day window, immutable reviews, one immutable response, audited moderation) and G0-11 (no self-dealing exceptions) were decided by the founder on 2026-12-20 and recorded in the entry record §4/§6.1; BD-D03 decided 2026-12-20. G0-08 retention remains `[OPEN]` (retain-and-hold; no purge).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, the entry record, plan §10 EP-03-010, database rules §6/§9/§12 and the existing finance/profile migrations for patterns.
2. Inspect `supabase/migrations/20261107000100_initial_schemas.sql`, finance escrow/ledger migrations, profile verification migrations and `scripts/test-db-migrations.mjs`.
3. Design the `services` tables, keys, constraints, indexes and RLS policies; confirm no cross-schema joins and no ledger duplication.
4. Write the migration(s) with comments, grants, forced RLS, policies and constraints; update the schema baseline/snapshot.
5. Add PostgreSQL 17 probes: allow/deny per operation, two-party and self-engagement rejection, illegal transition rejection, one active application/engagement/milestone rules, append-only where required.
6. Run `pnpm lint:migrations`, `pnpm test:db`, `pnpm db:snapshot`/`db:diff`; fix failures.
7. Update this document, tracker and execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `supabase/migrations/20261107000100_initial_schemas.sql` | `services` schema already exists; no new schema needed |
| `supabase/migrations/20261118000100_finance_create_ledger_tables.sql`, `20261118000400_finance_add_escrow_lifecycle.sql` | RLS, constraints, append-only and transition patterns |
| `supabase/migrations/20261127000100_profile_add_verification_lanes.sql` | Lane/party ownership and RLS patterns |
| `scripts/test-db-migrations.mjs` | PostgreSQL 17 probe harness |
| `supabase/schema-baseline.txt` | Schema baseline to update |
| `scripts/lint-migrations.mjs` | Migration lint gate |

Reuse check: the `services` schema is empty; no existing tables can be reused. The design reuses finance/profile RLS, grant and constraint conventions.

## 8. Files and systems affected

Actual files created or modified:

- `supabase/migrations/20261220000300_services_create_tables.sql` (new) — 14 services tables, `services.earnings_summary` view, constraints, indexes, validation/transition triggers, forced RLS, policies, grants and comments
- `supabase/schema-baseline.txt` — regenerated from a freshly migrated PostgreSQL 17 database
- `scripts/test-db-migrations.mjs` — PostgreSQL 17 services metadata, constraint, trigger, transition, review and RLS allow/deny probes
- `packages/shared/src/services.ts` — `PARTIALLY_RELEASED` milestone state for the approved BD-D03 partial outcome; OpenAPI/client regenerated
- `tests/module-boundaries.test.ts` — services removed from the dormant-schema check now that its owning phase has started
- `documents/Task-Implementation/EP-03/tasks/EP-03-010 — Services schema, RLS and constraints.md` and `execution-records/EP-03-010.md`

No service module code, endpoint, worker or UI was added; `services` remains a server module boundary until EP-03-011.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | All `services` tables for listings, portfolio, jobs, applications, engagements, milestones, deliverables, appointments, reviews and earnings read models exist with comments, constraints, indexes, grants and forced RLS. | Migration and schema diff |
| DoD-02 | Two-party invariant, no self-engagement and one-active-application/engagement/milestone rules are enforced by constraints/triggers. | PostgreSQL 17 probes |
| DoD-03 | Every table has allow and deny RLS probes; a non-party/other account cannot read or mutate rows. | Probe output |
| DoD-04 | Illegal state transitions fail in the database; release/refund outcomes remain disabled until BD-D03. | Probes |
| DoD-05 | `pnpm lint:migrations`, `pnpm test:db`, schema snapshot and `db:diff` pass. | Command output |
| DoD-06 | No cross-schema feature join, balance column or ledger duplication. | Review and boundary lint |
| DoD-07 | Audit-readiness impact note and threat analysis recorded (personal data, parties, financial references). | Impact note |
| DoD-08 | Task document, tracker and execution record are current. | Links |

**DoD result: met.** All eight conditions are satisfied and validated; see `execution-records/EP-03-010.md`.

## 10. Acceptance criteria

- The migration creates the complete `services` structure in one self-contained change and applies cleanly on PostgreSQL 17.
- Every new table fails closed for a non-participant and allows the participant/owner path.
- A database probe proves a self-engagement and third party are rejected.
- Schema baseline matches with no drift.
- No out-of-scope activity schema is touched.

## 11. Testing and validation

Actual validation (2026-12-20, local PostgreSQL 17.12 container `hivorr-pg17`):

- `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres node scripts/test-db-migrations.mjs` — **Pass** — all 86 migrations applied; services metadata, forced RLS, one-policy-per-operation, grants, comments, indexes, constraints, triggers, transitions, review rules, append-only and RLS allow/deny probes passed.
- `node scripts/lint-migrations.mjs` — **Pass** — 86 migrations checked (75 strict, 11 legacy-applied).
- `supabase/schema-baseline.txt` — regenerated from a freshly migrated database.
- `pnpm test` — **Pass** — 117 files passed / 17 skipped; 973 tests passed / 136 skipped.
- `tsc --noEmit`, `lint`, `lint:boundaries`, `format:check`, `docs:check` — **Pass**.
- `pnpm openapi:generate` — **Pass** — 95 paths; milestone status enum includes `PARTIALLY_RELEASED`.

## 12. Risks and considerations

- Schema decisions encode contract/milestone and review models that are not yet decided; keep undecided policy out of schema defaults and wait for G0-02/G0-04 where required.
- RLS policy recursion and policy-column indexes are common defects; follow database rules §6.3–§6.7.
- Do not create a balance column or duplicate ledger data in `services`; earnings read models must derive from finance public interfaces.
- Migration must remain forward-only; no edits to applied migrations.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-010.md` |
| **Blocked by** | — |
| **Notes** | 14 services tables and `earnings_summary` view created with forced RLS, constraints/triggers, grants and PostgreSQL 17 probes; G0-02/G0-04/G0-11 recorded; baseline regenerated. Service module code and endpoints remain with later tasks. |
