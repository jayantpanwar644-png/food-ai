# FoodBridge AI — Stage 9C: Migration 0018 Final Specification

**Date:** 2026-12-30  
**Migration File (Pending Review):** `supabase/migrations/20261230000018_platform_administrators_and_rule_governance.sql`  
**Status:** Specification Only — **Not Executed** (awaiting review)

---

## 1. Exact Schema Changes

### 1.1 `public.platform_administrators` (Initially Empty)
```sql
CREATE TABLE public.platform_administrators (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
    admin_status text NOT NULL DEFAULT 'active'
        CHECK (admin_status IN ('active', 'revoked')),
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    CHECK ((admin_status = 'active' AND revoked_at IS NULL)
        OR (admin_status = 'revoked' AND revoked_at IS NOT NULL))
);

ALTER TABLE public.platform_administrators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_administrators FROM PUBLIC, anon, authenticated;
```
- **Provisioning:** Operator-only via SQL (`INSERT INTO public.platform_administrators`). Zero client-facing or API provisioning endpoints. Zero automatic promotion of `platform_safety_reviewers`.

### 1.2 `public.food_safety_rules` Forward-Only Additions
```sql
ALTER TABLE public.food_safety_rules
    ADD COLUMN created_by_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN retired_at timestamptz,
    ADD COLUMN retired_by_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    ADD COLUMN retirement_type text
        CHECK (retirement_type IS NULL OR retirement_type IN ('superseded', 'safety_recall')),
    ADD COLUMN retirement_reason text,
    ADD COLUMN recall_source text;

ALTER TABLE public.food_safety_rules
    ADD CONSTRAINT food_safety_rules_maker_checker_chk
        CHECK (rule_status <> 'active'
            OR (created_by_user_id IS NOT NULL
                AND approved_by_user_id IS NOT NULL
                AND approved_by_user_id <> created_by_user_id
                AND effective_at IS NOT NULL)),
    ADD CONSTRAINT food_safety_rules_retirement_chk
        CHECK (
            (rule_status <> 'retired' AND retired_at IS NULL AND retired_by_user_id IS NULL AND retirement_type IS NULL)
            OR (rule_status = 'retired' AND retired_at IS NOT NULL AND retired_by_user_id IS NOT NULL AND retirement_type IS NOT NULL AND length(btrim(COALESCE(retirement_reason, ''))) > 0)
        );
```

### 1.3 `public.food_safety_rule_events` (Immutable Audit Log)
```sql
CREATE TABLE public.food_safety_rule_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_id uuid NOT NULL REFERENCES public.food_safety_rules(id) ON DELETE RESTRICT,
    rule_version text NOT NULL,
    event_type text NOT NULL CHECK (event_type IN ('draft_created', 'draft_updated', 'activated', 'retired')),
    actor_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    previous_status text,
    new_status text NOT NULL,
    event_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    occurred_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.food_safety_rule_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.food_safety_rule_events FROM PUBLIC, anon, authenticated;
```

---

## 2. Rule Event Immutability

- `food_safety_rule_events` has **no** `INSERT`, `UPDATE`, or `DELETE` grants or RLS policies for `PUBLIC`, `anon`, `authenticated`, or `foodbridge_runtime`.
- Only `SECURITY DEFINER` RPCs append rows to `food_safety_rule_events`.
- Add a `BEFORE UPDATE OR DELETE` trigger (`prevent_food_safety_rule_event_mutation()`) raising `ERRCODE = '42501'` (`'food_safety_rule_events_are_immutable'`) so even privileged callers cannot alter audit history.

---

## 3. Exact RPC Signatures & Privileges

All functions use `LANGUAGE plpgsql` (or `sql` for `is_platform_administrator`), `SECURITY DEFINER`, `SET search_path = pg_catalog, public, pg_temp`, `REVOKE ALL FROM PUBLIC, anon`, and `GRANT EXECUTE TO authenticated`:

1. `public.is_platform_administrator() RETURNS boolean`
   - Checks `EXISTS (SELECT 1 FROM public.platform_administrators a WHERE a.user_id = auth.uid() AND a.admin_status = 'active')`.
2. `public.list_food_safety_rules_admin(p_status text DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0) RETURNS SETOF public.food_safety_rules`
   - Requires `is_platform_administrator()`.
