# PHASE 0.8 IMPLEMENTATION READINESS

**Readiness result:** Ready only to plan/build a local, synthetic-data demo after normal implementation authorization. **Not ready for production** and not approved/frozen. The ₹0/month constraint invalidates the prior $39/month Option B baseline as an approved choice. No code, accounts, database or services were created in Phase 0.8.

## Deployment alternatives

| Model | Components | Cost status | Can demonstrate | Main limitation |
|---|---|---|---|---|
| Fully managed free-tier deployment | Cloudflare Pages static frontend; Render Free FastAPI; Supabase Free Postgres/PostGIS/Auth/Storage; Supabase default email | Advertised $0, but Supabase signup card requirement is not established by official technical/pricing pages reviewed. Stop signup if it requests payment. | Public URL and basic synthetic donor/NGO workflows. | API cold starts; database auto-pause; no automatic backup/PITR; default Auth email only to team and 2/hour; no durable hosted worker; region/API separation. Not production. |
| Hybrid managed + local worker | Same hosted frontend/API/database; Python worker on owner’s workstation using local-only service credential | $0 only if no paid plan/payment method is enabled and provider confirms access. | Can exercise outbox retry and job processing while workstation is online. | Jobs pause when workstation is offline; secrets on workstation; cross-region/public DB API; manual backup. Hosted email remains restricted. Use synthetic data only. |
| Local-first (recommended) | Local Vite frontend; local FastAPI; PostgreSQL/PostGIS; local Auth service; private local storage; local worker; Mailpit | No provider spend; existing computer, power and internet are assumed already available. | Full end-to-end donor/NGO demo and password-reset email capture without public delivery. | No public URL/availability; owner manages patches, disk security, exports and service startup. Only local mail capture; does not prove external email delivery. |
| Local-first + public static UI | Cloudflare Pages Free for frontend; backend/data remain local or use disposable hosted demo | Static hosting advertised free; public API still requires a hosted target or temporary tunnel. | Public visual presentation only if no authenticated/private feature needs to reach local services. | Do not expose laptop DB/API or use a tunnel with private/real data. No public backend until a secure funded/approved deployment exists. |

## Recommended implementation posture

### Demo environment

1. Use local services as the reference environment. Bind API and database to loopback/private local network; no inbound public exposure.
2. Use synthetic donor, NGO, donation, requirement, tracking and contact data. Use fake addresses/coordinates and non-sensitive demo images.
3. Keep donor and NGO identities distinct. Exercise server-derived role, organization ownership, resource checks and atomic allocation behavior.
4. Store image files in private local storage outside the frontend web root. Require authenticated/authorized retrieval and validate file bytes/size/type.
5. Use Mailpit for local account verification/reset testing. The application sends a one-time expiring token/link to local capture; never return it in the public API response or logs.
6. Run a local worker that consumes a database outbox with idempotency/retry. The demo operator starts it explicitly and checks failures/DLQ-like quarantine state.
7. Run manual encrypted database exports before/after a demonstration and test restoration to a clean local database. Include a separate manifest/export for media objects.
8. If stakeholders need a public page, publish only the static build to a Cloudflare Pages free subdomain. No credentials, private data, or generated signed URLs in the static bundle.

### Optional remote demo

A temporary hosted demo may use Render Free API plus Supabase Free Postgres/Auth/Storage, preferably both in Singapore for proximity, but only after confirming signup does not ask for a payment method. Use a disposable project with synthetic data, pre-created demo users, private storage, strict API authorization, restricted quotas and an expiry/cleanup date.

Do not claim email verification for accounts that did not receive/complete verification. Supabase default SMTP can only reach team addresses and has a two-email/hour project limit. Public password-reset delivery must wait for a verified no-cost sending path; no reset token should be echoed in API responses. Do not put database service-role keys in the frontend.

## Security acceptance criteria before a demo

