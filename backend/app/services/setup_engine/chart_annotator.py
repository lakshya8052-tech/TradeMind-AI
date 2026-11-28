"""
Deterministic AI Visual Chart Annotation Engine.
Transforms validated OHLCV candles, technical indicators, market structure, patterns,
and confirmed setups into coordinate-verified visual chart annotations:
  - Trendlines (connecting objective swing lows/highs), HH/HL/LH/LL swing markers,
    trend-zone shading & consolidation boxes
  - Clustered Support & Resistance price zones with timeframe & interaction counts
  - All 12 pattern formations tagged strictly DEVELOPING / CONFIRMED / REJECTED / INVALIDATED
  - Entry Zone, Stop-Loss, Target 1/2 & Risk/Reward overlays ONLY when status == VALID_SETUP

ZERO fabricated coordinates, zero look-ahead bias, zero LLM coordinate invention.
"""
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional, Tuple, Union

import numpy as np
import pandas as pd

from app.models.schemas import (
    ChartAnalysisPayload,
    ChartAnnotationItem,
    ChartCoordPoint,
    ChartFormationSummary,
    ChartInsightsSummary,
    ChartKeyLevelSummary,
    DataFreshnessType,
    IndicatorSnapshot,
    NoValidSetupResponse,
    ValidSetupReport,
)
from app.services.setup_engine.data_validator import (
    DataValidationConfig,
    validate_market_data,
)
from app.services.setup_engine.structure_analyzer import analyze_market_structure

# Palette tokens aligned to Midnight Graphite / Light Terminal
COLOR_BULL = "#22C55E"
COLOR_BEAR = "#F43F5E"
COLOR_TEAL = "#00D6B2"
COLOR_SKY = "#38BDF8"
COLOR_WARN = "#F59E0B"
COLOR_MUTED = "#94A3B8"


def _fmt(val: float) -> str:
    return f"{val:,.4f}" if val < 10 else f"{val:,.2f}"


def _r(val: float, ref_price: float) -> float:
    return round(float(val), 4 if ref_price < 10 else 2)


def _extract_pivots(df: pd.DataFrame, max_lookback: int = 120) -> Tuple[List[Tuple[int, int, float]], List[Tuple[int, int, float]]]:
    """
    Extract chronological swing high and swing low pivots using strictly causal lookback
    (excluding only the unfinished edge where future bars wouldn't yet confirm a 5-bar fractal,
    falling back to 3-bar pivots inside completed history).
    Returns lists of (df_index, unix_time, price).
    """
    n = len(df)
    start_idx = max(0, n - max_lookback)
    highs: List[Tuple[int, int, float]] = []
    lows: List[Tuple[int, int, float]] = []

    h_arr = df["high"].astype(float).values
    l_arr = df["low"].astype(float).values
    t_arr = df["time"].astype(int).values

    # Completed interior pivots require 2 bars on left and 2 bars on right (available in history, zero lookahead)
    for i in range(max(2, start_idx), n - 2):
        if h_arr[i] >= h_arr[i - 1] and h_arr[i] >= h_arr[i - 2] and h_arr[i] > h_arr[i + 1] and h_arr[i] > h_arr[i + 2]:
            highs.append((i, int(t_arr[i]), float(h_arr[i])))
        if l_arr[i] <= l_arr[i - 1] and l_arr[i] <= l_arr[i - 2] and l_arr[i] < l_arr[i + 1] and l_arr[i] < l_arr[i + 2]:
            lows.append((i, int(t_arr[i]), float(l_arr[i])))

    # Fallback to 1-bar causal pivots if sparse
    if len(highs) < 2:
        highs = []
        for i in range(max(1, start_idx), n - 1):
            if h_arr[i] >= h_arr[i - 1] and h_arr[i] > h_arr[i + 1]:
                highs.append((i, int(t_arr[i]), float(h_arr[i])))
    if len(lows) < 2:
        lows = []
        for i in range(max(1, start_idx), n - 1):
            if l_arr[i] <= l_arr[i - 1] and l_arr[i] < l_arr[i + 1]:
                lows.append((i, int(t_arr[i]), float(l_arr[i])))

    return highs, lows


