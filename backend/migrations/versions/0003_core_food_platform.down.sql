-- Destructive rollback guard: preserve any Phase C production or test data.
BEGIN;
DO $$
DECLARE populated boolean;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM (
            SELECT EXISTS (SELECT 1 FROM public.donations) AS has_rows
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.food_safety_rules)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.donation_events)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.donation_private_details)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.donation_private_events)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.food_requirements)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.food_safety_assessments)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.donation_requests)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.donation_request_events)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.allocation_eligibility_results)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.allocation_eligibility_reviews)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.donation_allocations)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.donation_allocation_events)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.tracking_records)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.tracking_events)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.media)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.media_events)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.organization_safety_reviews)
            UNION ALL SELECT EXISTS (SELECT 1 FROM public.foodbridge_storage_config)
        ) checks WHERE has_rows
    ) INTO populated;
    IF populated THEN
        RAISE EXCEPTION '0003 rollback refused: Phase C records exist; export and plan a data migration first';
    END IF;
END
$$;

DROP POLICY IF EXISTS foodbridge_storage_select ON storage.objects;
DROP POLICY IF EXISTS foodbridge_storage_insert ON storage.objects;

DROP POLICY IF EXISTS food_safety_rules_active_read ON public.food_safety_rules;
DROP POLICY IF EXISTS donations_scoped_read ON public.donations;
DROP POLICY IF EXISTS donations_verified_donor_create ON public.donations;
DROP POLICY IF EXISTS donations_verified_donor_update ON public.donations;
DROP POLICY IF EXISTS donation_private_party_read ON public.donation_private_details;
DROP POLICY IF EXISTS donation_private_owner_insert ON public.donation_private_details;
DROP POLICY IF EXISTS donation_private_owner_update ON public.donation_private_details;
DROP POLICY IF EXISTS donation_private_events_party_read ON public.donation_private_events;
DROP POLICY IF EXISTS donation_events_party_read ON public.donation_events;
DROP POLICY IF EXISTS requirements_member_read ON public.food_requirements;
DROP POLICY IF EXISTS requirements_verified_recipient_create ON public.food_requirements;
DROP POLICY IF EXISTS requirements_owner_update ON public.food_requirements;
DROP POLICY IF EXISTS safety_assessments_owner_reviewer_read ON public.food_safety_assessments;
DROP POLICY IF EXISTS safety_assessments_owner_submission ON public.food_safety_assessments;
DROP POLICY IF EXISTS requests_participant_read ON public.donation_requests;
DROP POLICY IF EXISTS requests_verified_recipient_create ON public.donation_requests;
DROP POLICY IF EXISTS request_events_participant_read ON public.donation_request_events;
DROP POLICY IF EXISTS eligibility_participant_read ON public.allocation_eligibility_results;
DROP POLICY IF EXISTS eligibility_reviews_reviewer_read ON public.allocation_eligibility_reviews;
DROP POLICY IF EXISTS allocation_participant_read ON public.donation_allocations;
DROP POLICY IF EXISTS allocation_events_participant_read ON public.donation_allocation_events;
DROP POLICY IF EXISTS tracking_participant_read ON public.tracking_records;
DROP POLICY IF EXISTS tracking_events_participant_read ON public.tracking_events;
DROP POLICY IF EXISTS media_owner_reviewer_read ON public.media;
DROP POLICY IF EXISTS media_owner_pending_upload ON public.media;
DROP POLICY IF EXISTS media_events_participant_read ON public.media_events;
DROP POLICY IF EXISTS organization_safety_reviews_reviewer_read ON public.organization_safety_reviews;
DROP POLICY IF EXISTS storage_config_no_client_read ON public.foodbridge_storage_config;

DROP TRIGGER IF EXISTS donations_bump_version_audit ON public.donations;
DROP TRIGGER IF EXISTS donations_created_audit ON public.donations;
DROP TRIGGER IF EXISTS donation_private_audit ON public.donation_private_details;
DROP TRIGGER IF EXISTS donations_safety_reassessment ON public.donations;
DROP TRIGGER IF EXISTS requirements_bump_updated_at ON public.food_requirements;

DROP FUNCTION public.verify_media_upload(uuid, bigint, text, integer, integer);
DROP FUNCTION public.withdraw_media(uuid, text);
DROP FUNCTION public.advance_tracking(uuid, text, text, text, text, uuid);
DROP FUNCTION public.release_allocation(uuid, text);
DROP FUNCTION public.confirm_allocation(uuid);
DROP FUNCTION public.cancel_donation_request(uuid, text);
DROP FUNCTION public.respond_to_donation_request(uuid, text, text);
DROP FUNCTION public.accept_donation_request(uuid, uuid);
DROP FUNCTION public.create_allocation_from_eligibility(uuid, numeric);
DROP FUNCTION public.review_allocation_eligibility(uuid, text, jsonb, text);
DROP FUNCTION public.create_allocation_eligibility_snapshot(uuid, uuid, uuid);
DROP FUNCTION public.review_food_safety_assessment(uuid, text, uuid, jsonb, text[], text, boolean);
DROP FUNCTION public.close_food_requirement(uuid);
DROP FUNCTION public.cancel_donation(uuid, text);
DROP FUNCTION public.change_donation_quantity(uuid, numeric);
DROP FUNCTION public.publish_donation(uuid);
DROP FUNCTION public.bump_requirement_updated_at();
DROP FUNCTION public.require_safety_reassessment_after_donation_edit();
DROP FUNCTION public.bump_donation_version_and_audit();
DROP FUNCTION public.audit_donation_created();
DROP FUNCTION public.audit_donation_private_change();
DROP FUNCTION public.can_access_storage_object(text, text, boolean);
DROP FUNCTION public.get_allocation_review_details(uuid);
DROP FUNCTION public.get_food_safety_review_details(uuid);
DROP FUNCTION public.can_read_allocation(uuid);
DROP FUNCTION public.can_read_request(uuid);
DROP FUNCTION public.can_read_donation_private(uuid);
DROP FUNCTION public.is_organization_restricted(uuid);
DROP FUNCTION public.is_donation_safety_passed(uuid);
DROP FUNCTION public.has_any_verified_organization_capability(text);
DROP FUNCTION public.has_verified_organization_capability(uuid, text);
DROP FUNCTION public.is_organization_capability_verified(uuid, text);

DROP TABLE public.media_events;
DROP TABLE public.tracking_events;
DROP TABLE public.tracking_records;
DROP TABLE public.media;
DROP TABLE public.donation_allocation_events;
DROP TABLE public.donation_allocations;
DROP TABLE public.allocation_eligibility_reviews;
DROP TABLE public.allocation_eligibility_results;
DROP TABLE public.donation_request_events;
DROP TABLE public.donation_requests;
DROP TABLE public.food_safety_assessments;
DROP TABLE public.donation_events;
DROP TABLE public.donation_private_events;
DROP TABLE public.donation_private_details;
DROP TABLE public.food_requirements;
DROP TABLE public.donations;
DROP TABLE public.food_safety_rules;
DROP TABLE public.organization_safety_reviews;
DROP TABLE public.foodbridge_storage_config;

COMMIT;
