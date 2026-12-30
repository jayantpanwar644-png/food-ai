BEGIN;

REVOKE INSERT (id) ON public.media FROM authenticated;

COMMIT;
