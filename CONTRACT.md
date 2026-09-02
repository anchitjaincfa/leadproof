# LEADPROOF — FROZEN CONTRACT v1.0

**This document is normative and self-contained.** Every agent implements against *this file only*.
Nothing here may be changed by any agent except the Contract Owner (Agent 1).

Leadproof is an **evidence compiler** for home-service contractors who buy leads from Angi and
Thumbtack. It compiles each lead fee into either a *defensible, submission-ready credit request* or
an *honest refusal naming the predicate it cannot prove*.

---

## 0. NON-NEGOTIABLES

1. **No autonomous submission.** Leadproof never files with a marketplace. UI copy says
   *"you recorded this as submitted"* — never "submitted".
2. **All data is simulated.** Every API payload containing money, an outcome or a verdict carries
   `simulated: true`. Enforced by a contract test, not by convention.
3. **Synthetic-only enforcement (P0-5) — ALLOWLIST, NOT DENYLIST.** The system physically cannot
   accept real personal data. A denylist over phone/email/name is insufficient because raw payloads,
   addresses, free text and external ids can all carry real PII. Therefore:
   - **`src/contracts/personas.ts` is a closed registry** — 24 fictional customers, each with a
     fixed name, `+155501xxxxx` phone (NANP reserved fictional range), `@example.com` email, street
     address, ZIP, `external_project_id`, `external_lead_id` and `external_fee_id`. Plus a closed
     set of ZIPs, service/task ids and marketplace account ids.
   - **`assertSynthetic(payload)` validates every string value in the whole payload**, recursively,
     including `raw_payload`, `normalized_payload`, addresses and all `external_*_id` fields. A value
     must either be **a member of the registry** or match a **structural allowlist** (ISO instants,
     enum members, integers, currency codes, uuids, `sha256` hex).
   - **Manual entry is select-from-registry. There is NO free-text input anywhere in the product.**
     Operator notes are a closed `note_code` enum (e.g. `EVIDENCE_REQUESTED_FROM_CLIENT`,
     `CUSTOMER_CONFIRMED_WRONG_ZIP`, `AWAITING_MARKETPLACE_RESPONSE`) plus optional references to
     registry members. A denylist over free text cannot enforce synthetic-only, so free text is
     removed rather than filtered. `decision_override.reason` and `task` notes are likewise
     `note_code` enums.
   - Rejection is row-level: `ingest_row.error_code = NON_SYNTHETIC_INPUT`, and valid rows in the
     same batch still commit.
   - The **waitlist is the sole exception** and lives in its own table, in its own schema
     (`leadproof_public.waitlist`), with **no foreign key to any domain table**, its own RLS, and
     insert-only access via a dedicated RPC. Nothing joins it to tenant data.
4. **The engine must refuse.** Explicitly ineligible grounds return `policy_basis =
   EXPLICITLY_INELIGIBLE`. A refusal on one ground never suppresses evaluation of others.
5. **Policy is versioned data with a source capture.** Every ground evaluation cites the policy
   version *and* the `content_sha256` of the captured source that produced it.
6. **Nothing may assert entitlement.** There is no `ELIGIBLE`. Both marketplaces reserve sole
   discretion; the engine's strongest statement is `SUPPORTED`.
7. **The UI never reconstructs a verdict.** It renders engine output.
8. **The clock is injected.** No `Date.now()` outside `src/engine/clock.ts`. Every
   `evaluation_run` records `clock_at`. `now` in every rule means the injected clock.

---

## 1. FROZEN ENUMS

```ts
resolution_path      = AUTOMATIC | REFUND_REQUEST | T_AND_S_REPORT
policy_basis         = NAMED_GROUND | EXPLICITLY_INELIGIBLE | UNLISTED_DISCRETIONARY | POLICY_CONFLICT
predicate_result     = PASS | FAIL | UNPROVEN | CONFLICT | NOT_APPLICABLE
ground_result        = SUPPORTED | FAILED | UNPROVEN | CONFLICT | NOT_APPLICABLE
prerequisite_result  = PASS | FAIL | UNPROVEN | NOT_APPLICABLE
workflow_state       = OPEN | STAGED | SUBMITTED | PENDING_REVIEW | RESOLVED
filing_window_state  = OPEN | EXPIRED | NOT_APPLICABLE | UNPROVEN
suppression_state    = ACTIVE | SUPPRESSED
match_state          = UNMATCHED | PROPOSED | CONFIRMED
policy_state         = CURRENT | STALE | UNSUPPORTED | CONFLICT
action_code          = STAGE_SUBMISSION | COLLECT_EVIDENCE | WAIT_AUTO_REFUND |
                       RECONCILE_EXPECTED_AUTO_REFUND | ROUTE_TO_T_AND_S | MANUAL_REVIEW |
                       REQUEST_CASHOUT | NO_PREVENTABLE_ACTION
issuer               = MARKETPLACE | CARRIER | CUSTOMER | PRO | LEADPROOF
custodian            = MARKETPLACE | CARRIER | USER_UPLOAD | LEADPROOF_CAPTURE
directness           = DIRECT | DERIVED
temporal_fit         = AT_ANCHOR | COVERS_ANCHOR | BEFORE_ONLY | AFTER_ONLY | UNKNOWN
integrity            = SOURCE_VERIFIED | HASH_VERIFIED | UNVERIFIED | FAILED
completeness         = COMPLETE_FOR_PREDICATE | PARTIAL | UNKNOWN
conflict_state       = NONE | RESOLVED | UNRESOLVED
coverage_stream      = BILLING | LEADS | SETTINGS | OWN_MESSAGES | PROJECT_RESPONSE_STATUS | TELEPHONY
coverage_status      = COMPLETE | PARTIAL | GAP | UNSUPPORTED
prevention_outcome   = CHANGE_SETTING | SETTING_ALREADY_CORRECT | PLATFORM_CONTROL_FAILURE |
                       NO_PREVENTABLE_SETTING
funding_kind         = CARD | BALANCE | PREPAID_PACKAGE | PROMOTIONAL | COURTESY
transaction_kind     = LEAD_FEE | REFUND_CREDIT | COURTESY_CREDIT | CASHOUT | REVERSAL |
                       PACKAGE_PURCHASE | CREDIT_EXPIRY
anchor_kind          = CUSTOMER_REQUEST_SUBMITTED_AT | LEAD_DELIVERED_AT | LEAD_ACCEPTED_AT |
                       FEE_INCURRED_AT | CLAIM_STAGED_AT | CLAIM_SUBMITTED_AT |
                       REFUND_APPROVED_AT | CREDIT_ISSUED_AT | CASHOUT_REQUESTED_AT
interpretation       = SOURCED | INTERPRETED
note_code            = EVIDENCE_REQUESTED_FROM_CLIENT | CUSTOMER_CONFIRMED_WRONG_ZIP |
                       CUSTOMER_CONFIRMED_WRONG_SERVICE | AWAITING_MARKETPLACE_RESPONSE |
                       MARKETPLACE_RESPONSE_RECORDED | OPERATOR_DISAGREES_WITH_ENGINE |
                       EVIDENCE_SUPERSEDED | DUPLICATE_CONFIRMED_BY_OPERATOR |
                       MATCH_CONFIRMED_BY_OPERATOR | MATCH_REJECTED_BY_OPERATOR |
                       CLIENT_DECLINED_TO_FILE | POLICY_STALE_HELD | RECOVERY_OVER_ALLOCATED |
                       CASHOUT_WINDOW_CLOSING | CREDIT_EXPIRING_SOON | NO_NOTE
task_type            = COLLECT_EVIDENCE | REQUEST_CASHOUT | RECONCILE_AUTO_REFUND |
                       RECOVERY_OVER_ALLOCATED | CREDIT_EXPIRY_WARNING | REVIEW_POLICY_CONFLICT
```
**`note_code` is the ONLY note mechanism.** There is no free-text field anywhere in the product.

