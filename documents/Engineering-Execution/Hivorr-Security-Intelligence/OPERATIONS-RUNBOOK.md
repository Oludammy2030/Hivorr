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
deferred to a separately approved integration.

Server code calls `SecurityService.recordEvent(...)`; there is no public HTTP
ingestion endpoint. The database call is
`security.append_event(jsonb)`, executable only by `hivorr_api` and
`hivorr_worker`. Events are deduplicated by SHA-256 `dedupe_fingerprint`:
replaying the same observation returns the existing event id with
`inserted = false`. Raw network identifiers supplied to the service are hashed
with SHA-256 before persistence; metadata containing credential/secret keys or
obvious secret values is rejected. Events reject update, delete and truncate.

## Security evidence handling

1. Upload the object to the existing private R2 bucket under a `security/`
   key prefix. The bucket/credentials stay environment-local and are never
   exposed to clients.
2. Register metadata through `POST /v1/control/security/evidence` (requires
   `admin.security.manage`). Provide the `security/` storage key, file name,
   MIME type, bounded size, SHA-256 digest, classification, optional retention
   class (`unset` default, `standard`, `extended`), legal-hold flag, optional
   source event/case reference and a reason.
3. New evidence starts `quarantined` with `scan_state = PENDING`. The existing
   ClamAV evidence-scan worker claims the `security` source through
   worker-only definer functions. `CLEAN` moves the record to `active`;
   `INFECTED`/`FAILED` remain quarantined; transient scanner failures release
   with 30-second exponential backoff capped at 30 minutes.
4. Originals are immutable. A correction registers a new clean evidence record
   and calls `POST /v1/control/security/evidence/{id}/supersede` with the
   replacement id and reason. The original is retained with status `superseded`
   and the replacement carries `supersedes_id`.
5. There is no delete path, no evidence download endpoint and no public or
   Attack Watch exposure in Phase 2. Metadata reads are audited in
   `platform.audit_log`; `GET /v1/control/security/evidence/{id}` also appends a
   `metadata_read` row to `security.evidence_access`. Future download/export
   actions must record their attempts through
   `POST /v1/control/security/evidence/{id}/access` or an approved successor
   design before exposing any signed URL.

## Access and capabilities

- `admin.security.read`: read bounded event/evidence metadata and record
  evidence access; seeded to `founder`, `governance_admin`, `auditor`.
- `admin.security.manage`: register evidence and supersede an active record
  with a clean replacement; seeded to `founder`, `governance_admin`.
- Both are control-audience only. Forced RLS requires the platform-scoped
  permission; roles without it (and app/staff/partner sessions) see no rows.
- `hivorr_readonly` has no usage or object privilege on `security`.
- `hivorr_api` has select-only table grants and execute only on the approved
  API definer functions. `hivorr_worker` has no direct table grants and execute
  only on the worker scan functions plus `append_event`.
- Verify definer ownership in each deployed environment, as with the other
  modules: the migration role (`hivorr_migrator`/`postgres`) must own the
  functions and satisfy the owner-only definer policies under forced RLS.

## Limitations and open items

- Retention values, deletion policy, legal-hold release procedure and
  hash-chain/signed manifest tamper evidence remain `[OPEN]`/future approved
  phases. `security.evidence.status = 'released'` is reserved and no transition
  to it is implemented.
- No external telemetry-provider or SIEM integration is active; API-19 / DAT-33
  integration record is documented in `ARCHITECTURE.md` §9.2.
- Phase 2 adds no production activation, credentials, staging secret changes or
  provider account changes. The migration and worker scan source are exercised
  by disposable-database tests; production use requires the normal founder
  approval and staged rollout.
