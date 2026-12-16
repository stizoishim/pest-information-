from pathlib import Path
import struct
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import uuid

from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.rate_limiter import chat_rate_limiter
from app.main import app
from app.services.consultation_repository import (
    SupabaseConsultationRepository,
    in_memory_consultation_repository,
)
from app.services.conversation_repository import (
    SupabaseConversationRepository,
    in_memory_repository,
)


def _make_minimal_png(width: int = 16, height: int = 16) -> bytes:
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr_data = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    ihdr = struct.pack(">I", len(ihdr_data)) + b"IHDR" + ihdr_data + b"\x00\x00\x00\x00"
    iend = struct.pack(">I", 0) + b"IEND" + b"\xaeB`\x82"
    return sig + ihdr + iend


def _make_settings(**overrides) -> Settings:
    defaults = {
        "_env_file": None,
        "app_env": "development",
        "ai_provider": "gemini",
        "gemini_api_key": "AIza-test-key",
        "client_token_secret": "test-signing-secret-with-sufficient-entropy-12345",
        "supabase_url": "",
        "supabase_service_role_key": "",
        "image_max_bytes": 1024 * 1024,
    }
    defaults.update(overrides)
    return Settings(**defaults)


class _FakeTableQuery:
    def __init__(self, db: dict, table: str) -> None:
        self._db = db
        self._table = table
        self._op = "select"
        self._filters: list[tuple[str, str, object]] = []
        self._payload = None
        self._order_col = None
        self._order_desc = False
        self._limit = None

    def select(self, _cols: str, count: str | None = None):
        self._op = "select"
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

    def is_(self, col: str, val):
        self._filters.append(("is", col, val))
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
            if op == "is" and val == "null" and row.get(col) is not None:
                return False
        return True

    def execute(self):
        rows = self._db[self._table]
        now_iso = "2026-12-16T18:00:00+00:00"
        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid.uuid4()))
                record.setdefault("created_at", now_iso)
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

        matched = [dict(r) for r in rows if self._matches(r)]
        if self._order_col:
            matched.sort(
                key=lambda r: r.get(self._order_col) or "",
                reverse=self._order_desc,
            )
        if self._limit is not None:
            matched = matched[: self._limit]
        return SimpleNamespace(data=matched, count=len(matched))


class _FakeSupabaseWithConsultations:
    def __init__(self, users_by_token: dict[str, dict]) -> None:
        self.users_by_token = users_by_token
        self.db: dict[str, list[dict]] = {
            "conversations": [],
            "messages": [],
            "profiles": [],
            "experts": [],
            "consultation_requests": [],
            "consultation_responses": [],
        }
        parent = self

        class _Auth:
            def get_user(self, token: str):
                user = parent.users_by_token.get(token)
                if not user:
                    raise ValueError("Invalid JWT")
                return SimpleNamespace(user=SimpleNamespace(**user))

        self.auth = _Auth()

    def table(self, name: str):
        return _FakeTableQuery(self.db, name)


