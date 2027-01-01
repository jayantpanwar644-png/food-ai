# Phase 0 Blocker Resolution Report

## Status

Local-code facts and technical defaults have been established. External infrastructure and business rules remain unverified/unapproved. Phase 0 repository discovery is complete; owner discovery and decision approval remain. No assumptions below are treated as approved product policy.

## 1. Tracking lifecycle and acceptance

- **Frontend expects:** donor can open tracking before NGO acceptance; initial lifecycle is Donation Created and page says awaiting acceptance. Acceptance proceeds through later milestones.
- **Backend must support:** create tracking record and initial history atomically with donation; nullable NGO/request/allocation; acceptance updates and links this record, then appends Donation Accepted.
- **Existing infrastructure:** none found in repo; database unknown externally.
- **Default:** one lifecycle per donation if exclusive claim; per allocation if partial claim.
- **Decision:** product owner chooses lifecycle unit and pre-accept visibility. **E: blocks tracking schema/transitions.**
- **Risk:** broken dashboard links, duplicate or conflated delivery histories.

## 2. Exclusive full claim vs partial allocation

- **Frontend expects:** detail and NGO dashboard request all remaining quantity; match flow requests min(remaining, requirement); donor accept copy says donation is locked.
- **Backend must support:** race-safe quantity reservation, stale-state rejection and remaining quantity consistency. Partial allocation requires allocation rows and per-allocation tracking.
- **Existing infrastructure:** no DB provider/config in repository.
- **Default:** exclusive full claim for an MVP only if owner approves; otherwise explicit allocation entity.
- **Decision:** product owner selects quantity model, concurrent pending arbitration, cancellation and leftover behavior. **E: blocks request transaction/schema.**
- **Risk:** over-distribution, stranded food or misleading histories.

## 3. Donor-created surplus offers and NGO response

- **Frontend expects:** donor can send offer from matches; donor dashboard can accept/reject NGO-initiated pending request; NGO dashboard has no controls for donor-initiated pending offers.
- **Backend must support:** a responder and transition path for each initiator direction, or reject unsupported direction.
- **Existing infrastructure:** client API calls only.
- **Default:** receiving party responds if donor offers stay; this needs NGO UI controls. Alternatively disable offer action in a separately authorized frontend change.
- **Decision:** product owner + frontend owner. **E for donor-offer completion.**
- **Risk:** orphaned pending requests.

## 4. Account verification and activation

- **Frontend expects:** registration immediately stores token and opens dashboard; copy says verified, but there is no approval/admin UI.
- **Backend must support:** explicit status and gating if review is required; a review capability/actor is missing.
- **Existing infrastructure:** no verification service/config in repository; external status unknown.
- **Default:** never mark verified based only on signup. Self-service activation only if product accepts that risk; otherwise pending requires review UI.
- **Decision:** product/compliance owner: proof, approver, activation, rejection and appeal. **C/E for verification flow.**
- **Risk:** untrusted accounts or blocked onboarding.

## 5. Food safety, expiry and safe deadline

- **Frontend expects:** donor submits conditions, storage, prep/expiry and deadline; UI claims automated screening; unsafe/spoiled options are selectable.
- **Backend must support:** authoritative eligibility/rejection, no matching/requesting unsafe or expired donations, auditable reason and boundary timestamps.
- **Existing infrastructure:** no safety engine or approved rules locally.
- **Default:** fail closed for eligibility, never trust client flag. Persist submitted conditions and server decision. Avoid claiming regulatory approval without basis.
- **Decision:** food-safety/product owner defines temperature/window, food categories/ingredients, allergens, expiry relationships, reject vs ineligible draft, and liability copy. **E.**
- **Risk:** unsafe distribution or misleading assurances.

## 6. Timezone (India-based examples)

- **Frontend expects:** date-only preparation/expiry; local-looking preparation time; `datetime-local` safe/required deadlines converted in browser to UTC ISO.
- **Backend must support:** deterministic interpretation, UTC instants, local calendar dates and consistent display/reporting.
- **Existing infrastructure:** no timezone setting; examples mention India but do not prove supported region.
- **Default:** UTC persistence and explicit IANA zone for user-entered wall time. `Asia/Kolkata` only if operations confirms India-only scope.
- **Decision:** operations/product owner confirms supported geography and zone. **E for deadline correctness.**
- **Risk:** expiry cutoffs shift across midnight or differ across clients.

## 7. Donation/request ownership and role permissions

- **Frontend expects:** donor owns donations and responds to NGO requests; NGO owns requirements and initiates food requests; both see permitted matches/tracking.
- **Backend must support:** derive actor from token; validate role, owner and participant for every read/write; never trust party IDs from payload.
- **Existing infrastructure:** only SPA role guard.
- **Default:** deny by default, row-level object checks, role serializers, cross-tenant IDOR tests. This follows OWASP authorization guidance to check each request and deny unless explicitly allowed.
- **Decision:** safe technical default; actor-direction choices in issue 3 remain owner decision. **B.**
- **Risk:** unauthorized access, IDOR or data leakage.

## 8. Contact submission and retention

- **Frontend expects:** immediate success; handler is local-only.
- **Backend must support:** if approved, bounded durable submission, spam/rate control and optional async alert.
- **Existing infrastructure:** no route, recipient, email provider or persistence locally.
- **Default:** acknowledge only after durable write; exclude message content from logs; explicit retention window.
- **Decision:** product owner defines recipient/SLA/privacy/retention/abuse process; frontend owner integrates request and error state. **C.**
- **Risk:** lost inquiries, spam or false success.

