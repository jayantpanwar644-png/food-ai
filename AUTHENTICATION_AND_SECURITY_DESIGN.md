# AUTHENTICATION AND SECURITY DESIGN

**Status:** Security design proposal. Cognito is the recommended credential provider; exact flow, frontend changes, product activation policy and security review remain approval gates.

## Identity and sessions

- Cognito User Pools own password credentials, sign-in, reset, email verification and token issuance. The application database stores an immutable Cognito `sub` mapping to internal `User`, role, organization membership, activation and verification state.
- Keep an API facade for current `/auth/register`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/me` where viable. Facade translates provider operations and returns a stable API contract. Provider errors must be normalized; never reveal whether an email exists.
- Validate JWT signature against provider JWKS with pinned issuer/audience, permitted algorithm, expiration/not-before, token use and key rotation. Cache JWKS safely; fail closed when validation cannot be established. API authorization must query current internal role/status, not trust a stale client role field.
- Access tokens should be short-lived. Refresh/session strategy must be selected with frontend owner: current localStorage bearer storage is vulnerable to token theft under XSS. Prefer a Secure, HttpOnly, SameSite refresh cookie and in-memory access token or a backend-for-frontend session. Cookie mode requires CSRF protections and Axios credential/config changes. Do not claim this can be fixed backend-only.
- Do not put long-lived Cognito secrets or app client secrets in the browser. Public browser client IDs are identifiers, not secrets; enforce callback/origin and flow restrictions.
- Registration role is untrusted input. Allow only approved self-registration roles; admin/reviewer grants require privileged workflow. Organization status is separate from email verification and does not become “verified” automatically.

## Password reset and verification

- Use provider-issued, expiring, one-time reset challenge/link. Public response is generic for known/unknown accounts and contains no token. Never log reset token or password.
- Existing frontend displays a `reset_token` and switches to reset form only when it receives one. This is insecure and incompatible with a safe flow; require a frontend update to accept a link/code sent by email and submit new password.
- Verify sender domain and configure SPF, DKIM and DMARC; monitor bounce/complaint. Ensure Cognito/SES production sending mode and quotas are approved before launch.
- Email verification only confirms mailbox control. NGO legitimacy and donor business verification require an explicitly approved separate review process; do not conflate statuses.

## Authorization model

Every endpoint applies authenticated identity → internal account active → role → organization membership/ownership → resource visibility → state transition. Deny by default. Use service-level policy functions and query scoping so a user cannot read an inaccessible resource before an object-level check.

| Resource/action | Required check |
|---|---|
| Profile | Self; role/kind immutable except approved admin workflow. |
| Donation | Donor owner for update/delete; NGO visibility only by approved listing and privacy rule; accepted request does not grant blanket account access. |
| Requirement | Owning NGO organization; response requester cannot change requirement owner. |
| Request/allocation | Participant plus approved initiator/responder transition; derive party IDs from source entities; atomic quantity checks. |
| Tracking | Participant in linked donation/allocation and authorized actor for next transition; append event. |
| Notification | Recipient only; mark-read idempotent. |
| Media | Owner/approved participant and visibility state before minting short-lived URL. |
| Contact | Public, tightly rate-limited; no account data disclosure. |
| Admin/verification/audit | Separate privileged role, least privilege, MFA, audited access. |

Exact actors and transitions remain product decisions; security requirement to enforce whichever approved matrix is mandatory.

## Web/API controls

- TLS only, strict CORS allowlist, security headers, trusted-proxy configuration and request-size/time limits.
- Rate-limit login, reset, registration, contact, upload, match recalculation, notification polling and expensive geospatial queries. Add provider/WAF controls where justified; return `429` with retry guidance.
- Pydantic validation plus DB constraints; normalize email/phone; bound strings, arrays, file count/bytes and pagination. Reject unknown status transitions and client-supplied derived ownership/safety/remaining quantity.
- SQLAlchemy parameterized statements; no string-built SQL from request data. Use least-privilege DB roles and transaction boundaries. Row lock/atomic conditional update for concurrent acceptance; test simultaneous claims and allocation totals.
- CORS is not authorization. Avoid broad wildcard origins with credentials. CSRF protection required if cookie-auth is selected.
- Use generic auth errors, consistent error schema, no stack traces, tokens, SQL, object keys or personal addresses in error responses. Correlation IDs must not be attacker-controlled without validation.

## Image/file security

- S3 bucket private, public access blocked, encryption at rest, TLS, restricted IAM, lifecycle policy and access logging as privacy permits.
- API generates constrained presigned upload/read URLs tied to a Media record, short expiration, expected key/content length/type and owner. Treat signed URLs as bearer secrets; do not log them. Client URL expiry behavior needs integration design.
- Server checks magic bytes, decoded format, dimensions, file size and count; reject SVG/HTML/executable content; re-encode raster images where appropriate, strip EXIF GPS/metadata by default, scan if available/required. Product decides accepted formats and retention.
- Use random server object keys and quarantine until validation. Prevent path traversal, overwrite, content-type spoofing, decompression bombs and cross-tenant reads. Clean failed/orphan uploads and honor deletion schedule.

## Privacy, audit and reliability

- Minimize address and phone disclosure; coarse discovery and exact details only to approved participants is recommended but requires product approval and UI compatibility changes.
- Keep personal data out of logs/metrics; define data retention, deletion/anonymization, audit access, backup expiry and legal holds with product/privacy owner. Encrypt RDS/S3/backups; use KMS-managed keys if AWS account policy requires.
- Audit account/organization verification, role changes, donation edits, request/allocation transitions, tracking events, media access policy changes and admin access. Audit logs must be append-oriented and access restricted.
- Use outbox + idempotent worker and SQS retry/DLQ; do not lose committed business events. Monitor database saturation, error rates, queue age/DLQ, auth failures, mail bounce, storage growth and backup success.
- Define restore test, incident response, credential/key rotation and provider compromise procedures before production. Backups do not replace access control or deletion policy.

## Mandatory before production

TLS and private DB networking; strong role/ownership authorization; secure token/reset flow; rate limiting; server-side file validation/private access; encrypted storage/backups; least-privilege IAM/DB roles; audit/security logs with redaction; tested restore; secret scanning/rotation; dependency vulnerability management; incident contact and alerting. WAF, MFA for end users, advanced fraud models, multi-region failover and dedicated security analytics are optional unless threat/risk review requires them. MFA for privileged operator/admin identities is mandatory.
