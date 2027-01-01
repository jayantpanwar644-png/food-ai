# PHASE 0.8 FREE-TIER LIMITATIONS

**Scope:** official provider terms/pricing checked 2026-12-27 for a ₹0/month/no-payment-instrument demo. Terms and quotas can change. Free limits are not production guarantees.

## Limit matrix

| Service | Current free allowance / card evidence | What happens at limits or inactivity | Decision |
|---|---|---|---|
| Render FastAPI web service | Free Python web services are available. Render’s first-deploy docs explicitly say no payment is required. Workspace allowance is 750 free instance-hours/month; bandwidth and build minutes also have included amounts. | Spins down after 15 idle minutes; wake is about one minute. Local filesystem changes are lost on restart/redeploy/spindown. If hours are exhausted, free web services suspend until next month. Without payment method, bandwidth/build overages cause service suspension or builds disabled, not automatic charge. No horizontal scaling, persistent disk, one-off jobs, private inbound network or SSH on free service. Render may suspend uncommon high outbound traffic, including external database/API use. | Fine only for intermittent synthetic demos. Never upload private files to the instance filesystem. |
| Render Free PostgreSQL | One free DB/workspace, 1GB storage, 30-day lifetime; no payment required for Free instances according to Render onboarding. | Inaccessible after 30 days, with a 14-day upgrade/export grace period before deletion. No managed backups or pooling; maintenance/restarts can make it unavailable. | Do not use for anything that must persist. Not selected for demo DB. |
| Supabase Free PostgreSQL | Dedicated PostgreSQL; current pricing lists 500MB/project and two active free projects. Supabase documents PostGIS among supported extensions. Official pricing docs reviewed do not clearly state whether signup requires a card. | Low activity over seven days can pause project; restore available for up to one year. Quota exceedance may restrict service. Free tier does not include automatic backups/downloadable backups or PITR. | Good for disposable synthetic demo DB only, subject to no-card signup verification. |
| Supabase Auth | Current free pricing lists 50,000 MAU, unlimited total users, basic MFA and OAuth providers. API still has to enforce internal donor/NGO role, org status and ownership. | Built-in email sender only sends to organization team addresses and currently caps at 2 emails/hour across project; best effort/no delivery SLA. Custom SMTP works on Free but external provider must be independently verified as truly no-cost and usable without payment details. | Password sign-in/JWT can support demo login; public email confirmation/reset is blocked until legitimate sender path exists. Do not disable confirmation and mislabel accounts verified. |
| Supabase Storage | Current Free pricing lists 1GB object storage, 5GB cached egress and 5GB egress. Private bucket policies and signed URLs are available. | Over quota can restrict service; storage/egress limits are separate. A signed URL works as a bearer credential until expiry. DB dump/backup does not contain object bytes. | Private images only; keep small synthetic files and test deletion/orphan cleanup. No public bucket workaround. |
| Cloudflare Pages | Static hosting is free; Cloudflare says Pages can start without a credit card. Current limits include 500 builds/month, one concurrent Free build, and build timeout. No custom domain is included unless owner already has one. | Build limits block further deployments until reset; static-site delivery and Functions have distinct quotas. Workers Free is a different product with 100,000 requests/day and 10ms CPU/invocation, not a drop-in FastAPI host. | Good for static frontend on provider subdomain. Do not move Python/FastAPI to Workers without a separately validated compatibility plan. |
| Background worker | No verified free, always-on hosted worker in chosen Render plan. Local Python worker has no provider invoice. | Local worker stops when laptop, process or network stops. Free Render web service is not a durable one-off worker and may sleep/restart. Supabase Edge Functions have quotas but are not FastAPI/Python worker replacement. | Run locally for demo/test; payment-backed durable jobs wait. |
| Transactional email | Resend lists 3,000 transactional emails/month and 100/day for Free. Its public pricing page does not by itself establish sender-domain, account/card eligibility for this project. Supabase default email is restricted as above. | Resend free quota/day/month exhaustion can prevent delivery or require paid upgrade; confirm current behavior. Supabase default mail will reject non-team recipients. Neither has an accepted production delivery SLA in this plan. | Use Mailpit locally. Hosted user reset/verification waits until sending is proven with approved domain/provider at ₹0. |
| Logs/monitoring | Supabase Free pricing lists 1-day API/DB logs; Render dashboards expose service logs/usage. Local structured logs cost nothing. | Short retention means incident history disappears; no free durable on-call guarantee. High-volume monitoring provider may require paid tier. | Redact logs; save only necessary synthetic demo diagnostics locally. Do not treat logs as audit records. |
| Backup/recovery | Local PostgreSQL can be exported with pg_dump and stored locally/offline. Supabase Free can be exported manually using Supabase CLI. | Supabase Free has no automatic backup download/PITR. Database dumps omit Storage object bytes. Render free DB has no backups and expires. Local disk failure/theft can destroy the only copy. | Back up manually before/after demo and rehearse restore; this is not an approved production RPO/RTO. |

