# FoodBridge AI — Antigravity Security Correction Report

**Date:** 2026-12-27  
**Workspace:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Scope:** Backend & SQL migration security corrections for findings H-001 through H-003 and M-001 through M-005 from `docs/MIGRATION_0003_SECURITY_REVIEW.md`.  
**Database execution status:** No disposable Supabase project or PostgreSQL server was configured in this environment (`SUPABASE_DB_URL`, `SUPABASE_TEST_DB_URL`, `SUPABASE_DISPOSABLE_DB_URL`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_STORAGE_BUCKET` are all unset; `backend/.env` is absent). No remote database was contacted, no migrations were applied, and **this project is not production ready**.

---

## 1. Findings Verified Against Source Code & Corrections Applied

| ID | Severity | Root Cause (Verified in Code/SQL) | Correction Applied |
|---|---|---|---|
| **H-001** | HIGH | `public.has_verified_organization_capability(uuid, text)` in `0003_core_food_platform.up.sql` joined `organization_memberships` with `m.user_id = auth.uid()`, causing cross-organization checks in `review_allocation_eligibility`, `create_allocation_from_eligibility`, `accept_donation_request`, and `confirm_allocation` to fail unless the donor or platform reviewer was also a member of the recipient organization. | Added `public.is_organization_capability_verified(p_organization_id uuid, p_capability text)` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public`, checking `organizations.deleted_at IS NULL`, `organization_capabilities.is_enabled`, and latest `organization_verifications.status = 'approved'` without `auth.uid()` membership). Updated the 4 cross-org call sites to use it while keeping `has_verified_organization_capability` for caller-org checks. Added `REVOKE ALL`/`GRANT EXECUTE` in `0003` `.up.sql` and `DROP FUNCTION` in `0003` `.down.sql`. |
| **H-002** | HIGH | `public.media.scan_status` defaults to `'not_configured'` and is omitted from `GRANT INSERT` on `public.media` and from `backend/app/api/routes/media.py`, yet RLS policy `media_owner_pending_upload` required `scan_status = 'pending'`. Additionally, `public.verify_media_upload` set `scan_status = 'clean'` after Pillow decoding without any malware scanner. | Aligned `media_owner_pending_upload` with `scan_status = 'not_configured'` so the API's upload-intent INSERT matches the column default and narrow column grant. Removed `scan_status = 'clean'` from `public.verify_media_upload` so image decoding only sets `content_validation_status = 'validated'` and `lifecycle_status = 'active'`. Added a fail-closed check in `backend/app/api/routes/media.py` (`get_media_access`) rejecting `scan_status != 'clean'` with `409 media_scan_not_clean`, matching `can_access_storage_object` and `advance_tracking`. |
| **H-003** | HIGH | `SECURITY DEFINER` function ownership, `rolbypassrls`, runtime role membership (`SET LOCAL ROLE authenticated`), and actual Supabase grants cannot be proven statically without a live PostgreSQL/Supabase instance. | Added `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon` for the 3 trigger functions (`bump_donation_version_and_audit`, `require_safety_reassessment_after_donation_edit`, `bump_requirement_updated_at`) that lacked explicit revokes, and verified all 32 functions in `0003` have explicit `REVOKE ALL` and `SET search_path = pg_catalog, public`. Runtime role/ownership/bypass checks remain **unverified** pending a disposable Supabase project. |
| **M-001** | MEDIUM | `public.confirm_allocation` loaded `allocation_eligibility_results` but never compared `result_row.donation_version` with `d.version` (or checked `result_row.result_status <> 'review_required'`). | Added `IF result_row.id IS NULL OR result_row.result_status <> 'review_required' OR result_row.donation_version IS DISTINCT FROM d.version` in `confirm_allocation` to reject stale snapshots. |
| **M-002** | MEDIUM | RLS policy `requests_verified_recipient_create` on `public.donation_requests` checked verified recipient capability but did not check `NOT public.is_organization_restricted(requesting_organization_id)`. | Added `AND NOT public.is_organization_restricted(requesting_organization_id)` to `requests_verified_recipient_create`. |
| **M-003** | MEDIUM | `public.confirm_allocation` did not block the logistics reviewer who authored the approved eligibility review from confirming the resulting allocation. | Added `OR r.reviewer_user_id = auth.uid() OR latest_review.reviewer_user_id = auth.uid()` to `confirm_allocation`. |
| **M-004** | MEDIUM | `SET search_path = pg_catalog, public` relies on untrusted roles not having `CREATE` privilege on `public`. | Statically verified all `SECURITY DEFINER` functions use `SET search_path = pg_catalog, public` and schema-qualified relations. Live `has_schema_privilege(..., 'public', 'CREATE')` check remains **unverified**. |
| **M-005** | MEDIUM | `storage.objects` policies in `0003` assume Supabase default Storage privileges and bucket configuration. | Remains **unverified** without a disposable Supabase project and configured private bucket. |

