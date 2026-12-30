"""Opt-in integration checks; these require an isolated, migrated Supabase test DB."""

import os
import unittest
from uuid import UUID

from app.core.config import Settings
from app.core.security import verify_supabase_access_token
from app.services.database import transaction


REQUIRED_ENV = (
    "SUPABASE_TEST_DB_URL",
    "SUPABASE_TEST_JWKS_URL",
    "SUPABASE_TEST_JWT_ISSUER",
    "SUPABASE_TEST_USER_A_JWT",
    "SUPABASE_TEST_USER_A_ID",
    "SUPABASE_TEST_USER_A_ORG_ID",
    "SUPABASE_TEST_USER_A_SECOND_ORG_ID",
    "SUPABASE_TEST_USER_B_JWT",
    "SUPABASE_TEST_USER_B_ID",
    "SUPABASE_TEST_USER_B_ORG_ID",
    "SUPABASE_TEST_REMOVED_USER_JWT",
    "SUPABASE_TEST_REMOVED_USER_ID",
    "SUPABASE_TEST_REMOVED_USER_ORG_ID",
    "SUPABASE_TEST_REVIEWER_JWT",
    "SUPABASE_TEST_REVIEWER_ID",
    "SUPABASE_TEST_REVIEW_VERIFICATION_ID",
    "SUPABASE_TEST_REVIEW_DECISION_VERIFICATION_ID",
    "SUPABASE_TEST_REVIEWER_OWN_SUBMISSION_VERIFICATION_ID",
)
HAS_SUPABASE_FIXTURE = all(os.getenv(name) for name in REQUIRED_ENV)


