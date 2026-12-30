from uuid import UUID

from pydantic import BaseModel, ConfigDict


class IdentityResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    email: str | None
