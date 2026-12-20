# EP-02 Verification review detail - pre-implementation impact note and threat analysis

| Field | Value |
|---|---|
| **Change** | Control-portal verification review detail: capability-gated read of case, applicant, submission and evidence metadata, a short-lived audited signed read for clean submitted evidence, and the queue detail panel with decision actions |
| **Date** | 2026-12-20 |
| **Status** | Recorded before implementation on 2026-12-20; local implementation evidence recorded in §3; staging deployment and database/API verification recorded in §4 |
| **Owner** | AI implementation agent (implementation and evidence); founder accountable for scope and acceptance |
| **Branch** | `feature/ep-02-verification-review-detail` (from `staging` `037db4c`) |
| **Rules applied** | Standards §19.2-19.4, §19.6-19.8, §4A; `AUD-13`-`AUD-20`, `AUD-41`-`AUD-43`, `OPS-11`; OWASP `AFS-AUTHZ-01/02/04/05/06/09/10`, `AFS-API-01/02/03/05/07`, `AFS-FILE-04/05/06`, `AFS-LOG-02/03/04`, `AFS-AI-09/10/14/15/19`; `ARCHITECTURE.md` §8, §9.12, §10.13; permission matrix §11; database rules §7 |

## 1. Audit-readiness impact note (standards §19.3, Appendix D.1)

