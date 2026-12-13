import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
import uuid

from fastapi import Depends, Request

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError

logger = logging.getLogger(__name__)

_EPHEMERAL_DEV_SECRET = secrets.token_urlsafe(48)
_WARNED_EPHEMERAL = False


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


async def get_authenticated_client_id(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> str:
    """FastAPI dependency extracting and validating Bearer client token from Authorization header."""
    auth_header = (request.headers.get("Authorization") or "").strip()
    if not auth_header:
        raise AppError(
            message="Missing Authorization header. Obtain an anonymous session token first.",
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

    return verify_client_token(token.strip(), settings)
