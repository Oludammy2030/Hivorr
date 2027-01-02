# HSI Phase 2 - Operations Runbook

## Scope

Phase 2 is the deterministic Hivorr Security Intelligence (HSI) telemetry and
evidence foundation. It creates the `security` schema and module with:

- `security.events`: bounded, minimised, append-only security event observations.
- `security.evidence`: immutable private-R2 evidence metadata with SHA-256,
  classification, retention class, legal-hold flag, scan state and supersede
  history.
- `security.evidence_access`: append-only audit of evidence metadata reads,
  downloads and export attempts.

Phase 2 does **not** implement AI models/providers, `ÌMỌ̀`/`ỌGBỌ́N`/`ÒYE`
execution, agent orchestration, blocking/containment, Control Room UI/Attack
Watch, ORACLE/Telegram changes, GitHub writes, public ingestion or retention
deletion. Retention periods remain `[OPEN]`; legal-hold is a recorded field only
and no purge path exists.

## Internal event ingestion

Approved internal source catalogue: `api`, `worker`, `security_service`,
`admin_audit`, `identity_auth`. External Cloudflare/WAF/provider ingestion is
deferred to a separately approved integration. Phase 2 currently emits
`security_service` events for evidence registration/supersede/access reads; the
other catalogue sources are available for later approved internal producers and
must route through `SecurityService.recordEvent(...)` (not direct table or
function calls) so hashing and minimisation are applied.

There is no public HTTP ingestion endpoint. The database call is
`security.append_event(jsonb)`, executable only by `hivorr_api` and
`hivorr_worker`. Events are deduplicated by SHA-256 `dedupe_fingerprint`:
replaying the same observation returns the existing event id with
`inserted = false`. Raw network identifiers supplied to the service are hashed
with SHA-256 before persistence and never stored; metadata is limited to 16 KB
and rejects credential/secret-like keys (including substring variants such as
`client_secret` or `user_password`), obvious credential values, raw IPv4
addresses and email addresses. Events reject update, delete and truncate.

## Security evidence handling

### Approved content types

Security evidence accepts only the explicit HSI allowlist (the shared ClamAV
worker applies this wider set only to the `security` source; its other sources
keep their existing allowlists):

- `application/pdf`, `image/jpeg`, `image/png`
- `text/plain`, `application/json`
- `application/zip`, `application/gzip`
- `application/octet-stream`

The stored MIME type is normalised to the bare lowercase media type. The
uploaded object's R2 `Content-Type` must equal that bare type; the worker marks a
different stored type terminal `FAILED`.

### Preferred upload flow (signed private R2 PUT)

1. Call `POST /v1/control/security/evidence/upload` (requires
   `admin.security.manage` and configured private R2 storage). The API validates
   the metadata, creates the `security/<yyyymmdd>/<uuid>` key and quarantined
   `PENDING` evidence record, and returns a short-lived (10 minute) private R2
   pre-signed PUT URL plus the exact required headers. The API never handles
   evidence bytes. If private storage is not configured the endpoint fails closed
   with `503 SERVICE_UNAVAILABLE`.
2. PUT the exact bytes to the returned URL with the returned headers and the
   declared SHA-256/size. The existing client-visible verification upload flow
   is not changed by Phase 2.
3. The existing ClamAV evidence-scan worker claims the record through the
   `security` scan source. It verifies object size, content type and the SHA-256
   digest while streaming to the scanner. `CLEAN` moves the record to `active`;
   digest mismatch, an unread/partially consumed stream, `INFECTED` or `FAILED`
   keep it `quarantined` with the terminal verdict shown truthfully. Transient
   scanner/storage failures release with 30-second exponential backoff capped at
   30 minutes. There is no 100-attempt hard ceiling; the worker's configured
   retry budget and 24-hour abandonment window handle exhausted items.

### Manual registration flow

`POST /v1/control/security/evidence` accepts metadata for an object already
placed in the private bucket under a validated `security/` key (with `..` and
`//` rejected), with the same MIME allowlist and a mandatory reason. It follows
the same quarantine/scan/digest-verification path and is intended for approved
out-of-band collection tooling using a least-privilege server-side credential.
Never expose bucket credentials or pre-signed URLs outside the control/session
workflow; there is no public bucket or unauthenticated upload path.

### Immutability, corrections and retention

Originals are immutable: update/delete/truncate guards and immutable-field
checks prevent altering the storage key, file metadata, digest or registered
actor. A correction registers a new clean evidence record and calls
`POST /v1/control/security/evidence/{id}/supersede` with the replacement id and
reason. The original is retained as `superseded`; the replacement carries
`supersedes_id`. The original may be `active` or `quarantined` (including
terminal `FAILED`) so a bad/unsupported capture does not become an unresolvable
dead end, but an already `superseded` record cannot be superseded again. The
replacement must be `active` with `CLEAN` scan state and not already linked as a
superseder.

