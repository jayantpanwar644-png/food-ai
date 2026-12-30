# FoodBridge AI product decision workbook

**Purpose:** guide human approval of unresolved product and operational decisions before database migrations and domain API implementation. This is a decision aid, not an approval record, migration, or implementation plan.

## How to use this workbook

For each topic, record the selected option, any edits, the approver, date, and whether it is approved for the initial release. The recommendations below are explicitly recommendations. They do not become product requirements until approved.

### Source labels

- **Documented requirement:** fixed by the current approved architecture/product decisions or already present in inspected project documentation/source.
- **Recommendation:** a suggested safe default for review; not approved behavior.
- **Assumption / unresolved:** information not established by current requirements and requiring a decision or validation.

“Blocks migration” concerns schema/policy safety. A decision can block a particular workflow while still allowing unrelated schema work. Do not resolve a blocker by silently placing the recommendation into a constraint or API contract.

## Decision 1 — Food-safety sources, rules and thresholds (P0)

**Exact unresolved decision.** Which jurisdictions, food categories, authoritative sources and source revisions apply; which evidence and observations are required for each category; who validates machine-readable rules; and which exact criteria permit `passed`, require `human_review`, or require `rejected`? No threshold is approved.

**Why needed / failure if wrong.** Allocation must not cause unsafe food to be delivered. Rules that are too permissive can create real food-safety harm; rules that are inapplicable, stale or overly broad can reject safe donations or create false confidence. A threshold copied from a different food-handling context could be unsafe.

**Affected components.** Tables: `food_safety_rules`, `food_safety_assessments`, `donations`, `media`, `allocation_eligibility_results`. Columns: `jurisdiction`, `source_title`, `source_url`, `source_revision`, `rule_definition`, `status`, `effective_at`, `food_safety_rule_id`, `outcome`, `assessment_method`, `evidence`, `reason_codes`, `assessed_at`, `food_safety_assessment_id`, and the eligibility policy/version fields. Constraints: immutable `(rule_code, version)`, approved activation, no client-written outcome, assessment lineage, and no allocation absent an applicable passed assessment. API: donation create/update, media upload, assessment submission/reassessment, eligibility/match and allocation routes; exact new paths are undecided. RLS: rule administration, own-donation outcome projection, assigned reviewer evidence access, candidate-safe summary only.

**Options.**

1. **Manual-only initial release:** store donation and evidence; keep assessment as review-required until an approved reviewer decision. *Advantages:* avoids unvalidated automated rules. *Disadvantages:* no automatic safety pass; reviewer operations and capacity are needed.
2. **Narrow automated pilot after validation:** activate only a reviewed rule version for explicitly approved food classes and jurisdiction; other cases remain review-required. *Advantages:* bounded and auditable automation. *Disadvantages:* narrower coverage, requires authoritative mapping, validation and ongoing rule maintenance before launch.
3. **Broad automated rule set:** cover all listed foods and contexts at launch. *Advantages:* potentially more automation. *Disadvantages:* high validation burden and greater risk of missing food-specific, locality-specific or handling-specific conditions.

**Recommended default — recommendation:** option 1 until food-safety specialists/legal reviewers approve the jurisdiction, scope, evidence definitions and versioned criteria; then consider option 2. Keep `passed` as necessary but insufficient for allocation. Never infer a threshold in schema or code.

**Source distinction.** Documented requirements: confirmed unsafe/expired is rejected; uncertain, missing or contradictory evidence goes to review; only passed assessment can proceed automatically; a reviewer cannot waive a confirmed genuine hazard; keep rule version, evidence, outcome, reasons, assessor and timestamps. FSSAI references in `FOOD_SAFETY_SPECIFICATION.md` are starting sources, not a validated complete rule set. Recommendation: staged/manual-first activation. Assumption: India appears likely, but supported jurisdiction is not formally fixed.

**Blocks initial migration?** **Yes** for final rule schema/checks and any automatic allocation; a minimal inactive rule/assessment history schema could be reviewed, but must not imply validated rules.

## Decision 2 — Evidence requirements for automated and human assessment (P1)

**Exact unresolved decision.** For each food/rule class, what evidence types, provenance, timing, freshness, identity, contradiction handling and sufficiency are required; which evidence must be independently verified; and what is retained as private media versus structured facts?

**Why needed / failure if wrong.** Donor-entered text or an image alone may not establish safety, handling or transport conditions. Weak evidence criteria can produce unsafe passes; excessive collection exposes sensitive information and blocks legitimate donations.

**Affected components.** Tables: `food_safety_assessments`, `food_safety_rules`, `media`, `donations`, `allocation_eligibility_results`. Columns: `evidence`, `reason_codes`, `assessor_user_id`, `rule_definition`, media `purpose`, `content_type`, `byte_length`, `checksum_sha256`, and transport/storage evidence snapshots. Constraints: evidence shape/version and actor/time provenance; no specific evidence enum is approved. API: donation and media upload, assessment, reviewer case, eligibility routes. RLS: uploader/organization, assigned reviewer, donor, and recipient projections; raw evidence must not flow to unrelated NGOs.

**Options.**

1. **Structured facts plus evidence references:** capture rule-specific answers, source/actor/time, and private media references. *Advantages:* auditable and queryable. *Disadvantages:* requires a validated evidence taxonomy and UI/API changes.
2. **Reviewer-entered assessment with minimal evidence metadata:** reviewer records evidence summary and references without a comprehensive evidence model. *Advantages:* faster manual pilot. *Disadvantages:* harder to compare, validate or automate consistently.
3. **Unstructured evidence bundle:** retain files and free text only. *Advantages:* flexible at first. *Disadvantages:* difficult to audit and insufficiently deterministic for automatic allocation.

