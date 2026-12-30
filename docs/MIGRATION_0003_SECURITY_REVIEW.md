# Migration 0003 security review

**Review date:** 2026-12-27  
**Scope:** static review only of `0003_core_food_platform.up.sql` and `.down.sql`, compatibility with migrations 0001/0002, and the FastAPI transaction helper.  
**Execution status:** no migration was applied; no PostgreSQL/Supabase connection was available; no real RLS, grant, syntax or concurrency result is claimed.

## Executive assessment

Migration 0003 has a clear deny-by-default intent: Phase C tables enable RLS, ordinary authenticated table grants exclude derived state and event writes, platform reviewers remain in a separate registry, and state changes are routed through narrow security-definer functions. The FastAPI transaction helper uses transaction-local role and JWT claim settings, which is compatible with pooled connections in principle.

The migration is not safe to deploy without corrections and a disposable Supabase validation. Two HIGH findings block meaningful Phase C operation:

1. `has_verified_organization_capability` from 0003 is explicitly scoped to `auth.uid()`'s membership. Several donor/reviewer functions use it to check a different recipient organization, so legitimate request acceptance, direct allocation and approved logistics review will fail unless the acting user also belongs to the target organization. A replacement organization-scoped, non-user-membership helper is needed after the caller's own authorization is checked.
2. The media insert RLS policy requires `scan_status = 'pending'`, but `media.scan_status` defaults to `not_configured`, the API insert does not set it, and the INSERT column grant excludes `scan_status`. The implemented upload path therefore cannot pass the stated policy as written.

There are additional HIGH/MEDIUM concerns: the upload verification function sets `scan_status='clean'` without a malware scanner; allocation confirmation does not compare the eligibility snapshot's donation version; restricted organizations can create requests because the request policy omits the restriction gate; and security-definer ownership/role assumptions have not been verified. These are static findings, not observed live exploits.

## Dependency map

Migration 0003 must follow 0001 and 0002 in one database, in this order:

`auth.users` and Supabase `storage.objects`/Storage privileges (provided by Supabase) → migration 0001 `public.users`, `organizations`, `organization_memberships`, `organization_capabilities`, `organization_verifications`, PostGIS in `extensions`, and helper functions → migration 0002 `platform_safety_reviewers`, `is_platform_safety_reviewer()` and organization verification review function → migration 0003 Phase C tables, triggers, helper functions, RLS policies and grants.

0003 depends on:

- `gen_random_uuid()` being available in the target Supabase project.
- `extensions.geography`, `extensions.geometry`, `extensions.ST_SetSRID`, `extensions.ST_MakePoint`, `extensions.ST_Distance`, `extensions.ST_X` and `extensions.ST_Y` from PostGIS.
- `auth.uid()` and the `authenticated` database role.
- 0001 helpers `has_active_organization_membership(uuid)` and `has_organization_role(uuid,text[])`.
- 0002 helper `is_platform_safety_reviewer()`.
- Existing Supabase Storage `storage.objects` table and compatible role privileges. 0003 creates policies but does not grant or revoke `storage.objects` table privileges.

The migration defines many functions before its 0003 helper functions. PL/pgSQL bodies are normally resolved when called, but only a real PostgreSQL parse/apply can confirm this complete dependency order. The migration is wrapped in `BEGIN`/`COMMIT`; application startup does not run it.

## 0001/0002 compatibility

Migration 0001 enables RLS on the Phase B tables, revokes authenticated table access, and grants only selected columns/functions. Its helpers are both `SECURITY DEFINER`, use `SET search_path = pg_catalog, public`, and identify the user through `auth.uid()` (`0001_organization_memberships.up.sql:135-174`). The helpers are user-scoped: they return true only when `m.user_id = auth.uid()` and membership is active.

