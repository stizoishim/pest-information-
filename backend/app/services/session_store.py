from collections import OrderedDict
from datetime import datetime, timezone
from threading import Lock
from typing import Dict, List, Optional
import uuid


class ConversationSessionStore:
    """In-memory per-session conversation history store with bounded capacity."""

    def __init__(self, max_sessions: int = 500) -> None:
        self._sessions: OrderedDict[str, Dict] = OrderedDict()
        self._max_sessions = max_sessions
        self._lock = Lock()

    def create_session(self, conversation_id: Optional[str] = None) -> dict:
        """Create a new isolated conversation session and return its metadata."""
        cid = conversation_id or f"conv-{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc)
        with self._lock:
            if cid not in self._sessions:
                self._evict_if_needed()
                self._sessions[cid] = {
                    "conversation_id": cid,
                    "created_at": now,
                    "updated_at": now,
                    "messages": [],
                }
            else:
                self._sessions.move_to_end(cid)
            return {
                "conversation_id": cid,
                "created_at": self._sessions[cid]["created_at"],
            }

    def get_messages(self, conversation_id: str) -> List[dict]:
        """Return a copy of stored messages for the given conversation ID."""
        with self._lock:
            session = self._sessions.get(conversation_id)
            if not session:
                return []
            self._sessions.move_to_end(conversation_id)
            return list(session["messages"])

    def sync_and_append(
        self,
        conversation_id: str,
        incoming_history: List[dict],
        user_message: str,
        assistant_reply: str,
        max_messages: int = 16,
    ) -> int:
        """Persist the latest turn into the session, preserving bounded history."""
        now = datetime.now(timezone.utc)
        with self._lock:
            if conversation_id not in self._sessions:
                self._evict_if_needed()
                base_messages = list(incoming_history)
                self._sessions[conversation_id] = {
                    "conversation_id": conversation_id,
                    "created_at": now,
                    "updated_at": now,
                    "messages": base_messages,
                }
            else:
                session = self._sessions[conversation_id]
                if not session["messages"] and incoming_history:
                    session["messages"] = list(incoming_history)
                self._sessions.move_to_end(conversation_id)

            session = self._sessions[conversation_id]
            session["messages"].append({"role": "user", "content": user_message})
            session["messages"].append({"role": "assistant", "content": assistant_reply})
            if len(session["messages"]) > max_messages:
                session["messages"] = session["messages"][-max_messages:]
            session["updated_at"] = now
            return len(session["messages"])

    def clear_session(self, conversation_id: str) -> bool:
        """Delete/clear a conversation session. Returns True if it existed."""
        with self._lock:
            existed = conversation_id in self._sessions
            self._sessions.pop(conversation_id, None)
            return existed

    def _evict_if_needed(self) -> None:
        while len(self._sessions) >= self._max_sessions:
            self._sessions.popitem(last=False)


session_store = ConversationSessionStore()
