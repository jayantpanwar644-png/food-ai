from functools import lru_cache
from contextlib import contextmanager
import json
import sys
from typing import Iterator

from app.core.config import get_settings
from app.core.security import AuthenticatedIdentity


class DatabaseUnavailable(RuntimeError):
    """The configured PostgreSQL service cannot serve this request."""


class DatabaseRejected(RuntimeError):
    """A safe client error returned by a constrained database operation."""

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _normalize_database_url(database_url: str) -> str:
    from urllib.parse import quote

    if database_url.startswith("postgres://"):
        database_url = "postgresql+psycopg://" + database_url[len("postgres://") :]
    elif database_url.startswith("postgresql://"):
        database_url = "postgresql+psycopg://" + database_url[len("postgresql://") :]
    elif not database_url.startswith("postgresql+psycopg://"):
        raise ValueError("SUPABASE_DB_URL must use postgresql+psycopg://")

    scheme, rest = database_url.split("://", 1)
    authority, sep, tail = rest.partition("/")
    if authority.count("@") > 1:
        userinfo, hostport = authority.rsplit("@", 1)
        if ":" in userinfo:
            user, password = userinfo.split(":", 1)
            userinfo = f"{user}:{quote(password, safe='')}"
        authority = f"{userinfo}@{hostport}"
        database_url = f"{scheme}://{authority}{sep}{tail}"
    return database_url


@lru_cache(maxsize=1)
def _engine(database_url: str):
    from sqlalchemy import create_engine

    database_url = _normalize_database_url(database_url)
    return create_engine(
        database_url,
        pool_size=4,
        max_overflow=2,
        pool_timeout=10,
        pool_pre_ping=True,
        connect_args={"connect_timeout": 5},
    )


def probe_database(database_url: str) -> None:
    """Open one bounded connection and verify the configured PostgreSQL."""
    from sqlalchemy import text

    with _engine(database_url).connect() as connection:
        connection.execute(text("SELECT 1"))


def set_authenticated_identity(connection, identity: AuthenticatedIdentity) -> None:
    """Set only verified identity claims within the caller's open transaction."""
    from sqlalchemy import text

    claims = {
        "sub": str(identity.user_id),
        "role": "authenticated",
        "aud": "authenticated",
    }
    connection.execute(text("SET LOCAL ROLE authenticated"))
    connection.execute(
        text("SELECT set_config('request.jwt.claims', :claims, true)"),
        {"claims": json.dumps(claims, separators=(",", ":"))},
    )
    connection.execute(
        text("SELECT set_config('request.jwt.claim.sub', :subject, true)"),
        {"subject": str(identity.user_id)},
    )
    connection.execute(
        text("SELECT set_config('request.jwt.claim.role', 'authenticated', true)")
    )
    # This non-secret marker distinguishes trusted API-mediated upload
    # verification from direct client SQL/RPC calls. It is transaction-local.
    connection.execute(
        text("SELECT set_config('foodbridge.api_context', 'server', true)")
    )


@contextmanager
def transaction(identity: AuthenticatedIdentity) -> Iterator[object]:
    """Open a bounded transaction and bind verified identity transaction-locally.

    SET LOCAL and set_config(..., true) are cleared by PostgreSQL on both
    commit and rollback before the pooled connection is returned.
    """
    settings = get_settings()
    if not settings.database_url:
        raise DatabaseUnavailable("database_not_configured")

    try:
        manager = _engine(settings.database_url).begin()
        connection = manager.__enter__()
    except Exception as exc:
        raise DatabaseUnavailable("database_unavailable") from exc

    try:
        set_authenticated_identity(connection, identity)
    except Exception as exc:
        manager.__exit__(*sys.exc_info())
        raise DatabaseUnavailable("database_unavailable") from exc

    try:
        yield connection
    except BaseException as exc:
        manager.__exit__(*sys.exc_info())
        from sqlalchemy.exc import SQLAlchemyError

        if isinstance(exc, SQLAlchemyError):
            original = getattr(exc, "orig", None)
            sqlstate = getattr(original, "sqlstate", None)
            print(
    f"[LOCAL DB DEBUG] SQLSTATE={sqlstate} "
    f"ERROR={getattr(original, 'message', str(original))}"
)
            safe_status = {
                "42501": (403, "operation_forbidden"),
                "P0002": (404, "record_not_found"),
                "22023": (422, "invalid_operation"),
                "23503": (409, "related_record_conflict"),
                "23505": (409, "duplicate_record"),
                "23514": (409, "state_invariant_conflict"),
                "55000": (409, "state_conflict"),
            }.get(sqlstate)
            if safe_status:
                raise DatabaseRejected(*safe_status) from exc
            raise DatabaseUnavailable("database_unavailable") from exc
        raise
    else:
        try:
            manager.__exit__(None, None, None)
        except Exception as exc:
            raise DatabaseUnavailable("database_unavailable") from exc
