# Entity relationship design

This design follows the approved shared-organization, membership, Supabase Auth, UUID, multi-allocation, and per-allocation-tracking decisions. Column details are in [DATABASE_SCHEMA_SPECIFICATION.md](DATABASE_SCHEMA_SPECIFICATION.md). Items marked conditional still need a business decision.

## Proposed relationship diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| USERS : identity
    USERS ||--o{ ORGANIZATION_MEMBERSHIPS : joins
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERSHIPS : has
    ORGANIZATIONS ||--o{ ORGANIZATION_VERIFICATIONS : reviewed
    ORGANIZATIONS ||--o{ DONATIONS : donor
    ORGANIZATIONS ||--o{ FOOD_REQUIREMENTS : requests
    DONATIONS ||--o{ DONATION_REQUESTS : receives
    FOOD_REQUIREMENTS o|--o{ DONATION_REQUESTS : optional_context
    ORGANIZATIONS ||--o{ DONATION_REQUESTS : requester
    DONATIONS ||--o{ DONATION_ALLOCATIONS : allocated
    ORGANIZATIONS ||--o{ DONATION_ALLOCATIONS : recipient
    DONATION_REQUESTS o|--o{ DONATION_ALLOCATIONS : may_result_in
    DONATION_ALLOCATIONS ||--|| TRACKING_RECORDS : tracked_by
    TRACKING_RECORDS ||--o{ TRACKING_EVENTS : history
    ORGANIZATIONS ||--o{ MEDIA : owns
    DONATIONS o|--o{ MEDIA : images
    FOOD_SAFETY_RULES ||--o{ FOOD_SAFETY_ASSESSMENTS : governs
    DONATIONS ||--o{ FOOD_SAFETY_ASSESSMENTS : assessed
    ORGANIZATIONS ||--o{ ORGANIZATION_SAFETY_REVIEWS : reviewed_for
    DONATIONS ||--o{ ALLOCATION_ELIGIBILITY_RESULTS : evaluated
    ORGANIZATIONS ||--o{ ALLOCATION_ELIGIBILITY_RESULTS : candidate
    FOOD_SAFETY_ASSESSMENTS ||--o{ ALLOCATION_ELIGIBILITY_RESULTS : safety_input
    ALLOCATION_ELIGIBILITY_RESULTS ||--o| DONATION_ALLOCATIONS : selected_result
    USERS ||--o{ TRACKING_EVENTS : actor
    USERS ||--o{ FOOD_SAFETY_ASSESSMENTS : human_assessor
```

`AUTH_USERS` is Supabase-managed `auth.users`, not an application-created table. `organization_rating_summaries` is deferred and intentionally absent.

## Cardinality and integrity notes

- **Identity:** `users.id` is a UUID primary key and FK to `auth.users.id`. Deletion behavior must be chosen with the account-retention policy; the safe schema proposal uses `RESTRICT` and an explicit anonymization workflow rather than cascading through domain history.
- **Membership:** one user may join many organizations and one organization may have many users. `organization_memberships` is the association entity. A `(user_id, organization_id)` unique constraint is proposed; membership role/status vocabulary remains unresolved.
- **Verification:** an organization may have multiple submitted/reviewed verification attempts. Each can refer to evidence metadata in `media`. Verification status is distinct from food-safety incident restriction.
- **Donation ownership:** every donation belongs to one donor organization. Service code and RLS must verify the actor has an active permitted membership in that organization.
- **Requirements:** every requirement belongs to one NGO organization. `organizations.kind` validation must ensure the owner is an NGO-capable organization.
- **Requests:** every request references a donation and a requesting organization; a food requirement is optional. The requester must be authorized for that organization. A request may result in zero or more allocations; the automatic-allocation path may create an allocation without a request, so `donation_allocations.request_id` is nullable pending trigger/flow approval.
- **Allocation eligibility:** one evaluation run produces one result per candidate organization. An allocation must reference an eligible result for the same donation and recipient organization. Use a composite FK or equivalent transaction validation to prevent mismatched result/donation/recipient references.
- **Allocation and quantity:** each allocation references one donation and one recipient organization. Its allocation mode is snapshotted. The donation row is the serialization point for quantity accounting; aggregate checks cannot be implemented as ordinary row `CHECK` constraints.
- **Tracking:** `tracking_records.allocation_id` is non-null and unique. Events belong to one tracking record and preserve actor/time/status history.
- **Media:** organization is the access owner; donation is optional so the metadata table can also support organization-verification evidence. Storage object keys are generated server-side and unique. Actual bytes remain in private Supabase Storage.
- **Safety:** each assessment references a donation and an immutable rule version. Reassessments append records; they do not overwrite earlier evidence/outcomes. Eligibility results capture which safety assessment was used.
- **Organization safety reviews:** records are distinct from organization verification and from NGO ratings. A verified serious incident can create a restriction/suspension review; candidate evaluation must check active restriction state.
- **No dashboard tables:** API metrics are computed from donations, allocations, tracking events, and safety/eligibility state. Materialized summaries are deferred until formulas and workload justify them.

## Foreign-key deletion policy

Recommended default is `ON DELETE RESTRICT` for users, organizations, donations, rules, assessments, eligibility results, allocations, and tracking records while retention decisions are open. Append-only event actor references may use `ON DELETE SET NULL` only if an immutable actor snapshot is retained and approved. Hard cascades are not appropriate for allocation, safety, verification, or tracking history. Media object deletion must be coordinated with its metadata and retention process; object deletion is not implied by deleting a database row.

These are safe design recommendations, not approved legal retention decisions. The final policy must be recorded before the first destructive delete behavior is migrated.
