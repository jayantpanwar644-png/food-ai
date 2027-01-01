# FoodBridge AI — Stage 9G: Migration 0019 Security and Recall Design

**Date:** 2026-12-30  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Proposed Migration:** `20261230000019_safety_recall_tracking_and_event_rls.sql`  
**Status:** **Proposed Locally — NOT Applied to Live Database** (awaiting explicit approval)

---

## 1. Exact Objects Changed / Added

1. **RLS Policy & RPC on `public.food_safety_rule_events`:**
   - Drops `food_safety_rule_events_admin_or_reviewer_read`.
   - Creates `food_safety_rule_events_admin_read` (`FOR SELECT TO authenticated USING (public.is_platform_administrator())`).
   - Replaces `public.list_food_safety_rule_events(uuid, integer)` to require `public.is_platform_administrator()` only (`42501 platform_administrator_required`).
2. **New Helper Function:**
   - `public.donation_has_active_safety_recall(p_donation_id uuid) RETURNS boolean` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public, pg_temp`, `REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated`).
3. **Updated Tracking Function:**
   - `public.advance_tracking(uuid, text, text, text, text, uuid) RETURNS public.tracking_records` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public, pg_temp`).
4. **New Immutable Table & Trigger:**
   - `public.allocation_recall_responses` (RLS enabled, `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT SELECT TO authenticated`), `allocation_recall_responses_scoped_read` policy, and `trg_allocation_recall_responses_immutable` (`BEFORE UPDATE OR DELETE`).
5. **New Recall-Response RPC:**
   - `public.record_allocation_recall_response(p_allocation_id uuid, p_action_type text, p_reason text) RETURNS public.allocation_recall_responses`.

---

## 2. Recall Identification & Determinism

- `donation_has_active_safety_recall` and `advance_tracking` evaluate the latest **decided** assessment (`outcome IN ('passed', 'rejected') ORDER BY assessed_at DESC, id DESC LIMIT 1`).
- Submitting a new `'submission'` (`'human_review'`) row cannot bypass an active `safety_recall`; only a new reviewer decision under an active non-recalled rule (or lack of recall) changes the latest decided assessment.
- Missing assessments return `false` for `is_donation_safety_passed` (fail-closed).

---

## 3. Transaction & Locking Strategy (Deadlock-Free)

- `retire_food_safety_rule` (`0018`) locks `public.food_safety_rules` (`FOR UPDATE`).
- `advance_tracking` (`0019`) and `record_allocation_recall_response` (`0019`) lock `donation_allocations` (`FOR UPDATE`) → `donations` (`FOR UPDATE`) → `tracking_records` (`FOR UPDATE`) → referenced `food_safety_rules` (`FOR SHARE`).
- Because `retire_food_safety_rule` never locks `donations` or `donation_allocations`, there is **no lock-order cycle** (zero deadlock risk), and `FOR SHARE` guarantees `advance_tracking` serializes with any concurrent `retire_food_safety_rule(..., 'safety_recall', ...)`.

---

## 4. Recall-Response Behavior by Allocation State

| Allocation / Tracking State | Normal Tracking (`advance_tracking`) | Confirmation (`confirm_allocation`) | Recall-Response (`record_allocation_recall_response`) |
| :--- | :--- | :--- | :--- |
| **`reserved` (`Donation Accepted`)** | Blocked (`allocation_must_be_confirmed_before_tracking`) | Blocked (`allocation_no_longer_eligible`) | `release_allocation` or `quarantined`/`returned_to_donor`/`disposal_reported` safely releases to `'released'` without reopening recalled donation to `'available'`. |
| **`confirmed` (`Donation Accepted` / `Pickup Scheduled`)** | **Blocked** (`55000 safety_recall_hold_active`) | N/A | `quarantined`/`returned_to_donor`/`disposal_reported` transitions allocation to `'released'` and logs immutable audit row without faking pickup/delivery. |
| **`confirmed` (`Food Collected` / `Food Delivered`)** | **Blocked** (`55000 safety_recall_hold_active`) | N/A | Preserves allocation & tracking state; logs immutable `allocation_recall_responses` incident/quarantine/return/disposal record. |
| **`completed` (`Donation Completed`)** | Blocked (`invalid_tracking_transition`) | N/A | Historical tracking & allocation remain untouched; allows `incident_logged` / `recall_hold_acknowledged` audit logging. |

---

## 5. Forward-Recovery Strategy

- If a defect is found after applying `0019`, author forward-only `0020` (never modify `0001`–`0019`). Test rollback script `0019_safety_recall_tracking_and_event_rls.down.sql` is provided for disposable test environments only.
