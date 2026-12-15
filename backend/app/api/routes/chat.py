from datetime import datetime, timezone
import json
from typing import Dict, List, Optional
import uuid

from fastapi import APIRouter, Body, Depends, File, Form, Request, UploadFile

from app.core.client_auth import (
    AuthenticatedActor,
    get_current_actor,
    issue_client_token,
)
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.rate_limiter import chat_rate_limiter, resolve_client_ip
from app.schemas.chat import (
    AIStatusResponse,
    ChatRequest,
    ChatResponse,
    ClientTokenResponse,
    ConversationDetailResponse,
    ConversationListResponse,
    DeleteConversationResponse,
    HistoryMessage,
    ImageAnalysisResponse,
    NewConversationRequest,
    NewConversationResponse,
)
from app.services.ai_router import ai_router
from app.services.conversation_repository import (
    ConversationRepository,
    get_conversation_repository,
)
from app.utils.image_validator import read_and_validate_upload

router = APIRouter(tags=["AI Chat"])

ADVISORY_DISCLAIMER = (
    "Educational guidance only. Consult a qualified agricultural expert before making treatment decisions."
)


def _get_repository(
    settings: Settings = Depends(get_settings),
) -> ConversationRepository:
    return get_conversation_repository(settings)


@router.get("/ai/status", response_model=AIStatusResponse, summary="Check AI readiness")
async def get_ai_status(settings: Settings = Depends(get_settings)) -> AIStatusResponse:
    """Report whether the active AI provider credentials and model are ready."""
    return ai_router.get_status(settings)


