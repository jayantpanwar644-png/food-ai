-- Phase C core food platform. Apply manually after 0001 and 0002 in a
-- disposable Supabase project first. Application startup never applies DDL.
BEGIN;

CREATE TABLE public.food_safety_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_code text NOT NULL,
    version text NOT NULL,
    jurisdiction text,
    food_category text,
    source_title text NOT NULL,
    source_url text NOT NULL,
    source_revision text NOT NULL,
    rule_definition jsonb NOT NULL,
    rule_status text NOT NULL DEFAULT 'draft'
        CHECK (rule_status IN ('draft', 'active', 'retired')),
    approved_by_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    effective_at timestamptz,
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (rule_code, version),
    CHECK (food_category IS NULL OR food_category IN (
        'Vegetarian', 'Non-Vegetarian', 'Snacks', 'Dairy', 'Bakery',
        'Fruits', 'Vegetables', 'Cooked Meals', 'Packaged Food', 'Others'
    )),
    CHECK (rule_status <> 'active' OR
           (approved_by_user_id IS NOT NULL AND effective_at IS NOT NULL)),
    CHECK (expires_at IS NULL OR effective_at IS NULL OR expires_at > effective_at)
);

CREATE TABLE public.donations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    donation_code text NOT NULL UNIQUE DEFAULT
        ('FD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
    donor_organization_id uuid NOT NULL
        REFERENCES public.organizations(id) ON DELETE RESTRICT,
    food_name text NOT NULL CHECK (length(btrim(food_name)) BETWEEN 1 AND 200),
    food_category text NOT NULL CHECK (food_category IN (
        'Vegetarian', 'Non-Vegetarian', 'Snacks', 'Dairy', 'Bakery',
        'Fruits', 'Vegetables', 'Cooked Meals', 'Packaged Food', 'Others'
    )),
    food_description text NOT NULL CHECK (length(btrim(food_description)) BETWEEN 1 AND 5000),
    available_quantity_kg numeric(14, 3) NOT NULL CHECK (available_quantity_kg > 0),
    remaining_quantity_kg numeric(14, 3) NOT NULL,
    preparation_date date NOT NULL,
    preparation_time time without time zone NOT NULL,
    expiry_date date NOT NULL,
    safe_consumption_deadline timestamptz NOT NULL,
    food_condition text NOT NULL CHECK (food_condition IN (
        'freshly_cooked', 'refrigerated', 'packaged_sealed',
        'room_temp_safe', 'unsafe', 'spoiled'
    )),
    storage_condition text NOT NULL CHECK (storage_condition IN (
        'hot_held', 'refrigerated', 'ambient_clean', 'improper'
    )),
    estimated_people_served integer NOT NULL CHECK (estimated_people_served > 0),
    pickup_location text NOT NULL CHECK (length(btrim(pickup_location)) BETWEEN 1 AND 300),
    additional_instructions text CHECK (additional_instructions IS NULL OR length(additional_instructions) <= 4000),
    allocation_mode text NOT NULL CHECK (allocation_mode IN ('exclusive', 'partial')),
    donation_status text NOT NULL DEFAULT 'draft' CHECK (donation_status IN (
        'draft', 'pending_review', 'available', 'partially_allocated',
        'allocated', 'cancelled', 'closed'
    )),
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz,
    CHECK (remaining_quantity_kg >= 0 AND remaining_quantity_kg <= available_quantity_kg),
    CHECK (expiry_date >= preparation_date),
    CHECK ((donation_status = 'cancelled') = (cancelled_at IS NOT NULL))
);

CREATE INDEX donations_org_created_idx
    ON public.donations (donor_organization_id, created_at DESC);
CREATE INDEX donations_status_deadline_idx
    ON public.donations (donation_status, safe_consumption_deadline);

