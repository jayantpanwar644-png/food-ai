# FoodBridge AI — Stage 9B: Platform Administrator Architecture & Security Design

**Date:** 2026-12-30  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Status:** Design & Security Architecture Only (No code, migrations, or DB records modified)  
**Prerequisite:** Stage 9A (`STAGE_9A_FOOD_SAFETY_COMPLIANCE_DESIGN.md`)

---

## 1. Current-State Findings (Verified from Source & Live DB)

1. **Immutable Migrations:** `20261227000001` through `20261229000017` are applied across 25 `public` tables. Any schema change must start at **`20261230000018` (Migration 0018)** or later.
2. **Existing Platform Role (`0002` + `backend/app/authz/platform.py`):**
   - `public.platform_safety_reviewers` (`user_id`, `reviewer_status IN ('active', 'revoked')`, `created_at`, `revoked_at`) is the **only** platform-level role table.
   - `public.is_platform_safety_reviewer()` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public`) is the **only** platform-level authorization function.
   - Currently `2` active reviewers exist in live DB.
3. **Rule Table Privileges (`0003`):**
   - `public.food_safety_rules` has RLS enabled, `REVOKE ALL` from `PUBLIC, anon, authenticated`, and only `GRANT SELECT ON public.food_safety_rules TO authenticated` paired with `food_safety_rules_active_read` (`USING (rule_status = 'active')`).
   - Zero `INSERT`, `UPDATE`, `DELETE` policies and zero rule-management RPCs exist. Live count: `0` rules.
4. **Runtime Role (`0009`):**
   - `foodbridge_runtime` is `NOINHERIT`, `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEDB`, `NOCREATEROLE`, granted `USAGE ON SCHEMA public, extensions` and `GRANT authenticated TO foodbridge_runtime`.
   - Every request executes inside `transaction(identity)` with `SET LOCAL ROLE authenticated` and transaction-local JWT claims (`request.jwt.claims` / `request.jwt.claim.sub`).
5. **Critical Historical-Rule Dependency Found in `0003` & `0017`:**
   - `public.is_donation_safety_passed(p_donation_id)` (`0003:1483-1500`) joins `food_safety_assessments` to `food_safety_rules` and checks `r.rule_status = 'active' AND r.effective_at <= now() AND (r.expires_at IS NULL OR r.expires_at > now())` **at query time**, rather than at `a.assessed_at`.
   - It is called by: `publish_donation` (`0003:586`), `create_allocation_eligibility_snapshot` (`0003:815`, `0007:67`), `create_allocation_from_eligibility` (`0003:929`), `accept_donation_request` (`0003:1025`), `confirm_allocation` (`0003:1174`), `donations_scoped_read` (`0003:1652`), `donation_private_details_scoped_read` (`0003:1732`), and `list_organization_matches` (`0017:176`).

---

## 2. Research Sources & Evidence

| Authority | Source & Revision / Date | Architectural Decision Supported | Classification |
| :--- | :--- | :--- | :--- |
| **PostgreSQL Official Docs** | *CREATE FUNCTION — Writing `SECURITY DEFINER` Functions Safely* (`postgresql.org/docs`, CVE-2018-1058 guidance) | Pin `SET search_path = pg_catalog, public, pg_temp;` (or empty `search_path` with schema-qualified references), schema-qualify all objects, `REVOKE ALL FROM PUBLIC`, and grant `EXECUTE` narrowly. | Database Security Requirement |
| **Supabase Official Docs** | *Row Level Security & `SECURITY DEFINER` Helper Functions / Data API Exposure* (`supabase.com/docs`) | Any function in `public` is exposed via PostgREST `/rpc/`; revoke `anon`/`PUBLIC` execute rights, validate `auth.uid()` inside every RPC, wrap `auth.uid()` in `(select auth.uid())` in RLS policies where applicable, and keep privileged role tables locked down with RLS + `REVOKE ALL`. | Database Security Requirement |
| **FSSAI Official Gazette** | *Food Safety and Standards (Recovery and Distribution of Surplus Food) Regulations, 2019* (F. No. REG/11/27/Surplus Food/FSSAI-2017, notified July 26, 2019; compliance extended to Jan 1, 2021) | Mandates provenance (`source_title`, `source_url`, `source_revision`), category applicability, non-expired shelf-life checks, FBO/SFDO separation, and Schedule-I/II traceability. | Legal Requirement |
| **FoodBridge AI Design** | Stage 9A & 9B Governance | Separate `platform_administrators` from `platform_safety_reviewers`; require operator-only provisioning; preserve historical assessments when rules are superseded. | Product Design / Approval Needed |

---

## 3. Proposed Architecture & Dependency Diagram

```mermaid
flowchart LR
    OP["Trusted DB Operator (SQL only)"] -->|"Provisions user_id"| PA["public.platform_administrators (RLS: REVOKE ALL)"]
    PA -->|"Checked by"| IPA["public.is_platform_administrator() SECURITY DEFINER"]
    ADMIN["Authenticated Admin User"] -->|"JWT -> foodbridge_runtime -> SET LOCAL ROLE authenticated"| API["FastAPI /api/platform/admin/* (CurrentPlatformAdmin)"]
    API -->|"Calls SECURITY DEFINER RPCs"| RPCS["create/update/activate/retire_food_safety_rule"]
    IPA --> RPCS
    RPCS -->|"Writes + audits"| FSR["public.food_safety_rules + food_safety_rule_events"]
    FSR -->|"active rules read via RLS"| REV["Platform Reviewer (/api/platform/food-safety-assessments)"]
    REV -->|"review_food_safety_assessment()"| FSA["public.food_safety_assessments"]
    FSA -->|"Evaluated by"| IDSP["public.is_donation_safety_passed()"]
