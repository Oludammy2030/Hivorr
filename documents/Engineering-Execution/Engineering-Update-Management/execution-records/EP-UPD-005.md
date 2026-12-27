# EP-UPD-005 - Execution Record

| Field | Value |
|---|---|
| **Task** | `EP-UPD-005` - Phase 3 founder Telegram alerting |
| **Programme** | Engineering Update Management - Phase 3 |
| **Execution date** | 27 December 2026 |
| **Executed by** | Main agent (Engineering Lead / Primary Developer) |
| **Final revision** | Branch `feat/ep-upd-005-telegram-alerts`; implementation committed for first independent review |
| **Current / final status** | `REQUIRES_REVIEW` - implementation and focused developer checks complete; independent specialist review pending |
| **Founder approval status** | Phase 3 direction authorised 27 December 2026 ("continue phase 3"); configuration decisions recorded; completion approval pending |

## 1. Implementation summary

Implemented the founder-approved Phase 3 Telegram alerting path:

- Migration `20261227000200_engineering_add_telegram_alerts.sql`: extends `engineering.job_leases` with `engineering_alerts`; adds forced-RLS `engineering.telegram_alerts` with dedupe key, bounded title/body/payload, severity, quiet-hours bypass, delivery status shape, attempts, retry/sent timestamps, Telegram message id and stable error code; worker select/insert/update policies and API read-only capability policy; migration-owner definer policy; worker gains read-only SELECT on `engineering.decisions` (no write) to detect pending decision requests; no delete grants for any runtime role.
- Telegram integration `server/src/integrations/telegram/telegram.adapter.ts`: fixed `https://api.telegram.org/bot<token>/sendMessage` origin, validated token/chat format, 4096-char message cap, timeout, 64 KB bounded response read, stable error codes, no token/body/provider error leakage; unconfigured client refuses send.
- Worker `server/src/worker/engineering-telegram-repository.ts` and `engineering-telegram-worker.ts`: lease-protected `engineering_alerts` job; reads active critical/high advisories for current staging/production installations, semver update candidates, pending decisions and degraded/failed source health; deduplicates via stable keys; quiet-hours handling (22:00-07:00 Africa/Lagos) with critical-advisory bypass and non-critical `held`; one daily digest per local day at/after configured hour (default 07:00 WAT) folding held alerts into `digested`; leased delivery claims, bounded retries/exponential backoff, Telegram 429 `retry_after`, `sent`/`failed` recording, 200/10 item bounds and stable log events.
- Config `server/src/config.ts`, `config/configuration-contract.json`, `.env.example`: `ENGINEERING_TELEGRAM_BOT_TOKEN` and `ENGINEERING_TELEGRAM_CHAT_ID` optional paired secrets (delivery disabled until both set), poll/timeout/attempt/quiet/digest settings; worker starts the alert worker only when configured and logs disabled state otherwise.
- Staging workflow `.github/workflows/deploy-fly-staging.yml`: optionally stages Telegram secrets and tuning values on `hivorr-staging-worker` only when both secrets exist; production workflow untouched.
- Operations runbook documents categories, quiet hours, digest, secret configuration, staging activation, SQL delivery-state inspection and failure codes. Founder decisions/README updated; schema baseline regenerated (130 migrations); worker DB test script includes the new integration test with file parallelism disabled.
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
| Modified | `supabase/schema-baseline.txt`, `scripts/test-db-migrations.mjs`, `tests/server-config.test.ts` |
| Modified docs | `documents/Engineering-Execution/Engineering-Update-Management/{OPERATIONS-RUNBOOK,Founder-Decisions,README}.md`, task/execution records |

## 3. Security, architecture and regression considerations

- Bot token and chat id are optional environment secrets read only by worker config; they are never logged, persisted in the database, exposed in errors or referenced by client source. Config requires the pair and validates safe token/chat syntax.
- Alert delivery contacts only the fixed Telegram Bot API origin; response reads are capped at 64 KB, requests time out, and errors expose stable codes only (`telegram_http_failed`, `telegram_rate_limited`, `telegram_timeout`, `telegram_network_failed`, `telegram_response_invalid`, `telegram_response_too_large`, `telegram_message_too_long`, `telegram_delivery_failed`).
- `engineering.telegram_alerts` forces RLS; API has SELECT only; worker has select/insert/update only; readonly/API/worker cannot delete. Worker receives read-only SELECT on `engineering.decisions` for pending-decision alerts, with no write authority.
- Alert payloads/bodies are bounded and contain governance/engineering observations only. Dedupe unique constraints and upsert conflict handling make repeated worker runs idempotent.
- Quiet-hours scheduling uses `Africa/Lagos` fixed WAT; critical advisories bypass; other quiet-hour alerts remain `held` and are folded into the daily digest, which is marked `digested`.
- The existing outbox, approval engine, financial, identity, AI and GitHub/deployment paths are unchanged. Staging workflow only stages optional secrets to the staging worker when present; production remains separate.