**Recommended default — recommendation:** option 1, version the evidence schema with the rule, keep bytes in private Storage, retain source/submitter/capture and assessment timestamps, and treat absent or conflicting required facts as review-required. Specific evidence fields need expert approval.

**Source distinction.** Documented: evidence and outcome must be recorded, and uncertain/missing/contradictory evidence cannot auto-allocate. `FOOD_SAFETY_SPECIFICATION.md` lists candidate evidence domains but explicitly says they are to validate, not current UI data. Recommendation: structured, versioned evidence. Assumption: evidence collection can be added in a later UI/API phase.

**Blocks initial migration?** **Yes for safety automation; partial for a base schema.** The evidence column/model and access boundaries need a reviewed shape before the assessment workflow is migrated.

## Decision 3 — Human safety review and reassessment (P0)

**Exact unresolved decision.** Who qualifies as reviewer, how reviewer access is granted/revoked, whether one or multiple reviewers are required, how conflicts are handled, what actions are allowed, who may reopen a case, how new evidence triggers reassessment, whether appeals exist, and how an organization restriction is decided and lifted?

**Why needed / failure if wrong.** A reviewer could expose sensitive evidence, self-approve a conflicted case, overwrite history, or incorrectly waive a hazard. No reviewer capability could leave uncertain donations stuck without resolution.

**Affected components.** Tables: `food_safety_assessments`, `food_safety_rules`, `organization_safety_reviews`, `organization_verifications`, `users`, `organization_memberships`, `media`, `tracking_events`/audit history. Columns: assessment `assessor_user_id`, `supersedes_assessment_id`, `outcome`; safety-review `review_status`, `restriction_decision`, `reviewer_user_id`, `restriction_until`; rule author/version. Constraints: append-only assessment history, valid reassessment lineage and trusted reviewer assignment. API: safety review queue, evidence access, decision/reassessment and incident review endpoints (paths undecided). RLS: reviewer registry/claim, assigned-case scope, write permissions, reporter privacy, no user-editable reviewer authority.

**Options.**

1. **Small centrally assigned reviewer group:** cases assigned to trusted platform reviewers; immutable reassessments. *Advantages:* clear authority and least-privilege scoping. *Disadvantages:* operational bottleneck and reviewer staffing requirement.
2. **Organization-level reviewers:** each organization reviews its own cases. *Advantages:* local knowledge and distributed workload. *Disadvantages:* conflict-of-interest risk, weak independence and unsafe ability to review its own donor evidence.
3. **Hybrid:** trusted platform reviewers own safety outcomes; organization members can submit evidence and request reassessment but cannot pass/revoke safety decisions. *Advantages:* separates evidence submission from safety authority. *Disadvantages:* more workflow and role complexity.

**Recommended default — recommendation:** option 3. Reviewer assignment, qualifications, escalation and any two-person rule remain explicit approval decisions. Preserve every assessment; confirmed genuine hazards remain non-waivable. New evidence should create a new assessment linked to prior evidence rather than edit the old result.

**Source distinction.** Documented: human review is required for uncertainty; reviewer cannot waive a confirmed genuine hazard; assessments are versioned and historical. Recommendation: central safety authority with append-only reassessment. Assumption: a trusted platform reviewer registry can be established separately from ordinary organization membership.

**Blocks initial migration?** **Yes** for reviewer RLS, assessment write policy, safety review lifecycle and transition constraints.

## Decision 4 — Donation reservation, expiry, cancellation and release (P0)

**Exact unresolved decision.** When does a request become a reservation or allocation; which states consume available quantity; whether reservations expire and on what approved trigger/duration; who may cancel/release; what happens after pickup/partial fulfillment; and whether allocations can be split, reduced or reassigned?

**Why needed / failure if wrong.** If quantity accounting treats a pending request inconsistently, two NGOs may claim the same food or stock may be stranded. Wrong release semantics could make delivered food available again or lose food from inventory.

**Affected components.** Tables: `donations`, `donation_requests`, `donation_allocations`, `allocation_eligibility_results`, `tracking_records`, `tracking_events`. Columns: donation `available_quantity`, `remaining_quantity`, `allocation_mode`, `status`, `version`; request `requested_quantity`, `status`, `expires_at`; allocation `allocated_quantity`, `status`, `reserved_at`, `expires_at`, `accepted_at`, `released_at`, `completed_at`, `request_id`. Constraints: exclusive active recipient uniqueness, positive amounts, remaining bounds, state/instant consistency, and serialized quantity changes. API: `/requests`, accept/reject/cancel, allocation evaluation/create/list/detail/lifecycle actions, tracking, retry/idempotency. RLS: donor/recipient party access; only authorized party action; no client write to remaining quantity.

**Options.**

1. **Request-first reservation:** acceptance atomically reserves quantity; reservation has an approved expiry/cancel policy; release restores the amount. *Advantages:* matches explicit donor/NGO confirmation. *Disadvantages:* needs timeout, notification and race behavior decisions.
2. **Immediate allocation:** an eligible decision atomically allocates; no separate temporary reservation state. *Advantages:* simpler quantity invariant. *Disadvantages:* may commit before a recipient confirms availability and may need cancellation/release semantics anyway.
3. **Two-stage allocation with explicit confirmation:** create a temporary reservation and later confirm/release. *Advantages:* separates candidate selection from commitment. *Disadvantages:* more states, expiry logic and operational work.

**Recommended default — recommendation:** adopt a single, explicitly documented state machine before migrations. Until expiry and actor rules are approved, avoid automatic expiration; count every non-terminal reservation/allocation against remaining quantity; release only via an authorized, auditable transaction. This recommendation does not decide which option the product should choose.

**Source distinction.** Documented: both exclusive and partial allocation; exclusive allows at most one active recipient; partial permits several; active allocated quantity may not exceed available; writes must be transaction-safe. The reservation lifecycle and what “active” means are unresolved. Recommendation: shared donation-row serialization and auditable release.

