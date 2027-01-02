# HSI-007 - Phase 7 GitHub remediation issue integration foundation

| Field | Value |
|---|---|
| **Task ID** | `HSI-007` |
| **Task title** | Phase 7 - Deterministic GitHub remediation issue integration for validated security findings |
| **Programme** | Hivorr Security Intelligence (HSI) |
| **Status** | **COMPLETED - founder approved work package/parameters P-01 to P-10 (`FOUNDER-HSI-007-2027-01-02`) and explicit completion incl. residual M-01 acceptance (`FOUNDER-HSI-007-COMPLETION-2027-01-02`) on 2 January 2027; merged/evidence recorded in PR and execution record.** |
| **Date** | 2 January 2027 |
| **Priority** | High |
| **GOV-09 class** | `[REVIEW]` - forward migration, external write integration, least-privilege credential, immutable issue-intent/result records, capability and audit controls |
| **Risk level** | High - external GitHub write scope; least-privilege credentials; duplicate or incorrect issue creation; payload data leakage; incident/GitHub state isolation; worker retries and idempotency |
| **Execution order** | Phase 7 of 11 (follows completed and merged HSI-002, HSI-003, HSI-004, HSI-005 and HSI-006; Phase 8 and later remain separately authorised) |
| **Governing documents** | `PHASE-1-ARCHITECTURE-ASSESSMENT.md` Sections 16-19, `ARCHITECTURE.md` (HSI module), `OPERATIONS-RUNBOOK.md` (Phase 6 workflow), `Database-Migration-and-Supabase-Data-API-Rules.md`, `ENGINEERING_SECURITY_AND_TECHNICAL_STANDARDS.md`, `OWASP_APPLICATION_SECURITY_STANDARD.md`, `SEQUENTIAL_PHASE_EXECUTION_PROTOCOL.md` |
| **Selected specialists** | `code-reviewer` (mandatory), `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer` |
| **Not selected** | `ai-systems-reviewer` - Phase 7 adds no AI provider/model call, prompt, tool execution or agent orchestration. It consumes already validated Phase 4/5/6 records through deterministic templates. Any task adding live AI invocation/autonomous finding generation must select it. |

## 1. Objective

Establish a deterministic Phase 7 foundation that turns validated, accepted security findings
(from the HSI incident/report/review workflow) into bounded GitHub remediation issues, using a
dedicated least-privilege credential, durable issue-request/result records, duplicate prevention,
visible failure handling and full auditability. GitHub tracks remediation only: it is not given
authority over the Hivorr incident lifecycle, code, pull requests, deployments or security
settings, and closing a GitHub issue never closes or advances a security incident.

**No external AI provider/model call, credential, prompt execution, agent orchestration,
ORACLE/Telegram notification, Control Room UI/Attack Watch, automated code change/PR/merge/deploy,
security-settings change, blocking action, retention deletion or production change is included.**

## 2. Background

- HSI-002/003/004/005/006 are complete and merged on `staging`: security events/evidence/defensive
  rules, registered OGBON investigation runs and immutable validated reports, immutable OYE
  independent reviews, and deterministic incident workflow/transition history with capability-
  gated control APIs.
- Phase 6 provides `security.incidents` and append-only `security.workflow_transitions`; validated
  review decisions are deterministic and an `ACCEPTED` review is required before remediation
  transitions. Phase 7 consumes these records read-only; it does not duplicate the incident state
  machine and does not alter Phase 4/5/6 records.
- Existing `server/src/integrations/github` is a fixed-origin (`https://api.github.com`) **read-only**
  GET adapter for Engineering Update Management release evidence with its own
  `ENGINEERING_GITHUB_TOKEN` worker-only read token. Phase 7 must not reuse that read token for
  write access or expand its permissions.
- Phase 1 assessment Section 19 proposes the GitHub integration boundary, credential, payload,
  deduplication, linking and failure-handling design; this brief turns those proposals into
  approval parameters.

## 3. Phase 7 foundation parameters (require founder approval before implementation)

