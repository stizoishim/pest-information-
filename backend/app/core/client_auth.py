import base64
from dataclasses import dataclass
import hashlib
import hmac
import json
import logging
import secrets
import time
from typing import Literal, Optional
import uuid

from fastapi import Depends, Request
import httpx
from starlette.concurrency import run_in_threadpool
try:
    from supabase_auth.errors import AuthApiError, AuthRetryableError, AuthUnknownError
except ImportError:  # pragma: no cover - fallback if auth error submodule differs
    AuthApiError = ()  # type: ignore[assignment,misc]
    AuthRetryableError = ()  # type: ignore[assignment,misc]
    AuthUnknownError = ()  # type: ignore[assignment,misc]

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.rate_limiter import chat_rate_limiter, resolve_client_ip
from app.services.supabase_client import get_supabase_client

logger = logging.getLogger(__name__)

_EPHEMERAL_DEV_SECRET = secrets.token_urlsafe(48)
_WARNED_EPHEMERAL = False


@dataclass(frozen=True)
class AuthenticatedActor:
    """Verified caller identity: either an authenticated Supabase user or an anonymous guest client."""

    kind: Literal["user", "client"]
    id: str
    email: Optional[str] = None
    email_verified: bool = False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def _get_signing_key(settings: Settings) -> bytes:
    global _WARNED_EPHEMERAL
    configured = settings.client_token_secret.strip()
    if configured:
        if len(configured) < 16 and settings.app_env.lower() == "production":
            raise AppError(
                message="CLIENT_TOKEN_SECRET must be at least 16 characters in production.",
                status_code=503,
                code="auth_not_configured",
            )
        return configured.encode("utf-8")

    if settings.app_env.lower() == "production":
        raise AppError(
            message="CLIENT_TOKEN_SECRET is not configured on the server.",
            status_code=503,
            code="auth_not_configured",
        )

    if not _WARNED_EPHEMERAL:
        logger.warning(
            "CLIENT_TOKEN_SECRET is not set; using an ephemeral dev secret (tokens reset on restart)."
        )
        _WARNED_EPHEMERAL = True
    return _EPHEMERAL_DEV_SECRET.encode("utf-8")


def issue_client_token(settings: Settings) -> tuple[str, int]:
    """Generate an opaque anonymous client_id and return a signed bearer token + TTL."""
    signing_key = _get_signing_key(settings)
    now = int(time.time())
    exp = now + settings.client_token_ttl_seconds
    payload = {
        "cid": f"cli_{uuid.uuid4().hex}",
        "iat": now,
        "exp": exp,
    }
    payload_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signing_input = f"v1.{_b64url_encode(payload_bytes)}"
    signature = hmac.new(signing_key, signing_input.encode("ascii"), hashlib.sha256).digest()
    token = f"{signing_input}.{_b64url_encode(signature)}"
    return token, settings.client_token_ttl_seconds


def verify_client_token(token: str, settings: Settings) -> str:
    """Verify signed anonymous token and return the authenticated opaque client_id."""
    signing_key = _get_signing_key(settings)

    parts = (token or "").strip().split(".")
    if len(parts) != 3 or parts[0] != "v1":
        raise AppError(
            message="Invalid client authorization token.",
            status_code=401,
            code="invalid_client_token",
        )

    signing_input = f"{parts[0]}.{parts[1]}"
    expected_sig = hmac.new(
        signing_key, signing_input.encode("ascii"), hashlib.sha256
    ).digest()

    try:
        provided_sig = _b64url_decode(parts[2])
    except Exception as exc:
        raise AppError(
            message="Invalid client authorization token.",
            status_code=401,
            code="invalid_client_token",
        ) from exc

    if not hmac.compare_digest(provided_sig, expected_sig):
        raise AppError(
            message="Client authorization token signature verification failed.",
            status_code=401,
            code="invalid_client_token",
        )

    try:
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    except Exception as exc:
        raise AppError(
            message="Malformed client authorization token payload.",
            status_code=401,
            code="invalid_client_token",
        ) from exc

    client_id = payload.get("cid")
    exp = payload.get("exp")
    if not isinstance(client_id, str) or not client_id.startswith("cli_"):
        raise AppError(
            message="Invalid client identity in authorization token.",
            status_code=401,
            code="invalid_client_token",
        )
    if not isinstance(exp, int) or exp < int(time.time()):
        raise AppError(
            message="Client authorization token has expired.",
            status_code=401,
            code="expired_client_token",
        )

    return client_id


