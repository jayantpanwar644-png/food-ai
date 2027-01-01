# FINAL INFRASTRUCTURE DECISION

**Status:** Proposed architecture for owner approval. No service/account has been created and no product policy is approved here. Owner confirmation that no production database, identity provider, hosting, or file storage exists is treated as verified input.

## Recommended baseline

| Layer | Recommendation | Rationale / boundary |
|---|---|---|
| Backend | Python 3.12+ and FastAPI, REST/JSON | Fits the existing Axios/JSON API and typed request/response work; async-capable, OpenAPI generation, Pydantic integration. Use synchronous SQLAlchemy sessions unless measured concurrent I/O justifies async. |
| Data | Managed PostgreSQL with PostGIS extension | Transactional donation/request/allocation workflow, relational integrity and geospatial radius filtering. Keep coordinates in PostGIS geography/geometry with SRID 4326; avoid a separate geospatial database. |
| Data access/schema | SQLAlchemy 2.x, Alembic, Pydantic v2 | Maintainable ORM, explicit migrations, typed input/output validation. Migration execution is a release job, not automatic web startup behavior. |
| Identity | Amazon Cognito User Pools as identity provider; API validates Cognito JWTs and maps `sub` to internal user | Reduces storage and lifecycle burden for passwords, reset, verification and token issuance. Preserve `/auth/*` API facade where practical so frontend keeps bearer token integration; current reset-token-display UX must change. Cognito does not decide NGO verification or domain roles. |
| Hosting | AWS ECS Fargate (API and worker containers), Application Load Balancer, private VPC for DB | Managed container runtime without Kubernetes; isolates application from database and supports separate worker scaling. More AWS operations and fixed network costs than a PaaS. |
| File storage | Private Amazon S3 bucket, server-issued short-lived presigned URLs | Durable object store; no public bucket. API authorizes before minting read/write URLs; validate and scan/re-encode uploaded images before making them available. |
| Email | Amazon SES for transactional mail (reset/verification and only approved notifications) | Integrates with Cognito and application delivery. Verify domain, configure SPF/DKIM/DMARC, bounce/complaint handling and production sending access. |
| Background work | PostgreSQL transactional outbox plus Amazon SQS standard queue and one small ECS worker | SQS handles retry/backoff and dead-letter queues; outbox prevents committing business state without recording a notification job. Do not use Redis/Celery unless a concrete workload needs it. |
| Observability | CloudWatch logs/metrics/alarms; structured JSON logs and correlation IDs; error reporting added only if operationally needed | First-party AWS integration; redact personal data and tokens. Define retention and alert owner. |
| Backups | RDS automated backups/PITR, encrypted snapshots, S3 versioning/lifecycle as needed; scheduled restore drills | Backups are not accepted until restoration is demonstrated. RPO/RTO must be owner-approved before production. |

## Alternatives considered

- **FastAPI vs Django/Node:** Django is stronger if an admin-heavy product is the main need; current frontend/API and small service scope do not require Django’s integrated admin. Node/NestJS is viable if team expertise is materially stronger there; no existing backend constrains the choice. FastAPI is recommended conditionally on Python operational competence.
- **Managed auth vs backend passwords:** Backend-managed auth offers maximum custom behavior and closest control, but makes this team responsible for password hashing, reset, verification, session rotation, abuse defense and incident response. Cognito is recommended to reduce that critical burden. API facade preserves current login/register request shape; frontend still needs secure reset and session-storage work. If Cognito custom-flow/region/legal requirements do not fit, revisit before freeze.
- **AWS managed containers vs PaaS:** Render/other PaaS is simpler and may be cheaper at low scale, but separates identity/email/storage choices and offers less unified network/IAM control. AWS ECS is recommended only if an AWS-skilled owner is assigned; otherwise a managed PaaS with managed PostgreSQL may be safer operationally.
- **PostGIS vs application-only distance:** PostGIS provides correct indexed radius querying and geographic distance; application-only calculations can be acceptable for tiny lists but grow inefficient and error-prone. PostGIS is a PostgreSQL extension, not a second service.
- **Hosted geocoder/maps:** No provider selected. Existing frontend hardcodes public OSM URLs. Approve a Leaflet-compatible managed provider after volume/privacy review; no public OSM production dependency is frozen. See [LOCATION_SERVICES_EVALUATION.md](LOCATION_SERVICES_EVALUATION.md).

## Account and service ownership

- One organization-owned AWS payer/root account with MFA, billing contacts and recovery controls. Individual engineers use federated IAM Identity Center roles, not shared root credentials.
- Product/domain owner controls DNS and sender domain; infrastructure owner controls AWS organization, environments, billing and service quotas.
- Application owner controls Cognito user pool configuration and role mapping; security owner approves token/session and reset settings.
- Named operations owner is accountable for deployments, alerts, backups and restore drills.
- No personal employee account should be the sole owner. Keep provider credentials out of Markdown and Git; use workload IAM roles and managed secret storage for unavoidable secrets.

## Unavailability behavior

- API/container outage: health checks remove unhealthy targets; frontend receives a safe unavailable state. No claims of guaranteed uptime without an SLA/operational target.
- PostgreSQL unavailable: writes fail closed with retryable safe errors; do not acknowledge a donation/request without durable commit. Restore from PITR/snapshot according to approved RPO/RTO.
- Cognito unavailable: existing tokens may validate offline until expiry; login, refresh and account changes fail closed. Do not create an alternate password path.
- S3 unavailable: metadata/write intent can be retried; do not return a successful upload until object verification; database remains source for media ownership/status.
- SES/SQS unavailable: preserve outbox, retry with bounded backoff; reset email cannot be treated as sent. In-app notification remains queryable if persisted.
- Geocoder/map provider unavailable: manual address/pin remains available where possible; display an explicit map error and preserve user-entered data.

## Freeze conditions

Approve stack only after the infrastructure and product owner accept estimated recurring cost, AWS regional/data-residency choice, responsibility model, RPO/RTO, location provider, identity/frontend changes, and product decisions in `PHASE_0_6_APPROVAL_CHECKLIST.md`. These recommendations are not approvals.
