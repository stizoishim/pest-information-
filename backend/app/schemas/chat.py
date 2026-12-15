from datetime import datetime
import re
from typing import Any, List, Literal, Optional
import uuid

from pydantic import BaseModel, Field, field_validator

SAFE_CONV_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,100}$")


class HistoryMessage(BaseModel):
    """Single validated turn from prior conversation history."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)

    @field_validator("content")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("History message content cannot be blank.")
        return cleaned


class ChatRequest(BaseModel):
    """Request payload for generating an agricultural AI response."""

    conversation_id: Optional[str] = Field(default=None, max_length=100)
    message: str = Field(..., min_length=1, max_length=2000)
    history: List[HistoryMessage] = Field(default_factory=list, max_length=20)
    language: Optional[str] = Field(default="English (India)", max_length=40)
    image_data_url: Optional[str] = Field(default=None, max_length=7_500_000)

    @field_validator("conversation_id")
    @classmethod
    def validate_conversation_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        cleaned = value.strip()
        try:
            return str(uuid.UUID(cleaned))
        except Exception as exc:
            raise ValueError(
                "conversation_id must be a valid UUID."
            ) from exc

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty or whitespace only.")
        return cleaned

    @field_validator("image_data_url")
    @classmethod
    def validate_image_data_url(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        cleaned = value.strip()
        allowed_prefixes = (
            "data:image/jpeg;base64,",
            "data:image/png;base64,",
            "data:image/webp;base64,",
        )
        if not cleaned.startswith(allowed_prefixes):
            raise ValueError("Only JPEG, PNG, or WebP base64 image data URLs are supported.")
        return cleaned


class ChatResponse(BaseModel):
    """Response payload returned by the AI chat endpoint."""

    conversation_id: str
    reply: str
    model: str
    provider: str = "gemini"
    created_at: datetime
    history_length: int
    disclaimer: str


class StructuredImageAnalysis(BaseModel):
    """Structured multimodal educational analysis of an uploaded crop image."""

    is_crop_or_plant_image: bool
    image_quality: Literal["clear", "moderate", "unclear"]
    image_observations: List[str] = Field(..., min_length=1, max_length=8)
    affected_crop: str = Field(..., min_length=1, max_length=120)
    visible_symptoms: List[str] = Field(..., min_length=1, max_length=8)
    possible_identifications: List[str] = Field(..., min_length=1, max_length=6)
    confidence_level: Literal["low", "moderate", "high"]
    uncertainty_explanation: str = Field(..., min_length=1, max_length=600)
    possible_causes: List[str] = Field(..., min_length=1, max_length=8)
    prevention_recommendations: List[str] = Field(..., min_length=1, max_length=8)
    suggested_next_steps: List[str] = Field(..., min_length=1, max_length=8)
    when_to_consult_expert: str = Field(..., min_length=1, max_length=500)


class ImageAnalysisResponse(BaseModel):
    """Response payload returned by the dedicated crop image analysis endpoint."""

    conversation_id: str
    reply: str
    analysis: StructuredImageAnalysis
    model: str
    provider: str
    created_at: datetime
    history_length: int
    disclaimer: str


class AIStatusResponse(BaseModel):
    """Non-sensitive status of active AI provider configuration readiness."""

    configured: bool
    ready: bool
    provider: str
    model: str
    message: str


class ClientTokenResponse(BaseModel):
    """Signed opaque anonymous client token response."""

    token: str
    token_type: Literal["Bearer"] = "Bearer"
    expires_in: int


class NewConversationRequest(BaseModel):
    """Optional metadata when creating a new conversation."""

    title: Optional[str] = Field(default="New Pest Inquiry", max_length=120)
    language: Optional[str] = Field(default="English (India)", max_length=40)


class NewConversationResponse(BaseModel):
    """Response returned when initializing a new chat session."""

    conversation_id: str
    title: str
    language: str
    created_at: datetime
    updated_at: datetime


class ConversationSummary(BaseModel):
    """Summary metadata for a persisted conversation."""

    id: str
    title: str
    language: str
    created_at: datetime
    updated_at: datetime
    message_count: int
    last_message_preview: Optional[str] = None


class ConversationListResponse(BaseModel):
    """List of conversations belonging to the authenticated anonymous client."""

    conversations: List[ConversationSummary]


class MessageRecord(BaseModel):
    """Single persisted message inside a conversation."""

    id: str
    conversation_id: str
    role: Literal["user", "assistant"]
    content: str
    model: Optional[str] = None
    provider: Optional[str] = None
    structured_analysis: Optional[Any] = None
    image_filename: Optional[str] = None
    created_at: datetime


class ConversationDetailResponse(BaseModel):
    """Full conversation metadata and ordered messages."""

    id: str
    title: str
    language: str
    created_at: datetime
    updated_at: datetime
    messages: List[MessageRecord]


class DeleteConversationResponse(BaseModel):
    """Response returned when deleting a conversation."""

    conversation_id: str
    deleted: bool
    cleared: bool
    message: str


class AccountProfileResponse(BaseModel):
    """Authenticated user account profile stored in Supabase."""

    id: str
    email: Optional[str] = None
    email_verified: bool = False
    display_name: str
    role: str
    location: str
    primary_crops: List[str]
    preferred_language: str
    updated_at: Optional[datetime] = None


class UpdateProfileRequest(BaseModel):
    """Allowed profile fields updatable by an authenticated user."""

    display_name: str = Field(..., min_length=1, max_length=80)
    role: str = Field(default="Grower / Field Scout", min_length=1, max_length=80)
    location: str = Field(default="Not specified", min_length=1, max_length=120)
    primary_crops: List[str] = Field(default_factory=list, max_length=12)
    preferred_language: str = Field(default="English (India)", min_length=2, max_length=40)

    @field_validator("display_name", "role", "location", "preferred_language")
    @classmethod
    def clean_text_fields(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Profile text field cannot be blank.")
        return cleaned

    @field_validator("primary_crops")
    @classmethod
    def clean_crops(cls, crops: List[str]) -> List[str]:
        cleaned: List[str] = []
        for crop in crops:
            item = str(crop).strip()[:40]
            if item and item not in cleaned:
                cleaned.append(item)
        return cleaned[:12]


class ClaimAnonymousResponse(BaseModel):
    """Summary of unclaimed guest conversations migrated to an authenticated account."""

    claimed_count: int
    conversation_ids: List[str]
    message: str
