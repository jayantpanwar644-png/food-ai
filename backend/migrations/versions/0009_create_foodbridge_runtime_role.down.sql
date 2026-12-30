BEGIN;

REVOKE authenticated FROM foodbridge_runtime;
REVOKE USAGE ON SCHEMA public, extensions FROM foodbridge_runtime;
DROP ROLE IF EXISTS foodbridge_runtime;

COMMIT;
