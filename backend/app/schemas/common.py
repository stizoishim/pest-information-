from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel


class SupabaseStatus(BaseModel):
    """Non-sensitive Supabase integration readiness summary."""

    configured: bool
    client_initialized: bool
    message: str


class HealthResponse(BaseModel):
    """Response schema for the backend health-check endpoint."""

    status: Literal["ok", "degraded"]
    service: str
    version: str
    environment: str
    timestamp: datetime
    supabase: SupabaseStatus


class ErrorDetail(BaseModel):
    """Standardized API error body."""

    code: str
    message: str
    status_code: int
    details: Optional[object] = None
