BEGIN;

DROP POLICY IF EXISTS requests_participant_read ON public.donation_requests;
CREATE POLICY requests_participant_read ON public.donation_requests
    FOR SELECT TO authenticated USING (public.can_read_request(id));

COMMIT;
