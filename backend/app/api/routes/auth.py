from fastapi import APIRouter

from app.api.dependencies import CurrentIdentity
from app.schemas.auth import IdentityResponse

router = APIRouter(prefix="/auth", tags=["authentication"])


@router.get("/identity", response_model=IdentityResponse)
def identity(current_identity: CurrentIdentity) -> IdentityResponse:
    """Return only identity claims from a verified Supabase access token.

    This is not a profile endpoint. Organization and profile data require the
    unresolved membership/RLS design and remain unavailable here.
    """
    return IdentityResponse(
        id=current_identity.user_id,
        email=current_identity.email,
    )
