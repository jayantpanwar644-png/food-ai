# FoodBridge AI — Stage 10E: Email Delivery Readiness

**Linked Supabase Project:** `eklumezmhkegoszumjio`  
**Site URL / Redirect Handling:** Frontend `RegisterPage.tsx` and `LoginPage.tsx` pass `emailRedirectTo: ${window.location.origin}/login`; `parseAuthCallbackParams` handles confirmation errors and `PASSWORD_RECOVERY` callbacks; backend validates Supabase JWTs via `SUPABASE_JWKS_URL`.

---

## 1. Current Status Separation

| Component | Status | Notes |
| :--- | :--- | :--- |
| **Frontend Auth, Validation & 60s Cooldown** | **Working** | Rejects malformed emails, detects duplicate `identities: []`, enforces 60s resend cooldown, never auto-retries `429`. |
| **Password Recovery to Owner's Own Address (Test Sender)** | **Previously Worked** | Works only to the Resend account owner's own verified email when using Resend's `onboarding@resend.dev` test sender. |
| **General Signup Confirmation to Arbitrary Users** | **Blocked / Not Production-Verified** | Supabase built-in SMTP hits `429 over_email_send_rate_limit` (2 emails/hour) and rejects example/disposable domains (`400 email_address_invalid`). |

## 2. ₹0/month Options & Exact Manual Requirements

- **Resend (Free Tier — ₹0/month):** 3,000 emails/month, 100 emails/day hard cap, up to 3 verified domains.
- **Brevo (Free Tier — ₹0/month):** 300 emails/day, requires a verified custom domain.
- **Constraint:** Neither `gmail.com` nor unverified `foodbridge.ai` can be used as a verified sender.

### Exact Owner Action Required
1. Use a custom domain you own and add it in Resend (or Brevo).
2. Add the provider's **SPF**, **DKIM**, and **DMARC** DNS records and confirm domain verification passes.
3. Configure those SMTP credentials in **Supabase Dashboard → Project Settings / Authentication → SMTP Settings** for `eklumezmhkegoszumjio`, and confirm `http://localhost:5173/**` (plus production URL) is in **Authentication → URL Configuration → Redirect URLs**.
4. Test one fresh Donor signup and one fresh NGO signup in separate browser contexts.
