# Implementation Plan

## Scope and guardrails

This roadmap follows the frontend source and the contracts in `FRONTEND_ANALYSIS.md`, `FEATURE_INVENTORY.md`, `BACKEND_ARCHITECTURE.md`, and `API_CONTRACT.md`. It is a plan only: no backend code is included here. Existing frontend files remain the source of truth and must not be changed without separate authorization. The repository currently contains no backend implementation or documented production infrastructure; the first phase discovers and reuses what already exists.

**Evidence labels:** confirmed frontend behavior is described in the analysis/inventory. Backend technology and operations below are recommendations. Anything marked as a decision gate is not inferable from source and must be resolved before the dependent implementation starts.

## Phase 0 — Infrastructure and business-rule discovery

**Dependencies:** none. This phase precedes framework/database selection and schema migration.

**Work**

- Inventory current hosting, identity provider, database, object storage, email delivery, geocoding/maps, secrets, logging/monitoring, backup, data residency and CI/CD. Prefer existing approved systems over replacements.
- Confirm backend runtime preference and deployment target; FastAPI/PostgreSQL/PostGIS remain proposals until checked against existing infrastructure.
- Resolve product gates:
  - account verification/approval, and whether new donor/NGO accounts transact immediately;
  - food-safety acceptance rules, unsafe/spoiled behavior, time/temperature inputs and liability wording;
  - actual match formulas, eligibility and thresholds, refresh triggers, whether “AI” means deterministic scoring or a model;
  - full exclusive claim vs partial quantity allocation, handling multiple pending requests and donor-initiated offers;
  - request cancellation and edit/delete rules after requests/acceptance;
  - allowed actor for each tracking transition, pickup scheduling/cancellation and proof requirements;
  - which exact addresses/phones are visible at each lifecycle stage;
  - notification/email channels and retention/deletion rules;
  - contact inquiry ownership, retention and response workflow.
- Decide API token lifetime/revocation and secure password reset delivery compatible with the frontend. Current reset UI exposes a server-returned token; do not ship that behavior in production. A safe email-link flow may require frontend work.
- Confirm provider limits/terms for Nominatim and OpenStreetMap tiles; decide object URL policy and upload limits.

**Deliverables:** architecture decision record, approved rules matrix, infrastructure inventory, data/privacy classification, initial threat model. No new runtime dependencies until this review completes.

**Risks:** undocumented infrastructure or policies can force costly migrations; product assumptions cannot be derived from current UI. **Verification:** owners approve decisions; selected services meet availability, region, cost, and access requirements; remaining open decisions have named owner and block dependent phases.

## Phase 1 — API/domain foundation

**Dependencies:** Phase 0 decisions and selected existing infrastructure.

**Work**

- Establish backend repository/service boundary and environment configuration; keep Vite paths compatible (`/api`, `/uploads`, port 8000 for local development if retained).
- Implement request IDs, structured safe errors (`detail` string/validation list), OpenAPI, input validation conventions, CORS/TLS/proxy configuration and health/readiness endpoints.
- Create Alembic-managed schema for User, DonorProfile, NGOProfile, Donation, DonationImage, FoodRequirement, MatchResult, DonationRequest, TrackingRecord, StatusHistory, Notification, PasswordResetToken, and ContactInquiry only if approved.
- Add foreign keys, normalized unique email, numeric quantity checks, coordinate bounds, status enums/checks, ownership indexes, geospatial index where supported, timestamps and migration/rollback practices.
- Establish repositories/domain services and transactional boundaries; do not encode derived score/safety/client ownership as trusted fields.

**Deliverables:** deployable skeleton, database schema/migrations, config reference, API error and serialization conventions, decision-backed domain state diagrams.

**Risks:** migration design before rules are settled creates incompatible status and allocation models. **Verification:** empty environment migrates cleanly; migration rollback/restore procedure is documented; health/readiness, config validation, OpenAPI and representative role-scoped serialization are verified.

## Phase 2 — Identity, profiles and security baseline

**Dependencies:** Phase 1 schema and auth decisions.

**Work**

- Implement `POST /auth/register`, `/auth/login`, `/auth/logout`, `GET /auth/me`, `PUT /auth/profile` for donor and NGO.
- Add Argon2id, normalized email uniqueness, token expiry, active-state checks, role authorization, revocation policy and safe audit logging.
- Implement forgot/reset endpoints with generic responses, hashed one-time expiring tokens, rate limits and configured email delivery. Coordinate any necessary front-end reset-flow change before release; never return reset secrets.
- Apply ownership checks at service/repository boundary. Define field-level PII serialization for users and organization profiles.
- Document localStorage bearer residual XSS risk because storage behavior is in existing frontend; evaluate secure cookie/session migration as a separate coordinated frontend change.

