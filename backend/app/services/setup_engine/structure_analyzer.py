"""
Deterministic Market Structure & Price Action Analyzer.
Computes swing highs/lows, support/resistance clusters, HH/HL vs LH/LL structure,
confirmed closed-candle breakouts vs false intrabar pokes, retests, rejections,
consolidation regimes, and verified candlestick patterns strictly from OHLCV data.
"""
from dataclasses import dataclass, field
from typing import List, Literal

import pandas as pd

from app.models.schemas import IndicatorSnapshot


@dataclass
class MarketStructure:
    trend_direction: Literal["BULLISH", "BEARISH", "SIDEWAYS"]
    trend_strength: float  # Deterministic 0..100 structure alignment strength
    ema_alignment: Literal["BULLISH", "BEARISH", "MIXED"]
    swing_pattern: Literal["HH_HL", "LH_LL", "RANGE", "MIXED"]
    nearest_support: float
    nearest_resistance: float
    prior_support: float
    prior_resistance: float
    range_high: float
    range_low: float
    is_consolidating: bool
    confirmed_breakout_up: bool
    confirmed_breakdown_down: bool
    false_breakout_up: bool
    false_breakdown_down: bool
    retest_bullish: bool
    retest_bearish: bool
    bullish_rejection: bool
    bearish_rejection: bool
    breakout_level: float = 0.0
    detected_patterns: List[str] = field(default_factory=list)
    structure_notes: List[str] = field(default_factory=list)


def _cluster_levels(levels: List[float], tolerance: float) -> List[float]:
    if not levels:
        return []
    sorted_vals = sorted(levels)
    clusters: List[List[float]] = [[sorted_vals[0]]]
    for val in sorted_vals[1:]:
        if abs(val - clusters[-1][-1]) <= tolerance:
            clusters[-1].append(val)
        else:
            clusters.append([val])
    # Represent each cluster by its arithmetic mean
    return [round(sum(c) / len(c), 4) for c in clusters]


