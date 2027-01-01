# PHASE 1 LOCAL IMPLEMENTATION PLAN

**Status:** Planning only. No backend code, database, dependency, migration, or frontend file has been created or changed. This plan assumes a local, synthetic-data prototype at ₹0/month. It is not production architecture approval.

## Verified starting point

- Repository root is C:\Users\Deepak Panchal\Documents\food-ai. It contains a Vite/React TypeScript frontend under src/, prior architecture documents, node_modules and dist/. No backend, compose file, Python project, migration, backend test suite, or deployment config exists.
- vite.config.ts proxies /api and /uploads to http://127.0.0.1:8000. Root .env.example contains only VITE_API_BASE_URL=http://localhost:8000/api; preserve it.
- Frontend uses Axios bearer tokens in localStorage, expects FastAPI-like detail errors, mostly bare-array list responses, JSON snake_case, and multipart repeated files for donation images.
- Existing frontend scripts are dev, build and preview; no frontend test script exists. No frontend test tool was found.
- Product decisions for food safety, allocation, matching, tracking actors, verification, visibility, metrics and retention remain unresolved in earlier decision records. Dependent stages below are blocked until an owner chooses rules.

## Local architecture

- **Frontend:** existing Vite app, unchanged for initial compatible integration; browser calls same-origin /api and /uploads through existing dev proxy.
- **API:** FastAPI on loopback port 8000. Pydantic schemas; SQLAlchemy 2; Alembic migrations.
- **Database:** local PostgreSQL image with PostGIS; named Docker volume for persistence. Bind host access to loopback only. No managed cloud database.
- **Identity:** local API-managed accounts with Argon2id password hashes and random opaque bearer session tokens stored only as hashes in PostgreSQL. Session expiry/revocation checked server-side. This matches the current Authorization bearer header contract without adding a provider. Internal role/org permissions are server-enforced.
- **Email:** Mailpit SMTP sink on loopback for local reset and verification messages. It captures, never delivers publicly. Reset secrets are shown only in Mailpit for a local test recipient, never in API JSON or application logs.
- **Files:** private local media directory outside public/, src/, dist/ and any static mount. DB holds metadata and generated random storage names. Read paths authorize participant/owner and issue short-lived scoped URLs or use a separately approved authenticated fetch integration. Never make storage directory public.
- **Worker:** local Python process reads a database outbox, with bounded retry and idempotency. It handles only approved async notification/cleanup work. No Redis, SQS, paid email, cloud services or always-on worker.
- **Data:** synthetic demo users, organizations, addresses, coordinates and food records only.

## Stage gates before coding

The following product decisions materially affect schema or API behavior; they cannot be silently guessed:

1. Which conditions/expiry fields make food requestable, and whether invalid food is rejected or saved as a blocked draft.
2. Exclusive full donation claim or partial allocation; if partial, reservation/expiry/release policy.
3. Matching hard filters, scoring formula/weights, threshold and tie-break. Current UI suggests weights but does not specify exact algorithm.
4. Donor-originated offer response and permitted actors for accept/reject/cancel.
5. Tracking stages and actor-per-stage matrix; whether tracking is per donation or allocation.
6. Account activation and organization verification state for the prototype (email verification is separate).
7. Address, phone and precise coordinate visibility by role and lifecycle state.
8. Time zone for date/time semantics and dashboard KPI definitions.
9. Contact persistence/retention and media retention/deletion behavior.

A stage that consumes one of these rules starts only after its choice is recorded. Technical scaffolding and endpoint schemas can be prepared without freezing business behavior.

## Independently testable stages

Commands below are planned verification commands for a future authorized implementation. They have not been run. Each stage should be a separate commit. Roll back only that commit; never remove a database volume as routine rollback.

### Stage 0 — Reconfirm scope and review plan

- **Files:** no source files. Review/update only this planning document and related plans if owner clarifications arrive.
- **Features:** scope, local-only boundaries, synthetic data, decision gates and frontend mismatch register.
- **Dependencies:** Phase 0.7/0.8 decisions and owner approval to proceed beyond planning.
- **Security:** no secrets; no real data; preserve frontend.
- **Tests:** none; documentation review only.
- **Expected result:** owner and implementer agree on local demo boundaries; unresolved rules remain explicit blockers.
- **Rollback:** revert only documentation commit; no runtime state exists.

