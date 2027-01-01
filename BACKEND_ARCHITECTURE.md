# Backend Architecture Proposal

## Decision basis

This repository contains a React/Vite frontend only. It expects JSON at `VITE_API_BASE_URL` (default `/api`, example `http://localhost:8000/api`) and `/uploads` through the Vite proxy. No backend, database, deployment, or storage implementation was found. This proposal is compatible with those expectations, not a claim about current infrastructure. Before implementation, inspect the organization’s current identity, database, object storage, email, hosting, and observability services and reuse suitable infrastructure.

## Recommended baseline

- **API:** Python 3.12+, FastAPI, Pydantic schemas, SQLAlchemy 2, Alembic migrations. FastAPI is an inference from port 8000 and frontend parsing of `detail` errors, not a confirmed requirement.
- **Database:** PostgreSQL as source of truth. Prefer PostGIS for radius/distance queries and spatial indexes. If unavailable, use a tested geospatial service query first and revisit PostGIS with actual scale evidence. Preserve frontend numeric `latitude`/`longitude` fields in JSON.
- **Authentication:** Argon2id password hashes; short-lived signed access tokens; configurable expiration; active-account checks; secrets in managed secret storage. Current frontend stores bearer token in localStorage. That raises XSS impact. Preferred secure HttpOnly cookie/session auth requires frontend coordination; if frontend must remain unchanged, use short expiry, strict CSP, reauthentication, secret rotation/revocation and document residual XSS risk. Decide stateful sessions or jti revocation if immediate logout/revocation is required.
- **Authorization:** current-user dependency plus service-level role, ownership, and participant checks for every operation. The frontend route guard is not security. Use purpose-specific serializers for public, donor, NGO, and accepted participants to limit address/phone exposure.
- **API:** REST JSON with current paths and field names. Keep current bare-array list responses for compatibility, with bounded limits and coordinated pagination later. Use UTC ISO-8601 datetimes, stable snake_case fields, explicit nullable fields, numeric IDs. Use a consistent error body with `detail` string or validation array to match `extractErrorMessage`; publish OpenAPI.
- **File storage:** use an existing object storage provider if available (S3-compatible or cloud). DB stores keys and metadata; local filesystem only for development. Validate bytes/MIME, file count, size, dimensions; sanitize names; strip EXIF; check active content; set private/public access and retention policy. Return `/uploads/...` or absolute URLs compatible with the current image rendering/proxy. Add cleanup for abandoned uploads.
- **Background processing:** no queue for basic CRUD. Use transactional outbox and a worker for email, notification dispatch, image cleanup and expensive match recomputation when scale warrants; first reuse an existing worker/queue service. Persist user-visible notifications with business transactions.
- **Realtime:** no WebSocket/SSE initially: frontend uses 15-second notification polling and has no realtime client. Add only after measured need and coordinated frontend change.
- **Maps/geocoding:** current Leaflet uses OSM tiles and browser-side Nominatim. Confirm provider terms and expected traffic. Prefer an approved geocoding provider or compliant proxy/cache if needed. Geocoding outage must not block manually pinned coordinates or CRUD; don't persist third-party address text as authoritative without user confirmation.

## Component view

```text
React/Vite
  | HTTPS REST JSON + multipart, current bearer-token behavior
  v
FastAPI routers -> auth/authorization -> domain services
                                      |             |
                                      v             +-> outbox worker -> email (optional)
                               PostgreSQL/PostGIS
                                      |
                              object storage
```

Keep HTTP handlers thin. Domain services enforce safety, matching, request allocation and lifecycle transitions. Database constraints protect invariants. Never trust client-supplied owner IDs, role, safety result, match score or status authority.

## Proposed entities and invariants

| Entity | Core fields/relations | Constraints and notes |
|---|---|---|
| User | id, normalized email, password hash, role donor/ngo, name, phone, active, timestamps | Unique email; never serialize hash. Verification state is undecided. |
| DonorProfile | user, organization name/type, address/city/point, contact, FSSAI, bio, verified | One-to-one User; don't infer verification from signup. |
| NGOProfile | user, organization, registration number, focus, address/city/point, radius, capacity, bio, verified | One-to-one; positive bounded radius/capacity. |
| Donation | donor, unique code, food/category/description, available and remaining kg, preparation/expiry/safe deadline, condition/storage, people, pickup/contact, safe flag/notes, status | Positive decimals; remaining in `[0,available]`; spatial/status indexes; server-owned safety result; state machine. |
| DonationImage | donation, object key, safe file name, content type, bytes, primary flag, timestamp | FK and ownership; count cap; server-inspected metadata. |
| FoodRequirement | NGO, code, food/category, amount/people, location/point, radius, delivery deadline, notes/status | Unique code; positive amount; spatial/status indexes. |
| MatchResult | donation, requirement, parties, overall/factor scores, algorithm version, eligibility, explanation JSON, timestamps | Derived/recomputable; define pair/version uniqueness and score retention policy. |
| DonationRequest | donation, requirement, NGO, donor, match, qty/time/message, initiator, status, timestamps | State machine; indexes by participant/status. Allocation must be concurrency safe. |
| TrackingRecord | donation/allocation, NGO, current stage, milestone timestamps, notes, volunteer details | Link to accepted request; clarify one-per-donation vs one-per-allocation. |
| StatusHistory | tracking, old/new status, actor, notes, timestamp | Append-only audit, created in same transaction as transition. |
| Notification | user, title/message/type, related entity/link, read state/time | Always user scoped; generated with domain event/outbox. |
| PasswordResetToken | user, hashed token, expiry, used timestamp | Single-use, short expiry, rate limited; persist hash, not raw secret. |
| ContactInquiry (proposed) | name/email/message, state/timestamp | Add if contact submission is in scope; public spam/rate limits. |

