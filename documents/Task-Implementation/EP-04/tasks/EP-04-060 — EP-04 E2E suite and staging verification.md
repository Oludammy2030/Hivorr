# EP-04-060 — EP-04 E2E suite and staging verification

## 1. Task identification

| Field | Value |
|---|---|
| **Task ID** | `EP-04-060` |
| **Task title** | EP-04 E2E suite and staging verification |
| **Parent phase** | `EP-04` — Three-Party Commerce Orchestration Engine |
| **Priority** | Critical |
| **GOV-09 class** | `[REVIEW]` — staging verification and evidence; no production release |
| **Execution order** | 29 of 32 |
| **Governing plan** | EP-04 phase plan §10, Stage G |
| **Phase record** | `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/EP-04-ENTRY-RECORD.md` |

## 2. Objective

Run the full Buy and Errand cycles and every deny branch against deployed staging — proving the
deployed system, not a local build, satisfies the phase exit gate.

## 3. Scope

### 3.1 Included

- Runnable E2E suite against deployed staging (Paystack test mode, Mapbox adapter test
  configuration/synthetic addresses, synthetic accounts/data) recording the staging digest from
  `/v1/health/ready`, environment, timestamps and database readiness.
- **Full Buy cycle:** buyer browses storefront → cart → checkout → payment/escrow hold → dispatch
  to approved eligible rider → delivery with proof → confirmation/auto-release → split settlement
  to seller payout, rider payout and platform fee → rating.
- **Full Errand cycle:** requester creates/reviews/submits → shared pool/dispatch match → approved
  rider tracks/progresses/completes → requester confirms/auto-release → split settlement → rating.
- **Deny paths:** unapproved seller cannot publish/fulfil/earn; unapproved rider cannot see or
  accept dispatch or earn; `tier_0`/unapproved payee cannot receive or withdraw; non-party cannot
  read order/errand/delivery/messages/dispute; client cannot supply fee/distance/weight/
  eligibility/amount/score; self-dealing/self-accept blocked; geo provider failure fails closed.
- **Cancellation/refund path:** pre-dispatch cancellation full refund returns ledger to balance;
  post-dispatch routes to dispute; refund/reversal legs balance.
- **Evidence statements:** reconciliation shows escrow in, seller payout, rider payout and
  platform fee from staging postings; split invariant report; visual regression pass for every
  touched screen (`EP-04-054`); current staging digest/database ready.
- Failure diagnosis and fixes within EP-04 scope; re-run until green; evidence stored under
  `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/evidence/`.

### 3.2 Excluded

- Production deployment/G4, real money, Paystack live mode, production Mapbox token/addresses.
- Phase evidence index/review/closure (`EP-04-061`–`063`).
- New features outside EP-04 scope; staging infrastructure redesign.
- Advanced routing optimisation, fleet planning, external logistics API (EP-05).
- Claiming Paystack/Mapbox production behaviour or real-money proof from test-mode evidence.

## 4. Requirements

| ID | Requirement | Source |
|---|---|---|
| R-01 | Full Buy and Errand cycles run against the deployed staging digest, not a local build. | EP-04 plan TG-19, §1 exit gate, §10 EP-04-060 |
| R-02 | Every deny path in the objective is asserted and recorded (seller/logistics lanes, KYC payee, non-party reads, client authority, self-dealing, geo outage). | EP-04 plan TG-03, TG-19, §10 EP-04-060 |
| R-03 | Reconciliation statement shows escrow in, seller payout, rider payout and platform fee; split invariant holds from staging postings. | EP-04 plan TG-10, §1 evidence |
| R-04 | Run records staging digest from `/v1/health/ready`, environment, timestamps, database readiness and deployed artifact identity. | EP-04 plan §10 EP-04-060; EP-02-070 pattern |
| R-05 | Staging uses Paystack test mode, Mapbox test configuration/synthetic data and synthetic accounts; no production token/data. | EP-04 plan §9.2; entry record §4A |
| R-06 | Cancellation/refund path returns ledger to balance; post-dispatch cancellation routes to dispute; no double posting. | D-04-06; EP-04 plan §1 exit gate |
| R-07 | Visual regression for every EP-04 screen passes within approved baseline/diff. | EP-04 plan §1 evidence, TG-20 |
| R-08 | Evidence is inspectable with PASS/FAIL lines, commands, digest, date and environment; failures recorded/fixed or disclosed. | Standards §19.8; EES §7.2 |
| R-09 | No production change, no real money; test-mode/synthetic limits explicitly recorded; no overclaim. | EP-04 plan R17; `AGENTS.md` §4A |
| R-10 | Audit-readiness impact note/evidence record number retained; no secrets/PII in logs/evidence. | Standards §19.8; `AGENTS.md` §4A |

## 5. Dependencies

- **Task dependencies:** `EP-04-011`, `012`, `013`, `014`, `015`, `020`, `021`, `022`, `023`, `024`,
  `030`, `031`, `032`, `033`, `034`, `040`, `041`, `042`, `043`, `050`, `051`, `052`, `053`, `054`;
  staging deployment; G0-01/G0-03/G0-10 where the flow depends on them.
- **Decisions:** D-04-01–D-04-08; staging configuration (synthetic fee rows, test provider mode);
  G0-10 cancellation boundary is required for the full cancel path.
- **Evidence rule:** a dependency is satisfied only by a linked artefact.

