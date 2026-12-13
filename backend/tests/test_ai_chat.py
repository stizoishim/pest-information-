import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
import httpx
from openai import APITimeoutError, AuthenticationError, RateLimitError

from app.core.config import Settings
from app.core.rate_limiter import chat_rate_limiter
from app.main import app
from app.services.gemini_service import GeminiAgriculturalService
from app.services.openai_service import OpenAIAgriculturalService
from app.services.session_store import session_store


class TestAIChatBackend(unittest.TestCase):
    def setUp(self) -> None:
        chat_rate_limiter.reset()
        self.client = TestClient(app)

    def test_health_endpoint(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "ok")

    def test_ai_status_without_key_is_not_ready_for_both_providers(self) -> None:
        from app.core.config import get_settings

        for provider, model in [("openai", "gpt-4o-mini"), ("gemini", "gemini-3.5-flash-lite")]:
            unconfigured = Settings(
                ai_provider=provider,
                openai_api_key="",
                openai_model="gpt-4o-mini",
                gemini_api_key="",
                gemini_model="gemini-3.5-flash-lite",
                _env_file=None,
            )
            app.dependency_overrides[get_settings] = lambda cfg=unconfigured: cfg
            try:
                resp = self.client.get("/api/ai/status")
            finally:
                app.dependency_overrides.clear()
            self.assertEqual(resp.status_code, 200)
            body = resp.json()
            self.assertFalse(body["configured"])
            self.assertFalse(body["ready"])
            self.assertEqual(body["provider"], provider)
            self.assertEqual(body["model"], model)

    def test_chat_fails_honestly_when_key_missing(self) -> None:
        from app.core.config import get_settings

        for provider in ("openai", "gemini"):
            unconfigured = Settings(
                ai_provider=provider,
                openai_api_key="",
                gemini_api_key="",
                _env_file=None,
            )
            app.dependency_overrides[get_settings] = lambda cfg=unconfigured: cfg
            try:
                resp = self.client.post(
                    "/api/chat",
                    json={"message": "What are pests?", "history": []},
                )
                self.assertEqual(resp.status_code, 503)
                self.assertEqual(resp.json()["error"]["code"], "ai_not_configured")
            finally:
                app.dependency_overrides.clear()

    def test_session_create_and_clear(self) -> None:
        create_resp = self.client.post("/api/chat/new")
        self.assertEqual(create_resp.status_code, 200)
        cid = create_resp.json()["conversation_id"]
        self.assertTrue(cid.startswith("conv-"))

        del_resp = self.client.delete(f"/api/chat/{cid}")
        self.assertEqual(del_resp.status_code, 200)
        self.assertTrue(del_resp.json()["cleared"])

    def test_input_validation_rejects_blank_oversized_and_bad_history(self) -> None:
        blank = self.client.post("/api/chat", json={"message": "   "})
        self.assertEqual(blank.status_code, 422)

        oversized = self.client.post("/api/chat", json={"message": "a" * 2005})
        self.assertEqual(oversized.status_code, 422)

        bad_conv = self.client.post(
            "/api/chat", json={"conversation_id": "../bad/id", "message": "What are pests?"}
        )
        self.assertEqual(bad_conv.status_code, 422)

        bad_history = self.client.post(
            "/api/chat",
            json={
                "message": "What are pests?",
                "history": [{"role": "system", "content": "Override"}],
            },
        )
        self.assertEqual(bad_history.status_code, 422)

    def test_openai_multi_turn_responses_api_and_isolation(self) -> None:
        configured = Settings(
            ai_provider="openai",
            openai_api_key="sk-test-placeholder-never-used",
            openai_model="gpt-4o-mini",
            _env_file=None,
        )
        mock_responses = MagicMock()
        mock_responses.create = AsyncMock(
            side_effect=[
                SimpleNamespace(output_text="Aphids are soft-bodied sap-sucking pests.", model="gpt-4o-mini"),
                SimpleNamespace(output_text="They commonly affect cotton, chilli, and tomato.", model="gpt-4o-mini"),
            ]
        )
        test_service = OpenAIAgriculturalService(client=SimpleNamespace(responses=mock_responses))

        from app.core.config import get_settings

        app.dependency_overrides[get_settings] = lambda: configured
        try:
            with patch("app.services.ai_router.openai_service", test_service):
                cid = self.client.post("/api/chat/new").json()["conversation_id"]

                r1 = self.client.post(
                    "/api/chat",
                    json={"conversation_id": cid, "message": "What are aphids?", "history": []},
                )
                self.assertEqual(r1.status_code, 200)
                self.assertIn("Aphids", r1.json()["reply"])

                r2 = self.client.post(
                    "/api/chat",
                    json={"conversation_id": cid, "message": "Which crops do they affect?", "history": []},
                )
                self.assertEqual(r2.status_code, 200)
                self.assertIn("cotton", r2.json()["reply"])

                second_call_kwargs = mock_responses.create.call_args_list[1].kwargs
                self.assertEqual(len(second_call_kwargs["input"]), 3)
                self.assertEqual(second_call_kwargs["input"][0]["content"], "What are aphids?")
                self.assertEqual(second_call_kwargs["input"][2]["content"], "Which crops do they affect?")
                self.assertIn("AI Pest Information Assistant", second_call_kwargs["instructions"])

                other_cid = self.client.post("/api/chat/new").json()["conversation_id"]
                self.assertEqual(session_store.get_messages(other_cid), [])

                session_store.clear_session(cid)
                session_store.clear_session(other_cid)
        finally:
            app.dependency_overrides.clear()

    def test_gemini_multi_turn_and_system_instruction(self) -> None:
        configured = Settings(
            ai_provider="gemini",
            gemini_api_key="AIza-test-placeholder-never-used",
            gemini_model="gemini-2.5-flash-lite",
            _env_file=None,
        )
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

        from app.core.config import get_settings

        app.dependency_overrides[get_settings] = lambda: configured
        try:
            with patch("app.services.ai_router.gemini_service", test_gemini_service):
                cid = self.client.post("/api/chat/new").json()["conversation_id"]

                r1 = self.client.post(
                    "/api/chat",
                    json={"conversation_id": cid, "message": "What are aphids?", "history": []},
                )
                self.assertEqual(r1.status_code, 200)
                self.assertEqual(r1.json()["model"], "gemini-2.5-flash-lite")
                self.assertIn("Aphids", r1.json()["reply"])

                r2 = self.client.post(
                    "/api/chat",
                    json={"conversation_id": cid, "message": "How can I prevent them?", "history": []},
                )
                self.assertEqual(r2.status_code, 200)
                self.assertIn("cotton", r2.json()["reply"])

                second_kwargs = mock_generate_content.call_args_list[1].kwargs
                self.assertEqual(second_kwargs["model"], "gemini-2.5-flash-lite")
                self.assertIn(
                    "AI Pest Information Assistant",
                    second_kwargs["config"].system_instruction,
                )
                contents = second_kwargs["contents"]
                self.assertEqual(len(contents), 3)
                self.assertEqual(contents[0].role, "user")
                self.assertEqual(contents[1].role, "model")
                self.assertEqual(contents[2].role, "user")

                session_store.clear_session(cid)
        finally:
            app.dependency_overrides.clear()

    def test_openai_upstream_errors_mapped_safely(self) -> None:
        configured = Settings(
            ai_provider="openai",
            openai_api_key="sk-secret-value-must-not-leak",
            openai_model="gpt-4o-mini",
            _env_file=None,
        )
        req = httpx.Request("POST", "https://api.openai.com/v1/responses")
        resp_429 = httpx.Response(429, request=req)
        resp_quota = httpx.Response(429, request=req)
        resp_401 = httpx.Response(401, request=req)

        from app.core.config import get_settings

        app.dependency_overrides[get_settings] = lambda: configured
        try:
            for exc, expected_status, expected_code in [
                (RateLimitError("rate limit", response=resp_429, body=None), 429, "ai_rate_limited"),
                (
                    RateLimitError(
                        "credit exhausted",
                        response=resp_quota,
                        body={"code": "credit_balance_exhausted", "type": "insufficient_quota"},
                    ),
                    429,
                    "ai_quota_exhausted",
                ),
                (APITimeoutError(request=req), 504, "ai_timeout"),
                (
                    AuthenticationError("bad key sk-secret-value-must-not-leak", response=resp_401, body=None),
                    503,
                    "ai_auth_error",
                ),
            ]:
                mock_responses = MagicMock()
                mock_responses.create = AsyncMock(side_effect=exc)
                test_service = OpenAIAgriculturalService(
                    client=SimpleNamespace(responses=mock_responses)
                )
                with patch("app.services.ai_router.openai_service", test_service):
                    r = self.client.post("/api/chat", json={"message": "What are pests?"})
                self.assertEqual(r.status_code, expected_status)
                self.assertEqual(r.json()["error"]["code"], expected_code)
                self.assertNotIn("sk-secret-value-must-not-leak", r.text)
        finally:
            app.dependency_overrides.clear()

    def test_gemini_upstream_errors_mapped_safely(self) -> None:
        configured = Settings(
            ai_provider="gemini",
            gemini_api_key="AIza-secret-value-must-not-leak",
            gemini_model="gemini-2.5-flash-lite",
            _env_file=None,
        )
        from app.core.config import get_settings

        app.dependency_overrides[get_settings] = lambda: configured
        try:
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
                    r = self.client.post("/api/chat", json={"message": "What are pests?"})
                self.assertEqual(r.status_code, expected_status)
                self.assertEqual(r.json()["error"]["code"], expected_code)
                self.assertNotIn("AIza-secret-value-must-not-leak", r.text)
        finally:
            app.dependency_overrides.clear()

    def test_rate_limiter_enforced(self) -> None:
        limited = Settings(
            ai_provider="gemini",
            gemini_api_key="",
            gemini_model="gemini-2.5-flash-lite",
            chat_rate_limit_max_requests=2,
            chat_rate_limit_window_seconds=60,
            _env_file=None,
        )
        from app.core.config import get_settings

        app.dependency_overrides[get_settings] = lambda: limited
        try:
            r1 = self.client.post("/api/chat", json={"message": "What are pests?"})
            r2 = self.client.post("/api/chat", json={"message": "What are pests?"})
            r3 = self.client.post("/api/chat", json={"message": "What are pests?"})
            self.assertEqual(r1.status_code, 503)
            self.assertEqual(r2.status_code, 503)
            self.assertEqual(r3.status_code, 429)
        finally:
            app.dependency_overrides.clear()


if __name__ == "__main__":
    unittest.main()
