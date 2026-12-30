# Database schema specification

**Status:** proposed logical schema; no DDL or migration is authorized by this document.  
**Conventions:** UUID PKs; `timestamptz` for instants; `numeric` for quantities and computed scores; PostGIS `geography(Point,4326)` for persisted points; lowercase normalized email; explicit FKs. Column names/types below are proposals unless marked approved by the architecture decisions.

## 1. `users` — include

Profile extension for Supabase Auth. `users.id` is the same UUID as `auth.users.id`; Supabase Auth remains the authority for credentials, email-confirmation state, sessions and reset flows.

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / no default | PK; FK to `auth.users(id)`; UUID identity link is approved. Proposed `ON DELETE RESTRICT` pending retention decision. |
| `email` | `text` | NOT NULL / no default | Mirrored profile field for the current `User.email` response; unique normalized value. Auth is source of truth; a trusted sync path is required. |
| `full_name` | `text` | NOT NULL / no default | Frontend `User.full_name`. |
| `phone` | `text` | NOT NULL / no default | Frontend `User.phone`; country/format rules unresolved. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Profile creation instant. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Updated only by trusted server path. |
| `deleted_at` | `timestamptz` | NULL / none | Proposed soft-delete/anonymization marker; retention policy unresolved. |

**Checks/indexes:** unique index on `lower(email)`; optional UUID PK/FK index is supplied by PK. Do not duplicate `role`, `verified`, or password/session fields here: membership determines organization role; verification is separate; Auth owns credentials. Account activation/disabled state still needs an approved mapping to Supabase Auth state or a profile `account_status` field before migrations.

## 2. `organizations` — include

One shared organization row with kind-specific nullable profile fields. Donor and NGO profile fields are drawn from the frontend types; whether one organization can be both kinds is unresolved.

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / `gen_random_uuid()` or application-generated UUID | PK. Confirm target Postgres UUID function support; no UUID extension is otherwise required. |
| `name` | `text` | NOT NULL / none | Frontend `organization_name`. |
| `kind` | `text` | NOT NULL / none | Donor/NGO capability. Allowed values and dual-kind behavior are a blocker; add final CHECK only after decision. |
| `organization_type` | `text` | NULL / none | Donor category such as restaurant; frontend type. Whether required by `kind` is unresolved. |
| `focus_area` | `text` | NULL / none | NGO profile field. |
| `registration_number` | `text` | NULL / none | NGO profile field. |
| `fssai_license` | `text` | NULL / none | Donor profile field; validity/evidence rules unresolved. |
| `contact_person` | `text` | NOT NULL / none | Profile field. |
| `contact_phone` | `text` | NOT NULL / none | Profile field. |
| `address` | `text` | NOT NULL / none | Private address. Exact access/retention policy unresolved. |
| `city` | `text` | NOT NULL / none | Frontend profile field and summary locality. |
| `location` | `extensions.geography(Point,4326)` | NULL / none | Profile coordinates; nullable because current profile types permit null. |
| `service_radius_km` | `numeric` | NULL / none | NGO operating preference, separate from requirement and donation delivery suitability. Positive/bounds checks pending decision; current contract suggests 1–500 km. |
| `beneficiary_capacity` | `integer` | NULL / none | NGO profile field; positive check. Capacity semantics (daily/one donation/other) unresolved. |
| `storage_capabilities` | `jsonb` | NULL / none | Proposed source for matching donation storage requirements to an NGO; evidence vocabulary and validation schema unresolved. |
| `transport_capabilities` | `jsonb` | NULL / none | Proposed source for transport suitability/estimated delivery; capability verification and schema unresolved. |
| `bio` | `text` | NULL / none | Frontend profile field. |
| `time_zone` | `text` | NULL / none | Proposed IANA zone for organization-local operations; required semantics/allowed operating regions unresolved. |
| `created_by_user_id` | `uuid` | NOT NULL / none | FK to `users.id`, `ON DELETE RESTRICT`; actor who created the organization. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted update path. |
| `deleted_at` | `timestamptz` | NULL / none | Proposed soft-delete marker; retention unresolved. |

