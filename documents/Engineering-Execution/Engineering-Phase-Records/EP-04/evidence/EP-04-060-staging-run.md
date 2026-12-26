# EP-04-060 — EP-04 E2E suite and staging verification evidence

| Field | Value |
|---|---|
| **Task** | `EP-04-060` — EP-04 E2E suite and staging verification |
| **Evidence date** | 2026-12-26 |
| **Environment** | Deployed staging only (`https://staging.hivorr.com`), synthetic accounts and test-mode/synthetic provider data |
| **Final staging release SHA** | `1ef2cf92497ce12b170ced3daf060b93943cf8e6` (explicitly matched by `--expect-release-sha`) |
| **Staging health at run** | live/ready `200`; `environment: staging`, `status: ready`, `configuration: ok`, `database: ok` |
| **Run window (UTC)** | `2026-12-26T11:13:28.249Z` → `2026-12-26T11:27:41.510Z` |
| **E2E run id** | `my4biie8-7icg` |
| **Result** | **233 PASS, 0 FAIL, 3 NOTE, 1 disclosed LIMIT**; seed preparation 8 PASS / 0 FAIL |
| **Visual regression** | **237/237 baseline PNGs byte-identical, 0 pixel differences** after recapturing `visual/slice-current` from final code |
| **Production impact** | None: no production deployment, no live money movement, no production token or personal data |
| **Founder approval** | APPROVED — 2026-12-26 — `FOUNDER-EP-04-060-2026-12-26` (completion approved; recorded residual conditions accepted/dispositioned) |

## 1. Commands and provenance

Code/staging commits and workflow provenance:

- PR #337 (`fix/ep04-060-buy-checkout`): owner-only pickup table + `GeoMarketDistanceProvider` checkout wiring, merged `ff29db1efa1da26e66df7d9017b75720bf0e5fe1`; CI `51921925419` success; deploy `51922449722` success.
- PR #339 (`test/ep04-060-e2e-assertions`): E2E assertion alignment, merged `407db546807af6dbff23b1561cea3f8d948e88c9`; CI `51926926456` success; deploy `51927408847` success.
- PR #341 (`fix/ep04-060-remediation`): specialist-finding remediation — cart-scoped security-definer pickup read + definer-select policy under forced RLS, seed staging guard/idempotency/no password output, API-driven refund/dispute errands, expected-release-SHA binding, real thread deny checks, DB privilege/RLS probes and additional unit tests; merged `07c3984bbb38836a7ad2099c108fed3ee4ad25e5`; CI `51934754046` success; deploy `51935272615` success.
- PR #343 (`fix/ep04-060-e2e-seed-check`): corrected seed lane-count assertion (14 role/lane approvals) and removed stale seed-assisted note; merged **`1ef2cf92497ce12b170ced3daf060b93943cf8e6`**; CI `51938083369` on PR and staging CI `51938625113` success; Staging Fly deployment `51938625059` success; Protected branch guard `51938625061` success; Staging deployment gate `51938625100` success.
- Final health verification 2026-12-26T11:32:15Z: `/api/v1/health/live` and `/api/v1/health/ready` both `200` with `releaseSha 1ef2cf92497ce12b170ced3daf060b93943cf8e6`, `status: ready`, `configuration: ok`, `database: ok`.

E2E commands executed from `C:\Project\Hivorr` against deployed staging:

