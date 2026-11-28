"""Thread-safe in-memory TTL cache with stale-fallback support."""
import threading
import time
from typing import Any, Dict, Optional, Tuple


class TTLCache:
    def __init__(self) -> None:
        self._store: Dict[str, Tuple[Any, float, float]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Optional[Any]:
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            value, expiry, _ = entry
            if time.time() < expiry:
                return value
            return None

    def get_with_meta(self, key: str) -> Tuple[Optional[Any], bool, float]:
        """Return (value, is_fresh, cached_at_unix). Returns stale value if expired but present."""
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None, False, 0.0
            value, expiry, cached_at = entry
            return value, time.time() < expiry, cached_at

    def set(self, key: str, value: Any, ttl_seconds: int = 180) -> None:
        now = time.time()
        with self._lock:
            self._store[key] = (value, now + ttl_seconds, now)

    def delete(self, key: str) -> None:
        with self._lock:
            self._store.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


cache = TTLCache()

TTL_PRICE_INTRADAY = 15
TTL_PRICE_1H = 15
TTL_PRICE_1D = 15
TTL_LIVE_DATA = 15
TTL_QUOTE_OPEN = 15
TTL_QUOTE_CLOSED = 180
TTL_ANALYSIS = 15
TTL_NEWS = 180
TTL_INDICES_OPEN = 30
TTL_INDICES_CLOSED = 180
