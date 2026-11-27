"""
Deterministic Quant & Technical Indicator Engine (Pandas / NumPy).
Computes RSI(14), EMA(20/50/200), MACD(12,26,9), ATR(14), Bollinger Bands(20,2),
Volume SMA(20) ratio, and swing high/low structure.
"""
from typing import List, Tuple

import numpy as np
import pandas as pd

from app.models.schemas import CandleBar, IndicatorSnapshot


def compute_indicators(df: pd.DataFrame) -> Tuple[pd.DataFrame, IndicatorSnapshot]:
    """Enrich OHLCV DataFrame with technical indicators and return latest snapshot."""
    work = df.copy()
    close = work["close"].astype(float)
    high = work["high"].astype(float)
    low = work["low"].astype(float)
    volume = work["volume"].astype(float)

    # EMAs
    work["ema20"] = close.ewm(span=20, adjust=False).mean()
    work["ema50"] = close.ewm(span=50, adjust=False).mean()
    work["ema200"] = close.ewm(span=200, adjust=False).mean() if len(work) >= 200 else np.nan

    # Wilder's RSI(14)
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    work["rsi14"] = 100.0 - (100.0 / (1.0 + rs))
    work["rsi14"] = work["rsi14"].fillna(50.0)

    # MACD(12, 26, 9)
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    work["macd"] = ema12 - ema26
    work["macd_signal"] = work["macd"].ewm(span=9, adjust=False).mean()
    work["macd_histogram"] = work["macd"] - work["macd_signal"]

    # ATR(14)
    prev_close = close.shift(1)
    tr = pd.concat(
        [
            high - low,
            (high - prev_close).abs(),
            (low - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    work["atr14"] = tr.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean().bfill()
    work["atr_pct"] = (work["atr14"] / close.replace(0.0, np.nan)) * 100.0

    # Bollinger Bands(20, 2)
    bb_mid = close.rolling(window=20, min_periods=5).mean()
    bb_std = close.rolling(window=20, min_periods=5).std(ddof=0).fillna(0.0)
    work["bb_middle"] = bb_mid.bfill()
    work["bb_upper"] = work["bb_middle"] + 2.0 * bb_std
    work["bb_lower"] = work["bb_middle"] - 2.0 * bb_std

    # Volume SMA(20) ratio
    vol_sma = volume.rolling(window=20, min_periods=1).mean()
    work["volume_sma20"] = vol_sma
    work["volume_ratio"] = np.where(vol_sma > 0, volume / vol_sma, 1.0)

    # Distance from EMA20 (%) and normalized MACD histogram for pattern matching
    work["ema20_dist_pct"] = ((close - work["ema20"]) / work["ema20"].replace(0.0, np.nan)) * 100.0
    work["macd_hist_norm"] = (work["macd_histogram"] / close.replace(0.0, np.nan)) * 100.0

    # Swing highs/lows (5-bar centered fractal pivots)
    work["is_swing_high"] = (
        (high >= high.shift(1))
        & (high >= high.shift(2))
        & (high > high.shift(-1))
        & (high > high.shift(-2))
    ).fillna(False)
    work["is_swing_low"] = (
        (low <= low.shift(1))
        & (low <= low.shift(2))
        & (low < low.shift(-1))
        & (low < low.shift(-2))
    ).fillna(False)

    last = work.iloc[-1]
    prev = work.iloc[-2] if len(work) >= 2 else last
    price = float(last["close"])
    p_close = float(prev["close"])
    change_pct = ((price - p_close) / p_close * 100.0) if p_close > 0 else 0.0

    swing_highs = work[work["is_swing_high"]]["high"]
    swing_lows = work[work["is_swing_low"]]["low"]
    recent_swing_high = float(swing_highs.iloc[-1]) if not swing_highs.empty else float(high.tail(20).max())
    recent_swing_low = float(swing_lows.iloc[-1]) if not swing_lows.empty else float(low.tail(20).min())

    def _r(val: float, digits: int = 2) -> float:
        return round(float(val), digits)

    snapshot = IndicatorSnapshot(
        price=_r(price, 4 if price < 10 else 2),
        prev_close=_r(p_close, 4 if p_close < 10 else 2),
        change_pct=_r(change_pct, 2),
        rsi14=_r(last["rsi14"], 2),
        ema20=_r(last["ema20"], 4 if price < 10 else 2),
        ema50=_r(last["ema50"], 4 if price < 10 else 2),
        ema200=_r(last["ema200"], 4 if price < 10 else 2) if pd.notna(last["ema200"]) else None,
        macd=_r(last["macd"], 4),
        macd_signal=_r(last["macd_signal"], 4),
        macd_histogram=_r(last["macd_histogram"], 4),
        atr14=_r(last["atr14"], 4 if price < 10 else 2),
        atr_pct=_r(last["atr_pct"], 2),
        bb_upper=_r(last["bb_upper"], 4 if price < 10 else 2),
        bb_middle=_r(last["bb_middle"], 4 if price < 10 else 2),
        bb_lower=_r(last["bb_lower"], 4 if price < 10 else 2),
        volume=float(last["volume"]),
        volume_sma20=float(last["volume_sma20"]),
        volume_ratio=_r(last["volume_ratio"], 2),
        recent_swing_high=_r(recent_swing_high, 4 if price < 10 else 2),
        recent_swing_low=_r(recent_swing_low, 4 if price < 10 else 2),
    )

    return work, snapshot


def dataframe_to_candles(df: pd.DataFrame, max_bars: int = 180) -> List[CandleBar]:
    """Convert enriched DataFrame to chart-ready CandleBar list."""
    tail = df.tail(max_bars)
    candles: List[CandleBar] = []
    for _, row in tail.iterrows():
        candles.append(
            CandleBar(
                time=int(row["time"]),
                date=str(row["date"]),
                open=round(float(row["open"]), 4),
                high=round(float(row["high"]), 4),
                low=round(float(row["low"]), 4),
                close=round(float(row["close"]), 4),
                volume=round(float(row["volume"]), 2),
                ema20=round(float(row["ema20"]), 4) if pd.notna(row["ema20"]) else None,
                ema50=round(float(row["ema50"]), 4) if pd.notna(row["ema50"]) else None,
            )
        )
    return candles
