"""
Deterministic Multi-Timeframe (MTF) Analysis Service.
Evaluates Trend, Momentum, and Signal across 5m, 15m, 1h, 4h, 1D, and 1W
from actual OHLCV candles and deterministic technical indicators.
"""
import asyncio
from typing import List, Literal, Tuple

from app.core.cache import TTL_ANALYSIS, cache
from app.models.schemas import MTFTimeframeRow
from app.services.agents import run_momentum_agent, run_trend_agent
from app.services.data_fetcher import fetch_market_ohlcv
from app.services.indicators import compute_indicators
from app.services.providers.yfinance_provider import INTRADAY_INTERVALS

MTF_CONFIG: List[Tuple[str, str, str]] = [
    ("5m", "5m", "5d"),
    ("15m", "15m", "1mo"),
    ("1h", "1h", "3mo"),
    ("4h", "4h", "6mo"),
    ("1d", "1D", "1y"),
    ("1wk", "1W", "5y"),
]


async def _analyze_single_timeframe(
    symbol: str, tf: str, label: str, range_str: str
) -> MTFTimeframeRow:
    try:
        _, _, _, df, validation, data_status, _, _ = await fetch_market_ohlcv(
            symbol, timeframe=tf, range_str=range_str
        )
        if not validation.is_valid or len(df) < 35:
            return MTFTimeframeRow(
                timeframe=tf,
                label=label,
                trend="Unavailable",
                momentum="Unavailable",
                signal=f"Insufficient bars ({len(df)}) from data source for {label} analysis.",
                data_status=data_status,
            )

        is_intraday = tf in INTRADAY_INTERVALS
        enriched, snap = compute_indicators(df, is_intraday=is_intraday)
        trend_res = run_trend_agent(enriched, snap)
        mom_res = run_momentum_agent(enriched, snap)

        trend_label: Literal["Bullish", "Bearish", "Neutral"] = (
            "Bullish"
            if trend_res.verdict == "BULLISH"
            else ("Bearish" if trend_res.verdict == "BEARISH" else "Neutral")
        )

        # Deterministic momentum strength classification
        abs_mom = abs(mom_res.score)
        if abs_mom >= 45:
            mom_label: Literal["Strong", "Weak", "Neutral"] = "Strong"
        elif mom_res.verdict == "CAUTION" or abs_mom < 25:
            mom_label = "Neutral"
        else:
            mom_label = "Weak"

        ema_rel = "above" if snap.price > snap.ema20 else "below"
        macd_rel = "MACD+" if snap.macd_histogram >= 0 else "MACD-"
        signal_text = (
            f"Price {ema_rel} EMA20 ({snap.ema20:,.2f}); "
            f"RSI {snap.rsi14:.1f}, {macd_rel} ({snap.macd_histogram:+.3f})"
        )

        return MTFTimeframeRow(
            timeframe=tf,
            label=label,
            trend=trend_label,
            momentum=mom_label,
            signal=signal_text,
            rsi14=snap.rsi14,
            price=snap.price,
            ema20=snap.ema20,
            ema50=snap.ema50,
            data_status=data_status,
        )
    except Exception as exc:
        return MTFTimeframeRow(
            timeframe=tf,
            label=label,
            trend="Unavailable",
            momentum="Unavailable",
            signal=f"Error computing {label} analysis: {exc}",
            data_status="STALE",
        )


async def compute_multi_timeframe_analysis(symbol: str, force_refresh: bool = False) -> List[MTFTimeframeRow]:
    clean = symbol.strip().upper()
    cache_key = f"mtf:{clean}"
    if not force_refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    rows = await asyncio.gather(
        *[
            _analyze_single_timeframe(clean, tf, label, rng)
            for tf, label, rng in MTF_CONFIG
        ]
    )
    cache.set(cache_key, rows, TTL_ANALYSIS)
    return list(rows)
