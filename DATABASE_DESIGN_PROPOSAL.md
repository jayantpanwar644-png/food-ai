# DATABASE DESIGN PROPOSAL

**State:** Logical proposal only. No schema or migration has been created. Product-dependent entities and cardinalities are explicitly conditional. PostgreSQL/PostGIS is the recommended database in `FINAL_INFRASTRUCTURE_DECISION.md`.

## Design principles

- PostgreSQL is authoritative for application/domain data; Cognito is authoritative for credentials and external identity. `User.identity_subject` uniquely maps provider `sub`; never store Cognito passwords or reset secrets.
- Use generated UUID primary keys for externally addressable entities (or consistently use UUID across tables); expose opaque IDs rather than sequential IDs. Use `timestamptz` for instants and explicit date/time/timezone fields for wall-clock food dates where required.
- Store quantities in a consistent base unit (`numeric`, not float); preserve unit and conversion rules if units beyond kg are approved.
- Enforce referential integrity, check constraints, uniqueness, transaction boundaries and scoped ownership in DB plus service. Do not encode unapproved safety/lifecycle business rules as constraints.
- Use PostGIS `geography(Point,4326)` for radius/distance queries if coordinates are needed. Store address and coordinates under privacy controls; coordinate precision and public disclosure remain product decisions.
- Separate current state from append-only lifecycle/audit events. Protect audit access and define retention.

## Core entities and relationships

### Identity and organization

**User** (`users`): `id`, unique `identity_subject`, normalized unique `email` (if app needs it), `full_name`, `phone`, `role` (donor/ngo/admin/reviewer only if approved), `account_status`, `email_verified_at` or provider claim reference, timestamps, soft-delete/anonymization fields as approved. Do not accept role escalation through profile update.

**Organization** (`organizations`): `id`, `name`, `organization_type`, contact/address fields, PostGIS point, service radius, time zone, public-profile fields, `status`, timestamps. A user-to-organization relationship should be explicit if multiple users per organization may exist. If exactly one user per organization is approved, a unique `owner_user_id` can be a simpler first release. Avoid duplicated donor/NGO profile tables unless role-specific fields need separate validation.

**OrganizationMembership** (`organization_memberships`, conditional): `user_id`, `organization_id`, membership role, status, timestamps. Recommended if staff accounts/multiple users are planned; otherwise defer to avoid needless many-to-many complexity.

**OrganizationVerification** (`organization_verifications`): organization, submitted/reviewed status, evidence type/reference, reviewer user, reason, timestamps, rule/version. Actual document blobs should be private S3 media only after evidence needs and retention are approved. **Conditional:** if email-only verification is chosen, organization verification review may be omitted; email verification remains a provider/account concern.

**Donor / NGO subtype**: Prefer a single `Organization` with `kind` and nullable role-specific attributes for first release if each account has one organization. Separate `DonorProfile` / `NGOProfile` tables only if role-specific relations/lifecycle materially differ. Names are frontend/domain concepts, not justification for redundant tables.

### Food supply, demand and allocation

**Donation** (`donations`): donor organization/user, code, food name/category/description, quantity and remaining quantity, preparation date/time/zone, expiry and safe deadline semantics, condition/storage inputs, safety decision/status and rule version, pickup location/address/point, contact policy fields, listing status, timestamps. Server owns derived eligibility and remaining quantity. Never trust client `is_safe_for_donation`.

**FoodRequirement** (`food_requirements`): NGO organization/user, food/category needs, quantity, people count, preferred address/point, max distance, required delivery instant/local zone, status, timestamps.

**DonationRequest** (`donation_requests`): donation, optional requirement, initiator user/organization, recipient organization, requested quantity, proposal/notes, status, expiry/response timestamps. Directional donor-offer/NGO-response behavior is **conditional** on product approval. If approved, preserve initiator and responder explicitly; do not infer response actor from role alone.

**DonationAllocation** (`donation_allocations`, conditional): donation, request, recipient organization, allocated quantity, status, reserved/accepted/released/completed timestamps, version. Required if partial allocation is approved. Enforce aggregate active allocations ≤ donation quantity within a serialized transaction/locking strategy. For exclusive full claim, an allocation row can still provide clean audit semantics, but the owner must choose whether a unique active allocation invariant applies. No database design can decide this product rule.

**MatchingResult** (`matching_results`, optional/rebuildable): donation, requirement, score, score factors/reasons, eligibility, rule version, generated/expiry timestamps, unique pair+version as appropriate. Match results are derived and can be recomputed; store snapshots only if explainability/history or workload requires it. Do not use “AI” as a model claim absent approved model.

