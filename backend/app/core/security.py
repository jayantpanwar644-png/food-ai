from dataclasses import dataclass, field
from uuid import UUID

import jwt
from jwt import PyJWKClient

from app.core.config import Settings


class AuthenticationError(Exception):
    """Raised when the bearer token cannot establish a trusted identity."""


@dataclass(frozen=True)
class AuthenticatedIdentity:
    user_id: UUID
    email: str | None
    access_token: str | None = field(default=None, repr=False, compare=False)


def verify_supabase_access_token(
    token: str,
    settings: Settings,
    *,
    jwks_client: PyJWKClient | None = None,
) -> AuthenticatedIdentity:
    """Validate a Supabase JWT signature and standard claims before using sub."""
    if not settings.supabase_jwks_url or not settings.supabase_issuer:
        raise AuthenticationError("authentication_not_configured")

    try:
        client = jwks_client or PyJWKClient(settings.supabase_jwks_url, timeout=3)
        signing_key = client.get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            signing_key,
            algorithms=["ES256", "RS256"],
            audience=settings.supabase_audience,
            issuer=settings.supabase_issuer,
            options={"require": ["exp", "iat", "iss", "aud", "sub", "role"]},
        )
        if claims["role"] != "authenticated":
            raise AuthenticationError("invalid_access_token")
        user_id = UUID(claims["sub"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError, AttributeError) as exc:
        raise AuthenticationError("invalid_access_token") from exc

    email = claims.get("email")
    return AuthenticatedIdentity(
        user_id=user_id,
        email=email if isinstance(email, str) else None,
        access_token=token,
    )