class TestExpertConsultations(unittest.TestCase):
    def setUp(self) -> None:
        chat_rate_limiter.reset()
        in_memory_repository.reset()
        in_memory_consultation_repository.reset()
        app.dependency_overrides.clear()

        self.user_a_id = str(uuid.uuid4())
        self.user_b_id = str(uuid.uuid4())
        self.user_a_token = "hdr.payload_a.sig_a"
        self.user_b_token = "hdr.payload_b.sig_b"

        self.fake_sb = _FakeSupabaseWithConsultations(
            {
                self.user_a_token: {
                    "id": self.user_a_id,
                    "email": "grower-a@example.com",
                    "email_confirmed_at": "2026-12-16T09:00:00Z",
                },
                self.user_b_token: {
                    "id": self.user_b_id,
                    "email": "grower-b@example.com",
                    "email_confirmed_at": "2026-12-16T09:00:00Z",
                },
            }
        )
        self.settings = _make_settings(
            supabase_url="https://exampleproject.supabase.co",
            supabase_service_role_key="fake-service-role-key",
        )
        app.dependency_overrides[get_settings] = lambda: self.settings
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_consultations_require_authenticated_user_and_reject_guests(self) -> None:
        # 1. Missing Authorization header -> 401
        r_missing = self.client.get("/api/consultations")
        self.assertEqual(r_missing.status_code, 401)

        # 2. Signed guest token -> 401 account_auth_required
        guest_res = self.client.post("/api/client/token")
        self.assertEqual(guest_res.status_code, 200)
        guest_token = guest_res.json()["token"]
        guest_headers = {"Authorization": f"Bearer {guest_token}"}

        self.assertEqual(
            self.client.get("/api/consultations", headers=guest_headers).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/consultations",
                headers=guest_headers,
                data={
                    "crop": "Rice",
                    "pest_or_problem": "Stem borer damage",
                    "description": "Deadheart seen in central shoots across paddy plot.",
                    "location": "Mandya",
                },
            ).json()["error"]["code"],
            "account_auth_required",
        )

    def test_expert_directory_is_honest_and_hides_unverified_profiles(self) -> None:
        self.fake_sb.db["experts"].extend(
            [
                {
                    "id": str(uuid.uuid4()),
                    "full_name": "Pending Applicant",
                    "title": "Agronomist",
                    "organization": "Regional Clinic",
                    "specialization": "Rice pests",
                    "regions": ["South Agricultural Region"],
                    "languages": ["English (India)"],
                    "verification_status": "pending",
                    "is_active": True,
                },
                {
                    "id": str(uuid.uuid4()),
                    "full_name": "Suspended Account",
                    "title": "Entomologist",
                    "organization": "University Unit",
                    "specialization": "Tomato pests",
                    "regions": ["Central Plains"],
                    "languages": ["Hindi"],
                    "verification_status": "suspended",
                    "is_active": True,
                },
            ]
        )

        with patch("app.core.client_auth.get_supabase_client", return_value=self.fake_sb), patch(
            "app.services.consultation_repository.get_supabase_client",
            return_value=self.fake_sb,
        ):
            r_empty = self.client.get("/api/experts")
            self.assertEqual(r_empty.status_code, 200)
            body = r_empty.json()
            self.assertFalse(body["verified_available"])
            self.assertEqual(body["experts"], [])
            self.assertIn("No verified", body["notice"])

            # Add an explicitly verified, active expert -> now visible cleanly
            verified_id = str(uuid.uuid4())
            self.fake_sb.db["experts"].append(
                {
                    "id": verified_id,
                    "full_name": "Verified Extension Specialist",
                    "title": "Senior Plant Protection Officer",
                    "organization": "District Agricultural Clinic",
                    "specialization": "Integrated Pest Management (Rice & Chilli)",
                    "regions": ["South Agricultural Region"],
                    "languages": ["English (India)", "Kannada"],
                    "verification_status": "verified",
                    "verified_at": "2026-12-16T10:00:00+00:00",
                    "is_active": True,
                    "bio": "Public extension specialist.",
                }
            )
            r_verified = self.client.get("/api/experts")
            self.assertEqual(r_verified.status_code, 200)
            vbody = r_verified.json()
            self.assertTrue(vbody["verified_available"])
            self.assertEqual(len(vbody["experts"]), 1)
            self.assertEqual(vbody["experts"][0]["id"], verified_id)
            self.assertEqual(vbody["experts"][0]["verification_status"], "verified")

    def test_create_list_detail_cancel_and_cross_user_isolation(self) -> None:
        headers_a = {"Authorization": f"Bearer {self.user_a_token}"}
        headers_b = {"Authorization": f"Bearer {self.user_b_token}"}
        png_bytes = _make_minimal_png()

        with patch("app.core.client_auth.get_supabase_client", return_value=self.fake_sb), patch(
            "app.services.consultation_repository.get_supabase_client",
            return_value=self.fake_sb,
        ), patch(
            "app.services.conversation_repository.get_supabase_client",
            return_value=self.fake_sb,
        ):
            # Create conversation owned by A and try linking vs B's attempt
            conv_a = self.client.post("/api/chat/new", headers=headers_a).json()["conversation_id"]

            r_create = self.client.post(
                "/api/consultations",
                headers=headers_a,
                data={
                    "crop": "Tomato",
                    "pest_or_problem": "Leaf holes & chewing caterpillars",
                    "description": "Irregular holes on upper leaves across 15 tomato plants.",
                    "location": "Dakshina Kannada, Karnataka",
                    "urgency": "high",
                    "conversation_id": conv_a,
                },
                files={"image": ("../../path/leaf_damage.png", png_bytes, "image/png")},
            )
            self.assertEqual(r_create.status_code, 201)
            created = r_create.json()
            req_id = created["id"]

            self.assertEqual(created["user_id"], self.user_a_id)
            self.assertEqual(created["status"], "submitted")
            self.assertIsNone(created["assigned_expert_id"])
            self.assertIsNone(created["assigned_expert"])
            self.assertEqual(created["responses"], [])
            self.assertEqual(created["conversation_id"], conv_a)
            # Sanitized filename strips path traversal and stores metadata only
            self.assertEqual(created["image_reference"], "leaf_damage.png")
            self.assertEqual(created["image_mime_type"], "image/png")
            self.assertEqual(created["image_size_bytes"], len(png_bytes))

            # User A sees it in list and detail
            r_list_a = self.client.get("/api/consultations", headers=headers_a)
            self.assertEqual(r_list_a.status_code, 200)
            self.assertEqual([c["id"] for c in r_list_a.json()["consultations"]], [req_id])

            r_detail_a = self.client.get(f"/api/consultations/{req_id}", headers=headers_a)
            self.assertEqual(r_detail_a.status_code, 200)

            # User B cannot see A's consultation, read detail, cancel it, or link A's chat
            r_list_b = self.client.get("/api/consultations", headers=headers_b)
            self.assertEqual(r_list_b.status_code, 200)
            self.assertEqual(r_list_b.json()["consultations"], [])

            r_forbidden_get = self.client.get(f"/api/consultations/{req_id}", headers=headers_b)
            self.assertEqual(r_forbidden_get.status_code, 403)

            r_forbidden_cancel = self.client.post(
                f"/api/consultations/{req_id}/cancel",
                headers=headers_b,
                json={"reason": "Unauthorized attempt"},
            )
            self.assertEqual(r_forbidden_cancel.status_code, 403)

            r_forbidden_link = self.client.post(
                "/api/consultations",
                headers=headers_b,
                data={
                    "crop": "Rice",
                    "pest_or_problem": "Leaf folder",
                    "description": "Rolled leaf tips observed along paddy border.",
                    "location": "Udupi",
                    "conversation_id": conv_a,
                },
            )
            self.assertEqual(r_forbidden_link.status_code, 403)

            # User A cancels their submitted consultation
            r_cancel_a = self.client.post(
                f"/api/consultations/{req_id}/cancel",
                headers=headers_a,
                json={"reason": "Visited KVK personally"},
            )
            self.assertEqual(r_cancel_a.status_code, 200)
            cancelled = r_cancel_a.json()["consultation"]
            self.assertEqual(cancelled["status"], "cancelled")
            self.assertIsNotNone(cancelled["cancelled_at"])
            self.assertEqual(cancelled["status_note"], "Visited KVK personally")

            # Cannot cancel twice -> 409
            r_cancel_again = self.client.post(
                f"/api/consultations/{req_id}/cancel",
                headers=headers_a,
            )
            self.assertEqual(r_cancel_again.status_code, 409)

    def test_validation_and_malicious_image_upload_rejection(self) -> None:
        headers_a = {"Authorization": f"Bearer {self.user_a_token}"}

        with patch("app.core.client_auth.get_supabase_client", return_value=self.fake_sb), patch(
            "app.services.consultation_repository.get_supabase_client",
            return_value=self.fake_sb,
        ):
            # Blank/short description -> 422 (never 500)
            r_short = self.client.post(
                "/api/consultations",
                headers=headers_a,
                data={
                    "crop": "Rice",
                    "pest_or_problem": "Aphids",
                    "description": "Short",
                    "location": "Ujire",
                },
            )
            self.assertEqual(r_short.status_code, 422)

            # Invalid urgency -> 422
            r_urg = self.client.post(
                "/api/consultations",
                headers=headers_a,
                data={
                    "crop": "Rice",
                    "pest_or_problem": "Aphids",
                    "description": "Sticky honeydew visible on tender shoots.",
                    "location": "Ujire",
                    "urgency": "extreme",
                },
            )
            self.assertEqual(r_urg.status_code, 422)

            # Spoofed SVG disguised as JPEG -> 400 corrupted_image
            r_svg = self.client.post(
                "/api/consultations",
                headers=headers_a,
                data={
                    "crop": "Rice",
                    "pest_or_problem": "Aphids",
                    "description": "Sticky honeydew visible on tender shoots.",
                    "location": "Ujire",
                },
                files={
                    "image": (
                        "leaf.jpg",
                        b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
                        "image/jpeg",
                    )
                },
            )
            self.assertEqual(r_svg.status_code, 400)
            self.assertEqual(r_svg.json()["error"]["code"], "corrupted_image")

            # Oversized image (> 1 MB test setting) -> 413 image_too_large
            r_big = self.client.post(
                "/api/consultations",
                headers=headers_a,
                data={
                    "crop": "Rice",
                    "pest_or_problem": "Aphids",
                    "description": "Sticky honeydew visible on tender shoots.",
                    "location": "Ujire",
                },
                files={
                    "image": (
                        "huge.png",
                        _make_minimal_png() + (b"\x00" * (1100 * 1024)),
                        "image/png",
                    )
                },
            )
            self.assertEqual(r_big.status_code, 413)
            self.assertEqual(r_big.json()["error"]["code"], "image_too_large")

    def test_in_memory_fallback_and_supabase_error_mapping(self) -> None:
        local_settings = _make_settings(supabase_url="", supabase_service_role_key="")
        app.dependency_overrides[get_settings] = lambda: local_settings

        async def _fake_user(_token: str, _settings: Settings):
            from app.core.client_auth import AuthenticatedActor

            return AuthenticatedActor(
                kind="user",
                id=self.user_a_id,
                email="local@example.com",
                email_verified=True,
            )

        with patch("app.core.client_auth.verify_supabase_user_token", side_effect=_fake_user):
            r = self.client.post(
                "/api/consultations",
                headers={"Authorization": "Bearer hdr.pay.sig"},
                data={
                    "crop": "Chilli",
                    "pest_or_problem": "Upward leaf curl",
                    "description": "Young leaves curling upward with silvery undersides.",
                    "location": "Belthangady",
                },
            )
            self.assertEqual(r.status_code, 201)
            self.assertEqual(r.json()["status"], "submitted")

        # Database unavailable returns safe 503
        class _BrokenSupabase:
            def table(self, _name: str):
                raise RuntimeError("Database down")

        repo = SupabaseConsultationRepository(_BrokenSupabase())  # type: ignore[arg-type]
        with self.assertRaises(AppError) as ctx:
            import asyncio

            asyncio.run(repo.list_consultations(self.user_a_id))
        self.assertEqual(ctx.exception.status_code, 503)
        self.assertEqual(ctx.exception.code, "database_unavailable")

    def test_migration_003_is_additive_and_enforces_rls(self) -> None:
        sql_path = (
            BACKEND_ROOT / "supabase" / "migrations" / "003_expert_consultations.sql"
        )
        self.assertTrue(sql_path.exists())
        sql = sql_path.read_text(encoding="utf-8").lower()
        self.assertIn("create table if not exists public.experts", sql)
        self.assertIn("create table if not exists public.consultation_requests", sql)
        self.assertIn("create table if not exists public.consultation_responses", sql)
        self.assertIn("enable row level security", sql)
        self.assertIn("revoke all on table public.consultation_requests from anon, authenticated", sql)
        self.assertIn("grant all privileges on table public.consultation_requests to service_role", sql)
        # Ensure existing Phase 1/2 tables are not dropped outside comments
        uncommented = "\n".join(
            line for line in sql.splitlines() if not line.lstrip().startswith("--")
        )
        self.assertNotIn("drop table if exists public.conversations", uncommented)
        self.assertNotIn("drop table if exists public.messages", uncommented)
        self.assertNotIn("drop table if exists public.profiles", uncommented)
