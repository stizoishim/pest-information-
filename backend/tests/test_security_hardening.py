import os
from pathlib import Path
import struct
import sys
import types
import unittest
from unittest.mock import patch

from fastapi import UploadFile
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import BACKEND_DIR, DEFAULT_ENV_FILE, Settings, get_settings
from app.core.exceptions import AppError
from app.core.rate_limiter import SlidingWindowRateLimiter, chat_rate_limiter, resolve_client_ip
from app.main import create_app
from app.utils.image_validator import read_and_validate_upload


def _make_minimal_png(width: int = 16, height: int = 16) -> bytes:
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr_data = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    ihdr = struct.pack(">I", len(ihdr_data)) + b"IHDR" + ihdr_data + b"\x00\x00\x00\x00"
    iend = struct.pack(">I", 0) + b"IEND" + b"\xaeB`\x82"
    return sig + ihdr + iend


def _make_prod_settings(**overrides) -> Settings:
    defaults = {
        "_env_file": None,
        "app_env": "production",
        "cors_origins_raw": "https://cropcare.example.com",
        "frontend_url": "",
        "ai_provider": "gemini",
        "gemini_api_key": "AIzaSyTestProdKeyOnlyForUnitTests",
        "gemini_model": "gemini-3.5-flash-lite",
        "client_token_secret": "prod-signing-secret-with-at-least-32-chars",
        "supabase_url": "https://exampleproject.supabase.co",
        "supabase_service_role_key": "service-role-test-key",
    }
    defaults.update(overrides)
    return Settings(**defaults)


class _CloseTrackingUploadFile:
    """Async UploadFile stub tracking chunk reads and verifying close() cleanup."""

    def __init__(self, filename: str, content_type: str, data: bytes) -> None:
        self.filename = filename
        self.content_type = content_type
        self._data = data
        self._offset = 0
        self.closed = False
        self.read_calls = 0

    async def read(self, size: int = -1) -> bytes:
        self.read_calls += 1
        if self._offset >= len(self._data):
            return b""
        if size is None or size < 0:
            chunk = self._data[self._offset :]
            self._offset = len(self._data)
            return chunk
        chunk = self._data[self._offset : self._offset + size]
        self._offset += len(chunk)
        return chunk

    async def close(self) -> None:
        self.closed = True


