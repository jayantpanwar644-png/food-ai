# FoodBridge AI — Stage 8: Current-State Verification and Operational Readiness Audit

**Audit Date:** 2026-12-30  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Supabase Project Ref:** `eklumezmhkegoszumjio`  
**Scope:** Read-only verification of live database, backend, frontend, FSSAI 2019 compliance mapping, security posture, test results, and browser E2E readiness. No code, migrations, or database records were modified.

---

## 1. Verified Current Architecture

- **Frontend:** React + TypeScript + Vite (`src/`), wired to Supabase Auth (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) and FastAPI (`VITE_API_BASE_URL`). No service-role key is present in `.env.local` or frontend code.
- **Backend:** Python FastAPI (`backend/app/`) using SQLAlchemy + `psycopg` with JWKS-based JWT verification (`SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`).
- **Database & Security:** Hosted Supabase PostgreSQL + PostGIS with **25 `public` base tables**, RLS enabled across application tables, and **17 applied migrations** (`20261227000001` through `20261229000017`).
- **Runtime Database Role:** `foodbridge_runtime` (`rolsuper = false`, `rolbypassrls = false`, `rolcreaterole = false`, `rolcreatedb = false`). Authenticated requests execute inside `transaction(identity)` using `SET LOCAL ROLE authenticated` with transaction-local JWT claims.
- **Private Storage:** Private Supabase Storage bucket `foodbridge-private-media` configured in `public.foodbridge_storage_config` (`singleton = true`, `SUPABASE_STORAGE_BUCKET` set). Images are decoded/sanitized with Pillow (`MAX_IMAGE_BYTES = 10 MiB`, `MAX_IMAGE_PIXELS = 25,000,000`, max 5 files per donation upload).

---

## 2. Completed Functionality (Verified)

1. **Authentication & Onboarding:**
   - Supabase Auth sign-up/login/recovery + callback parsing, duplicate `identities: []` detection, `POST /api/auth/sync-profile` (`public.users` idempotency), and `POST /api/organizations` with `onboarding_key` idempotency (migration `0012`).
   - `auth.users` has `0` triggers; `public.users` is populated on `POST /api/auth/sync-profile`, `POST /api/organizations`, or safety assessment calls.
2. **Organization & Platform Reviewer Governance:**
   - Organization memberships (`owner`, `admin`, `operator`, `viewer`), capabilities (`donor`, `recipient`), and capability verification workflow (`unsubmitted` → `submitted` → `needs_info` / `approved` / `rejected`).
   - Independent `public.platform_safety_reviewers` registry (`2` active reviewers in live DB) enforced via `public.is_platform_safety_reviewer()` and `CurrentPlatformReviewer`; reviewers cannot decide verifications for their own organizations.
   - **Daksh hotel** (`b398a707-e065-4bff-ab22-3fb4a616dcee`, `sonipat`, `donor` capability enabled) currently has verification history `needs_info` (2026-12-28) followed by `submitted` (2026-12-29), awaiting platform reviewer decision.
3. **Food Donations, Safety Assessments & Publishing:**
   - Draft creation (`donations`, `donation_private_details`), safety evidence submission (`POST /api/donations/{id}/safety-assessments`), platform reviewer decision (`review_food_safety_assessment`), and publishing (`POST /api/donations/{id}/publish`).
   - Currently in live DB: `2` donations (`draft`), `0` `food_safety_assessments`, `0` `food_safety_rules`.
4. **NGO Discovery, Requests, Allocation Eligibility & Confirmation:**
   - Eligibility snapshot (`POST /api/allocations/eligibility`), participant read (`GET /api/allocations/eligibility`), platform reviewer eligibility decision, partial/exclusive quantity accounting (`accept_donation_request`, `create_allocation_from_eligibility`, `confirm_allocation`, `release_allocation`) with row-level locking and concurrency protection.
5. **Pickup & Delivery Tracking:**
   - `get_participant_tracking_details` (migration `0016`) and `advance_tracking` enforce participant membership, `allocation_status = 'confirmed'` guard before advancing tracking, and proof media clean-scan enforcement.
