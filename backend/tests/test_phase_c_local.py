import unittest
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from PIL import Image
from pydantic import ValidationError

from app.api.routes.media import MAX_IMAGE_BYTES, _sanitize_image
from app.core.config import Settings
from app.core.security import AuthenticatedIdentity
from app.schemas.phase_c import DonationCreate, DonationUpdate
from app.services.storage import signed_read_url, upload_private_object


class PhaseCSchemaTests(unittest.TestCase):
    def test_donation_quantity_is_decimal_and_requires_positive_value(self):
        data = dict(
            donor_organization_id=uuid4(), food_name="Meal", food_category="Cooked Meals",
            food_description="Packed food", available_quantity_kg="4.125",
            preparation_date="2026-12-27", preparation_time="10:30:00",
            expiry_date="2026-12-27", safe_consumption_deadline=datetime.now(timezone.utc),
            food_condition="freshly_cooked", storage_condition="hot_held",
            estimated_people_served=4, pickup_location="Kitchen",
            complete_address="Private address", contact_number="123",
            latitude=12.9, longitude=77.5, allocation_mode="partial",
        )
        donation = DonationCreate.model_validate(data)
        self.assertEqual(str(donation.available_quantity_kg), "4.125")
        data["available_quantity_kg"] = "0"
        with self.assertRaises(ValidationError):
            DonationCreate.model_validate(data)

    def test_donation_update_cannot_set_quantity_or_derived_state(self):
        with self.assertRaises(ValidationError):
            DonationUpdate.model_validate({"remaining_quantity_kg": 99})
        with self.assertRaises(ValidationError):
            DonationUpdate.model_validate({"donation_status": "available"})


class MediaValidationTests(unittest.TestCase):
    def test_image_content_is_decoded_and_normalized_to_jpeg(self):
        source = BytesIO()
        Image.new("RGBA", (12, 8), (20, 90, 30, 128)).save(source, format="PNG")
        output, width, height = _sanitize_image(source.getvalue())
        self.assertLessEqual(len(output), MAX_IMAGE_BYTES)
        self.assertEqual((width, height), (12, 8))
        with Image.open(BytesIO(output)) as result:
            self.assertEqual(result.format, "JPEG")
            self.assertEqual(result.mode, "RGB")

    def test_non_image_bytes_are_rejected(self):
        with self.assertRaises(Exception):
            _sanitize_image(b"not an image")


