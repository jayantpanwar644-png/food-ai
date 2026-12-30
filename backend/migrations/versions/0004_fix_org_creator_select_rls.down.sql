BEGIN;

DROP POLICY IF EXISTS organizations_select_member ON public.organizations;
CREATE POLICY organizations_select_member ON public.organizations
    FOR SELECT TO authenticated
    USING (deleted_at IS NULL AND public.has_active_organization_membership(id));

COMMIT;
