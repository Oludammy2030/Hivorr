# EP-04 — Mapbox Processor and Data-Inventory Record

| Field | Value |
|---|---|
| **Record** | `documents/Engineering-Execution/Phase-Specifications/EP-04-MAPBOX-PROCESSOR-DATA-INVENTORY.md` |
| **Phase / task** | `EP-04` — `EP-04-013` Platform geo capability and Mapbox adapter |
| **Status** | **RECORDED for review — not an approval or legal determination** (2026-12-21) |
| **Authority** | `EP-04-ENTRY-RECORD.md` §4A and D-04-03; standards §19.6 (`AUD-32`–`AUD-38`); `ARCHITECTURE.md` §9.14 |
| **Relationship to TEC-12** | Supplements the staging vendor record without editing its approved scope. Mapbox was not part of the TEC-12 §2 vendor list and is **not** approved for production or real personal data by this record. |

> **Legal status.** This is an engineering processor/data-inventory note only. Lawful basis
> (`AUD-33`), cross-border transfer mechanism (`AUD-37`), retention periods, DPA terms and any
> privacy impact assessment (`AUD-38`) remain **`[OPEN]`** with founder and counsel. Nothing in this
> record asserts a legal basis, transfer mechanism, adequacy finding, DPA acceptance or compliance.

## 1. Processor and service scope

| Field | Recorded state |
|---|---|
| **Processor** | Mapbox (the specific contracting Mapbox entity, sub-processors and processing locations are `[OPEN]` for founder/counsel to confirm against current Mapbox terms) |
| **Service used** | Forward Geocoding API v5 (`/geocoding/v5/mapbox.places/{query}.json`) and Static Images API v1 URL construction (`/styles/v1/mapbox/streets-v12/static/...`) through `server/src/integrations/mapbox`. |
| **Not used** | Matrix/Directions routing, routing optimisation, multi-stop routing, ETA optimisation, fleet planning, demand forecasting, provider incentive optimisation, external logistics API or AI. Distance/radius queries are local deterministic geodesic helpers and do not send data to Mapbox. |
| **Direction** | Outbound only: Hivorr API/worker → `MAPBOX_BASE_URL` (default `https://api.mapbox.com`) over HTTPS. No Mapbox webhook or inbound call path exists. |
| **Selected by** | Founder decision D-04-03 behind the platform `GeoProvider` port; configuration/key contract recorded in `EP-04-ENTRY-RECORD.md` §4A. |

## 2. Data inventory and minimal flow

| Data element | Source | Purpose | Sent to Mapbox when | Minimisation / controls |
|---|---|---|---|---|
| Forward-geocoding query text (address string, optional limit 1–5) | Server caller through platform `GeoService` (feature modules must pass only the minimum address text) | Convert a server-supplied address query to coordinates/formatted address | Only on `geocode` calls | Strict `GeocodingQuery` schema; caller cannot add account, email, phone, token, score or provider fields; no account identifier or contact field is read by the adapter; request URL/token/query are never logged or returned in errors. |
| Static-map parameters: center coordinate and/or up to 25 marker coordinates, zoom, width, height | Server caller through platform `GeoService` | Build a Mapbox Static Images URL for server-side map rendering/proxy preparation | Only when a server-side caller obtains a static-map URL; no call is made by this task's adapter itself | Strict `StaticMapRequest` schema; only coordinates and display dimensions are included; exact addresses, contact details and account IDs are not sent. The resulting URL carries the server-only token and must never be logged, placed in evidence or exposed to a client bundle; UI use requires a server-side proxy in a later surface task. |
| Provider access credential (`MAPBOX_ACCESS_TOKEN`) | Deployment secret store (GitHub environment secret → Fly secret) | Authenticate Mapbox requests | Every Mapbox HTTP request/URL construction | Classified **secret**, `requiredIn: []`; server-only; never committed, logged, echoed in an error, placed in a client bundle or copied into evidence. Provider sees the token as an authenticator only. |
| Mapbox response fields: formatted address/place name, longitude/latitude center, place id | Mapbox response | Return strict `GeocodingResult` values through the platform port | Returned from Mapbox to Hivorr API | Strict response validation; malformed payloads fail closed; results are not logged and no caching/storage is added by this task. |
| Request/error telemetry: provider, operation, attempt count, HTTP status (where present), fixed failure reason/code | Adapter | Redacted operational diagnosis and retry justification | Not sent to Mapbox (local structured logs only) | Logs contain no address, coordinate, token, URL, response body, account or contact value. |

