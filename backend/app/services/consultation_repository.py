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

CANCELLABLE_STATUSES = {"submitted", "under_review"}


def _validate_uuid(value: str, *, code: str = "invalid_consultation_id", label: str = "consultation_id") -> str:
    try:
        return str(uuid.UUID(value.strip()))
    except Exception as exc:
        raise AppError(
            message=f"Invalid {label} format; expected a valid UUID.",
            status_code=422,
            code=code,
        ) from exc


def _normalize_expert_row(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "title": row["title"],
        "organization": row["organization"],
        "specialization": row["specialization"],
        "regions": list(row.get("regions") or []),
        "languages": list(row.get("languages") or []),
        "verification_status": row.get("verification_status") or "pending",
        "verified_at": row.get("verified_at"),
        "bio": row.get("bio"),
    }


def _normalize_consultation_summary(
    row: Dict[str, Any], response_count: int = 0
) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "crop": row["crop"],
        "pest_or_problem": row["pest_or_problem"],
        "description": row["description"],
        "location": row["location"],
        "urgency": row.get("urgency") or "normal",
        "image_reference": row.get("image_reference"),
        "image_mime_type": row.get("image_mime_type"),
        "image_size_bytes": row.get("image_size_bytes"),
        "status": row.get("status") or "submitted",
        "assigned_expert_id": row.get("assigned_expert_id"),
        "response_count": response_count,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "cancelled_at": row.get("cancelled_at"),
    }


