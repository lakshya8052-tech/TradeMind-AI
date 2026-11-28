"""
Unified Live Market Data & Validation Service.
Prioritizes:
  1. Binance Spot REST API (/api/v3/klines + /api/v3/ticker/24hr) for crypto pairs
  2. Yahoo Finance v8 Chart API (with meta.regularMarketPrice live overlay) for stocks/ETFs/indices
  3. Modular yfinance provider fallback (and 3m/2h/4h deterministic aggregation)
All cached with a 15-second TTL so live prices stay fresh.
"""
import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple
from zoneinfo import ZoneInfo

import httpx
import pandas as pd

from app.core.cache import TTL_LIVE_DATA, cache
from app.models.schemas import DataValidationResult
from app.services.instrument_master import instrument_master
from app.services.providers.base import DataFreshness, MarketSessionStatus
from app.services.providers.yfinance_provider import (
    DEFAULT_RANGE_FOR_INTERVAL,
    INTRADAY_INTERVALS,
    SUPPORTED_INTERVALS,
    market_provider,
)

logger = logging.getLogger(__name__)

IST = ZoneInfo("Asia/Kolkata")

CRYPTO_BASE_SYMBOLS = {
    "BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "AVAX", "DOT", "LINK", "MATIC", "UNI", "DOGE", "LTC", "ARB", "OP"
}