CREATE TABLE public.donation_private_details (
    donation_id uuid PRIMARY KEY REFERENCES public.donations(id) ON DELETE RESTRICT,
    complete_address text NOT NULL CHECK (length(btrim(complete_address)) BETWEEN 1 AND 1000),
    contact_number text NOT NULL CHECK (length(btrim(contact_number)) BETWEEN 1 AND 50),
    pickup_point extensions.geography(Point, 4326) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX donation_private_pickup_point_gist_idx
    ON public.donation_private_details USING gist (pickup_point);

CREATE TABLE public.donation_private_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    donation_id uuid NOT NULL REFERENCES public.donations(id) ON DELETE RESTRICT,
    actor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    changed_fields text[] NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX donation_private_events_time_idx
    ON public.donation_private_events (donation_id, occurred_at, id);

CREATE FUNCTION public.audit_donation_private_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE changed text[] := ARRAY[]::text[];
BEGIN
    IF NEW.complete_address IS DISTINCT FROM OLD.complete_address THEN changed := array_append(changed, 'complete_address'); END IF;
    IF NEW.contact_number IS DISTINCT FROM OLD.contact_number THEN changed := array_append(changed, 'contact_number'); END IF;
    IF NEW.pickup_point IS DISTINCT FROM OLD.pickup_point THEN changed := array_append(changed, 'pickup_point'); END IF;
    IF cardinality(changed) > 0 THEN
        NEW.updated_at := now();
        INSERT INTO public.donation_private_events (donation_id, actor_user_id, changed_fields)
        VALUES (NEW.donation_id, auth.uid(), changed);
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER donation_private_audit
    BEFORE UPDATE ON public.donation_private_details
    FOR EACH ROW EXECUTE FUNCTION public.audit_donation_private_change();

CREATE TABLE public.donation_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    donation_id uuid NOT NULL REFERENCES public.donations(id) ON DELETE RESTRICT,
    actor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    event_type text NOT NULL CHECK (event_type IN (
        'created', 'updated', 'published', 'cancelled', 'closed',
        'allocation_changed', 'safety_review_required'
    )),
    previous_status text,
    new_status text,
    changed_fields text[] NOT NULL DEFAULT ARRAY[]::text[],
    reason text,
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX donation_events_donation_time_idx
    ON public.donation_events (donation_id, occurred_at, id);

CREATE TABLE public.food_requirements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    requirement_code text NOT NULL UNIQUE DEFAULT
        ('FR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
    recipient_organization_id uuid NOT NULL
        REFERENCES public.organizations(id) ON DELETE RESTRICT,
    required_food_name text NOT NULL CHECK (length(btrim(required_food_name)) BETWEEN 1 AND 200),
    food_category text NOT NULL CHECK (food_category IN (
        'Vegetarian', 'Non-Vegetarian', 'Snacks', 'Dairy', 'Bakery',
        'Fruits', 'Vegetables', 'Cooked Meals', 'Packaged Food', 'Others'
    )),
    required_quantity_kg numeric(14, 3) NOT NULL CHECK (required_quantity_kg > 0),
    people_to_feed integer NOT NULL CHECK (people_to_feed > 0),
    preferred_pickup_location text NOT NULL CHECK (length(btrim(preferred_pickup_location)) BETWEEN 1 AND 300),
    complete_address text NOT NULL CHECK (length(btrim(complete_address)) BETWEEN 1 AND 1000),
    location extensions.geography(Point, 4326) NOT NULL,
    max_distance_km numeric(8, 2) NOT NULL CHECK (max_distance_km > 0),
    required_delivery_time timestamptz NOT NULL,
    additional_requirements text CHECK (additional_requirements IS NULL OR length(additional_requirements) <= 4000),
    requirement_status text NOT NULL DEFAULT 'open' CHECK (requirement_status IN ('open', 'closed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz,
    CHECK ((requirement_status = 'closed') = (closed_at IS NOT NULL))
);
CREATE INDEX requirements_org_status_created_idx
    ON public.food_requirements (recipient_organization_id, requirement_status, created_at DESC);
CREATE INDEX requirements_location_gist_idx
    ON public.food_requirements USING gist (location);

CREATE TABLE public.food_safety_assessments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    donation_id uuid NOT NULL REFERENCES public.donations(id) ON DELETE RESTRICT,
    food_safety_rule_id uuid REFERENCES public.food_safety_rules(id) ON DELETE RESTRICT,
    rule_version text NOT NULL,
    assessment_method text NOT NULL CHECK (assessment_method IN ('intake', 'submission', 'automated', 'human')),
    outcome text NOT NULL CHECK (outcome IN ('human_review', 'passed', 'rejected')),
    evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
    reason_codes text[] NOT NULL DEFAULT ARRAY[]::text[],
    decision_reason text,
    confirmed_hazard boolean NOT NULL DEFAULT false,
    assessor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    supersedes_assessment_id uuid REFERENCES public.food_safety_assessments(id) ON DELETE RESTRICT,
    assessed_at timestamptz NOT NULL DEFAULT now(),
    CHECK (jsonb_typeof(evidence) = 'object'),
    CHECK (NOT confirmed_hazard OR outcome = 'rejected'),
    CHECK (outcome <> 'passed' OR food_safety_rule_id IS NOT NULL)
);
CREATE INDEX safety_assessments_donation_latest_idx
    ON public.food_safety_assessments (donation_id, assessed_at DESC, id DESC);
CREATE INDEX safety_assessments_review_queue_idx
    ON public.food_safety_assessments (assessed_at, id)
    WHERE outcome = 'human_review';

CREATE TABLE public.donation_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    donation_id uuid NOT NULL REFERENCES public.donations(id) ON DELETE RESTRICT,
    requirement_id uuid REFERENCES public.food_requirements(id) ON DELETE RESTRICT,
    requesting_organization_id uuid NOT NULL
        REFERENCES public.organizations(id) ON DELETE RESTRICT,
    requesting_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    requested_quantity_kg numeric(14, 3) NOT NULL CHECK (requested_quantity_kg > 0),
    proposed_pickup_time timestamptz,
    message text CHECK (message IS NULL OR length(message) <= 4000),
    request_status text NOT NULL DEFAULT 'pending'
        CHECK (request_status IN ('pending', 'accepted', 'rejected', 'cancelled')),
    responded_by_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    response_notes text CHECK (response_notes IS NULL OR length(response_notes) <= 4000),
    responded_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((request_status = 'pending' AND responded_at IS NULL)
        OR (request_status <> 'pending' AND responded_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_pending_request_per_recipient_donation_idx
    ON public.donation_requests (donation_id, requesting_organization_id)
    WHERE request_status = 'pending';
CREATE INDEX donation_requests_donor_status_created_idx
    ON public.donation_requests (donation_id, request_status, created_at DESC);
CREATE INDEX donation_requests_recipient_status_created_idx
    ON public.donation_requests (requesting_organization_id, request_status, created_at DESC);

CREATE TABLE public.donation_request_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id uuid NOT NULL REFERENCES public.donation_requests(id) ON DELETE RESTRICT,
    actor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    event_type text NOT NULL CHECK (event_type IN ('created', 'accepted', 'rejected', 'cancelled')),
    previous_status text,
    new_status text NOT NULL,
    reason text,
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_events_request_time_idx
    ON public.donation_request_events (request_id, occurred_at, id);

CREATE TABLE public.allocation_eligibility_results (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_run_id uuid NOT NULL DEFAULT gen_random_uuid(),
    donation_id uuid NOT NULL REFERENCES public.donations(id) ON DELETE RESTRICT,
    candidate_organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
    requirement_id uuid REFERENCES public.food_requirements(id) ON DELETE RESTRICT,
    requested_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    donation_version bigint NOT NULL,
    safety_assessment_id uuid REFERENCES public.food_safety_assessments(id) ON DELETE RESTRICT,
    result_status text NOT NULL CHECK (result_status IN ('ineligible', 'review_required')),
    reason_codes text[] NOT NULL,
    straight_line_distance_km numeric(12, 3),
    estimated_travel_seconds integer,
    route_provider text,
    donation_point_snapshot extensions.geography(Point, 4326),
    recipient_point_snapshot extensions.geography(Point, 4326),
    ranking_policy_version text,
    ranking_score numeric(8, 4),
    rank_position integer,
    evaluated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (evaluation_run_id, candidate_organization_id),
    CHECK (straight_line_distance_km IS NULL OR straight_line_distance_km >= 0),
    CHECK (estimated_travel_seconds IS NULL OR estimated_travel_seconds >= 0),
    CHECK (ranking_score IS NULL OR ranking_score BETWEEN 0 AND 100),
    CHECK (rank_position IS NULL OR rank_position > 0)
);
CREATE INDEX eligibility_donation_time_idx
    ON public.allocation_eligibility_results (donation_id, evaluated_at DESC);
CREATE INDEX eligibility_candidate_time_idx
    ON public.allocation_eligibility_results (candidate_organization_id, evaluated_at DESC);

CREATE TABLE public.allocation_eligibility_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    eligibility_result_id uuid NOT NULL
        REFERENCES public.allocation_eligibility_results(id) ON DELETE RESTRICT,
    reviewer_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    decision text NOT NULL CHECK (decision IN ('approved', 'rejected', 'needs_info')),
    suitability_evidence jsonb NOT NULL,
    decision_reason text NOT NULL CHECK (length(btrim(decision_reason)) BETWEEN 1 AND 4000),
    decided_at timestamptz NOT NULL DEFAULT now(),
    CHECK (jsonb_typeof(suitability_evidence) = 'object')
);
CREATE INDEX eligibility_reviews_result_latest_idx
    ON public.allocation_eligibility_reviews (eligibility_result_id, decided_at DESC, id DESC);

CREATE TABLE public.donation_allocations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    donation_id uuid NOT NULL REFERENCES public.donations(id) ON DELETE RESTRICT,
    recipient_organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
    request_id uuid REFERENCES public.donation_requests(id) ON DELETE RESTRICT,
    eligibility_result_id uuid NOT NULL
        REFERENCES public.allocation_eligibility_results(id) ON DELETE RESTRICT,
    eligibility_review_id uuid NOT NULL
        REFERENCES public.allocation_eligibility_reviews(id) ON DELETE RESTRICT,
    allocation_mode text NOT NULL CHECK (allocation_mode IN ('exclusive', 'partial')),
    allocated_quantity_kg numeric(14, 3) NOT NULL CHECK (allocated_quantity_kg > 0),
    allocation_status text NOT NULL CHECK (allocation_status IN ('reserved', 'confirmed', 'released', 'completed')),
    reserved_at timestamptz NOT NULL DEFAULT now(),
    confirmed_at timestamptz,
    released_at timestamptz,
    completed_at timestamptz,
    created_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((allocation_status = 'released') = (released_at IS NOT NULL)),
    CHECK ((allocation_status = 'completed') = (completed_at IS NOT NULL)),
    CHECK (allocation_status NOT IN ('confirmed', 'completed') OR confirmed_at IS NOT NULL)
);
CREATE INDEX allocations_donation_status_idx
    ON public.donation_allocations (donation_id, allocation_status);
CREATE INDEX allocations_recipient_status_created_idx
    ON public.donation_allocations (recipient_organization_id, allocation_status, created_at DESC);
CREATE UNIQUE INDEX one_active_exclusive_allocation_per_donation_idx
    ON public.donation_allocations (donation_id)
    WHERE allocation_mode = 'exclusive' AND allocation_status IN ('reserved', 'confirmed');

CREATE TABLE public.donation_allocation_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    allocation_id uuid NOT NULL REFERENCES public.donation_allocations(id) ON DELETE RESTRICT,
    actor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    event_type text NOT NULL CHECK (event_type IN ('reserved', 'confirmed', 'released', 'completed')),
    previous_status text,
    new_status text NOT NULL,
    quantity_delta_kg numeric(14, 3) NOT NULL DEFAULT 0,
    reason text,
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX allocation_events_allocation_time_idx
    ON public.donation_allocation_events (allocation_id, occurred_at, id);

CREATE TABLE public.tracking_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    allocation_id uuid NOT NULL UNIQUE REFERENCES public.donation_allocations(id) ON DELETE RESTRICT,
    current_status text NOT NULL CHECK (current_status IN (
        'Donation Accepted', 'Pickup Scheduled', 'Food Collected',
        'Food Delivered', 'Donation Completed'
    )),
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tracking_records_updated_idx
    ON public.tracking_records (updated_at DESC);

CREATE TABLE public.media (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
    uploaded_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    donation_id uuid REFERENCES public.donations(id) ON DELETE RESTRICT,
    allocation_id uuid REFERENCES public.donation_allocations(id) ON DELETE RESTRICT,
    purpose text NOT NULL CHECK (purpose IN ('donation_image', 'safety_evidence', 'tracking_proof')),
    bucket_id text NOT NULL,
    object_key text NOT NULL UNIQUE,
    file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
    detected_content_type text,
    byte_length bigint CHECK (byte_length IS NULL OR byte_length > 0),
    checksum_sha256 text,
    image_width integer CHECK (image_width IS NULL OR image_width > 0),
    image_height integer CHECK (image_height IS NULL OR image_height > 0),
    content_validation_status text NOT NULL DEFAULT 'pending'
        CHECK (content_validation_status IN ('pending', 'validated', 'rejected')),
    scan_status text NOT NULL DEFAULT 'not_configured'
        CHECK (scan_status IN ('not_configured', 'pending', 'clean', 'rejected')),
    visibility text NOT NULL DEFAULT 'private' CHECK (visibility = 'private'),
    lifecycle_status text NOT NULL DEFAULT 'pending_upload'
        CHECK (lifecycle_status IN ('pending_upload', 'active', 'withdrawn', 'deleted')),
    created_at timestamptz NOT NULL DEFAULT now(),
    verified_at timestamptz,
    withdrawn_at timestamptz,
    CHECK ((donation_id IS NOT NULL)::integer + (allocation_id IS NOT NULL)::integer = 1),
    CHECK ((lifecycle_status IN ('active', 'withdrawn', 'deleted')) = (verified_at IS NOT NULL)),
    CHECK ((lifecycle_status = 'withdrawn') = (withdrawn_at IS NOT NULL))
);
CREATE INDEX media_donation_idx ON public.media (donation_id, created_at) WHERE lifecycle_status = 'active';
CREATE INDEX media_allocation_idx ON public.media (allocation_id, created_at) WHERE lifecycle_status = 'active';

CREATE TABLE public.media_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    media_id uuid NOT NULL REFERENCES public.media(id) ON DELETE RESTRICT,
    actor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    event_type text NOT NULL CHECK (event_type IN ('upload_requested', 'validated', 'rejected', 'withdrawn')),
    reason text,
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_events_media_time_idx ON public.media_events (media_id, occurred_at, id);

CREATE TABLE public.tracking_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tracking_record_id uuid NOT NULL REFERENCES public.tracking_records(id) ON DELETE RESTRICT,
    previous_status text,
    new_status text NOT NULL CHECK (new_status IN (
        'Donation Accepted', 'Pickup Scheduled', 'Food Collected',
        'Food Delivered', 'Donation Completed'
    )),
    actor_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    notes text CHECK (notes IS NULL OR length(notes) <= 4000),
    volunteer_name text CHECK (volunteer_name IS NULL OR length(volunteer_name) <= 200),
    volunteer_phone text CHECK (volunteer_phone IS NULL OR length(volunteer_phone) <= 50),
    proof_media_id uuid REFERENCES public.media(id) ON DELETE RESTRICT,
    correction_of_event_id uuid REFERENCES public.tracking_events(id) ON DELETE RESTRICT,
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tracking_events_record_time_idx
    ON public.tracking_events (tracking_record_id, occurred_at, id);

CREATE TABLE public.organization_safety_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
    review_status text NOT NULL CHECK (review_status IN ('open', 'restricted', 'cleared')),
    reviewer_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 4000),
    evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
    supersedes_review_id uuid REFERENCES public.organization_safety_reviews(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (jsonb_typeof(evidence) = 'object')
);
CREATE INDEX organization_safety_reviews_latest_idx
    ON public.organization_safety_reviews (organization_id, created_at DESC, id DESC);

CREATE TABLE public.foodbridge_storage_config (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    bucket_id text NOT NULL UNIQUE CHECK (length(btrim(bucket_id)) BETWEEN 1 AND 100),
    updated_at timestamptz NOT NULL DEFAULT now()
);
-- A trusted project operator must insert the actual private bucket id before
-- Storage access policies can authorize any object. No bucket name is guessed.

ALTER TABLE public.donations ADD CONSTRAINT donations_id_org_unique
    UNIQUE (id, donor_organization_id);
ALTER TABLE public.donation_allocations ADD CONSTRAINT allocations_id_recipient_unique
    UNIQUE (id, recipient_organization_id);
ALTER TABLE public.media ADD CONSTRAINT media_donation_owner_fk
    FOREIGN KEY (donation_id, owner_organization_id)
    REFERENCES public.donations(id, donor_organization_id) ON DELETE RESTRICT;
ALTER TABLE public.media ADD CONSTRAINT media_allocation_recipient_fk
    FOREIGN KEY (allocation_id, owner_organization_id)
    REFERENCES public.donation_allocations(id, recipient_organization_id) ON DELETE RESTRICT;

CREATE FUNCTION public.bump_donation_version_and_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    changed text[] := ARRAY[]::text[];
BEGIN
    IF (NEW.food_category IS DISTINCT FROM OLD.food_category
        OR NEW.food_description IS DISTINCT FROM OLD.food_description
        OR NEW.preparation_date IS DISTINCT FROM OLD.preparation_date
        OR NEW.preparation_time IS DISTINCT FROM OLD.preparation_time
        OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date
        OR NEW.safe_consumption_deadline IS DISTINCT FROM OLD.safe_consumption_deadline
        OR NEW.food_condition IS DISTINCT FROM OLD.food_condition
        OR NEW.storage_condition IS DISTINCT FROM OLD.storage_condition)
       AND EXISTS (SELECT 1 FROM public.donation_allocations a
                    WHERE a.donation_id = OLD.id
                      AND a.allocation_status IN ('reserved', 'confirmed')) THEN
        RAISE EXCEPTION 'safety_facts_locked_while_allocation_active' USING ERRCODE = '55000';
    END IF;
    IF (NEW.food_category IS DISTINCT FROM OLD.food_category
        OR NEW.food_description IS DISTINCT FROM OLD.food_description
        OR NEW.preparation_date IS DISTINCT FROM OLD.preparation_date
        OR NEW.preparation_time IS DISTINCT FROM OLD.preparation_time
        OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date
        OR NEW.safe_consumption_deadline IS DISTINCT FROM OLD.safe_consumption_deadline
        OR NEW.food_condition IS DISTINCT FROM OLD.food_condition
        OR NEW.storage_condition IS DISTINCT FROM OLD.storage_condition)
       AND OLD.donation_status IN ('pending_review', 'available', 'partially_allocated') THEN
        NEW.donation_status := 'pending_review';
    END IF;
    IF NEW.donation_status IS DISTINCT FROM OLD.donation_status THEN
        changed := array_append(changed, 'donation_status');
    END IF;
    IF NEW.food_name IS DISTINCT FROM OLD.food_name THEN changed := array_append(changed, 'food_name'); END IF;
    IF NEW.food_category IS DISTINCT FROM OLD.food_category THEN changed := array_append(changed, 'food_category'); END IF;
    IF NEW.food_description IS DISTINCT FROM OLD.food_description THEN changed := array_append(changed, 'food_description'); END IF;
    IF NEW.available_quantity_kg IS DISTINCT FROM OLD.available_quantity_kg THEN changed := array_append(changed, 'available_quantity_kg'); END IF;
    IF NEW.remaining_quantity_kg IS DISTINCT FROM OLD.remaining_quantity_kg THEN changed := array_append(changed, 'remaining_quantity_kg'); END IF;
    IF NEW.safe_consumption_deadline IS DISTINCT FROM OLD.safe_consumption_deadline THEN changed := array_append(changed, 'safe_consumption_deadline'); END IF;
    IF NEW.food_condition IS DISTINCT FROM OLD.food_condition THEN changed := array_append(changed, 'food_condition'); END IF;
    IF NEW.storage_condition IS DISTINCT FROM OLD.storage_condition THEN changed := array_append(changed, 'storage_condition'); END IF;
    NEW.version := OLD.version + 1;
    NEW.updated_at := now();
    INSERT INTO public.donation_events
        (donation_id, actor_user_id, event_type, previous_status, new_status, changed_fields, reason)
    VALUES (
        OLD.id, auth.uid(),
        CASE WHEN NEW.donation_status IS DISTINCT FROM OLD.donation_status
             THEN CASE NEW.donation_status
                    WHEN 'available' THEN 'published'
                    WHEN 'cancelled' THEN 'cancelled'
                    WHEN 'closed' THEN 'closed'
                    WHEN 'pending_review' THEN 'safety_review_required'
                    ELSE 'allocation_changed'
                  END
             ELSE 'updated' END,
        OLD.donation_status, NEW.donation_status, changed,
        current_setting('foodbridge.event_reason', true)
    );
    RETURN NEW;
END
$$;
CREATE TRIGGER donations_bump_version_audit
    BEFORE UPDATE ON public.donations
    FOR EACH ROW EXECUTE FUNCTION public.bump_donation_version_and_audit();

CREATE FUNCTION public.audit_donation_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    INSERT INTO public.donation_events
        (donation_id, actor_user_id, event_type, new_status, changed_fields)
    VALUES (NEW.id, auth.uid(), 'created', NEW.donation_status,
            ARRAY['food_name', 'food_category', 'available_quantity_kg', 'allocation_mode']);
    RETURN NEW;
END
$$;
CREATE TRIGGER donations_created_audit
    AFTER INSERT ON public.donations
    FOR EACH ROW EXECUTE FUNCTION public.audit_donation_created();

CREATE FUNCTION public.require_safety_reassessment_after_donation_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE latest_id uuid;
BEGIN
    IF NEW.food_category IS DISTINCT FROM OLD.food_category
       OR NEW.food_description IS DISTINCT FROM OLD.food_description
       OR NEW.preparation_date IS DISTINCT FROM OLD.preparation_date
       OR NEW.preparation_time IS DISTINCT FROM OLD.preparation_time
       OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date
       OR NEW.safe_consumption_deadline IS DISTINCT FROM OLD.safe_consumption_deadline
       OR NEW.food_condition IS DISTINCT FROM OLD.food_condition
       OR NEW.storage_condition IS DISTINCT FROM OLD.storage_condition THEN
        SELECT id INTO latest_id FROM public.food_safety_assessments
         WHERE donation_id = NEW.id ORDER BY assessed_at DESC, id DESC LIMIT 1;
        INSERT INTO public.food_safety_assessments (
            donation_id, rule_version, assessment_method, outcome, evidence,
            reason_codes, decision_reason, assessor_user_id, supersedes_assessment_id
        ) VALUES (
            NEW.id, 'no-approved-rule', 'submission', 'human_review',
            jsonb_build_object('changed_fields', ARRAY[
                'food_category', 'food_description', 'preparation_date', 'preparation_time',
                'expiry_date', 'safe_consumption_deadline', 'food_condition', 'storage_condition'
            ]), ARRAY['donation_safety_facts_changed'],
            'Safety review required after safety-relevant donation edits.', auth.uid(), latest_id
        );
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER donations_safety_reassessment
    AFTER UPDATE ON public.donations
    FOR EACH ROW EXECUTE FUNCTION public.require_safety_reassessment_after_donation_edit();

CREATE FUNCTION public.bump_requirement_updated_at()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    NEW.updated_at := now();
    IF NEW.requirement_status IS DISTINCT FROM OLD.requirement_status THEN
        NEW.closed_at := CASE WHEN NEW.requirement_status = 'closed' THEN now() ELSE NULL END;
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER requirements_bump_updated_at
    BEFORE UPDATE ON public.food_requirements
    FOR EACH ROW EXECUTE FUNCTION public.bump_requirement_updated_at();

CREATE FUNCTION public.publish_donation(p_donation_id uuid)
RETURNS public.donations LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE d public.donations;
BEGIN
    SELECT * INTO d FROM public.donations WHERE id = p_donation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    IF NOT public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
       OR NOT public.has_verified_organization_capability(d.donor_organization_id, 'donor') THEN
        RAISE EXCEPTION 'donor_permission_required' USING ERRCODE = '42501';
    END IF;
    IF d.donation_status NOT IN ('draft', 'pending_review') THEN
        RAISE EXCEPTION 'donation_state_conflict' USING ERRCODE = '55000';
    END IF;
    IF d.safe_consumption_deadline <= now() OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date THEN
        RAISE EXCEPTION 'donation_expired' USING ERRCODE = '22023';
    END IF;
    IF d.food_condition IN ('unsafe', 'spoiled') THEN
        RAISE EXCEPTION 'confirmed_unsafe_food_cannot_be_published' USING ERRCODE = '22023';
    END IF;
    IF NOT public.is_donation_safety_passed(p_donation_id) THEN
        RAISE EXCEPTION 'safety_review_required' USING ERRCODE = '55000';
    END IF;
    UPDATE public.donations SET donation_status = 'available'
     WHERE id = p_donation_id RETURNING * INTO d;
    RETURN d;
END
$$;

CREATE FUNCTION public.cancel_donation(p_donation_id uuid, p_reason text)
RETURNS public.donations LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE d public.donations;
BEGIN
    SELECT * INTO d FROM public.donations WHERE id = p_donation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    IF NOT public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator']) THEN
        RAISE EXCEPTION 'donor_permission_required' USING ERRCODE = '42501';
    END IF;
    IF length(btrim(COALESCE(p_reason, ''))) = 0 OR length(p_reason) > 4000 THEN
        RAISE EXCEPTION 'cancellation_reason_required' USING ERRCODE = '22023';
    END IF;
    IF d.donation_status IN ('cancelled', 'closed', 'allocated') OR EXISTS (
        SELECT 1 FROM public.donation_allocations a
         WHERE a.donation_id = p_donation_id
           AND a.allocation_status IN ('reserved', 'confirmed')
    ) THEN
        RAISE EXCEPTION 'donation_has_active_allocation_or_is_terminal' USING ERRCODE = '55000';
    END IF;
    PERFORM set_config('foodbridge.event_reason', p_reason, true);
    UPDATE public.donations SET donation_status = 'cancelled', cancelled_at = now()
     WHERE id = p_donation_id RETURNING * INTO d;
    PERFORM set_config('foodbridge.event_reason', '', true);
    RETURN d;
END
$$;

CREATE FUNCTION public.change_donation_quantity(p_donation_id uuid, p_quantity_kg numeric)
RETURNS public.donations LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE d public.donations;
BEGIN
    SELECT * INTO d FROM public.donations WHERE id = p_donation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    IF NOT public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator']) THEN
        RAISE EXCEPTION 'donor_permission_required' USING ERRCODE = '42501';
    END IF;
    IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
        RAISE EXCEPTION 'positive_quantity_required' USING ERRCODE = '22023';
    END IF;
    IF d.donation_status NOT IN ('draft', 'pending_review', 'available')
       OR EXISTS (SELECT 1 FROM public.donation_allocations a WHERE a.donation_id = d.id) THEN
        RAISE EXCEPTION 'quantity_locked_after_allocation_or_state_change' USING ERRCODE = '55000';
    END IF;
    UPDATE public.donations SET available_quantity_kg = p_quantity_kg,
           remaining_quantity_kg = p_quantity_kg
     WHERE id = d.id RETURNING * INTO d;
    RETURN d;
END
$$;

CREATE FUNCTION public.close_food_requirement(p_requirement_id uuid)
RETURNS public.food_requirements LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE r public.food_requirements;
BEGIN
    SELECT * INTO r FROM public.food_requirements WHERE id = p_requirement_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'requirement_not_found' USING ERRCODE = 'P0002'; END IF;
    IF NOT public.has_organization_role(r.recipient_organization_id, ARRAY['owner', 'admin', 'operator']) THEN
        RAISE EXCEPTION 'recipient_permission_required' USING ERRCODE = '42501';
    END IF;
    IF r.requirement_status <> 'open' THEN
        RAISE EXCEPTION 'requirement_state_conflict' USING ERRCODE = '55000';
    END IF;
    UPDATE public.food_requirements SET requirement_status = 'closed'
     WHERE id = p_requirement_id RETURNING * INTO r;
    RETURN r;
END
$$;

CREATE FUNCTION public.review_food_safety_assessment(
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
    IF jsonb_typeof(p_evidence) <> 'object' OR jsonb_object_length(p_evidence) = 0 THEN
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

CREATE FUNCTION public.create_allocation_eligibility_snapshot(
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
    SELECT * INTO d FROM public.donations WHERE id = p_donation_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO private_row FROM public.donation_private_details WHERE donation_id = p_donation_id;
    SELECT * INTO candidate FROM public.organizations WHERE id = p_candidate_organization_id AND deleted_at IS NULL;
    SELECT * INTO latest_assessment FROM public.food_safety_assessments
     WHERE donation_id = p_donation_id ORDER BY assessed_at DESC, id DESC LIMIT 1;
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
    -- No route provider or approved category/storage/transport policy is
    -- configured. Distance remains informational and never makes this eligible.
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

CREATE FUNCTION public.review_allocation_eligibility(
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
    IF jsonb_typeof(p_suitability_evidence) <> 'object' OR jsonb_object_length(p_suitability_evidence) = 0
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

CREATE FUNCTION public.create_allocation_from_eligibility(
    p_eligibility_result_id uuid,
    p_quantity_kg numeric
)
RETURNS public.donation_allocations LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    result_row public.allocation_eligibility_results;
    review_row public.allocation_eligibility_reviews;
    d public.donations;
    latest_assessment public.food_safety_assessments;
    private_row public.donation_private_details;
    candidate public.organizations;
    active_exclusive boolean;
    created public.donation_allocations;
BEGIN
    SELECT * INTO result_row FROM public.allocation_eligibility_results
     WHERE id = p_eligibility_result_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'eligibility_result_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO d FROM public.donations WHERE id = result_row.donation_id FOR UPDATE;
    IF NOT public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
       OR NOT public.has_verified_organization_capability(d.donor_organization_id, 'donor') THEN
        RAISE EXCEPTION 'donor_permission_required' USING ERRCODE = '42501';
    END IF;
    IF result_row.result_status <> 'review_required' OR result_row.donation_version <> d.version THEN
        RAISE EXCEPTION 'eligibility_snapshot_stale_or_mismatched' USING ERRCODE = '55000';
    END IF;
    IF d.donation_status NOT IN ('available', 'partially_allocated')
       OR d.safe_consumption_deadline <= now() OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date
       OR d.food_condition IN ('unsafe', 'spoiled')
       OR NOT public.is_donation_safety_passed(d.id)
       OR NOT public.is_organization_capability_verified(result_row.candidate_organization_id, 'recipient')
       OR public.is_organization_restricted(result_row.candidate_organization_id) THEN
        RAISE EXCEPTION 'allocation_hard_gate_failed' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO latest_assessment FROM public.food_safety_assessments
     WHERE donation_id = d.id ORDER BY assessed_at DESC, id DESC LIMIT 1;
    IF latest_assessment.id IS DISTINCT FROM result_row.safety_assessment_id
       OR latest_assessment.outcome <> 'passed' THEN
        RAISE EXCEPTION 'safety_assessment_changed' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO review_row FROM public.allocation_eligibility_reviews
     WHERE eligibility_result_id = result_row.id ORDER BY decided_at DESC, id DESC LIMIT 1;
    IF review_row.id IS NULL OR review_row.decision <> 'approved'
       OR review_row.reviewer_user_id = auth.uid() THEN
        RAISE EXCEPTION 'independent_logistics_review_required' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO private_row FROM public.donation_private_details WHERE donation_id = d.id;
    SELECT * INTO candidate FROM public.organizations WHERE id = result_row.candidate_organization_id;
    IF private_row.pickup_point IS NULL OR candidate.location IS NULL
       OR private_row.pickup_point IS DISTINCT FROM result_row.donation_point_snapshot
       OR candidate.location IS DISTINCT FROM result_row.recipient_point_snapshot THEN
        RAISE EXCEPTION 'eligibility_location_snapshot_stale' USING ERRCODE = '55000';
    END IF;
    IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 OR p_quantity_kg > d.remaining_quantity_kg THEN
        RAISE EXCEPTION 'invalid_or_insufficient_allocation_quantity' USING ERRCODE = '22023';
    END IF;
    IF d.allocation_mode = 'exclusive' THEN
        SELECT EXISTS (SELECT 1 FROM public.donation_allocations a
                        WHERE a.donation_id = d.id
                          AND a.allocation_status IN ('reserved', 'confirmed')) INTO active_exclusive;
        IF active_exclusive OR p_quantity_kg <> d.remaining_quantity_kg THEN
            RAISE EXCEPTION 'exclusive_allocation_requires_one_full_claim' USING ERRCODE = '55000';
        END IF;
    END IF;
    INSERT INTO public.donation_allocations (
        donation_id, recipient_organization_id, eligibility_result_id,
        eligibility_review_id, allocation_mode, allocated_quantity_kg,
        allocation_status, created_by_user_id
    ) VALUES (
        d.id, result_row.candidate_organization_id, result_row.id,
        review_row.id, d.allocation_mode, p_quantity_kg,
        'reserved', auth.uid()
    ) RETURNING * INTO created;
    UPDATE public.donations
       SET remaining_quantity_kg = remaining_quantity_kg - p_quantity_kg,
           donation_status = CASE WHEN remaining_quantity_kg - p_quantity_kg = 0
                                  THEN 'allocated' ELSE 'partially_allocated' END
     WHERE id = d.id;
    INSERT INTO public.donation_allocation_events
        (allocation_id, actor_user_id, event_type, previous_status, new_status, quantity_delta_kg)
    VALUES (created.id, auth.uid(), 'reserved', NULL, 'reserved', -p_quantity_kg);
    INSERT INTO public.tracking_records (allocation_id, current_status)
    VALUES (created.id, 'Donation Accepted');
    INSERT INTO public.tracking_events
        (tracking_record_id, previous_status, new_status, actor_user_id)
    SELECT id, NULL, 'Donation Accepted', auth.uid()
      FROM public.tracking_records WHERE allocation_id = created.id;
    RETURN created;
END
$$;

CREATE FUNCTION public.accept_donation_request(
    p_request_id uuid,
    p_eligibility_result_id uuid
)
RETURNS public.donation_allocations LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    req public.donation_requests;
    d public.donations;
    result_row public.allocation_eligibility_results;
    review_row public.allocation_eligibility_reviews;
    private_row public.donation_private_details;
    candidate public.organizations;
    latest_assessment public.food_safety_assessments;
    active_exclusive boolean;
    created public.donation_allocations;
BEGIN
    SELECT * INTO req FROM public.donation_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO d FROM public.donations WHERE id = req.donation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    IF req.request_status <> 'pending' THEN RAISE EXCEPTION 'request_state_conflict' USING ERRCODE = '55000'; END IF;
    IF NOT public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
       OR NOT public.has_verified_organization_capability(d.donor_organization_id, 'donor') THEN
        RAISE EXCEPTION 'donor_permission_required' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_organization_capability_verified(req.requesting_organization_id, 'recipient')
       OR public.is_organization_restricted(req.requesting_organization_id) THEN
        RAISE EXCEPTION 'recipient_not_eligible' USING ERRCODE = '55000';
    END IF;
    IF d.donation_status NOT IN ('available', 'partially_allocated')
       OR d.safe_consumption_deadline <= now() OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date
       OR d.food_condition IN ('unsafe', 'spoiled')
       OR NOT public.is_donation_safety_passed(d.id) THEN
        RAISE EXCEPTION 'donation_not_currently_eligible' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO result_row FROM public.allocation_eligibility_results
     WHERE id = p_eligibility_result_id AND donation_id = d.id
       AND candidate_organization_id = req.requesting_organization_id;
    IF NOT FOUND OR result_row.result_status <> 'review_required'
       OR result_row.donation_version <> d.version THEN
        RAISE EXCEPTION 'eligibility_snapshot_stale_or_mismatched' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO review_row FROM public.allocation_eligibility_reviews
     WHERE eligibility_result_id = result_row.id ORDER BY decided_at DESC, id DESC LIMIT 1;
    IF review_row.id IS NULL OR review_row.decision <> 'approved'
       OR review_row.reviewer_user_id = auth.uid() THEN
        RAISE EXCEPTION 'logistics_review_required' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO latest_assessment FROM public.food_safety_assessments
     WHERE donation_id = d.id ORDER BY assessed_at DESC, id DESC LIMIT 1;
    IF latest_assessment.id IS DISTINCT FROM result_row.safety_assessment_id
       OR latest_assessment.outcome <> 'passed' THEN
        RAISE EXCEPTION 'safety_assessment_changed' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO private_row FROM public.donation_private_details WHERE donation_id = d.id;
    SELECT * INTO candidate FROM public.organizations WHERE id = req.requesting_organization_id;
    IF private_row.pickup_point IS NULL OR candidate.location IS NULL
       OR private_row.pickup_point IS DISTINCT FROM result_row.donation_point_snapshot
       OR candidate.location IS DISTINCT FROM result_row.recipient_point_snapshot THEN
        RAISE EXCEPTION 'eligibility_location_snapshot_stale' USING ERRCODE = '55000';
    END IF;
    IF req.requested_quantity_kg > d.remaining_quantity_kg THEN
        RAISE EXCEPTION 'insufficient_remaining_quantity' USING ERRCODE = '55000';
    END IF;
    IF d.allocation_mode = 'exclusive' THEN
        SELECT EXISTS (SELECT 1 FROM public.donation_allocations a
                        WHERE a.donation_id = d.id
                          AND a.allocation_status IN ('reserved', 'confirmed')) INTO active_exclusive;
        IF active_exclusive OR req.requested_quantity_kg <> d.remaining_quantity_kg THEN
            RAISE EXCEPTION 'exclusive_allocation_requires_one_full_claim' USING ERRCODE = '55000';
        END IF;
    END IF;
    INSERT INTO public.donation_allocations (
        donation_id, recipient_organization_id, request_id, eligibility_result_id,
        eligibility_review_id, allocation_mode, allocated_quantity_kg,
        allocation_status, created_by_user_id
    ) VALUES (
        d.id, req.requesting_organization_id, req.id, result_row.id, review_row.id,
        d.allocation_mode, req.requested_quantity_kg, 'reserved', auth.uid()
    ) RETURNING * INTO created;
    UPDATE public.donations
       SET remaining_quantity_kg = remaining_quantity_kg - req.requested_quantity_kg,
           donation_status = CASE WHEN remaining_quantity_kg - req.requested_quantity_kg = 0
                                  THEN 'allocated' ELSE 'partially_allocated' END
     WHERE id = d.id;
    UPDATE public.donation_requests SET request_status = 'accepted',
           responded_by_user_id = auth.uid(), responded_at = now(), updated_at = now()
     WHERE id = req.id;
    INSERT INTO public.donation_request_events
        (request_id, actor_user_id, event_type, previous_status, new_status)
    VALUES (req.id, auth.uid(), 'accepted', 'pending', 'accepted');
    INSERT INTO public.donation_allocation_events
        (allocation_id, actor_user_id, event_type, previous_status, new_status, quantity_delta_kg)
    VALUES (created.id, auth.uid(), 'reserved', NULL, 'reserved', -created.allocated_quantity_kg);
    INSERT INTO public.tracking_records (allocation_id, current_status)
    VALUES (created.id, 'Donation Accepted');
    INSERT INTO public.tracking_events
        (tracking_record_id, previous_status, new_status, actor_user_id)
    SELECT id, NULL, 'Donation Accepted', auth.uid()
      FROM public.tracking_records WHERE allocation_id = created.id;
    RETURN created;
END
$$;

CREATE FUNCTION public.respond_to_donation_request(
    p_request_id uuid,
    p_decision text,
    p_notes text DEFAULT NULL
)
RETURNS public.donation_requests LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE req public.donation_requests; d public.donations;
BEGIN
    IF p_decision <> 'rejected' THEN
        RAISE EXCEPTION 'use_accept_donation_request_for_acceptance' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO req FROM public.donation_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO d FROM public.donations WHERE id = req.donation_id;
    IF req.request_status <> 'pending' THEN RAISE EXCEPTION 'request_state_conflict' USING ERRCODE = '55000'; END IF;
    IF NOT public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator']) THEN
        RAISE EXCEPTION 'donor_permission_required' USING ERRCODE = '42501';
    END IF;
    UPDATE public.donation_requests SET request_status = 'rejected',
           responded_by_user_id = auth.uid(), responded_at = now(), response_notes = p_notes,
           updated_at = now()
     WHERE id = p_request_id RETURNING * INTO req;
    INSERT INTO public.donation_request_events
        (request_id, actor_user_id, event_type, previous_status, new_status, reason)
    VALUES (req.id, auth.uid(), 'rejected', 'pending', 'rejected', p_notes);
    RETURN req;
END
$$;

CREATE FUNCTION public.cancel_donation_request(p_request_id uuid, p_reason text)
RETURNS public.donation_requests LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE req public.donation_requests;
BEGIN
    SELECT * INTO req FROM public.donation_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found' USING ERRCODE = 'P0002'; END IF;
    IF NOT public.has_organization_role(req.requesting_organization_id, ARRAY['owner', 'admin', 'operator']) THEN
        RAISE EXCEPTION 'requesting_organization_permission_required' USING ERRCODE = '42501';
    END IF;
    IF req.request_status <> 'pending' THEN
        RAISE EXCEPTION 'only_pending_requests_can_be_cancelled' USING ERRCODE = '55000';
    END IF;
    IF length(btrim(COALESCE(p_reason, ''))) = 0 OR length(p_reason) > 4000 THEN
        RAISE EXCEPTION 'cancellation_reason_required' USING ERRCODE = '22023';
    END IF;
    UPDATE public.donation_requests SET request_status = 'cancelled',
           responded_by_user_id = auth.uid(), responded_at = now(), response_notes = p_reason,
           updated_at = now()
     WHERE id = p_request_id RETURNING * INTO req;
    INSERT INTO public.donation_request_events
        (request_id, actor_user_id, event_type, previous_status, new_status, reason)
    VALUES (req.id, auth.uid(), 'cancelled', 'pending', 'cancelled', p_reason);
    RETURN req;
END
$$;

CREATE FUNCTION public.confirm_allocation(p_allocation_id uuid)
RETURNS public.donation_allocations LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE a public.donation_allocations; d public.donations; r public.allocation_eligibility_reviews;
DECLARE result_row public.allocation_eligibility_results;
DECLARE latest_assessment public.food_safety_assessments;
DECLARE latest_review public.allocation_eligibility_reviews;
DECLARE private_row public.donation_private_details; candidate public.organizations;
BEGIN
    SELECT * INTO a FROM public.donation_allocations WHERE id = p_allocation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'allocation_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO d FROM public.donations WHERE id = a.donation_id FOR UPDATE;
    IF NOT (public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
         OR public.has_organization_role(a.recipient_organization_id, ARRAY['owner', 'admin', 'operator'])) THEN
        RAISE EXCEPTION 'allocation_participant_permission_required' USING ERRCODE = '42501';
    END IF;
    IF a.allocation_status <> 'reserved' THEN RAISE EXCEPTION 'allocation_state_conflict' USING ERRCODE = '55000'; END IF;
    IF NOT public.is_donation_safety_passed(d.id) OR d.safe_consumption_deadline <= now()
       OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date OR d.food_condition IN ('unsafe', 'spoiled')
       OR public.is_organization_restricted(a.recipient_organization_id)
       OR NOT public.is_organization_capability_verified(a.recipient_organization_id, 'recipient') THEN
        RAISE EXCEPTION 'allocation_no_longer_eligible' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO r FROM public.allocation_eligibility_reviews
     WHERE id = a.eligibility_review_id;
    SELECT * INTO latest_review FROM public.allocation_eligibility_reviews
     WHERE eligibility_result_id = a.eligibility_result_id
     ORDER BY decided_at DESC, id DESC LIMIT 1;
    IF r.id IS NULL OR r.decision <> 'approved' OR latest_review.id IS DISTINCT FROM r.id
       OR r.reviewer_user_id = auth.uid() OR latest_review.reviewer_user_id = auth.uid() THEN
        RAISE EXCEPTION 'logistics_review_required' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO result_row FROM public.allocation_eligibility_results
     WHERE id = a.eligibility_result_id;
    IF result_row.id IS NULL OR result_row.result_status <> 'review_required'
       OR result_row.donation_version IS DISTINCT FROM d.version THEN
        RAISE EXCEPTION 'allocation_evidence_stale' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO latest_assessment FROM public.food_safety_assessments
     WHERE donation_id = d.id ORDER BY assessed_at DESC, id DESC LIMIT 1;
    SELECT * INTO private_row FROM public.donation_private_details WHERE donation_id = d.id;
    SELECT * INTO candidate FROM public.organizations WHERE id = a.recipient_organization_id;
    IF latest_assessment.id IS DISTINCT FROM result_row.safety_assessment_id
       OR latest_assessment.outcome <> 'passed'
       OR private_row.pickup_point IS NULL OR candidate.location IS NULL
       OR private_row.pickup_point IS DISTINCT FROM result_row.donation_point_snapshot
       OR candidate.location IS DISTINCT FROM result_row.recipient_point_snapshot THEN
        RAISE EXCEPTION 'allocation_evidence_stale' USING ERRCODE = '55000';
    END IF;
    UPDATE public.donation_allocations SET allocation_status = 'confirmed', confirmed_at = now(),
           updated_at = now(), version = version + 1
     WHERE id = p_allocation_id RETURNING * INTO a;
    INSERT INTO public.donation_allocation_events
        (allocation_id, actor_user_id, event_type, previous_status, new_status)
    VALUES (a.id, auth.uid(), 'confirmed', 'reserved', 'confirmed');
    RETURN a;
END
$$;

CREATE FUNCTION public.release_allocation(p_allocation_id uuid, p_reason text)
RETURNS public.donation_allocations LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE a public.donation_allocations; d public.donations; t public.tracking_records;
DECLARE previous_allocation_status text;
BEGIN
    SELECT * INTO a FROM public.donation_allocations WHERE id = p_allocation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'allocation_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO d FROM public.donations WHERE id = a.donation_id FOR UPDATE;
    IF NOT (public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
         OR public.has_organization_role(a.recipient_organization_id, ARRAY['owner', 'admin', 'operator'])) THEN
        RAISE EXCEPTION 'allocation_participant_permission_required' USING ERRCODE = '42501';
    END IF;
    IF a.allocation_status NOT IN ('reserved', 'confirmed') THEN
        RAISE EXCEPTION 'allocation_state_conflict' USING ERRCODE = '55000';
    END IF;
    previous_allocation_status := a.allocation_status;
    IF length(btrim(COALESCE(p_reason, ''))) = 0 OR length(p_reason) > 4000 THEN
        RAISE EXCEPTION 'release_reason_required' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO t FROM public.tracking_records WHERE allocation_id = a.id FOR UPDATE;
    IF t.current_status <> 'Donation Accepted' THEN
        RAISE EXCEPTION 'allocation_cannot_be_released_after_handoff_started' USING ERRCODE = '55000';
    END IF;
    UPDATE public.donation_allocations SET allocation_status = 'released', released_at = now(),
           updated_at = now(), version = version + 1
     WHERE id = a.id RETURNING * INTO a;
    UPDATE public.donations SET remaining_quantity_kg = remaining_quantity_kg + a.allocated_quantity_kg,
           donation_status = CASE
               WHEN d.donation_status IN ('cancelled', 'closed') THEN d.donation_status
               WHEN d.safe_consumption_deadline <= now()
                 OR d.expiry_date < (now() AT TIME ZONE 'UTC')::date THEN 'closed'
               WHEN EXISTS (
                   SELECT 1 FROM public.donation_allocations other
                    WHERE other.donation_id = d.id
                      AND other.id <> a.id AND other.allocation_status IN ('reserved', 'confirmed')
               ) THEN 'partially_allocated'
               ELSE 'available'
           END
     WHERE id = d.id AND remaining_quantity_kg + a.allocated_quantity_kg <= available_quantity_kg;
    IF NOT FOUND THEN RAISE EXCEPTION 'quantity_release_invariant_failed' USING ERRCODE = '23514'; END IF;
    INSERT INTO public.donation_allocation_events
        (allocation_id, actor_user_id, event_type, previous_status, new_status, quantity_delta_kg, reason)
    VALUES (a.id, auth.uid(), 'released', previous_allocation_status, 'released', a.allocated_quantity_kg, p_reason);
    RETURN a;
END
$$;

CREATE FUNCTION public.advance_tracking(
    p_allocation_id uuid,
    p_next_status text,
    p_notes text,
    p_volunteer_name text,
    p_volunteer_phone text,
    p_proof_media_id uuid
)
RETURNS public.tracking_records LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE a public.donation_allocations; d public.donations; t public.tracking_records;
DECLARE expected_status text;
DECLARE prev_status text;
BEGIN
    SELECT * INTO a FROM public.donation_allocations WHERE id = p_allocation_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'allocation_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO d FROM public.donations WHERE id = a.donation_id FOR UPDATE;
    IF NOT (public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
         OR public.has_organization_role(a.recipient_organization_id, ARRAY['owner', 'admin', 'operator'])) THEN
        RAISE EXCEPTION 'tracking_participant_permission_required' USING ERRCODE = '42501';
    END IF;
    IF a.allocation_status <> 'confirmed' THEN
        RAISE EXCEPTION 'allocation_must_be_confirmed_before_tracking' USING ERRCODE = '55000';
    END IF;
    SELECT * INTO t FROM public.tracking_records WHERE allocation_id = a.id FOR UPDATE;
    prev_status := t.current_status;
    expected_status := CASE t.current_status
        WHEN 'Donation Accepted' THEN 'Pickup Scheduled'
        WHEN 'Pickup Scheduled' THEN 'Food Collected'
        WHEN 'Food Collected' THEN 'Food Delivered'
        WHEN 'Food Delivered' THEN 'Donation Completed'
        ELSE NULL END;
    IF expected_status IS NULL OR p_next_status <> expected_status THEN
        RAISE EXCEPTION 'invalid_tracking_transition' USING ERRCODE = '55000';
    END IF;
    IF p_proof_media_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.media m WHERE m.id = p_proof_media_id
          AND m.allocation_id = a.id AND m.lifecycle_status = 'active'
          AND m.content_validation_status = 'validated'
          AND m.scan_status = 'clean'
    ) THEN
        RAISE EXCEPTION 'tracking_proof_not_authorized_or_clean' USING ERRCODE = '42501';
    END IF;
    UPDATE public.tracking_records SET current_status = p_next_status,
           updated_at = now(), version = version + 1
     WHERE id = t.id RETURNING * INTO t;
    INSERT INTO public.tracking_events (
        tracking_record_id, previous_status, new_status, actor_user_id,
        notes, volunteer_name, volunteer_phone, proof_media_id
    ) VALUES (
        t.id, prev_status, p_next_status, auth.uid(),
        p_notes, p_volunteer_name, p_volunteer_phone, p_proof_media_id
    );
    IF p_next_status = 'Donation Completed' THEN
        UPDATE public.donation_allocations SET allocation_status = 'completed',
               completed_at = now(), updated_at = now(), version = version + 1
         WHERE id = a.id;
        INSERT INTO public.donation_allocation_events
            (allocation_id, actor_user_id, event_type, previous_status, new_status)
        VALUES (a.id, auth.uid(), 'completed', a.allocation_status, 'completed');
        IF d.remaining_quantity_kg = 0 AND NOT EXISTS (
            SELECT 1 FROM public.donation_allocations other
             WHERE other.donation_id = d.id AND other.id <> a.id
               AND other.allocation_status IN ('reserved', 'confirmed')
        ) THEN
            UPDATE public.donations SET donation_status = 'closed' WHERE id = d.id;
        END IF;
    END IF;
    RETURN t;
END
$$;

CREATE FUNCTION public.verify_media_upload(
    p_media_id uuid,
    p_byte_length bigint,
    p_checksum_sha256 text,
    p_image_width integer,
    p_image_height integer
)
RETURNS public.media LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE m public.media;
BEGIN
    IF current_setting('foodbridge.api_context', true) <> 'server' THEN
        RAISE EXCEPTION 'server_media_validation_required' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO m FROM public.media WHERE id = p_media_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'media_not_found' USING ERRCODE = 'P0002'; END IF;
    IF m.uploaded_by_user_id <> auth.uid()
       OR NOT public.has_organization_role(m.owner_organization_id, ARRAY['owner', 'admin', 'operator']) THEN
        RAISE EXCEPTION 'media_owner_permission_required' USING ERRCODE = '42501';
    END IF;
    IF m.lifecycle_status <> 'pending_upload' OR p_byte_length < 1
       OR p_checksum_sha256 !~ '^[0-9a-f]{64}$'
       OR p_image_width < 1 OR p_image_height < 1 THEN
        RAISE EXCEPTION 'media_validation_failed' USING ERRCODE = '22023';
    END IF;
    UPDATE public.media SET detected_content_type = 'image/jpeg',
           byte_length = p_byte_length, checksum_sha256 = p_checksum_sha256,
           image_width = p_image_width, image_height = p_image_height,
           content_validation_status = 'validated',
           lifecycle_status = 'active', verified_at = now()
     WHERE id = p_media_id RETURNING * INTO m;
    INSERT INTO public.media_events (media_id, actor_user_id, event_type)
    VALUES (m.id, auth.uid(), 'validated');
    RETURN m;
END
$$;

CREATE FUNCTION public.withdraw_media(p_media_id uuid, p_reason text)
RETURNS public.media LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE m public.media;
BEGIN
    SELECT * INTO m FROM public.media WHERE id = p_media_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'media_not_found' USING ERRCODE = 'P0002'; END IF;
    IF NOT public.has_organization_role(m.owner_organization_id, ARRAY['owner', 'admin', 'operator']) THEN
        RAISE EXCEPTION 'media_owner_permission_required' USING ERRCODE = '42501';
    END IF;
    IF m.lifecycle_status <> 'active' OR length(btrim(COALESCE(p_reason, ''))) = 0
       OR length(p_reason) > 4000 THEN
        RAISE EXCEPTION 'media_withdrawal_invalid' USING ERRCODE = '55000';
    END IF;
    UPDATE public.media SET lifecycle_status = 'withdrawn', withdrawn_at = now()
     WHERE id = p_media_id RETURNING * INTO m;
    INSERT INTO public.media_events (media_id, actor_user_id, event_type, reason)
    VALUES (m.id, auth.uid(), 'withdrawn', p_reason);
    RETURN m;
END
$$;

ALTER TABLE public.food_safety_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_private_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_safety_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_request_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.allocation_eligibility_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.allocation_eligibility_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donation_allocation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracking_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_safety_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foodbridge_storage_config ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.is_organization_capability_verified(p_organization_id uuid, p_capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.organizations o
          JOIN public.organization_capabilities c
            ON c.organization_id = o.id AND c.capability = p_capability
         WHERE o.id = p_organization_id
           AND o.deleted_at IS NULL
           AND c.is_enabled
           AND (SELECT v.status FROM public.organization_verifications v
                 WHERE v.organization_id = c.organization_id
                   AND v.capability = c.capability
                 ORDER BY v.submitted_at DESC, v.id DESC LIMIT 1) = 'approved'
    )
$$;

CREATE FUNCTION public.has_verified_organization_capability(p_organization_id uuid, p_capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.organization_memberships m
          JOIN public.organization_capabilities c
            ON c.organization_id = m.organization_id AND c.capability = p_capability
         WHERE m.organization_id = p_organization_id
           AND m.user_id = auth.uid()
           AND m.membership_status = 'active'
           AND c.is_enabled
           AND EXISTS (
               SELECT 1 FROM public.organization_verifications v
                WHERE v.organization_id = c.organization_id
                  AND v.capability = c.capability
                ORDER BY v.submitted_at DESC, v.id DESC LIMIT 1
           )
           AND (SELECT v.status FROM public.organization_verifications v
                 WHERE v.organization_id = c.organization_id
                   AND v.capability = c.capability
                 ORDER BY v.submitted_at DESC, v.id DESC LIMIT 1) = 'approved'
    )
$$;

CREATE FUNCTION public.has_any_verified_organization_capability(p_capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.organization_memberships m
          JOIN public.organization_capabilities c
            ON c.organization_id = m.organization_id AND c.capability = p_capability
         WHERE m.user_id = auth.uid()
           AND m.membership_status = 'active'
           AND c.is_enabled
           AND (SELECT v.status FROM public.organization_verifications v
                 WHERE v.organization_id = c.organization_id
                   AND v.capability = c.capability
                 ORDER BY v.submitted_at DESC, v.id DESC LIMIT 1) = 'approved'
    )
$$;

CREATE FUNCTION public.is_donation_safety_passed(p_donation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT COALESCE((
        SELECT a.outcome = 'passed'
           AND a.food_safety_rule_id IS NOT NULL
           AND r.rule_status = 'active'
           AND r.effective_at <= now()
           AND (r.expires_at IS NULL OR r.expires_at > now())
          FROM public.food_safety_assessments a
          JOIN public.food_safety_rules r ON r.id = a.food_safety_rule_id
         WHERE a.donation_id = p_donation_id
         ORDER BY a.assessed_at DESC, a.id DESC
         LIMIT 1
    ), false)
$$;

CREATE FUNCTION public.is_organization_restricted(p_organization_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT COALESCE((
        SELECT r.review_status = 'restricted'
          FROM public.organization_safety_reviews r
         WHERE r.organization_id = p_organization_id
         ORDER BY r.created_at DESC, r.id DESC LIMIT 1
    ), false)
$$;

CREATE FUNCTION public.can_read_donation_private(p_donation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.donations d
         WHERE d.id = p_donation_id
           AND public.has_active_organization_membership(d.donor_organization_id)
    ) OR EXISTS (
        SELECT 1
          FROM public.donation_allocations a
         WHERE a.donation_id = p_donation_id
           AND a.allocation_status IN ('reserved', 'confirmed', 'completed')
           AND public.has_active_organization_membership(a.recipient_organization_id)
    )
$$;

CREATE FUNCTION public.can_read_request(p_request_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.donation_requests r
         JOIN public.donations d ON d.id = r.donation_id
         WHERE r.id = p_request_id
           AND (public.has_active_organization_membership(r.requesting_organization_id)
             OR public.has_active_organization_membership(d.donor_organization_id))
    )
$$;

CREATE FUNCTION public.can_read_allocation(p_allocation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.donation_allocations a
         JOIN public.donations d ON d.id = a.donation_id
         WHERE a.id = p_allocation_id
           AND (public.has_active_organization_membership(a.recipient_organization_id)
             OR public.has_active_organization_membership(d.donor_organization_id))
    )
$$;

CREATE FUNCTION public.can_access_storage_object(p_bucket_id text, p_object_key text, p_for_upload boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.foodbridge_storage_config c
          JOIN public.media m ON m.bucket_id = c.bucket_id AND m.object_key = p_object_key
         WHERE c.singleton AND c.bucket_id = p_bucket_id
           AND CASE WHEN p_for_upload THEN
                m.uploaded_by_user_id = auth.uid()
                AND m.lifecycle_status = 'pending_upload'
                AND public.has_active_organization_membership(m.owner_organization_id)
                ELSE
                m.lifecycle_status = 'active'
                AND m.content_validation_status = 'validated'
                AND m.scan_status = 'clean'
                AND (public.has_active_organization_membership(m.owner_organization_id)
                  OR (m.donation_id IS NOT NULL AND public.can_read_donation_private(m.donation_id))
                  OR (m.allocation_id IS NOT NULL AND public.can_read_allocation(m.allocation_id))
                  OR public.is_platform_safety_reviewer())
           END
    )
$$;

CREATE FUNCTION public.get_allocation_review_details(p_result_id uuid)
RETURNS TABLE (
    eligibility_result_id uuid,
    donation_latitude double precision,
    donation_longitude double precision,
    recipient_latitude double precision,
    recipient_longitude double precision,
    straight_line_distance_km numeric,
    route_provider text,
    ranking_policy_version text
) LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE r public.allocation_eligibility_results;
BEGIN
    IF NOT public.is_platform_safety_reviewer() THEN
        RAISE EXCEPTION 'platform_safety_reviewer_required' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO r FROM public.allocation_eligibility_results WHERE id = p_result_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'eligibility_result_not_found' USING ERRCODE = 'P0002'; END IF;
    RETURN QUERY SELECT r.id,
        extensions.ST_Y(r.donation_point_snapshot::extensions.geometry),
        extensions.ST_X(r.donation_point_snapshot::extensions.geometry),
        extensions.ST_Y(r.recipient_point_snapshot::extensions.geometry),
        extensions.ST_X(r.recipient_point_snapshot::extensions.geometry),
        r.straight_line_distance_km, r.route_provider, r.ranking_policy_version;
END
$$;

CREATE FUNCTION public.get_food_safety_review_details(p_donation_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE d public.donations; a public.food_safety_assessments;
BEGIN
    IF NOT public.is_platform_safety_reviewer() THEN
        RAISE EXCEPTION 'platform_safety_reviewer_required' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO d FROM public.donations WHERE id = p_donation_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'donation_not_found' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO a FROM public.food_safety_assessments
     WHERE donation_id = p_donation_id ORDER BY assessed_at DESC, id DESC LIMIT 1;
    RETURN jsonb_build_object(
        'donation', jsonb_build_object(
            'id', d.id, 'donor_organization_id', d.donor_organization_id,
            'food_name', d.food_name, 'food_category', d.food_category,
            'food_description', d.food_description,
            'available_quantity_kg', d.available_quantity_kg,
            'remaining_quantity_kg', d.remaining_quantity_kg,
            'preparation_date', d.preparation_date, 'preparation_time', d.preparation_time,
            'expiry_date', d.expiry_date, 'safe_consumption_deadline', d.safe_consumption_deadline,
            'food_condition', d.food_condition, 'storage_condition', d.storage_condition,
            'estimated_people_served', d.estimated_people_served,
            'pickup_location', d.pickup_location,
            'additional_instructions', d.additional_instructions,
            'donation_status', d.donation_status, 'allocation_mode', d.allocation_mode,
            'version', d.version
        ),
        'assessment', CASE WHEN a.id IS NULL THEN NULL ELSE to_jsonb(a) END
    );
END
$$;

CREATE POLICY food_safety_rules_active_read ON public.food_safety_rules
    FOR SELECT TO authenticated USING (rule_status = 'active');
CREATE POLICY donations_scoped_read ON public.donations
    FOR SELECT TO authenticated USING (
        public.has_active_organization_membership(donor_organization_id)
        OR (donation_status IN ('available', 'partially_allocated')
            AND safe_consumption_deadline > now()
            AND expiry_date >= (now() AT TIME ZONE 'UTC')::date
            AND public.is_donation_safety_passed(id)
            AND public.has_any_verified_organization_capability('recipient'))
    );
CREATE POLICY donations_verified_donor_create ON public.donations
    FOR INSERT TO authenticated WITH CHECK (
        donation_status = 'draft' AND remaining_quantity_kg = available_quantity_kg
        AND version = 1 AND cancelled_at IS NULL
        AND public.has_verified_organization_capability(donor_organization_id, 'donor')
    );
CREATE POLICY donations_verified_donor_update ON public.donations
    FOR UPDATE TO authenticated
    USING (donation_status IN ('draft', 'pending_review', 'available', 'partially_allocated')
       AND public.has_organization_role(donor_organization_id, ARRAY['owner', 'admin', 'operator']))
    WITH CHECK (donation_status IN ('draft', 'pending_review', 'available', 'partially_allocated')
       AND public.has_organization_role(donor_organization_id, ARRAY['owner', 'admin', 'operator']));

CREATE POLICY donation_private_party_read ON public.donation_private_details
    FOR SELECT TO authenticated USING (public.can_read_donation_private(donation_id));
CREATE POLICY donation_private_owner_insert ON public.donation_private_details
    FOR INSERT TO authenticated WITH CHECK (EXISTS (
        SELECT 1 FROM public.donations d WHERE d.id = donation_id
          AND public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
    ));
CREATE POLICY donation_private_owner_update ON public.donation_private_details
    FOR UPDATE TO authenticated USING (EXISTS (
        SELECT 1 FROM public.donations d WHERE d.id = donation_id
          AND public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
    )) WITH CHECK (EXISTS (
        SELECT 1 FROM public.donations d WHERE d.id = donation_id
          AND public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator'])
    ));
CREATE POLICY donation_private_events_party_read ON public.donation_private_events
    FOR SELECT TO authenticated USING (public.can_read_donation_private(donation_id));

CREATE POLICY donation_events_party_read ON public.donation_events
    FOR SELECT TO authenticated USING (public.can_read_donation_private(donation_id));
CREATE POLICY requirements_member_read ON public.food_requirements
    FOR SELECT TO authenticated USING (public.has_active_organization_membership(recipient_organization_id));
CREATE POLICY requirements_verified_recipient_create ON public.food_requirements
    FOR INSERT TO authenticated WITH CHECK (
        requirement_status = 'open' AND closed_at IS NULL
        AND public.has_verified_organization_capability(recipient_organization_id, 'recipient')
    );
CREATE POLICY requirements_owner_update ON public.food_requirements
    FOR UPDATE TO authenticated
    USING (requirement_status = 'open'
       AND public.has_organization_role(recipient_organization_id, ARRAY['owner', 'admin', 'operator']))
    WITH CHECK (requirement_status = 'open'
       AND public.has_organization_role(recipient_organization_id, ARRAY['owner', 'admin', 'operator']));

CREATE POLICY safety_assessments_owner_reviewer_read ON public.food_safety_assessments
    FOR SELECT TO authenticated USING (
        public.is_platform_safety_reviewer()
        OR EXISTS (SELECT 1 FROM public.donations d WHERE d.id = donation_id
                   AND public.has_active_organization_membership(d.donor_organization_id))
    );
CREATE POLICY safety_assessments_owner_submission ON public.food_safety_assessments
    FOR INSERT TO authenticated WITH CHECK (
        outcome IN ('human_review', 'rejected')
        AND assessment_method IN ('submission', 'intake')
        AND assessor_user_id = auth.uid() AND food_safety_rule_id IS NULL
        AND ((outcome = 'human_review' AND NOT confirmed_hazard)
             OR (outcome = 'rejected' AND confirmed_hazard AND assessment_method = 'intake'))
        AND EXISTS (SELECT 1 FROM public.donations d WHERE d.id = donation_id
                    AND public.has_organization_role(d.donor_organization_id, ARRAY['owner', 'admin', 'operator']))
    );

CREATE POLICY requests_participant_read ON public.donation_requests
    FOR SELECT TO authenticated USING (public.can_read_request(id));
CREATE POLICY requests_verified_recipient_create ON public.donation_requests
    FOR INSERT TO authenticated WITH CHECK (
        request_status = 'pending' AND responded_at IS NULL AND responded_by_user_id IS NULL
        AND requesting_user_id = auth.uid()
        AND public.has_verified_organization_capability(requesting_organization_id, 'recipient')
        AND NOT public.is_organization_restricted(requesting_organization_id)
        AND EXISTS (SELECT 1 FROM public.donations d WHERE d.id = donation_id
                    AND d.donation_status IN ('available', 'partially_allocated')
                    AND d.safe_consumption_deadline > now()
                    AND d.expiry_date >= (now() AT TIME ZONE 'UTC')::date
                    AND d.remaining_quantity_kg >= requested_quantity_kg
                    AND public.is_donation_safety_passed(d.id))
        AND (requirement_id IS NULL OR EXISTS (
            SELECT 1 FROM public.food_requirements f WHERE f.id = requirement_id
              AND f.recipient_organization_id = requesting_organization_id
              AND f.requirement_status = 'open'
        ))
    );
CREATE POLICY request_events_participant_read ON public.donation_request_events
    FOR SELECT TO authenticated USING (public.can_read_request(request_id));

CREATE POLICY eligibility_participant_read ON public.allocation_eligibility_results
    FOR SELECT TO authenticated USING (
        public.is_platform_safety_reviewer()
        OR
        public.has_active_organization_membership(candidate_organization_id)
        OR public.can_read_donation_private(donation_id)
    );
CREATE POLICY eligibility_reviews_reviewer_read ON public.allocation_eligibility_reviews
    FOR SELECT TO authenticated USING (public.is_platform_safety_reviewer());
CREATE POLICY allocation_participant_read ON public.donation_allocations
    FOR SELECT TO authenticated USING (public.can_read_allocation(id));
CREATE POLICY allocation_events_participant_read ON public.donation_allocation_events
    FOR SELECT TO authenticated USING (public.can_read_allocation(allocation_id));
CREATE POLICY tracking_participant_read ON public.tracking_records
    FOR SELECT TO authenticated USING (public.can_read_allocation(allocation_id));
CREATE POLICY tracking_events_participant_read ON public.tracking_events
    FOR SELECT TO authenticated USING (EXISTS (
        SELECT 1 FROM public.tracking_records t
         WHERE t.id = tracking_record_id AND public.can_read_allocation(t.allocation_id)
    ));
CREATE POLICY media_owner_reviewer_read ON public.media
    FOR SELECT TO authenticated USING (
        public.has_active_organization_membership(owner_organization_id)
        OR (donation_id IS NOT NULL AND public.can_read_donation_private(donation_id))
        OR (allocation_id IS NOT NULL AND public.can_read_allocation(allocation_id))
        OR public.is_platform_safety_reviewer()
    );
CREATE POLICY media_owner_pending_upload ON public.media
    FOR INSERT TO authenticated WITH CHECK (
        uploaded_by_user_id = auth.uid() AND lifecycle_status = 'pending_upload'
        AND scan_status = 'not_configured' AND visibility = 'private'
        AND public.has_organization_role(owner_organization_id, ARRAY['owner', 'admin', 'operator'])
    );
CREATE POLICY media_events_participant_read ON public.media_events
    FOR SELECT TO authenticated USING (EXISTS (
        SELECT 1 FROM public.media m WHERE m.id = media_id
          AND (public.has_active_organization_membership(m.owner_organization_id)
            OR (m.donation_id IS NOT NULL AND public.can_read_donation_private(m.donation_id))
            OR (m.allocation_id IS NOT NULL AND public.can_read_allocation(m.allocation_id))
            OR public.is_platform_safety_reviewer())
    ));
CREATE POLICY organization_safety_reviews_reviewer_read ON public.organization_safety_reviews
    FOR SELECT TO authenticated USING (public.is_platform_safety_reviewer());

CREATE POLICY storage_config_no_client_read ON public.foodbridge_storage_config
    FOR SELECT TO authenticated USING (false);

CREATE POLICY foodbridge_storage_insert ON storage.objects
    FOR INSERT TO authenticated WITH CHECK (
        public.can_access_storage_object(bucket_id, name, true)
    );
CREATE POLICY foodbridge_storage_select ON storage.objects
    FOR SELECT TO authenticated USING (
        public.can_access_storage_object(bucket_id, name, false)
    );

-- Direct writes to derived status, quantity, assessment, allocation, tracking,
-- and event state are denied. Narrow security-definer functions below are the
-- only path for those transitions.
REVOKE ALL ON public.food_safety_rules, public.donations, public.donation_private_details,
    public.donation_events, public.donation_private_events, public.food_requirements, public.food_safety_assessments,
    public.donation_requests, public.donation_request_events,
    public.allocation_eligibility_results, public.allocation_eligibility_reviews,
    public.donation_allocations, public.donation_allocation_events,
    public.tracking_records, public.tracking_events, public.media,
    public.media_events,
    public.organization_safety_reviews, public.foodbridge_storage_config
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.food_safety_rules TO authenticated;
GRANT SELECT ON public.donations TO authenticated;
GRANT INSERT (donor_organization_id, food_name, food_category, food_description,
    available_quantity_kg, remaining_quantity_kg, preparation_date, preparation_time,
    expiry_date, safe_consumption_deadline, food_condition, storage_condition,
    estimated_people_served, pickup_location, additional_instructions, allocation_mode)
    ON public.donations TO authenticated;
GRANT UPDATE (food_name, food_category, food_description, preparation_date,
    preparation_time, expiry_date, safe_consumption_deadline, food_condition,
    storage_condition, estimated_people_served, pickup_location, additional_instructions)
    ON public.donations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.donation_private_details TO authenticated;
GRANT SELECT ON public.donation_events TO authenticated;
GRANT SELECT ON public.donation_private_events TO authenticated;
GRANT SELECT ON public.food_requirements TO authenticated;
GRANT INSERT (recipient_organization_id, required_food_name, food_category,
    required_quantity_kg, people_to_feed, preferred_pickup_location, complete_address,
    location, max_distance_km, required_delivery_time, additional_requirements)
    ON public.food_requirements TO authenticated;
GRANT UPDATE (required_food_name, food_category, required_quantity_kg, people_to_feed,
    preferred_pickup_location, complete_address, location, max_distance_km,
    required_delivery_time, additional_requirements)
    ON public.food_requirements TO authenticated;
GRANT SELECT, INSERT ON public.food_safety_assessments TO authenticated;
GRANT SELECT, INSERT ON public.donation_requests TO authenticated;
GRANT SELECT ON public.donation_request_events TO authenticated;
GRANT SELECT ON public.media_events TO authenticated;
GRANT SELECT (id, evaluation_run_id, donation_id, candidate_organization_id,
    requirement_id, requested_by_user_id, donation_version, safety_assessment_id,
    result_status, reason_codes, estimated_travel_seconds, route_provider,
    ranking_policy_version, ranking_score, rank_position, evaluated_at)
    ON public.allocation_eligibility_results TO authenticated;
GRANT SELECT ON public.allocation_eligibility_reviews, public.donation_allocations,
    public.donation_allocation_events, public.tracking_records,
    public.tracking_events, public.media, public.organization_safety_reviews
    TO authenticated;
GRANT INSERT (owner_organization_id, uploaded_by_user_id, donation_id, allocation_id,
    purpose, bucket_id, object_key, file_name)
    ON public.media TO authenticated;

REVOKE ALL ON FUNCTION public.publish_donation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_donation(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.change_donation_quantity(uuid, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_food_requirement(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_food_safety_assessment(uuid, text, uuid, jsonb, text[], text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_allocation_eligibility_snapshot(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_allocation_eligibility(uuid, text, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_allocation_from_eligibility(uuid, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_donation_request(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_to_donation_request(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_donation_request(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_allocation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_allocation(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.advance_tracking(uuid, text, text, text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_media_upload(uuid, bigint, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.withdraw_media(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.audit_donation_created() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.audit_donation_private_change() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bump_donation_version_and_audit() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.require_safety_reassessment_after_donation_edit() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bump_requirement_updated_at() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_donation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_donation(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_donation_quantity(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_food_requirement(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_food_safety_assessment(uuid, text, uuid, jsonb, text[], text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_allocation_eligibility_snapshot(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_allocation_eligibility(uuid, text, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_allocation_from_eligibility(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_donation_request(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_donation_request(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_donation_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_allocation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_allocation(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.advance_tracking(uuid, text, text, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_media_upload(uuid, bigint, text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_media(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.is_organization_capability_verified(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_verified_organization_capability(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_any_verified_organization_capability(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_donation_safety_passed(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_organization_restricted(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_read_donation_private(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_read_request(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_read_allocation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_storage_object(text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_allocation_review_details(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_food_safety_review_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_organization_capability_verified(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_verified_organization_capability(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_any_verified_organization_capability(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_donation_safety_passed(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_organization_restricted(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_donation_private(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_allocation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_storage_object(text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_allocation_review_details(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_food_safety_review_details(uuid) TO authenticated;

COMMIT;
