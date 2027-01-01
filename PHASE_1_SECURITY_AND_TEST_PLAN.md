# PHASE 1 SECURITY AND TEST PLAN

**Status:** Plan only. No code or tests were added or run. Scope is a local prototype with synthetic data and ₹0/month infrastructure. This is not a production security certification.

## Trust boundaries

1. Browser/frontend: untrusted input and state. Route guards and localStorage do not authorize API operations.
2. FastAPI: validates input, verifies session, derives actor/role/org, applies ownership and transition checks. Never trust client role, owner IDs, safe flags, remaining quantity or match eligibility.
3. PostgreSQL/PostGIS: persistent source of truth; constraints and transactions protect invariants and concurrent writes. Bind ports to loopback.
4. Local media root: private filesystem outside frontend/static roots. API owns names and authorization. No public directory mount.
5. Mailpit: local SMTP catcher; receives test reset/verification email but never delivers to real mailboxes.
6. Local worker: separate process; consumes outbox idempotently. It has local-only credentials and may be offline.

## Security requirements

### Authentication and sessions

- Normalize email and enforce unique index. Hash passwords with Argon2id; never log/store plaintext.
- Use cryptographically random opaque bearer sessions. Store token hashes only, with creation, expiry and revocation state. Revoke on logout. Do not accept role claims from payload.
- Reject unknown, expired, revoked and inactive sessions with generic errors. Rate-limit login, registration and reset paths with bounded local controls.
- Forgot-password response is identical for known and unknown email. Reset token is random, hashed at rest, short-lived and single-use; deliver only through local Mailpit for testing. Never return or log reset token.
- Existing UI displays a reset token. Do not implement insecure compatibility. Defer usable reset until separately authorized frontend link/code support.
- Existing localStorage bearer increases XSS impact. Use synthetic data only and record frontend session-hardening follow-up.

### Role, ownership and privacy

- Every route applies current user, role, organization membership/ownership, resource visibility and state transition checks.
- Donor mutates only own donations/profile; NGO mutates only own requirements/profile; only participants see linked requests/tracking; notifications belong to one recipient.
- Derive donor/NGO IDs from authorized DB records. Reject client-supplied owner identifiers.
- Use role- and lifecycle-specific serializers. Keep exact contact/location data hidden until product approval.
- Public dashboard contains aggregates only. Verification evidence and audit data are never user endpoint payloads.

### Input, database and API

- Pydantic validates all fields; DB constraints enforce enum, positive quantity, coordinate bounds, uniqueness and FK integrity.
- Use SQLAlchemy bound parameters; no request-built SQL, identifiers or unallowlisted sort fields.
- Use transactions. Acceptance/allocation serializes competing requests with locks or conditional updates; never overallocate.
- Errors use detail string or field-error array. No stack traces, SQL, tokens, passwords, object paths or private addresses in responses.
- CORS allow only local Vite origin; no wildcard credentialed CORS. Bind API/database to loopback; no public tunnel by default.
- Cap request bodies, upload sizes and list responses. Use database-backed or process-local rate limiting with documented restart semantics.

### Private media and local infrastructure

- Store under a configured path outside public/, src/, dist/ or any static route.
- Generate random names; canonicalize and verify resolved path stays under root. Prevent traversal, symlink escape and overwrite.
- Enforce count/bytes, inspect magic bytes, allow only approved raster formats, reject active SVG/HTML, validate dimensions/pixel count, decode safely and strip EXIF GPS.
- Store owner, donation, checksum, detected type, size and delete state in DB.
- Authorize before returning bytes or minting short-lived signed URL. A signed URL is a bearer capability until expiry; do not log it. If unacceptable, require authenticated frontend fetch.
- Compose service ports are loopback only. Ignore local env files, media, venv, caches and dumps. Mailpit SMTP/UI are loopback only. Named DB volume is not removed by generic rollback.

## Test plan

Commands and cases below are planned for future implementation; no tests were run in this phase. Use disposable real local PostgreSQL/PostGIS for integration, not mock successful API responses.

### Infrastructure/configuration

