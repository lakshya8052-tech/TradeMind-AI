"""
Strict Market Data Validation Engine (First Priority Gate).
Validates metadata, completeness (no missing OHLCV), candle geometry, timestamp monotonicity,
unexpected sequence gaps, minimum history, and session/freshness integrity.
Never invents missing candles or promotes historical data to LIVE.
"""
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import List, Literal, Optional
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

IST = ZoneInfo("Asia/Kolkata")

INTERVAL_SECONDS = {
    "1m": 60,
    "3m": 180,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "2h": 7200,
    "4h": 14400,
    "1d": 86400,
    "1wk": 604800,
    "1mo": 2592000,
}


@dataclass
class DataValidationConfig:
    min_candles: int = 50
    stale_intraday_max_minutes: int = 45
    stale_live_max_minutes: int = 30
    max_gap_multiplier: float = 2.5
    check_gaps_recent_bars: int = 40


@dataclass
class StrictDataValidationReport:
    is_valid: bool
    reason_code: Optional[str] = None
    failures: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    bar_count: int = 0
    latest_timestamp: Optional[int] = None
    latest_date: Optional[str] = None
    volume_reliable: bool = True
    is_live_opportunity: bool = False
    effective_data_status: Literal["LIVE", "DELAYED", "HISTORICAL", "STALE"] = "HISTORICAL"
    quality_score: float = 0.0


