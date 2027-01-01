# Feature Inventory

Evidence labels: **Confirmed** = source directly implements the behavior/call; **Inferred** = backend capability required to support it; **Open** = policy or behavior is not defined by the frontend. Route access is a frontend guard; server authorization is always required.

## Public and account features

| Feature / frontend location | Expected behavior and current implementation | Backend / endpoints and entities | Auth | Input/output and validation | Errors and status |
|---|---|---|---|---|---|
| Public impact — `LandingPage.tsx`, `ImpactSection.tsx` | Load global impact figures. | `GET /dashboard/public`; aggregate donations, tracking, users, matches. | Public | Empty request ? `PublicImpactStats`. | 5xx/timeout shown as stats failure. |
| Login — `LoginPage.tsx`, `AuthContext.tsx` | Email/password, token/user, role redirect. | `POST /auth/login`; User, credential, token/session. | Public | `{email,password}` ? `{access_token,user}`. | 401 invalid; 403 disabled if applicable; 422; 429. |
| Session — `AuthContext.tsx`, `ProtectedRoute.tsx` | On startup call `auth/me`; route spinner and role redirect. | `GET /auth/me`; User + profile. | Bearer | No body ? `User`. | 401; interceptor removes local token but does not immediately clear in-memory user. |
| Registration — `RegisterPage.tsx` | Donor/NGO role form and coordinates; creates session. “Verified” has no implementation. | `POST /auth/register`; User, DonorProfile/NGOProfile. | Public | `role,full_name,email,phone,password,organization_name`, donor `organization_type`, NGO `registration_number,focus_area,service_radius_km,beneficiary_capacity`, shared address/city/coords. Enforce role-specific fields, uniqueness, formats, password policy, coordinate bounds and positive limits. | 409 duplicate; 422 validation. Verification policy open. |
| Logout — `AppLayout.tsx`, `AuthContext.tsx` | Best-effort server call then local clear. | `POST /auth/logout`; session revocation if stateful. | Bearer | No body; message/204. | Frontend ignores server errors. |
| Forgot/reset password — `LoginPage.tsx` | `POST /auth/forgot-password {email}` then reset with `{token,new_password}`. Existing UI displays returned reset token. | Same endpoints; one-time reset-token entity and email delivery. | Public | Generic message, no token in response; token expiry/single use; password strength. | Generic 200 for unknown email; 400/422 expired/invalid; 429. Never return usable reset secret. |
| Contact — `ContactPage.tsx` | Current submit only sets local success state; no request. | Proposed `POST /contact`; ContactInquiry, optional email job. | Public | `{name,email,message}`; bounds, format, spam controls. | 422/429/503; this is proposed scope only. |
| Static About/404/nav | Static content/navigation. | None. | Public | N/A | N/A. |

## Donor and NGO operations

