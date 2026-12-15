from pathlib import Path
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
from app.core.rate_limiter import chat_rate_limiter
from app.main import app
from app.services.conversation_repository import (
    SupabaseConversationRepository,
    in_memory_repository,
)
from supabase_auth.errors import AuthApiError, AuthRetryableError


def _make_settings(**overrides) -> Settings:
    defaults = {
        "_env_file": None,
        "app_env": "development",
        "ai_provider": "gemini",
        "gemini_api_key": "AIza-test-key",
        "client_token_secret": "test-signing-secret-with-sufficient-entropy-12345",
        "supabase_url": "",
        "supabase_service_role_key": "",
    }
    defaults.update(overrides)
    return Settings(**defaults)


class _FakeAuthSupabase:
    """Minimal Supabase Auth + PostgREST test double."""

    def __init__(self, users_by_token: dict[str, dict]) -> None:
        self.users_by_token = users_by_token
        self.db = {
            "conversations": [],
            "messages": [],
            "profiles": [],
        }

        parent = self

        class _Auth:
            def get_user(self, token: str):
                u = parent.users_by_token.get(token)
                if not u:
                    raise ValueError("Invalid JWT")
                return SimpleNamespace(user=SimpleNamespace(**u))

        self.auth = _Auth()

    def table(self, name: str):
        return _FakeTableQuery(self.db, name)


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
        now_iso = "2026-12-15T12:00:00+00:00"
        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid.uuid4()))
                record.setdefault("created_at", now_iso)
                if self._table in ("conversations", "profiles"):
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