0002 revokes all access to the reviewer registry, grants only `is_platform_safety_reviewer()` and the review function to authenticated, and prevents a reviewer from deciding their own organization verification (`0002_platform_verification_reviewers.up.sql:6-90`). 0003 preserves that separation by using `is_platform_safety_reviewer()` for food-safety and logistics review; it does not add any path to provision a reviewer.

The key compatibility error is that 0003's new `has_verified_organization_capability(organization_id, capability)` keeps the same `auth.uid()` membership assumption. That is correct for a user submitting a donation/request for their own organization, but incorrect when a donor or platform reviewer needs to validate a candidate/recipient organization. The calls are at 0003 lines 808, 884, 930, 1018 and 1176. See Finding H-001.

## Table-by-table RLS and grants review

All listed Phase C application tables have `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` at 0003 lines 1376-1394. The broad revoke at lines 1755-1763 removes table privileges from `PUBLIC`, `anon` and `authenticated`, then narrow authenticated grants are added at lines 1765-1805. Event/history tables receive SELECT only. Derived status, allocation quantity, tracking and review writes are intended to be function-only.

| Table | RLS policy scope | Authenticated grant | Static assessment |
|---|---|---|---|
| `food_safety_rules` | Active rules SELECT only | SELECT | Appropriate fail-closed shape; rule administration is absent and must remain trusted operator work. |
| `donations` | Donor members read; globally visible available safe donations to any user with a verified recipient capability; verified donor INSERT; donor role UPDATE | SELECT; limited INSERT/UPDATE columns | Broad marketplace read is intentional but exposes all selected donation columns granted to authenticated. Confirm the privacy policy for `pickup_location` and food details. |
| `donation_private_details` | Donor active members and recipients with active/confirmed/completed allocation | SELECT/INSERT/UPDATE | Row scope is reasonable; update grant is broad enough to permit all columns for an authorized row. Validate that reassignment of `donation_id` cannot create an unintended transfer. |
| `donation_private_events` | Same private-detail party check | SELECT | Append-only by grant design. |
| `donation_events` | Private-detail party check | SELECT | History is not client-writable. |
| `food_requirements` | Recipient organization members read; verified recipient INSERT; open requirement owner/admin/operator UPDATE | SELECT/INSERT/UPDATE | Close is function-only. Direct update cannot set status because status is not granted. |
| `food_safety_assessments` | Donor organization members and platform reviewers read; constrained donor intake/submission INSERT | SELECT/INSERT | Direct insert can create human-review/rejected records within policy. No client update/delete. Confirm whether donor-created rejected intake records need a separate audit/authority rule. |
| `donation_requests` | Requesting organization or donor organization reads; verified recipient INSERT | SELECT/INSERT | Restriction status is missing from INSERT policy; see M-003. State transitions are function-only. |
| `donation_request_events` | Request participants read | SELECT | Append-only by grant design. |
| `allocation_eligibility_results` | Candidate members, donation parties and reviewers read; coordinate columns excluded from authenticated grant | Restricted SELECT column list | Good privacy intent. Exact snapshot columns remain reachable by security-definer reviewer function only. Confirm column privileges on Supabase. |
| `allocation_eligibility_reviews` | Platform reviewers read | SELECT | Review decision INSERT is function-only. |
| `donation_allocations` | Donor/recipient participants read | SELECT | State changes function-only; function authorization needs live testing. |
| `donation_allocation_events` | Allocation participants read | SELECT | Append-only by grant design. |
| `tracking_records` / `tracking_events` | Allocation participants read | SELECT | Tracking writes are function-only. |
| `media` | Owner org, related donation/allocation parties and reviewers read; pending upload owner INSERT | SELECT/INSERT selected columns | Insert policy/default mismatch blocks uploads; see H-002. Reads also depend on unverified Storage/object policy. |
| `media_events` | Media parties/reviewers read | SELECT | Append-only by grant design. |
| `organization_safety_reviews` | Platform reviewers read | SELECT | No authenticated insert/update grant or public API; trusted operator only. |
| `foodbridge_storage_config` | Explicit client SELECT false | No authenticated grant | Correctly hides bucket configuration. A trusted operator must configure it outside the app role. |