6. **NGO Matching Engine:**
   - `GET /api/matches` and `POST /api/matches/recalculate` (migration `0017`) score eligible donations against NGO requirements with explicit match explanations and rejection reasons.

---

## 3. Actual Blockers (Live State)

1. **Zero `food_safety_rules` in Live Database (`0` active, `0` draft, `0` retired):**
   - `review_food_safety_assessment` and `is_donation_safety_passed()` require an active, non-expired, approved rule in `public.food_safety_rules` to pass a food safety assessment and publish a donation. With `0` rules present, no real donation can pass safety assessment or be published.
2. **External Email Delivery Blocked (No Custom SMTP / Verified Domain):**
   - Supabase built-in SMTP is rate-limited (`429 over_email_send_rate_limit`) and rejects unverified/example domains (`400 email_address_invalid` on `@example.com`). Fresh-browser signup confirmation links cannot be delivered end-to-end until a custom SMTP provider (e.g., Resend or Brevo) with a verified custom domain is configured in the Supabase Dashboard.
3. **Malware Scanning Not Configured (`scan_status = 'not_configured'`):**
   - `public.media` currently contains `1` record with `scan_status = 'not_configured'`. Fail-closed security blocks `GET /api/media/{id}/access` (`409 media_scan_not_clean`) and blocks `advance_tracking` proof attachments (`tracking_proof_not_authorized_or_clean`) until an external malware scanner updates `scan_status = 'clean'`.
4. **No Approved Recipient (NGO) Organization in Live DB:**
   - Live `organization_capabilities` has `donor: 3 (enabled)` and `recipient: 1 (enabled)`, while `organization_verifications` has `donor: approved (2), needs_info (1), submitted (1)` and **0 `recipient` verifications**. An NGO must be verified/approved before participating in live recipient workflows.
5. **Stubbed Dashboard/Notification/Public Impact Endpoints (`src/services/api.ts`):**
   - `notificationsApi.list()` returns `{ items: [], unread_count: 0 }`.
   - `publicApi.impactStats()` returns all `0`s.
   - `computeDonorStats()` and `computeNgoStats()` hardcode `unread_notifications: 0` and `monthly_trends: []`.

---

## 4. FSSAI Compliance Mapping (2019 Surplus Food Regulations)

Reference: *Food Safety and Standards (Recovery and Distribution of Surplus Food) Regulations, 2019* (Schedule-I handling/hygiene/segregation/timely distribution; Schedule-II 12-field record-keeping; enforced from Jan 1, 2021 alongside FSSAI 2011 Licensing/Registration).

