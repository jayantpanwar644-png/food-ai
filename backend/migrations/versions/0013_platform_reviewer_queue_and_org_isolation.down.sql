BEGIN;

REVOKE ALL ON FUNCTION public.list_pending_organization_verifications(integer)
    FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.list_pending_organization_verifications(integer);

COMMIT;
