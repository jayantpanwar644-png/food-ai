-- Forward fix: replace non-existent PostgreSQL function jsonb_object_length()
-- with `= '{}'::jsonb` in review_food_safety_assessment and review_allocation_eligibility.
BEGIN;

CREATE OR REPLACE FUNCTION public.review_food_safety_assessment(
    p_donation_id uuid,
    p_outcome text,
    p_rule_id uuid,
    p_evidence jsonb,
    p_reason_codes text[],
    p_decision_reason text,
    p_confirmed_hazard boolean
)
RETURNS public.food_safety_assessments LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    d public.donations;
    current_assessment public.food_safety_assessments;
    r public.food_safety_rules;
    created public.food_safety_assessments;
BEGIN
    IF NOT public.is_platform_safety_reviewer() THEN
        RAISE EXCEPTION 'platform_safety_reviewer_required' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO d FROM public.donations WHERE id = p_donation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO current_assessment FROM public.food_safety_assessments
     WHERE donation_id = p_donation_id ORDER BY assessed_at DESC, id DESC LIMIT 1;
    IF current_assessment.id IS NULL OR current_assessment.outcome <> 'human_review' THEN
        RAISE EXCEPTION 'assessment_not_pending_review' USING ERRCODE = '55000';
    END IF;
    IF current_assessment.assessor_user_id = auth.uid() THEN
        RAISE EXCEPTION 'reviewers_cannot_decide_own_submission' USING ERRCODE = '42501';
    END IF;
    IF p_outcome NOT IN ('passed', 'rejected', 'human_review') THEN
        RAISE EXCEPTION 'invalid_safety_decision' USING ERRCODE = '22023';
    END IF;
    IF p_evidence IS NULL OR jsonb_typeof(p_evidence) <> 'object' OR p_evidence = '{}'::jsonb THEN
        RAISE EXCEPTION 'review_evidence_required' USING ERRCODE = '22023';
    END IF;
    IF length(btrim(COALESCE(p_decision_reason, ''))) = 0 OR length(p_decision_reason) > 4000 THEN
        RAISE EXCEPTION 'decision_reason_required' USING ERRCODE = '22023';
    END IF;
    IF p_confirmed_hazard AND p_outcome <> 'rejected' THEN
        RAISE EXCEPTION 'confirmed_hazard_cannot_be_waived' USING ERRCODE = '42501';
    END IF;
    IF p_outcome = 'passed' THEN
        IF d.safe_consumption_deadline <= now() OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date
           OR d.food_condition IN ('unsafe', 'spoiled') THEN
            RAISE EXCEPTION 'expired_or_reported_unsafe_food_cannot_pass' USING ERRCODE = '55000';
        END IF;
        IF p_confirmed_hazard OR EXISTS (
            SELECT 1 FROM public.food_safety_assessments a
             WHERE a.donation_id = p_donation_id AND a.confirmed_hazard
        ) THEN
            RAISE EXCEPTION 'confirmed_hazard_cannot_be_waived' USING ERRCODE = '42501';
        END IF;
        SELECT * INTO r FROM public.food_safety_rules
         WHERE id = p_rule_id AND rule_status = 'active'
           AND effective_at <= now() AND (expires_at IS NULL OR expires_at > now())
           AND (food_category IS NULL OR food_category = d.food_category);
        IF NOT FOUND THEN
            RAISE EXCEPTION 'no_approved_applicable_safety_rule' USING ERRCODE = '55000';
        END IF;
    ELSIF p_rule_id IS NOT NULL THEN
        SELECT * INTO r FROM public.food_safety_rules WHERE id = p_rule_id AND rule_status = 'active';
        IF NOT FOUND THEN RAISE EXCEPTION 'safety_rule_not_active' USING ERRCODE = '22023'; END IF;
    END IF;
    INSERT INTO public.users (id) VALUES (auth.uid()) ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.food_safety_assessments (
        donation_id, food_safety_rule_id, rule_version, assessment_method,
        outcome, evidence, reason_codes, decision_reason, confirmed_hazard,
        assessor_user_id, supersedes_assessment_id
    ) VALUES (
        p_donation_id, CASE WHEN p_rule_id IS NOT NULL THEN p_rule_id ELSE NULL END,
        CASE WHEN p_rule_id IS NOT NULL THEN r.version ELSE 'no-approved-rule' END,
        'human', p_outcome, p_evidence, COALESCE(p_reason_codes, ARRAY[]::text[]),
        p_decision_reason, p_confirmed_hazard, auth.uid(), current_assessment.id
    ) RETURNING * INTO created;
    IF p_outcome <> 'passed' THEN
        UPDATE public.donations SET donation_status = 'pending_review'
         WHERE id = p_donation_id AND donation_status = 'available';
    END IF;
    RETURN created;
END
$$;

CREATE OR REPLACE FUNCTION public.review_allocation_eligibility(
    p_eligibility_result_id uuid,
    p_decision text,
    p_suitability_evidence jsonb,
    p_decision_reason text
)
RETURNS public.allocation_eligibility_reviews LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    result_row public.allocation_eligibility_results;
    created public.allocation_eligibility_reviews;
BEGIN
    IF NOT public.is_platform_safety_reviewer() THEN
        RAISE EXCEPTION 'platform_safety_reviewer_required' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO result_row FROM public.allocation_eligibility_results
     WHERE id = p_eligibility_result_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'eligibility_result_not_found' USING ERRCODE = 'P0002'; END IF;
    IF result_row.requested_by_user_id = auth.uid() THEN
        RAISE EXCEPTION 'reviewers_cannot_decide_own_evaluation' USING ERRCODE = '42501';
    END IF;
    IF result_row.result_status <> 'review_required' THEN
        RAISE EXCEPTION 'eligibility_result_not_reviewable' USING ERRCODE = '55000';
    END IF;
    IF p_decision NOT IN ('approved', 'rejected', 'needs_info') THEN
        RAISE EXCEPTION 'invalid_eligibility_decision' USING ERRCODE = '22023';
    END IF;
    IF p_suitability_evidence IS NULL OR jsonb_typeof(p_suitability_evidence) <> 'object'
       OR p_suitability_evidence = '{}'::jsonb
       OR length(btrim(COALESCE(p_decision_reason, ''))) = 0 OR length(p_decision_reason) > 4000 THEN
        RAISE EXCEPTION 'documented_suitability_evidence_and_reason_required' USING ERRCODE = '22023';
    END IF;
    IF p_decision = 'approved' AND (
        NOT public.is_donation_safety_passed(result_row.donation_id)
        OR public.is_organization_restricted(result_row.candidate_organization_id)
        OR NOT public.is_organization_capability_verified(result_row.candidate_organization_id, 'recipient')
    ) THEN
        RAISE EXCEPTION 'eligibility_hard_gate_failed' USING ERRCODE = '55000';
    END IF;
    INSERT INTO public.users (id) VALUES (auth.uid()) ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.allocation_eligibility_reviews (
        eligibility_result_id, reviewer_user_id, decision, suitability_evidence, decision_reason
    ) VALUES (
        p_eligibility_result_id, auth.uid(), p_decision, p_suitability_evidence, p_decision_reason
    ) RETURNING * INTO created;
    RETURN created;
END
$$;

COMMIT;
