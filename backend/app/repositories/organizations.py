from typing import Any
from uuid import UUID


def _text(statement: str):
    from sqlalchemy import text

    return text(statement)


def ensure_user_profile(connection, user_id: UUID, email: str | None) -> None:
    connection.execute(
        _text(
            """
            INSERT INTO public.users (id, email)
            VALUES (:user_id, :email)
            ON CONFLICT (id) DO NOTHING
            """
        ),
        {"user_id": user_id, "email": email},
    )


def create_organization(connection, user_id: UUID, payload, email: str | None) -> UUID:
    ensure_user_profile(connection, user_id, email)
    onboarding_key = (
        payload.onboarding_key.strip()
        if getattr(payload, "onboarding_key", None)
        else None
    )
    row = connection.execute(
        _text(
            """
            INSERT INTO public.organizations
                (name, address, city, contact_person, contact_phone,
                 location, created_by_user_id, onboarding_key)
            VALUES (
                :name, :address, :city, :contact_person, :contact_phone,
                CASE WHEN CAST(:latitude AS double precision) IS NULL THEN NULL
                     ELSE extensions.ST_SetSRID(
                         extensions.ST_MakePoint(
                             CAST(:longitude AS double precision),
                             CAST(:latitude AS double precision)
                         ), 4326
                     )::extensions.geography END,
                :user_id,
                :onboarding_key
            )
            ON CONFLICT (created_by_user_id, onboarding_key)
                WHERE onboarding_key IS NOT NULL AND deleted_at IS NULL
                DO NOTHING
            RETURNING id
            """
        ),
        {
            "name": payload.name.strip(),
            "address": payload.address,
            "city": payload.city,
            "contact_person": payload.contact_person,
            "contact_phone": payload.contact_phone,
            "latitude": payload.latitude,
            "longitude": payload.longitude,
            "user_id": user_id,
            "onboarding_key": onboarding_key,
        },
    ).mappings().first()
    if row is None and onboarding_key is not None:
        existing = connection.execute(
            _text(
                """
                SELECT id
                  FROM public.organizations
                 WHERE created_by_user_id = :user_id
                   AND onboarding_key = :onboarding_key
                   AND deleted_at IS NULL
                """
            ),
            {"user_id": user_id, "onboarding_key": onboarding_key},
        ).mappings().first()
        if existing is not None:
            return existing["id"]
    if row is None:
        raise RuntimeError("organization_insert_failed")
    organization_id = row["id"]

    # Only the creator can insert their initial owner membership under RLS.
    connection.execute(
        _text(
            """
            INSERT INTO public.organization_memberships
                (organization_id, user_id, membership_role, membership_status)
            VALUES (:organization_id, :user_id, 'owner', 'active')
            """
        ),
        {"organization_id": organization_id, "user_id": user_id},
    )

    for capability in payload.capabilities:
        connection.execute(
            _text(
                """
                INSERT INTO public.organization_capabilities
                    (organization_id, capability, organization_type, focus_area,
                     registration_number, fssai_license, service_radius_km,
                     beneficiary_capacity)
                VALUES (:organization_id, :capability, :organization_type,
                        :focus_area, :registration_number, :fssai_license,
                        :service_radius_km, :beneficiary_capacity)
                """
            ),
            {
                "organization_id": organization_id,
                "capability": capability.capability.value,
                "organization_type": capability.organization_type,
                "focus_area": capability.focus_area,
                "registration_number": capability.registration_number,
                "fssai_license": capability.fssai_license,
                "service_radius_km": capability.service_radius_km,
                "beneficiary_capacity": capability.beneficiary_capacity,
            },
        )
    return organization_id


def list_my_organization_ids(connection, user_id: UUID) -> list[UUID]:
    rows = connection.execute(
        _text(
            """
            SELECT organization_id
              FROM public.organization_memberships
             WHERE user_id = :user_id AND membership_status = 'active'
             ORDER BY created_at, organization_id
            """
        ),
        {"user_id": user_id},
    ).mappings().all()
    return [row["organization_id"] for row in rows]


def get_organization(connection, organization_id: UUID) -> dict[str, Any] | None:
    row = connection.execute(
        _text(
            """
            SELECT id, name, address, city, contact_person, contact_phone,
                   extensions.ST_Y(location::extensions.geometry) AS latitude,
                   extensions.ST_X(location::extensions.geometry) AS longitude,
                   created_by_user_id, created_at, updated_at
              FROM public.organizations
             WHERE id = :organization_id AND deleted_at IS NULL
            """
        ),
        {"organization_id": organization_id},
    ).mappings().first()
    if row is None:
        return None

    capabilities = connection.execute(
        _text(
            """
            SELECT c.capability, c.is_enabled, c.organization_type, c.focus_area,
                   c.registration_number, c.fssai_license, c.service_radius_km,
                   c.beneficiary_capacity,
                   COALESCE((
                       SELECT v.status
                         FROM public.organization_verifications v
                        WHERE v.organization_id = c.organization_id
                          AND v.capability = c.capability
                        ORDER BY v.submitted_at DESC, v.id DESC
                        LIMIT 1
                   ), 'unsubmitted') AS verification_status
              FROM public.organization_capabilities c
             WHERE c.organization_id = :organization_id
             ORDER BY c.capability
            """
        ),
        {"organization_id": organization_id},
    ).mappings().all()
    result = dict(row)
    result["capabilities"] = [dict(capability) for capability in capabilities]
    return result


