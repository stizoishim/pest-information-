from datetime import datetime, timezone
from typing import Dict, List

from fastapi import APIRouter, Depends, Request

from app.core.config import Settings, get_settings
from app.core.rate_limiter import chat_rate_limiter
from app.schemas.chat import (
    AIStatusResponse,
    ChatRequest,
    ChatResponse,
    DeleteConversationResponse,
    NewConversationResponse,
)
from app.services.ai_router import ai_router
from app.services.session_store import session_store

router = APIRouter(tags=["AI Chat"])

ADVISORY_DISCLAIMER = (
    "Educational guidance only. Consult a qualified agricultural expert before making treatment decisions."
)


def _merge_conversation_history(
    conversation_id: str,
    request_history: List[Dict[str, str]],
    max_messages: int,
) -> List[Dict[str, str]]:
    """Use server session history when present, falling back to sanitized client history."""
    stored = session_store.get_messages(conversation_id)
    if stored:
        return stored[-max_messages:]
    return request_history[-max_messages:]


@router.get("/ai/status", response_model=AIStatusResponse, summary="Check AI readiness")
async def get_ai_status(settings: Settings = Depends(get_settings)) -> AIStatusResponse:
    """Report whether the active AI provider credentials and model are ready."""
    return ai_router.get_status(settings)


@router.post("/chat/new", response_model=NewConversationResponse, summary="Create new chat session")
async def create_new_chat_session() -> NewConversationResponse:
    """Create a fresh isolated conversation session on the backend."""
    session = session_store.create_session()
    return NewConversationResponse(
        conversation_id=session["conversation_id"],
        created_at=session["created_at"],
    )


@router.delete(
    "/chat/{conversation_id}",
    response_model=DeleteConversationResponse,
    summary="Clear conversation session",
)
async def clear_chat_session(conversation_id: str) -> DeleteConversationResponse:
    """Clear stored server-side history for a conversation session."""
    cleared = session_store.clear_session(conversation_id)
    return DeleteConversationResponse(
        conversation_id=conversation_id,
        cleared=cleared,
        message=(
            "Conversation session cleared."
            if cleared
            else "No active server-side history found for this conversation."
        ),
    )


@router.post("/chat", response_model=ChatResponse, summary="Send message to AI Pest Assistant")
async def chat_with_assistant(
    payload: ChatRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
) -> ChatResponse:
    """Validate chat input, maintain multi-turn context, and generate an OpenAI response."""
    client_host = request.client.host if request.client else "unknown"
    chat_rate_limiter.check_rate_limit(
        key=f"chat:{client_host}",
        max_requests=settings.chat_rate_limit_max_requests,
        window_seconds=settings.chat_rate_limit_window_seconds,
    )

    if len(payload.message) > settings.chat_max_message_chars:
        from app.core.exceptions import AppError

        raise AppError(
            message=f"Message exceeds maximum allowed length of {settings.chat_max_message_chars} characters.",
            status_code=422,
            code="message_too_long",
        )

    session_id = payload.conversation_id
    if not session_id:
        created = session_store.create_session()
        session_id = created["conversation_id"]
    else:
        session_store.create_session(conversation_id=session_id)

    client_history = [
        {"role": item.role, "content": item.content} for item in payload.history
    ]
    effective_history = _merge_conversation_history(
        conversation_id=session_id,
        request_history=client_history,
        max_messages=settings.chat_history_max_messages,
    )

    ai_result = await ai_router.generate_reply(
        user_message=payload.message,
        history=effective_history,
        conversation_id=session_id,
        language=payload.language,
        image_data_url=payload.image_data_url,
        settings=settings,
    )

    history_length = session_store.sync_and_append(
        conversation_id=session_id,
        incoming_history=effective_history,
        user_message=payload.message,
        assistant_reply=ai_result["reply"],
        max_messages=settings.chat_history_max_messages,
    )

    return ChatResponse(
        conversation_id=session_id,
        reply=ai_result["reply"],
        model=ai_result["model"],
        created_at=datetime.now(timezone.utc),
        history_length=history_length,
        disclaimer=ADVISORY_DISCLAIMER,
    )