### ground_code
**Angi:** `ANGI_INVALID_CONTACT` · `ANGI_WRONG_LOCATION` · `ANGI_SERVICE_MISMATCH` ·
`ANGI_DUPLICATE` · `ANGI_PAUSED_LEADS` · `ANGI_UNLISTED_EXCEPTION`
**Thumbtack automatic:** `TT_NUMBERS_UNRESPONSIVE` · `TT_TS_FLAGGED` · `TT_DECLINED_SMART_MATCH`
**Thumbtack request:** `TT_JOB_CHANGED` · `TT_FIRST_CONTACT_NO_THANKS` · `TT_CALENDAR_UNAVAILABLE` ·
`TT_INVALID_PHONE` · `TT_DUPLICATE`
**Thumbtack report:** `TT_TOS_VIOLATION`
**Refusals (`EXPLICITLY_INELIGIBLE`, both marketplaces):** `CUSTOMER_UNRESPONSIVE` ·
`HIRED_ANOTHER_PRO` · `DECIDED_NOT_TO_PROCEED` · `COMPARING_QUOTES` · `LOST_THE_BID`

**Promotional credit is NOT a ground.** It is `fee_funding_allocation.funding_kind = PROMOTIONAL`.

---

## 2. TIMESTAMPS AND ANCHORS

Frozen names. No agent may invent another time field.

```
customer_request_submitted_at   lead_delivered_at   lead_accepted_at   fee_incurred_at
claim_staged_at   claim_submitted_at   refund_approved_at   credit_issued_at   cashout_requested_at
```

**Durations are exact elapsed time from UTC instants** (`SOURCED`: sources say "45 days",
"72 hours", "24 hours"). The **only** exception is business-hour arithmetic, which uses
`marketplace_account.iana_timezone`.

**Business calendar** (policy data, `interpretation: INTERPRETED` — the source states only
"Business hours are 8am – 8pm in your local time"): `08:00–20:00`, **all seven days**, no holiday
exclusions. Implemented in `src/engine/businessCalendar.ts` as
`addBusinessHours(from: Instant, hours: number, tz: IanaZone): Instant`. Time outside the window
does not accrue; an overnight lead begins accruing at 08:00 local.

### Boundaries (frozen; `now` = injected `clock_at`)
| Rule | Test | Basis |
|---|---|---|
| Angi filing window | `now < lead_delivered_at + 45d` (**strict**) | `SOURCED` — "less than 45 days old" |
| Angi call prerequisite | `first_pro_call_at <= lead_delivered_at + 24h` | `SOURCED` |
| Thumbtack filing window | `now <= fee_incurred_at + 45d` | `INTERPRETED` — only ">45 days" is denied |
| 72h reply | a reply **at or before** `customer_request_submitted_at + 72h` defeats the refund | `INTERPRETED` |
| 4 business hours | pass if **at or before** the deadline | `INTERPRETED` |
| Duplicate interval | `abs(delivered_A − delivered_B) <= 45d` | `SOURCED` |
| Cash-out window | `cashout_requested_at <= refund_approved_at + 10 business days` | `SOURCED` |
| Angi credit expiry | `credit_issued_at + 6 months` | `SOURCED` |

**P0-3 FIX — the four-business-hour rule is ONE deadline, delivery-anchored:**
```
deadline = addBusinessHours(lead_delivered_at, 4, account.iana_timezone)
PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS   := lead_accepted_at      <= deadline
PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS  := first_pro_response_at <= deadline
```
Both are separate predicates; both anchor to `lead_delivered_at`. There is no
`max(delivered, accepted)`.

---

## 3. POLICY PACKS