def update_organization(connection, organization_id: UUID, changes: dict[str, Any]) -> None:
    allowed_columns = {
        "name",
        "address",
        "city",
        "contact_person",
        "contact_phone",
    }
    sets: list[str] = []
    params: dict[str, Any] = {"organization_id": organization_id}
    for column in allowed_columns:
        if column in changes:
            sets.append(f"{column} = :{column}")
            params[column] = changes[column].strip() if column == "name" and changes[column] else changes[column]
    if "latitude" in changes:
        sets.append(
            "location = CASE WHEN :latitude IS NULL THEN NULL ELSE "
            "extensions.ST_SetSRID(extensions.ST_MakePoint(:longitude, :latitude), 4326) "
            "::extensions.geography END"
        )
        params["latitude"] = changes["latitude"]
        params["longitude"] = changes["longitude"]
    if not sets:
        return
    sets.append("updated_at = now()")
    connection.execute(
        _text(
            "UPDATE public.organizations SET "
            + ", ".join(sets)
            + " WHERE id = :organization_id AND deleted_at IS NULL"
        ),
        params,
    )


def list_organization_members(connection, organization_id: UUID) -> list[dict[str, Any]]:
    rows = connection.execute(
        _text(
            """
            SELECT m.organization_id, m.user_id, u.full_name, m.membership_role,
                   m.membership_status, m.created_at, m.deactivated_at
              FROM public.organization_memberships m
              LEFT JOIN public.users u ON u.id = m.user_id
             WHERE m.organization_id = :organization_id
             ORDER BY CASE m.membership_role
                        WHEN 'owner' THEN 0 WHEN 'admin' THEN 1
                        WHEN 'operator' THEN 2 ELSE 3 END,
                      m.created_at, m.user_id
            """
        ),
        {"organization_id": organization_id},
    ).mappings().all()
    return [dict(row) for row in rows]


def get_membership_role(connection, organization_id: UUID, user_id: UUID) -> str | None:
    row = connection.execute(
        _text(
            """
            SELECT membership_role
              FROM public.organization_memberships
             WHERE organization_id = :organization_id
               AND user_id = :user_id
               AND membership_status = 'active'
            """
        ),
        {"organization_id": organization_id, "user_id": user_id},
    ).mappings().first()
    return row["membership_role"] if row else None


def change_membership_role(
    connection, organization_id: UUID, user_id: UUID, new_role: str
) -> str:
    row = connection.execute(
        _text(
            """SELECT public.change_organization_membership_role(
                :organization_id, :user_id, :new_role
            ) AS membership_role"""
        ),
        {
            "organization_id": organization_id,
            "user_id": user_id,
            "new_role": new_role,
        },
    ).mappings().one()
    return row["membership_role"]


def deactivate_membership(connection, organization_id: UUID, user_id: UUID) -> None:
    connection.execute(
        _text(
            """SELECT public.deactivate_organization_membership(
                :organization_id, :user_id
            )"""
        ),
        {"organization_id": organization_id, "user_id": user_id},
    )


def get_capability_verifications(
    connection, organization_id: UUID, capability: str
) -> list[dict[str, Any]]:
    rows = connection.execute(
        _text(
            """
            SELECT id, organization_id, capability, status, submitted_by_user_id,
                   reviewer_user_id, submission_note, decision_reason,
                   submitted_at, decided_at
              FROM public.organization_verifications
             WHERE organization_id = :organization_id AND capability = :capability
             ORDER BY submitted_at DESC, id DESC
            """
        ),
        {"organization_id": organization_id, "capability": capability},
    ).mappings().all()
    return [dict(row) for row in rows]


def capability_exists(connection, organization_id: UUID, capability: str) -> bool:
    row = connection.execute(
        _text(
            """
            SELECT 1 FROM public.organization_capabilities
             WHERE organization_id = :organization_id AND capability = :capability
            """
        ),
        {"organization_id": organization_id, "capability": capability},
    ).first()
    return row is not None


def submit_capability_verification(
    connection,
    organization_id: UUID,
    capability: str,
    submitted_by_user_id: UUID,
    submission_note: str | None,
) -> dict[str, Any]:
    row = connection.execute(
        _text(
            """
            INSERT INTO public.organization_verifications
                (organization_id, capability, status, submitted_by_user_id, submission_note)
            SELECT c.organization_id, c.capability, 'submitted', :user_id, :submission_note
              FROM public.organization_capabilities c
             WHERE c.organization_id = :organization_id AND c.capability = :capability
            RETURNING id, organization_id, capability, status, submitted_by_user_id,
                      reviewer_user_id, submission_note, decision_reason,
                      submitted_at, decided_at
            """
        ),
        {
            "organization_id": organization_id,
            "capability": capability,
            "user_id": submitted_by_user_id,
            "submission_note": submission_note,
        },
    ).mappings().first()
    return dict(row) if row is not None else None


def list_pending_verifications(connection, limit: int) -> list[dict[str, Any]]:
    rows = connection.execute(
        _text(
            """
            SELECT id,
                   organization_id,
                   organization_name,
                   organization_type,
                   focus_area,
                   city,
                   fssai_license,
                   registration_number,
                   capability,
                   submitted_by_user_id,
                   submission_note,
                   submitted_at
              FROM public.list_pending_organization_verifications(:limit)
            """
        ),
        {"limit": limit},
    ).mappings().all()
    return [dict(row) for row in rows]


def decide_capability_verification(
    connection,
    verification_id: UUID,
    decision: str,
    decision_reason: str | None,
) -> dict[str, Any] | None:
    row = connection.execute(
        _text(
            """
            SELECT r.* FROM public.review_organization_verification(
                :verification_id, :decision, :decision_reason
            ) AS r
            """
        ),
        {
            "verification_id": verification_id,
            "decision": decision,
            "decision_reason": decision_reason,
        },
    ).mappings().first()
    return dict(row) if row is not None else None
