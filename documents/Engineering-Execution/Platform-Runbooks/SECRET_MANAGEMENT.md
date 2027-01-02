# Secret Management and Rotation

**Status:** Configuration contract enforced; secret inventory recorded. Provider ruling remains open as
`F-04`. Last reviewed 2026-12-25 (`EP-04-053`: `LOGISTICS_POD_CONFIRMATION_KEY` inventory, injection
and drain-rotation procedure added).

This document is the operational half of `EP-01-043`. The committed contract in
`config/configuration-contract.json` is the technical half: it names every configuration key, says
whether it is public or secret, and says in which environments a missing value must stop startup.
Neither file contains a value.

## 1. Provider position (open finding)

`ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` §16 records Doppler as the managed secret store
(`DAT-23`, `API-33`). **On 10 November 2026 the founder ruled that Doppler is not adopted.** GitHub
environment secrets (CI) and Fly.io secrets (API and worker, injected at deploy time) are the provider
for staging and production, with the compensating controls in §3. That supersedes §16 #8; the standards
entry still needs a formal revision.

What this task guarantees regardless of the eventual provider:

- one declared key set for every environment;
- startup and deployment fail on a missing required secret;
- no secret lives in the repository, a bundle, an image or a log;
- rotation is a documented, repeatable procedure.

If the founder and architect ratify GitHub + Fly permanently, close `F-04` and update §16 #8. If
Doppler is adopted, the injection points in §3 change, the key names do not.

## 2. Inventory and classification

The contract is authoritative. Re-derive this summary with `pnpm config:check`.

| Class | Keys | Where stored |
| --- | --- | --- |
| Secret, runtime | `DATABASE_URL`, `MFA_ENCRYPTION_KEY`, `PAYOUT_ENCRYPTION_KEY`, `PAYOUT_FINGERPRINT_KEY`, `LOGISTICS_POD_CONFIRMATION_KEY`, `WORKER_DATABASE_URL`, `EDGE_SHARED_SECRET` | GitHub environment secret → Fly secret at deploy |
| Secret, runtime (required in production) | `ZEPTOMAIL_TOKEN` | GitHub environment secret → Fly secret at deploy; production refuses to boot without it, while development/test/staging keep the capture/copy-link fallback when unset |
| Secret, runtime (optional) | `PAYSTACK_SECRET_KEY_TEST`, `PAYSTACK_SECRET_KEY_LIVE` | Fly secret on the app that needs it; the mode in `platform.payment_provider_setting` selects which key is used |
| Secret, runtime (optional) | `MAPBOX_ACCESS_TOKEN` | Fly secret on the app that needs geo (EP-04-013); unset lets the API/worker boot while every geo call fails closed with `GEO_PROVIDER_UNAVAILABLE`. Staging uses a limited/test token only; CI uses the deterministic fake. |
| Secret, deployment | `FLY_API_TOKEN`, app-scoped `FLY_API_TOKEN_API` and `FLY_API_TOKEN_WORKER` (production rollout/monitor); `FLY_API_TOKEN` (staging) | GitHub environment secret; read only by the deployment/monitor workflows. Production promotion requires both app tokens; worker deployment is gated before API promotion. |
| Public, runtime | `HIVORR_ENV`, `BACKEND_ENVIRONMENT`, `SUPABASE_PROJECT_REF`, `API_*`, `LOG_LEVEL`, `SESSION_ISSUER`, `TRUST_PROXY`, `CORS_ALLOWED_ORIGINS`, `AUTH_*`, `WORKER_*`, `DATABASE_SSL_CA` | GitHub environment variable or Fly environment |
| Public, tooling | `EXPECTED_SUPABASE_PROJECT_REF`, `STAGING_SUPABASE_PROJECT_REF`, `PRODUCTION_SUPABASE_PROJECT_REF` | GitHub environment variable |

Rules:

