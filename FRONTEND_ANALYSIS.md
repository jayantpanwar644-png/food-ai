# Frontend Analysis

## Scope and evidence

Analysis of the checked-in Vite/React source under `src/`, `public/`, and root configuration as inspected on 2026-12-27. The repository contains a frontend only: no backend source, migrations, database configuration, deployment files, or server-side integration implementation were found in the inspected project root. The Vite dev server proxies `/api` and `/uploads` to `127.0.0.1:8000`; this is a frontend expectation, not evidence that a backend exists.

Labels used below: **Confirmed** means directly implemented in source; **Inferred** means needed to support the implemented UX; **Unresolved** means the frontend does not define the business/security behavior.

## Application and route map

`src/App.tsx` uses React Router and `AuthProvider`. The following routes exist:

| Route | Access | Page and behavior |
|---|---|---|
| `/` | Public | Landing page; loads public impact counters. |
| `/login` | Public | Login plus forgot/reset password modes. |
| `/register` | Public | Donor/NGO account creation; role-specific organization fields and map pin. |
| `/about` | Public | Static informational content. |
| `/contact` | Public | Contact form; currently only displays local success state. |
| `/donor/dashboard` | Donor | KPI/charts, requests, donations, accept/reject request actions. |
| `/donate` | Donor | Create a food listing, then upload up to five images. |
| `/ngo/dashboard` | NGO | KPIs/charts, nearby donations, requirements, matches, requests. |
| `/ngo/requirements` | NGO | Create/list/delete food requirements. |
| `/matches` | Donor or NGO | Filter/recalculate match results and create requests. Optional `requirement_id` query filter. |
| `/donations/:id` | Donor or NGO | Read donation, NGO request action, donor delete action. |
| `/tracking`, `/tracking/:id` | Donor or NGO | Read lifecycle tracking and advance next milestone. |
| `/profile` | Donor or NGO | Update user and organization profile. |
| `/history` | Donor or NGO | Lists tracking records, client-side status filter. |
| `/notifications` | Donor or NGO | Lists and marks notifications read. |
| `*` | Public | Static 404 page. |

`ProtectedRoute` waits for `auth/me`, redirects unauthenticated users to `/login`, and redirects users with the wrong role to their own dashboard. This is a UI guard only; every protected API must independently enforce authentication, role, ownership, and record visibility.

## Runtime, state, and service behavior

- React 18 + TypeScript + Vite; React Router 6; Axios; Leaflet/react-leaflet; Recharts; Framer Motion. No frontend state library: auth state lives in `AuthContext`, while page data and form state are local React state.
- `VITE_API_BASE_URL` defaults to `/api`; `.env.example` sets `http://localhost:8000/api`. Vite proxies `/api` and `/uploads` to port 8000 in development.
- Axios adds `Authorization: Bearer <foodbridge_token>` from `localStorage` to requests. A 401 removes the token but does not directly clear `AuthContext.user`; later auth refresh may clear it. Token is persisted in browser local storage.
- `AuthProvider` calls `GET /auth/me` on startup and polls `GET /notifications` every 15 seconds while signed in. Poll errors are ignored. Login/register store `access_token`; logout calls API but ignores failure and always clears local state.
- API errors are generally rendered via `extractErrorMessage`, expecting `response.data.detail` to be a string or array (FastAPI/Pydantic-like). Some pages do not catch read/mark-read failures and can reject without user-facing error state.
- No pagination contract, request cancellation, retry policy, API versioning, or global loading/error boundary is implemented.

## Integrations and data movement

- **Maps:** Leaflet tiles load directly from OpenStreetMap tile infrastructure. `LocationPickerMap` calls public Nominatim search directly in the browser. Coordinates are sent in registration, profile, donation, and requirement payloads. Search results are not persisted as authoritative addresses; users can also click map coordinates.
- **Images:** Donation creation is JSON first, then `POST /donations/{id}/images` multipart using repeated `files` parts. The UI accepts `image/*`, truncates selected files to five, and previews locally. It advertises JPG/PNG/WEBP and max 5 MB each, but does not enforce size/type itself. Upload failure occurs after donation creation, so an orphan listing is possible; retry/idempotency behavior is undefined. URLs are consumed as returned, and `resolveMediaUrl` does not prefix relative paths.
- **Downloads:** None found.
- **Real time:** No WebSocket/SSE client. Notification “real-time” copy is backed only by 15-second polling.
- **Third parties:** no auth/social/email/payment/AI SDK exists. Matching and safety are backend expectations claimed by UI copy, not implemented or verifiable from frontend.