Each pack is data in `src/policy/{angi,thumbtack}/`, carrying `version_code`, `effective_from`,
`effective_to`, `source_url`, `captured_at`, `content_sha256`, and per-rule `interpretation`.

### 3a. ANGI — prerequisites (gate before grounds)
| gate_code | Test | Anchor |
|---|---|---|
| `ANGI_LEAD_AGE` | `now < lead_delivered_at + 45d` | `LEAD_DELIVERED_AT` |
| `ANGI_CALL_WITHIN_24H` | a **phone call**, pro→customer, `<= lead_delivered_at + 24h`. An in-app message does **not** satisfy it. | `LEAD_DELIVERED_AT` |
| `ANGI_GOOD_STANDING` | standing = GOOD and no overdue balance, proven at `claim_staged_at`/`claim_submitted_at`. Absent artifact ⇒ `UNPROVEN` (never PASS). | `CLAIM_SUBMITTED_AT` |
| `ANGI_NOT_ANNUAL_SUBSCRIPTION` | plan at delivery ≠ `ANNUAL` | `LEAD_DELIVERED_AT` |

### 3b. ANGI — grounds and mandatory predicates
| ground_code | Predicates (all mandatory unless noted) |
|---|---|
| `ANGI_INVALID_CONTACT` | `LEAD_PHONE_KNOWN` · `CALL_ATTEMPTED_TO_LEAD_PHONE` · **one of** `CARRIER_INVALID_RESULT` (disposition ∈ `INVALID_NUMBER, DISCONNECTED, SIT_TONE`) *or* `WRONG_OWNER_STATEMENT` (counterparty-authored). No-answer / voicemail **never** satisfies this. |
| `ANGI_WRONG_LOCATION` | `PROJECT_ZIP_KNOWN` · `ZIP_SET_COVERS_ANCHOR` (settings observation whose validity covers `lead_delivered_at`, `completeness = COMPLETE_FOR_PREDICATE`) · `PROJECT_ZIP_NOT_IN_SET` |
| `ANGI_SERVICE_MISMATCH` | `LEAD_SERVICE_IDS_KNOWN` · `TAXONOMY_VERSION_KNOWN` · `ENABLED_SERVICES_COVER_ANCHOR` · `LEAD_SERVICE_NOT_IN_ENABLED_SET` |
| `ANGI_DUPLICATE` | `COMPARATOR_FEE_IDENTIFIED` · `SAME_CUSTOMER_IDENTITY` · `SAME_LEAD_OR_HOMEOWNER` · `DUPLICATE_INTERVAL_WITHIN_45D` |
| `ANGI_PAUSED_LEADS` | `PAUSE_INTERVAL_KNOWN` · `LEAD_DELIVERED_DURING_PAUSE` (**anchor is `LEAD_DELIVERED_AT`, not `FEE_INCURRED_AT`**) · `LEAD_AUTOMATICALLY_DELIVERED` (a manually accepted opportunity during a pause does **not** qualify) |
| `ANGI_UNLISTED_EXCEPTION` | `policy_basis = UNLISTED_DISCRETIONARY`; always yields `MANUAL_REVIEW`. Angi's five reasons are **non-exhaustive**, so an unlisted reason is never an automatic refusal. **Zero mandatory predicates**, and ONE applicability predicate: `UNLISTED_REASON_DOCUMENTED` — `NOT_APPLICABLE` when no anomaly is documented (the ordinary case, so the ground stays silent and emits no action), `PASS` when one is. Without it this ground would fire `MANUAL_REVIEW` on every Angi fee forever. Once applicable, §4a rule 3 short-circuits to `UNPROVEN` + `MANUAL_REVIEW` without consulting further predicates; any others a rule module emits are informational and `mandatory: false`. |

### 3c. THUMBTACK — prerequisites
| gate_code | Test |
|---|---|
| `TT_FILING_WINDOW` | `now <= fee_incurred_at + 45d` |
| `TT_FEE_IS_CHARGED` | fee amount > 0 (a free lead is a stated denial reason) |
| `TT_NOT_ALREADY_REFUNDED` | no unreversed recovery allocation and no recorded automatic refund for this fee |

### 3d. THUMBTACK — `AUTOMATIC` lane
`TT_NUMBERS_UNRESPONSIVE` — all mandatory:
- `LEAD_HAS_TT_NUMBER` (some services are excluded and get no number ⇒ `NOT_APPLICABLE`)
- `PRO_ACCEPTED_WITHIN_4_BUSINESS_HOURS`
- `PRO_RESPONDED_WITHIN_4_BUSINESS_HOURS`
- `NO_PERSONAL_CONTACT_SHARED` — no pro-authored phone/email in own messages between
  `lead_delivered_at` and `min(first_customer_reply_at, +72h)` (`INTERPRETED`)
- `NO_CUSTOMER_REPLY_TO_ANY_PRO_WITHIN_72H` — **P0/D9:** may only `PASS` on a
  `competition_insights` fact that is **project-keyed**, **captured at or after** the 72h deadline,
  **explicitly covers every contacted pro**, and has `completeness = COMPLETE_FOR_PREDICATE`.
  This pro's own empty thread is `UNPROVEN`, never `PASS`.

**A "reply" is:** customer SMS or Thumbtack Messenger message · customer **calls** the pro
(**even if unanswered**) · customer **answers** when the pro calls. A reply on a *different*
customer request does not defeat this project's refund.

`TT_TS_FLAGGED`, `TT_DECLINED_SMART_MATCH` — `AUTOMATIC`, predicate is a marketplace-issued fact.

