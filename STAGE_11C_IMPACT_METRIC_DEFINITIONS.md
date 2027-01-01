# FoodBridge AI — Stage 11C: Impact Metric Definitions

**Date:** 2026-12-30  
**Scope:** Public Impact Statistics (`GET /api/public/impact-stats`) and Authenticated Dashboard `monthly_trends`.

---

## 1. Authoritative Metric Definitions

1. **`total_food_saved_kg` (Successfully Completed/Delivered Food Only):**
   - Sum of `donation_allocations.allocated_quantity_kg` **only** where `allocation_status = 'completed'`, excluding any donation whose latest decided assessment has `retirement_type = 'safety_recall'` or `outcome = 'rejected'`.
   - **Never** counts `'reserved'`, `'confirmed'` (in-transit), or `'released'` allocations, and never double-counts partial allocations because each row in `donation_allocations` represents a distinct allocated slice (`SUM(allocated_quantity_kg) <= donations.available_quantity_kg`).
2. **`total_meals_served`:**
   - Sum of proportional/completed `donations.estimated_people_served` for donations that have at least one `'completed'` allocation and no active `'safety_recall'` (capped so partial allocations never exceed `donations.estimated_people_served`: `SUM(ROUND(d.estimated_people_served * (completed_kg / d.available_quantity_kg)))`).
3. **`total_donations_count`:**
   - Count of non-cancelled, non-recalled `donations` (`donation_status <> 'cancelled'`).
4. **`completed_donations_count`:**
   - Count of distinct `donations` with `donation_status = 'closed'` and at least one `'completed'` allocation (no active `'safety_recall'`).
5. **`active_donors_count` & `active_ngos_count`:**
   - Count of distinct non-deleted organizations with an `'approved'` latest verification for `'donor'` or `'recipient'` respectively.
6. **`successful_matches_count`:**
   - Count of `donation_allocations` with `allocation_status IN ('confirmed', 'completed')` and no active `'safety_recall'`.

---

## 2. Monthly Trends (`monthly_trends`)

- **Timezone & Grouping:** `UTC` calendar month formatted as `YYYY-MM` (using `COALESCE(a.completed_at, d.created_at)` for completed/delivered vs. donation created date — specifically `created_at` for donated quantity and `completed_at` for completed allocations, sorted chronologically).
- **Incomplete Months:** Only months with actual non-recalled records are returned; missing months are **never** fabricated.
- **Exclusions:** `released` allocations, `cancelled` donations, `rejected` assessments, and `safety_recall` donations are excluded from positive impact totals.
- **Privacy:** Public endpoint returns **only** aggregate integers/decimals (no organization names, IDs, coordinates, addresses, phone numbers, or per-city small-group breakdowns).
