-- Forward migration: create least-privilege runtime role foodbridge_runtime.
-- Non-superuser CREATE ROLE defaults to NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS.
-- Password is set out-of-band by a privileged operator (never stored in SQL/git).
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'foodbridge_runtime') THEN
        CREATE ROLE foodbridge_runtime NOINHERIT;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public, extensions TO foodbridge_runtime;
GRANT authenticated TO foodbridge_runtime;

COMMIT;
