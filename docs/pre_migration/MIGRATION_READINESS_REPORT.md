# Migration readiness report

## Verdict

**Not ready for database migrations. Ready for human architecture review.** The approved cloud topology and core invariants are clear enough to review a logical design. The unresolved decisions listed below affect schema constraints, lifecycle semantics, RLS and safe automatic allocation. No SQL, migration, table, database connection or source-code change is part of this specification.

## Status key

- **Approved** — explicitly fixed by the current user-approved architecture/product decisions.
- **Proposed, awaiting approval** — a concrete design recommendation, not yet an approved product rule.
- **Unresolved blocker** — a decision is required before safely implementing the affected schema/behavior.
- **Deferred to later phase** — intentionally outside the initial release or not needed to start the core schema.

## Readiness classification

| Area / issue | Status | Readiness and required action |
|---|---|---|
| React/Vite frontend remains the client | Approved | Preserve existing visual design; later integration work must change types/auth/API usage where identified. |
| FastAPI backend hosted on Render | Approved | Current backend is only a health skeleton; later work must add verified JWT validation, authorization and database access. |
| Supabase managed PostgreSQL with PostGIS | Approved | No local install or migration performed. Confirm region, connectivity and production plan before launch. |
| Supabase Auth and profiles linked to Auth UUID | Approved | Existing frontend token flow is incompatible and needs a planned migration. |
| Shared organizations and many-to-many membership | Approved | Exact organization kind, role vocabulary, membership lifecycle and permissions remain unresolved blockers. |
| UUID primary keys, NUMERIC quantities, TIMESTAMPTZ instants | Approved | Quantity scale/unit and local-time semantics still block final constraints/validation. |
| PostGIS geography for distance queries and GiST indexes | Approved | Straight-line distance is not proof of delivery safety; routing and eligibility policy remain blockers for automatic allocation. |
| Exclusive and partial allocations; active quantity never exceeds available | Approved | Reservation/cancellation/release lifecycle and exact definition of “active” remain P0 blockers. |
| Transaction-safe allocation | Approved | Locking/conditional quantity update and transaction scope are specified conceptually; terminal states and release behavior must be decided. |
| Donation requests may omit `requirement_id`, but identify donation and requesting organization | Approved | Schema proposal permits nullable requirement FK and requires donation + organization references. |
| Tracking is per allocation | Approved | Exact status names, allowed transitions, correction and terminal behavior remain P0 blockers. |
| Food-safety gate: unsafe reject, uncertain review, passed only for automatic allocation | Approved | Rule sources, validated thresholds, evidence taxonomy, assessor authority and reassessment are unresolved P0/P1 blockers. |
| Ratings rank eligible candidates only and cannot override safety/geographic gates | Approved | Formula, source, minimum review count and incident policy are not approved; rating summary is deferred. |
| `users`, `organizations`, `organization_memberships` | Proposed, awaiting approval | Required logical core; exact profile attributes, org capabilities and role constraints require review. |
| `organization_verifications` | Proposed, awaiting approval | Separate history is recommended; verification types, issuer, evidence, expiry and review flow need approval. |
| `donations`, `food_requirements`, `donation_requests` | Proposed, awaiting approval | Fields are mapped to existing frontend/docs; lifecycle, units, timezone, visibility and requirements semantics need review. |
| `donation_allocations` and allocation-scoped tracking tables | Proposed, awaiting approval | Required by approved product decisions; lifecycle and state-machine decisions block final constraints. |
| `media` | Proposed, awaiting approval | Metadata belongs in DB with private objects in Storage; limits, validation, retention and access timing need approval. |
| `food_safety_rules`, `food_safety_assessments` | Proposed, awaiting approval | Required to version rule/evidence/outcome history; no rule content or safe threshold is approved. |
| `organization_safety_reviews` | Proposed, awaiting approval | Needed to represent verified serious incidents/restrictions; authority, appeal and restriction duration unresolved. |
| `allocation_eligibility_results` | Proposed, awaiting approval | Snapshot is recommended for explainability and audit; retention, re-evaluation and sensitive route data need decision. |
| `organization_rating_summaries` | Deferred to later phase | Do not create until rating source-of-truth and review lifecycle/formula are approved; it can be derived later. |
| Exact column definitions, JSONB shapes, checks, indexes and FK delete actions | Proposed, awaiting approval | See schema specification; validate against the resolved product decisions before DDL. No column should be treated as approved solely because it appears in the proposal. |
| Exact RLS grants/policies and reviewer scope | Unresolved blocker | Define role-to-permission mapping, database identity propagation, row ownership, storage paths and cross-org denial tests before migration. |
| FastAPI JWT validation and transaction-local identity with pooling | Proposed, awaiting approval | Architecture requirement for later implementation. Never trust a decoded unverified token; use transaction-local context and clear it safely per pooled transaction. |
| Supabase service-role key excluded from normal user operations | Approved | User-facing requests must respect RLS. A narrowly scoped administrative path, if later required, needs separate review and credentials. |
| Supabase private Storage | Approved | Access policies, signed URL behavior, size/type checks, malware handling and retention remain unresolved. |
| No Docker, Redis, worker or microservices initially | Approved | No such infrastructure was installed or started for this analysis. |
| Render/Supabase free-plan assumptions | Proposed, awaiting approval | Free allowances are variable and are not permanent or production-grade guarantees; review current provider plan, backup and email constraints before launch. |
| Cloud region, frontend hosting, CORS origins, SMTP and spend controls | Unresolved blocker | Required before public deployment; do not place secrets in frontend variables. |
| Account deletion, anonymization, retention and backup recovery | Unresolved blocker | Decide before destructive operations or production data; define owner and restore expectations. |
| Routing provider and unavailable-provider behavior | Unresolved blocker | Unavailable routes or missing transport evidence must not silently pass safety; use review/no-auto-allocation until policy is decided. |
| Local development PostgreSQL/PostGIS installation | Deferred to later phase | Explicitly out of scope; no infrastructure has been installed. |
| Authentication implementation, RLS implementation and domain workflows | Deferred to later phase | No implementation performed as part of this documentation task. |

## Architecture contradictions and implementation gap

The earlier infrastructure decision document describes Cognito/AWS components, while the approved current target is Supabase Auth/PostgreSQL/Storage plus Render. Earlier local plans also describe local/API-managed auth assumptions. The existing frontend uses numeric IDs, a FastAPI-issued bearer token and donation-level tracking routes. Those conflict with the approved UUID, Supabase Auth and per-allocation tracking design. The existing backend contains only the health endpoint and has no database integration or domain workflow. UI safety copy does not correspond to an implemented safety assessment. These are documented migration/integration gaps, not reasons to alter the current frontend during this phase.

## Resource and operating posture

This task used read-only inspection and documentation writes only. It did not install packages or infrastructure, start a server or worker, connect to Supabase, or execute migrations. This report makes no claim about measured RAM use. The proposed cloud arrangement avoids local database/service load, but cloud free-tier limits and current plan details must be rechecked before deployment.

## Human review checklist

Review `PRE_MIGRATION_BLOCKER_REGISTER.md` first, then approve or revise the logical entities and column-level proposals. The minimum migration gate is to resolve P0 decisions and the P1 schema-shaping decisions called out there. After approval, a separate implementation authorization can produce migrations and tests; this specification itself does not authorize those actions.