### Lifecycle, notifications and support records

**TrackingRecord** (`tracking_records`): either donation FK or allocation FK depending on exclusive/partial policy, current stage and version. Keep one active record per lifecycle unit. Lifecycle unit cannot be frozen before allocation policy.

**TrackingEvent** (`tracking_events`): tracking record, prior/new stage, actor user, notes, occurred_at, safe metadata. Append-only for accountability; edits/corrections should add a correcting event rather than overwrite historical event. Actor-per-stage policy remains open.

**Notification** (`notifications`): recipient user, event type, title/body, related entity discriminator and ID or normalized optional FKs, read state/timestamps, created/expiry. Persist in-app items; never make email delivery the only record. Define retention and whether notification text may include personal data.

**OutboxEvent** (`outbox_events`): unique event/idempotency key, event type/version, payload with minimum PII, status/attempts/next attempt, timestamps. Needed for reliable async notifications. Worker delivery status should be operational state, not user-facing source of truth.

**Media** (`media`): owner user/organization, optional donation FK, private S3 object key, checksum, byte length, detected content type, dimensions, scan/processing status, visibility, created/deleted timestamps. Keep bucket private; never accept arbitrary object key/URL from client. Cleanup lifecycle is product/security-approved.

**ContactInquiry** (`contact_inquiries`, conditional): submitted name/email/message, status, created_at, retention/deletion fields and spam metadata minimized. Required only if owner chooses persistence; frontend currently does not call API.

**AuditRecord** (`audit_records`): actor, action, entity type/id, timestamp, request/correlation ID, safe before/after field summary, outcome. Avoid password/token/file content and minimize personal fields. Audit retention and access controls require approval.

## Relationship sketch

```text
Cognito subject 1---1 User (provider identity mapping)
User N---1 Organization (simple ownership) OR User N---M Organization via Membership (conditional)
Organization 1---N OrganizationVerification
Donor Organization 1---N Donation
NGO Organization 1---N FoodRequirement
Donation 1---N DonationRequest N---0/1 FoodRequirement
DonationRequest 1---0..N DonationAllocation (partial allocation; conditional)
Donation 1---N MatchingResult N---1 FoodRequirement (derived/optional)
Donation OR Allocation 1---1 TrackingRecord 1---N TrackingEvent (lifecycle choice conditional)
User 1---N Notification; business transaction 1---N OutboxEvent
Donation 1---N Media; User/Organization 1---N Media ownership metadata
ContactInquiry independent; AuditRecord references actor/entity by safe polymorphic key
```

## Constraints and indexes to plan

- Unique normalized email (if email is app-owned profile data), unique Cognito subject, foreign keys with explicit deletion behavior.
- Index `(status, expiry/deadline)` for available donation filtering; GiST for PostGIS points; indexes on donor/NGO ownership, request status, notification recipient+read+created, tracking actor/lifecycle, outbox pending state.
- Positive quantity/capacity/radius and coordinate/type checks. No hard-coded safety threshold, match score cutoff or state-transition constraint until product signs off.
- Donation acceptance/partial allocation transaction must lock or use conditional atomic update; unique/quantity constraints prevent double claims/over-allocation. Add idempotency keys for mutation endpoints where retries can duplicate requests.
- DB roles: migration role separate from runtime; runtime cannot create schema or alter roles; private network and TLS. Encrypt backups and restrict snapshot access.

## Conditional decisions that block final schema

1. Exclusive vs partial allocation determines `DonationAllocation` cardinality and tracking key.
2. Organization account/membership model determines whether multi-user membership is needed.
3. Verification method determines evidence metadata/document records and status states.
4. Food safety policy determines fields, rule versioning, and eligibility state semantics.
5. Cancellation and tracking matrix determine transitions, event columns and allocation release rules.
6. Exact location visibility determines redaction/access metadata and whether public/coarse point is stored separately.
7. Contact persistence and retention determine `ContactInquiry` lifecycle.
8. Deletion/audit retention determines soft-delete, anonymization and FK/cascade policy.
9. Dashboard metric definitions determine immutable source events/aggregates and time bucket semantics.
10. Matching history requirements determine if `MatchingResult` is persisted or computed on demand.

Proceed with logical service boundaries and a draft ERD only after the product owner marks each conditional choice. Do not create migrations from this proposal.