**Blocks initial migration?** **Yes.** Status values, partial unique-index predicate, release accounting and key API transitions depend on this choice.

## Decision 5 — Organization roles and membership permissions (P0)

**Exact unresolved decision.** Which membership roles/capabilities exist; who can create, invite, approve, suspend or remove members; who can edit organization/donation/request/allocation data; how ownership transfer works; and whether reviewer permissions are distinct from organization roles?

**Why needed / failure if wrong.** A user may belong to multiple organizations. A global role or trusting an organization ID from the client can authorize cross-organization changes, self-promotion or access to another organization’s contact/evidence.

**Affected components.** Tables: `organization_memberships`, `users`, `organizations`, `organization_verifications`, all organization-owned domain tables. Columns: `membership_role`, `membership_status`, `user_id`, `organization_id`, `created_by_user_id`, actor columns. Constraints: unique membership lifecycle, status transitions, last-owner/transfer semantics if selected. API: signup/onboarding, membership listing/invites/role changes, all organization-scoped CRUD, requests and allocation actions. RLS: active membership predicates for every scoped table; role-dependent update/write policies; reviewer authority separate.

**Options.**

1. **Capability-based permissions:** define explicit actions, map memberships to capabilities, and scope every action by organization. *Advantages:* avoids overloading role names and supports future needs. *Disadvantages:* more policy design and administration complexity.
2. **Small fixed role set:** for example, owner/admin/operator/read-only, each with a precise permission matrix. *Advantages:* understandable and implementable. *Disadvantages:* role changes or exceptions can become awkward; names and powers still need approval.
3. **Single-member organization initially:** only creator can manage; add multi-member permissions later. *Advantages:* smaller first-release authorization surface. *Disadvantages:* narrows the approved multi-user organization model and may not fit operations.

**Recommended default — recommendation:** option 1 conceptually, with a deliberately small approved capability list and explicit membership lifecycle. If option 2 is preferred, approve the role-to-action matrix before implementation. Do not let user metadata or client-selected org IDs grant authority.

**Source distinction.** Documented: shared organizations, many-to-many memberships, multiple organizations per user, and RLS. Roles, invite flow, membership lifecycle and exact permissions are unresolved. Recommendation: deny-by-default capabilities.

**Blocks initial migration?** **Yes.** At least membership role/status shape, uniqueness/reactivation behavior and RLS predicates depend on it.

## Decision 6 — Tracking lifecycle and proof of delivery (P0)

**Exact unresolved decision.** Which allocation-level states and transitions are valid; who can perform each transition; what evidence proves pickup/delivery/completion; whether proof is required or optional by case; how corrections, failed delivery, dispute and partial fulfillment are represented; and whether tracking status is authoritative or derived from events?

**Why needed / failure if wrong.** Donation-scoped tracking can conflate multiple recipients. Loose transitions can report delivery without evidence, while rigid evidence requirements can prevent completion in normal conditions. Status errors affect quantity release and dashboards.

**Affected components.** Tables: `donation_allocations`, `tracking_records`, `tracking_events`, `media`, `donations`. Columns: allocation `status` and lifecycle timestamps; tracking `allocation_id`, `current_status`, milestone timestamps, volunteer/contact/notes; event previous/current status, actor, time, metadata, correction link; media purpose. Constraints: unique tracking row per allocation, legal transition rules, append-only history, proof-reference integrity. API: current `/tracking/{donationId}` and status update need allocation UUID semantics; future transition/proof endpoints and response types. RLS: donor and recipient parties only, role-specific transition rights, reviewer/auditor scope, media visibility.

**Options.**

1. **Minimal milestone tracking:** allocation created, pickup scheduled, collected, delivered, completed, plus explicit failure/cancel states as separately approved. *Advantages:* maps to existing UI language. *Disadvantages:* UI strings are not a finalized state machine and do not establish proof requirements.
2. **Event-led tracking:** append-only events are the source of truth; a current status projection is maintained for reads. *Advantages:* audit history and correction transparency. *Disadvantages:* more transactional consistency and projection logic.
3. **Status-row only:** update one current state and timestamps. *Advantages:* simpler reads and API. *Disadvantages:* weak history and difficult dispute/correction analysis.

**Recommended default — recommendation:** option 2, with one tracking lifecycle per allocation, explicit allowed transitions, actor attribution and correction-as-new-event. Decide proof types and required/optional conditions separately; do not infer evidence from a status label.

**Source distinction.** Documented: tracking is per allocation and has independent lifecycle/event history. Existing UI stage labels are current implementation facts, not approved transitions. Proof-of-delivery requirements are not documented. Recommendation: event-led audit trail.

**Blocks initial migration?** **Yes.** Initial status constraints, event shape, authorization and foreign-key/retention decisions depend on the approved lifecycle.

## Decision 7 — Dynamic delivery eligibility and routing failures (P1; blocks automatic allocation)

**Exact unresolved decision.** Which routing provider/data source and operating coverage will supply route/ETA; what freshness and fallback are acceptable; how handling time and route uncertainty enter suitability; how category, remaining safe window, storage and transport conditions are evaluated; how NGO service radius interacts with any requirement preference; and what happens when routing is unavailable?

**Why needed / failure if wrong.** PostGIS distance is straight-line distance and does not prove that a particular food can arrive safely. A guessed ETA, stale route, missing transport facts or unsuitable storage can cause unsafe delivery or unfair exclusion.

