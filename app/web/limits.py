"""Lightweight rate limits for expensive or abuse-prone endpoints.

The app is stateless (user data stays in the browser), so an in-memory counter
is enough. Scaling out would need a shared store (Redis etc.).
"""

from __future__ import annotations

import os
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_seconds: float) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._hits) > 512:
                self._prune(now)
            hits = self._hits[key]
            while hits and now - hits[0] >= self.window_seconds:
                hits.popleft()
            if len(hits) >= self.limit:
                retry_after = max(1, int(self.window_seconds - (now - hits[0])) + 1)
                raise HTTPException(
                    status_code=429,
                    detail="Za dużo żądań. Spróbuj za chwilę.",
                    headers={"Retry-After": str(retry_after)},
                )
            hits.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def _prune(self, now: float) -> None:
        stale = [
            key
            for key, hits in self._hits.items()
            if not hits or now - hits[-1] >= self.window_seconds
        ]
        for key in stale:
            self._hits.pop(key, None)


LIMITS: dict[str, SlidingWindowLimiter] = {
    "simulate": SlidingWindowLimiter(limit=30, window_seconds=60),
    "wizard_plan": SlidingWindowLimiter(limit=6, window_seconds=60),
    # The wizard fetches the crash plan in the background after every plan;
    # a separate limit keeps it from eating the regular budget.
    "wizard_crash": SlidingWindowLimiter(limit=6, window_seconds=60),
    "wizard_optimize": SlidingWindowLimiter(limit=3, window_seconds=60),
    "wizard_suggest": SlidingWindowLimiter(limit=20, window_seconds=60),
    "wizard_salary": SlidingWindowLimiter(limit=60, window_seconds=60),
}


def client_ip(request: Request) -> str:
    """Best-effort client IP.

    Outside production only the direct connection is trusted. In production
    (Render) the last X-Forwarded-For entry is used — the proxy appends it;
    the client can forge the first one.
    """
    if os.environ.get("FIRE_ENV") == "production":
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            parts = [part.strip() for part in forwarded.split(",") if part.strip()]
            if parts:
                return parts[-1]
    return request.client.host if request.client else "unknown"


def limits_disabled() -> bool:
    """Only the local e2e harness (many requests from one IP) turns limits off;
    production ignores the flag."""
    return (
        os.environ.get("FIRE_RATE_LIMITS") == "off" and os.environ.get("FIRE_ENV") != "production"
    )


def check_limit(bucket: str, request: Request) -> None:
    if limits_disabled():
        return
    LIMITS[bucket].hit(client_ip(request))


def reset_rate_limits() -> None:
    for limiter in LIMITS.values():
        limiter.reset()