### 3e. THUMBTACK — `REFUND_REQUEST` lane
| ground_code | Predicates |
|---|---|
| `TT_JOB_CHANGED` | `ORIGINAL_FIELD_VALUES_KNOWN` · `CHANGED_FIELD_VALUES_KNOWN` · `CHANGE_AUTHORED_BY_CUSTOMER` · `CHANGE_OCCURRED_AFTER_PURCHASE` · `CHANGE_MATERIAL_TO_PREFERENCES` |
| `TT_FIRST_CONTACT_NO_THANKS` | `SOURCE_CHANNEL_IS_OPPORTUNITY` (**mandatory** — a search-sourced lead fails this ground) · `ORDERED_THREAD_COMPLETE` · `FIRST_CUSTOMER_MESSAGE_IS_DECLINE` |
| `TT_CALENDAR_UNAVAILABLE` | `REQUESTED_DATE_SPECIFIC` · `REQUESTED_DATE_NOT_FLEXIBLE` ("open to other dates" ⇒ `FAIL`) · `CALENDAR_BLOCK_COVERS_ANCHOR` (`temporal_fit` must be `AT_ANCHOR`/`COVERS_ANCHOR` for `lead_delivered_at`; a snapshot captured later is `AFTER_ONLY` ⇒ `UNPROVEN`) |
| `TT_INVALID_PHONE` | `LEAD_PHONE_KNOWN` · `CALL_ATTEMPTED_TO_LEAD_PHONE` · `CARRIER_INVALID_RESULT` or `WRONG_OWNER_STATEMENT` · `RELAY_FAILURE_EXCLUDED` (a Thumbtack relay malfunction is not customer-number invalidity) |
| `TT_DUPLICATE` | `COMPARATOR_FEE_IDENTIFIED` · `SAME_CUSTOMER_IDENTITY` · `JOB_FIELDS_IDENTICAL` (every policy-relevant field equal; any missing field ⇒ `UNPROVEN`, not `FAIL`) · `DUPLICATE_INTERVAL_WITHIN_45D` |

### 3f. THUMBTACK — `T_AND_S_REPORT` lane
`TT_TOS_VIOLATION`: `VIOLATING_CONTENT_IDENTIFIED` · `TOS_CLAUSE_CITED`. Always
`recommended_action = ROUTE_TO_T_AND_S`. A refund follows only from Thumbtack's own determination —
never asserted by Leadproof.

### 3g. Known first-party conflict
Thumbtack's help page reaches out-of-area only via *job changed significantly*, while Thumbtack
staff describe out-of-preference leads as baseline-refundable. An initially out-of-preference lead
with no later change ⇒ `policy_state = CONFLICT`, `policy_basis = POLICY_CONFLICT`,
`recommended_action = MANUAL_REVIEW`. Never a confident refusal.

Like `ANGI_UNLISTED_EXCEPTION`, this ground carries **zero mandatory predicates**: §4a rule 4
short-circuits on `policy_state = CONFLICT` before predicates are consulted. It exists purely to
route to `MANUAL_REVIEW` and make the reasoning visible. Any predicate a rule module does emit on
it is informational and `mandatory: false`.

---

## 4. EVALUATION MODEL

```ts
evaluate(input: EvaluationInput, clock: Instant): EvaluationRun
```
Pure. **No DB access inside `src/engine/adjudicate` or `src/policy`.**

An `evaluation_run` is **immutable**; re-evaluation writes a new run with `supersedes_run_id`.

**P0-2 FIX — policy version lives on the ground, not the run.** Different grounds have different
primary anchors and therefore different applicable versions. `ground_evaluation.policy_version_id`
is authoritative; `predicate_evaluation` inherits its ground's version. The run exposes
`policy_version_ids[]` (a set), never a scalar.

**Policy applicability:** the version whose `[effective_from, effective_to)` contains the ground's
**primary anchor** (Angi grounds → `LEAD_DELIVERED_AT`; Thumbtack request grounds →
`FEE_INCURRED_AT`; `TT_NUMBERS_UNRESPONSIVE` → `CUSTOMER_REQUEST_SUBMITTED_AT`).

### 4a. AGGREGATION TRUTH TABLE (frozen — this is the single source of roll-up truth)

A ground declares: at most one **`applicability_predicate`**, a set of **mandatory** predicates,
and zero or more **disjunction groups** (`one of`).

```
1. If policy_basis == EXPLICITLY_INELIGIBLE      -> ground_result = FAILED   (stop; predicates are informational only)
2. If applicability_predicate == NOT_APPLICABLE  -> ground_result = NOT_APPLICABLE (stop)
3. If policy_basis == UNLISTED_DISCRETIONARY     -> ground_result = UNPROVEN (stop; always MANUAL_REVIEW)
4. If policy_state == CONFLICT                   -> ground_result = CONFLICT (stop; always MANUAL_REVIEW)
5. If policy_state == UNSUPPORTED                -> ground_result = UNPROVEN (stop; always MANUAL_REVIEW)
6. If policy_state == STALE                      -> predicates still evaluate and ground_result is
                                                    computed normally, BUT the ground can never be
                                                    staged (see submission_ready) and always emits
                                                    MANUAL_REVIEW. Staleness is scoped to this
                                                    ground only; other grounds stage normally.
7. Otherwise resolve each disjunction group. NOT_APPLICABLE members are SET ASIDE FIRST — an
   inapplicable disjunct must never satisfy the group on its own:
        all members NOT_APPLICABLE     -> group NOT_APPLICABLE (counts as PASS at rule 6)
        else, over the APPLICABLE members ONLY:
          any member PASS              -> group PASS
          else all members FAIL        -> group FAIL
          else any member CONFLICT     -> group CONFLICT
          else                         -> group UNPROVEN
   Then, over all mandatory predicates and resolved groups, first match wins:
        any FAIL      -> FAILED
        any CONFLICT  -> CONFLICT
        any UNPROVEN  -> UNPROVEN
        all PASS      -> SUPPORTED
```
**WHY APPLICABILITY IS RULE 2, NOT RULE 4.** A ground that does not apply to this fee at all
cannot meaningfully be discretionary, conflicted or unsupported — **inapplicability is a stronger
statement than any of them.** Running it fourth made `ANGI_UNLISTED_EXCEPTION` return `UNPROVEN`
and fire `MANUAL_REVIEW` on *every* Angi fee, forever: permanent noise on a queue whose entire
value is that an entry means something. A refusal (rule 1) still outranks it, because an
explicitly ineligible reason is ineligible whether or not it applies.

