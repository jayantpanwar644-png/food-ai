# Phase C implementation report

**Status: Implemented locally, partially verified.** The API and migration assets are present and local tests pass. Phase C is not database-verified or ready to connect to the existing frontend: migration 0003, RLS, PostGIS, the runtime role and Supabase Storage were not executed against a disposable project.

## Implemented modules and database objects

New repository/schema/routes cover donations, food requirements, requests, allocation eligibility and allocation transitions, per-allocation tracking, private media, platform food-safety review and platform logistics review. Database behavior is in `backend/migrations/versions/0003_core_food_platform.up.sql`; `0003_core_food_platform.down.sql` refuses rollback when it finds any Phase C records or bucket configuration.

Migration 0003 defines `food_safety_rules`, `donations`, `donation_private_details`, `donation_events`, `food_requirements`, `food_safety_assessments`, `donation_requests`, `donation_request_events`, `allocation_eligibility_results`, `allocation_eligibility_reviews`, `donation_allocations`, `donation_allocation_events`, `tracking_records`, `tracking_events`, `media`, `media_events`, `organization_safety_reviews`, and `foodbridge_storage_config`. It reuses Phase B organizations, capabilities, memberships, users and platform reviewer registry. Quantities are `numeric(14,3)`, times are `timestamptz` where they represent instants, location fields use PostGIS geography, and spatial indexes are prepared. Foreign keys use `RESTRICT` for audit/history-bearing records.

## APIs

Implemented route groups are listed in `backend/API.md`: donations and history; safety evidence/history and separate reviewer queue/decision; requirements CRUD/close; optional-requirement donation requests and event history; eligibility snapshots and human review; allocation create/accept/confirm/release/history; allocation tracking/events; and donation image upload, metadata, short-lived access and withdrawal. Lists are bounded/paginated and IDs are UUIDs.

There is no API for inviting members, activating safety rule versions, configuring bucket IDs, managing organization restriction reviews, or appointing platform reviewers. Those remain trusted database-operator workflows. There is no allocation expiry worker, routing provider, ranking, notifications, dashboards or payment service.

## Authorization and RLS

Organization operations preserve Phase B owner/admin/operator/viewer roles and capability-specific verification. Writes require active organization membership and appropriate donor/recipient capability. Platform review requires the separate DB reviewer registry. Route and database functions derive the actor from verified JWT claims. Quantity and allocation state are database-owned; allocation and request acceptance lock the donation row in a single transaction. Append-only histories have no client update/delete grants.

RLS and grants are defined for all Phase C tables and Supabase Storage objects. The DB transaction binds claims with `SET LOCAL ROLE authenticated` and transaction-local `set_config`. **Actual RLS behavior, PostGIS privileges, grants, Supabase `authenticated` role assumption, connection cleanup and race outcomes remain unverified.** Local unit tests do not substitute for these checks.

## Food-safety behavior

No food-safety rule is seeded. Intake marks unexpired, unconfirmed cases `human_review`; reported unsafe/spoiled or expired cases are rejected. Only a current passed assessment tied to an active DB-approved applicable rule can publish. Reassessment appends a new record. Reviewers cannot pass a donation with any recorded confirmed hazard, or pass a currently expired/reported unsafe donation. There is no invented food category, time, temperature or jurisdiction rule and no FSSAI compliance claim. Until an approved ruleset is activated by a trusted operator, publish/allocation hard gates remain closed.

## Allocation and tracking behavior

Eligibility snapshots preserve input and location snapshots, use PostGIS straight-line distance as context, and always return `review_required` or `ineligible`. Missing route, transport and category/storage policy evidence prevents automatic allocation. A platform reviewer can append a documented manual logistics decision; allocation creation/acceptance and confirmation recheck safety, capability/restrictions, expiry, review and location evidence. `exclusive` requires one full-remaining-quantity allocation; `partial` permits multiple allocations while total active allocation stays within remaining quantity. Row locking serializes quantity changes. Requests do not reserve stock. No timed expiry or automatic release exists. Release is allowed only while tracking remains at `Donation Accepted`.

Tracking begins per allocation on allocation creation and appends ordered status events. Allocation confirmation is required before advancing past the initial `Donation Accepted` event. Owner/admin/operator from either participant organization may advance the current steps. Proof is optional because the workbook does not approve proof requirements; any supplied proof must point to active media for that allocation. Actor-side rules, final states, corrections and reservation release policy require product confirmation.

## Storage behavior

The API uses the caller's verified JWT and Supabase publishable key; it does not use a service-role key. Uploaded content is decoded and rewritten as JPEG with EXIF removed. Metadata includes object key, owner/association, content type, byte count, SHA-256, dimensions, validation/scan/lifecycle status. Reads use short-lived signed URLs. No permanent public URL or bytes-in-Postgres are used.

Supabase URL, publishable key and exact bucket ID are absent in the current environment. The bucket itself, matching `foodbridge_storage_config` row, Storage RLS and actual object read/write have not been tested. Current 10 MiB, 25-million-pixel and five-file guards are operational safeguards and need product approval. No malware scanner, retention policy or orphan cleanup is configured; successful decoder/sanitizer processing must not be described as a malware scan.

## Known limitations and unresolved decisions

- Migration 0003 has not been applied or parsed by a PostgreSQL server here; syntax and role compatibility remain an external blocker.
- No approved food-safety rules/evidence taxonomy or reviewer qualification/conflict policy.
- No route provider, travel-time policy, transport proof rule, food/storage compatibility rules or NGO ranking policy.
- No approved reservation expiry, cancellation after handoff, release actor or tracking correction/proof policy.
- Media file/count/dimension policy, malware scanning, retention, orphan cleanup and frontend signed-URL refresh remain unresolved.
- Legacy frontend authentication, numeric IDs, global roles, payloads, tracking IDs and durable image URL expectations are incompatible. No frontend file changed.
- Integration tests for concurrent allocation and RLS are not run; claims of concurrency safety are based on migration lock design only.

## Run commands

From the repository root, in PowerShell:

```powershell
Set-Location "C:\Users\Deepak Panchal\Documents\food-ai\backend"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e .
python -m unittest discover -s tests -v
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Environment placeholders are in `backend/.env.example`: `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`, `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_STORAGE_BUCKET`. No real value is supplied. Migration execution is a separate manual action and must not be aimed at production for validation.
