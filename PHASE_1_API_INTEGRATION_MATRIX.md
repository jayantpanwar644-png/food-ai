# PHASE 1 API INTEGRATION MATRIX

**Status:** Contract inventory from current frontend service functions, AuthContext, page calls, TypeScript entities and API_CONTRACT.md. No frontend changes were made. All API responses in the prototype must come from real backend state; do not provide mock success operations.

## Shared local contract

- Vite proxies /api and /uploads to 127.0.0.1:8000. Root .env.example has VITE_API_BASE_URL=http://localhost:8000/api and must be preserved.
- Axios attaches Authorization: Bearer token from localStorage. API returns FastAPI-style detail errors for current error parser.
- JSON is snake_case. Most collection endpoints return bare arrays; notifications returns items plus unread_count. IDs are numeric. Dates are ISO strings.
- Uploads are multipart repeated files field. The API enforces limits even though the browser does not.
- Local auth proposal: random opaque bearer sessions, store only hashes, expire/revoke server-side. Do not expose passwords/reset tokens in logs or errors.
- Private media URLs must work in img elements that do not attach Axios Authorization: use scoped expiring URLs or plan a frontend fetch change. Never serve the storage directory publicly.

## Endpoint matrix

| Method and path | Consumer | Auth | Request → response | Validation and contract notes |
|---|---|---|---|---|
| POST /auth/register | AuthContext, RegisterPage | Public | Current role/name/email/phone/password/org/address/city/coordinates/radius/capacity → access_token + user | Unique normalized email; allow donor/ngo only; role-specific fields; activation/verification decision unresolved. |
| POST /auth/login | AuthContext, LoginPage | Public | email/password → access_token + user | Generic invalid credential response, rate limit, active status, hashed server session. |
| POST /auth/logout | AppLayout/AuthContext | Bearer | empty or {} → stable 200/204 | Revoke current session; idempotent. |
| GET /auth/me | AuthContext, ProfilePage | Bearer | → User | Reject expired/revoked/inactive session. |
| PUT /auth/profile | ProfilePage | Bearer/self | writable role-specific profile fields → User | Self only; cannot change role, activation or verification. |
| POST /auth/forgot-password | LoginPage | Public | email → generic message | Never return reset_token; current UI expects/displays it. Requires future frontend secure email-link/code change. |
| POST /auth/reset-password | LoginPage | One-time token | token/new_password → message | Hash/expire/consume token atomically; Mailpit local only. Current UI requires secure reset-flow change. |
| GET /dashboard/public | LandingPage | Public | → PublicImpactStats | Aggregate only; exact metric definitions unresolved. |
| GET /dashboard/donor | DonorDashboardPage | Donor | → DonorDashboardData | Owner scoped; formulas/timezone unresolved. |
| GET /dashboard/ngo | NGODashboardPage | NGO | → NGODashboardData | NGO scoped; nearby eligibility/metrics unresolved. |
| GET /donations | Donor/NGO dashboards | Donor/NGO | optional status → bare Donation[] | Donor-owned or approved NGO-visible results; redact private details; bound list. |
| POST /donations | DonateFoodPage | Donor | food, category, description, quantity, prep date/time, expiry/deadline, condition/storage, people, pickup/address/coords/contact/instructions → Donation | Server validates and derives safety, remaining quantity, owner/status. Safety and timezone rules unresolved. |
| GET /donations/{id} | DonationDetailsPage | Donor/NGO | → Donation | Ownership/visibility and contact/location redaction. |
| PUT /donations/{id} | API service only | Donor owner | writable fields → Donation | PUT semantics unresolved; no current UI consumer; can defer. |
| DELETE /donations/{id} | DonationDetailsPage | Donor owner | → 204/message | Reject conflicts with active requests/tracking per approved lifecycle. |
| POST /donations/{id}/images | DonateFoodPage | Donor owner | multipart repeated files → UploadedImage[] | Max 5 and UI advertises 5MB, but enforce server-side. Inspect bytes/type/dimensions; private storage; retry/orphan cleanup. |
| GET /requirements | NGO dashboard/requirements | NGO | → bare FoodRequirement[] | Current organization only. |
| POST /requirements | NGORequirementsPage | NGO | food/category/quantity/people/location/address/coords/radius/delivery time/instructions → FoodRequirement | Validate numeric/date/time bounds. Matching trigger semantics unresolved. |
| PUT /requirements/{id} | API service only | NGO owner | writable fields → FoodRequirement | No current UI consumer; can defer. |
| DELETE /requirements/{id} | NGORequirementsPage | NGO owner | → 204/message | Conflict if active request/match under approved policy. |
| GET /matches | MatchesPage, NGO dashboard | Donor/NGO | category?, min_score?, requirement_id? → bare MatchResult[] | Caller scope; exact scoring and eligible rules unresolved. |
| GET /matches/{id} | API service only | Participant | → MatchResult | No current page consumer; can defer. |
| POST /matches/recalculate | MatchesPage | Donor/NGO | empty → recalculated_pairs/eligible_matches/message | Scope and rate-limit expensive work; frontend weights do not define exact formula. |
| GET /requests | Donor/NGO dashboard | Donor/NGO | optional status → bare DonationRequest[] | Participant scope; validate status. |
| POST /requests | MatchesPage, NGO dashboard, DonationDetailsPage | Donor/NGO | donation_id, optional requirement_id/quantity/pickup time/message → DonationRequest | Derive parties from records; eligibility, ownership, quantity and duplicate checks; initiator workflow unresolved. |
| PUT /requests/{id}/accept | DonorDashboardPage | Donor owning donation | optional notes → DonationRequest | Atomic claim; allocation semantics and actor permission unresolved. |
| PUT /requests/{id}/reject | DonorDashboardPage | Donor owning donation | optional notes → DonationRequest | Pending-only transition, audit and notification. |
| PUT /requests/{id}/cancel | No frontend call | Not defined | Not in current contract | cancelled type exists but no endpoint/UI; do not invent. |
| GET /tracking | TrackingPage, HistoryPage | Participant | → bare TrackingRecord[] | Participant scope and field redaction. |
| GET /tracking/{donationId} | TrackingPage | Participant | → TrackingRecord | Lifecycle unit unresolved. |
| PUT /tracking/{donationId}/status | TrackingPage | Approved actor | status/notes/volunteer name/phone → updated record + history | Validate exact next stage, actor and concurrency; UI offers either role in some cases. |
| GET /notifications | AuthContext poll, NotificationsPage | Bearer | items[] + unread_count | User scoped, bounded list; poll errors currently ignored in AuthContext. |
| PUT /notifications/{id}/read | NotificationsPage | Recipient | empty → NotificationItem | Own notification; idempotent; UI has weak error feedback. |
| PUT /notifications/read-all | NotificationsPage | Bearer | empty → updated_count or 204 | Current UI ignores response body. |
| POST /contact | Proposed only; ContactPage does not call API | Public | proposed name/email/message → accepted receipt after durable save | Current page only toggles local success; requires frontend integration and retention/anti-spam decision. |