**Affected components.** Tables: `organizations`, `donations`, `food_requirements`, `allocation_eligibility_results`, `food_safety_assessments`, `donation_allocations`. Columns: organization `location`, `service_radius_km`, `storage_capabilities`, `transport_capabilities`; donation pickup point/deadline/storage; requirement point, `max_distance_km`, `required_delivery_at`; result distance, ETA, delivery time, policy version, evidence and reason codes. Constraints: geography types/GiST, positive values only where approved, no invented global radius/time checks. API: requirement/donation inputs, match recalculation, eligibility and allocation APIs; provider failure outcomes and retry route/process undecided. RLS: candidate-specific eligibility results, precise coordinates, private capability/evidence details.

**Options.**

1. **Provider-backed route gate:** use an approved routing service and require route/time evidence for any automatic candidate where that gate applies. *Advantages:* uses route estimates rather than straight-line inference. *Disadvantages:* external dependency, cost/coverage/terms and outage behavior to settle.
2. **Manual-only geography review initially:** calculate PostGIS distance for discovery, but require human review of delivery suitability. *Advantages:* avoids pretending distance proves safe transport. *Disadvantages:* no automatic geographic allocation and reviewer effort.
3. **Distance-only automatic matching:** use PostGIS distance and organization service-area preference. *Advantages:* easy and no routing dependency. *Disadvantages:* conflicts with the approved requirement that travel time, storage and transport suitability matter; not recommended for safe allocation.

**Recommended default — recommendation:** option 2 until provider and validated policy are approved, then option 1. Missing route, ETA, or required transport evidence must yield review/ineligible, never “safe by default.” Keep organization service radius separate from food-specific delivery suitability. Do not add a fixed global distance or travel-time limit.

**Source distinction.** Documented: dynamic eligibility uses category, safe window, storage, transport and estimated travel time; PostGIS is for distance; service radius is separate; straight-line distance is not safety proof. Assumption: routing is an external provider because no provider is selected. Recommendation: fail closed for automatic allocation.

**Blocks initial migration?** **No for core tables; yes for automatic allocation and final eligibility policy fields/semantics.** Provider choice itself need not be hard-coded into the base schema if provider-neutral snapshots are retained.

## Decision 8 — NGO ratings and verified safety incidents (P1)

**Exact unresolved decision.** What events constitute a rating/review and who may submit them; how disputes, recency, minimum review counts and formula are handled; what “verified serious safety incident” means; who verifies it; what restriction outcomes/duration/appeal apply; and how restrictions are cleared?

**Why needed / failure if wrong.** Ratings can unfairly suppress organizations or be manipulated. A rating must never override safety or geographic eligibility. Weak incident verification can wrongly suspend an NGO; absent restrictions can leave a substantiated risk unaddressed.

**Affected components.** Tables: `organization_safety_reviews`, `organizations`, `allocation_eligibility_results`; possible future rating source table and deferred `organization_rating_summaries`. Columns: review status, decision, reporter/reviewer, evidence, restriction dates; eligibility ranking policy version/score/rank. Constraints: verified incident review state and active-restriction logic; no invented scoring check. API: incident reporting/review/appeal, rating submit/read, rankings and allocation evaluation (none fully defined). RLS: reporter identity/evidence privacy, assigned reviewer access, NGO safe projection, candidate result scoping.

**Options.**

1. **Defer ratings; implement verified incident restrictions only after review policy is approved.** *Advantages:* avoids an unsupported score and keeps hard safety review distinct. *Disadvantages:* ranking cannot use reliability yet.
2. **Collect ratings but do not rank on them:** build a transparent review source and moderation lifecycle first. *Advantages:* gathers potential evidence without changing allocation order. *Disadvantages:* introduces abuse/privacy/dispute work before ranking benefit.
3. **Use a versioned rating ranking policy after review:** publish formula, minimum sample and dispute rules. *Advantages:* potentially useful ranking signal. *Disadvantages:* needs sufficient trusted data and policy validation; arbitrary weights can produce harm.

**Recommended default — recommendation:** option 1; do not create `organization_rating_summaries` until a rating source is approved. Establish an independent, auditable incident review process before applying restrictions. No formula, weight, review minimum, or incident threshold is supplied here.

**Source distinction.** Documented: reliability ratings are ranking-only and never override eligibility; verified serious incidents may lead to restriction/suspension. The formula, review count, verification definition and restriction lifecycle are unresolved. Recommendation: defer rating-based ranking and separate incident adjudication.

**Blocks initial migration?** **No for the base schema; yes for rating ranking.** Safety review structure and restriction state should be approved before its table/RLS is migrated. The rating summary is deferred.

## Decision 9 — Exact RLS and cross-organization authorization (P0)

**Exact unresolved decision.** For each table/storage object, which identities and membership capabilities can read/create/update/delete each row/field; what reviewer scope applies; how discovery projections work; how role revocation takes effect; and how verified JWT identity reaches Postgres safely through FastAPI and pooling?

**Why needed / failure if wrong.** UUIDs are not access control. A missing predicate can expose another organization's addresses, evidence, requests or eligibility results. A pooled connection retaining user A’s claims can execute user B’s request under the wrong identity. Service-role bypass would defeat ordinary RLS expectations.

**Affected components.** All application tables, `storage.objects`, views/functions, grants and indexes. Key fields: auth-linked `users.id`, membership `user_id`, `organization_id`, row owner/party IDs, actor IDs, media `object_key`, reviewer identity and status. Constraints/indexes: FK and indexes for policy predicates; table ownership/BYPASSRLS separation is role configuration. API: all authenticated routes, JWT validation, transaction setup, authorized projections and signed URL issuance. RLS: full matrix in `RLS_SECURITY_POLICY_MATRIX.md`, especially membership/party/reviewer and media policies.

**Options.**