- Every API request with protected data has verified authentication; all role and ownership checks run server-side.
- Donor cannot read or change another donor’s records; NGO cannot change another NGO’s requirement; allocation and tracking actors are checked.
- Public endpoints expose only approved aggregate/demo data; exact contact/location fields are not leaked.
- Password hashes use a current secure password-hashing scheme if locally managed; login/reset endpoints are rate-limited at application level with bounded attempts.
- Reset request does not reveal whether account exists. Token is random, expiring, single-use, stored hashed, sent only through Mailpit for local test, never logged or returned in JSON.
- Private file access requires authorization; random object names, content/magic-byte validation, file size/count cap, safe image decode and EXIF stripping are applied.
- SQL is parameterized/ORM-bound; Pydantic input limits and DB constraints prevent invalid values.
- Logs omit password, authorization header, reset token, full address, phone and signed URL.
- Supabase RLS policies, if used in hosted demo, are tested for each role and service-role key remains on API only.
- Any hosted demo has synthetic content only and a documented manual teardown/export owner.

## What cannot be represented as production-ready at ₹0

- Continuous backend availability: Render free sleeps after idle and can restart; no production SLA is established.
- Managed database backup/PITR and guaranteed recovery objectives on Supabase Free: automatic backup/PITR is not included; database export does not include Storage object bytes.
- Public transactional email verification/reset to arbitrary user addresses through Supabase’s default mail service.
- Durable, continuously running background work or controlled queue recovery.
- Long-retention centralized security logs, on-call/incident response and guaranteed provider support.
- Approved data residency, privacy processor terms, operational deletion process or high availability.
- Real donor/NGO/private beneficiary data and real food handoff coordination.

These are not optional shortcuts. Keep them out of scope until an approved funded environment can meet them.

## Phase sequence under the zero-budget constraint

### Phase 0.8A — Owner confirms demo boundaries

- Confirm local-only vs temporary public demo.
- Confirm synthetic-data-only rule, allowed demo participants and cleanup date.
- Confirm whether any existing domain/payment method may be used; default is none.
- Confirm region constraint and accept that public remote demo may be geographically split/unsupported.
- Confirm who owns local backups, workstation security and demo operations.

### Phase 0.8B — Local foundation implementation (future authorized phase)

- Establish local development environment and database with PostGIS.
- Implement API auth/role/ownership foundation and internal user/organization model.
- Implement private media handling and local Mailpit delivery.
- Implement outbox/worker for approved events.
- Do not start actual food safety, partial allocation or sensitive production workflows until product decisions are signed.

### Phase 0.8C — Demo workflow validation

- Validate donor registration/login, NGO registration/login, listing/requirement creation, discovery/matching, request/acceptance, tracking, notifications and dashboard against approved demo policies.
- Keep actual email delivery and externally accessible private data out of scope.
- Test backup/restore, race-safe request acceptance, role isolation, invalid input, reset secrecy and file access before inviting demo participants.

### Funding gate — production

Before production implementation/deployment, identify recurring budget and service ownership; approve hosting region, managed DB with backup/PITR, private object storage and object recovery, transactional email, monitoring, support, numeric RPO/RTO, privacy terms and operational response. Then re-evaluate Phase 0.7 Option A/B or a new architecture with dated provider quotes.

## Owner decisions required now

- Is the goal local-only demo, public static showcase, or remote interactive demo?
- Is use limited to synthetic data and pre-created demo accounts?
- Is Singapore acceptable for a temporary remote demo, or must all application data remain in India?
- Can provider signup proceed only if no payment method is requested? (Recommended: yes; stop if asked.)
- Who operates local worker, Mailpit, exports/restores and demo teardown?
- Which product decisions (allocation, food safety, lifecycle, visibility) must be resolved even for the demo?

**Recommendation:** build and launch a local-first, synthetic-data FoodBridge AI demo with local FastAPI, PostgreSQL/PostGIS, auth/authorization, private media, worker and Mailpit. Optionally publish only the static frontend. This is the only proposed path that avoids uncertain account/payment requirements and protects private data while still demonstrating the core workflows. It is a demo, not a production launch. No architecture freeze is approved.
