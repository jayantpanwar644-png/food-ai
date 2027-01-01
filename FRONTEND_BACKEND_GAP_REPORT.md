# Frontend / Backend Gap Report

## Scope

Reuses the prior source inventory and contract analysis. Frontend source remains unchanged. “Can implement” means current calls can be served without changing client code after business rules and infrastructure are approved; it does not imply an existing backend. Security-sensitive mismatches must not be papered over with unsafe responses.

## API workflows implementable without frontend changes

| Workflow / calls | Current consumer | Backend capability needed | Conditions |
|---|---|---|---|
| Public impact stats `GET /dashboard/public` | `LandingPage` | Aggregate-only response matching `PublicImpactStats` | Metric definitions and privacy approved. |
| Donor and NGO login/register/logout/me/profile | `LoginPage`, `RegisterPage`, `AuthContext`, `ProfilePage` | Bearer-token-compatible JSON responses, role profile, validation/errors | Account activation policy must fit instant registration; localStorage risk remains. |
| Donor donation create/list/detail/delete | `DonateFoodPage`, `DonorDashboardPage`, `DonationDetailsPage` | Ownership, safe validation, response `Donation`, tracking initialized on create | Safety/timezone and delete policy approved. `PUT` service has no page. |
| Donation image upload | Donate page | Multipart repeated `files`, response `UploadedImage[]`, URL | Storage provider and URL access policy; browser `<img>` cannot set bearer. |
| NGO requirement create/list/delete | `NGORequirementsPage`, NGO dashboard | Response `FoodRequirement[]` / entity | Requirement and match trigger behavior approved. `PUT` service has no page. |
| Available donations for NGO | NGO dashboard | `GET /donations?status=available`, distance and donor summary | Visibility and distance/eligibility rules approved. |
| Matches list/filter/recalculate/detail | Match page/NGO dashboard; detail method has no current caller | Bare `MatchResult[]`, exact query parameters and score fields | Match formula and eligible-only actions approved. Frontend always renders request action if no existing request status, regardless of `is_eligible`. |
| NGO-originated request creation; donor accept/reject | Matches, NGO dashboard, donation details, donor dashboard | `GET/POST /requests`, accept/reject, transactional allocation | Role/ownership and full/partial allocation approved. Direct NGO request may omit requirement ID. |
| Tracking list/detail/status | Tracking/history/dashboards | Current stage strings, history and participant-specific response | Must create initial record at donation creation; transition actor matrix approved. |
| Dashboard role stats/charts | Donor and NGO dashboards | Exact `DonorDashboardData`, `NGODashboardData` | KPI formulas, timezone and status windows approved. `Promise.all` page handling has all-or-nothing failure behavior. |
| Notification list/read/read-all | Notification page and 15-sec auth poll | `{items,unread_count}`, item schemas and read actions | Event taxonomy/retention. Existing full-list polling has no paging. |
| Static public content | About, 404, landing sections | No backend work beyond impact stats | Existing map/geocoder calls remain third-party. |

All endpoints are currently client declarations, not implemented server features. See `API_CONTRACT.md` for request/response details.

## Workflows requiring frontend changes

1. **Secure password reset:** current UI prints API-returned `reset_token` and only enters reset form when it is returned. A safe backend must never return it. Add email-link/token-entry behavior and invalid/expired/error handling.
2. **Contact submission:** `ContactPage.handleSubmit` only sets `submitted=true`. Connect POST, loading and error feedback; only show success after durable backend acknowledgment.
3. **Donor-created offers:** matches page lets donor create offer, but NGO dashboard has no pending offer response actions. Add NGO accept/reject or remove/disable donor offer feature by explicit product decision.
4. **Account verification:** no user-facing verification status, admin/reviewer interface, or activation flow exists. If required, add corresponding pages/routes and API integration; backend-only cannot complete it.
5. **Secure session cookie migration:** current Axios sends localStorage bearer token. HttpOnly cookie/BFF flow needs client changes, and if cookie-based it needs CSRF strategy.
6. **Pagination/unread count (scale-dependent):** current pages assume arrays and poll whole notification list. Cursor page UI/service or unread-only endpoint needs client work.
7. **Error/reliability UX:** `HistoryPage` and notification actions lack catch/display; dashboard Promise.all means one failed endpoint prevents all data. Improve states to avoid silent/whole-page failure.

## Security issues not solvable backend-only

- **Token in localStorage:** backend can expire/revoke token and harden CSP at edge, but cannot make browser-readable token HttpOnly without changing frontend auth storage/request handling.
- **Reset token flow:** returning token is unsafe; backend cannot make secure generic response work with current mode-switch logic.
- **Contact form:** server endpoint cannot make current local-only submit persist anything.
- **Donor offer response:** backend endpoint cannot create an NGO action control absent UI.
- **Protected media:** browser `<img src>` does not use Axios interceptor. Backend can issue expiring signed URLs or intentionally public media; authorization tied to an authenticated header requires client fetch change.
- **Uncaught frontend API errors:** backend can return safe errors but cannot show them in components with no catch/render state.

## API contract mismatches and ambiguities

| Mismatch | Evidence | Resolution |
|---|---|---|
| Password reset response | API type permits `reset_token`; component displays it. | Omit token in secure API response; update UI. |
| Contact route absent | No `contactApi`; submit is local only. | Optional backend route + frontend integration. |
| Exact HTTP status alternatives | Contract leaves 200/201 or 200/204 alternatives for some calls. | Choose one status per endpoint before code. |
| Null vs omitted fields | TS includes optional and optional-null; serializers may vary. | Define exact JSON presence/null behavior. |
| Registration role fields | Client sends radius/capacity for both roles; undefined conditional fields are omitted. | Contract accurately define allowed shared defaults and role-specific fields. |
| PUT semantics | Service exposes donation and requirement PUT with generic `Record`; no UI consumes. | Defer, or define full replacement precisely. |
| Match eligibility | `MatchResult.is_eligible` exists; page action button does not inspect it. | Backend should return only eligible actionable results or require frontend change. |
| Tracking record timing | dashboard links new donations to tracking before accepted; initial stage exists. | Create at donation create; acceptance updates existing record. |
| Request direction | donor offer exists; no NGO response UI. | Fix workflow/UI or disable direction. |
| List scalability | bare arrays and 15-second all-notification poll. | Preserve initially with server caps; pagination/count API coordinated later. |
| Geocoding policy | browser calls Nominatim directly; map tile URL is fixed. | Owner verify policy/volume; provider switching might require UI change. |

## Missing UI/business workflows

- Account verification and review/activation.
- NGO response to donor-originated offer.
- Request cancel action (status union includes `cancelled`, no service method/UI).
- Donation edit and requirement edit (service methods exist, no page form).
- A supported secure email password-reset entry flow.
- Real contact inquiry submission.
- Request quantity negotiation/partial allocation user workflow (no explicit partial quantity field in UI; match sets quantity automatically).
- Proof/evidence upload or GPS-based live tracking; none is present, so do not build it as an assumed requirement.

## Compatibility acceptance

Current client can be integrated for all declared endpoint flows except secure password reset and real contact persistence, and donor-offer completion. Before release, test the unchanged client against exact status/body/null shapes and role redaction. Account approval requirements, if any, also require UI.
