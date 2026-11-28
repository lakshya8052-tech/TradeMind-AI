"""
Strategy Conflict Engine (Slide 4 & Slide 7).
Compares the 4 independent strategy agents without blindly averaging them into BUY/SELL.
Computes Disagreement Score (0-100%), separates supporting vs. opposing evidence,
identifies missing confirmations, and determines ATR-anchored invalidation.
"""
from typing import List, Literal

from app.models.schemas import (
    AgentResult,
    ConflictAnalysis,
    IndicatorSnapshot,
    MultiTimeframeAlignment,
    VerdictType,
)


def _fmt_price(val: float) -> str:
    return f"{val:,.4f}" if val < 10 else f"{val:,.2f}"


def analyze_strategy_conflicts(
    agents: List[AgentResult], snap: IndicatorSnapshot
) -> ConflictAnalysis:
    bullish = [a for a in agents if a.verdict == "BULLISH"]
    bearish = [a for a in agents if a.verdict == "BEARISH"]
    caution = [a for a in agents if a.verdict == "CAUTION"]

    b_cnt = len(bullish)
    s_cnt = len(bearish)
    c_cnt = len(caution)

    # Disagreement Score (0 - 100%):
    # - 4-0-0 -> 0% to 10% (full alignment)
    # - 3-0-1 -> 30% (leaning, minor caution)
    # - 2-0-2 -> 50% (partial, unconfirmed)
    # - 3-1-0 -> 55% (direct opposition)
    # - 2-1-1 -> 75% (high conflict)
    # - 2-2-0 -> 95% (maximum bull vs bear clash)
    # - 1-1-2 -> 85% (fragmented/choppy)
    # - 0-0-4 -> 60% (no directional conviction)
    if b_cnt == 4 or s_cnt == 4:
        disagreement = 8.0
    elif b_cnt == 2 and s_cnt == 2:
        disagreement = 95.0
    elif b_cnt >= 1 and s_cnt >= 1:
        # Direct bull vs bear conflict
        opposition_ratio = min(b_cnt, s_cnt) / max(b_cnt, s_cnt)
        disagreement = 55.0 + opposition_ratio * 35.0 + (c_cnt * 5.0)
    elif c_cnt == 4:
        disagreement = 60.0
    elif (b_cnt == 3 or s_cnt == 3) and c_cnt == 1:
        disagreement = 28.0
    elif (b_cnt == 2 or s_cnt == 2) and c_cnt == 2:
        disagreement = 52.0
    else:
        disagreement = 68.0

    # Refine slightly using continuous agent score dispersion
    scores = [a.score for a in agents]
    spread = max(scores) - min(scores) if scores else 0.0
    disagreement = round(min(100.0, max(5.0, disagreement * 0.85 + (spread / 200.0) * 15.0)), 1)

    # Primary direction & Slide 3/4/7 style nuanced Market Bias label
    net_score = sum(a.score for a in agents)
    if b_cnt >= 3 and s_cnt == 0:
        primary: VerdictType = "BULLISH"
        market_bias = (
            "Strong Bullish Alignment" if b_cnt == 4 else "Bullish, minor caution"
        )
    elif s_cnt >= 3 and b_cnt == 0:
        primary = "BEARISH"
        market_bias = (
            "Strong Bearish Alignment" if s_cnt == 4 else "Bearish, minor caution"
        )
    elif b_cnt >= 1 and s_cnt >= 1 and abs(b_cnt - s_cnt) <= 1:
        primary = "CAUTION"
        market_bias = "High Conflict — Wait for Confirmation"
    elif b_cnt > s_cnt and (c_cnt >= 1 or s_cnt >= 1):
        primary = "BULLISH"
        market_bias = "Bullish, but unconfirmed"
    elif s_cnt > b_cnt and (c_cnt >= 1 or b_cnt >= 1):
        primary = "BEARISH"
        market_bias = "Bearish, but unconfirmed"
    elif net_score > 20:
        primary = "BULLISH"
        market_bias = "Mildly Bullish, low conviction"
    elif net_score < -20:
        primary = "BEARISH"
        market_bias = "Mildly Bearish, low conviction"
    else:
        primary = "CAUTION"
        market_bias = "Neutral / Indecisive Regime"

    supports: List[str] = []
    opposes: List[str] = []
    missing_confirmation: List[str] = []

    if primary == "BULLISH":
        for a in bullish:
            supports.append(f"{a.agent}: {a.evidence[0] if a.evidence else a.summary}")
        for a in bearish:
            opposes.append(f"{a.agent} (BEARISH): {a.evidence[0] if a.evidence else a.summary}")
        for a in caution:
            opposes.append(f"{a.agent} (CAUTION): {a.evidence[0] if a.evidence else a.summary}")
            missing_confirmation.append(f"{a.agent} confirmation needed ({a.summary})")
    elif primary == "BEARISH":
        for a in bearish:
            supports.append(f"{a.agent}: {a.evidence[0] if a.evidence else a.summary}")
        for a in bullish:
            opposes.append(f"{a.agent} (BULLISH): {a.evidence[0] if a.evidence else a.summary}")
        for a in caution:
            opposes.append(f"{a.agent} (CAUTION): {a.evidence[0] if a.evidence else a.summary}")
            missing_confirmation.append(f"{a.agent} confirmation needed ({a.summary})")
    else:
        for a in bullish:
            supports.append(f"{a.agent} (BULLISH): {a.evidence[0] if a.evidence else a.summary}")
        for a in bearish:
            opposes.append(f"{a.agent} (BEARISH): {a.evidence[0] if a.evidence else a.summary}")
        for a in caution:
            missing_confirmation.append(f"{a.agent} (CAUTION): {a.summary}")

    if snap.volume_ratio < 0.9:
        missing_confirmation.append(
            f"Volume expansion above 20-bar average (currently {snap.volume_ratio:.2f}x)"
        )
    if not missing_confirmation:
        missing_confirmation.append("Follow-through close beyond nearest swing level with volume")

    # Tightest ATR-anchored invalidation level
    price = snap.price
    atr = snap.atr14
    if primary == "BULLISH":
        candidate_stops = [a.invalidation_price for a in bullish if a.invalidation_price < price]
        atr_floor = price - 1.5 * atr
        invalidation_price = max(candidate_stops) if candidate_stops else atr_floor
        # Don't let stop be closer than 0.6*ATR
        invalidation_price = min(invalidation_price, price - 0.6 * atr)
        invalidation_price = max(invalidation_price, price - 3.0 * atr)
        invalidation_condition = (
            f"Bullish thesis invalidates on close below {_fmt_price(invalidation_price)} "
            f"(~{abs(price - invalidation_price) / atr:.1f}x ATR below current price)"
        )
    elif primary == "BEARISH":
        candidate_stops = [a.invalidation_price for a in bearish if a.invalidation_price > price]
        atr_ceil = price + 1.5 * atr
        invalidation_price = min(candidate_stops) if candidate_stops else atr_ceil
        invalidation_price = max(invalidation_price, price + 0.6 * atr)
        invalidation_price = min(invalidation_price, price + 3.0 * atr)
        invalidation_condition = (
            f"Bearish thesis invalidates on close above {_fmt_price(invalidation_price)} "
            f"(~{abs(invalidation_price - price) / atr:.1f}x ATR above current price)"
        )
    else:
        invalidation_price = price - 1.5 * atr
        invalidation_condition = (
            f"Range breakdown below {_fmt_price(invalidation_price)} or breakout above "
            f"{_fmt_price(price + 1.5 * atr)} resolves directional conflict"
        )

    invalidation_price = round(max(0.0001, invalidation_price), 4 if price < 10 else 2)

    return ConflictAnalysis(
        market_bias=market_bias,
        primary_direction=primary,
        disagreement_score=disagreement,
        bullish_count=b_cnt,
        bearish_count=s_cnt,
        caution_count=c_cnt,
        supports=supports or ["No decisive directional support across agents."],
        opposes=opposes or ["No opposing strategy signals detected."],
        missing_confirmation=missing_confirmation[:4],
        invalidation_price=invalidation_price,
        invalidation_condition=invalidation_condition,
    )