There is no delete path, no evidence download endpoint and no public or Attack
Watch exposure in Phase 2. `security.evidence.status = 'released'` is reserved
and no transition to it is implemented.

## Access, auditing and capabilities

- `admin.security.read`: read bounded event/evidence metadata; seeded to
  `founder`, `governance_admin`, `auditor`.
- `admin.security.manage`: register/upload evidence and supersede a record with
  a clean replacement; seeded to `founder`, `governance_admin`.
- Both are control-audience only. Forced RLS requires the platform-scoped
  permission; roles without it (and app/staff/partner sessions) see no rows.
  `hivorr_readonly` has no usage or object privilege on `security`.
- Control endpoints are rate-limited per actor and per API process (read bucket
  60/minute, write bucket 30/15 minutes; the shared in-memory limiter is not a
  cross-instance store) and audited in `platform.audit_log` (`security.events_read`,
  `security.evidence_listed`, `security.evidence_accessed`,
  `security.evidence_registered`, `security.evidence_superseded`).
- `GET /v1/control/security/evidence` appends a `metadata_read` row to
  `security.evidence_access` for every returned evidence record;
  `GET /v1/control/security/evidence/{id}` records one for that record. List
  endpoints use bounded `limit` (1-100) with opaque `cursor` continuation and
  return `nextCursor`.
- Pre-signed private PUT does not constrain the uploaded object size; the worker
  rejects an oversized/mismatched object as `FAILED`, but an unreferenced object
  can remain in R2 because Phase 2 has no delete path. Monitor bucket quota and
  use an approved operational cleanup procedure outside Phase 2 if needed.
- Metadata value-level secret/PII rejection is a service responsibility; the
  database CHECK is a key-name backstop and does not scan values.
- Phase 2 exposes no endpoint that lets a client author an access result or
  download/export outcome. Future download/export implementation must record
  those attempts server-side through the restricted definer function. Denied
  requests refused before evidence lookup, and access-audit read endpoints, are
  deferred to the later Control Room phase; no evidence payload or object bytes
  are returned by the Phase 2 API.
- Definer functions bind `p_actor_user_id` to `platform.current_user_id()` and
  re-check the platform permission, so a mismatched actor or missing identity
  fails closed.
- `hivorr_api` has select-only table grants and execute only on the approved
  API definer functions. `hivorr_worker` has no direct table grants and execute
  only on the worker scan functions plus `append_event`.

## Deployment and operational prerequisites

1. **Apply migrations before deploying the API/worker image.** Production uses
   separate manual migration/deploy workflows; run the migration workflow (or
   `pnpm migrations:apply --plan` then apply) first. The repository tolerates the
   new `security` scan source being absent during a rollout window so existing
   evidence sources keep scanning, but the new security endpoints and worker
   scan require `20261229001000_security_create_telemetry_evidence.sql`.
2. **Verify definer ownership after migration** (run read-only as the
   migration/owner role or an authorised operator):
   ```sql
   select p.proname, pg_get_userbyid(p.proowner) as owner
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'security' and p.prosecdef
    order by p.proname;
   ```
   Owners must be `postgres` or `hivorr_migrator` (the roles named in the
   owner-only definer RLS policies). Confirm `security` schema usage is granted
   only to `hivorr_api` and `hivorr_worker`, and no `hivorr_readonly`/`public`
   access exists.
3. **Confirm private R2 storage is configured** in the target environment before
   using the signed upload endpoint; otherwise it fails closed with `503`.
4. **Confirm the ClamAV evidence-scan worker is running.** Staging workflows
   scale the worker to zero after deployment; start it with
   `scripts/staging-start.ps1`. Production worker/scanner start is a manual
   platform step in the release procedure. Evidence stays `quarantined` /
   `PENDING` until a worker claims it.
5. **Verify the scan transition** after registration/upload: `security.evidence`
   should move `PENDING` -> `CLEAN`/`active` (or terminal `FAILED`/`INFECTED`
   with an explanatory `scan_detail`); a digest mismatch is reported as
   `FAILED` with `sha256 digest mismatch` and must not be treated as clean.
6. **Queue fairness limitation:** the shared scan repository claims existing
   sources first and `security` last in each cycle; a sustained backlog in other
   sources could delay security evidence scanning. Phase 2 volume is expected to
   be low; revisit quotas/round-robin if HSI volume grows.

## Phase 3 deterministic defensive controls (HSI-003)

