-- FoodBridge Phase B: user/profile, organization capability and membership base.
-- Apply manually after reviewing against a disposable Supabase project first.
-- This migration is never executed automatically by application startup.

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

DO $$
DECLARE
    installed_schema text;
BEGIN
    SELECT n.nspname
      INTO installed_schema
      FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace
     WHERE e.extname = 'postgis';

    IF installed_schema IS DISTINCT FROM 'extensions' THEN
        RAISE EXCEPTION 'PostGIS must be installed in schema extensions; found %', installed_schema;
    END IF;
END
$$;

CREATE TABLE public.users (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
    email text,
    full_name text,
    phone text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (email IS NULL OR length(email) <= 320),
    CHECK (full_name IS NULL OR length(full_name) <= 200),
    CHECK (phone IS NULL OR length(phone) <= 50)
);

CREATE TABLE public.organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
    address text,
    city text,
    contact_person text,
    contact_phone text,
    location extensions.geography(Point, 4326),
    created_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz,
    CHECK (address IS NULL OR length(address) <= 1000),
    CHECK (city IS NULL OR length(city) <= 200),
    CHECK (contact_person IS NULL OR length(contact_person) <= 200),
    CHECK (contact_phone IS NULL OR length(contact_phone) <= 50)
);

CREATE INDEX organizations_location_gist_idx
    ON public.organizations USING gist (location);

CREATE INDEX organizations_created_by_idx
    ON public.organizations (created_by_user_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE TABLE public.organization_memberships (
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    membership_role text NOT NULL CHECK (membership_role IN ('owner', 'admin', 'operator', 'viewer')),
    membership_status text NOT NULL DEFAULT 'active'
        CHECK (membership_status IN ('active', 'deactivated')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    deactivated_at timestamptz,
    PRIMARY KEY (organization_id, user_id),
    CHECK ((membership_status = 'active' AND deactivated_at IS NULL)
        OR (membership_status = 'deactivated' AND deactivated_at IS NOT NULL))
);

CREATE INDEX organization_memberships_user_status_idx
    ON public.organization_memberships (user_id, membership_status, organization_id);

CREATE INDEX organization_memberships_org_status_role_idx
    ON public.organization_memberships (organization_id, membership_status, membership_role);

CREATE TABLE public.organization_capabilities (
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
    capability text NOT NULL CHECK (capability IN ('donor', 'recipient')),
    is_enabled boolean NOT NULL DEFAULT true,
    organization_type text,
    focus_area text,
    registration_number text,
    fssai_license text,
    service_radius_km numeric(8, 2),
    beneficiary_capacity integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, capability),
    CHECK (service_radius_km IS NULL OR service_radius_km > 0),
    CHECK (beneficiary_capacity IS NULL OR beneficiary_capacity > 0),
    CHECK (organization_type IS NULL OR length(organization_type) <= 200),
    CHECK (focus_area IS NULL OR length(focus_area) <= 500),
    CHECK (registration_number IS NULL OR length(registration_number) <= 200),
    CHECK (fssai_license IS NULL OR length(fssai_license) <= 200)
);

CREATE TABLE public.organization_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL,
    capability text NOT NULL CHECK (capability IN ('donor', 'recipient')),
    status text NOT NULL CHECK (status IN ('submitted', 'approved', 'rejected', 'needs_info', 'withdrawn')),
    submitted_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    reviewer_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    submission_note text,
    decision_reason text,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    decided_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, capability)
        REFERENCES public.organization_capabilities(organization_id, capability)
        ON DELETE RESTRICT,
    CHECK (submission_note IS NULL OR length(submission_note) <= 4000),
    CHECK (decision_reason IS NULL OR length(decision_reason) <= 4000),
    CHECK ((status = 'submitted' AND reviewer_user_id IS NULL AND decided_at IS NULL)
        OR (status <> 'submitted' AND reviewer_user_id IS NOT NULL AND decided_at IS NOT NULL))
);

CREATE INDEX organization_verifications_latest_idx
    ON public.organization_verifications (organization_id, capability, submitted_at DESC, id DESC);

CREATE INDEX organization_verifications_review_queue_idx
    ON public.organization_verifications (status, submitted_at)
    WHERE status = 'submitted';

