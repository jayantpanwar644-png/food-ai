"""Read-only Phase C Supabase checks; use only an isolated migrated test project."""

import os
import unittest
from unittest.mock import patch

from app.core.config import Settings
from app.core.security import verify_supabase_access_token
from app.services.database import transaction


REQUIRED = (
    "SUPABASE_TEST_DB_URL",
    "SUPABASE_TEST_JWKS_URL",
    "SUPABASE_TEST_JWT_ISSUER",
    "SUPABASE_TEST_USER_A_JWT",
)
CONFIGURED = all(os.getenv(name) for name in REQUIRED)
PHASE_C_TABLES = (
    "food_safety_rules", "donations", "donation_private_details",
    "donation_private_events", "donation_events", "food_requirements",
    "food_safety_assessments", "donation_requests", "donation_request_events",
    "allocation_eligibility_results", "allocation_eligibility_reviews",
    "donation_allocations", "donation_allocation_events", "tracking_records",
    "tracking_events", "media", "media_events", "organization_safety_reviews",
    "foodbridge_storage_config",
)


@unittest.skipUnless(
    CONFIGURED,
    "Phase C Supabase integration fixture is not configured; no remote DB was contacted",
)
class PhaseCSupabaseIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.settings = Settings(
            database_url=os.environ["SUPABASE_TEST_DB_URL"],
            supabase_jwks_url=os.environ["SUPABASE_TEST_JWKS_URL"],
            supabase_issuer=os.environ["SUPABASE_TEST_JWT_ISSUER"],
            supabase_audience=os.getenv("SUPABASE_TEST_JWT_AUDIENCE", "authenticated"),
        )
        cls.identity = verify_supabase_access_token(os.environ["SUPABASE_TEST_USER_A_JWT"], cls.settings)

    def test_migrated_phase_c_tables_have_rls_and_exact_points_are_not_selectable(self):
        from sqlalchemy import text

        with patch("app.services.database.get_settings", return_value=self.settings):
            with transaction(self.identity) as connection:
                role = connection.execute(text("SELECT current_user")).scalar_one()
                rows = connection.execute(text("""
                    SELECT c.relname, c.relrowsecurity
                      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                     WHERE n.nspname='public' AND c.relname = ANY(:tables)
                """), {"tables": list(PHASE_C_TABLES)}).mappings().all()
                coordinate_access = connection.execute(text("""
                    SELECT has_column_privilege('authenticated',
                        'public.allocation_eligibility_results',
                        'donation_point_snapshot', 'SELECT')
                """)).scalar_one()
        self.assertEqual(role, "authenticated")
        self.assertEqual({r["relname"] for r in rows}, set(PHASE_C_TABLES))
        self.assertTrue(all(r["relrowsecurity"] for r in rows))
        self.assertFalse(coordinate_access)


if __name__ == "__main__":
    unittest.main()