def _direction_to_bias(direction: VerdictType) -> Literal["BULLISH", "BEARISH", "NEUTRAL"]:
    if direction == "BULLISH":
        return "BULLISH"
    if direction == "BEARISH":
        return "BEARISH"
    return "NEUTRAL"


def evaluate_multi_timeframe_alignment(
    primary_tf: Literal["1h", "1d"],
    secondary_tf: Literal["1d", "1h"],
    primary_conflict: ConflictAnalysis,
    secondary_conflict: ConflictAnalysis,
) -> MultiTimeframeAlignment:
    """Compare Tactical (1h) vs Macro (1d) directional bias to detect counter-trend traps."""
    p_bias = _direction_to_bias(primary_conflict.primary_direction)
    s_bias = _direction_to_bias(secondary_conflict.primary_direction)

    if p_bias == s_bias and p_bias in ("BULLISH", "BEARISH"):
        status: Literal["ALIGNED", "COUNTER_TREND_TRAP", "MIXED"] = "ALIGNED"
        summary = (
            f"{primary_tf.upper()} and {secondary_tf.upper()} are aligned {p_bias} — "
            f"tactical momentum is moving with the macro structure."
        )
    elif (p_bias == "BULLISH" and s_bias == "BEARISH") or (
        p_bias == "BEARISH" and s_bias == "BULLISH"
    ):
        status = "COUNTER_TREND_TRAP"
        trap_label = "bull trap" if p_bias == "BULLISH" else "bear trap"
        summary = (
            f"{primary_tf.upper()} shows {p_bias.title()} momentum, but {secondary_tf.upper()} "
            f"macro trend is {s_bias.title()} — high risk of a counter-trend {trap_label}."
        )
    else:
        status = "MIXED"
        summary = (
            f"{primary_tf.upper()} is {p_bias.title()} while {secondary_tf.upper()} is "
            f"{s_bias.title()} — wait for multi-timeframe confirmation."
        )

    return MultiTimeframeAlignment(
        primary_timeframe=primary_tf,
        secondary_timeframe=secondary_tf,
        primary_bias=p_bias,
        secondary_bias=s_bias,
        alignment_status=status,
        summary=summary,
    )