Storage policies at 0003 lines 1745-1752 bind `storage.objects` bucket/name to `media`, but 0003 does not establish the underlying Storage table grants. Supabase defaults and the actual bucket must be checked in the disposable integration project.

## Runtime role and transaction-local identity

`backend/app/services/database.py:16-35` creates a one-connection SQLAlchemy pool with no overflow and a short timeout. `set_authenticated_identity` at lines 39-73 issues `SET LOCAL ROLE authenticated` and `set_config(..., true)` for `request.jwt.claims`, `request.jwt.claim.sub`, `request.jwt.claim.role`, and `foodbridge.api_context`. `transaction()` at lines 77-113 begins a transaction, binds those values before yielding the connection, and commits or rolls back before the connection returns to the pool.

Static conclusion:

- `SET LOCAL` and `set_config(..., true)` are transaction-local and should be cleared on both commit and rollback, so connection reuse should not retain the prior request identity if PostgreSQL behaves normally.
- The runtime login must have permission to `SET ROLE authenticated`. The code does not verify that membership, and the migration does not create it. Supabase pooler role behavior is deployment-specific and remains unverified.
- The runtime login must not own the tables or have `BYPASSRLS`; otherwise policies can be bypassed. No code or migration proves this.
- The helper sends only `sub`, `role` and `aud`, not the full Supabase JWT. This is sufficient for the current `auth.uid()`/role checks but should be confirmed against Supabase's `auth.uid()` implementation on the selected connection path.
- The API marker is a transaction-local convention, not an authentication secret. `verify_media_upload` trusts it; direct PostgREST/RPC behavior must be tested to ensure clients cannot set or route through it.
- The database helper catches SQLAlchemy errors and maps selected SQLSTATEs to safe HTTP statuses. That does not affect RLS, but it means live SQLSTATE behavior must still be tested.

## Reviewer privilege analysis

Reviewer authority is separate from organization membership. 0002 stores reviewers in `platform_safety_reviewers`, denies direct table access and uses `is_platform_safety_reviewer()` with `auth.uid()`. 0003 calls this function for safety and logistics decisions and grants authenticated EXECUTE only on narrow functions. No 0003 policy grants reviewer organization membership.

The separation is structurally sound, but two checks are incomplete:

- The 0003 logistics review function checks reviewer status but then calls the user-scoped recipient capability helper when approving (`0003:884-886`). A reviewer who is not a recipient member cannot approve a valid candidate; changing reviewer membership to make it work would violate the intended separation.
- `confirm_allocation` checks that the latest review is approved but does not reject the reviewer who authored that review from confirming the allocation (`0003:1155-1200`). If the product requires independent review and confirmation actors, add that explicit check.

## Findings

### HIGH

**H-001 — Capability helper is incorrectly user-scoped for cross-organization decisions.**  
Locations: `0003_core_food_platform.up.sql:1396-1418` (`has_verified_organization_capability` requires `m.user_id = auth.uid()`); calls at `0003:884-886`, `0003:930-933`, `0003:1018-1020`, and `0003:1172-1177`.  
Impact: platform reviewer logistics approval, donor direct allocation and donor request acceptance check the recipient organization's capability using the donor/reviewer identity. They will reject unless that user also belongs to the recipient organization. It also encourages unsafe workarounds such as granting unnecessary cross-organization membership.  
Recommendation: add a separate operator-owned helper that verifies the latest enabled capability and latest approved verification by organization ID without requiring the caller's membership. Keep caller authorization checks separate: donor must be authorized for the donation; reviewer must be in the reviewer registry; recipient organization must be active and separately verified.