### Stage 1 — Local infrastructure skeleton

- **Create:** compose.yaml, backend/.env.example, backend/README.md, backend/.gitignore.
- **Services:** PostGIS database and Mailpit only. API and worker run as local processes for debugging. Named database volume; loopback-only host ports; no public bind. Mailpit UI/SMTP are loopback-only.
- **Dependencies:** Docker Desktop/Engine already available or installed by owner separately; no paid service. If Docker is unavailable, stop and document local install path instead of substituting cloud DB.
- **Security:** example config has placeholders only; ignore real backend/.env, media, venv, caches and dumps. Use local-only DB password. Bind ports to 127.0.0.1.
- **Tests to execute later:** docker compose config; docker compose up -d db mailpit; docker compose ps.
- **Expected result:** DB healthy and accepts loopback connection; PostGIS extension available; Mailpit SMTP/UI reachable locally; data survives container restart via named volume.
- **Rollback:** revert Compose/docs; stop containers. Keep named volume unless explicitly confirmed disposable and backed up. Never run docker compose down -v as routine rollback.

### Stage 2 — Python project, health routes and DB session

- **Create:** backend/pyproject.toml, backend/app/__init__.py, backend/app/main.py, backend/app/core/config.py, backend/app/db/session.py, backend/app/api/router.py, backend/app/api/routes/health.py, backend/tests/conftest.py, backend/tests/test_health.py, backend/tests/test_database.py.
- **Features:** config loading/validation, FastAPI app, /api/health/live, /api/health/ready, DB session factory and safe startup behavior. Health payload has no secrets/connection details.
- **Dependencies:** Stage 1; Python 3.12+ and local package installation only. No cloud SDKs.
- **Security:** fail on missing config, never print DB URL, restrict CORS to local Vite origin, no wildcard credentialed CORS, DB connection bound locally.
- **Tests:** python -m pytest backend/tests/test_health.py backend/tests/test_database.py; call health routes; npm run build to confirm frontend still builds (only after implementation authorization).
- **Expected result:** liveness is 200; readiness is 200 only with DB reachable and safe 503 otherwise; test query succeeds.
- **Rollback:** revert Stage 2 code commit; leave Stage 1 services/volume intact. No DB rollback needed before migrations.

### Stage 3 — Alembic base and account/org model

- **Create:** backend/alembic.ini, backend/alembic/env.py, backend/alembic/script.py.mako, first migration under backend/alembic/versions/, backend/app/db/base.py, backend/app/models/user.py, backend/app/models/organization.py, backend/app/models/session.py, backend/app/schemas/auth.py, backend/app/services/auth.py, backend/app/api/routes/auth.py, backend/app/core/security.py, tests under backend/tests/auth/ and backend/tests/db/.
- **Features:** account registration/login/logout/me/profile; donor/NGO organization identity; role checks; hashed opaque sessions; Argon2id; session expiry and revocation. Password reset is gated on a secure UI flow and Mailpit test.
- **Dependencies:** Stage 2; owner decides activation/verification state and one-user/one-organization vs memberships. Otherwise schema remains provisional.
- **Security:** normalize and uniquely constrain email; never accept client role escalation; only login returns bearer token; only token hash stored; constant-shape invalid login/reset responses; rate limits; Argon2id; no credentials/tokens in logs; self-only profile writes.
- **Tests:** registration/login/me/logout/profile for both roles; duplicate email; wrong password; expired/revoked sessions; donor/NGO role denial; cross-user IDOR attempts; password stored non-reversibly; reset token hashed, one-time, expiring, absent from response/logs.
- **Expected result:** current login/register/me/profile endpoints honor frontend schemas; 401/403 stable; role cannot be forged.
- **Rollback:** revert app/migration commit only if migration is additive and no important local records exist. Dump first; prefer forward correction. Do not drop user tables or volume without explicit disposable-data approval.

### Stage 4 — Donation and requirement records