```

---

## 4. Database Schema Proposal (Migration 0018)

1. **`public.platform_administrators` (Operator-Provisioned Only, Initially Empty):**
   - `user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT`
   - `admin_status text NOT NULL DEFAULT 'active' CHECK (admin_status IN ('active', 'revoked'))`
   - `created_at timestamptz NOT NULL DEFAULT now()`
   - `revoked_at timestamptz`
   - `CHECK ((admin_status = 'active' AND revoked_at IS NULL) OR (admin_status = 'revoked' AND revoked_at IS NOT NULL))`
   - `ALTER TABLE public.platform_administrators ENABLE ROW LEVEL SECURITY;` + `REVOKE ALL ON public.platform_administrators FROM PUBLIC, anon, authenticated;`

2. **`public.food_safety_rules` Forward-Only Additions:**
   - Add `created_by_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT`
   - Add `updated_at timestamptz NOT NULL DEFAULT now()`
   - Add `retired_at timestamptz`, `retired_by_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT`, `retirement_reason text`, `retirement_type text CHECK (retirement_type IS NULL OR retirement_type IN ('superseded', 'safety_recall'))`
   - Expand `rule_status` check if needed or keep `('draft', 'active', 'retired')` with `retirement_type` distinguishing normal supersession (`'superseded'`) from emergency recall (`'safety_recall'`).

3. **`public.food_safety_rule_events` (Immutable Audit Table):**
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `rule_id uuid NOT NULL REFERENCES public.food_safety_rules(id) ON DELETE RESTRICT`
   - `event_type text NOT NULL CHECK (event_type IN ('draft_created', 'draft_updated', 'activated', 'retired'))`
   - `actor_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT`
   - `previous_status text`, `new_status text NOT NULL`
   - `event_payload jsonb NOT NULL DEFAULT '{}'::jsonb`
   - `occurred_at timestamptz NOT NULL DEFAULT now()`
   - RLS enabled; readable only via `is_platform_administrator()` or `is_platform_safety_reviewer()`; `REVOKE INSERT, UPDATE, DELETE` from `PUBLIC, anon, authenticated` (written only by `SECURITY DEFINER` RPCs).

---

## 5. Authorization & Privilege Model

- **`public.is_platform_administrator()`**: `SECURITY DEFINER`, `STABLE`, `SET search_path = pg_catalog, public, pg_temp`, checks `EXISTS (SELECT 1 FROM public.platform_administrators WHERE user_id = auth.uid() AND admin_status = 'active')`. `REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated;`
- **Backend Dependency (`backend/app/authz/platform.py`)**:
  - Add `PlatformAdministrator` dataclass and `get_platform_administrator(identity: CurrentIdentity) -> PlatformAdministrator` (`SELECT public.is_platform_administrator()` → `403 platform_administrator_required` if false).
  - Alias `CurrentPlatformAdministrator = Annotated[PlatformAdministrator, Depends(get_platform_administrator)]`.
  - **Strict Separation:** `CurrentPlatformReviewer` and `CurrentPlatformAdministrator` are completely independent. Provisioning an admin does NOT grant reviewer access, and existing reviewers are NOT promoted to admins.
- **No Frontend/API Provisioning:** `platform_administrators` has zero `INSERT`/`UPDATE`/`DELETE` policies and zero API endpoints. Only a trusted DB operator can insert/revoke rows in SQL.

---

## 6. RPC & Backend API Design

All writes go through `SECURITY DEFINER` RPCs (`SET search_path = pg_catalog, public, pg_temp`, `REVOKE ALL FROM PUBLIC, anon`, `GRANT EXECUTE TO authenticated`) invoked under `foodbridge_runtime` + `SET LOCAL ROLE authenticated`:

| Operation | SQL RPC | Backend Endpoint | Authorization |
| :--- | :--- | :--- | :--- |
| List all rules (draft/active/retired) | `list_food_safety_rules_admin(p_status, p_limit, p_offset)` | `GET /api/platform/admin/food-safety-rules` | `CurrentPlatformAdministrator` |
| Create draft rule | `create_food_safety_rule_draft(...)` | `POST /api/platform/admin/food-safety-rules` | `CurrentPlatformAdministrator` |
| Edit draft rule | `update_food_safety_rule_draft(p_rule_id, ...)` | `PATCH /api/platform/admin/food-safety-rules/{rule_id}` | `CurrentPlatformAdministrator` |
| Validate draft rule | `validate_food_safety_rule(p_rule_id)` (or inside activate) | `POST /api/platform/admin/food-safety-rules/{rule_id}/validate` | `CurrentPlatformAdministrator` |
| Activate rule | `activate_food_safety_rule(p_rule_id, p_effective_at, p_expires_at)` | `POST /api/platform/admin/food-safety-rules/{rule_id}/activate` | `CurrentPlatformAdministrator` |
| Retire rule | `retire_food_safety_rule(p_rule_id, p_retirement_type, p_reason)` | `POST /api/platform/admin/food-safety-rules/{rule_id}/retire` | `CurrentPlatformAdministrator` |
| Read rule audit history | `list_food_safety_rule_events(p_rule_id)` | `GET /api/platform/admin/food-safety-rules/{rule_id}/history` | `CurrentPlatformAdministrator` |

---

## 7. Rule Lifecycle Specification & Validation

```mermaid
sequenceDiagram
    participant Admin as Platform Admin
    participant API as FastAPI (CurrentPlatformAdministrator)
    participant DB as PostgreSQL SECURITY DEFINER RPC
    Admin->>API: POST /api/platform/admin/food-safety-rules (draft)
    API->>DB: create_food_safety_rule_draft(...)
    DB-->>API: rule (status='draft') + event('draft_created')
    Admin->>API: PATCH /api/platform/admin/food-safety-rules/{id}
    API->>DB: update_food_safety_rule_draft(...) [only if status='draft']
    Admin->>API: POST /api/platform/admin/food-safety-rules/{id}/activate
    API->>DB: activate_food_safety_rule(id, effective_at, expires_at)
    DB-->>API: rule (status='active', approved_by_user_id=auth.uid()) + event('activated')
    Admin->>API: POST /api/platform/admin/food-safety-rules/{id}/retire
    API->>DB: retire_food_safety_rule(id, 'superseded'|'safety_recall', reason)
    DB-->>API: rule (status='retired') + event('retired')