| Regulatory Requirement (FSSAI 2019) | Existing DB Field / App Feature | Implemented? | Human Review / Additional Evidence Needed | Missing Capability |
| :--- | :--- | :--- | :--- | :--- |
| **FBO / Donor FSSAI Registration or License** (2011 Regs + 2019 anchor) | `organization_capabilities.fssai_license`, `organization_verifications` | **Yes** | Platform reviewer manually verifies license validity before approving `donor` capability. | Automated FSSAI FoSCoS API check (optional/not present). |
| **SFDO / NGO Registration & Capacity** (Schedule-I infrastructure: transport, storage, reheating) | `organization_capabilities.registration_number`, `focus_area`, `organization_verifications` | **Partial** | Reviewer checks `submission_note` and org details for `recipient` verification. | Structured SFDO transport/cold-chain/reheating capability fields. |
| **Prohibition on Unsafe Food & Safety Assessment** (Schedule-I) | `food_safety_rules`, `food_safety_assessments`, `review_food_safety_assessment` | **Schema/Code Yes; Live Data Blocked** | Platform reviewer decision required; **0 rules** currently in `food_safety_rules`. | Approved, domain-authored FSSAI rules inserted into `food_safety_rules`. |
| **Timely Distribution Before Expiry** (Schedule-I) | `donations.preparation_date`, `preparation_time`, `expiry_date`, `safe_consumption_deadline` | **Yes** | Reviewer checks shelf-life suitability during safety review. | None at schema level. |
| **Segregation of Unfit Food ("Food for Disposal")** (Schedule-I) | `donations.donation_status` (`cancelled` / rejected assessments) | **Partial** | Operational physical segregation cannot be enforced by software alone. | Explicit disposal/rejection disposition logging field if needed for audit. |
| **Personnel Hygiene & FoSTaC Training** (Schedule-I) | `tracking_records` (`volunteer_name`, `volunteer_phone`), `submission_note` | **No (Dedicated Field)** | Human review/attestation required. | Dedicated food-handler hygiene/FoSTaC training attestation field. |
| **Schedule-II Record #1–2:** Donor & SFDO Name and Address | `organizations.name`, `organizations.address`, `donation_private_details.complete_address` | **Yes** | Exposed to participants once allocation is `confirmed`/`completed` via `get_participant_tracking_details`. | None. |
| **Schedule-II Record #3–4 & #6–8:** Donation Date, Food Name, Prep/Mfg Date, Expiry/Use-By, Quantity Donated | `donations.created_at`, `food_name`, `preparation_date`, `expiry_date`, `safe_consumption_deadline`, `available_quantity_kg` | **Yes** | Donor-supplied at creation; validated on backend. | **Batch / Lot number** (Schedule-II #5) is not a dedicated column on `donations`. |
| **Schedule-II Record #9:** Temperature of Food at Handover | `donations.food_condition`, `storage_condition`, `food_safety_assessments.evidence` (JSONB) | **Partial** | Can be recorded in `evidence` JSONB or notes, not a dedicated numeric handover-temperature column. | Dedicated `handover_temperature_c` field at pickup/tracking handover. |
| **Schedule-II Record #10–12:** Quantity Distributed, Distribution Location, Date of Distribution | `donation_allocations.allocated_quantity_kg`, `tracking_records` / `tracking_events` (`occurred_at`, `notes`) | **Partial** | Quantity & completion timestamp captured; distribution area is free-text `notes` or NGO org city/address. | Structured `distributed_quantity_kg` and `distribution_location` fields on completion. |

---

## 5. Security Findings (Verified)

1. **RLS & Least Privilege Preserved:** `foodbridge_runtime` has `rolsuper = false`, `rolbypassrls = false`. All authenticated requests run with `SET LOCAL ROLE authenticated` and transaction-local JWT claims.
2. **Malware Scanning Fail-Closed:** `GET /api/media/{id}/access` enforces `scan_status == "clean"` (`409 media_scan_not_clean` otherwise), and `advance_tracking` rejects uncleaned proof media (`tracking_proof_not_authorized_or_clean`).
3. **Contact & Address Privacy in Tracking:** `get_participant_tracking_details` (migration `0016`) returns `donor_address`, `donor_phone`, `ngo_address`, and `ngo_phone` **only** when `can_read_allocation(p_allocation_id)` is true **and** `a.allocation_status IN ('confirmed', 'completed')` (returning `NULL` for unconfirmed/reserved/released allocations). Exact coordinates are never exposed to non-reviewers.
4. **Reviewer Isolation:** `CurrentPlatformReviewer` checks `public.is_platform_safety_reviewer()` in DB (`platform_safety_reviewers`), independent of JWT metadata and org memberships, and blocks self-review on own organizations.
5. **No Secret Exposure:** `.env.local` contains only `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`.

---

## 6. Test Results

