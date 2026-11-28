"""Abstract base interface for modular market data providers."""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Dict, List, Literal, Optional

import pandas as pd

DataFreshness = Literal["LIVE", "DELAYED", "HISTORICAL", "STALE"]
MarketSessionStatus = Literal["OPEN", "CLOSED"]


@dataclass
class ProviderQuote:
    symbol: str
    company_name: str
    exchange: str
    ltp: float
    change: float
    change_pct: float
    open: float
    high: float
    low: float
    prev_close: float
    volume: float
    turnover: Optional[float]
    last_updated: str
    timestamp_unix: int
    data_status: DataFreshness
    market_status: MarketSessionStatus
    source: str


@dataclass
class ProviderCandleResult:
    symbol: str
    asset_name: str
    interval: str
    requested_range: str
    df: pd.DataFrame
    prev_close: Optional[float]
    last_updated: str
    data_status: DataFreshness
    market_status: MarketSessionStatus
    source: str
    timezone: str = "Asia/Kolkata"
    notice: Optional[str] = None
    warnings: List[str] = field(default_factory=list)


class MarketDataProvider(ABC):
    """Modular provider interface so another market feed can be plugged in later."""

    name: str = "base"

    @abstractmethod
    def get_market_status(self) -> MarketSessionStatus:
        """Return whether the primary Indian equity session (NSE/BSE) is OPEN or CLOSED."""

    @abstractmethod
    async def fetch_quote(self, symbol: str, company_name: str = "", exchange: str = "NSE") -> Optional[ProviderQuote]:
        """Fetch latest available quote for a single instrument."""

    @abstractmethod
    async def fetch_batch_quotes(
        self,
        instruments: List[Dict[str, str]],
        force_refresh: bool = False,
    ) -> Dict[str, ProviderQuote]:
        """Fetch quotes for multiple instruments using batched provider calls."""

    @abstractmethod
    async def fetch_candles(
        self,
        symbol: str,
        interval: str,
        range_str: str = "1y",
        force_refresh: bool = False,
    ) -> ProviderCandleResult:
        """Fetch OHLCV candles for any supported timeframe, aggregating deterministically where needed."""
