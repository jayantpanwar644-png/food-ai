# FoodBridge AI — Stage 11D: Notification and Email Policy

**Date:** 2026-12-30  
**Linked Project:** `eklumezmhkegoszumjio`

---

## 1. Separation of In-App Notifications vs. External Email

- **In-App Notifications (Primary Operational Channel):** Driven strictly by trusted backend/database events (`donation_request_events`, `donation_allocation_events`, `tracking_events`, `allocation_recall_responses`, `organization_verifications`, `food_safety_assessments`, `food_safety_rule_events`). Independent of external email availability; never blocks or depends on SMTP delivery.
- **External Email (Auth Only Currently):** Reserved for Supabase Auth account verification, password recovery, and critical account notices. Resend's `onboarding@resend.dev` test sender is restricted to the account owner's own address and must **not** be treated as production delivery for arbitrary users until a verified custom domain (SPF/DKIM/DMARC) is configured in Supabase Auth Custom SMTP.

## 2. Event Routing Matrix

| Event | In-App Notification Audience | External Email Required? |
| :--- | :--- | :--- |
| Signup confirmation / Password reset | N/A | **Yes** (Supabase Auth) |
| NGO request received / accepted / rejected | Donor / NGO participants | Optional future (disabled until Custom SMTP) |
| Allocation confirmed / released / tracking milestone | Donor / NGO participants | No (in-app) |
| **Safety recall issued** | Donor, NGO participants, Reviewers, Admins | Recommended future critical alert |
| Verification submission / decision | Org owner/admin + Platform Reviewers | Optional future |
| Rule draft / activation / retirement | Platform Administrators | No (in-app) |

## 3. Delivery Failure & Retry Policy

- In-app notifications are derived from immutable database event rows with deterministic event IDs (no duplicate notifications on retries).
- External email failures (`429 over_email_send_rate_limit`, `400 email_address_invalid`) surface clear user errors without automatic retry loops and never impact in-app notification availability.
