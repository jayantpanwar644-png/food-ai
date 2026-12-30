# Frontend compatibility status

All React/Vite source, styling, routes, package files and behavior were left unchanged. This document records what the current backend can serve and what a future frontend integration must change.

## Supported backend contracts

The backend uses `/api` and keeps FastAPI's `{"detail":"..."}` error shape. It supports Phase B organization and verification paths documented in [API.md](API.md). Phase C adds UUID based donation, requirement, request, allocation, per-allocation tracking and media endpoints documented there. List routes return paginated bare arrays; quantities are Decimal kg; database UUIDs are JSON strings.

## Current UI assumptions that differ

| Area | Existing frontend contract | Backend contract / required future change |
|---|---|---|
| Auth | `/auth/register`, `/auth/login`, `/auth/me`, local `foodbridge_token` | Supabase Auth issues the bearer JWT. UI must use Supabase session management and pass its access token. `/auth/identity` is only an identity projection. |
| IDs and identity | Numeric IDs, global donor/NGO role, one embedded profile | UUID strings, organization capability plus membership role, multiple organizations and incomplete onboarding. UI must add organization context and UUID types. |
| Donation create/update | Legacy fields, no explicit allocation mode; delete-style cancellation assumptions | Requires `donor_organization_id`, `allocation_mode`, private location/contact and safety fields. Quantity is Decimal; remaining quantity and status are server-owned. Use explicit `/cancel` and `/quantity` routes. |
| Safety | Existing UI language implies automated matching/safety | Intake is held for human review unless an approved ruleset exists. No rules are active here and no FSSAI compliance is claimed. Add review/pending/rejected states and never render a pass before the API returns one. |
| Requirements | Legacy request fields and numeric IDs | UUID organization, Decimal kg, geography coordinates and timezone-aware delivery timestamp. `max_distance_km` is not validated route distance. |
| Requests and allocation | Legacy accept/reject operations; request may imply stock reservation | Creating a request does not reserve quantity. Accepted requests atomically create an allocation after independent eligibility review. UI should show request and allocation lifecycle separately. |
| Tracking | Donation-level ID/status APIs | Tracking is per allocation UUID; starts when a request/allocation is accepted. Ordered states are `Donation Accepted`, `Pickup Scheduled`, `Food Collected`, `Food Delivered`, `Donation Completed`. |
| Images | Multipart `/donations/{numericId}/images`, up to five selected; response expects numeric `id`, durable `file_url`; `<img>` has no bearer header | Existing multipart path is retained for UUID donation IDs and `files`, but response media IDs are UUID and URLs are short-lived. UI must fetch `/media/{uuid}/access` and refresh/consume signed URLs. Bucket stays private. |
| Media constraints | UI advertises a 5 MB cap | Backend currently has 10 MiB, 25-million-pixel and five-file operational guards. These are not approved product limits; confirm values before release. |
| Discovery/ranking | Match results, NGO ratings and dashboards | No matches endpoint, scoring, rating ranking, dashboard, notification or transport provider is implemented. No fake response is supplied. |

## Authentication and authorization requirements

Every protected API call must carry a valid Supabase access JWT. The frontend must not send trusted role, owner, verification result, remaining quantity or status fields. Organization IDs are selectors only; backend membership/capability checks and PostgreSQL RLS are authoritative. The database transaction uses the verified JWT subject transaction-locally. The frontend must never receive a database or service-role credential.

## Not yet proven against a real project

The frontend must not be connected to production based only on this implementation. Migration 0003 and real Supabase grants/RLS/Storage behavior were not run here. The runtime database role must be checked, the actual private bucket must be configured both in Storage and `foodbridge_storage_config`, and the integration suite must pass against a disposable project. Existing source still cannot use backend Supabase JWT routes until its auth flow and types are migrated.