```

**Mandatory Validation Rules:**
1. **`rule_code` & `version`:** Non-empty trimmed strings; `UNIQUE (rule_code, version)` enforced at DB level.
2. **Provenance (`source_title`, `source_url`, `source_revision`):** Non-empty trimmed strings; `source_url` must start with `https://` (or `http://` if explicitly permitted, prefer `https://`).
3. **`jurisdiction` & `food_category`:** `food_category` must be `NULL` (all categories) or one of the 10 allowed categories in `food_safety_rules` CHECK constraint.
4. **`rule_definition`:** `jsonb_typeof(rule_definition) = 'object'` and `rule_definition <> '{}'::jsonb`.
5. **Lifecycle Transitions:** Only `draft -> active` and `active -> retired` are valid. `active` and `retired` rows are **immutable** (cannot be edited or reverted to `draft`).
6. **Two-Person Activation Question:** Evaluated in Section 13 — single-admin activation vs. two-admin maker-checker (`approved_by_user_id <> created_by_user_id`). Requiring a second admin prevents unilateral rule activation, but requires provisioning at least 2 active administrators.

---

## 8. Historical Decision Handling (Resolving the `is_donation_safety_passed` Problem)

**Observed Defect in `0003`:** `is_donation_safety_passed(p_donation_id)` currently requires `r.rule_status = 'active'` and `(r.expires_at IS NULL OR r.expires_at > now())` at read/allocation time. Therefore, retiring or expiring a rule immediately delists published donations (`donations_scoped_read`) and breaks `accept_donation_request`, `create_allocation_from_eligibility`, and `confirm_allocation`.

