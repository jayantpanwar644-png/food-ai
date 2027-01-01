# ARCHITECTURE FREEZE READINESS

**Decision state:** NOT READY for a full backend architecture freeze. The available source establishes frontend compatibility constraints, but external infrastructure and several business policies remain unverified. This document freezes only safe interfaces and security principles; it does not approve a database, provider, or business rule.

## What can be frozen now

| Decision | Freezeable statement | Evidence / boundary |
|---|---|---|
| Existing frontend is the compatibility baseline | Preserve current pages and visual behavior. Any necessary API/configuration change must be explicit and scoped. | Existing React/Vite source and prior analysis. No frontend changes are made in this phase. |
| Backend is the authority for data and permissions | Validate input server-side; enforce role, ownership, state transition, and data visibility on every request. Never rely on hidden UI controls. | Security requirement independent of provider. |
| API style | Use an HTTP JSON API compatible with the frontend’s Axios calls. Keep current route and field expectations as a compatibility input, while documenting mismatches and versioning deliberate changes. | Existing frontend API/service code. Exact response/status/null/PUT semantics still need contract approval. |
| Persisted event times | Store an unambiguous instant and return ISO-8601 with UTC offset (prefer `Z`); convert for presentation using an explicit configured business timezone. | Technical default. Business operating timezone still needs confirmation. |
| Notifications transport | Current UI polls notifications; a backend can support that without real-time infrastructure. | Existing polling behavior. WebSocket/SSE is not justified by current frontend. Delivery events/content and polling efficiency remain open. |
| File validation | Enforce allowlisted formats, content inspection, size/count limits, authorization and safe download policy on the server. | Security baseline. Exact allowed formats, retention, and storage provider remain open. |
| Password reset secrecy | Public reset request must not disclose account existence. Reset tokens must be random, short-lived, single-use, stored safely, and sent through approved email delivery; never returned to the public browser response. | Security baseline; conflicts with reset UI’s current display of a token and therefore requires a frontend fix. |
| SQL/data access safety | Use parameterized queries/ORM APIs, least-privilege DB credentials, transactions, and ownership predicates. | Technology-neutral security baseline; does not select an ORM or database vendor. |
| Failure behavior | Return a consistent JSON error envelope with a request/correlation identifier and safe user-facing messages; keep stack traces and secrets out of responses. | Safe API design default. Final schema/status mapping requires contract sign-off. |
| Reuse-first infrastructure | Do not provision a database, auth, storage, email, or map provider until infrastructure owner inventories existing accounts and capabilities. | Phase 0 discovery found no provider configuration in this checkout, which is not evidence that no external service exists. |

## Decisions that must remain provisional

| Area | Provisional decision | Why it cannot be frozen yet | Freeze gate |
|---|---|---|---|
| Runtime/framework | Python/FastAPI remains a candidate, not approved. | No backend exists; deployment/runtime support and operator skills are unverified. | Infrastructure owner confirms runtime, hosting and operating support; architect compares against existing platform. |
| Database | Relational transactional storage is the likely need; PostgreSQL remains a candidate. | No provider, schema, ownership, network path, backup, or existing data source is verified. | Inventory provider/schema and approve data ownership, access and recovery objectives. |
| ORM/migrations/validation | SQLAlchemy, Alembic and Pydantic remain proposals. | Depend on chosen runtime/database and deployment process. | Freeze with framework/database and migration ownership decision. |
| Authentication | No provider or token/session model selected. | Current browser uses bearer token in localStorage; identity provider and email delivery are unknown. | Confirm identity provider, account activation, session policy, reset email service, MFA expectations and frontend migration. |
| Organization verification | No verification status, evidence type, reviewer, or activation policy selected. | Product and fraud/safety policy. | Product owner defines statuses, evidence, review/appeal and role permissions. |
| Allocation and lifecycle | No exclusive/partial quantity policy or final transition graph selected. | Directly changes concurrency control, tables, status values and UI. | Product owner approves claim model, transitions, cancellation and responsibility handoffs. |
| Food safety | No category, expiry, safe-consumption, temperature, packaging, or rejection rule selected. | Policy and jurisdiction-specific operational requirements. | Product owner/safety owner supplies rule set and accountable review; then legal/operations validation as needed. |
| Matching | No eligibility filters, ranking weights, tie-break, or manual override policy selected. | Affects discoverability, fairness, response expectations and data needs. | Product owner defines hard constraints, soft ranking, explanation and fallback. |
| Location service | Public OSM endpoints are currently hardcoded; production provider is not chosen. | Usage, commercial status, privacy, service level, billing and key owner unknown. | Product/privacy/infrastructure owners approve provider, plan, attribution, limits and data handling. |
| Object storage | No storage provider or access model selected. | Existing storage may exist outside the checkout; file privacy, signed URL behavior and retention unclear. | Infrastructure owner confirms service and capabilities; product/security approve access, retention and deletion. |
| Email/notifications | No delivery provider, event set, retry or retention behavior selected. | Existing service and operational ownership unknown; frontend is polling-only. | Confirm service, notification preferences, event definitions, delivery guarantees and fallback. |
| Contact form | No persistence, routing, retention or abuse policy selected. | Existing page is local-only; recipients and privacy basis are unknown. | Product owner defines fields, inbox/queue, retention, response expectation and deletion process. |
| Privacy and deletion | No retention schedule, user export/delete policy, or audit retention chosen. | May affect legal obligations, soft deletes, foreign keys, logs, backups and data model. | Product/privacy owner approves data inventory, retention and deletion behavior. |
| Dashboard metrics | No exact formula or denominator/time window approved. | UI labels do not define business meaning or timezone/window. | Product owner defines each metric and source of truth. |
| API semantics | Status codes, nullability, pagination shape, PUT/PATCH, idempotency, and error schema are not fully approved. | Some frontend contracts are inconsistent or incomplete. | Frontend/API owner approves API contract and necessary frontend changes. |
| Reliability target | RPO/RTO, uptime, backup schedule and recovery owner unknown. | These drive deployment, storage, database tier and cost. | Infrastructure owner sets targets and verifies recovery procedure. |