**A `NOT_APPLICABLE` ground produces NO recommended action.** Not `MANUAL_REVIEW`, not
`COLLECT_EVIDENCE` — nothing. Silence is the correct output for a ground that does not apply.

`NOT_APPLICABLE` on a **non**-applicability **mandatory single** predicate is treated as `PASS`
for roll-up. It does **not** carry that meaning inside a disjunction group — there, an
inapplicable member is set aside rather than counted as a pass (rule 7). A group resolves to
`NOT_APPLICABLE` only when *every* member is inapplicable, and that resolved group then counts
as `PASS` in the precedence pass.
Precedence is exactly `FAILED > CONFLICT > UNPROVEN > SUPPORTED`.

**Prerequisite gates do NOT alter `ground_result`.** Grounds are evaluated independently so no
information is lost. A failing gate acts only through `submission_ready` (§4c) and through
`recommended_actions`: gate `FAIL` ⇒ no `STAGE_SUBMISSION`; gate `UNPROVEN` ⇒ `COLLECT_EVIDENCE`
naming the gate. Gates are scoped per `(marketplace, resolution_path)`; `AUTOMATIC`-path grounds
are not gated by `REFUND_REQUEST` prerequisites.

**Refusal grounds** (`CUSTOMER_UNRESPONSIVE`, `HIRED_ANOTHER_PRO`, `DECIDED_NOT_TO_PROCEED`,
`COMPARING_QUOTES`, `LOST_THE_BID`) carry the single predicate `REASON_EXPLICITLY_INELIGIBLE`
(always `PASS`, it is a policy fact, `issuer = MARKETPLACE`) and `policy_basis =
EXPLICITLY_INELIGIBLE`, so rule 1 always yields `FAILED` plus a `refusal_explanation_code`. They are
evaluated on **every** fee, so the refusal is always visible — that is the product's whole point.

### 4b. PRIMARY POLICY ANCHOR — complete, every ground
| ground_code | primary anchor |
|---|---|
| all `ANGI_*` | `LEAD_DELIVERED_AT` |
| `TT_NUMBERS_UNRESPONSIVE` | `CUSTOMER_REQUEST_SUBMITTED_AT` |
| `TT_TS_FLAGGED`, `TT_DECLINED_SMART_MATCH` | `LEAD_DELIVERED_AT` |
| `TT_JOB_CHANGED`, `TT_FIRST_CONTACT_NO_THANKS`, `TT_CALENDAR_UNAVAILABLE`, `TT_INVALID_PHONE`, `TT_DUPLICATE` | `FEE_INCURRED_AT` |
| `TT_TOS_VIOLATION` | `LEAD_DELIVERED_AT` |
| all refusal grounds | `LEAD_DELIVERED_AT` |

If no `policy_version` covers a ground's primary anchor ⇒ `policy_state = UNSUPPORTED`,
`ground_result = UNPROVEN`, action `MANUAL_REVIEW`.

### 4c. Evidence assessment is per `(fact, predicate_evaluation)`
`issuer`, `custodian`, `directness`, `temporal_fit`, `integrity`, `completeness`, `conflict_state`
are **relationships to a predicate**, not intrinsic properties of an artifact. There is **no scalar
ordinal**; a derived integer exists solely for queue sorting and may never determine a result.

Rules that follow, and are individually tested:
- `issuer` and `custodian` are independent: a marketplace-issued PDF uploaded by hand stays
  `issuer = MARKETPLACE, custodian = USER_UPLOAD`.
- A hash proves only non-mutation after ingestion — never authenticity or capture time.
- **A negative predicate** (no reply, ZIP not in set) may `PASS` only when the relevant stream has
  `completeness = COMPLETE_FOR_PREDICATE`. Otherwise `UNPROVEN`.
- `temporal_fit = AFTER_ONLY` can never support a predicate about an earlier instant.

### submission_ready (a formula, never a stored agent decision)
```
submission_ready := ∃ ground g where
    g.result          == SUPPORTED        -- computed ONLY by the §4a truth table
  ∧ g.resolution_path == REFUND_REQUEST
  ∧ g.policy_state    == CURRENT        -- STALE/UNSUPPORTED/CONFLICT can never stage
  ∧ filing_window_state == OPEN
  ∧ match_state         == CONFIRMED
  ∧ ∀ prerequisites applicable to (g.marketplace, REFUND_REQUEST): PASS
```
**`submission_ready` must never re-derive predicate logic.** It consumes `g.result` and nothing
else, so disjunction groups, applicability predicates, `UNRESOLVED` conflicts and the
`FAILED > CONFLICT > UNPROVEN > SUPPORTED` precedence are handled in exactly one place (§4a). A
ground whose `result` is anything other than `SUPPORTED` can never be staged. Enforced by the
`state-projection` suite, which asserts that no `FAILED`/`UNPROVEN`/`CONFLICT`/`NOT_APPLICABLE`
ground ever yields `submission_ready = true`.

### recommended_actions[] — plural, ranked
`{action_code, priority, ground_code?, blocked_by_predicate_codes[], due_at?}`. Empty array means
no action. A fee may simultaneously hold `WAIT_AUTO_REFUND` and a supported manual ground: the
automatic lane **outranks** but does not suppress, and becomes
`RECONCILE_EXPECTED_AUTO_REFUND` once the deadline passes with no matched credit.

