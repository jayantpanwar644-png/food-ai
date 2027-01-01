# API Contract

## Contract status and conventions

This contract maps the existing calls in `src/services/api.ts` and page consumers. It is a proposal: there is no backend source to confirm implementation. Existing frontend calls assume base URL from `VITE_API_BASE_URL`, usually `/api`, JSON responses, and numeric IDs. The Vite dev proxy forwards `/api` and `/uploads` to port 8000.

- All paths below are relative to the API base URL. JSON properties use snake_case, matching `src/types/index.ts`.
- Unless marked Public, send `Authorization: Bearer <access_token>`, which the current Axios interceptor adds from `localStorage`.
- Datetimes are UTC ISO-8601 strings. `preparation_time` is `HH:mm:ss` or `HH:mm` per chosen serialization; the current UI sends `HH:mm`. Numeric quantities/scores are JSON numbers. Nullable TypeScript fields may be `null` or omitted consistently; prefer `null` where a declared field is optional-null.
- Existing list calls expect bare arrays, not `{items}` pagination wrappers. Keep arrays for compatibility initially. Bound server response size; frontend pagination changes need coordination.
- Standard errors: `400` malformed/business-invalid request; `401` missing/expired token; `403` wrong role or no permission; `404` missing/inaccessible resource; `409` stale state, conflict or allocation race; `413` oversized body/file; `415` unsupported media; `422` schema/field validation; `429` rate limited; `500/503` unexpected/unavailable. JSON: `{ "detail": "human-readable safe message" }`; validation may be `{ "detail": [{"loc":["body","field"],"msg":"...","type":"..."}] }`, matching `extractErrorMessage`. Never include secrets, stack traces, or private resource existence details in errors.
- Common policy: server derives actor/owner from token; never accept authoritative `user_id`, `donor_id`, `ngo_id`, role, `is_safe_for_donation`, match score, notification owner, or tracking actor from an untrusted payload.
- User response schema is the frontend `User`: `{id,email,role:"donor"|"ngo",full_name,phone,is_active,created_at,donor_profile?: DonorProfile|null,ngo_profile?: NGOProfile|null}`. DonorProfile: `{id,organization_name,organization_type,address,city,latitude?:number|null,longitude?:number|null,contact_person,contact_phone,fssai_license?:string|null,bio?:string|null,verified:boolean}`. NGOProfile: `{id,organization_name,registration_number?:string|null,focus_area,address,city,latitude?:number|null,longitude?:number|null,contact_person,contact_phone,service_radius_km,beneficiary_capacity,bio?:string|null,verified:boolean}`. Never serialize password hashes.

## Shared response entities

These field sets follow `src/types/index.ts`; backend may maintain internal fields that are not exposed. Implement role-aware redaction for location/contact.