- `DATABASE_URL` and `MFA_ENCRYPTION_KEY` are mandatory in staging and production; startup fails
  without them and the error names the key, never the value.
- `LOGISTICS_POD_CONFIRMATION_KEY` is a dedicated 32-byte canonical base64 HMAC key for the
  D-04-11 proof-of-delivery confirmation code, required by the API in staging and production,
  injected only into the API app (never the worker), and distinct from the MFA and payout keys.
  `LOGISTICS_POD_CONFIRMATION_KEY_ID` is the public key-version label (default `v1`; injected from
  the deployment variable or `v1`). Rotating the key requires a new key id and the controlled
  drain procedure in §4.8 because existing active deliveries store their key id; the key is never
  logged, audited, returned to a client or copied between environments.
- `WORKER_DATABASE_URL` falls back to `DATABASE_URL`; use a dedicated least-privilege role where one
  is provisioned.
- `EDGE_SHARED_SECRET` is optional but required before the edge proxy may forward a browser host.
- `ZEPTOMAIL_TOKEN` is required in production (together with a verified sender
  `MAIL_FROM_ADDRESS`) so transactional email fails closed instead of falling back to the
  capture adapter; in development, test and staging it is optional and unset keeps the
  copy-link/capture fallback. When set, it must be a send-only Mail Agent token paired
  with `MAIL_FROM_ADDRESS` and `PUBLIC_APP_ORIGIN`.
- `MAPBOX_ACCESS_TOKEN` is optional at boot and classified secret. When unset the API/worker start
  normally and every geo call fails closed (`GEO_PROVIDER_UNAVAILABLE`). It is injected only into
  the server runtime secret store, never logged, echoed in errors, placed in client bundles or
  copied into evidence; staging uses a limited/test token and CI uses the deterministic fake.
  `MAPBOX_BASE_URL` (HTTPS, default `https://api.mapbox.com`), `MAPBOX_REQUEST_TIMEOUT_MS`
  (500–30000, default 5000) and `MAPBOX_MAX_RETRIES` (0–3, default 1) are public contract keys.
- Staging and production never share a value, including `MFA_ENCRYPTION_KEY`. A staging ciphertext
  must not be readable in production.
- The **active mode** in `platform.payment_provider_setting` selects the Paystack key, not the
  environment name. `PAYSTACK_SECRET_KEY_TEST` is set on `hivorr-staging-api` and
  `hivorr-staging-worker` (2026-12-11); `PAYSTACK_SECRET_KEY_LIVE` is set nowhere. Setting `_TEST` on
  production, or `_LIVE` on staging, is forbidden even though no code prevents it — a test key in
  production would create test DVAs for real users, and a live key in staging could move real money.
- Production is `paystack` / `test` with no key, so collections fail closed with `503`. Adding
  `PAYSTACK_SECRET_KEY_LIVE` alone changes nothing: the mode has to be switched, and that is a business
  go-live decision, not a secret rotation. The production release preflight (`verify-paystack-key-mode.mjs`)
  forbids `PAYSTACK_SECRET_KEY_TEST` in production, requires a live key when the active mode is live,
  and both API and worker promotion stage `PAYSTACK_SECRET_KEY_LIVE` when provided; set the GitHub
  `production` environment secret and deploy/preflight before switching the provider mode. Staging
  continues to forbid the live key/mode.
- `SESSION_ISSUER` is a label, not a key. Sessions are opaque random tokens stored as hashes; there is
  no `SESSION_SIGNING_KEY`.

## 3. Injection

**CI (GitHub Actions).** Environment secrets are available only to jobs that reference the target
environment. The deployment workflow runs `pnpm verify:backend-target` before reading `DATABASE_URL`,
so a staging job cannot silently deploy a production connection string.

**Runtime (Fly.io).** The workflow pushes the secret to the app immediately before release:

