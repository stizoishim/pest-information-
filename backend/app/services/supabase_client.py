import logging
from typing import Optional

from supabase import Client, create_client

from app.core.config import Settings, get_settings
from app.schemas.common import SupabaseStatus

logger = logging.getLogger(__name__)

_supabase_client: Optional[Client] = None
_supabase_init_error: Optional[str] = None


def get_supabase_client(settings: Optional[Settings] = None) -> Optional[Client]:
    """Lazily initialize and return the Supabase client if credentials are configured."""
    global _supabase_client, _supabase_init_error

    cfg = settings or get_settings()
    if not cfg.supabase_configured:
        return None

    if _supabase_client is not None:
        return _supabase_client

    api_key = (
        cfg.supabase_service_role_key.strip() or cfg.supabase_anon_key.strip()
    )
    try:
        _supabase_client = create_client(cfg.normalized_supabase_url, api_key)
        _supabase_init_error = None
        return _supabase_client
    except Exception as exc:
        _supabase_init_error = str(exc)
        logger.warning("Failed to initialize Supabase client: %s", exc)
        return None


def get_supabase_status(settings: Optional[Settings] = None) -> SupabaseStatus:
    """Return a safe status summary for Supabase without exposing any credentials."""
    cfg = settings or get_settings()
    if not cfg.supabase_configured:
        return SupabaseStatus(
            configured=False,
            client_initialized=False,
            message="Supabase credentials not configured in environment.",
        )

    client = get_supabase_client(cfg)
    if client is not None:
        return SupabaseStatus(
            configured=True,
            client_initialized=True,
            message="Supabase client initialized and ready.",
        )

    return SupabaseStatus(
        configured=True,
        client_initialized=False,
        message=_supabase_init_error or "Supabase client initialization failed.",
    )