**H-002 — Media insert policy is inconsistent with the schema and API.**  
Locations: `0003:352-355` defaults `scan_status` to `not_configured`; `0003:1725-1729` requires `scan_status='pending'`; `0003:1803-1805` does not grant INSERT on `scan_status`; `backend/app/api/routes/media.py` inserts metadata without setting it.  
Impact: the upload intent row cannot satisfy the RLS policy through the implemented API. If someone broadens the grant or changes the default without resolving scan semantics, the next function marks the object `clean` without a malware scanner.  
Recommendation: choose an approved state machine. Either make `pending` an explicit server-created upload-intent state and keep malware scan pending until a trusted scanner, or keep `not_configured` and make Storage reads fail closed until an actual scan. Do not set `clean` merely because Pillow decoded the image.

**H-003 — Security-definer ownership and RLS bypass assumptions are unverified.**  
Locations: all 0003 `SECURITY DEFINER` functions, especially transition functions at `0003:566-1354`; runtime role assumptions in `backend/app/services/database.py:28-67`.  
Impact: a function owner with table ownership, `BYPASSRLS`, excessive `PUBLIC` EXECUTE, or an unsafe Supabase role arrangement could bypass the intended RLS boundary. The migration revokes many function privileges but does not establish owner attributes or runtime role membership.  
Recommendation: in a disposable project, inspect `pg_proc.prosecdef`, function owners, `pg_roles.rolbypassrls`, role memberships, `has_function_privilege`, table privileges and `has_table_privilege`. Require least privilege, explicit `REVOKE PUBLIC`, and a runtime role that can assume `authenticated` but is not an owner/bypass role. Consider explicitly hardening function ownership as part of deployment, not in application startup.

### MEDIUM

**M-001 — Allocation confirmation does not reject a stale donation version.**  
Locations: eligibility stores `donation_version` at `0003:840-850`; allocation creation checks it at `0003:925-928`; `confirm_allocation` at `0003:1155-1200` loads the eligibility result but never compares `result_row.donation_version` with `d.version`.  
Impact: a non-safety donation edit can increment the donation version after reservation and before confirmation, while confirmation still proceeds if other checks pass. This violates the stated stale-eligibility revalidation boundary.  
Recommendation: compare the snapshot version with the locked donation version in `confirm_allocation`, and reject on mismatch. Recompute or require a fresh eligibility snapshot.

**M-002 — Request INSERT policy does not check organization restriction status.**  
Location: `0003:1678-1695`, especially `requests_verified_recipient_create`.  
Impact: an organization with a latest `restricted` safety review can still create pending requests if its recipient capability is approved. Allocation functions later reject the organization, so this is primarily an authorization/state inconsistency, but it can create misleading or abusive requests.  
Recommendation: add `NOT public.is_organization_restricted(requesting_organization_id)` to the INSERT policy and keep the function checks aligned.

**M-003 — Logistics reviewer self-confirmation is not explicitly prohibited.**  
Location: `confirm_allocation` at `0003:1179-1200`.  
Impact: the reviewer who authored the approved eligibility review may be able to confirm the resulting allocation if they otherwise satisfy participant checks.  
Recommendation: reject when `r.reviewer_user_id = auth.uid()` if independent review/confirmation is required; otherwise document the approved role separation explicitly.

**M-004 — `search_path` hardening relies on unverified `public` CREATE privileges.**  
Locations: all security-definer functions use `SET search_path = pg_catalog, public`; examples `0003:1397-1414`, `0001:135-174`, `0002:19-32`.  
Impact: if an untrusted role can create shadow objects in `public`, unqualified names in security-definer bodies could be hijacked. Most relations/functions are schema-qualified, reducing practical exposure, but the role/schema privilege assumption is not proven.  
Recommendation: verify `has_schema_privilege(...,'public','CREATE')` is false for runtime/authenticated roles. Prefer a locked helper schema or a search path containing only trusted schemas where compatible with Supabase.