def _cluster_sr_zones(
    df: pd.DataFrame,
    pivots: List[Tuple[int, int, float]],
    tolerance: float,
    price: float,
    kind: Literal["SUPPORT", "RESISTANCE"],
) -> List[Dict]:
    """Group nearby swing pivots into price ranges with validated OHLCV interaction counts."""
    if not pivots:
        return []
    sorted_pivots = sorted(pivots, key=lambda x: x[2])
    groups: List[List[Tuple[int, int, float]]] = [[sorted_pivots[0]]]
    for p in sorted_pivots[1:]:
        if abs(p[2] - groups[-1][-1][2]) <= tolerance:
            groups[-1].append(p)
        else:
            groups.append([p])

    tail_df = df.tail(120)
    h_vals = tail_df["high"].astype(float).values
    l_vals = tail_df["low"].astype(float).values

    zones: List[Dict] = []
    for g in groups:
        prices = [x[2] for x in g]
        p_low = min(prices)
        p_high = max(prices)
        center = sum(prices) / len(prices)
        if p_high - p_low < tolerance * 0.25:
            pad = tolerance * 0.15
            p_low = center - pad
            p_high = center + pad

        # Count candle bar touches near this zone across recent 120 bars
        touches = 0
        for hv, lv in zip(h_vals, l_vals):
            if kind == "SUPPORT" and lv <= p_high + tolerance * 0.2 and hv >= p_low - tolerance * 0.2:
                touches += 1
            elif kind == "RESISTANCE" and hv >= p_low - tolerance * 0.2 and lv <= p_high + tolerance * 0.2:
                touches += 1
        interactions = max(len(g), touches)
        is_major = len(g) >= 2 or interactions >= 3
        zones.append(
            {
                "kind": kind,
                "price_low": _r(p_low, price),
                "price_high": _r(p_high, price),
                "center": _r(center, price),
                "interactions": interactions,
                "pivot_count": len(g),
                "is_major": is_major,
                "earliest_time": min(x[1] for x in g),
            }
        )

    return zones


def _detect_double_bottom(
    df: pd.DataFrame,
    lows: List[Tuple[int, int, float]],
    atr: float,
    price: float,
) -> Optional[ChartFormationSummary]:
    if len(lows) < 2:
        return None
    (i1, t1, p1), (i2, t2, p2) = lows[-2], lows[-1]
    if i2 - i1 < 4 or abs(p1 - p2) > 0.75 * atr:
        return None
    mid_slice = df.iloc[i1 : i2 + 1]
    if mid_slice.empty:
        return None
    neckline = float(mid_slice["high"].max())
    if neckline - min(p1, p2) < 1.2 * atr:
        return None
    last_close = float(df["close"].iloc[-1])
    last_time = int(df["time"].iloc[-1])
    status: Literal["DEVELOPING", "CONFIRMED", "INVALIDATED"]
    if last_close < min(p1, p2) - 0.35 * atr:
        status = "INVALIDATED"
    elif last_close > neckline + 0.1 * atr:
        status = "CONFIRMED"
    else:
        status = "DEVELOPING"
    return ChartFormationSummary(
        id="pat_double_bottom",
        name=f"Double Bottom ({'Neckline Breakout' if status == 'CONFIRMED' else status.title()})",
        status=status,
        side="BULLISH",
        price_low=_r(min(p1, p2), price),
        price_high=_r(neckline, price),
        start_time=t1,
        end_time=last_time,
        explanation=(
            f"Two swing lows near {_fmt(p1)} and {_fmt(p2)} separated by {i2 - i1} bars with neckline at {_fmt(neckline)} "
            f"({status})."
        ),
    )


def _detect_double_top(
    df: pd.DataFrame,
    highs: List[Tuple[int, int, float]],
    atr: float,
    price: float,
) -> Optional[ChartFormationSummary]:
    if len(highs) < 2:
        return None
    (i1, t1, p1), (i2, t2, p2) = highs[-2], highs[-1]
    if i2 - i1 < 4 or abs(p1 - p2) > 0.75 * atr:
        return None
    mid_slice = df.iloc[i1 : i2 + 1]
    if mid_slice.empty:
        return None
    neckline = float(mid_slice["low"].min())
    if max(p1, p2) - neckline < 1.2 * atr:
        return None
    last_close = float(df["close"].iloc[-1])
    last_time = int(df["time"].iloc[-1])
    status: Literal["DEVELOPING", "CONFIRMED", "INVALIDATED"]
    if last_close > max(p1, p2) + 0.35 * atr:
        status = "INVALIDATED"
    elif last_close < neckline - 0.1 * atr:
        status = "CONFIRMED"
    else:
        status = "DEVELOPING"
    return ChartFormationSummary(
        id="pat_double_top",
        name=f"Double Top ({'Neckline Breakdown' if status == 'CONFIRMED' else status.title()})",
        status=status,
        side="BEARISH",
        price_low=_r(neckline, price),
        price_high=_r(max(p1, p2), price),
        start_time=t1,
        end_time=last_time,
        explanation=(
            f"Two swing highs near {_fmt(p1)} and {_fmt(p2)} separated by {i2 - i1} bars with neckline at {_fmt(neckline)} "
            f"({status})."
        ),
    )


def _validate_annotation_coords(
    annotations: List[ChartAnnotationItem],
    min_time: int,
    max_time: int,
) -> List[ChartAnnotationItem]:
    """Filter strictly so no out-of-range timestamps or invalid/non-positive price coordinates ever pass."""
    valid: List[ChartAnnotationItem] = []
    for item in annotations:
        bad = False
        for pt in (item.start, item.end):
            if pt is not None:
                if not (min_time <= pt.time <= max_time) or pt.price <= 0 or not np.isfinite(pt.price):
                    bad = True
        for t in (item.start_time, item.end_time):
            if t is not None and not (min_time <= t <= max_time):
                bad = True
        for px in (item.price, item.price_low, item.price_high):
            if px is not None and (px <= 0 or not np.isfinite(px)):
                bad = True
        if item.price_low is not None and item.price_high is not None and item.price_low > item.price_high:
            item.price_low, item.price_high = item.price_high, item.price_low
        if not bad:
            valid.append(item)
    return valid


