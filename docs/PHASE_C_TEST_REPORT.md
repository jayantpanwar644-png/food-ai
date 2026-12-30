# Phase C test report

**Result: local tests passed; database and provider verification did not run.**

## Commands executed

From `backend/`:

```powershell
python -m compileall -q app tests
python -c "from app.main import app; d=app.openapi(); print(len(d['paths']))"
python -m unittest discover -s tests -v
```

Compileall succeeded. OpenAPI generation succeeded with 49 paths. The unittest command discovered 44 tests: **33 passed, 11 skipped, 0 failed**. Ten skips are the opt-in Phase B Supabase RLS tests and one is the Phase C read-only schema/RLS integration check; all skip because the disposable-project credentials are absent. No Phase C database integration test ran.

New local tests cover Decimal quantity validation, rejecting client-owned quantity/status fields, image byte decoding and JPEG normalization, mocked Supabase Storage user-JWT/publishable-key headers, signed-read URL behavior, eligibility-coordinate privacy and allocation-lock migration contracts, and avoiding token exposure in identity representations. Existing Phase B tests cover JWT verification, role checks, reviewer separation and emitted transaction-local identity context. `tests/test_phase_c_supabase_integration.py` can verify Phase C RLS table flags, runtime role and column-level location privacy when pointed at a disposable project with migration 0003 applied.

## Not run / not proven

- Migration 0003 was not applied or executed against PostgreSQL; no local PostgreSQL client/server or parser was available. Its SQL is prepared and statically reviewed only.
- No Supabase test project/DB URL, JWKS fixture, user JWTs, or disposable project were configured. No project was contacted; real grants/RLS, `SET ROLE authenticated`, PostGIS, row-lock behavior, rollback/pool identity cleanup, cross-org access and concurrent over-allocation remain unverified.
- No actual Supabase Storage URL/key/bucket was configured. Storage calls were mocked only; private bucket setup, Storage RLS and signed URL behavior remain unverified.
- No remote migrations were run. No production database was contacted.
- No frontend build or source changes were made; existing frontend integration remains incompatible in auth, UUID IDs, payloads, status lifecycle and private URL handling.

## Required external verification

Use a new disposable Supabase project. Apply migrations 0001–0003 manually with a migration-capable account after reviewing project schemas and PostGIS placement. Check the runtime login is not a table owner or RLS-bypass role and can safely assume `authenticated`; configure only the actual private bucket ID in the operator-owned config table. Configure `SUPABASE_TEST_DB_URL`, `SUPABASE_TEST_JWKS_URL`, `SUPABASE_TEST_JWT_ISSUER`, and `SUPABASE_TEST_USER_A_JWT` for the Phase C read-only check; configure the additional variables in `tests/test_supabase_rls_integration.py` for Phase B. Seed synthetic users/organizations/reviewer and controlled donation fixtures, then run the integration suite against that target. Exercise cross-org denial, deactivation, viewer/operator writes, reviewer separation, unsafe/expired/pending safety states, stale eligibility, exclusive/partial concurrency, release and transaction pool reuse. Record actual outcomes before calling RLS or allocation concurrency verified.

Do not use the production project for this validation. Test fixture names currently documented by the Phase B test class are in `backend/tests/test_supabase_rls_integration.py`; Phase C needs additional disposable fixtures and tests before external validation can cover its workflows end to end.
