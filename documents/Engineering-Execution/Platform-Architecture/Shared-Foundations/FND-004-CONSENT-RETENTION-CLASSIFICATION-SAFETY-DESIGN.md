# FND-004 — Consent, Retention, Data Classification & Safety Design Record

| Field | Value |
|---|---|
| **Status** | DRAFT DESIGN RECORD — prepared 1 January 2027; **requires founder/counsel approval on all `[OPEN]` items before implementation** |
| **Task** | `FND-004` (Shared Foundations, EES v2.2 §8.1) |
| **Authority** | Founder planning approvals 30 Dec 2026; `AGENTS.md §4A`; standards §19; `ARCHITECTURE.md §16.4 #7/#16/#20`; FAR-06/13/18/22/23 |
| **Nature** | Governance design proposal only. No legal advice; no production code/schema/config changed. **R1–R5 classifications below are proposals for counsel confirmation, not legal conclusions.** |

---

## 1. Purpose

Define the governance controls that must exist before Hivorr stores or sends product user data to
AI providers/creative pipelines/social integrations, and before Lab/Grow/ÌMỌ̀ production features are
implemented. It does not authorise any provider, storage, retention policy or legal position.

## 2. Data classes (proposed, pending founder/counsel)

| Class | Examples | Product AI provider egress? | Storage/retention default proposal |
|---|---|---|---|
| **D0 — Public** | Published store/product/service listings, public portfolio | Allowed after approved provider allowlist | Existing public retention |
| **D1 — Account/business operational** | User display name, store/business name, product description/price, professional headline | Only with explicit consent/notice and minimisation; provider allowlist | Retention `[OPEN]`; delete on account deletion or approved schedule |
| **D2 — User content / creative input** | Prompts, uploaded brand assets, generated drafts, documents, research briefs | Only with recorded consent/notice; minimised; no unnecessary identifiers; provider must not train/store beyond contract | Retention `[OPEN]`; user-controlled deletion proposal |
| **D3 — Sensitive personal / financial / verification / security** | KYC documents, verification evidence, wallet/ledger data, dispute evidence, HSI security evidence, credentials/secrets | **Never sent to product AI providers**; HSI follows its own governance | Existing separate controls; retention `[OPEN]` |
| **D4 — Secrets/credentials** | API keys, OAuth social tokens, session tokens, passwords | **Never** in prompts, logs, URLs, DB plaintext | Never stored in AI/creative tables; encrypted secret store only |

## 3. Consent model (proposed)

- **Recorded per purpose/scope**: e.g. `lab.generation`, `grow.research`, `grow.social_connection`,
  `ai.assistant_context`, each with account/user, purpose, scope, granted_at, revoked_at, policy
  version, evidence reference. Revocation stops future processing; historical processing record kept
  for audit.
- **Explicit consent** required before D1/D2 content leaves Hivorr to an approved provider or social
  platform; ordinary use of deterministic features (templates, export) does not require AI consent.
- **Third-party connections (social OAuth)** require granular scopes, per-account authorisation,
  encrypted token storage, revocation/disconnect and audit; tokens never rendered/logged/prompted.
- **Consent records and UI** are not implemented by FND-004; the consent store/UI are follow-up
  tasks under FAR-13/Phase 1–3. Legal wording/privacy notice updates are `[OPEN]` for counsel.

## 4. Provider egress rules (proposed)

1. All provider calls go through the shared AI foundation adapter (FND-003); no module calls a
   provider SDK directly.
2. Only providers explicitly approved by founder decision (FAR-06) with a recorded data-processing
   basis may be enabled; default remains `unconfigured` (fail-closed).
3. Per-provider allowlist of data classes (D0/D1/D2 only); D3/D4 blocked by classification, not by
   prompt instruction.
4. Payloads minimised/structured to the task; no raw database access, internal service URLs or
   credentials to providers; bounded context references preferred.
5. Provider status/usage/cost/audit recorded without storing prompt/response content by default;
   content retention is `[OPEN]`.
6. Provider outage/removal degrades AI features only; deterministic marketplace/wallet/security
   controls continue.
7. Provider selection, model, data-processing, residency and retention remain **[OPEN]** —
   owner: Founder + counsel; no task may assume them.

## 5. Retention and residency (open decisions)

| Data | Proposed owner | Status |
|---|---|---|
| AI conversations/memory/prompts | AI foundation / product module | **[OPEN]** — retention period, deletion/export rights, counsel classification |
| Generated creative assets, brand kits, templates | Lab (`lab` schema later) | **[OPEN]** — retention/deletion, copyright/provenance, legal hold |
| Social tokens/metrics | Grow (`grow` schema later) | **[OPEN]** — token lifetime/rotation, metrics retention |
| AI usage/approval records | `platform` | Proposed: keep per audit-retention decision `[OPEN]`; usage events append-only |
| Existing identity/KYC/chat/dispute retention | Existing `ARCHITECTURE.md §16.4 #7` | **[OPEN]** — unchanged |
| Data residency / primary region | `ARCHITECTURE.md §16.4 #16` | **[OPEN]** — impacts provider/storage choices |

