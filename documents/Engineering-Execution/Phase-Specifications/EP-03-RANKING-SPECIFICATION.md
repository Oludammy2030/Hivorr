# EP-03 — Deterministic Ranking and Matching Specification

| Field | Value |
|---|---|
| **Document** | `documents/Engineering-Execution/Phase-Specifications/EP-03-RANKING-SPECIFICATION.md` |
| **Task** | `EP-03-003` — Deterministic ranking and matching specification |
| **Phase** | `EP-03` — Two-Party Transaction Engine & Professional Services Platform |
| **Specification version** | `ep03-v1` (`RANKING_VERSION` in `packages/shared/src/ranking.ts`) |
| **Status** | **Approved inputs recorded 2026-12-20** — founder approval in `EP-03-ENTRY-RECORD.md` §3.1 and §4A; this document turns that approval into the implementation specification |
| **Authority** | `EP-03-ENTRY-RECORD.md` §3.1/§4A; EP-03 plan §4 TG-03, §5.3 #5, §10 EP-03-003; `ARCHITECTURE.md` §9.8–§9.9; `AGENTS.md` Rule 1 and Rule 4 |
| **Fixture set** | `tests/fixtures/ep03-ranking/fixtures.json` |
| **Implementation** | Pure engine contract here; production engine implemented by `EP-03-013` |

---

## 1. Purpose and scope

This specification defines how discovery results are matched, excluded and ordered for EP-03's two-party professional-services flow:

- **`services`** — a Client discovering published professional service listings (Hire browse step; `discover` is a capability inside Hire, not an activity).
- **`jobs`** — a Professional discovering open job posts (`services.hire` demand).

The ranking engine is **pure, deterministic and server-side**. It uses only documented, server-loaded inputs and tie-breakers. It does not call AI or a model, does not accept client-supplied score/weight/eligibility/order, and does not include paid promotion, advertising, random ordering, hidden personalisation or geo-radius matching.

The engine sorts candidates that the service layer has already loaded and validated. Eligibility and filtering are deterministic rules over server-owned data; the engine itself is a total-order comparator over the approved `RankingInput` fields.

---

## 2. Approved inputs

The founder approved the following inputs and ordering on 2026-12-20 (`EP-03-ENTRY-RECORD.md` §3.1/§4A). No other input may affect order or eligibility.

### 2.1 Eligibility and exclusions (server-owned)

| Reason code | Rule | Applies to |
|---|---|---|
| `OUT_OF_SCOPE_ACTIVITY` | The record's activity is not the expected one: `services.offer` for `services`, `services.hire` for `jobs`. | both |
| `ACCOUNT_INACTIVE` | The owning account is not active (suspended/restricted/closed). | both |
| `ACTIVITY_INACTIVE` | The owning account's expected activity is not `ACTIVE`. | both |
| `IDENTITY_NOT_APPROVED` | The professional's `identity` verification lane is not `APPROVED`. | `services` only |
| `TRADE_NOT_APPROVED` | The professional's `trade` verification lane is not `APPROVED`. | `services` only |
| `NOT_PUBLISHED` | The listing/job is not in a public state (`DRAFT`, `PAUSED`, `ARCHIVED`, `CLOSED`, `CANCELLED` are excluded). | both |
| `SELF_RECORD` | The record's owning account is the caller's account (no self-dealing; an account cannot discover/apply to its own job or hire itself). | both |
| `EXPIRED` | The record has an `expiresAt` timestamp at or before the server-supplied `now`. | both |

Exclusion precedence is the table order above. A candidate is excluded by the first rule that matches; the fixture set records that reason.

### 2.2 Matching filters (server-owned)

These inputs narrow the eligible set deterministically and do not add ordering keys:

| Input | Rule |
|---|---|
| `professionId` | Optional match key. A candidate with the same `professionId` is an **exact match** (`exactProfessionMatch = true`) and ranks ahead of non-matching candidates; a different or null profession is not excluded, it ranks after exact matches. When the query omits `professionId`, every eligible candidate has `exactProfessionMatch = true`. |
| `skills` | Optional array of requested skill tokens. When non-empty, a candidate is eligible only if it shares at least one skill with the query after normalisation (lowercase, trim, collapse internal whitespace). A candidate without an overlapping skill is excluded with `SKILLS_MISMATCH`. |
| `locationText` | Optional location text filter where the record has a location. When supplied, a candidate is eligible only if its normalised `locationText` contains the normalised query text; a null location or mismatch is excluded with `LOCATION_MISMATCH`. No geo provider, coordinates, radius or dispatch matching is used. |

`SKILLS_MISMATCH` and `LOCATION_MISMATCH` are recorded as match-filter exclusion reasons. Availability is **not** a filter; it is an ordering key (available candidates rank ahead of unavailable ones).

### 2.3 Quality and ordering inputs

