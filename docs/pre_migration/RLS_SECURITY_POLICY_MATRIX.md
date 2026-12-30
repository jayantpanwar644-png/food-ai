# RLS and security policy matrix

**Required by the approved architecture.** Enable RLS and explicit least-privilege grants on every application table and every Supabase Storage object. RLS policies below are design requirements, not executable policies or migration SQL.

## Identity and database transaction context

1. The frontend signs in with Supabase Auth and sends its Supabase access JWT as `Authorization: Bearer …` to FastAPI. This replaces the current app token stored as `foodbridge_token`.
2. FastAPI validates signature using the project's current supported key/JWKS flow, issuer, audience, `exp`/`nbf`, and UUID `sub`. Do not authorize from an unverified decoded JWT, body `user_id`, user-editable metadata, or localStorage alone.
3. In one explicit database transaction, set the verified claims and `authenticated` database role transaction-locally (equivalent to Supabase's PostgREST claim context). Then run all RLS-scoped statements in that transaction. Use bound parameters.
4. Use SQLAlchemy transaction boundaries so `SET LOCAL`/transaction-local config is cleared on commit or rollback. Never set claims at session scope or retain them across pool checkouts. Test user A then user B on the same physical connection.
5. Direct SQL credentials must not silently bypass RLS. Establish a least-privilege runtime login/role that can operate as `authenticated` without table ownership or `BYPASSRLS`; verify grants and `auth.uid()` in a real Supabase integration test. Do not use `service_role` for ordinary API requests. The migration credential is separate and is never deployed as the web runtime credential.
6. If reviewer identity is carried in a JWT, it must be issued only from trusted server-managed `app_metadata` or an equivalent protected registry. Never use user-editable `user_metadata`. Role assignment/revocation and token staleness are blockers.

The exact connector/role setup needs a Supabase proof-of-concept before implementation. Supabase's RLS model evaluates grants as well as policies; policies alone do not remove unsafe table grants. [Supabase RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security) [Supabase API key security](https://supabase.com/docs/guides/database/secure-data)

## Policy matrix

Legend: **R** read; **C** create; **U** update; **D** delete; “scoped” always means verified identity plus active membership and the appropriate organization role. Direct Data API table access should be denied where a safe column projection cannot be guaranteed; use a narrow view/RPC or FastAPI projection.

| Table | Anonymous | Donor organization members | NGO organization members | Reviewer | FastAPI/system path |
|---|---|---|---|---|---|
| `users` | Deny | R/U own profile safe fields only | R/U own profile safe fields only | R where review work requires; no Auth credential access | May project verified token identity; no password/session data |
| `organizations` | No base-table access; only explicitly approved coarse public projection | R own org; U permitted org fields by membership role | Same | R/U review fields where assigned | Enforce kind, membership, verification, restriction and field-level privacy |
| `organization_memberships` | Deny | R own membership; only approved admins manage own org memberships | Same | R for review; no implicit membership admin | Prevent self-elevation, cross-org invite/role changes and stale membership use |
| `organization_verifications` | Deny | Submit/read own org state; evidence visibility only if approved | Same | R/C/U review records under assigned reviewer authority | Verify organization scope and review authority; audit decisions |
| `donations` | Deny base table; safe discovery view only if approved | R/C/U/D own organization subject to lifecycle; no direct writes to derived safety/quantity fields | R only eligible/visible donation projections; no donor writes | R for safety investigation under assigned case | Enforce safety, ownership, lifecycle, privacy and transaction rules |
| `food_requirements` | Deny | R only through approved matching/request projection | R/C/U/D own NGO organization | R for assigned review only | Enforce organization kind, ownership, dates, category, capacity and visibility |
| `donation_requests` | Deny | R if donor is party; response mutations only when allowed responder | R/C if NGO is requester/party; no unrelated request reads | R for assigned review | Resolve requester membership, participants, state transitions and idempotency |
| `donation_allocations` | Deny | R when donor organization is party | R when recipient organization is party | R for assigned incident/review | Writes only through atomic allocation path; RLS does not replace locked quantity checks |
| `tracking_records` | Deny | R when donor org is allocation party | R when recipient org is allocation party | R for assigned case | No direct arbitrary status update; FastAPI enforces transition/actor rules |
| `tracking_events` | Deny | R only for participating allocation | R only for participating allocation | R for assigned case | C only through transition path; U/D denied to clients and runtime except narrowly defined correction operation |
| `media` | Deny | R/C/D owned media only when lifecycle permits | R only when an approved participant; no unrelated evidence | R evidence for assigned case | Validate owner, object key, file metadata and authorized URL minting |
| `food_safety_rules` | Deny | R active applicable rule version only if policy says it is user-visible | Same | R; rule create/version activation restricted to designated authority | No silent edits; immutable versions and approved activation only |
| `food_safety_assessments` | Deny | R own donation's safe outcome/reasons; not raw sensitive evidence by default | R only safe eligibility summary for candidate/relevant request | R/C reassessment for assigned case | Create via approved assessment path; U/D denied; confirmed hazard cannot be waived |
| `organization_safety_reviews` | Deny | Subject organization may see approved status/decision projection; not reporter identity/private evidence | Same | R/C/U for assigned case and reviewer role | Enforce active restriction as a hard gate; preserve audit/history |
| `allocation_eligibility_results` | Deny | R own donation's safe projection; not another NGO's private evidence | R only own candidate result and safe reasons | R full result for assigned review | Create immutable evaluation snapshots; scope candidate/org and donor projections separately |
| `organization_rating_summaries` | Not created initially | — | — | — | Deferred pending a rating source, criteria and retention model |

### Policy details and constraints

- `auth.uid() = users.id` is the base self-profile predicate. `users.id` references `auth.users.id`.
- Membership checks must require an active membership row and a trusted role. For multi-org users, never infer organization from the first row or user-global `donor`/`ngo` role.
- `organizations` and `donations` contain addresses, phones and precise points. Row access alone does not redact columns. Do not expose raw base tables through the Data API where selective field visibility is required. Use purpose-specific views/functions with a pinned safe search path and restricted grants, or serve through FastAPI projections.
- Organization ownership does not imply authority to alter `verified`, safety outcome, active restriction, allocation, remaining quantity, ranking score, or audit fields. Revoke direct updates to derived/privileged fields or route writes through a narrow validated function.
- A donation request is visible only to its donor organization and requesting organization. A requirement being optional does not weaken party checks.
- Tracking access is based on the allocation's donor and recipient organizations, not merely knowledge of a UUID. Events are append-only; a correction is another event with an audit link.
- Media bucket is private. Storage object RLS must map a random object key to authorized `media` metadata and the donor/recipient/reviewer relationship. Never authorize solely from a client-provided path prefix. Short-lived signed URLs are bearer capabilities; keep them out of logs and API error text.
- RLS cannot safely implement external route calls, food evidence judgment, category compatibility, allocation sums, concurrency, or reviewer decision quality. FastAPI owns these business checks, and the database transaction enforces the atomic write invariants.

## Required RLS test cases before release

- Anonymous, donor A, donor B, NGO A, NGO B, reviewer, revoked member, suspended member and expired JWT.
- Cross-organization UUID guessing for every table and storage object.
- Profile cannot alter Auth identity, platform reviewer authority, membership role, organization verification, food assessment, allocation quantity or tracking history.
- Candidate NGO sees only its own eligibility outcome; one NGO cannot inspect another candidate's result/evidence.
- Same pooled connection handles user A then user B; rollback/exception clears identity context.
- `authenticated` role with missing/invalid `sub` fails closed. Test as actual `authenticated`/runtime role, not table owner, postgres, SQL editor or service role.
- Grants are checked along with RLS. No broad anon/authenticated table grant defeats a missing policy.
- Storage read tests use private bucket policies and short-lived URL behavior; object key guessing and revoked membership are denied.

No policy SQL is included. This is a design matrix for later review and pgTAP/real-project tests.
