# API and frontend compatibility report

This report records the current source behavior and the changes required by the approved UUID + Supabase Auth + allocation-scoped tracking architecture. It does not change the React/Vite source or visual design.

## Current frontend behavior

- `src/services/api.ts` sets its base URL from `VITE_API_BASE_URL` (default `/api`), sends bearer tokens from `localStorage.foodbridge_token`, and removes that value on 401. Most list APIs expect bare arrays; notifications expects `{items, unread_count}`.
- `src/context/AuthContext.tsx` calls FastAPI `/auth/register`, `/auth/login`, `/auth/logout`, and `/auth/me`, stores `access_token`, and models one user-global role and one donor/NGO profile.
- `src/types/index.ts` declares every ID and FK as `number`; route helpers and forms call `Number(id)` and match filters parse `requirement_id` as a number.
- Donation submission sends category, description, quantity in kg, preparation date/time, expiry date, safe deadline, condition/storage strings, people count, pickup/address/coordinates/contact/instructions. It sends no allocation mode, verified safety evidence, temperature/handling evidence, transport conditions, or service suitability evidence.
- Donation images are uploaded after donation creation as repeated multipart `files` fields. The UI slices selected files to five; `API_CONTRACT.md` records 5 MB per file as an advertised limit. Images are rendered in `<img>` elements without Axios bearer headers.
- NGO requirements send category, quantity/people, pickup/address/coordinates, `max_distance_km`, delivery time and text notes. That maximum is per requirement; the approved NGO service radius is a separate organization-level value.
- NGO request creation from donation details sends a donation ID and requested quantity without a requirement. Match-page requests currently send a requirement ID. The API type already makes `requirement_id` optional.
- Tracking uses a donation ID in its page route and `trackingApi.get/updateStatus`; approved design requires tracking per allocation. Status UI strings are `Donation Created`, `Donation Accepted`, `Pickup Scheduled`, `Food Collected`, `Food Delivered`, and `Donation Completed`.
- Match response includes five factors and weight structures, but no NGO reliability rating. No frontend type or call exists for allocations, safety assessment, organization safety review, or eligibility snapshots.
- Maps render coordinates and a straight line. The browser calls Nominatim for location search. There is no routing/ETA client or transport evidence flow.

Sources: [API service](../../src/services/api.ts), [frontend types](../../src/types/index.ts), [AuthContext](../../src/context/AuthContext.tsx), [donation form](../../src/pages/DonateFoodPage.tsx), [tracking page](../../src/pages/TrackingPage.tsx), [matches page](../../src/pages/MatchesPage.tsx), [NGO requirement form](../../src/pages/NGORequirementsPage.tsx), [NGO dashboard](../../src/pages/NGODashboardPage.tsx), [map picker](../../src/components/maps/LocationPickerMap.tsx).

## Compatibility changes required later

### UUIDs and organization context

- Change all `id`, FK, URL parameter and lookup types from number to UUID string. Remove `Number(id)`, numeric sorting/filters, and `useState<number | null>` assumptions. `requirement_id` query strings must remain UUID strings.
- Replace `User.role` as the authorization source with selected organization membership and its role. The user can belong to multiple organizations. UI must establish which membership is active for organization-scoped calls; FastAPI must validate membership from the verified identity, not trust an organization ID in a body.
- Map current `donor_id` / `ngo_id` API response fields deliberately to organization UUIDs or user UUIDs. Current code treats `donor_id` as user ID. Do not silently change its meaning.
- Decide whether profile JSON remains nested under `User`, becomes a shared `organizations[]`/memberships response, or is provided by separate endpoints. Existing pages assume one donor or NGO profile.

### Supabase Auth

- Replace custom token storage and password endpoints in `AuthContext` with Supabase Auth sign-up/sign-in/sign-out/session refresh (or document an API facade that delegates safely to Supabase Auth).
- Send the Supabase access JWT to FastAPI. FastAPI verifies it and maps `sub` to `users.id`. No app-managed password hash, session, or reset-token table is created.
- Resolve email confirmation and onboarding behavior. Supabase Auth signup and organization/profile creation are separate systems/transactions; define how an Auth user with incomplete organization onboarding is represented.
- Remove `reset_token` from any UI behavior. Forgot/reset flows must use Supabase Auth email confirmation/recovery links; no reset secret is returned in API JSON.
- `/auth/me` can remain a profile/membership projection. `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/forgot-password`, and `/auth/reset-password` need to be removed, delegated, or redefined; do not preserve custom credential handling by accident.