### Coverage
Per `(marketplace_account, stream)` interval, **not per tenant**. A fee incurred after connection
whose `lead_delivered_at` precedes it is **not covered** for `LEADS`/`SETTINGS` predicates.
Coverage is consumed per predicate via `temporal_fit` + `completeness`; there is no charge-level
"covered" flag.

---

## 5. SCHEMA

Every domain table carries `tenant_id`. Facts, evaluation runs, submissions, financial rows and
audit rows are **immutable** (supersession via `supersedes_*_id`). Money is
`amount_minor bigint` + `currency char(3)`; **no floats anywhere.**

```
tenant(id, name, created_at)
tenant_membership(tenant_id, user_id, role, granted_at, revoked_at)
marketplace_account(id, tenant_id, marketplace, external_account_id, iana_timezone,
                    connected_at, disconnected_at, subscription_plan)
policy_version(id, marketplace, version_code, status, effective_from, effective_to, verified_at)
policy_source(id, marketplace, url, artifact_id, captured_at, published_at,
              effective_from, effective_to, content_sha256)
policy_version_source(tenant_id, policy_version_id, policy_source_id, source_role)
coverage_interval(id, tenant_id, marketplace_account_id, stream, starts_at, ends_at,
                  status, gap_reason)
ingest_batch(id, tenant_id, marketplace_account_id, ingest_kind, artifact_id, simulation,
             started_at, completed_at, status)
ingest_row(id, tenant_id, batch_id, row_number, raw_payload, normalized_payload,
           status, error_code, error_detail)
artifact(id, tenant_id, marketplace_account_id, artifact_kind, storage_bucket, storage_path,
         sha256, mime_type, byte_size, issuer, custodian, captured_at,
         observed_from, observed_to, simulation)
customer_project(id, tenant_id, marketplace_account_id, external_project_id,
                 customer_request_submitted_at, project_timezone)
lead(id, tenant_id, marketplace_account_id, customer_project_id, external_lead_id,
     source_type, lead_delivered_at, lead_accepted_at, has_marketplace_number)
lead_fee(id, tenant_id, marketplace_account_id, lead_id NULL, external_fee_id,
         fee_incurred_at, amount_minor, currency, fee_status)
evidence_fact(id, tenant_id, artifact_id, subject_type, subject_id, fact_type, source_locator,
              event_at, valid_from, valid_to, raw_value, normalized_value,
              extraction_method, extractor_version, supersedes_fact_id, created_at)
contact_event(id, tenant_id, customer_project_id, lead_id NULL, fact_id, actor_party,
              pro_scope, channel, event_type, occurred_at)
setting_observation(id, tenant_id, marketplace_account_id, fact_id, setting_type,
                    normalized_value, valid_from, valid_to, observed_at)
match_candidate(id, tenant_id, lead_fee_id, lead_id, match_basis, confidence, proposed_at)
match_decision(id, tenant_id, match_candidate_id, decision, decided_by, decided_at, reason)
duplicate_edge(id, tenant_id, policy_version_id, target_fee_id, comparator_fee_id,
               matched_fields, interval_start_at, interval_end_at, interval_seconds,
               result, confidence, evaluated_at)
claim_case(id, tenant_id, lead_fee_id, workflow_state, suppression_state, opened_at, resolved_at)
evaluation_run(id, tenant_id, claim_case_id, engine_version, evaluated_at, clock_at,
               filing_window_state, match_state, submission_ready, output_hash, supersedes_run_id)
prerequisite_evaluation(id, tenant_id, evaluation_run_id, gate_code, result,
                        anchor_kind, anchor_at, reason_code)
ground_evaluation(id, tenant_id, evaluation_run_id, ground_code, resolution_path,
                  policy_basis, policy_version_id, policy_state, result)
predicate_evaluation(id, tenant_id, ground_evaluation_id, predicate_code, result,
                     anchor_kind, anchor_at, explanation_code, mandatory)
predicate_evidence(tenant_id, predicate_evaluation_id, fact_id, evidence_role, issuer, custodian,
                   directness, temporal_fit, integrity, completeness, conflict_state)
recommended_action(id, tenant_id, evaluation_run_id, action_code, priority, ground_code NULL,
                   due_at, blocked_by_predicate_codes)
prevention_assessment(id, tenant_id, evaluation_run_id, outcome, setting_type NULL, rationale_code)
draft_version(id, tenant_id, claim_case_id, evaluation_run_id, payload, payload_hash,
              created_by, created_at)
submission_attempt(id, tenant_id, claim_case_id, draft_version_id, attempt_number, submitted_at,
                   channel, external_reference, payload_hash, evidence_manifest_hash)
submission_attachment(tenant_id, submission_attempt_id, artifact_id, ordinal, sha256)
case_event(id, tenant_id, claim_case_id, event_type, note_code NULL, occurred_at, actor_id, payload)
review_event(id, tenant_id, claim_case_id, submission_attempt_id NULL, event_type, occurred_at,
             artifact_id NULL, payload)
financial_transaction(id, tenant_id, marketplace_account_id, external_transaction_id,
                      transaction_kind, direction, occurred_at, amount_minor, currency,
                      artifact_id, expires_at NULL, reverses_transaction_id NULL)
fee_funding_allocation(id, tenant_id, lead_fee_id, financial_transaction_id, funding_kind,
                       amount_minor, currency)
recovery_allocation(id, tenant_id, financial_transaction_id, lead_fee_id, amount_minor, currency)
recovery_funding_allocation(id, tenant_id, recovery_allocation_id, fee_funding_allocation_id,
                            amount_minor, currency)
cashout_request(id, tenant_id, marketplace_account_id, requested_at, deadline_at,
                requested_amount_minor, currency, destination_fingerprint, status)
cashout_allocation(id, tenant_id, cashout_request_id, recovery_transaction_id,
                   amount_minor, currency)
decision_override(id, tenant_id, claim_case_id, predicate_code, previous_result,
                  overridden_result, note_code, actor_id, created_at)
task(id, tenant_id, claim_case_id NULL, task_type, note_code NULL, due_at, status, completed_at)
audit_event(id, tenant_id, actor_id, entity_type, entity_id, action, reason,
            before_value, after_value, request_id, created_at)
leadproof_public.waitlist(id, email, created_at)      -- separate schema, no FK to domain
```

