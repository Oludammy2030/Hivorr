# G4-009 EP-02-044 - Durable Paystack Webhook Storage, Async Processing and Replay Scoping

| Field | Value |
|---|---|
| **Register item** | `G4-009` in `G4-PRE-PRODUCTION-REMEDIATION-REGISTER.md` (EP-02 `EP-02-044` carry-over) |
| **Task** | `EP-02-044` durable raw-payload webhook capture and asynchronous/replayable processing (carried G5 pre-public-launch condition) |
| **Status** | **`SCOPING COMPLETE`** - read-only scoping prepared 2027-01-02 under founder instruction `Scope EP-02-044 only (Recommended)`; founder later authorised Option A implementation/review/staging under `Execute EP-02-044 only (Recommended)` (2027-01-02); see `G4-009-EP-02-044-TASK.md`/`G4-009-EP-02-044-EXECUTION.md`; acceptance/closure remains a separate founder decision |
| **Date** | 2027-01-02 |
| **Prepared by** | AI implementation agent from current repository state and founder policy disposition |
| **Governing references** | `G4-009-POLICY-DISPOSITIONS.md` row EP-02 `EP-02-044`; `G4-009-INHERITED-RESIDUAL-TRIAGE.md`; `documents/Task-Implementation/EP-02/execution-records/EP-02-044.md`; `documents/Context/ARCHITECTURE.md` §16.4 #7 and webhook threat row (§1811); `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md` DAT-34/AUD-35/OWASP privacy; `Database-Migration-and-Supabase-Data-API-Rules.md`; `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` v1.1 |

> This document is planning evidence only. It does not authorise code, schema migration, deployment or production/G4 approval, and does not close or accept `EP-02-044` or `G4-009`. Implementation requires a separate explicit founder written instruction; acceptance/closure remains a further separate founder disposition.

## 1. Current state (verified in repository at `origin/staging` `b6c3f36`)

| Component | Current behaviour | Gap against EP-02-044 DoD |
|---|---|---|
| `server/src/api/paystack-webhook.controller.ts` | `POST /v1/webhooks/paystack`: shared per-IP rate limit (`EP-02 M-03`/`M-02`), requires raw body and `x-paystack-signature`, calls `DepositPostingService.handlePaystackWebhook` synchronously and returns its result. | No durable raw storage; processing and provider verification occur inside the request. |
| `server/src/modules/finance/deposit-posting.service.ts` | Checks active provider (`provider_paused`), selects test/live key (`SERVICE_UNAVAILABLE` if absent), verifies HMAC over raw body before parsing, parses JSON (`VALIDATION_FAILED` 400), normalises event, calls Paystack `verifyTransaction` (authority), resolves collection account, then calls `postDeposit` in the request. Dedupe is `(provider, provider_reference)` through `finance.provider_references` unique constraint and ledger idempotency. | If Paystack verification is slow/unavailable after provider acknowledgement, the event is lost except for provider retry; no stored raw body exists to replay; malformed signed bodies are rejected before storage. |
| Data/worker | `finance.provider_references` and ledger posting exist; `platform.outbox` transactional outbox + `OutboxWorker` (lease, retry/backoff, dead-letter) exists for domain notifications; no webhook inbox table, claim/queue function or webhook worker exists. | No durable inbound webhook record, lease/retry/dead-letter state, or replay control. |
| Retention/data protection | `ARCHITECTURE.md` §16.4 #7 (retention periods) is `[OPEN]` (founder + counsel). DAT-34/AUD-35: until retention is decided, **retain and do not purge**; no deletion/purge may be built. | Raw payload would contain personal/financial-adjacent data (payer name/email/last4/authorization metadata); retention period and any purge are undecided, so this scoping keeps all stored payloads and builds no purge. |
| Latest migration | `20270102000100_platform_add_shared_rate_limiter.sql` (staging `migrations:verify` 154/154). | Any EP-02-044 migration must sort after `20270102000100` and is forward-only. |

Existing tests: `tests/finance-deposit-posting.test.ts` (webhook intake block), `tests/paystack-webhook-rate-limit.test.ts`, `tests/paystack-collections.test.ts`; `tests/audit-coverage.test.ts` constrains new audit actions; integration/DB probes are in `tests/*-integration.test.ts` and `scripts/test-db-migrations.mjs`.

