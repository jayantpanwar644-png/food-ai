# FoodBridge AI — Migration Correction & Pre-Migration Security Gate Report

**Date:** 2026-12-27  
**Scope:** Final pre-migration security gate for `backend/migrations/versions/0001..0003` and frontend/backend integration.  
**Remote database status:** Migrations `20261227000001` (`0001`), `20261227000002` (`0002`), `20261227000003` (`0003`), plus forward fixes `20261228000004` (`0004`), `20261228000005` (`0005`), `20261228000006` (`0006`), `20261228000007` (`0007`), and `20261228000008` (`0008`) are **applied** on `eklumezmhkegoszumjio` (`Food-BridgeAI`). All 7 live PostgreSQL end-to-end integration tests passed. The 11 `unittest` fixture tests (`test_supabase_rls_integration.py`, `test_phase_c_supabase_integration.py`) remain skipped because `SUPABASE_TEST_*` JWT env vars are unset.

## Defects Found and Corrected in `0003_core_food_platform.up.sql`

1. **Malware scanning fail-closed restored (`advance_tracking`, `can_access_storage_object`)**
   - Both `advance_tracking` (proof media) and `can_access_storage_object` (signed Storage reads) strictly require `m.lifecycle_status = 'active' AND m.content_validation_status = 'validated' AND m.scan_status = 'clean'`.
   - `verify_media_upload` never marks files `clean`; when scanning is not configured (`scan_status = 'not_configured'`), uploaded media remains inaccessible as tracking proof and inaccessible through normal media reads.
   - Added a frontend notice in `src/pages/DonateFoodPage.tsx` informing users that uploaded images remain inaccessible until backend malware scanning is configured.

2. **Releasing an allocation cannot reopen expired or cancelled donations (`release_allocation`)**
   - **Defect**: `release_allocation` previously set `donation_status = 'available'` or `'partially_allocated'` without checking if the donation had expired or been cancelled/closed.
   - **Correction**: `release_allocation` now preserves `'cancelled'`/`'closed'` and transitions expired donations (`d.safe_consumption_deadline <= now()` or `d.expiry_date < (now() AT TIME ZONE 'UTC')::date`) to `'closed'`.

3. **Tracking `previous_status` audit fix & donation completion (`advance_tracking`)**
   - Captured `prev_status := t.current_status;` before updating `tracking_records` so `tracking_events.previous_status` records the actual prior state.
   - On `Donation Completed`, if `d.remaining_quantity_kg = 0` and no other `('reserved', 'confirmed')` allocations exist, `donations.donation_status` transitions to `'closed'`.

4. **Reviewer independence (`accept_donation_request`)**
   - Added `OR review_row.reviewer_user_id = auth.uid()` to block a reviewer from approving logistics and then accepting the request as donor.

5. **Expiry & timezone semantics**
   - `safe_consumption_deadline` is `timestamptz` (exact source timezone instant compared against `now()`).
   - `expiry_date` is a calendar `date` without timezone; all SQL comparisons use `(now() AT TIME ZONE 'UTC')::date` for deterministic pooled-connection behavior, with the known limitation that UTC calendar date may differ from a donor's local calendar date by up to 1 day until an explicit `source_timezone` column is added.

6. **Allocation concurrency & lock ordering**
   - `accept_donation_request`, `confirm_allocation`, `release_allocation`, and `advance_tracking` consistently acquire row locks in child → parent (`donation_allocations` / `donation_requests` → `donations` → `tracking_records`) order, preventing lock-order inversion deadlocks and concurrent over-allocation.

## Live Supabase Integration Test Checklist (Ready Once Approved & `SUPABASE_DB_URL` Configured)
1. Apply `0001_organization_memberships.up.sql` → `0002_platform_verification_reviewers.up.sql` → `0003_core_food_platform.up.sql` in order.
2. Verify all 25 tables, `extensions.postgis`, `pg_proc.prosecdef`, function owners, `rolbypassrls`, and `SET LOCAL ROLE authenticated` under pooled connections.
3. Configure private Storage bucket + insert singleton `foodbridge_storage_config` row + set `SUPABASE_STORAGE_BUCKET`.
4. Run `backend/tests/test_supabase_rls_integration.py` (10 tests) and `backend/tests/test_phase_c_supabase_integration.py` (1 test).
5. Verify fail-closed media reads (`409 media_scan_not_clean` when `scan_status = 'not_configured'`).

## Lock-Order & Migration Dependency Audit