### Donations, safety and delivery

- Add the selected `allocation_mode` to donation creation/edit flow and schema. The current UI does not send it, so the backend cannot safely choose a mode without a later product/API contract decision or frontend update.
- Add structured safety evidence collection/status presentation. Existing `food_condition` and `storage_condition` are not enough to pass the approved assessment gates. UI claims of “Safety Verified” and “AI matching” need to reflect actual assessment/eligibility state; do not display success before a persisted `passed` assessment.
- Add donation-specific storage/handling evidence and NGO storage/transport capability data needed for safe delivery estimation. The exact fields and evidence requirements must be approved; don't turn free-text notes into verified evidence.
- Show `human_review`, `rejected`, and delivery-unsuitable states with actionable but safe reasons.
- Change map/eligibility presentation to distinguish PostGIS distance from route ETA. A straight line must not be presented as guaranteed safe delivery.

### Requests, allocations and tracking

- Keep `donation_requests.requirement_id` nullable. Add `requesting_organization_id` semantics and derive it from the authenticated membership/context.
- Define whether allocation occurs only after an accepted request or can be automatic. Add allocation evaluation and allocation response models, routes, status fields, idempotency behavior, and conflict handling.
- Add allocation UUID and recipient organization to response types. The current API has no allocation endpoint or type.
- Change tracking paths to allocation IDs, not donation IDs; `TrackingRecord` must include `allocation_id`. Each allocated recipient receives a separate tracking record/event history.
- Define and render allocation release/cancel/expiry outcomes. Existing request type includes `cancelled`, but the UI has no cancellation action.
- Update matching requests to allow requirementless requests where appropriate. Current match page always sends a requirement ID, while donation-detail requests do not.

### Ratings, media and privacy

- Define a rating source/workflow before exposing `organization_rating_summaries`; no current UI submits or displays NGO ratings.
- Migrate from multipart upload to a private Supabase Storage flow or a FastAPI-issued signed upload/read flow. Ensure the browser's image request can use a short-lived signed URL or an authenticated fetch. Never make the bucket public.
- Replace `file_url` as a stable stored field with a generated authorized URL in response serialization. Current `resolveMediaUrl` only handles known URL forms and does not prefix arbitrary relative paths.
- Redact exact address, phone, volunteer identity, safety evidence and precise coordinates by role and lifecycle state. Existing types often require these fields on detail/tracking responses; privacy policy decisions determine DTO changes.

## API routes to revisit

**Auth/profile:** `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/profile`, `/auth/forgot-password`, `/auth/reset-password`.

**Existing domain routes with changed identifiers/semantics:** `/donations`, `/donations/{id}`, `/donations/{id}/images`, `/requirements`, `/matches`, `/requests`, `/requests/{id}/accept`, `/requests/{id}/reject`, `/tracking`, `/tracking/{donationId}`, `/tracking/{donationId}/status`, `/notifications`, and dashboards.

**New contract surface needed:** allocation evaluation/result, allocation list/detail and approved lifecycle actions; safety assessment/review submission and reviewer decision routes; organization membership/verification and transport/storage capability routes. Exact paths are not approved and should not be guessed. Preserve `/api` and current error detail conventions where compatible.

## Contract findings

- UUID is approved, so current numeric frontend types are a confirmed mismatch, not an optional optimization.
- Request `requirement_id` optional behavior is already documented and should remain.
- Request response fields `donor_id` and `ngo_id` have unclear user-vs-organization meaning; change only after canonical mapping is recorded.
- Allocation-mode selection and transport/safety evidence are missing from current payloads and block full workflow integration.
- Donation tracking endpoint keyed by donation conflicts with approved allocation-level tracking.
- Current auth reset UI conflicts with secure Supabase Auth recovery; signed reset secrets must never be returned to the browser as a general API field.
- No frontend visual redesign is implied. The later integration phase must preserve current React/Vite design while changing types, auth state, data flow and status displays.
