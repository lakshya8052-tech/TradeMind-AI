"""
Deterministic Quant & Technical Indicator Engine (Pandas / NumPy).
Computes RSI(14), EMA(9/20/50/200), MACD(12,26,9), ATR(14), Bollinger Bands(20,2),
Session-anchored intraday VWAP (where volume is available), Volume SMA(20) ratio,
and swing high/low structure.
"""
from typing import List, Optional, Tuple
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

from app.models.schemas import CandleBar, IndicatorSnapshot

IST = ZoneInfo("Asia/Kolkata")


def compute_indicators(
    df: pd.DataFrame, is_intraday: bool = False
) -> Tuple[pd.DataFrame, IndicatorSnapshot]:
    """Enrich OHLCV DataFrame with technical indicators and return latest snapshot."""
    work = df.copy()
    close = work["close"].astype(float)
    high = work["high"].astype(float)
    low = work["low"].astype(float)
    volume = work["volume"].astype(float)

    # EMAs & SMA20
    work["ema9"] = close.ewm(span=9, adjust=False).mean()
    work["ema20"] = close.ewm(span=20, adjust=False).mean()
    work["sma20"] = close.rolling(window=20, min_periods=5).mean().bfill().fillna(close)
    work["ema50"] = close.ewm(span=50, adjust=False).mean()
    work["ema200"] = close.ewm(span=200, adjust=False).mean() if len(work) >= 200 else np.nan

    # Wilder's RSI(14)
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    work["rsi14"] = (100.0 - (100.0 / (1.0 + rs))).fillna(50.0)

    # Stochastic RSI (14, 14, 3, 3)
    rsi_min = work["rsi14"].rolling(window=14, min_periods=5).min()
    rsi_max = work["rsi14"].rolling(window=14, min_periods=5).max()
    rsi_span = (rsi_max - rsi_min).replace(0.0, np.nan)
    stoch_raw = (((work["rsi14"] - rsi_min) / rsi_span) * 100.0).fillna(50.0).clip(0.0, 100.0)
    work["stoch_rsi_k"] = stoch_raw.rolling(window=3, min_periods=1).mean()
    work["stoch_rsi_d"] = work["stoch_rsi_k"].rolling(window=3, min_periods=1).mean()

    # MACD(12, 26, 9)
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    work["macd"] = ema12 - ema26
    work["macd_signal"] = work["macd"].ewm(span=9, adjust=False).mean()
    work["macd_histogram"] = work["macd"] - work["macd_signal"]

    # ATR(14) & candle range / volatility contraction-expansion
    prev_close_series = close.shift(1)
    candle_range = (high - low).abs()
    work["candle_range"] = candle_range
    work["avg_candle_range"] = candle_range.rolling(window=20, min_periods=1).mean()
    tr = pd.concat(
        [
            high - low,
            (high - prev_close_series).abs(),
            (low - prev_close_series).abs(),
        ],
        axis=1,
    ).max(axis=1)
    work["atr14"] = tr.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean().bfill().fillna(high - low).fillna(0.0)
    work["atr_pct"] = ((work["atr14"] / close.replace(0.0, np.nan)) * 100.0).fillna(0.0)

    # Bollinger Bands(20, 2)
    bb_mid = close.rolling(window=20, min_periods=5).mean()
    bb_std = close.rolling(window=20, min_periods=5).std(ddof=0).fillna(0.0)
    work["bb_middle"] = bb_mid.bfill().fillna(close)
    work["bb_upper"] = work["bb_middle"] + 2.0 * bb_std
    work["bb_lower"] = work["bb_middle"] - 2.0 * bb_std
    work["bb_width_pct"] = (
        ((work["bb_upper"] - work["bb_lower"]) / work["bb_middle"].replace(0.0, np.nan)) * 100.0
    ).fillna(0.0)

    # Session-anchored VWAP (only meaningful for intraday bars with reported volume > 0)
    if is_intraday and float(volume.sum()) > 0:
        typical_price = (high + low + close) / 3.0
        tp_vol = typical_price * volume
        dt_dates = pd.to_datetime(work["time"], unit="s", utc=True).dt.tz_convert(IST).dt.date
        cum_tp_vol = tp_vol.groupby(dt_dates).cumsum()
        cum_vol = volume.groupby(dt_dates).cumsum().replace(0.0, np.nan)
        work["vwap"] = cum_tp_vol / cum_vol
    else:
        work["vwap"] = np.nan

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

    px_digits = 4 if price < 10 else 2

    # OHLCV-derived buying/selling pressure proxy (candle close-location value)
    latest_span = float(last["high"]) - float(last["low"])
    if latest_span > 0:
        buy_proxy = max(0.0, min(100.0, ((price - float(last["low"])) / latest_span) * 100.0))
    else:
        buy_proxy = 50.0
    sell_proxy = 100.0 - buy_proxy

    # Volatility expansion vs contraction regime
    bb_w_series = work["bb_width_pct"].tail(20)
    bb_w_avg = float(bb_w_series.mean()) if not bb_w_series.empty else float(last["bb_width_pct"])
    latest_bb_w = float(last["bb_width_pct"])
    if bb_w_avg > 0 and latest_bb_w >= bb_w_avg * 1.2:
        vol_regime = "EXPANDING"
    elif bb_w_avg > 0 and latest_bb_w <= bb_w_avg * 0.8:
        vol_regime = "CONTRACTING"
    else:
        vol_regime = "NORMAL"

    snapshot = IndicatorSnapshot(
        price=_r(price, px_digits),
        prev_close=_r(p_close, px_digits),
        change_pct=_r(change_pct, 2),
        rsi14=_r(last["rsi14"], 2),
        ema9=_r(last["ema9"], px_digits) if pd.notna(last["ema9"]) else None,
        ema20=_r(last["ema20"], px_digits),
        ema50=_r(last["ema50"], px_digits),
        ema200=_r(last["ema200"], px_digits) if pd.notna(last["ema200"]) else None,
        macd=_r(last["macd"], 4),
        macd_signal=_r(last["macd_signal"], 4),
        macd_histogram=_r(last["macd_histogram"], 4),
        atr14=_r(last["atr14"], px_digits),
        atr_pct=_r(last["atr_pct"], 2),
        bb_upper=_r(last["bb_upper"], px_digits),
        bb_middle=_r(last["bb_middle"], px_digits),
        bb_lower=_r(last["bb_lower"], px_digits),
        vwap=_r(last["vwap"], px_digits) if pd.notna(last["vwap"]) else None,
        volume=float(last["volume"]),
        volume_sma20=float(last["volume_sma20"]),
        volume_ratio=_r(last["volume_ratio"], 2),
        recent_swing_high=_r(recent_swing_high, px_digits),
        recent_swing_low=_r(recent_swing_low, px_digits),
        sma20=_r(last["sma20"], px_digits) if pd.notna(last["sma20"]) else None,
        stoch_rsi_k=_r(last["stoch_rsi_k"], 2) if pd.notna(last["stoch_rsi_k"]) else None,
        stoch_rsi_d=_r(last["stoch_rsi_d"], 2) if pd.notna(last["stoch_rsi_d"]) else None,
        avg_candle_range=_r(last["avg_candle_range"], px_digits) if pd.notna(last["avg_candle_range"]) else None,
        volatility_regime=vol_regime,
        buying_pressure_proxy_pct=_r(buy_proxy, 1),
        selling_pressure_proxy_pct=_r(sell_proxy, 1),
    )

    return work, snapshot


def _opt_round(val: object, digits: int = 4) -> Optional[float]:
    if pd.isna(val):
        return None
    return round(float(val), digits)


def dataframe_to_candles(df: pd.DataFrame, max_bars: int = 500) -> List[CandleBar]:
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
                ema9=_opt_round(row.get("ema9"), 4),
                ema20=_opt_round(row.get("ema20"), 4),
                ema50=_opt_round(row.get("ema50"), 4),
                ema200=_opt_round(row.get("ema200"), 4),
                bb_upper=_opt_round(row.get("bb_upper"), 4),
                bb_middle=_opt_round(row.get("bb_middle"), 4),
                bb_lower=_opt_round(row.get("bb_lower"), 4),
                rsi14=_opt_round(row.get("rsi14"), 2),
                macd=_opt_round(row.get("macd"), 4),
                macd_signal=_opt_round(row.get("macd_signal"), 4),
                macd_histogram=_opt_round(row.get("macd_histogram"), 4),
                vwap=_opt_round(row.get("vwap"), 4),
            )
        )
    return candles