class TestUserAccountsAndMigration(unittest.TestCase):
    def setUp(self) -> None:
        chat_rate_limiter.reset()
        in_memory_repository.reset()
        app.dependency_overrides.clear()
        self.client = TestClient(app)

        self.user_a_id = str(uuid.uuid4())
        self.user_b_id = str(uuid.uuid4())
        self.jwt_a = "eyJheader.eyJsubA.sigA"
        self.jwt_b = "eyJheader.eyJsubB.sigB"

        self.fake_sb = _FakeAuthSupabase(
            {
                self.jwt_a: {
                    "id": self.user_a_id,
                    "email": "asha@farm.example",
                    "email_confirmed_at": "2026-12-15T10:00:00Z",
                },
                self.jwt_b: {
                    "id": self.user_b_id,
                    "email": "bhaskar@farm.example",
                    "email_confirmed_at": None,
                },
            }
        )

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_migration_002_sql_preserves_anonymous_data_and_secures_tables(self) -> None:
        sql_path = BACKEND_ROOT / "supabase" / "migrations" / "002_user_accounts_and_profiles.sql"
        self.assertTrue(sql_path.exists(), "002_user_accounts_and_profiles.sql must exist")
        sql = sql_path.read_text(encoding="utf-8").lower()
        self.assertIn("create table if not exists public.profiles", sql)
        self.assertIn("add column if not exists user_id uuid", sql)
        self.assertIn("alter column client_id drop not null", sql)
        self.assertIn("chk_conversations_owner", sql)
        self.assertIn("enable row level security", sql)
        self.assertIn("revoke all on table public.profiles from anon, authenticated", sql)
        self.assertIn("revoke all on table public.conversations from anon, authenticated", sql)
        self.assertIn("revoke all on table public.messages from anon, authenticated", sql)
        self.assertIn("set search_path = public", sql)
        self.assertIn("grant all privileges on table public.profiles to service_role", sql)
        self.assertIn("drop function if exists public.set_profile_updated_at()", sql)

    def test_account_profile_and_cross_user_conversation_isolation(self) -> None:
        cfg = _make_settings()
        app.dependency_overrides[get_settings] = lambda: cfg

        guest_tok = self.client.post("/api/client/token").json()["token"]

        with patch("app.core.client_auth.get_supabase_client", return_value=self.fake_sb):
            # Guest token cannot access protected account endpoints
            r_guest_prof = self.client.get(
                "/api/account/profile",
                headers={"Authorization": f"Bearer {guest_tok}"},
            )
            self.assertEqual(r_guest_prof.status_code, 401)
            self.assertEqual(r_guest_prof.json()["error"]["code"], "account_auth_required")

            # Invalid/forged JWT is rejected
            r_bad_jwt = self.client.get(
                "/api/account/profile",
                headers={"Authorization": "Bearer eyJheader.eyJbad.sigbad"},
            )
            self.assertEqual(r_bad_jwt.status_code, 401)
            self.assertEqual(r_bad_jwt.json()["error"]["code"], "invalid_auth_token")

            # User A creates and updates profile
            headers_a = {"Authorization": f"Bearer {self.jwt_a}"}
            headers_b = {"Authorization": f"Bearer {self.jwt_b}"}

            prof_a = self.client.get("/api/account/profile", headers=headers_a)
            self.assertEqual(prof_a.status_code, 200)
            self.assertEqual(prof_a.json()["email"], "asha@farm.example")
            self.assertTrue(prof_a.json()["email_verified"])

            upd = self.client.post(
                "/api/account/profile",
                json={
                    "display_name": "Asha Patil",
                    "role": "Tomato Grower",
                    "location": "Nashik District",
                    "primary_crops": ["Tomato", "Chilli"],
                    "preferred_language": "Hindi",
                },
                headers=headers_a,
            )
            self.assertEqual(upd.status_code, 200)
            self.assertEqual(upd.json()["display_name"], "Asha Patil")
            self.assertEqual(upd.json()["location"], "Nashik District")

            # User A chats and persists conversation
            async def fake_generate_reply(**kwargs):
                return {"reply": "Check leaf undersides for aphids.", "model": "gemini-3.5-flash-lite", "provider": "gemini"}

            with patch("app.services.ai_router.gemini_service.generate_reply", side_effect=fake_generate_reply):
                r_chat = self.client.post(
                    "/api/chat",
                    json={"message": "What are aphids?"},
                    headers=headers_a,
                )
            self.assertEqual(r_chat.status_code, 200)
            conv_id = r_chat.json()["conversation_id"]

            # User B cannot read, chat in, or delete User A's conversation
            self.assertEqual(
                len(self.client.get("/api/conversations", headers=headers_b).json()["conversations"]),
                0,
            )
            self.assertEqual(
                self.client.get(f"/api/conversations/{conv_id}", headers=headers_b).status_code,
                403,
            )
            self.assertEqual(
                self.client.post(
                    "/api/chat",
                    json={"conversation_id": conv_id, "message": "Hijack"},
                    headers=headers_b,
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.delete(f"/api/chat/{conv_id}", headers=headers_b).status_code,
                403,
            )

            # Re-fetching as User A (simulating login on another session/device) still loads full history
            detail_a = self.client.get(f"/api/conversations/{conv_id}", headers=headers_a)
            self.assertEqual(detail_a.status_code, 200)
            self.assertEqual(len(detail_a.json()["messages"]), 2)

    def test_guest_conversation_claim_prevents_duplicates_and_cross_account_theft(self) -> None:
        cfg = _make_settings(
            supabase_url="https://exampleproject.supabase.co",
            supabase_service_role_key="service-role-test",
        )
        app.dependency_overrides[get_settings] = lambda: cfg
        sb_repo = SupabaseConversationRepository(self.fake_sb)

        guest_tok = self.client.post("/api/client/token").json()["token"]
        headers_guest = {"Authorization": f"Bearer {guest_tok}"}
        headers_a = {"Authorization": f"Bearer {self.jwt_a}", "X-Guest-Token": guest_tok}
        headers_b = {"Authorization": f"Bearer {self.jwt_b}", "X-Guest-Token": guest_tok}

        async def fake_reply(**_kwargs):
            return {"reply": "Use yellow sticky traps for early scouting.", "model": "gemini-3.5-flash-lite", "provider": "gemini"}

        with (
            patch("app.core.client_auth.get_supabase_client", return_value=self.fake_sb),
            patch("app.api.routes.chat.get_conversation_repository", return_value=sb_repo),
            patch("app.api.routes.auth.get_conversation_repository", return_value=sb_repo),
            patch("app.services.ai_router.gemini_service.generate_reply", side_effect=fake_reply),
        ):
            # 1. Guest sends message anonymously
            r_guest = self.client.post(
                "/api/chat",
                json={"message": "How to monitor whiteflies?"},
                headers=headers_guest,
            )
            self.assertEqual(r_guest.status_code, 200)
            guest_conv_id = r_guest.json()["conversation_id"]

            # 2. Missing or forged X-Guest-Token rejected
            self.assertEqual(
                self.client.post(
                    "/api/auth/claim-anonymous",
                    headers={"Authorization": f"Bearer {self.jwt_a}"},
                ).status_code,
                400,
            )
            self.assertEqual(
                self.client.post(
                    "/api/auth/claim-anonymous",
                    headers={"Authorization": f"Bearer {self.jwt_a}", "X-Guest-Token": "v1.bad.sig"},
                ).status_code,
                401,
            )

            # 3. User A claims unclaimed guest conversations
            r_claim_a = self.client.post("/api/auth/claim-anonymous", headers=headers_a)
            self.assertEqual(r_claim_a.status_code, 200)
            self.assertEqual(r_claim_a.json()["claimed_count"], 1)
            self.assertEqual(r_claim_a.json()["conversation_ids"], [guest_conv_id])

            # User A now sees conversation and its 2 messages
            detail_a = self.client.get(
                f"/api/conversations/{guest_conv_id}",
                headers={"Authorization": f"Bearer {self.jwt_a}"},
            )
            self.assertEqual(detail_a.status_code, 200)
            self.assertEqual(len(detail_a.json()["messages"]), 2)

            # 4. Repeating claim as User A or User B claims 0 rows and never steals User A's chat
            r_claim_a2 = self.client.post("/api/auth/claim-anonymous", headers=headers_a)
            self.assertEqual(r_claim_a2.json()["claimed_count"], 0)

            r_claim_b = self.client.post("/api/auth/claim-anonymous", headers=headers_b)
            self.assertEqual(r_claim_b.status_code, 200)
            self.assertEqual(r_claim_b.json()["claimed_count"], 0)
            self.assertEqual(
                self.client.get(
                    f"/api/conversations/{guest_conv_id}",
                    headers={"Authorization": f"Bearer {self.jwt_b}"},
                ).status_code,
                403,
            )

            # 5. Old guest token can no longer read/delete conversation once claimed by User A
            self.assertEqual(
                len(self.client.get("/api/conversations", headers=headers_guest).json()["conversations"]),
                0,
            )
            self.assertEqual(
                self.client.get(f"/api/conversations/{guest_conv_id}", headers=headers_guest).status_code,
                403,
            )

    def test_auth_transient_failures_return_503_and_expired_jwt_rejected_locally(self) -> None:
        import base64
        import json as _json
        import time as _time

        cfg = _make_settings(
            supabase_url="https://exampleproject.supabase.co",
            supabase_service_role_key="service-role-test",
        )
        app.dependency_overrides[get_settings] = lambda: cfg

        # Locally pre-checked expired JWT rejects before hitting Supabase Auth
        hdr = base64.urlsafe_b64encode(_json.dumps({"alg": "HS256"}).encode()).decode().rstrip("=")
        pay = (
            base64.urlsafe_b64encode(_json.dumps({"sub": self.user_a_id, "exp": int(_time.time()) - 60}).encode())
            .decode()
            .rstrip("=")
        )
        expired_jwt = f"{hdr}.{pay}.fakesig"

        calls = []

        class _FlakyAuth:
            def __init__(self, exc):
                self._exc = exc

            def get_user(self, token):
                calls.append(token)
                raise self._exc

        sb_retryable = SimpleNamespace(auth=_FlakyAuth(AuthRetryableError("Auth gateway timeout", 504)))
        with patch("app.core.client_auth.get_supabase_client", return_value=sb_retryable):
            r_exp = self.client.get(
                "/api/account/profile",
                headers={"Authorization": f"Bearer {expired_jwt}"},
            )
            self.assertEqual(r_exp.status_code, 401)
            self.assertEqual(len(calls), 0, "Expired JWT should not trigger outbound Supabase get_user call")

            r_503_retry = self.client.get(
                "/api/account/profile",
                headers={"Authorization": f"Bearer {self.jwt_a}"},
            )
            self.assertEqual(r_503_retry.status_code, 503)
            self.assertEqual(r_503_retry.json()["error"]["code"], "auth_service_unavailable")

        sb_502 = SimpleNamespace(auth=_FlakyAuth(AuthApiError("Bad Gateway", 502, None)))
        with patch("app.core.client_auth.get_supabase_client", return_value=sb_502):
            r_503_api = self.client.get(
                "/api/conversations",
                headers={"Authorization": f"Bearer {self.jwt_a}"},
            )
            self.assertEqual(r_503_api.status_code, 503)
            self.assertEqual(r_503_api.json()["error"]["code"], "auth_service_unavailable")

    def test_concurrent_claim_returns_only_actually_claimed_ids(self) -> None:
        sb_repo = SupabaseConversationRepository(self.fake_sb)
        conv_id = str(uuid.uuid4())
        self.fake_sb.db["conversations"].append(
            {
                "id": conv_id,
                "client_id": "cli_racer",
                "user_id": None,
                "title": "Raced guest chat",
                "language": "English (India)",
                "created_at": "2026-12-15T10:00:00+00:00",
                "updated_at": "2026-12-15T10:00:00+00:00",
            }
        )

        class _RacedTableQuery(_FakeTableQuery):
            def execute(self):
                if self._table == "conversations" and self._op == "update":
                    # Simulate another concurrent request already claiming this row before UPDATE ran
                    for row in self._db["conversations"]:
                        if row["id"] == conv_id and row.get("user_id") is None:
                            row["user_id"] = self.owner_winner
                    return super().execute()
                return super().execute()

        winner_id = self.user_b_id
        orig_table = self.fake_sb.table

        def _raced_table(name: str):
            q = _RacedTableQuery(self.fake_sb.db, name)
            q.owner_winner = winner_id
            return q

        self.fake_sb.table = _raced_table
        try:
            claimed_by_loser = sb_repo._claim_anonymous_conversations_sync("cli_racer", self.user_a_id)
            self.assertEqual(claimed_by_loser, [])
            self.assertEqual(self.fake_sb.db["conversations"][0]["user_id"], winner_id)
        finally:
            self.fake_sb.table = orig_table

    def test_profile_creation_race_safety_and_authoritative_email(self) -> None:
        cfg = _make_settings(
            supabase_url="https://exampleproject.supabase.co",
            supabase_service_role_key="service-role-test",
        )
        app.dependency_overrides[get_settings] = lambda: cfg
        sb_repo = SupabaseConversationRepository(self.fake_sb)

        # Simulate another concurrent request inserting the profile right as insert is attempted,
        # even with a stale/different stored profile email
        winner_row = {
            "id": self.user_a_id,
            "email": "spoofed@other.example",
            "display_name": "Winner Profile",
            "role": "Grower",
            "location": "Pune",
            "primary_crops": ["Rice"],
            "preferred_language": "English (India)",
            "updated_at": "2026-12-15T12:00:00+00:00",
        }

        class _RacingInsertQuery(_FakeTableQuery):
            def execute(self):
                if self._table == "profiles" and self._op == "insert":
                    self._db["profiles"].append(dict(winner_row))
                    raise RuntimeError("duplicate key value violates unique constraint")
                return super().execute()

        orig_table = self.fake_sb.table
        self.fake_sb.table = lambda name: _RacingInsertQuery(self.fake_sb.db, name)
        try:
            with (
                patch("app.core.client_auth.get_supabase_client", return_value=self.fake_sb),
                patch("app.api.routes.auth.get_conversation_repository", return_value=sb_repo),
            ):
                r = self.client.get(
                    "/api/account/profile",
                    headers={"Authorization": f"Bearer {self.jwt_a}"},
                )
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.json()["display_name"], "Winner Profile")
                # Verified Supabase Auth email must take precedence over profiles.email
                self.assertEqual(r.json()["email"], "asha@farm.example")
        finally:
            self.fake_sb.table = orig_table

    def test_guest_list_filters_unclaimed_before_limit_100(self) -> None:
        sb_repo = SupabaseConversationRepository(self.fake_sb)
        client_id = "cli_heavy_guest"

        # Add 3 older unclaimed guest rows and 105 newer already-claimed rows sharing client_id
        for idx in range(3):
            self.fake_sb.db["conversations"].append(
                {
                    "id": str(uuid.uuid4()),
                    "client_id": client_id,
                    "user_id": None,
                    "title": f"Unclaimed Guest {idx}",
                    "language": "English (India)",
                    "created_at": f"2026-12-01T00:0{idx}:00+00:00",
                    "updated_at": f"2026-12-01T00:0{idx}:00+00:00",
                }
            )
        for idx in range(105):
            self.fake_sb.db["conversations"].append(
                {
                    "id": str(uuid.uuid4()),
                    "client_id": client_id,
                    "user_id": self.user_a_id,
                    "title": f"Claimed {idx}",
                    "language": "English (India)",
                    "created_at": f"2026-12-15T01:{idx // 60:02d}:{idx % 60:02d}+00:00",
                    "updated_at": f"2026-12-15T01:{idx // 60:02d}:{idx % 60:02d}+00:00",
                }
            )

        listed = sb_repo._list_conversations_sync(client_id, owner_type="client")
        self.assertEqual(len(listed), 3)
        self.assertTrue(all(item["title"].startswith("Unclaimed Guest") for item in listed))


if __name__ == "__main__":
    unittest.main()