```powershell
# 1. Register fresh synthetic accounts (no real PII); strip password before uploading seed input
node scripts/e2e-ep04.mjs --base https://staging.hivorr.com --prepare --accounts artifacts/e2e/ep04-accounts.json
# node script removes password from ep04-accounts-run13-input.json for container upload

# 2. Seed staging-only synthetic lanes/payouts/taxonomy/fees/float/deny fixtures with fail-closed guard
flyctl ssh sftp put scripts/e2e-ep04-seed.mjs /app/e2e-ep04-seed-run13.mjs -a hivorr-staging-api
flyctl ssh sftp put artifacts/e2e/ep04-accounts-run13-input.json /app/ep04-accounts-run13.json -a hivorr-staging-api
flyctl ssh console -a hivorr-staging-api -C "node /app/e2e-ep04-seed-run13.mjs --confirm-staging --accounts /app/ep04-accounts-run13.json --out /app/ep04-accounts-run13-seeded.json"
flyctl ssh sftp get /app/ep04-accounts-run13-seeded.json artifacts/e2e/ep04-accounts-run13-seeded.json -a hivorr-staging-api
# host merged seed metadata into local synthetic accounts file; verified seeded output has no password

# 3. Full deployed-staging E2E suite bound to exact final staging SHA
node scripts/e2e-ep04.mjs --base https://staging.hivorr.com --expect-release-sha 1ef2cf92497ce12b170ced3daf060b93943cf8e6 --accounts artifacts/e2e/ep04-accounts.json --out artifacts/e2e/ep04-staging-run-13.json

# 4. Seed target-guard negative checks (dummy DATABASE_URL, exits 2 before connect)
#    HIVORR_ENV=production --confirm-staging             -> exit 2 (refuses non-staging env)
#    HIVORR_ENV=staging without --confirm-staging        -> exit 2 (requires explicit confirmation)
#    --confirm-staging --base https://example.com        -> exit 2 (refuses non-staging host)
```

Staging-only support operations for the test window:

- The staging worker was scaled to 1 for E2E proof scanning after verifying `hivorr-staging-clamav` listened on its private port. The deployment workflow retains its idle shape.
- Proof-of-delivery content was a deterministic synthetic 1×1 PNG uploaded through the server-issued signed URL; no personal/customer images were used.
- The staging-only `MAPBOX_ACCESS_TOKEN` server secret was used; no token value appears in this evidence.
- The seed script requires `HIVORR_ENV=staging`, `--confirm-staging`, an allowlisted `https://staging.hivorr.com` base/API base and synthetic `@example.test` account emails; it exits 2 before connecting on any guard failure. The container seed input was stripped of the synthetic password and the seed output contains no password. After the run, all uploaded `/app/ep04-accounts*.json` and `/app/e2e-ep04-seed*.mjs` files were removed from the staging API container and its `/app` listing verified to contain only runtime directories.
- Raw local artifacts (gitignored): `artifacts/e2e/ep04-staging-run-13.log` (SHA-256 `1ae66d69c2ace3217bfa6bd5162d30e50b7ed7d4bc1b52597dfb2f4b4665e03d`), `artifacts/e2e/ep04-staging-run-13.json` (SHA-256 `4b1f8ae9da9d167a0029dc166cf3f7b9d91f5535847d493f44d62eaa1238e18b`), `artifacts/e2e/ep04-seed-run13.log` (SHA-256 `944417835b7318dabf49403c3083cc292929c263190bf54dfcd8104045c7819d`). Results are reproduced below so evidence does not depend on ignored local artifacts.

## 2. Deployed digest and readiness

```json
{
  "releaseSha": "1ef2cf92497ce12b170ced3daf060b93943cf8e6",
  "environment": "staging",
  "status": "ready",
  "configuration": "ok",
  "database": "ok",
  "checkedAt": "2026-12-26T11:13:30.931Z"
}
```

## 3. Buy cycle and split/reconciliation evidence

Full Buy cycle passed on deployed staging: buyer discovery/cart → checkout quote → order placement (idempotent) → funding held in escrow → seller accept/ready/invoice → geo-radius dispatch offer → approved rider accept → ordered delivery stops/progress → proof-of-delivery upload + worker malware scan `CLEAN` → recipient confirmation code → delivery completion → buyer confirmation → seller/rider earnings → split settlement → double-blind ratings → order messaging (buyer/seller/rider thread).

