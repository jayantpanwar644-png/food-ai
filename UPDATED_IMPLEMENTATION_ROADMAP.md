# Updated Implementation Roadmap

## Scope and status

`IMPLEMENTATION_PLAN.md` is preserved unchanged. This roadmap incorporates Phase 0 repository discovery and does not authorize backend code or frontend edits. Project evidence establishes the frontend contract and local proxy only; external services and business policies remain unverified. Previous estimate of 12-20 backend engineer-weeks assumes approved rules and reusable infrastructure.

## Readiness of original phases

| Original phase | Status | Can proceed | Blocking dependency |
|---|---|---|---|
| 0 Discovery/rules | Partially complete | Local inventory, decision register, owner questions | External service and product-owner confirmation. |
| 1 API/domain foundation | Not production-ready | Non-mutating design and contract cleanup | Runtime/DB/platform, domain lifecycle and operational standards. |
| 2 Auth/profile/security | Partially designable | Security design and endpoint contracts | Email provider, activation policy, secure reset UX and token approach. |
| 3 Donations/requirements/media | Blocked for production behavior | DTO outline | Safety/timezone/visibility/storage access and retention. |
| 4 Matching/requests | Blocked | Scaffolding discussion | Score eligibility, full/partial allocation, initiator/responder flow. |
| 5 Tracking/notifications/dashboards | Blocked for business behavior | Read-only shape review | Tracking starts at create; actor matrix; metrics/events/retention/scale. |
| 6 Contact/external ops | Partially designable | Provider-policy and ops inventory | Contact scope/recipient/retention and infra confirmation. |
| 7 Release readiness | Cannot start | Acceptance matrix | Backend, decisions, frontend mismatches and staging target. |

## Sequence and gates

### Phase 0A — Infrastructure owner inventory (no code)

Confirm current database/provider/version/extensions, identity/auth, object storage, email sender, durable job runner, hosting/region, secrets, CI/CD, Git policy, logging/metrics/alerts, backups and recovery. Reuse suitable approved systems. Do not copy secrets. Mark each as existing/reusable, existing/unsuitable, or not provisioned; do not infer absence from this repo.

**Exit:** named infrastructure owner confirms inventory, region, access, SLO, RPO/RTO and deployment path.

### Phase 0B — Product/operations approvals (no code)

Decide account verification and activation; food-safety acceptance/rejection; timezone and date semantics; allocation model; donor offer response/cancellation; tracking actors and evidence; address/phone/coordinate visibility; contact retention/response; dashboard formulas; notification events and retention.

**Exit:** every E-class item in `PHASE_0_DECISION_REGISTER.md` has an explicit rule, owner and acceptance case (or scope-out).

### Phase 1 — Architecture lock and contract correction

**Depends on 0A/0B.** Choose/reuse API runtime, DB, storage and email. Freeze exact status codes, response nullability, registration payload treatment, PUT semantics, list bounds and image URL access. Correct lifecycle: tracking row/history at donation publication, then link/update upon acceptance. Add `DonationAllocation` only if partial claims are approved.

**Exit:** architecture decision record, signed API contract, state diagrams, privacy matrix, threat model and deploy/restore design.

### Phase 2 — Foundation and identity

**Depends on Phase 1.** Implement configured API shell, errors, OpenAPI, migrations, logging/health, role/ownership policy, registration/login/me/profile, token expiry/revocation and reset email. The current UI cannot securely consume reset without exposing the token; coordinate front-end flow before release. If verification is required, build review capability before activation.

**Exit:** auth contract, reset privacy, IDOR and role tests pass; no secrets in logs.

### Phase 3 — Core records, safety and media

**Depends on Phases 1-2 plus safety/timezone/visibility/storage decisions.** Implement donation/requirement operations, server-derived safety, discovery, tracking created with donation, image persistence/validation, retry and cleanup. Use approved storage. Private images require signed URLs since browser `<img>` does not attach the bearer header.

**Exit:** both roles can create/view scoped records; expiry boundary tests pass; unsafe listings never match; upload and failure recovery pass; pre-acceptance tracking works.

