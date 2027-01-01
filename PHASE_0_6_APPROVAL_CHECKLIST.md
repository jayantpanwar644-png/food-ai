# PHASE 0.6 APPROVAL CHECKLIST

**Purpose:** Record approvals needed to freeze an implementable architecture. This is a blank checklist; no approval is represented by this document. Do not place passwords, API keys, tokens, private connection strings or recovery codes here.

## A. Infrastructure and account ownership

- [ ] Confirm organization-owned AWS account/payer, billing contact, MFA/root recovery owner, IAM Identity Center and environment/account separation.
- [ ] Approve AWS region and data-residency constraints (India region if applicable); confirm required services are available there.
- [ ] Name accountable owners for AWS, DNS/domain, app deployment, DB/backups, security incident response, billing, email sender reputation and on-call alerts.
- [ ] Approve static frontend hosting/CDN and API domain/TLS ownership.
- [ ] Approve cost ceiling and date-stamped estimate from AWS Pricing Calculator using traffic assumptions.
- [ ] Approve support plan, service availability target, numeric RPO/RTO and restore-drill schedule.

## B. Technical architecture

- [ ] Approve FastAPI/Python, PostgreSQL/PostGIS, SQLAlchemy 2, Alembic and Pydantic, conditional on team operation skills.
- [ ] Approve ECS Fargate + ALB + private RDS, or select a managed PaaS alternative with equivalent DB/network/recovery controls.
- [ ] Approve Cognito API-facade approach or explicitly choose backend-managed credentials after security review.
- [ ] Approve private S3, presigned URL flow, SQS/outbox worker and SES transaction email.
- [ ] Approve CloudWatch logging/alerts, log retention and redaction; identify alert recipients.
- [ ] Approve database migration ownership/release process and schema rollback/forward-fix policy.
- [ ] Approve provider-neutral map/geocoder decision inputs and select vendor only after usage/privacy review.

## C. Product-owner decisions still required

For each row select an alternative, record the owner/date, and link testable acceptance criteria. “Use recommended default” is an explicit approval; silence is not.

- [ ] **Account/organization activation:** email verified vs manually reviewed vs other; who can transact while pending; evidence and appeals.
- [ ] **Food safety:** accepted category/condition/storage rules, preparation/expiry/safe-consumption interpretation, invalid/draft behavior, rule owner and safety disclaimer.
- [ ] **Matching:** hard eligibility filters, ranking formula/weights, score threshold, explainability, freshness, tie-break and manual override.
- [ ] **Allocation:** exclusive full claim vs partial allocation; reservation expiry/release; quantity units/rounding; simultaneous requests behavior.
- [ ] **Donor-originated offers:** retain or remove; NGO response actions, deadlines and notifications.
- [ ] **Cancellation:** allowed actors/states, post-acceptance release behavior, reasons and refund/cleanup implications if any.
- [ ] **Tracking:** lifecycle stages, actor-per-stage matrix, event correction, proof requirements, and lifecycle unit (donation vs allocation).
- [ ] **Privacy:** coarse vs exact discovery location; phone/address disclosure by role and request state; data sent to map/geocoder vendor.
- [ ] **Notifications:** in-app event list, email event list, preferences, retention, dedupe and delivery expectations.
- [ ] **Contact form:** persist vs email-only vs disable; recipient, spam handling, acknowledgement, retention/deletion and response expectations.
- [ ] **Images:** formats, limits, public/private audience, retention, moderation/scanning, deletion and failed upload behavior.
- [ ] **Data deletion/audit:** account and donation deletion/anonymization, retention, legal hold, audit fields/access and backup expiry.
- [ ] **Dashboard metrics:** exact formulas, lifecycle states, time window/timezone and any people-fed/meal conversion source.
- [ ] **Timezone:** single operating zone (possibly Asia/Kolkata), per-organization zone or another model; date-only vs instant rules.
- [ ] **API semantics:** status codes, nullable fields, error envelope, pagination, PUT/PATCH, idempotency and compatibility changes.

## D. Security and privacy approval

- [ ] Approve short-lived access token plus refresh/session strategy; authorize frontend change from localStorage and CSRF/origin controls if cookies are selected.
- [ ] Approve secure email reset UX; remove reset-token echo from browser response and implement link/code flow.
- [ ] Approve Cognito account activation settings separately from organization review; admin/operator MFA and privileged role workflow.
- [ ] Approve least-privilege IAM, private DB, encryption, secret handling, key rotation, rate limits and file validation.
- [ ] Approve data inventory, log redaction, address/phone/coordinate privacy, retention/deletion schedule and provider DPA/subprocessors.
- [ ] Approve audit scope and access policy; confirm incident contact and breach-response owner.

## E. Frontend compatibility work to schedule

- [ ] Reset password link/code flow and generic “if account exists” result.
- [ ] Auth/session storage integration (if refresh cookie/BFF selected) and 401 state reset behavior.
- [ ] Contact form API submit with loading/error/success and abuse feedback.
- [ ] NGO response to donor-originated offers, if retained; cancellation and actor-specific tracking controls if approved.
- [ ] Signed media URL expiry/refresh handling and upload failure retry behavior.
- [ ] Provider-configurable map/geocoder with correct attribution and service outage state.
- [ ] Pagination contract/client behavior before bounded result caps are reached.
- [ ] Dashboard metric labels and missing/error/empty state semantics.

## F. Freeze gate

Architecture may be marked **FROZEN FOR IMPLEMENTATION** only when:

1. Infrastructure owner signs service/region/account/cost/RPO/RTO ownership.
2. Product owner resolves all schema- and workflow-blocking decisions (allocation, food safety, activation, matching, lifecycle, privacy, retention, timezone).
3. Security owner accepts identity/session/reset, object access, threat controls and data handling.
4. Frontend/API owner accepts the contract delta and schedules required UI changes.
5. Implementation plan includes migration, staging, backup restore, endpoint/security/concurrency tests and deployment rollback criteria.

**Current status:** Not approved. User’s confirmation removes the prior “unknown infrastructure existence” blocker but does not create accounts or constitute product/security approval.

## Exact next phase after approvals

**Phase 1 — Foundation implementation** (only after freeze gate): create repository backend structure, environment/configuration contracts, health/readiness endpoints, CI/security checks, infrastructure-as-code for the approved non-production environment, PostgreSQL/PostGIS connection and first reviewed migrations for identity/organization. Do not begin production deployment until staging restore, auth tests and security acceptance criteria pass. Product-dependent donation/allocation schema follows only after the relevant decisions above are signed.