## 4. Audit-readiness impact note

Adds durable `engineering.telegram_alerts` delivery records (dedupe key, bounded payload, status, attempts, timestamps, message id, stable error code) and job lease history for `engineering_alerts`. No automatic deletion or retention decision is introduced; alert records are retained with engineering records pending approved retention periods. External messages are informational only.

## 5. Specialist selection and assignments

| Specialist | Required | Assignment | First verdict | Second verdict |
|---|---|---|---|---|
| `code-reviewer` | Yes - mandatory | Workflow, adapter, worker, tests and scope | Pending | Pending |
| `architecture-reviewer` | Yes | Worker/integration/schema boundaries and alert model | Pending | Pending |
| `security-auditor` | Yes | Secret handling, outbound request safety, RLS/grants, no authority creep | Pending | Pending |
| `database-reviewer` | Yes | Migration, constraints, RLS, grants, lease, baseline | Pending | Pending |
| `test-reviewer` | Yes | Config/worker/adapter/DB/security test evidence | Pending | Pending |
| `devops-platform-engineer` | Yes | Worker runtime, env-secret activation, staging runbook | Pending | Pending |

## 6. Tests and checks

| Check | Command | Result |
|---|---|---|
| Migration / DB suite | `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/postgres pnpm test:db` | Pass - 130 migrations; 11 engineering tables forced RLS, 11 API/definer policies, alert table grants, `engineering_alerts` lease key |
| Worker integration | `pnpm test:worker` against freshly migrated DB | Pass - 4 files / 26 tests including job lease, all four candidate categories, quiet-hours held/pending, digest idempotence/folding, delivery lease/sent/retry/dead-letter |
| Adapter/worker/config tests | targeted Vitest suite | Pass - 66 tests (adapter, worker, server config, contract, CI pipeline) |
| Engineering/config suite | targeted Vitest suite | Pass - 13 files passed / 2 DB suites skipped without env, 118 passed |
| Typecheck | `pnpm typecheck` | Pass |
| Lint / boundaries | `pnpm lint`, `pnpm lint:boundaries` | Pass |
| Config contract | `pnpm config:check` | Pass - 90 keys, 21 secrets |
| Migration lint | `pnpm lint:migrations` | Pass - 130 migrations |
| Schema baseline | disposable DB apply + snapshot | Regenerated - 130 migrations |

Full repository verification gate and independent review checks remain before completion.

## 7. Git status

Branch `feat/ep-upd-005-telegram-alerts`, based on `staging` at `8a26e10`; implementation commit pending; no push/PR/merge for Phase 3.

## 8. Initial independent specialist reports

Pending review requests.

## 9. Findings and remediation

Pending.

## 10. Second independent review

Pending.

## 11. Final verification gate

Pending after independent review remediation.

## 12. DoD verification

| # | Condition | Result |
|---|---|---|
| DoD-01 | R-01-R-08 implemented within scope | Implementation in branch |
| DoD-02 | Targeted/full checks and DB migrations pass | Focused checks pass; full gate pending |
| DoD-03 | Independent specialist reviews recorded and findings resolved | Pending |
| DoD-04 | Founder completion approval | Pending |

## 13. Outstanding issues

- Independent reviews and full verification pending.
- Staging activation requires founder/operator to supply the real dedicated bot token and chat ID; production activation remains separately authorised.
- No Control Portal alert-management UI is included in Phase 3.
- Retention periods remain `[OPEN]`; no automatic deletion.

## 14. Founder approval and completion

| Field | Value |
|---|---|
| Founder approval status | `PENDING` completion approval (Phase 3 direction and configuration decisions 27 December 2026) |
| Approval scope | Phase 3 founder Telegram alerting |
| Task status | `REQUIRES_REVIEW` |
| Next authorised action | Independent specialist review, remediation, final verification and founder completion decision |