**Checks/indexes:** `service_radius_km > 0` and `beneficiary_capacity > 0` when non-null. A `CHECK` for `kind` and rules coupling donor/NGO fields to kind are blocked pending kind semantics. GiST index on `location`; B-tree on `kind`/status only if query plans need them. Exact address, phone and point are restricted fields. JSON capability fields require a versioned application validation schema; do not index arbitrary JSON keys before query/policy needs are known.

## 3. `organization_memberships` — include

Required by the approved many-to-many membership decision.

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `user_id` | `uuid` | NOT NULL / none | FK `users(id)`, `ON DELETE RESTRICT`. |
| `organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`. |
| `membership_role` | `text` | NOT NULL / none | Owner/admin/member vocabulary and powers unresolved. |
| `membership_status` | `text` | NOT NULL / none | Invitation/active/suspended/revoked lifecycle unresolved. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted update. |

**Checks/indexes:** proposed unique `(user_id, organization_id)` if a membership row is reactivated rather than recreated; this lifecycle needs approval. Index `(user_id, membership_status)` for actor scope and `(organization_id, membership_status)` for membership administration and RLS. Never allow a user to set their own role/status.

## 4. `organization_verifications` — include

Separate identity/business registration review from safety-incident review.

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`. |
| `verification_type` | `text` | NOT NULL / none | Registration/evidence class; exact requirements unresolved. |
| `status` | `text` | NOT NULL / none | Submitted/review state vocabulary unresolved. |
| `evidence_media_id` | `uuid` | NULL / none | FK `media(id)`, `ON DELETE RESTRICT`; private object metadata only. |
| `submitted_by_user_id` | `uuid` | NOT NULL / none | FK `users(id)`, `ON DELETE RESTRICT`. |
| `reviewer_user_id` | `uuid` | NULL / none | FK `users(id)`, `ON DELETE SET NULL` only if actor snapshot/retention is approved. |
| `reason` | `text` | NULL / none | Safe decision reason; no sensitive evidence in logs. |
| `rule_version` | `text` | NULL / none | Review criteria/version if policy is versioned. |
| `submitted_at` | `timestamptz` | NOT NULL / `now()` | Submission instant. |
| `decided_at` | `timestamptz` | NULL / none | Review decision instant. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Record creation. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted update. |

**Indexes:** `(organization_id, status, submitted_at DESC)` for current review work; `(reviewer_user_id, status)` for reviewer queue. Multiple attempts are allowed; the approved “current verification” selection rule is still needed.

## 5. `donations` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `donor_organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`; owner must be donor-capable and actor membership active. |
| `donation_code` | `text` | NOT NULL / none | Unique generated code; generation/format unresolved. |
| `food_name` | `text` | NOT NULL / none | Frontend/API contract. |
| `food_category` | `text` | NOT NULL / none | CHECK against the ten current frontend categories; expansion policy unresolved. |
| `food_description` | `text` | NOT NULL / none | Ingredient/allergen details are not currently structured. |
| `available_quantity` | `numeric` | NOT NULL / none | Positive check; scale/unit precision unresolved. |
| `remaining_quantity` | `numeric` | NOT NULL / none | `0 <= remaining_quantity <= available_quantity`; authoritative allocatable amount. |
| `quantity_unit` | `text` | NOT NULL / `'kg'` | Current UI is kilograms; multi-unit support unresolved. |
| `preparation_date` | `date` | NOT NULL / none | Frontend date. |
| `preparation_time` | `time without time zone` | NOT NULL / none | Frontend sends `HH:mm`; interpretation needs explicit `time_zone`. |
| `time_zone` | `text` | NOT NULL / none | IANA zone for preparation wall time; operating-country decision blocks API contract finalization. |
| `expiry_date` | `date` | NOT NULL / none | Frontend field; boundary semantics unresolved. |
| `safe_consumption_deadline_at` | `timestamptz` | NOT NULL / none | Frontend serializes deadline to UTC; rule semantics remain subject to safety policy. |
| `food_condition` | `text` | NOT NULL / none | CHECK against current food-condition enum; unsafe/spoiled must not pass assessment. |
| `storage_condition` | `text` | NOT NULL / none | CHECK against current storage-condition enum; exact evidence/temperature is missing. |
| `estimated_people_served` | `integer` | NOT NULL / none | `> 0`; estimation method unresolved. |
| `pickup_location` | `text` | NOT NULL / none | Display locality from frontend. |
| `complete_address` | `text` | NOT NULL / none | Sensitive exact pickup address. |
| `pickup_point` | `extensions.geography(Point,4326)` | NOT NULL / none | Frontend currently requires donation coordinates. |
| `contact_number` | `text` | NOT NULL / none | Sensitive contact field; exposure policy unresolved. |
| `additional_instructions` | `text` | NULL / none | Frontend optional field. |
| `allocation_mode` | `text` | NOT NULL / none | CHECK `exclusive` or `partial`; approved modes, but frontend/API needs to send or derive a chosen mode. No default is invented. |
| `status` | `text` | NOT NULL / none | Status vocabulary and transitions unresolved; do not finalize CHECK yet. |
| `version` | `bigint` | NOT NULL / `1` | Proposed optimistic-concurrency version. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted update. |
| `deleted_at` | `timestamptz` | NULL / none | Optional retention marker; deletion policy unresolved. |

Safety outcome is represented by `food_safety_assessments`, not a client-controlled `is_safe_for_donation` column. API serializers may derive `is_safe_for_donation` and `safety_notes` from the applicable assessment. `remaining_quantity` is decremented on allocation reservation and restored on release; completion leaves it consumed. A single-donation row lock serializes this accounting.

**Indexes/checks:** unique `donation_code`; `(status, safe_consumption_deadline_at)` and `(donor_organization_id, created_at DESC)` for list/owner queries; GiST `pickup_point`; positive quantities; remaining bounds; positive people count. Do not add a hard-coded safe-time rule.

## 6. `food_requirements` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `ngo_organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`; NGO-capable organization required. |
| `requirement_code` | `text` | NOT NULL / none | Unique generated code; format unresolved. |
| `required_food_name` | `text` | NOT NULL / none | Frontend/API. |
| `food_category` | `text` | NOT NULL / none | Current category CHECK. |
| `required_quantity` | `numeric` | NOT NULL / none | `> 0`; scale/unit unresolved. |
| `quantity_unit` | `text` | NOT NULL / `'kg'` | Current UI only supports kg. |
| `people_to_feed` | `integer` | NOT NULL / none | `> 0`. |
| `preferred_pickup_location` | `text` | NOT NULL / none | Frontend label. |
| `complete_address` | `text` | NOT NULL / none | Exact NGO address; sensitive. |
| `pickup_point` | `extensions.geography(Point,4326)` | NOT NULL / none | Frontend required coordinates. |
| `max_distance_km` | `numeric` | NOT NULL / none | Per-requirement preference, distinct from organization service radius and delivery suitability. Positive; current contract's 1–500 range needs product confirmation. |
| `required_delivery_at` | `timestamptz` | NOT NULL / none | Frontend sends ISO UTC; timezone/local display needs confirmation. |
| `additional_requirements` | `text` | NULL / none | Free text; must not be treated as validated transport evidence. |
| `status` | `text` | NOT NULL / none | Vocabulary/transitions unresolved. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted update. |

**Indexes/checks:** unique `requirement_code`; `(ngo_organization_id, status, created_at DESC)`; GiST `pickup_point`; positive quantity, people, and distance. Service-radius checks are on `organizations` separately.

## 7. `donation_requests` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `donation_id` | `uuid` | NOT NULL / none | FK `donations(id)`, `ON DELETE RESTRICT`. |
| `requirement_id` | `uuid` | NULL / none | FK `food_requirements(id)`, `ON DELETE RESTRICT`; optional per approved request behavior. |
| `requesting_organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`; required by approved decision. |
| `requesting_user_id` | `uuid` | NOT NULL / none | FK `users(id)`, `ON DELETE RESTRICT`; derived from verified Supabase identity and membership. |
| `requested_quantity` | `numeric` | NOT NULL / none | `> 0`; cannot exceed remaining eligible quantity at acceptance. |
| `quantity_unit` | `text` | NOT NULL / `'kg'` | Current UI unit. |
| `proposed_pickup_at` | `timestamptz` | NULL / none | Optional frontend field. |
| `message` | `text` | NULL / none | Optional frontend field. |
| `initiated_by` | `text` | NOT NULL / none | CHECK `ngo` or `donor`; donor-offer permissions unresolved. |
| `status` | `text` | NOT NULL / `'pending'` | CHECK pending/accepted/rejected/cancelled in current type; cancellation lifecycle unresolved. |
| `responding_user_id` | `uuid` | NULL / none | FK `users(id)`, `ON DELETE SET NULL` with actor snapshot/retention decision. |
| `responded_at` | `timestamptz` | NULL / none | Response instant. |
| `expires_at` | `timestamptz` | NULL / none | Request expiry/reservation policy unresolved. |
| `idempotency_key` | `text` | NULL / none | Proposed retry safety; scope/retention unresolved. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted update. |

**Indexes/checks:** `(requesting_organization_id, status, created_at DESC)`, `(donation_id, status)`, optional `(requirement_id)` and unique `(requesting_organization_id, idempotency_key)` where key is non-null. A uniqueness rule for duplicate active requests is not approved. Composite consistency of requirement and requester must be checked transactionally.

## 8. `donation_allocations` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `donation_id` | `uuid` | NOT NULL / none | FK `donations(id)`, `ON DELETE RESTRICT`. |
| `recipient_organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`; must be eligible NGO-capable organization. |
| `request_id` | `uuid` | NULL / none | FK `donation_requests(id)`, `ON DELETE RESTRICT`; nullable for automatic allocation absent a request. Whether every allocation must arise from a request is unresolved. |
| `eligibility_result_id` | `uuid` | NOT NULL / none | FK to matching result for the same donation and recipient; composite FK recommended. |
| `allocation_mode` | `text` | NOT NULL / none | Immutable snapshot; CHECK `exclusive`/`partial`. |
| `allocated_quantity` | `numeric` | NOT NULL / none | `> 0`; `quantity_unit` fixed by donation or repeated snapshot (decision needed). |
| `status` | `text` | NOT NULL / none | Reservation/active/released/completed vocabulary unresolved. |
| `reserved_at` | `timestamptz` | NOT NULL / `now()` | Reservation instant. |
| `expires_at` | `timestamptz` | NULL / none | Reservation expiry policy unresolved. |
| `accepted_at` | `timestamptz` | NULL / none | Acceptance instant if request lifecycle requires it. |
| `released_at` | `timestamptz` | NULL / none | Release instant. |
| `completed_at` | `timestamptz` | NULL / none | Fulfillment instant. |
| `version` | `bigint` | NOT NULL / `1` | Proposed optimistic concurrency. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted update. |

**Indexes/checks:** `(donation_id, status)`; `(recipient_organization_id, status, created_at DESC)`; unique `eligibility_result_id` if one result can create at most one allocation. A partial unique index on `donation_id` for active `exclusive` allocation snapshots enforces one active exclusive recipient; its predicate depends on unresolved status vocabulary. Partial allocation's aggregate quantity limit cannot be a row CHECK: the engine must lock the donation and atomically decrement `remaining_quantity` before insert. One active allocation per recipient is an optional recommendation, not an approved rule.

## 9. `tracking_records` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `allocation_id` | `uuid` | NOT NULL / none | Unique FK `donation_allocations(id)`, `ON DELETE RESTRICT`; approved one tracking lifecycle per allocation. |
| `current_status` | `text` | NOT NULL / none | Status vocabulary and first state unresolved. |
| `version` | `bigint` | NOT NULL / `1` | Optimistic transition control. |
| `pickup_scheduled_at` | `timestamptz` | NULL / none | Frontend response field; actor/scheduling rule unresolved. |
| `collected_at` | `timestamptz` | NULL / none | Milestone. |
| `delivered_at` | `timestamptz` | NULL / none | Milestone. |
| `completed_at` | `timestamptz` | NULL / none | Milestone. |
| `pickup_notes` | `text` | NULL / none | Frontend field; privacy and allowed content unresolved. |
| `delivery_notes` | `text` | NULL / none | Frontend field. |
| `volunteer_name` | `text` | NULL / none | Frontend field; personal data. |
| `volunteer_phone` | `text` | NULL / none | Frontend field; personal data. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted transition update. |

**Indexes/checks:** unique `allocation_id`; `(current_status, updated_at)` only if an operator queue needs it. No status CHECK until transition vocabulary is approved. Tracking responses join donation and organizations; snapshot-vs-current address/phone/coordinate behavior is unresolved.

## 10. `tracking_events` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `tracking_record_id` | `uuid` | NOT NULL / none | FK `tracking_records(id)`, `ON DELETE RESTRICT`. |
| `previous_status` | `text` | NULL / none | Null for initial event. |
| `status` | `text` | NOT NULL / none | Event status. |
| `actor_user_id` | `uuid` | NULL / none | FK `users(id)`; null for system action; actor retention policy required. |
| `actor_name_snapshot` | `text` | NULL / none | Proposed historical display snapshot; privacy/retention approval required. |
| `notes` | `text` | NULL / none | User-entered event notes. |
| `event_metadata` | `jsonb` | NOT NULL / `'{}'::jsonb` | Safe, versioned facts only; no secrets or raw private file contents. |
| `occurred_at` | `timestamptz` | NOT NULL / `now()` | Immutable event time. |
| `corrects_event_id` | `uuid` | NULL / none | Self-FK `tracking_events(id)`, `ON DELETE RESTRICT`; only if correction-by-new-event is approved. |

**Indexes/checks:** `(tracking_record_id, occurred_at, id)` for ordered history; `(actor_user_id, occurred_at DESC)` for authorized audit. RLS denies update/delete; inserts occur only through the authorized transition path.

## 11. `media` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `owner_organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`. |
| `uploaded_by_user_id` | `uuid` | NOT NULL / none | FK `users(id)`, `ON DELETE RESTRICT`. |
| `donation_id` | `uuid` | NULL / none | FK `donations(id)`, `ON DELETE RESTRICT`; null for non-donation organization evidence. |
| `purpose` | `text` | NOT NULL / none | Donation image or verification evidence; controlled values need approval. |
| `bucket_name` | `text` | NOT NULL / none | Private Supabase bucket identifier; actual name is deployment configuration, not a public URL. |
| `object_key` | `text` | NOT NULL / none | Random generated key; unique; never accepted from client. |
| `original_file_name` | `text` | NOT NULL / none | Sanitized display name. |
| `content_type` | `text` | NOT NULL / none | Server-detected type, not trusted request MIME. |
| `byte_length` | `bigint` | NOT NULL / none | `> 0`; actual max file size is unresolved. |
| `checksum_sha256` | `text` | NOT NULL / none | Digest of stored bytes for integrity/retry. |
| `width_px` | `integer` | NULL / none | If image dimensions are validated. |
| `height_px` | `integer` | NULL / none | If image dimensions are validated. |
| `is_primary` | `boolean` | NOT NULL / `false` | Frontend response field; one-primary-per-donation partial unique index only after behavior is confirmed. |
| `visibility` | `text` | NOT NULL / `'private'` | CHECK only private initially; public image policy is not approved. |
| `storage_status` | `text` | NOT NULL / none | Upload/verification/deletion states unresolved. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |
| `deleted_at` | `timestamptz` | NULL / none | Retention/lifecycle marker. |

**Indexes:** unique `object_key`; `(owner_organization_id, created_at DESC)`; `(donation_id, created_at)`; FK to verification evidence from `organization_verifications.evidence_media_id`. Media access is participant/owner and lifecycle-scoped. Keep bucket private; URLs are short-lived outputs, not stable DB values.

## 12. `food_safety_rules` — include, with activation blocked

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `rule_code` | `text` | NOT NULL / none | Stable identifier for a rule family. |
| `version` | `integer` | NOT NULL / none | `> 0`; immutable rule version. |
| `jurisdiction` | `text` | NOT NULL / none | Legal/operational scope; must be approved. |
| `source_title` | `text` | NOT NULL / none | Authoritative source title. |
| `source_url` | `text` | NOT NULL / none | Source URL/revision reference. |
| `source_revision` | `text` | NOT NULL / none | Regulation/guidance revision date or identifier. |
| `rule_definition` | `jsonb` | NOT NULL / none | Machine-readable approved conditions; **no unapproved thresholds**. Exact schema is blocked. |
| `status` | `text` | NOT NULL / none | Proposed draft/active/retired; activation governance unresolved. |
| `effective_at` | `timestamptz` | NULL / none | Effective instant if legally/operationally defined. |
| `retired_at` | `timestamptz` | NULL / none | Retirement instant. |
| `created_by_user_id` | `uuid` | NULL / none | FK `users(id)`; rule-author role unresolved. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation instant. |

**Checks/indexes:** unique `(rule_code, version)`; index `(status, jurisdiction, effective_at)`. Active rule definitions must be immutable; corrections create a new version. Do not seed a rule set from UI condition values alone.

## 13. `food_safety_assessments` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `donation_id` | `uuid` | NOT NULL / none | FK `donations(id)`, `ON DELETE RESTRICT`. |
| `food_safety_rule_id` | `uuid` | NOT NULL / none | FK `food_safety_rules(id)`, `ON DELETE RESTRICT`. |
| `outcome` | `text` | NOT NULL / none | CHECK `passed`, `rejected`, `human_review`; these outcomes are approved. |
| `assessment_method` | `text` | NOT NULL / none | CHECK `automated` or `human`; assessor assignment rules unresolved. |
| `evidence` | `jsonb` | NOT NULL / none | Versioned references/facts; actual files remain private media. Evidence schema unresolved. |
| `reason_codes` | `text[]` | NOT NULL / `'{}'::text[]` | Controlled vocabulary must be approved; human-readable reason may also be stored. |
| `reason_text` | `text` | NULL / none | Safe explanation; do not store secrets or unnecessary PII. |
| `assessor_user_id` | `uuid` | NULL / none | FK `users(id)`, `ON DELETE SET NULL` only with audit snapshot/retention approval; null for automated assessment. |
| `supersedes_assessment_id` | `uuid` | NULL / none | Self-FK to prior assessment; append-only reassessment lineage. |
| `assessed_at` | `timestamptz` | NOT NULL / `now()` | Assessment instant. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Record creation. |

**Indexes/checks:** `(donation_id, assessed_at DESC, id)` for latest assessment; `(outcome, assessed_at DESC)` for human-review queue. Rows are immutable; later review creates a new row. Automatic allocation reads the latest applicable assessment under the donation lock and proceeds only for `passed`.

## 14. `organization_safety_reviews` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`. |
| `donation_id` | `uuid` | NULL / none | FK `donations(id)`, `ON DELETE RESTRICT`; incident may not be donation-linked. |
| `allocation_id` | `uuid` | NULL / none | FK `donation_allocations(id)`, `ON DELETE RESTRICT`; optional incident context. |
| `reported_by_user_id` | `uuid` | NULL / none | FK `users(id)`; reporter identity access restricted. |
| `reviewer_user_id` | `uuid` | NULL / none | FK `users(id)`; reviewer authority unresolved. |
| `review_status` | `text` | NOT NULL / none | Lifecycle values unresolved. |
| `restriction_decision` | `text` | NOT NULL / none | Proposed clear/restrict/suspend; exact authority and duration unresolved. |
| `incident_reference` | `text` | NULL / none | External/reference ID, not a public detail. |
| `evidence` | `jsonb` | NOT NULL / none | Evidence references/minimal facts; access restricted. |
| `reason` | `text` | NOT NULL / none | Reviewer rationale. |
| `opened_at` | `timestamptz` | NOT NULL / `now()` | Review opening. |
| `decided_at` | `timestamptz` | NULL / none | Review decision. |
| `restriction_until` | `timestamptz` | NULL / none | Only if time-limited restrictions are approved. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Creation. |
| `updated_at` | `timestamptz` | NOT NULL / `now()` | Trusted review update. |

