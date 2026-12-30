-- Forward fix: ensure platform reviewer has a public.users row before
-- setting reviewer_user_id in review_organization_verification.
BEGIN;

CREATE OR REPLACE FUNCTION public.review_organization_verification(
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

    INSERT INTO public.users (id) VALUES (auth.uid()) ON CONFLICT (id) DO NOTHING;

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

COMMIT;
