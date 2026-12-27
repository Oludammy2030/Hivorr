# EP-UPD-005 - Phase 3 founder Telegram alerting

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-UPD-005` |
| **Task title** | Phase 3 founder Telegram alerting |
| **Parent programme** | Engineering Update Management - Phase 3 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` - new outbound external notification path, schema/RLS/grants, worker scheduling and configuration secrets |
| **Risk level** | High - sends engineering governance and security observations to an external Telegram bot |
| **Execution order** | After `EP-UPD-001`-`EP-UPD-004` |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer` |
| **Selection rationale** | New schema/RLS/worker path requires code, architecture, database and security review; outbound Telegram delivery, secret configuration and staging activation require DevOps review; no Control Portal UI, financial, AI runtime or business-policy change is included, so `ui-ux-product-experience-specialist`, `financial-systems-reviewer`, `ai-systems-reviewer` and `business-domain-reviewer` are not required. |

## 2. Objective

Implement the founder-approved Phase 3 Telegram alerting for Engineering Update Management using a dedicated founder-owned bot. The worker reads engineering observations and pending decision requests, records durable bounded alert/digest records in `engineering.telegram_alerts`, and delivers them only when the bot token and chat ID are configured through environment secrets. Delivery is disabled while unconfigured; production activation remains a separate founder/ops decision.

Founder phase decisions recorded 27 December 2026 (question answers during Phase 3 direction):

- Alert categories: all four - active critical/high advisories, newly observed updates, pending engineering decision requests, and degraded/failed source health.
- Quiet hours: 22:00-07:00 Africa/Lagos (WAT), with critical advisory bypass.
- Delivery style: immediate concise alerts plus one daily digest; held non-critical alerts are included in the next digest.
- Configuration: environment-secret configuration, delivery disabled until token and chat ID are set; staging smoke testing first, production separately authorised.

## 3. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Provide a dedicated Telegram Bot API client configured only by environment secrets; unset token/chat ID leaves delivery disabled; tokens are never logged, returned, persisted or exposed to client code. | D-UPD-05, founder config decision |
| R-02 | Detect and enqueue the four approved alert categories: active critical/high advisories for current staging/production installations, newly observed updates, pending engineering decision requests and degraded/failed source health. | Founder category decision |
| R-03 | Apply 22:00-07:00 WAT quiet hours: critical advisories bypass; other alerts during quiet hours are held and included in the next digest rather than sent individually. | Founder quiet-hours decision |
| R-04 | Produce one daily digest per Africa/Lagos calendar day at the configured digest hour (default 07:00 WAT), summarising current open counts and held items. | Founder delivery-style decision |
| R-05 | Persist bounded, immutable-deduplicated alert/digest and delivery state in `engineering.telegram_alerts` under forced RLS and least-privilege grants; lease-backed worker delivery with bounded retries, failures, message IDs and no delete authority. | Database rules |
| R-06 | Add no installation, deployment, approval-decision, GitHub promotion or automated change authority. Alerts are informational observations only. | Phase 3 scope |
| R-07 | Document environment configuration, staging activation prerequisites and manual delivery verification in the operations runbook; update founder decisions and task/execution records. | Governance |
| R-08 | Add API/DB/worker/config/security tests covering disabled mode, all categories, quiet-hours bypass/held behaviour, digest idempotence, retries/failures, sanitised errors, RLS/grants and job lease claim. | Engineering standards |

## 4. Scope and exclusions

Included: migration `supabase/migrations/20261227000200_engineering_add_telegram_alerts.sql`, Telegram client adapter, engineering alert repository/worker, worker bootstrap/config, configuration contract/`.env.example`, database assertions, unit/integration tests, schema baseline, operations runbook and programme records.

Excluded: production Telegram activation or secret provisioning, Telegram webhook/inbound commands, Control Portal alert-management UI, changes to approval decisions, automated update/install/deploy, GitHub release integration (Phase 4), dependency upgrades, retention deletion policy, AI runtime and production changes.

## 5. Dependencies

Completed `EP-UPD-001`-`EP-UPD-004`; existing `engineering` schema and monitoring worker; founder-owned Telegram bot credentials to be supplied separately by the founder through deployment secrets; staging worker runtime.

## 6. Affected files

New: `supabase/migrations/20261227000200_engineering_add_telegram_alerts.sql`, `server/src/integrations/telegram/*`, `server/src/worker/engineering-telegram-{repository,worker}.ts`, tests for adapter/worker/repository.

Modified: `server/src/config.ts`, `server/src/worker.ts`, `package.json`, `.github/workflows/deploy-fly-staging.yml`, `config/configuration-contract.json`, `.env.example`, `supabase/schema-baseline.txt`, `scripts/test-db-migrations.mjs`, `documents/Engineering-Execution/Engineering-Update-Management/OPERATIONS-RUNBOOK.md`, `Founder-Decisions.md`, `README.md`, task/execution records.

## 7. Acceptance criteria

- Unconfigured token/chat ID prevents worker delivery and makes no Telegram network call.
- With configuration, all four categories are detected idempotently and delivered via the existing outbox-free engineering alert worker with lease protection.
- Critical advisories bypass quiet hours; non-critical quiet-hour alerts are held, not sent, and appear in the next daily digest.
- One digest per local day is created at/after 07:00 WAT and includes held items; repeated runs do not duplicate alerts or digests.
- Delivery retries are bounded; failures record stable error codes without token/body leakage; no API/worker/readonly role can delete alert rows.
- RLS, grants, job lease extension, schema baseline, configuration contract, tests and runbook are updated.
- Full checks pass and independent specialist reviews have no unresolved BLOCKING/CRITICAL/HIGH/MEDIUM findings.

## 8. Definition of Done

| # | Condition | Evidence |
|---|---|---|
| DoD-01 | R-01-R-08 implemented within scope | Execution record |
| DoD-02 | Targeted/full checks and DB migrations pass | Execution record |
| DoD-03 | Independent specialist reviews recorded and findings resolved | Execution record |
| DoD-04 | Explicit founder completion approval recorded | Execution record |

## 9. Security and regression considerations

The bot token is a secret read only by the worker config; it is never logged, stored in the database, included in error messages or sent to client bundles. Alert bodies contain bounded engineering observations/governance metadata only. Telegram delivery is outbound to the fixed `https://api.telegram.org` origin with a bounded response read, timeout and no user-controlled destination URL. Alert rows are worker-owned write state with forced RLS and no delete grant; the worker job uses a new `engineering_alerts` lease key. No existing outbox, approval, financial, identity or AI behaviour is changed.