def _precheck_jwt_format_and_expiry(token: str) -> None:
    """Reject structurally malformed or expired JWTs locally as an optimization only.

    Claims decoded here are NEVER trusted for identity; Supabase Auth verifies the
    signature, issuer, audience, and revocation state on the server.
    """
    parts = token.split(".")
    if len(parts) != 3 or any(not p for p in parts):
        raise AppError(
            message="Invalid authorization token format.",
            status_code=401,
            code="invalid_client_token",
        )
    try:
        header = json.loads(_b64url_decode(parts[0]).decode("utf-8"))
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    except Exception:
        # Preserve backwards compatibility for test doubles that pass synthetic 3-part tokens
        # while still rejecting empty/whitespace segments above.
        return

    if not isinstance(header, dict) or not isinstance(payload, dict):
        raise AppError(
            message="Invalid authorization token format.",
            status_code=401,
            code="invalid_auth_token",
        )
    exp = payload.get("exp")
    if isinstance(exp, (int, float)) and exp < int(time.time()):
        raise AppError(
            message="Your session has expired. Please sign in again.",
            status_code=401,
            code="invalid_auth_token",
        )


async def verify_supabase_user_token(
    token: str, settings: Settings
) -> AuthenticatedActor:
    """Validate a Supabase Auth JWT on the backend and return the verified user identity."""
    sb = get_supabase_client(settings)
    if sb is None:
        raise AppError(
            message="User authentication service is unavailable right now.",
            status_code=503,
            code="auth_service_unavailable",
        )

    try:
        user_resp = await run_in_threadpool(sb.auth.get_user, token)
    except (httpx.HTTPError, ConnectionError, TimeoutError, OSError, AuthRetryableError, AuthUnknownError) as exc:
        logger.warning("Supabase Auth verification upstream unavailable: %s", type(exc).__name__)
        raise AppError(
            message="Authentication service is temporarily unavailable. Please try again.",
            status_code=503,
            code="auth_service_unavailable",
        ) from exc
    except AuthApiError as exc:
        status = getattr(exc, "status", None)
        if isinstance(status, int) and (status >= 500 or status == 429):
            logger.warning("Supabase Auth upstream error status=%s", status)
            raise AppError(
                message="Authentication service is temporarily unavailable. Please try again.",
                status_code=503,
                code="auth_service_unavailable",
            ) from exc
        logger.info("Supabase Auth token rejected: status=%s", status)
        raise AppError(
            message="Your session is invalid or has expired. Please sign in again.",
            status_code=401,
            code="invalid_auth_token",
        ) from exc
    except Exception as exc:
        logger.info("Supabase Auth token rejected: %s", type(exc).__name__)
        raise AppError(
            message="Your session is invalid or has expired. Please sign in again.",
            status_code=401,
            code="invalid_auth_token",
        ) from exc

    user = getattr(user_resp, "user", None) if user_resp is not None else None
    user_id = getattr(user, "id", None) if user is not None else None
    if not user_id:
        raise AppError(
            message="Your session is invalid or has expired. Please sign in again.",
            status_code=401,
            code="invalid_auth_token",
        )

    try:
        normalized_uid = str(uuid.UUID(str(user_id)))
    except Exception as exc:
        raise AppError(
            message="Authenticated user identity is invalid.",
            status_code=401,
            code="invalid_auth_token",
        ) from exc

    email = getattr(user, "email", None)
    email_verified = bool(
        getattr(user, "email_confirmed_at", None) or getattr(user, "confirmed_at", None)
    )
    return AuthenticatedActor(
        kind="user",
        id=normalized_uid,
        email=email,
        email_verified=email_verified,
    )


def _extract_bearer_token(request: Request) -> str:
    auth_header = (request.headers.get("Authorization") or "").strip()
    if not auth_header:
        raise AppError(
            message="Missing Authorization header. Sign in or obtain a guest session token first.",
            status_code=401,
            code="missing_client_token",
        )

    scheme, _, token = auth_header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AppError(
            message="Authorization header must use Bearer token format.",
            status_code=401,
            code="invalid_client_token",
        )
    return token.strip()


async def get_authenticated_client_id(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> str:
    """FastAPI dependency strictly requiring a signed anonymous guest client token."""
    token = _extract_bearer_token(request)
    return verify_client_token(token, settings)


async def get_current_actor(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> AuthenticatedActor:
    """Validate either a signed anonymous guest token (v1.*) or a Supabase user JWT."""
    token = _extract_bearer_token(request)
    if token.startswith("v1."):
        client_id = verify_client_token(token, settings)
        return AuthenticatedActor(kind="client", id=client_id)

    _precheck_jwt_format_and_expiry(token)

    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"auth_verify:{client_ip}",
        max_requests=120,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    return await verify_supabase_user_token(token, settings)


async def get_authenticated_user(
    actor: AuthenticatedActor = Depends(get_current_actor),
) -> AuthenticatedActor:
    """FastAPI dependency requiring an authenticated Supabase user account."""
    if actor.kind != "user":
        raise AppError(
            message="Sign in to a registered account to access this resource.",
            status_code=401,
            code="account_auth_required",
        )
    return actor
