# Implementation status before Phase B/C continuation

**Audit date:** 2026-12-27. **Scope:** repository-local read-only audit before Phase B corrections and Phase C implementation. No frontend file or database was changed during this audit.

## Repository and Git state

- Branch: `main`, tracking `origin/main`.
- The root planning documents, `backend/`, and `docs/` are untracked user/workspace content. They were present before this task and are being preserved; no clean baseline diff is available for those files.
- No `AGENTS.md` was found in the repository file inventory.
- React/Vite source is under `src/`; backend work is under `backend/`. No `src/` changes are part of this task.
- The project is configured for React/Vite, FastAPI, SQLAlchemy/psycopg, Supabase Auth JWTs, PostgreSQL/PostGIS and transaction-local RLS context. No second DB or local service is present in the backend.

## Existing implementation

### Phase A

- FastAPI app and `/api/health/live`, `/api/health/ready` routes.
- Supabase JWT verification through JWKS with issuer, audience, expiry, issued-at, UUID subject and `authenticated` role checks.
- Bounded SQLAlchemy pool and transaction helper that runs `SET LOCAL ROLE authenticated` and transaction-local `set_config(..., true)` for the verified subject.
- Readiness fails closed when DB configuration or a PostgreSQL connection is unavailable.

### Phase B

- Supabase Auth UUID profile linkage; organizations; independent donor/recipient capability rows and verification history; multi-organization memberships; owner/admin/operator/viewer roles.
- Organization create/list/detail/update, member roster, role change, deactivation, capability verification submission/history.
- Separate DB-provisioned reviewer registry and capability verification queue/decision route.
- Migrations `0001_organization_memberships` and `0002_platform_verification_reviewers`; neither is run by app startup.
- Unit tests and opt-in integration tests exist. No migration has been applied to an actual Supabase project in the checked environment.

### Phase C functionality present before this task

None of the following existed as working backend domain functionality: donations, requirements, donation requests, allocations/eligibility, food-safety rules or assessments, tracking, media metadata/Storage access, or dashboards. There were no Phase C tables, routes, repositories or tests. Existing frontend service/type definitions describe many operations but use numeric IDs, global donor/NGO roles, a donation-keyed tracking path and legacy auth endpoints.

## Security and integration findings before corrections

- Identity propagation uses transaction-local role/claims; SQLAlchemy transaction completion should clear them on commit and rollback. This is not proof that the selected Supabase login can `SET ROLE authenticated` or that its grants avoid RLS bypass.
- JWT verification is asymmetric (`ES256`/`RS256`) and user-editable metadata is not used. No runtime DB credential or Supabase project was identified in repository configuration.
- Phase B reviewer provisioning has no public API and is stored in a table with no authenticated table grants. The SQL decision function rechecks reviewer registry membership.
- The existing reviewer decision function did not prohibit a reviewer from deciding a verification they submitted. This is a verified separation-of-duties defect to correct before Phase C.
- The Phase B down migration for `0002` would drop the reviewer registry without checking whether reviewer assignments exist. Add a refusal guard to avoid silently deleting privileged configuration.
- Cross-organization, actual RLS, same-connection, commit/rollback and reviewer SQL tests require a configured isolated Supabase fixture. Such tests must remain reported as skipped when not configured.

## Documentation conflicts and resolved scope

- Several older root documents and `PHASE_1_LOCAL_IMPLEMENTATION_PLAN.md` say there is no backend or that implementation is planning-only. That is stale: the current repository contains and runs Phase A/B Python code. This report records actual state; those documents are not being overwritten.
- `docs/pre_migration/` documents many decisions as unresolved. The latest user-approved Phase B direction supersedes the earlier membership/capability/role/incomplete-onboarding decisions for Phase B only.
- Phase C safety thresholds, supported jurisdiction, evidence taxonomy, rule approvers, safety-review qualifications/conflicts, timezone interpretation, request/allocation reservation and expiry, request cancellation after acceptance, exact tracking actor/proof rules, transport/routing provider, address/contact visibility, media limits/retention and rating formula remain unapproved in the workbook/register.
- The master Phase C prompt explicitly approves per-donation exclusive/partial allocation selection and mandates the quantity invariant/concurrency protection. It also directs manual review and fail-closed behavior while safety rules or logistics evidence are unapproved. It does not authorize invented thresholds, route ETAs, ratings or reviewer qualifications.
- The architecture docs include both an earlier AWS proposal and a later Supabase/Render low-cost topology. The master prompt selects Supabase Auth, managed PostgreSQL/PostGIS and private Supabase Storage for the target architecture; it does not provide credentials or authorize production migration.

## Safe implementation boundary

Continue with Phase B fixes and local tests. Build additive, versioned Phase C schema and database-backed APIs using the existing FastAPI/SQLAlchemy/PostgreSQL/RLS architecture. All policies without an approved rule must return an explicit review-required or unavailable outcome and must not enable automatic safety approval or allocation. No migration is run remotely. Private Storage behavior can be contract-tested with a provider adapter, but real Storage calls remain unverified without approved project configuration.
