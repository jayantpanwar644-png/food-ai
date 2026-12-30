# FoodBridge AI — Stage 6: Full-System Integration Audit

**Audit Date:** 2026-12-29  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Supabase Project:** `eklumezmhkegoszumjio` (`Food-BridgeAI`)  
**Scope:** Read-only full-system integration audit across Stages 1–5 (Authentication, Donor, NGO, Platform Reviewer, Dashboard/Notifications, Database/Security, Deployment Readiness).

---

## 1. Fully Implemented and Verified Functionality

| Area | Verified Evidence (Code & Live DB/API) |
|---|---|
| **Supabase Auth & JWT Verification** | `verify_supabase_access_token()` (`backend/app/core/security.py`), `get_current_identity()` (`backend/app/api/dependencies.py`), `_load_backend_dotenv()` (`backend/app/main.py`), single-flight `refreshAccessTokenOnce()` + `TOKEN_REFRESHED` loop guard (`src/services/api.ts`, `src/context/AuthContext.tsx`). Backend unit tests (`test_auth.py`) and frontend `authHelpers.test.mjs` (7/7) pass. |
| **Organization Onboarding & Multi-Cycle Verification** | `POST /api/organizations` (idempotent `onboarding_key` via migration `0012`), `POST/GET /api/organizations/{id}/capabilities/{cap}/verifications`, `GET /api/platform/reviews/me`, `GET /api/platform/reviews/organization-verifications`, `GET /api/platform/reviews/organizations/{id}/capabilities/{cap}/verifications`, `PATCH /api/platform/reviews/organization-verifications/{id}` (`0013`). `VerificationHistoryTimeline.tsx` + `verificationHistory.test.mjs` (2/2) + live `verify_multi_cycle_history.py` passed. |
| **Food Donation Creation, Safety Submission & Reviewer Decision** | `POST /api/donations`, `POST /api/donations/{id}/safety-assessments`, `GET /api/platform/reviews/food-safety-rules`, `GET /api/platform/reviews/food-safety-assessments`, `GET /api/platform/reviews/food-safety-assessments/{id}`, `POST /api/platform/reviews/food-safety-assessments/{id}/decision`, `POST /api/donations/{id}/publish`. Live `verify_stage1_safety.py` passed (including `409 safety_review_required` before pass, `403 confirmed_hazard_cannot_be_waived`, and `200 available` after pass). |
| **Allocation Eligibility, Concurrency & Confirmation** | Migrations `0014` & `0015` (`public.list_participant_allocation_eligibility`), `GET /api/allocations/eligibility`, `POST /api/allocations/eligibility`, `GET /api/platform/reviews/allocation-eligibility/{id}/history`, `POST /api/requests/{id}/accept`, `POST /api/allocations/{id}/confirm`. Live `verify_stage4_eligibility.py` passed (including cross-org isolation, stale `donation_version` rejection, and 2-thread concurrency returning `[201, 409]`). |
| **Pickup & Delivery Tracking (Stage 5)** | Migration `0016` (`public.get_participant_tracking_details`), `GET /api/allocations/{id}/tracking`, `POST /api/allocations/{id}/tracking/events`, `TrackingPage.tsx` state guards (`allocation_status === 'confirmed'`). Live `verify_stage5_tracking.py` passed (reserved `409`, out-of-order `409`, unscanned proof `403`, full 5-stage sequence `201`). |
| **Least-Privilege Runtime Role & RLS** | Live DB check confirmed `foodbridge_runtime` has `rolbypassrls = False`, `0` owned tables in `public`, and `SET LOCAL ROLE authenticated` + `set_config(..., true)` per transaction (`backend/app/services/database.py`). |
| **Database Connection Pool & Dashboard Deduplication** | `backend/app/services/database.py` (`pool_size=4, max_overflow=2, pool_timeout=10`) and deduplicated `DonorDashboardPage.tsx` / `NGODashboardPage.tsx` (`dashboardApi.computeDonorStats` / `computeNgoStats`) verified with 9/9 + 3/3 concurrent `200` responses. |

---

## 2. Implemented but Not Browser-Tested Functionality

