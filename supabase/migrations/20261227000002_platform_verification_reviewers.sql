-- Phase B reviewer authority. Reviewer membership is provisioned only by a
-- trusted database operator; no client-facing endpoint manages this registry.
-- Apply manually after 0001 in a disposable Supabase project for validation.
BEGIN;

CREATE TABLE public.platform_safety_reviewers (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
    reviewer_status text NOT NULL DEFAULT 'active'
        CHECK (reviewer_status IN ('active', 'revoked')),
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    CHECK ((reviewer_status = 'active' AND revoked_at IS NULL)
        OR (reviewer_status = 'revoked' AND revoked_at IS NOT NULL))
);

ALTER TABLE public.platform_safety_reviewers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_safety_reviewers FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.is_platform_safety_reviewer()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.platform_safety_reviewers r
         WHERE r.user_id = auth.uid()
           AND r.reviewer_status = 'active'
    )
$$;

REVOKE ALL ON FUNCTION public.is_platform_safety_reviewer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_safety_reviewer() TO authenticated;

CREATE POLICY verifications_select_platform_reviewer
    ON public.organization_verifications
    FOR SELECT TO authenticated
    USING (public.is_platform_safety_reviewer());

CREATE FUNCTION public.review_organization_verification(
    p_verification_id uuid,
    p_decision text,
    p_decision_reason text
)
RETURNS SETOF public.organization_verifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NOT public.is_platform_safety_reviewer() THEN
        RAISE EXCEPTION 'platform safety reviewer permission required'
            USING ERRCODE = '42501';
    END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected', 'needs_info') THEN
        RAISE EXCEPTION 'invalid verification decision'
            USING ERRCODE = '22023';
    END IF;
    IF p_decision_reason IS NOT NULL AND length(p_decision_reason) > 4000 THEN
        RAISE EXCEPTION 'decision reason is too long'
            USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1
          FROM public.organization_verifications v
         WHERE v.id = p_verification_id
           AND v.status = 'submitted'
           AND v.submitted_by_user_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'reviewers cannot decide their own submissions'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    UPDATE public.organization_verifications v
       SET status = p_decision,
           reviewer_user_id = auth.uid(),
           decision_reason = p_decision_reason,
           decided_at = now()
     WHERE v.id = p_verification_id
       AND v.status = 'submitted'
    RETURNING v.*;
END
$$;

REVOKE ALL ON FUNCTION public.review_organization_verification(uuid, text, text)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_organization_verification(uuid, text, text)
    TO authenticated;

COMMIT;