## 2. Requirement to satisfy

`EP-02-044` DoD and the founder-approved policy disposition require, before public launch/production:

1. Every signed provider event is **stored raw before interpretation** (raw bytes preserved; not merely normalised fields).
2. Intake is **acknowledged quickly** and processing is **asynchronous** through a durable queue/worker with retry and dead-letter visibility.
3. **Deduplication** uses a stable provider identifier; repeated deliveries/processing must not create a second posting (existing ledger/provider-reference idempotency remains the final guard).
4. The webhook is a **trigger, not the authority**: worker still verifies the transaction with Paystack before posting; failed verification moves no value.
5. A **durable replay control** exists for failed/transiently lost processing (requeue from stored raw payload), without reintroducing a public read endpoint or exposing payloads.
6. No silent fallback to synchronous in-request posting; failures are visible and recoverable; no secret or raw payload leakage in logs/responses.
7. Retention: retain stored raw payloads; **no purge/retention deletion** is built while §16.4 #7 is open (DAT-34/AUD-35).

The G5 deviation record (`EP-02-044.md`) already states that the synchronous implementation is a real deviation: provider outage after acknowledgement cannot be replayed from a stored payload. This scoping addresses that gap; it does not revisit VFD (retired) or add new providers.

## 3. Options considered

| Option | Description | Assessment | Recommendation |
|---|---|---|---|
| **A - Dedicated finance webhook inbox + dedicated worker** | New `finance` webhook inbox table (forced RLS, definer-only access), API verifies HMAC then atomically enqueues exact raw bytes + metadata and returns queued 200; dedicated worker claims with lease/`SKIP LOCKED`, parses/normalises/verifies/posts via existing `DepositPostingService`, retries transient failures with backoff and dead-letters terminal failures; worker-only replay function. | Explicit intake/processing state, raw bytes isolated in finance-owned store with narrow grants, no coupling to notification outbox semantics, clear retry/dead-letter/replay and probes; implementation cost is one migration, one service/controller change, worker/repository and tests. Matches existing module boundaries and definer/worker patterns (e.g. payout expiry, rate-limit cleanup). | **Recommended** |
| **B - Reuse `platform.outbox` as the queue** | API writes an outbox row whose payload contains the raw body; register a new outbox handler that processes it; reuse `OutboxWorker` leases/retries/dead-letter. | Reuses retry machinery and avoids a new queue table, but puts untrusted raw provider payloads/PII into the generic notification outbox, couples webhook retention to outbox retention/cleanup, payload is `jsonb` (not exact raw bytes), and claim/complete/replay semantics would need outbox-specific extensions anyway; audit/outbox catalogue and handler registry are notification-oriented. | Not recommended |
| **C - Store raw payload only; keep synchronous posting** | Persist raw body alongside existing synchronous call. | Preserves replay source but does not meet "acknowledged quickly and processed asynchronously"; provider verification failure still blocks/loses request path and return contract remains coupled to provider latency. | Rejected |
| **D - External queue/broker (e.g. Redis/SQS) or object storage raw dump** | Add new infrastructure/product for queueing/raw payload storage. | Not approved architecture; introduces dependency, credentials, deployment and retention/privacy scope; staging/production only use managed Postgres and Fly API/worker; no Storage use per architecture. | Rejected |
| **E - Compensating poll/reconciliation only** | Rely on periodic Paystack transaction listing/reconciliation instead of stored raw payload. | Does not satisfy "stored raw before interpretation" or event-level replay, and lacks provider event fidelity; reconciliation remains a separate control, not a substitute. | Rejected |

## 4. Recommended design (Option A) - for approval before implementation

### 4.1 Data model and database boundary