## Page and feature trace

### Public/authentication

- Landing (`LandingPage`, landing components): requests `GET /dashboard/public`, renders counters. Failure only toggles an error flag for impact section. Static hero/how-it-works/mission content otherwise.
- Login: required email/password; `POST /auth/login`; expects `{access_token,user}`; redirects based on `user.role`. Error text uses `detail` convention.
- Forgot password: `POST /auth/forgot-password` `{email}`; expects `{message, reset_token?}`. If token is returned, it is displayed to the user and moved directly into reset mode. **Confirmed risk/gap:** production reset should use a controlled email delivery/reset link and must never return/display a usable reset secret in the API response.
- Reset password: `POST /auth/reset-password` `{token,new_password}`; UI hint says minimum 8 chars with letters and numbers, but browser/server validation beyond required fields is not implemented here.
- Register: `POST /auth/register`; sends `role, full_name, email, phone, password, organization_name, organization_type?`, `registration_number?`, `focus_area?`, `address, city, latitude, longitude, service_radius_km, beneficiary_capacity`. Some fields are sent for both roles (including defaults); server must ignore/reject incompatible role fields consistently. Registers directly into authenticated state. UI wording says “verified” but no verification flow exists in source.
- Contact: required name/email/message, but submit only calls `setSubmitted(true)`. No request, persistence, email integration, validation beyond HTML required/email, loading or failure. Explicitly disconnected.
- About/404/static landing elements: no backend requirement other than any links/navigation.

### Donor and NGO operations

- Donor dashboard calls `GET /dashboard/donor`, `GET /donations`, and `GET /requests`; accepts/rejects pending NGO-initiated requests via `PUT /requests/{id}/accept|reject`, request body `{notes}`. Displays returned donor aggregate/chart data and request/donation summaries. Accept semantics imply atomic allocation/lock, but this is UI copy and must be confirmed as business policy.
- NGO dashboard calls `GET /dashboard/ngo`, `GET /donations?status=available`, `GET /requirements`, `GET /matches`, `GET /requests`; creates a request with donation ID and remaining quantity. Uses `distance_km` on donations and nested donor summaries. Loads with `Promise.all`, so failure of any endpoint prevents all dashboard data from being populated.
- Donate form fields: food name/category/description, quantity, preparation date/time, expiry, safe deadline, food/storage conditions, estimated people, pickup locality/address/coordinates, contact, optional instructions, optional images. `POST /donations` JSON expects a full `Donation`; if files selected, uploads afterward. Success UI trusts `safety_notes`, `donation_code`, and the server to screen safety and make eligible for matching. UI offers unsafe/spoiled choices, so backend must persist or reject and never match unsafe food. Validation rules for food safety are not specified by frontend.
- Donation details: `GET /donations/{id}`. NGO “Request Pickup” creates request with donation ID, full remaining quantity, message; donor can `DELETE /donations/{id}`. The UI does not expose edit despite `PUT /donations/{id}` in service. Role visibility, contact disclosure, deletion after requests, and whether request quantity is constrained are unresolved.
- Requirements: NGO list, create, delete (`GET/POST /requirements`, `DELETE /requirements/{id}`). Create sends required name/category/kg/people/location/address/coordinates/max distance/required delivery ISO datetime/optional text. Update exists in service but has no consumer. UI says create triggers matching.
- Matches: list accepts category/min_score/requirement_id query params; recalculate is `POST /matches/recalculate`; action creates a request with donation and requirement IDs, quantity min of available/required, and message. Service also supports match detail `GET /matches/{id}`, but no page calls it. Match display expects nested donation and requirement, five numeric factor scores, explanation, score breakdown reasons, safe hours, org labels, existing request status. Scoring is not implemented in frontend.
- Request handling: only donors accept/reject, only when pending and `initiated_by === "ngo"`; NGO initiated requests from match UI are the prominent flow. Service includes `GET /requests?status=...`, create, accept/reject. No cancel action despite `cancelled` type. Donor-created offers shown in matches have no explicit accept UI in inspected page; direction/permissions need clarification.
- Tracking: `GET /tracking` or `GET /tracking/{donationId}`; status advancement uses `PUT /tracking/{donationId}/status` with `{status,notes?,volunteer_name?,volunteer_phone?}`. UI assumes six exact string stages: Donation Created, Donation Accepted, Pickup Scheduled, Food Collected, Food Delivered, Donation Completed. It provides the same “advance next status” control to either donor or NGO when an NGO is assigned. Backend must authorize transitions and persist audit history; no location telemetry or live route feed exists.
- History: consumes `GET /tracking`, filters statuses in memory, displays partner and timeline links. `trackingApi.list()` failure is not caught; only loading is cleared.
- Notifications: list response `{items,unread_count}`, item fields from `NotificationItem`; mark one `PUT /notifications/{id}/read`; all `PUT /notifications/read-all`. Calls have no local catch/error feedback. Polling is 15s, not push real-time.
- Profile: `PUT /auth/profile` with common identity, org, address/city/coordinates/bio and role-specific donor FSSAI/type or NGO registration/focus/radius/capacity. Then calls `/auth/me` again. UI does not allow email changes. Profile fields are initialized from auth context once; no separate loading state.