| Field | Content |
| --- | --- |
| Change | Add a capability-gated verification review detail read (`GET /v1/control/verification/{id}`), a capability-gated audited signed evidence read (`GET /v1/control/verification/{id}/evidence/{evidenceId}/read`), safe download response headers in the object-storage presign port, and the control-portal queue detail panel beside applicant and submission information with existing approve / reject / request-information actions. |
| Owner | AI implementation agent for implementation and evidence; founder is accountable for the product decision and acceptance. |
| Requirement classes engaged | **R3** (internal Hivorr standards): permission matrix §11 (`admin.verification.review` authorises verification review and evidence view; the verification officer role is limited to review queue, evidence view and decision within policy); `ARCHITECTURE.md` §8.3 (verification review: evidence access audited, documents served via short-lived signed URLs), §9.12 (private R2 bucket, pre-signed reads), §10.13 (threat model: fake verification documents, malicious uploads, insider admin abuse); database rules §7.2-7.3 (security definer, pinned `search_path`, execute grants); `VISUAL-IDENTITY.md` §7 (approved tokens only); standards §19.4-19.8 (`AUD-19`-`AUD-20`, `AUD-41`-`AUD-43`, `OPS-11`). **R4** (OWASP ASVS / API / File guidance) is adopted only through R3: `AFS-AUTHZ-01/02/04/05/06/09/10`, `AFS-API-01/02/03/05/07`, `AFS-FILE-04/05/06`, `AFS-LOG-02/03/04`. **No R1 statutory or regulatory requirement is asserted.** **No R2 VFD contractual requirement is asserted** (VFD certification remains parked by the founder's 30 November 2026 decision). No R5 item is raised. |
| Data touched | DAT-31 classes: **internal** - case reference, title, status, lane, review status, priority/severity, timestamps, assignee, review decision metadata, evidence scan metadata and hashes; **personal** - applicant legal name, display name, email, phone, locale, timezone, user/account status, email/phone verification timestamps, business trading name, legal name, registration number and jurisdiction; **sensitive personal** - verification lane submission state, requested KYC tier, decision reason and the identity/verification evidence itself (documents remain in the private bucket and are read only through the short-lived signed URL); **secret** - the R2 object key and storage credentials. The object key is resolved inside the database function and is never returned to the browser, logged or written to an audit summary; the signed URL is a bearer credential returned once to the authenticated reviewer and is not logged or audited. **No data leaves the platform** except the reviewer-initiated signed GET of a clean evidence object from Cloudflare R2 to the reviewer's browser, which is the existing processor and flow; no analytics, export, email or third-party recipient is added. |
| Money movement | **None.** The change is read-only: no ledger entry, posting, balance, escrow, limit, payout, deposit or reconciliation row is written or changed, and no ledger invariant is affected. The existing decision endpoints are untouched; the KYC-tier effect of an approved `kyc` lane and its audit behaviour remain as built in `EP-02-015`/`EP-02-070`. |
| Identity and access | Authentication is **unchanged**: control-portal sessions continue through Cloudflare Access + TOTP at the edge and the existing host-only control session cookie inside the API; the `Audience("control")` guard is unchanged. No new capability, grant, role, permission or admin scope is invented; both new endpoints require the existing `admin.verification.review` capability, checked inside the new `security definer` database functions through `admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review')` (SQLSTATE `42501` -> `403`), deny-by-default. The signed-read resolver additionally requires the case to be a `verification_review` case and the evidence to belong to the linked `verification_submission`; non-verification cases, unknown cases, unknown/foreign evidence and manual-case evidence all return the same `404` shape (`P0002`), never revealing whether another object exists. Clean scanning semantics are preserved: only `scan_state = 'CLEAN'` submission evidence can be signed (`PENDING`, `INFECTED` and `FAILED` are refused in both the database function and the service; never presented as verified); the UI offers the read control only for `CLEAN` evidence and labels the other states as not openable. Manual `admin.case_evidence` is shown as read-only metadata (no scan state exists for it) and is never signed from this path. Verification behaviour does not change: decisions still require `admin.verification.review` and the existing dual-control override path is untouched. |
| Third parties | **Cloudflare R2** (existing private evidence bucket and processor): a signed GET is issued for one clean object, with `response-content-type` and `response-content-disposition: attachment` signed into the URL. Data sent: one object key and short-lived signed query parameters from the API to R2; R2 returns the object bytes to the reviewer's browser. Direction: API -> R2 (authorisation) and R2 -> reviewer browser (object bytes). Failure behaviour: if storage is unconfigured the read fails closed with `503` after the capability and object checks; if R2 rejects or is unavailable the browser shows the storage error and no API state changes; the audit row is written in the same database transaction only when a URL is actually issued. Exit path: evidence is already stored in R2 by `EP-02-012`; no new provider or credential is added. No other third party is involved. |
| Audit events | New declared EP-02 action **`verification.review_evidence_read_granted`** (target type `verification_evidence`, authority `capability: admin.verification.review`, reason `not_applicable`, before-summary `not_applicable`), emitted in the same transaction as each successful signed evidence read. `afterSummary` records case id, submission id, lane, document kind, content type, scan state and expiry; it never records the signed URL or object key. Refused reads (unauthorised, not found, non-clean, unconfigured storage) issue no URL and emit no grant audit row. The detail metadata read is not separately audited (consistent with the existing queue and case reads); it returns no object bytes and no object key. Existing decision actions (`verification.approved`, `verification.rejected`, `verification.information_requested`, `verification.override_requested`, `identity.kyc_tier_changed`) and the subject-side `verification.evidence_read_granted` are unchanged. |
| Retention | No new record type is created. The new audit row is an append-only `platform.audit_log` record under the existing audit retention (retain, do not delete until counsel sets periods; `DAT-34`, `AUD-47`). Verification cases, submissions, evidence metadata, decisions and objects keep existing retention. Whether a retention period applies to identity documents and KYC evidence remains **[OPEN]** with counsel (standards §6.9; `AUD-47`). |
| Evidence to produce | Migration with the three capability-gated `security definer` functions (`set search_path = ''`, schema-qualified, `revoke all ... from public`, `grant execute ... to hivorr_api`), function comments and regenerated `supabase/schema-baseline.txt`; PostgreSQL 17 database suite probes for permission denial (`42501`), non-verification/unknown case refusal, non-clean refusal, foreign-evidence refusal and grants; integration tests in `tests/verification.test.ts` for allow/deny on detail and signed read (missing capability `403`, unknown/non-verification/foreign `404`, `CLEAN` signed URL with attachment headers and `300s` expiry, `PENDING`/`INFECTED`/`FAILED` `409`, audit row shape and absence of URL/object key in the row, no audit row on refused reads, absence of object key in the detail response); unit tests for SigV4 response-header signing (`tests/storage-r2.test.ts`, including `%20` encoding and signature change) and service clean/format guards; UI static-render test for the detail panel (applicant/submission side by side, scan-state copy, read control only for `CLEAN`, decision controls) plus `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm format:check`, `pnpm docs:check`, `pnpm lint:migrations`, `pnpm openapi:generate`/`openapi:check`/`openapi:diff`, `pnpm test`, `pnpm build:portals`/`build:all`, `pnpm bundles:check`, CI and staging deployment verification. |
| Open questions | **[OPEN]** Retention periods for identity/KYC evidence and the audit log remain with founder and counsel (`DAT-34`, `AUD-47`; standards §6.9) - no period is invented and this change adds no deletion or purge path. **[OPEN]** Legal/regulatory basis for KYC/AML processing and any applicable access or record-keeping obligation remains a founder-and-counsel R1 determination (standards `AUD-07`, `AUD-33`, §16 item 25) - not asserted here. **[OPEN]** Whether a review of the detail metadata itself needs a per-view audit event beyond the signed document read is a founder/architect decision; the current record follows the existing queue/case read posture and audits the document access (`OPS-11`). **[OPEN]** Manual `admin.case_evidence` is not scanned and has no signed read; if reviewers need document preview for manual verification cases, a scanning/serving decision for that evidence source is required before signing it (`AFS-FILE-05`). None of these unknowns blocks the read-only detail or the clean submission-evidence signed read; the boundary is that no signing of manual-case evidence, no deletion and no new legal claim is made. |
| Gate | AR-0/AR-1 readiness for G1; supports the EP-02 G5 evidence index (`EP-02-071`/`EP-02-073` do not move until `C14` is resolved or held by the founder). This note does not change any phase criterion. |

### 1.1 Scope boundary

In scope:

- Forward-only migration adding `admin.verification_review_detail(uuid, uuid)`,
  `admin.verification_review_evidence(uuid, uuid)` and
  `admin.verification_review_evidence_read(uuid, uuid, uuid)`.
- `VerificationService` detail and evidence-read methods, controller routes, request/response
  schemas, OpenAPI operations and regenerated client.
- `ObjectStorage.presignDownload` optional response-header overrides and SigV4 query signing for
  `response-content-type` / `response-content-disposition`.
- Declared audit action `verification.review_evidence_read_granted`.
- Control-portal verification queue detail panel and evidence read control.

Out of scope, explicitly:

- No change to decision semantics, override semantics, lane state machine, KYC tier logic or
  `admin.record_verification_decision`.
- No change to the subject-side verification centre or `VerificationEvidenceService.signedRead`.
- No signed read for `admin.case_evidence` (no scan state exists); manual case evidence metadata is
  read-only in the detail.
- No new capability, role, permission or grant; no change to the permission matrix, architecture,
  vision, database rules or prototype `src/app/App.tsx`.
- No production change, no `main` merge, no retention/deletion path, no notification/email.
- No R1/R2 obligation is asserted; unknowns stay `[OPEN]`.

## 2. Threat analysis (AUD-20, AFS-AI-09, ARCHITECTURE §10.13)

Assets: verification evidence documents and metadata (sensitive personal), applicant personal data,
signed R2 URLs (bearer credentials), object keys (secret), audit trail integrity, and the review
decision state.

Actors: anonymous internet caller, authenticated app/staff/partner user, authenticated control user
without `admin.verification.review`, control reviewer with `admin.verification.review`, compromised
reviewer session, and a malicious applicant uploading crafted content.

Trust boundaries: browser/control portal -> API edge (Cloudflare Access + control session cookie);
API -> PostgreSQL (`hivorr_api` role, security definer functions); API -> R2 (private bucket presign);
R2 -> reviewer browser (signed GET). The control portal is a separate audience; no app, staff or
partner session is accepted on control routes.

| # | Asset | Actor | Entry point / trust boundary | Abuse case / threat | Control | Residual risk |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Evidence documents and applicant data | Anonymous or non-control session | `GET /v1/control/verification/{id}`, `.../evidence/{evidenceId}/read` | Unauthenticated or wrong-audience access to review data (cross-audience leakage) | `Audience("control")` guard on the controller; existing control session lookup; `isKnownPath`/`canReviewVerification` hides the screen for roles without the capability. API never trusts the UI. | None beyond the existing session/edge controls; tested by 403 without capability and existing audience tests. |
| T2 | Verification queue and evidence | Authenticated control user without `admin.verification.review` | Detail endpoint, evidence read endpoint, database functions | Function-level authorisation bypass (BFLA) by calling endpoints directly | Deny-by-default: every new database function checks `admin.actor_holds_platform_permission(p_actor_user_id, 'admin.verification.review')` before any read and raises `42501`, mapped to `403`; functions revoked from `public` and granted only to `hivorr_api`; no controller path bypasses the function. | None known; the existing database function tests and new integration tests deny both endpoints for a user without the permission. |
| T3 | Another case's or account's evidence | Reviewer with `admin.verification.review` (or guessed ids) | `GET /v1/control/verification/{id}` and `.../{id}/evidence/{evidenceId}/read` | Object-level authorisation bypass (BOLA/IDOR): reading an arbitrary case or pairing a case id with another submission's evidence id | Detail function filters `admin.cases.id = p_case_id and case_type = 'verification_review'`; evidence read function resolves `profile.verification_submissions.id::text = admin.cases.subject_id` and requires `profile.verification_evidence.id = p_evidence_id` joined to that submission; non-verification cases, unknown cases, foreign evidence and manual-case evidence return the same `P0002` -> `404` shape with no partial data. No endpoint accepts an object key or raw path. | A reviewer with the capability can read any verification case in the queue by design (role scope is platform). No row-level case assignment exists in the approved model; that is an existing design property, not widened here. |
| T4 | Evidence document bytes and signed URL | Reviewer session, network observer, browser history, logs | API response, audit row, application logs | Signed URL leakage or replay; excessive lifetime; URL persisted in audit/logs or page markup | URL is minted only after capability and scope checks; TTL `300s`; URL and object key are never logged, never placed in the audit summary, and never stored in React state (only used immediately to open the download); `noopener,noreferrer` on the opened window; R2 bucket stays private. | A leaked URL is usable until expiry (300s) by whoever holds it; short lifetime is the compensating control, consistent with existing subject-side read. |
| T5 | Reviewer browser and other portal users | Malicious applicant upload (HTML/JS/SVG disguised, polyglot, malware) | R2 signed GET delivered to browser | Stored XSS / content sniffing / inline rendering of untrusted evidence | Upload path already allows only `application/pdf`, `image/jpeg`, `image/png` and stores in a private bucket; the reviewer read signs `response-content-type` to the stored allowlisted type and `response-content-disposition: attachment; filename="<server-generated name>"` so the browser downloads rather than renders inline; filename is generated from server-validated doc kind + evidence UUID + extension, never user input; service re-checks the content type and refuses unknown types (`409`); no evidence HTML/SVG is rendered in the portal. | PDF/image viewers remain client software; no inline rendering or sandboxed preview page is offered here. Browser download behavior depends on the browser honoring `Content-Disposition: attachment`; R2 signs the override into the URL. |
| T6 | Reviewer and applicant safety | Applicant uploading malware or corrupted evidence | Detail metadata, evidence read | Reviewer opens a pending, infected or failed file, or the UI presents unscanned evidence as verified | Only `scan_state = 'CLEAN'` can be signed: the database resolver raises `23514` `verification_evidence_not_clean` for `PENDING`/`INFECTED`/`FAILED` and the service independently refuses non-CLEAN rows; the detail shows scan state words (`Scan pending`, `Infected - quarantined`, `Scan failed`, `Clean`) with colour plus text; the read control is rendered only for `CLEAN` submission evidence; non-clean rows show an explanation instead of an action. | A `CLEAN` verdict is only as good as the ClamAV scan (existing engine); this change does not add a second scanner. |
| T7 | Audit trail and accountability | Reviewer acting improperly; attacker covering tracks | `platform.audit_log`, transaction boundary | Evidence accessed without a record, or audit rows claiming a capability not held / missing case context | Every issued signed URL writes `verification.review_evidence_read_granted` in the same transaction with `target_type = verification_evidence`, `target_id = evidence id`, `authority = capability admin.verification.review`, `actor_type = admin` (control audience), `afterSummary` including case id, submission id, lane, doc kind, content type, scan state and expiry; `appendAudit` enforces the declared shape and capability match; refused reads write no grant row; audit log remains append-only. | Issuing the signed URL is the audited event; the bucket cannot report whether the download completed (existing limitation recorded in `EP-02-012`). |
| T8 | Evidence metadata and personal data minimisation | API client, browser devtools, shoulder surfing | Detail JSON response | Excessive data exposure: object key, storage path, internal grant data or unrelated account record serialised to the client | Detail function projects only named fields needed by the review view (case, review, submission, applicant, business, evidence metadata); `object_key`/`storage_key`/`scan_detail` are never selected into the response; evidence list excludes object keys and limits manual-case metadata to name/type/size/hash/status/upload time; queue and detail do not return password hashes, MFA data or tokens. | Applicant data is necessarily visible to a reviewer holding the capability; access is scoped by role and audited for document reads. |
| T9 | Decision integrity | Reviewer or account owner | Existing decision endpoint | Approval of a case the reviewer never saw, or self-approval | Decision path is unchanged and still requires `admin.verification.review`, records the immutable decision and audit row, and refuses non-open submissions; the detail panel adds context beside the decision controls but introduces no alternate decision path; subject users have no access to these control routes. | Reviewer must actually read the evidence; the audit records document opens but does not require a minimum number of opens. |
| T10 | Database privilege surface | Malicious function caller / SQL injection | API queries and database functions | Arbitrary SQL, search_path hijack, table grants leaking admin/profile data | All three functions are `security definer` with `set search_path = ''`, every table and function schema-qualified; `revoke all ... from public`; `grant execute ... to hivorr_api` only; no new table grants or cross-schema table grants to `hivorr_api`; service uses parameterised queries (`$1`, `$2`, `$3`) and validates UUID path ids before calling; functions return only the review projections described. | The API role already executes existing verification functions; the new functions extend the same narrow surface. |
| T11 | Availability and storage failure | Misconfiguration or R2 outage | Evidence read endpoint | Information leak or unauthorised disclosure when storage is missing; unhandled 500 | Storage configuration is checked after capability/scope resolution; unconfigured storage returns `503` and never signs; unknown content type returns `409`; non-clean returns `409`; database errors map to the stable error envelope without SQL/stack leakage; URL minting happens in the API process only. | Opening a document fails while R2 is unavailable; the detail metadata remains readable, and no bytes are proxied through the API. |
| T12 | Supply chain / client bundle | Reviewer browser, build pipeline | Control portal build | Prototype or unapproved CSS/colour introduced, dead control, focus loss, hidden privilege logic in client | Detail panel lives in a small control-portal component using only existing `foundation.css` classes/tokens (no raw hex, no prototype edit); no financial or authorisation logic in the client; static-render test covers applicant/submission side by side, scan-state wording and read-control gating; keyboard-visible focus inherited from existing button styles; decision buttons reuse the existing handlers. | Client gating is presentation only; server-side checks remain authoritative and are tested independently. |

### 2.1 Assumptions and limits

- The capture of a `CLEAN` scan verdict and the existing upload allowlist
  (`application/pdf`, `image/jpeg`, `image/png`) are assumed from `EP-02-012` and are not rebuilt
  here.
- `response-content-type` and `response-content-disposition` are supported by S3-compatible R2
  presigned GET requests; unit tests prove the signed query encoding, and staging verification is
  recorded separately if exercised.
- The control reviewer in staging uses the existing Cloudflare Access + TOTP flow; no credential,
  secret or production personal data is placed in the repository, tests, logs or this note.
- This note does not promise that the implementation is "secure", "compliant", "certified" or
  "production-ready"; it records the controls designed and the evidence to be produced.

## 3. Implementation and local verification evidence (2026-12-20)

This section is recorded after implementation and local validation; staging evidence is added after
the change is merged to `staging` and deployed. No secret or production personal data was used or
exposed in the implementation, tests or this note.

### 3.1 Files created or modified

| Action | Path |
| --- | --- |
| Created | `supabase/migrations/20261220000200_admin_add_verification_review_detail.sql` - three capability-gated `security definer` read functions (`admin.verification_review_detail`, `admin.verification_review_evidence`, `admin.verification_review_evidence_read`), `set search_path = ''`, schema-qualified, `revoke all ... from public`, `grant execute ... to hivorr_api`, comments |
| Modified | `supabase/schema-baseline.txt` - three new function rows only (`0 removed, 3 added`) |
| Modified | `server/src/integrations/storage/{types,unconfigured,r2,sigv4,index}.ts` - optional signed `response-content-type` / `response-content-disposition` download headers with RFC 3986 query encoding |
| Modified | `server/src/modules/admin/verification.service.ts` - detail and audited clean-evidence read methods, clean/content-type/storage guards, safe attachment filename, audit emission, error mapping |
| Modified | `server/src/api/verification.controller.ts` - `GET control/verification/:id` and `GET control/verification/:id/evidence/:evidenceId/read` control routes |
| Modified | `server/src/contracts/schemas.ts`, `server/src/openapi/operations.ts` - response contracts and operations; `openapi/openapi.json` and `packages/api-client/src/index.ts` regenerated |
| Modified | `server/src/modules/platform/audit-actions.ts` - declared `verification.review_evidence_read_granted` (`verification_evidence`, capability `admin.verification.review`, no reason/prior summary) |
| Modified | `apps/control/src/api.ts`, `apps/control/src/App.tsx`, created `apps/control/src/VerificationDetail.tsx` and `apps/control/src/format.ts` - queue detail view, applicant/submission side by side, evidence table with scan-state labels, clean-only download action, decision actions only while pending |
| Modified | `scripts/test-db-migrations.mjs` - function grant, permission denial, detail projection, evidence listing, clean read, non-clean refusal, foreign/wrong-case evidence, non-verification case and manual-case probes |
| Modified | `tests/storage-r2.test.ts`, `tests/verification.test.ts`, created `tests/verification-service.test.ts`, `tests/verification-detail.test.tsx` - signing, service guard, integration allow/deny/audit and static-render evidence |

### 3.2 Local validation results

| Check | Result |
| --- | --- |
| `pnpm lint:migrations` | **Pass** - 85 migrations (74 strict, 11 legacy-applied) |
| `pnpm test:db` on local PostgreSQL 17 (`postgres:17`, 17.12) | **Pass** - 85 migrations applied; all database probes passed, including the new function grants, `42501` permission denials, non-verification/unknown/manual-case refusals, non-clean refusals (`23514` `verification_evidence_not_clean`), foreign/wrong-case evidence refusals (`P0002`), detail projection and no-key guarantees |
| Fresh schema snapshot and diff | **Pass** - 85 migrations applied via `apply-migrations`; `db:diff` against the prior baseline reported `0 removed, 3 added` (only the three new function rows); baseline updated; re-diff `0 removed, 0 added` (`db:diff: no schema change`) |
| `pnpm vitest run tests/verification.test.ts` with `IDENTITY_TEST_DATABASE_URL` on local PostgreSQL 17 | **Pass** - 10/10 integration tests: queue permission denial, manual case decision paths, detail/read permission denial (`403`), detail projection and no object keys, manual case evidence read-only metadata and `404` on read, unknown/invalid/non-verification/foreign refusals (`404`), clean read `200` with attachment headers and `300s` expiry, audit row shape without URL/object key, non-clean `409` with no grant audit, subject-case approval reflected in detail/tier |
| `pnpm vitest run tests/verification-detail.test.tsx tests/verification-service.test.ts tests/storage-r2.test.ts tests/audit-coverage.test.ts tests/openapi-contract.test.ts tests/openapi-route-coverage.test.ts` | **Pass** - 6 files, 52 tests (control panel static render, service clean/format/storage/audit guards, SigV4 response-header signing and query encoding, audit catalogue coverage, committed OpenAPI/client contract, controller-route coverage) |
| `pnpm test` | **Pass** - 114 files passed, 17 skipped (131); 948 tests passed, 136 skipped (1084) |
| `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm format:check`, `pnpm docs:check` | **Pass** - 0 type errors; lint 20 known baseline, 0 new, 0 stale; boundaries 197 source files / 10 modules; format check OK; work-package governance PASS |
| `pnpm security:secrets` | **Pass** - clean after replacing an obviously fake storage key that matched the scanner's AWS access-key pattern (test configuration only; no real credential was ever present) |
| `pnpm build:all`, `pnpm build:server`, `pnpm build:portals`, `pnpm bundles:check` | **Pass** - shared/prototype/control/staff/partner builds and server build succeeded (portals rebuilt after the final wording update); 4 bundles within the 200 KB gzip budget (control 108.1 KB gzip) |
| `pnpm test:gates` | **Pass** - 27/27 seeded-failure gate proofs |
| `pnpm openapi:generate` | **Pass** - regenerated `openapi/openapi.json` (95 paths) and `packages/api-client/src/index.ts`; `openapi:check` is expected to pass once the regenerated files are staged/committed (local uncommitted diff is the change itself) |

### 3.3 Residual risks and follow-ups

- The browser 375/768/1280 viewport run and the live control-portal click-through against staging
  require a real control reviewer session; the static-render test covers the panel content, scan-state
  copy, clean-only download action and pending-only decision actions, and the portal production build
  succeeds. Staging deployment health and DB/API verification are recorded in §4; the live portal
  click-through was not performed by the agent and is recorded there as an observation, not claimed.
- Issuing the signed URL is the audited event; the bucket cannot report the actual download completion
  (existing `EP-02-012` limitation).
- Manual `admin.case_evidence` is not malware-scanned and is shown as read-only metadata only; signing
  it from this path is deliberately refused (`AFS-FILE-05`). Any signed read for manual case evidence
  needs a separate scanning/serving decision.
- Retain-and-do-not-delete remains in force; no retention period is invented (`DAT-34`, `AUD-47`).
- Logs from the integration test runner showed `[redacted-phone]` substitutions in UUID-looking log
  fields caused by the existing logger redaction rule; this is a pre-existing logging observation, not
  a data-exposure finding in this change (no phone numbers were written to logs by this change).

## 4. Staging deployment and verification evidence (2026-12-20)

No production environment was touched. No secret, token, connection string, object key, applicant
name, applicant email or signed URL was printed in this verification: the staging database probe
selected from the Fly machine's own `DATABASE_URL` environment variable and emitted only booleans,
counts and non-personal evidence fields (doc kind, content type, scan state).

### 4.1 Merge, CI and deployment

| Item | Observed result |
| --- | --- |
| Implementation commit | `8abc7497adde3ccc433d0c38570796607851c049` - `feat(ep-02): add control verification review detail and audited evidence read` |
| PR CI (PR #279) | Run `50594644640` - **success** (all jobs: install, lint/format, typecheck, unit/contract/policy, database migrations, secret/dependency scan, OpenAPI diff, seeded-failure gate proofs, visual regression, build, `ci-complete`) |
| Merge to `staging` | PR #279 merged as `46813f78f5ef65de86b6e91c0aa500a5a126ddb6` at `2026-12-20T07:10:03Z`; base was `staging`, no `main` change |
| Staging runs at `46813f7` | Protected branch guard `50594909966` **success**; CI `50594910076` **success**; Staging Fly deployment `50594910018` **success**; Staging deployment gate `50594910011` **success** |
| Staging health | `GET https://staging.hivorr.com/api/v1/health/ready` at `2026-12-20T07:13:44.245Z`: `status: ready`, `checks.configuration: ok`, `checks.database: ok`, `service: hivorr-api`, `environment: staging`, `releaseSha: 46813f78f5ef65de86b6e91c0aa500a5a126ddb6` |

### 4.2 Staging database probe (read-only via Fly machine)

Executed read-only queries inside `hivorr-staging-api` using the machine's own database connection;
no schema or row was changed. Output:

| Probe | Observed result |
| --- | --- |
| Migration recorded | `migration_applied=true` - `20261220000200_admin_add_verification_review_detail.sql` is in `platform.schema_migrations` |
| Functions present | `function_count=3` - `verification_review_detail`, `verification_review_evidence`, `verification_review_evidence_read`; each `security_definer=true`, `config=search_path=""` |
| Execute grants | For all three: `hivorr_api=true`, `public=false`, `hivorr_readonly=false` |
| Detail read as a founder-role user on the latest submission case | `detail_found=true`; shape check: submission present, account present, applicant email present, lane present, review status present (no values printed) |
| Evidence metadata on that case | `evidence_count=1`, one `source=submission`, `docKind=supporting`, `scanState=CLEAN`; no object key returned by the function |
| Clean evidence read resolver | `clean_read`: found `true`, non-empty object key `true` (key not printed), `contentType=application/pdf`, `docKind=supporting`, `scanState=CLEAN` |
| Unauthorised actor | `outsider_denied=true` - an active user without `admin.verification.review` got SQLSTATE `42501` from `admin.verification_review_detail` |
| Existing grant audit rows | `existing_grant_audit_rows=0` at probe time - no reviewer signed read had been issued on staging yet; the HTTP read endpoint writes the audit row when a real reviewer session calls it |
| Observations / not probed live | The sampled latest case had only `CLEAN` evidence, so the live non-clean `23514` branch was not exercised on staging; staging exposed no non-verification case for a live `P0002` probe. Both branches are covered by the local PostgreSQL 17 suite (`test:db` OK) and the integration tests. The audit row emission itself is likewise proven by integration tests, not by a live portal read. |
| Unauthenticated API request | Direct requests to the app host `https://staging.hivorr.com/api/v1/control/verification/<uuid>` and `.../evidence/<uuid>/read` returned `403 FORBIDDEN` (`This audience may not call this endpoint.`) - the control routes are not callable from the app host. The control host is behind Cloudflare Access; no credentials were used or bypassed. |

### 4.3 Not claimed / follow-up

- A live control-portal click-through (open a case, view evidence, download a clean document and read
  the resulting `verification.review_evidence_read_granted` audit row) requires the founder's
  Cloudflare Access + TOTP control session and was **not performed by the agent**. The deployed API
  route, DB functions, grants, clean resolver and denial path are verified above; a real portal read
  can be performed by the founder in a normal review session and would produce the first
  `verification.review_evidence_read_granted` row.
- No browser 375/768/1280 viewport run of the control portal detail panel was performed; the panel
  is covered by the static-render test and the production portal build (`build:portals` /
  `bundles:check` control 108.1 KB gzip).
- `C14` VFD certification remains parked and `C24`/`EP-02-073` closure remains unsigned; this
  follow-up changes no phase criterion (tally remains 22 met, 0 partial, 2 unmet).

## 5. Follow-up, 2026-12-20: inline document viewing and visible detail

### 5.1 Observed defect and UI correction

The founder reported that the queue's **View** button appeared not to respond and that a submitted
document should be **viewed** and compared with the registration input rather than downloaded.
The staging request log showed the View clicks did reach the API and returned `200` for
`GET /v1/control/verification/<id>` at 07:25:58, 07:26:05 and 07:26:11 UTC; the defect was in the
portal layout: the detail panel rendered below the queue and did not scroll into view, so from the
reviewer's scroll position nothing visibly changed, and the evidence area only offered a download
button.

Correction being made in this follow-up:

- The detail panel now renders above the queue and scrolls into view when **View** is activated
  (including a loading panel with a Close control), so the click has an immediate visible result.
- The main detail grid places **Applicant** registration details (display name, legal name, email,
  phone, verification state, account status, current tier, locale/timezone, business details) and
  **Submission** details beside a **Document preview** pane; selecting a clean submitted document
  loads it in that pane for comparison beside the applicant details. The clean document is selected
  automatically when a case opens, and the evidence table below the grid lets the reviewer switch
  between clean documents and shows why non-clean documents cannot be opened.
- The previous "Download document" action is removed from the review surface. The signed read for a
  clean document is now signed with `Content-Disposition: inline; filename="<server-generated
  name>"` and the allowlisted explicit content type so the portal can render PDF and image evidence
  in place. The request remains short-lived (`300s`), capability-gated (`admin.verification.review`),
  CLEAN-only, scoped to the case submission and audited as
  `verification.review_evidence_read_granted` without URL or object key.

### 5.2 Founder decision and recorded deviation from SEC-15 / AFS-FILE-04

The standards were explained before implementation: `SEC-15` requires non-image uploads (including
PDFs) to be served with `Content-Disposition: attachment`, and `AFS-FILE-04` requires safe serving
headers including a restrictive disposition and a sandboxing CSP where content can be rendered.
Inline PDF viewing conflicts with the attachment requirement; R2 pre-signed responses cannot add
`X-Content-Type-Options: nosniff` or a CSP response header, and proxying bytes through the API would
depart from the signed-URL architecture. The secure alternative offered was images inline with PDFs
attachment-only.

**Decision (founder, 2026-12-20):** the founder selected the inline viewer option with a recorded
deviation for PDF preview, because reviewing identity/verification documents side by side with the
applicant details is the purpose of the verification review.

Compensating controls for the deviation:

- Only `scan_state = 'CLEAN'` submission evidence can be signed; `PENDING`, `INFECTED` and `FAILED`
  remain refused in the database function and service and have no view action in the portal.
- Only the upload allowlist media types (`application/pdf`, `image/jpeg`, `image/png`) are served;
  the signed response binds the explicit content type and a server-generated filename, never the
  user's original name.
- The signed URL stays short-lived (`300s`), single-object, capability-gated, scoped to the case's
  submission and audited per issue; the URL and object key are never logged, audited or rendered as
  text. The portal does not render evidence as HTML or SVG (SVG and active documents are rejected
  at upload).
- The portal renders PDFs in an `<iframe>` with `sandbox="allow-scripts"` (no same-origin, forms,
  top navigation or popups) and `referrerPolicy="no-referrer"`; images render in `<img>` with
  `referrerPolicy="no-referrer"`. The control-portal CSP is narrowed to allow `frame-src` and
  `img-src` only for `https://*.r2.cloudflarestorage.com` beside existing sources, while keeping
  `object-src 'none'`, `script-src 'self'`, `default-src 'self'` and `frame-ancestors 'none'`.
- The evidence read remains audit-visible as a read grant; no download control is offered in the
  review surface.

Residual risk accepted by the founder: the browser's built-in PDF viewer parses an applicant-supplied
PDF, and the R2 signed response itself cannot carry `nosniff`/CSP headers; the controls above
reduce but do not remove that risk. This deviation is recorded here and should be reflected in
the standards deviation register (§13.3) by the founder/architect if they want the governing document
amended; this change does not edit the standards, permission matrix, architecture or prototype.

### 5.3 Local implementation evidence (2026-12-20, before staging merge)

- **Staging request log evidence for the defect:** the three founder View clicks are recorded in the
  `hivorr-staging-api` log as `GET /v1/control/verification/<id>` returning `200` at
  `2026-12-20T07:25:58.782Z`, `07:26:05.707Z` and `07:26:11.309Z` (plus a `GET /v1/control/verification`
  queue fetch at `07:25:51.901Z`); the API was not failing. The UI layout was the defect.
- **Local browser harness:** Playwright Chromium loaded the built control portal bundle
  (`dist/portals/control`) with mocked synthetic API responses and an eight-row queue; after
  scrolling to the last row and clicking **View**, the harness observed `detail_in_viewport=true`
  (the `Applicant details` heading was inside the 1280x900 viewport), `preview_iframe_count=1` with
  `preview_src=https://private.r2.cloudflarestorage.com/evidence/clean.pdf?X-Amz-Signature=demo`,
  `read_requests=1` (one signed read issued), `no_download_button=true`, and no console/page errors.
  This is a local harness with synthetic data, not a live staging portal session.
- **Unit/contract tests:** `pnpm vitest run tests/verification-detail.test.tsx
  tests/verification-service.test.ts tests/storage-r2.test.ts tests/openapi-contract.test.ts
  tests/openapi-route-coverage.test.ts tests/audit-coverage.test.ts` - **Pass**, 6 files / 57 tests,
  including PDF and image preview rendering, `sandbox="allow-scripts"` / `referrerPolicy`, no download
  control, pending-only decision actions, inline `Content-Disposition` for PDF and PNG with matching
  extensions, and CSP assertions that only the private R2 origin is added to `frame-src`/`img-src`
  while `object-src 'none'` and `script-src 'self'` remain.
- **Integration tests:** `tests/verification.test.ts` with `IDENTITY_TEST_DATABASE_URL` on local
  PostgreSQL 17 - **Pass**, 10/10; the clean signed URL contains
  `response-content-disposition=inline%3B%20filename%3D%22id_document-<id>.pdf%22`, `X-Amz-Expires=300`,
  the explicit `application/pdf` response type, and the audit row is written without URL or object
  key. Non-clean `409` and no-grant-audit tests remain green.
- **Full suite and static checks:** `pnpm test` - **Pass**, 114 files passed / 17 skipped; 953 tests
  passed / 136 skipped. `pnpm typecheck`, `pnpm lint` (20 baseline, 0 new/stale),
  `pnpm lint:boundaries` (197 files / 10 modules), `pnpm format:check`, `pnpm docs:check`,
  `pnpm security:secrets` (clean, 979 files) - all **Pass**.
- **Build:** `pnpm build:all` and `pnpm bundles:check` - **Pass**; 4 bundles within the 200 KB gzip
  budget (control 108.9 KB gzip). `pnpm openapi:generate` regenerated `openapi/openapi.json` (95
  paths) and `packages/api-client/src/index.ts`; no DB migration or schema baseline change in this
  follow-up.
- **Not yet claimed:** staging deployment of this follow-up, live control-portal click-through and
  real browser PDF rendering through the deployed CSP; these are recorded after merge to `staging`.

## 6. Staging deployment evidence for the inline-view follow-up (2026-12-20)

No production environment was touched and no credential, token or personal data was printed.

| Item | Observed result |
| --- | --- |
| Implementation commit | `80f7a71e66f15dbadcfa67a531314ce9c3a829e4` - `fix(ep-02): show verification detail beside inline document preview` |
| PR CI (PR #283) | Run `50598068328` - **success** (all jobs) |
| Merge to `staging` | PR #283 merged as `65bec6d08a189da133900ea266f091d7326a4776` at `2026-12-20T07:49:09Z`; base was `staging`, no `main` change |
| Staging runs at `65bec6d` | Protected branch guard `50598362820` **success**; CI `50598362747` **success**; Staging Fly deployment `50598362725` **success**; Staging deployment gate `50598362718` **success** |
| Staging health | `GET https://staging.hivorr.com/api/v1/health/ready` at `2026-12-20T07:53:06.555Z`: `status: ready`, `checks.configuration: ok`, `checks.database: ok`, `service: hivorr-api`, `environment: staging`, `releaseSha: 65bec6d08a189da133900ea266f091d7326a4776` |
| Deployed control bundle | `https://hivorr-staging-control.pages.dev/` served asset `/assets/index-DrVWi7fU.js` (395,832 bytes, HTTP 200); the bundle contains `Applicant details`, `Document preview`, `Loading document preview...` and `View document`, and does **not** contain `Download document` (`inline; filename=` is absent from the client bundle as expected because the disposition is constructed server-side) |
| Deployed control CSP | Response header at `hivorr-staging-control.pages.dev` contains `img-src 'self' data: https://images.unsplash.com https://*.r2.cloudflarestorage.com; connect-src 'self' https://*.r2.cloudflarestorage.com; frame-src https://*.r2.cloudflarestorage.com; object-src 'none'; ... script-src 'self'; ... frame-ancestors 'none'`; observed checks: `has_frame_src=true`, `has_img_r2=true`, `object_src_none=true` |
| Live control-portal click-through | **Not performed by the agent** - requires the founder's Cloudflare Access + TOTP session. The API work was verified by logs and tests; real PDF rendering through the deployed CSP and a real `verification.review_evidence_read_granted` row from the portal remain for confirmation in a founder session. |
| Other | No DB migration or schema baseline change in this follow-up; local PostgreSQL 17 integration suite (10/10), targeted units (57 tests) and full suite (114 files / 953 passed) were green before merge. |
