# EP-UPD-005 - Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-005` - Phase 3 founder Telegram alerting |
| **Programme** | Engineering Update Management - Phase 3 |
| **Execution date** | 27 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-005-telegram-alerts`; initial review commit `3b87ecc`; first-review remediation committed on top of `3b87ecc` |
| **Current / final status** | `REQUIRES_REVIEW` - first-review findings remediated; second independent specialist review pending |
| **Founder approval status** | Phase 3 direction authorised 27 December 2026 ("continue phase 3"); configuration decisions recorded; completion approval pending |

## 1. Implementation summary

Implemented the founder-approved Phase 3 Telegram alerting path:

- Migration `20261227000200_engineering_add_telegram_alerts.sql`: extends `engineering.job_leases` with `engineering_alerts`; adds forced-RLS `engineering.telegram_alerts` with unique dedupe key, bounded title/body/payload, severity, quiet-hours bypass, delivery status shape, attempts bounded 0-100, retry/sent/digested timestamps, Telegram message id and stable error code; worker select/insert/column-level update policies and API read-only capability policy; migration-owner definer policy; transition guard trigger; worker gains pending-only column-level SELECT on `engineering.decisions` (no evidence/requester PII, no write).
- Telegram integration `server/src/integrations/telegram/telegram.adapter.ts`: fixed `https://api.telegram.org/bot<token>/sendMessage` origin with `redirect: "error"`, validated token/chat format, 4096-char message cap, timeout, 64 KB bounded response read, stable error codes, no token/body/provider error leakage; unconfigured client refuses send.
- Worker `server/src/worker/engineering-telegram-repository.ts` and `engineering-telegram-worker.ts`: lease-protected `engineering_alerts` job; reads active critical/high advisories for current staging/production installations, semver update candidates, pending decisions and degraded/failed source health; stable natural/bounded dedupe keys (advisory key does not use volatile match row id); quiet-hours handling at both enqueue and delivery (22:00-07:00 Africa/Lagos, critical advisory bypass; pending non-bypass rows suppressed during quiet hours); one daily digest per local day at/after configured hour only outside quiet hours; held rows are marked `digested` (with `digested_at`) only after the digest is successfully sent; leased delivery claims, lease sized for worst-case batch/timeout, bounded retries/exponential backoff, Telegram 429 `retry_after` stops the batch, `sent`/`failed` recording, bounded candidate/item caps.
- Config `server/src/config.ts`, `config/configuration-contract.json`, `.env.example`: Telegram environment keys are parsed separately from the core configuration and only for the worker role. Optional malformed/partial Telegram values disable only the alert worker and never stop API/worker boot; API configuration never carries the token; delivery disabled until both paired secrets are valid; worker starts alert worker only when enabled and logs disabled state otherwise.
- Staging workflow `.github/workflows/deploy-fly-staging.yml`: preflights optional Telegram pair, token/chat syntax and tuning ranges before any deployment mutation; stages Telegram secrets/tuning on `hivorr-staging-worker` only when both secrets exist; production workflow untouched.
- Operations runbook documents categories, data minimisation (no rationale/summary/PII/secrets), quiet hours, digest, env-secret configuration, authoritative staging GitHub secrets, activation, deactivation/rotation, SQL delivery-state inspection, lease formula and failure codes. Architecture record updated for module ownership, API-19/DAT-33 integration data/minimisation/exit path and documented outbox exception. Founder decisions/README updated; schema baseline regenerated (130 migrations); worker DB test script includes the new integration test with file parallelism disabled.
- Alerts are informational only: no installation, deployment, approval-decision, GitHub promotion or automated change authority is added.

## 2. Files created or modified

