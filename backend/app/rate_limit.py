from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from typing import Callable

from app.schemas import QuotaInfo


class RateLimitError(Exception):
    error_code = "RATE_LIMITED"
    message = "请求过于频繁，请稍后再试"


class QuotaExceededError(Exception):
    error_code = "QUOTA_EXCEEDED"
    message = "AI 体验额度已满，可继续使用形式语言模式"


class RateLimiterAndQuota:
    """
    Classroom-safe anti-abuse guard:
    1. Global total requests & total tokens circuit breaker (QUOTA_EXCEEDED).
    2. Per-session_id sliding window rate limit (avoids campus Wi-Fi NAT false positives).
    3. Global QPS sliding window protection.
    """

    def __init__(
        self,
        rate_limit_per_min: int = 6,
        global_qps_limit: int = 20,
        global_max_requests: int = 300,
        global_max_tokens: int = 500000,
        initial_used_requests: int = 0,
        initial_used_tokens: int = 0,
        time_fn: Callable[[], float] | None = None,
    ) -> None:
        self.rate_limit_per_min = max(1, rate_limit_per_min)
        self.global_qps_limit = max(1, global_qps_limit)
        self.global_max_requests = max(1, global_max_requests)
        self.global_max_tokens = max(1, global_max_tokens)
        self._used_requests = max(0, initial_used_requests)
        self._used_tokens = max(0, initial_used_tokens)
        self._time_fn = time_fn or time.monotonic

        self._lock = threading.Lock()
        self._session_windows: dict[str, deque[float]] = defaultdict(deque)
        self._global_qps_window: deque[float] = deque()

    def check_and_acquire(self, session_id: str) -> None:
        """Validate quota, per-session rate limit, and global QPS; reserve 1 request slot."""
        now = self._time_fn()
        with self._lock:
            if (
                self._used_requests >= self.global_max_requests
                or self._used_tokens >= self.global_max_tokens
            ):
                raise QuotaExceededError()

            session_q = self._session_windows[session_id]
            session_cutoff = now - 60.0
            while session_q and session_q[0] <= session_cutoff:
                session_q.popleft()
            if len(session_q) >= self.rate_limit_per_min:
                raise RateLimitError()

            qps_cutoff = now - 1.0
            while self._global_qps_window and self._global_qps_window[0] <= qps_cutoff:
                self._global_qps_window.popleft()
            if len(self._global_qps_window) >= self.global_qps_limit:
                raise RateLimitError()

            session_q.append(now)
            self._global_qps_window.append(now)
            self._used_requests += 1

    def record_tokens(self, total_tokens: int) -> None:
        if total_tokens <= 0:
            return
        with self._lock:
            self._used_tokens += total_tokens

    def get_quota(self) -> QuotaInfo:
        with self._lock:
            exhausted = (
                self._used_requests >= self.global_max_requests
                or self._used_tokens >= self.global_max_tokens
            )
            return QuotaInfo(
                used_requests=self._used_requests,
                max_requests=self.global_max_requests,
                used_tokens=self._used_tokens,
                max_tokens=self.global_max_tokens,
                exhausted=exhausted,
            )
