# Phase 0.5 Infrastructure Owner Checklist

## Purpose

Collect the minimum non-secret facts needed to reuse existing systems and freeze the backend architecture. This is a request for configuration metadata and ownership, **never credentials**. Do not paste passwords, API keys, tokens, private certificates, connection strings, secret values, user data, or screenshots that contain them. Use sanitized service names and secret-manager reference names only.

For each item, answer `exists and reusable`, `exists but unsuitable`, `not provisioned`, or `unknown`; include environment, service owner, evidence link/location (redacted) and constraints. “Unknown” is valid. Do not infer absence from this frontend repository.

## A. Database and schema

- Provider/product and hosting model (managed, self-hosted, on-prem); deployment region and environment separation (dev/staging/prod).
- Engine/version and allowed extensions (especially PostGIS, if available); connection method/network boundary (private network, proxy/pooler, TLS), not the connection string.
- Database/schema names may be provided if non-sensitive; never include username/password/URL/host if it is considered private. Prefer a sanitized topology diagram.
- Current schema ownership and migration tool; migration source repository/path; table/entity inventory and relationship diagram, including profiles, donations, requirements, requests, matching, tracking/history, images and notifications.
- Existing data ownership, retention, backup policy, encryption, row-level security or access-control conventions, and production change approval process.
- Transaction/isolation/locking capabilities and pool/connection limits relevant to simultaneous donation acceptance.
- Read/write account roles, service-account owner, least-privilege model and how credentials are delivered via secret manager. **Do not supply credential values.**
- RPO/RTO, backup frequency, point-in-time recovery, retention, restore-test date/result and recovery owner.

## B. Authentication and identity

- Existing identity provider/tenant, or confirmation that current application account auth is custom; environment and owner.
- Supported standards/flows (OIDC/OAuth2/SAML), user ID mapping, email verification, role/claim source and account lifecycle (pending/active/suspended).
- Current session/token model, lifetimes, refresh/revocation/logout behavior, MFA policy and app registration/redirect origins (safe identifiers only; no client secrets).
- Password hashing and reset/email ownership if custom auth; reset sender domain and verified sending capability (not credentials).
- Whether provider supports donor/NGO role membership and any approval process/admin console; available audit events.
- CORS/cookie/SameSite/CSRF constraints and frontend/API domain relationship.

## C. Hosting and deployment

- Hosting provider/product and account/team owner, region, network topology, ingress/reverse proxy/CDN/WAF, runtime/container standard and app service conventions.
- Existing API base domain/path and whether `/api` and `/uploads` are already routed anywhere; environment-specific URLs only if public/safe to share.
- CI/CD repository/project and deployment stages, approval gates, secret injection, artifact scanning, rollback mechanism and release owner.
- TLS certificate management, CORS allowlist, trusted proxy headers, request/body limits, rate limiting, health/readiness and autoscaling standards.
- Availability/latency SLO, expected users/traffic, peak concurrent uploads, data residency constraints, maintenance windows and cost ownership.
- Whether any current API gateway, service mesh or central authentication middleware should be reused.

## D. Image/file storage

- Existing service/product, account owner and region; public/private bucket/container policy and URL delivery mechanism.
- Supported signed URL lifetime, domain/CORS rules, upload/download limits, encryption, key rotation, malware/content scanning, quotas and lifecycle/deletion policy.
- Whether files are backed up/versioned, how orphan cleanup works, and how deletion requests propagate to replicas/CDN.
- Whether browser `<img>` can access approved image URLs without bearer headers; do not send storage credentials to browser.
- Existing policy for public donation images vs participant-only images and retention. Do not share actual bucket secrets or signed URLs.

## E. Existing APIs and third-party services

For each integration, record service/product, purpose, owner, environments, data sent, limits/SLA, contract/licensing and fallback. Do not include keys.

- Email/transactional messaging provider and sender verification for reset and approved contact alerts.
- Existing maps/geocoder/tile provider, routing service, OSM/Nominatim terms, API/domain configuration and traffic/attribution ownership.
- Notification provider/event bus/queue/job runner, if any.
- Any existing analytics, verification, fraud/safety or partner integrations relevant to FoodBridge workflows.
- Service-to-service authentication, webhook signing/retry/idempotency convention and data-processing agreements.

## F. Environment and secrets management

- Environment names and deployment-specific variable **names only**; do not provide values.
- Secret manager product, access owner, rotation cadence, audit log, break-glass policy and mechanism for local development secrets.
- Confirm no server secrets are exposed through `VITE_*`; Vite environment variables are client-visible.
- Configuration schema validation, secret scanning and deployment-time missing-variable behavior.

## G. Backup, recovery and operations

- Database and object storage backup schedule, retention, encryption, immutability/secondary region and restore owner.
- Approved RPO/RTO, last restore drill, runbook and data integrity checks.
- Central logs, metrics, tracing, alert routing, log retention/redaction and incident/on-call owner.
- Dependency/container/OS patch policy, vulnerability response, incident reporting, audit retention and access review.
- Recovery behavior for DB available but storage down, storage available but DB down, email provider outage and map/geocoder outage.

## H. Git and project governance

- Confirm remote host and repository ownership without posting remote URLs containing credentials/private identifiers.
- Branch protection, review/approval requirements, CI secrets access, release tags and change-management policy.
- Confirm which repository should contain backend code and whether monorepo/service separation is expected.

## Required response format

For every item, provide:

| Capability | Status | Provider / safe identifier | Environment/region | Owner | Evidence or link (redacted) | Constraint/decision |
|---|---|---|---|---|---|---|

Before sharing, remove credentials, tokens, connection strings, private keys, personal data and private tenant details. If an item cannot be shared, provide a yes/no or a sanitized diagram and identify the person who can validate it.

## Exit criteria

- Database/schema and migration owner confirmed.
- Identity/session and activation ownership confirmed.
- Hosting/deployment and environment boundary confirmed.
- Storage and URL access policy confirmed.
- Email and durable notification mechanism confirmed.
- Existing map/geocoder provider and usage conditions confirmed.
- Secret handling, backup restore, RPO/RTO, logging and release ownership confirmed.
- Architecture owner identifies reusable services and explicitly approves any new component.