| # | Parameter | Proposed default | Founder decision required |
|---|---|---|---|
| P-01 | Issue creation eligibility | Only a validated remediation finding linked to an incident that has a terminal `ACCEPTED` OYE review (and latest validated report/review binding); incident must be in `REVIEW_ACCEPTED`, `REMEDIATION_INITIATED`, `REMEDIATION_VERIFIED`, `INCIDENT_RESOLVED` or `INCIDENT_CLOSED` (not before review acceptance and not from speculative/unreviewed output). One issue request per incident/report/review finding set unless a founder-approved retry/dedupe rule applies. | Confirm eligibility states and whether one issue per incident or per selected validated finding. |
| P-02 | Durable issue request/result model | New security-owned tables (proposed `security.remediation_issue_requests` and append-only `security.remediation_issue_attempts`, or equivalent): request identity, incident/report/review links, deterministic payload digest/title/body snapshot, dedupe key, status (`pending`, `claimed`, `created`, `linked_existing`, `failed`), GitHub issue number/url if created, attempts, error code, requested_by, timestamps. Requests/attempts are append-only audit records with forced RLS and least-privilege grants. | Confirm table design/names and whether attempts are separate table or embedded. |
| P-03 | GitHub write adapter | New fixed-origin `https://api.github.com` GitHub remediation adapter, separate from Engineering release-evidence adapter. Operations limited to issue search/dedupe and issue creation; no issue editing/closing/comments, no PR/code/branch/merge/deploy/repo-settings API. Repository fixed to the configured Hivorr repository (`Oludammy2030/Hivorr`) and never request-supplied. | Confirm create/search-only scope (no issue updates/comments) and repository scope. |
| P-04 | Credential | Dedicated worker-only credential separate from `ENGINEERING_GITHUB_TOKEN` and founder tokens, configured through new fail-closed secret/config keys (proposed `SECURITY_GITHUB_REPOSITORY`, `SECURITY_GITHUB_TOKEN` or a GitHub App installation equivalent), minimum `issues: write` + `metadata: read`, scoped only to `Oludammy2030/Hivorr`, never logged/persisted/exposed to clients. Phase 7 implementation adds the config contract/adapter fail-closed path; credential issuance/activation in staging/production is a separate founder/operator step. | Confirm credential type (fine-grained PAT vs GitHub App), config key names and whether only fail-closed wiring is in scope. |
| P-05 | Capability and API | New capability proposed `admin.security.remediation` seeded to founder and governance_admin only, required together with `admin.security.read` for requesting issues and retrying failed requests. Control-only audited, rate-limited endpoints proposed: `POST /v1/control/security/incidents/{id}/remediation-issues`, `GET /v1/control/security/incidents/{id}/remediation-issues`, `POST /v1/control/security/remediation-issues/{issueId}/retry`, and `GET /v1/control/security/remediation-issues/{issueId}`. Reads use `admin.security.read`; issue creation/retry uses the new capability plus read. | Confirm capability name, endpoints, and whether retry is a separate explicit action. |
| P-06 | Payload/template safety | Deterministic server-side template derived from the accepted incident/report/review: bounded title, component, problem summary, evidence references/summaries without raw evidence payloads, remediation recommendation, acceptance criteria, required tests, severity/priority. Strict key allowlist, bounded lengths and sensitive-value screening (no credentials, raw network identifiers, email addresses, PII, customer data or exploit payloads). Request cannot supply arbitrary title/body overrides. Include a hidden machine marker for dedupe/linking (e.g. incident/report/review reference) and approved labels. | Confirm deterministic template fields/labels and whether any controlled structured override (e.g. component) is allowed. |
| P-07 | Worker/queue execution | Durable issue requests are processed asynchronously by a security remediation worker using existing PostgreSQL lease/claim/retry patterns (or existing worker lifecycle), not inside a request DB transaction. Bounded attempts with backoff; claim/lease prevents duplicate concurrent creation; search/dedupe before create closes crash/response-loss duplication risk. Worker disabled/fail-closed when credential is not configured. | Confirm worker approach (new security worker loop vs extending existing worker) and retry limit/backoff defaults. |
| P-08 | Failure handling and incident isolation | Failed/lost GitHub calls record a failed attempt and visible error code without erasing request/evidence; bounded automatic retries plus explicit manual retry; no incident state change, blocking action or silent success on failure. GitHub issue closure does not close or advance an incident; incident remediation state remains controlled only by Phase 6 workflow/capability rules. | Confirm retry limits and that GitHub state never drives Hivorr incident transitions. |
| P-09 | Dedupe and linking | Before creation, search existing repository issues for the hidden incident/report/review marker/dedupe key; if a matching issue exists, record `linked_existing` with URL/number instead of creating a duplicate. Store issue URL/number on immutable request/result records and expose through audited reads. No automatic update/comment on existing issues in Phase 7. | Confirm existing-issue linking policy and no-update boundary. |
| P-10 | Scope and rollout | No Control Room UI, no ORACLE/Telegram notification, no GitHub merge/PR/code/deploy/security settings, no retention deletion, no production changes. Apply migration and configure worker credential only in approved staging first; production rollout remains separately founder-approved. | Confirm Phase 7 internal foundation scope and staging-first rollout condition. |