- **Order settlement/reconciliation statement** (`market.buy`, settlement `01a2b210-dca5-7cee-965b-97ed48aa9a3d`, activity `01a2b210-abe5-7a74-aac1-43b14944aee2`): escrowIn `20500.0000`, released `20500.0000`, held `0.0000`, refunded `0.0000`, sellerPayout `19000.0000`, riderPayout `400.0000`, platformFee `1100.0000`, releaseTrigger `CONFIRMED`.
- **Split invariant checks (computed booleans):**
- `market.buy` `01a2b210-abe5-7a74-aac1-43b14944aee2` settlement `01a2b210-dca5-7cee-965b-97ed48aa9a3d`: buyerPayment `20500.0000`, sellerPayout `19000.0000`, riderPayout `400.0000`, platformFee `1100.0000`, deliveryFee `500.0000`, platformDeliveryMargin `100.0000`, holds `true`
- `errands.request` `01a2b213-f81e-70e0-a2f3-768d41f98274` settlement `01a2b214-6e6c-70f6-a926-131348e3bb7d`: buyerPayment `500.0000`, sellerPayout `0.0000`, riderPayout `400.0000`, platformFee `100.0000`, deliveryFee `500.0000`, platformDeliveryMargin `100.0000`, holds `true`
- **Seller earnings:** server-derived itemSubtotal/sellerCommission/sellerPayout matched the settlement allocation.
- **Rider earnings:** server-derived deliveryFee/platformDeliveryMargin/riderPayout matched the settlement allocation.

## 4. Errand cycle and cancel/refund/dispute evidence

Full Errand cycle passed on deployed staging: draft create/update → server quote review → submit → fund → shared pool visibility → geo-radius dispatch offer → rider accept → pickup/transit/arrival stops → proof-of-delivery scan `CLEAN` → confirmation code → completion → requester confirm → split settlement → double-blind ratings → errand message thread. The errand settlement statement showed buyerPayment/deliveryFee `500.0000`, rider payout `400.0000`, platform fee `100.0000`, seller leg `0.0000`; split invariant held.

- **Pre-dispatch cancellation/refund (API-driven):** fresh errand created, reviewed, submitted, funded and cancelled through deployed APIs; settlement `01a2b217-27cf-746e-966a-b5074d88b082`: escrowIn `500.0000`, refunded `500.0000`, held `0.0000`, released `0.0000`; requester wallet available balance before `49500.0000`, while held `49000.0000`, after refund `49500.0000`; cancellation replay and refund posting replay were idempotent.
- **Post-assignment cancellation/dispute routing (API-driven):** fresh errand created, reviewed, submitted, funded, dispatched and accepted by the approved rider through deployed APIs; cancellation refused with `409 CANCELLATION_NOT_PERMITTED`; dispute opened on assigned errand; settlement `01a2b217-ddae-701c-919b-61454228ac79` stayed status `funded`, escrowState `disputed`, held `500.0000`, released `0.0000`, refunded `0.0000`; dispute reference `DSP-743918AAB`; confirmation refused with `409 RELEASE_NOT_PERMITTED`; party-only evidence upload metadata passed.

## 5. Deny-path evidence