---

## 2. Exact Files Changed

- `backend/migrations/versions/0003_core_food_platform.up.sql`
- `backend/migrations/versions/0003_core_food_platform.down.sql`
- `backend/app/api/routes/media.py`
- `backend/tests/test_phase_c_local.py`
- `docs/ANTIGRAVITY_SECURITY_CORRECTION_REPORT.md` (created)
- `docs/MASTER_PROJECT_CHECKPOINT.md` (updated)
- `docs/IMPLEMENTATION_STATUS.md` (updated)

No React/Vite frontend files (`src/`, `index.html`, `package.json`, etc.) were modified.

---

## 3. Validation Results

Executed from `backend/`:

```powershell
python -m compileall -q app tests
python -c "from app.main import app; print('openapi_paths:', len(app.openapi()['paths']))"
python -m unittest discover -s tests -v
```

- `compileall`: passed (exit code `0`).
- OpenAPI schema generation: passed (`49` paths).
- `unittest`: **45 tests ran — 34 passed, 11 skipped, 0 failed**.
  - Added `MigrationSecurityContractTests.test_cross_org_capability_and_security_review_fixes` in `backend/tests/test_phase_c_local.py` covering H-001, H-002, M-001, M-002, and M-003.
  - All 11 skipped tests are the existing Supabase integration tests (`10` in `test_supabase_rls_integration.py`, `1` in `test_phase_c_supabase_integration.py`) skipped because Supabase test credentials are not configured.
- Static SQL parity check on `0003_core_food_platform.up.sql` and `.down.sql`:
  - `32` functions created; `0` missing in `.down.sql`; `0` extra in `.down.sql`; `0` missing `REVOKE ALL ON FUNCTION`; `0` `SECURITY DEFINER` functions missing `SET search_path = pg_catalog, public`.

---

## 4. Unresolved Blockers & Product Decisions

1. **No disposable Supabase project configured:** Migrations `0001`–`0003`, PostgreSQL SQL parsing, `SET LOCAL ROLE authenticated`, `rolbypassrls`, `storage.objects` privileges, `public` schema `CREATE` privileges, and all 11 integration tests remain **unverified** against real PostgreSQL/Supabase.
2. **Malware scanning policy (H-002):** Media uploads now fail closed (`scan_status = 'not_configured'`) and signed reads/tracking proofs require `scan_status = 'clean'`. Media download/proof usage remains blocked until a trusted malware scanner integration or an explicit product risk acceptance is implemented.
3. **Unresolved Phase C product decisions** (unchanged): food-safety rule activation/criteria, routing/logistics suitability criteria, reservation expiry worker, tracking proof/actor rules, and media retention/orphan cleanup.

---

## 5. Next Safest Task

Configure a **clearly disposable** Supabase project (`SUPABASE_TEST_DB_URL`, `SUPABASE_TEST_JWKS_URL`, `SUPABASE_TEST_JWT_ISSUER`, test user JWTs, and Storage bucket/key), apply `0001` → `0002` → `0003` manually with a migration operator role, and run:
1. The 11 skipped integration tests in `test_supabase_rls_integration.py` and `test_phase_c_supabase_integration.py`.
2. Runtime-role inspection queries (`current_user`, `rolbypassrls`, `pg_proc.proowner`, `has_schema_privilege(..., 'public', 'CREATE')`, `has_table_privilege` on `storage.objects`).
3. Live cross-organization allocation, stale-version confirmation, restricted-recipient request denial, and pooled-connection identity reuse tests.
