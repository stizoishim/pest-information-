from abc import ABC, abstractmethod
from datetime import datetime, timezone
import logging
from threading import Lock
from typing import Any, Dict, List, Optional
import uuid

from postgrest.exceptions import APIError as PostgrestAPIError
from starlette.concurrency import run_in_threadpool
from supabase import Client

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.services.supabase_client import get_supabase_client

logger = logging.getLogger(__name__)


def _validate_uuid(conversation_id: str) -> str:
    try:
        return str(uuid.UUID(conversation_id.strip()))
    except Exception as exc:
        raise AppError(
            message="Invalid conversation_id format; expected a valid UUID.",
            status_code=422,
            code="invalid_conversation_id",
        ) from exc


class ConversationRepository(ABC):
    """Abstract persistence contract for conversations and messages."""

    @abstractmethod
    async def list_conversations(self, client_id: str) -> List[Dict[str, Any]]:
        """List conversations owned by client_id ordered by updated_at desc."""

    @abstractmethod
    async def get_conversation(
        self, conversation_id: str, client_id: str
    ) -> Dict[str, Any]:
        """Fetch conversation metadata + ordered messages, enforcing ownership."""

    @abstractmethod
    async def create_conversation(
        self,
        client_id: str,
        title: str = "New Pest Inquiry",
        language: str = "English (India)",
    ) -> Dict[str, Any]:
        """Create a new conversation owned by client_id."""

    @abstractmethod
    async def get_ai_history(
        self, conversation_id: str, client_id: str, max_messages: int = 16
    ) -> List[Dict[str, str]]:
        """Return bounded role/content history for AI context after ownership check."""

    @abstractmethod
    async def append_exchange(
        self,
        *,
        conversation_id: str,
        client_id: str,
        user_message: str,
        assistant_reply: str,
        model: str,
        provider: str,
        title_if_default: Optional[str] = None,
        structured_analysis: Optional[Dict[str, Any]] = None,
        image_filename: Optional[str] = None,
        language: Optional[str] = None,
    ) -> int:
        """Persist user and assistant messages and return total message count."""

    @abstractmethod
    async def delete_conversation(
        self, conversation_id: str, client_id: str
    ) -> bool:
        """Delete conversation owned by client_id (cascading messages)."""