3. `public.create_food_safety_rule_draft(p_rule_code text, p_version text, p_jurisdiction text, p_food_category text, p_source_title text, p_source_url text, p_source_revision text, p_rule_definition jsonb) RETURNS public.food_safety_rules`
   - Requires `is_platform_administrator()`. Upserts `public.users(id)` for `auth.uid()`. Validates non-empty strings, `https://` URL, `jsonb_typeof(p_rule_definition) = 'object' AND p_rule_definition <> '{}'::jsonb`. Inserts `rule_status = 'draft'`, `created_by_user_id = auth.uid()`. Appends `draft_created` event.
4. `public.update_food_safety_rule_draft(p_rule_id uuid, p_jurisdiction text, p_food_category text, p_source_title text, p_source_url text, p_source_revision text, p_rule_definition jsonb) RETURNS public.food_safety_rules`
   - Requires `is_platform_administrator()`. Locks rule `FOR UPDATE`. Rejects if `rule_status <> 'draft'` (`ERRCODE = '55000'`). Updates fields + `updated_at = now()`. Appends `draft_updated` event.
5. `public.activate_food_safety_rule(p_rule_id uuid, p_effective_at timestamptz, p_expires_at timestamptz DEFAULT NULL) RETURNS public.food_safety_rules`
   - **Two-Administrator Maker-Checker Enforcement:**
     - Requires `is_platform_administrator()`.
     - Locks rule `FOR UPDATE`. Rejects if `rule_status <> 'draft'`.
     - Rejects if `r.created_by_user_id IS NULL OR r.created_by_user_id = auth.uid()` (`ERRCODE = '42501'`, `'maker_checker_requires_different_administrator'`).
     - Verifies `r.created_by_user_id` is also an active administrator (so fewer than 2 active admins cannot activate).
     - Validates `p_effective_at IS NOT NULL` and `(p_expires_at IS NULL OR p_expires_at > p_effective_at)`.
     - Sets `rule_status = 'active'`, `approved_by_user_id = auth.uid()`, `effective_at = p_effective_at`, `expires_at = p_expires_at`, `updated_at = now()`. Appends `activated` event.
6. `public.retire_food_safety_rule(p_rule_id uuid, p_retirement_type text, p_reason text, p_recall_source text DEFAULT NULL) RETURNS public.food_safety_rules`
   - Requires `is_platform_administrator()`.
   - Locks rule `FOR UPDATE`. Rejects if `rule_status <> 'active'`.
   - Validates `p_retirement_type IN ('superseded', 'safety_recall')` and non-empty `p_reason`.
   - If `p_retirement_type = 'safety_recall'`, requires non-empty `p_recall_source` (or provenance reference).
   - Sets `rule_status = 'retired'`, `retired_at = now()`, `retired_by_user_id = auth.uid()`, `retirement_type = p_retirement_type`, `retirement_reason = p_reason`, `recall_source = p_recall_source`, `updated_at = now()`. Appends `retired` event.
7. `public.list_food_safety_rule_events(p_rule_id uuid, p_limit integer DEFAULT 100) RETURNS SETOF public.food_safety_rule_events`
   - Requires `is_platform_administrator() OR is_platform_safety_reviewer()`.

---

## 4. Concurrency Protection

- `update_food_safety_rule_draft`, `activate_food_safety_rule`, and `retire_food_safety_rule` acquire `SELECT * INTO r FROM public.food_safety_rules WHERE id = p_rule_id FOR UPDATE` before checking `rule_status` and mutating the row.
- Concurrent `activate_food_safety_rule` calls serialize on the row lock; the second transaction observes `rule_status = 'active'` and raises `55000` without emitting a duplicate `activated` event.
- `UNIQUE (rule_code, version)` prevents duplicate version creation under concurrent `create_food_safety_rule_draft` calls.

---

## 5. Historical Assessment Semantics & Emergency Recall Behavior

### 5.1 Updated `public.is_donation_safety_passed(p_donation_id uuid)`
```sql
CREATE OR REPLACE FUNCTION public.is_donation_safety_passed(p_donation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT COALESCE((
        SELECT a.outcome = 'passed'
           AND a.food_safety_rule_id IS NOT NULL
           AND NOT a.confirmed_hazard
           AND r.effective_at <= a.assessed_at
           AND (r.expires_at IS NULL OR r.expires_at > a.assessed_at)
           AND (
               r.rule_status = 'active'
               OR (r.rule_status = 'retired' AND r.retirement_type = 'superseded')
           )
          FROM public.food_safety_assessments a
          JOIN public.food_safety_rules r ON r.id = a.food_safety_rule_id
         WHERE a.donation_id = p_donation_id
         ORDER BY a.assessed_at DESC, a.id DESC
         LIMIT 1
    ), false)
$$;
```
- **New assessments (`review_food_safety_assessment`):** Unchanged — still requires `r.rule_status = 'active' AND r.effective_at <= now() AND (r.expires_at IS NULL OR r.expires_at > now())`. Superseded, retired, or expired rules **cannot** be used for new assessments.
- **Normal supersession (`retirement_type = 'superseded'`) or natural expiry after `a.assessed_at`:** Previously passed assessments remain `true`, so published donations are **not** delisted and existing requests/allocations remain valid.
- **Emergency safety recall (`retirement_type = 'safety_recall'`):** `is_donation_safety_passed(p_donation_id)` immediately returns `false`.