1. **FastAPI-mediated access with RLS transaction context:** validate JWT, set verified claims transaction-locally and use least-privilege DB role with RLS. *Advantages:* preserves RLS under backend domain logic. *Disadvantages:* role/context integration must be proven against Supabase and pooling; easy to misconfigure.
2. **Supabase client per request with user JWT:** backend forwards user JWT for PostgREST/RLS operations. *Advantages:* native identity context. *Disadvantages:* domain transactions and multi-step allocation locking need careful support; a split data-access path can complicate atomicity.
3. **Service-role-only FastAPI access:** backend performs all authorization itself. *Advantages:* direct implementation path. *Disadvantages:* bypasses RLS and conflicts with approved normal user-facing access expectations; not recommended.

**Recommended default — recommendation:** option 1, conditional on an integration proof that actual runtime role, grants, `auth.uid()` and same-connection user-switch behavior are correct. Deny by default, test real roles, do not use service-role for routine requests, and use FastAPI for business/field-level checks RLS cannot express safely.

**Source distinction.** Documented: RLS is required; Supabase Auth is identity source; FastAPI must verify JWT and enforce business authorization; normal operations must not use service-role. The exact grants, policies and role-context mechanism are not yet proven. Recommendation: explicit transaction-local identity and a real Supabase integration test.

**Blocks initial migration?** **Yes.** Policy and grant design must accompany each table/storage migration; proof of exact runtime identity behavior blocks user-facing rollout.

## Decision 10 — Timezone and local preparation-time semantics (P1)

**Exact unresolved decision.** Which operating timezones are supported; whether donor-entered preparation date/time is authoritative local wall time, an instant or both; how DST-invalid/ambiguous times are handled; which timezone controls expiry and delivery display; and what is retained for audit?

**Why needed / failure if wrong.** Safe-window calculations can shift by hours if a local time is interpreted in the server timezone or converted incorrectly. Ambiguous DST times can produce inconsistent deadlines and audit records.

**Affected components.** Tables: `donations`, `food_requirements`, `organizations`, `donation_requests`, `donation_allocations`, tracking, assessment and eligibility snapshots. Columns: `preparation_date`, `preparation_time`, `time_zone`, `safe_consumption_deadline_at`, `expiry_date`, `required_delivery_at`, all event instants. Constraints: valid IANA zone, required-field and chronology rules once semantics are approved. API: donation/requirement input serializers and all timestamp responses; frontend local-time controls. RLS: no special policy, but privacy projection of precise event times may apply.

**Options.**

1. **Store UTC instant plus IANA zone and submitted local value:** preserve both interpretation and audit context. *Advantages:* unambiguous event ordering and local display. *Disadvantages:* more validation and fields; DST resolution policy needed.
2. **Store local date/time plus IANA zone and derive instant:** preserve the wall-clock source. *Advantages:* reflects user-entered preparation time. *Disadvantages:* ambiguous/nonexistent local times require explicit resolution; derived value must be stable under timezone database updates.
3. **Store UTC instant only:** *Advantages:* simple comparisons. *Disadvantages:* loses source-local meaning and audit context for donor-entered preparation time.

**Recommended default — recommendation:** option 1, with a documented DST resolution/rejection rule and source timezone retained. Deadline must be evaluated against an approved safety rule, not inferred solely from the entered expiry.

**Source distinction.** Documented: use `TIMESTAMPTZ` for real instants; frontend sends preparation date/time locally and serializes the safe deadline to UTC. The governing timezone and conversion behavior are unresolved. Recommendation: preserve instant and IANA source zone.

**Blocks initial migration?** **Yes** for final donation and requirement columns/validation and safe-window API semantics.

## Decision 11 — Quantity precision and supported units (P1)

**Exact unresolved decision.** Which canonical units are allowed; whether food-specific units beyond kg are supported; numeric scale/precision; conversion and rounding policy; whether request/allocation quantities must use donation units; and how partial fulfillment is represented?

**Why needed / failure if wrong.** Floating-point or lossy conversions can violate quantity accounting. Arbitrary precision can be operationally confusing; rounding may create or lose food in repeated partial allocations.

**Affected components.** Tables: `donations`, `food_requirements`, `donation_requests`, `donation_allocations`, eligibility snapshots and dashboard calculations. Columns: available/remaining/required/requested/allocated quantities and `quantity_unit`. Constraints: positive values, common unit at comparison, allowed scale and exact `remaining_quantity` bounds. API: donation/request/requirement/allocation DTOs, input validation and responses. RLS: no special unit policy, but quantity writes are protected to authorized allocation transactions.

**Options.**

1. **Kilograms only for initial release:** accept decimal kg with a later-approved scale. *Advantages:* matches the current frontend. *Disadvantages:* unsuitable for some packaged/portion-based foods; scale still needs approval.
2. **Canonical mass units with conversion:** allow a curated set such as g/kg and convert exactly to one base unit. *Advantages:* broader input with normalized accounting. *Disadvantages:* unit registry, conversion, display and rounding decisions required.
3. **Food-specific quantity units:** allow mass, volume, count or portions per category. *Advantages:* operationally expressive. *Disadvantages:* category/unit compatibility and conversions are significantly more complex.

**Recommended default — recommendation:** option 1 for a narrow first release, after approving precision/scale and exact JSON/API representation; use PostgreSQL `NUMERIC`, never floating-point. If food categories require another unit, explicitly scope it rather than silently converting.

**Source distinction.** Documented: quantities use `NUMERIC`, active allocation cannot exceed available quantity; current UI uses kilograms. Precision and unit set are unresolved. Recommendation: kg-only pilot with approved exact scale.

**Blocks initial migration?** **Yes.** Numeric precision, unit constraints and allocation comparison semantics must be fixed before quantity columns/API are frozen.

## Decision 12 — Address, phone and coordinate privacy (P1)

**Exact unresolved decision.** Which fields are visible to anonymous visitors, donors, requesting NGOs, allocated recipients, reviewers and organization members; when exact pickup/delivery details are disclosed; whether approximate locality is public; and whether contact is stored on organization, donation, allocation snapshot or multiple places?