## Confirmed mismatches and incomplete behavior

1. Password reset must not return a token, but current UI expects/displays reset_token. A safe email link/code flow needs frontend work.
2. Contact page sends no API request.
3. Donor-originated offers have no complete NGO response UI; actor/state policy is unresolved.
4. Cancelled exists as a status type but no cancel endpoint/action.
5. Donation/requirement PUT and match detail exist in service but are not called by current pages.
6. “Live” tracking/notifications are polling/refresh, not WebSocket/SSE.
7. img elements do not carry Axios bearer token. Use authorized expiring URLs or later authenticated fetch, never public media.
8. Lists expect bare arrays. Pagination envelopes would break components; coordinate a future frontend contract update.
9. Errors are parsed from detail; history/notification failures lack visible handling.
10. Registration UI says verified without a verification flow. Separate email confirmation, account activation and organization review.
11. Nominatim and tile calls are direct frontend third-party requests, not API calls. Use only fake/coarse demo locations and do not rely on their SLA.

## Integration verification plan

- Exact request/response/nullability matches the current TypeScript interfaces and API_CONTRACT.md.
- For each protected route: unauthenticated, wrong role, wrong owner and inaccessible resource tests.
- For each mutation: invalid input, stale state, retries and concurrency tests.
- File tests: multipart repeated field, byte validation, private access and media URL rendering.
- Auth tests: expiry, revocation, generic response, reset secrecy and role separation.
- Dashboard/public tests: approved metric calculations and no personal data leakage.
- No tests were run in this planning phase.