- **UploadedImage:** `{id,file_name,file_url,storage_provider,content_type,file_size_bytes,is_primary,created_at}`.
- **Donation:** `{id,donation_code,donor_id,food_name,food_category,food_description,available_quantity_kg,remaining_quantity_kg,preparation_date,preparation_time,expiry_date,safe_consumption_deadline,food_condition,storage_condition,estimated_people_served,pickup_location,complete_address,latitude,longitude,contact_number,additional_instructions,is_safe_for_donation,safety_notes,status,images:UploadedImage[],donor_summary?:{id,full_name,organization_name,organization_type,phone,city}|null,distance_km?:number|null,created_at,updated_at}`. `food_category` is one of Vegetarian, Non-Vegetarian, Snacks, Dairy, Bakery, Fruits, Vegetables, Cooked Meals, Packaged Food, Others. `food_condition`: `freshly_cooked|refrigerated|packaged_sealed|room_temp_safe|unsafe|spoiled`; `storage_condition`: `hot_held|refrigerated|ambient_clean|improper`.
- **FoodRequirement:** `{id,requirement_code,ngo_id,required_food_name,food_category,required_quantity_kg,people_to_feed,preferred_pickup_location,complete_address,latitude,longitude,max_distance_km,required_delivery_time,additional_requirements,status,ngo_summary?:{id,full_name,organization_name,focus_area,phone,city}|null,created_at,updated_at}`.
- **DonationRequest:** `{id,donation_id,requirement_id?,ngo_id,donor_id,match_result_id?,requested_quantity_kg,proposed_pickup_time?,message?,initiated_by:"ngo"|"donor",status:"pending"|"accepted"|"rejected"|"cancelled",responded_at?,created_at,updated_at,donation_code?,food_name?,food_category?,donor_organization?,ngo_organization?,pickup_location?,safe_consumption_deadline?,match_score?}`. Optional nullable properties should be returned as null or omitted consistently.
- **MatchResult:** `{id,donation_id,requirement_id,ngo_id,donor_id,overall_score,match_label:"Excellent Match"|"Good Match"|"Moderate Match"|"Low Match",category_score,quantity_score,distance_score,freshness_score,pickup_feasibility_score,distance_km,remaining_safe_hours,explanation,score_breakdown:{weights?:Record<string,number>,scores?:Record<string,number>,reasons?:Record<string,string>,rejection_reasons?:string[]},is_eligible,donation?:Donation|null,requirement?:FoodRequirement|null,donor_organization?,ngo_organization?,existing_request_status?,created_at,updated_at}`. Scores expected 0–100. UI thresholds appear 90/75/50; exact formula/eligibility not specified.
- **TrackingRecord:** `{id,donation_id,donation_code,food_name,food_category,quantity_kg,estimated_people_served,donor_id,donor_name,donor_organization,donor_phone,donor_address,donor_latitude,donor_longitude,ngo_id?,ngo_name?,ngo_organization?,ngo_phone?,ngo_address?,ngo_latitude?,ngo_longitude?,current_status,pickup_scheduled_at?,collected_at?,delivered_at?,completed_at?,pickup_notes?,delivery_notes?,volunteer_name?,volunteer_phone?,history:StatusHistoryItem[],created_at,updated_at}`. History item: `{id,status,previous_status?,changed_by_user_id?,changed_by_name?,notes?,created_at}`. Use redaction per participant/relationship.
- **NotificationItem:** `{id,user_id,title,message,notification_type,related_entity_type?,related_entity_id?,link_url?,is_read,read_at?,created_at}`.
- **PublicImpactStats:** `{total_food_saved_kg,total_meals_served,total_donations_count,completed_donations_count,active_donors_count,active_ngos_count,successful_matches_count}`.
- **DonorDashboardData:** `{total_food_donated_kg,active_donations,successful_matches,pending_requests,completed_donations,total_people_fed,food_saved_from_wastage_kg,unread_notifications,category_breakdown:CategoryStat[],monthly_trends:TrendPoint[]}`.
- **NGODashboardData:** `{total_food_received_kg,active_food_requests,available_nearby_donations,successful_matches,pending_requests,people_helped,unread_notifications,category_breakdown:CategoryStat[],monthly_trends:TrendPoint[]}`.
- `CategoryStat = {category:string,count:number,quantity_kg:number}`; `TrendPoint = {label:string,donations:number,quantity_kg:number,people_fed:number}`.

## Authentication and profile endpoints

### `POST /auth/register` — Public — `RegisterPage` / `AuthContext.register`

Request JSON (the UI includes shared role defaults; role-inapplicable fields may be present as `undefined`, which JSON serialization omits):

```json
{
  "role": "donor",
  "full_name": "Priya Sharma",
  "email": "contact@example.org",
  "phone": "+91 9876543210",
  "password": "letters-and-digits",
  "organization_name": "Example Kitchen",
  "organization_type": "Restaurant",
  "registration_number": null,
  "focus_area": null,
  "address": "Street address",
  "city": "New Delhi",
  "latitude": 28.6139,
  "longitude": 77.209,
  "service_radius_km": 25,
  "beneficiary_capacity": 150
}
```

For NGO, role is `ngo`, with NGO `registration_number` (empty becomes null), `focus_area`, radius and capacity. Donor `organization_type` is one of UI choices Hotel, Restaurant, Wedding Venue, Catering Service, Event Organizer, Corporate Cafeteria. Response `201` (or `200`, choose consistently): `{ "access_token": "<opaque-or-signed-token>", "user": User }`. Validation: normalize/uniquely index email; valid email/phone; password minimum 8 with letters and digits (enforce stronger policy if adopted); required common/org/address fields; role-specific constraints; latitude `[-90,90]`, longitude `[-180,180]`; radius 1–500; positive capacity. Ignore or reject fields for other role consistently. Errors: `409` duplicate email; `422` invalid; `429` throttled. **Open:** account verification and whether a new account can transact. UI text claims verification but no workflow exists.