GRANT USAGE ON SCHEMA extensions TO authenticated;

-- RLS helper functions use a fixed search path and fully-qualified relations.
CREATE FUNCTION public.has_active_organization_membership(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.organization_memberships m
         WHERE m.organization_id = p_organization_id
           AND m.user_id = auth.uid()
           AND m.membership_status = 'active'
    )
$$;

CREATE FUNCTION public.has_organization_role(p_organization_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.organization_memberships m
         WHERE m.organization_id = p_organization_id
           AND m.user_id = auth.uid()
           AND m.membership_status = 'active'
           AND m.membership_role = ANY (p_roles)
    )
$$;

CREATE FUNCTION public.is_organization_creator(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.organizations o
         WHERE o.id = p_organization_id
           AND o.created_by_user_id = auth.uid()
           AND o.deleted_at IS NULL
    )
$$;

CREATE FUNCTION public.shares_active_organization(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.organization_memberships target_membership
          JOIN public.organization_memberships actor_membership
            ON actor_membership.organization_id = target_membership.organization_id
         WHERE target_membership.user_id = p_user_id
           AND target_membership.membership_status = 'active'
           AND actor_membership.user_id = auth.uid()
           AND actor_membership.membership_status = 'active'
    )
$$;

CREATE FUNCTION public.change_organization_membership_role(
    p_organization_id uuid,
    p_user_id uuid,
    p_new_role text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    actor_role text;
    target_role text;
BEGIN
    SELECT m.membership_role INTO actor_role
      FROM public.organization_memberships m
     WHERE m.organization_id = p_organization_id
       AND m.user_id = auth.uid()
       AND m.membership_status = 'active';

    IF actor_role IS NULL OR actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'organization administrator permission required' USING ERRCODE = '42501';
    END IF;
    IF p_user_id = auth.uid() THEN
        RAISE EXCEPTION 'self role changes are not permitted' USING ERRCODE = '42501';
    END IF;
    IF p_new_role NOT IN ('admin', 'operator', 'viewer') THEN
        RAISE EXCEPTION 'invalid target membership role' USING ERRCODE = '22023';
    END IF;
    IF actor_role = 'admin' AND p_new_role = 'admin' THEN
        RAISE EXCEPTION 'admins cannot grant admin role' USING ERRCODE = '42501';
    END IF;

    SELECT m.membership_role INTO target_role
      FROM public.organization_memberships m
     WHERE m.organization_id = p_organization_id
       AND m.user_id = p_user_id
       AND m.membership_status = 'active'
     FOR UPDATE;
    IF target_role IS NULL OR target_role = 'owner' THEN
        RAISE EXCEPTION 'target membership is unavailable for role change' USING ERRCODE = '42501';
    END IF;
    IF actor_role = 'admin' AND target_role = 'admin' THEN
        RAISE EXCEPTION 'admins cannot change admin memberships' USING ERRCODE = '42501';
    END IF;

    UPDATE public.organization_memberships
       SET membership_role = p_new_role, updated_at = now()
     WHERE organization_id = p_organization_id AND user_id = p_user_id;
    RETURN p_new_role;
END
$$;

CREATE FUNCTION public.deactivate_organization_membership(
    p_organization_id uuid,
    p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    actor_role text;
    target_role text;
BEGIN
    SELECT m.membership_role INTO actor_role
      FROM public.organization_memberships m
     WHERE m.organization_id = p_organization_id
       AND m.user_id = auth.uid()
       AND m.membership_status = 'active';
    SELECT m.membership_role INTO target_role
      FROM public.organization_memberships m
     WHERE m.organization_id = p_organization_id
       AND m.user_id = p_user_id
       AND m.membership_status = 'active'
     FOR UPDATE;

    IF target_role IS NULL OR target_role = 'owner' THEN
        RAISE EXCEPTION 'target membership is unavailable for deactivation' USING ERRCODE = '42501';
    END IF;
    IF p_user_id <> auth.uid() THEN
        IF actor_role IS NULL OR actor_role NOT IN ('owner', 'admin') THEN
            RAISE EXCEPTION 'organization administrator permission required' USING ERRCODE = '42501';
        END IF;
        IF actor_role = 'admin' AND target_role NOT IN ('operator', 'viewer') THEN
            RAISE EXCEPTION 'admins may deactivate operators and viewers only' USING ERRCODE = '42501';
        END IF;
    END IF;

    UPDATE public.organization_memberships
       SET membership_status = 'deactivated', deactivated_at = now(), updated_at = now()
     WHERE organization_id = p_organization_id AND user_id = p_user_id;
    RETURN true;
END
$$;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_verifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_select_self ON public.users
    FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY users_select_org_member_name ON public.users
    FOR SELECT TO authenticated USING (public.shares_active_organization(id));
CREATE POLICY users_insert_self ON public.users
    FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

CREATE POLICY organizations_select_member ON public.organizations
    FOR SELECT TO authenticated
    USING (deleted_at IS NULL AND public.has_active_organization_membership(id));
CREATE POLICY organizations_insert_creator ON public.organizations
    FOR INSERT TO authenticated WITH CHECK (created_by_user_id = auth.uid());
CREATE POLICY organizations_update_admin ON public.organizations
    FOR UPDATE TO authenticated
    USING (public.has_organization_role(id, ARRAY['owner', 'admin']))
    WITH CHECK (public.has_organization_role(id, ARRAY['owner', 'admin']));

CREATE POLICY memberships_select_org_member ON public.organization_memberships
    FOR SELECT TO authenticated
    USING (
        user_id = auth.uid()
        OR public.has_active_organization_membership(organization_id)
    );
CREATE POLICY memberships_insert_initial_owner ON public.organization_memberships
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND membership_role = 'owner'
        AND membership_status = 'active'
        AND public.is_organization_creator(organization_id)
    );

CREATE POLICY capabilities_select_org_member ON public.organization_capabilities
    FOR SELECT TO authenticated
    USING (public.has_active_organization_membership(organization_id));
CREATE POLICY capabilities_insert_org_admin ON public.organization_capabilities
    FOR INSERT TO authenticated
    WITH CHECK (public.has_organization_role(organization_id, ARRAY['owner', 'admin']));
CREATE POLICY capabilities_update_org_admin ON public.organization_capabilities
    FOR UPDATE TO authenticated
    USING (public.has_organization_role(organization_id, ARRAY['owner', 'admin']))
    WITH CHECK (public.has_organization_role(organization_id, ARRAY['owner', 'admin']));

CREATE POLICY verifications_select_org_member ON public.organization_verifications
    FOR SELECT TO authenticated
    USING (public.has_active_organization_membership(organization_id));
CREATE POLICY verifications_insert_org_admin ON public.organization_verifications
    FOR INSERT TO authenticated
    WITH CHECK (
        status = 'submitted'
        AND reviewer_user_id IS NULL
        AND decided_at IS NULL
        AND submitted_by_user_id = auth.uid()
        AND public.has_organization_role(organization_id, ARRAY['owner', 'admin'])
    );

REVOKE ALL ON public.users, public.organizations, public.organization_memberships,
    public.organization_capabilities, public.organization_verifications FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.has_active_organization_membership(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_organization_role(uuid, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_organization_creator(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.shares_active_organization(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.change_organization_membership_role(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.deactivate_organization_membership(uuid, uuid) FROM PUBLIC, anon;

GRANT SELECT (id, full_name) ON public.users TO authenticated;
GRANT INSERT ON public.users TO authenticated;
GRANT SELECT, INSERT ON public.organizations TO authenticated;
GRANT UPDATE (name, address, city, contact_person, contact_phone, location, updated_at)
    ON public.organizations TO authenticated;
GRANT SELECT, INSERT ON public.organization_memberships TO authenticated;
GRANT SELECT, INSERT ON public.organization_capabilities TO authenticated;
GRANT UPDATE (is_enabled, organization_type, focus_area, registration_number,
    fssai_license, service_radius_km, beneficiary_capacity, updated_at)
    ON public.organization_capabilities TO authenticated;
GRANT SELECT, INSERT ON public.organization_verifications TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_active_organization_membership(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_organization_role(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_organization_creator(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shares_active_organization(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_organization_membership_role(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_organization_membership(uuid, uuid) TO authenticated;

COMMIT;
