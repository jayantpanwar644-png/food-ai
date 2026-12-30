# FoodBridge API

Base path: `/api`. All routes except `/health/live` and `/health/ready` require `Authorization: Bearer <Supabase access JWT>`. JWT signature, issuer, audience, `exp`, `iat`, UUID `sub` and `role=authenticated` are verified. Organization IDs, roles, owner IDs, allocation state and remaining quantities are never accepted as proof of authorization. Database access runs as `authenticated` with transaction-local claims and RLS. Normal errors use `{"detail":"stable_code"}`; database details are not returned.

Interactive route schemas are available from FastAPI OpenAPI at `/openapi.json` when the backend is running.

## Health and identity

- `GET /health/live`: process liveness only.
- `GET /health/ready`: database `SELECT 1`; reports `503` when unconfigured/unavailable.
- `GET /auth/identity`: returns only the verified Auth UUID and email claim.

## Organizations and verification (Phase B)

- `POST /organizations`; `GET /organizations`; `GET /organizations/{organization_id}`; `PATCH /organizations/{organization_id}`.
- `GET /organizations/{organization_id}/members`.
- `PATCH /organizations/{organization_id}/members/{member_user_id}`; `DELETE` on the same member path deactivates.
- `GET|POST /organizations/{organization_id}/capabilities/{donor|recipient}/verifications`.
- `GET /platform/reviews/organization-verifications`; `PATCH /platform/reviews/organization-verifications/{verification_id}`.

Membership roles remain owner/admin/operator/viewer. Organization members cannot grant reviewer authority. Reviewer access comes only from the protected DB registry.

## Donations and food-safety review (Phase C)

- `POST /donations`; `GET /donations`; `GET /donations/{donation_id}`; `PATCH /donations/{donation_id}`.
- `PATCH /donations/{donation_id}/quantity` changes quantity only before any allocation exists.
- `POST /donations/{donation_id}/publish` and `POST /donations/{donation_id}/cancel` (`{"reason":"..."}`).
- `GET /donations/{donation_id}/history`.
- `GET|PATCH /donations/{donation_id}/pickup-details`; `GET /donations/{donation_id}/pickup-details/history`. Only donor members and allocated recipient members can read private pickup data. Donor owner/admin/operator can update it.
- `POST /donations/{donation_id}/safety-assessments` and `/safety-reassessments` accept evidence JSON and reason codes; these create pending human-review records, not a pass.
- `GET /donations/{donation_id}/safety-assessments` returns accessible assessment history.
- `GET /platform/reviews/food-safety-assessments`, reviewer-only `GET /platform/reviews/food-safety-assessments/{donation_id}` (food facts and current assessment, excluding private street address/contact), and `POST /platform/reviews/food-safety-assessments/{donation_id}/decision`. Decision includes outcome, optional active rule UUID, evidence, reasons, reason text and `confirmed_hazard`.

Donation create requires donor organization UUID, food fields, positive Decimal kg quantity, preparation/expiry details, timezone-aware `safe_consumption_deadline`, food/storage condition, pickup text and private address/contact/latitude/longitude, plus `allocation_mode` (`exclusive` or `partial`). Client cannot send a status, safety result, owner user ID or remaining quantity. The server creates `draft` plus an intake assessment. Expired/unsafe reports are rejected; other donations need human review. Since no approved food-safety rules are active, no donation can pass/publish from this environment.

Changing safety-relevant donation information returns it to pending review and appends an assessment. `publish` fails closed without a current passed assessment tied to an active approved rule. No safety threshold or regulatory compliance is implied.

## Food requirements

- `POST /requirements`; `GET /requirements`; `GET /requirements/{requirement_id}`; `PATCH /requirements/{requirement_id}`.
- `POST /requirements/{requirement_id}/close`.

Requirement fields include recipient organization UUID, category/name, positive Decimal quantity, people count, pickup/location details, max distance and timezone-aware delivery timestamp. `max_distance_km` is a user-entered requirement value; it is not represented as a validated route or universal service radius.

## Donation requests

- `POST /requests`; `GET /requests`; `GET /requests/{request_id}`; `GET /requests/{request_id}/history`.
- `POST /requests/{request_id}/accept` with `eligibility_result_id` (donor owner/admin/operator only).
- `POST /requests/{request_id}/reject` with optional notes; `/cancel` with a required reason (requesting org owner/admin/operator).