- **Unapproved seller:** publish `VERIFICATION_REQUIRED`; inventory adjust `VERIFICATION_REQUIRED`; seeded paid order accept/fulfil `403 VERIFICATION_REQUIRED`.
- **Unapproved rider:** shared pool `VERIFICATION_REQUIRED`; assignments `VERIFICATION_REQUIRED`; seeded offer accept `403 VERIFICATION_REQUIRED`; withdrawal eligibility reasons `LANE_NOT_APPROVED, INSUFFICIENT_FUNDS`; withdrawal `PAYEE_NOT_ELIGIBLE`.
- **`tier_0` / unapproved payee:** tier_0 eligibility `KYC_REQUIRED, INSUFFICIENT_FUNDS, LIMIT_NOT_CONFIGURED`, withdrawal `KYC_REQUIRED`; unapproved seller eligibility `LANE_NOT_APPROVED, INSUFFICIENT_FUNDS`, withdrawal `PAYEE_NOT_ELIGIBLE`.
- **Non-party reads:** store `404`, product `404`, errand/events/review/lifecycle/settlement/disputes/ratings `404`, existing order/errand message threads `404` and outsider message POST `404`/`404`; order/events/settlement/seller detail/seller invoice/disputes/ratings `404`; assignment/delivery/delivery events/confirmation code/proof-of-delivery/dispute `404`.
- **Public storefront projection:** catalogue read `200` returned only allowlisted public keys; `pickupAddress`, `ownerAccountId` and `businessId` were absent.
- **Self-dealing/self-accept:** seller adding own product to cart `SELF_DEALING_FORBIDDEN`; seeded database rejection of self-assignment offer `true`.
- **Client authority/forged fields:** all 15 forged-field probes rejected at the API boundary with `400 VALIDATION_FAILED`: cartItemPrice, productStatus, catalogueRank, checkoutAuthority, placeOrderAuthority, errandCreateAuthority, providerProfileAuthority, dispatchAuthority, assignmentAcceptAuthority, sellerWithdrawAuthority, errandCancelAuthority, ratingAuthority, disputeAuthority, errandSubmitAuthority, orderCancelAuthority.
- **Geo/provider verification:** all geo-dependent staging steps returned `200`: checkout `200`, order dispatch `200`, errand review `200`, errand submit `200`, errand dispatch `200`. Geo failures in provider unit tests fail closed with `503 GEO_PROVIDER_UNAVAILABLE`.

## 6. Visual regression evidence

Commands executed from the final code revision:

```powershell
pnpm build:all
node scripts/slice-e2e.mjs --out visual/slice-current
pnpm visual:check -- --baseline visual/slice-baseline --current visual/slice-current
pnpm visual:identity
```

Results:

- `slice-e2e: OK — images in C:\Project\Hivorr\visual\slice-current` (all browser/keyboard/SSE/EP-04 checks passed).
- `visual:check: no visual change` — baseline 237 images, current 237 images, threshold 0.100%, tolerance 0/channel, **0 differences**, no added/removed/changed files.
- `visual:identity: OK — repeated slice captures are byte-identical` — 237 baseline PNGs, 237 current PNGs, 0 byte differences, manifest matches.
- Approved `visual/slice-baseline/` was not modified. Seller store profile dialog pickup fields/validation/privacy note are covered by new unit/helper tests; the dialog-open state is not separately captured in the baseline (captured screens have the dialog closed) and is recorded as a residual UI-verification limitation.

## 7. Disclosed limitations / notes

- dual-control dispute outcome request/decision stays on the control portal (control host session not available to this app-stage runner); open dispute, locked escrow and party-only evidence are proven above
- Dual-control dispute resolution (control-host operator approvals) was not exercised by the app-audience staging runner; it is covered by repository integration/API/DB tests and requires control-host credentials.
- refund/dispute evidence recorded (true refund statement, true disputed settlement)
- all staging evidence uses synthetic accounts and test-mode staging; no production path or real money was touched

Additional residual limitations / founder disposition items:

- Staging E2E uses **Paystack test mode**, synthetic accounts/data and a **staging-only Mapbox token**; it is not proof of production provider behavior, live-money settlement, Mapbox production SLA/cost, or compliance.
- Dual-control dispute resolution (approve/reject outcomes) requires control-host credentials and was not exercised by this app-audience staging runner; covered by repository integration/API/DB tests.
- Checkout distance resolution still performs bounded geocoding/distance calls inside the checkout/order transaction (existing seam); moving geocoding outside the lock is a scalability refinement, not a correctness/fail-closed defect.
- The seller store dialog's open state is not a separate visual-baseline capture; the captured seller profile screen remains byte-identical, and pickup fields/validation/payload/privacy note have component/helper tests.
- Evidence/task records are working-tree governance documents following the existing EP-04 task-document pattern; the deployed staging code digest is `1ef2cf92497ce12b170ced3daf060b93943cf8e6`.
- Pre-implementation planning consultation was not obtained before the founder-directed mid-task Buy-fix scope change; disclosed process deviation for founder disposition.
- Staging worker is scaled to 0 in idle shape; for E2E it was scaled to 1 so proof scanning could complete. E2E run duration is dominated by worker proof-scan polling.

