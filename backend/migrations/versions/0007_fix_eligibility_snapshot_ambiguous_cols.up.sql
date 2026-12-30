-- Forward fix: qualify table columns in create_allocation_eligibility_snapshot
-- so RETURNS TABLE output variables (id, donation_id, ...) never collide.
BEGIN;

CREATE OR REPLACE FUNCTION public.create_allocation_eligibility_snapshot(
    p_donation_id uuid,
    p_candidate_organization_id uuid,
    p_requirement_id uuid DEFAULT NULL
)
RETURNS TABLE (
    id uuid,
    evaluation_run_id uuid,
    donation_id uuid,
    candidate_organization_id uuid,
    requirement_id uuid,
    requested_by_user_id uuid,
    donation_version bigint,
    safety_assessment_id uuid,
    result_status text,
    reason_codes text[],
    evaluated_at timestamptz
) LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    d public.donations;
    private_row public.donation_private_details;
    candidate public.organizations;
    latest_assessment public.food_safety_assessments;
    reasons text[] := ARRAY[]::text[];
    status_value text := 'review_required';
    result public.allocation_eligibility_results;
BEGIN
    IF NOT public.has_organization_role(p_candidate_organization_id, ARRAY['owner', 'admin', 'operator', 'viewer']) THEN
        RAISE EXCEPTION 'active_recipient_membership_required' USING ERRCODE = '42501';
    END IF;
    SELECT dn.* INTO d FROM public.donations dn WHERE dn.id = p_donation_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT dpd.* INTO private_row FROM public.donation_private_details dpd WHERE dpd.donation_id = p_donation_id;
    SELECT org.* INTO candidate FROM public.organizations org WHERE org.id = p_candidate_organization_id AND org.deleted_at IS NULL;
    SELECT fsa.* INTO latest_assessment FROM public.food_safety_assessments fsa
     WHERE fsa.donation_id = p_donation_id ORDER BY fsa.assessed_at DESC, fsa.id DESC LIMIT 1;
    IF p_requirement_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.food_requirements f
         WHERE f.id = p_requirement_id
           AND f.recipient_organization_id = p_candidate_organization_id
           AND f.requirement_status = 'open'
    ) THEN
        RAISE EXCEPTION 'requirement_not_available' USING ERRCODE = '42501';
    END IF;
    IF d.donation_status NOT IN ('available', 'partially_allocated') THEN
        reasons := array_append(reasons, 'donation_not_available');
    END IF;
    IF d.safe_consumption_deadline <= now() OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date THEN
        reasons := array_append(reasons, 'donation_expired');
    END IF;
    IF d.food_condition IN ('unsafe', 'spoiled') THEN
        reasons := array_append(reasons, 'donor_reported_unsafe_condition');
    END IF;
    IF NOT public.has_verified_organization_capability(p_candidate_organization_id, 'recipient') THEN
        reasons := array_append(reasons, 'recipient_capability_unverified');
    END IF;
    IF public.is_organization_restricted(p_candidate_organization_id) THEN
        reasons := array_append(reasons, 'recipient_organization_restricted');
    END IF;
    IF latest_assessment.id IS NULL OR latest_assessment.outcome <> 'passed'
       OR NOT public.is_donation_safety_passed(p_donation_id) THEN
        reasons := array_append(reasons, 'safety_review_required');
    END IF;
    IF private_row.pickup_point IS NULL OR candidate.location IS NULL THEN
        reasons := array_append(reasons, 'location_evidence_missing');
    END IF;
    reasons := array_append(reasons, 'routing_and_transport_review_required');
    reasons := array_append(reasons, 'category_and_storage_policy_unapproved');
    IF EXISTS (SELECT 1 FROM unnest(reasons) reason WHERE reason IN (
        'donation_not_available', 'donation_expired', 'donor_reported_unsafe_condition',
        'recipient_capability_unverified', 'recipient_organization_restricted',
        'location_evidence_missing'
    )) THEN status_value := 'ineligible'; END IF;
    INSERT INTO public.allocation_eligibility_results (
        donation_id, candidate_organization_id, requirement_id, requested_by_user_id,
        donation_version, safety_assessment_id, result_status, reason_codes,
        straight_line_distance_km, route_provider, donation_point_snapshot,
        recipient_point_snapshot
    ) VALUES (
        p_donation_id, p_candidate_organization_id, p_requirement_id, auth.uid(),
        d.version, latest_assessment.id, status_value, reasons,
        CASE WHEN private_row.pickup_point IS NULL OR candidate.location IS NULL THEN NULL
             ELSE round((extensions.ST_Distance(private_row.pickup_point, candidate.location) / 1000.0)::numeric, 3)
        END, NULL, private_row.pickup_point, candidate.location
    ) RETURNING * INTO result;
    RETURN QUERY SELECT result.id, result.evaluation_run_id, result.donation_id,
        result.candidate_organization_id, result.requirement_id, result.requested_by_user_id,
        result.donation_version, result.safety_assessment_id, result.result_status,
        result.reason_codes, result.evaluated_at;
END
$$;

COMMIT;
