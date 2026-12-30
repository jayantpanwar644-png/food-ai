# FoodBridge AI pre-migration implementation specification

**Revision:** 1.0  
**Prepared:** 2026-12-27  
**Scope:** documentation and design only. No migrations, tables, Supabase project, infrastructure, backend code, or frontend changes are included.

## Decision status

The decisions supplied for this specification are treated as **approved**: cloud deployment; existing React/Vite and FastAPI; Render for the API; Supabase Postgres/PostGIS, Auth, and private Storage; UUID identifiers; a shared organizations table with memberships; RLS; canonical-record dashboard metrics; and no Docker, Redis, microservices, or worker infrastructure initially. The allocation, tracking, geographic, rating, and food-safety decisions in the request are also fixed.

They supersede conflicting earlier proposals. Older documents still recommend Cognito, AWS services, a local database, numeric API IDs, and/or app-managed credentials. They remain historical evidence, not the selected architecture.

## Target architecture

```text
React/Vite (existing UI; later authorized integration work)
  ├─ Supabase Auth: sign-in, sign-up, refresh, sign-out; Supabase access JWT
  ├─ Supabase private Storage: authorized media access under Storage RLS
  └─ HTTPS /api + Authorization: Bearer <Supabase JWT>
       |
       v
Render FastAPI web service
  ├─ verifies Supabase JWT signature, issuer, audience, expiry, and subject
  ├─ enforces API/domain authorization and safe response projection
  └─ one short transaction per database unit of work, identity context set locally
       |
       v
Supabase managed PostgreSQL + PostGIS + RLS
  ├─ canonical application data and append-only decision history
  └─ private `media` metadata; bytes remain in private Storage
```

FastAPI remains the domain API. Supabase Auth is the identity authority; `public.users.id` is the same UUID as `auth.users.id`. Organization membership, not a user-global donor/NGO enum, determines an actor's organization-level permissions. A trusted platform-reviewer claim or separately approved reviewer-role registry is needed for reviewer RLS; client-editable user metadata is not an authority.

RLS and grants must be enabled for every exposed table. FastAPI verifies each bearer token before using its `sub`, then opens an explicit transaction and sets the verified request claims and `authenticated` role transaction-locally. The DB connection/pool must not retain one user's claims for a later request. Do not use the Supabase `service_role` key for normal user operations. RLS does not decide food safety, allocation eligibility, or legal transition rules; FastAPI must enforce those too.

## Entity set disposition

The initial logical set is `users`, `organizations`, `organization_memberships`, `organization_verifications`, `donations`, `food_requirements`, `donation_requests`, `donation_allocations`, `tracking_records`, `tracking_events`, `media`, `food_safety_rules`, `food_safety_assessments`, `organization_safety_reviews`, and `allocation_eligibility_results`. Detailed proposed columns and constraints are in [DATABASE_SCHEMA_SPECIFICATION.md](DATABASE_SCHEMA_SPECIFICATION.md).

`organization_rating_summaries` is deferred. The fixed decision makes ratings ranking-only, but there is no source-of-truth review/rating record, review submission workflow, formula, or minimum count. A summary cannot be safely populated from the safety-review table because an incident review is not a user rating.

No separate dashboard fact tables, auth password/session tables, or outbox/worker tables are proposed for the initial implementation. Supabase Auth owns identity/session records; dashboard metrics are calculated from canonical rows; initial architecture excludes workers. Revisit an outbox only if an approved durable asynchronous delivery requirement is introduced.

## Allocation and safety invariants

1. A donation cannot be allocated unless its latest applicable safety assessment is `passed`.
2. `rejected` safety assessments are terminal for that evidence/rule version. A human reviewer cannot waive a confirmed genuine hazard. New evidence may create a new assessment; it does not erase the old decision.
3. `human_review`, missing evidence, contradictory evidence, or an unavailable required route/transport fact is not proof of suitability and cannot enter automatic allocation.
4. NGO verification and active safety restrictions are eligibility gates, never ranking factors.
5. Geography, safe time remaining, category, storage and transport suitability are eligibility gates. NGO service radius is a separate organization preference and must also pass.
6. Ratings affect ordering only after all gates pass. The ranking version/weights are unresolved; no score is invented here.
7. `donation_allocations` are per recipient. Exclusive mode has at most one active recipient allocation; partial mode can have several. All quantity changes serialize on the donation row and commit together with allocation, eligibility snapshot, and allocation-specific tracking.
8. Each allocation has exactly one `tracking_records` row and its own `tracking_events` history.

The exact transaction and unavailable-information behavior are specified in [ALLOCATION_ENGINE_SPECIFICATION.md](ALLOCATION_ENGINE_SPECIFICATION.md). Safety evidence and assessment state are specified in [FOOD_SAFETY_SPECIFICATION.md](FOOD_SAFETY_SPECIFICATION.md).

## Compatibility and source-of-truth changes

The current frontend uses numeric IDs, a localStorage token named `foodbridge_token`, application-owned `/auth/*` calls, and tracking keyed by donation ID. The selected architecture requires UUID IDs, Supabase Auth tokens, membership-selected organizations, allocation-level tracking, and additional donation/allocation safety and transport state. Existing request payloads omit allocation mode and transport evidence. These are documented, not changed, in [API_FRONTEND_COMPATIBILITY_REPORT.md](API_FRONTEND_COMPATIBILITY_REPORT.md).

The current UI labels donation submission “Safety Verified” and describes matching as AI, but it sends only donor-entered food/storage fields and no evidence or transport facts. The source does not validate safety or implement an AI model. These labels are not evidence of a passed assessment.

## Older-document contradictions

- `FINAL_INFRASTRUCTURE_DECISION.md` selects Cognito, AWS-hosted API, S3, SES, and SQS; the present approved decisions replace these with Supabase Auth/Storage/DB and Render.
- `DATABASE_DESIGN_PROPOSAL.md` recommends UUID IDs, but existing API/type contracts require numeric IDs. The approved UUID decision now requires later frontend/API updates.
- `PHASE_1_LOCAL_IMPLEMENTATION_PLAN.md` specifies local app-managed auth and local PostGIS/Mailpit; both conflict with the approved cloud architecture and no-worker boundary.
- `API_CONTRACT.md` requires `requirement_id` to be optional for donation-detail NGO requests, which remains compatible. It lacks allocation mode, allocation-specific tracking, safety evidence/review, travel/transport suitability, and organization ratings.
- Existing `src/types/index.ts` has no rating, allocation, safety-assessment, or eligibility-snapshot types. Its tracking model is donation-scoped.

## Implementation boundary

The current backend is a FastAPI app with only `/api/health/live`; it has no DB session, Supabase integration, models, migrations, or business routes. This specification is ready for human review as a design package, **not as authorization to implement**. Decisions in [PRE_MIGRATION_BLOCKER_REGISTER.md](PRE_MIGRATION_BLOCKER_REGISTER.md) must be resolved before the affected migrations and API workflows are frozen.
