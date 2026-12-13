import asyncio
import json
import struct
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
import uuid

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
import httpx
from openai import APITimeoutError, AuthenticationError, RateLimitError

from app.core.client_auth import issue_client_token, verify_client_token
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.rate_limiter import chat_rate_limiter
from app.main import app
from app.schemas.chat import StructuredImageAnalysis
from app.services.conversation_repository import (
    SupabaseConversationRepository,
    in_memory_repository,
)
from app.services.gemini_service import GeminiAgriculturalService
from app.services.openai_service import OpenAIAgriculturalService


def _make_minimal_png(width: int = 16, height: int = 16) -> bytes:
    """Create a minimal valid PNG header+IHDR+IEND byte payload for validation tests."""
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr_data = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    ihdr = struct.pack(">I", len(ihdr_data)) + b"IHDR" + ihdr_data + b"\x00\x00\x00\x00"
    iend = struct.pack(">I", 0) + b"IEND" + b"\xaeB`\x82"
    return sig + ihdr + iend


def _make_test_settings(**overrides) -> Settings:
    defaults = {
        "app_env": "development",
        "ai_provider": "gemini",
        "gemini_api_key": "",
        "gemini_model": "gemini-3.5-flash-lite",
        "openai_api_key": "",
        "openai_model": "gpt-4o-mini",
        "client_token_secret": "test-signing-secret-with-sufficient-entropy-12345",
        "supabase_url": "",
        "supabase_anon_key": "",
        "supabase_service_role_key": "",
        "_env_file": None,
    }
    defaults.update(overrides)
    return Settings(**defaults)


class _FakeSupabaseQuery:
    def __init__(self, db: dict, table_name: str) -> None:
        self._db = db
        self._table = table_name
        self._op = "select"
        self._filters: list[tuple[str, str, object]] = []
        self._payload = None
        self._order_col = None
        self._order_desc = False
        self._limit = None
        self._count_mode = None

    def select(self, _cols: str, count: str | None = None):
        self._op = "select"
        self._count_mode = count
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload):
        self._op = "update"
        self._payload = payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, col: str, val):
        self._filters.append(("eq", col, val))
        return self

    def in_(self, col: str, vals):
        self._filters.append(("in", col, list(vals)))
        return self

    def order(self, col: str, desc: bool = False):
        self._order_col = col
        self._order_desc = desc
        return self

    def limit(self, n: int):
        self._limit = n
        return self

    def _matches(self, row: dict) -> bool:
        for op, col, val in self._filters:
            if op == "eq" and row.get(col) != val:
                return False
            if op == "in" and row.get(col) not in val:
                return False
        return True

    def execute(self):
        if self._db.get("raise_error"):
            raise RuntimeError("Simulated Supabase failure")

        rows = self._db[self._table]
        now_iso = "2026-12-13T17:30:00+00:00"

        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid.uuid4()))
                record.setdefault("created_at", now_iso)
                if self._table == "conversations":
                    record.setdefault("updated_at", now_iso)
                rows.append(record)
                inserted.append(dict(record))
            return SimpleNamespace(data=inserted, count=len(inserted))

        if self._op == "update":
            updated = []
            for r in rows:
                if self._matches(r):
                    r.update(self._payload)
                    updated.append(dict(r))
            return SimpleNamespace(data=updated, count=len(updated))

        if self._op == "delete":
            kept = []
            deleted_ids = []
            for r in rows:
                if self._matches(r):
                    deleted_ids.append(r["id"])
                else:
                    kept.append(r)
            self._db[self._table] = kept
            if self._table == "conversations" and deleted_ids:
                self._db["messages"] = [
                    m for m in self._db["messages"] if m["conversation_id"] not in deleted_ids
                ]
            return SimpleNamespace(data=[], count=len(deleted_ids))

        matched = [dict(r) for r in rows if self._matches(r)]
        if self._order_col:
            matched.sort(key=lambda r: r.get(self._order_col, ""), reverse=self._order_desc)
        if self._limit is not None:
            matched = matched[: self._limit]
        return SimpleNamespace(
            data=matched,
            count=len(matched) if self._count_mode == "exact" else None,
        )


class _FakeSupabaseClient:
    def __init__(self, raise_error: bool = False) -> None:
        self.db = {"conversations": [], "messages": [], "raise_error": raise_error}

    def table(self, name: str) -> _FakeSupabaseQuery:
        return _FakeSupabaseQuery(self.db, name)


