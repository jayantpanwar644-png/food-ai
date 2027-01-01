# FoodBridge AI — Stage 11A: Functionality Gap Audit

**Date:** 2026-12-30  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Scope:** Application-level functional gaps across `src/services/api.ts`, frontend dashboards, notifications, public impact stats, and backend API routes.

---

## 1. Verified Implemented Functionality
- **Auth & Organization Governance:** Supabase Auth + `/api/auth/identity`, `/api/auth/sync-profile`, `/api/organizations`, capability verification & multi-cycle reviewer history (`/platform/reviews`).
- **Core Food Platform:** Donations, safety evidence & assessments, publishing, NGO requirements, requests, allocation eligibility & confirmation, partial/exclusive allocation & release, NGO matching (`GET /api/matches`), recall-aware tracking (`advance_tracking`), and immutable `allocation_recall_responses` (`GET/POST /api/allocations/{id}/recall-responses`).
- **Platform Admin Governance:** `/api/platform/admin/*` and `/platform/admin/food-safety-rules` with two-admin maker-checker enforcement.

## 2. Incomplete / Placeholder Functionality Found
1. **`notificationsApi` (`src/services/api.ts:696-704`) — Stubbed:**
   - `notificationsApi.list()` returns `{ items: [], unread_count: 0 }`; `markRead` and `markAllRead` are no-ops.
   - `NotificationsPage.tsx` and `AuthContext.tsx` (`refreshUnreadCount`) are already wired to `notificationsApi`, and `DonorDashboardPage.tsx` / `NGODashboardPage.tsx` display `unread_notifications` (currently hardcoded `0`).
   - **Database State:** No `notifications` or `notification_read_receipts` table exists in migrations `0001`–`0019`, though trusted event tables (`donation_request_events`, `donation_allocation_events`, `tracking_events`, `allocation_recall_responses`, `organization_verifications`, `food_safety_assessments`, `food_safety_rule_events`) already exist under RLS.
2. **`publicApi.impactStats` (`src/services/api.ts:706-716`) — Stubbed:**
   - Returns all `0`s (`total_food_saved_kg: 0`, `total_meals_served: 0`, etc.), which `LandingPage.tsx` (`HeroSection`, `ImpactSection`) renders directly.
   - **Missing Backend Endpoint:** No `GET /api/public/impact-stats` endpoint exists, and anonymous `anon` role cannot query `donations` or `organizations` directly due to `TO authenticated` RLS policies.
3. **`monthly_trends` (`src/services/api.ts:643, 669`) — Hardcoded Empty Array:**
   - `computeDonorStats()` and `computeNgoStats()` hardcode `monthly_trends: []`, even though `DonorDashboardPage.tsx` (`<BarChart data={stats.monthly_trends}>`) and `NGODashboardPage.tsx` already render it.

## 3. Privacy & Security Risks to Prevent During Stage 11
- **Notifications:** Must never expose donor/NGO private addresses, phone numbers, coordinates, or cross-organization events; must never authorize actions.
- **Public Impact Stats:** Must return only aggregate counts/kg totals via a strictly scoped `SECURITY DEFINER` function (excluding recalled, rejected, and released allocations; never double-counting partial allocations or exposing small-group/individual org details).
- **Monthly Trends:** Must distinguish donated vs. allocated vs. completed/delivered quantities and exclude recalled/released records.
