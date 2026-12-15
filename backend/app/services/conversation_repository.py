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

DEFAULT_PROFILE_CROPS = ["Rice", "Tomato", "Maize"]


def _validate_uuid(conversation_id: str) -> str:
    try:
        return str(uuid.UUID(conversation_id.strip()))
    except Exception as exc:
        raise AppError(
            message="Invalid conversation_id format; expected a valid UUID.",
            status_code=422,
            code="invalid_conversation_id",
        ) from exc


def _is_owned_by_actor(conv: Dict[str, Any], owner_id: str, owner_type: str) -> bool:
    if owner_type == "user":
        return conv.get("user_id") == owner_id
    # Anonymous guest tokens may only access unclaimed conversations matching their client_id
    return conv.get("user_id") is None and conv.get("client_id") == owner_id


class ConversationRepository(ABC):
    """Abstract persistence contract for conversations, messages, and user profiles."""

    @abstractmethod
    async def list_conversations(
        self, client_id: str, owner_type: str = "client"
    ) -> List[Dict[str, Any]]:
        """List conversations owned by the authenticated actor ordered by updated_at desc."""

    @abstractmethod
    async def get_conversation(
        self, conversation_id: str, client_id: str, owner_type: str = "client"
    ) -> Dict[str, Any]:
        """Fetch conversation metadata + ordered messages, enforcing ownership."""

    @abstractmethod
    async def create_conversation(
        self,
        client_id: str,
        title: str = "New Pest Inquiry",
        language: str = "English (India)",
        owner_type: str = "client",
    ) -> Dict[str, Any]:
        """Create a new conversation owned by the authenticated actor."""

    @abstractmethod
    async def get_ai_history(
        self,
        conversation_id: str,
        client_id: str,
        max_messages: int = 16,
        owner_type: str = "client",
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
        owner_type: str = "client",
    ) -> int:
        """Persist user and assistant messages and return total message count."""

    @abstractmethod
    async def delete_conversation(
        self, conversation_id: str, client_id: str, owner_type: str = "client"
    ) -> bool:
        """Delete conversation owned by the authenticated actor (cascading messages)."""

    @abstractmethod
    async def claim_anonymous_conversations(
        self, client_id: str, user_id: str
    ) -> List[str]:
        """Assign unclaimed anonymous guest conversations for client_id to user_id."""

    @abstractmethod
    async def get_or_create_profile(
        self, user_id: str, email: Optional[str] = None
    ) -> Dict[str, Any]:
        """Fetch or lazily initialize an authenticated user's profile."""

    @abstractmethod
    async def update_profile(
        self, user_id: str, email: Optional[str], data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Update editable profile attributes for an authenticated user."""


class SupabaseConversationRepository(ConversationRepository):
    """Supabase PostgreSQL implementation of ConversationRepository."""

    def __init__(self, client: Client) -> None:
        self._client = client

    def _require_owned_conversation_sync(
        self, conversation_id: str, owner_id: str, owner_type: str = "client"
    ) -> Dict[str, Any]:
        conv_uuid = _validate_uuid(conversation_id)
        try:
            resp = (
                self._client.table("conversations")
                .select("id,client_id,user_id,title,language,created_at,updated_at")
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
        if not _is_owned_by_actor(conv, owner_id, owner_type):
            raise AppError(
                message="You do not have permission to access this conversation.",
                status_code=403,
                code="conversation_forbidden",
            )
        return conv

    def _list_conversations_sync(
        self, owner_id: str, owner_type: str = "client"
    ) -> List[Dict[str, Any]]:
        owner_col = "user_id" if owner_type == "user" else "client_id"
        try:
            query = (
                self._client.table("conversations")
                .select("id,user_id,client_id,title,language,created_at,updated_at")
                .eq(owner_col, owner_id)
            )
            if owner_type == "client" and hasattr(query, "is_"):
                query = query.is_("user_id", "null")
            conv_resp = query.order("updated_at", desc=True).limit(100).execute()
            raw_conversations = conv_resp.data or []
            if owner_type == "client":
                conversations = [c for c in raw_conversations if c.get("user_id") is None]
            else:
                conversations = raw_conversations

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
        self, conversation_id: str, owner_id: str, owner_type: str = "client"
    ) -> Dict[str, Any]:
        conv = self._require_owned_conversation_sync(conversation_id, owner_id, owner_type)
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
        self, owner_id: str, title: str, language: str, owner_type: str = "client"
    ) -> Dict[str, Any]:
        cleaned_title = (title or "").strip()[:120] or "New Pest Inquiry"
        cleaned_lang = (language or "").strip()[:40] or "English (India)"
        insert_row: Dict[str, Any] = {
            "title": cleaned_title,
            "language": cleaned_lang,
        }
        if owner_type == "user":
            insert_row["user_id"] = owner_id
        else:
            insert_row["client_id"] = owner_id

        try:
            resp = self._client.table("conversations").insert(insert_row).execute()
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
        self,
        conversation_id: str,
        owner_id: str,
        max_messages: int,
        owner_type: str = "client",
    ) -> List[Dict[str, str]]:
        conv = self._require_owned_conversation_sync(conversation_id, owner_id, owner_type)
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
        owner_id: str,
        user_message: str,
        assistant_reply: str,
        model: str,
        provider: str,
        title_if_default: Optional[str],
        structured_analysis: Optional[Dict[str, Any]],
        image_filename: Optional[str],
        language: Optional[str],
        owner_type: str = "client",
    ) -> int:
        conv = self._require_owned_conversation_sync(conversation_id, owner_id, owner_type)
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

        owner_col = "user_id" if owner_type == "user" else "client_id"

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
            ).eq(owner_col, owner_id).execute()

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

    def _delete_conversation_sync(
        self, conversation_id: str, owner_id: str, owner_type: str = "client"
    ) -> bool:
        conv = self._require_owned_conversation_sync(conversation_id, owner_id, owner_type)
        owner_col = "user_id" if owner_type == "user" else "client_id"
        try:
            self._client.table("conversations").delete().eq("id", conv["id"]).eq(
                owner_col, owner_id
            ).execute()
            return True
        except Exception as exc:
            logger.warning("Supabase delete_conversation failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not delete the conversation.",
                status_code=503,
                code="database_unavailable",
            ) from exc

    def _claim_anonymous_conversations_sync(
        self, client_id: str, user_id: str
    ) -> List[str]:
        try:
            find_resp = (
                self._client.table("conversations")
                .select("id,user_id")
                .eq("client_id", client_id)
                .execute()
            )
            unclaimed_ids = [
                row["id"]
                for row in (find_resp.data or [])
                if row.get("user_id") is None and row.get("id")
            ]
            if not unclaimed_ids:
                return []

            upd_query = (
                self._client.table("conversations")
                .update({"user_id": user_id})
                .eq("client_id", client_id)
                .in_("id", unclaimed_ids)
            )
            if hasattr(upd_query, "is_"):
                upd_query = upd_query.is_("user_id", "null")
            upd_resp = upd_query.execute()
            return [row["id"] for row in (upd_resp.data or []) if row.get("id")]
        except Exception as exc:
            logger.warning("Supabase claim_anonymous_conversations failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not migrate guest conversations right now.",
                status_code=503,
                code="database_unavailable",
            ) from exc

    def _get_or_create_profile_sync(
        self, user_id: str, email: Optional[str] = None
    ) -> Dict[str, Any]:
        try:
            resp = (
                self._client.table("profiles")
                .select("id,email,display_name,role,location,primary_crops,preferred_language,updated_at")
                .eq("id", user_id)
                .limit(1)
                .execute()
            )
            rows = resp.data or []
            if rows:
                return rows[0]

            default_name = (
                email.split("@", 1)[0][:40] if email and "@" in email else "CropCare Grower"
            )
            profile_payload = {
                "id": user_id,
                "email": email,
                "display_name": default_name,
                "role": "Grower / Field Scout",
                "location": "Not specified",
                "primary_crops": list(DEFAULT_PROFILE_CROPS),
                "preferred_language": "English (India)",
            }
            profile_table = self._client.table("profiles")
            if hasattr(profile_table, "upsert"):
                profile_table.upsert(
                    profile_payload,
                    on_conflict="id",
                    ignore_duplicates=True,
                ).execute()
                refetch = (
                    self._client.table("profiles")
                    .select("id,email,display_name,role,location,primary_crops,preferred_language,updated_at")
                    .eq("id", user_id)
                    .limit(1)
                    .execute()
                )
                if refetch.data:
                    return refetch.data[0]
                raise RuntimeError("Empty profile upsert response.")

            try:
                insert_resp = profile_table.insert(profile_payload).execute()
                inserted = insert_resp.data or []
                if inserted:
                    return inserted[0]
            except Exception:
                # Re-fetch in case a concurrent request won the first-time profile insert
                refetch = (
                    self._client.table("profiles")
                    .select("id,email,display_name,role,location,primary_crops,preferred_language,updated_at")
                    .eq("id", user_id)
                    .limit(1)
                    .execute()
                )
                if refetch.data:
                    return refetch.data[0]
                raise

            raise RuntimeError("Empty profile insert response.")
        except Exception as exc:
            logger.warning("Supabase get_or_create_profile failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not load user profile.",
                status_code=503,
                code="database_unavailable",
            ) from exc

    def _update_profile_sync(
        self, user_id: str, email: Optional[str], data: Dict[str, Any]
    ) -> Dict[str, Any]:
        self._get_or_create_profile_sync(user_id=user_id, email=email)
        update_fields = {
            "display_name": data["display_name"],
            "role": data["role"],
            "location": data["location"],
            "primary_crops": data["primary_crops"],
            "preferred_language": data["preferred_language"],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if email:
            update_fields["email"] = email

        try:
            resp = (
                self._client.table("profiles")
                .update(update_fields)
                .eq("id", user_id)
                .execute()
            )
            rows = resp.data or []
            if rows:
                return rows[0]
            return self._get_or_create_profile_sync(user_id=user_id, email=email)
        except Exception as exc:
            logger.warning("Supabase update_profile failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not save profile changes.",
                status_code=503,
                code="database_unavailable",
            ) from exc

    async def list_conversations(
        self, client_id: str, owner_type: str = "client"
    ) -> List[Dict[str, Any]]:
        return await run_in_threadpool(
            self._list_conversations_sync, client_id, owner_type
        )

    async def get_conversation(
        self, conversation_id: str, client_id: str, owner_type: str = "client"
    ) -> Dict[str, Any]:
        return await run_in_threadpool(
            self._get_conversation_sync, conversation_id, client_id, owner_type
        )

    async def create_conversation(
        self,
        client_id: str,
        title: str = "New Pest Inquiry",
        language: str = "English (India)",
        owner_type: str = "client",
    ) -> Dict[str, Any]:
        return await run_in_threadpool(
            self._create_conversation_sync, client_id, title, language, owner_type
        )

    async def get_ai_history(
        self,
        conversation_id: str,
        client_id: str,
        max_messages: int = 16,
        owner_type: str = "client",
    ) -> List[Dict[str, str]]:
        return await run_in_threadpool(
            self._get_ai_history_sync, conversation_id, client_id, max_messages, owner_type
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
        owner_type: str = "client",
    ) -> int:
        return await run_in_threadpool(
            self._append_exchange_sync,
            conversation_id=conversation_id,
            owner_id=client_id,
            user_message=user_message,
            assistant_reply=assistant_reply,
            model=model,
            provider=provider,
            title_if_default=title_if_default,
            structured_analysis=structured_analysis,
            image_filename=image_filename,
            language=language,
            owner_type=owner_type,
        )

    async def delete_conversation(
        self, conversation_id: str, client_id: str, owner_type: str = "client"
    ) -> bool:
        return await run_in_threadpool(
            self._delete_conversation_sync, conversation_id, client_id, owner_type
        )

    async def claim_anonymous_conversations(
        self, client_id: str, user_id: str
    ) -> List[str]:
        return await run_in_threadpool(
            self._claim_anonymous_conversations_sync, client_id, user_id
        )

    async def get_or_create_profile(
        self, user_id: str, email: Optional[str] = None
    ) -> Dict[str, Any]:
        return await run_in_threadpool(self._get_or_create_profile_sync, user_id, email)

    async def update_profile(
        self, user_id: str, email: Optional[str], data: Dict[str, Any]
    ) -> Dict[str, Any]:
        return await run_in_threadpool(self._update_profile_sync, user_id, email, data)


class InMemoryConversationRepository(ConversationRepository):
    """In-memory development fallback repository enforcing client_id or user_id ownership."""

    def __init__(self) -> None:
        self._conversations: Dict[str, Dict[str, Any]] = {}
        self._profiles: Dict[str, Dict[str, Any]] = {}
        self._lock = Lock()

    def reset(self) -> None:
        with self._lock:
            self._conversations.clear()
            self._profiles.clear()

    def _require_owned(
        self, conversation_id: str, owner_id: str, owner_type: str = "client"
    ) -> Dict[str, Any]:
        conv_uuid = _validate_uuid(conversation_id)
        conv = self._conversations.get(conv_uuid)
        if not conv:
            raise AppError(
                message="Conversation not found.",
                status_code=404,
                code="conversation_not_found",
            )
        if not _is_owned_by_actor(conv, owner_id, owner_type):
            raise AppError(
                message="You do not have permission to access this conversation.",
                status_code=403,
                code="conversation_forbidden",
            )
        return conv

    async def list_conversations(
        self, client_id: str, owner_type: str = "client"
    ) -> List[Dict[str, Any]]:
        with self._lock:
            owned = [
                conv
                for conv in self._conversations.values()
                if _is_owned_by_actor(conv, client_id, owner_type)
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
        self, conversation_id: str, client_id: str, owner_type: str = "client"
    ) -> Dict[str, Any]:
        with self._lock:
            conv = self._require_owned(conversation_id, client_id, owner_type)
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
        owner_type: str = "client",
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        conv_id = str(uuid.uuid4())
        cleaned_title = (title or "").strip()[:120] or "New Pest Inquiry"
        cleaned_lang = (language or "").strip()[:40] or "English (India)"
        with self._lock:
            self._conversations[conv_id] = {
                "id": conv_id,
                "client_id": None if owner_type == "user" else client_id,
                "user_id": client_id if owner_type == "user" else None,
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
        self,
        conversation_id: str,
        client_id: str,
        max_messages: int = 16,
        owner_type: str = "client",
    ) -> List[Dict[str, str]]:
        with self._lock:
            conv = self._require_owned(conversation_id, client_id, owner_type)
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
        owner_type: str = "client",
    ) -> int:
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conv = self._require_owned(conversation_id, client_id, owner_type)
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

    async def delete_conversation(
        self, conversation_id: str, client_id: str, owner_type: str = "client"
    ) -> bool:
        with self._lock:
            conv = self._require_owned(conversation_id, client_id, owner_type)
            self._conversations.pop(conv["id"], None)
            return True

    async def claim_anonymous_conversations(
        self, client_id: str, user_id: str
    ) -> List[str]:
        claimed_ids: List[str] = []
        with self._lock:
            for conv in self._conversations.values():
                if conv.get("client_id") == client_id and conv.get("user_id") is None:
                    conv["user_id"] = user_id
                    claimed_ids.append(conv["id"])
        return claimed_ids

    async def get_or_create_profile(
        self, user_id: str, email: Optional[str] = None
    ) -> Dict[str, Any]:
        with self._lock:
            existing = self._profiles.get(user_id)
            if existing:
                return dict(existing)
            default_name = (
                email.split("@", 1)[0][:40] if email and "@" in email else "CropCare Grower"
            )
            profile = {
                "id": user_id,
                "email": email,
                "display_name": default_name,
                "role": "Grower / Field Scout",
                "location": "Not specified",
                "primary_crops": list(DEFAULT_PROFILE_CROPS),
                "preferred_language": "English (India)",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            self._profiles[user_id] = profile
            return dict(profile)

    async def update_profile(
        self, user_id: str, email: Optional[str], data: Dict[str, Any]
    ) -> Dict[str, Any]:
        with self._lock:
            profile = self._profiles.get(user_id) or {
                "id": user_id,
                "email": email,
            }
            profile.update(
                {
                    "email": email or profile.get("email"),
                    "display_name": data["display_name"],
                    "role": data["role"],
                    "location": data["location"],
                    "primary_crops": list(data["primary_crops"]),
                    "preferred_language": data["preferred_language"],
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            self._profiles[user_id] = profile
            return dict(profile)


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
