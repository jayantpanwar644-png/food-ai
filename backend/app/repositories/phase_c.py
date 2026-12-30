from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import text


def _row(result) -> dict[str, Any] | None:
    row = result.mappings().first()
    return dict(row) if row is not None else None


def _rows(result) -> list[dict[str, Any]]:
    return [dict(row) for row in result.mappings().all()]


def ensure_profile(connection, user_id: UUID, email: str | None) -> None:
    connection.execute(
        text("INSERT INTO public.users (id, email) VALUES (:id, :email) ON CONFLICT (id) DO NOTHING"),
        {"id": user_id, "email": email},
    )


def list_rows(connection, table: str, order: str, limit: int, offset: int, where: str = "true", params: dict | None = None):
    # table/order/where are constants owned by this module, never user input.
    if table == "allocation_eligibility_results":
        selection = ("id, evaluation_run_id, donation_id, candidate_organization_id, requirement_id, "
                    "requested_by_user_id, donation_version, safety_assessment_id, result_status, "
                    "reason_codes, estimated_travel_seconds, route_provider, ranking_policy_version, "
                    "ranking_score, rank_position, evaluated_at")
    else:
        selection = "*"
    return _rows(connection.execute(text(
        f"SELECT {selection} FROM public.{table} WHERE {where} ORDER BY {order} LIMIT :limit OFFSET :offset"
    ), {**(params or {}), "limit": limit, "offset": offset}))


def get_row(connection, table: str, row_id: UUID):
    return _row(connection.execute(text(f"SELECT * FROM public.{table} WHERE id = :id"), {"id": row_id}))


def insert_donation(connection, user_id: UUID, payload) -> dict[str, Any]:
    row = _row(connection.execute(text("""
        INSERT INTO public.donations
            (donor_organization_id, food_name, food_category, food_description,
             available_quantity_kg, remaining_quantity_kg, preparation_date,
             preparation_time, expiry_date, safe_consumption_deadline, food_condition,
             storage_condition, estimated_people_served, pickup_location,
             additional_instructions, allocation_mode)
        VALUES (:org, :name, :category, :description, :qty, :qty, :prep_date,
                :prep_time, :expiry_date, :deadline, :condition, :storage,
                :people, :pickup, :instructions, :mode)
        RETURNING *
    """), {
        "org": payload.donor_organization_id, "name": payload.food_name.strip(),
        "category": payload.food_category, "description": payload.food_description.strip(),
        "qty": payload.available_quantity_kg, "prep_date": payload.preparation_date,
        "prep_time": payload.preparation_time, "expiry_date": payload.expiry_date,
        "deadline": payload.safe_consumption_deadline, "condition": payload.food_condition,
        "storage": payload.storage_condition, "people": payload.estimated_people_served,
        "pickup": payload.pickup_location.strip(), "instructions": payload.additional_instructions,
        "mode": payload.allocation_mode,
    }))
    connection.execute(text("""
        INSERT INTO public.donation_private_details
            (donation_id, complete_address, contact_number, pickup_point)
        VALUES (:id, :address, :phone,
            extensions.ST_SetSRID(extensions.ST_MakePoint(:lon, :lat),4326)::extensions.geography)
    """), {"id": row["id"], "address": payload.complete_address.strip(),
            "phone": payload.contact_number.strip(), "lon": payload.longitude, "lat": payload.latitude})
    connection.execute(text("""
        INSERT INTO public.food_safety_assessments
            (donation_id, rule_version, assessment_method, outcome, evidence,
             reason_codes, decision_reason, confirmed_hazard, assessor_user_id)
        VALUES (:id, 'no-approved-rule', 'intake',
                CASE WHEN :unsafe OR :expired THEN 'rejected' ELSE 'human_review' END,
                '{}'::jsonb,
                CASE WHEN :unsafe THEN ARRAY['donor_reported_unsafe_food']
                     WHEN :expired THEN ARRAY['expired_at_submission']
                     ELSE ARRAY['approved_ruleset_unavailable'] END,
                CASE WHEN :unsafe OR :expired
                     THEN 'Reported unsafe or expired food is rejected at intake.'
                     ELSE 'Automatic food-safety approval is disabled pending an approved ruleset.' END,
                (:unsafe OR :expired), :user_id)
    """), {"id": row["id"], "user_id": user_id,
            "unsafe": payload.food_condition in {"unsafe", "spoiled"},
            "expired": payload.expiry_date < datetime.now(timezone.utc).date()
                       or payload.safe_consumption_deadline <= datetime.now(timezone.utc)})
    return row