The following workflows are wired end-to-end in React, FastAPI, and PostgreSQL and verified via API/DB tests or build checks, **but have not been executed in a live interactive browser session**:

1. **Full Donor -> Reviewer -> NGO -> Allocation -> Tracking UI click-through** across `DonateFoodPage.tsx`, `DonationDetailsPage.tsx`, `ReviewerDashboardPage.tsx`, `NGODashboardPage.tsx`, `DonorDashboardPage.tsx`, and `TrackingPage.tsx`.
2. **NGO Food Requirements UI** (`src/pages/NGORequirementsPage.tsx` -> `POST/GET/PATCH /api/requirements`, `POST /api/requirements/{id}/close`).
3. **Password Recovery & Email Confirmation Callback Flow** in a real browser (`/login` -> recovery link -> `ResetPassword`).
4. **Live Browser Image Upload UI** (`DonateFoodPage.tsx` -> `POST /api/donations/{id}/images`).

---

## 3. Incomplete Functionality

1. **Automated Matching (`matchesApi` / `src/pages/MatchesPage.tsx`)**:
   - `matchesApi.list()` returns `[]` and `matchesApi.recalculate()` returns a static disabled notice (`src/services/api.ts`). There are no backend `/api/matches` routes.
2. **Notifications (`notificationsApi` / `src/pages/NotificationsPage.tsx`)**:
   - `notificationsApi.list()` returns `{ items: [], unread_count: 0 }`; `markRead` / `markAllRead` are no-ops (`src/services/api.ts`). `unread_notifications` on both dashboards is always `0`.
3. **Public Impact Stats (`publicApi.impactStats` / `src/pages/LandingPage.tsx`)**:
   - Returns all zeros (`0`) in `src/services/api.ts` because no public unauthenticated impact endpoint exists on the backend.
4. **Dashboard Monthly Trends**:
   - `monthly_trends` in `dashboardApi.computeDonorStats` and `computeNgoStats` (`src/services/api.ts`) is hardcoded to `[]`.
5. **Partial Request Quantity & Allocation Release UI**:
   - `NGODashboardPage.tsx` and `DonationDetailsPage.tsx` always request `donation.remaining_quantity_kg` (no user input for partial quantity).
   - `DonorDashboardPage.tsx` has no UI button for `allocationsApi.release(id, reason)` (`POST /api/allocations/{id}/release`), and `DonationDetailsPage.tsx` has no UI for `donationsApi.update()` (`PATCH /api/donations/{id}`).
6. **Malware Scanning (`public.media.scan_status`)**:
   - No antivirus/malware scanner is integrated; `scan_status` stays `'not_configured'`, keeping uploaded images unreadable via signed URLs and unusable as tracking proof.
7. **Food Safety Rules Administration UI**:
   - No backend `POST`/`PATCH` endpoints or UI exist for creating/activating `public.food_safety_rules`; rules must be configured by a DB administrator using `docs/FOOD_SAFETY_RULE_ADMIN_TEMPLATE.sql`.

---

## 4. Broken Functionality

- **No confirmed broken endpoints or build failures** in the implemented Stages 1–5 scope (all 36 active backend unit tests, 9 frontend unit tests, `npx tsc --noEmit`, `npm run build`, and live Stage 1/4/5 Supabase tests passed).
- **Operational runtime dependency**: Currently `public.food_safety_rules` has **0 active rows** in `eklumezmhkegoszumjio`, so **any real attempt in the UI to pass a food-safety assessment (`POST /api/platform/reviews/food-safety-assessments/{id}/decision` with `outcome = 'passed'`) will fail with `409 state_invariant_conflict` (`no_approved_applicable_safety_rule`)** until at least one legitimate rule is activated.

---

## 5. Security and Privacy Concerns

1. **Email Rate Limits & Unverified Sending Domain (Confirmed Risk)**:
   - Supabase's built-in email provider enforces strict `over_email_send_rate_limit` limits for signup confirmation and password recovery. A custom SMTP provider with a verified sending domain is required for public/production traffic.
2. **Malware Scanning Fail-Closed (Intentional Security Control, Incomplete Feature)**:
   - Private media uploads work, but `scan_status` remains `'not_configured'`. Do **not** bypass `scan_status = 'clean'` in `can_access_storage_object` or `advance_tracking`.