Phase 3 adds the approved internal deterministic rule catalogue and action-decision audit; it does
not add external Cloudflare/WAF/provider calls, credentials, production changes or automated
external blocking. The approved catalogue lives in append-only `security.defensive_rules` (seeded
by migration; managed only by approved forward migrations) and is readable at
`GET /v1/control/security/defense/rules` with `admin.security.read`.

`SecurityService.recordEvent` evaluates the rules deterministically by exact category, optional
exact event type, minimum severity and activation priority; rules with unimplemented non-empty
conditions fail closed. When no rule matches, the event is recorded as default-deny
`defensive_action = none` / `defensive_result = not_applicable`; caller-supplied non-observed
actions/results are ignored. A matched directive updates the event's `defensive_action` and appends
one deduplicated row to `security.defensive_actions` (unique per event/rule/action), including
`observed` matches so approval-required rules are durably visible in `/defense/actions`. Event dedupe
fingerprints are based on the observation fields and intentionally exclude the rule-derived
action/result so a future catalogue change cannot create a duplicate event for the same observation.
The action target is the hashed network identifier when present, otherwise a SHA-256 hash of the
actor id, otherwise `system`; raw network identifiers and secrets are never stored. Internal
evidence-lifecycle events use the same evaluation/append helper.

**Truthfulness and approval semantics:** all seeded rules are `requires_approval = true` because
Phase 3 has no approved enforcement adapter. Non-observed directives (`rejected`, `rate_limited`,
`blocked`, `quarantined`) are recorded with `result = unknown` (never `success`/`failure`);
`observed` directives record `not_applicable`. Database constraints and
`security.record_defensive_action` enforce the same action/result pairing, verify the rule matches
the referenced event's category/event type/minimum severity with empty conditions, require hashed
targets for network/actor targets, reject secret-like metadata keys and bound reason/correlation/
metadata lengths. Reading actions at `GET /v1/control/security/defense/actions` (bounded
`limit`/`cursor`/`ruleKey`, audited, capability-gated) reports these truthful states and never
implies that an external block occurred. Existing capability checks and evidence quarantine remain
their own independently enforced controls.

Operational notes: `security.defensive_rules` and `security.defensive_actions` are append-only
(update/delete/truncate guards); the catalogue is migration-managed (max 100 rules read by the API)
and future rule changes require a new forward migration (for example a higher-priority replacement
rule; no in-place edits because the catalogue is append-only). `hivorr_api` has select-only table
access plus approved definer functions `security.get_defensive_rules()` and
`security.record_defensive_action(...)`; the worker has execute-only on those same internal
ingestion functions and no table access (retained for the approved internal ingestion trust model,
same as `security.append_event`); `hivorr_readonly` has no access. These internal definer functions
(including `security.get_event_defense_state(uuid)` for idempotent duplicate read-back) are
intentionally callable by the trusted server/worker roles without actor capability because
`recordEvent` runs inside ingestion transactions; the user-facing API still enforces
`admin.security.read` and table RLS. No new configuration or secret is required. Apply migration
`20261229001200_security_add_defensive_controls.sql` before deploying API/worker code that calls the
new functions; the new read endpoints return errors if the tables/functions are absent.

**Pre-migration legacy-row preflight (Phase 2 environments):** Phase 2 permitted `observed`/`none`
events with `success`/`failure`/`unknown` results. The Phase 3 migration adds
`events_defensive_action_result_check` as `NOT VALID`, so legacy rows are not rewritten and new
events are validated immediately. Before applying in any environment with existing `security.events`
data, run this read-only check and record the count:

```sql
select count(*) as legacy_nonconforming_events
  from security.events
 where not (
   (defensive_action in ('none', 'observed')
     and (defensive_result is null or defensive_result = 'not_applicable'))
   or
   (defensive_action in ('rejected', 'rate_limited', 'blocked', 'quarantined')
     and defensive_result = 'unknown')
 );
```

If the count is non-zero, preserve the append-only rows and escalate for an explicitly approved
legacy-row remediation/validation decision before merge or production rollout; do not delete or
rewrite append-only audit rows automatically. Also note that `security.events` dedupe fingerprints
now exclude rule-derived defensive action/result; a replay of an observation recorded before the
upgrade can insert one duplicate event once (no data loss). Future external enforcement (for example
Cloudflare/WAF or a shared rate-limit store) requires a separate founder/vendor/credential decision,
approved adapter, staging verification and update to this runbook; do not represent the current
`unknown` results as enforced blocks.

## Phase 4 ỌGBỌ́N investigation capability foundation (HSI-004)