- New forward-only migration after `20270102000100`, working name `finance_add_webhook_inbox.sql` (final name chosen at implementation; must sort after the latest applied staging migration).
- Table `finance.webhook_inbox_events` (name provisional) in the finance schema:
  - `id uuid primary key default platform.uuidv7()`
  - `provider text` (constrained like provider references; Paystack initially), `event_key text` (stable dedupe key from provider event id, fallback SHA-256 of raw body), `event_type text null` (best-effort parsed metadata; never authoritative), `raw_body bytea not null` (exact received bytes, bounded by existing 1 MiB request body limit; store length and `payload_sha256` for integrity), `received_at timestamptz default now()`
  - `status text not null` constrained to a small lifecycle such as `received`, `processing`, `completed`, `ignored`, `failed`, `dead_lettered`
  - `attempts integer not null default 0`, `available_at timestamptz not null default now()`, `locked_at timestamptz`, `locked_by text`, `processed_at timestamptz`, `last_error text` (truncated, sanitised), `result_code text` (e.g. `posted`, `replayed`, `provider_paused`, `not_a_deposit`, `not_received`, `not_verified`, `collection_not_found`, `blocked`, error class)
  - `unique (provider, event_key)` for idempotent intake; index on claimable work `(available_at, received_at)` where terminal statuses are excluded; index for status/age monitoring.
- **RLS/grants:** enable and force RLS; single definer-only policy for `hivorr_migrator, postgres` following platform/finance precedent; revoke all table privileges from `public`, `hivorr_api`, `hivorr_worker`, `hivorr_readonly`, `hivorr_breakglass`. No direct table read/write path for API or worker.
- **Definer functions** (`security definer`, `set search_path = ''`, fully schema-qualified, validated inputs, narrow execute grants):
  - API-only (`hivorr_api`): enqueue raw event with bounded length/fields, `on conflict (provider, event_key) do nothing` / return existing acceptance; no payload read back to caller. Optionally returns only an internal queue id/dedupe indicator not exposed publicly.
  - Worker-only (`hivorr_worker`): claim a bounded batch (lease expiry, `FOR UPDATE SKIP LOCKED`, `clock_timestamp()`, status transition to `processing`), mark completed/ignored/retry-failed/dead-lettered with attempt/last_error updates, and requeue a specific event by id (replay control).
  - No API execute on worker functions and no worker execute on intake function; no function exposes raw bodies to API callers.
- **Retention:** store raw payloads and do not build purge/deletion; document the table as financial/personal-adjacent data pending §16.4 #7 founder/counsel retention decision. No partial redaction of stored raw bytes because replay requires exact signed bytes; redact logs/responses strictly.

### 4.2 API intake behaviour

- Keep `POST /v1/webhooks/paystack`, existing shared rate limit first, existing active-provider/key checks (`provider_paused`/503 as today; these return before any storage).
- Keep signature requirement and HMAC verification over the exact raw bytes **before** storage (prevents unauthenticated junk storage/DoS; signature is authentication, not payload interpretation). Signature failure remains 401.
- After signature verification, enqueue exact raw body + minimal metadata and return HTTP 200 with the existing response shape (`{ accepted, posted, reason }`), e.g. `{ accepted: true, posted: false, reason: "queued" }` (or `accepted: true, reason: "duplicate"`/existing accepted for duplicate deliveries). No JSON parse, provider HTTP call, collection lookup, KYC check or ledger write in the request path.
- OpenAPI/response schema shape can stay unchanged; update operation/description and contract tests if reason values are documented (OpenAPI diff must be intentional). A 202 status is not required; preserving 200 matches provider acknowledgement semantics and the existing contract. Decision to confirm at implementation: keep 200 (recommended) vs change to 202 (requires contract/client/OpenAPI changes and provider retry semantics review).
- Signed but malformed JSON / unknown non-deposit events are still stored (raw-before-interpretation) and handled terminally by the worker (ignored/failed with no value movement), not rejected 400 in the request path. Existing tests expecting 400 for signed malformed JSON must be updated to the new async contract, with a worker test proving terminal ignored/failed and no posting. Missing raw body stays 400 (route/body-framing error).

### 4.3 Worker processing, retries, dead-letter and replay