| Check | Scope / Command | Result | Skipped / Notes |
| :--- | :--- | :--- | :--- |
| **Backend Compile & Unit Suite** | `python -m compileall -q app tests; python -m unittest discover -s tests -v` | **36 passed, 0 failed** | **11 skipped** (`SUPABASE_TEST_*` integration env vars unset; live DB tested via `scratch/` suites below) |
| **Frontend Unit Tests** | `node --test src/lib/authHelpers.test.mjs src/lib/verificationHistory.test.mjs` | **10 / 10 passed** | `0` skipped |
| **TypeScript & Production Build** | `npx tsc --noEmit` & `npm run build` (`tsc -b && vite build`) | **Passed** (`18.16s`) | Built `dist/assets/index-D6877Gpp.js` (`1,402.95 kB`) |
| **Live Auth & Onboarding (`verify_auth_onboarding.py`)** | Ephemeral Donor & NGO JWTs, `/api/auth/sync-profile`, `/api/organizations`, cross-org isolation | **4 / 4 assertions passed** | Run against live FastAPI + Supabase (`task-1829`) |
| **Live Regressions (`verify_live_workflow.py`, `verify_stage4_eligibility.py`, `verify_stage5_tracking.py`, `verify_stage7a_allocation.py`, `verify_stage7b_matching.py`)** | Reviewer RBAC, verification, Stage 4 eligibility/concurrency, Stage 5 tracking, Stage 7A partial/release, Stage 7B matching | **All passed** (`12/12` + Stages 4, 5, 7A, 7B) | Run against live FastAPI + Supabase (`task-1834`); zero code/DB changes since |
| **Fresh-Browser Auth E2E** | Live Chrome isolated contexts on `http://localhost:5173` | **BLOCKED (email delivery)** | `400 email_address_invalid` (`@example.com`), `429 over_email_send_rate_limit` (built-in SMTP) |

---

## 7. Browser E2E Readiness

Can we run a complete **fresh-browser** E2E workflow (verified donor → safety assessment → platform reviewer → eligible NGO → allocation → confirmation → pickup → completion) today?

**No — Blocked by 4 specific operational prerequisites (not code bugs):**
1. **No Custom SMTP / Verified Domain:** Fresh browser signups cannot receive confirmation links in a separate browser context due to Supabase built-in SMTP rate limits (`429`) and domain restrictions.
2. **Zero Active `food_safety_rules`:** A real donation cannot pass `review_food_safety_assessment` or `publish_donation` without at least one active, approved rule in `public.food_safety_rules`.
3. **No Approved `recipient` (NGO) Organization:** Live DB has `0` approved `recipient` verifications; an NGO org must submit verification and be approved by a platform reviewer.
4. **Malware Scanning `not_configured`:** Tracking completion *without* proof works, but any workflow attaching image proofs (`tracking_proof`) is fail-closed until malware scanning marks uploads `clean`.

*(Note: Using pre-confirmed/isolated API test fixtures bypasses #1, and #2/#3 are data/configuration prerequisites rather than missing application code.)*

---

## 8. Recommended Next Three Implementation Tasks (Priority Order)

1. **Task 1 (Highest Priority — Unblocks Donation Publishing & Full E2E): Food Safety Rules Administration & FSSAI Baseline Seed**
   - Build a minimal Platform Reviewer / Admin endpoint + UI (or documented governed workflow) to create, approve, and activate `food_safety_rules` grounded in **FSSAI 2019 Surplus Food Regulations**, and load initial reviewed FSSAI-aligned rules so donations can pass assessment and publish.
2. **Task 2 (Unblocks Live Browser Signup & Onboarding): Configure Custom SMTP + Verified Domain in Supabase Auth**
   - Configure Resend (free tier: 3,000/mo, 100/day) or Brevo (300/day) with SPF/DKIM/DMARC DNS records in Supabase Dashboard → Authentication → SMTP Settings, then verify fresh NGO & Donor browser signups end-to-end.
3. **Task 3 (Closes Stubs & Audit Gaps): Real Dashboard Trends, Notifications, Public Impact Stats & FSSAI Schedule-II Fields**
   - Replace `notificationsApi`, `publicApi.impactStats`, and `monthly_trends: []` stubs in `src/services/api.ts` with real backend queries, and add optional FSSAI Schedule-II fields (`batch_lot_number`, `handover_temperature_c`, `distributed_quantity_kg`, `distribution_location`) plus malware-scanner integration when ready.
