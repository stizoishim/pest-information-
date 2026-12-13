from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.common import HealthResponse
from app.services.supabase_client import get_supabase_status

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse, summary="Backend health check")
async def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return service health, runtime metadata, and safe Supabase readiness."""
    supabase_status = get_supabase_status(settings)
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(timezone.utc),
        supabase=supabase_status,
    )
