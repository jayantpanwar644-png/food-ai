-- Forward fix: media.py inserts client-generated UUID id into public.media;
-- grant INSERT (id) on public.media to authenticated.
BEGIN;

GRANT INSERT (id) ON public.media TO authenticated;

COMMIT;
