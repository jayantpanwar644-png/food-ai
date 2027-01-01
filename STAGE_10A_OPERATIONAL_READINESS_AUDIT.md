# FoodBridge AI — Stage 10A: Operational Readiness Audit

**Date:** 2026-12-30  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Linked Supabase Project:** `eklumezmhkegoszumjio`  
**Live DB State (Verified Read-Only):** `migrations: 19` (`0001`–`0019`), `admins: 0`, `rules: 0`, `rule_events: 0`, `recall_responses: 0`, `active reviewers: 2`, `verifications: donor (approved=2, needs_info=1, submitted=1), recipient (0)`, `media: 1 (not_configured, withdrawn)`, `bucket: foodbridge-private-media`.

---

## Blocker 1 — Zero Platform Administrators (`admins = 0`)
- **Root Cause:** `public.platform_administrators` is intentionally empty after Migration `0018`; operator provisioning is required and no client-facing provisioning endpoint exists.
- **Current Implementation:** `platform_administrators`, `is_platform_administrator()`, `food_safety_rule_events`, two-admin maker-checker RPCs (`0018`–`0019`), `/api/platform/admin/*`, and `/platform/admin/food-safety-rules` are implemented and verified.
- **Missing Functionality:** Provisioning of two distinct trusted Supabase Auth `user_id`s by a DB operator.
- **Security Impact:** Prevents unauthorized rule creation/activation; blocks any rule authoring until two distinct humans are provisioned.
- **₹0/month Solution:** Use existing Supabase Auth accounts + SQL `INSERT INTO public.platform_administrators` per [STAGE_10B_PLATFORM_ADMIN_BOOTSTRAP_RUNBOOK.md](file:///C:/Users/Deepak%20Panchal/Documents/food-ai/STAGE_10B_PLATFORM_ADMIN_BOOTSTRAP_RUNBOOK.md).
- **Required Code/Migration Changes:** None.
- **Verification Criteria:** Both provisioned admins see `{"is_admin": true}` on `GET /api/platform/admin/me`; Admin 1 creates a draft and fails self-activation (`403`); Admin 2 activates it (`200`).

## Blocker 2 — Zero Food-Safety Rules (`rules = 0`)
- **Root Cause:** No FSSAI rules have been authored or activated yet.
- **Current Implementation:** `review_food_safety_assessment` and `publish_donation` require an `active`, non-expired, category-applicable rule in `public.food_safety_rules`.
- **Missing Functionality:** Domain/legal review and maker-checker activation of FSSAI 2019 draft rules.
- **Security Impact:** Fail-closed: no donation can be published without an approved rule.
- **₹0/month Solution:** Provision two admins (10B), author the drafts from [STAGE_9F_FSSAI_RULE_MAPPING_AND_DRAFT_CATALOG.md](file:///C:/Users/Deepak%20Panchal/Documents/food-ai/STAGE_9F_FSSAI_RULE_MAPPING_AND_DRAFT_CATALOG.md), and activate after legal/food-safety sign-off.
- **Required Code/Migration Changes:** None.
- **Verification Criteria:** Active rule visible to reviewers; reviewer passes a test donation; donor publishes; draft/expired/recalled rules cannot pass.

## Blocker 3 — Zero Approved Recipient NGOs (`recipient verifications = 0`)
- **Root Cause:** No genuine NGO has submitted `recipient` verification and been approved by a platform reviewer.
- **Current Implementation:** `has_verified_organization_capability(org_id, 'recipient')` gates NGO discovery, matching (`list_organization_matches`), eligibility, requests, and allocations.
- **Missing Functionality:** Genuine NGO registration/licensing evidence submission and reviewer approval.
- **Security Impact:** Fail-closed: matching engine returns `0` eligible NGOs.
- **₹0/month Solution:** Onboard a real NGO via `/profile` (`recipient` capability + `registration_number` + `submission_note`) and have an active reviewer approve via `/platform/reviews`.
- **Required Code/Migration Changes:** None required for basic onboarding; optional future fields for SFDO cold-chain/reheating infrastructure.
- **Verification Criteria:** Approved NGO discovers published donations and matches in `GET /api/matches`.

## Blocker 4 — General Email Confirmation Delivery Not Production-Verified
- **Root Cause:** No verified custom sending domain is configured in Supabase Auth Custom SMTP; Supabase's built-in SMTP is rate-limited (`429 over_email_send_rate_limit`) and test senders only deliver to the account owner's own address.
- **Current Implementation:** Frontend `AuthContext`, `RegisterPage`, `LoginPage` (with 60s resend cooldown), `identities: []` duplicate detection, and `/api/auth/sync-profile` are implemented.
- **Missing Functionality:** Verified custom domain DNS (SPF/DKIM/DMARC) + Custom SMTP credentials in Supabase Dashboard.
- **Security Impact:** Email confirmation cannot be bypassed; new arbitrary users cannot confirm accounts until Custom SMTP is configured.
- **₹0/month Solution:** Resend free tier (3,000/month, 100/day) or Brevo free tier (300/day) using a domain the owner controls.
- **Required Code/Migration Changes:** None.
- **Verification Criteria:** Fresh Donor and fresh NGO signups receive confirmation emails in separate browser contexts and complete `/login` + onboarding.

## Blocker 5 — Private Media Malware Scanning (`scan_status = not_configured`)
- **Root Cause:** No external malware scanner is connected to transition `public.media.scan_status` from `'not_configured'` to `'clean'` or `'rejected'`.
- **Current Implementation:** Pillow re-encoding + EXIF stripping + `10 MiB`/`25 MP` operational guards run on upload; `GET /api/media/{id}/access` (`409 media_scan_not_clean`) and `advance_tracking` proof attachments remain fail-closed.
- **Missing Functionality:** Dedicated scanning worker/service that scans private objects and updates `scan_status`.
- **Security Impact:** Fail-closed: unscanned images cannot be read or attached as tracking proofs.
- **₹0/month Solution:** Local/on-prem ClamAV (`clamd`) or VirusTotal/isolated scanner worker design documented in [STAGE_10F_MEDIA_SCANNING_DESIGN.md](file:///C:/Users/Deepak%20Panchal/Documents/food-ai/STAGE_10F_MEDIA_SCANNING_DESIGN.md).
- **Required Code/Migration Changes:** Future forward migration + scanner worker when ready to deploy.
- **Verification Criteria:** Clean upload transitions to `'clean'` and becomes readable; EICAR test file transitions to `'rejected'` and stays blocked.