| Action | Path |
|---|---|
| Created | `supabase/migrations/20261227000200_engineering_add_telegram_alerts.sql` |
| Created | `server/src/integrations/telegram/{index,telegram.adapter}.ts` |
| Created | `server/src/worker/engineering-telegram-{repository,worker}.ts` |
| Created tests | `tests/engineering-telegram-{adapter,worker,repository}.test.ts` |
| Modified | `server/src/config.ts`, `server/src/worker.ts`, `package.json` |
| Modified | `config/configuration-contract.json`, `.env.example`, `.github/workflows/deploy-fly-staging.yml` |
| Modified | `supabase/schema-baseline.txt`, `scripts/test-db-migrations.mjs`, `tests/server-config.test.ts`, `tests/ci-pipeline.test.ts` |
| Modified docs | `documents/Context/ARCHITECTURE.md`, `documents/Engineering-Execution/Engineering-Update-Management/{OPERATIONS-RUNBOOK,Founder-Decisions,README}.md`, task/execution records |

## 3. Security, architecture and regression considerations

- Bot token and chat id are optional paired environment secrets read only by worker parsing; never logged, persisted, exposed in errors or referenced by client source. Malformed/partial Telegram values fail closed to delivery disabled without affecting unrelated API/worker services.
- Alert delivery contacts only the fixed Telegram Bot API origin with redirects refused; response reads capped at 64 KB, requests time out, and errors expose stable codes only. Messages contain bounded engineering metadata only; no requester email/name, evidence, free-text rationale, advisory summary text or secrets.
- `engineering.telegram_alerts` forces RLS; API has SELECT only; worker has select/insert and column-level update only (content/identity columns immutable to worker); readonly/API/worker cannot delete. Transition trigger limits pending/held state changes. Worker gets pending-only column-level SELECT on `engineering.decisions` and no write authority.
- Dedupe keys are stable and deterministically bounded to <=300 characters (SHA-256 suffix when long); advisory dedupe uses component/advisory/version/severity rather than the volatile observation row id; source health key no longer includes mutable last-success timestamp.
- Quiet hours are enforced both when creating alerts and when claiming deliveries. Critical advisories bypass; all other alerts are held during quiet hours. Digest creation is suppressed during quiet hours and held alerts fold only after successful digest delivery.
- Delivery lease is sized for worst-case batch/timeout and minimum five minutes; claim failures are logged with stable codes; at-least-once duplicate delivery after a crash is documented.
- Existing outbox, approval engine, financial, identity, AI and GitHub/deployment paths are unchanged; staging workflow only preflights/stages optional secrets to the staging worker when present; production remains separate.

## 4. Audit-readiness impact note

Adds durable `engineering.telegram_alerts` delivery records (dedupe key, bounded payload, status, attempts, timestamps, message id, stable error code, digested_at) and job lease history for `engineering_alerts`. No automatic deletion or retention decision is introduced; alert records are retained with engineering records pending approved retention periods. External messages are informational only.

## 5. Specialist selection and assignments