**Proposed Policy (for Migration 0018):**
1. **New Safety Assessments (`review_food_safety_assessment`):** Keep strict requirement that `r.rule_status = 'active' AND r.effective_at <= now() AND (r.expires_at IS NULL OR r.expires_at > now())`. Retired or expired rules can **never** be used to pass new assessments.
2. **Existing Passed Assessments (`is_donation_safety_passed`):**
   - If the rule was `active` and valid at `a.assessed_at` (`r.effective_at <= a.assessed_at AND (r.expires_at IS NULL OR r.expires_at > a.assessed_at)`):
     - **`retirement_type = 'superseded'` (or natural expiry after assessment):** Previously passed assessments remain valid so published donations are **not** unexpectedly delisted and existing/confirmed allocations remain intact.
     - **`retirement_type = 'safety_recall'`:** Immediately invalidates `is_donation_safety_passed(d.id)` to `false`, blocking discovery, new requests, and `confirm_allocation` until a reviewer re-assesses the donation under a safe active rule.
   - Note: `advance_tracking` for already-`confirmed` allocations continues to enforce `safe_consumption_deadline`, `food_condition`, and proof scan cleanliness; if a `safety_recall` occurs mid-transit, an explicit operational alert/hold policy should be decided by the owner.

---

## 9. Threat Model

| Threat | Vector | Mitigation |
| :--- | :--- | :--- |
| **Privilege Escalation (Reviewer → Admin)** | Reviewer calls admin API or RPCs | Separate `platform_administrators` table + `is_platform_administrator()`; `403` on non-admins. |
| **Direct Table Tampering** | Authenticated user runs `INSERT/UPDATE/DELETE` on `food_safety_rules` or `platform_administrators` | `REVOKE ALL` on both tables; no write RLS policies; mutations only via `SECURITY DEFINER` RPCs. |
| **PostgREST `/rpc/` Bypass** | Calling RPC directly via Supabase REST URL | `REVOKE ALL FROM PUBLIC, anon`; inside every RPC check `IF NOT public.is_platform_administrator() THEN RAISE ... ERRCODE = '42501'`. |
| **Search-Path / Shadowing Attack** | Malicious object in writable schema | `SET search_path = pg_catalog, public, pg_temp` + schema-qualified table/function names. |
| **Rule Tampering Post-Approval** | Editing an `active` rule's `rule_definition` | `update_food_safety_rule_draft` rejects `rule_status <> 'draft'`; history preserved via new `version`. |
| **Concurrent Activation Race** | Two admins activate/retire the same rule simultaneously | `SELECT ... FOR UPDATE` on `public.food_safety_rules` row inside RPC transaction. |

---

## 10. Migration 0018 Implementation Plan

