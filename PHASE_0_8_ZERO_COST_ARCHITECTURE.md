# PHASE 0.8 ZERO-COST ARCHITECTURE

**Decision:** research proposal only. Zero-cost is a hard cap of ₹0/month and no payment instrument. No provider account or service has been created. This is not production readiness or architecture approval.

## Recommended demo model: local-first, optionally published static frontend

Run sensitive/demo application components on the owner’s development machine. If a public URL is useful, publish only the static frontend to Cloudflare Pages Free and point it at a temporary demo API only when synthetic data is used. Do not make private records or media public.

### Local-first flow

Browser on demo machine → localhost FastAPI → local PostgreSQL/PostGIS. The API validates identity, role, organization and ownership. Private media stays outside the static web root. A local worker reads the transactional outbox. Local Mailpit captures test reset and verification messages.

### Internet demo with synthetic data only

Cloudflare Pages Free static frontend → Render Free FastAPI (Singapore, cold starts) → Supabase Free (prefer Singapore for proximity) hosting PostgreSQL/PostGIS, Auth and private Storage. The database has no automatic backups; the free project can pause.

The hybrid hosted demo can leave the background worker on the owner’s machine. It must use a server-only credential stored locally and process only synthetic demo jobs. This has no worker availability when the owner’s machine is offline. Do not expose its credential to the frontend, commit it, or use it to access real-user data. A public Render Free API making unusually high external calls can be suspended; verify limits and low-volume behavior before a demo.

## Free-tier component assessment

| Need | ₹0 candidate | What it can do | Important limit / security boundary |
|---|---|---|---|
| FastAPI | Render Free web service, or local FastAPI | Render officially supports Python/FastAPI. Local is fully controllable. | Render sleeps after 15 minutes without inbound traffic and takes about a minute to wake. Filesystem is ephemeral. Free hours/bandwidth/build limits apply. Not production. Official Render says no payment is required to start; no payment method means overages suspend services/builds rather than charge. |
| PostgreSQL/PostGIS | Supabase Free (managed) or local PostgreSQL/PostGIS | Supabase includes dedicated PostgreSQL and lists PostGIS support. Free allows 500MB DB/project. Local container has no provider charge. | Supabase can pause after 7 days of low activity, has no automatic backups/downloadable backups on Free, and is not an uptime commitment. Render Free Postgres is not recommended: 1GB, expires after 30 days, no backups, no connection pool; PostGIS availability must be verified on exact instance and is not the chosen DB. |
| Authentication | Supabase Auth Free or locally self-hosted Supabase Auth | Hosted Supabase lists 50,000 MAU free and JWT/password/auth features. Server validates JWT; DB owns roles/org state. Local Supabase stack can capture auth email locally. | Hosted default email is team-recipient-only, 2 messages/hour, best effort/no SLA. Account verification and reset to public users therefore do not work reliably without custom SMTP. Free Auth does not remove app authorization obligations. |
| Private media | Supabase Storage Free or local private directory/Supabase local Storage | Supabase Free lists 1GB storage and private buckets with access policies/signed URLs. Local storage can be kept outside static root. | Enforce RLS/authorization; a signed URL is a bearer credential until expiry. File validation, type inspection, size/count and EXIF stripping still belong in application. Database backup does not back up object bytes. |
| Frontend | Cloudflare Pages Free or local Vite preview | Pages publishes static assets globally. Official Cloudflare product page advertises free start without a credit card. Current limits include 500 builds/month, one concurrent build; static assets have separate platform constraints. | Custom domain purchase costs money; use provider subdomain. Keep only public frontend config in Vite. API URL is public by design; never embed secret keys. |
| Background processing | Local worker; optionally a small worker process during a local demo | A worker can process a Postgres outbox, retry idempotently and deliver to local Mailpit. | Render Free does not provide a durable always-on worker service; background execution on a developer machine is manual and stops when machine/network stops. Do not rely on in-process background tasks for durable work. |
| Transactional email | Local Mailpit for testing; hosted Supabase default email only for team-address demos | Mailpit safely captures outgoing email and exposes reset link only locally to the developer. | No verified no-cost, public-recipient production email path is established without an eligible custom sender/domain. Supabase built-in sender is only for team addresses and 2 emails/hour. Resend advertises a free quota, but domain/account/payment requirements and deliverability must be confirmed; without a domain and confirmed no-card signup, do not rely on it. |
| Logs/monitoring | Local structured logs; provider dashboards on free tiers | Enough to inspect demo behavior; Supabase Free shows limited log retention (current pricing lists 1 day for API/DB). | No durable alerting/on-call or long retention. Never log passwords, tokens, full addresses or file URLs. Free dashboard logs are not an audit store. |
| Database backup/recovery | Manual encrypted pg_dump stored locally/offline for local data; manual Supabase CLI dump for hosted Free DB | Can protect a demo snapshot if run and verified by an owner. | No automatic Supabase Free backups, no PITR, and exports do not include Storage object bytes. Local backup safety depends on machine/disk security. This does not satisfy an approved production RPO/RTO. |