def validate_market_data(
    *,
    symbol: str,
    exchange: str,
    timeframe: str,
    df: Optional[pd.DataFrame],
    current_price: Optional[float],
    data_status: str,
    market_status: str,
    data_source: str,
    last_updated: str,
    asset_type: Literal["crypto", "equity", "index"] = "equity",
    now_ts: Optional[int] = None,
    config: Optional[DataValidationConfig] = None,
) -> StrictDataValidationReport:
    """
    Strictly validate market data before any quantitative setup evaluation runs.
    Any failure sets is_valid=False with explicit reason_code so caller returns NO_VALID_SETUP.
    """
    cfg = config or DataValidationConfig()
    failures: List[str] = []
    warnings: List[str] = []
    reason_code: Optional[str] = None

    def _fail(code: str, msg: str) -> StrictDataValidationReport:
        failures.append(msg)
        return StrictDataValidationReport(
            is_valid=False,
            reason_code=code,
            failures=failures,
            warnings=warnings,
            bar_count=0 if df is None else len(df),
            effective_data_status="STALE" if code == "STALE_MARKET_DATA" else "HISTORICAL",
            quality_score=0.0,
        )

    if df is None or not isinstance(df, pd.DataFrame) or df.empty:
        return _fail("MARKET_DATA_UNAVAILABLE", "OHLCV candle dataset is empty or unavailable.")

    if not symbol or not exchange or not timeframe or not data_source or not last_updated:
        return _fail("MISSING_METADATA", "Required symbol, exchange, timeframe, source, or timestamp metadata missing.")

    if current_price is None or not np.isfinite(current_price) or float(current_price) <= 0:
        return _fail("MISSING_PRICE", "Current or latest available price is missing or non-positive.")

    required_cols = ["time", "open", "high", "low", "close", "volume"]
    missing_cols = [c for c in required_cols if c not in df.columns]
    if missing_cols:
        return _fail("MISSING_OHLCV_COLUMNS", f"Missing required OHLCV columns: {missing_cols}")

    work = df.copy()
    numeric_cols = ["time", "open", "high", "low", "close", "volume"]
    for col in numeric_cols:
        series = pd.to_numeric(work[col], errors="coerce")
        if series.isna().any() or np.isinf(series).any():
            return _fail("MISSING_OHLCV_VALUES", f"Missing, NaN, or infinite values detected in column '{col}'.")
        work[col] = series.astype(float)

    # Timestamp checks: strictly positive and strictly increasing (no duplicates or inversions)
    times = work["time"].values
    if (times <= 0).any():
        return _fail("INVALID_TIMESTAMPS", "Non-positive candle timestamps detected.")

    if work["time"].duplicated().any():
        return _fail("DUPLICATE_CANDLES", "Duplicate candle timestamps detected in OHLCV sequence.")

    if len(times) >= 2 and (np.diff(times) <= 0).any():
        return _fail("INVALID_TIMESTAMPS", "Non-monotonic candle timestamps detected.")

    # Malformed candle geometry checks
    bad_prices = (
        (work["open"] <= 0)
        | (work["high"] <= 0)
        | (work["low"] <= 0)
        | (work["close"] <= 0)
        | (work["volume"] < 0)
    )
    if bad_prices.any():
        return _fail("INVALID_CANDLE_STRUCTURE", "Non-positive OHLC price or negative volume detected.")

    bad_geometry = (
        (work["high"] < work["low"])
        | (work["high"] < work["open"])
        | (work["high"] < work["close"])
        | (work["low"] > work["open"])
        | (work["low"] > work["close"])
    )
    if bad_geometry.any():
        return _fail(
            "INVALID_CANDLE_STRUCTURE",
            "Malformed candle detected: violated high >= max(open, close) or low <= min(open, close).",
        )

    # Sufficient historical candles
    bar_count = len(work)
    if bar_count < cfg.min_candles:
        return _fail(
            "INSUFFICIENT_CANDLES",
            f"Insufficient candle history ({bar_count} bars; minimum {cfg.min_candles} required).",
        )

    # Unexpected gaps in recent candle sequences
    step_sec = INTERVAL_SECONDS.get(timeframe, 86400)
    recent_tail = work.tail(cfg.check_gaps_recent_bars).reset_index(drop=True)
    if len(recent_tail) >= 3:
        recent_times = recent_tail["time"].values
        deltas = np.diff(recent_times)
        if timeframe == "1d":
            # Allow weekends / up to 6-day long holiday stretches cleanly; reject multi-week holes
            if (deltas > 7 * 86400).any():
                return _fail("CANDLE_SEQUENCE_GAP", "Unexpected multi-week gap detected in daily candle sequence.")
        elif timeframe in ("1wk", "1mo"):
            if (deltas > step_sec * 2.5).any():
                return _fail("CANDLE_SEQUENCE_GAP", "Unexpected gap detected in higher-timeframe candle sequence.")
        else:
            # Intraday intervals
            if asset_type == "crypto":
                if (deltas > step_sec * cfg.max_gap_multiplier).any():
                    return _fail("CANDLE_SEQUENCE_GAP", "Unexpected intraday gap detected in 24/7 crypto candles.")
            else:
                # For NSE/BSE/equities, check same-IST-session consecutive bars only
                dt_ist = pd.to_datetime(recent_times, unit="s", utc=True).tz_convert(IST)
                dates = dt_ist.date
                for i in range(len(deltas)):
                    if dates[i] == dates[i + 1] and deltas[i] > step_sec * cfg.max_gap_multiplier:
                        return _fail(
                            "CANDLE_SEQUENCE_GAP",
                            f"Unexpected intraday candle gap ({int(deltas[i])}s vs expected {step_sec}s) within session.",
                        )

    # Freshness, session awareness, and anti-mislabelling
    latest_ts = int(work["time"].iloc[-1])
    latest_date = str(work["date"].iloc[-1]) if "date" in work.columns else str(latest_ts)
    ref_now = now_ts if now_ts is not None else int(datetime.now(timezone.utc).timestamp())
    age_seconds = max(0, ref_now - latest_ts)

    norm_status = str(data_status).upper()
    norm_mkt = str(market_status).upper()

    if norm_status == "STALE":
        return _fail("STALE_MARKET_DATA", "Market data is explicitly marked STALE.")

    if asset_type != "crypto" and norm_mkt == "CLOSED" and norm_status == "LIVE":
        return _fail(
            "MISLABELED_LIVE_DATA",
            "Market is CLOSED: historical/closed-session equity data must not be labelled LIVE.",
        )

    if norm_status == "LIVE":
        max_live_age = max(cfg.stale_live_max_minutes * 60, step_sec * 2)
        if age_seconds > max_live_age:
            return _fail(
                "STALE_MARKET_DATA",
                f"Data labelled LIVE is stale ({age_seconds}s old; max allowed {max_live_age}s).",
            )

    if norm_mkt == "OPEN" and step_sec < 86400:
        max_open_age = max(cfg.stale_intraday_max_minutes * 60, step_sec * 3)
        if age_seconds > max_open_age:
            return _fail(
                "STALE_MARKET_DATA",
                f"Intraday candle data is stale during OPEN session ({age_seconds}s old).",
            )

    # Volume reliability detection (e.g. Yahoo indices report 0 volume)
    zero_vol_ratio = float((work["volume"].tail(20) <= 0).mean())
    volume_reliable = zero_vol_ratio <= 0.25
    if not volume_reliable:
        warnings.append("Volume feed has >25% zero-volume bars; volume-gated breakouts disabled.")

    effective_status: Literal["LIVE", "DELAYED", "HISTORICAL", "STALE"]
    if norm_status in ("LIVE", "DELAYED", "HISTORICAL"):
        effective_status = norm_status  # type: ignore[assignment]
    else:
        effective_status = "HISTORICAL"

    is_live_opportunity = (norm_mkt == "OPEN") and (effective_status in ("LIVE", "DELAYED"))

    # Deterministic data quality score based on verified completeness checks
    q_score = 100.0
    if bar_count < 200:
        q_score -= 10.0
        warnings.append(f"History length is {bar_count} bars (<200 bars; EMA200 unavailable).")
    if not volume_reliable:
        q_score -= 15.0
    if effective_status == "HISTORICAL":
        q_score -= 5.0
    q_score = round(max(0.0, min(100.0, q_score)), 1)

    return StrictDataValidationReport(
        is_valid=True,
        reason_code=None,
        failures=[],
        warnings=warnings,
        bar_count=bar_count,
        latest_timestamp=latest_ts,
        latest_date=latest_date,
        volume_reliable=volume_reliable,
        is_live_opportunity=is_live_opportunity,
        effective_data_status=effective_status,
        quality_score=q_score,
    )
