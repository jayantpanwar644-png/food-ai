from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import text

from app.api.dependencies import CurrentIdentity
from app.authz.platform import CurrentPlatformReviewer
from app.repositories import organizations as repository
from app.schemas.organizations import (
    CapabilityName,
    PlatformReviewerStatusResponse,
    VerificationDecision,
    VerificationResponse,
    VerificationReviewQueueItem,
)
from app.services.database import transaction

router = APIRouter(prefix="/platform/reviews", tags=["platform reviews"])


@router.get(
    "/me",
    response_model=PlatformReviewerStatusResponse,
)
def get_my_reviewer_status(
    identity: CurrentIdentity,
) -> PlatformReviewerStatusResponse:
    with transaction(identity) as connection:
        is_reviewer = connection.execute(
            text("SELECT public.is_platform_safety_reviewer()")
        ).scalar_one()
    return PlatformReviewerStatusResponse(is_reviewer=bool(is_reviewer))


@router.get(
    "/organization-verifications",
    response_model=list[VerificationReviewQueueItem],
)
def list_organization_verification_queue(
    reviewer: CurrentPlatformReviewer,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[VerificationReviewQueueItem]:
    with transaction(reviewer.identity) as connection:
        rows = repository.list_pending_verifications(connection, limit)
    return [VerificationReviewQueueItem.model_validate(row) for row in rows]


@router.get(
    "/organizations/{organization_id}/capabilities/{capability}/verifications",
    response_model=list[VerificationResponse],
)
def list_organization_capability_verification_history(
    organization_id: UUID,
    capability: CapabilityName,
    reviewer: CurrentPlatformReviewer,
) -> list[VerificationResponse]:
    with transaction(reviewer.identity) as connection:
        rows = repository.get_capability_verifications(
            connection,
            organization_id,
            capability.value,
        )
    return [VerificationResponse.model_validate(row) for row in rows]


@router.patch(
    "/organization-verifications/{verification_id}",
    response_model=VerificationResponse,
)
def decide_organization_verification(
    verification_id: UUID,
    payload: VerificationDecision,
    reviewer: CurrentPlatformReviewer,
) -> VerificationResponse:
    with transaction(reviewer.identity) as connection:
        repository.ensure_user_profile(
            connection,
            reviewer.identity.user_id,
            reviewer.identity.email,
        )
        row = repository.decide_capability_verification(
            connection,
            verification_id,
            payload.status,
            payload.decision_reason,
        )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="verification_not_pending",
        )
    return VerificationResponse.model_validate(row)