## Authentication and privacy rules that remain mandatory

- Demo users must authenticate. Never implement client-selected donor/NGO role as authority; derive identity from verified token and enforce role, organization and ownership on every API operation.
- Use separate synthetic donor and NGO accounts. Never place live personal or operational data in free-tier demo.
- Do not disable email verification and claim an address is verified. For hosted demos, use pre-created demo accounts with synthetic data; do not expose an admin user-creation secret.
- Use secure password hashing if any application-managed local credentials exist; otherwise use managed Auth. Do not return reset tokens in API responses. Local password-reset testing goes through Mailpit; hosted external-user reset must wait for approved sender delivery.
- Keep file objects private. Require server authorization to mint short-lived signed links, validate upload bytes and deny cross-user access.
- Redact request logs. Avoid forwarding precise coordinates/address data to public third parties. Use coarse or synthetic demo coordinates.
- Local-only deployment should bind to loopback. Do not expose a laptop DB or dev API on the public internet. If a temporary tunnel is unavoidable, use synthetic records, HTTPS, strict access controls and remove it after demo.

## What can be free vs deferred

**Can run free:** local FastAPI/Postgres/PostGIS/Auth/storage/worker/Mailpit; static frontend on a free subdomain; Supabase Free for a disposable hosted demo; Render Free API for intermittent synthetic traffic.

**Manual/local operation:** database dumps, restore drills, worker startup, email capture, review of logs, cleanup of test accounts and object files.

**Cannot be reliably provided at ₹0 based on verified plans:** always-on backend, uptime/SLA, automatic backups/PITR and defined recovery guarantees, public transactional email delivery to arbitrary users under confirmed terms, durable hosted workers, dependable support/on-call, and production data governance.

**Wait for funding:** continuously available production API/worker, paid managed DB backup/PITR and HA, verified sender delivery with domain/support, durable alerting/log retention, production-safe regional/private networking if needed, independent object backups, formal recovery target and operational support.

## Provider and card note

Render explicitly documents that a payment method is not required to create/use Free instances; exceeding free bandwidth/build availability results in service suspension or build disablement instead of automatic overage billing when no payment method is configured. Cloudflare advertises free Pages without a credit card. Supabase’s official pages document Free quotas but do not clearly guarantee the account-creation card requirement in the technical/pricing docs reviewed. Therefore, confirm only via the public signup flow without entering payment information; if a card is requested, stop and use local-first only. Resend free email is not relied on until its current signup, domain and sender conditions are verified without payment details.

## Final recommendation

For a functional ₹0 demo, use **local-first** with local FastAPI + PostgreSQL/PostGIS + Auth/authorization + private media + worker + Mailpit and synthetic donor/NGO data. Optionally host only the static UI on Cloudflare Pages. If a remote API is required, use Render Free plus Supabase Free only for a temporary, low-volume, synthetic-data demo and manually run/export the worker/database. Make no representation that it is reliable production infrastructure.