**Founder approval:** `FOUNDER-HSI-007-2027-01-02`, recorded 2 January 2027. The founder approved
this work package and parameters P-01 to P-10 (proposed defaults) and authorised implementation on
branch `feat/hsi-phase-7-github-remediation`. Founder completion approval is still required before
HSI-007 is marked `COMPLETED` or merged to `staging`.

## 4. Proposed scope

### 4.1 Included

- Forward migration (next free timestamp after the implementation baseline) adding:
  - `security.remediation_issue_requests` (or approved equivalent): immutable issue intent record
    linked to `security.incidents`/`security.investigation_reports`/`security.investigation_reviews`,
    deterministic payload snapshot/digest, dedupe key, status, GitHub issue reference/url, attempt
    count, requester, timestamps, forced RLS and least-privilege grants.
  - `security.remediation_issue_attempts` (or approved equivalent): append-only attempt/result
    history with bounded error code/detail, timestamps, worker/actor correlation, immutable
    update/delete/truncate guards.
  - Actor-bound definer function(s) for creating issue requests and appending worker attempt
    results, enforcing capability/target eligibility/dedupe/status transitions and no update to
    unrelated fields; worker execution uses restricted grants/lease pattern and cannot mutate
    incident workflow records.
  - New `admin.security.remediation` capability seeded to founder and governance_admin only.
- Pure deterministic payload/template builder and semantic/sensitive-value validation in
  `server/src/modules/security/remediation.ts` (or equivalent).
- GitHub remediation adapter in `server/src/integrations/github/` (fixed origin, separate interface
  from release evidence client; fail-closed `UnconfiguredGitHubRemediationClient` when credential or
  repository is absent; bounded responses, sanitised errors, timeout/redirect refusal consistent
  with existing adapters).
- Service/controller/contracts/OpenAPI/client for the approved control-only endpoints, audit and
  rate limiting; issue requests and attempts emit audit/security events without evading text
  payloads/secrets.
- Worker loop/handler with lease/claim and bounded retry/backoff, dedupe search-before-create,
  result recording and failure visibility; no incident state mutation.
- Tests: template/payload strictness and secret/PII screening; eligibility/review binding;
  dedupe/link existing vs create; duplicate-avoidance on retry/crash; failure/retry/exhaustion
  visibility; capability/companion/RLS/grants/immutability; GitHub adapter fixed-origin/no
  redirect/least-privilege method/bounded-response tests; controller gating/rate-limit/audit;
  OpenAPI/contracts/capability tests; DB migration assertions and schema baseline.
