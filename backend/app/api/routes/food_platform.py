from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import text

from app.api.dependencies import CurrentIdentity
from app.authz.platform import CurrentPlatformReviewer
from app.repositories import phase_c as repository
from app.schemas.phase_c import (
    AllocationAccept, AllocationCreate, DonationCreate, DonationQuantityUpdate,
    DonationRequestCreate, DonationUpdate,
    EligibilityCheck, EligibilityDecision, ReasonInput, RequestDecision,
    PickupDetailsUpdate, RequirementCreate, RequirementUpdate, SafetyDecision, SafetySubmission,
    TrackingAdvance,
)
from app.services.database import transaction

donations_router = APIRouter(prefix="/donations", tags=["donations", "food safety"])
requirements_router = APIRouter(prefix="/requirements", tags=["food requirements"])
requests_router = APIRouter(prefix="/requests", tags=["donation requests"])
allocations_router = APIRouter(prefix="/allocations", tags=["allocations", "tracking"])
matches_router = APIRouter(prefix="/matches", tags=["ngo matching"])
platform_food_router = APIRouter(prefix="/platform/reviews", tags=["platform food review"])


@donations_router.post("", status_code=status.HTTP_201_CREATED)
def create_donation(payload: DonationCreate, identity: CurrentIdentity):
    with transaction(identity) as connection:
        repository.ensure_profile(connection, identity.user_id, identity.email)
        donation = repository.insert_donation(connection, identity.user_id, payload)
    return donation