**M-005 — Storage policy privileges are assumed rather than established.**  
Locations: `0003:1745-1752` and the table revoke/grant block at `0003:1755-1805`.  
Impact: policies on `storage.objects` do not prove authenticated can use the required Storage operations, and the migration does not check bucket privacy or object ownership outside the metadata join.  
Recommendation: verify Storage table grants, bucket privacy, object insert/select/delete behavior and object-key binding in the disposable project. Do not grant service-role access to the frontend.

### LOW

**L-001 — Private-detail UPDATE can modify all granted columns.**  
Location: `0003:1784-1785`.  
Impact: an authorized donor role has UPDATE privilege beyond the specific address/contact/location fields intended by the API. RLS still scopes the row, but direct SQL/PostgREST clients can attempt to alter key/timestamp columns.  
Recommendation: grant only `complete_address`, `contact_number`, `pickup_point` (and let the trigger set `updated_at`), or route updates through a narrow function.

**L-002 — Donation marketplace SELECT is intentionally broad but needs privacy confirmation.**  
Location: `0003:1571-1580`.  
Impact: any authenticated user who belongs to an organization with a verified recipient capability can read all available safe donation columns granted to authenticated, regardless of whether they are a candidate for that donation. This may expose operational details such as `pickup_location`.  
Recommendation: confirm this is an approved public-marketplace projection. If not, use a safe view/projection and keep private pickup details separate.

### INFORMATIONAL

**I-001 — No disposable PostgreSQL/Supabase validation was possible.**  
At review time `psql`, `pg_isready` and `docker` were absent; `SUPABASE_DB_URL`, test DB/JWT variables, `SUPABASE_URL`, publishable key and bucket variables were unset. No remote target was contacted.  
Recommendation: apply 0001–0003 manually only to a confirmed disposable project, then run the existing Phase B fixture tests plus Phase C RLS, privilege, Storage and concurrency tests.

**I-002 — Migration rollback is guarded but unexecuted.**  
The down migration checks for Phase C rows/configuration and refuses to drop populated tables, then removes policies/functions/tables. It has not been parsed or run against PostgreSQL, so dependency-order behavior remains unverified.

## Recommended correction order

1. Resolve H-001 with an organization-scoped capability helper and explicit caller checks.
2. Resolve H-002 and the no-scanner `clean` transition before enabling any Storage upload/read path.
3. Validate H-003 in a disposable Supabase project: role membership, function owners, RLS bypass, grants, `search_path` schema privileges and `storage.objects` privileges.
4. Correct M-001 through M-005, then add/execute live tests for cross-organization access, deactivation, role writes, stale snapshots, reviewer separation, Storage object binding and concurrent allocation.
5. Only after those checks, consider unresolved product decisions such as food-safety rules, routing, reservation expiry and media retention.

## Disposable Supabase integration requirements

The next validation needs a clearly disposable project and the exact runtime/test values, without printing secrets. Apply migrations manually with a migration-capable operator account; never use the runtime account for DDL. Inspect:

- `current_user`, `session_user`, `pg_has_role(current_user,'authenticated','USAGE')`, role memberships, `rolsuper`, `rolbypassrls`, table owners and function owners.
- `has_table_privilege`, `has_column_privilege`, `has_function_privilege` for `authenticated`, runtime login, `anon` and `PUBLIC` on all Phase C tables/functions and `storage.objects`.
- `auth.uid()` and all `request.jwt.claim.*` settings within two reused transactions for different users, including commit and rollback.
- Cross-organization donation/private-details/request/allocation/media reads and writes, deactivated membership, viewer/operator restrictions and reviewer separation.
- Media insert intent, Storage object insert/select key binding, validation/scan states, withdrawal and signed URL access.
- Safety review self-review, recipient capability checks from a donor/reviewer actor, stale eligibility confirmation, exclusive/partial concurrent allocations and quantity invariants.

Until those checks pass, the migration remains **not verified** and should not be treated as deployment-ready.