Phase 4 establishes the deterministic foundation for the `ỌGBỌ́N` (`ogbon`) primary security
investigator. **No external AI provider/model, credential, prompt execution or live investigation
execution is enabled.** The `server/src/integrations/ai` seam injects `UnconfiguredAiProvider`,
which truthfully reports `configured=false`/`executionAvailable=false` and fails closed with
`AiProviderUnavailableError`; no new configuration keys or secrets are required or added.

- `security.investigation_runs` registers `ogbon` runs linked to existing `security.events`, active
  `CLEAN` `security.evidence` and optional `admin.cases` using `POST
  /v1/control/security/investigations` (`admin.security.investigate`, founder/governance_admin).
  Provider state is recorded truthfully as `not_configured` until a separately approved provider
  adapter exists. Run registration fields are immutable; status moves to `report_submitted` only
  through validated report submission.
- `security.investigation_reports` stores immutable validated report versions submitted through
  `POST /v1/control/security/investigations/{id}/reports` (`admin.security.investigate`). Reports
  require top-level evidence references from the run's active clean evidence and separated fields:
  executive summary, facts (each citing evidence), hypotheses (confidence + at least one evidence
  ref), unknowns, attacker assessment (assessed objective/target, likely technique,
  access/data-retrieval support, confidence, unknowns), defensive assessment, impact, root cause,
  remediation recommendations, outstanding questions and conclusion. Secret-like keys, credential
  values, raw IPv4 addresses and email addresses are rejected at the service and DB boundaries
  (best-effort pattern backstop; IPv6/other PII patterns are not exhaustively detected). Corrections
  create a new version with `supersedes_id`; earlier versions are retained append-only. Each report
  stores a canonical SHA-256 `report_digest`; the DB recomputes/compares the canonical digest and
  rejects mismatch. Re-submitting an identical report digest returns the existing version
  idempotently without creating a duplicate version. Operational convention: grant
  `admin.security.investigate` together with `admin.security.read` (seeded together for
  founder/governance_admin); the service pre-checks and read RLS policies require
  `admin.security.read`, so a custom investigate-only grant can write but cannot list/read through
  the service.
- `admin.security.read` permits bounded, audited reads: `GET /v1/control/security/investigations`
  (`limit`/`cursor`/`status`), `GET .../{id}`, `GET .../{id}/reports`. Run views include the
  read-only tool policy: `security.events.read`, `security.evidence.metadata.read`,
  `security.defense.read`. Registration/report request schemas are strict and reject tool overrides
  or extra fields.
- Definer functions `security.register_investigation_run` and `security.submit_investigation_report`
  enforce actor identity (`platform.current_user_id()`), `admin.security.investigate`, evidence/event
  existence and active-clean state, core report structure, report evidence subset/linkage, canonical
  digest recomputation/comparison, secret-key/value/raw-IPv4/email backstops, provider-state
  truthfulness (`not_configured` only in Phase 4) and idempotent duplicate report digest handling;
  the API service writes `platform.audit_log` audit entries and security events. `hivorr_api` has
  select-only table grants plus execute on these functions and on the pure
  `security.investigation_report_digest(jsonb)` helper; `hivorr_worker` and `hivorr_readonly` have
  no table/function access to investigation objects (the internal `security.canonical_jsonb(jsonb)`
  helper is revoked from public and reached only through the digest helper); forced RLS and guard
  triggers apply. Report corrections (new versions with `supersedes_id`) work across separate
  transactions; the run status transitions once to `report_submitted` and later versions leave the
  run row unchanged.
- Apply migration `20261230000400_security_add_investigation_foundation.sql` before deploying code
  using the new endpoints. The provider seam remains fail-closed; before live provider use the seam
  must accept bounded/minimised evidence context (not raw identifiers or database access) and keep
  output as untrusted data through the same deterministic validation. Any future live provider
  adapter, model/data-processing approval, quota/cost controls, agent orchestration, OYE review
  (Phase 5), ORACLE notification (Phase 8), GitHub remediation writes (Phase 7) or Control Room UI
  (Phase 9) requires separate founder approval and implementation. Untrusted AI output must always
  pass the structured report validation and deterministic workflow before storage/action; no AI
  output may execute tools or change permissions.

## Phase 5 ÒYE independent review foundation (HSI-005)

Phase 5 establishes the deterministic independent review foundation for the `ÒYE` (`oye`) reviewer
identity. **No external AI provider/model, credential, prompt execution or live reviewer execution is
enabled.** Reviews are appended as immutable records; the primary report and evidence are never
modified by review.

