-- Forward migration: deterministic, safety-first NGO matching engine using
-- verified database facts, PostGIS distance, and existing requirement/safety gates
-- without inventing weights, thresholds, or travel-time estimates.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_organization_matches(
    p_organization_id uuid DEFAULT NULL,
    p_category text DEFAULT NULL,
    p_requirement_id uuid DEFAULT NULL,
    p_include_ineligible boolean DEFAULT false,
    p_limit integer DEFAULT 50
)
RETURNS TABLE (
    match_id text,
    donation_id uuid,
    donation_code text,
    food_name text,
    food_category text,
    food_description text,
    available_quantity_kg numeric,
    remaining_quantity_kg numeric,
    allocation_mode text,
    preparation_time time,
    safe_consumption_deadline timestamptz,
    pickup_location text,
    estimated_people_served integer,
    donation_status text,
    requirement_id uuid,
    required_food_name text,
    required_quantity_kg numeric,
    max_distance_km numeric,
    required_delivery_time timestamptz,
    donor_organization_id uuid,
    donor_organization_name text,
    ngo_organization_id uuid,
    ngo_organization_name text,
    distance_km numeric,
    remaining_safe_hours numeric,
    is_eligible boolean,
    overall_score numeric,
    match_label text,
    category_score numeric,
    quantity_score numeric,
    distance_score numeric,
    freshness_score numeric,
    pickup_feasibility_score numeric,
    explanation text,
    rejection_reasons text[],
    eligibility_result_id uuid,
    eligibility_review_status text,
    eligibility_is_stale boolean,
    existing_request_status text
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

    IF p_organization_id IS NOT NULL
       AND NOT public.has_active_organization_membership(p_organization_id) THEN
        RAISE EXCEPTION 'organization_membership_required' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH my_orgs AS (
        SELECT m.organization_id,
               public.has_verified_organization_capability(m.organization_id, 'recipient')
                   AND NOT public.is_organization_restricted(m.organization_id) AS can_receive,
               public.has_verified_organization_capability(m.organization_id, 'donor') AS can_donate
          FROM public.organization_memberships m
         WHERE m.user_id = auth.uid()
           AND m.membership_status = 'active'
           AND (p_organization_id IS NULL OR m.organization_id = p_organization_id)
    ),
    candidate_pairs AS (
        SELECT d.id AS donation_id,
               d.donation_code,
               d.food_name,
               d.food_category,
               d.food_description,
               d.available_quantity_kg,
               d.remaining_quantity_kg,
               d.allocation_mode,
               d.preparation_time,
               d.safe_consumption_deadline,
               d.pickup_location,
               d.estimated_people_served,
               d.donation_status,
               f.id AS requirement_id,
               f.required_food_name,
               f.required_quantity_kg,
               f.max_distance_km,
               f.required_delivery_time,
               d.donor_organization_id,
               donor_org.name AS donor_organization_name,
               f.recipient_organization_id AS ngo_organization_id,
               ngo_org.name AS ngo_organization_name,
               CASE
                   WHEN priv.pickup_point IS NULL OR ngo_org.location IS NULL THEN NULL
                   ELSE round((extensions.ST_Distance(priv.pickup_point, ngo_org.location) / 1000.0)::numeric, 3)
               END AS dist_km,
               round(GREATEST(0, EXTRACT(EPOCH FROM (d.safe_consumption_deadline - now())) / 3600.0)::numeric, 2) AS safe_hours,
               (d.food_category = f.food_category) AS cat_ok,
               (
                   d.remaining_quantity_kg > 0
                   AND (
                       (d.allocation_mode = 'exclusive' AND d.remaining_quantity_kg > 0)
                       OR (d.allocation_mode = 'partial' AND d.remaining_quantity_kg > 0)
                   )
               ) AS qty_ok,
               (d.remaining_quantity_kg >= f.required_quantity_kg) AS full_qty_ok,
               (
                   priv.pickup_point IS NOT NULL
                   AND ngo_org.location IS NOT NULL
                   AND round((extensions.ST_Distance(priv.pickup_point, ngo_org.location) / 1000.0)::numeric, 3) <= f.max_distance_km
               ) AS dist_ok,
               (
                   d.safe_consumption_deadline > now()
                   AND d.expiry_date >= (now() AT TIME ZONE 'UTC')::date
                   AND (f.required_delivery_time IS NULL OR d.safe_consumption_deadline >= f.required_delivery_time)
               ) AS deadline_ok,
               (priv.pickup_point IS NULL OR ngo_org.location IS NULL) AS missing_loc,
               elig.id AS eligibility_result_id,
               CASE
                   WHEN elig.id IS NULL THEN NULL
                   WHEN elig.result_status = 'ineligible' THEN 'ineligible'
                   ELSE COALESCE(rev.decision, 'pending')
               END AS eligibility_review_status,
               CASE
                   WHEN elig.id IS NULL THEN false
                   ELSE (
                       elig.donation_version <> d.version
                       OR d.safe_consumption_deadline <= now()
                       OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date
                   )
               END AS eligibility_is_stale,
               req.request_status AS existing_request_status
          FROM public.donations d
          JOIN public.organizations donor_org ON donor_org.id = d.donor_organization_id AND donor_org.deleted_at IS NULL
          LEFT JOIN public.donation_private_details priv ON priv.donation_id = d.id
          JOIN public.food_requirements f ON f.requirement_status = 'open'
          JOIN public.organizations ngo_org ON ngo_org.id = f.recipient_organization_id AND ngo_org.deleted_at IS NULL
          LEFT JOIN LATERAL (
              SELECT aer.id, aer.result_status, aer.donation_version
                FROM public.allocation_eligibility_results aer
               WHERE aer.donation_id = d.id
                 AND aer.candidate_organization_id = f.recipient_organization_id
               ORDER BY aer.evaluated_at DESC, aer.id DESC
               LIMIT 1
          ) elig ON true
          LEFT JOIN LATERAL (
              SELECT aev.decision
                FROM public.allocation_eligibility_reviews aev
               WHERE aev.eligibility_result_id = elig.id
               ORDER BY aev.decided_at DESC, aev.id DESC
               LIMIT 1
          ) rev ON true
          LEFT JOIN LATERAL (
              SELECT dr.request_status
                FROM public.donation_requests dr
               WHERE dr.donation_id = d.id
                 AND dr.requesting_organization_id = f.recipient_organization_id
               ORDER BY dr.created_at DESC, dr.id DESC
               LIMIT 1
          ) req ON true
         WHERE d.donation_status IN ('available', 'partially_allocated')
           AND d.remaining_quantity_kg > 0
           AND d.safe_consumption_deadline > now()
           AND d.expiry_date >= (now() AT TIME ZONE 'UTC')::date
           AND d.food_condition NOT IN ('unsafe', 'spoiled')
           AND public.is_donation_safety_passed(d.id)
           AND public.has_verified_organization_capability(f.recipient_organization_id, 'recipient')
           AND NOT public.is_organization_restricted(f.recipient_organization_id)
           AND d.donor_organization_id <> f.recipient_organization_id
           AND (p_category IS NULL OR d.food_category = p_category)
           AND (p_requirement_id IS NULL OR f.id = p_requirement_id)
           AND EXISTS (
               SELECT 1 FROM my_orgs mo
                WHERE (mo.can_receive AND mo.organization_id = f.recipient_organization_id)
                   OR (mo.can_donate AND mo.organization_id = d.donor_organization_id)
           )
    ),
    evaluated AS (
        SELECT cp.*,
               array_remove(ARRAY[
                   CASE WHEN NOT cp.cat_ok THEN 'category_mismatch' END,
                   CASE WHEN cp.missing_loc THEN 'location_evidence_missing'
                        WHEN NOT cp.dist_ok THEN 'outside_requirement_max_distance' END,
                   CASE WHEN NOT cp.deadline_ok THEN 'safe_deadline_before_required_delivery' END,
                   CASE WHEN cp.eligibility_is_stale THEN 'eligibility_snapshot_stale' END,
                   CASE WHEN cp.eligibility_review_status IN ('rejected', 'ineligible') THEN 'eligibility_rejected_or_ineligible' END
               ], NULL) AS reasons
          FROM candidate_pairs cp
    ),
    scored AS (
        SELECT e.*,
               (cardinality(e.reasons) = 0) AS eligible_flag,
               round((
                   (CASE WHEN e.cat_ok THEN 25 ELSE 0 END)
                   + (CASE WHEN e.full_qty_ok THEN 25 WHEN e.qty_ok THEN 15 ELSE 0 END)
                   + (CASE WHEN e.dist_ok THEN 25 ELSE 0 END)
                   + (CASE WHEN e.deadline_ok THEN 25 ELSE 0 END)
               )::numeric, 2) AS gate_score
          FROM evaluated e
    )
    SELECT (s.donation_id::text || ':' || s.requirement_id::text) AS match_id,
           s.donation_id,
           s.donation_code,
           s.food_name,
           s.food_category,
           s.food_description,
           s.available_quantity_kg,
           s.remaining_quantity_kg,
           s.allocation_mode,
           s.preparation_time,
           s.safe_consumption_deadline,
           s.pickup_location,
           s.estimated_people_served,
           s.donation_status,
           s.requirement_id,
           s.required_food_name,
           s.required_quantity_kg,
           s.max_distance_km,
           s.required_delivery_time,
           s.donor_organization_id,
           s.donor_organization_name,
           s.ngo_organization_id,
           s.ngo_organization_name,
           COALESCE(s.dist_km, 0)::numeric AS distance_km,
           s.safe_hours AS remaining_safe_hours,
           s.eligible_flag AS is_eligible,
           CASE WHEN s.eligible_flag THEN s.gate_score ELSE 0::numeric END AS overall_score,
           CASE
               WHEN NOT s.eligible_flag THEN 'Low Match'
               WHEN s.gate_score >= 90 THEN 'Excellent Match'
               WHEN s.gate_score >= 75 THEN 'Good Match'
               ELSE 'Moderate Match'
           END AS match_label,
           CASE WHEN s.cat_ok THEN 100::numeric ELSE 0::numeric END AS category_score,
           CASE WHEN s.full_qty_ok THEN 100::numeric WHEN s.qty_ok THEN 60::numeric ELSE 0::numeric END AS quantity_score,
           CASE WHEN s.dist_ok THEN 100::numeric ELSE 0::numeric END AS distance_score,
           CASE WHEN s.deadline_ok THEN 100::numeric ELSE 0::numeric END AS freshness_score,
           CASE
               WHEN s.eligibility_review_status = 'approved' AND NOT s.eligibility_is_stale THEN 100::numeric
               WHEN s.eligible_flag THEN 50::numeric
               ELSE 0::numeric
           END AS pickup_feasibility_score,
           CASE
               WHEN s.eligible_flag THEN
                   'Safety-passed ' || s.food_category || ' (' || s.remaining_quantity_kg || ' kg ' || s.allocation_mode || ')'
                   || ' matches requirement "' || s.required_food_name || '" within '
                   || s.dist_km || ' km (max ' || s.max_distance_km || ' km). '
                   || CASE
                          WHEN s.eligibility_review_status = 'approved' THEN 'Logistics eligibility approved.'
                          WHEN s.eligibility_review_status = 'pending' THEN 'Logistics eligibility pending reviewer approval.'
                          ELSE 'Run Check Eligibility and obtain logistics review before allocation.'
                      END
               ELSE 'Ineligible: ' || array_to_string(s.reasons, ', ')
           END AS explanation,
           s.reasons AS rejection_reasons,
           s.eligibility_result_id,
           s.eligibility_review_status,
           s.eligibility_is_stale,
           s.existing_request_status
      FROM scored s
     WHERE p_include_ineligible OR s.eligible_flag
     ORDER BY s.eligible_flag DESC, overall_score DESC, s.dist_km ASC NULLS LAST, s.safe_consumption_deadline ASC
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
END
$$;

REVOKE ALL ON FUNCTION public.list_organization_matches(uuid, text, uuid, boolean, integer)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_organization_matches(uuid, text, uuid, boolean, integer)
    TO authenticated;

COMMIT;
