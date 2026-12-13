from datetime import datetime
import re
from typing import List, Literal, Optional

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
    language: Optional[str] = Field(default="English", max_length=40)
    image_data_url: Optional[str] = Field(default=None, max_length=7_500_000)

    @field_validator("conversation_id")
    @classmethod
    def validate_conversation_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None
        cleaned = value.strip()
        if not SAFE_CONV_ID_PATTERN.match(cleaned):
            raise ValueError(
                "conversation_id may only contain letters, numbers, hyphens, and underscores."
            )
        return cleaned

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


class NewConversationResponse(BaseModel):
    """Response returned when initializing a new chat session."""

    conversation_id: str
    created_at: datetime


class DeleteConversationResponse(BaseModel):
    """Response returned when clearing a conversation session."""

    conversation_id: str
    cleared: bool
    message: str