- `security.investigation_reviews` stores append-only immutable reviews linked to the latest
  validated `security.investigation_reports` version and the run. Each record has `reviewer_identity
  = 'oye'`, exact `decision` (`ACCEPTED`, `NEEDS REVISION`, `REJECTED`), structured `review` JSON,
  `evidence_refs`, canonical SHA-256 `review_digest`, deterministic `escalation_required`, bounded
  `review_round` 1–3, `submitted_by` and `submitted_at`. Forced RLS, least-privilege grants and
  update/delete/truncate guards apply. A trigger on `security.investigation_reports` blocks further
  report versions after a terminal review decision.
- Structured review content: summary, attacker-assessment review
  (`validated`/`challenged`/`insufficient_evidence`, commentary, evidence refs), validated findings,
  challenged conclusions, missing evidence, unsupported conclusions, additional risks, remediation
  assessment, required corrections, residual risks and evidence references. Unknown/extra
  instruction-like keys are rejected at the service and DB boundaries. Secret-like keys, credential
  values, raw IPv4 addresses, email addresses and JWT-like values are rejected at the service and DB
  boundaries (best-effort pattern backstop; IPv6/other PII patterns are not exhaustively detected).
  The stored `evidence_refs` equals the review's top-level `evidenceRefs` set exactly (no duplicates
  or extras) and nested references must be included in that set; the canonical digest covers the
  review JSON including that evidence set.
- Decision and cycle rules: `ACCEPTED` requires no required corrections; `NEEDS REVISION` requires at
  least one; `REJECTED` is terminal and sets escalation; `ACCEPTED`/`REJECTED` are terminal for the
  run (no further review and no further report version); a `NEEDS REVISION` at round 3 sets
  escalation and no round 4 is accepted; each new round must target a newer report version than the
  previously reviewed version (stale report versions rejected). The database function sets escalation
  deterministically and rejects invalid transitions. The 3-round bound is the Phase 5 foundation
  default recorded for founder completion approval.
- Separation of duties: the reviewer actor must differ from the report submitter
  (`security_oye_review_self_approval_forbidden`) and from the investigation run registrant
  (`security_oye_review_registrant_forbidden`); the service and DB enforce both. The reviewer has
  read-only access to original evidence references and cannot edit the primary report/evidence.
- Definer function `security.submit_oye_review(...)` enforces actor-bound
  `admin.security.review` and `admin.security.read`, active clean run evidence subset, exact
  evidence set/nested linkage, key-allowlisted strict structure,
  sensitive-value guards, canonical digest verification via `security.oye_review_digest(jsonb)`
  (execute granted to `hivorr_api` only) and round/terminal/revision rules. `admin.security.review`
  is seeded to founder and governance_admin only (`admin.security.read` is also held by auditor);
  the review endpoints are therefore operationally limited to holder roles with both capabilities.
  `hivorr_api` has select-only table grants plus execute on these functions; `hivorr_worker` and
  `hivorr_readonly` have no access to investigation review objects; forced RLS and guard triggers
  apply.
- Control-only API: `GET /v1/control/security/investigations/{id}/reviews` (`admin.security.read`,
  audited) and `POST /v1/control/security/investigations/{id}/reviews` (requires both
  `admin.security.review` and `admin.security.read`, rate-limited, audited; body contains `reportId`
  and `review`).
- Apply migration `20261230000700_security_add_oye_review_foundation.sql` before deploying code
  using the new endpoints. Live reviewer model/provider configuration, workflow/orchestration
  (Phase 6+), ORACLE notification (Phase 8), GitHub remediation writes (Phase 7) and Control Room UI
  (Phase 9) require separate founder approval and implementation. No review record authorises
  automated production action or tool execution; human/founder review remains required for
  unresolved disagreement, rejection or exhausted cycles.

## Phase 6 deterministic workflow and incident lifecycle (HSI-006)

Phase 6 establishes the deterministic security incident lifecycle state machine; it does not add
an AI provider/model call, prompt execution, live OG BON/OYE/ORACLE invocation, notification,
GitHub write, Control UI or blocking action. Incidents and transitions are internal audited records
only.

- `security.incidents` is security-owned and may optionally link an `admin.cases` case, security
  events, active clean evidence and an investigation run. `classification_candidate` and
  `severity_candidate` are explicit candidates; validated values are stored separately and can be
  recorded only through an actor holding `admin.security.workflow`. Generic `admin.cases` closure
  cannot close a security incident.
- `security.workflow_transitions` is append-only immutable history. Every accepted transition
  appends exactly one row containing from/to state, actor, reason, linked report/review references,
  optional verification reference, validation result, correlation id and timestamp. Creation
  appends the initial `NULL -> DETECTED` transition.