**Indexes:** `(organization_id, review_status, opened_at DESC)` and `(review_status, opened_at)` for review queues. Verified serious incidents may block or suspend allocation. Rating never overrides this gate. Policy for multiple concurrent incidents/current restriction projection needs approval.

## 15. `allocation_eligibility_results` — include

| Column | PostgreSQL type | Null/default | Key / check / source |
|---|---|---|---|
| `id` | `uuid` | NOT NULL / UUID generator | PK. |
| `evaluation_run_id` | `uuid` | NOT NULL / UUID generator | Groups one deterministic candidate evaluation; generated by trusted engine. |
| `donation_id` | `uuid` | NOT NULL / none | FK `donations(id)`, `ON DELETE RESTRICT`. |
| `candidate_organization_id` | `uuid` | NOT NULL / none | FK `organizations(id)`, `ON DELETE RESTRICT`. |
| `request_id` | `uuid` | NULL / none | FK `donation_requests(id)`, `ON DELETE RESTRICT` if evaluation is request-specific. |
| `food_safety_assessment_id` | `uuid` | NOT NULL / none | FK to exact assessment used. |
| `eligibility_policy_version` | `text` | NOT NULL / none | Version of deterministic eligibility rules. |
| `eligible` | `boolean` | NOT NULL / none | False for any failed/unknown mandatory gate. |
| `reason_codes` | `text[]` | NOT NULL / none | Explicit, controlled exclusion reasons; code list unresolved. |
| `distance_meters` | `numeric` | NULL / none | PostGIS computed distance snapshot; straight-line distance alone is not proof of safe delivery. |
| `estimated_travel_seconds` | `integer` | NULL / none | Route estimate; unavailable/invalid ETA stays null and cannot pass a mandatory safe-window check. |
| `estimated_delivery_at` | `timestamptz` | NULL / none | Derived snapshot when routing is available. |
| `transport_evidence` | `jsonb` | NOT NULL / none | Candidate transport capability/evidence snapshot; required evidence types unresolved. |
| `storage_evidence` | `jsonb` | NOT NULL / none | Food-to-storage suitability snapshot; criteria unresolved. |
| `ranking_policy_version` | `text` | NULL / none | Null until a ranking policy is approved. |
| `ranking_score` | `numeric` | NULL / none | Null until policy and weights are approved; ranking only. |
| `rank_position` | `integer` | NULL / none | Null until an eligible set can be ranked under approved deterministic policy. |
| `created_at` | `timestamptz` | NOT NULL / `now()` | Snapshot time. |