## 9. Address, phone and precise-coordinate privacy

- **Frontend expects:** authenticated listing/detail/tracking surfaces can display phone, address and exact coordinate markers; public impact is aggregate.
- **Backend must support:** field-level serialization based on role, relationship and state; coarse discovery data and exact participant data only if approved.
- **Existing infrastructure:** no privacy policy/config in repo.
- **Default:** expose exact contacts/full address only to directly involved participants after allowed request state; public and unrelated users receive no exact location or PII.
- **Decision:** privacy/product owner approves each field/stage and retention. **E.**
- **Risk:** shelter/staff/loading-dock exposure.

## 10. Image upload, storage, access and retention

- **Frontend expects:** at most five files, label says max 5 MB, repeated multipart field `files`; browser `<img>` consumes returned `file_url`; upload happens after donation create.
- **Backend must support:** enforce byte/type/count/dimension limits, ownership, safe generated names, retry/orphan cleanup, safe URL access. Browser `<img>` cannot send Axios bearer header.
- **Existing infrastructure:** no provider config; `storage_provider` is only a response type field.
- **Default:** reuse approved object storage; signed expiring URLs for private files, or intentionally public approved listing images; validate actual bytes and clean orphan objects.
- **Decision:** infrastructure owner selects provider/region; product/privacy owner defines visibility and retention. **D/E for production media.**
- **Risk:** broken image display, unauthorized exposure, malware or storage exhaustion. OWASP says not to trust client MIME and to apply size controls.

## 11. Password reset and email delivery

- **Frontend expects:** API may return `reset_token`; UI prints it and enters token mode only when returned.
- **Backend must support:** generic response, hashed random one-time expiring token, delivery through approved email, throttling and session invalidation; no reset secret response/log.
- **Existing infrastructure:** no email provider config; only client endpoint.
- **Default:** secure email reset link/token and generic acknowledgement. OWASP recommends generic recovery messaging and single-use expiring tokens.
- **Decision:** frontend owner changes flow; infra owner confirms sender/domain/provider; product owner approves expiry/support. **E for complete secure user flow.**
- **Risk:** returning token permits takeover; removing it without client change leaves no way to reach reset form.

## 12. API response codes, nullable fields and PUT semantics

- **Frontend expects:** typed User/Donation/Requirement/Match/Request/Tracking/Notification schemas; bare arrays except notification wrapper; `detail` errors.
- **Backend must support:** exact status and body, field nullability/omission, date formats, error format and validation.
- **Existing infrastructure:** contract in client only; no implementation.
- **Default:** choose one status per operation, stable response DTOs and one null policy; preserve current arrays. Use parameterized SQL/ORM values and allow-list dynamic sort/filter identifiers.
- **Decision:** contract owner signs API behavior. `PUT /donations/{id}` and `/requirements/{id}` are unused; choose full replace/partial only if implemented.
- **Risk:** frontend runtime mismatch, unintended field clearing, SQL injection from unsafe dynamic query.
- **Class:** B for technical format, C for API contract semantics. Unused PUT behavior is not a current UI blocker.

## 13. Dashboard metrics and notifications

- **Frontend expects:** role KPIs, category/month trends, public impact totals; in-app alerts marked one/all; unread poll each 15 sec.
- **Backend must support:** explicit metric definitions, role-scoped aggregates, transactional notification event creation/read/count and bounded polling list.
- **Existing infrastructure:** no server notification service/event bus locally; no push client.
- **Default:** start with persisted in-app events and existing polling; no WebSocket/SSE. Define event keys, idempotency, retention and reporting zone. A count-only endpoint requires client change.
- **Decision:** product owner defines metric formulas and events; infrastructure owner establishes scale/SLO. **C/D.**
- **Risk:** false impact metrics, missing/duplicate alerts and poll load.

## 14. Pagination, reliability and deployment

- **Frontend expects:** unpaginated arrays, full notifications polling and `Promise.all` dashboard requests; dev proxy to 8000.
- **Backend must support:** bounded results, indexes, stable ordering, timeouts, monitoring, backup/restore and rollback. Production topology unknown.
- **Existing infrastructure:** no backend manifests, CI, backup or alert config locally; Git remote URL not inspected.
- **Default:** maximum response caps initially; maintain array shape. Add cursor pagination/unread count only with frontend coordination. Production requires TLS, secrets, backups/restore, health, logs/alerts and rollback.
- **Decision:** infra owner confirms host/region/SLO/RPO/RTO/ownership. **D.**
- **Risk:** unbounded query growth and inability to recover.

## Cross-workflow acceptance gates

- Tracking exists before acceptance and acceptance updates rather than duplicates it.
- Concurrent accept cannot allocate more than available quantity.
- Donor-originated offer has a visible NGO response path or is disabled by approved rule.
- Verification status is never inferred; if required, its actor/UI exists.
- Unsafe/expired food is blocked by approved timezone-aware rules.
- Address/phone/coordinate access is tested for each role and workflow state.
- Image URLs work in browser and obey approved privacy; upload failures can be recovered.
- Password reset does not return a token and has a usable email-based client path.
- Contact is not acknowledged until durable handling succeeds.
- Each endpoint has one status/response/nullability definition and correct 401/403/404/409/422 behavior.
- Dashboard totals reconcile; notifications are user-scoped and idempotent.

## Exact next phase

Proceed with owner discovery and ADR approvals only. Resolve E-class D-02, D-03, D-04, D-06, D-07, D-09, D-11 and D-19, and confirm infrastructure D-01/D-10/D-17/D-18 before dependent implementation. Do not start backend code yet.
