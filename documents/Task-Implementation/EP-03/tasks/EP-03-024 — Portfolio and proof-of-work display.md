# EP-03-024 — Portfolio and proof-of-work display

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-03-024` |
| **Task title** | Portfolio and proof-of-work display |
| **Parent phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Priority** | Medium |
| **GOV-09 class** | `[REVIEW]` — public projection, media storage and privacy controls |
| **Execution order** | 12 of 26 |
| **Governing plan** | EP-03 phase plan §10, Stage C |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-03/EP-03-ENTRY-RECORD.md` |

## 2. Objective

Let a professional maintain portfolio items and display approved proof-of-work/project outcomes with privacy controls — credible evidence of capability without leaking private engagement or identity evidence.

## 3. Scope

### 3.1 Included

- Portfolio item CRUD for an active Offer account (draft/edit/publish/unpublish/archive), permission-gated for publication (active Offer + identity approved + trade approved, or the recorded publication gate).
- Portfolio media uses only the `public-media` bucket with pre-signed upload validation (type, size, ownership), approved metadata (title, description, profession/category link, skills, outcomes) and CDN-served public URL; private evidence and non-public contract data are never projected.
- Proof-of-work/project outcomes may reference approved, sanitised engagement metadata only where the recorded privacy rule permits; never expose client identity, contract terms, private messages or evidence.
- Audit for every mutation; public projection read model; OpenAPI contract; RLS owner/public allow and deny; tests.

### 3.2 Excluded

- Service listing CRUD (EP-03-011) — portfolio projection on listings is consumed there.
- Private evidence upload/scanning (EP-02 storage/evidence controls consumed).
- UI presentation (EP-03-051) — this task owns the service/projection; the Professional Profile surface renders it.
- Any use of the `private-documents` bucket for public portfolio items.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Portfolio media uses only public storage (`public-media`) and approved metadata; no private evidence or contract data is projected. | EP-03 plan §10 EP-03-024, TG-10; `ARCHITECTURE.md` §9.12 |
| R-02 | Publication is permission-gated and audited; only the owning professional can mutate a portfolio item. | EP-03 plan §10 EP-03-024; matrix §9.3 |
| R-03 | Upload validation enforces content type, size and ownership before issuing a pre-signed URL. | `ARCHITECTURE.md` §9.12; standards §4.7 |
| R-04 | Non-owner reads of private portfolio data return not-found; public projection exposes only approved fields. | Matrix §11.4; database rules §12.14 |
| R-05 | Every mutation writes audit in-transaction; RLS allow/deny probes exist. | EP-03 plan TG-14, TG-15 |
| R-06 | Presentation follows the prototype language in EP-03-051; no new visual tokens are introduced here. | EP-03 plan §10 EP-03-024; `AGENTS.md` §2 |

## 5. Dependencies

- **Task dependencies:** EP-03-011; EP-03-020.
- **Decisions:** entry record signed; publication gate and privacy rule recorded at G0 (plan §5.3 #10); retention G0-08.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, plan §10 EP-03-024, `ARCHITECTURE.md` §9.12 and the entry record.
2. Inspect services schema/listing service, R2 storage adapter (`public-media`), scanner and audit helpers.
3. Define portfolio item states, public projection allowlist and media reference rules.
4. Implement domain, repository and service with owner checks, publication gate, media upload validation and public projection.
5. Add controller endpoints, OpenAPI contract, audit events.
6. Add tests: owner allow/other deny, publication gate, public projection field allowlist, upload type/size/ownership rejection, no private bucket reference, audit coverage, RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs, tracker, execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/integrations/storage/*` | R2 public/private bucket seams and pre-signed upload |
| `server/src/modules/profile/verification-evidence.service.ts` | Upload validation pattern |
| `server/src/modules/services/*` (EP-03-011/020) | Listing and engagement references |
| `server/src/modules/platform/audit.ts` | Audit |
| `packages/shared/src/services.ts` | Portfolio contract |

Reuse check: portfolio storage seams and upload patterns exist from EP-01/EP-02; reuse them; do not create a second storage adapter or public media path.

## 8. Files and systems affected

- `server/src/modules/services/*` (portfolio domain, service, repository)
- `server/src/api/services-portfolio.controller.ts` (new)
- `packages/shared/src/services.ts`, OpenAPI and generated client
- `supabase/migrations/*` only if forward-only amendment is required
- `tests/services-portfolio*.test.ts`, DB probes

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Portfolio items are owner-managed and publication is permission-gated; outsiders get not-found. | Service/API tests |
| DoD-02 | Media uses only `public-media` with type/size/ownership validation; no private evidence or contract data is projected. | Tests and code review |
| DoD-03 | Public projection is an explicit allowlist and contains no private fields. | Projection test |
| DoD-04 | Every mutation emits in-transaction audit; RLS allow/deny probes pass. | Tests and probes |
| DoD-05 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass. | Command output |
| DoD-06 | Audit-readiness impact note and threat analysis recorded (public media, privacy). | Impact note |
| DoD-07 | Task document, tracker and execution record are current. | Links |

## 10. Acceptance criteria

- A trade-approved professional creates, publishes and unpublishes a portfolio item with public media.
- An unverified professional cannot publish; another account cannot modify the item.
- A public portfolio response contains no private account, evidence, contract or message data.
- An upload of a disallowed type or oversized file is refused before signing.

## 11. Testing and validation

- Domain/service tests for owner/publication gates and projection allowlist.
- Upload validation tests (type, size, ownership, bucket); non-party not-found; RLS probes; audit coverage.
- OpenAPI route coverage; `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## 12. Risks and considerations

- Public media must never be written to the private bucket and private evidence must never be projected as portfolio proof.
- Client identity and contract terms in proof-of-work are personal/commercial data; require explicit privacy rule.
- R2 public media caching means unpublishing may not immediately remove CDN copies; record the operational caveat.
- Portfolio display UI is EP-03-051; do not add visual tokens or edit the prototype.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-20 |
| **Execution record** | `execution-records/EP-03-024.md` |
| **Blocked by** | — |
| **Notes** | Portfolio publication/privacy rule recorded 2026-12-20. Owner-only portfolio CRUD (DRAFT/PUBLISHED/ARCHIVED; publish/unpublish/archive), `services.service.publish` publication gate (active Offer + approved identity/trade), public-media-only upload signing (JPEG/PNG/WebP up to 10 MiB) with a server-owned upload registry, explicit public projection allowlist, private-reference text guards, audit declarations, forward-only migration `20261220001600_services_add_portfolio_workflow.sql` with owned media checks/RLS, OpenAPI/client (157 paths), schema baseline and PostgreSQL 17 probes; 1259 tests + 3 new real-PostgreSQL integration tests passed. No private-documents keys, client identity, contract terms or evidence are projected; retain-and-hold under G0-08 interim. |
