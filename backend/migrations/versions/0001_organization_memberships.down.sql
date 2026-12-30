-- Destructive rollback guard. Only roll back an empty, unused foundation.
BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.organizations LIMIT 1)
       OR EXISTS (SELECT 1 FROM public.users LIMIT 1)
       OR EXISTS (SELECT 1 FROM public.organization_verifications LIMIT 1) THEN
        RAISE EXCEPTION 'refusing destructive rollback: Phase B rows exist; use a reviewed forward migration';
    END IF;
END
$$;

DROP POLICY verifications_insert_org_admin ON public.organization_verifications;
DROP POLICY verifications_select_org_member ON public.organization_verifications;
DROP POLICY capabilities_update_org_admin ON public.organization_capabilities;
DROP POLICY capabilities_insert_org_admin ON public.organization_capabilities;
DROP POLICY capabilities_select_org_member ON public.organization_capabilities;
DROP POLICY memberships_insert_initial_owner ON public.organization_memberships;
DROP POLICY memberships_select_org_member ON public.organization_memberships;
DROP POLICY organizations_update_admin ON public.organizations;
DROP POLICY organizations_insert_creator ON public.organizations;
DROP POLICY organizations_select_member ON public.organizations;
DROP POLICY users_insert_self ON public.users;
DROP POLICY users_select_org_member_name ON public.users;
DROP POLICY users_select_self ON public.users;

DROP FUNCTION public.deactivate_organization_membership(uuid, uuid);
DROP FUNCTION public.change_organization_membership_role(uuid, uuid, text);
DROP FUNCTION public.is_organization_creator(uuid);
DROP FUNCTION public.shares_active_organization(uuid);
DROP FUNCTION public.has_organization_role(uuid, text[]);
DROP FUNCTION public.has_active_organization_membership(uuid);
DROP TABLE public.organization_verifications;
DROP TABLE public.organization_capabilities;
DROP TABLE public.organization_memberships;
DROP TABLE public.organizations;
DROP TABLE public.users;

-- Keep PostGIS installed: it may have pre-existed or be used by other schemas.
COMMIT;