No retention period, residency location or legal basis is asserted here. All require founder +
counsel decision and recording in `ARCHITECTURE.md §16.4` / registry.

## 6. Safety, moderation and human approval

- **Deterministic core supremacy:** AI drafts/plans/proposes; engines decide ranking, pricing,
  escrow, authorisation; humans approve sensitive actions.
- **Output validation:** all AI/provider output is untrusted input validated against schemas/policy
  before any tool call, storage or external action (same principle as HSI report validation).
- **Tool policy:** deny-by-default allowlist (`AI_TOOL_POLICY`); provider never gets direct DB/
  internal access; prompt injection treated as untrusted content.
- **Human approval:** side-effecting/external actions (`external.publish`, `external.send`,
  `finance.spend`, `business.data_change`, `account.data_change`) require recorded human approval
  via `platform.ai_approval_requests` seam (FND-003); requester cannot self-approve.
- **Moderation:** prompts/outputs/creative assets subject to abuse/moderation checks before publish;
  SVG treated as active content; generated asset provenance/watermark metadata proposed.
- **Evidence boundary:** **Hivorr Lab-generated or AI-edited documents/assets must never be accepted
  as KYC, verification, dispute, or financial evidence.** Existing evidence capture flows remain
  authoritative; uploads remain screened by existing scanner/controls. (FAR-23; business-domain
  review 30 Dec 2026.)
- **Failure handling:** provider timeout/failure returns truthful error, no silent fallback to
  unapproved provider; quota/cost hard stops; no double charge.

## 7. Audit and provenance (proposed)

- AI runs/tool calls/approvals/provider usage recorded in append-only tables (`platform.ai_usage_events`,
  `platform.ai_approval_requests` foundations exist; future wiring must add `platform.audit_log`
  entries for governance actions).
- Creative assets carry provenance metadata (provider/model/job reference, owner, version,
  approval) without storing secrets/PII in metadata.
- Access to AI/creative data is capability- and ownership-scoped; cross-tenant access denied by
  default; admin/control oversight only via scoped capabilities and audit.

## 8. Legal/regulatory classification placeholders (R1–R5 — founder/counsel to confirm)

| Topic | Proposed class | Status |
|---|---|---|
| Data protection/privacy notice and lawful basis for AI processing/egress | R1? | **[OPEN]** — counsel |
| Consumer protection / advertising disclosure for AI-generated marketing content | R2? | **[OPEN]** — counsel |
| Records retention / deletion obligations for AI/creative/social data | R3? | **[OPEN]** — counsel |
| Cross-border transfer / provider data residency | R4? | **[OPEN]** — counsel |
| Sector-specific rules (financial/identity evidence) | R5? | **[OPEN]** — counsel |

No class above is a legal conclusion; classes are placeholders for the §19 traceability process.

## 9. Controls mapped to follow-up work

| Control | Owner/follow-up |
|---|---|
| Consent store + revocation UI + policy versioning | FAR-13, Phase 1–3 task |
| Provider allowlist/config enforcement + data-classification guard | FND-003 follow-up / provider approval task |
| Retention/residency schedule + deletion/export jobs | FAR-22, founder/counsel decision then implementation |
| Moderation + provenance + SVG handling | FAR-18 / EP-09 task |
| Audit-log wiring for AI approvals/decisions | FND-003 C-1..C-4 follow-ups; consumer task |
| Evidence-boundary enforcement in verification/dispute upload paths | EP-09/EP-10 task; security/financial review |
| Social OAuth token vault/consent | FAR-15, EP-10 entry gate |

## 10. Open decisions requiring founder/counsel

1. Provider(s), model(s), data-processing basis, residency and retention (FAR-06).
2. Lawful basis/consent wording/privacy notice for AI processing and social integrations (counsel).
3. Retention/deletion periods for AI conversations, creative assets, brand kits, social tokens
   (FAR-22; existing §16.4 #7).
4. Data residency/primary region (§16.4 #16).
5. Whether user prompts/responses may be retained for quality improvement or not (default proposal: no).
6. AI commercial/credit model and whether Lab output carries visible AI disclosure (FAR-14).
7. Grow eligibility policy including ordinary-user access (FAR-02/20).

## 11. Limitations

- This record is a proposal, not legal advice, compliance certification or a security audit.
- No implementation, migration, configuration or provider contract was changed.
- Retention periods, residency, provider choices and legal classifications remain unset.
