-- Forward migration: add optional onboarding_key for idempotent cross-tab
-- organization onboarding without restricting intentional multi-org creation.
BEGIN;

ALTER TABLE public.organizations
    ADD COLUMN IF NOT EXISTS onboarding_key text;

ALTER TABLE public.organizations
    DROP CONSTRAINT IF EXISTS organizations_onboarding_key_check;

ALTER TABLE public.organizations
    ADD CONSTRAINT organizations_onboarding_key_check
    CHECK (onboarding_key IS NULL OR length(btrim(onboarding_key)) BETWEEN 1 AND 128);

CREATE UNIQUE INDEX IF NOT EXISTS organizations_creator_onboarding_key_idx
    ON public.organizations (created_by_user_id, onboarding_key)
    WHERE onboarding_key IS NOT NULL AND deleted_at IS NULL;

COMMIT;
