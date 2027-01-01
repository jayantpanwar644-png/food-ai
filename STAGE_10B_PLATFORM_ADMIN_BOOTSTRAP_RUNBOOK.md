# FoodBridge AI — Stage 10B: Platform Administrator Bootstrap Runbook

**Target Table:** `public.platform_administrators` (`user_id uuid PRIMARY KEY REFERENCES auth.users(id)`, `admin_status IN ('active', 'revoked')`, `created_at`, `revoked_at`)  
**Current Live Count:** `0` (intentionally empty)

> **STOP GATE:** Do **not** execute any `INSERT` into `public.platform_administrators` until the project owner supplies the **two distinct, verified Supabase Auth `user_id`s** and explicit provisioning approval. Do not automatically reuse the two `platform_safety_reviewers` accounts.

---

## Step-by-Step Operator Procedure

1. **Identify Two Distinct Trusted Humans (Admin A & Admin B):**
   - Confirm each person controls their own confirmed Supabase Auth account (two different individuals/accounts, not shared).
   - Do not infer `user_id` from email display names; look up the exact UUID in `auth.users`:
     ```sql
     SELECT id, email, email_confirmed_at, last_sign_in_at
     FROM auth.users
     WHERE email IN ('<admin_a_email>', '<admin_b_email>');
     ```
   - Verify neither `email_confirmed_at` is `NULL`, and confirm with each owner that they control the account.
2. **Provision via Trusted Database Operator SQL (Only After Explicit Owner Approval):**
   ```sql
   BEGIN;
   INSERT INTO public.platform_administrators (user_id, admin_status)
   VALUES
       ('<ADMIN_A_UUID>'::uuid, 'active'),
       ('<ADMIN_B_UUID>'::uuid, 'active');
   COMMIT;
   ```
3. **Verify Administrator Access:**
   - Have Admin A and Admin B sign in and call `GET /api/platform/admin/me` → both must receive `{"is_admin": true}`.
   - Navigate to `/platform/admin/food-safety-rules` → catalog loads without `403`.
4. **Verify Maker-Checker Enforcement:**
   - Admin A creates a draft rule (`POST /api/platform/admin/food-safety-rules`).
   - Admin A attempts to activate their own draft (`POST /api/platform/admin/food-safety-rules/{id}/activate`) → must fail with `403` (`42501 maker_checker_requires_different_administrator`).
   - Admin B activates Admin A's draft → succeeds (`200`), recording `created_by_user_id = Admin A`, `approved_by_user_id = Admin B`, and immutable `activated` event in `food_safety_rule_events`.
5. **Safe Revocation & Audit Preservation:**
   - To revoke an administrator without breaking historical foreign keys or audit logs:
     ```sql
     UPDATE public.platform_administrators
     SET admin_status = 'revoked', revoked_at = now()
     WHERE user_id = '<TARGET_ADMIN_UUID>'::uuid;
     ```
   - Revoked admin immediately loses access (`is_platform_administrator()` returns `false`, `403` on all `/api/platform/admin/*` routes, `0` rows on `food_safety_rule_events`), while `food_safety_rules` and `food_safety_rule_events` remain intact.
