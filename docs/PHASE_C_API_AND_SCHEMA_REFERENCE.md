# Phase C API and schema reference

The full route list and current request rules are maintained in [`backend/API.md`](../backend/API.md). This document summarizes the database lifecycle and state boundaries. It describes prepared code, not a migration applied to a live database.

## Migration order

1. `0001_organization_memberships.up.sql`
2. `0002_platform_verification_reviewers.up.sql`
3. `0003_core_food_platform.up.sql`

Each has a corresponding `.down.sql`; Phase C rollback has a data/configuration guard. Startup never runs migrations. Migrations 0001–0003 have not been remotely or locally executed here.

## Entity map

| Table | Purpose / principal invariant |
|---|---|
| `food_safety_rules` | Immutable-by-app rule versions and source provenance; no rule is seeded or active. |
| `donations` | Donor organization, food facts, `numeric(14,3)` available/remaining kg, version, allocation mode and explicit state. |
| `donation_private_details` | Address, contact and PostGIS pickup geography, separately RLS protected. |
| `donation_private_events` | Append-only field-name audit for private pickup-detail updates; does not copy prior private values. |
| `donation_events` | Append-only create/update/state history. |
| `food_requirements` | Recipient-specific requirements, optional matching input only; no allocation is implied. |
| `food_safety_assessments` | Append-only decisions with evidence, rule version, reviewer/actor, reasons and superseding link. |
| `donation_requests` | Requests with nullable `requirement_id`; creation does not reserve stock. |
| `donation_request_events` | Append-only request state history. |
| `allocation_eligibility_results` | Versioned result and location snapshots; status only `review_required` or `ineligible`, never auto-eligible. |
| `allocation_eligibility_reviews` | Independent platform reviewer evidence and append-only decision. |
| `donation_allocations` | Request-linked or direct allocation, mode, quantity and lifecycle; row-lock functions keep active sums within remaining quantity. |
| `donation_allocation_events` | Append-only reserve/confirm/release/complete history. |
| `tracking_records` | One state record per allocation. |
| `tracking_events` | Append-only actor, status, timestamp, notes and optional proof reference. |
| `media` | Private object key, owner, relation, sanitized type, size/checksum/dimensions and validation lifecycle. |
| `media_events` | Append-only media verification/withdrawal history. |
| `organization_safety_reviews` | Separate platform review history for organization restrictions; no API is enabled yet. |
| `foodbridge_storage_config` | Singleton exact bucket ID configured by a trusted operator. |

UUID identifiers and `ON DELETE RESTRICT` preserve linked audit history. Location columns use `extensions.geography(Point,4326)` with GiST indexes. Expiry and business timestamps use `timestamptz`; preparation's wall-clock `time` remains separate because no timezone interpretation is approved.

## State summaries

### Donations

`draft -> pending_review -> available -> partially_allocated -> allocated`; cancellation is explicit and blocked while active allocations exist. Safety-relevant edits move an active/pending donation to `pending_review` and append a new assessment. No API update accepts status or remaining amount. Quantity edits are only allowed before any allocation history exists.

### Safety

`human_review`, `passed`, `rejected` assessments are append-only. `passed` requires an active applicable rule, non-expired facts and no prior confirmed hazard. Intake-reported unsafe/spoiled/expired food is rejected. Without approved rules, ordinary intake remains held and publishing fails.

### Requests and allocations

Request: `pending -> accepted | rejected | cancelled`. Request acceptance atomically reserves its requested amount and creates allocation/tracking history. Allocation: `reserved -> confirmed -> completed`, or `reserved|confirmed -> released` before handoff progression. Completed/released quantities remain represented in event/history records. No timer changes a state.

### Tracking

`Donation Accepted -> Pickup Scheduled -> Food Collected -> Food Delivered -> Donation Completed`, per allocation. The current transition policy permits any participant organization's owner/admin/operator and has optional proof. These actor/proof choices require product confirmation.

## RLS and grants

Every Phase C application table has RLS. Selectors use active organization membership, capability verification, party relationship or separate platform reviewer registry. Client grants exclude derived status/quantity writes and append-only event inserts; narrow security-definer functions repeat authorization and use row locks for state/quantity transitions. Supabase Storage insert/select policies bind the exact configured bucket and key to media metadata.

The database code uses `auth.uid()` from transaction-local verified claims. Runtime `SET ROLE authenticated`, schema/table grants, helper behavior, Storage grants and pool reuse have not been validated against a real Supabase project. Do not infer security correctness from migration presence alone.

## Frontend references

UUIDs, Decimal quantities, Supabase Auth JWTs, request-vs-allocation lifecycle, per-allocation tracking and short-lived media URLs differ from the current frontend contract. The frontend remains untouched. See [`backend/FRONTEND_COMPATIBILITY.md`](../backend/FRONTEND_COMPATIBILITY.md).
