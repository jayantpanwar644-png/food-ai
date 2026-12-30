# FoodBridge FastAPI backend

The backend keeps the existing FastAPI, SQLAlchemy/psycopg, Supabase Auth and PostgreSQL/PostGIS architecture. It provides Phase A health and identity routes, Phase B organizations/memberships/reviewer separation, and Phase C donation, requirement, request, allocation, tracking and private-image workflows. It does not implement payments, donations marketplace automation, matching/ranking, dashboards or notifications. The React/Vite source remains unchanged.

## Local setup

Python 3.12 or newer is required. From PowerShell:

```powershell
Set-Location "C:\Users\Deepak Panchal\Documents\food-ai\backend"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e .
```

The application reads process environment variables; it does not load `.env` files. Copy the placeholders in `.env.example` into a local or hosting environment and replace them with values from the intended project. Required values for authenticated DB routes are `SUPABASE_DB_URL`, `SUPABASE_JWKS_URL`, and `SUPABASE_JWT_ISSUER`. `SUPABASE_JWT_AUDIENCE` defaults to `authenticated`.

Private media additionally requires `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and the exact private `SUPABASE_STORAGE_BUCKET` ID. Only the publishable key and the individual user's verified JWT are sent to Storage. A service-role key is neither supported nor needed for ordinary requests. A trusted project operator must put the exact bucket ID into `public.foodbridge_storage_config` after applying migration 0003; the migration does not guess a bucket or create one.

## Run the API

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The process is foreground-only. The app never applies migrations or starts a worker, queue, Redis, database or other sidecar. `/api/health/ready` reports unavailable until a configured PostgreSQL connection can run `SELECT 1`.

## Migrations

Review and apply migrations manually, in numeric order, only to a disposable Supabase project during validation. The current files are:

- `migrations/versions/0001_organization_memberships.up.sql` / `.down.sql`
- `migrations/versions/0002_platform_verification_reviewers.up.sql` / `.down.sql`
- `migrations/versions/0003_core_food_platform.up.sql` / `.down.sql`

No migration was executed in this environment. The Phase C rollback refuses to drop its tables if it finds Phase C data/configuration. Migration 0003 requires Supabase's `auth`, `storage` schemas, the Phase A/B tables/functions, PostGIS in `extensions`, a project operator to configure the private bucket, and the actual runtime role/grants to be checked. Until run against a disposable Supabase project, SQL syntax, role assumptions, policy behavior and Storage integration are unverified.

The runtime connection must be authorized to `SET LOCAL ROLE authenticated`, must not own the application tables, and must not bypass RLS. `SUPABASE_DB_URL` is a backend-only runtime connection value. The current transaction code sets identity claims locally and clears them on commit/rollback. Real Supabase role/grant and connection reuse validation remains outstanding.

## Tests and docs

```powershell
python -m unittest discover -s tests -v
```

Local tests use unittest and mocked Storage responses. Opt-in Phase B Supabase tests are skipped unless every fixture named in `tests/test_supabase_rls_integration.py` is configured. The Phase C read-only DB check needs `SUPABASE_TEST_DB_URL`, `SUPABASE_TEST_JWKS_URL`, `SUPABASE_TEST_JWT_ISSUER`, and `SUPABASE_TEST_USER_A_JWT`, with migration 0003 already applied to that disposable project. No live Supabase database or Storage request was available in this environment. See [API.md](API.md), [FRONTEND_COMPATIBILITY.md](FRONTEND_COMPATIBILITY.md), and the Phase B/C reports in `../docs/` for implemented contracts and blockers.

## Safety and operational limits

No approved food-safety rules are seeded or activated. Intake creates a human-review state, rejects donor-reported unsafe/spoiled or expired food, and publishing requires a current passed assessment tied to a database-approved active rule. The reviewer workflow cannot waive a recorded confirmed hazard. No FSSAI-compliance claim is made.

Eligibility always records `review_required` or `ineligible`; no route provider, transport proof policy, category/storage criteria or ranking score is approved. An independent platform reviewer can record human logistics evidence, but creation/confirmation rechecks the safety assessment, organization status, expiry and location snapshots. This is a manual review gate, not an automatic safe route determination.

Media is private and user-JWT scoped. The API decodes and rewrites images as JPEG, removes EXIF metadata, records dimensions/checksum and grants short-lived read URLs. The 10 MiB per-file, 25-million-pixel and five-file request guards are resource safeguards chosen for this implementation and still need product approval. Malware scanning, retention, orphan cleanup and the frontend's direct `<img>` token refresh behavior are not implemented. A decoder/sanitizer result is not a malware-scanner result.

Allocation creation serializes on the donation row, validates the remaining quantity and records an immutable event. A request does not reserve stock; donor acceptance creates a reservation and tracking row atomically. There is no timed expiry or automatic release. The current release rule allows release only before tracking advances beyond `Donation Accepted`; product confirmation is still required.
