# EP-04-011 — Store, seller-lane and product catalogue

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-011` |
| **Task title** | Store, seller-lane and product catalogue |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new endpoints, seller-lane authorisation and public projections |
| **Execution order** | 5 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Let a seller account manage a store, product drafts, taxonomy bindings, public media and inventory,
and let a seller-lane-approved account publish/unpublish products — exposing safe public store and
product projections and deterministic cursor discovery without granting publish authority before
approval.

## 3. Scope

### 3.1 Included

- Store profile management for the owning seller account (store name, description, category,
  optional verified business profile linkage and authorised representative via `profile.businesses`;
  G0-08). No second account, wallet or login; legal name never public.
- Product drafts (create/edit) allowed with active `market.sell` before seller-lane approval; drafts
  remain private.
- Publish/unpublish, inventory/stock management and product status management gated by
  `market.product.publish` / `market.inventory.manage` (active `market.sell` + seller lane
  `APPROVED`).
- Taxonomy binding validation through the platform taxonomy read interface (product vertical →
  category → subcategory → product type → attributes); no free-text substitute taxonomy.
- Product media upload signing limited to `public-media` (allowlisted image types/sizes, owned
  upload registry, no `private-documents` keys, no inline blobs); explicit public projection.
- Public store/product projections with an explicit allowlist (no owner identity beyond public store
  identity, no private contact, no internal IDs/keys); cursor-paginated deterministic discovery and
  search (server-side only, no AI, no paid placement, no client score).
- Ownership enforcement inside transactions (store owner only; non-owner gets not-found), ETag /
  `If-Match` for competing edits on store/product records, rate limits, in-transaction audit events
  and declarations.
- Controllers, OpenAPI paths, generated client, service/API tests, PostgreSQL integration and RLS
  probes.

### 3.2 Excluded

- Cart, checkout, orders and fulfilment (`EP-04-012`, `024`).
- Seller ratings/analytics (`EP-04-040`, `041`) and earnings (`EP-04-032`).
- Seller UI screens (`EP-04-051`).
- Seller-lane verification lane implementation (consumed from EP-02).
- Paid promotion/placement or AI search ranking.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Drafts may exist before approval but are readable only by the owner; publish/stock mutations require active `market.sell` + seller lane `APPROVED`. | EP-04 plan TG-02, §10 EP-04-011; matrix §9.3 |
| R-02 | Only the owning account manages its store/products; non-owner reads/mutations return not-found; explicit service filters plus RLS. | Matrix §9.4, §11.4; EP-04 plan §9.3 |
| R-03 | Taxonomy bindings are validated through the platform taxonomy read interface; invalid combinations rejected. | EP-04 plan §6.1; EP-02 taxonomy |
| R-04 | Product media uses `public-media` only with validated type/size ownership; no private bucket references or inline blobs. | `ARCHITECTURE.md` §9.12; EP-04 plan §9.3 |
| R-05 | Public projections expose only allowlisted fields; drafts/private data never public; discovery is cursor-paginated with deterministic ordering. | EP-04 plan TG-17, §10 EP-04-011; standards §4.5 |
| R-06 | Requests are strict; no client price/stock/eligibility/taxonomy authority beyond validated inputs; NGN only. | EP-04 plan R6; D-04-08 |
| R-07 | Every mutation emits in-transaction audit with actor, target, before/after summary and correlation ID; ETag/If-Match and rate limits applied. | EP-04 plan TG-16; standards §19.8 |
| R-08 | Business-backed stores use the verified business profile and authorised representative; no second account; legal name not public. | `ARCHITECTURE.md` §16.4 #5; G0-08 |
| R-09 | Deactivation does not cancel open obligations and history remains; new work is blocked when activity is inactive. | Matrix §12.5; G0-09 |
| R-10 | Audit-readiness impact note and threat analysis recorded (personal data, seller authorisation, public media). | Standards §19.3–§19.4 |

## 5. Dependencies

- **Task dependencies:** `EP-04-010` (market schema), `EP-04-002` (contracts), EP-02 taxonomy and
  profile business interface.
- **Decisions:** G0-08 confirmed reading; G0-09 confirmed reading; G0-01 does not block catalogue.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-011, matrix §9.3–§9.4, taxonomy and media rules.
2. Inspect `server/src/modules/services/listing.service.ts`, `portfolio.service.ts`,
   `server/src/modules/platform/taxonomy*`, `server/src/modules/profile/businesses.ts`,
   storage and audit helpers and the services listing/portfolio tests.
3. Implement market domain/repository/service for stores, products, taxonomy bindings, media,
   inventory and public catalogue discovery.
4. Enforce seller-lane capability inside the transaction; allow draft creation but keep drafts
   private; deny publish/inventory before approval with stable errors.
5. Add controllers and OpenAPI operations; wire ETag/If-Match, rate limits and audit declarations.
6. Add tests: draft/publish gate allow/deny, ownership/non-owner not-found, taxonomy validation,
   public projection allowlist, media privacy, pagination determinism, strict request rejection,
   audit and RLS probes.
7. Run typecheck, lint, tests, DB probes, OpenAPI checks; update docs/tracker/execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/market/index.ts` | Empty module boundary to implement |
| `server/src/modules/services/listing.service.ts`, `portfolio.service.ts`, `search-cursor.ts`, `etag.ts` | Publish gate, ownership, cursor, ETag and public-projection patterns |
| `server/src/modules/platform/taxonomy.ts`, `taxonomy.service.ts` | Taxonomy validation read interface |
| `server/src/modules/profile/businesses.ts` | Verified business profile interface (G0-08) |
| `server/src/integrations/storage/*` | `public-media` upload signing |
| `server/src/modules/platform/audit.ts` | In-transaction audit |
| `server/src/common/rate-limiter.ts`, `validation.ts` | Rate limit and strict validation |
| `packages/shared/src/taxonomy.ts`, `errors.ts` | Existing vocabulary |