### `POST /auth/login` — Public — `LoginPage` / `AuthContext.login`

Request `{ "email":"contact@example.org", "password":"..." }`. Response `200`: `{ "access_token":"...", "user":User }`. Validate nonempty credentials. Errors `401` generic invalid credentials; `403` disabled account if needed; `422`; `429`. Never reveal whether an email exists.

### `POST /auth/logout` — Bearer — `AppLayout` / `AuthContext.logout`

Request body absent or `{}`. Response `200 {"message":"Signed out"}` or `204`; choose and document. Revoke server session/token if revocable. Frontend ignores failures and clears local storage regardless, so logout should be idempotent.

### `GET /auth/me` — Bearer — `AuthContext.refreshUser`, `ProfilePage`

No request body. Response `200`: `User`. Errors `401` expired/invalid, `403` inactive account. Frontend removes stored token on 401, but in-memory context is not immediately cleared by interceptor.

### `PUT /auth/profile` — Bearer, self only — `ProfilePage`

Request (fields are populated according to current role; omit `undefined` fields):

```json
{
  "full_name": "Priya Sharma",
  "phone": "+91 9876543210",
  "organization_name": "Example Kitchen",
  "organization_type": "Restaurant",
  "focus_area": null,
  "registration_number": null,
  "fssai_license": "optional-license",
  "address": "Street address",
  "city": "New Delhi",
  "latitude": 28.6139,
  "longitude": 77.209,
  "service_radius_km": 25,
  "beneficiary_capacity": 150,
  "bio": "Organization description"
}
```

Response `200`: updated `User`. Validate lengths, phone, coordinates and positive radius/capacity; role-specific fields only. Errors `401`, `403`, `409` profile conflict, `422`. Profile UI then calls `GET /auth/me` to refresh.

### `POST /auth/forgot-password` — Public — `LoginPage`

Request `{ "email":"contact@example.org" }`. Response `200`: `{ "message":"If an account matches, reset instructions will be sent." }` for both existing and unknown accounts. **Do not return `reset_token`** even though the current client type permits it and the UI displays it. Generate high-entropy one-time token, store only hash, short expiry, rate-limit; deliver through configured email service. Errors `422`, `429`; avoid disclosing account existence or mail provider details. Current UI can still show message but cannot enter reset mode unless token is returned; an email reset link is a frontend/product integration mismatch that must be resolved before production (or a separate secure token-entry delivery flow is specified).

### `POST /auth/reset-password` — Public — `LoginPage`

Request `{ "token":"one-time-secret", "new_password":"..." }`. Response `200 {"message":"Password updated."}`. Validate token expiry/single-use and password policy; atomically consume token and update hash; invalidate existing sessions as chosen. Errors `400` invalid/expired/already used, `422` password invalid, `429`. No raw token in logs.

## Donation endpoints

### `GET /donations` — Bearer donor or NGO — donor/NGO dashboard

Query currently supported: `status?:string` (NGO dashboard sends `available`; donor dashboard sends none). Response `200`: bare `Donation[]`. Donors should see their own donations; NGOs should see listings allowed by approved availability/privacy rules. The UI expects `distance_km` for NGO listings and donor summary. Validate allowed status values. Errors `401`, `403`, `422`. Bound result size; no pagination is currently consumed.

### `POST /donations` — Bearer donor — `DonateFoodPage`

Request JSON:

```json
{
  "food_name": "Vegetable Curry & Rice",
  "food_category": "Vegetarian",
  "food_description": "Ingredient and allergen details",
  "available_quantity_kg": 25,
  "preparation_date": "2026-12-27",
  "preparation_time": "12:00",
  "expiry_date": "2026-12-27",
  "safe_consumption_deadline": "2026-12-27T20:00:00.000Z",
  "food_condition": "freshly_cooked",
  "storage_condition": "hot_held",
  "estimated_people_served": 75,
  "pickup_location": "New Delhi",
  "complete_address": "Full pickup address",
  "latitude": 28.6139,
  "longitude": 77.209,
  "contact_number": "+91 9876543210",
  "additional_instructions": null
}
```