YAHOO_V8_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json,*/*",
}


def normalize_symbol(symbol: str) -> Tuple[str, Literal["crypto", "equity", "index"]]:
    """Normalize user symbol into provider-compatible ticker and asset type."""
    clean = symbol.strip().upper()
    if clean.endswith("-USD") or clean.endswith("-USDT"):
        return clean.replace("-USDT", "-USD"), "crypto"
    if clean in CRYPTO_BASE_SYMBOLS:
        return f"{clean}-USD", "crypto"
    if clean.endswith("USDT") and len(clean) > 4:
        base = clean[:-4]
        return f"{base}-USD", "crypto"

    inst = instrument_master.get_by_symbol(clean)
    if inst:
        asset_type: Literal["crypto", "equity", "index"] = (
            "index" if inst["exchange"] == "INDEX" or inst["symbol"].startswith("^") else "equity"
        )
        return inst["symbol"], asset_type

    if clean.startswith("^"):
        return clean, "index"
    return clean, "equity"


async def _fetch_binance_spot_live(
    yahoo_symbol: str, interval: str = "1h", limit: int = 500
) -> Tuple[List[Dict[str, Any]], Optional[float]]:
    """
    Fetch live OHLCV candles + 24hr ticker spot price concurrently from Binance Spot REST API
    and overlay ticker lastPrice onto the active final candle.
    """
    base = yahoo_symbol.split("-")[0].upper()
    binance_symbol = f"{base}USDT"
    klines_url = "https://api.binance.com/api/v3/klines"
    ticker_url = "https://api.binance.com/api/v3/ticker/24hr"
    binance_interval = {"1wk": "1w", "1mo": "1M"}.get(interval, interval)

    if binance_interval not in ("1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w", "1M"):
        return [], None

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            klines_req = client.get(
                klines_url,
                params={"symbol": binance_symbol, "interval": binance_interval, "limit": limit},
            )
            ticker_req = client.get(ticker_url, params={"symbol": binance_symbol})
            resp_k, resp_t = await asyncio.gather(klines_req, ticker_req, return_exceptions=True)

        if isinstance(resp_k, Exception) or resp_k.status_code != 200:
            return [], None

        klines = resp_k.json()
        live_price: Optional[float] = None
        if not isinstance(resp_t, Exception) and resp_t.status_code == 200:
            t_json = resp_t.json()
            if t_json.get("lastPrice"):
                live_price = float(t_json["lastPrice"])

        bars: List[Dict[str, Any]] = []
        is_intraday = interval in INTRADAY_INTERVALS
        for k in klines:
            ts_sec = int(k[0] // 1000)
            dt = datetime.fromtimestamp(ts_sec, tz=IST)
            date_str = dt.strftime("%Y-%m-%d %H:%M" if is_intraday else "%Y-%m-%d")
            o, h, l, c, v = float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[5])
            if c <= 0 or o <= 0:
                continue
            bars.append(
                {
                    "time": ts_sec,
                    "date": date_str,
                    "open": o,
                    "high": h,
                    "low": l,
                    "close": c,
                    "volume": v,
                }
            )

        if bars and live_price and live_price > 0:
            bars[-1]["close"] = live_price
            bars[-1]["high"] = max(bars[-1]["high"], live_price)
            bars[-1]["low"] = min(bars[-1]["low"], live_price)

        return bars, live_price
    except Exception as e:
        logger.warning(f"Binance live spot error for {binance_symbol}: {e}")
        return [], None


async def _fetch_yahoo_v8_live(
    symbol: str, interval: str, range_str: str
) -> Tuple[List[Dict[str, Any]], str, Optional[float]]:
    """
    Fetch OHLCV candles from Yahoo Finance v8 Chart API and overlay meta.regularMarketPrice
    onto the final candle when available.
    """
    if interval in ("3m", "2h", "4h"):
        # Aggregated intervals are handled by modular yfinance_provider
        return [], symbol, None

    yf_interval = "60m" if interval == "1h" else interval
    yf_range = range_str
    if interval == "1m" and yf_range not in ("1d", "5d"):
        yf_range = "5d"
    elif interval in ("5m", "15m", "30m") and yf_range not in ("1d", "5d", "1mo"):
        yf_range = "1mo"
    elif interval == "1h" and yf_range in ("5y", "max"):
        yf_range = "1y"

    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
    params = {"range": yf_range, "interval": yf_interval, "includePrePost": "false"}

    try:
        async with httpx.AsyncClient(timeout=10.0, headers=YAHOO_V8_HEADERS) as client:
            resp = await client.get(url, params=params)
            if resp.status_code != 200:
                return [], symbol, None
            payload = resp.json()

        results = payload.get("chart", {}).get("result", [])
        if not results:
            return [], symbol, None
        res = results[0]
        meta = res.get("meta", {})
        asset_name = str(meta.get("longName") or meta.get("shortName") or meta.get("symbol") or symbol)
        reg_price = meta.get("regularMarketPrice")
        live_price = float(reg_price) if reg_price is not None and float(reg_price) > 0 else None

        timestamps = res.get("timestamp", [])
        quote = res.get("indicators", {}).get("quote", [{}])[0]
        opens = quote.get("open", [])
        highs = quote.get("high", [])
        lows = quote.get("low", [])
        closes = quote.get("close", [])
        volumes = quote.get("volume", [])

        bars: List[Dict[str, Any]] = []
        seen = set()
        is_intraday = interval in INTRADAY_INTERVALS
        date_fmt = "%Y-%m-%d %H:%M" if is_intraday else "%Y-%m-%d"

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
            if ts_int in seen:
                continue
            seen.add(ts_int)
            dt = datetime.fromtimestamp(ts_int, tz=IST)
            bars.append(
                {
                    "time": ts_int,
                    "date": dt.strftime(date_fmt),
                    "open": float(o),
                    "high": float(h),
                    "low": float(l),
                    "close": float(c),
                    "volume": float(v or 0.0),
                }
            )

        bars.sort(key=lambda b: b["time"])
        if bars and live_price and live_price > 0:
            bars[-1]["close"] = live_price
            bars[-1]["high"] = max(bars[-1]["high"], live_price)
            bars[-1]["low"] = min(bars[-1]["low"], live_price)

        return bars, asset_name, live_price
    except Exception as e:
        logger.debug(f"Yahoo v8 fetch error for {symbol} ({interval}): {e}")
        return [], symbol, None


def validate_ohlcv_dataframe(
    df: pd.DataFrame, source: str, extra_warnings: Optional[List[str]] = None
) -> DataValidationResult:
    """Validate OHLCV integrity and return quality score."""
    warnings: List[str] = list(extra_warnings or [])
    score = 100.0
    bar_count = len(df)

    if df.empty:
        return DataValidationResult(
            data_quality_score=0.0,
            confidence="Low",
            bar_count=0,
            source=source,
            warnings=warnings + ["No OHLCV bars returned from market data providers."],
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
    raw_symbol: str,
    timeframe: str = "1d",
    range_str: Optional[str] = None,
    force_refresh: bool = False,
) -> Tuple[
    str,
    str,
    Literal["crypto", "equity", "index"],
    pd.DataFrame,
    DataValidationResult,
    DataFreshness,
    MarketSessionStatus,
    Optional[str],
]:
    """
    Fetch and validate live/historical OHLCV DataFrame:
      - Crypto: Binance Spot REST API (klines + 24hr ticker live overlay)
      - Stocks/ETFs/Indices: Yahoo Finance v8 Chart API (with regularMarketPrice overlay) -> yfinance fallback
    Cached for 15 seconds.
    """
    tf = timeframe if timeframe in SUPPORTED_INTERVALS else "1d"
    eff_range = range_str or DEFAULT_RANGE_FOR_INTERVAL.get(tf, "1y")
    symbol, asset_type = normalize_symbol(raw_symbol)

    inst = instrument_master.get_by_symbol(symbol)
    cache_key = f"ohlcv:v3:{symbol}:{tf}:{eff_range}"
    if not force_refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    market_status: MarketSessionStatus = market_provider.get_market_status()
    data_status: DataFreshness = "HISTORICAL"
    notice: Optional[str] = None
    asset_name = inst["name"] if inst else symbol
    source = "Yahoo Finance v8"
    df = pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"])
    extra_warnings: List[str] = []

    # 1. Crypto: prioritize Binance Spot Live API
    if asset_type == "crypto":
        bars, live_px = await _fetch_binance_spot_live(symbol, interval=tf, limit=500)
        if bars:
            df = pd.DataFrame(bars)
            source = "Binance Spot Live"
            asset_name = f"{symbol.split('-')[0]} / USD"
            data_status = "LIVE" if live_px else "DELAYED"
            market_status = "OPEN"

    # 2. Equities / Indices: prioritize Yahoo Finance v8 with regularMarketPrice overlay
    if df.empty and asset_type != "crypto":
        v8_bars, v8_name, v8_live = await _fetch_yahoo_v8_live(symbol, tf, eff_range)
        if v8_bars:
            df = pd.DataFrame(v8_bars)
            if not inst or not inst.get("name"):
                asset_name = v8_name
            source = "Yahoo Finance v8 Live" if v8_live else "Yahoo Finance v8"
            data_status = "DELAYED" if market_status == "OPEN" else "HISTORICAL"

    # 3. Fallback to modular yfinance_provider (also handles 3m/2h/4h aggregation)
    if df.empty:
        candle_res = await market_provider.fetch_candles(
            symbol=symbol,
            interval=tf,
            range_str=eff_range,
            force_refresh=force_refresh,
        )
        df = candle_res.df
        if inst and inst.get("name"):
            asset_name = inst["name"]
        elif candle_res.asset_name:
            asset_name = candle_res.asset_name
        source = candle_res.source
        data_status = candle_res.data_status
        market_status = candle_res.market_status
        notice = candle_res.notice
        extra_warnings.extend(candle_res.warnings)

    if df.empty:
        validation = validate_ohlcv_dataframe(df, source, extra_warnings)
        return symbol, asset_name, asset_type, df, validation, data_status, market_status, notice

    nan_rows = int(df[["open", "high", "low", "close"]].isna().any(axis=1).sum())
    if nan_rows > 0:
        extra_warnings.append(f"Dropped {nan_rows} malformed row(s) with missing OHLC values from upstream feed.")
    df = df.dropna(subset=["open", "high", "low", "close"]).reset_index(drop=True)
    validation = validate_ohlcv_dataframe(df, source, extra_warnings)

    result = (symbol, asset_name, asset_type, df, validation, data_status, market_status, notice)
    if validation.is_valid:
        cache.set(cache_key, result, TTL_LIVE_DATA)
    return result