@donations_router.get("")
def list_donations(
    identity: CurrentIdentity,
    organization_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    where, params = ("donor_organization_id=:organization_id", {"organization_id": organization_id}) if organization_id else ("true", {})
    with transaction(identity) as connection:
        return repository.list_rows(connection, "donations", "created_at DESC, id", limit, offset, where, params)


@donations_router.get("/{donation_id}")
def get_donation(donation_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.get_row(connection, "donations", donation_id)
    if row is None:
        raise HTTPException(404, "donation_not_found")
    return row


@donations_router.patch("/{donation_id}")
def update_donation(donation_id: UUID, payload: DonationUpdate, identity: CurrentIdentity):
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(422, "empty_update")
    with transaction(identity) as connection:
        row = repository.update_donation(connection, donation_id, changes)
    if row is None:
        raise HTTPException(404, "donation_not_found")
    return row


@donations_router.post("/{donation_id}/publish")
def publish_donation(donation_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "publish_donation", {"p_donation_id": donation_id})
    if row is None:
        raise HTTPException(404, "donation_not_found")
    return row


@donations_router.post("/{donation_id}/cancel")
def cancel_donation(donation_id: UUID, payload: ReasonInput, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "cancel_donation", {"p_donation_id": donation_id, "p_reason": payload.reason})
    if row is None:
        raise HTTPException(404, "donation_not_found")
    return row


@donations_router.patch("/{donation_id}/quantity")
def change_donation_quantity(donation_id: UUID, payload: DonationQuantityUpdate, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "change_donation_quantity", {
            "p_donation_id": donation_id, "p_quantity_kg": payload.available_quantity_kg})
    return row


@donations_router.get("/{donation_id}/history")
def donation_history(donation_id: UUID, identity: CurrentIdentity,
                     limit: Annotated[int, Query(ge=1, le=100)] = 50,
                     offset: Annotated[int, Query(ge=0)] = 0):
    with transaction(identity) as connection:
        return repository.list_rows(connection, "donation_events", "occurred_at DESC, id", limit, offset,
                                    "donation_id=:id", {"id": donation_id})


@donations_router.get("/{donation_id}/pickup-details")
def get_pickup_details(donation_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = connection.execute(text("""
            SELECT donation_id, complete_address, contact_number,
                   extensions.ST_Y(pickup_point::extensions.geometry) AS latitude,
                   extensions.ST_X(pickup_point::extensions.geometry) AS longitude,
                   created_at, updated_at
              FROM public.donation_private_details WHERE donation_id=:id
        """), {"id": donation_id}).mappings().first()
    if row is None:
        raise HTTPException(404, "pickup_details_not_found")
    return dict(row)


@donations_router.patch("/{donation_id}/pickup-details")
def update_pickup_details(donation_id: UUID, payload: PickupDetailsUpdate, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = connection.execute(text("""
            UPDATE public.donation_private_details
               SET complete_address=:address, contact_number=:phone,
                   pickup_point=extensions.ST_SetSRID(
                       extensions.ST_MakePoint(:longitude,:latitude),4326
                   )::extensions.geography
             WHERE donation_id=:id
            RETURNING donation_id, complete_address, contact_number,
                extensions.ST_Y(pickup_point::extensions.geometry) AS latitude,
                extensions.ST_X(pickup_point::extensions.geometry) AS longitude,
                created_at, updated_at
        """), {"id": donation_id, "address": payload.complete_address.strip(),
                "phone": payload.contact_number.strip(), "latitude": payload.latitude,
                "longitude": payload.longitude}).mappings().first()
    if row is None:
        raise HTTPException(404, "pickup_details_not_found")
    return dict(row)


@donations_router.get("/{donation_id}/pickup-details/history")
def pickup_details_history(donation_id: UUID, identity: CurrentIdentity,
                           limit: Annotated[int, Query(ge=1, le=100)] = 50,
                           offset: Annotated[int, Query(ge=0)] = 0):
    with transaction(identity) as connection:
        return repository.list_rows(connection, "donation_private_events", "occurred_at DESC, id", limit,
                                    offset, "donation_id=:id", {"id": donation_id})


@donations_router.post("/{donation_id}/safety-assessments", status_code=201)
def submit_safety_evidence(donation_id: UUID, payload: SafetySubmission, identity: CurrentIdentity):
    with transaction(identity) as connection:
        repository.ensure_profile(connection, identity.user_id, identity.email)
        row = connection.execute(text("""
            INSERT INTO public.food_safety_assessments
              (donation_id, rule_version, assessment_method, outcome, evidence,
               reason_codes, decision_reason, assessor_user_id)
            VALUES (:id, 'no-approved-rule', 'submission', 'human_review', CAST(:evidence AS jsonb),
                    :reasons, 'Submitted evidence requires an independent human review.', :user)
            RETURNING *
        """), {"id": donation_id, "evidence": __import__("json").dumps(payload.evidence),
                "reasons": payload.reason_codes, "user": identity.user_id}).mappings().first()
    if row is None:
        raise HTTPException(404, "donation_not_found")
    return dict(row)


@donations_router.get("/{donation_id}/safety-assessments")
def safety_history(donation_id: UUID, identity: CurrentIdentity,
                   limit: Annotated[int, Query(ge=1, le=100)] = 50,
                   offset: Annotated[int, Query(ge=0)] = 0):
    with transaction(identity) as connection:
        return repository.list_rows(connection, "food_safety_assessments", "assessed_at DESC, id", limit,
                                    offset, "donation_id=:id", {"id": donation_id})


@donations_router.post("/{donation_id}/safety-reassessments", status_code=201)
def request_safety_reassessment(donation_id: UUID, payload: SafetySubmission, identity: CurrentIdentity):
    return submit_safety_evidence(donation_id, payload, identity)


@platform_food_router.get("/food-safety-rules")
def list_active_food_safety_rules(reviewer: CurrentPlatformReviewer):
    with transaction(reviewer.identity) as connection:
        return repository.list_rows(
            connection,
            "food_safety_rules",
            "effective_at DESC, id",
            100,
            0,
            "rule_status = 'active' AND effective_at <= now() AND (expires_at IS NULL OR expires_at > now())",
        )


@platform_food_router.get("/food-safety-assessments")
def food_safety_queue(reviewer: CurrentPlatformReviewer,
                      limit: Annotated[int, Query(ge=1, le=100)] = 50,
                      offset: Annotated[int, Query(ge=0)] = 0):
    with transaction(reviewer.identity) as connection:
        return repository.list_rows(connection, "food_safety_assessments", "assessed_at, id", limit, offset,
            "outcome='human_review' AND id IN (SELECT DISTINCT ON (donation_id) id FROM public.food_safety_assessments ORDER BY donation_id, assessed_at DESC, id DESC)")


@platform_food_router.get("/food-safety-assessments/{donation_id}")
def food_safety_review_details(donation_id: UUID, reviewer: CurrentPlatformReviewer):
    with transaction(reviewer.identity) as connection:
        result = connection.execute(text("SELECT public.get_food_safety_review_details(:id)"),
                                    {"id": donation_id}).scalar_one_or_none()
    if result is None:
        raise HTTPException(404, "donation_not_found")
    return result


@platform_food_router.post("/food-safety-assessments/{donation_id}/decision")
def decide_food_safety(donation_id: UUID, payload: SafetyDecision, reviewer: CurrentPlatformReviewer):
    with transaction(reviewer.identity) as connection:
        repository.ensure_profile(connection, reviewer.identity.user_id, reviewer.identity.email)
        row = repository.call(connection, "review_food_safety_assessment", {
            "p_donation_id": donation_id, "p_outcome": payload.outcome,
            "p_rule_id": payload.rule_id, "p_evidence": __import__("json").dumps(payload.evidence),
            "p_reason_codes": payload.reason_codes, "p_decision_reason": payload.decision_reason,
            "p_confirmed_hazard": payload.confirmed_hazard,
        })
    if row is None:
        raise HTTPException(404, "donation_not_found")
    return row


@requirements_router.post("", status_code=201)
def create_requirement(payload: RequirementCreate, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.insert_requirement(connection, payload)
    return row


@requirements_router.get("")
def list_requirements(identity: CurrentIdentity, organization_id: UUID | None = None,
                      limit: Annotated[int, Query(ge=1, le=100)] = 50,
                      offset: Annotated[int, Query(ge=0)] = 0):
    where, params = ("recipient_organization_id=:org", {"org": organization_id}) if organization_id else ("true", {})
    with transaction(identity) as connection:
        return repository.list_rows(connection, "food_requirements", "created_at DESC, id", limit, offset, where, params)


@requirements_router.get("/{requirement_id}")
def get_requirement(requirement_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.get_row(connection, "food_requirements", requirement_id)
    if row is None:
        raise HTTPException(404, "requirement_not_found")
    return row


@requirements_router.patch("/{requirement_id}")
def update_requirement(requirement_id: UUID, payload: RequirementUpdate, identity: CurrentIdentity):
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(422, "empty_update")
    with transaction(identity) as connection:
        row = repository.update_requirement(connection, requirement_id, changes)
    if row is None:
        raise HTTPException(404, "requirement_not_found")
    return row


@requirements_router.post("/{requirement_id}/close")
def close_requirement(requirement_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "close_food_requirement", {"p_requirement_id": requirement_id})
    if row is None:
        raise HTTPException(404, "requirement_not_found")
    return row


@requests_router.post("", status_code=201)
def create_request(payload: DonationRequestCreate, identity: CurrentIdentity):
    with transaction(identity) as connection:
        repository.ensure_profile(connection, identity.user_id, identity.email)
        return repository.create_request(connection, identity.user_id, payload)


@requests_router.get("")
def list_requests(identity: CurrentIdentity, organization_id: UUID | None = None,
                  limit: Annotated[int, Query(ge=1, le=100)] = 50,
                  offset: Annotated[int, Query(ge=0)] = 0):
    where, params = ("(requesting_organization_id=:org OR donation_id IN "
                     "(SELECT id FROM public.donations WHERE donor_organization_id=:org))",
                     {"org": organization_id}) if organization_id else ("true", {})
    with transaction(identity) as connection:
        return repository.list_rows(connection, "donation_requests", "created_at DESC, id", limit, offset, where, params)


@requests_router.get("/{request_id}")
def get_request(request_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.get_row(connection, "donation_requests", request_id)
    if row is None:
        raise HTTPException(404, "request_not_found")
    return row


@requests_router.get("/{request_id}/history")
def request_history(request_id: UUID, identity: CurrentIdentity,
                    limit: Annotated[int, Query(ge=1, le=100)] = 50,
                    offset: Annotated[int, Query(ge=0)] = 0):
    with transaction(identity) as connection:
        return repository.list_rows(connection, "donation_request_events", "occurred_at DESC, id", limit,
                                    offset, "request_id=:id", {"id": request_id})


@requests_router.post("/{request_id}/accept")
def accept_request(request_id: UUID, payload: AllocationAccept, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "accept_donation_request", {
            "p_request_id": request_id, "p_eligibility_result_id": payload.eligibility_result_id})
    return row


@requests_router.post("/{request_id}/reject")
def reject_request(request_id: UUID, payload: RequestDecision, identity: CurrentIdentity):
    with transaction(identity) as connection:
        return repository.call(connection, "respond_to_donation_request", {
            "p_request_id": request_id, "p_decision": "rejected", "p_notes": payload.notes})


@requests_router.post("/{request_id}/cancel")
def cancel_request(request_id: UUID, payload: ReasonInput, identity: CurrentIdentity):
    with transaction(identity) as connection:
        return repository.call(connection, "cancel_donation_request", {
            "p_request_id": request_id, "p_reason": payload.reason})


@allocations_router.get("/eligibility")
def list_eligibility_results(
    identity: CurrentIdentity,
    donation_id: UUID | None = None,
    request_id: UUID | None = None,
    review_status: Literal["pending", "approved", "rejected", "needs_info", "ineligible"] | None = None,
    allocation_status: Literal["unallocated", "reserved", "confirmed", "released", "cancelled"] | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    with transaction(identity) as connection:
        rows = connection.execute(
            text(
                """
                SELECT *
                  FROM public.list_participant_allocation_eligibility(
                      :p_donation_id,
                      :p_request_id,
                      :p_review_status,
                      :p_allocation_status,
                      :p_limit,
                      :p_offset
                  )
                """
            ),
            {
                "p_donation_id": donation_id,
                "p_request_id": request_id,
                "p_review_status": review_status,
                "p_allocation_status": allocation_status,
                "p_limit": limit,
                "p_offset": offset,
            },
        ).mappings().all()
        return [dict(row) for row in rows]


@allocations_router.post("/eligibility")
def check_eligibility(payload: EligibilityCheck, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "create_allocation_eligibility_snapshot", {
            "p_donation_id": payload.donation_id,
            "p_candidate_organization_id": payload.candidate_organization_id,
            "p_requirement_id": payload.requirement_id})
    return row


@platform_food_router.get("/allocation-eligibility")
def eligibility_review_queue(reviewer: CurrentPlatformReviewer,
                             limit: Annotated[int, Query(ge=1, le=100)] = 50,
                             offset: Annotated[int, Query(ge=0)] = 0):
    with transaction(reviewer.identity) as connection:
        return repository.list_rows(connection, "allocation_eligibility_results", "evaluated_at, id", limit, offset,
                                    "result_status='review_required'")


@platform_food_router.get("/allocation-eligibility/{result_id}")
def eligibility_review_details(result_id: UUID, reviewer: CurrentPlatformReviewer):
    with transaction(reviewer.identity) as connection:
        row = repository.call(connection, "get_allocation_review_details", {"p_result_id": result_id})
    if row is None:
        raise HTTPException(404, "eligibility_result_not_found")
    return row


@platform_food_router.get("/allocation-eligibility/{result_id}/history")
def eligibility_review_history(result_id: UUID, reviewer: CurrentPlatformReviewer):
    with transaction(reviewer.identity) as connection:
        return repository.list_rows(
            connection,
            "allocation_eligibility_reviews",
            "decided_at DESC, id DESC",
            50,
            0,
            "eligibility_result_id=:id",
            {"id": result_id},
        )


@platform_food_router.post("/allocation-eligibility/{result_id}/decision")
def review_eligibility(result_id: UUID, payload: EligibilityDecision, reviewer: CurrentPlatformReviewer):
    with transaction(reviewer.identity) as connection:
        repository.ensure_profile(connection, reviewer.identity.user_id, reviewer.identity.email)
        return repository.call(connection, "review_allocation_eligibility", {
            "p_eligibility_result_id": result_id, "p_decision": payload.decision,
            "p_suitability_evidence": __import__("json").dumps(payload.suitability_evidence),
            "p_decision_reason": payload.decision_reason})


@allocations_router.get("")
def list_allocations(identity: CurrentIdentity, organization_id: UUID | None = None,
                     limit: Annotated[int, Query(ge=1, le=100)] = 50,
                     offset: Annotated[int, Query(ge=0)] = 0):
    where, params = ("(recipient_organization_id=:org OR donation_id IN "
                     "(SELECT id FROM public.donations WHERE donor_organization_id=:org))",
                     {"org": organization_id}) if organization_id else ("true", {})
    with transaction(identity) as connection:
        return repository.list_rows(connection, "donation_allocations", "created_at DESC, id", limit, offset, where, params)


@allocations_router.post("", status_code=201)
def create_allocation(payload: AllocationCreate, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "create_allocation_from_eligibility", {
            "p_eligibility_result_id": payload.eligibility_result_id,
            "p_quantity_kg": payload.quantity_kg})
    return row


@allocations_router.get("/{allocation_id}")
def get_allocation(allocation_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.get_row(connection, "donation_allocations", allocation_id)
    if row is None:
        raise HTTPException(404, "allocation_not_found")
    return row


@allocations_router.get("/{allocation_id}/history")
def allocation_history(allocation_id: UUID, identity: CurrentIdentity,
                       limit: Annotated[int, Query(ge=1, le=100)] = 50,
                       offset: Annotated[int, Query(ge=0)] = 0):
    with transaction(identity) as connection:
        return repository.list_rows(connection, "donation_allocation_events", "occurred_at DESC, id", limit,
                                    offset, "allocation_id=:id", {"id": allocation_id})


@allocations_router.post("/{allocation_id}/confirm")
def confirm_allocation(allocation_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        return repository.call(connection, "confirm_allocation", {"p_allocation_id": allocation_id})


@allocations_router.post("/{allocation_id}/release")
@allocations_router.post("/{allocation_id}/cancel", include_in_schema=False)
def release_allocation(allocation_id: UUID, payload: ReasonInput, identity: CurrentIdentity):
    with transaction(identity) as connection:
        return repository.call(connection, "release_allocation", {
            "p_allocation_id": allocation_id, "p_reason": payload.reason})


@allocations_router.post("/{allocation_id}/tracking")
def initialize_tracking(allocation_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        rows = repository.list_rows(connection, "tracking_records", "created_at", 1, 0, "allocation_id=:id", {"id": allocation_id})
    if not rows:
        raise HTTPException(409, "tracking_is_initialized_when_request_is_accepted")
    return rows[0]


@allocations_router.get("/{allocation_id}/tracking")
def get_tracking(allocation_id: UUID, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = connection.execute(
            text("SELECT * FROM public.get_participant_tracking_details(:id)"),
            {"id": allocation_id},
        ).mappings().first()
        if row is None:
            raise HTTPException(404, "tracking_not_found")
        events = repository.list_rows(
            connection,
            "tracking_events",
            "occurred_at, id",
            100,
            0,
            "tracking_record_id=:tracking_id",
            {"tracking_id": row["id"]},
        )
    return {"tracking": dict(row), "events": events}


@allocations_router.post("/{allocation_id}/tracking/events", status_code=201)
def advance_tracking(allocation_id: UUID, payload: TrackingAdvance, identity: CurrentIdentity):
    with transaction(identity) as connection:
        row = repository.call(connection, "advance_tracking", {
            "p_allocation_id": allocation_id, "p_next_status": payload.next_status,
            "p_notes": payload.notes, "p_volunteer_name": payload.volunteer_name,
            "p_volunteer_phone": payload.volunteer_phone, "p_proof_media_id": payload.proof_media_id})
    return row


def _format_match_row(r: dict) -> dict:
    reasons = list(r.get("rejection_reasons") or [])
    return {
        "id": r["match_id"],
        "donation_id": str(r["donation_id"]),
        "requirement_id": str(r["requirement_id"]),
        "ngo_id": str(r["ngo_organization_id"]),
        "donor_id": str(r["donor_organization_id"]),
        "overall_score": float(r["overall_score"]),
        "match_label": r["match_label"],
        "category_score": float(r["category_score"]),
        "quantity_score": float(r["quantity_score"]),
        "distance_score": float(r["distance_score"]),
        "freshness_score": float(r["freshness_score"]),
        "pickup_feasibility_score": float(r["pickup_feasibility_score"]),
        "distance_km": float(r["distance_km"]),
        "remaining_safe_hours": float(r["remaining_safe_hours"]),
        "explanation": r["explanation"],
        "score_breakdown": {
            "reasons": {
                "category": "Exact category match" if float(r["category_score"]) == 100 else "Category mismatch",
                "quantity": f"{r['remaining_quantity_kg']} kg {r['allocation_mode']} vs {r['required_quantity_kg']} kg needed",
                "distance": f"{r['distance_km']} km straight-line (max {r['max_distance_km']} km)",
                "freshness": f"{r['remaining_safe_hours']}h remaining safe window",
                "eligibility": r["eligibility_review_status"] or "not_yet_evaluated",
            },
            "rejection_reasons": reasons,
        },
        "is_eligible": bool(r["is_eligible"]),
        "donor_organization": r["donor_organization_name"],
        "ngo_organization": r["ngo_organization_name"],
        "existing_request_status": r.get("existing_request_status"),
        "donation": {
            "id": str(r["donation_id"]),
            "donation_code": r["donation_code"],
            "donor_organization_id": str(r["donor_organization_id"]),
            "food_name": r["food_name"],
            "food_category": r["food_category"],
            "food_description": r["food_description"],
            "available_quantity_kg": float(r["available_quantity_kg"]),
            "remaining_quantity_kg": float(r["remaining_quantity_kg"]),
            "allocation_mode": r["allocation_mode"],
            "preparation_time": str(r["preparation_time"]),
            "safe_consumption_deadline": r["safe_consumption_deadline"].isoformat(),
            "pickup_location": r["pickup_location"],
            "estimated_people_served": r["estimated_people_served"],
            "status": r["donation_status"],
            "images": [],
        },
        "requirement": {
            "id": str(r["requirement_id"]),
            "recipient_organization_id": str(r["ngo_organization_id"]),
            "required_food_name": r["required_food_name"],
            "food_category": r["food_category"],
            "required_quantity_kg": float(r["required_quantity_kg"]),
            "max_distance_km": float(r["max_distance_km"]),
            "required_delivery_time": r["required_delivery_time"].isoformat() if r.get("required_delivery_time") else None,
        },
        "created_at": r["safe_consumption_deadline"].isoformat(),
        "updated_at": r["safe_consumption_deadline"].isoformat(),
    }


@matches_router.get("")
def list_matches(
    identity: CurrentIdentity,
    organization_id: UUID | None = None,
    category: str | None = None,
    min_score: float = 0,
    requirement_id: UUID | None = None,
    include_ineligible: bool = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    with transaction(identity) as connection:
        rows = connection.execute(
            text(
                """
                SELECT *
                  FROM public.list_organization_matches(
                      :p_organization_id,
                      :p_category,
                      :p_requirement_id,
                      :p_include_ineligible,
                      :p_limit
                  )
                """
            ),
            {
                "p_organization_id": organization_id,
                "p_category": category,
                "p_requirement_id": requirement_id,
                "p_include_ineligible": include_ineligible,
                "p_limit": limit,
            },
        ).mappings().all()
    items = [_format_match_row(dict(row)) for row in rows]
    if min_score > 0:
        items = [item for item in items if item["overall_score"] >= min_score]
    return items


@matches_router.post("/recalculate")
def recalculate_matches(
    identity: CurrentIdentity,
    organization_id: UUID | None = None,
):
    with transaction(identity) as connection:
        rows = connection.execute(
            text(
                """
                SELECT is_eligible
                  FROM public.list_organization_matches(
                      :p_organization_id,
                      NULL,
                      NULL,
                      true,
                      100
                  )
                """
            ),
            {"p_organization_id": organization_id},
        ).mappings().all()
    total = len(rows)
    eligible = sum(1 for r in rows if r["is_eligible"])
    return {
        "recalculated_pairs": total,
        "eligible_matches": eligible,
        "message": f"Evaluated {total} safety-passed candidate pairs ({eligible} eligible).",
    }

