-- Forward fix: allow requesting organization active members to read their
-- newly inserted donation_requests row during INSERT ... RETURNING * without
-- relying on STABLE can_read_request(id) seeing the un-snapshotted row.
BEGIN;

DROP POLICY IF EXISTS requests_participant_read ON public.donation_requests;
CREATE POLICY requests_participant_read ON public.donation_requests
    FOR SELECT TO authenticated USING (
        public.has_active_organization_membership(requesting_organization_id)
        OR public.can_read_request(id)
    );

COMMIT;
