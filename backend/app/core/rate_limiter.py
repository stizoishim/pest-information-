from collections import defaultdict, deque
from threading import Lock
import time

from app.core.exceptions import AppError


class SlidingWindowRateLimiter:
    """In-memory per-key sliding window rate limiter for API protection."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check_rate_limit(
        self,
        key: str,
        max_requests: int,
        window_seconds: int,
    ) -> None:
        """Raise AppError(429) if the caller exceeded allowed requests in the window."""
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                raise AppError(
                    message=(
                        f"Rate limit exceeded. Please wait before sending more than "
                        f"{max_requests} requests in {window_seconds} seconds."
                    ),
                    status_code=429,
                    code="rate_limit_exceeded",
                )

            bucket.append(now)

    def reset(self) -> None:
        """Clear all recorded rate limit buckets (primarily for testing)."""
        with self._lock:
            self._hits.clear()


chat_rate_limiter = SlidingWindowRateLimiter()