def analyze_market_structure(df: pd.DataFrame, snap: IndicatorSnapshot) -> MarketStructure:
    """Analyze price structure, S/R levels, breakouts, retests, and candle confirmations."""
    work = df.reset_index(drop=True)
    price = float(snap.price)
    atr = max(float(snap.atr14), price * 0.002)

    lookback = work.tail(min(80, len(work)))
    prior_window = work.iloc[max(0, len(work) - 60) : max(0, len(work) - 1)]

    # 1. Swing levels from fractal pivots (excluding current unclosed edge artifact via prior_window)
    sh_series = prior_window[prior_window["is_swing_high"]]["high"].tolist() if "is_swing_high" in prior_window else []
    sl_series = prior_window[prior_window["is_swing_low"]]["low"].tolist() if "is_swing_low" in prior_window else []

    if len(sh_series) < 2:
        # Derive local 3-bar peaks inside prior bars
        h_vals = prior_window["high"].values
        sh_series = [
            float(h_vals[i])
            for i in range(1, len(h_vals) - 1)
            if h_vals[i] >= h_vals[i - 1] and h_vals[i] > h_vals[i + 1]
        ]
    if len(sl_series) < 2:
        l_vals = prior_window["low"].values
        sl_series = [
            float(l_vals[i])
            for i in range(1, len(l_vals) - 1)
            if l_vals[i] <= l_vals[i - 1] and l_vals[i] < l_vals[i + 1]
        ]

    res_clusters = _cluster_levels(sh_series, tolerance=0.45 * atr)
    sup_clusters = _cluster_levels(sl_series, tolerance=0.45 * atr)

    prev_close = float(work["close"].iloc[-2]) if len(work) >= 2 else price
    high_20 = float(prior_window["high"].tail(25).max()) if not prior_window.empty else price
    low_20 = float(prior_window["low"].tail(25).min()) if not prior_window.empty else price

    # Immediate resistance strictly near/above prev_close (for breakout checks), plus overall nearest S/R
    res_above_price = [r for r in res_clusters if r >= price * 0.992]
    sup_below_price = [s for s in sup_clusters if s <= price * 1.008]

    nearest_resistance = min(res_above_price) if res_above_price else (max(res_clusters) if res_clusters else high_20)
    nearest_support = max(sup_below_price) if sup_below_price else (min(sup_clusters) if sup_clusters else low_20)

    # Prior resistance broken or currently tested (strictly anchored to prior bars, not today's bar)
    res_candidates_prior = [r for r in res_clusters if r >= prev_close * 0.98]
    prior_resistance = min(res_candidates_prior) if res_candidates_prior else high_20
    sup_candidates_prior = [s for s in sup_clusters if s <= prev_close * 1.02]
    prior_support = max(sup_candidates_prior) if sup_candidates_prior else low_20

    # Range bounds over recent ~35 bars excluding final breakout bar
    range_slice = work.iloc[max(0, len(work) - 35) : max(0, len(work) - 1)]
    range_high = float(range_slice["high"].max()) if not range_slice.empty else high_20
    range_low = float(range_slice["low"].min()) if not range_slice.empty else low_20

    # 2. EMA alignment
    ema20, ema50, ema200 = float(snap.ema20), float(snap.ema50), snap.ema200
    if ema20 > ema50 and price > ema50 and (ema200 is None or ema50 >= ema200 * 0.995):
        ema_alignment: Literal["BULLISH", "BEARISH", "MIXED"] = "BULLISH"
    elif ema20 < ema50 and price < ema50 and (ema200 is None or ema50 <= ema200 * 1.005):
        ema_alignment = "BEARISH"
    else:
        ema_alignment = "MIXED"

    # 3. HH/HL vs LH/LL swing pattern
    swing_pattern: Literal["HH_HL", "LH_LL", "RANGE", "MIXED"] = "MIXED"
    if len(sh_series) >= 2 and len(sl_series) >= 2:
        hh = sh_series[-1] > sh_series[-2]
        hl = sl_series[-1] > sl_series[-2]
        lh = sh_series[-1] < sh_series[-2]
        ll = sl_series[-1] < sl_series[-2]
        if hh and hl:
            swing_pattern = "HH_HL"
        elif lh and ll:
            swing_pattern = "LH_LL"
        elif abs(sh_series[-1] - sh_series[-2]) <= 1.2 * atr and abs(sl_series[-1] - sl_series[-2]) <= 1.2 * atr:
            swing_pattern = "RANGE"

    # Consolidation check (low drift over recent 15 bars relative to ATR)
    consol_window = work.tail(15)
    net_drift = abs(float(consol_window["close"].iloc[-1]) - float(consol_window["close"].iloc[0]))
    span_15 = float(consol_window["high"].max() - consol_window["low"].min())
    is_consolidating = (span_15 <= 5.5 * atr and net_drift <= 1.8 * atr) or (
        swing_pattern == "RANGE" and snap.volatility_regime == "CONTRACTING"
    )

    # 4. Trend direction & deterministic strength (0..100)
    strength = 0.0
    notes: List[str] = []
    if len(work) >= 6:
        ema20_prev5 = float(work["ema20"].iloc[-6])
        ema20_slope = ((ema20 - ema20_prev5) / ema20_prev5 * 100.0) if ema20_prev5 > 0 else 0.0
    else:
        ema20_slope = 0.0

    ema_spread_atr = abs(ema20 - ema50) / atr

    if ema_alignment == "BULLISH" and swing_pattern == "HH_HL":
        trend_direction: Literal["BULLISH", "BEARISH", "SIDEWAYS"] = "BULLISH"
        strength += 65.0 + min(20.0, ema_spread_atr * 8.0) + (15.0 if ema20_slope > 0.2 else 5.0)
        notes.append("HH/HL swing progression with bullish EMA alignment")
    elif ema_alignment == "BEARISH" and swing_pattern == "LH_LL":
        trend_direction = "BEARISH"
        strength += 65.0 + min(20.0, ema_spread_atr * 8.0) + (15.0 if ema20_slope < -0.2 else 5.0)
        notes.append("LH/LL swing progression with bearish EMA alignment")
    elif ema_alignment == "BULLISH" and ema20_slope > 0.25 and price > ema20:
        trend_direction = "BULLISH"
        strength += 45.0 + min(25.0, ema_spread_atr * 10.0)
        notes.append("Bullish EMA separation and positive EMA20 slope")
    elif ema_alignment == "BEARISH" and ema20_slope < -0.25 and price < ema20:
        trend_direction = "BEARISH"
        strength += 45.0 + min(25.0, ema_spread_atr * 10.0)
        notes.append("Bearish EMA separation and negative EMA20 slope")
    else:
        trend_direction = "SIDEWAYS"
        strength = 25.0 if is_consolidating else 30.0
        notes.append("No decisive directional trend structure; range/transition regime")

    trend_strength = round(max(0.0, min(100.0, strength)), 1)

    # 5. Breakout, False Breakout, Retest, Rejection & Candlestick patterns (verified bars only)
    last_bar = work.iloc[-1]
    prev_bar = work.iloc[-2] if len(work) >= 2 else last_bar

    o1, h1, l1, c1 = float(last_bar["open"]), float(last_bar["high"]), float(last_bar["low"]), float(last_bar["close"])
    o0, h0, l0, c0 = float(prev_bar["open"]), float(prev_bar["high"]), float(prev_bar["low"]), float(prev_bar["close"])

    body1 = abs(c1 - o1)
    safe_body1 = max(body1, price * 0.0005)
    upper_wick1 = h1 - max(o1, c1)
    lower_wick1 = min(o1, c1) - l1
    bar_span1 = max(h1 - l1, price * 0.0005)

    # Resistance / Support breakout detection strictly requiring CLOSED bar beyond level
    res_ref = float(prior_window["high"].tail(20).max()) if len(prior_window) >= 10 else prior_resistance
    sup_ref = float(prior_window["low"].tail(20).min()) if len(prior_window) >= 10 else prior_support

    confirmed_breakout_up = c1 > res_ref + 0.12 * atr and c0 <= res_ref * 1.005 and c1 > o1
    confirmed_breakdown_down = c1 < sup_ref - 0.12 * atr and c0 >= sup_ref * 0.995 and c1 < o1

    # False breakout (intrabar wick exceeded S/R boundary, close snapped back inside)
    false_breakout_up = (h1 > res_ref + 0.1 * atr) and (c1 <= res_ref)
    false_breakdown_down = (l1 < sup_ref - 0.1 * atr) and (c1 >= sup_ref)

    # Candlestick rejections & verified patterns
    bullish_pin = lower_wick1 >= 1.4 * safe_body1 and lower_wick1 >= 0.35 * atr and (c1 - l1) / bar_span1 >= 0.55
    bearish_pin = upper_wick1 >= 1.4 * safe_body1 and upper_wick1 >= 0.35 * atr and (h1 - c1) / bar_span1 >= 0.55
    bullish_engulfing = c0 < o0 and c1 > o1 and c1 >= o0 and o1 <= c0 and body1 > abs(c0 - o0) * 0.9
    bearish_engulfing = c0 > o0 and c1 < o1 and c1 <= o0 and o1 >= c0 and body1 > abs(c0 - o0) * 0.9

    bullish_rejection = bullish_pin or bullish_engulfing
    bearish_rejection = bearish_pin or bearish_engulfing

    detected_patterns: List[str] = []
    if bullish_pin:
        detected_patterns.append("Bullish Lower-Wick Rejection / Pin Bar")
    if bearish_pin:
        detected_patterns.append("Bearish Upper-Wick Rejection / Shooting Star")
    if bullish_engulfing:
        detected_patterns.append("Bullish Engulfing Candle")
    if bearish_engulfing:
        detected_patterns.append("Bearish Engulfing Candle")
    if false_breakout_up:
        detected_patterns.append(f"Failed Upside Breakout Wick Above {res_ref:.2f}")
    if false_breakdown_down:
        detected_patterns.append(f"Failed Downside Breakdown Wick Below {sup_ref:.2f}")

    # Breakout Retest detection: prior bar chunk (3..12 bars ago) broke out of an earlier ceiling/floor,
    # and current/prev bar revisited that zone within 0.6*ATR and closed back on the breakout side.
    retest_bullish = False
    retest_bearish = False
    breakout_level = res_ref
    if len(work) >= 35:
        base_zone = work.iloc[-35:-8]
        recent_bo = work.iloc[-8:-1]
        base_high = float(base_zone["high"].max())
        base_low = float(base_zone["low"].min())
        if (recent_bo["close"] > base_high + 0.1 * atr).any() and (l1 <= base_high + 0.65 * atr) and (c1 >= base_high - 0.1 * atr) and c1 > o1:
            retest_bullish = True
            breakout_level = base_high
            detected_patterns.append(f"Bullish Breakout Retest Hold near {base_high:.2f}")
        elif (recent_bo["close"] < base_low - 0.1 * atr).any() and (h1 >= base_low - 0.65 * atr) and (c1 <= base_low + 0.1 * atr) and c1 < o1:
            retest_bearish = True
            breakout_level = base_low
            detected_patterns.append(f"Bearish Breakdown Retest Hold near {base_low:.2f}")

    return MarketStructure(
        trend_direction=trend_direction,
        trend_strength=trend_strength,
        ema_alignment=ema_alignment,
        swing_pattern=swing_pattern,
        nearest_support=round(nearest_support, 4 if price < 10 else 2),
        nearest_resistance=round(nearest_resistance, 4 if price < 10 else 2),
        prior_support=round(sup_ref, 4 if price < 10 else 2),
        prior_resistance=round(res_ref, 4 if price < 10 else 2),
        range_high=round(range_high, 4 if price < 10 else 2),
        range_low=round(range_low, 4 if price < 10 else 2),
        is_consolidating=is_consolidating,
        confirmed_breakout_up=confirmed_breakout_up,
        confirmed_breakdown_down=confirmed_breakdown_down,
        false_breakout_up=false_breakout_up,
        false_breakdown_down=false_breakdown_down,
        retest_bullish=retest_bullish,
        retest_bearish=retest_bearish,
        bullish_rejection=bullish_rejection,
        bearish_rejection=bearish_rejection,
        breakout_level=round(breakout_level, 4 if price < 10 else 2),
        detected_patterns=detected_patterns,
        structure_notes=notes,
    )