**Why needed / failure if wrong.** Prematurely exposing exact addresses or phone numbers creates safety and privacy risks. Hiding them too long may make safe pickup impossible. Current frontend models often expect full address/contact in detail responses.

**Affected components.** Tables: `organizations`, `donations`, `food_requirements`, `donation_requests`, `donation_allocations`, `tracking_records`, `media`, eligibility results. Columns: `address`, `complete_address`, `pickup_point`, `location`, `contact_number`, `contact_phone`, volunteer identity, notes and exact distance/route data. Constraints: data minimization and optional snapshots; avoid duplicating personal contact without purpose. API: list/detail/participant DTOs, dashboard, maps, tracking and signed media URL responses. RLS: base row access is not column redaction; use safe views/projections, purpose-specific functions or FastAPI filtering with corresponding grants.

**Options.**

1. **Progressive disclosure:** expose locality/approximate coordinates for approved discovery; disclose exact address/contact only to authorized parties after an approved allocation/request stage. *Advantages:* balances discovery and privacy. *Disadvantages:* requires clear workflow gate and distinct response projections.
2. **Participant-only from creation:** exact data visible only to donor and intended NGO participants. *Advantages:* conservative exposure. *Disadvantages:* cannot support discovery or evaluate candidate logistics without controlled backend access.
3. **Public exact details:** *Advantages:* simplest UI. *Disadvantages:* unnecessary exposure and not recommended.

**Recommended default — recommendation:** option 1 with private base data and minimum-data projections. Choose the exact disclosure gate; log no tokens, signed URLs or unnecessary precise locations. FastAPI must enforce business disclosure, and RLS must prevent cross-organization base access.

**Source distinction.** Documented: precise locations/contact fields exist in current frontend; safety, delivery and organization-party access need them. Exact visibility timing is unresolved. Recommendation: progressive disclosure and private base tables.

**Blocks initial migration?** **Partial.** Physical columns may be modeled, but RLS, API projections, snapshot decisions and external disclosure must be approved before user-facing data or final access policies.

## Decision 13 — Account deletion, anonymization and retention (P1)

**Exact unresolved decision.** What user/org/account deletion means; retention periods for identity, donation, safety, incident, tracking, media and audit records; how legal holds and disputes work; what is anonymized; and how database backups and private Storage objects are included in deletion/restore processes?

**Why needed / failure if wrong.** Cascading deletion can erase evidence or allocation history; indefinite retention can keep personal data longer than necessary. Anonymizing an actor can also undermine regulatory or safety records if done without an approved audit strategy.

**Affected components.** All user/org and history tables, especially `users`, `organizations`, memberships, verifications, donations, requests, allocations, tracking events, assessments, safety reviews, eligibility results and `media`. Columns: `deleted_at`, actor FKs, actor snapshots, reviewer/reporter references and object keys. Constraints: `ON DELETE RESTRICT` versus `SET NULL`, no historical cascades, uniqueness after anonymization. API: account deletion/deactivation, organization closure, export, retention and media deletion endpoints. RLS: deactivated/revoked actor access and reviewer/retention service scope; separate migration/runtime privileges.

**Options.**

1. **Soft-delete/deactivate first; scheduled reviewed retention:** preserve referential history, redact/minimize personal fields according to approved schedule. *Advantages:* avoids accidental history destruction. *Disadvantages:* requires a retention and redaction process and does not itself satisfy a deletion request.
2. **Immediate hard delete where possible:** remove profile and related records. *Advantages:* direct and simple for isolated unused accounts. *Disadvantages:* conflicts with history/FKs, evidence and legal retention; cascades are dangerous.
3. **Pseudonymize identity while retaining records:** replace direct identifiers and maintain restricted linkage only where justified. *Advantages:* supports retained operational history. *Disadvantages:* re-identification and legal obligations need careful design.

**Recommended default — recommendation:** begin with deactivation and restrictive FKs; adopt a reviewed, jurisdiction-aware redaction/retention schedule before any hard delete. Keep media deletion coordinated and document how backup copies age out. This does not select a retention duration.

**Source distinction.** Documented: history and evidence need auditability; deletion behavior is unresolved; backup/media stores are separate. Recommendation: no domain cascades and explicit retention workflow. Legal retention periods are not assumed.

**Blocks initial migration?** **Yes for FK delete actions, account deletion behavior and retention fields.** It does not necessarily block unrelated table definitions, but any final FKs must reflect the decision.

## Decision 14 — Private media limits, validation and retention (P1)

**Exact unresolved decision.** What media purposes/types are allowed; max files, bytes, dimensions and total donation size; whether image transformations or malware scanning are required and where performed; how long originals/derived objects are retained; and who may upload/read/delete them at each lifecycle stage?

**Why needed / failure if wrong.** Client-provided MIME/name is untrusted. Unbounded or malicious files can consume quotas or expose users. Public/stable URLs defeat private access; database metadata and object lifecycle can become inconsistent.

**Affected components.** Tables: `media`, `donations`, `organization_verifications`, `food_safety_assessments`. Columns: `purpose`, `bucket_name`, `object_key`, `original_file_name`, `content_type`, `byte_length`, checksum, dimensions, `is_primary`, `visibility`, `storage_status`, `deleted_at`. Constraints: unique opaque key, private visibility, positive bytes and approved maximum/file-count checks. API: existing `/donations/{id}/images`, upload/delete, media and signed read routes. RLS: `storage.objects` and `media` metadata party/reviewer access, key-to-row binding, lifecycle revocation.

**Options.**

