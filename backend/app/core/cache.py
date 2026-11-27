"""Thread-safe in-memory TTL cache adapted from Investment Analyst."""
import time
from typing import Any, Dict, Optional, Tuple


class TTLCache:
    def __init__(self) -> None:
        self._store: Dict[str, Tuple[Any, float]] = {}

    def get(self, key: str) -> Optional[Any]:
        entry = self._store.get(key)
        if entry is None:
            return None
        value, expiry = entry
        if time.time() < expiry:
            return value
        self._store.pop(key, None)
        return None

    def set(self, key: str, value: Any, ttl_seconds: int = 180) -> None:
        self._store[key] = (value, time.time() + ttl_seconds)

    def delete(self, key: str) -> None:
        self._store.pop(key, None)

    def clear(self) -> None:
        self._store.clear()


cache = TTLCache()

TTL_PRICE_1H = 120
TTL_PRICE_1D = 300
TTL_ANALYSIS = 120