## Functional limitations relevant to FoodBridge

### Donation and NGO data

A demo can exercise donor/NGO login, role-based dashboards, ownership checks, donation/request transitions and matching against synthetic records. It must not accept real food safety claims, real recipient information, real contact numbers or real pickup coordinates unless a funded and reviewed production environment is approved. A functional UI does not establish real-world safety or operational reliability.

### Email and account verification

Supabase default email is explicitly for exploration/testing; only team addresses are permitted and limit is 2 messages/hour. This is not sufficient for public self-registration or password reset. Local Mailpit captures reset links for test and does not send them externally. Resend’s free allowance is attractive but no payment-card/domain conditions or sender deliverability have been established for this owner; do not count it until verified without providing payment details. Keep password-reset responses generic and never return a reset token in JSON.

### Privacy and location

Map/geocoder requests may reveal IP, viewport and exact address/coordinates to third parties. Prefer synthetic/coarse coordinates in the demo. The free-tier provider’s geographic region does not settle data-residency compliance. Public source-code/config values are visible; browser keys are never secrets. Supabase secret/service-role keys must remain server-only.

### Billing and accidental-charge risk

- Render documents that without adding payment method, free bandwidth/build excess leads to suspension/disabled builds rather than charge. Do not upgrade a workspace or attach paid services.
- Supabase Free is a $0 plan, but it has paid plan/add-on paths and organization billing. Do not enable paid add-ons, transfer project to paid organization, or turn on a setting that creates usage charges. Verify the project displays Free before use. The technical docs reviewed do not guarantee the signup card requirement; stop if signup asks for payment.
- Cloudflare Free Pages is advertised without card. Do not add paid Workers plans, paid zones, registrar services or paid analytics.
- Resend Free is advertised as $0. Do not enter payment information or enable paid plans/overages. If free signup requires a card, omit it.
- AWS free tier is not a zero-cost guarantee: services can continue billing after trial/credits, and network/backup/egress charges can accrue. It is not recommended for this zero-budget phase.
- Set no payment method wherever supported. If a provider requires a payment method to access a feature, it is not eligible for this phase. Check dashboards and email alerts regularly.

## Regional constraints

- Supabase currently lists Mumbai and Singapore project regions. A chosen region cannot be changed in place; move requires migration to a new project.
- Render currently lists Singapore but not India. A Render API in Singapore connected to Supabase Mumbai crosses regions; use Singapore for both if using that stack unless data-residency needs demand otherwise. This may not meet India-only data-location requirements.
- Cloudflare Pages distributes static assets globally; avoid putting personal data in static assets.
- Local-first keeps data on the owner-controlled machine, but local physical security, disk encryption and backup handling become the owner’s responsibility.

## Verified official references

- [Render free services and limits](https://render.com/docs/free), [Render first deploy/payment note](https://render.com/docs/your-first-deploy), [Render regions](https://render.com/docs/regions).
- [Supabase Free pricing/quotas](https://supabase.com/pricing), [free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [billing](https://supabase.com/docs/guides/platform/billing-on-supabase), [Auth SMTP limits](https://supabase.com/docs/guides/auth/auth-smtp), [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits), [database backups](https://supabase.com/docs/guides/platform/backups), [storage access control](https://supabase.com/docs/guides/storage/security/access-control), [regions](https://supabase.com/docs/guides/platform/regions).
- [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/), [Cloudflare Workers free limits/pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Cloudflare Pages product](https://www.cloudflare.com/products/pages/).
- [Resend pricing](https://resend.com/pricing).

## Bottom line

A ₹0 setup can support a controlled demo and engineering validation. It cannot honestly promise always-on availability, reliable public email recovery, provider-managed automatic backups, tested disaster recovery, production support or secure handling of real donation/beneficiary data without additional decisions and funding.