### P0-4 FIX — allocation invariants and cashability

**All allocation amounts are positive.** A reversal is a separate `financial_transaction` with
`transaction_kind = REVERSAL` and `reverses_transaction_id` set; totals subtract reversed amounts.
There are no negative rows anywhere.

**Cashability requires linking recovery to funding.** A recovery credit is allocated against the
fee's *specific funding allocations*, in this frozen order (most-cashable first):
```
CARD -> BALANCE -> PREPAID_PACKAGE -> PROMOTIONAL -> COURTESY
```
recorded in `recovery_funding_allocation(recovery_allocation_id, fee_funding_allocation_id,
amount_minor)`. Then, exactly:
```
cashable_minor(recovery) = Σ recovery_funding_allocation.amount_minor
                           where the linked fee_funding_allocation.funding_kind = CARD
```
`PROMOTIONAL`, `COURTESY` and `PREPAID_PACKAGE` funded amounts are **never** cashable. This makes
partial recoveries of mixed-funded fees deterministic: on a $50 card + $30 promo fee, a $40 partial
recovery is 100% cashable; a $70 recovery is $50 cashable and $20 not.

**Enforcement.** Cross-table sums and cross-table currency equality cannot be expressed in a row
`CHECK`, so:
- Row `CHECK`s cover only intra-row facts (`amount_minor > 0`, `currency ~ '^[A-Z]{3}$'`).
- **Cross-table currency equality and all sum invariants are enforced inside one
  `SECURITY DEFINER` RPC** which takes `SELECT … FOR UPDATE` locks on the parent
  `financial_transaction`, `lead_fee` and `fee_funding_allocation` rows before inserting, so
  concurrent writers cannot over-allocate or mix currencies.