**Checks/indexes:** unique `(evaluation_run_id, candidate_organization_id)`; `(donation_id, evaluation_run_id)`; `(candidate_organization_id, created_at DESC)`; optional `(donation_id, eligible, rank_position)` for selected run. Add a composite unique key `(id, donation_id, candidate_organization_id)` so allocation FKs can enforce result consistency. Snapshots are immutable.

## Cross-table constraints and operational ownership

- All FKs are UUID-to-UUID. FK delete behavior is restrictive unless an explicit retained audit snapshot justifies `SET NULL`; no domain/audit cascade is proposed.
- All table writes use transactions. `donation_allocations` aggregate quantity and exclusive-mode uniqueness are enforced in the serialized allocation transaction; an ordinary `CHECK` cannot safely aggregate sibling rows.
- FastAPI validates DTOs and business rules. PostgreSQL enforces not-null, unique, FK, local checks and RLS. Database checks must not encode unapproved food-safety thresholds, rating weights, or transition policy.
- RLS tables and the proposed grant/policy matrix are in [RLS_SECURITY_POLICY_MATRIX.md](RLS_SECURITY_POLICY_MATRIX.md). Indexes needed by policy predicates are part of schema review.
- `organization_rating_summaries` is deliberately not specified as an initial table. Its lack of a source-of-truth rating entity is a blocker to a trustworthy summary.