- States and allowed transitions: `DETECTED -> EVIDENCE_PRESERVED -> INVESTIGATION_INITIATED ->
  PRIMARY_INVESTIGATION_COMPLETED -> INDEPENDENT_REVIEW_INITIATED ->` (`REVIEW_ACCEPTED |
  REVIEW_NEEDS_REVISION | REVIEW_REJECTED`). `REVIEW_NEEDS_REVISION` may return to
  `INVESTIGATION_INITIATED` only while the 3-round review bound remains, otherwise escalation is
  required; `REVIEW_REJECTED` only allows `ESCALATED_TO_HUMAN`. `REVIEW_ACCEPTED` allows
  `REMEDIATION_INITIATED` or (with verification reference) `INCIDENT_RESOLVED`.
  `ESCALATED_TO_HUMAN` allows human-authorised `INVESTIGATION_INITIATED`, `REMEDIATION_INITIATED`,
  `INCIDENT_RESOLVED` or `INCIDENT_CLOSED` (resolution/closure require a verification reference).
  `REMEDIATION_INITIATED -> REMEDIATION_VERIFIED` and `REMEDIATION_VERIFIED -> INCIDENT_RESOLVED`
  require a verification reference; `INCIDENT_RESOLVED -> INCIDENT_CLOSED` requires authorisation
  and a verification reference; `INCIDENT_CLOSED -> REOPENED` increments the cycle and preserves all
  prior history; `REOPENED -> INVESTIGATION_INITIATED` starts the next traceable cycle and
  requires a fresh investigation run distinct from the prior cycle (as does
  `ESCALATED_TO_HUMAN -> INVESTIGATION_INITIATED`). Evidence references may be bound/replaced while
  preserving evidence or entering investigation only when the supplied evidence is active and
  clean; once investigation starts, evidence references are fixed.
- Review binding is deterministic: `PRIMARY_INVESTIGATION_COMPLETED` requires the latest validated
  report version for the run; `INDEPENDENT_REVIEW_INITIATED -> REVIEW_*` requires the latest OYE
  review and its decision must match the target state exactly; manual override is rejected.
  Bound-cycle enforcement uses the existing Phase 5 review records; no second counter can diverge.
- Capabilities: manual incident/workflow actions (create, evidence preservation, assignment,
  escalation handling, remediation, closure, reopen, validated fields) require
  `admin.security.workflow` and `admin.security.read`; report completion requires
  `admin.security.investigate` and `admin.security.read`; review-decision transitions require
  `admin.security.review` and `admin.security.read`. `admin.security.workflow` is seeded to founder
  and governance_admin only. `hivorr_api` has select-only table grants plus execute on the approved
  definer functions; `hivorr_worker` and `hivorr_readonly` have no access to incident/workflow
  objects; forced RLS and immutability/truncate guards apply. As in Phases 2-5, the trusted
  migration/owner role (`postgres`/`hivorr_migrator`) is the database administration trust boundary:
  placing a state mutation without a transition row requires that owner role and is not reachable
  through the API or worker roles. Single-actor closure/reopen and verification independence follow
  the founder-approved Phase 6 defaults: remediation verification requires an actor distinct from
  remediation initiation, while closure/reopen requires an authorised `admin.security.workflow`
  actor (no dual-control requirement was approved).
- Control-only API: `GET /v1/control/security/incidents` (`admin.security.read`),
  `POST /v1/control/security/incidents` (`admin.security.workflow` plus read),
  `GET /v1/control/security/incidents/{id}` (`admin.security.read`),
  `GET /v1/control/security/incidents/{id}/transitions` (`admin.security.read`) and
  `POST /v1/control/security/incidents/{id}/transitions` (one of workflow/investigate/review plus
  read, with the exact capability determined by the transition). All reads/writes are audited,
  writes are rate-limited and no endpoint returns evidence payloads.
- Apply migration `20270101000300_security_add_workflow_foundation.sql` before deploying code using
  the new endpoints. Staging auto-applies migrations on merge to `staging`; production uses
  `migrate-production.yml` with `release_sha` set to the merged `main` release commit,
  `confirmation=APPLY_PRODUCTION_MIGRATIONS` and `expected_pending` listing exactly the pending
  release migrations (including `20270101000300_security_add_workflow_foundation`, ordered after
  `20270101000200_platform_add_ai_foundation`). Do not include already-applied migrations in `expected_pending`.