## 8. Full PASS lists

### 8.1 Seed preparation (`ep04-seed-run13.log`)

- PASS - seeded verification lanes (identity:approved, seller:approved, kyc:approved, identity:approved, logistics:approved, kyc:approved, identity:approved, seller:approved, identity:approved, kyc:approved, identity:approved, kyc:approved, kyc:approved, kyc:approved)
- PASS - seeded verified synthetic payout destinations for 5 payees
- PASS - seeded synthetic product taxonomy category 01a2b0d6-c5a9-72e7-9395-92cc41448758
- PASS - seeded NGN delivery fee configuration 01a2b0d6-c7cf-7f64-bdd1-366744079e38 (8000 bps rider share)
- PASS - seeded NGN seller commission configuration 01a2b0d6-caa8-7757-b5b7-e5a345fa932c (500 bps)
- PASS - seeded deny order 01a2b20e-04e1-7cb9-a726-575f458aa700 and unapproved-rider assignment 01a2b20e-0719-77bf-8f14-4bb24f69bb16
- PASS - database rejected a self-assignment offer (provider = requester)
- PASS - seeded buyer/requester synthetic float (50000.0000 NGN each)

### 8.2 Deployed staging E2E (`ep04-staging-run-13.log`, 233 PASS)

- PASS - --expect-release-sha must name the exact 40-hex staging release SHA
- PASS - staging readiness is ready (release 1ef2cf92497ce12b170ced3daf060b93943cf8e6, database ok, configuration ok)
- PASS - staging readiness reports environment staging
- PASS - staging readiness reports the deployed release digest
- PASS - staging readiness matches expected candidate release 1ef2cf92497ce12b170ced3daf060b93943cf8e6
- PASS - buyer synthetic account signs in on the deployed API
- PASS - buyer session is readable
- PASS - buyer session matches the prepared synthetic account
- PASS - requester synthetic account signs in on the deployed API
- PASS - requester session is readable
- PASS - requester session matches the prepared synthetic account
- PASS - seller synthetic account signs in on the deployed API
- PASS - seller session is readable
- PASS - seller session matches the prepared synthetic account
- PASS - rider synthetic account signs in on the deployed API
- PASS - rider session is readable
- PASS - rider session matches the prepared synthetic account
- PASS - tier0seller synthetic account signs in on the deployed API
- PASS - tier0seller session is readable
- PASS - tier0seller session matches the prepared synthetic account
- PASS - unapprovedSeller synthetic account signs in on the deployed API
- PASS - unapprovedSeller session is readable
- PASS - unapprovedSeller session matches the prepared synthetic account
- PASS - unapprovedRider synthetic account signs in on the deployed API
- PASS - unapprovedRider session is readable
- PASS - unapprovedRider session matches the prepared synthetic account
- PASS - outsider synthetic account signs in on the deployed API
- PASS - outsider session is readable
- PASS - outsider session matches the prepared synthetic account
- PASS - buyer activates Buy
- PASS - requester activates Errand
- PASS - seller activates Sell
- PASS - rider activates Provide logistics
- PASS - tier_0 seller activates Sell
- PASS - unapproved seller activates Sell
- PASS - unapproved rider activates Provide logistics
- PASS - seeded buyer holds cart, place-order and cancel capabilities at tier_1
- PASS - seeded requester holds errand create, cancel and track capabilities at tier_1
- PASS - seeded seller holds publish, fulfil, invoice and earnings capabilities at tier_1
- PASS - seeded rider holds pool, progress, complete and earnings capabilities at tier_1 (acceptance also requires a verified payout destination)
- PASS - tier_0 seller holds sell capabilities but not earnings.receive
- PASS - unapproved seller holds draft capability but not publish/fulfil capabilities
- PASS - unapproved rider holds no earnings or withdraw capabilities
- PASS - approved rider creates or refreshes its provider profile (201)
- PASS - rider provider profile is active, available and bound to the synthetic rider
- PASS - approved seller has an active store with a private pickup address (201)
- PASS - seller reads its own store through /market/stores/mine
- PASS - approved seller creates a product draft (201)
- PASS - approved seller adjusts inventory to 10 available units
- PASS - approved seller publishes the product
- PASS - buyer discovers the published product with server-returned price and stock
- PASS - buyer add-to-cart requires the seller product from catalogue setup
- PASS - buyer adds two units to the cart with server line subtotal (201)
- PASS - buyer updates the cart line quantity with server totals
- PASS - buyer receives a server-computed checkout quote (200)
- PASS - buyer places an order with the server quote (201)
- PASS - order placement is idempotent and returns the same order
- PASS - buyer funds the order into held escrow (201)
- PASS - order funding is idempotent and does not double-post
- PASS - buyer order detail shows PAID with server paidAt
- PASS - seller reads the incoming paid order (200)
- PASS - seller accepts the paid order and reserves stock (200)
- PASS - seller marks the order ready for dispatch (200)
- PASS - seller issues an immutable server-generated invoice
- PASS - invoice issuance is idempotent
- PASS - buyer broadcasts the order and the server offers it to ranked providers (200)
- PASS - approved rider sees the order offer in its assignment list
- PASS - approved rider accepts the order dispatch assignment (200)
- PASS - order detail reflects DISPATCHED with the assigned rider
- PASS - post-dispatch buyer cancellation is refused with CANCELLATION_NOT_PERMITTED
- PASS - assigned rider receives the delivery with ordered stops (200)
- PASS - rider marks pickup and the delivery moves to PICKED_UP
- PASS - first delivery stop is ARRIVED after pickup
- PASS - rider completes the pickup stop
- PASS - rider starts transit and the delivery moves to IN_TRANSIT
- PASS - rider arrives at drop-off and the stop is ARRIVED
- PASS - rider completes the drop-off stop
- PASS - rider order proof-of-delivery metadata is recorded with a PENDING scan state (201)
- PASS - rider order proof-of-delivery bytes are stored through the signed upload URL (200)
- PASS - rider order proof-of-delivery is scanned CLEAN by the staging worker before completion (scanState=CLEAN)
- PASS - recipient buyer reads the single-use delivery confirmation code
- PASS - assigned rider cannot read the recipient confirmation code
- PASS - rider completes the delivery with proof and recipient code (200)
- PASS - order detail reflects DELIVERED with server deliveredAt
- PASS - buyer confirms delivery and the order completes (200)
- PASS - order confirmation replay is idempotent
- PASS - order settlement statement shows escrow in, seller payout, rider payout and platform fee (200)
- PASS - split invariant holds for the order settlement (buyerPayment = sellerPayout + riderPayout + platformFee)
- PASS - seller earnings show the server-derived gross, commission and net for the order
- PASS - rider earnings show the server-derived fee, margin and payout for the order
- PASS - buyer submits a rating for the seller after completion
- PASS - seller submits a rating for the buyer after completion
- PASS - buyer submits a rating for the rider after completion
- PASS - rider submits a rating for the buyer after completion
- PASS - double-blind order ratings reveal to the buyer only after both counterparties submit
- PASS - reviewed buyer posts one immutable response to a revealed rating
- PASS - server-computed seller rating aggregate reflects revealed ratings only
- PASS - buyer opens an order-scoped message thread (201)
- PASS - buyer sends an order thread message
- PASS - seller replies in the order thread
- PASS - assigned rider participates in the order thread
- PASS - order participants read the thread messages
- PASS - requester creates an errand draft (201)
- PASS - requester reads the errand draft detail
- PASS - requester updates the errand draft
- PASS - requester reviews the server-computed errand quote (200)
- PASS - requester submits the errand into the shared pool (200)
- PASS - requester funds the errand quote into held escrow (201)
- PASS - errand funding is idempotent and does not double-post
- PASS - approved rider sees the submitted errand in the shared request pool
- PASS - requester broadcasts the errand to ranked providers (200)
- PASS - approved rider sees the errand offer in its assignment list
- PASS - approved rider accepts the errand assignment (200)
- PASS - errand detail reflects ASSIGNED with the accepting rider
- PASS - errand cancellation after provider assignment is refused with CANCELLATION_NOT_PERMITTED
- PASS - assigned rider receives the errand delivery (200)
- PASS - rider marks errand pickup and the delivery moves to PICKED_UP
- PASS - errand lifecycle reflects IN_PROGRESS after rider pickup
- PASS - errand pickup stop is present after pickup
- PASS - rider transits and arrives at errand drop-off
- PASS - rider errand proof-of-delivery metadata is recorded with a PENDING scan state (201)
- PASS - rider errand proof-of-delivery bytes are stored through the signed upload URL (200)
- PASS - rider errand proof-of-delivery is scanned CLEAN by the staging worker before completion (scanState=CLEAN)
- PASS - requester reads the errand delivery confirmation code
- PASS - rider completes the errand delivery (200)
- PASS - errand lifecycle shows DELIVERED with the server 48-hour auto-release timestamp
- PASS - requester confirms errand completion (200)
- PASS - errand settlement statement shows escrow in, rider payout and platform fee with zero seller leg (200)
- PASS - split invariant holds for the errand settlement (buyerPayment = riderPayout + platformFee)
- PASS - double-blind errand ratings reveal after requester and rider both submit
- PASS - requester opens an errand-scoped message thread (201)
- PASS - requester sends an errand thread message
- PASS - assigned rider reads the errand thread messages
- PASS - requester creates a second errand draft for cancellation (201)
- PASS - requester cancels an unfunded errand draft with refundRoute NOT_REQUIRED
- PASS - requester creates an errand for API-driven pre-dispatch refund (201)
- PASS - requester reviews the API-created refund errand quote (200)
- PASS - requester submits the API-created refund errand (200)
- PASS - requester reads wallet balance before cancellation (200)
- PASS - requester funds the API-created pre-dispatch errand into held escrow (201)
- PASS - funding reduces requester available wallet balance by the held amount
- PASS - requester cancels the funded errand before dispatch with FULL_REFUND route
- PASS - pre-dispatch cancellation settlement is refunded with zero payee/platform legs (200)
- PASS - pre-dispatch refund returns the requester wallet balance to its pre-funding figure
- PASS - pre-dispatch cancellation replay is idempotent
- PASS - refund replay does not double-post a second refund entry
- PASS - requester creates an errand for API-driven post-assignment dispute (201)
- PASS - requester reviews the API-created dispute errand quote (200)
- PASS - requester submits the API-created dispute errand (200)
- PASS - requester funds the API-created dispute errand into held escrow (201)
- PASS - requester broadcasts the API-created dispute errand (200)
- PASS - approved rider sees the API-created dispute errand offer
- PASS - approved rider accepts the API-created dispute errand assignment (200)
- PASS - post-assignment cancellation is refused with CANCELLATION_NOT_PERMITTED (routes to dispute)
- PASS - requester opens the post-assignment errand dispute (201)
- PASS - errand status moves to DISPUTED when the dispute opens
- PASS - open dispute marks the escrow disputed and keeps funds held (200)
- PASS - requester confirmation cannot release a disputed escrow (409 RELEASE_NOT_PERMITTED)
- PASS - errand cancellation stays refused while disputed
- PASS - dispute path leaves the settlement held and disputed with no duplicate release or refund
- PASS - requester lists the open errand dispute
- PASS - assigned rider lists the open errand dispute as a party
- PASS - non-party cannot read the errand dispute
- PASS - non-party cannot list another requester's errand disputes
- PASS - dispute party begins private evidence upload (201)
- PASS - dispute evidence metadata is party-only
- PASS - unapproved seller owns the seeded storefront fixture
- PASS - unapproved seller may hold a private product draft
- PASS - unapproved seller cannot publish a product (403 VERIFICATION_REQUIRED)
- PASS - unapproved seller cannot manage inventory (403 VERIFICATION_REQUIRED)
- PASS - unapproved seller cannot list incoming orders (403 VERIFICATION_REQUIRED)
- PASS - seeded paid order fixture exists for the unapproved seller fulfil denial
- PASS - unapproved seller cannot accept/fulfil the seeded paid order (403 VERIFICATION_REQUIRED)
- PASS - unapproved rider cannot browse the shared request pool (403 VERIFICATION_REQUIRED)
- PASS - unapproved rider cannot list dispatch assignments (403 VERIFICATION_REQUIRED)
- PASS - seeded offered assignment fixture exists for the unapproved rider accept denial
- PASS - unapproved rider cannot accept the seeded dispatch offer (403 VERIFICATION_REQUIRED)
- PASS - unapproved rider withdrawal eligibility is refused with LANE_NOT_APPROVED
- PASS - unapproved rider cannot withdraw earnings (403 PAYEE_NOT_ELIGIBLE)
- PASS - tier_0 seller withdrawal eligibility is refused with KYC_REQUIRED
- PASS - tier_0 seller cannot withdraw earnings (403 KYC_REQUIRED)
- PASS - unapproved seller withdrawal eligibility is refused with LANE_NOT_APPROVED
- PASS - unapproved seller cannot withdraw earnings (403 PAYEE_NOT_ELIGIBLE)
- PASS - public storefront projection is readable without pickup/private owner fields
- PASS - errand message thread exists before non-party message deny checks
- PASS - order message thread exists before non-party message deny checks
- PASS - errand exists before non-party thread deny check
- PASS - non-party cannot open a thread on another requester's errand
- PASS - non-party cannot read another seller's store
- PASS - non-party cannot read seller product management detail
- PASS - non-party cannot read another requester's errand
- PASS - non-party cannot read errand events
- PASS - non-party cannot review another requester's errand
- PASS - non-party cannot read errand lifecycle
- PASS - non-party cannot read errand settlement
- PASS - non-party cannot list errand disputes
- PASS - non-party cannot read errand ratings
- PASS - non-party cannot read an existing errand message thread
- PASS - non-party cannot read another buyer's order
- PASS - non-party cannot read order events
- PASS - non-party cannot read order settlement
- PASS - non-party cannot read seller order detail
- PASS - non-party cannot read seller invoice
- PASS - non-party cannot list order disputes
- PASS - non-party cannot read order ratings
- PASS - non-party cannot read an existing order message thread
- PASS - non-party cannot read a dispatch assignment
- PASS - non-party cannot read a delivery
- PASS - non-party cannot read delivery events
- PASS - non-party cannot read a delivery confirmation code
- PASS - non-party cannot read proof of delivery
- PASS - non-party cannot read a commerce dispute
- PASS - non-party cannot post to an existing order message thread
- PASS - non-party cannot post to an existing errand message thread
- PASS - seller activates Buy for self-dealing probe
- PASS - seller cannot add its own product to its cart (403 SELF_DEALING_FORBIDDEN)
- PASS - seed fixture recorded database rejection of a self-assignment dispatch offer (provider = requester)
- PASS - forged cartItemPrice request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged productStatus request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged catalogueRank request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged checkoutAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged placeOrderAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged errandCreateAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged providerProfileAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged dispatchAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged assignmentAcceptAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged sellerWithdrawAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged errandCancelAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged ratingAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged disputeAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged errandSubmitAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - forged orderCancelAuthority request is rejected at the API boundary (400 VALIDATION_FAILED)
- PASS - geo-dependent endpoints succeed on deployed staging (200, 200, 200, 200, 200)
