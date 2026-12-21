# EP-03-060 — Staging E2E Evidence

| Field | Value |
|---|---|
| **Task** | `EP-03-060` — EP-03 E2E suite and staging verification |
| **Environment** | `staging` (`https://staging.hivorr.com`, API `https://staging.hivorr.com/api`) |
| **Deployed release** | `b39a40705fdbf0a46c196b2702b2a7ee45f7e855` — PR #307 merge commit; staging deployment runs `50699459046` (Staging Fly deployment) and `50699459173` (Staging deployment gate) succeeded |
| **Readiness** | `status: ready`, `database: ok`, `configuration: ok` |
| **Payment provider** | `paystack` / `test` mode (`platform.payment_provider_setting` read on staging; unchanged since 2026-11-27) |
| **Run window (UTC)** | 2026-12-21T00:22:44.688Z → 2026-12-21T00:27:43.206Z |
| **Result** | **80 PASS lines, 0 FAIL** — `e2e:ep03: OK` |
| **Production change** | None — only the staging deployment pipeline ran; no production workflow or real money movement |
| **Run artefacts (gitignored)** | `artifacts/e2e/ep03-staging-run.json`, `artifacts/e2e/ep03-staging-run.log`, `artifacts/e2e/ep03-staging-ledger.json` |

## 1. Synthetic staging setup

The run used five fresh synthetic accounts created through the deployed registration API (professional, client, tier_0 professional, unverified professional, outsider). No real identities or personal data were used.

Staging-only setup was applied on the deployed staging API machine by `scripts/e2e-ep03-seed.mjs`:

- **Verification lanes:** professional identity/trade/kyc (`tier_1`), client kyc (`tier_1`), tier_0 professional identity/trade (no KYC) — approved through `admin.open_verification_review` + `admin.record_verification_decision` with `admin@hivorr.com` as reviewer.
- **Operator fee configuration:** one effective-dated NGN row at `1000` bps (10%), created by the staging seed (no product default).
- **Synthetic client float:** append-only ledger deposit entry `EP03-E2E-FLOAT-mxwj0y3v-7itv` (id `01a295f8-1c7a-72f8-9843-3bdb45c2a224`) for `5000.0000 NGN`, created for staging test mode only.
- **Unverified accept/deliver deny setup:** one job/application/engagement (`01a295fa-40e9-71f8-b4db-ec2e4bdfad8d`, milestone `01a295fa-4197-779d-bc78-06d74a449663`, `100.0000 NGN`). The draft application was placed into `SUBMITTED` by the staging seed solely so the client could accept it; the deployed `services.engagement.deliver` capability check is what refused the unverified professional in the run.

## 2. Full run log

Command:

```
node scripts/e2e-ep03.mjs --base https://staging.hivorr.com --api-base https://staging.hivorr.com/api --accounts artifacts/e2e/ep03-accounts.json --out artifacts/e2e/ep03-staging-run.json
```