- Documentation updates: `ARCHITECTURE.md` HSI section/API-19/DAT-33, `OPERATIONS-RUNBOOK.md`
  Phase 7 (credential setup, worker state, failure/retry/runbook, post-deploy probe),
  `IDENTITY-REGISTRY.md` if needed, execution record `HSI-007.md`, task status.

### 4.2 Excluded

No external AI provider/model call or prompt execution; no automated code generation, repository
write, branch/PR creation, review/merge, deployment, environment/secret or security-settings API; no
PR comments or existing-issue editing/closing; no issue-body arbitrary input/override; no ORACLE/
Telegram notification (Phase 8); no Control Room UI/Attack Watch (Phase 9); no automated blocking/
firewall/WAF action; no retention deletion or legal-hold release; no production credential/secret
creation or production change in implementation; no Phase 8+ work.

## 5. Dependencies

- **Task dependencies:** HSI-002 through HSI-006 merged on `staging`; Phase 7 branch rebased on
  current `staging` with migration timestamp allocated after existing migrations.
- **Decisions:** Section 3 parameters P-01 to P-10 require explicit founder approval.
- **Evidence rule:** dependency satisfaction is evidenced by merged PRs/commits and linked
  migration/schema baseline, not status sentences.
- **Operational pre-conditions:** staging credential (separate least-privilege GitHub token/app) must
  be provisioned by founder/operator only after implementation approval; production remains
  separately approved; post-deploy ownership/grant/worker-config probe follows HSI runbook patterns.

## 6. Proposed API surface (control-only; exact shape to be design-reviewed)

All endpoints control-only; reads require `admin.security.read`; writes require
`admin.security.remediation` plus `admin.security.read`; all reads/writes audited and writes
rate-limited; strict request bodies; no request-supplied repository/URL/token/arbitrary body.

- `POST /v1/control/security/incidents/{id}/remediation-issues` - create a deterministic issue
  request from the accepted incident/report/review; optional bounded structured selection only if
  approved in P-06.
- `GET /v1/control/security/incidents/{id}/remediation-issues` - bounded/cursor list of issue
  requests and linked GitHub issue references/status for the incident.
- `GET /v1/control/security/remediation-issues/{issueId}` - one request with attempt history and
  visible failure state.
- `POST /v1/control/security/remediation-issues/{issueId}/retry` - explicit bounded retry for a
  failed request, preserving prior attempts and audit.
- No endpoint closes/edits GitHub issues, changes incident state, executes code, creates PRs,
  sends notifications, downloads evidence or exposes credentials.

## 7. Existing components and reusability

| Component | Use or reason not reused |
|---|---|
| `security.incidents` / `workflow_transitions` / reports / reviews | Read-only source of eligibility, binding and deterministic issue payload; do not mutate Phase 4/5/6 records. |
| `server/src/integrations/github/github.adapter.ts` | Reuse fixed-origin/fetch/redirect/timeout/bounded-response patterns and tests; do not extend the release-evidence client with write methods or reuse its read token. |
| `security.service.ts`, `security.controller.ts`, contracts/OpenAPI/rate limiter | Reuse control-only patterns, strict schemas, audit/event emission, error mapping; add separate remediation module/service methods. |
| Worker/lease/outbox patterns (`worker` job leases, platform outbox) | Reuse proven bounded claim/retry/backoff/audit patterns where suitable; no agent orchestration stack. |
| `admin` capability/role seeding/RLS/grant patterns | Seed new capability to founder/governance_admin only with least-privilege DB grants. |
| `platform.audit_log` and HSI audit/events | Audit every request/attempt/result; do not log credentials or full sensitive payloads. |

## 8. Expected affected files

- New forward migration for remediation issue tables/functions/capability and tests; schema baseline
  regeneration.
- `server/src/modules/security/` (remediation template/validation, service methods), controller,
  contracts/schemas, OpenAPI operations, generated client/OpenAPI.
- `server/src/integrations/github/` remediation adapter (separate from release evidence client) and
  config integration/fail-closed default.
