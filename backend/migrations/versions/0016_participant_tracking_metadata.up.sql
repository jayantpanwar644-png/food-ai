-- Forward migration: expose participant-scoped tracking metadata without
-- leaking exact coordinates, unauthorized contact details, or cross-org data.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_participant_tracking_details(
    p_allocation_id uuid
)
RETURNS TABLE (
    id uuid,
    allocation_id uuid,
    allocation_status text,
    allocation_mode text,
    allocated_quantity_kg numeric,
    unit text,
    donation_id uuid,
    donation_code text,
    food_name text,
    food_category text,
    estimated_people_served integer,
    safe_consumption_deadline timestamptz,
    pickup_location text,
    donor_organization_id uuid,
    donor_organization_name text,
    recipient_organization_id uuid,
    recipient_organization_name text,
    donor_address text,
    donor_phone text,
    ngo_address text,
    ngo_phone text,
    current_status text,
    version bigint,
    created_at timestamptz,
    updated_at timestamptz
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

    IF NOT public.can_read_allocation(p_allocation_id) THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT tr.id,
           tr.allocation_id,
           a.allocation_status,
           a.allocation_mode,
           a.allocated_quantity_kg,
           'kg'::text AS unit,
           d.id AS donation_id,
           d.donation_code,
           d.food_name,
           d.food_category,
           d.estimated_people_served,
           d.safe_consumption_deadline,
           d.pickup_location,
           d.donor_organization_id,
           donor_org.name AS donor_organization_name,
           a.recipient_organization_id,
           ngo_org.name AS recipient_organization_name,
           CASE
               WHEN a.allocation_status IN ('confirmed', 'completed') THEN priv.complete_address
               ELSE NULL
           END AS donor_address,
           CASE
               WHEN a.allocation_status IN ('confirmed', 'completed') THEN priv.contact_number
               ELSE NULL
           END AS donor_phone,
           CASE
               WHEN a.allocation_status IN ('confirmed', 'completed') THEN ngo_org.address
               ELSE NULL
           END AS ngo_address,
           CASE
               WHEN a.allocation_status IN ('confirmed', 'completed') THEN ngo_org.contact_phone
               ELSE NULL
           END AS ngo_phone,
           tr.current_status,
           tr.version,
           tr.created_at,
           tr.updated_at
      FROM public.tracking_records tr
      JOIN public.donation_allocations a ON a.id = tr.allocation_id
      JOIN public.donations d ON d.id = a.donation_id
      JOIN public.organizations donor_org ON donor_org.id = d.donor_organization_id
      JOIN public.organizations ngo_org ON ngo_org.id = a.recipient_organization_id
      LEFT JOIN public.donation_private_details priv ON priv.donation_id = d.id
     WHERE tr.allocation_id = p_allocation_id;
END
$$;

REVOKE ALL ON FUNCTION public.get_participant_tracking_details(uuid)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_participant_tracking_details(uuid)
    TO authenticated;

COMMIT;