## Shared components and controls

`AppLayout` navigation is role-dependent and links to the above authenticated pages; sign-out invokes backend then clears session. `LocationPickerMap` geocodes through Nominatim and selects coordinates; map tile layers and overview maps are read-only. `Button`, `Input`, `Card`, `Badge`, `EmptyState/Skeleton` are presentation components. Landing components (`CinematicNavbar`, `HeroSection`, `ImpactSection`, `HowItWorksSection`, `MissionSection`, `DarkFooter`, `PublicHeader`, `Footer`) do not add backend behavior beyond navigation/public impact data. `PublicHeader`/`Footer` appear unused from route components inspected. Forms primarily rely on native required/type/min/max; server validation is essential.

## Data model implied by frontend types

Types in `src/types/index.ts` imply `User`, donor/NGO profiles, donation and uploaded images, food requirement, match result, donation request, tracking record/status-history item, notification, and dashboard aggregate/trend records. Key relation IDs are numeric. Coordinates are numeric; dates/times are ISO strings except `preparation_time` appears time-only. Food categories are a frontend enum list. Status types are mostly free-form strings except request status. Entity ownership and privacy are not encoded in client types.

## Confirmed incompleteness and mismatches

1. Contact form is local-only; no service or API exists.
2. Reset endpoint can return a reset token and UI surfaces it; unsafe production contract.
3. User-facing “verified account/donor pins” claims have no verification/admin flow in source.
4. “AI” matching and food safety are backend-dependent claims; no model/inference implementation or algorithm spec is present. UI displays a weighted 5-factor score (25/20/20/20/15) but does not define exact equations, thresholds, exclusions, or recalculation triggers.
5. `PUT /donations/{id}`, `PUT /requirements/{id}`, `GET /matches/{id}` and `DonationRequest.cancelled` are defined but not used in reachable UI.
6. Image file size/type is not client-enforced; partial create/upload lifecycle can leave a donation without images.
7. Nominatim use has no user-agent/rate limiting/proxy/cache strategy in frontend; provider policy and production geocoding approach are unresolved.
8. Dashboard broad list calls imply potentially unbounded responses; pagination, filtering, and sort are unspecified.
9. 401 interceptor clears storage only, not in-memory auth. Logout is best-effort; account revocation/session expiry behavior is implicit.
10. Tracking called “Live” has no realtime transport; it is request/refresh based. Actor-specific status permissions are absent in UI.
11. Notification and history page action/read failures are not displayed; status history may expose personal contact data.
12. No frontend automated test setup/scripts were found in `package.json`.
13. API response assumptions use bare arrays for most lists, while notifications is wrapped. All JSON dates, nullability, ordering, decimal precision, errors and pagination need a documented contract.

## Architectural conclusion

The frontend is already shaped for a JSON REST API on port 8000, bearer-token auth, and upload URLs under `/uploads`. A Python FastAPI backend is the lowest-friction proposal because the service error extraction matches FastAPI `detail` responses and the port/configuration are consistent with that stack; this is an inference, not a discovered backend choice. PostgreSQL with PostGIS is recommended for durable relational workflows and spatial queries, subject to checking for any external existing infrastructure before implementation. Detailed proposed design and contract are in `BACKEND_ARCHITECTURE.md` and `API_CONTRACT.md`.