```
PASS  staging readiness is ready (release b39a40705fdbf0a46c196b2702b2a7ee45f7e855, database ok)
PASS  staging readiness reports environment staging
PASS  staging readiness reports the deployed release digest
PASS  professional synthetic account signs in on the deployed API
PASS  professional session is readable
PASS  professional session matches the prepared synthetic account
PASS  client synthetic account signs in on the deployed API
PASS  client session is readable
PASS  client session matches the prepared synthetic account
PASS  tier0 synthetic account signs in on the deployed API
PASS  tier0 session is readable
PASS  tier0 session matches the prepared synthetic account
PASS  unverified synthetic account signs in on the deployed API
PASS  unverified session is readable
PASS  unverified session matches the prepared synthetic account
PASS  outsider synthetic account signs in on the deployed API
PASS  outsider session is readable
PASS  outsider session matches the prepared synthetic account
PASS  verified professional activates Offer services
PASS  client activates Hire
PASS  tier_0 professional activates Offer services
PASS  unverified professional activates Offer services
PASS  seeded professional holds publish, apply, deliver and earnings capabilities at tier_1
PASS  seeded client holds post, review and fund capabilities at tier_1
PASS  tier_0 professional has publish/apply/deliver but not earnings.receive
PASS  unverified professional has no publish, apply or deliver capability
PASS  verified professional creates a service listing draft
PASS  verified professional publishes the service listing
PASS  requester discovers the published service through server-side search
PASS  requester posts and publishes a job
PASS  verified professional submits an application
PASS  client accepts the professional's application
PASS  client creates the engagement from the accepted application
PASS  client funds the milestone into escrow
PASS  professional submits the milestone deliverable
PASS  client approves the milestone and server marks it release-eligible
PASS  client releases the milestone; escrow releases and platform fee is posted
PASS  engagement completes when all milestones are released
PASS  earnings show server-computed gross, fee and net matching the release
PASS  caller earnings read model matches the engagement earnings
PASS  client submits a review after completion
PASS  professional submits a review after completion
PASS  double-blind reviews reveal to both parties after both submit
PASS  client opens an engagement-scoped message thread
PASS  client sends a message in the engagement thread
PASS  professional replies in the engagement thread
PASS  participants read the thread messages
PASS  reconciliation statement shows escrow in, release out and platform fee
RECON  escrowIn=1000.0000 released=1000.0000 platformFee=100.0000 held=0.0000 refunded=0.0000
PASS  unverified professional may hold a private listing draft
PASS  unverified professional cannot publish a service
PASS  unverified listing draft stays out of public discovery
PASS  unverified professional may hold a private application draft
PASS  unverified professional cannot apply to a job
PASS  client funds the unverified deny engagement (staging setup)
PASS  unverified professional cannot accept or deliver work
PASS  client funds the tier_0 deny milestone
PASS  tier_0 professional can deliver work while verified
PASS  client approves the tier_0 milestone
PASS  tier_0 professional cannot receive released earnings
PASS  tier_0 release refusal leaves the escrow held
PASS  tier_0 withdrawal eligibility is refused with KYC_REQUIRED
PASS  tier_0 professional cannot withdraw
PASS  client opens a services dispute on the held milestone
PASS  non-party cannot read the contract
PASS  non-party cannot read the milestone
PASS  non-party cannot read the escrow statement
PASS  non-party cannot read the messages
PASS  non-party cannot read the message thread
PASS  non-party cannot read the dispute
PASS  non-party cannot read dispute evidence
PASS  non-party cannot list engagement disputes
PASS  non-party cannot list milestones
PASS  non-party cannot read appointments
PASS  non-party cannot read reviews
PASS  non-party cannot read engagement earnings
PASS  client cannot supply rank or score parameters to discovery
PASS  client cannot supply rank or weight parameters to job discovery
PASS  client cannot supply fee, eligibility or total amount on engagement creation
PASS  client cannot supply an amount or fee when funding escrow
PASS  client cannot supply a platform fee or eligibility when releasing
NOTE  all staging evidence uses synthetic accounts and Paystack test-mode staging; no production path was touched

e2e:ep03: OK ΓÇö 80 PASS line(s); wrote C:\Project\Hivorr\artifacts\e2e\ep03-staging-run.json
```

## 3. Reconciliation statement from staging postings

Full-cycle engagement `01a295fc-2482-7264-9bef-248641efb4eb`, milestone `01a295fc-2530-7615-85c1-61ea4b989966`, currency `NGN`.

### API escrow statement (derived from ledger postings)

| Field | Value |
|---|---|
| Escrow in | 1000.0000 NGN |
| Held | 0.0000 NGN |
| Released | 1000.0000 NGN |
| Refunded | 0.0000 NGN |
| Platform fee | 100.0000 NGN |

### Staging ledger postings

Journal entries read from staging `finance.journal_entries` / `finance.postings`:

| Entry kind | Reference | Ledger account | Direction | Amount | Posted at (UTC) |
|---|---|---|---|---|---|
| escrow_hold | SVC-FUND-01a295fc-2530-7615-85c1-61ea4b989966 | escrow | debit | 1000.0000 NGN | 2026-12-21T00:24:22.424Z |
| escrow_hold | SVC-FUND-01a295fc-2530-7615-85c1-61ea4b989966 | user_wallet | credit | 1000.0000 NGN | 2026-12-21T00:24:22.424Z |
| escrow_release | SVC-REL-01a295fc-2530-7615-85c1-61ea4b989966 | escrow | credit | 1000.0000 NGN | 2026-12-21T00:24:39.496Z |
| escrow_release | SVC-REL-01a295fc-2530-7615-85c1-61ea4b989966 | fee_revenue | debit | 100.0000 NGN | 2026-12-21T00:24:39.496Z |
| escrow_release | SVC-REL-01a295fc-2530-7615-85c1-61ea4b989966 | user_wallet | debit | 900.0000 NGN | 2026-12-21T00:24:39.496Z |

Escrow hold entry `01a295fc-3d74-7651-b053-b475492eaedc`: client wallet credited `1000.0000 NGN`, escrow debited `1000.0000 NGN`.

Escrow release entry `01a295fc-7d63-7f09-9065-15594c4eb17f`: escrow credited `1000.0000 NGN`, fee revenue debited `100.0000 NGN`, professional wallet debited `900.0000 NGN`; earnings entry `01a295fc-8378-7ae9-ae09-a1cd4d1e86f8` records gross `1000.0000`, fee `100.0000`, net `900.0000` NGN.

## 4. Deny-path evidence

| Deny path | Deployed result |
|---|---|
| Unverified professional cannot publish | `VERIFICATION_REQUIRED` (listing draft created but publish refused; draft absent from public discovery) |
| Unverified professional cannot apply | `VERIFICATION_REQUIRED` (application draft created but submit refused) |
| Unverified professional cannot accept/deliver work | `VERIFICATION_REQUIRED` |
| `tier_0` cannot receive released earnings | `KYC_REQUIRED`; escrow remains held (`100.0000 NGN`) |
| `tier_0` cannot withdraw | Eligibility `KYC_REQUIRED`; withdrawal refused with `KYC_REQUIRED` |
| Non-party cannot read contract | 404 |
| Non-party cannot read milestone | 404 |
| Non-party cannot read escrow statement | 404 |
| Non-party cannot read messages / thread | 404 / 404 |
| Non-party cannot read dispute / evidence / list | 404 / 404 / 404 |
| Non-party cannot list milestones / appointments / reviews / engagement earnings | 404 / 404 / 404 / 404 |
| Client cannot supply rank/score or rank/weight parameters | VALIDATION_FAILED / VALIDATION_FAILED |
| Client cannot supply fee/eligibility/total amount on engagement creation | VALIDATION_FAILED |
| Client cannot supply amount/fee on funding | VALIDATION_FAILED |
| Client cannot supply platform fee/eligibility on release | VALIDATION_FAILED |

## 5. Defects found and fixed during staging verification

1. **Non-party contract/milestone/dispute-list reads relied on RLS only.** The staging API database role has `rolbypassrls = true`, so service-layer participant filters are required as the authoritative check (RLS remains the second line). Explicit participant filters were added to `ServicesEngagementsService.getDetail`, `ServicesMilestonesService.loadParticipantEngagement` (all milestone reads/writes) and `ServicesDisputesService.listEngagementDisputes`, with unit assertions in the corresponding service test suites.
2. **Native select text could shift 1px when webfonts loaded after the control was first laid out.** The slice harness now forces a relayout of each `select` after `document.fonts.ready`; this removed the CI/local 1px drift without changing any baseline image or design token.
3. **Schema baseline omitted `platform.schema_migrations`.** Restored from the CI schema snapshot; `db:diff` reports no schema change.

## 6. Scope and limits

- This is staging test-mode evidence only; Paystack test mode is not production proof and no live money moved.
- The visual gate and full unit/integration/worker/migration/static/build checks passed in PR #307 CI; the staging deployment smoke test verified the API release identity.
- Staging seed actions are recorded here and in the staging database audit/case/ledger rows; no secrets or passwords are included in this evidence.