- Validate compose config, start/stop services, query PostGIS extension and confirm ports bind only locally.
- Verify DB rows survive container restart and Mailpit captures a message.
- Missing config fails safely without printing values.
- Liveness and readiness distinguish process health from DB availability.

**Pass:** local-only ports, healthy DB, PostGIS available, volume persists and health reports dependency failure safely.

### Authentication

- Register donor and NGO; duplicate normalized email; invalid password/fields; attempted role escalation.
- Correct/wrong login, session uniqueness/hash, current user, logout, expired and revoked session.
- Forgot password for existing/unknown account returns same body/status shape.
- Reset expired, malformed, replayed and concurrent redemption; confirm session invalidation if selected.
- Assert reset token is absent from JSON, application logs and DB plaintext; inspect only Mailpit local inbox for link.

**Pass:** invalid credentials do not reveal account existence; logout revokes; reset is single-use and expires.

### Authorization and isolation

For each protected endpoint test no token; wrong role; wrong owner; wrong participant; altered numeric ID; client-supplied owner/role/status/safety/remaining quantity; cross-user media/notification access.

**Pass:** no body field, query change or React route guard can cross donor/NGO or user boundary; inaccessible records do not disclose sensitive existence.

### Validation and database safety

Test missing/extra fields, malformed ID, strings at/over length cap, invalid enum, bad email/phone, negative/zero quantity, invalid coordinate, radius/capacity, date/time ordering and approved expiry policy. Test SQL metacharacters in every text field, FK/unique constraints and transaction rollback.

**Pass:** invalid request yields stable 422 detail; text remains literal; failure changes no partial business state.

### Donation, matching, requests and concurrency

Test CRUD and visibility; approved safety/expiry rules; approved score fixtures; request role/quantity/duplicate checks; concurrent exclusive acceptance or partial total allocation; retry after response loss.

**Pass:** only signed state transitions occur; allocation never exceeds donation quantity; competing requests resolve deterministically and retries do not duplicate effects.

### Media

Test valid and invalid formats, spoofed MIME, oversized bytes, file count, dimensions, traversal/symlink path, unauthorized read/write, expired signed URL, DB/disk failure, partial multi-file upload, cleanup and EXIF stripping.

**Pass:** only allowlisted files persist; unauthorized users receive no bytes; all resolved paths stay inside private root; API does not claim success before durable file/metadata state is known.

### Worker, notifications and email

Test outbox written atomically with domain change; SMTP failure/retry; duplicate job idempotency; invalid job quarantine; worker stopped then restarted; unread count/read-all isolation. Test reset/verification delivery only in Mailpit.

**Pass:** committed events remain processable, no duplicate business effect, notifications are recipient-scoped and no public email leaves local environment.

### Dashboards, contact and compatibility

Test public stats expose no PII; donor/NGO metrics reconcile only after formulas approved; all response schemas/nulls match current TypeScript types; arrays remain bare and notifications retain wrapper. Test contact only after endpoint and UI integration are authorized.

**Pass:** existing pages display persisted results; no mock success response; contact remains explicitly disconnected until frontend calls API.

### Backup/restore and regression

Dump local DB, restore to clean disposable DB, verify PostGIS/data/constraints; separately copy/restore media and verify checksums. Restart DB/worker and test retry. Run frontend build only in an authorized implementation phase.

**Pass:** restore recovers usable relational and file state; rollback does not delete volume; security and integration suites pass.

## Frontend changes needing separate authorization

- LoginPage and API service: secure email reset link/code; current UI reveals reset token.
- ContactPage/API service: actual POST and loading/error/receipt.
- AuthContext/API service: token storage hardening and clear in-memory auth on 401.
- Media display: authenticated fetch if signed URLs are rejected.
- NGO offer response, cancellation, pagination and visible failure feedback only after product approval.
- No layout, style, color, animation or route redesign is needed for backend foundation.

## Local demo release gate

Show a demo only with synthetic records, local API/database binds, passing cross-role access tests, private image tests and Mailpit-only email. Do not call it production-ready or food-safety certified. If role privacy or business state rules are not approved, block the affected operation rather than inventing behavior.
