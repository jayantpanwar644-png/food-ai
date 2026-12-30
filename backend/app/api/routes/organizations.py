from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.api.dependencies import CurrentIdentity
from app.authz.organizations import (
    OrganizationAccess,
    get_organization_access,
    require_organization_roles,
    validate_membership_role_change,
)
from app.repositories import organizations as repository
from app.schemas.organizations import (
    CapabilityName,
    MembershipRole,
    MembershipRoleUpdate,
    OrganizationCreate,
    OrganizationMemberResponse,
    OrganizationResponse,
    OrganizationUpdate,
    VerificationResponse,
    VerificationSubmit,
)
from app.services.database import transaction

router = APIRouter(prefix="/organizations", tags=["organizations"])
OrganizationMember = Annotated[OrganizationAccess, Depends(get_organization_access)]
OrganizationAdmin = Annotated[
    OrganizationAccess,
    Depends(require_organization_roles("owner", "admin")),
]


@router.post("", response_model=OrganizationResponse, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    identity: CurrentIdentity,
) -> OrganizationResponse:
    with transaction(identity) as connection:
        organization_id = repository.create_organization(
            connection,
            identity.user_id,
            payload,
            identity.email,
        )
        organization = repository.get_organization(connection, organization_id)
    if organization is None:
        raise HTTPException(status_code=500, detail="organization_create_failed")
    return OrganizationResponse.model_validate(organization)


@router.get("", response_model=list[OrganizationResponse])
def get_my_organizations(identity: CurrentIdentity) -> list[OrganizationResponse]:
    with transaction(identity) as connection:
        ids = repository.list_my_organization_ids(connection, identity.user_id)
        organizations = [
            repository.get_organization(connection, organization_id)
            for organization_id in ids
        ]
    return [OrganizationResponse.model_validate(row) for row in organizations if row]


@router.get("/{organization_id}", response_model=OrganizationResponse)
def get_organization(
    organization_id: UUID,
    access: OrganizationMember,
) -> OrganizationResponse:
    with transaction_for_access(access) as connection:
        organization = repository.get_organization(connection, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="organization_not_found")
    return OrganizationResponse.model_validate(organization)


@router.patch("/{organization_id}", response_model=OrganizationResponse)
def update_organization(
    organization_id: UUID,
    payload: OrganizationUpdate,
    access: OrganizationAdmin,
) -> OrganizationResponse:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="empty_organization_update")
    with transaction_for_access(access) as connection:
        repository.update_organization(connection, organization_id, changes)
        organization = repository.get_organization(connection, organization_id)
    if organization is None:
        raise HTTPException(status_code=404, detail="organization_not_found")
    return OrganizationResponse.model_validate(organization)


@router.get("/{organization_id}/members", response_model=list[OrganizationMemberResponse])
def list_members(
    organization_id: UUID,
    access: OrganizationMember,
) -> list[OrganizationMemberResponse]:
    with transaction_for_access(access) as connection:
        members = repository.list_organization_members(connection, organization_id)
    return [OrganizationMemberResponse.model_validate(row) for row in members]


@router.patch(
    "/{organization_id}/members/{member_user_id}",
    response_model=OrganizationMemberResponse,
)
def change_member_role(
    organization_id: UUID,
    member_user_id: UUID,
    payload: MembershipRoleUpdate,
    access: OrganizationAdmin,
) -> OrganizationMemberResponse:
    with transaction_for_access(access) as connection:
        target_role = repository.get_membership_role(
            connection, organization_id, member_user_id
        )
        if target_role is None:
            raise HTTPException(status_code=404, detail="member_not_found")
        validate_membership_role_change(
            access,
            member_user_id,
            target_role,
            payload.membership_role.value,
        )
        repository.change_membership_role(
            connection,
            organization_id,
            member_user_id,
            payload.membership_role.value,
        )
        member = next(
            item
            for item in repository.list_organization_members(connection, organization_id)
            if item["user_id"] == member_user_id
        )
    return OrganizationMemberResponse.model_validate(member)


@router.delete(
    "/{organization_id}/members/{member_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def deactivate_member(
    organization_id: UUID,
    member_user_id: UUID,
    access: OrganizationAdmin,
) -> Response:
    with transaction_for_access(access) as connection:
        target_role = repository.get_membership_role(
            connection, organization_id, member_user_id
        )
        if target_role is None:
            raise HTTPException(status_code=404, detail="member_not_found")
        if target_role == "owner":
            raise HTTPException(status_code=403, detail="owner_deactivation_not_available")
        if access.role == "admin" and target_role == "admin":
            raise HTTPException(status_code=403, detail="admin_cannot_deactivate_admin")
        repository.deactivate_membership(connection, organization_id, member_user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{organization_id}/capabilities/{capability}/verifications",
    response_model=list[VerificationResponse],
)
def get_capability_verifications(
    organization_id: UUID,
    capability: CapabilityName,
    access: OrganizationMember,
) -> list[VerificationResponse]:
    with transaction_for_access(access) as connection:
        if not repository.capability_exists(connection, organization_id, capability.value):
            raise HTTPException(status_code=404, detail="capability_not_found")
        rows = repository.get_capability_verifications(
            connection, organization_id, capability.value
        )
    return [VerificationResponse.model_validate(row) for row in rows]


@router.post(
    "/{organization_id}/capabilities/{capability}/verifications",
    response_model=VerificationResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_capability_verification(
    organization_id: UUID,
    capability: CapabilityName,
    payload: VerificationSubmit,
    access: OrganizationAdmin,
) -> VerificationResponse:
    with transaction_for_access(access) as connection:
        row = repository.submit_capability_verification(
            connection,
            organization_id,
            capability.value,
            access.user_id,
            payload.submission_note,
        )
    if row is None:
        raise HTTPException(status_code=404, detail="capability_not_found")
    return VerificationResponse.model_validate(row)


def transaction_for_access(access: OrganizationAccess):
    """Use the same verified subject under transaction-local RLS context."""
    from app.core.security import AuthenticatedIdentity

    return transaction(AuthenticatedIdentity(access.user_id, None))