- Post-deploy staging/production probe (read-only as migration/owner operator; staging runs
  `node scripts/probe-security-workflow.mjs` automatically after migration verification in the
  Staging Fly deployment workflow, and the script can be run manually with a read-only owner
  `DATABASE_URL` for production):
  - `security.create_incident` and `security.transition_incident`: `prosecdef = true`, owner in
    (`postgres`, `hivorr_migrator`), and `proconfig` includes a pinned `search_path=`.
  - Owners of `security.incidents`, `security.workflow_transitions` and the guard/reject functions
    `security.guard_incident_update`, `security.reject_incidents_truncate`,
    `security.guard_workflow_transitions_immutable`, `security.reject_workflow_transitions_truncate`
    must be `postgres` or `hivorr_migrator`; confirm triggers `security_incidents_guard`,
    `security_incidents_no_truncate`, `security_workflow_transitions_immutable`,
    `security_workflow_transitions_no_truncate` are enabled, both tables force RLS, and the
    `incidents_select_api`/`workflow_transitions_select_api` policies reference
    `admin.security.read`.
  - `admin.permissions`/`admin.role_permissions` contain `admin.security.workflow` for `founder`
    and `governance_admin` only; `hivorr_api` has select/execute grants and `hivorr_worker`/
    `hivorr_readonly` have none for the new tables/functions.
  - Migration history verifies the applied count includes the Phase 6 migration.
  Notifications (Phase 8), GitHub remediation writes (Phase 7), Control Room UI (Phase 9) and live
  AI invocation remain separately founder-approved and unimplemented. If an API rollback is needed
  after migration apply, revert code only; do not manually drop the new tables/functions or delete
  seeded capability rows.

## Phase 7 GitHub remediation issue integration (HSI-007)

Phase 7 adds durable, deterministic GitHub remediation issue requests for incidents with an
`ACCEPTED` OYE review. It does not add code/PR/merge/deploy/security-settings writes, issue
editing/closing/comments, AI calls, notifications, UI, blocking actions or production credential
changes.

- `security.remediation_issue_requests` stores an idempotent request linked to an eligible incident
  (`REVIEW_ACCEPTED`, `REMEDIATION_INITIATED`, `REMEDIATION_VERIFIED`, `INCIDENT_RESOLVED`,
  `INCIDENT_CLOSED`) and its accepted report/review, with a deterministic screened title/body,
  SHA-256 payload digest, hidden dedupe marker, status (`pending`, `claimed`, `created`,
  `linked_existing`, `failed`), attempts, error code and GitHub issue number/url when created.
  `security.remediation_issue_attempts` is append-only immutable attempt history.
- Payloads are built server-side from the validated report/review; request bodies cannot supply
  arbitrary title/body/repository or token. Payloads are bounded and screened for secrets, raw IPv4,
  email and bearer/JWT-style values at service and database boundaries. Issue labels are restricted
  to `security-remediation`; repository is fixed from configuration.
- New capability `admin.security.remediation` (founder and governance_admin only) plus
  `admin.security.read` is required to request or retry; reads require `admin.security.read`.
  Control-only audited/rate-limited endpoints:
  `POST/GET /v1/control/security/incidents/{id}/remediation-issues`,
  `GET /v1/control/security/remediation-issues/{issueId}` and
  `POST /v1/control/security/remediation-issues/{issueId}/retry`.
- The security remediation worker processes requests asynchronously with leases (`SKIP LOCKED`,
  one request per lease), search-before-create dedupe via the hidden marker, bounded automatic
  retries/backoff (attempts 1-5; expired leases count as failed attempts) and explicit manual retry
  for failed requests below the attempt cap (each manual retry allows one additional bounded
  attempt). Every attempt/result is recorded as an immutable attempt row and security event;
  failures remain visible and never alter incident state; GitHub issue closure never closes an
  incident. The labelled-issue fallback lookup after an indexed-search miss checks at most five
  pages (up to 500) of `security-remediation` issues; ensure the `security-remediation` label exists
  in the repository during credential provisioning, and revisit pagination if labelled issue volume
  grows beyond that bound. The worker lease budget covers the worst-case search + five fallback
  pages + create path. Screening is deterministic pattern-based defence, not a general DLP
  guarantee; confirm repository visibility/PII expectations before credential activation.
- The worker is disabled/fail-closed unless separate worker-only config keys
  `SECURITY_GITHUB_REPOSITORY` and `SECURITY_GITHUB_TOKEN` are set (`SECURITY_GITHUB_POLL_INTERVAL_MS`,
  `SECURITY_GITHUB_REQUEST_TIMEOUT_MS` optional). The token must be a dedicated least-privilege
  GitHub credential scoped to `Oludammy2030/Hivorr` with minimum `issues: write` + `metadata: read`;
  never reuse `ENGINEERING_GITHUB_TOKEN` or founder tokens. Credential issuance/activation in
  staging/production is a separate founder/operator step; production rollout requires separate
  approval.