- New repository + worker (e.g. `server/src/worker/webhook-inbox-repository.ts`, `webhook-processing-worker.ts`), started/stopped with the existing worker lifecycle and health/status reporting. Poll interval/batch/lease/max-attempts should derive from existing worker config patterns (bounded defaults; no new secret).
- For each claimed event:
  1. Parse JSON and normalise via existing Paystack normaliser; malformed JSON or non-deposit event → terminal `ignored`/`failed` with result code, no posting.
  2. Call Paystack `verifyTransaction` (authority) using active provider setting/key in the worker environment (`DATABASE_URL`/worker role; note worker must have the Paystack key config currently API-side — implementation must verify config loading for worker and secret availability, or move provider client construction to shared config already loaded by worker; this is a design checkpoint, no secret duplication in repo). Provider non-`received` → terminal ignored (`not_verified`), no posting.
  3. Resolve collection account and call `DepositPostingService.postDeposit` (existing idempotent transaction/audit/payer-name/KYC/ledger path); result `posted`/`replayed`/`blocked` mapped to terminal completed/ignored-with-reason; existing `finance.provider_references` unique constraint and ledger idempotency ensure repeated processing still posts once.
  4. Transient failures (provider timeout/5xx, DB connection, worker crash mid-lease) → increment attempts, schedule exponential backoff (`available_at`), release lease; lease expiry reclaims crashed claims. On exhausting attempt budget → `dead_lettered` with sanitised last error and visible count/health.
  5. Terminal failures must never move value and must be visible; audit events remain the existing finance deposit audit events (no undeclared action names; if a receipt/failure audit action is added it must be catalogued in `audit-actions.ts`, OpenAPI/audit tests updated).
- **Replay control:** worker-only definer function + documented ops runbook/script (`requeue_webhook_event(id)` guarded to terminal/dead-letter/ignored states, resets availability/attempts or grants a fresh bounded retry budget, preserves raw body and prior `last_error`/result history if an attempts log is added). No public API/portal endpoint for raw payload reading/replay in this scope; if a later admin API is wanted, it is a separate authorised task with capability/audit/UI review.
- Worker health: surface pending/processing/dead-lettered counts and oldest pending age via existing worker health or logging so a stalled worker is visible. Staging worker idles to 0 and must be run to process/verify (same operational condition recorded for M-02); production worker must be rolled/running.

### 4.4 Files likely touched (planning estimate only)

| Area | Likely paths |
|---|---|
| Migration/probes/baseline | `supabase/migrations/<new>_finance_add_webhook_inbox.sql`; `scripts/test-db-migrations.mjs`; `supabase/schema-baseline.txt` |
| API/contracts | `server/src/api/paystack-webhook.controller.ts`; `server/src/modules/finance/deposit-posting.service.ts` (split intake vs processing or new intake service); `server/src/modules/finance/index.ts`; `server/src/contracts/schemas.ts`/`server/src/openapi/operations.ts` only if response description/contract changes; generated OpenAPI/client if required |
| Worker | `server/src/worker/webhook-inbox-repository.ts`; `server/src/worker/webhook-processing-worker.ts`; `server/src/worker.ts`; `server/src/worker/handler-registry.ts` only if reusing outbox (not planned under Option A) |
| Tests | `tests/finance-deposit-posting.test.ts`; `tests/paystack-webhook-rate-limit.test.ts`; new worker/unit tests; new real-PostgreSQL integration (two workers/claims, retry/replay/idempotency); API integration/e2e |
| Docs/register | task/execution records, register/policy disposition updates after authorised implementation and separate founder acceptance |

## 5. Risks and decisions to confirm before implementation