`requirement_id` is optional. Request creation does not reserve quantity. Acceptance checks a current eligibility snapshot, independent approved human logistics review, passed safety assessment, organization state, location snapshot and remaining amount, then creates a reserved allocation and initial tracking row in one transaction.

## Eligibility and allocations

- `POST /allocations/eligibility` with donation, candidate organization and optional requirement UUIDs.
- `GET /platform/reviews/allocation-eligibility`; `GET /platform/reviews/allocation-eligibility/{result_id}` returns exact reviewer-only location details; `POST /platform/reviews/allocation-eligibility/{result_id}/decision`.
- `POST /allocations` creates a donor-initiated allocation from an approved eligibility result with a positive Decimal `quantity_kg`.
- `GET /allocations`; `GET /allocations/{allocation_id}`; `GET /allocations/{allocation_id}/history`.
- `POST /allocations/{allocation_id}/confirm`; `/release` or `/cancel` with reason.

Eligibility snapshots use PostGIS straight-line distance for context but always return `review_required` or `ineligible`, because there is no approved route provider or transport/category/storage policy. No automated ranking or ratings are used. Human reviewer evidence is required before allocation. Confirmation rechecks safety, expiry, organization capability/restriction, latest review and location snapshots. The database locks each donation row, enforces positive quantities and keeps remaining quantity between zero and available quantity. `exclusive` requires one full-quantity active allocation; `partial` allows multiple active allocations up to remaining quantity. Release restores quantity only before tracking advances past `Donation Accepted`. No timer automatically expires a reservation.

## Tracking

- `POST /allocations/{allocation_id}/tracking` returns the existing record; tracking is initialized atomically when an allocation is created.
- `GET /allocations/{allocation_id}/tracking` returns record plus append-only events.
- `POST /allocations/{allocation_id}/tracking/events` advances one ordered step: `Pickup Scheduled`, `Food Collected`, `Food Delivered`, `Donation Completed`.

Tracking is per allocation. Allocation confirmation is required before advancing past the initial `Donation Accepted` event. The event actor is derived from JWT, and any proof media reference must be active/clean and bound to that allocation. Tracking-event insert/delete is not exposed. The current participant role/actor requirements and proof requirements remain subject to product confirmation; API currently allows owner/admin/operator from either participant organization to advance steps and does not require proof.

## Private media

- `POST /donations/{donation_id}/images` accepts multipart `files` fields, server-decodes and rewrites images to JPEG, strips EXIF, uploads directly to the configured private Supabase bucket using the user's verified JWT, and records metadata/checksum/dimensions.
- `POST /donations/{donation_id}/safety-evidence` and `POST /allocations/{allocation_id}/proofs` accept one multipart `file`; the latter stores proof against the recipient organization and allocation.
- `GET /media/{media_id}` returns authorized metadata.
- `GET /media/{media_id}/access` returns a 60-second signed read URL.
- `POST /media/{media_id}/withdraw` accepts `{"reason":"..."}` and blocks future URL issuance. Existing signed URLs can remain usable until their short expiry.

Required configuration: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_STORAGE_BUCKET`; actual private bucket ID must also be inserted into `foodbridge_storage_config` by a trusted project operator. The project must have Supabase Storage tables/RLS. No service-role key is used. Operational guards currently cap one image at 10 MiB, image dimensions at 25 million pixels, and one request at five files. These limits need product approval. Malware scanning, retention policy and orphan cleanup are not implemented; JPEG decoder/sanitizer success is not malware scanning.

## Pagination and identifiers

List routes use `limit` (1–100, default 50) and `offset` (default 0). IDs are UUID strings. Quantities serialize as decimal values. This differs from the existing frontend numeric IDs and several legacy response shapes. No fake numeric-ID compatibility records are returned.

## Database verification state

Migrations are manual; the app never runs DDL. Migration `0003_core_food_platform` has not been applied or executed against PostgreSQL here. Therefore actual Supabase roles, grants, RLS, PostGIS functions, Storage policies, SQL concurrency behavior and signed upload/read behavior remain unverified. The local unit suite does not establish them. See `../docs/PHASE_C_TEST_REPORT.md` and `FRONTEND_COMPATIBILITY.md`.
