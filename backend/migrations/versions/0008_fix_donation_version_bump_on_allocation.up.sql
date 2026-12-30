-- Forward fix: only increment donations.version on content/quantity-available edits,
-- not on allocation reservation/release/close updates to remaining_quantity_kg or donation_status,
-- so confirm_allocation and concurrent partial allocations do not falsely fail as stale.
BEGIN;

CREATE OR REPLACE FUNCTION public.bump_donation_version_and_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    changed text[] := ARRAY[]::text[];
    content_changed boolean := false;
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
    IF NEW.food_name IS DISTINCT FROM OLD.food_name THEN
        changed := array_append(changed, 'food_name');
        content_changed := true;
    END IF;
    IF NEW.food_category IS DISTINCT FROM OLD.food_category THEN
        changed := array_append(changed, 'food_category');
        content_changed := true;
    END IF;
    IF NEW.food_description IS DISTINCT FROM OLD.food_description THEN
        changed := array_append(changed, 'food_description');
        content_changed := true;
    END IF;
    IF NEW.available_quantity_kg IS DISTINCT FROM OLD.available_quantity_kg THEN
        changed := array_append(changed, 'available_quantity_kg');
        content_changed := true;
    END IF;
    IF NEW.remaining_quantity_kg IS DISTINCT FROM OLD.remaining_quantity_kg THEN
        changed := array_append(changed, 'remaining_quantity_kg');
    END IF;
    IF NEW.preparation_date IS DISTINCT FROM OLD.preparation_date
        OR NEW.preparation_time IS DISTINCT FROM OLD.preparation_time
        OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date
        OR NEW.estimated_people_served IS DISTINCT FROM OLD.estimated_people_served
        OR NEW.pickup_location IS DISTINCT FROM OLD.pickup_location
        OR NEW.additional_instructions IS DISTINCT FROM OLD.additional_instructions THEN
        content_changed := true;
    END IF;
    IF NEW.safe_consumption_deadline IS DISTINCT FROM OLD.safe_consumption_deadline THEN
        changed := array_append(changed, 'safe_consumption_deadline');
        content_changed := true;
    END IF;
    IF NEW.food_condition IS DISTINCT FROM OLD.food_condition THEN
        changed := array_append(changed, 'food_condition');
        content_changed := true;
    END IF;
    IF NEW.storage_condition IS DISTINCT FROM OLD.storage_condition THEN
        changed := array_append(changed, 'storage_condition');
        content_changed := true;
    END IF;
    IF content_changed THEN
        NEW.version := OLD.version + 1;
    END IF;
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

COMMIT;