class SupabaseConversationRepository(ConversationRepository):
    """Supabase PostgreSQL implementation of ConversationRepository."""

    def __init__(self, client: Client) -> None:
        self._client = client

    def _require_owned_conversation_sync(
        self, conversation_id: str, client_id: str
    ) -> Dict[str, Any]:
        conv_uuid = _validate_uuid(conversation_id)
        try:
            resp = (
                self._client.table("conversations")
                .select("id,client_id,title,language,created_at,updated_at")
                .eq("id", conv_uuid)
                .limit(1)
                .execute()
            )
        except Exception as exc:
            logger.warning("Supabase conversation lookup failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is currently unavailable while reading conversation.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        rows = resp.data or []
        if not rows:
            raise AppError(
                message="Conversation not found.",
                status_code=404,
                code="conversation_not_found",
            )

        conv = rows[0]
        if conv.get("client_id") != client_id:
            raise AppError(
                message="You do not have permission to access this conversation.",
                status_code=403,
                code="conversation_forbidden",
            )
        return conv

    def _list_conversations_sync(self, client_id: str) -> List[Dict[str, Any]]:
        try:
            conv_resp = (
                self._client.table("conversations")
                .select("id,title,language,created_at,updated_at")
                .eq("client_id", client_id)
                .order("updated_at", desc=True)
                .limit(100)
                .execute()
            )
            conversations = conv_resp.data or []
            if not conversations:
                return []

            conv_ids = [c["id"] for c in conversations]
            msg_resp = (
                self._client.table("messages")
                .select("id,conversation_id,role,content,created_at")
                .in_("conversation_id", conv_ids)
                .order("created_at", desc=False)
                .execute()
            )
            messages = msg_resp.data or []
        except Exception as exc:
            logger.warning("Supabase list_conversations failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is currently unavailable while loading conversations.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        counts: Dict[str, int] = {}
        previews: Dict[str, str] = {}
        for m in messages:
            cid = m["conversation_id"]
            counts[cid] = counts.get(cid, 0) + 1
            previews[cid] = (m.get("content") or "")[:140]

        return [
            {
                "id": c["id"],
                "title": c["title"],
                "language": c.get("language") or "English (India)",
                "created_at": c["created_at"],
                "updated_at": c["updated_at"],
                "message_count": counts.get(c["id"], 0),
                "last_message_preview": previews.get(c["id"]),
            }
            for c in conversations
        ]

    def _get_conversation_sync(
        self, conversation_id: str, client_id: str
    ) -> Dict[str, Any]:
        conv = self._require_owned_conversation_sync(conversation_id, client_id)
        try:
            msg_resp = (
                self._client.table("messages")
                .select(
                    "id,conversation_id,role,content,model,provider,structured_analysis,image_filename,created_at"
                )
                .eq("conversation_id", conv["id"])
                .order("created_at", desc=False)
                .execute()
            )
        except Exception as exc:
            logger.warning("Supabase get_conversation messages failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is currently unavailable while loading messages.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        return {
            "id": conv["id"],
            "title": conv["title"],
            "language": conv.get("language") or "English (India)",
            "created_at": conv["created_at"],
            "updated_at": conv["updated_at"],
            "messages": msg_resp.data or [],
        }

    def _create_conversation_sync(
        self, client_id: str, title: str, language: str
    ) -> Dict[str, Any]:
        cleaned_title = (title or "").strip()[:120] or "New Pest Inquiry"
        cleaned_lang = (language or "").strip()[:40] or "English (India)"
        try:
            resp = (
                self._client.table("conversations")
                .insert(
                    {
                        "client_id": client_id,
                        "title": cleaned_title,
                        "language": cleaned_lang,
                    }
                )
                .execute()
            )
            rows = resp.data or []
            if not rows:
                raise RuntimeError("Empty insert response from Supabase.")
            c = rows[0]
        except AppError:
            raise
        except Exception as exc:
            logger.warning("Supabase create_conversation failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is currently unavailable while creating conversation.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        return {
            "id": c["id"],
            "title": c["title"],
            "language": c.get("language") or cleaned_lang,
            "created_at": c["created_at"],
            "updated_at": c["updated_at"],
            "message_count": 0,
            "last_message_preview": None,
        }

    def _get_ai_history_sync(
        self, conversation_id: str, client_id: str, max_messages: int
    ) -> List[Dict[str, str]]:
        conv = self._require_owned_conversation_sync(conversation_id, client_id)
        try:
            msg_resp = (
                self._client.table("messages")
                .select("role,content,created_at")
                .eq("conversation_id", conv["id"])
                .order("created_at", desc=True)
                .limit(max_messages)
                .execute()
            )
        except Exception as exc:
            logger.warning("Supabase get_ai_history failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is currently unavailable while reading chat history.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        rows = list(reversed(msg_resp.data or []))
        return [
            {"role": row["role"], "content": row["content"]}
            for row in rows
            if row.get("role") in ("user", "assistant") and row.get("content")
        ]

    def _append_exchange_sync(
        self,
        *,
        conversation_id: str,
        client_id: str,
        user_message: str,
        assistant_reply: str,
        model: str,
        provider: str,
        title_if_default: Optional[str],
        structured_analysis: Optional[Dict[str, Any]],
        image_filename: Optional[str],
        language: Optional[str],
    ) -> int:
        conv = self._require_owned_conversation_sync(conversation_id, client_id)
        conv_uuid = conv["id"]

        user_row: Dict[str, Any] = {
            "conversation_id": conv_uuid,
            "role": "user",
            "content": user_message,
            "image_filename": image_filename,
        }
        assistant_row: Dict[str, Any] = {
            "conversation_id": conv_uuid,
            "role": "assistant",
            "content": assistant_reply,
            "model": model,
            "provider": provider,
            "structured_analysis": structured_analysis,
        }

        try:
            insert_resp = (
                self._client.table("messages")
                .insert([user_row, assistant_row])
                .execute()
            )
            if not (insert_resp.data and len(insert_resp.data) == 2):
                raise RuntimeError("Failed to insert message pair into Supabase.")

            update_fields: Dict[str, Any] = {
                "updated_at": datetime.now(timezone.utc).isoformat()
            }
            if (
                conv.get("title") == "New Pest Inquiry"
                and title_if_default
                and title_if_default.strip()
            ):
                update_fields["title"] = title_if_default.strip()[:120]
            if language and language.strip():
                update_fields["language"] = language.strip()[:40]

            self._client.table("conversations").update(update_fields).eq(
                "id", conv_uuid
            ).eq("client_id", client_id).execute()

            count_resp = (
                self._client.table("messages")
                .select("id", count="exact")
                .eq("conversation_id", conv_uuid)
                .execute()
            )
            if count_resp.count is not None:
                return int(count_resp.count)
            return len(count_resp.data or [])
        except PostgrestAPIError as exc:
            logger.warning("Supabase PostgREST error on append_exchange: %s", exc.code)
            raise AppError(
                message="Database service could not save your conversation messages.",
                status_code=503,
                code="database_unavailable",
            ) from exc
        except AppError:
            raise
        except Exception as exc:
            logger.warning("Supabase append_exchange failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not save your conversation messages.",
                status_code=503,
                code="database_unavailable",
            ) from exc

    def _delete_conversation_sync(self, conversation_id: str, client_id: str) -> bool:
        conv = self._require_owned_conversation_sync(conversation_id, client_id)
        try:
            self._client.table("conversations").delete().eq("id", conv["id"]).eq(
                "client_id", client_id
            ).execute()
            return True
        except Exception as exc:
            logger.warning("Supabase delete_conversation failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not delete the conversation.",
                status_code=503,
                code="database_unavailable",
            ) from exc

    async def list_conversations(self, client_id: str) -> List[Dict[str, Any]]:
        return await run_in_threadpool(self._list_conversations_sync, client_id)

    async def get_conversation(
        self, conversation_id: str, client_id: str
    ) -> Dict[str, Any]:
        return await run_in_threadpool(
            self._get_conversation_sync, conversation_id, client_id
        )

    async def create_conversation(
        self,
        client_id: str,
        title: str = "New Pest Inquiry",
        language: str = "English (India)",
    ) -> Dict[str, Any]:
        return await run_in_threadpool(
            self._create_conversation_sync, client_id, title, language
        )

    async def get_ai_history(
        self, conversation_id: str, client_id: str, max_messages: int = 16
    ) -> List[Dict[str, str]]:
        return await run_in_threadpool(
            self._get_ai_history_sync, conversation_id, client_id, max_messages
        )

    async def append_exchange(
        self,
        *,
        conversation_id: str,
        client_id: str,
        user_message: str,
        assistant_reply: str,
        model: str,
        provider: str,
        title_if_default: Optional[str] = None,
        structured_analysis: Optional[Dict[str, Any]] = None,
        image_filename: Optional[str] = None,
        language: Optional[str] = None,
    ) -> int:
        return await run_in_threadpool(
            self._append_exchange_sync,
            conversation_id=conversation_id,
            client_id=client_id,
            user_message=user_message,
            assistant_reply=assistant_reply,
            model=model,
            provider=provider,
            title_if_default=title_if_default,
            structured_analysis=structured_analysis,
            image_filename=image_filename,
            language=language,
        )

    async def delete_conversation(self, conversation_id: str, client_id: str) -> bool:
        return await run_in_threadpool(
            self._delete_conversation_sync, conversation_id, client_id
        )


class InMemoryConversationRepository(ConversationRepository):
    """In-memory development fallback repository enforcing client_id ownership."""

    def __init__(self) -> None:
        self._conversations: Dict[str, Dict[str, Any]] = {}
        self._lock = Lock()

    def reset(self) -> None:
        with self._lock:
            self._conversations.clear()

    def _require_owned(self, conversation_id: str, client_id: str) -> Dict[str, Any]:
        conv_uuid = _validate_uuid(conversation_id)
        conv = self._conversations.get(conv_uuid)
        if not conv:
            raise AppError(
                message="Conversation not found.",
                status_code=404,
                code="conversation_not_found",
            )
        if conv["client_id"] != client_id:
            raise AppError(
                message="You do not have permission to access this conversation.",
                status_code=403,
                code="conversation_forbidden",
            )
        return conv

    async def list_conversations(self, client_id: str) -> List[Dict[str, Any]]:
        with self._lock:
            owned = [
                conv
                for conv in self._conversations.values()
                if conv["client_id"] == client_id
            ]
            owned.sort(key=lambda c: c["updated_at"], reverse=True)
            return [
                {
                    "id": c["id"],
                    "title": c["title"],
                    "language": c["language"],
                    "created_at": c["created_at"],
                    "updated_at": c["updated_at"],
                    "message_count": len(c["messages"]),
                    "last_message_preview": (
                        c["messages"][-1]["content"][:140] if c["messages"] else None
                    ),
                }
                for c in owned
            ]

    async def get_conversation(
        self, conversation_id: str, client_id: str
    ) -> Dict[str, Any]:
        with self._lock:
            conv = self._require_owned(conversation_id, client_id)
            return {
                "id": conv["id"],
                "title": conv["title"],
                "language": conv["language"],
                "created_at": conv["created_at"],
                "updated_at": conv["updated_at"],
                "messages": [dict(m) for m in conv["messages"]],
            }

    async def create_conversation(
        self,
        client_id: str,
        title: str = "New Pest Inquiry",
        language: str = "English (India)",
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        conv_id = str(uuid.uuid4())
        cleaned_title = (title or "").strip()[:120] or "New Pest Inquiry"
        cleaned_lang = (language or "").strip()[:40] or "English (India)"
        with self._lock:
            self._conversations[conv_id] = {
                "id": conv_id,
                "client_id": client_id,
                "title": cleaned_title,
                "language": cleaned_lang,
                "created_at": now,
                "updated_at": now,
                "messages": [],
            }
        return {
            "id": conv_id,
            "title": cleaned_title,
            "language": cleaned_lang,
            "created_at": now,
            "updated_at": now,
            "message_count": 0,
            "last_message_preview": None,
        }

    async def get_ai_history(
        self, conversation_id: str, client_id: str, max_messages: int = 16
    ) -> List[Dict[str, str]]:
        with self._lock:
            conv = self._require_owned(conversation_id, client_id)
            return [
                {"role": m["role"], "content": m["content"]}
                for m in conv["messages"][-max_messages:]
            ]

    async def append_exchange(
        self,
        *,
        conversation_id: str,
        client_id: str,
        user_message: str,
        assistant_reply: str,
        model: str,
        provider: str,
        title_if_default: Optional[str] = None,
        structured_analysis: Optional[Dict[str, Any]] = None,
        image_filename: Optional[str] = None,
        language: Optional[str] = None,
    ) -> int:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conv = self._require_owned(conversation_id, client_id)
            conv["messages"].append(
                {
                    "id": str(uuid.uuid4()),
                    "conversation_id": conv["id"],
                    "role": "user",
                    "content": user_message,
                    "model": None,
                    "provider": None,
                    "structured_analysis": None,
                    "image_filename": image_filename,
                    "created_at": now,
                }
            )
            conv["messages"].append(
                {
                    "id": str(uuid.uuid4()),
                    "conversation_id": conv["id"],
                    "role": "assistant",
                    "content": assistant_reply,
                    "model": model,
                    "provider": provider,
                    "structured_analysis": structured_analysis,
                    "image_filename": None,
                    "created_at": now,
                }
            )
            if (
                conv["title"] == "New Pest Inquiry"
                and title_if_default
                and title_if_default.strip()
            ):
                conv["title"] = title_if_default.strip()[:120]
            if language and language.strip():
                conv["language"] = language.strip()[:40]
            conv["updated_at"] = now
            return len(conv["messages"])

    async def delete_conversation(self, conversation_id: str, client_id: str) -> bool:
        with self._lock:
            conv = self._require_owned(conversation_id, client_id)
            self._conversations.pop(conv["id"], None)
            return True


in_memory_repository = InMemoryConversationRepository()


def get_conversation_repository(
    settings: Optional[Settings] = None,
) -> ConversationRepository:
    """Return Supabase repository when configured, otherwise in-memory fallback."""
    cfg = settings or get_settings()
    if cfg.supabase_configured:
        client = get_supabase_client(cfg)
        if client is None:
            raise AppError(
                message="Supabase database is configured but could not be initialized.",
                status_code=503,
                code="database_unavailable",
            )
        return SupabaseConversationRepository(client)
    return in_memory_repository
