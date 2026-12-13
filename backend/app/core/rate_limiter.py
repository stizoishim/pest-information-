from collections import OrderedDict, deque
import ipaddress
from threading import Lock
import time
from typing import Iterable, Optional

from fastapi import Request

from app.core.config import IPNetwork, Settings
from app.core.exceptions import AppError


def _parse_ip(raw: str) -> Optional[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    try:
        return ipaddress.ip_address(raw.strip())
    except ValueError:
        return None


def _is_trusted_proxy(raw_ip: str, trusted_networks: Iterable[IPNetwork]) -> bool:
    addr = _parse_ip(raw_ip)
    if addr is None:
        return False
    return any(addr in net for net in trusted_networks)


def resolve_client_ip(request: Request, settings: Settings) -> str:
    """Resolve caller IP safely without blindly trusting spoofable forwarding headers."""
    peer_ip = (request.client.host if request.client else "") or "unknown"

    if not settings.trust_proxy_headers:
        return peer_ip

    trusted_nets = settings.trusted_proxy_networks
    if not trusted_nets or not _is_trusted_proxy(peer_ip, trusted_nets):
        return peer_ip

    forwarded_for = request.headers.get("x-forwarded-for", "")
    if forwarded_for:
        # Walk right-to-left: the right-most non-trusted IP was appended by our trusted proxy.
        hops = [part.strip() for part in forwarded_for.split(",") if part.strip()]
        for hop in reversed(hops):
            parsed = _parse_ip(hop)
            if parsed is None:
                continue
            if not any(parsed in net for net in trusted_nets):
                return str(parsed)
        for hop in reversed(hops):
            parsed = _parse_ip(hop)
            if parsed is not None:
                return str(parsed)

    real_ip = request.headers.get("x-real-ip", "").strip()
    parsed_real = _parse_ip(real_ip) if real_ip else None
    if parsed_real is not None:
        return str(parsed_real)

    return peer_ip


class SlidingWindowRateLimiter:
    """Memory-bounded in-memory per-key sliding window rate limiter for API protection."""

    def __init__(self, default_max_keys: int = 10000) -> None:
        self._hits: OrderedDict[str, tuple[int, deque[float]]] = OrderedDict()
        self._default_max_keys = default_max_keys
        self._ops_since_prune = 0
        self._lock = Lock()

    def _prune_expired(self, now: float) -> None:
        expired_keys: list[str] = []
        for k, (win_sec, bucket) in self._hits.items():
            cutoff = now - win_sec
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if not bucket:
                expired_keys.append(k)
        for k in expired_keys:
            self._hits.pop(k, None)

    def tracked_key_count(self) -> int:
        """Return number of currently tracked keys (primarily for diagnostics/tests)."""
        with self._lock:
            return len(self._hits)

    def check_rate_limit(
        self,
        key: str,
        max_requests: int,
        window_seconds: int,
        max_tracked_keys: Optional[int] = None,
    ) -> None:
        """Raise AppError(429) if the caller exceeded allowed requests in the window."""
        now = time.monotonic()
        cutoff = now - window_seconds
        cap = max_tracked_keys or self._default_max_keys

        with self._lock:
            self._ops_since_prune += 1
            if self._ops_since_prune >= 256 or len(self._hits) >= cap:
                self._prune_expired(now)
                self._ops_since_prune = 0

            if key in self._hits:
                _, bucket = self._hits[key]
                self._hits.move_to_end(key)
            else:
                while len(self._hits) >= cap:
                    self._hits.popitem(last=False)
                bucket = deque()

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                self._hits[key] = (window_seconds, bucket)
                raise AppError(
                    message=(
                        f"Rate limit exceeded. Please wait before sending more than "
                        f"{max_requests} requests in {window_seconds} seconds."
                    ),
                    status_code=429,
                    code="rate_limit_exceeded",
                )

            bucket.append(now)
            self._hits[key] = (window_seconds, bucket)

    def reset(self) -> None:
        """Clear all recorded rate limit buckets (primarily for testing)."""
        with self._lock:
            self._hits.clear()
            self._ops_since_prune = 0


chat_rate_limiter = SlidingWindowRateLimiter()