- Worker handler/loop and startup/config wiring; configuration contract if new keys approved.
- Tests (unit/service/controller/adapter/worker/DB/contracts/OpenAPI/workspace capabilities).
- Documentation updates listed in Section 4.1 and execution record `HSI-007.md`.

## 9. Acceptance criteria

- Issue requests can only be created for an incident with the approved validated accepted-review
  eligibility and exact report/review binding; invalid/stale/unaccepted targets fail closed with
  deterministic errors.
- Deterministic payload builder produces bounded, screened, repository-fixed issue content with no
  secrets/PII/raw evidence/arbitrary override; failures never create partial/duplicate issues.
- Worker processes requests asynchronously with lease/retry/backoff and search-before-create dedupe;
  created/linked issue number/URL and every attempt/failure are visible and audited; no incident
  state changes from GitHub calls or issue state.
- New capability/companion read, RLS, grants, immutability and worker restrictions are verified at
  controller/service/DB boundaries; adapter refuses unconfigured credential and all non-allowlisted
  GitHub operations/origins/redirects.
- No AI provider call, ORACLE/Telegram notification, UI, blocking action, retention deletion, code/
  PR/merge/deploy/security-settings write or production change exists in the diff except the
  approved fixed-origin issues create/search adapter and config fail-closed path.
- Targeted tests, DB tests, OpenAPI/contract checks and full verification pass; documentation and
  execution record updated.

## 10. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Approved parameters P-01 to P-10 implemented within Phase 7 scope | Approved parameter record and execution record/diff |
| DoD-02 | Unit/adapter/worker/controller/DB/contract/OpenAPI and full verification pass (targeted/full scope recorded) | Command output and execution record |
| DoD-03 | Independent specialists (`code-reviewer`, `architecture-reviewer`, `security-auditor`, `database-reviewer`, `test-reviewer`, `devops-platform-engineer`) complete initial, second and final reviews; no unresolved `BLOCKING`/`CRITICAL`/`HIGH`; `MEDIUM` corrected or founder-accepted with rationale; confirmed defect fixes have fail-before/pass-after regression evidence | Review reports bound to final revision, dispositions and regression evidence |
| DoD-04 | Execution record, specialist assignment/verdicts, condition dispositions, final verification, tracker/task status and explicit founder completion approval recorded before `COMPLETED`/merge | Links and approval reference |

## 11. Testing and verification requirements

- Strict payload/template tests: bounded fields, deterministic output, secret/PII/raw-network
  screening, no arbitrary title/body/repository override, accepted-review/report eligibility and
  stale binding rejection.
- Adapter tests: fixed origin only, no redirects, allowed HTTP methods/paths only, bounded response
  parsing, error sanitisation/no token echo, fail-closed unconfigured client; no issue
  edit/close/comment/PR/merge/deploy methods exist.
- Worker/durable tests: claim/lease serialisation, dedupe search-before-create, simulated
  timeout/rate-limit/auth failure/response loss, bounded retry/backoff, no duplicate issue on
  retry, status/error visibility, no incident mutation.
- DB tests: table constraints, RLS, grants, definer functions, append-only attempts, immutability,
  capability seed, eligibility/dedupe uniqueness, migration assertions.
- Controller/service tests: capability/companion checks, strict contract rejection, rate limit,
  audit/event metadata, error mapping, pagination/ordering.