| ID | Item | Recommended position | Owner |
|---|---|---|---|
| D-01 | Raw payload retention/purge (`ARCHITECTURE.md` §16.4 #7) | Store raw payloads and build no purge while retention is open (DAT-34/AUD-35); record as carried condition; no invention of numeric retention. | Founder + counsel |
| D-02 | Raw payload classification/encryption/access | Treat as financial/personal-adjacent data: no direct table grants, forced RLS, definer-only narrow functions, no raw payload/signature in logs/responses; confirm whether column-level encryption is required now or defer under data-protection programme. | Founder / Security |
| D-03 | API acknowledgement contract | Keep HTTP 200 with existing response schema (`accepted: true, posted: false, reason: "queued"`/duplicate); include in OpenAPI description; no breaking client change. | Architect |
| D-04 | Signed malformed JSON handling | Store raw after signature verification, return queued 200, worker marks terminal ignored/failed without value movement; update existing 400 expectation tests. | Architect / Test |
| D-05 | Worker Paystack configuration and secret access | Worker must read active provider setting and the configured Paystack mode key to verify transactions; confirm worker runtime secret provisioning/loading (no production secrets in repo) and that worker role can call only its inbox functions. | DevOps / Security |
| D-06 | Replay surface | Worker-only requeue function + runbook initially; no public/admin API in this scope. | Architect / Security |
| D-07 | Staging/production worker runtime and migration ordering | Worker must be running for async processing/replay; staging idles to 0; migration must precede API roll-out (new API calls new function). Record as deployment conditions and verify on staging. | DevOps |
| D-08 | Queue backpressure/abuse | Existing per-IP webhook rate limit + HMAC before storage + bounded body limit; monitor dead-letter/pending counts; consider provider-level event dedupe; no new thresholds without authorisation. | Security / DevOps |
| D-09 | PII/logging & error handling | Never log raw body/signature/secret; sanitise last_error; no payload exposed to callers; 503/failure paths fail safe. | Security |

## 6. Planned verification and specialist review (if authorised)

1. **Unit/API:** intake signature/paused/no-key/queued/duplicate/malformed, no synchronous provider/ledger calls; worker parse/normalise/verify/post/retry/dead-letter/lease/replay; response schema and audit-coverage.
2. **Real-PostgreSQL integration:** migration + probes (forced RLS, no direct table grants for all app roles/public, definer policy roles, security-definer/search_path/approved owner, narrow execute grants, validation bounds, dedupe conflict, claim `SKIP LOCKED`/lease expiry, state transitions, requeue); API-to-worker end-to-end posting exactly once with duplicate delivery; provider outage → stored/available → retry/replay posts once; malformed signed body → terminal no posting; two workers won't double-claim; rollback isolation.
3. **Gates:** `pnpm typecheck`, `lint`, `lint:boundaries`, `lint:migrations`, `docs:check`, `format:check`, `security:secrets`, `test:db`, targeted unit/integration, `test:contracts`, `build:server`, OpenAPI/client diff if contract changes; schema baseline regenerated; CI full suite.
4. **Independent specialist review:** `security-auditor` (raw payload/PII, signature-before-store, replay/authz, RLS/grants/logging), `database-reviewer` (migration/definer/queue atomicity/grants/probes/baseline), `code-reviewer` (API/worker/state machine/idempotency/config), `test-reviewer` (coverage/concurrency/flake), `devops-platform-engineer` (worker runtime/config/migration ordering/observability), `financial-systems-reviewer` (money posting/ledger idempotency/audit). Remediate and re-review before PR/staging.
5. **Staging:** merged PR CI, staging migration applied and verified, API health `releaseSha`, run worker to process stored test event and observe posting/replay, verify failure/retry path and no production/G4 approval; founder acceptance/closure remains separate.

## 7. Scope boundaries

### Included in a future authorised implementation
- Migration/table/definer functions/RLS/grants/probes/baseline for the finance webhook inbox.
- API intake switch to durable enqueue after signature verification; worker async processing through existing verification/posting; bounded retry/dead-letter; worker-only replay control and runbook; tests and specialist review; staging verification.

### Excluded (not authorised by this scoping or a narrowly authorised implementation unless separately approved)
- VFD or any new provider/webhook route; retry/reconciliation redesign (`EP-02-055`), payout/bank changes, new money movement rules, fee/KYC rule changes.
- Retention/purge/deletion design or numeric retention decisions (§16.4 #7); column-level encryption/key-management rollout beyond what is approved.
- Public/admin read or replay API, Control Room UI, new public rate-limit thresholds, trust-proxy changes.
- Production deployment, production secrets/data access, production/G4 approval, `EP-05` opening; acceptance/closure of `EP-02-044` or `G4-009`.
- Any change to `G4-009` remaining items (`G4-011`/`G4-013`/`G4-014` carried conditions).

## 8. Authorisation

**Implementation authorised 2027-01-02.** This scoping document was prepared under founder instruction `Scope EP-02-044 only (Recommended)` (2027-01-02), which permitted read-only scoping only at that time. Founder subsequently instructed **`Execute EP-02-044 only (Recommended)`**, authorising Option A implementation, independent specialist review and staging verification only; acceptance/closure remains a separate founder disposition. Implementation status and evidence are recorded in `G4-009-EP-02-044-TASK.md` and `G4-009-EP-02-044-EXECUTION.md`. `G4-009` remains `OPEN`/carried; no production/G4 approval; EP-05 not opened; EP-04 remains Closed through G5 with tally 24 Met / 0 Partial / 0 N/A / 0 Unmet.
