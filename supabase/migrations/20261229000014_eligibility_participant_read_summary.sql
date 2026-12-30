-- Forward migration: expose participant-visible allocation eligibility results
-- with latest review status and allocation status without leaking private
-- coordinates, reviewer identities, or cross-organization records.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_participant_allocation_eligibility(
    p_donation_id uuid DEFAULT NULL,
    p_request_id uuid DEFAULT NULL,
    p_review_status text DEFAULT NULL,
    p_allocation_status text DEFAULT NULL,
    p_limit integer DEFAULT 50,
    p_offset integer DEFAULT 0
)
RETURNS TABLE (
    id uuid,
    evaluation_run_id uuid,
    donation_id uuid,
    donation_code text,
    food_name text,
    donation_status text,
    allocation_mode text,
    remaining_quantity_kg numeric,
    safe_consumption_deadline timestamptz,
    expiry_date date,
    current_donation_version bigint,
    candidate_organization_id uuid,
    candidate_organization_name text,
    requirement_id uuid,
    donation_version bigint,
    safety_assessment_id uuid,
    result_status text,
    reason_codes text[],
    straight_line_distance_km numeric,
    estimated_travel_seconds integer,
    route_provider text,
    ranking_policy_version text,
    ranking_score numeric,
    rank_position integer,
    evaluated_at timestamptz,
    review_status text,
    review_decision_reason text,
    review_decided_at timestamptz,
    allocation_id uuid,
    allocation_status text,
    allocated_quantity_kg numeric,
    is_stale boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH base AS (
        SELECT r.id,
               r.evaluation_run_id,
               r.donation_id,
               d.donation_code,
               d.food_name,
               d.donation_status,
               d.allocation_mode,
               d.remaining_quantity_kg,
               d.safe_consumption_deadline,
               d.expiry_date,
               d.version AS current_donation_version,
               r.candidate_organization_id,
               o.name AS candidate_organization_name,
               r.requirement_id,
               r.donation_version,
               r.safety_assessment_id,
               r.result_status,
               r.reason_codes,
               r.straight_line_distance_km,
               r.estimated_travel_seconds,
               r.route_provider,
               r.ranking_policy_version,
               r.ranking_score,
               r.rank_position,
               r.evaluated_at,
               CASE
                   WHEN r.result_status = 'ineligible' THEN 'ineligible'
                   ELSE COALESCE(rev.decision, 'pending')
               END AS review_status,
               rev.decision_reason AS review_decision_reason,
               rev.decided_at AS review_decided_at,
               alloc.id AS allocation_id,
               COALESCE(alloc.allocation_status, 'unallocated') AS allocation_status,
               alloc.quantity_kg AS allocated_quantity_kg,
               (
                   r.donation_version <> d.version
                   OR d.safe_consumption_deadline <= now()
                   OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date
               ) AS is_stale
          FROM public.allocation_eligibility_results r
          JOIN public.donations d ON d.id = r.donation_id
          JOIN public.organizations o ON o.id = r.candidate_organization_id
          LEFT JOIN LATERAL (
              SELECT aev.decision, aev.decision_reason, aev.decided_at
                FROM public.allocation_eligibility_reviews aev
               WHERE aev.eligibility_result_id = r.id
               ORDER BY aev.decided_at DESC, aev.id DESC
               LIMIT 1
          ) rev ON true
          LEFT JOIN LATERAL (
              SELECT da.id, da.allocation_status, da.quantity_kg
                FROM public.donation_allocations da
               WHERE da.eligibility_result_id = r.id
               ORDER BY da.created_at DESC, da.id DESC
               LIMIT 1
          ) alloc ON true
         WHERE (
             public.is_platform_safety_reviewer()
             OR public.has_active_organization_membership(r.candidate_organization_id)
             OR public.can_read_donation_private(r.donation_id)
         )
           AND (p_donation_id IS NULL OR r.donation_id = p_donation_id)
           AND (
               p_request_id IS NULL
               OR EXISTS (
                   SELECT 1
                     FROM public.donation_requests req
                    WHERE req.id = p_request_id
                      AND req.donation_id = r.donation_id
                      AND req.requesting_organization_id = r.candidate_organization_id
               )
           )
    )
    SELECT b.*
      FROM base b
     WHERE (p_review_status IS NULL OR b.review_status = p_review_status)
       AND (p_allocation_status IS NULL OR b.allocation_status = p_allocation_status)
     ORDER BY b.evaluated_at DESC, b.id DESC
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100))
    OFFSET GREATEST(0, COALESCE(p_offset, 0));
END
$$;

REVOKE ALL ON FUNCTION public.list_participant_allocation_eligibility(uuid, uuid, text, text, integer, integer)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_participant_allocation_eligibility(uuid, uuid, text, text, integer, integer)
    TO authenticated;

COMMIT;
