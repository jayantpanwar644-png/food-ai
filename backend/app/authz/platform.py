from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, status
from sqlalchemy import text

from app.api.dependencies import CurrentIdentity
from app.core.security import AuthenticatedIdentity
from app.services.database import transaction


@dataclass(frozen=True)
class PlatformReviewer:
    identity: AuthenticatedIdentity


def get_platform_reviewer(identity: CurrentIdentity) -> PlatformReviewer:
    """Require a reviewer provisioned in the protected database registry.

    Reviewer authority is deliberately independent of organization membership
    and of user-editable JWT metadata.
    """
    with transaction(identity) as connection:
        is_reviewer = connection.execute(
            text("SELECT public.is_platform_safety_reviewer()")
        ).scalar_one()
    if not is_reviewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="platform_reviewer_required",
        )
    return PlatformReviewer(identity)


CurrentPlatformReviewer = Annotated[
    PlatformReviewer,
    Depends(get_platform_reviewer),
]