| Feature / location | Expected/current behavior | Backend endpoints and entities | Auth | Validation / response | Errors and gaps |
|---|---|---|---|---|---|
| Donor dashboard — `DonorDashboardPage.tsx` | KPI/charts, donation/request lists, accepts/rejects NGO pending requests. | `GET /dashboard/donor`, `/donations`, `/requests`; `PUT /requests/{id}/accept|reject`; Donation, Request, Tracking, Notification. | Donor | `DonorDashboardData`; arrays; action `{notes?}`. | 403/404 ownership; 409 stale/race; 422/5xx. Atomic allocation if one-winner policy confirmed. |
| NGO dashboard — `NGODashboardPage.tsx` | KPI/chart, nearby donations/map, requirements/matches/requests; requests remaining quantity. | `GET /dashboard/ngo`, `/donations?status=available`, `/requirements`, `/matches`, `/requests`; `POST /requests`. | NGO | `NGODashboardData`, entity arrays, request `{donation_id,requested_quantity_kg,message?}`. | 403; 409 unavailable/duplicate; 422. `Promise.all` makes any API failure fail whole load. |
| Publish donation — `DonateFoodPage.tsx` | JSON create then optional up-to-five image upload. Claims food safety screening and matching. | `POST /donations`; `POST /donations/{id}/images`; Donation, DonationImage. | Donor | Food fields: name/category/description, qty, prep date/time, expiry, safe deadline, food/storage condition, people, pickup locality/address/coords/contact/instructions. Enforce enums, positive quantities, date chronology and safety policy. Server file count/type/5MB advertised cap. | 422 unsafe/invalid; 413; 415; 409. Two-step upload can leave listing without images. |
| Donations — details/dashboards | `GET /donations/{id}`; NGO creates request; donor delete. No UI for edit. | `GET/POST/PUT/DELETE /donations[/{id}]`; Donation, Request. | Donor/NGO scoped | Detail/list response `Donation`; request uses ID/full remaining qty/message. | 403/404; 409 if claimed/active; avoid address/contact leakage. `PUT` is service-only. |
| Requirements — `NGORequirementsPage.tsx` | Create/list/delete; `PUT` exists in service without UI. Create text says matching triggers. | `GET/POST /requirements`, `PUT/DELETE /requirements/{id}`; FoodRequirement. | NGO | Name/category/qty/people/location/address/coords/max distance/delivery time/optional text. Positive numbers, valid enum/time/coords. | 403/404; 409 fulfilled/active; 422. |
| Matches — `MatchesPage.tsx`, NGO dashboard | List/filter, recalculate, score breakdown, create request. UI displays five factor scores and weights. | `GET /matches`, `GET /matches/{id}` (service only), `POST /matches/recalculate`; MatchResult. | Donor/NGO | Query `category,min_score,requirement_id`; response includes overall and five scores, nested donation/requirement, explanation/reasons, safe hours, request state. Define formula and triggers. | 403/422; 409/429 contention; expensive recompute risk. No scoring implementation exists in frontend. |
| Requests — dashboards/matches/details | Create/list; donor accepts/rejects NGO initiated pending requests. `cancelled` type exists without UI. Donor offer initiation behavior unclear. | `GET/POST /requests`, `PUT /requests/{id}/accept|reject`; DonationRequest. | Role + participant | Create fields: donation ID, optional requirement ID, quantity, pickup time, message. Accept/reject optional notes. | 403/404; 409 stale state/race/duplicate; 422. |
| Tracking — `TrackingPage.tsx` | List/detail and advance status; audit history/map. “Live” is not realtime. | `GET /tracking`, `GET /tracking/{donationId}`, `PUT /tracking/{donationId}/status`; TrackingRecord, StatusHistory. | Donor/NGO participant | Six exact UI strings: Donation Created, Donation Accepted, Pickup Scheduled, Food Collected, Food Delivered, Donation Completed. Update `{status,notes?,volunteer_name?,volunteer_phone?}`. | 403/404; 409 illegal/concurrent transition; 422. Actor permissions open. |
| History — `HistoryPage.tsx` | Client-side status filter over tracking array. | `GET /tracking`. | Donor/NGO participant | Array of `TrackingRecord`. | Read failure is uncaught in page. |
| Notifications — `NotificationsPage.tsx`, `AuthContext.tsx` | List, mark one/all read, 15-second unread polling. | `GET /notifications`, `PUT /notifications/{id}/read`, `PUT /notifications/read-all`; Notification. | Bearer | `{items,unread_count}`; item schema in types. | 401/403/404/5xx; page action failures uncaught. Polling only, not push. |
| Profile — `ProfilePage.tsx` | Edit user and organization, then refresh `/auth/me`; no email editing. | `PUT /auth/profile`, `GET /auth/me`; User + profile. | Self | Common identity/org/address/city/coords/bio; donor type/FSSAI or NGO registration/focus/radius/capacity. | 422; 409; 401. |

## Maps and media

| Feature | Confirmed implementation | Required considerations |
|---|---|---|
| Location search — `LocationPickerMap.tsx` | Browser fetch to Nominatim; user may click map. Coordinates are posted in forms. | Provider policy, rate limit, CORS and outage; optionally proxy/cache. Parent ignores returned display label. |
| Map tiles — map components | Direct OSM tiles; markers and straight donor-to-NGO line. | No server route optimization or GPS telemetry. Confirm tile provider policy/capacity. |
| Donation images | Local previews, multipart after creation, response URLs rendered. | Server MIME/content validation, limits, storage, cleanup, access control. `resolveMediaUrl` does not resolve relative paths. |

## Complete service endpoint inventory

`POST /auth/register`; `POST /auth/login`; `POST /auth/logout`; `GET /auth/me`; `PUT /auth/profile`; `POST /auth/forgot-password`; `POST /auth/reset-password`; `GET/POST /donations`; `GET/PUT/DELETE /donations/{id}`; `POST /donations/{id}/images`; `GET/POST /requirements`; `PUT/DELETE /requirements/{id}`; `GET /matches`; `GET /matches/{id}`; `POST /matches/recalculate`; `GET/POST /requests`; `PUT /requests/{id}/accept`; `PUT /requests/{id}/reject`; `GET /tracking`; `GET /tracking/{donationId}`; `PUT /tracking/{donationId}/status`; `GET /dashboard/public`; `GET /dashboard/donor`; `GET /dashboard/ngo`; `GET /notifications`; `PUT /notifications/{id}/read`; `PUT /notifications/read-all`. Recommended `POST /contact` is not currently called by frontend.

## Unresolved business requirements

Account verification/approval; food safety acceptance and liability; match algorithm, threshold and refresh triggers; single or partial claim allocation; donor-initiated offer handling; status actor permissions and pickup scheduling/cancellation/proof; address/contact visibility; retention/deletion; notification channels/email provider; existing hosting/database/storage, region and availability. No code here answers these.
