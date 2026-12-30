from dataclasses import dataclass
from uuid import UUID

from fastapi import Depends, HTTPException, status

from app.api.dependencies import CurrentIdentity
from app.services.database import transaction


@dataclass(frozen=True)
class OrganizationAccess:
    organization_id: UUID
    user_id: UUID
    role: str


def get_organization_access(
    organization_id: UUID,
    identity: CurrentIdentity,
) -> OrganizationAccess:
    """Require an active membership; never infer org scope from token metadata."""
    from sqlalchemy import text

    with transaction(identity) as connection:
        row = connection.execute(
            text(
                """
                SELECT membership_role
                  FROM public.organization_memberships
                 WHERE organization_id = :organization_id
                   AND user_id = :user_id
                   AND membership_status = 'active'
                """
            ),
            {"organization_id": organization_id, "user_id": identity.user_id},
        ).mappings().first()

    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="organization_not_found")
    return OrganizationAccess(organization_id, identity.user_id, row["membership_role"])


def enforce_organization_role(access: OrganizationAccess, allowed_roles: set[str]) -> None:
    if access.role not in allowed_roles:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="insufficient_organization_role")


def validate_membership_role_change(
    actor: OrganizationAccess,
    target_user_id: UUID,
    target_role: str,
    requested_role: str,
) -> None:
    if target_user_id == actor.user_id:
        raise HTTPException(status_code=403, detail="self_role_change_not_allowed")
    if target_role == "owner":
        raise HTTPException(status_code=403, detail="owner_role_is_immutable")
    if requested_role == "owner":
        raise HTTPException(status_code=422, detail="owner_transfer_not_available")
    if actor.role == "admin" and (target_role == "admin" or requested_role == "admin"):
        raise HTTPException(status_code=403, detail="admin_cannot_change_admin")
    enforce_organization_role(actor, {"owner", "admin"})


def require_organization_roles(*allowed_roles: str):
    allowed = set(allowed_roles)

    def dependency(
        access: OrganizationAccess = Depends(get_organization_access),
    ) -> OrganizationAccess:
        enforce_organization_role(access, allowed)
        return access

    return dependency