3. **Private Coordinate & Contact Isolation (Verified Intact)**:
   - `src/` contains zero `SERVICE_ROLE`, `SUPABASE_DB_URL`, or `SUPABASE_MIGRATION_DB_URL` references.
   - `GET /api/allocations/eligibility` (`0015`) omits exact coordinates and reviewer IDs.
   - `GET /api/allocations/{id}/tracking` (`0016`) omits exact coordinates and reveals `donor_address` / `donor_phone` / `ngo_address` / `ngo_phone` only when `allocation_status IN ('confirmed', 'completed')`.
4. **Reviewer Authority Isolation (Verified Intact)**:
   - Live DB has `2` active rows in `public.platform_safety_reviewers`. Reviewers remain blocked (`42501`) from deciding verifications for their own submissions or organizations they belong to (`0013`), and cannot waive `confirmed_hazard = true`.

---

## 6. Database and Infrastructure Concerns

1. **Unconfigured `food_safety_rules` (`active_rules = 0`)**:
   - Blocks real donations from being published.
2. **11 Skipped Integration Tests in `backend/tests/`**:
   - `test_phase_c_supabase_integration.py` (1) and `test_supabase_rls_integration.py` (10) skip when `SUPABASE_TEST_*` JWT fixtures are unset. Live verification currently relies on the scratch scripts (`verify_live_workflow.py`, `verify_multi_cycle_history.py`, `verify_stage1_safety.py`, `verify_stage4_eligibility.py`, `verify_stage5_tracking.py`).
3. **No Automated Backup / PITR Verification**:
   - Supabase free-tier projects do not include Point-in-Time Recovery (PITR) by default; backup/restore procedures for `eklumezmhkegoszumjio` are manual (`pg_dump`).
4. **Environment Example Completeness**:
   - Root `.env.example` only lists `VITE_API_BASE_URL=http://localhost:8000/api` and omits `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; there is no `backend/.env.example` documenting `SUPABASE_DB_URL`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_STORAGE_BUCKET`, and `CORS_ORIGINS`.

---

## 7. Production Blockers

1. **Zero active `public.food_safety_rules` records** (must be populated from authoritative FSSAI/food-safety documentation via `docs/FOOD_SAFETY_RULE_ADMIN_TEMPLATE.sql`).
2. **Custom SMTP with verified domain** not yet configured in Supabase Auth (built-in email hits `over_email_send_rate_limit`).
3. **Malware scanning unconfigured** (`scan_status = 'not_configured'`), blocking image viewing and tracking proof attachments.
4. **CORS & Production Environment Configuration**: `backend/app/main.py` defaults `CORS_ORIGINS` to `http://localhost:5173,http://127.0.0.1:5173`; production deployment must set `CORS_ORIGINS`, `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY` to actual production origins, and run `uvicorn` from `backend/`.
5. **No live browser E2E verification run yet** for the full Donor -> Reviewer -> NGO -> Allocation -> Tracking journey.

---

## 8. Recommended Implementation Order (Stage 6+)

1. **Operational Prerequisite (Admin SQL)**: Populate and apply authoritative FSSAI rules via `docs/FOOD_SAFETY_RULE_ADMIN_TEMPLATE.sql` in Supabase SQL Editor.
2. **Full Browser E2E Verification**: Start `uvicorn` (`cd backend; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`) and Vite (`npm run dev`), then execute the complete Donor -> Reviewer -> NGO -> Allocation -> Tracking browser walkthrough.
3. **Small UX Completions (Optional before demo)**:
   - Add partial request quantity input on `NGODashboardPage.tsx` / `DonationDetailsPage.tsx` and **Release Allocation** button on `DonorDashboardPage.tsx`.
   - Add `backend/.env.example` and complete root `.env.example` (no secrets).
4. **Production Hardening (Before public launch)**:
   - Configure verified-domain custom SMTP in Supabase Auth.
   - Integrate a malware scanner so `media.scan_status` transitions to `'clean'` legitimately.
   - Implement real backend endpoints for `notificationsApi` and `publicApi.impactStats` (or keep them clearly scoped/disabled).