Response `201`: full `Donation` per shared schema, including generated `id`, `donation_code`, server-owned `remaining_quantity_kg`, `is_safe_for_donation`, `safety_notes`, status, empty `images` if none, timestamps. Validate required text lengths; category/condition/storage enums; quantity > 0; people > 0; coordinate bounds; valid date/time formats; preparation <= expiry/deadline and business-specific safe window. **Safety policy must be defined;** unsafe/spoiled conditions must never be match eligible. Do not trust client safety flags. Errors `401`, `403`, `422` unsafe/invalid; `429` if needed. The current UI creates listing before images; response does not guarantee image uploads.

### `GET /donations/{id}` — Bearer donor or NGO — `DonationDetailsPage`

No body. Response `200`: `Donation`. Enforce owner/visibility and redact address/contact until policy permits. Errors `401`, `403`, `404` (avoid leaking inaccessible entity), `422` bad ID.

### `PUT /donations/{id}` — Bearer owner donor — API service only, no current page calls

Request JSON: same writable fields as donation create, with partial-vs-full replacement semantics explicitly chosen. Response `200`: `Donation`. Validate same rules; status/owner/safety derived fields cannot be set by client. Errors `401`, `403`, `404`, `409` if claimed/ineligible state, `422`. UI currently has no edit form.

### `DELETE /donations/{id}` — Bearer owner donor — `DonationDetailsPage`

No body. Response `200 {"message":"Donation deleted."}` or `204`; choose consistently. Only allow deletion under defined lifecycle policy; preserve audit/requests as required. Errors `401`, `403`, `404`, `409` if accepted/in progress, `422`.

### `POST /donations/{id}/images` — Bearer owner donor — `DonateFoodPage`

Request `multipart/form-data`; repeated parts named `files` (`File[]`), matching Axios `FormData.append("files", file)`. Response `201`: `UploadedImage[]`; client assigns the returned array to `donation.images`. Validate max 5, each max 5 MB advertised by UI, allow actual JPEG/PNG/WEBP only, inspect magic bytes and dimensions, reject active/unsupported formats, check donation ownership, and safely store. Return URLs resolvable by the frontend (`/uploads/...` or absolute URL); current `resolveMediaUrl` does not prefix arbitrary relative paths. Errors `401`, `403`, `404`, `413`, `415`, `422`, `429`, `503`. Since this runs after donation creation, define retry/idempotency and orphan cleanup.

## Requirement endpoints

### `GET /requirements` — Bearer NGO — requirements page and NGO dashboard

No query currently. Response `200`: bare `FoodRequirement[]`, scoped to current NGO. Errors `401`, `403`, `5xx`.

### `POST /requirements` — Bearer NGO — `NGORequirementsPage`

Request JSON:

```json
{
  "required_food_name": "Cooked rice",
  "food_category": "Vegetarian",
  "required_quantity_kg": 45,
  "people_to_feed": 120,
  "preferred_pickup_location": "New Delhi",
  "complete_address": "Community shelter address",
  "latitude": 28.6139,
  "longitude": 77.209,
  "max_distance_km": 25,
  "required_delivery_time": "2026-12-27T18:00:00.000Z",
  "additional_requirements": null
}
```

Response `201`: `FoodRequirement`, including generated code, current status, NGO summary and timestamps. Validate required strings/category, positive quantity/people/distance, max distance bounded (UI uses 1–500), coordinates, future/valid delivery time per policy. UI says this triggers matching; exact synchronous vs asynchronous matching is unresolved. Errors `401`, `403`, `422`, `429`.

### `PUT /requirements/{id}` — Bearer owning NGO — service only, no current UI

Request same writable fields as create; choose full replace or partial update and document. Response `200`: `FoodRequirement`. Reject owner/status/server-derived fields. Errors `401`, `403`, `404`, `409` fulfilled/in progress, `422`.

### `DELETE /requirements/{id}` — Bearer owning NGO — `NGORequirementsPage`

No body. Response `200 {"message":"Requirement deleted."}` or `204`. Define behavior if active match/request exists. Errors `401`, `403`, `404`, `409`, `422`.

## Match endpoints

### `GET /matches` — Bearer donor or NGO — `MatchesPage`, NGO dashboard