```sh
fly secrets set DATABASE_URL="$DATABASE_URL" --app hivorr-staging-api --stage
fly secrets set MFA_ENCRYPTION_KEY="$MFA_ENCRYPTION_KEY" --app hivorr-staging-api --stage
```

`--stage` defers the restart until the release step. The value is never written into the image, the
build arguments or the repository. Public keys may be set as Fly environment variables.

**Local development.** Copy `.env.example` to `.env.local`. Local values are development values only.
`.env*` is ignored except `.env.example`. A filled `.env` in a commit is a defect (`API-36`).

## 4. Rotation

Rotate on schedule, on suspicion, and immediately after any exposure (`API-35`). Every rotation is
recorded in the founder's change log with date, key, environment, reason and operator. Values are
never recorded.

### 4.1 `DATABASE_URL`

1. Create the replacement credential in the Supabase dashboard for the matching project. Do not
   reuse a password across staging and production.
2. Overlap: keep the old credential valid until the new deployment reports healthy.
3. Set the new value as the GitHub environment secret for the target environment only.
4. Run the deployment workflow. It verifies the target and injects the secret.
5. Confirm `GET /v1/health/ready` (API) and `GET /health/ready` (worker) succeed, then check the
   structured log for a successful database probe.
6. Revoke the old credential. If the worker uses a separate role, rotate it in the same change.
7. Record the rotation.

### 4.2 `MFA_ENCRYPTION_KEY`

This key encrypts TOTP secrets, so a naive replacement locks every enrolled user out.

1. Generate a new key: `openssl rand -base64 32`. It must decode to exactly 32 bytes.
2. A rotation **requires re-enrolment** until a key-versioning scheme exists. Announce the window.
3. Set the new value as the environment secret and deploy.
4. Affected users re-enrol their authenticator. Privileged sign-in stays blocked until they do.
5. Revoke the old key material and record the rotation.

A key-versioned re-encryption migration is not implemented. Until it is, treat this key as
long-lived, store it only in the secret store, and never copy it between environments.

### 4.3 `WORKER_DATABASE_URL`

Rotate exactly like `DATABASE_URL`, against the worker role. Deploy the worker first, then the API if
the API also uses the role.

### 4.4 `EDGE_SHARED_SECRET`

1. Generate a new random value.
2. Deploy the new value to the API.
3. Deploy the same value to the edge proxy in the same change window.
4. Confirm a forwarded-host request resolves the intended portal; a mismatch falls back to the
   `Host` header, which fails closed for unknown hosts.
5. Record the rotation. A brief window where the edge presents the old value degrades to the
   `Host` header rather than opening access.

### 4.5 `FLY_API_TOKEN`

1. Create a new token scoped to the target app, with the shortest practical expiry.
2. Set it as the GitHub environment secret.
3. Run one deployment to prove it.
4. Revoke the previous token in Fly.io.
5. Record the rotation. A staging token must never reach a production app.

### 4.6 `ZEPTOMAIL_TOKEN`

1. In ZeptoMail, revoke the Mail Agent token being replaced.
2. Create a replacement Mail Agent scoped to the verified sending domain.
3. Set the new token as the GitHub environment secret and deploy.
4. Send one invitation to an address the operator controls and confirm delivery.
5. Record the rotation. The token is send-only; it must never be reused as a mailbox password.

### 4.7 `MAPBOX_ACCESS_TOKEN`

The token is optional at boot (`requiredIn: []`): without it the API/worker still start and every
geo call fails closed with `GEO_PROVIDER_UNAVAILABLE`. Rotate on schedule, on suspicion and
immediately after any exposure (`API-35`); if exposed, report only the location and key type, then
rotate.

1. Create a replacement token in the Mapbox account with the minimum scopes needed for geocoding
   and static maps; staging uses a limited/test token only.
2. Set the new value as the GitHub environment secret and Fly secret for the target staging/production
   app; never commit, print or copy the value into evidence.