class TestSecurityHardening(unittest.TestCase):
    def setUp(self) -> None:
        chat_rate_limiter.reset()

    def test_cors_allows_configured_origin_and_restricts_methods_headers(self) -> None:
        prod_settings = _make_prod_settings(
            cors_origins_raw="https://cropcare.example.com",
            frontend_url="https://alt.example.com",
        )
        self.assertEqual(
            prod_settings.cors_origins,
            ["https://cropcare.example.com", "https://alt.example.com"],
        )

        # Wildcard CORS must be rejected
        with self.assertRaises(ValueError):
            Settings(_env_file=None, cors_origins_raw="*")

        app = create_app(prod_settings)
        client = TestClient(app)

        # Allowed origin preflight
        r_ok = client.options(
            "/api/health",
            headers={
                "Origin": "https://cropcare.example.com",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Authorization, Content-Type",
            },
        )
        self.assertEqual(r_ok.status_code, 200)
        self.assertEqual(
            r_ok.headers.get("access-control-allow-origin"),
            "https://cropcare.example.com",
        )
        self.assertNotIn("access-control-allow-credentials", r_ok.headers)
        allowed_methods = r_ok.headers.get("access-control-allow-methods", "")
        self.assertNotIn("PUT", allowed_methods)
        self.assertNotIn("PATCH", allowed_methods)
        self.assertIn("DELETE", allowed_methods)

        # Disallowed origin must not receive allow-origin
        r_bad = client.get(
            "/api/health",
            headers={"Origin": "https://evil.example.net"},
        )
        self.assertEqual(r_bad.status_code, 200)
        self.assertIsNone(r_bad.headers.get("access-control-allow-origin"))

    def test_security_headers_and_docs_disabled_in_production(self) -> None:
        dev_settings = _make_prod_settings(app_env="development")
        dev_client = TestClient(create_app(dev_settings))
        self.assertEqual(dev_client.get("/docs").status_code, 200)
        self.assertEqual(dev_client.get("/redoc").status_code, 200)
        self.assertEqual(dev_client.get("/openapi.json").status_code, 200)

        prod_settings = _make_prod_settings(app_env="production")
        prod_client = TestClient(create_app(prod_settings))
        self.assertEqual(prod_client.get("/docs").status_code, 404)
        self.assertEqual(prod_client.get("/redoc").status_code, 404)
        self.assertEqual(prod_client.get("/openapi.json").status_code, 404)

        r_health = prod_client.get("/api/health")
        self.assertEqual(r_health.status_code, 200)
        self.assertEqual(r_health.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(r_health.headers.get("x-frame-options"), "DENY")
        self.assertEqual(
            r_health.headers.get("referrer-policy"),
            "strict-origin-when-cross-origin",
        )
        self.assertEqual(r_health.headers.get("cache-control"), "no-store")

    def test_production_configuration_fails_safely_when_incomplete_or_insecure(self) -> None:
        with self.assertRaises(ValueError) as ctx1:
            create_app(_make_prod_settings(client_token_secret="short"))
        self.assertIn("CLIENT_TOKEN_SECRET", str(ctx1.exception))

        with self.assertRaises(ValueError) as ctx2:
            create_app(_make_prod_settings(gemini_api_key=""))
        self.assertIn("GEMINI_API_KEY", str(ctx2.exception))

        with self.assertRaises(ValueError) as ctx3:
            create_app(_make_prod_settings(supabase_service_role_key=""))
        self.assertIn("SUPABASE_SERVICE_ROLE_KEY", str(ctx3.exception))

        with self.assertRaises(ValueError) as ctx4:
            create_app(_make_prod_settings(cors_origins_raw="http://insecure.example.com"))
        self.assertIn("https://", str(ctx4.exception))

    def test_backend_env_path_independent_of_cwd(self) -> None:
        self.assertEqual(DEFAULT_ENV_FILE, BACKEND_DIR / ".env")
        orig_cwd = os.getcwd()
        try:
            os.chdir(str(BACKEND_DIR.parent))
            self.assertEqual(Path(Settings.model_config["env_file"]), DEFAULT_ENV_FILE)
        finally:
            os.chdir(orig_cwd)

    def test_streaming_upload_limit_and_invalid_image_content_cleanup(self) -> None:
        import asyncio

        # 1. Oversized upload aborts mid-stream without buffering the whole payload & closes upload
        huge_fake_stream = _make_minimal_png() + (b"\x00" * (256 * 1024))
        upload = _CloseTrackingUploadFile("huge.png", "image/png", huge_fake_stream)
        with self.assertRaises(AppError) as ctx_big:
            asyncio.run(read_and_validate_upload(image=upload, max_bytes=2048))
        self.assertEqual(ctx_big.exception.status_code, 413)
        self.assertTrue(upload.closed)
        self.assertEqual(upload.read_calls, 1)  # Stopped after single 64KB chunk

        # 2. Early Content-Length ceiling rejects before reading a single byte
        upload_hdr = _CloseTrackingUploadFile("huge.png", "image/png", _make_minimal_png())
        with self.assertRaises(AppError) as ctx_hdr:
            asyncio.run(
                read_and_validate_upload(
                    image=upload_hdr,
                    max_bytes=2048,
                    content_length_header="9000000",
                )
            )
        self.assertEqual(ctx_hdr.exception.status_code, 413)
        self.assertTrue(upload_hdr.closed)
        self.assertEqual(upload_hdr.read_calls, 0)

        # 3. SVG disguised as PNG must fail content inspection
        svg_upload = _CloseTrackingUploadFile(
            "attack.png",
            "image/png",
            b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
        )
        with self.assertRaises(AppError) as ctx_svg:
            asyncio.run(read_and_validate_upload(image=svg_upload, max_bytes=65536))
        self.assertEqual(ctx_svg.exception.status_code, 400)
        self.assertTrue(svg_upload.closed)

        # 4. Extension/MIME mismatch (PNG bytes labeled as JPEG) must be rejected
        mismatch_upload = _CloseTrackingUploadFile(
            "leaf.jpg",
            "image/jpeg",
            _make_minimal_png(),
        )
        with self.assertRaises(AppError) as ctx_mismatch:
            asyncio.run(read_and_validate_upload(image=mismatch_upload, max_bytes=65536))
        self.assertEqual(ctx_mismatch.exception.status_code, 400)
        self.assertTrue(mismatch_upload.closed)

        # 5. Valid PNG succeeds and closes stream
        ok_upload = _CloseTrackingUploadFile("leaf.png", "image/png", _make_minimal_png())
        raw, mime = asyncio.run(read_and_validate_upload(image=ok_upload, max_bytes=65536))
        self.assertEqual(mime, "image/png")
        self.assertGreater(len(raw), 32)
        self.assertTrue(ok_upload.closed)

    def test_bounded_rate_limiter_and_proxy_aware_ip_resolution(self) -> None:
        # Bounded key memory
        limiter = SlidingWindowRateLimiter(default_max_keys=50)
        for i in range(120):
            limiter.check_rate_limit(key=f"ip:{i}", max_requests=5, window_seconds=60, max_tracked_keys=50)
        self.assertLessEqual(limiter.tracked_key_count(), 50)

        # Spoofed X-Forwarded-For is ignored when trust_proxy_headers=False or untrusted peer
        untrusted_req = types.SimpleNamespace(
            client=types.SimpleNamespace(host="198.51.100.25"),
            headers={"x-forwarded-for": "203.0.113.1"},
        )
        cfg_no_proxy = _make_prod_settings(trust_proxy_headers=False)
        self.assertEqual(resolve_client_ip(untrusted_req, cfg_no_proxy), "198.51.100.25")

        cfg_proxy = _make_prod_settings(
            trust_proxy_headers=True,
            trusted_proxy_ips_raw="127.0.0.1,10.0.0.0/8",
        )
        self.assertEqual(resolve_client_ip(untrusted_req, cfg_proxy), "198.51.100.25")

        # Trusted proxy uses rightmost untrusted hop, ignoring spoofed leftmost value
        proxied_req = types.SimpleNamespace(
            client=types.SimpleNamespace(host="127.0.0.1"),
            headers={"x-forwarded-for": "1.1.1.1, 203.0.113.77, 10.0.1.5"},
        )
        self.assertEqual(resolve_client_ip(proxied_req, cfg_proxy), "203.0.113.77")

    def test_validation_error_does_not_leak_internal_ctx_or_secrets(self) -> None:
        prod_settings = _make_prod_settings(app_env="production")
        client = TestClient(create_app(prod_settings))
        tok = client.post("/api/client/token").json()["token"]
        r = client.post(
            "/api/chat",
            json={"message": "   "},
            headers={"Authorization": f"Bearer {tok}"},
        )
        self.assertEqual(r.status_code, 422)
        body = r.json()
        self.assertEqual(body["error"]["code"], "validation_error")
        for err_item in body["error"]["details"]:
            self.assertNotIn("ctx", err_item)
            self.assertNotIn("input", err_item)
        self.assertNotIn("prod-signing-secret", r.text)


if __name__ == "__main__":
    unittest.main()
