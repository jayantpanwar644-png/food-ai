# FoodBridge AI — Stage 9D: Migration 0018 Security & Integration Audit

**Audit Date:** 2026-12-30  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Linked Supabase Project:** `eklumezmhkegoszumjio`

---

## 1. Exact Objects Inspected

- **Migrations:** `0018_platform_administrators_and_rule_governance.up.sql`, `0018_platform_administrators_and_rule_governance.down.sql`, `20261230000018_platform_administrators_and_rule_governance.sql`, plus `0002`, `0003`, `0006`, `0007`, `0009`, `0017`.
- **Verification Script:** `verify_stage9c_migration_0018.py` and live DB `pg_proc` / `pg_policies` / `information_schema.table_privileges` via `stage9d_audit_db.py`.
- **Backend & Frontend Integration:** `backend/app/authz/platform.py`, `backend/app/api/router.py`, `backend/app/main.py`, `src/App.tsx`.

---

## 2. Confirmed Security Controls

1. **Administrator Identity & Authorization (`A`):**
   - `public.platform_administrators` has RLS enabled, only `SELECT` granted to `authenticated` with `platform_administrators_self_read` (`user_id = (SELECT auth.uid())`), and zero write grants or policies.
   - `public.is_platform_administrator()` reads `auth.uid()` (cannot be spoofed via caller parameters) and checks `admin_status = 'active'`. Revoked/missing admins immediately lose access.
   - `public.platform_safety_reviewers` remains completely independent; `verify_stage9c_migration_0018.py` confirmed active reviewers receive `42501 platform_administrator_required` on admin RPCs.
   - `activate_food_safety_rule` enforces two-administrator maker-checker (`r.created_by_user_id <> auth.uid()` and both creator and activator must be `admin_status = 'active'`), backed by `food_safety_rules_maker_checker_chk`.
2. **`SECURITY DEFINER` Functions (`B`):**
   - Verified in live `pg_proc`: all 8 functions (`is_platform_administrator`, `list_food_safety_rules_admin`, `create_food_safety_rule_draft`, `update_food_safety_rule_draft`, `activate_food_safety_rule`, `retire_food_safety_rule`, `list_food_safety_rule_events`, `is_donation_safety_passed`) have `proowner = postgres`, `prosecdef = true`, `proconfig = ['search_path=pg_catalog, public, pg_temp']`, and `proacl = '{postgres=X/postgres,authenticated=X/postgres}'` (`PUBLIC` and `anon` revoked).
3. **Rule Lifecycle (`C`):**
   - `update_food_safety_rule_draft`, `activate_food_safety_rule`, and `retire_food_safety_rule` acquire `SELECT ... FOR UPDATE` row locks.
   - `UNIQUE (rule_code, version)` prevents duplicate versions; `active` and `retired` rules cannot be edited (`only_draft_rules_can_be_edited`).
   - `food_safety_rule_events` is append-only via RPCs; `trg_food_safety_rule_events_immutable` blocks `UPDATE` and `DELETE` (`42501`).
4. **Historical Assessment Semantics (`E`):**
   - `is_donation_safety_passed` evaluates `r.effective_at <= a.assessed_at AND (r.expires_at IS NULL OR r.expires_at > a.assessed_at)` and selects deterministically via `ORDER BY a.assessed_at DESC, a.id DESC LIMIT 1`.
   - `review_food_safety_assessment` continues to require `r.rule_status = 'active' AND r.effective_at <= now() AND (r.expires_at IS NULL OR r.expires_at > now())` for *new* assessments.

---

## 3. Defects Ranked by Severity

### Medium / High — `advance_tracking` Does Not Halt In-Progress Confirmed Allocations on `safety_recall`
- **Observation:** `is_donation_safety_passed(d.id)` is enforced in `publish_donation`, `donations_scoped_read`, `donation_private_details_scoped_read`, `list_organization_matches`, `create_allocation_eligibility_snapshot`, `create_allocation_from_eligibility`, `accept_donation_request`, and `confirm_allocation`. However, `advance_tracking` (`0003:1265`) checks `a.allocation_status = 'confirmed'` and proof cleanliness, and does **not** re-check `public.is_donation_safety_passed(d.id)`.
- **Impact:** If a rule is retired with `retirement_type = 'safety_recall'` *after* an allocation is already `confirmed`, new confirmations/publishing/discovery are blocked, but an already-confirmed allocation can still advance through `Food Collected` → `Food Delivered` → `Donation Completed`.
- **Recommendation (Future Forward Migration 0019):** Update `advance_tracking` to reject advancement when the latest assessment's rule has `retirement_type = 'safety_recall'` (e.g., `ERRCODE = '55000', 'safety_recall_hold_requires_reassessment'`) and surface a recall-hold banner for human disposition/reassessment.

### Low / Medium — `food_safety_rule_events` Read Access Includes Platform Reviewers
- **Observation:** `food_safety_rule_events_admin_or_reviewer_read` (`0018`) allows both `is_platform_administrator()` and `is_platform_safety_reviewer()` to read `food_safety_rule_events`.
- **Impact:** Reviewers only need to read `active` rules (`food_safety_rules_active_read`), not internal draft edits or maker-checker governance history.
- **Recommendation (Future Forward Migration 0019):** Restrict `food_safety_rule_events` `SELECT` policy to `public.is_platform_administrator()` only (and align `list_food_safety_rule_events` accordingly).

### Low — Boundary Semantics at Exact `expires_at`
- **Observation:** `r.expires_at > a.assessed_at` (strictly greater than) means an assessment at the exact `expires_at` timestamp is treated as expired, and `retire_food_safety_rule` sets `expires_at = COALESCE(LEAST(expires_at, now()), now())`. This is safe and fail-closed.

---

## 4. Unverified Assumptions

- **Concurrent Rule Activation Under Parallel Sessions:** `FOR UPDATE` locking is present in SQL (`0018`), but parallel-thread activation racing has not yet been executed in a dedicated concurrency test (to be added in Stage 9E tests).

---

## 5. Safe to Proceed Decision

**YES — Stage 9E (Administrator Backend API & Frontend) can safely proceed.**  
The `advance_tracking` recall-hold gap and `food_safety_rule_events` reviewer-read tightening are documented above for a future forward-only Migration `0019` (not applied without explicit approval) and do not make the Stage 9E administrator API/UI unsafe.
