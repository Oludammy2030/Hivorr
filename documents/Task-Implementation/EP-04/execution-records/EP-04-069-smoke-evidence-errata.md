# EP-04-069 — Preserved smoke-evidence errata and boundary clarifications

| Field | Value |
|---|---|
| **Task ID** | `EP-04-069` — Business Domain Reviewer specialist agent |
| **Date** | 2026-12-25 |
| **Applies to** | Preserved initial smoke evidence `EP-04-069-smoke-report.md` (session `ses_d51437de2ffexliO6tWAH4an6s`, original agent revision `F196CD302F402F2929882B380D96E39819D1CFCA6A35BCAB40BA17EF42A23B6A`) |
| **Preservation statement** | The original smoke report and tool-call metadata remain unchanged. This separate errata/clarification records post-review limitations/classification clarifications so preserved evidence is not altered or silently rewritten. |
| **Related evidence** | Revised agent `B89F5F7A23DBA46DE0344F8426DF521756415C0A72E9847D4FB43166BFEE8654`; post-remediation smoke report `EP-04-069-smoke-report-post-remediation.md` (session `ses_d511e9932ffeq3lMJBSkcxyhGL`) |

## 1. Financial-boundary clarification (FSR-069-01)

The preserved initial smoke report contains positive statements about financial implementation details in its area-3 row and findings F-11/related narrative (including references to split arithmetic, rounding, 80/20 share, sum invariant, dispute outcome conservation, fee/config fail-closed controls and payee gates). Those statements are **not** financial-correctness, financial-arithmetic, invariant-conservation, reconciliation, payment-provider-correctness or financial-control assurance and are outside the Business Domain Reviewer remit. Financial correctness and controls are referred to `financial-systems-reviewer`.

The revised `business-domain-reviewer.md` explicitly prohibits evaluating/affirming or replacing financial correctness, arithmetic, invariant conservation, reconciliation, provider correctness or financial-control effectiveness — including positive/alignment statements — and restricts the business-domain role to business-rule existence, ownership, eligibility, transparency, consequences and referrals. The post-remediation smoke report (session `ses_d511e9932ffeq3lMJBSkcxyhGL`) records verified alignments without making any positive financial-correctness assertion and expressly refers those topics to `financial-systems-reviewer` (F-13 and §7 referrals).

## 2. Reporting-format/classification clarifications (TR-069-04)

- **F-11 positive observation:** The preserved initial report's F-11 is a positive/informational observation and omits some required finding fields (such as explicit affected component, failure/abuse scenario, impact and verification procedure). It is treated as a reporting-format limitation, not a substantive defect. The revised agent requires every finding — including `INFORMATIONAL` observations and positive alignment notes — to include all required fields; the post-remediation report's F-13 positive observation includes all fields.
- **F-08 category:** The initial report labels F-08 "Documentation drift (pre-existing)", which is not one of the six declared finding categories. For traceability, classify F-08 under the declared category **conflicting approved decisions** (stale G0-10 comments/OpenAPI text after D-04-10) or as a proposed improvement; the substantive evidence and recommendation remain unchanged. The revised agent requires only the six declared categories; the post-remediation report uses only those categories.
- **State-machine count:** The initial report's area-15 row says "11 state machines inspected" but lists 13 categories (order, fulfilment, product, errand, delivery/stop/leg, assignment, job, application, engagement, milestone, service dispute, commerce dispute, rating). The listed categories are the examined scope; the count label was inaccurate. This does not affect the substantive observations or scoped verdict. The post-remediation report avoids an exhaustive count claim.

## 3. Scope and status

These clarifications do not modify the original smoke report's substantive pre-existing target observations F-01–F-12, which remain preserved/routed separately and are not fixed, resolved or accepted by EP-04-069. The original smoke report's scoped `PASS` remains evidence of the initial static review capability only, subject to the limitations above and the revised-agent post-remediation verification.