| Specialist | Required | Assignment | First verdict (`3b87ecc`) | Second verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes - mandatory | Workflow, adapter, worker, tests and scope | FAIL (F-01 blocking, F-02 high, F-03/F-04 medium) | Pending |
| `architecture-reviewer` | Yes | Worker/integration/schema boundaries and alert model | FAIL (F-01 blocking, F-02 high, F-03-F-07 medium) | Pending |
| `security-auditor` | Yes | Secret handling, outbound request safety, RLS/grants, no authority creep | PASS WITH CONDITIONS (SEC-001 medium + low conditions) | Pending |
| `database-reviewer` | Yes | Migration, constraints, RLS, grants, lease, baseline | PASS WITH CONDITIONS (F-DB-001/F-DB-002 medium + low) | Pending |
| `test-reviewer` | Yes | Config/worker/adapter/DB/security test evidence | PASS WITH CONDITIONS (H-01 high + M-01-M-05 medium) | Pending |
| `devops-platform-engineer` | Yes | Worker runtime, env-secret activation, staging runbook | FAIL (DEV-01 high, DEV-02-DEV-04 medium) | Pending |

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| Migration / DB suite | `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm test:db` | Pass after remediation - 130 migrations; 11 engineering tables forced RLS, 11 API/definer policies, `engineering_alerts` lease key, column-level worker grants, pending-only decision policy, alert transition trigger, bounded constraint rejection tests |
| Worker integration | `pnpm test:worker` against freshly migrated DB | Pass after remediation - 4 files / 27 tests including lease, all four categories incl. degraded source, quiet-hours held/pending, delivery-time quiet suppression, digest folding only after sent, delivery lease/sent/retry/dead-letter |
| Adapter/worker/config/CI tests | targeted Vitest suite | Pass after remediation - 74 tests covering bounded dedupe keys, config isolation, redirect/timeout safety, rate-limit batch stop, workflow preflight/staging guards and sanitised logs |
| Typecheck | `pnpm typecheck` | Pass |
| Lint / boundaries | `pnpm lint`, `pnpm lint:boundaries` | Pass |
| Config contract | `pnpm config:check` | Pass - 90 keys, 21 secrets |
| Migration lint | `pnpm lint:migrations` | Pass - 130 migrations |
| Schema baseline | disposable DB apply + snapshot | Regenerated - 130 migrations |

Full repository verification gate and second independent reviews remain before completion.

## 7. Git status

Branch `feat/ep-upd-005-telegram-alerts`, based on `staging` at `8a26e10`; initial review commit `3b87ecc`; first-review remediation committed on top; no push/PR/merge for Phase 3.

## 8. Initial independent specialist reports on `3b87ecc`

| Specialist | Verdict | Principal findings |
|---|---|---|
| `code-reviewer` | FAIL | BLOCKING: advisory dedupe key used volatile `component_advisories.id` and re-alerted every OSV sync. HIGH: quiet hours not enforced at delivery time. MEDIUM: digest flagged quiet-bypass/late creation, unbounded dedupe keys. LOW/INFO: source key timestamp, lease size, decision read breadth, staging secrets, digest repeat load. |
| `architecture-reviewer` | FAIL | BLOCKING: volatile advisory dedupe identity. HIGH: malformed optional Telegram config stopped whole worker; API carried Telegram config. MEDIUM: held rows marked digested before digest delivery, digest hour could violate quiet hours, worker received table-wide decisions SELECT, API-19/DAT-33 integration record absent, staging deactivation/smoke incomplete. `F-08/F-09/F-10` LOW/INFO. |
| `security-auditor` | PASS WITH CONDITIONS | SEC-001 MEDIUM lease shorter than worst-case batch could duplicate-send. LOW: 429 did not defer rest of batch, decisions SELECT too broad, rationale/summary sent externally, redirects followed, body-read timeout mislabeled, `code` log key redacted. No critical/high vulnerability or secret leak. |
| `database-reviewer` | PASS WITH CONDITIONS | F-DB-001 MEDIUM unbounded dedupe keys could poison batch; F-DB-002 MEDIUM worker SELECT on decisions too broad. LOW: alert content mutable by worker, attempts cap/lease fencing edge, missing migration constraint tests. |
| `test-reviewer` | PASS WITH CONDITIONS | H-01 HIGH DB bounds/constraints/transition tests missing; M-01-M-05 degraded source, workflow staging test, sanitised log assertions, config pairing/malformed tests, adapter timeout/bounds tests; LOW/INFO coverage gaps. |
| `devops-platform-engineer` | FAIL | DEV-01 HIGH optional Telegram config not preflighted and malformed values could stop shared worker with green deploy. MEDIUM DEV-02 stale Fly secrets/partial pair silent, DEV-03 claim-job failure swallowed/no health, DEV-04 lease not fenced/sized and recovery guidance inaccurate. LOW DEV-05/06. |

## 9. Findings and remediation