class StorageAdapterTests(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(
            database_url=None, supabase_jwks_url=None, supabase_issuer=None,
            supabase_audience="authenticated", supabase_url="https://project.example",
            supabase_publishable_key="publishable-placeholder",
            supabase_storage_bucket="private-images",
        )

    def test_upload_uses_user_jwt_and_publishable_key_without_service_role(self):
        captured = {}

        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return None
            def read(self): return b"{}"

        def fake_urlopen(request, timeout):
            captured.update(headers=dict(request.header_items()), url=request.full_url,
                            method=request.method, body=request.data, timeout=timeout)
            return Response()

        with patch("app.services.storage.urlopen", fake_urlopen):
            upload_private_object(self.settings, "user-jwt", "private-images", "x/a.jpg", b"jpeg")
        self.assertEqual(captured["method"], "POST")
        self.assertEqual(captured["body"], b"jpeg")
        self.assertIn("Bearer user-jwt", captured["headers"].values())
        self.assertNotIn("service_role", repr(captured).lower())

    def test_signed_read_url_is_short_lived_and_uses_user_jwt(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return None
            def read(self): return b'{"signedURL":"/storage/v1/object/sign/private-images/x?token=short"}'

        with patch("app.services.storage.urlopen", return_value=Response()) as opened:
            url = signed_read_url(self.settings, "user-jwt", "private-images", "x")
        self.assertEqual(url, "https://project.example/storage/v1/object/sign/private-images/x?token=short")
        self.assertIn("Bearer user-jwt", dict(opened.call_args.args[0].header_items()).values())


class IdentityTokenTests(unittest.TestCase):
    def test_access_token_is_not_in_identity_repr(self):
        identity = AuthenticatedIdentity(uuid4(), "person@example.org", "sensitive-token")
        self.assertNotIn("sensitive-token", repr(identity))


class MigrationSecurityContractTests(unittest.TestCase):
    def test_phase_c_tables_enable_rls_and_points_are_reviewer_only(self):
        migration = (Path(__file__).parents[1] / "migrations" / "versions" /
                     "0003_core_food_platform.up.sql").read_text(encoding="utf-8")
        for table in (
            "food_safety_rules", "donations", "donation_private_details", "donation_private_events", "donation_events",
            "food_requirements", "food_safety_assessments", "donation_requests",
            "donation_request_events", "allocation_eligibility_results",
            "allocation_eligibility_reviews", "donation_allocations",
            "donation_allocation_events", "tracking_records", "tracking_events",
            "media", "media_events", "organization_safety_reviews", "foodbridge_storage_config",
        ):
            self.assertIn(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY", migration)
        self.assertIn("public.get_allocation_review_details", migration)
        self.assertIn("donation_point_snapshot", migration)
        self.assertIn("recipient_point_snapshot", migration)
        public_select = migration.split("GRANT SELECT (id, evaluation_run_id", 1)[1].split(
            "TO authenticated", 1)[0]
        self.assertNotIn("donation_point_snapshot", public_select)
        self.assertNotIn("recipient_point_snapshot", public_select)

    def test_allocation_functions_lock_donation_rows_and_enforce_quantity(self):
        migration = (Path(__file__).parents[1] / "migrations" / "versions" /
                     "0003_core_food_platform.up.sql").read_text(encoding="utf-8")
        for function_name in ("create_allocation_from_eligibility", "accept_donation_request"):
            body = migration.split(f"CREATE FUNCTION public.{function_name}", 1)[1].split("$$;", 1)[0]
            self.assertIn("FOR UPDATE", body)
            self.assertIn("remaining_quantity_kg", body)
            self.assertIn("exclusive_allocation_requires_one_full_claim", body)

    def test_cross_org_capability_and_security_review_fixes(self):
        up_sql = (Path(__file__).parents[1] / "migrations" / "versions" /
                  "0003_core_food_platform.up.sql").read_text(encoding="utf-8")
        down_sql = (Path(__file__).parents[1] / "migrations" / "versions" /
                    "0003_core_food_platform.down.sql").read_text(encoding="utf-8")

        # H-001: Organization-scoped capability helper exists without auth.uid() membership
        helper_body = up_sql.split(
            "CREATE FUNCTION public.is_organization_capability_verified", 1
        )[1].split("$$;", 1)[0]
        self.assertIn("SECURITY DEFINER", helper_body)
        self.assertNotIn("auth.uid()", helper_body)
        self.assertIn("DROP FUNCTION public.is_organization_capability_verified(uuid, text);", down_sql)
        for fn in (
            "review_allocation_eligibility",
            "create_allocation_from_eligibility",
            "accept_donation_request",
            "confirm_allocation",
        ):
            fn_body = up_sql.split(f"CREATE FUNCTION public.{fn}", 1)[1].split("$$;", 1)[0]
            self.assertIn("public.is_organization_capability_verified(", fn_body)

        # H-002: Media upload policy aligns with default and verify_media_upload does not fake clean scan
        media_policy = up_sql.split("CREATE POLICY media_owner_pending_upload", 1)[1].split(";", 1)[0]
        self.assertIn("scan_status = 'not_configured'", media_policy)
        verify_body = up_sql.split("CREATE FUNCTION public.verify_media_upload", 1)[1].split("$$;", 1)[0]
        self.assertNotIn("scan_status = 'clean'", verify_body)

        # M-001 & M-003: confirm_allocation checks donation_version and blocks reviewer self-confirmation
        confirm_body = up_sql.split("CREATE FUNCTION public.confirm_allocation", 1)[1].split("$$;", 1)[0]
        self.assertIn("result_row.donation_version IS DISTINCT FROM d.version", confirm_body)
        self.assertIn("r.reviewer_user_id = auth.uid()", confirm_body)

        # M-002: Request INSERT policy blocks restricted organizations
        req_policy = up_sql.split("CREATE POLICY requests_verified_recipient_create", 1)[1].split(";", 1)[0]
        self.assertIn("NOT public.is_organization_restricted(requesting_organization_id)", req_policy)

    def test_tracking_media_reviewer_and_timezone_fixes(self):
        up_sql = (Path(__file__).parents[1] / "migrations" / "versions" /
                  "0003_core_food_platform.up.sql").read_text(encoding="utf-8")

        # Tracking records actual prev_status, requires clean scan_status (fail-closed), and closes exhausted donations
        tracking_body = up_sql.split("CREATE FUNCTION public.advance_tracking", 1)[1].split("$$;", 1)[0]
        self.assertIn("prev_status := t.current_status;", tracking_body)
        self.assertIn("t.id, prev_status, p_next_status", tracking_body)
        self.assertIn("m.scan_status = 'clean'", tracking_body)
        self.assertNotIn("not_configured", tracking_body)
        self.assertIn("UPDATE public.donations SET donation_status = 'closed'", tracking_body)

        # Storage object read check fails closed unless scan_status = 'clean'
        storage_body = up_sql.split("CREATE FUNCTION public.can_access_storage_object", 1)[1].split("$$;", 1)[0]
        self.assertIn("m.scan_status = 'clean'", storage_body)
        self.assertNotIn("not_configured", storage_body)

        # release_allocation cannot reopen cancelled, closed, or expired donations
        release_body = up_sql.split("CREATE FUNCTION public.release_allocation", 1)[1].split("$$;", 1)[0]
        self.assertIn("WHEN d.donation_status IN ('cancelled', 'closed')", release_body)
        self.assertIn("d.safe_consumption_deadline <= now()", release_body)

        # accept_donation_request blocks reviewer self-acceptance
        accept_body = up_sql.split("CREATE FUNCTION public.accept_donation_request", 1)[1].split("$$;", 1)[0]
        self.assertIn("review_row.reviewer_user_id = auth.uid()", accept_body)

        # Expiry checks use deterministic UTC date rather than session-dependent current_date
        self.assertNotIn("current_date", up_sql)
        self.assertIn("(now() AT TIME ZONE 'UTC')::date", up_sql)

    def test_lock_order_and_migration_dependency_contracts(self):
        versions_dir = Path(__file__).parents[1] / "migrations" / "versions"
        up_0001 = (versions_dir / "0001_organization_memberships.up.sql").read_text(encoding="utf-8")
        up_0002 = (versions_dir / "0002_platform_verification_reviewers.up.sql").read_text(encoding="utf-8")
        up_0003 = (versions_dir / "0003_core_food_platform.up.sql").read_text(encoding="utf-8")
        down_0001 = (versions_dir / "0001_organization_memberships.down.sql").read_text(encoding="utf-8")
        down_0002 = (versions_dir / "0002_platform_verification_reviewers.down.sql").read_text(encoding="utf-8")
        down_0003 = (versions_dir / "0003_core_food_platform.down.sql").read_text(encoding="utf-8")

        # Acyclic lock order: child (donation_requests / donation_allocations) -> donations -> tracking_records
        for fn, child_table in (
            ("accept_donation_request", "public.donation_requests"),
            ("confirm_allocation", "public.donation_allocations"),
            ("release_allocation", "public.donation_allocations"),
            ("advance_tracking", "public.donation_allocations"),
        ):
            body = up_0003.split(f"CREATE FUNCTION public.{fn}", 1)[1].split("$$;", 1)[0]
            child_idx = body.index(f"FROM {child_table}")
            donation_idx = body.index("FROM public.donations")
            self.assertLess(child_idx, donation_idx, f"{fn} must lock {child_table} before public.donations")
            if "FROM public.tracking_records" in body:
                tracking_idx = body.index("FROM public.tracking_records")
                self.assertLess(donation_idx, tracking_idx, f"{fn} must lock public.donations before public.tracking_records")

        # Dependency & rollback ordering checks
        self.assertIn("CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions", up_0001)
        self.assertIn("REFERENCES public.organizations(id)", up_0001)
        self.assertIn("ON public.organization_verifications", up_0002)
        self.assertIn("public.is_platform_safety_reviewer()", up_0003)
        self.assertIn("public.has_organization_role(", up_0003)
        self.assertIn("refusing destructive rollback", down_0001)
        self.assertIn("refusing to remove configured platform reviewers", down_0002)
        self.assertIn("0003 rollback refused", down_0003)


if __name__ == "__main__":
    unittest.main()