1. Create `supabase/migrations/20261230000018_platform_administrators_and_rule_governance.sql` (and matching rollback script if used for disposable testing).
2. Define `platform_administrators`, `is_platform_administrator()`, `food_safety_rule_events`, new audit/retirement columns on `food_safety_rules`, and `SECURITY DEFINER` rule-admin RPCs.
3. Update `is_donation_safety_passed(uuid)` to preserve `'superseded'`/post-assessment-expired rules while failing closed on `'safety_recall'`.
4. Add `backend/app/authz/platform.py` (`CurrentPlatformAdministrator`), `backend/app/schemas/platform_admin.py`, and `backend/app/api/routes/platform_admin.py`.
5. Add minimal Admin UI tab/section (visible only when `GET /api/platform/admin/me` returns `is_admin: true`).

---

## 11. Test Matrix (Positive & Negative)

1. **Anonymous access:** `anon` rejected (`401` on API; `42501`/permission denied on direct RPC & tables).
2. **Ordinary authenticated user:** Cannot read draft/retired rules, cannot call admin endpoints (`403`), cannot execute admin RPCs (`42501`).
3. **Platform reviewer (non-admin):** Can read active rules and decide assessments, **cannot** create/edit/activate/retire rules (`403`/`42501`).
4. **Unprovisioned / revoked administrator:** `is_platform_administrator()` returns `false`; all admin actions return `403`/`42501`.
5. **Provisioned active administrator:** Can create draft, edit draft, validate, activate (with provenance + `effective_at`), retire (`superseded` vs `safety_recall`), and read `food_safety_rule_events`.
6. **Direct table access:** `authenticated` / `foodbridge_runtime` blocked from `INSERT`/`UPDATE`/`DELETE` on `food_safety_rules`, `food_safety_rule_events`, and `platform_administrators`.
7. **Search-path & privilege escalation:** Verify `prosecdef = true` and `proconfig` includes `search_path=pg_catalog, public, pg_temp` for all new `SECURITY DEFINER` functions.
8. **Invalid lifecycle transitions:** Cannot edit `active`/`retired` rule; cannot activate `retired` rule; cannot activate without `effective_at` or with `expires_at <= effective_at`; cannot pass assessment with `draft`/`retired`/expired/wrong-category rule.
9. **Concurrent activation/retirement:** Parallel activation/retirement calls serialize on `FOR UPDATE` without duplicate events or invalid state.
10. **Historical assessment integrity:** Retiring an active rule as `'superseded'` preserves previously passed published donations & allocations; retiring as `'safety_recall'` blocks discovery & new confirmations; confirmed hazards still cannot be waived.
11. **Regressions:** Cross-org isolation, Stage 4 eligibility, Stage 5 tracking, Stage 7A partial/release, Stage 7B matching, backend unit suite, frontend unit tests, `tsc`, and `vite build` all pass.

---

## 12. Rollback and Recovery Strategy

- **Migrations `0001`–`0017`:** Never modified.
- **Migration `0018` Rollback (in reverse dependency order):** Drop new RPCs → restore previous `is_donation_safety_passed(uuid)` definition from `0003` → drop `food_safety_rule_events` → drop added columns on `food_safety_rules` → drop `is_platform_administrator()` → drop `platform_administrators`.
- **Safe Recovery:** Because `food_safety_rules` and `food_safety_assessments` use `ON DELETE RESTRICT`, historical assessments cannot be silently orphaned.

---

## 13. Unresolved Decisions Requiring Explicit Owner Approval

1. **One-Admin vs. Two-Admin (Maker-Checker) Activation:** Should `activate_food_safety_rule` allow a single provisioned administrator to activate their own draft, or require `approved_by_user_id <> created_by_user_id` (which requires provisioning at least 2 active administrators)?
2. **Initial Administrator Provisioning:** Which specific Supabase Auth `user_id`(s) should the database operator provision into `public.platform_administrators` after Migration `0018` is applied?
3. **Initial FSSAI Baseline Rules:** Which exact food-category rules (e.g., `Cooked Meals`, `Packaged Food`, `Dairy`, `Bakery`, `Vegetarian`, `Non-Vegetarian`) and specific Gazette clauses should be authored as initial drafts once the admin workflow is live?
