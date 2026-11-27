"""
Unified Market Data & Validation Service.
Combines Yahoo Finance v8 direct fetcher (equities, indices, -USD crypto)
with Binance public klines (intraday crypto 1h fallback/primary) and TTL caching.
"""
import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple

import httpx
import pandas as pd
import requests

from app.core.cache import TTL_PRICE_1D, TTL_PRICE_1H, cache
from app.models.schemas import DataValidationResult

logger = logging.getLogger(__name__)

_yahoo_session: Optional[requests.Session] = None

CRYPTO_BASE_SYMBOLS = {
    "BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "AVAX", "DOT", "LINK", "MATIC", "UNI", "DOGE", "LTC", "ARB", "OP"
}


def _get_yahoo_session() -> requests.Session:
    global _yahoo_session
    if _yahoo_session is not None:
        return _yahoo_session
    s = requests.Session()
    s.headers.update({
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept": "application/json,text/html,*/*",
        "Accept-Language": "en-US,en;q=0.9",
    })
    try:
        s.get("https://finance.yahoo.com", timeout=8)
    except Exception:
        pass
    _yahoo_session = s
    return s


def normalize_symbol(symbol: str) -> Tuple[str, Literal["crypto", "equity"]]:
    """Normalize user symbol into Yahoo-compatible ticker and asset type."""
    clean = symbol.strip().upper()
    if clean.endswith("-USD") or clean.endswith("-USDT"):
        return clean.replace("-USDT", "-USD"), "crypto"
    if clean in CRYPTO_BASE_SYMBOLS:
        return f"{clean}-USD", "crypto"
    if clean.endswith("USDT") and len(clean) > 4:
        base = clean[:-4]
        return f"{base}-USD", "crypto"
    return clean, "equity"


def _fetch_yahoo_chart_sync(
    ticker: str, timeframe: Literal["1h", "1d"]
) -> Tuple[List[Dict[str, Any]], str]:
    """Fetch OHLCV candles and asset display name via Yahoo Finance v8 chart API."""
    s = _get_yahoo_session()
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}"
    params = {
        "range": "60d" if timeframe == "1h" else "2y",
        "interval": "1h" if timeframe == "1h" else "1d",
        "includePrePost": "false",
    }
    try:
        r = s.get(url, params=params, timeout=15)
        r.raise_for_status()
        payload = r.json()
        results = payload.get("chart", {}).get("result", [])
        if not results:
            return [], ticker
        res = results[0]
        meta = res.get("meta", {})
        asset_name = meta.get("longName") or meta.get("shortName") or meta.get("symbol") or ticker
        timestamps = res.get("timestamp", [])
        quote = res.get("indicators", {}).get("quote", [{}])[0]
        opens = quote.get("open", [])
        highs = quote.get("high", [])
        lows = quote.get("low", [])
        closes = quote.get("close", [])
        volumes = quote.get("volume", [])

        bars: List[Dict[str, Any]] = []
        seen_times = set()
        for i, ts in enumerate(timestamps):
            c = closes[i] if i < len(closes) else None
            o = opens[i] if i < len(opens) else None
            h = highs[i] if i < len(highs) else None
            l = lows[i] if i < len(lows) else None
            v = volumes[i] if i < len(volumes) else 0
            if c is None or o is None or h is None or l is None:
                continue
            if c <= 0 or o <= 0 or h <= 0 or l <= 0:
                continue
            ts_int = int(ts)
            if ts_int in seen_times:
                continue
            seen_times.add(ts_int)
            dt = datetime.fromtimestamp(ts_int, tz=timezone.utc)
            date_str = dt.strftime("%Y-%m-%d %H:%M" if timeframe == "1h" else "%Y-%m-%d")
            bars.append({
                "time": ts_int,
                "date": date_str,
                "open": float(o),
                "high": float(h),
                "low": float(l),
                "close": float(c),
                "volume": float(v or 0.0),
            })
        bars.sort(key=lambda b: b["time"])
        return bars, str(asset_name)
    except Exception as e:
        logger.warning(f"Yahoo chart fetch error for {ticker} ({timeframe}): {e}")
        return [], ticker


async def _fetch_binance_klines(
    yahoo_symbol: str, interval: str = "1h", limit: int = 500
) -> List[Dict[str, Any]]:
    """Fetch OHLCV candles from Binance public klines API for crypto pairs."""
    base = yahoo_symbol.split("-")[0].upper()
    binance_symbol = f"{base}USDT"
    url = "https://api.binance.com/api/v3/klines"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                url, params={"symbol": binance_symbol, "interval": interval, "limit": limit}
            )
            if resp.status_code != 200:
                return []
            klines = resp.json()
            bars: List[Dict[str, Any]] = []
            for k in klines:
                ts_sec = int(k[0] // 1000)
                dt = datetime.fromtimestamp(ts_sec, tz=timezone.utc)
                date_str = dt.strftime("%Y-%m-%d %H:%M" if interval == "1h" else "%Y-%m-%d")
                o, h, l, c, v = float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[5])
                if c <= 0 or o <= 0:
                    continue
                bars.append({
                    "time": ts_sec,
                    "date": date_str,
                    "open": o,
                    "high": h,
                    "low": l,
                    "close": c,
                    "volume": v,
                })
            return bars
    except Exception as e:
        logger.warning(f"Binance klines error for {binance_symbol}: {e}")
        return []


def validate_ohlcv_dataframe(df: pd.DataFrame, source: str) -> DataValidationResult:
    """Validate OHLCV integrity and return quality score (adapted from validation_service.py)."""
    warnings: List[str] = []
    score = 100.0
    bar_count = len(df)

    if df.empty:
        return DataValidationResult(
            data_quality_score=0.0,
            confidence="Low",
            bar_count=0,
            source=source,
            warnings=["No OHLCV bars returned from market data providers."],
            is_valid=False,
        )

    if bar_count < 35:
        warnings.append(f"Insufficient history ({bar_count} bars; need >=35 for full indicator suite).")
        score -= 45
    elif bar_count < 100:
        warnings.append(f"Moderate history ({bar_count} bars); long-term EMA200 unavailable.")
        score -= 12
    elif bar_count < 200:
        warnings.append(f"History has {bar_count} bars; EMA200 requires >=200 bars.")
        score -= 5

    if (df["close"] <= 0).any() or (df["high"] < df["low"]).any():
        warnings.append("Detected invalid OHLC candle geometry (non-positive price or high < low).")
        score -= 25

    zero_vol_ratio = float((df["volume"] <= 0).mean())
    if zero_vol_ratio > 0.5:
        warnings.append(f"{zero_vol_ratio * 100:.0f}% of bars have zero reported volume.")
        score -= 10

    score = max(0.0, min(100.0, round(score, 1)))
    confidence: Literal["High", "Medium", "Low"] = (
        "High" if score >= 75 else ("Medium" if score >= 45 else "Low")
    )

    return DataValidationResult(
        data_quality_score=score,
        confidence=confidence,
        bar_count=bar_count,
        source=source,
        warnings=warnings,
        is_valid=bar_count >= 35 and score > 25,
    )


async def fetch_market_ohlcv(
    raw_symbol: str, timeframe: Literal["1h", "1d"] = "1d"
) -> Tuple[str, str, Literal["crypto", "equity"], pd.DataFrame, DataValidationResult]:
    """
    Fetch and validate OHLCV DataFrame for crypto or equity tickers.
    Returns (normalized_symbol, asset_name, asset_type, df, validation).
    """
    symbol, asset_type = normalize_symbol(raw_symbol)
    cache_key = f"ohlcv:{symbol}:{timeframe}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    bars: List[Dict[str, Any]] = []
    asset_name = symbol
    source = "Yahoo Finance v8"

    loop = asyncio.get_running_loop()

    # For crypto 1h, prefer Binance 500 bars for rich intraday SMC + historical pattern matching
    if asset_type == "crypto" and timeframe == "1h":
        bars = await _fetch_binance_klines(symbol, interval="1h", limit=500)
        if bars:
            source = "Binance Public Klines"
            asset_name = f"{symbol.split('-')[0]} / USD"

    if not bars:
        bars, asset_name = await loop.run_in_executor(None, _fetch_yahoo_chart_sync, symbol, timeframe)
        source = "Yahoo Finance v8"

    # Cross-fallback to Binance daily if Yahoo failed for a crypto ticker
    if not bars and asset_type == "crypto":
        bars = await _fetch_binance_klines(symbol, interval=timeframe, limit=500)
        if bars:
            source = "Binance Public Klines"
            asset_name = f"{symbol.split('-')[0]} / USD"

    if not bars:
        empty_df = pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"])
        validation = validate_ohlcv_dataframe(empty_df, source)
        return symbol, asset_name, asset_type, empty_df, validation

    df = pd.DataFrame(bars)
    df = df.dropna(subset=["open", "high", "low", "close"]).reset_index(drop=True)
    validation = validate_ohlcv_dataframe(df, source)

    result = (symbol, asset_name, asset_type, df, validation)
    if validation.is_valid:
        ttl = TTL_PRICE_1H if timeframe == "1h" else TTL_PRICE_1D
        cache.set(cache_key, result, ttl)
    return result