Use foreign keys, check constraints, unique constraints, and indexes on owner/status/time. Decide soft vs hard delete and retention before implementation; preserve audit history. Use decimal quantity columns rather than binary float.

## Transaction and domain behavior

1. **Create donation:** validate role and inputs; apply approved safety rules; persist listing and initial lifecycle history atomically. The current UI uploads images afterward, so make retry safe and clean up partial uploads. Do not claim image success in the create response. Exact safety rules are a product decision.
2. **Create request:** verify available/safe/unexpired donation, participant, quantity, requirement ownership and compatibility; prevent duplicate active requests. Return 409 on stale/competing state.
3. **Accept request:** lock donation or use conditional update/serializable transaction. Validate pending state and allocation; update request, donation quantity/status, tracking, initial history atomically; emit notifications after commit through outbox. Whether one full claim or partial allocation is allowed is unresolved.
4. **Reject request:** conditional pending -> rejected; timestamp and notify requester. Never silently modify accepted request.
5. **Tracking:** permit only approved next stages and authorized participant; write status and append-only audit together. The UI offers identical next-stage control to donor and NGO, but actor rights must be decided.
6. **Matching:** start with deterministic, versioned scoring unless an actual ML requirement is confirmed. UI declares weights: category 25%, quantity 20%, distance 20%, freshness 20%, pickup feasibility 15%, and labels thresholds 90/75/50. Define actual formulas, eligibility, reason semantics, and refresh triggers before implementation. Bound and protect recalculation; don't claim model-based AI without a defined model.
7. **Dashboards:** define time zone, status inclusion, estimation rules and aggregation windows. Cache public aggregates only if needed; never leak private rows through public stats.

## Security and privacy

- HTTPS, restrictive CORS allowlist, trusted proxy/host settings, request size/time limits, input validation, edge security headers.
- Argon2id; login/reset throttling; generic forgot-password response for existing and unknown accounts; hashed single-use reset tokens; no credentials/tokens in logs; never return reset secrets.
- Check account active state and token expiry/revocation on each request. Document token lifetime and logout semantics.
- Enforce row ownership and role on every query/mutation, including path/query/body IDs; test cross-tenant IDOR. Return only data appropriate to relationship/state.
- Validate uploaded content from bytes; reject SVG/active content; bound size/count/pixels; sanitize names; prevent traversal; malware scan if required; scoped storage access and safe caching.
- Exact coordinates, phone and street addresses are sensitive. Restrict access by business state. Do not expose private organization coordinates through public endpoints.
- If moving auth to cookies, add CSRF protection. With current bearer localStorage, apply CSP and XSS prevention and document residual risk.
- Audit auth, allocation, and lifecycle actions without secrets/unnecessary PII. Define privacy retention/deletion and incident response.

## Operations and resilience

Configuration should validate database URL, token settings, frontend origins, storage, public media URL, mail, rate limits, and logging at startup. The current `.env.example` only specifies the frontend API URL. Add readiness/liveness endpoints, migration procedures separate from serving, pool sizing, graceful shutdown, backup/restore and migration rollback. Structured logs should include request ID, route, status, latency and actor ID while redacting secrets and contact contents. Metrics: request latency/errors, DB pool, auth failures, rate limits, upload outcomes, match work, outbox lag and notification counts. Bound third-party timeouts/retries; workers must be idempotent; never keep DB transactions open during external calls. Deploy stateless API replicas behind TLS ingress with managed DB/object storage if that matches existing infrastructure and data residency. Tune queries/indexes before adding cache or queue complexity.

## Risks and decisions

1. Existing organization infrastructure is unknown and must be checked before choosing replacements.
2. Verification, safety rules/liability, match formulas, claim allocation and lifecycle actor rights are absent from source.
3. LocalStorage token risk cannot be fully removed without frontend coordination.
4. Two-step upload can leave a listing without images; recovery/idempotency needs design.
5. OSM/Nominatim production use and usage policy need confirmation.
6. UI expects unpaginated arrays and exact current shapes; changing those requires frontend contract coordination.
7. Contact form needs an API but currently fakes success. Password-reset response/UI currently permits token exposure and must not be used in production as-is.
8. “Live tracking” has no live location updates or push transport.

## Acceptance criteria

- Every frontend call has a request/response/error contract and role scope.
- DB constraints protect identity, quantities, state, and referential integrity.
- Concurrent accept tests cannot over-allocate.
- Cross-role/tenant ID guessing cannot read or mutate records.
- Upload tests cover byte validation, limits, ownership and cleanup.
- No reset secrets or credentials are returned/logged; token lifecycle is documented.
- Existing dev `/api` and `/uploads` behavior remains compatible, or required client changes are explicitly listed before implementation.