### Phase 4 — Matching and requests

**Depends on approved scoring/allocation rules and Phase 3.** Implement versioned match scores and reasons, actionable-only results, request creation and response permissions. Use atomic DB transaction/conditional update for acceptance. If partial, use explicit allocation records; if full, enforce exclusive claim invariant.

**Exit:** scoring fixtures pass; concurrent accepts cannot over-allocate; all supported request initiators have a responding UI/API party; duplicate/stale operations fail safely.

### Phase 5 — Tracking, notifications and metrics

**Depends on lifecycle actor matrix and Phase 4.** Implement allowed transitions, append-only status history, notification generation/read operations and KPI aggregates. Keep current 15-second polling; cap/retain lists. A count-only poll or pagination needs a separately approved frontend change.

**Exit:** timeline, history, alert counts and metrics reconcile; no cross-user data; transition race and audit tests pass.

### Phase 6 — Contact, maps and operations

**Depends on provider/contact decisions.** Contact endpoint only if approved; frontend integration required. Confirm OSM/Nominatim usage policies and use approved provider/cache if needed. Deploy with TLS, secret store, logs/metrics/alerts, rate controls, backup/restore and rollback. Nominatim’s public service policy limits the application to one request/second and requires identifying Referer/User-Agent; OSM standard tiles are best-effort and policy-bound.

**Exit:** owner accepts service objectives; provider use compliant; recovery verified; no secrets in frontend bundle.

### Phase 7 — Contract and release verification

**Depends on all prior exits.** Run API, auth, authorization, DB, invalid input, media, concurrency, privacy, integration and recovery tests. Test current frontend-compatible routes. Separately authorize frontend fixes for secure reset, contact, donor-offer response, error handling and pagination if needed.

**Exit:** donor and NGO E2E acceptance, security/privacy gates, migration/rollback evidence, monitoring and runbook handoff.

## Frontend changes unavoidable for a complete secure product

1. **Password reset:** current component prints a returned token and has no route to enter a delivered email token unless response includes it. Secure reset requires email link/code handling in frontend.
2. **Contact:** handler is local-only; must call API and present loading/failure state.
3. **Donor offers:** if retained, NGO needs response controls; backend alone cannot resolve pending offers.
4. **Token security:** HttpOnly cookie/session needs Axios/context changes. Current localStorage bearer approach can be made short-lived but retains XSS token theft risk.
5. **Optional scale/reliability:** pagination or unread-count endpoint, history/notification action errors and partial dashboard failures require client work.

No client change is authorized here.

## Backend capabilities compatible with current client after decisions

- Register/login/logout/me/profile and role-scoped dashboard calls.
- Donation and requirement create/list/detail/delete plus the current multipart upload endpoint and field name.
- Match list/recalculate and current NGO-initiated request create/accept/reject path.
- Tracking list/detail/status and notification list/read/read-all.
- Static landing/about/404 requires no backend beyond public impact stats and currently external map use.

Service-only donation/requirement PUT and match detail have no page consumer; defer until a user workflow needs them. No WebSocket/SSE endpoint is required.

## Security gates before production

- Expiring/revocable session policy, Argon2id or approved password hash, reset secrecy, generic recovery response and abuse limits.
- Deny-by-default object/role/participant checks on every endpoint; role-specific PII serialization and cross-tenant IDOR tests.
- Parameterized SQL, allow-listed dynamic query identifiers, least-privilege DB user and constraint-backed state/quantity rules.
- Atomic, race-safe allocation/acceptance and lifecycle transitions.
- Byte-level media validation, bounds, ownership, URL/access policy and orphan cleanup.
- TLS/CORS/secrets, redacted logs, safe errors, backups/restore, monitoring, rollout/rollback.
- Approved safety rules, timezone logic, exact-location/contact policy and retention.

## Complexity

High. 12-20 backend engineer-weeks is a planning range after blocker decisions and assuming reusable infrastructure. Add time for service provisioning, verification/admin workflows, partial allocation, external provider onboarding, contact/reset client changes, data migration and compliance. No useful calendar estimate is possible until infrastructure and E-class decisions are confirmed.