### 5.2 Effects Across All Dependent Functions & Existing Allocations
- **Discovery & Matching (`donations_scoped_read`, `donation_private_details_scoped_read`, `list_organization_matches`):** Immediately hide donations whose latest assessment relied on a `safety_recall` rule.
- **Publishing (`publish_donation`):** Blocked (`safety_assessment_not_passed`).
- **Eligibility & Allocation (`create_allocation_eligibility_snapshot`, `create_allocation_from_eligibility`, `accept_donation_request`):** Blocked for donations under a `safety_recall` rule.
- **Reserved Allocations (`confirm_allocation`):** Blocked (`donation_not_currently_eligible`) until a reviewer performs a new assessment under an active safe rule.
- **Already-Confirmed Allocations (`advance_tracking`):** Currently `advance_tracking` checks `allocation_status = 'confirmed'`, participant roles, transition order, and proof `scan_status = 'clean'`, and does **not** call `is_donation_safety_passed`. During a `safety_recall`, `advance_tracking` should also block advancing confirmed-but-not-yet-completed allocations when `NOT public.is_donation_safety_passed(d.id)` (or require explicit reassessment), preventing recalled food from being collected/delivered without review.

---

## 6. Rollback & Recovery Strategy

Reverse-dependency rollback script (`0018_rollback.sql`):
1. `REVOKE` & `DROP FUNCTION` for all 7 new/admin RPCs (`list_food_safety_rule_events`, `retire_food_safety_rule`, `activate_food_safety_rule`, `update_food_safety_rule_draft`, `create_food_safety_rule_draft`, `list_food_safety_rules_admin`, `is_platform_administrator`).
2. Restore `public.is_donation_safety_passed(uuid)` to its exact `0003` definition.
3. `DROP TRIGGER` + `DROP FUNCTION prevent_food_safety_rule_event_mutation()`.
4. `DROP TABLE public.food_safety_rule_events`.
5. `ALTER TABLE public.food_safety_rules DROP CONSTRAINT ...` and `DROP COLUMN ...` for the 7 added columns.
6. `DROP TABLE public.platform_administrators`.
- Migrations `0001`–`0017` remain untouched.

---

## 7. Executable Security & Regression Tests (Planned for Stage 9C)

1. **Authorization & Isolation:** `anon`, ordinary `authenticated`, active `platform_safety_reviewers` (non-admin), and revoked admins all receive `403`/`42501` on admin endpoints and direct RPC calls; direct `INSERT/UPDATE/DELETE` on `platform_administrators`, `food_safety_rules`, and `food_safety_rule_events` rejected.
2. **Maker-Checker Enforcement:** Admin A creates draft → Admin A attempting `activate_food_safety_rule` fails (`42501`); Admin B (also active in `platform_administrators`) activates successfully; fewer than 2 active admins blocks activation.
3. **Rule Lifecycle & Immutability:** Editing an `active` or `retired` rule fails (`55000`); `food_safety_rule_events` rejects `UPDATE`/`DELETE`; draft/retired/expired/wrong-category rules cannot pass `review_food_safety_assessment`; confirmed hazards cannot be waived.
4. **Concurrency:** Parallel `activate_food_safety_rule` calls allow exactly 1 activation and reject the second cleanly.
5. **Historical Lifecycle:** `'superseded'` retirement preserves published donation visibility & `confirm_allocation`; `'safety_recall'` immediately hides donation from NGOs, blocks `publish_donation`, `confirm_allocation`, and `advance_tracking` until reassessed.
6. **Full Regression:** Backend unit tests, frontend unit tests, `tsc`, `vite build`, and live `verify_auth_onboarding.py`, `verify_live_workflow.py`, `verify_stage4_eligibility.py`, `verify_stage5_tracking.py`, `verify_stage7a_allocation.py`, `verify_stage7b_matching.py`.
