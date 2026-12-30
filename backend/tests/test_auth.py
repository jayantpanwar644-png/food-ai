from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import unittest
from uuid import uuid4

import jwt
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.config import Settings
from app.core.security import AuthenticationError, verify_supabase_access_token
from app.api.routes.auth import identity
from app.core.security import AuthenticatedIdentity
from app.api.dependencies import get_current_identity
from fastapi import HTTPException


class FakeJwksClient:
    def __init__(self, key: object) -> None:
        self.key = key

    def get_signing_key_from_jwt(self, token: str) -> SimpleNamespace:
        return SimpleNamespace(key=self.key)


class SupabaseTokenTests(unittest.TestCase):
    def setUp(self) -> None:
        self.private_key = ec.generate_private_key(ec.SECP256R1())
        self.public_key = self.private_key.public_key()
        self.user_id = uuid4()
        self.settings = Settings(
            database_url=None,
            supabase_jwks_url="https://project.example/auth/v1/.well-known/jwks.json",
            supabase_issuer="https://project.example/auth/v1",
            supabase_audience="authenticated",
        )
        self.jwks = FakeJwksClient(self.public_key)

    def token(self, **overrides: object) -> str:
        now = datetime.now(timezone.utc)
        claims: dict[str, object] = {
            "sub": str(self.user_id),
            "email": "person@example.org",
            "aud": "authenticated",
            "role": "authenticated",
            "iss": "https://project.example/auth/v1",
            "iat": now,
            "exp": now + timedelta(minutes=5),
        }
        claims.update(overrides)
        return jwt.encode(claims, self.private_key, algorithm="ES256")

    def test_valid_signed_token_returns_uuid_identity(self) -> None:
        identity = verify_supabase_access_token(
            self.token(), self.settings, jwks_client=self.jwks  # type: ignore[arg-type]
        )

        self.assertEqual(identity.user_id, self.user_id)
        self.assertEqual(identity.email, "person@example.org")

    def test_invalid_audience_is_rejected(self) -> None:
        with self.assertRaises(AuthenticationError):
            verify_supabase_access_token(
                self.token(aud="wrong"),
                self.settings,
                jwks_client=self.jwks,  # type: ignore[arg-type]
            )

    def test_invalid_signature_is_rejected(self) -> None:
        other_private_key = ec.generate_private_key(ec.SECP256R1())
        now = datetime.now(timezone.utc)
        token = jwt.encode(
            {
                "sub": str(self.user_id),
                "aud": "authenticated",
                "iss": "https://project.example/auth/v1",
                "iat": now,
                "exp": now + timedelta(minutes=5),
            },
            other_private_key,
            algorithm="ES256",
        )

        with self.assertRaises(AuthenticationError):
            verify_supabase_access_token(
                token, self.settings, jwks_client=self.jwks  # type: ignore[arg-type]
            )

    def test_expired_token_is_rejected(self) -> None:
        now = datetime.now(timezone.utc)
        with self.assertRaises(AuthenticationError):
            verify_supabase_access_token(
                self.token(exp=now - timedelta(minutes=1)),
                self.settings,
                jwks_client=self.jwks,  # type: ignore[arg-type]
            )

    def test_non_uuid_subject_is_rejected(self) -> None:
        with self.assertRaises(AuthenticationError):
            verify_supabase_access_token(
                self.token(sub="not-a-uuid"),
                self.settings,
                jwks_client=self.jwks,  # type: ignore[arg-type]
            )

    def test_missing_issuer_configuration_fails_closed(self) -> None:
        settings = Settings(
            database_url=None,
            supabase_jwks_url=self.settings.supabase_jwks_url,
            supabase_issuer=None,
            supabase_audience="authenticated",
        )
        with self.assertRaises(AuthenticationError):
            verify_supabase_access_token(
                self.token(), settings, jwks_client=self.jwks  # type: ignore[arg-type]
            )


class IdentityResponseTests(unittest.TestCase):
    def test_missing_bearer_is_rejected(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            get_current_identity(None)  # type: ignore[arg-type]
        self.assertEqual(raised.exception.status_code, 401)

    def test_identity_response_contains_only_verified_identity_fields(self) -> None:
        user_id = uuid4()
        response = identity(AuthenticatedIdentity(user_id, "person@example.org"))

        self.assertEqual(response.model_dump(), {
            "id": user_id,
            "email": "person@example.org",
        })


if __name__ == "__main__":
    unittest.main()
