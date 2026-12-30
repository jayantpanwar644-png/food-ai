BEGIN;

DROP INDEX IF EXISTS public.organizations_creator_onboarding_key_idx;
ALTER TABLE public.organizations
    DROP CONSTRAINT IF EXISTS organizations_onboarding_key_check;
ALTER TABLE public.organizations
    DROP COLUMN IF EXISTS onboarding_key;

COMMIT;