1. **Metadata-first private upload:** create authorized upload intent, upload to private bucket, verify metadata, then mark usable. *Advantages:* avoids storing bytes on Render and allows controlled lifecycle. *Disadvantages:* more multi-step state and orphan cleanup.
2. **FastAPI-mediated upload to private Storage:** backend checks stream and forwards file. *Advantages:* centralized validation. *Disadvantages:* API bandwidth/memory limits and latency; must avoid buffering large files.
3. **Direct browser upload with signed short-lived capability:** backend authorizes a narrow object target and then verifies completion. *Advantages:* lower API transfer load. *Disadvantages:* signed URL handling and browser flow need careful design.

**Recommended default — recommendation:** private bucket with random server-generated keys, narrow signed upload/read capabilities, server-verifiable size/type/checksum, and a pending-to-verified metadata lifecycle. Decide exact caps and scanning/retention separately; current five-image UI and documented 5 MB claim are not automatically approved limits.

**Source distinction.** Documented: private Supabase Storage; current UI caps selection to five and API documentation advertises 5 MB; backend validation does not exist. Recommendation: private and verified uploads. Assumption: approved media can be images initially, but supported content types need confirmation.

**Blocks initial migration?** **No for basic metadata schema; yes before upload functionality and Storage policies.** Exact limits and validation state shape should be approved before upload endpoints ship.

## Decision 15 — Authentication onboarding and profile model (P1)

**Exact unresolved decision.** How Auth signup/email confirmation, profile creation, organization creation/join, membership selection and incomplete onboarding work; whether an account may exist with no organization; and how existing `/auth/*` routes are removed, delegated or replaced?

**Why needed / failure if wrong.** Supabase Auth identity and domain profile/membership are separate systems. A user can authenticate without authorized organization context. Poor onboarding can create orphaned users, duplicate organizations or privilege escalation.

**Affected components.** Tables: Supabase `auth.users`, app `users`, `organizations`, `organization_memberships`, verification. Columns: identity UUID, normalized email, profile, `created_by_user_id`, membership role/status and timestamps. Constraints: one profile per auth UUID; invitation uniqueness/lifecycle; profile synchronization. API: `/auth/register`, login/logout/forgot/reset, `/auth/me`, profile and membership endpoints; exact replacement remains undecided. RLS: self profile, membership-bound access, trusted invitation/reviewer claims.

**Options.**

1. **Auth-first, then explicit onboarding:** create Auth identity; create profile and organization/membership through a validated, retry-safe onboarding step. *Advantages:* makes incomplete state explicit. *Disadvantages:* requires idempotency and recovery UX.
2. **Auth trigger creates profile automatically:** database trigger on Auth user creation. *Advantages:* profile appears promptly. *Disadvantages:* tightly couples auth lifecycle to schema and can fail signup if trigger logic breaks; organization creation still separate.
3. **FastAPI facade delegates Auth and onboarding:** API calls Supabase Auth and then manages profile/membership. *Advantages:* preserves a backend-facing flow. *Disadvantages:* must handle distributed failure and must not reimplement password/session handling.

**Recommended default — recommendation:** option 1 with Supabase Auth as credential authority and an explicit incomplete-onboarding state. A facade may be used if it delegates tokens safely; never store password/reset secrets in app tables or return reset tokens in general API JSON.

**Source distinction.** Documented: Supabase Auth owns identity; profiles link to Auth UUID; existing UI assumes FastAPI-owned token and one global role. Onboarding behavior is unresolved. Recommendation: explicit, retry-safe onboarding.

**Blocks initial migration?** **Yes** for profile/membership lifecycle and auth-related API contracts.

## Decision 16 — Organization kind and dual-role behavior (P1)

**Exact unresolved decision.** Can one organization donate and receive; is kind a single enum or multiple capabilities; do donor and NGO verification rules differ; can capabilities change; and how are category-specific fields constrained?

**Why needed / failure if wrong.** A one-kind constraint may block a legitimate dual-role organization; unrestricted dual behavior may permit an unverified organization to perform the wrong action. It affects eligibility and authorization predicates.

**Affected components.** Tables: `organizations`, `organization_verifications`, `donations`, `food_requirements`, `donation_requests`, allocations, memberships. Columns: `kind`, donor/NGO profile attributes, verification type/status, owner organization FKs. Constraints: kind CHECK, capability-field rules, donor/NGO-owner checks and verification conditions. API: organization profile, donation and requirement creation, request and candidate listing. RLS: capability-aware organization writes and participant access.

**Options.**

1. **Single exclusive kind:** organization is either donor or NGO. *Advantages:* simple validation and UI mapping. *Disadvantages:* cannot represent dual-capability organizations.
2. **Multiple capability flags/relations:** an organization can have one or both capabilities, each with its own verification. *Advantages:* models approved shared identity flexibly. *Disadvantages:* requires separate verification and permission rules per capability.
3. **Separate organization rows linked to a common legal entity:** *Advantages:* distinct operational profiles. *Disadvantages:* extra entity/linking complexity and potential duplicate membership/contact data.

**Recommended default — recommendation:** option 2 if dual capability is allowed, with independent capability verification; otherwise option 1 only after explicitly deciding dual capability is out of scope. Do not assume one shared organization means one mutually exclusive kind.

**Source distinction.** Documented: shared organization table and membership model; users may belong to multiple organizations. Whether an organization itself can have both donor and NGO capabilities is unresolved. Recommendation: explicit capabilities rather than a global user role.

**Blocks initial migration?** **Yes.** `kind` shape, checks, owner eligibility and policy predicates depend on this decision.

## Decision 17 — Deployment region, frontend hosting and budget (P2)

**Exact unresolved decision.** Which Supabase and Render regions; where the frontend is hosted; what data-residency requirements apply; what costs/usage are acceptable; what CORS origins, SMTP and outbound-IP/network restrictions are used; and whether the selected service tier supports required uptime and email?