## Minimum architecture approval package

Before implementation architecture is frozen, attach or record:

1. Infrastructure owner’s verified answers from [PHASE_0_5_INFRASTRUCTURE_CHECKLIST.md](PHASE_0_5_INFRASTRUCTURE_CHECKLIST.md), including sanitized provider/service names and environment variable **names only**.
2. Product approvals for every must-decide item in [PHASE_0_5_BUSINESS_APPROVALS.md](PHASE_0_5_BUSINESS_APPROVALS.md), especially allocation, lifecycle, food safety, verification, matching and location privacy.
3. A selected location option with commercial eligibility, current pricing, request budget, attribution, DPA/privacy terms and account/billing owner.
4. A security decision for authentication, browser token storage, password reset, role/ownership checks, precise location visibility, image access and rate limits.
5. An approved API contract delta list identifying frontend changes and acceptance criteria. The reset token display and authenticated image retrieval need explicit resolution; contact submission is currently not persisted by the frontend integration.
6. Operational targets and owners for deployment, secrets, logs, backup, recovery, incident response, and database migrations.

## Frontend/backend compatibility gates

- **Can be implemented against existing API usage with little or no UI change:** existing JSON operations and list/detail flows where request/response shapes can be honored; notification polling; server-side validation and ownership enforcement; persistence for current donation/account data, subject to confirmed rules.
- **Requires frontend changes or an approved compatibility adapter:** map/geocoder provider configuration; reset flow that currently expects a token in the UI; secure image retrieval because ordinary `<img>` loads do not attach the Axios bearer header; missing donor-originated offer response; contact page persistence/result feedback; any corrected nullable fields, status codes, pagination or state controls that differ from current assumptions.
- **Cannot be solved solely in the backend:** token exposure in localStorage is a frontend/session design issue; users need UI to enter a reset link/code safely; missing NGO response and contact workflows need UI controls/feedback; map provider switch needs endpoint/configuration behavior. Backend can enforce security despite these gaps, but cannot make absent client workflows usable.

Do not silently break the frontend to preserve an unreviewed contract. Record each approved mismatch as a small frontend integration task while preserving current layout and styling.

## Freeze recommendation and next phase

**Architecture freeze: NO-GO.** Freeze the technology-neutral security and compatibility baseline above; retain concrete stack/provider and policy decisions as provisional. No backend implementation should start until the minimum approval package is complete.

**Exact next phase:** Phase 0.6 — Owner Decision and Infrastructure Confirmation. Collect the infrastructure checklist from the infrastructure owner, obtain product-owner decisions for the must-decide entries, and confirm a location provider/privacy posture. Then update the architecture/API/roadmap documents as a reviewed delta and issue a formal freeze decision. If any external service or policy remains unknown, record the owner, due condition, and explicit implementation blocker rather than guessing.