- **Create:** backend/app/models/donation.py and requirement.py; matching schemas, routes and services; migration; tests under backend/tests/donations/ and backend/tests/requirements/.
- **Features:** GET/POST/GET-by-id/PUT/DELETE donations; GET/POST/PUT/DELETE requirements; role scoping and frontend-compatible JSON.
- **Dependencies:** Stage 3; food-safety, expiry, timezone, activation, privacy and edit/delete decisions approved.
- **Security:** derive owner from session; server computes safety/eligibility/remaining quantity; validate bounds/enums/dates/coordinates; ownership-scoped queries; parameterized SQL; hide contact/location per approved rule.
- **Tests:** donor CRUD/ownership; NGO visibility; cross-owner denial; invalid enums/quantities/dates/coords; approved safety cases; transactions.
- **Expected result:** existing donor form and NGO dashboard consume matching JSON; unsafe/unapproved cases follow signed rules; client owner/derived flags are ignored.
- **Rollback:** revert route/service commit; for schema use additive correction or restore pre-stage dump only for disposable demo data. Do not silently erase records.

### Stage 5 — Matching and request/allocation lifecycle

- **Create:** backend/app/models/match.py, request.py, allocation.py only if partial allocation selected; matching request schemas/routes/services; migration; tests under backend/tests/matching/, requests/ and concurrency/.
- **Features:** GET matches, optional match detail, recalculate; GET/POST requests; accept/reject; duplicate prevention and outbox intent.
- **Dependencies:** Stage 4 plus signed scoring/eligibility, claim semantics, donor-offer behavior and actor permissions. Cannot start without these decisions.
- **Security:** participant checks; never trust donor/NGO IDs; transaction with row lock/conditional update; idempotency; score is not authorization; no over-allocation.
- **Tests:** approved scoring fixtures; candidate scope; duplicate requests; role denial; concurrent acceptance; allocation never exceeds amount; failed transaction leaves no partial state; donor-originated flow only if approved.
- **Expected result:** bare array results compatible with frontend; accept/reject durable and race-safe; unavailable donation returns documented conflict.
- **Rollback:** revert route/service code, preserve migration history; restore only disposable records from a pre-stage dump. Otherwise correct forward.

### Stage 6 — Tracking, notifications and dashboards

- **Create:** backend/app/models/tracking.py, notification.py, outbox.py; routes, services, migrations; tests under backend/tests/tracking/, notifications/ and dashboards/.
- **Features:** tracking list/detail/transition; append-only history; notification list/read/read-all and existing polling response; public/donor/NGO dashboards.
- **Dependencies:** Stage 5; approved actor matrix, event list, privacy, KPI formula and timezone. No WebSocket/SSE; existing UI does not consume it.
- **Security:** participant-only tracking and notification ownership; immutable event actor/time; approved location/contact exposure; public aggregate only; bounded responses.
- **Tests:** per-actor transitions, stale concurrent update, append-only history, cross-user notification denial, read idempotency/unread count, dashboard reconciliation, PII leak assertions, empty states.
- **Expected result:** existing pages receive compatible shapes and polling works without claiming push realtime.
- **Rollback:** revert API code; retain audit/event records. Correct forward rather than erasing history.

### Stage 7 — Private local media and worker/email

- **Create:** backend/app/models/media.py, backend/app/services/media_storage.py, backend/app/api/routes/media.py, backend/app/worker.py, backend/app/services/email.py and outbox service; tests under backend/tests/media/ and worker/; migration if needed.
- **Features:** multipart upload, private disk storage, authorized expiring read URLs or approved authenticated fetch; repeated files parts; outbox; Mailpit SMTP; local reset/verification capture; orphan cleanup.
- **Dependencies:** Stages 3/4; approved visibility/retention/upload limits; Mailpit from Stage 1.
- **Security:** random object key, root-confined path, no traversal, byte sniff/allowlist, size/count/dimension limits, safe decoding and EXIF GPS stripping; never serve storage directory statically; scoped short URL; SMTP localhost; redact token.
- **Tests:** valid/spoofed/unsupported/oversized/count/dimension; traversal; access denial; expired URL; partial upload cleanup; retry/idempotency; Mailpit receives reset email; no token in API JSON/logs except as a one-time email link.
- **Expected result:** browser can render private media through authorized URLs; if safe access needs a client change, stop and schedule frontend stage.
- **Rollback:** stop worker; preserve media/outbox; revert code; clean only identified test objects. Do not recursively delete storage.

