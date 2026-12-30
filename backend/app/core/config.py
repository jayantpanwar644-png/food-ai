from dataclasses import dataclass
from functools import lru_cache
import os


@dataclass(frozen=True)
class Settings:
    database_url: str | None
    supabase_jwks_url: str | None
    supabase_issuer: str | None
    supabase_audience: str
    supabase_url: str | None = None
    supabase_publishable_key: str | None = None
    supabase_storage_bucket: str | None = None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Read only non-secret configuration from the process environment."""
    database_url = os.getenv("SUPABASE_DB_URL")
    return Settings(
        database_url=database_url.strip() if database_url else None,
        supabase_jwks_url=os.getenv("SUPABASE_JWKS_URL"),
        supabase_issuer=os.getenv("SUPABASE_JWT_ISSUER"),
        supabase_audience=os.getenv("SUPABASE_JWT_AUDIENCE", "authenticated"),
        supabase_url=os.getenv("SUPABASE_URL"),
        supabase_publishable_key=os.getenv("SUPABASE_PUBLISHABLE_KEY"),
        supabase_storage_bucket=os.getenv("SUPABASE_STORAGE_BUCKET"),
    )
