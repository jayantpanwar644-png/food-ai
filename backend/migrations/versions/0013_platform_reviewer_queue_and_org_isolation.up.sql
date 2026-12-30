-- Forward migration: expose pending organization verifications safely to active
-- platform reviewers without widening public.organizations RLS, and block
-- reviewers from deciding verifications for organizations they belong to.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_pending_organization_verifications(
    p_limit integer DEFAULT 50
)
RETURNS TABLE (
    id uuid,
    organization_id uuid,
    organization_name text,
    organization_type text,
    focus_area text,
    city text,
    fssai_license text,
    registration_number text,
    capability text,
    submitted_by_user_id uuid,
    submission_note text,
    submitted_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NOT public.is_platform_safety_reviewer() THEN
        RAISE EXCEPTION 'platform safety reviewer permission required'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT v.id,
           v.organization_id,
           o.name AS organization_name,
           c.organization_type,
           c.focus_area,
           o.city,
           c.fssai_license,
           c.registration_number,
           v.capability,
           v.submitted_by_user_id,
           v.submission_note,
           v.submitted_at
      FROM public.organization_verifications v
      JOIN public.organizations o ON o.id = v.organization_id
      JOIN public.organization_capabilities c
        ON c.organization_id = v.organization_id
       AND c.capability = v.capability
     WHERE v.status = 'submitted'
       AND o.deleted_at IS NULL
     ORDER BY v.submitted_at, v.id
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
END
$$;

REVOKE ALL ON FUNCTION public.list_pending_organization_verifications(integer)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_pending_organization_verifications(integer)
    TO authenticated;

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
           AND (
               v.submitted_by_user_id = auth.uid()
               OR public.has_active_organization_membership(v.organization_id)
           )
    ) THEN
        RAISE EXCEPTION 'reviewers cannot decide verifications for their own submissions or organizations'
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
