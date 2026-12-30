-- Forward fix: allow organization creator to read the newly inserted row
-- during INSERT ... RETURNING before initial owner membership is inserted,
-- without preserving read access if their membership is later deactivated.
BEGIN;

DROP POLICY IF EXISTS organizations_select_member ON public.organizations;
CREATE POLICY organizations_select_member ON public.organizations
    FOR SELECT TO authenticated
    USING (
        deleted_at IS NULL
        AND (
            public.has_active_organization_membership(id)
            OR (
                created_by_user_id = auth.uid()
                AND NOT EXISTS (
                    SELECT 1 FROM public.organization_memberships m
                     WHERE m.organization_id = id AND m.user_id = auth.uid()
                )
            )
        )
    );

COMMIT;
