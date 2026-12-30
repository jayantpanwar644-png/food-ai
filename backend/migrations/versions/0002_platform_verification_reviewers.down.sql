-- Removes only the Phase B reviewer workflow. Verification history is retained.
BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.platform_safety_reviewers LIMIT 1) THEN
        RAISE EXCEPTION 'refusing to remove configured platform reviewers; revoke and review assignments first';
    END IF;
END
$$;

DROP FUNCTION public.review_organization_verification(uuid, text, text);
DROP POLICY verifications_select_platform_reviewer
    ON public.organization_verifications;
DROP FUNCTION public.is_platform_safety_reviewer();
DROP TABLE public.platform_safety_reviewers;

COMMIT;