@unittest.skipUnless(
    HAS_SUPABASE_FIXTURE,
    "Supabase RLS integration fixture is not configured; no remote DB was contacted",
)
class SupabaseRlsIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        settings = Settings(
            database_url=os.environ["SUPABASE_TEST_DB_URL"],
            supabase_jwks_url=os.environ["SUPABASE_TEST_JWKS_URL"],
            supabase_issuer=os.environ["SUPABASE_TEST_JWT_ISSUER"],
            supabase_audience=os.getenv("SUPABASE_TEST_JWT_AUDIENCE", "authenticated"),
        )
        cls.identity_a = verify_supabase_access_token(
            os.environ["SUPABASE_TEST_USER_A_JWT"], settings
        )
        cls.identity_b = verify_supabase_access_token(
            os.environ["SUPABASE_TEST_USER_B_JWT"], settings
        )
        cls.identity_removed = verify_supabase_access_token(
            os.environ["SUPABASE_TEST_REMOVED_USER_JWT"], settings
        )
        cls.identity_reviewer = verify_supabase_access_token(
            os.environ["SUPABASE_TEST_REVIEWER_JWT"], settings
        )
        if cls.identity_a.user_id != UUID(os.environ["SUPABASE_TEST_USER_A_ID"]):
            raise AssertionError("test user A token does not match configured UUID")
        if cls.identity_b.user_id != UUID(os.environ["SUPABASE_TEST_USER_B_ID"]):
            raise AssertionError("test user B token does not match configured UUID")
        if cls.identity_removed.user_id != UUID(os.environ["SUPABASE_TEST_REMOVED_USER_ID"]):
            raise AssertionError("removed test user token does not match configured UUID")
        if cls.identity_reviewer.user_id != UUID(os.environ["SUPABASE_TEST_REVIEWER_ID"]):
            raise AssertionError("reviewer token does not match configured UUID")
        cls.settings = settings

    def inspect_scope(self, identity, organization_ids: tuple[UUID, ...]):
        # transaction() reads deployment settings, so patch the dedicated test URL.
        from unittest.mock import patch
        from sqlalchemy import text

        with patch("app.services.database.get_settings", return_value=self.settings):
            with transaction(identity) as connection:
                row = connection.execute(
                    text(
                        """
                        SELECT auth.uid()::text AS uid, current_user AS role,
                               pg_backend_pid() AS backend_pid,
                               current_setting('request.jwt.claims', true) AS claims
                        """
                    )
                ).mappings().one()
                visible_rows = connection.execute(
                    text(
                        "SELECT id FROM public.organizations "
                        "WHERE id = ANY(:organization_ids) AND deleted_at IS NULL"
                    ),
                    {"organization_ids": list(organization_ids)},
                ).mappings().all()
        return row, {row["id"] for row in visible_rows}

    def test_user_a_can_read_only_its_seeded_organizations(self) -> None:
        own = UUID(os.environ["SUPABASE_TEST_USER_A_ORG_ID"])
        second = UUID(os.environ["SUPABASE_TEST_USER_A_SECOND_ORG_ID"])
        other = UUID(os.environ["SUPABASE_TEST_USER_B_ORG_ID"])
        row, visible = self.inspect_scope(self.identity_a, (own, second, other))
        self.assertEqual(row["uid"], str(self.identity_a.user_id))
        self.assertEqual(row["role"], "authenticated")
        self.assertEqual(visible, {own, second})

    def test_user_b_cannot_read_user_a_organizations(self) -> None:
        own = UUID(os.environ["SUPABASE_TEST_USER_B_ORG_ID"])
        other = UUID(os.environ["SUPABASE_TEST_USER_A_ORG_ID"])
        row, visible = self.inspect_scope(self.identity_b, (own, other))
        self.assertEqual(row["uid"], str(self.identity_b.user_id))
        self.assertEqual(row["role"], "authenticated")
        self.assertEqual(visible, {own})

    def test_same_pooled_connection_does_not_retain_previous_identity(self) -> None:
        org_a = UUID(os.environ["SUPABASE_TEST_USER_A_ORG_ID"])
        org_b = UUID(os.environ["SUPABASE_TEST_USER_B_ORG_ID"])
        row_a, _ = self.inspect_scope(self.identity_a, (org_a,))
        row_b, _ = self.inspect_scope(self.identity_b, (org_b,))
        self.assertEqual(row_a["backend_pid"], row_b["backend_pid"])
        self.assertEqual(row_a["uid"], str(self.identity_a.user_id))
        self.assertEqual(row_b["uid"], str(self.identity_b.user_id))

    def test_deactivated_member_cannot_read_organization(self) -> None:
        from unittest.mock import patch
        from fastapi import HTTPException
        from app.authz.organizations import get_organization_access

        organization_id = UUID(os.environ["SUPABASE_TEST_REMOVED_USER_ORG_ID"])
        with patch("app.services.database.get_settings", return_value=self.settings):
            with self.assertRaises(HTTPException) as raised:
                get_organization_access(organization_id, self.identity_removed)
        self.assertEqual(raised.exception.status_code, 404)

    def test_platform_reviewer_can_read_queue_without_organization_membership(self) -> None:
        from unittest.mock import patch
        from sqlalchemy import text

        verification_id = UUID(os.environ["SUPABASE_TEST_REVIEW_VERIFICATION_ID"])
        with patch("app.services.database.get_settings", return_value=self.settings):
            with transaction(self.identity_reviewer) as connection:
                reviewer = connection.execute(
                    text("SELECT public.is_platform_safety_reviewer()")
                ).scalar_one()
                rows = connection.execute(
                    text(
                        "SELECT id FROM public.organization_verifications "
                        "WHERE id = :verification_id"
                    ),
                    {"verification_id": verification_id},
                ).mappings().all()
        self.assertTrue(reviewer)
        self.assertEqual({row["id"] for row in rows}, {verification_id})

    def test_ordinary_user_has_no_platform_reviewer_authority(self) -> None:
        from unittest.mock import patch
        from sqlalchemy import text

        verification_id = UUID(os.environ["SUPABASE_TEST_REVIEW_VERIFICATION_ID"])
        with patch("app.services.database.get_settings", return_value=self.settings):
            with transaction(self.identity_b) as connection:
                reviewer = connection.execute(
                    text("SELECT public.is_platform_safety_reviewer()")
                ).scalar_one()
                rows = connection.execute(
                    text(
                        "SELECT id FROM public.organization_verifications "
                        "WHERE id = :verification_id"
                    ),
                    {"verification_id": verification_id},
                ).mappings().all()
        self.assertFalse(reviewer)
        self.assertEqual(rows, [])

    def test_platform_reviewer_does_not_gain_organization_membership(self) -> None:
        from unittest.mock import patch
        from fastapi import HTTPException
        from app.authz.organizations import get_organization_access

        organization_id = UUID(os.environ["SUPABASE_TEST_USER_A_ORG_ID"])
        with patch("app.services.database.get_settings", return_value=self.settings):
            with self.assertRaises(HTTPException) as raised:
                get_organization_access(organization_id, self.identity_reviewer)
        self.assertEqual(raised.exception.status_code, 404)

    def test_platform_reviewer_can_decide_only_a_pending_verification(self) -> None:
        from unittest.mock import patch
        from app.repositories.organizations import decide_capability_verification

        verification_id = UUID(
            os.environ["SUPABASE_TEST_REVIEW_DECISION_VERIFICATION_ID"]
        )
        with patch("app.services.database.get_settings", return_value=self.settings):
            with transaction(self.identity_reviewer) as connection:
                reviewed = decide_capability_verification(
                    connection,
                    verification_id,
                    "approved",
                    "Integration fixture decision",
                )
            with transaction(self.identity_reviewer) as connection:
                repeated = decide_capability_verification(
                    connection,
                    verification_id,
                    "rejected",
                    "Must not overwrite the first decision",
                )
        self.assertIsNotNone(reviewed)
        self.assertEqual(reviewed["status"], "approved")
        self.assertEqual(reviewed["reviewer_user_id"], self.identity_reviewer.user_id)
        self.assertIsNone(repeated)

    def test_platform_reviewer_cannot_decide_own_submission(self) -> None:
        from unittest.mock import patch
        from sqlalchemy import text
        from app.services.database import DatabaseUnavailable

        verification_id = UUID(
            os.environ["SUPABASE_TEST_REVIEWER_OWN_SUBMISSION_VERIFICATION_ID"]
        )
        with patch("app.services.database.get_settings", return_value=self.settings):
            with self.assertRaises(DatabaseUnavailable):
                with transaction(self.identity_reviewer) as connection:
                    connection.execute(
                        text(
                            "SELECT r.* FROM public.review_organization_verification("
                            ":verification_id, 'approved', 'self-review check') AS r"
                        ),
                        {"verification_id": verification_id},
                    ).all()

    def test_rollback_then_next_identity_uses_clean_transaction_context(self) -> None:
        from unittest.mock import patch
        from sqlalchemy import text

        with patch("app.services.database.get_settings", return_value=self.settings):
            with self.assertRaises(RuntimeError):
                with transaction(self.identity_a) as connection:
                    first = connection.execute(
                        text("SELECT auth.uid()::text AS uid, pg_backend_pid() AS pid")
                    ).mappings().one()
                    raise RuntimeError("force rollback")
            with transaction(self.identity_b) as connection:
                second = connection.execute(
                    text("SELECT auth.uid()::text AS uid, pg_backend_pid() AS pid")
                ).mappings().one()
        self.assertEqual(first["pid"], second["pid"])
        self.assertEqual(second["uid"], str(self.identity_b.user_id))


if __name__ == "__main__":
    unittest.main()
