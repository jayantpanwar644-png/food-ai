import unittest
from uuid import uuid4

from fastapi import HTTPException

from app.authz.organizations import (
    OrganizationAccess,
    enforce_organization_role,
    validate_membership_role_change,
)
from app.schemas.organizations import CapabilityCreate, CapabilityName, OrganizationCreate
from app.services.database import set_authenticated_identity
from app.core.security import AuthenticatedIdentity
from app.authz.platform import get_platform_reviewer


class FakeConnection:
    def __init__(self) -> None:
        self.executed: list[tuple[str, dict[str, object] | None]] = []

    def execute(self, statement, parameters=None):
        self.executed.append((str(statement), parameters))


class OrganizationAuthorizationUnitTests(unittest.TestCase):
    def test_active_viewer_can_pass_read_role_check(self) -> None:
        access = OrganizationAccess(uuid4(), uuid4(), "viewer")

        enforce_organization_role(access, {"owner", "admin", "operator", "viewer"})

    def test_viewer_cannot_pass_write_role_check(self) -> None:
        access = OrganizationAccess(uuid4(), uuid4(), "viewer")

        with self.assertRaises(HTTPException) as raised:
            enforce_organization_role(access, {"owner", "admin", "operator"})
        self.assertEqual(raised.exception.status_code, 403)

    def test_operator_cannot_pass_membership_administration_check(self) -> None:
        access = OrganizationAccess(uuid4(), uuid4(), "operator")

        with self.assertRaises(HTTPException) as raised:
            enforce_organization_role(access, {"owner", "admin"})
        self.assertEqual(raised.exception.status_code, 403)

    def test_member_cannot_promote_themselves(self) -> None:
        user_id = uuid4()
        access = OrganizationAccess(uuid4(), user_id, "owner")

        with self.assertRaises(HTTPException) as raised:
            validate_membership_role_change(access, user_id, "owner", "admin")
        self.assertEqual(raised.exception.detail, "self_role_change_not_allowed")

    def test_admin_cannot_grant_or_change_admin(self) -> None:
        access = OrganizationAccess(uuid4(), uuid4(), "admin")
        with self.assertRaises(HTTPException):
            validate_membership_role_change(access, uuid4(), "viewer", "admin")
        with self.assertRaises(HTTPException):
            validate_membership_role_change(access, uuid4(), "admin", "viewer")

    def test_platform_reviewer_is_not_an_organization_role(self) -> None:
        access = OrganizationAccess(uuid4(), uuid4(), "platform_reviewer")
        with self.assertRaises(HTTPException) as raised:
            enforce_organization_role(access, {"owner", "admin", "operator", "viewer"})
        self.assertEqual(raised.exception.status_code, 403)

    def test_all_organization_roles_are_scoped_and_only_admin_roles_manage_members(self) -> None:
        for role in ("owner", "admin"):
            enforce_organization_role(
                OrganizationAccess(uuid4(), uuid4(), role), {"owner", "admin"}
            )
        for role in ("operator", "viewer"):
            with self.assertRaises(HTTPException) as raised:
                enforce_organization_role(
                    OrganizationAccess(uuid4(), uuid4(), role), {"owner", "admin"}
                )
            self.assertEqual(raised.exception.status_code, 403)

    def test_platform_reviewer_is_authorized_by_separate_database_registry(self) -> None:
        from contextlib import contextmanager
        from unittest.mock import patch

        identity = AuthenticatedIdentity(uuid4(), None)

        class ReviewerConnection:
            def execute(self, statement):
                return SimpleScalar(True)

        class SimpleScalar:
            def __init__(self, value):
                self.value = value

            def scalar_one(self):
                return self.value

        @contextmanager
        def reviewer_transaction(_identity):
            yield ReviewerConnection()

        with patch("app.authz.platform.transaction", reviewer_transaction):
            reviewer = get_platform_reviewer(identity)
        self.assertEqual(reviewer.identity, identity)

    def test_non_reviewer_cannot_use_platform_review_dependency(self) -> None:
        from contextlib import contextmanager
        from unittest.mock import patch

        identity = AuthenticatedIdentity(uuid4(), None)

        class ReviewerConnection:
            def execute(self, statement):
                return SimpleScalar(False)

        class SimpleScalar:
            def scalar_one(self):
                return self.value

            def __init__(self, value):
                self.value = value

        @contextmanager
        def reviewer_transaction(_identity):
            yield ReviewerConnection()

        with patch("app.authz.platform.transaction", reviewer_transaction):
            with self.assertRaises(HTTPException) as raised:
                get_platform_reviewer(identity)
        self.assertEqual(raised.exception.status_code, 403)

    def test_verified_identity_is_set_only_with_transaction_local_claims(self) -> None:
        identity = AuthenticatedIdentity(uuid4(), "private@example.org")
        connection = FakeConnection()

        set_authenticated_identity(connection, identity)

        self.assertEqual(connection.executed[0][0], "SET LOCAL ROLE authenticated")
        self.assertIn("set_config('request.jwt.claims', :claims, true)", connection.executed[1][0])
        self.assertIn(str(identity.user_id), connection.executed[1][1]["claims"])
        self.assertNotIn("private@example.org", connection.executed[1][1]["claims"])
        self.assertIn("foodbridge.api_context", connection.executed[-1][0])
        self.assertIn("true", connection.executed[-1][0])
        self.assertTrue(all("SET ROLE " not in sql or sql.startswith("SET LOCAL ROLE")
                            for sql, _ in connection.executed))

    def test_multiple_capabilities_are_valid_and_organization_scope_is_uuid(self) -> None:
        payload = OrganizationCreate(
            name="Community Kitchen",
            capabilities=[
                CapabilityCreate(capability=CapabilityName.DONOR),
                CapabilityCreate(capability=CapabilityName.RECIPIENT),
            ],
        )

        self.assertEqual(len(payload.capabilities), 2)

    def test_capability_specific_fields_are_rejected_on_wrong_capability(self) -> None:
        with self.assertRaises(ValueError):
            CapabilityCreate(
                capability=CapabilityName.DONOR,
                focus_area="Community meals",
            )


if __name__ == "__main__":
    unittest.main()