class ConsultationRepository(ABC):
    """Abstract persistence contract for verified experts and user consultation requests."""

    @abstractmethod
    async def list_verified_experts(self) -> List[Dict[str, Any]]:
        """Return active, explicitly verified experts (empty until onboarded)."""

    @abstractmethod
    async def list_consultations(self, user_id: str) -> List[Dict[str, Any]]:
        """List consultation requests belonging exclusively to the authenticated user."""

    @abstractmethod
    async def get_consultation(self, consultation_id: str, user_id: str) -> Dict[str, Any]:
        """Fetch detailed consultation request, responses, and optional assigned expert."""

    @abstractmethod
    async def create_consultation(
        self, *, user_id: str, data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Persist a new account-scoped consultation request with status='submitted'."""

    @abstractmethod
    async def cancel_consultation(
        self, *, consultation_id: str, user_id: str, reason: Optional[str] = None
    ) -> Dict[str, Any]:
        """Cancel an eligible owned consultation request."""


class SupabaseConsultationRepository(ConsultationRepository):
    """Supabase PostgreSQL implementation of ConsultationRepository."""

    def __init__(self, client: Client) -> None:
        self._client = client

    def _require_owned_consultation_sync(
        self, consultation_id: str, user_id: str
    ) -> Dict[str, Any]:
        req_uuid = _validate_uuid(consultation_id)
        try:
            resp = (
                self._client.table("consultation_requests")
                .select(
                    "id,user_id,conversation_id,assigned_expert_id,crop,pest_or_problem,"
                    "description,location,urgency,image_reference,image_mime_type,image_size_bytes,"
                    "status,status_note,cancelled_at,created_at,updated_at"
                )
                .eq("id", req_uuid)
                .limit(1)
                .execute()
            )
        except Exception as exc:
            logger.warning("Supabase consultation lookup failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is unavailable while loading consultation details.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        rows = resp.data or []
        if not rows:
            raise AppError(
                message="Consultation request not found.",
                status_code=404,
                code="consultation_not_found",
            )

        row = rows[0]
        if row.get("user_id") != user_id:
            raise AppError(
                message="You do not have permission to access this consultation request.",
                status_code=403,
                code="consultation_forbidden",
            )
        return row

    def _verify_owned_conversation_if_set_sync(
        self, conversation_id: Optional[str], user_id: str
    ) -> Optional[str]:
        if not conversation_id:
            return None
        conv_uuid = _validate_uuid(
            conversation_id, code="invalid_conversation_id", label="conversation_id"
        )
        try:
            resp = (
                self._client.table("conversations")
                .select("id,user_id")
                .eq("id", conv_uuid)
                .limit(1)
                .execute()
            )
        except Exception as exc:
            logger.warning("Supabase linked conversation check failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is unavailable while verifying linked conversation.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        rows = resp.data or []
        if not rows:
            raise AppError(
                message="Linked conversation not found.",
                status_code=404,
                code="conversation_not_found",
            )
        if rows[0].get("user_id") != user_id:
            raise AppError(
                message="You do not have permission to link another user's conversation.",
                status_code=403,
                code="conversation_forbidden",
            )
        return conv_uuid

    def _fetch_detail_extras_sync(
        self, row: Dict[str, Any]
    ) -> Dict[str, Any]:
        req_id = row["id"]
        try:
            resp_rows = (
                self._client.table("consultation_responses")
                .select(
                    "id,consultation_id,expert_id,responder_role,message,"
                    "is_official_guidance,created_at"
                )
                .eq("consultation_id", req_id)
                .order("created_at", desc=False)
                .execute()
            ).data or []

            expert_data: Optional[Dict[str, Any]] = None
            assigned_expert_id = row.get("assigned_expert_id")
            if assigned_expert_id:
                exp_resp = (
                    self._client.table("experts")
                    .select(
                        "id,full_name,title,organization,specialization,regions,"
                        "languages,verification_status,verified_at,is_active,bio"
                    )
                    .eq("id", assigned_expert_id)
                    .limit(1)
                    .execute()
                )
                if exp_resp.data:
                    exp_row = exp_resp.data[0]
                    if exp_row.get("verification_status") == "verified" and exp_row.get("is_active", True):
                        expert_data = _normalize_expert_row(exp_row)
        except Exception as exc:
            logger.warning("Supabase consultation extras lookup failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is unavailable while loading consultation responses.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        responses = []
        for entry in resp_rows:
            author_label = None
            if entry.get("responder_role") == "expert" and expert_data:
                author_label = expert_data["full_name"]
            elif entry.get("responder_role") == "grower":
                author_label = "Grower"
            elif entry.get("responder_role") == "system":
                author_label = "System Notice"
            responses.append(
                {
                    "id": entry["id"],
                    "consultation_id": entry["consultation_id"],
                    "expert_id": entry.get("expert_id"),
                    "responder_role": entry.get("responder_role") or "expert",
                    "author_label": author_label,
                    "message": entry["message"],
                    "is_official_guidance": bool(entry.get("is_official_guidance", False)),
                    "created_at": entry["created_at"],
                }
            )

        summary = _normalize_consultation_summary(row, response_count=len(responses))
        return {
            **summary,
            "conversation_id": row.get("conversation_id"),
            "status_note": row.get("status_note"),
            "assigned_expert": expert_data,
            "responses": responses,
        }

    def _list_verified_experts_sync(self) -> List[Dict[str, Any]]:
        try:
            resp = (
                self._client.table("experts")
                .select(
                    "id,full_name,title,organization,specialization,regions,"
                    "languages,verification_status,verified_at,is_active,bio"
                )
                .eq("verification_status", "verified")
                .eq("is_active", True)
                .order("created_at", desc=True)
                .limit(100)
                .execute()
            )
        except Exception as exc:
            logger.warning("Supabase list_verified_experts failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is unavailable while loading verified experts.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        return [
            _normalize_expert_row(row)
            for row in (resp.data or [])
            if row.get("verification_status") == "verified" and row.get("is_active", True)
        ]

    def _list_consultations_sync(self, user_id: str) -> List[Dict[str, Any]]:
        try:
            resp = (
                self._client.table("consultation_requests")
                .select(
                    "id,user_id,assigned_expert_id,crop,pest_or_problem,description,"
                    "location,urgency,image_reference,image_mime_type,image_size_bytes,"
                    "status,cancelled_at,created_at,updated_at"
                )
                .eq("user_id", user_id)
                .order("created_at", desc=True)
                .limit(100)
                .execute()
            )
            rows = resp.data or []
            if not rows:
                return []

            req_ids = [row["id"] for row in rows]
            resp_rows = (
                self._client.table("consultation_responses")
                .select("id,consultation_id")
                .in_("consultation_id", req_ids)
                .execute()
            ).data or []
        except Exception as exc:
            logger.warning("Supabase list_consultations failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service is unavailable while loading consultation history.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        counts: Dict[str, int] = {}
        for entry in resp_rows:
            cid = entry.get("consultation_id")
            if cid:
                counts[cid] = counts.get(cid, 0) + 1

        return [
            _normalize_consultation_summary(row, response_count=counts.get(row["id"], 0))
            for row in rows
            if row.get("user_id") == user_id
        ]

    def _create_consultation_sync(
        self, user_id: str, data: Dict[str, Any]
    ) -> Dict[str, Any]:
        conv_id = self._verify_owned_conversation_if_set_sync(
            data.get("conversation_id"), user_id
        )

        insert_payload: Dict[str, Any] = {
            "user_id": user_id,
            "conversation_id": conv_id,
            "assigned_expert_id": None,
            "crop": data["crop"],
            "pest_or_problem": data["pest_or_problem"],
            "description": data["description"],
            "location": data["location"],
            "urgency": data["urgency"],
            "image_reference": data.get("image_reference"),
            "image_mime_type": data.get("image_mime_type"),
            "image_size_bytes": data.get("image_size_bytes"),
            "status": "submitted",
            "status_note": "Submitted to your account queue; awaiting verified expert assignment.",
        }

        try:
            resp = (
                self._client.table("consultation_requests")
                .insert(insert_payload)
                .execute()
            )
            rows = resp.data or []
            if not rows:
                raise RuntimeError("Empty insert response from Supabase.")
            created = rows[0]
        except AppError:
            raise
        except PostgrestAPIError as exc:
            logger.warning("Supabase create_consultation PostgREST error: %s", exc.code)
            raise AppError(
                message="Database service could not save your consultation request.",
                status_code=503,
                code="database_unavailable",
            ) from exc
        except Exception as exc:
            logger.warning("Supabase create_consultation failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not save your consultation request.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        return self._fetch_detail_extras_sync(created)

    def _cancel_consultation_sync(
        self, consultation_id: str, user_id: str, reason: Optional[str] = None
    ) -> Dict[str, Any]:
        existing = self._require_owned_consultation_sync(consultation_id, user_id)
        if existing.get("status") not in CANCELLABLE_STATUSES:
            raise AppError(
                message=f"Consultation cannot be cancelled once its status is '{existing.get('status')}'.",
                status_code=409,
                code="consultation_not_cancellable",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        note = reason.strip() if reason and reason.strip() else "Cancelled by requester."
        update_payload = {
            "status": "cancelled",
            "cancelled_at": now_iso,
            "updated_at": now_iso,
            "status_note": note[:300],
        }

        try:
            resp = (
                self._client.table("consultation_requests")
                .update(update_payload)
                .eq("id", existing["id"])
                .eq("user_id", user_id)
                .execute()
            )
            rows = resp.data or []
            updated = rows[0] if rows else self._require_owned_consultation_sync(consultation_id, user_id)
        except AppError:
            raise
        except Exception as exc:
            logger.warning("Supabase cancel_consultation failed: %s", type(exc).__name__)
            raise AppError(
                message="Database service could not cancel this consultation request.",
                status_code=503,
                code="database_unavailable",
            ) from exc

        return self._fetch_detail_extras_sync(updated)

    async def list_verified_experts(self) -> List[Dict[str, Any]]:
        return await run_in_threadpool(self._list_verified_experts_sync)

    async def list_consultations(self, user_id: str) -> List[Dict[str, Any]]:
        return await run_in_threadpool(self._list_consultations_sync, user_id)

    async def get_consultation(self, consultation_id: str, user_id: str) -> Dict[str, Any]:
        row = await run_in_threadpool(self._require_owned_consultation_sync, consultation_id, user_id)
        return await run_in_threadpool(self._fetch_detail_extras_sync, row)

    async def create_consultation(
        self, *, user_id: str, data: Dict[str, Any]
    ) -> Dict[str, Any]:
        return await run_in_threadpool(self._create_consultation_sync, user_id, data)

    async def cancel_consultation(
        self, *, consultation_id: str, user_id: str, reason: Optional[str] = None
    ) -> Dict[str, Any]:
        return await run_in_threadpool(self._cancel_consultation_sync, consultation_id, user_id, reason)


class InMemoryConsultationRepository(ConsultationRepository):
    """In-memory development and test fallback for expert consultations."""

    def __init__(self) -> None:
        self._experts: Dict[str, Dict[str, Any]] = {}
        self._consultations: Dict[str, Dict[str, Any]] = {}
        self._responses: Dict[str, List[Dict[str, Any]]] = {}
        self._lock = Lock()

    def reset(self) -> None:
        with self._lock:
            self._experts.clear()
            self._consultations.clear()
            self._responses.clear()

    def _require_owned(self, consultation_id: str, user_id: str) -> Dict[str, Any]:
        req_uuid = _validate_uuid(consultation_id)
        row = self._consultations.get(req_uuid)
        if not row:
            raise AppError(
                message="Consultation request not found.",
                status_code=404,
                code="consultation_not_found",
            )
        if row.get("user_id") != user_id:
            raise AppError(
                message="You do not have permission to access this consultation request.",
                status_code=403,
                code="consultation_forbidden",
            )
        return row

    async def list_verified_experts(self) -> List[Dict[str, Any]]:
        with self._lock:
            verified = [
                _normalize_expert_row(exp)
                for exp in self._experts.values()
                if exp.get("verification_status") == "verified" and exp.get("is_active", True)
            ]
            return verified

    async def list_consultations(self, user_id: str) -> List[Dict[str, Any]]:
        with self._lock:
            owned = [
                dict(row)
                for row in self._consultations.values()
                if row.get("user_id") == user_id
            ]
            owned.sort(key=lambda r: r["created_at"], reverse=True)
            return [
                _normalize_consultation_summary(
                    row, response_count=len(self._responses.get(row["id"], []))
                )
                for row in owned
            ]

    async def get_consultation(self, consultation_id: str, user_id: str) -> Dict[str, Any]:
        with self._lock:
            row = self._require_owned(consultation_id, user_id)
            resps = [dict(r) for r in self._responses.get(row["id"], [])]
            expert_data = None
            assigned_id = row.get("assigned_expert_id")
            if assigned_id and assigned_id in self._experts:
                exp = self._experts[assigned_id]
                if exp.get("verification_status") == "verified" and exp.get("is_active", True):
                    expert_data = _normalize_expert_row(exp)
            summary = _normalize_consultation_summary(row, response_count=len(resps))
            return {
                **summary,
                "conversation_id": row.get("conversation_id"),
                "status_note": row.get("status_note"),
                "assigned_expert": expert_data,
                "responses": resps,
            }

    async def create_consultation(
        self, *, user_id: str, data: Dict[str, Any]
    ) -> Dict[str, Any]:
        conv_id = data.get("conversation_id")
        if conv_id:
            conv_id = _validate_uuid(
                conv_id, code="invalid_conversation_id", label="conversation_id"
            )
            # Validate ownership against in-memory conversation store when running locally
            from app.services.conversation_repository import in_memory_repository

            await in_memory_repository.get_conversation(
                conv_id, user_id, owner_type="user"
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        req_id = str(uuid.uuid4())
        record = {
            "id": req_id,
            "user_id": user_id,
            "conversation_id": conv_id,
            "assigned_expert_id": None,
            "crop": data["crop"],
            "pest_or_problem": data["pest_or_problem"],
            "description": data["description"],
            "location": data["location"],
            "urgency": data["urgency"],
            "image_reference": data.get("image_reference"),
            "image_mime_type": data.get("image_mime_type"),
            "image_size_bytes": data.get("image_size_bytes"),
            "status": "submitted",
            "status_note": "Submitted to your account queue; awaiting verified expert assignment.",
            "cancelled_at": None,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        with self._lock:
            self._consultations[req_id] = record
            self._responses[req_id] = []
        return await self.get_consultation(req_id, user_id)

    async def cancel_consultation(
        self, *, consultation_id: str, user_id: str, reason: Optional[str] = None
    ) -> Dict[str, Any]:
        with self._lock:
            row = self._require_owned(consultation_id, user_id)
            if row.get("status") not in CANCELLABLE_STATUSES:
                raise AppError(
                    message=f"Consultation cannot be cancelled once its status is '{row.get('status')}'.",
                    status_code=409,
                    code="consultation_not_cancellable",
                )
            now_iso = datetime.now(timezone.utc).isoformat()
            note = reason.strip() if reason and reason.strip() else "Cancelled by requester."
            row["status"] = "cancelled"
            row["cancelled_at"] = now_iso
            row["updated_at"] = now_iso
            row["status_note"] = note[:300]
        return await self.get_consultation(consultation_id, user_id)


in_memory_consultation_repository = InMemoryConsultationRepository()


def get_consultation_repository(
    settings: Optional[Settings] = None,
) -> ConsultationRepository:
    """Return Supabase consultation repository when configured, otherwise in-memory fallback."""
    cfg = settings or get_settings()
    if cfg.supabase_configured:
        client = get_supabase_client(cfg)
        if client is None:
            raise AppError(
                message="Supabase database is configured but could not be initialized.",
                status_code=503,
                code="database_unavailable",
            )
        return SupabaseConsultationRepository(client)
    return in_memory_consultation_repository