Reuse check: EP-03 already solved publish-gate, ownership, ETag, cursor search, audit and
public-media signing for services/portfolio; reuse those patterns rather than inventing new ones.

## 8. Files and systems affected

- `server/src/modules/market/stores.service.ts`, `products.service.ts`, `catalogue.service.ts`,
  `media.service.ts`, `domain/*.ts`, `index.ts`.
- `server/src/api/market-stores.controller.ts`, `market-products.controller.ts`,
  `market-catalogue.controller.ts` (new).
- `supabase/migrations/<timestamp>_market_*.sql` only if additive indexes/columns are needed.
- `supabase/schema-baseline.txt` if a migration is added.
- `packages/shared/src/market.ts` (additive contract refinements).
- `openapi/openapi.json`, `packages/api-client/src/index.ts` (regenerated).
- `tests/market-catalogue-*.test.ts`, `scripts/test-db-migrations.mjs` probes.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Seller can create/edit drafts and store profile without approval; drafts remain private to owner. | Service/API allow/deny tests |
| DoD-02 | Publish/unpublish and inventory mutations require active `market.sell` + `APPROVED` seller lane and deny otherwise. | Deny tests and audit evidence |
| DoD-03 | Taxonomy bindings validated via platform interface; invalid bindings rejected. | Tests |
| DoD-04 | Media uses `public-media` only with validation/ownership; public projections expose only allowlisted fields. | Tests and review |
| DoD-05 | Non-owner access is not-found; ownership filters + RLS probes pass. | Tests and PostgreSQL probes |
| DoD-06 | Cursor discovery deterministic and paginated; ETag/If-Match, rate limits, audit applied. | Tests |
| DoD-07 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, DB and OpenAPI gates pass; impact note recorded. | Command output |
| DoD-08 | Task document, tracker and execution record current. | Links |

**DoD result: met (2026-12-21).** All eight conditions satisfied; store/product/media/catalogue services, controllers, upload registry migration, OpenAPI operations, PostgreSQL 17.12 integration/RLS probes and all gates passed; see `execution-records/EP-04-011.md` §6. Task is `COMPLETED`.

## 10. Acceptance criteria

- An unapproved seller can create drafts and see them, but cannot publish or change stock; a
  non-owner cannot read those drafts.
- An approved seller publishes a product with valid taxonomy and public media; it appears in public
  cursor discovery with allowlisted fields only.
- Invalid taxonomy, private media keys, unknown fields and client-supplied authority are rejected.
- Every mutation is audited in-transaction and ownership is enforced in service and RLS.

## 11. Testing and validation

- Unit/service/API tests for drafts, publish gate, ownership, taxonomy, media, projections,
  discovery, ETag, strict requests, audit, rate limits.
- PostgreSQL 17 integration/RLS probes and audit enforcement tests.
- OpenAPI route-coverage and client generation checks.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm docs:check`.

**Actual validation (2026-12-21):** PostgreSQL 17.12 (Docker `postgres:17`, local validation port
55432 via `DATABASE_URL`); `node scripts/test-db-migrations.mjs` applied all 103 migrations from an
empty database and passed all probes including the new `product_media_uploads` registry/guard and
RLS allow/deny checks; `scripts/apply-migrations.mjs` applied 103 migrations and regenerated
`supabase/schema-baseline.txt` (112 tables); `pnpm vitest run tests/market-catalogue-domain.test.ts
tests/market-catalogue-services.test.ts tests/market-catalogue-api.test.ts` passed 3 files / 35
tests; `IDENTITY_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm
vitest run tests/market-catalogue-integration.test.ts` passed 1 file / 3 PostgreSQL integration
tests; `pnpm lint:migrations` passed (103 checked: 92 strict, 11 legacy-applied); `pnpm typecheck`
pass; `pnpm lint` pass (20 known baseline, 0 new); `pnpm lint:boundaries` pass (271 workspace source
files, 10 modules); `pnpm openapi:generate` wrote 183 paths (165 + 18 new paths / 19 new
operations); `pnpm test` passed 162 files / 23 skipped (1469 tests passed / 168 skipped; integration
suite skipped without DB env and passed separately above); `pnpm format:check` passed (301 changed
files); `pnpm docs:check` passed (5 plans, 151 ids); `pnpm security:secrets` clean (1297 files).

## 12. Risks and considerations

- Seller-lane approval can be revoked after a product is published; published edits must re-check
  capability (EP-03 `L-05` pattern) or unpublish on loss.
- `hivorr_api` runtime role may bypass RLS in staging (C18); explicit owner filters are mandatory.
- Public media URLs are CDN-cached; unpublishing may not remove copies immediately (recorded
  public-media caveat).
- Do not expose legal business names or private contact data in public projections.
- No AI search ranking or paid placement.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-011.md` |
| **Blocked by** | — |
| **Notes** | Seller store/product drafts, taxonomy binding validation via platform read interface, owned `public-media/products` upload registry/guard and signing, publish/pause/unpublish/archive and inventory gates on active `market.sell` + APPROVED seller lane, public allowlisted store/product projections and deterministic cursor discovery, controllers/OpenAPI (183 paths), PostgreSQL 17.12 probes and integration tests; no UI or seller-lane implementation added |