- Apply migration `20270102000100_security_add_github_remediation_foundation.sql` before deploying
  code that uses the new endpoints; staging deploys auto-apply migrations. Post-deploy verify
  definer ownership/search_path, table/attempt owners, enabled triggers, forced RLS,
  `admin.security.remediation` seed roles, API select-only/execute grants and worker only having
  execute on claim/complete functions; confirm the worker logs disabled when the credential is not
  configured.

### Credential provisioning and activation (manual operator step)

The staging/production deploy workflows do not inject `SECURITY_GITHUB_*` automatically. Credential
issuance and activation remain an explicit founder/operator step, worker-only, and never touch the
API app or `ENGINEERING_GITHUB_TOKEN`.

1. Create a dedicated fine-grained GitHub token (or GitHub App installation token equivalent)
   scoped to `Oludammy2030/Hivorr` with only `issues: write` and `metadata: read`.
2. Set the worker-only secrets (staging example; replace app and approval for production):
   ```bash
   fly secrets set --app hivorr-staging-worker --stage \
     SECURITY_GITHUB_REPOSITORY=Oludammy2030/Hivorr \
     SECURITY_GITHUB_TOKEN=<dedicated-token> \
     SECURITY_GITHUB_POLL_INTERVAL_MS=60000 \
     SECURITY_GITHUB_REQUEST_TIMEOUT_MS=10000
   ```
   Do not set these on `hivorr-staging-api`/`hivorr-production-api`; the API role ignores them and
   the token must never reach API responses, logs or database rows.
3. Redeploy/restart only the worker. Staging workflows scale `hivorr-staging-worker` to zero after
   deployment; start it with `scripts/staging-start.ps1` (or `fly scale count 1 --app
   hivorr-staging-worker --yes`) and confirm the worker log does **not** contain
   `worker.security_remediation_disabled`. Production worker/scanner start remains a manual release
   step.

### Post-deploy verification and probe

Run read-only checks as the migration/owner role (or an authorised operator):

```sql
-- Definer functions are approved owners with locked search_path.
select p.proname, pg_get_userbyid(p.proowner) as owner, p.proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'security'
   and p.proname in ('request_remediation_issue', 'request_remediation_issue_retry',
                     'claim_remediation_issue_requests', 'complete_remediation_issue_attempt'
                     )
 order by p.proname;

-- Forced RLS and enabled remediation triggers.
select relname, relrowsecurity, relforcerowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'security'
   and relname in ('remediation_issue_requests', 'remediation_issue_attempts');
select tgname, tgenabled
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'security'
   and c.relname in ('remediation_issue_requests', 'remediation_issue_attempts')
 order by tgname;

-- Capability seeded to founder/governance_admin only.
select r.key from admin.role_permissions rp
  join admin.roles r on r.id = rp.role_id
 where rp.permission_key = 'admin.security.remediation';
```

Confirm `hivorr_api` has select-only table access plus execute on request/retry functions,
`hivorr_worker` has execute only on claim/complete functions (plus `append_event`) and no direct
table grants, `hivorr_readonly`/`public` have no remediation grants, and a newly inserted event
`security.remediation_issue_*` appears after a worker attempt. Confirm the worker logs disabled
when the credential is not configured.

### Disable and rollback

- **Disable GitHub writes immediately:** scale the worker to zero (`fly scale count 0 --app
  hivorr-staging-worker --yes`) or remove the secrets (`fly secrets unset --app
  hivorr-staging-worker --stage SECURITY_GITHUB_REPOSITORY SECURITY_GITHUB_TOKEN
  SECURITY_GITHUB_POLL_INTERVAL_MS SECURITY_GITHUB_REQUEST_TIMEOUT_MS`) and restart the worker.
  The worker is fail-closed and will log `worker.security_remediation_disabled`; existing requests
  remain in their durable state and no GitHub call is made.
- **Rollback API/code:** the migration is additive. Rolling API/worker code back leaves new tables
  and functions unused; do not drop or truncate remediation tables/attempts (immutable audit
  history). Restore the previous release image if needed and keep the migration applied; a future
  forward migration handles any schema correction.
- **Do not delete `security.remediation_issue_requests` or `security.remediation_issue_attempts`
  rows** to clear failures; record manual retry/audit instead. Revoke the GitHub token at the
  provider as the last step if the integration is retired.

## Limitations and open items

- Retention values, deletion policy, legal-hold release procedure and
  hash-chain/signed manifest tamper evidence remain `[OPEN]`/future approved
  phases.
- No external telemetry-provider or SIEM integration is active; API-19 / DAT-33
  integration record is documented in `ARCHITECTURE.md` §9.2.
- Phase 2 adds no production activation, credentials, staging secret changes or
  provider account changes. Production use requires the normal founder approval
  and staged rollout.
