# Cloud infrastructure specification

**Approved topology:** React/Vite frontend (hosting provider not yet selected) → Render FastAPI web service → Supabase Auth, managed PostgreSQL/PostGIS, and private Storage. Do not add Docker, Redis, a worker, microservices, or a separate queue initially.

## Supabase responsibilities

- **PostgreSQL/PostGIS:** canonical domain data, foreign keys, RLS, transactions and geographic queries. Enable `postgis` in the `extensions` schema rather than exposing PostGIS catalog tables through `public`; reference `extensions.geography(Point,4326)`. [Supabase PostGIS guide](https://supabase.com/docs/guides/database/extensions/postgis)
- **Auth:** identity lifecycle, access/refresh tokens, sign-up, login, recovery and email confirmation. Application profile rows link by UUID to `auth.users`. Supabase Auth's hosted built-in email provider is best-effort, sends only to authorized team addresses, and is currently limited to 2 emails/hour. A custom SMTP provider is needed for normal user delivery; that may introduce cost and is not covered by a permanent ₹0 guarantee. [Auth email SMTP limits](https://supabase.com/docs/guides/auth/auth-smtp) [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)
- **Storage:** one or more private buckets. Storage objects are not included in database backups. RLS on `storage.objects` and application `media` metadata must agree. Use generated object keys, inspected type/size/checksum, authorized short-lived URLs, and separate object export/restore. [Storage pricing/quotas](https://supabase.com/docs/guides/storage/pricing) [backup scope](https://supabase.com/docs/guides/platform/backups)
- **RLS:** all public application tables and storage objects receive explicit grants and policies. A Supabase secret/service-role key bypasses RLS and must not be used for normal user-facing operations. [RLS docs](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Render responsibilities

- One FastAPI web service, no separate worker. Bind to Render's provided `PORT`, expose HTTPS through Render, and configure `/api/health/live` as the liveness check. Add a DB-aware readiness endpoint only when real DB connection/configuration exists; it must fail safely when Supabase is unavailable.
- Do not store uploads or database files on Render's local filesystem. Free web services have ephemeral filesystems; uploads belong in private Supabase Storage.
- Configure CORS only for exact approved frontend origin(s), allowing `Authorization` and required content types/methods. Do not use wildcard origin with credentials. Keep API `VITE_API_BASE_URL` production deployment config separate from secrets.
- Coordinate Render and Supabase regions to reduce latency and confirm data-residency requirements. Render outbound IP ranges are region-specific/shared unless dedicated egress is purchased; confirm network allow-list compatibility before enabling Supabase DB restrictions. [Render outbound IPs](https://render.com/docs/outbound-ip-addresses) [Supabase network restrictions](https://supabase.com/docs/guides/platform/network-restrictions)

## Connection and RLS context

Use a small SQLAlchemy pool sized for one low-traffic API instance; exact pool values depend on selected Supabase compute/connection limits. Use TLS, connection health checks, timeouts, and bounded retries. Do not create a connection per request without pooling, and do not open unbounded connections per Render instance.

Supabase direct Postgres connections are IPv6 by default unless a paid IPv4 add-on is enabled. The shared session pooler is IPv4-compatible and suits a persistent backend on an IPv4-only network. Transaction-mode pooling is suited to short-lived/serverless use and does not preserve session-level state or support prepared statements in the shared pooler. Use transaction-local verified JWT context for RLS and test the exact SQLAlchemy/driver/pooler combination. [Supabase connection guidance](https://supabase.com/docs/guides/database/connecting-to-postgres) [pooling and limits](https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits) [SQLAlchemy connection guidance](https://supabase.com/kb/troubleshooting/using-sqlalchemy-with-supabase-FUqebT)

## Environment and secrets

Proposed deployment variables (names are recommendations; no values belong in Git):

| Variable | Exposure | Use |
|---|---|---|
| `SUPABASE_URL` | Public endpoint, not credential | Auth/JWKS and Storage endpoint. |
| `SUPABASE_PUBLISHABLE_KEY` | Public only when RLS is correctly enabled | Browser Supabase client. Do not confuse it with an Auth user token. |
| `SUPABASE_JWKS_URL` / expected issuer and audience | Public metadata | FastAPI JWT verification configuration. |
| `SUPABASE_DB_URL` | Secret | FastAPI database connection using least-privilege runtime role and TLS. Prefer Render secret environment, not frontend `VITE_*`. |
| `SUPABASE_STORAGE_BUCKET` | Non-secret name | Private bucket selection. |
| `FRONTEND_ORIGINS` | Non-secret config | Exact CORS allowlist. |
| `PORT` | Render-provided | HTTP listener. |

Do not configure a Supabase service-role/secret key for routine FastAPI queries. If a future administrative operation genuinely requires a bypass credential, isolate it from the web service, document why, and protect it separately. Rotate DB credentials/JWT signing configuration according to provider controls. Never log bearer tokens, database URLs, signed URLs, safety evidence, or private contact/address fields.

## Current free-tier limitations (checked 2026-12-27)

These are provider limits at the time checked, not guarantees that pricing or quotas will remain unchanged:

- Supabase Free currently lists 500 MB database size per project, 1 GB file storage and 50,000 monthly active users. Free projects can be paused after low activity over a seven-day period. Automatic daily database backups are not included. Keep independent logical exports and separately back up Storage objects; prove restore. [Supabase billing limits](https://supabase.com/docs/guides/platform/billing-on-supabase) [project pausing](https://supabase.com/docs/guides/platform/free-project-pausing) [backups](https://supabase.com/docs/guides/platform/backups)
- Supabase Free file-size configuration currently cannot exceed 50 MB per file, but FoodBridge's own limit must be explicitly set much lower if the prior UI's advertised 5 MB is retained. The actual FoodBridge per-file/count/dimension policy is unresolved. [Supabase upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits)
- Render Free web services currently have 0.1 CPU and 512 MB RAM, 750 workspace instance-hours/month, spin down after 15 minutes idle with about a one-minute wake, have ephemeral disk, and may restart. They are not recommended for production. Outbound bandwidth and build usage have quotas/possible overage billing. [Render free service limits](https://render.com/docs/free) [compute plan sizes](https://render.com/docs/compute-plans)
- Supabase Free is not a permanent no-cost hosting commitment: quota changes, required SMTP, paid IPv4/network needs, database growth, traffic/egress and recovery requirements can introduce charges. Current default Auth email delivery is only 2 emails/hour and restricted to project-team addresses, so usable public password recovery may require an external SMTP service. A ₹0/month requirement is not yet reconciled with those operational needs.

## Reliability and operations risks

- Render Free cold starts and restarts make interactive API latency variable; ephemeral disk rules out local media persistence.
- Supabase Free inactivity pause can interrupt auth, database, and storage-dependent flows. Restore is manual and does not constitute an uptime guarantee.
- Database and media backups are separate; restoring only Postgres does not restore food images.
- A public Render service cannot be assumed to have private network access to Supabase. Use TLS, exact network allowlists where practical, strong DB credentials and RLS.
- A low-limit pool can queue requests; an oversized pool can exhaust Supabase's connection budget. Measure actual concurrency before tuning.
- Free tiers do not provide approved RPO/RTO, incident response, or production service guarantees. Production launch requires a funded reliability/backup decision.
- The current client uses localStorage and must be adapted to Supabase Auth; CSP/XSS considerations remain. Supabase Auth alone does not solve domain-role, organization membership, or allocation authorization.
- No worker is planned. Safety review notifications, route retry, cleanup and email workflows must either be synchronous/user-triggered or explicitly deferred; do not create hidden background work.