| Finding | Source | Remediation |
|---|---|---|
| F-01 advisory dedupe used volatile match row id | Code/architecture BLOCKING | Dedupe key now `advisory:<componentId>:<advisoryId>:<installedVersion>:<severity>`; deterministic SHA-256 suffix bounds long keys; test asserts stable key independent of match row id and bounded long keys |
| F-02 quiet hours not enforced at delivery | Code HIGH, security SEC-001/DEV-04 | `claimDeliveries` receives quiet-hours flag and skips non-bypass pending rows while quiet; delivery lease sized from worst-case batch/timeout (`telegramDeliveryLeaseMs`); worker tests cover quiet critical delivery and pending suppression; DB integration test proves quiet claim returns only bypass rows |
| F-03 digest bypassed quiet hours / held folded before delivery | Code MEDIUM, architecture MEDIUM | Digest `bypassQuietHours=false`; digest creation requires `!quietHours`; `insertDigest` no longer folds held rows; `markSent` atomically marks held rows `digested` with `digested_at` only when digest sent; tests verify held remain held after insert and fold only after `markSent` |
| F-04 unbounded dedupe keys poison batch | Code/DB MEDIUM | All generated dedupe keys pass through deterministic `boundedDedupeKey` <=300 chars; long update/source tests added |
| F-05 source key included mutable last success | Code LOW | Source dedupe key now `source:<source>:<status>:<errorCode>`; worker fixture/tests updated |
| F-06 worker lease shorter than batch | Code/security/architecture/devops | Added `telegramDeliveryLeaseMs` formula with min 5 min and batch*(timeout+1s)+60s; worker bootstrap uses it; unit tests assert default and aggressive settings |
| F-07 decisions SELECT too broad | Code/security/architecture/DB MEDIUM | Migration now pending-only policy `using (status = 'pending')` and column-level grant for only alert columns; no rationale/evidence/requester PII; DB assertions verify allowed/denied columns and no write; worker query narrowed |
| F-08 optional config crashed whole worker / API held token | Code/architecture HIGH, devops DEV-01 | Telegram env schema parsed separately only for worker role; malformed/partial/invalid tuning returns disabled defaults without throwing; API config ignores Telegram env; worker condition uses `enabled`; config tests cover unset/token-only/chat-only/malformed/invalid ranges; workflow preflight fails partial/invalid values before Fly mutation |
| F-09 worker could mutate alert content | DB LOW | Worker update privilege narrowed to delivery columns only; transition guard trigger restricts pending/held transitions; `digested_at` added; DB assertions and trigger test |
| F-10 attempts cap / claim edge | DB LOW | Attempts CHECK widened to 0-100 with claim `attempts < 100`; worker dead-letters attempts > configured max; tests cover attempts beyond cap; delivery lease sized; at-least-once duplicate documented |
| F-11 held/digest state auditability | Architecture MEDIUM | Added `digested_at`, CTE-only fold on digest `markSent`, tests for fold and failed/pre-send held state |
| F-12 digest hour quiet-hours conflict | Architecture/security MEDIUM/LOW | Digest creation suppressed while quiet; if configured hour lies inside quiet hours creation defers to quiet end; test at 23:00 WAT proves suppression |
| F-13 decisions worker read breadth | Architecture/security/DB MEDIUM | Column-level pending-only grant/policy; rationale removed from alert content and worker query; negative column assertions |
| F-14 API-19/DAT-33/outbox exception not recorded | Architecture MEDIUM | `ARCHITECTURE.md` module row, founder alerting exception/API-19 integration record and §9.11 outbox exception updated; runbook documents data minimisation/exit path |
| F-15 staging secret lifecycle/deactivation/smoke | Architecture MEDIUM, devops DEV-02/DEV-06 | Workflow preflight fails partial pair and validates syntax/ranges; runbook designates GitHub staging secrets authoritative, documents deactivation via Fly unset, rotation, worker log/SQL verification and actual lease formula; workflow warns stale Fly secrets need runbook removal |
| F-16 claimJob failure swallowed | DevOps DEV-03 | `runOnce` wraps `claimJob` in try/catch, logs stable `engineering.telegram_claim_failed`/`engineering_alert_claim_failed` without raw error and returns; test covers rejecting claimJob |
| F-17 free-text rationale/summary sent externally | Architecture/security LOW | Removed rationale and advisory summary from Telegram message content/payload/query; architecture/runbook document metadata-only minimisation |
| F-18 redirects followed | Security SEC-005 LOW | Adapter sets `redirect: "error"`; test asserts fetch init |
| F-19 body-read timeout mislabeled | Security SEC-006 LOW | Timeout/AbortError during body read maps to `telegram_timeout`; adapter test covers stream error |
| F-20 log `code` redacted by logger | Security SEC-007 INFO | Worker log field renamed `errorCode`; tests assert stable errorCode and no raw provider/token text |
| F-21 rate-limit batch continued | Security SEC-002 LOW | Worker stops processing remaining claimed deliveries after `telegram_rate_limited`; test proves only first send attempted |
| F-22 DB constraint/bounds tests missing | Test H-01, DB F-DB-005 | Added `test:db` assertions for dedupe/title/body/payload/attempts/type/shape constraints, transition trigger, pending-only policy, alert trigger, column-level grants and denied columns |
| F-23 workflow staging untested | Test M-02 | `ci-pipeline.test.ts` asserts preflight pair/syntax guards, worker-only Telegram staging and production absence |
| F-24 degraded source untested | Test M-01 | Worker fixture and repository integration now include degraded `npm_registry` source and assert mapping/key/severity |
| F-25 sanitised log assertions weak | Test M-03 | Worker tests use realistic provider/token strings and assert logs/markFailed contain only stable codes, not raw error/token |
| F-26 config pairing/malformed tests incomplete | Test M-04 | Config test covers token-only, chat-only, malformed token, invalid chat, invalid tuning, blank token, API role non-exposure |
| F-27 adapter timeout/bounds test gaps | Test M-05 | Adapter test asserts AbortSignal, `redirect: "error"`, body-read timeout mapping and exact maximum message accepted |
| F-28 dev-only advisory not tested | Test L-04 | Repository integration seeds critical advisory on development-only component and asserts exclusion |
| F-29 digest repeat load / candidate truncation / state dead-code Lows | Code/Architecture LOW/INFO | Recorded as non-blocking LOW/INFO residuals; no correctness or security impact under current bounded inventory defaults; accepted for founder completion decision |

