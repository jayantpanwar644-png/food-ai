# FINAL SYSTEM ARCHITECTURE

**State:** Proposed, not provisioned. The existing React/Vite frontend remains the client. The API should preserve current HTTP/JSON routes where safe; known contract changes are listed below.

## Logical architecture and trust boundaries

```text
[Public internet / user browser]
  React + Vite + Axios + Leaflet
  - untrusted input; browser-held access token today
  - public map/geocoder requests only to approved provider
        |
        | HTTPS, bearer access token; same-origin API preferred
        v
[Edge boundary: DNS + TLS + WAF/rate controls + ALB]
        |
        v
[Private application boundary: ECS Fargate]
  FastAPI API
   |-- request validation / rate limit / correlation ID
   |-- Cognito JWT verification -> internal user/role/ownership authorization
   |-- domain services: donations, requirements, matching, allocations,
   |   tracking, notifications, media, contacts, dashboards
   |-- SQLAlchemy transaction + outbox write
   |-- presigned S3 upload/download authorization
        |             |                   |
        |             |                   +----> [Private S3 bucket]
        |             |                         object bytes; API owns authorization metadata
        |             |
        |             +----> [SQS queue] ----> [ECS worker]
        |                                  retry/DLQ; email and approved async tasks
        |                                               |
        |                                               +--> SES
        v
[Private data boundary: RDS PostgreSQL + PostGIS]
  source of truth for users/orgs, food, requests, allocations, tracking,
  media metadata, notifications, audit and outbox

[Operations boundary: IAM roles, Secrets Manager, CloudWatch, backups]
  no secrets in browser or repository; operators have scoped access and audit
```

### Data ownership and trust

- Browser requests are untrusted. Backend revalidates all fields and derives actor/organization identifiers from a verified identity, never from client-supplied ownership IDs.
- Cognito owns credentials and identity lifecycle identifiers. Application database owns profile, role, organization, verification, domain permissions, and lifecycle data. Store Cognito `sub` as a unique external identity key.
- PostgreSQL is the canonical source for business state. S3 stores bytes only; media metadata, ownership, access policy, checksums, and deletion state live in PostgreSQL.
- SQS is transport, not a source of business truth. Outbox rows committed with business changes let workers retry safely. Notifications are persisted before delivery.
- SES receives only message content/recipient necessary for delivery; keep logs redacted. Geocoding provider receives only approved address query data; exact-coordinate disclosure requires an explicit privacy decision.

## Request and event flow

1. Frontend sends HTTPS request to the API. Access token is verified for issuer, audience, signature, expiry and allowed algorithms.
2. API resolves internal `User` and organization membership; role, ownership and lifecycle checks run before service operations.
3. Pydantic validates shape/limits; domain service validates current state and product rules.
4. SQL transaction performs the change and writes audit/outbox records atomically. Donation acceptance/allocations use row locks or conditional updates and database constraints to prevent over-allocation.
5. Worker consumes outbox jobs through SQS with idempotency keys, retries transient failures, and sends approved SES messages. Poison jobs go to DLQ with an operator alert.
6. Frontend continues polling persistent notifications; no WebSocket/SSE is needed for current UI.

## Service responsibilities

| Service | Responsibility | Failure handling |
|---|---|---|
| FastAPI | HTTP contract, validation, auth verification, authorization, domain orchestration, safe errors | Horizontal stateless scaling; bounded timeouts; readiness fails if required DB unavailable. |
| Cognito | User credential/identity operations, verification/reset delivery integration, token issue | Fail closed for new auth; API validates existing signed token until expiry. Domain org-review remains application-owned. |
| PostgreSQL/PostGIS | Transactional state and geospatial candidate lookup | Automated backups/PITR, private networking, least-privilege roles, tested restore. |
| S3 | Private image objects | Short-lived presigned access, lifecycle cleanup, versioning/retention only as required. |
| Outbox/SQS/worker | Reliable asynchronous notifications, cleanup and future due tasks | Retry with backoff, idempotent consumers, DLQ and replay procedure. |
| SES | Transactional email | Outbox retry, bounce/complaint suppression; never expose provider response to users. |
| CloudWatch | Logs, service/database/queue alarms | Restricted access and retention; redact PII/secrets; alert routing owner. |

## Frontend compatibility and required later changes

- Keep `/auth/login` and `/auth/register` API facade if possible; API can exchange credentials with Cognito and return current `access_token` plus user profile response. Confirm exact Cognito flow and token claim/role mapping.
- Password reset must not return a reset token in JSON. Frontend needs email-link/code completion UX and generic response.
- Current image `<img>` requests do not use Axios bearer headers. Prefer API-authorized short-lived signed read URLs, with visibility controls and expiry behavior, or approve a frontend fetch change.
- Contact form currently submits locally. A persisted/contact endpoint needs frontend request, loading, error and success handling.
- Existing public OSM geocoder/tile URLs are hardcoded. Configure an approved provider and required attribution through a reviewed frontend change.
- Donor-originated offers lack an NGO response workflow. The backend can represent them only after product approves actor/state rules and frontend adds NGO response controls.
- Current client lacks pagination handling. Initially keep response compatibility with bounded lists; add explicit cursor pagination and client updates before result size requires it.

## Not included without evidence

No Kubernetes, Redis, search cluster, ML platform, WebSocket service, SMS, analytics warehouse, separate geospatial database, or microservice fleet. Matching starts as a versioned deterministic domain service and may run in-request or as a queued recalculation after workload measurements. A separate worker and SQS are justified by durable email/retry needs, not real-time delivery.
