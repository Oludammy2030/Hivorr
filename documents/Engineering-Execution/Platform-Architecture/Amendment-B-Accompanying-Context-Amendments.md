# Amendment B — Accompanying Context Amendments (Draft for Founder Approval)

| Field | Value |
|---|---|
| **Status** | **APPLIED — approved by founder 30 December 2026 / approved for application 1 January 2027** |
| **Date** | 30 December 2026 |
| **Basis** | EES v2.2 Amendment B (EP-09 Hivorr Lab, EP-10 Hivorr Grow); FAR-20 planning approval 30 December 2026 |
| **Purpose** | Record the exact amendments required in the approved context documents before EP-09 implementation may begin |

> These changes touch approved governance documents (`documents/Context/ARCHITECTURE.md`, `Unified-Account-and-Activity-Permission-Matrix.md`). They are **not applied** by this draft and require explicit founder/architect approval. EES v2.2 records them as EP-09 entry-gate conditions.

## 1. `ARCHITECTURE.md` §9.2 — module list

Proposed addition after module 12 (HSI):

- **Hivorr Lab** — schema `lab`; owns Lab projects, templates, brand kits, generation/export jobs, asset metadata and audit-referenced provenance; depends on Identity, Profile, Platform (storage/audit/outbox), Finance (if billed), shared AI foundation (`FND-003`), approved provider adapters. **Proposed — EP-09 `Not started`.**
- **Hivorr Grow** — schema `grow`; owns business growth context references, research jobs/reports, campaign plans, social connections/tokens metadata, measurement records; depends on Identity, Profile, Market/Services read contracts, Lab asset contracts, Platform, shared AI foundation, approved social adapters. **Proposed — EP-10 `Conditional`.**

Also record the shared AI foundation location once decided (`ai` module vs platform-hosted) from FND-003.

## 2. `ARCHITECTURE.md` §16.4 #20 — AI scope

Proposed update of the open decision:

- **APPROVED FOR PLANNING 30 December 2026:** first bounded AI surface is Hivorr Lab text/image generation (Lab MVP: flyers/graphics, PDF/documents, product-to-creative; promo video/audio deferred). Shared AI foundation minimum fail-closed slice approved for planning. **Still OPEN:** specific AI provider(s), model, data-processing basis, residency, retention, commercial model; live provider calls and user-facing AI generation remain blocked until those decisions resolve (and EP-06 entry gate / approved re-scope). HSI security AI stays separate. ÌMỌ̀ runtime remains Phase 4 / not approved.

## 3. `Unified-Account-and-Activity-Permission-Matrix.md` — module capabilities

Proposed addition:

- **Module capabilities are not activities.** `lab.*` and `grow.*` are top-level module-access capability namespaces on the existing unified account; they do not create new account types, activities, or wallets. Suggested baseline capability names (to confirm at FND-001): `lab.access`, `lab.project.read/write`, `lab.asset.publish`, `lab.template.manage`; `grow.access`, `grow.research.run`, `grow.campaign.manage`, `grow.connection.manage`. Eligibility predicates for Lab/Grow (particularly Grow's verified-business-first rule) remain to be approved before EP-09/EP-10 implementation.
- The six approved Explore/Earn activities remain unchanged; Hub visibility is not authorisation; server-side capability/eligibility checks are required for every module route and contextual launch.

## 4. Approval record

| Document | Change applied | Status |
|---|---|---|
| `ARCHITECTURE.md` §9.2 | Added modules 13–14 (`lab`, `grow`) and updated count to fourteen | **Applied** |
| `ARCHITECTURE.md` §16.4 #20 | Recorded bounded AI scope for planning; provider/data-processing/residency/retention/commercial model remain OPEN | **Applied** |
| `Unified-Account-and-Activity-Permission-Matrix.md` §9.6 | Recorded top-level module capabilities `lab.*`/`grow.*`; baseline names confirmed for FND-001 | **Applied** |