def update_donation(connection, row_id: UUID, changes: dict[str, Any]) -> dict[str, Any] | None:
    if not changes:
        return get_row(connection, "donations", row_id)
    allowed = {"food_name", "food_category", "food_description", "preparation_date", "preparation_time",
               "expiry_date", "safe_consumption_deadline", "food_condition", "storage_condition",
               "estimated_people_served", "pickup_location", "additional_instructions"}
    if not set(changes) <= allowed:
        raise ValueError("invalid_donation_fields")
    assignments = ", ".join(f"{key} = :{key}" for key in changes)
    return _row(connection.execute(text(f"UPDATE public.donations SET {assignments} WHERE id=:id RETURNING *"),
                                   {**changes, "id": row_id}))


def insert_requirement(connection, payload) -> dict[str, Any]:
    return _row(connection.execute(text("""
        INSERT INTO public.food_requirements
          (recipient_organization_id, required_food_name, food_category, required_quantity_kg,
           people_to_feed, preferred_pickup_location, complete_address, location,
           max_distance_km, required_delivery_time, additional_requirements)
        VALUES (:org, :name, :category, :qty, :people, :pickup, :address,
          extensions.ST_SetSRID(extensions.ST_MakePoint(:lon,:lat),4326)::extensions.geography,
          :distance, :delivery, :requirements) RETURNING *
    """), {"org": payload.recipient_organization_id, "name": payload.required_food_name.strip(),
            "category": payload.food_category, "qty": payload.required_quantity_kg,
            "people": payload.people_to_feed, "pickup": payload.preferred_pickup_location.strip(),
            "address": payload.complete_address.strip(), "lon": payload.longitude, "lat": payload.latitude,
            "distance": payload.max_distance_km, "delivery": payload.required_delivery_time,
            "requirements": payload.additional_requirements}))


def update_requirement(connection, row_id: UUID, changes: dict[str, Any]) -> dict[str, Any] | None:
    latitude = changes.pop("latitude", None)
    longitude = changes.pop("longitude", None)
    allowed = {"required_food_name", "food_category", "required_quantity_kg", "people_to_feed",
               "preferred_pickup_location", "complete_address", "max_distance_km",
               "required_delivery_time", "additional_requirements"}
    if not set(changes) <= allowed:
        raise ValueError("invalid_requirement_fields")
    values = {**changes, "id": row_id}
    assignments = [f"{key}=:{key}" for key in changes]
    if latitude is not None or longitude is not None:
        if latitude is None or longitude is None:
            raise ValueError("latitude_and_longitude_required_together")
        assignments.append("location=extensions.ST_SetSRID(extensions.ST_MakePoint(:longitude,:latitude),4326)::extensions.geography")
        values.update(latitude=latitude, longitude=longitude)
    if not assignments:
        return get_row(connection, "food_requirements", row_id)
    return _row(connection.execute(text(f"UPDATE public.food_requirements SET {', '.join(assignments)} WHERE id=:id RETURNING *"), values))


def create_request(connection, user_id: UUID, payload) -> dict[str, Any]:
    return _row(connection.execute(text("""
        INSERT INTO public.donation_requests
            (donation_id, requirement_id, requesting_organization_id, requesting_user_id,
             requested_quantity_kg, proposed_pickup_time, message)
        VALUES (:donation, :requirement, :org, :user, :quantity, :pickup, :message)
        RETURNING *
    """), {"donation": payload.donation_id, "requirement": payload.requirement_id,
            "org": payload.requesting_organization_id, "user": user_id,
            "quantity": payload.requested_quantity_kg,
            "pickup": payload.proposed_pickup_time, "message": payload.message}))


def call(connection, function: str, params: dict[str, Any]) -> dict[str, Any] | None:
    # Function names are fixed literals in route code; values are always bound.
    json_parameters = {"p_evidence", "p_suitability_evidence"}
    placeholders = ", ".join(
        f"CAST(:{key} AS jsonb)" if key in json_parameters else f":{key}"
        for key in params
    )
    result = connection.execute(text(f"SELECT * FROM public.{function}({placeholders})"), params)
    return _row(result)
