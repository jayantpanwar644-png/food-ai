from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


FoodCategory = Literal[
    "Vegetarian", "Non-Vegetarian", "Snacks", "Dairy", "Bakery",
    "Fruits", "Vegetables", "Cooked Meals", "Packaged Food", "Others",
]


class DonationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    donor_organization_id: UUID
    food_name: str = Field(min_length=1, max_length=200)
    food_category: FoodCategory
    food_description: str = Field(min_length=1, max_length=5000)
    available_quantity_kg: Decimal = Field(gt=0, max_digits=14, decimal_places=3)
    preparation_date: date
    preparation_time: time
    expiry_date: date
    safe_consumption_deadline: datetime
    food_condition: Literal["freshly_cooked", "refrigerated", "packaged_sealed", "room_temp_safe", "unsafe", "spoiled"]
    storage_condition: Literal["hot_held", "refrigerated", "ambient_clean", "improper"]
    estimated_people_served: int = Field(gt=0)
    pickup_location: str = Field(min_length=1, max_length=300)
    complete_address: str = Field(min_length=1, max_length=1000)
    contact_number: str = Field(min_length=1, max_length=50)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    additional_instructions: str | None = Field(default=None, max_length=4000)
    allocation_mode: Literal["exclusive", "partial"]

    @field_validator("safe_consumption_deadline")
    @classmethod
    def deadline_must_include_timezone(cls, value):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("safe_consumption_deadline_requires_timezone")
        return value

    @model_validator(mode="after")
    def valid_dates(self):
        if self.expiry_date < self.preparation_date:
            raise ValueError("expiry_date_before_preparation_date")
        return self


class DonationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    food_name: str | None = Field(default=None, min_length=1, max_length=200)
    food_category: FoodCategory | None = None
    food_description: str | None = Field(default=None, min_length=1, max_length=5000)
    preparation_date: date | None = None
    preparation_time: time | None = None
    expiry_date: date | None = None
    safe_consumption_deadline: datetime | None = None
    food_condition: Literal["freshly_cooked", "refrigerated", "packaged_sealed", "room_temp_safe", "unsafe", "spoiled"] | None = None
    storage_condition: Literal["hot_held", "refrigerated", "ambient_clean", "improper"] | None = None
    estimated_people_served: int | None = Field(default=None, gt=0)
    pickup_location: str | None = Field(default=None, min_length=1, max_length=300)
    additional_instructions: str | None = Field(default=None, max_length=4000)


class DonationQuantityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    available_quantity_kg: Decimal = Field(gt=0, max_digits=14, decimal_places=3)


class PickupDetailsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    complete_address: str = Field(min_length=1, max_length=1000)
    contact_number: str = Field(min_length=1, max_length=50)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class SafetySubmission(BaseModel):
    model_config = ConfigDict(extra="forbid")
    evidence: dict[str, Any] = Field(min_length=1)
    reason_codes: list[str] = Field(default_factory=list, max_length=50)


class SafetyDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    outcome: Literal["passed", "rejected", "human_review"]
    rule_id: UUID | None = None
    evidence: dict[str, Any] = Field(min_length=1)
    reason_codes: list[str] = Field(default_factory=list, max_length=50)
    decision_reason: str = Field(min_length=1, max_length=4000)
    confirmed_hazard: bool = False


class RequirementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recipient_organization_id: UUID
    required_food_name: str = Field(min_length=1, max_length=200)
    food_category: FoodCategory
    required_quantity_kg: Decimal = Field(gt=0, max_digits=14, decimal_places=3)
    people_to_feed: int = Field(gt=0)
    preferred_pickup_location: str = Field(min_length=1, max_length=300)
    complete_address: str = Field(min_length=1, max_length=1000)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    max_distance_km: Decimal = Field(gt=0, max_digits=8, decimal_places=2)
    required_delivery_time: datetime
    additional_requirements: str | None = Field(default=None, max_length=4000)

    @field_validator("required_delivery_time")
    @classmethod
    def delivery_time_must_include_timezone(cls, value):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("required_delivery_time_requires_timezone")
        return value


class RequirementUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    required_food_name: str | None = Field(default=None, min_length=1, max_length=200)
    food_category: FoodCategory | None = None
    required_quantity_kg: Decimal | None = Field(default=None, gt=0, max_digits=14, decimal_places=3)
    people_to_feed: int | None = Field(default=None, gt=0)
    preferred_pickup_location: str | None = Field(default=None, min_length=1, max_length=300)
    complete_address: str | None = Field(default=None, min_length=1, max_length=1000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    max_distance_km: Decimal | None = Field(default=None, gt=0, max_digits=8, decimal_places=2)
    required_delivery_time: datetime | None = None
    additional_requirements: str | None = Field(default=None, max_length=4000)


class DonationRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    donation_id: UUID
    requirement_id: UUID | None = None
    requesting_organization_id: UUID
    requested_quantity_kg: Decimal = Field(gt=0, max_digits=14, decimal_places=3)
    proposed_pickup_time: datetime | None = None
    message: str | None = Field(default=None, max_length=4000)


class RequestDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notes: str | None = Field(default=None, max_length=4000)


class EligibilityCheck(BaseModel):
    model_config = ConfigDict(extra="forbid")
    donation_id: UUID
    candidate_organization_id: UUID
    requirement_id: UUID | None = None


class EligibilityDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["approved", "rejected", "needs_info"]
    suitability_evidence: dict[str, Any] = Field(min_length=1)
    decision_reason: str = Field(min_length=1, max_length=4000)


class AllocationAccept(BaseModel):
    model_config = ConfigDict(extra="forbid")
    eligibility_result_id: UUID


class AllocationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    eligibility_result_id: UUID
    quantity_kg: Decimal = Field(gt=0, max_digits=14, decimal_places=3)


class ReasonInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(min_length=1, max_length=4000)


class TrackingAdvance(BaseModel):
    model_config = ConfigDict(extra="forbid")
    next_status: Literal["Pickup Scheduled", "Food Collected", "Food Delivered", "Donation Completed"]
    notes: str | None = Field(default=None, max_length=4000)
    volunteer_name: str | None = Field(default=None, max_length=200)
    volunteer_phone: str | None = Field(default=None, max_length=50)
    proof_media_id: UUID | None = None