Query: `category?:string`, `min_score?:number`, `requirement_id?:number`. Frontend omits undefined values and sends score `0` by default. Response `200`: bare `MatchResult[]`. Scope results to current donor’s donations or NGO’s requirements; include nested `donation` and `requirement` as consumed by UI. `existing_request_status` controls whether request button is hidden. Validate category, score 0–100, positive requirement ID. Errors `401`, `403`, `404` for inaccessible requirement (or empty list, choose consistently), `422`.

### `GET /matches/{id}` — Bearer participant — API service only, no page calls

No body. Response `200`: `MatchResult` with same visibility rules. Errors `401`, `403`, `404`, `422`.

### `POST /matches/recalculate` — Bearer donor or NGO — `MatchesPage`

No body. Response `200`:

```json
{"recalculated_pairs": 42, "eligible_matches": 8, "message":"Matches recalculated."}
```

Bound computation to caller scope or explicit policy; rate limit and prevent repeated expensive work; define scoring/version/eligibility first. Errors `401`, `403`, `409` in progress, `422`, `429`, `503`. UI reloads `GET /matches` after success.

## Request endpoints

### `GET /requests` — Bearer donor or NGO — both dashboards

Query: `status?:string` (service supports it; current pages often omit). Response `200`: bare `DonationRequest[]`, scoped to party. Validate status in `pending|accepted|rejected|cancelled`. Errors `401`, `403`, `422`.

### `POST /requests` — Bearer donor or NGO — Matches, NGO dashboard, donation details

Request JSON:

```json
{
  "donation_id": 101,
  "requirement_id": 202,
  "requested_quantity_kg": 20,
  "proposed_pickup_time": "2026-12-27T18:00:00.000Z",
  "message": "Pickup request"
}
```

`requirement_id`, `proposed_pickup_time`, `message` are optional; frontend uses donation detail request without requirement/time and sends full remaining quantity. Response `201`: `DonationRequest` with actor/donor/NGO IDs, initiator, pending status, timestamps, and display summary fields. Server resolves parties from donation/requirement, never trusts supplied party IDs. Validate positive quantity <= eligible quantity; requirement relationship/ownership; allowed roles; no duplicate active request; safe/unexpired listing; proposed time. Errors `401`, `403`, `404`, `409` unavailable/race/duplicate, `422`.

### `PUT /requests/{id}/accept` — Bearer donor of request’s donation — Donor dashboard

Request `{}` or `{ "notes":"Accepted by donor from dashboard." }`. Response `200`: updated `DonationRequest`. Atomically allocate/lock donation and initialize tracking according to product policy. Errors `401`, `403`, `404`, `409` no longer pending or allocation race, `422`.

### `PUT /requests/{id}/reject` — Bearer donor of request’s donation — Donor dashboard

Request `{}` or `{ "notes":"Declined by donor." }`. Response `200`: updated `DonationRequest`. Only pending request. Errors `401`, `403`, `404`, `409`, `422`.

No cancel endpoint exists in current service; `cancelled` is a type value only. Add cancellation only after confirming the user workflow and actor policy.

## Tracking endpoints

### `GET /tracking` — Bearer donor or NGO — `TrackingPage`, `HistoryPage`

No query. Response `200`: bare `TrackingRecord[]`, scoped to records where current user participates. Preserve history ordering (recommended ascending for timeline, newest records first). Errors `401`, `403`, `5xx`. History currently filters client-side and does not catch errors.

### `GET /tracking/{donationId}` — Bearer participant — `TrackingPage`

No body. Response `200`: `TrackingRecord`. Ensure record is tied to participant and expose contact/location only when policy permits. Errors `401`, `403`, `404`, `422`.

### `PUT /tracking/{donationId}/status` — Bearer authorized participant — `TrackingPage`

Request:

```json
{
  "status": "Food Collected",
  "notes": "Temperature checked and packed.",
  "volunteer_name": "Rohan Verma",
  "volunteer_phone": "+91 9811002233"
}
```

Optional fields may be omitted. Status must be the expected next state from UI sequence: `Donation Created` ? `Donation Accepted` ? `Pickup Scheduled` ? `Food Collected` ? `Food Delivered` ? `Donation Completed`. Response `200`: updated `TrackingRecord` with appended `history` entry. Validate transition, request/donation state, actor permission and field lengths. Use optimistic concurrency/transaction. Errors `401`, `403`, `404`, `409` stale/invalid transition, `422`. UI currently shows advancement control to either role if an NGO is assigned; server actor matrix is a product decision. No GPS streaming is requested by frontend.