- Invariants:
  1. `Σ recovery_allocation` per transaction ≤ that transaction's `amount_minor`
  2. `Σ unreversed recovery_allocation` per fee ≤ that fee's `amount_minor`
  3. `Σ recovery_funding_allocation` per `fee_funding_allocation` ≤ that allocation's `amount_minor`
  3a. **Conservation:** `Σ recovery_funding_allocation` per `recovery_allocation` **==** that
      `recovery_allocation.amount_minor` — every recovered cent is attributed to exactly one
      funding source, so cashable + non-cashable always reconstructs the whole recovery
  3b. **Same-fee linkage:** `recovery_funding_allocation.fee_funding_allocation.lead_fee_id`
      **==** `recovery_allocation.lead_fee_id` (a recovery may never draw on another fee's funding)
  3c. **Depletion order:** allocation must exhaust `CARD` before `BALANCE`, `BALANCE` before
      `PREPAID_PACKAGE`, and so on through `COURTESY`. **Tie-break within one `funding_kind`:**
      order by `(fee_funding_allocation.created_at ASC, id ASC)` — fully deterministic, so two
      implementations cannot split a mixed fee differently. The RPC computes the split itself from the
      fee's remaining funding balances rather than accepting a caller-supplied split, and the
      trigger rejects any state where a lower-priority kind was consumed while a higher-priority
      kind on the same fee still had unallocated balance
  4. `Σ fee_funding_allocation` per fee **==** that fee's `amount_minor`
  5. `Σ cashout_allocation` per recovery transaction ≤ its unreversed `cashable_minor`
  6. every allocation's `currency` equals its transaction's **and** its fee's currency
- A `DEFERRABLE INITIALLY DEFERRED` constraint trigger re-checks 1–4, 3a–3c and 6 at commit.
- **Invariant 5 is checked at cash-out request time only, and a later reversal may legitimately
  invalidate it.** A reversal is therefore *always* insertable; if it drives cashable below what was
  already cashed out, the system records `task.task_type = RECOVERY_OVER_ALLOCATED` and forces
  `MANUAL_REVIEW` rather than rejecting the reversal or corrupting totals. Refusing a real-world
  reversal to protect an invariant would be the wrong model.
- Direct `INSERT` grants on all allocation tables are withheld; writes go only through the RPC.

### Authorization
`requested tenant → server resolves current memberships → authorize or reject`. A tenant id in the
route is fine; **trusting it is not**. Every `SECURITY DEFINER` RPC validates the session, resolves
membership server-side, pins `search_path`, uses no dynamic SQL, and is tested with two tenants and
hostile ids. Membership revocation takes effect immediately.

---

## 6. GOLDEN FIXTURES

`tests/fixtures/*.json`, executed by `policy-golden` through **the same public evaluator the app
calls**. Every fixture asserts the **complete output vector**:
`policy_state · filing_window_state · match_state · prerequisite_results[] · ground_evaluations[] ·
predicate_results[] · missing_predicate_codes[] · recommended_actions[] · workflow_state ·
recovery_totals · policy_version_codes[] · clock_at`.

**Angi:** A1 filing at exactly +45d from the lead ⇒ `filing_window_state = EXPIRED` (strict `<`) ·
A2 message at +2h, first *call* at +25h ⇒ gate `FAIL` · A3 standing proven at charge but not at
submission ⇒ `UNPROVEN` + `COLLECT_EVIDENCE` · A4 documented billing error ⇒
`UNLISTED_DISCRETIONARY` + `MANUAL_REVIEW` · A5 pause 09:00–12:00, delivered 10:00, fee posts 13:00
⇒ `SUPPORTED` **only if** automatically delivered; manually accepted ⇒ `FAIL`.

**Thumbtack:** T1a before +72h ⇒ `WAIT_AUTO_REFUND`; T1b after +72h with no matched credit ⇒
`RECONCILE_EXPECTED_AUTO_REFUND`; T1c matched credit transaction ⇒ recovery recorded · T2 another
pro replied at +50h ⇒ `FAIL` · T2b reply on a *different* project ⇒ does **not** defeat · T3
personal number shared pre-reply ⇒ Numbers lane `FAIL`, other grounds untouched, ghosting still
unsupported · T4 "no thanks" from search not Opportunities ⇒ that ground `FAIL` only · T5 blocked
date but "open to other dates" ⇒ `FAIL` · T6 calendar blocked *after* delivery, current snapshot ⇒
`UNPROVEN` (not `FAIL`) · T7 $80 fully promo-funded, phone proven invalid ⇒ ground `SUPPORTED`,
**cashable = 0**, expected vs posted restoration separate · T8 scam content, no T&S determination ⇒
`ROUTE_TO_T_AND_S` · T9 same customer in 20d, different address/date/scope ⇒ `FAIL`; missing fields
⇒ `UNPROVEN` · T10 customer moves job out of area post-purchase ⇒ `TT_JOB_CHANGED` `SUPPORTED` ·
T11 out-of-preference with no change ⇒ `policy_state = CONFLICT` + `MANUAL_REVIEW` · T12 relay
voicemail, no carrier invalid result ⇒ not invalid-phone.

**Clock:** response at `3:59:59` / `4:00:00` (pass) / `4:00:01` (fail) · overnight lead accruing
from 08:00 · delivery `19:59:59` vs `20:00:00` · DST spring-forward and fall-back · account vs
project timezone divergence · fast response but late acceptance · Saturday delivery (must accrue —
all seven days).

**72h:** reply `71:59:59` / `72:00:00` (both defeat) / after · customer calls and pro misses it
(**counts**) · pro reaches voicemail (does not count) · project status unavailable ⇒ `UNPROVEN` ·
personal info shared before / after reply / after +72h · auto-credit posting twice / partially /
reversed.

**Duplicates:** A(d0) B(d30) C(d60) ⇒ B→A and C→B qualify, **C→A does not** (non-transitive) ·
exact 45d boundary · one changed field at a time · same name different external id ⇒ `UNPROVEN` ·
three fees reconciled by one credit without double counting · target is always the **later** fee.

**Money:** $80 card / $80 promo / $50 card + $30 promo · partial approval · credit consumed before
cash-out · cash-out at and just after 10 business days · zero/negative balance · one cash-out over
multiple refunds · reversal after credit and after cash-out · Angi 6-month expiry at the boundary.

**Coverage:** lead before / fee after connection · billing covered but settings gapped · settings
covered but project response status unsupported · exact start/end boundary · connector 10:00, first
snapshot 10:15, lead 10:05 ⇒ settings `UNPROVEN` · artifact uploaded later but documenting a
trustworthy earlier event · screenshot with no trustworthy historical timestamp ⇒ `AFTER_ONLY`.

---

## 7. WORK SPLIT

Serial, by Agent 1 only: **fixtures → contracts → migration names → evaluator signature.**

| # | Owner | Exclusive paths |
|---|---|---|
| 1 | Contracts / integration | `src/contracts/**`, `package.json`, lockfile, evaluator orchestration |
| 2 | Database / security | `supabase/migrations/**`, generated DB types, seed, RLS + RPC tests |
| 3 | Thumbtack evaluator | `src/policy/thumbtack/**`, `src/engine/businessCalendar.ts` |
| 4 | Angi evaluator | `src/policy/angi/**` |
| 5 | Ingest / matching | `src/engine/ingest/**`, `src/engine/match/**` |
| 6 | Evidence / provenance / coverage | `src/engine/evidence/**`, `src/engine/coverage/**` |
| 7 | Workflow / finance | `src/engine/ledger/**`, `src/server/workflow/**` |
| 8 | UI / E2E / deploy | `src/app/**`, `tests/e2e/**` |

**Rules.** Only Agent 1 edits `src/contracts`, `package.json`, the lockfile. Only Agent 2 edits
migrations. Agents 3 and 4 write **pure functions with no DB access**. Agent 8 never reconstructs a
verdict. Merge continuously in dependency order and run seam tests after **every** merge — a single
final integration pass is too late.

**Release order (R4): `1 → (2 + 6) → (3 + 4 + 5) → 7 → 8`.** Release Agent 8 as soon as the first
persisted evaluator path works; do not wait for both evaluators.

**First hour:** build **one executable, complete-output golden fixture** and drive it through
contracts → persistence → evaluator signature. That fixture is the seam oracle for every agent.

## 8. CI SUITES (all mandatory, all blocking)
`policy-golden` · `clock-boundaries` · `coverage-gaps` · `project-wide-response` ·
`duplicate-graph` · `funding-recovery` · `state-projection` · `persistence-roundtrip` ·
`submission-immutability` · `draft-provenance` · `ingest-partial-failure` · `policy-stale-block` ·
`tenant-isolation` · `synthetic-only` · `deployed-smoke`

## 9. DOCUMENTED DEVIATIONS
- **No field-level encryption.** Justified only because §0.3 makes synthetic-only inputs
  *enforced*, not merely asserted, and the waitlist is segregated. Production requires envelope
  encryption + blind indexes; recorded here as a prerequisite, not an omission.
- **Landing page in scope**, built last by Agent 8. The deliverable is a URL a human opens.
  Calculator is user-supplied arithmetic with no assumed rates; waitlist is email-only.
