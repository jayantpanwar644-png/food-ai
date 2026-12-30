from datetime import datetime
from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class CapabilityName(StrEnum):
    DONOR = "donor"
    RECIPIENT = "recipient"


class MembershipRole(StrEnum):
    OWNER = "owner"
    ADMIN = "admin"
    OPERATOR = "operator"
    VIEWER = "viewer"


class CapabilityCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    capability: CapabilityName
    organization_type: str | None = Field(default=None, max_length=200)
    focus_area: str | None = Field(default=None, max_length=500)
    registration_number: str | None = Field(default=None, max_length=200)
    fssai_license: str | None = Field(default=None, max_length=200)
    service_radius_km: float | None = Field(default=None, gt=0)
    beneficiary_capacity: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def capability_fields_match(self):
        donor_only = (self.organization_type, self.fssai_license)
        recipient_only = (
            self.focus_area,
            self.registration_number,
            self.service_radius_km,
            self.beneficiary_capacity,
        )
        if self.capability is CapabilityName.DONOR and any(v is not None for v in recipient_only):
            raise ValueError("recipient fields require recipient capability")
        if self.capability is CapabilityName.RECIPIENT and any(v is not None for v in donor_only):
            raise ValueError("donor fields require donor capability")
        return self


class OrganizationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    address: str | None = Field(default=None, max_length=1000)
    city: str | None = Field(default=None, max_length=200)
    contact_person: str | None = Field(default=None, max_length=200)
    contact_phone: str | None = Field(default=None, max_length=50)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    onboarding_key: str | None = Field(default=None, min_length=1, max_length=128)
    capabilities: list[CapabilityCreate] = Field(min_length=1, max_length=2)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("name must not be blank")
        return value

    @model_validator(mode="after")
    def valid_capabilities_and_coordinates(self):
        values = [capability.capability for capability in self.capabilities]
        if len(values) != len(set(values)):
            raise ValueError("capabilities must be unique")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude and longitude must be provided together")
        return self


class OrganizationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    address: str | None = Field(default=None, max_length=1000)
    city: str | None = Field(default=None, max_length=200)
    contact_person: str | None = Field(default=None, max_length=200)
    contact_phone: str | None = Field(default=None, max_length=50)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("name")
    @classmethod
    def clean_optional_name(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("name cannot be null")
        value = value.strip()
        if not value:
            raise ValueError("name must not be blank")
        return value

    @model_validator(mode="after")
    def paired_coordinates(self):
        location_fields = {"latitude", "longitude"} & self.model_fields_set
        if location_fields and location_fields != {"latitude", "longitude"}:
            raise ValueError("latitude and longitude must be updated together")
        return self


class OrganizationCapabilityResponse(BaseModel):
    capability: CapabilityName
    is_enabled: bool
    verification_status: str
    organization_type: str | None
    focus_area: str | None
    registration_number: str | None
    fssai_license: str | None
    service_radius_km: float | None
    beneficiary_capacity: int | None


class OrganizationResponse(BaseModel):
    id: UUID
    name: str
    address: str | None
    city: str | None
    contact_person: str | None
    contact_phone: str | None
    latitude: float | None
    longitude: float | None
    created_by_user_id: UUID
    created_at: datetime
    updated_at: datetime
    capabilities: list[OrganizationCapabilityResponse]


class OrganizationMemberResponse(BaseModel):
    organization_id: UUID
    user_id: UUID
    full_name: str | None
    membership_role: MembershipRole
    membership_status: Literal["active", "deactivated"]
    created_at: datetime
    deactivated_at: datetime | None


class MembershipRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    membership_role: MembershipRole


class VerificationSubmit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    submission_note: str | None = Field(default=None, max_length=4000)


class VerificationDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["approved", "rejected", "needs_info"]
    decision_reason: str | None = Field(default=None, max_length=4000)


class VerificationReviewQueueItem(BaseModel):
    id: UUID
    organization_id: UUID
    organization_name: str
    organization_type: str | None = None
    focus_area: str | None = None
    city: str | None = None
    fssai_license: str | None = None
    registration_number: str | None = None
    capability: CapabilityName
    submitted_by_user_id: UUID
    submission_note: str | None
    submitted_at: datetime


class PlatformReviewerStatusResponse(BaseModel):
    is_reviewer: bool


class VerificationResponse(BaseModel):
    id: UUID
    organization_id: UUID
    capability: CapabilityName
    status: Literal["submitted", "approved", "rejected", "needs_info", "withdrawn"]
    submitted_by_user_id: UUID
    reviewer_user_id: UUID | None
    submission_note: str | None
    decision_reason: str | None
    submitted_at: datetime
    decided_at: datetime | None