- Verification: `pnpm format`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm lint:migrations`,
  `pnpm typecheck`, targeted tests, `pnpm test:db` on fresh PostgreSQL 17, schema baseline,
  OpenAPI generate/check/diff, full `pnpm verify`; record actual results/skips/flakes honestly.

## 12. Security and regression considerations

- **External write authority:** only issue create/search via dedicated least-privilege credential;
  no code/PR/merge/deploy/settings write; token worker-only/secret, never logged or returned.
- **Data leakage:** issue body must not contain credentials, raw evidence payloads, PII, customer
  data or exploit detail beyond approved bounded summaries; strict screening at service and DB;
  audit events minimised.
- **Integrity/idempotency:** durable request/attempt records, search-before-create dedupe,
  lease/claim concurrency, bounded retries, no duplicate issues, no silent success on failure, no
  incident state change from GitHub state.
- **Abuse/failure cases:** forged incident/review ids, stale report/review, replayed requests,
  duplicate/parallel requests, malicious request fields, credential unconfigured/revoked, GitHub
  rate limit/outage, response loss after create, issue already exists, worker crash/restart,
  partial failure and audit/rollback boundaries.
- **Rollback/rollout:** additive migration; credential issuance/activation separate founder/operator
  step; fail-closed when unconfigured; staging before production; production rollout separately
  approved and probed.

## 13. Independent specialist review requirements

- `code-reviewer`: mandatory end-to-end diff review (template validation, adapter, worker, service/
  controller, DB functions, tests).
- `architecture-reviewer`: design vs Phase 1 Section 19, adapter boundary separation from
  Engineering release evidence, worker/durable queue reuse, dependency and rollback architecture.
- `security-auditor`: external write scope/least-privilege credential, payload leakage, SSRF/origin/
  redirect controls, capability/authz, dedupe/retry abuse and incident/GitHub state isolation.
- `database-reviewer`: migration, constraints, RLS, grants, definer functions, append-only attempts,
  lease/claim concurrency, idempotency and schema baseline.
- `test-reviewer`: template/adapter/worker/controller/DB test adequacy, failure/retry/dedupe
  negatives, regression evidence.
- `devops-platform-engineer`: configuration/secret contract, worker startup/deployment, staging/
  production credential and rollout/ownership probes.
- `ai-systems-reviewer` not selected: no AI provider/model/prompt/orchestration path is in scope;
  any later live AI generation/invocation task must select it.
- Follow sequential protocol: implementation, verification, independent reviews, remediation,
  second reviews and founder completion approval before `COMPLETED`/merge.

## 14. Current status

| Field | Value |
|---|---|
| **Status** | `COMPLETED` - implementation, verification, remediation, final specialist reviews, founder completion approval (`FOUNDER-HSI-007-COMPLETION-2027-01-02`) and merge authorised (final revision `4a11907`, base `b6c3f36`) |
| **Execution date** | 2 January 2027 |
| **Execution record** | `execution-records/HSI-007.md` (final revision `4a11907`, base `b6c3f36`) |
| **Specialist review completion** | complete - initial, remediation, final and final-confirmation rounds |
| **Specialist verdicts** | `code-reviewer` PASS; `architecture-reviewer` PASS; `database-reviewer` PASS; `test-reviewer` PASS; `security-auditor` PASS WITH CONDITIONS; `devops-platform-engineer` PASS WITH CONDITIONS |
| **Conditions / dispositions** | All code/test/DB/documented conditions remediated or dispositioned; rebase-integration confirmation completed at `4a11907` (staging async shared rate limiter awaited; migration `20270102000200` after staging `20270102000100`). Security residual M-01 accepted by founder; operational pre-credential staging checks remain. See `HSI-007.md` Sections 4-5. |
| **Accepted residual risks** | M-01 pattern-based screening accepted by founder (`FOUNDER-HSI-007-COMPLETION-2027-01-02`); LOW/informational residuals recorded in `HSI-007.md` Section 5 |
| **Founder approval** | work package/parameters P-01 to P-10 approved 2 January 2027 (`FOUNDER-HSI-007-2027-01-02`); explicit founder completion approval and M-01 acceptance recorded 2 January 2027 (`FOUNDER-HSI-007-COMPLETION-2027-01-02`) |
| **Blocked by** | none |
| **Notes** | Final branch revision `ef34b2b` (rebased code revision `4a11907`); PR #539 merged to `staging` as `2dd9c26`; staging deployed with migration `20270102000200` verified 155/155, API healthy at release SHA and Phase 6 workflow probe passed. No GitHub credential created/activated; Phase 7 worker remains fail-closed until separate credential provisioning. Production rollout of HSI-006 and Phase 8/9 remain separately authorised. |