**Why needed / failure if wrong.** Region/provider choice affects latency, legal data handling, connectivity and cost. Free plans can pause, have quotas, lack backups or require paid email/network features. A ₹0 goal cannot be treated as guaranteed by provider free tiers.

**Affected components.** No domain table required by itself. Deployment configuration: frontend origin, CORS, `SUPABASE_URL`, DB URL, Auth issuer/JWKS, Storage bucket, SMTP and region/network settings. API: CORS, health/readiness and external auth/storage access. RLS: no direct policy change, but network/API exposure and trusted origins matter. Operational constraints: pool limits, backup and recovery plans.

**Options.**

1. **Free-tier evaluation environment:** use available free services with caps, manual monitoring and no production reliability claim. *Advantages:* lowest initial spend. *Disadvantages:* pauses, quota/backup/email limits, possible plan changes and poor availability.
2. **Paid minimum viable production:** choose regions and plans based on privacy, recovery, email and uptime needs. *Advantages:* more predictable operations. *Disadvantages:* recurring cost and budget approval required.
3. **Hybrid staged hosting:** free/non-production initially, with a documented upgrade gate before real users or sensitive data. *Advantages:* supports cost-constrained evaluation while protecting launch boundary. *Disadvantages:* migration/configuration work and an explicit point where ₹0 can no longer be promised.

**Recommended default — recommendation:** option 3; define what data and users are permitted before upgrade, configure spend alerts, and do not claim permanent free/production-grade hosting. Select exact regions only after data residency and connectivity review.

**Source distinction.** Documented: cloud target is Render + Supabase; prior ₹0/month constraint exists; frontend host/region are not selected. Provider quotas in the cloud spec are time-sensitive observations, not guarantees. Recommendation: staged environment and funded launch gate.

**Blocks initial migration?** **No for logical schema; yes for deployment and launch configuration.**

## Decision 18 — Backup, recovery and retention objectives (P2)

**Exact unresolved decision.** What recovery point and recovery time objectives are required; who owns database exports and private Storage object backups; how often backups are verified; how credentials are protected; and what restore/testing process is required before accepting production data?

**Why needed / failure if wrong.** Restoring Postgres without media leaves incomplete records; a database backup may omit Storage objects. Free plans may not include managed backups. Without a tested restore path, a data loss event can be permanent.

**Affected components.** No new application table is required by default. Affects database and Storage operations, `media` object references, audit/retention policy, secrets and deployment runbooks. API: generally none, except possible maintenance/readiness communication. RLS: backup principals and restore credentials must be isolated from the runtime role; no service-role shortcut for normal requests.

**Options.**

1. **Manual periodic exports and object copies:** schedule operator-run backups and test restore. *Advantages:* can fit a constrained pilot. *Disadvantages:* human error, recovery delay and unclear RPO.
2. **Managed backup plan plus separate object backup:** use provider capabilities for database and a separately defined Storage backup. *Advantages:* more repeatable recovery. *Disadvantages:* likely cost and provider-specific constraints.
3. **No production backup commitment:** keep only disposable development data. *Advantages:* lowest effort/cost. *Disadvantages:* unsuitable for real donation, identity or safety records.

**Recommended default — recommendation:** option 1 for a disposable/pilot environment only, with restore rehearsal; before production data, approve explicit RPO/RTO and choose option 2 if manual recovery cannot meet them. Keep object and database restoration procedures coordinated.

**Source distinction.** Documented: database and media backup behavior differs; free-tier backup capability is limited and production recovery objectives are not approved. Recommendation: test restore and make launch conditional on approved RPO/RTO.

**Blocks initial migration?** **No for schema; yes for production launch and data-retention operations.**

## Approval order

Review and record decisions in this order so that later choices use stable safety, identity and lifecycle assumptions:

1. **Jurisdiction and food-safety authority** (Decision 1), then **evidence sufficiency and provenance** (Decision 2), then **human review/reassessment authority** (Decision 3). Keep automatic assessment disabled until the approved rule scope and evidence are validated.
2. **Organization capabilities** (Decision 16), then **membership permissions** (Decision 5), then **Auth onboarding and incomplete-account behavior** (Decision 15). These establish who may act and how RLS identifies them.
3. **Reservation/allocation lifecycle** (Decision 4), then **tracking transitions and proof** (Decision 6). Define the active quantity invariant and the allocation-specific operational history together.
4. **Dynamic delivery/routing and failure handling** (Decision 7), then **ratings and incident restrictions** (Decision 8). Approve hard eligibility gates before ranking policy; ratings remain ranking-only.
5. **Timezone semantics** (Decision 10), then **quantity units/precision** (Decision 11). These affect safety windows and transaction accounting.
6. **Address/contact/coordinate disclosure** (Decision 12), **deletion/retention** (Decision 13), and **media validation/retention** (Decision 14). Review these together with RLS projections and Storage policies.
7. **Exact RLS and cross-organization authorization** (Decision 9) after the domain actors, states and data visibility are agreed; then validate with real-role integration tests before exposing endpoints.
8. **Region/hosting/budget** (Decision 17), followed by **backup/recovery objectives** (Decision 18), before any production data or public launch.

## Migration decision gate

Do not treat the workbook recommendations as approvals. Before initial migrations, record decisions for all P0 items and all schema-shaping P1 items: safety rule/evidence model, reviewer authority, allocation lifecycle, membership permissions, tracking state model, RLS behavior, organization capabilities, timezone, quantity semantics and privacy/delete behavior. Routing and ratings may be deferred only if the first-release scope explicitly disables automated routing-based allocation and rating-based ranking. Media limits may follow before upload endpoints, but private object ownership/access must be designed with the metadata schema. Deployment and backup decisions are not logical-schema blockers but are launch blockers.