## 6. Implementation plan

1. Read this task document, EP-04 plan §10 EP-04-060 and §11, EP-03 E2E/staging evidence pattern,
   staging environment and `EP-04-054` visual harness.
2. Inspect `scripts/e2e-ep03.mjs`, `scripts/e2e-exit-gate.mjs`, staging deploy workflow,
   `/v1/health/ready`, `scripts/release-manifest.mjs` and reconciliation endpoints.
3. Implement `scripts/e2e-ep04*.mjs` covering both full cycles, all deny branches, cancellation/
   refund, split invariant report and ledger reconciliation statements with synthetic accounts.
4. Deploy candidate digest to staging via approved pipeline; confirm `/v1/health/ready` digest,
   configuration and database ok; confirm Paystack test mode and Mapbox test configuration.
5. Run suite on staging; capture PASS/FAIL lines, digest, timestamps, split invariant and
   reconciliation statement; record visual regression pass.
6. Diagnose/fix failures within EP-04 scope (including explicit participant filters where RLS
   runtime role bypass applies) and re-run until green; record residual limitations.
7. Store evidence file and update task doc, tracker and execution record.

## 7. Existing components and reusability

| Component | Use |
|---|---|
| `scripts/e2e-ep03.mjs`, `scripts/e2e-exit-gate.mjs`, `scripts/smoke-staging.mjs` | Existing staging E2E/smoke patterns |
| `/v1/health/ready` | Digest/readiness verification |
| Staging deployment workflow/release manifest | Candidate deployment to staging |
| `server/src/modules/finance/reconciliation*`, `trace.ts` | Reconciliation and ledger trace data |
| `EP-04-054` visual baseline/harness | Visual regression pass |
| `tests/*` service/DB/worker tests | Supporting deny-path evidence |

Reuse check: EP-02/EP-03 already built staging E2E/reconciliation/digest evidence conventions;
extend them for EP-04's three-party commerce and errand cycles rather than creating a new runner
or evidence format.

## 8. Files and systems affected

- `scripts/e2e-ep04.mjs`, `scripts/e2e-ep04-seed.mjs` (new or extension of existing gate).
- `package.json` scripts (`e2e:ep04` etc.).
- Staging deployment (existing pipeline; candidate digest).
- `documents/Engineering-Execution/Engineering-Phase-Records/EP-04/evidence/EP-04-060-staging-run.md`.
- `tests/*` supporting evidence if additional harness tests are added.
- No production configuration or production data.

## 9. Definition of Done

| # | Condition | Evidence required |
|---|---|---|
| DoD-01 | Full Buy and Errand cycles pass on deployed staging with recorded digest, test-mode providers and database ok. | Staging run log with digest/timestamps/PASS lines |
| DoD-02 | All deny paths (seller/logistics lane, KYC payee, non-party, client authority, self-dealing, geo fail-closed) proven on staging/tests. | Deny assertions and named tests |
| DoD-03 | Reconciliation statement shows escrow in, seller payout, rider payout and platform fee; split invariant report passes. | Statements/evidence |
| DoD-04 | Cancellation/refund path returns ledger to balance; post-dispatch routes to dispute; no double posting. | Run evidence |
| DoD-05 | Visual regression pass recorded for every touched screen. | Visual evidence/manifest |
| DoD-06 | No production change or real money movement; no production secrets/data in evidence. | Environment/digest evidence |
| DoD-07 | Evidence document inspectable and linked; failures fixed or disclosed. | Evidence path and execution record |
| DoD-08 | Task document, tracker and execution record current. | Links |

## 10. Acceptance criteria

- Deployed staging digest runs both full cycles and every listed deny path green, with digest and
  database readiness recorded from `/v1/health/ready`.
- Reconciliation shows escrow in, seller payout, rider payout and platform fee from staging
  postings; split invariant holds.
- Pre-dispatch cancellation/refund returns ledger to balance; post-dispatch routes to dispute.
- Visual regression passes for all touched screens; evidence has PASS lines, commands, digest,
  timestamps and environment.
- No production deployment, real money, production token or real personal data involved.

## 11. Testing and validation

- Execute `node scripts/e2e-ep04.mjs` against staging; record PASS/FAIL, digest, `database: ok`.
- Supporting unit/contract/DB/worker tests for deny paths; reconciliation/invariant queries.
- `pnpm test:slice`/visual verification; `pnpm docs:check`.
- Record actual commands/results in the evidence file and execution record.

## 12. Risks and considerations

- Staging must run the exact candidate digest; a stale/local build is not evidence.
- Paystack test mode and Mapbox test configuration are not production proof; disclose.
- Staging API runtime role may bypass RLS (C18); explicit participant filters must be verified in
  staging E2E for non-party denies.
- G0-01/G0-03/G0-10 decisions may affect rating, POD and cancellation legs; record if a segment
  cannot run yet rather than bypassing.
- Worker/notification/auto-release paths may need staging time controls; do not fake production
  timing evidence.
- No secrets or production personal data in logs/evidence.

## 13. Execution status

| Field | Value |
|---|---|
| **Status** | `PENDING` |
| **Execution date** | — |
| **Execution record** | — |
| **Blocked by** | — (G0-01/G0-03/G0-10 may hold dependent legs) |
| **Notes** | Depends on all EP-04 implementation tasks and staging deployment |