def generate_chart_annotations(
    *,
    symbol: str,
    exchange: str,
    timeframe: str,
    df: Optional[pd.DataFrame],
    snap: Optional[IndicatorSnapshot],
    data_status: DataFreshnessType,
    market_status: str,
    data_source: str,
    last_updated: str,
    asset_type: Literal["crypto", "equity", "index"] = "equity",
    trade_setup: Optional[Union[ValidSetupReport, NoValidSetupResponse]] = None,
    min_bars: int = 50,
    now_ts: Optional[int] = None,
) -> ChartAnalysisPayload:
    """
    Produce coordinate-verified AI chart annotations & insights from deterministic market structure.
    When data is insufficient or invalid -> returns analysis_status='INSUFFICIENT_DATA' & empty annotations.
    When setup is NOT CONFIRMED -> emits NO ENTRY/SL/TARGET overlays (only verified structure/patterns).
    """
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    current_price = float(snap.price) if snap is not None else (
        float(df["close"].iloc[-1]) if df is not None and not df.empty else None
    )

    val = validate_market_data(
        symbol=symbol,
        exchange=exchange,
        timeframe=timeframe,
        df=df,
        current_price=current_price,
        data_status=data_status,
        market_status=market_status,
        data_source=data_source,
        last_updated=last_updated,
        asset_type=asset_type,
        now_ts=now_ts,
        config=DataValidationConfig(min_candles=min_bars),
    )
    if not val.is_valid or df is None or snap is None:
        return ChartAnalysisPayload(
            symbol=symbol,
            exchange=exchange,
            timeframe=timeframe,
            analysis_status="INSUFFICIENT_DATA",
            market_structure="SIDEWAYS",
            setup_status="NO_SETUP",
            data_status=val.effective_data_status,
            generated_at=now_iso,
            insights=None,
            annotations=[],
        )

    work = df.reset_index(drop=True)
    min_time = int(work["time"].iloc[0])
    max_time = int(work["time"].iloc[-1])
    lookback_start_idx = max(0, len(work) - 60)
    zone_start_time = int(work["time"].iloc[lookback_start_idx])
    price = float(snap.price)
    atr = max(float(snap.atr14), price * 0.002)

    struct = analyze_market_structure(work, snap)
    swing_highs, swing_lows = _extract_pivots(work, max_lookback=120)

    annotations: List[ChartAnnotationItem] = []
    formations: List[ChartFormationSummary] = []
    key_levels: List[ChartKeyLevelSummary] = []

    # ── 1. Swing Pivot Labels (HH / HL / LH / LL) ────────────────────────────
    for idx_pos, (bar_idx, ts, p_val) in enumerate(swing_highs[-5:]):
        if idx_pos > 0:
            prev_p = swing_highs[-5:][idx_pos - 1][2]
            lbl = "HH" if p_val > prev_p else "LH"
        else:
            lbl = "SH"
        annotations.append(
            ChartAnnotationItem(
                id=f"sw_h_{ts}",
                category="TREND",
                type="SWING_POINT",
                label=lbl,
                status="CONFIRMED",
                color=COLOR_BULL if lbl == "HH" else COLOR_BEAR,
                side="BULLISH" if lbl == "HH" else ("BEARISH" if lbl == "LH" else "NEUTRAL"),
                start_time=ts,
                price=_r(p_val, price),
                explanation=f"Swing High ({lbl}) validated at {_fmt(p_val)}.",
            )
        )

    for idx_pos, (bar_idx, ts, p_val) in enumerate(swing_lows[-5:]):
        if idx_pos > 0:
            prev_p = swing_lows[-5:][idx_pos - 1][2]
            lbl = "HL" if p_val > prev_p else "LL"
        else:
            lbl = "SL"
        annotations.append(
            ChartAnnotationItem(
                id=f"sw_l_{ts}",
                category="TREND",
                type="SWING_POINT",
                label=lbl,
                status="CONFIRMED",
                color=COLOR_BULL if lbl == "HL" else COLOR_BEAR,
                side="BULLISH" if lbl == "HL" else ("BEARISH" if lbl == "LL" else "NEUTRAL"),
                start_time=ts,
                price=_r(p_val, price),
                explanation=f"Swing Low ({lbl}) validated at {_fmt(p_val)}.",
            )
        )

    # ── 2. Trendlines, Trend Zones & Sideways Consolidation Range ────────────
    if struct.trend_direction == "BULLISH":
        rising_lows = [p for p in swing_lows[-4:]]
        if len(rising_lows) >= 2:
            # Prefer connecting earliest and latest rising low (p_end > p_start)
            p_start = rising_lows[0]
            candidates_end = [p for p in reversed(rising_lows[1:]) if p[2] > p_start[2]]
            if candidates_end:
                p_end = candidates_end[0]
                annotations.append(
                    ChartAnnotationItem(
                        id="trendline_up",
                        category="TREND",
                        type="TRENDLINE",
                        label="Ascending Trendline",
                        status="CONFIRMED",
                        color=COLOR_BULL,
                        side="BULLISH",
                        start=ChartCoordPoint(time=p_start[1], price=_r(p_start[2], price)),
                        end=ChartCoordPoint(time=p_end[1], price=_r(p_end[2], price)),
                        explanation=f"Ascending support line connecting validated higher swing lows ({_fmt(p_start[2])} -> {_fmt(p_end[2])}).",
                    )
                )
        # Bullish trend-zone shading
        recent_slice = work.iloc[max(0, len(work) - 35) :]
        annotations.append(
            ChartAnnotationItem(
                id="zone_uptrend",
                category="TREND",
                type="TREND_ZONE",
                label="AI DETECTED UPTREND",
                status="CONFIRMED",
                color=COLOR_BULL,
                side="BULLISH",
                start_time=int(recent_slice["time"].iloc[0]),
                end_time=max_time,
                price_low=_r(float(recent_slice["low"].min()), price),
                price_high=_r(float(recent_slice["high"].max()), price),
                explanation=f"AI detected bullish uptrend (strength {struct.trend_strength:.0f}/100, {struct.swing_pattern}).",
            )
        )

    elif struct.trend_direction == "BEARISH":
        falling_highs = [p for p in swing_highs[-4:]]
        if len(falling_highs) >= 2:
            p_start = falling_highs[0]
            candidates_end = [p for p in reversed(falling_highs[1:]) if p[2] < p_start[2]]
            if candidates_end:
                p_end = candidates_end[0]
                annotations.append(
                    ChartAnnotationItem(
                        id="trendline_down",
                        category="TREND",
                        type="TRENDLINE",
                        label="Descending Trendline",
                        status="CONFIRMED",
                        color=COLOR_BEAR,
                        side="BEARISH",
                        start=ChartCoordPoint(time=p_start[1], price=_r(p_start[2], price)),
                        end=ChartCoordPoint(time=p_end[1], price=_r(p_end[2], price)),
                        explanation=f"Descending resistance line connecting validated lower swing highs ({_fmt(p_start[2])} -> {_fmt(p_end[2])}).",
                    )
                )
        recent_slice = work.iloc[max(0, len(work) - 35) :]
        annotations.append(
            ChartAnnotationItem(
                id="zone_downtrend",
                category="TREND",
                type="TREND_ZONE",
                label="AI DETECTED DOWNTREND",
                status="CONFIRMED",
                color=COLOR_BEAR,
                side="BEARISH",
                start_time=int(recent_slice["time"].iloc[0]),
                end_time=max_time,
                price_low=_r(float(recent_slice["low"].min()), price),
                price_high=_r(float(recent_slice["high"].max()), price),
                explanation=f"AI detected bearish downtrend (strength {struct.trend_strength:.0f}/100, {struct.swing_pattern}).",
            )
        )

    if struct.trend_direction == "SIDEWAYS" or struct.is_consolidating:
        consol_start_t = int(work["time"].iloc[max(0, len(work) - 30)])
        annotations.append(
            ChartAnnotationItem(
                id="zone_consolidation",
                category="TREND",
                type="CONSOLIDATION_BOX",
                label="CONSOLIDATION RANGE",
                status="CONFIRMED",
                color=COLOR_SKY,
                side="NEUTRAL",
                start_time=consol_start_t,
                end_time=max_time,
                price_low=_r(struct.range_low, price),
                price_high=_r(struct.range_high, price),
                explanation=f"Sideways consolidation range between {_fmt(struct.range_low)} and {_fmt(struct.range_high)}.",
            )
        )

    # Detect Trend Weakening / Divergence signal on recent window
    if struct.trend_direction == "BULLISH" and float(snap.macd_histogram) < 0 and float(snap.rsi14) < 52:
        annotations.append(
            ChartAnnotationItem(
                id="trend_weakening_bull",
                category="TREND",
                type="PATTERN",
                label="Trend Weakening",
                status="DEVELOPING",
                color=COLOR_WARN,
                side="NEUTRAL",
                start_time=int(work["time"].iloc[max(0, len(work) - 6)]),
                end_time=max_time,
                price_low=_r(float(work["low"].tail(6).min()), price),
                price_high=_r(float(work["high"].tail(6).max()), price),
                explanation=f"Uptrend momentum weakening (MACD hist {snap.macd_histogram:+.4f}, RSI {snap.rsi14:.1f}).",
            )
        )

    # ── 3. Clustered Support & Resistance Zones ──────────────────────────────
    sup_zones = _cluster_sr_zones(work, swing_lows, tolerance=0.45 * atr, price=price, kind="SUPPORT")
    res_zones = _cluster_sr_zones(work, swing_highs, tolerance=0.45 * atr, price=price, kind="RESISTANCE")

    # Fallback range floor/ceiling if pivots sparse in narrow sideways regime
    if not sup_zones and struct.range_low > 0:
        sup_zones = [{
            "kind": "SUPPORT",
            "price_low": _r(struct.range_low - 0.1 * atr, price),
            "price_high": _r(struct.range_low + 0.1 * atr, price),
            "center": _r(struct.range_low, price),
            "interactions": 2,
            "is_major": True,
            "earliest_time": zone_start_time,
        }]
    if not res_zones and struct.range_high > 0:
        res_zones = [{
            "kind": "RESISTANCE",
            "price_low": _r(struct.range_high - 0.1 * atr, price),
            "price_high": _r(struct.range_high + 0.1 * atr, price),
            "center": _r(struct.range_high, price),
            "interactions": 2,
            "is_major": True,
            "earliest_time": zone_start_time,
        }]

    # Prioritize zones closest to current price + major interaction strength
    sup_sorted = sorted(sup_zones, key=lambda z: (not z["is_major"], abs(price - z["center"])))[:2]
    res_sorted = sorted(res_zones, key=lambda z: (not z["is_major"], abs(z["center"] - price)))[:2]

    for idx_z, z in enumerate(sup_sorted):
        lvl_tag = f"{'Major' if z['is_major'] else 'Minor'} Support · {timeframe} ({z['interactions']}T)"
        zid = f"sup_zone_{idx_z}"
        annotations.append(
            ChartAnnotationItem(
                id=zid,
                category="LEVELS",
                type="SUPPORT_ZONE",
                label=lvl_tag,
                status="CONFIRMED",
                color=COLOR_BULL,
                side="BULLISH",
                start_time=max(min_time, z["earliest_time"]),
                end_time=max_time,
                price=z["center"],
                price_low=z["price_low"],
                price_high=z["price_high"],
                timeframe=timeframe,
                interactions=z["interactions"],
                is_major=z["is_major"],
                explanation=f"{'Major' if z['is_major'] else 'Minor'} Support zone {_fmt(z['price_low'])}–{_fmt(z['price_high'])} ({timeframe}, {z['interactions']} interactions).",
            )
        )
        key_levels.append(
            ChartKeyLevelSummary(
                id=zid,
                kind="SUPPORT",
                label=lvl_tag,
                price_low=z["price_low"],
                price_high=z["price_high"],
                price=z["center"],
                timeframe=timeframe,
                interactions=z["interactions"],
                is_major=z["is_major"],
            )
        )

    for idx_z, z in enumerate(res_sorted):
        lvl_tag = f"{'Major' if z['is_major'] else 'Minor'} Resistance · {timeframe} ({z['interactions']}T)"
        zid = f"res_zone_{idx_z}"
        annotations.append(
            ChartAnnotationItem(
                id=zid,
                category="LEVELS",
                type="RESISTANCE_ZONE",
                label=lvl_tag,
                status="CONFIRMED",
                color=COLOR_BEAR,
                side="BEARISH",
                start_time=max(min_time, z["earliest_time"]),
                end_time=max_time,
                price=z["center"],
                price_low=z["price_low"],
                price_high=z["price_high"],
                timeframe=timeframe,
                interactions=z["interactions"],
                is_major=z["is_major"],
                explanation=f"{'Major' if z['is_major'] else 'Minor'} Resistance zone {_fmt(z['price_low'])}–{_fmt(z['price_high'])} ({timeframe}, {z['interactions']} interactions).",
            )
        )
        key_levels.append(
            ChartKeyLevelSummary(
                id=zid,
                kind="RESISTANCE",
                label=lvl_tag,
                price_low=z["price_low"],
                price_high=z["price_high"],
                price=z["center"],
                timeframe=timeframe,
                interactions=z["interactions"],
                is_major=z["is_major"],
            )
        )

    # ── 4. Pattern & Setup Formations (All 12 Supported Types) ───────────────
    recent_5_start = int(work["time"].iloc[max(0, len(work) - 5)])
    recent_10_start = int(work["time"].iloc[max(0, len(work) - 10)])
    last_o = float(work["open"].iloc[-1])
    last_h = float(work["high"].iloc[-1])
    last_l = float(work["low"].iloc[-1])
    last_c = float(work["close"].iloc[-1])

    def _add_formation(f: ChartFormationSummary):
        formations.append(f)
        color = (
            COLOR_BULL
            if f.status == "CONFIRMED" and f.side == "BULLISH"
            else (COLOR_BEAR if f.status in ("CONFIRMED", "REJECTED", "INVALIDATED") and f.side == "BEARISH" or f.status == "REJECTED" else COLOR_WARN)
        )
        annotations.append(
            ChartAnnotationItem(
                id=f.id,
                category="PATTERNS",
                type="PATTERN",
                label=f"{f.name} ({f.status})",
                status=f.status,
                color=color,
                side=f.side,
                start_time=f.start_time,
                end_time=f.end_time,
                price_low=f.price_low,
                price_high=f.price_high,
                explanation=f.explanation,
            )
        )

    # Structure Patterns (7 & 8)
    if struct.swing_pattern == "HH_HL":
        _add_formation(
            ChartFormationSummary(
                id="pat_hh_hl",
                name="Higher High / Higher Low Structure",
                status="CONFIRMED",
                side="BULLISH",
                price_low=_r(float(work["low"].tail(30).min()), price),
                price_high=_r(float(work["high"].tail(30).max()), price),
                start_time=int(work["time"].iloc[max(0, len(work) - 30)]),
                end_time=max_time,
                explanation="Consecutive higher swing highs and higher swing lows confirm bullish trend structure.",
            )
        )
    elif struct.swing_pattern == "LH_LL":
        _add_formation(
            ChartFormationSummary(
                id="pat_lh_ll",
                name="Lower High / Lower Low Structure",
                status="CONFIRMED",
                side="BEARISH",
                price_low=_r(float(work["low"].tail(30).min()), price),
                price_high=_r(float(work["high"].tail(30).max()), price),
                start_time=int(work["time"].iloc[max(0, len(work) - 30)]),
                end_time=max_time,
                explanation="Consecutive lower swing highs and lower swing lows confirm bearish trend structure.",
            )
        )

    # Breakout / False Breakout / Consolidation Breakout / Breakdown (1, 2, 11)
    if struct.false_breakout_up:
        _add_formation(
            ChartFormationSummary(
                id="pat_false_bo",
                name="False Breakout",
                status="REJECTED",
                side="BEARISH",
                price_low=_r(struct.prior_resistance, price),
                price_high=_r(last_h, price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Intrabar high ({_fmt(last_h)}) probed above resistance ({_fmt(struct.prior_resistance)}), but closed inside at {_fmt(last_c)}.",
            )
        )
    elif struct.false_breakdown_down:
        _add_formation(
            ChartFormationSummary(
                id="pat_false_bd",
                name="False Breakdown",
                status="REJECTED",
                side="BULLISH",
                price_low=_r(last_l, price),
                price_high=_r(struct.prior_support, price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Intrabar low ({_fmt(last_l)}) broke below support ({_fmt(struct.prior_support)}), but reclaimed and closed at {_fmt(last_c)}.",
            )
        )
    elif struct.confirmed_breakout_up:
        vol_ok = (not val.volume_reliable) or (float(snap.volume_ratio) >= 1.25)
        st_bo: Literal["CONFIRMED", "DEVELOPING"] = "CONFIRMED" if vol_ok else "DEVELOPING"
        bo_name = (
            "Consolidation Breakout"
            if struct.is_consolidating
            else ("Bullish Breakout" if vol_ok else "Potential Bullish Breakout — Low Volume")
        )
        _add_formation(
            ChartFormationSummary(
                id="pat_bull_breakout",
                name=bo_name,
                status=st_bo,
                side="BULLISH",
                price_low=_r(struct.prior_resistance, price),
                price_high=_r(last_h, price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Closed above resistance {_fmt(struct.prior_resistance)} at {_fmt(last_c)} (Rel Vol {snap.volume_ratio:.2f}x).",
            )
        )
    elif struct.confirmed_breakdown_down:
        vol_ok = (not val.volume_reliable) or (float(snap.volume_ratio) >= 1.25)
        st_bd: Literal["CONFIRMED", "DEVELOPING"] = "CONFIRMED" if vol_ok else "DEVELOPING"
        _add_formation(
            ChartFormationSummary(
                id="pat_bear_breakdown",
                name="Bearish Breakdown" if vol_ok else "Potential Bearish Breakdown — Low Volume",
                status=st_bd,
                side="BEARISH",
                price_low=_r(last_l, price),
                price_high=_r(struct.prior_support, price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Closed below support {_fmt(struct.prior_support)} at {_fmt(last_c)} (Rel Vol {snap.volume_ratio:.2f}x).",
            )
        )
    elif 0 <= (struct.nearest_resistance - price) <= 0.75 * atr and struct.trend_direction in ("BULLISH", "SIDEWAYS"):
        # Tightly coiling right below resistance -> Developing Breakout (NOT BUY NOW!)
        _add_formation(
            ChartFormationSummary(
                id="pat_dev_breakout",
                name="Potential Bullish Breakout",
                status="DEVELOPING",
                side="BULLISH",
                price_low=_r(price - 0.3 * atr, price),
                price_high=_r(struct.nearest_resistance, price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Price ({_fmt(price)}) compressing within {((struct.nearest_resistance - price) / atr):.2f}x ATR below resistance {_fmt(struct.nearest_resistance)}; awaiting closed candle confirmation.",
            )
        )

    # Breakout Retest (3)
    if struct.retest_bullish:
        _add_formation(
            ChartFormationSummary(
                id="pat_retest_bull",
                name="Breakout Retest",
                status="CONFIRMED",
                side="BULLISH",
                price_low=_r(min(last_l, struct.breakout_level), price),
                price_high=_r(max(last_h, struct.breakout_level + 0.3 * atr), price),
                start_time=recent_10_start,
                end_time=max_time,
                explanation=f"Revisited prior breakout level {_fmt(struct.breakout_level)} and held with bullish close {_fmt(last_c)}.",
            )
        )
    elif struct.retest_bearish:
        _add_formation(
            ChartFormationSummary(
                id="pat_retest_bear",
                name="Breakdown Retest",
                status="CONFIRMED",
                side="BEARISH",
                price_low=_r(min(last_l, struct.breakout_level - 0.3 * atr), price),
                price_high=_r(max(last_h, struct.breakout_level), price),
                start_time=recent_10_start,
                end_time=max_time,
                explanation=f"Revisited breakdown level {_fmt(struct.breakout_level)} and rejected lower to {_fmt(last_c)}.",
            )
        )

    # EMA Pullback (4)
    ema20 = float(snap.ema20)
    if struct.trend_direction == "BULLISH" and last_l <= ema20 + 0.35 * atr and last_c >= float(snap.ema50) - 0.35 * atr:
        pull_status: Literal["CONFIRMED", "DEVELOPING"] = "CONFIRMED" if (last_c > last_o and (struct.bullish_rejection or last_c >= ema20)) else "DEVELOPING"
        _add_formation(
            ChartFormationSummary(
                id="pat_ema_pullback_bull",
                name="EMA Pullback",
                status=pull_status,
                side="BULLISH",
                price_low=_r(min(last_l, ema20), price),
                price_high=_r(max(last_h, ema20), price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Price pulled back to EMA20 ({_fmt(ema20)}) inside bullish trend ({pull_status}).",
            )
        )
    elif struct.trend_direction == "BEARISH" and last_h >= ema20 - 0.35 * atr and last_c <= float(snap.ema50) + 0.35 * atr:
        pull_status = "CONFIRMED" if (last_c < last_o and (struct.bearish_rejection or last_c <= ema20)) else "DEVELOPING"
        _add_formation(
            ChartFormationSummary(
                id="pat_ema_pullback_bear",
                name="EMA Pullback",
                status=pull_status,
                side="BEARISH",
                price_low=_r(min(last_l, ema20), price),
                price_high=_r(max(last_h, ema20), price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Price rallied back to falling EMA20 ({_fmt(ema20)}) supply ({pull_status}).",
            )
        )

    # Double Bottom / Double Top (5, 6)
    db = _detect_double_bottom(work, swing_lows, atr, price)
    if db:
        _add_formation(db)
    dt = _detect_double_top(work, swing_highs, atr, price)
    if dt:
        _add_formation(dt)

    # Reversals & Range Rejection (9, 10, 12)
    if struct.bullish_rejection:
        is_range_rej = struct.is_consolidating and last_l <= struct.range_low + 0.7 * atr
        _add_formation(
            ChartFormationSummary(
                id="pat_bull_reversal",
                name="Range Rejection" if is_range_rej else "Bullish Reversal",
                status="CONFIRMED" if last_c > last_o else "DEVELOPING",
                side="BULLISH",
                price_low=_r(last_l, price),
                price_high=_r(last_h, price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Bullish rejection candle off {_fmt(last_l)} near support ({_fmt(struct.nearest_support)}).",
            )
        )
    if struct.bearish_rejection:
        is_range_rej = struct.is_consolidating and last_h >= struct.range_high - 0.7 * atr
        _add_formation(
            ChartFormationSummary(
                id="pat_bear_reversal",
                name="Range Rejection" if is_range_rej else "Bearish Reversal",
                status="CONFIRMED" if last_c < last_o else "DEVELOPING",
                side="BEARISH",
                price_low=_r(last_l, price),
                price_high=_r(last_h, price),
                start_time=recent_5_start,
                end_time=max_time,
                explanation=f"Bearish rejection candle off {_fmt(last_h)} near resistance ({_fmt(struct.nearest_resistance)}).",
            )
        )

    # ── 5. Visual Entry / Stop-Loss / Target / Risk-Reward (CONFIRMED ONLY) ──
    setup_status: Literal["NO_SETUP", "DEVELOPING", "CONFIRMED", "INVALIDATED"]
    if isinstance(trade_setup, ValidSetupReport) and trade_setup.status == "VALID_SETUP":
        setup_status = "CONFIRMED"
        is_bull_setup = trade_setup.direction == "BULLISH"
        entry_mid = (trade_setup.entry_zone.min + trade_setup.entry_zone.max) / 2.0
        setup_span_start = int(work["time"].iloc[max(0, len(work) - 18)])

        # Entry Level + Risk Zone + Reward Zone
        annotations.append(
            ChartAnnotationItem(
                id="setup_entry",
                category="SETUP",
                type="SETUP_LEVEL",
                label="ENTRY",
                status="CONFIRMED",
                color=COLOR_TEAL,
                side=trade_setup.direction,
                price=_r(entry_mid, price),
                price_low=trade_setup.entry_zone.min,
                price_high=trade_setup.entry_zone.max,
                start_time=setup_span_start,
                end_time=max_time,
                explanation=f"Validated entry zone {_fmt(trade_setup.entry_zone.min)}–{_fmt(trade_setup.entry_zone.max)} ({trade_setup.strategy}).",
            )
        )
        annotations.append(
            ChartAnnotationItem(
                id="setup_sl",
                category="SETUP",
                type="SETUP_LEVEL",
                label="STOP LOSS",
                status="CONFIRMED",
                color=COLOR_BEAR,
                side=trade_setup.direction,
                price=trade_setup.stop_loss,
                start_time=setup_span_start,
                end_time=max_time,
                explanation=f"Structural stop-loss at {_fmt(trade_setup.stop_loss)} (Risk {_fmt(trade_setup.risk_per_share)}/unit).",
            )
        )
        for tidx, tval in enumerate(trade_setup.targets[:2], start=1):
            annotations.append(
                ChartAnnotationItem(
                    id=f"setup_target_{tidx}",
                    category="SETUP",
                    type="SETUP_LEVEL",
                    label=f"TARGET {tidx}",
                    status="CONFIRMED",
                    color=COLOR_BULL,
                    side=trade_setup.direction,
                    price=tval,
                    start_time=setup_span_start,
                    end_time=max_time,
                    explanation=f"Target {tidx} at {_fmt(tval)} (R:R 1:{trade_setup.risk_reward:.2f}).",
                )
            )
        # Risk shading box & Reward shading box
        annotations.append(
            ChartAnnotationItem(
                id="setup_risk_box",
                category="SETUP",
                type="RISK_REWARD_ZONE",
                label=f"Risk ({_fmt(trade_setup.risk_per_share)})",
                status="CONFIRMED",
                color=COLOR_BEAR,
                side="BEARISH",
                start_time=setup_span_start,
                end_time=max_time,
                price_low=_r(min(entry_mid, trade_setup.stop_loss), price),
                price_high=_r(max(entry_mid, trade_setup.stop_loss), price),
                explanation=f"Risk area between entry and stop-loss {_fmt(trade_setup.stop_loss)}.",
            )
        )
        if trade_setup.targets:
            t1 = trade_setup.targets[0]
            annotations.append(
                ChartAnnotationItem(
                    id="setup_reward_box",
                    category="SETUP",
                    type="RISK_REWARD_ZONE",
                    label=f"Reward 1:{trade_setup.risk_reward:.2f}",
                    status="CONFIRMED",
                    color=COLOR_BULL,
                    side="BULLISH",
                    start_time=setup_span_start,
                    end_time=max_time,
                    price_low=_r(min(entry_mid, t1), price),
                    price_high=_r(max(entry_mid, t1), price),
                    explanation=f"Reward area to Target 1 {_fmt(t1)} (1:{trade_setup.risk_reward:.2f} R:R).",
                )
            )
    elif any(f.status == "INVALIDATED" for f in formations):
        setup_status = "INVALIDATED"
    elif any(f.status == "DEVELOPING" for f in formations):
        setup_status = "DEVELOPING"
    else:
        setup_status = "NO_SETUP"

    if struct.breakout_level > 0:
        key_levels.append(
            ChartKeyLevelSummary(
                id="lvl_breakout",
                kind="BREAKOUT",
                label=f"Breakout Trigger · {timeframe}",
                price_low=_r(struct.breakout_level, price),
                price_high=_r(struct.breakout_level, price),
                price=_r(struct.breakout_level, price),
                timeframe=timeframe,
                interactions=1,
                is_major=True,
            )
        )

    validated_annotations = _validate_annotation_coords(annotations, min_time=min_time, max_time=max_time)

    insights = ChartInsightsSummary(
        trend_direction=struct.trend_direction,
        trend_strength=struct.trend_strength,
        swing_structure=struct.swing_pattern,
        setup_status=setup_status,
        nearest_support=struct.nearest_support,
        nearest_resistance=struct.nearest_resistance,
        breakout_level=struct.breakout_level if struct.breakout_level > 0 else None,
        formations=formations,
        key_levels=key_levels,
    )

    return ChartAnalysisPayload(
        symbol=symbol,
        exchange=exchange,
        timeframe=timeframe,
        analysis_status="COMPLETED",
        market_structure=struct.trend_direction,
        setup_status=setup_status,
        data_status=val.effective_data_status,
        generated_at=now_iso,
        insights=insights,
        annotations=validated_annotations,
    )