**Deliverables:** authentication and profile endpoints, role policy, reset delivery path, auth threat-control configuration.

**Risks:** safe reset contract conflicts with current UI expecting/displaying `reset_token`; token storage remains XSS-sensitive. **Verification:** donor/NGO signup/login/profile/logout; disabled/expired tokens denied; uniqueness and role-specific field validation; generic reset response; token single-use/expiry and rate limiting; IDOR attempts fail; secrets absent from logs.

## Phase 3 — Core donor/NGO records and media

**Dependencies:** Phase 0 food-safety and visibility rules; Phase 1 entities; Phase 2 authentication.

**Work**

- Implement `GET/POST/PUT/DELETE /donations` and `POST /donations/{id}/images` with donor ownership and NGO visibility.
- Implement `GET/POST/PUT/DELETE /requirements` for NGO-owned records.
- Enforce safety/date/quantity/location validation. Persist server-calculated safety eligibility and never expose unsafe listings as requestable.
- Integrate selected object store; enforce byte-level MIME, count, size, dimension, name and ownership limits; generate safe URLs; handle retries and orphan cleanup for two-step donation then image upload.
- Keep response shapes and bare arrays consistent with existing frontend; define bounded list response behavior and only introduce pagination with coordinated frontend contract change.

**Deliverables:** donor donation and NGO requirement CRUD, image persistence, media lifecycle and validation policy.

**Risks:** upload failure after create, ambiguous safe-food policy, PII leakage to unrelated NGO/donor. **Verification:** valid and invalid CRUD; owner/role isolation; unsafe food not eligible; upload valid/unsupported/oversize/count tests; storage failure and retry recovery; deletion behavior preserves required audit data; returned image URLs render under current frontend origin/proxy.

## Phase 4 — Matching and request lifecycle

**Dependencies:** approved matching formulas, eligibility and allocation policy; Phases 1–3.

**Work**

- Implement deterministic, versioned matching algorithm (unless Phase 0 approves a model), transparent factor scores, label thresholds and reason explanations matching `MatchResult`.
- Implement `GET /matches`, `GET /matches/{id}`, `POST /matches/recalculate`, with party scoping, bounded computation, query validation and duplicate control.
- Implement `GET/POST /requests`, `PUT /requests/{id}/accept`, and `/reject`; enforce donor/NGO participation and request-initiator permissions.
- Make acceptance race-safe using row locks or conditional updates. Atomically allocate quantity, transition records, initialize tracking/audit, and enqueue notifications. Implement partial allocation only if approved.
- Decide and implement donor-originated offer behavior. Add cancel endpoint only if product approves and frontend workflow is authorized.

**Deliverables:** transparent match results, safe request creation/response and atomic allocation semantics.

**Risks:** unapproved “AI” claims, concurrent overbooking, duplicate requests, match staleness. **Verification:** exact score/threshold fixture cases; ineligible food excluded; score explanations consistent with factors; scope isolation; invalid category/score/requirement handling; concurrent accepts never exceed allocation; replay/idempotency behavior; request state transitions and notifications.

## Phase 5 — Tracking, notifications and dashboards

**Dependencies:** approved lifecycle actor matrix and allocation model; Phase 4 accepted-request semantics.

**Work**

- Implement `GET /tracking`, `GET /tracking/{donationId}`, `PUT /tracking/{donationId}/status`; enforce six ordered stages, authorized actor, optimistic concurrency and append-only status history.
- Implement notification generation for approved domain events; `GET /notifications`, mark one/all read. Keep current 15-second polling; no push/WebSocket until justified.
- Implement `GET /dashboard/public`, `/dashboard/donor`, `/dashboard/ngo` with explicit formulas, time zone, role scope and public aggregate privacy.
- Decide whether contact/phone fields become visible on acceptance and tracking; hide otherwise.

**Deliverables:** participant-visible audit timeline, notifications, consistent role-specific dashboard aggregates.

**Risks:** UI allows either role to advance status; notification polling errors are silent; dashboard `Promise.all` behavior can hide partial data. **Verification:** allowed/denied transitions and concurrent update cases; immutable history; cross-user notification isolation; unread count matches data; notification read idempotency; dashboard totals reconcile to source rows and expose no unrelated private records.

## Phase 6 — Contact, geocoding and production hardening

**Dependencies:** Phase 0 provider and contact decisions; Phases 1–5.

**Work**