### Stage 8 — Optional contact/location

- **Create if approved:** backend/app/models/contact_inquiry.py, backend/app/schemas/contact.py, backend/app/api/routes/contact.py, service/tests and migration. Skip if contact is static-only.
- **Features:** proposed POST /contact persistence; local acknowledgment. Use synthetic addresses/manual pin; no geocoder proxy unless chosen.
- **Dependencies:** persistence/recipient/retention/abuse decisions; contact frontend change separately authorized.
- **Security:** public endpoint bounded/rate-limited; message length cap; no PII in logs; no internal recipient disclosure.
- **Tests:** valid/invalid input, rate control, persistence/deletion, no false success, no public email requirement.
- **Expected result:** API returns success only after durable save; existing page still will not call it until frontend integration.
- **Rollback:** disable route and preserve inquiry rows pending retention policy; migration remains additive.

### Stage 9 — Separately authorized frontend integration

- **Potential files:** src/services/api.ts, src/pages/LoginPage.tsx, src/pages/ContactPage.tsx, src/context/AuthContext.tsx, src/lib/utils.ts and only UI components required for approved donor offer/cancel/media/error/pagination workflows. No layout redesign.
- **Features:** secure reset link/code; remove displayed server reset secret; contact API/loading/error; session hardening if chosen; authenticated media fetch if signed URLs rejected; missing NGO actions only if approved.
- **Dependencies:** explicit authorization to change frontend and approved API contract/policies.
- **Security:** no reset secret in JSON; no bearer in query; no secrets in static bundle; retain role UX.
- **Tests:** frontend build; approved UI tests; local API integration; reset token absent in UI/logs; contact success only after API accepts; media cross-role denied.
- **Expected result:** only minimum compatibility/security fixes; no visual redesign.
- **Rollback:** revert dedicated frontend commit; backend contract remains documented. No frontend change is authorized by this plan.

### Stage 10 — End-to-end demo acceptance

- **Files:** tests/fixtures under backend/tests/integration/, optional backend/scripts/seed_demo.py, backend/README.md runbook updates.
- **Features:** synthetic donor/NGO: register/login → donation/requirement → match → request → accept/reject → track → notification/history/dashboard; private media and Mailpit reset test.
- **Dependencies:** prior stages and approved demo rules.
- **Security:** synthetic data; verify local-only binds, role isolation, private files and log redaction.
- **Tests:** python -m pytest backend/tests; npm run build; manual donor and NGO walkthrough; restart DB container and verify persistence; pg_dump and restore to clean test DB; stop/start worker and verify retries.
- **Expected result:** tests pass, both flows finish, files remain private, reset appears only in local Mailpit, restore evidence recorded; production gaps remain explicit.
- **Rollback:** return to known-good demo commit; preserve volume/media backup; stop processes. No destructive cleanup in rollback.

## Frontend changes identified, not authorized

1. src/pages/LoginPage.tsx and src/services/api.ts: UI expects/displays reset_token. Secure API must not return it. Implement email-link/code UX separately; otherwise defer public reset, never leak token.
2. src/pages/ContactPage.tsx and src/services/api.ts: contact form currently changes local state only.
3. src/context/AuthContext.tsx and src/services/api.ts: localStorage bearer increases XSS impact; cookie/refresh hardening and state cleanup require coordination. Retaining existing behavior for synthetic local demo needs explicit residual-risk acceptance.
4. Media rendering: img requests do not attach Axios Authorization. Use short-lived scoped URLs or change to authenticated fetch; never make media directory public.
5. Donor-originated offer response, cancellation, pagination and visible error states are absent/incomplete; add only with approved rules.
6. Map search calls public Nominatim directly; use synthetic address/pin and do not rely on external SLA.

## Rollback and data safety

- Each stage is a separate commit. Keep a tagged known-good demo state.
- Before migrations on non-disposable data, dump DB and separately copy private media with restricted access.
- Never delete named volume, local media, logs or data as generic code rollback. Data reset requires confirmation that data is synthetic/disposable and backup exists.
- Stop worker before rolling back queue behavior; preserve outbox rows for inspection/replay.
- Preserve all existing frontend and planning documents unless later frontend edits are separately authorized.