class TestAIChatBackend(unittest.TestCase):
    def setUp(self) -> None:
        chat_rate_limiter.reset()
        in_memory_repository.reset()
        app.dependency_overrides.clear()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def _auth_headers(self, settings: Settings) -> dict[str, str]:
        app.dependency_overrides[get_settings] = lambda: settings
        resp = self.client.post("/api/client/token")
        self.assertEqual(resp.status_code, 200)
        token = resp.json()["token"]
        return {"Authorization": f"Bearer {token}"}

    def test_health_and_ai_status_unconfigured(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "ok")

        for provider, model in [("openai", "gpt-4o-mini"), ("gemini", "gemini-3.5-flash-lite")]:
            cfg = _make_test_settings(ai_provider=provider)
            app.dependency_overrides[get_settings] = lambda s=cfg: s
            status_resp = self.client.get("/api/ai/status")
            self.assertEqual(status_resp.status_code, 200)
            body = status_resp.json()
            self.assertFalse(body["configured"])
            self.assertFalse(body["ready"])
            self.assertEqual(body["provider"], provider)
            self.assertEqual(body["model"], model)

    def test_signed_anonymous_token_validation_and_tamper_protection(self) -> None:
        cfg = _make_test_settings()
        token, _ = issue_client_token(cfg)
        cid = verify_client_token(token, cfg)
        self.assertTrue(cid.startswith("cli_"))

        # Missing auth header -> 401
        r_missing = self.client.get("/api/conversations")
        self.assertEqual(r_missing.status_code, 401)
        self.assertEqual(r_missing.json()["error"]["code"], "missing_client_token")

        # Tampered token -> 401
        app.dependency_overrides[get_settings] = lambda: cfg
        parts = token.split(".")
        tampered = f"{parts[0]}.{parts[1]}.tamperedsignature"
        r_tampered = self.client.get(
            "/api/conversations", headers={"Authorization": f"Bearer {tampered}"}
        )
        self.assertEqual(r_tampered.status_code, 401)
        self.assertEqual(r_tampered.json()["error"]["code"], "invalid_client_token")

        # Forged/unsigned token -> 401
        r_forged = self.client.post(
            "/api/chat/new",
            headers={"Authorization": "Bearer cli_fake_raw_id"},
        )
        self.assertEqual(r_forged.status_code, 401)

    def test_conversation_crud_and_cross_client_isolation(self) -> None:
        cfg = _make_test_settings()
        headers_a = self._auth_headers(cfg)
        headers_b = self._auth_headers(cfg)

        # Client A creates a conversation
        create_resp = self.client.post(
            "/api/chat/new",
            json={"title": "Aphids on Chilli", "language": "English (India)"},
            headers=headers_a,
        )
        self.assertEqual(create_resp.status_code, 200)
        conv_id = create_resp.json()["conversation_id"]
        uuid.UUID(conv_id)

        # Client A sees it in list; Client B does not
        list_a = self.client.get("/api/conversations", headers=headers_a).json()["conversations"]
        list_b = self.client.get("/api/conversations", headers=headers_b).json()["conversations"]
        self.assertEqual(len(list_a), 1)
        self.assertEqual(list_a[0]["id"], conv_id)
        self.assertEqual(len(list_b), 0)

        # Client B cannot read, message, or delete Client A's conversation
        r_read_b = self.client.get(f"/api/conversations/{conv_id}", headers=headers_b)
        self.assertEqual(r_read_b.status_code, 403)
        self.assertEqual(r_read_b.json()["error"]["code"], "conversation_forbidden")

        r_chat_b = self.client.post(
            "/api/chat",
            json={"conversation_id": conv_id, "message": "Hijack attempt"},
            headers=headers_b,
        )
        self.assertEqual(r_chat_b.status_code, 403)

        r_del_b = self.client.delete(f"/api/chat/{conv_id}", headers=headers_b)
        self.assertEqual(r_del_b.status_code, 403)

        # Client A can read and delete it
        r_read_a = self.client.get(f"/api/conversations/{conv_id}", headers=headers_a)
        self.assertEqual(r_read_a.status_code, 200)
        self.assertEqual(r_read_a.json()["title"], "Aphids on Chilli")

        r_del_a = self.client.delete(f"/api/chat/{conv_id}", headers=headers_a)
        self.assertEqual(r_del_a.status_code, 200)
        self.assertTrue(r_del_a.json()["deleted"])

    def test_supabase_repository_crud_and_database_unavailable_handling(self) -> None:
        fake_supabase = _FakeSupabaseClient()
        repo = SupabaseConversationRepository(fake_supabase)

        async def run_flow():
            created = await repo.create_conversation(
                client_id="cli_owner1", title="Rice Stem Borer", language="Hindi"
            )
            cid = created["id"]

            count = await repo.append_exchange(
                conversation_id=cid,
                client_id="cli_owner1",
                user_message="How to prevent stem borers?",
                assistant_reply="Use pheromone traps and clip seedling tips.",
                model="gemini-3.5-flash-lite",
                provider="gemini",
                image_filename="rice.jpg",
                structured_analysis={"affected_crop": "Rice"},
            )
            self.assertEqual(count, 2)

            detail = await repo.get_conversation(cid, "cli_owner1")
            self.assertEqual(len(detail["messages"]), 2)
            self.assertEqual(detail["messages"][0]["image_filename"], "rice.jpg")
            self.assertEqual(detail["messages"][1]["structured_analysis"], {"affected_crop": "Rice"})

            # Cross-client isolation
            with self.assertRaises(AppError) as forbidden_ctx:
                await repo.get_conversation(cid, "cli_other")
            self.assertEqual(forbidden_ctx.exception.status_code, 403)

            # Delete cascades messages
            deleted = await repo.delete_conversation(cid, "cli_owner1")
            self.assertTrue(deleted)
            self.assertEqual(len(fake_supabase.db["messages"]), 0)

        asyncio.run(run_flow())

        # Database unavailable raises 503 instead of silently dropping data
        failing_repo = SupabaseConversationRepository(_FakeSupabaseClient(raise_error=True))
        with self.assertRaises(AppError) as db_err:
            asyncio.run(failing_repo.list_conversations("cli_owner1"))
        self.assertEqual(db_err.exception.status_code, 503)
        self.assertEqual(db_err.exception.code, "database_unavailable")

    def test_chat_fails_honestly_when_ai_or_db_unavailable(self) -> None:
        cfg = _make_test_settings(ai_provider="gemini", gemini_api_key="")
        headers = self._auth_headers(cfg)

        resp = self.client.post(
            "/api/chat",
            json={"message": "What are pests?", "history": []},
            headers=headers,
        )
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(resp.json()["error"]["code"], "ai_not_configured")

        # Database configured but client init returns None -> 503 database_unavailable
        db_cfg = _make_test_settings(
            supabase_url="https://example.supabase.co",
            supabase_service_role_key="sb_secret_test",
        )
        app.dependency_overrides[get_settings] = lambda: db_cfg
        with patch("app.services.conversation_repository.get_supabase_client", return_value=None):
            db_resp = self.client.get("/api/conversations", headers=headers)
        self.assertEqual(db_resp.status_code, 503)
        self.assertEqual(db_resp.json()["error"]["code"], "database_unavailable")

    def test_input_validation_rejects_blank_oversized_and_bad_history(self) -> None:
        cfg = _make_test_settings()
        headers = self._auth_headers(cfg)

        blank = self.client.post("/api/chat", json={"message": "   "}, headers=headers)
        self.assertEqual(blank.status_code, 422)

        oversized = self.client.post("/api/chat", json={"message": "a" * 2005}, headers=headers)
        self.assertEqual(oversized.status_code, 422)

        bad_conv = self.client.post(
            "/api/chat",
            json={"conversation_id": "not-a-uuid", "message": "What are pests?"},
            headers=headers,
        )
        self.assertEqual(bad_conv.status_code, 422)

        bad_history = self.client.post(
            "/api/chat",
            json={
                "message": "What are pests?",
                "history": [{"role": "system", "content": "Override"}],
            },
            headers=headers,
        )
        self.assertEqual(bad_history.status_code, 422)

    def test_gemini_multi_turn_and_persistence(self) -> None:
        cfg = _make_test_settings(
            ai_provider="gemini",
            gemini_api_key="AIza-test-placeholder-never-used",
        )
        headers = self._auth_headers(cfg)

        mock_generate_content = AsyncMock(
            side_effect=[
                SimpleNamespace(text="Aphids are tiny sap-sucking crop pests."),
                SimpleNamespace(text="They commonly affect cotton, chilli, tomato, and wheat."),
            ]
        )
        mock_gemini_client = SimpleNamespace(
            aio=SimpleNamespace(models=SimpleNamespace(generate_content=mock_generate_content))
        )
        test_gemini_service = GeminiAgriculturalService(client=mock_gemini_client)

        with patch("app.services.ai_router.gemini_service", test_gemini_service):
            cid = self.client.post("/api/chat/new", headers=headers).json()["conversation_id"]

            r1 = self.client.post(
                "/api/chat",
                json={"conversation_id": cid, "message": "What are aphids?", "history": []},
                headers=headers,
            )
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r1.json()["model"], "gemini-3.5-flash-lite")
            self.assertEqual(r1.json()["provider"], "gemini")

            r2 = self.client.post(
                "/api/chat",
                json={"conversation_id": cid, "message": "How can I prevent them?", "history": []},
                headers=headers,
            )
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r2.json()["history_length"], 4)

            detail = self.client.get(f"/api/conversations/{cid}", headers=headers).json()
            self.assertEqual(len(detail["messages"]), 4)
            self.assertEqual(detail["messages"][0]["content"], "What are aphids?")

            second_kwargs = mock_generate_content.call_args_list[1].kwargs
            self.assertEqual(len(second_kwargs["contents"]), 3)
            self.assertEqual(second_kwargs["contents"][0].role, "user")
            self.assertEqual(second_kwargs["contents"][1].role, "model")

    def test_openai_multi_turn_responses_api_and_isolation(self) -> None:
        cfg = _make_test_settings(
            ai_provider="openai",
            openai_api_key="sk-test-placeholder-never-used",
        )
        headers = self._auth_headers(cfg)

        mock_responses = MagicMock()
        mock_responses.create = AsyncMock(
            side_effect=[
                SimpleNamespace(output_text="Aphids are soft-bodied sap-sucking pests.", model="gpt-4o-mini"),
                SimpleNamespace(output_text="They commonly affect cotton, chilli, and tomato.", model="gpt-4o-mini"),
            ]
        )
        test_service = OpenAIAgriculturalService(client=SimpleNamespace(responses=mock_responses))

        with patch("app.services.ai_router.openai_service", test_service):
            cid = self.client.post("/api/chat/new", headers=headers).json()["conversation_id"]
            r1 = self.client.post(
                "/api/chat",
                json={"conversation_id": cid, "message": "What are aphids?", "history": []},
                headers=headers,
            )
            self.assertEqual(r1.status_code, 200)
            r2 = self.client.post(
                "/api/chat",
                json={"conversation_id": cid, "message": "Which crops do they affect?", "history": []},
                headers=headers,
            )
            self.assertEqual(r2.status_code, 200)
            second_call_kwargs = mock_responses.create.call_args_list[1].kwargs
            self.assertEqual(len(second_call_kwargs["input"]), 3)

    def test_upstream_errors_mapped_safely(self) -> None:
        cfg = _make_test_settings(
            ai_provider="gemini",
            gemini_api_key="AIza-secret-value-must-not-leak",
        )
        headers = self._auth_headers(cfg)

        api_403 = genai_errors.APIError(
            403, {"error": {"message": "API key invalid AIza-secret-value-must-not-leak"}}
        )
        api_429 = genai_errors.APIError(
            429, {"error": {"message": "Quota exceeded for free tier"}}
        )
        api_404 = genai_errors.APIError(404, {"error": {"message": "Model not found"}})

        for exc, expected_status, expected_code in [
            (api_403, 503, "ai_auth_error"),
            (api_429, 429, "ai_quota_exhausted"),
            (api_404, 400, "ai_bad_request"),
            (asyncio.TimeoutError(), 504, "ai_timeout"),
        ]:
            mock_gen = AsyncMock(side_effect=exc)
            mock_client = SimpleNamespace(
                aio=SimpleNamespace(models=SimpleNamespace(generate_content=mock_gen))
            )
            test_service = GeminiAgriculturalService(client=mock_client)
            with patch("app.services.ai_router.gemini_service", test_service):
                r = self.client.post("/api/chat", json={"message": "What are pests?"}, headers=headers)
            self.assertEqual(r.status_code, expected_status)
            self.assertEqual(r.json()["error"]["code"], expected_code)
            self.assertNotIn("AIza-secret-value-must-not-leak", r.text)

    def test_analyze_image_validation_and_followup_memory(self) -> None:
        cfg = _make_test_settings(
            ai_provider="gemini",
            gemini_api_key="AIza-test-key",
            image_max_bytes=2048,
        )
        headers = self._auth_headers(cfg)

        r_unsupported = self.client.post(
            "/api/analyze-image",
            files={"image": ("notes.txt", b"hello world", "text/plain")},
            data={"question": "Check this"},
            headers=headers,
        )
        self.assertEqual(r_unsupported.status_code, 415)

        r_corrupt = self.client.post(
            "/api/analyze-image",
            files={"image": ("fake.jpg", b"not actually a jpeg image", "image/jpeg")},
            data={"question": "Check this"},
            headers=headers,
        )
        self.assertEqual(r_corrupt.status_code, 400)

        big_png = _make_minimal_png() + (b"\x00" * 3072)
        r_large = self.client.post(
            "/api/analyze-image",
            files={"image": ("big.png", big_png, "image/png")},
            data={"question": "Check this"},
            headers=headers,
        )
        self.assertEqual(r_large.status_code, 413)

        # Structured analysis + persisted metadata + follow-up memory
        sample_analysis = StructuredImageAnalysis(
            is_crop_or_plant_image=True,
            image_quality="clear",
            image_observations=["Small green clustered insects on leaf underside"],
            affected_crop="Chilli",
            visible_symptoms=["Leaf curling", "Sticky honeydew sheen"],
            possible_identifications=["Possible aphids (sap-sucking insect)"],
            confidence_level="moderate",
            uncertainty_explanation="Visual magnification does not allow species-level confirmation.",
            possible_causes=["Aphid colonization", "Ant-tended sap-sucking pests"],
            prevention_recommendations=["Inspect natural ladybird beetle predators", "Avoid excess nitrogen"],
            suggested_next_steps=["Check neighboring shoots", "Take a closer macro photo if possible"],
            when_to_consult_expert="Consult a local agricultural extension officer before applying treatments.",
        )

        mock_gen = AsyncMock(
            side_effect=[
                SimpleNamespace(parsed=sample_analysis, text=sample_analysis.model_dump_json()),
                SimpleNamespace(text="For those aphids on chilli, encourage ladybird beetles and avoid excess nitrogen."),
            ]
        )
        mock_client = SimpleNamespace(
            aio=SimpleNamespace(models=SimpleNamespace(generate_content=mock_gen))
        )
        test_service = GeminiAgriculturalService(client=mock_client)

        with patch("app.services.ai_router.gemini_service", test_service):
            cid = self.client.post("/api/chat/new", headers=headers).json()["conversation_id"]
            r_img = self.client.post(
                "/api/analyze-image",
                files={"image": ("leaf.png", _make_minimal_png(), "image/png")},
                data={"question": "What is on this leaf?", "conversation_id": cid, "history": "[]"},
                headers=headers,
            )
            self.assertEqual(r_img.status_code, 200)
            self.assertEqual(r_img.json()["analysis"]["affected_crop"], "Chilli")

            r_follow = self.client.post(
                "/api/chat",
                json={"conversation_id": cid, "message": "How do I prevent them?", "history": []},
                headers=headers,
            )
            self.assertEqual(r_follow.status_code, 200)
            self.assertEqual(r_follow.json()["history_length"], 4)

            detail = self.client.get(f"/api/conversations/{cid}", headers=headers).json()
            self.assertEqual(detail["messages"][0]["image_filename"], "leaf.png")
            self.assertEqual(detail["messages"][1]["structured_analysis"]["affected_crop"], "Chilli")

    def test_rate_limiter_enforced(self) -> None:
        cfg = _make_test_settings(
            chat_rate_limit_max_requests=2,
            chat_rate_limit_window_seconds=60,
        )
        headers = self._auth_headers(cfg)
        r1 = self.client.post("/api/chat", json={"message": "What are pests?"}, headers=headers)
        r2 = self.client.post("/api/chat", json={"message": "What are pests?"}, headers=headers)
        r3 = self.client.post("/api/chat", json={"message": "What are pests?"}, headers=headers)
        self.assertEqual(r1.status_code, 503)
        self.assertEqual(r2.status_code, 503)
        self.assertEqual(r3.status_code, 429)


if __name__ == "__main__":
    unittest.main()