## Dashboard and notification endpoints

### `GET /dashboard/public` — Public — `LandingPage`

No body. Response `200`: `PublicImpactStats`. Counts/aggregation time-window and empty-state semantics must be defined. Expose aggregate only. Errors `5xx`; frontend displays a stats error state.

### `GET /dashboard/donor` — Bearer donor — `DonorDashboardPage`

No body. Response `200`: `DonorDashboardData`; `category_breakdown` array of `CategoryStat`; `monthly_trends` array of `TrendPoint`. Define reporting timezone and KPI formulas. Errors `401`, `403`, `5xx`.

### `GET /dashboard/ngo` — Bearer NGO — `NGODashboardPage`

No body. Response `200`: `NGODashboardData`, with same stat item schemas. Scope nearby count to defined radius/eligibility. Errors `401`, `403`, `5xx`.

### `GET /notifications` — Bearer — `NotificationsPage`, 15-second `AuthContext` poll

No body. Response `200`:

```json
{
  "items": [
    {
      "id": 9,
      "user_id": 17,
      "title": "Pickup request received",
      "message": "An NGO requested your donation.",
      "notification_type": "request_created",
      "related_entity_type": "request",
      "related_entity_id": 55,
      "link_url": "/donations/101",
      "is_read": false,
      "read_at": null,
      "created_at": "2026-12-27T10:30:00Z"
    }
  ],
  "unread_count": 1
}
```

Scope to current user. `unread_count` must match unread items/count query even if future pagination is added (current UI has no pagination). Errors `401`, `5xx`; poll failures are ignored by AuthContext, while NotificationsPage has no explicit catch.

### `PUT /notifications/{id}/read` — Bearer owner — `NotificationsPage`

No body. Response `200`: updated `NotificationItem`. Idempotent for own notification. Errors `401`, `403`/`404` inaccessible, `422` ID.

### `PUT /notifications/read-all` — Bearer — `NotificationsPage`

No body. Response `200 {"updated_count":3}` (frontend ignores body) or `204`. Errors `401`, `5xx`.

## Proposed contact endpoint (not currently called)

### `POST /contact` — Public — proposed integration for `ContactPage`

Request `{ "name":"Aarav Mehta", "email":"aarav@example.org", "message":"Organization inquiry" }`. Response `202 {"message":"Message received."}` only after durable acceptance. Validate trimmed name, email, message length, rate limits and spam controls. Persist `ContactInquiry`; email notification may be async. Errors `422`, `429`, `503`. **Mismatch:** current `ContactPage.handleSubmit` performs no API call and immediately shows success. Backend endpoint alone will not connect this feature; frontend integration is required in a later authorized implementation phase.

## Frontend mismatches and incomplete behavior

1. `POST /auth/forgot-password` currently permits optional `reset_token`; UI displays it and enters reset mode. Secure response must omit it, so production reset flow requires coordinated email-link/token entry UX or another secure mechanism.
2. `POST /contact` does not exist in current frontend service and form submits locally only.
3. `PUT /donations/{id}`, `PUT /requirements/{id}`, and `GET /matches/{id}` exist in service but have no reachable page consumer.
4. Request type permits `cancelled`, but no cancel endpoint/UI exists. Donor-initiated match offers have no clear accept workflow.
5. “AI” and food safety behavior are claims; score formula and safety rules are not specified by frontend.
6. Tracking is polling/page-refresh based; no realtime or GPS endpoint is consumed.
7. Donation image upload is a second request and the UI does not enforce size/type despite labels. Partial failures can leave a donation without images.
8. Most lists require bare arrays; adding a pagination envelope would break current consumers.
9. Error UX is incomplete: history and notification action errors are not caught/displayed; 401 interceptor clears storage without immediately clearing in-memory auth state.
10. Geocoding is a direct external Nominatim fetch, not an application API. Map tile consumption is also external.

## Contract verification criteria (for later implementation)

For each operation test success schema against the frontend TypeScript fields; required/optional/null cases; 401/403 role and ownership; 404/409 stale state; 422 invalid data; file limits/type; concurrent acceptance; tracking transition race; notification isolation; reset enumeration/token secrecy; and no private PII in public/dashboard responses. No test code is part of this planning phase.
