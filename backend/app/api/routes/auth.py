from fastapi import APIRouter, Depends, Request

from app.core.client_auth import (
    AuthenticatedActor,
    get_authenticated_user,
    verify_client_token,
)
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.rate_limiter import chat_rate_limiter, resolve_client_ip
from app.schemas.chat import (
    AccountProfileResponse,
    ClaimAnonymousResponse,
    UpdateProfileRequest,
)
from app.services.conversation_repository import (
    ConversationRepository,
    get_conversation_repository,
)

router = APIRouter(tags=["User Accounts"])


def _get_repository(
    settings: Settings = Depends(get_settings),
) -> ConversationRepository:
    return get_conversation_repository(settings)


@router.get(
    "/account/profile",
    response_model=AccountProfileResponse,
    summary="Get authenticated user profile",
)
async def get_my_profile(
    request: Request,
    user: AuthenticatedActor = Depends(get_authenticated_user),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> AccountProfileResponse:
    """Fetch or lazily initialize the authenticated user's profile."""
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"profile_read:{user.id}:{client_ip}",
        max_requests=60,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    profile = await repo.get_or_create_profile(user_id=user.id, email=user.email)
    return AccountProfileResponse(
        id=profile["id"],
        email=user.email or profile.get("email"),
        email_verified=user.email_verified,
        display_name=profile["display_name"],
        role=profile["role"],
        location=profile["location"],
        primary_crops=profile.get("primary_crops") or [],
        preferred_language=profile.get("preferred_language") or "English (India)",
        updated_at=profile.get("updated_at"),
    )


@router.post(
    "/account/profile",
    response_model=AccountProfileResponse,
    summary="Update authenticated user profile",
)
async def update_my_profile(
    payload: UpdateProfileRequest,
    request: Request,
    user: AuthenticatedActor = Depends(get_authenticated_user),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> AccountProfileResponse:
    """Update only safe editable profile fields for the authenticated user."""
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"profile_write:{user.id}:{client_ip}",
        max_requests=30,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    profile = await repo.update_profile(
        user_id=user.id,
        email=user.email,
        data=payload.model_dump(),
    )
    return AccountProfileResponse(
        id=profile["id"],
        email=user.email or profile.get("email"),
        email_verified=user.email_verified,
        display_name=profile["display_name"],
        role=profile["role"],
        location=profile["location"],
        primary_crops=profile.get("primary_crops") or [],
        preferred_language=profile.get("preferred_language") or "English (India)",
        updated_at=profile.get("updated_at"),
    )


@router.post(
    "/auth/claim-anonymous",
    response_model=ClaimAnonymousResponse,
    summary="Migrate unclaimed guest conversations to the signed-in account",
)
async def claim_anonymous_conversations(
    request: Request,
    user: AuthenticatedActor = Depends(get_authenticated_user),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> ClaimAnonymousResponse:
    """Claim unclaimed guest conversations after verifying both user JWT and signed guest token."""
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"claim:{user.id}:{client_ip}",
        max_requests=20,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )

    guest_token = (request.headers.get("X-Guest-Token") or "").strip()
    if not guest_token:
        raise AppError(
            message="Missing X-Guest-Token header for guest conversation migration.",
            status_code=400,
            code="missing_guest_token",
        )

    guest_client_id = verify_client_token(guest_token, settings)
    claimed_ids = await repo.claim_anonymous_conversations(
        client_id=guest_client_id,
        user_id=user.id,
    )
    count = len(claimed_ids)
    msg = (
        f"Synced {count} guest conversation{'s' if count != 1 else ''} to your account."
        if count > 0
        else "No unclaimed guest conversations were found to sync."
    )
    return ClaimAnonymousResponse(
        claimed_count=count,
        conversation_ids=claimed_ids,
        message=msg,
    )