**Not sent to Mapbox by this implementation:** buyer/seller/rider identity, account IDs, email
addresses, phone numbers, order/errand contents, messages, payment/financial data, verification or
KYC documents, audit records or precise tracking streams. No production token or production address
data is used in EP-04; staging uses a limited/test token and synthetic addresses; CI uses the
deterministic fake and makes no live provider call.

## 3. Processor controls and failure behaviour

| Control | Implementation / evidence |
|---|---|
| Configuration separation | `MAPBOX_ACCESS_TOKEN` is a `secret` key with `requiredIn: []` in `config/configuration-contract.json`; `MAPBOX_BASE_URL` is a public `https://` URL (default `https://api.mapbox.com`); `MAPBOX_REQUEST_TIMEOUT_MS` is 500–30000 ms (default 5000); `MAPBOX_MAX_RETRIES` is 0–3 (default 1). `.env.example` carries an empty token placeholder; `pnpm config:check` passes. |
| Secret handling | Token stays server-side, is injected only via the deployment secret store, and is redacted by the logger and the structured adapter log fields. Rotation procedure is `SECRET_MANAGEMENT.md` §4.7. |
| Transport | HTTPS only; TLS verified by Node fetch defaults. Timeout applies per attempt; retries are bounded to at most 3 with capped exponential backoff (250 ms base, 2 s cap). |
| Fail-closed behaviour | Missing token, timeout, 429, 5xx, network error, 401/403, non-success status, malformed JSON or schema-invalid payload all return the stable `GEO_PROVIDER_UNAVAILABLE` error family with a fixed message. There is no fallback provider, stale cache, guessed coordinate or partial result. Existing orders/errands/deliveries remain readable because no geo call is involved in those reads. |
| Redaction | Adapter logs only `provider`, `operation`, `attempt`, `maxAttempts`, `reason`, `retryable`, fixed `code` and non-sensitive HTTP status. URLs, tokens, addresses, coordinates and provider response bodies are never logged or embedded in errors. `server/src/common/logger.ts` additionally redacts address/coordinate keys and Mapbox token shapes. |
| Boundary | Feature modules import only the platform `GeoService`/helpers/port; `scripts/lint-boundaries.mjs` rejects direct Mapbox/SDK imports from feature modules and frontend feature folders. The app composition root wires the adapter; CI/test environment wires the deterministic fake. |

## 4. Location, retention, legal basis and open items

| Item | State |
|---|---|
| **Processing location / cross-border transfer** | **`[OPEN]`** — Mapbox infrastructure locations, sub-processors and transfer mechanism (`AUD-37`) require founder/counsel confirmation; they are not inferred from the provider's settings or this record. |
| **Contractual instrument / DPA** | **`[OPEN]`** — founder/counsel to confirm current Mapbox terms and data-processing terms before real personal data or production use (`AUD-36`). |
| **Lawful basis** | **`[OPEN]`** — `AUD-33` determination belongs to founder/counsel; engineering records the flow and does not choose a basis. |
| **Retention at processor / local copies** | **`[OPEN]`** — provider-side retention, logging and deletion windows are unconfirmed. Hivorr adds no geo-response cache/store in EP-04-013; the standing platform position is retain-and-hold until retention/deletion obligations are decided (`AUD-32`/`AUD-34`/`AUD-35`). |
| **Privacy impact assessment** | **`[OPEN]`** — if counsel determines this new recipient/purpose triggers one, complete `AUD-38` before enabling real personal data or production. |
| **Staging use** | Permitted only with a limited/test token and synthetic addresses; staging evidence is not production proof. |
| **Exit path** | Replace the adapter behind `platform.GeoProvider`; revoke the token and remove the Mapbox secret without schema change. This task introduces no Mapbox data stored in Hivorr; any future cache requires a recorded purpose/retention update. |

## 5. Evidence links

- Configuration contract: `config/configuration-contract.json`, `.env.example`,
  `server/src/config.ts`, `documents/Engineering-Execution/Platform-Runbooks/SECRET_MANAGEMENT.md` §2/§4.7.
- Port and adapter: `server/src/modules/platform/geo.ts`, `geo.service.ts`,
  `server/src/integrations/mapbox/client.ts`, `adapter.ts`, `fake.ts`.
- Boundary rule: `scripts/lint-boundaries.mjs`; tests: `tests/geo-platform.test.ts`,
  `tests/geo-mapbox-adapter.test.ts`, `tests/geo-boundaries.test.ts`.
- Task record: `documents/Task-Implementation/EP-04/tasks/EP-04-013 — Platform geo capability and Mapbox adapter.md`,
  `execution-records/EP-04-013.md`.

No compliance, certification, DPA acceptance, lawful-basis finding, production-readiness or
cross-border-transfer approval is claimed by this record.