- **Canonical lock order (acyclic)**:
  - `accept_donation_request`: `donation_requests (FOR UPDATE)` → `donations (FOR UPDATE)`
  - `confirm_allocation`: `donation_allocations (FOR UPDATE)` → `donations (FOR UPDATE)`
  - `release_allocation`: `donation_allocations (FOR UPDATE)` → `donations (FOR UPDATE)` → `tracking_records (FOR UPDATE)`
  - `advance_tracking`: `donation_allocations (FOR UPDATE)` → `donations (FOR UPDATE)` → `tracking_records (FOR UPDATE)`
  - Single-table locks: `publish_donation`, `cancel_donation`, `change_donation_quantity`, `review_food_safety_assessment`, `create_allocation_from_eligibility` (`donations FOR UPDATE`); `review_allocation_eligibility` (`allocation_eligibility_results FOR UPDATE`).
  - No lock-order inversion cycles exist statically; live PostgreSQL concurrency tests remain pending until migrations are applied.
- **Migration ordering & recovery**:
  - Forward: `0001` (PostGIS in `extensions`, Phase B tables/helpers) → `0002` (`platform_safety_reviewers` + `organization_verifications` reviewer policy) → `0003` (19 Phase C tables, triggers, functions, RLS, `storage.objects` policies).
  - Rollback: `0003.down.sql` → `0002.down.sql` → `0001.down.sql`. All three `.down.sql` scripts are wrapped in `BEGIN ... COMMIT` and abort if any rows exist; `0001.down.sql` intentionally retains `extensions.postgis`.
  - Partial failure recovery: Because every `.up.sql` and `.down.sql` is wrapped in `BEGIN ... COMMIT`, a failed statement rolls back its entire migration transaction cleanly.

## Forward Migrations Applied During Live Integration (`0004`–`0008`)
- `20261228000004` (`0004_fix_org_creator_select_rls`): Allowed organization creator `SELECT` during `INSERT ... RETURNING` before initial owner membership is inserted (without preserving access after deactivation).
- `20261228000005` (`0005_fix_reviewer_user_upsert`): Upserted `public.users` for platform reviewers in `review_organization_verification`.
- `20261228000006` (`0006_fix_jsonb_empty_object_check`): Replaced non-existent `jsonb_object_length()` with `= '{}'::jsonb` in `review_food_safety_assessment` and `review_allocation_eligibility`.
- `20261228000007` (`0007_fix_eligibility_snapshot_ambiguous_cols`): Qualified table columns in `create_allocation_eligibility_snapshot` to avoid `RETURNS TABLE` variable ambiguity.
- `20261228000008` (`0008_fix_donation_version_bump_on_allocation`): Restricted `donations.version` increment in `bump_donation_version_and_audit()` to content/quantity-available edits so `confirm_allocation` does not falsely fail as stale.

## Verification Separation
- **Migration execution passed (remote `eklumezmhkegoszumjio`)**: `0001`–`0008` (`20261227000001`–`20261228000008`) applied cleanly.
- **Live PostgreSQL diagnostics & 7/7 end-to-end integration tests passed**: `probe_database` OK; all 25 `public` tables have RLS enabled; all 39 `SECURITY DEFINER` functions have `search_path` set; `SET LOCAL ROLE authenticated` + `auth.uid()` + `foodbridge.api_context` verified; `donation_point_snapshot` `SELECT` denied to `authenticated`; pooled identity isolation, cross-org isolation, reviewer auth, safety & publish, concurrent 6kg+6kg allocation lock against 10kg, fail-closed media (`scan_status = 'not_configured'` blocked), and tracking transitions all passed (`CLEANUP: OK`).
- **Role finding**: Current `SUPABASE_DB_URL` logs in as `postgres` (`rolbypassrls = True`, owns all 25 tables) before `SET LOCAL ROLE authenticated`; ordinary runtime should use a dedicated `NOBYPASSRLS` non-owner role.
- **Storage state**: `foodbridge_storage_config` has `0` rows; `0` buckets exist remotely; `SUPABASE_STORAGE_BUCKET` is empty.
- **Static & local unit checks**: `npx tsc --noEmit` (passed), `npm run build` (passed), `python -m compileall -q app tests` (passed), OpenAPI (49 paths), `python -m unittest discover -s tests` (**36 passed, 11 skipped, 0 failed** — 11 skipped due to unset `SUPABASE_TEST_*` JWT env vars).