| Input | Source | Rule |
|---|---|---|
| `exactProfessionMatch` | Derived from `professionId` comparison | `true` before `false` |
| `available` | Server-owned availability flag | `true` before `false` |
| `revealedRating` | Revealed aggregate rating from EP-03-022 | Higher numeric value first; `null` (no revealed rating) sorts after every numeric value; nulls tie on this key. The rating scale and upper bound are fixed by G0-04 before EP-03-022; this specification does not assume a scale. |
| `completedEngagements` | Server-owned count of completed engagements | Higher count first |
| `recencyAt` | Server-owned publication/update timestamp | Later timestamp first (descending) |
| `id` | UUIDv7 of the listing/job | Ascending lexicographic order of the canonical lowercase hyphenated UUID string; final stable tie-breaker |

---

## 3. Ordering

The total order is the approved sequence:

1. `exactProfessionMatch` — `true` before `false`.
2. `available` — `true` before `false`.
3. `revealedRating` — higher first; `null` last.
4. `completedEngagements` — higher first.
5. `recencyAt` — later first.
6. `id` — UUIDv7 ascending.

Because `id` is unique per record, the comparator is a total order: identical candidate sets always produce the same ordered result regardless of input order, database order or retry.

### 3.1 Explicitly prohibited

- Client-supplied `score`, `weight`, `eligibility`, `boost`, `rank`, `order`, `paidPlacement` or equivalent fields.
- AI/model calls, automated ranking decisions, learned weights or personalisation.
- Paid promotion, advertising, sponsored placement or subscriptions.
- Random ordering or non-deterministic tie resolution.
- Geo-radius, coordinates or dispatch matching (no geo provider in EP-03).

---

## 4. Pure engine contract

The production implementation is `EP-03-013`. The contract is defined in `packages/shared/src/ranking.ts`:

- `RANKING_VERSION = "ep03-v1"`.
- `RANKING_ORDER = ["exactProfessionMatch", "available", "revealedRating", "completedEngagements", "recencyAt", "id"]`.
- `RANKING_EXCLUSION_REASONS` — the reason vocabulary in §2.1–§2.2.
- `RankingQuery` — strict query contract (`kind`, optional `professionId`, `skills`, `locationText`, `cursor`, `limit`); any ranking-authority field is rejected by `z.strictObject`.
- `RankingInput` — one eligible, server-loaded candidate: `id`, `kind`, `exactProfessionMatch`, `available`, `revealedRating`, `completedEngagements`, `recencyAt`.
- `RankingEngineInput` — `{ kind, candidates: RankingInput[] }`.
- `RankingResult` — `{ rankingVersion: "ep03-v1", kind, items: [{ id, position }] }`, positions starting at 1.

```
prepare(kind, callerAccountId, now, query, serverRecords) -> { eligible: RankingInput[], excluded: Map<id, reason> }
rank(RankingEngineInput) -> RankingResult   // pure comparator over RANKING_ORDER; no I/O, no clock, no randomness
```

`prepare` runs in the service layer inside the request transaction, reads only server-owned data and uses the server clock for `EXPIRED`. `rank` is a pure function: it must not read the clock, database, network or environment, and must not mutate its input.

---

## 5. Determinism and fixture requirements

`tests/fixtures/ep03-ranking/fixtures.json` is the approved fixture set. It must prove:

1. **Ordering** — every ordering key decides at least one pair of candidates.
2. **Ties** — candidates equal on all keys before `id` resolve by UUIDv7 ascending.
3. **Exclusions** — every eligibility and match-filter reason has at least one fixture candidate.
4. **Kind-specific checks** — `jobs` discovery requires `services.hire` and does not apply professional identity/trade lane checks; `services` discovery requires `services.offer`, identity and trade approval.
5. **Filters** — skills overlap and location text filters are deterministic and case/whitespace normalised.
6. **Replay** — identical inputs supplied in a different order produce the identical ordered result; running twice produces the same result.

`tests/ep03-ranking-spec.test.ts` validates the fixture set against this specification using a test-only reference comparator. The reference comparator is not the production engine; `EP-03-013` implements the pure engine and must pass the same fixtures.

---

## 6. Change control

- Any change to inputs, filters, exclusions or order keys requires a recorded founder/architect decision and a new `RANKING_VERSION`; existing fixtures remain for the old version.
- A new quality signal, paid placement or personalisation is a scope change, not a fixture tweak.
- EP-03-013 must not add an undocumented tie-breaker or hidden weight.

---

## 7. What this specification deliberately does not do

- It does not implement the production engine (EP-03-013) or the search/list endpoints (EP-03-011/012).
- It does not define a rating scale or review reveal rule (G0-04, EP-03-022).
- It does not add geo-radius or dispatch matching (EP-04).
- It does not use AI, paid promotion, subscriptions or personalisation.