@router.post(
    "/client/token",
    response_model=ClientTokenResponse,
    summary="Issue signed anonymous client token",
)
async def create_client_token(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> ClientTokenResponse:
    """Issue a signed, tamper-resistant anonymous ownership token for this browser client."""
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"token:{client_ip}",
        max_requests=30,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    token, expires_in = issue_client_token(settings)
    return ClientTokenResponse(token=token, expires_in=expires_in)


def _enforce_crud_rate_limit(
    request: Request,
    actor: AuthenticatedActor,
    settings: Settings,
    action: str,
    max_requests: int,
) -> None:
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"{action}:{actor.kind}:{actor.id}",
        max_requests=max_requests,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    chat_rate_limiter.check_rate_limit(
        key=f"{action}:ip:{client_ip}",
        max_requests=max(max_requests * 2, 60),
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )


@router.get(
    "/conversations",
    response_model=ConversationListResponse,
    summary="List client conversations",
)
async def list_client_conversations(
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> ConversationListResponse:
    """Return persisted conversations belonging exclusively to the authenticated caller."""
    _enforce_crud_rate_limit(request, actor, settings, "conv_list", 90)
    items = await repo.list_conversations(actor.id, owner_type=actor.kind)
    return ConversationListResponse(conversations=items)


@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationDetailResponse,
    summary="Get conversation detail and messages",
)
async def get_client_conversation(
    conversation_id: str,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> ConversationDetailResponse:
    """Return a single conversation and all its messages if owned by the caller."""
    _enforce_crud_rate_limit(request, actor, settings, "conv_read", 90)
    detail = await repo.get_conversation(conversation_id, actor.id, owner_type=actor.kind)
    return ConversationDetailResponse(**detail)


@router.post(
    "/chat/new",
    response_model=NewConversationResponse,
    summary="Create new chat session",
)
async def create_new_chat_session(
    request: Request,
    payload: Optional[NewConversationRequest] = Body(default=None),
    actor: AuthenticatedActor = Depends(get_current_actor),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> NewConversationResponse:
    """Create a fresh persistent conversation owned by the authenticated caller."""
    _enforce_crud_rate_limit(request, actor, settings, "conv_create", 40)
    title = (payload.title if payload else None) or "New Pest Inquiry"
    language = (payload.language if payload else None) or "English (India)"
    created = await repo.create_conversation(
        client_id=actor.id,
        title=title,
        language=language,
        owner_type=actor.kind,
    )
    return NewConversationResponse(
        conversation_id=created["id"],
        title=created["title"],
        language=created["language"],
        created_at=created["created_at"],
        updated_at=created["updated_at"],
    )


@router.delete(
    "/chat/{conversation_id}",
    response_model=DeleteConversationResponse,
    summary="Delete conversation session",
)
async def clear_chat_session(
    conversation_id: str,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> DeleteConversationResponse:
    """Delete an owned conversation and its messages."""
    _enforce_crud_rate_limit(request, actor, settings, "conv_delete", 40)
    deleted = await repo.delete_conversation(conversation_id, actor.id, owner_type=actor.kind)
    return DeleteConversationResponse(
        conversation_id=conversation_id,
        deleted=deleted,
        cleared=deleted,
        message="Conversation deleted.",
    )


@router.post("/chat", response_model=ChatResponse, summary="Send message to AI Pest Assistant")
async def chat_with_assistant(
    payload: ChatRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> ChatResponse:
    """Validate chat input, enforce ownership, persist messages, and generate an AI response."""
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"chat:{actor.kind}:{actor.id}",
        max_requests=settings.chat_rate_limit_max_requests,
        window_seconds=settings.chat_rate_limit_window_seconds,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    chat_rate_limiter.check_rate_limit(
        key=f"chat:ip:{client_ip}",
        max_requests=max(settings.chat_rate_limit_max_requests * 3, 30),
        window_seconds=settings.chat_rate_limit_window_seconds,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )

    if len(payload.message) > settings.chat_max_message_chars:
        raise AppError(
            message=f"Message exceeds maximum allowed length of {settings.chat_max_message_chars} characters.",
            status_code=422,
            code="message_too_long",
        )

    session_id = payload.conversation_id
    if session_id:
        effective_history = await repo.get_ai_history(
            conversation_id=session_id,
            client_id=actor.id,
            max_messages=settings.chat_history_max_messages,
            owner_type=actor.kind,
        )
    else:
        created = await repo.create_conversation(
            client_id=actor.id,
            title=payload.message[:42],
            language=payload.language or "English (India)",
            owner_type=actor.kind,
        )
        session_id = created["id"]
        effective_history = [
            {"role": item.role, "content": item.content} for item in payload.history
        ][-settings.chat_history_max_messages :]

    ai_result = await ai_router.generate_reply(
        user_message=payload.message,
        history=effective_history,
        conversation_id=session_id,
        language=payload.language,
        image_data_url=payload.image_data_url,
        settings=settings,
    )

    history_length = await repo.append_exchange(
        conversation_id=session_id,
        client_id=actor.id,
        user_message=payload.message,
        assistant_reply=ai_result["reply"],
        model=ai_result["model"],
        provider=ai_result.get("provider", settings.ai_provider),
        title_if_default=payload.message[:42],
        language=payload.language,
        owner_type=actor.kind,
    )

    return ChatResponse(
        conversation_id=session_id,
        reply=ai_result["reply"],
        model=ai_result["model"],
        provider=ai_result.get("provider", settings.ai_provider),
        created_at=datetime.now(timezone.utc),
        history_length=history_length,
        disclaimer=ADVISORY_DISCLAIMER,
    )


@router.post(
    "/analyze-image",
    response_model=ImageAnalysisResponse,
    summary="Analyze uploaded crop image for pests and symptoms",
)
async def analyze_crop_image(
    request: Request,
    image: UploadFile = File(...),
    question: str = Form("Please analyze this crop image for possible pests, symptoms, or damage."),
    conversation_id: Optional[str] = Form(None),
    history: str = Form("[]"),
    language: Optional[str] = Form("English (India)"),
    actor: AuthenticatedActor = Depends(get_current_actor),
    settings: Settings = Depends(get_settings),
    repo: ConversationRepository = Depends(_get_repository),
) -> ImageAnalysisResponse:
    """Validate an uploaded crop image in memory, run AI analysis, and persist metadata only."""
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"chat:{actor.kind}:{actor.id}",
        max_requests=settings.chat_rate_limit_max_requests,
        window_seconds=settings.chat_rate_limit_window_seconds,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    chat_rate_limiter.check_rate_limit(
        key=f"chat:ip:{client_ip}",
        max_requests=max(settings.chat_rate_limit_max_requests * 3, 30),
        window_seconds=settings.chat_rate_limit_window_seconds,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )

    cleaned_question = (question or "").strip() or (
        "Please analyze this crop image for possible pests, symptoms, or damage."
    )
    if len(cleaned_question) > settings.chat_max_message_chars:
        raise AppError(
            message=f"Question exceeds maximum allowed length of {settings.chat_max_message_chars} characters.",
            status_code=422,
            code="message_too_long",
        )

    # Validate optional JSON history
    parsed_history: List[Dict[str, str]] = []
    if history and history.strip():
        try:
            raw_list = json.loads(history)
            if not isinstance(raw_list, list):
                raise ValueError("history must be a JSON array.")
            for item in raw_list[:20]:
                validated = HistoryMessage.model_validate(item)
                parsed_history.append({"role": validated.role, "content": validated.content})
        except Exception as exc:
            raise AppError(
                message="Invalid conversation history format.",
                status_code=422,
                code="invalid_history",
            ) from exc

    # Stream-read bytes with hard ceiling, validate format/content, and always close upload
    raw_bytes, mime_type = await read_and_validate_upload(
        image=image,
        max_bytes=settings.image_max_bytes,
        content_length_header=request.headers.get("content-length"),
    )

    safe_filename = (image.filename or "crop-image").replace("\n", " ").strip()[:80]
    session_id = (conversation_id or "").strip() or None
    if session_id:
        try:
            session_id = str(uuid.UUID(session_id))
        except Exception as exc:
            raise AppError(
                message="conversation_id must be a valid UUID.",
                status_code=422,
                code="invalid_conversation_id",
            ) from exc
        effective_history = await repo.get_ai_history(
            conversation_id=session_id,
            client_id=actor.id,
            max_messages=settings.chat_history_max_messages,
            owner_type=actor.kind,
        )
    else:
        created = await repo.create_conversation(
            client_id=actor.id,
            title=f"Image: {safe_filename[:32]}",
            language=language or "English (India)",
            owner_type=actor.kind,
        )
        session_id = created["id"]
        effective_history = parsed_history[-settings.chat_history_max_messages :]

    result = await ai_router.analyze_image(
        image_bytes=raw_bytes,
        mime_type=mime_type,
        question=cleaned_question,
        history=effective_history,
        conversation_id=session_id,
        language=language,
        settings=settings,
    )

    history_length = await repo.append_exchange(
        conversation_id=session_id,
        client_id=actor.id,
        user_message=f"[Uploaded crop image: {safe_filename}] {cleaned_question}",
        assistant_reply=result["reply"],
        model=result["model"],
        provider=result["provider"],
        title_if_default=f"Image: {safe_filename[:32]}",
        structured_analysis=result["analysis"].model_dump(),
        image_filename=safe_filename,
        language=language,
        owner_type=actor.kind,
    )

    return ImageAnalysisResponse(
        conversation_id=session_id,
        reply=result["reply"],
        analysis=result["analysis"],
        model=result["model"],
        provider=result["provider"],
        created_at=datetime.now(timezone.utc),
        history_length=history_length,
        disclaimer=ADVISORY_DISCLAIMER,
    )
