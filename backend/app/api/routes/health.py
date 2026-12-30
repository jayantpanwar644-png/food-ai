from fastapi import APIRouter, HTTPException, status

from app.core.config import get_settings
from app.services.database import probe_database

router = APIRouter()


@router.get("/health/live", status_code=200, tags=["health"])
def liveness() -> dict[str, str]:
    """Report that the API process can serve requests."""
    return {"status": "ok"}


@router.get("/health/ready", status_code=200, tags=["health"])
def readiness() -> dict[str, str]:
    """Report ready only after the configured PostgreSQL responds to SELECT 1."""
    settings = get_settings()
    if not settings.database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="database_not_configured",
        )

    try:
        probe_database(settings.database_url)
    except Exception as exc:
        # Keep credentials and provider error details out of the HTTP response.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="database_unavailable",
        ) from exc

    return {"status": "ready", "database": "ok"}