## 10. Second independent review

Pending on the remediation revision.

## 11. Final verification gate

Focused developer checks pass after remediation; full verification and second independent reviews pending.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | R-01-R-08 implemented within scope | Implementation and remediation in branch |
| DoD-02 | Targeted/full checks and DB migrations pass | Focused checks and `test:db`/`test:worker` pass; full gate pending |
| DoD-03 | Independent specialist reviews recorded and findings resolved | Initial reviews recorded; remediation committed; second reviews pending |
| DoD-04 | Founder completion approval | Pending |

## 13. Outstanding issues

- Second independent reviews and full verification pending.
- Non-blocking LOW/INFO residuals: repeated digest snapshot queries after digest exists, candidate caps (500/500/200) without a truncation signal, unused `UnconfiguredTelegramClient` production path, at-least-once duplicate delivery after a crash, stale pending advisory delivery if withdrawn before send.
- Staging activation requires founder/operator to supply the real dedicated bot token and chat ID; production activation remains separately authorised.
- No Control Portal alert-management UI is included in Phase 3.
- Retention periods remain `[OPEN]`; no automatic deletion.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (Phase 3 direction and configuration decisions 27 December 2026) |
| Approval scope | Phase 3 founder Telegram alerting |
| Task status | `REQUIRES_REVIEW` |
| Next authorised action | Second independent specialist review, remediation if needed, full verification and founder completion decision |
