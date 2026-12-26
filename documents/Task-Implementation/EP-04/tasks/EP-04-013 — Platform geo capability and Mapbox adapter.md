# EP-04-013 — Platform geo capability and Mapbox adapter

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-013` |
| **Task title** | Platform geo capability and Mapbox adapter |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — new platform port, external data-receiving integration selected by founder D-04-03 and secret configuration contract |
| **Execution order** | 7 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage B |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Add the platform `GeoProvider` port for geocoding, distance/radius queries and static map,
implement the Mapbox adapter and a deterministic test fake behind it, and expose geo helpers to
errands/logistics through the platform public interface — with no feature-module direct provider
access, no client authority and fail-closed behaviour.

## 3. Scope

### 3.1 Included

- `GeoProvider` port/contract in `platform` with typed inputs/results for geocoding, distance,
  radius query and static map; stable fail-closed errors (`GEO_PROVIDER_UNAVAILABLE` family).
- Mapbox adapter in `server/src/integrations/mapbox/*` implementing the port; bounded timeouts and
  retries; no unbounded retries; provider outage fails closed.
- Deterministic fake adapter for CI and unit/integration tests; no live provider calls in CI.
- Configuration contract exactly as recorded in the entry record §4A: `MAPBOX_ACCESS_TOKEN`
  (secret, optional at boot, never in client bundle/logs/repo), `MAPBOX_BASE_URL` (public,
  `https://` default), `MAPBOX_REQUEST_TIMEOUT_MS`, `MAPBOX_MAX_RETRIES`; added to
  `server/src/config.ts` and `config/configuration-contract.json`; secret inventory updated.
- Public platform interface exports consumed by `errands` and `logistics` only; boundary lint
  prevents feature modules importing the adapter or SDK directly.
- Redacted logging: addresses/coordinates/tokens never logged or returned in error payloads;
  distance/radius results returned deterministically.
- Geo query helpers (distance calculation, radius filtering/ordering input, static map URL/data)
  used by `EP-04-020` dispatch and UI placeholders; no routing optimisation, ETA optimisation,
  fleet capacity or provider incentives (EP-05); no AI.
- Processor/data-inventory note for Mapbox (data sent, direction, retention/failure) with legal
  cross-border/lawful-basis questions kept `[OPEN]` with founder/counsel.
- Tests and configuration-contract checks.

### 3.2 Excluded

- Dispatch eligibility/assignment logic (`EP-04-020`).
- Routing optimisation, multi-stop routing, fleet planning, demand forecasting or external API
  (EP-05).
- A map UI or tracking stream (`EP-04-022`, `050`–`054`).
- Storing provider credentials in the database, control portal or client bundle.
- Using Mapbox from feature modules or UI.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | `platform` exposes geocoding, distance/radius queries and static map through a `GeoProvider` port; feature modules consume only the public platform interface. | EP-04 plan TG-05, §10 EP-04-013; D-04-03 |
| R-02 | Mapbox is the adapter behind the port; CI uses a deterministic fake with no live calls. | D-04-03; entry record §4A |
| R-03 | `MAPBOX_ACCESS_TOKEN` is classified `secret`, server-only, optional at boot, never in client bundles/logs/errors/source/evidence; other keys match entry record §4A. | Entry record §4A; `AGENTS.md` §4A; standards §16 |
| R-04 | Provider timeouts/errors/rate limits fail closed with a stable error; dispatch radius calls never silently fall back or return stale/guessed data. | EP-04 plan R5, §9.3; entry record §4A |
| R-05 | No feature module imports Mapbox/SDK or calls the provider directly; boundary lint proves it. | EP-04 plan TG-05; `ARCHITECTURE.md` §9.1, §9.14 |
| R-06 | Logs/errors redact tokens, addresses and coordinates; only minimum data is sent to the provider. | EP-04 plan R5; standards §19.6 |
| R-07 | Timeouts and bounded retries apply; no routing optimisation, ETA optimisation or AI. | D-04-03; EP-04 plan §5.2 |
| R-08 | Mapbox processor/data-inventory record updated where required; cross-border/lawful-basis questions remain `[OPEN]`, not assumed. | Standards §19.6 (`AUD-32`–`AUD-38`); `AGENTS.md` §4A |
| R-09 | Config contract and secret management docs updated; `config:check` and secret scan pass. | Standards §4A, §16; `SECRET_MANAGEMENT.md` |
| R-10 | Audit-readiness impact note prepared before implementation; R3/R4 controls classified, R1/R2 left `[OPEN]`. | Standards §19.3–§19.4 |

## 5. Dependencies

- **Task dependencies:** `EP-04-002` (shared geo contracts); EP-01 platform module, config and
  secret management; D-04-03.
- **Decisions:** G0-07 recorded (entry record §4A); G0-05 tracking precision is separate (affects
  consumer payload, not the port).
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §9.14/D-04-03, entry record §4A, `ARCHITECTURE.md` §9.1/§9.14
   and standards §16/§19.
2. Inspect `server/src/modules/platform/`, `server/src/integrations/*`, `server/src/config.ts`,
   `config/configuration-contract.json`, `scripts/check-configuration-contract.mjs` and
   `scripts/lint-boundaries.mjs`.
3. Define `GeoProvider` contract and pure geo helpers (distance/radius ordering input) in
   `platform` public interface.
4. Implement Mapbox adapter under `server/src/integrations/mapbox/*` with timeout, bounded retries,
   fail-closed error mapping, redacted logs and static map request; implement deterministic fake.
5. Add config keys and contract classifications; update secret management documentation; ensure no
   client import path exists.
6. Add controllers/endpoints only if geo queries are exposed to clients (server-computed, strict
   inputs, no client authority); otherwise keep platform service interface for feature modules.
7. Add unit/integration tests: fake determinism, distance/radius boundaries, timeout/failure fail
   closed, redaction, config contract, boundary import ban, no live calls.
8. Run typecheck, lint, boundaries, config check, secret scan, tests and docs check; update docs,
   tracker and execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `server/src/modules/platform/index.ts` | Public module interface to extend |
| `server/src/integrations/paystack/*`, `storage/*`, `scanner/*` | Adapter/port boundary and error mapping patterns |
| `server/src/config.ts`, `config/configuration-contract.json` | Configuration schema/classification contract |
| `server/src/common/logger.ts` | Redacted structured logging |
| `scripts/lint-boundaries.mjs` | Enforce no feature-module adapter imports |
| `server/src/modules/finance/limits.ts`, `profile/eligibility.ts` | Pure helper/deterministic denial patterns |
| `tests/paystack-*.test.ts`, `configuration-contract.test.ts`, `module-boundaries.test.ts` | Test patterns |

Reuse check: no geo capability exists. Reuse the existing adapter/port, config contract, logging
and boundary-lint patterns; do not create a second HTTP client or a feature-local geo helper.

## 8. Files and systems affected

- `server/src/modules/platform/geo.ts`, `geo.service.ts` (new), `index.ts` (exports).
- `server/src/integrations/mapbox/index.ts`, `client.ts`, `adapter.ts` (new).
- `server/src/config.ts`; `config/configuration-contract.json`.
- `documents/Engineering-Execution/SECRET_MANAGEMENT.md` (if key inventory is maintained there).
- `packages/shared/src/geo.ts` (additive refinements if required by `EP-04-002`).
- `server/src/api/geo.controller.ts` only if client-facing geo endpoints are exposed.
- `openapi/openapi.json`, `packages/api-client/src/index.ts` if endpoints are added.
- `tests/geo-*.test.ts`, `tests/configuration-contract.test.ts`, `tests/module-boundaries.test.ts`.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | `GeoProvider` port defined in `platform` and exported through its public interface; consumers use it only. | Code review and boundary test |
| DoD-02 | Mapbox adapter implements geocoding/distance/radius/static map with timeout, bounded retry and fail-closed error mapping; deterministic fake exists. | Tests |
| DoD-03 | Config keys match entry record §4A; secret classified, never in client/log/repo; `config:check` passes. | Config diff and check output |
| DoD-04 | Provider outage fails closed; no stale/guessed result; redacted logs verified. | Failure/redaction tests |
| DoD-05 | No feature module imports Mapbox or calls the provider directly; boundary lint passes. | Test output |
| DoD-06 | No routing optimisation, ETA optimisation, fleet planning or AI added. | Diff review |
| DoD-07 | Processor/data-inventory note recorded; R1/R2 legal questions remain `[OPEN]`. | Impact note |
| DoD-08 | `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm config:check`, `pnpm security:secrets`, `pnpm test`, OpenAPI gate pass. | Command output |
| DoD-09 | Task document, tracker and execution record current. | Links |

**DoD result: met (2026-12-21).** All nine conditions satisfied; platform `GeoProvider`/`GeoService`, pure geo helpers, Mapbox adapter with bounded timeout/retries and redacted logs, deterministic fake, config/secret contract, boundary lint and processor/data-inventory record were implemented and validated; see `execution-records/EP-04-013.md` §6. Task is `COMPLETED`.

## 10. Acceptance criteria

- A feature module resolves a geo query through the platform public interface and receives a
  deterministic result from the fake in tests or Mapbox adapter at runtime.
- With no token/provider available the geo call returns a stable fail-closed error; dispatch cannot
  silently use cached or default coordinates.
- No token, address or coordinate appears in logs, errors, client bundles or evidence.
- `grep`/boundary import tests prove no feature module imports the Mapbox adapter.
- Config contract classifies the token as secret and documents all geo keys.

## 11. Testing and validation

- Unit tests for `GeoProvider` contract, fake determinism, distance/radius boundaries, ordering
  input, timeout/error mapping and redaction.
- Boundary/import tests; config contract test; secret scan.
- Stubbed HTTP tests for adapter request construction without live network calls.
- `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm config:check`, `pnpm test`,
  `pnpm openapi:check`, `pnpm docs:check`.

**Actual validation (2026-12-21):** `pnpm vitest run tests/geo-platform.test.ts
tests/geo-mapbox-adapter.test.ts tests/geo-boundaries.test.ts` passed 3 files / 27 tests (pure
distance/radius/order helpers, deterministic fake, GeoService validation/fail-closed mapping, Mapbox
stubbed HTTP requests, timeout/retry/429/5xx/auth/network/malformed response, redaction, static map,
unconfigured fail-closed, boundary import fixture); targeted config/contract/logger/module-boundary
tests passed 7 files / 85 tests; full `pnpm test` passed 168 files / 24 skipped (1526 tests passed /
171 skipped); `pnpm typecheck` pass; `pnpm lint` pass (20 baseline, 0 new); `pnpm lint:boundaries`
pass (284 workspace source files, 107 frontend source files, 10 server modules; seeded fixture
proves direct module Mapbox import is rejected); `pnpm config:check` pass (78 keys, 18 secrets,
startup-required unchanged); `pnpm security:secrets` clean (1297 tracked files; 11 new files —
9 source/test + 2 docs — also scanned directly clean); `pnpm openapi:generate` wrote 191 paths and left `openapi/openapi.json`
and `packages/api-client/src/index.ts` byte-identical (no endpoint added); `pnpm docs:check` pass
(5 plans, 151 allocated identifiers); `pnpm lint:migrations` pass (104 checked, 93 strict / 11
legacy); `pnpm format:check` pass (327 changed files); no database migration or schema baseline change.

## 12. Risks and considerations

- Mapbox key exposure would create cost and privacy harm; keep it server-only, secret-classified
  and out of all evidence/logs.
- Mapbox availability/cost is not proven by staging tests; provider outage must degrade safely
  (dispatch fail-closed, existing orders readable).
- Mapbox is a third-party processor; cross-border/lawful-basis/retention questions are `[OPEN]`
  with founder/counsel and are not answered by implementation.
- No production token or production address data may be used in EP-04; staging uses limited/test
  configuration and synthetic addresses.
- Routing optimisation is EP-05; do not expand the adapter or add a routing engine.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` |
| **Execution date** | 2026-12-21 |
| **Execution record** | `execution-records/EP-04-013.md` |
| **Blocked by** | — |
| **Notes** | Platform `GeoProvider` port, pure geodesic/radius helpers, `GeoService` consumer facade, Mapbox adapter (geocoding/static map; bounded timeout/retries; fail-closed fixed errors; redacted logs) and deterministic fake; exact §4A config contract and secret-management update; boundary lint rejects direct module Mapbox imports; processor/data-inventory record created with legal/cross-border items `[OPEN]`; 27 new geo tests + config/logger/boundary updates; no API endpoint, migration, routing/ETA/AI or UI added |