3. Deploy and verify a synthetic geocode/static-map call succeeds; existing orders/errands/deliveries
   stay readable if the provider is unavailable.
4. Revoke the previous token in Mapbox.
5. Record the rotation (date, key, environment, reason, operator; no value).
6. Confirm logs, errors and bundles contain no token, address or coordinate value.

### 4.8 `LOGISTICS_POD_CONFIRMATION_KEY` / `LOGISTICS_POD_CONFIRMATION_KEY_ID`

The key derives and verifies the single-use D-04-11 proof-of-delivery confirmation code. Each
delivery's confirmation row stores the `key_id` that created it; completion and the recipient code
view fail closed (`503 SERVICE_UNAVAILABLE`) when the stored key id differs from the configured key
id. There is no multi-key keyring in this release, so rotation must drain or explicitly handle
active deliveries:

1. **Planned rotation:** choose a new key id (for example `v2`) and generate a new key with
   `openssl rand -base64 32` (canonical 32-byte base64, 44 characters ending `=`). Never reuse an
   old key value under a new id.
2. Freeze new delivery creation (or wait for all active `ASSIGNED`/`PICKED_UP`/`IN_TRANSIT`/
   `ARRIVED` deliveries to reach a terminal state). Do not rotate while active deliveries are
   awaiting completion: their recipient view and completion would return `503` and lock out
   attempts.
3. Set the new `LOGISTICS_POD_CONFIRMATION_KEY` as the GitHub environment secret and the new
   `LOGISTICS_POD_CONFIRMATION_KEY_ID` as the environment variable (or Fly variable). The deploy
   workflow injects both into `hivorr-staging-api` only; the worker does not receive the key.
4. Deploy the API and verify a synthetic delivery can be created, the recipient can view the code,
   and the rider can complete with a CLEAN photo. Confirm logs, audit and errors contain no key,
   code or hash.
5. Revoke the previous key material in the secret store and record the rotation (date, key ids,
   environment, reason, operator; no values). Any delivery left active from the old key id must be
   resolved under the incident/drain plan before the old key is destroyed.
6. **Incident rotation after suspected exposure:** immediately freeze confirmation-code completion
   and new delivery creation, rotate the key and key id, and handle affected active deliveries under
   the founder/incident runbook (re-issue/refund/dispute decision; do not bypass D-04-11 controls).
   Record the incident separately.

## 5. Break-glass

Break-glass access is held by the founder and recorded per `standards` §16 #8. Use it only when the
normal path is unavailable. Any break-glass action is recorded in the change log, and the exposed
credential is rotated afterwards even if it was read-only.

## 6. Verification and evidence

| Check | Command | Proves |
| --- | --- | --- |
| Contract matches the schema, template and topology | `pnpm config:check` | No drift, no secret value in the template |
| Seeded failure | `pnpm test:gates` | The contract gate can fail |
| Startup behaviour | `pnpm test -- tests/configuration-contract.test.ts` | Missing required secret stops startup without echoing a value |
| Repository scan | `pnpm security:secrets` | No credential pattern in tracked content |
| Client bundle | `pnpm config:check` | No secret key name in client source |
| Deployment target | `pnpm verify:backend-target` | The deployment owns its project reference |
| Provider credential (staging) | `flyctl secrets list`; a read-only `GET /bank` from the machine; the worker's run log | The name and digest are present without reading the value, the key authenticates against Paystack test (`200`, `299` banks), and the scheduled reconciliation completed a run |

`config:check` runs in CI before typecheck. It reads only committed names and placeholders; it never
contacts a provider.

## 7. What is not covered

- Automated rotation. Rotation is manual and recorded.
- A key-versioned re-encryption path for `MFA_ENCRYPTION_KEY`.
- Provider-side secret scanning (unavailable on the current plan); the local scan is a guard, not a
  guarantee.
- Doppler migration. Blocked on the `F-04` ruling and on a `TEC-12` addendum covering the vendor.