- If contact form is approved, implement proposed `POST /contact`, persist inquiry, rate limit/spam filter, and notify operations asynchronously. Current UI only simulates success; a frontend integration change is required to call endpoint and show real failure/loading.
- Confirm OSM/Nominatim terms and volume; retain direct client call only if allowed; otherwise implement compliant proxy/provider/cache and coordinate frontend URL change. Manual pin must remain available.
- Add operational dashboards/alerts for API and DB, backup restore exercises, rate limits, storage lifecycle, log redaction, dependency/security updates, capacity limits, incident playbooks and runbook.
- Configure production TLS, CORS, secrets, email provider, object storage ACLs, domain and data retention.

**Deliverables:** production operations baseline, contact service if approved, stable geocoding/media policies and runbooks.

**Risks:** third-party terms/outages; contact endpoint cannot work from current UI without frontend changes; PII and files need retention policy. **Verification:** outage/failure paths; geocoder rate-limit/provider fallback; contact spam/rate limit and durable acceptance; backup restore; security configuration review; no secret/PII leakage in logs.

## Phase 7 — Contract and end-to-end release readiness

**Dependencies:** endpoint implementation complete and required frontend integration decisions resolved.

**Work**

- Execute endpoint, auth, authorization, DB, invalid input, media, concurrency, integration, and security plans from `API_CONTRACT.md` and `BACKEND_ARCHITECTURE.md`.
- Run frontend against backend using the unchanged current client for all compatible endpoints. Separately document required authorized frontend work for contact submission, reset-link UX, auth session hardening, pagination, visible error handling, and any real-time claim changes.
- Validate migrations on staging copy, realistic query volumes, load and recovery, deployment rollback, monitoring/alert routing and operator runbooks.
- Release behind staged rollout/feature controls if available; watch errors, auth, upload and allocation metrics; preserve rollback path.

**Deliverables:** release checklist, test evidence, compatibility report, migration/rollback evidence and operations handoff.

**Risks:** frontend/backend contract drift, untested production data volume, migration rollback gaps. **Verification:** all API contract checks pass; both donor and NGO journeys complete end to end; no cross-tenant access; concurrency and recovery pass; all known frontend mismatches are resolved or explicitly accepted with owner and release impact.

## Dependency map

```text
Phase 0 Discovery / rules
          |
          v
Phase 1 Foundation / schema
          |
          v
Phase 2 Auth + profiles
          |
          v
Phase 3 Donations + requirements + files
          |
          v
Phase 4 Matches + requests
          |
          v
Phase 5 Tracking + notifications + dashboards
          |
          v
Phase 6 Contact + external integrations + hardening
          |
          v
Phase 7 Contract/E2E release readiness
```

Some Phase 6 operational setup can begin with Phase 1 once infrastructure is selected. Contact is optional until approved. Matching and request implementation cannot safely begin before allocation and scoring decisions. Tracking cannot safely begin before participant permissions are decided.

## Cross-cutting test strategy (future implementation)

This phase adds no tests. When implementation is authorized, include:

- Endpoint contract tests for every route and exact schema/nullability/error code.
- Auth tests for token expiry/revocation, disabled accounts, password hashing, reset privacy, enumeration prevention and rate limits.
- Authorization tests for donor/NGO role restrictions and cross-tenant read/write attempts for every entity.
- Database migration, uniqueness, check constraint, rollback, referential integrity and transaction tests.
- Input tests for email/phone, enums, dates, coordinate bounds, quantity/radius/capacity, unsafe food and malformed IDs.
- File tests for valid formats, spoofed MIME, oversized bytes, count, dimensions, traversal names, unauthorized upload, storage outage/retry and cleanup.
- Concurrency tests for simultaneous request create/accept, donation quantity, duplicate transitions and status optimistic locking.
- Integration flows: donor register -> publish -> upload -> NGO discover/match -> request -> donor accept/reject -> tracking -> completion -> notifications/history/dashboard.
- Public contact spam/limits and email outbox retry tests if implemented.
- Logging/privacy checks for secrets and PII, CORS/CSRF strategy checks, dependency scanning, and API abuse/rate tests.
- Frontend integration checks for both roles with current response shapes and paths; separately test approved frontend contract changes because the repository has no frontend test script today.

## Initial delivery order by feature value

1. Infrastructure/decision gate and secure auth/profile.
2. Donor donation + NGO requirement CRUD with media and safety rules.
3. Matching and request allocation with race-safe acceptance.
4. Tracking lifecycle, notifications, role dashboards and public aggregate.
5. Contact/geocoding/production operational integrations and coordinated frontend mismatch fixes.
6. Full security/load/recovery and end-to-end release gate.

No phase authorizes changing frontend files by itself. Any required frontend contract changes (especially password reset, contact submission, token handling, pagination, and realtime claims) must be explicitly scheduled and authorized separately.
