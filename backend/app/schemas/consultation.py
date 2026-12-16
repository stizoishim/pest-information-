from datetime import datetime
from typing import List, Literal, Optional
import uuid

from pydantic import BaseModel, Field, field_validator

UrgencyLevel = Literal["low", "normal", "high", "urgent"]
ConsultationStatus = Literal["submitted", "under_review", "answered", "closed", "cancelled"]
ExpertVerificationStatus = Literal["pending", "verified", "suspended"]


class CreateConsultationPayload(BaseModel):
    """Validated fields for creating an account-scoped consultation request."""

    crop: str = Field(..., min_length=2, max_length=80)
    pest_or_problem: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=10, max_length=2500)
    location: str = Field(..., min_length=2, max_length=160)
    urgency: UrgencyLevel = Field(default="normal")
    conversation_id: Optional[str] = Field(default=None, max_length=100)

    @field_validator("crop")
    @classmethod
    def clean_crop(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Crop name must be at least 2 characters.")
        return cleaned

    @field_validator("pest_or_problem")
    @classmethod
    def clean_problem(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Pest or problem title must be at least 3 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 10:
            raise ValueError("Please describe the field symptoms in at least 10 characters.")
        return cleaned

    @field_validator("location")
    @classmethod
    def clean_location(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Please specify your district or agricultural region.")
        return cleaned

    @field_validator("urgency", mode="before")
    @classmethod
    def normalize_urgency(cls, value: str) -> str:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("conversation_id")
    @classmethod
    def validate_conversation_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        try:
            return str(uuid.UUID(value.strip()))
        except Exception as exc:
            raise ValueError("conversation_id must be a valid UUID.") from exc


class CancelConsultationPayload(BaseModel):
    """Optional cancellation note supplied by the consultation owner."""

    reason: Optional[str] = Field(default=None, max_length=300)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ExpertProfileSummary(BaseModel):
    """Public metadata for a verified expert profile onboarded in Supabase."""

    id: str
    full_name: str
    title: str
    organization: str
    specialization: str
    regions: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    verification_status: ExpertVerificationStatus
    verified_at: Optional[datetime] = None
    bio: Optional[str] = None


class ExpertDirectoryResponse(BaseModel):
    """Verified expert directory listing with honest live-availability state."""

    experts: List[ExpertProfileSummary] = Field(default_factory=list)
    verified_available: bool = False
    notice: str


class ConsultationResponseRecord(BaseModel):
    """Single message/guidance entry attached to a consultation request."""

    id: str
    consultation_id: str
    expert_id: Optional[str] = None
    responder_role: Literal["expert", "grower", "system"] = "expert"
    author_label: Optional[str] = None
    message: str
    is_official_guidance: bool = False
    created_at: datetime


class ConsultationRequestSummary(BaseModel):
    """Summary metadata for a user's persisted consultation request."""

    id: str
    user_id: str
    crop: str
    pest_or_problem: str
    description: str
    location: str
    urgency: UrgencyLevel
    image_reference: Optional[str] = None
    image_mime_type: Optional[str] = None
    image_size_bytes: Optional[int] = None
    status: ConsultationStatus
    assigned_expert_id: Optional[str] = None
    response_count: int = 0
    created_at: datetime
    updated_at: datetime
    cancelled_at: Optional[datetime] = None


class ConsultationRequestDetail(ConsultationRequestSummary):
    """Detailed consultation record including responses and optional assigned expert."""

    conversation_id: Optional[str] = None
    status_note: Optional[str] = None
    assigned_expert: Optional[ExpertProfileSummary] = None
    responses: List[ConsultationResponseRecord] = Field(default_factory=list)


class ConsultationListResponse(BaseModel):
    """List of consultation requests owned by the signed-in user."""

    consultations: List[ConsultationRequestSummary]


class CancelConsultationResponse(BaseModel):
    """Confirmation payload after cancelling an eligible consultation request."""

    consultation: ConsultationRequestDetail
    message: str
