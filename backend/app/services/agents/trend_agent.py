"""Trend Strategy Agent — EMA structure + Higher Highs / Lower Lows."""
import pandas as pd

from app.models.schemas import AgentResult, IndicatorSnapshot, VerdictType


def _fmt_price(val: float) -> str:
    return f"{val:,.4f}" if val < 10 else f"{val:,.2f}"


def run_trend_agent(df: pd.DataFrame, snap: IndicatorSnapshot) -> AgentResult:
    score = 0.0
    evidence = []

    price = snap.price
    ema20 = snap.ema20
    ema50 = snap.ema50
    ema200 = snap.ema200
    atr = snap.atr14

    # 1. EMA Alignment
    if price > ema20 > ema50:
        score += 45
        evidence.append(f"Price ({_fmt_price(price)}) above EMA20 ({_fmt_price(ema20)}) > EMA50 ({_fmt_price(ema50)})")
    elif price < ema20 < ema50:
        score -= 45
        evidence.append(f"Price ({_fmt_price(price)}) below EMA20 ({_fmt_price(ema20)}) < EMA50 ({_fmt_price(ema50)})")
    elif ema20 > ema50:
        score += 15
        evidence.append(f"EMA20 ({_fmt_price(ema20)}) > EMA50 ({_fmt_price(ema50)}), but price pulling back")
    elif ema20 < ema50:
        score -= 15
        evidence.append(f"EMA20 ({_fmt_price(ema20)}) < EMA50 ({_fmt_price(ema50)}), mixed short-term reclaim")

    if ema200 is not None:
        if price > ema200:
            score += 20
            evidence.append(f"Macro trend intact above EMA200 ({_fmt_price(ema200)})")
        else:
            score -= 20
            evidence.append(f"Trading below macro EMA200 ({_fmt_price(ema200)})")

    # 2. EMA20 slope (5 bars)
    if len(df) >= 6:
        ema20_prev = float(df["ema20"].iloc[-6])
        slope_pct = ((ema20 - ema20_prev) / ema20_prev * 100.0) if ema20_prev > 0 else 0.0
        if slope_pct > 0.4:
            score += 15
            evidence.append(f"EMA20 rising (+{slope_pct:.2f}% over 5 bars)")
        elif slope_pct < -0.4:
            score -= 15
            evidence.append(f"EMA20 falling ({slope_pct:.2f}% over 5 bars)")
        else:
            evidence.append(f"EMA20 flat ({slope_pct:+.2f}% over 5 bars)")

    # 3. Swing structure (HH/HL vs LH/LL)
    swing_highs = df[df["is_swing_high"]]["high"].tail(3).tolist()
    swing_lows = df[df["is_swing_low"]]["low"].tail(3).tolist()
    if len(swing_highs) >= 2 and len(swing_lows) >= 2:
        hh = swing_highs[-1] > swing_highs[-2]
        hl = swing_lows[-1] > swing_lows[-2]
        lh = swing_highs[-1] < swing_highs[-2]
        ll = swing_lows[-1] < swing_lows[-2]
        if hh and hl:
            score += 25
            evidence.append("Market structure: Higher Highs & Higher Lows (HH/HL)")
        elif lh and ll:
            score -= 25
            evidence.append("Market structure: Lower Highs & Lower Lows (LH/LL)")
        else:
            evidence.append("Market structure transitioning (mixed swing highs/lows)")

    score = max(-100.0, min(100.0, round(score, 1)))
    if score >= 25:
        verdict: VerdictType = "BULLISH"
        summary = "Bullish trend structure with supportive EMA alignment."
        invalidation = min(ema50, snap.recent_swing_low) - 0.5 * atr
    elif score <= -25:
        verdict = "BEARISH"
        summary = "Bearish trend structure below key moving averages."
        invalidation = max(ema50, snap.recent_swing_high) + 0.5 * atr
    else:
        verdict = "CAUTION"
        summary = "Trend structure is mixed or consolidating without clear direction."
        invalidation = price - 1.5 * atr

    confidence = round(min(95.0, max(35.0, abs(score) * 0.9 + 15.0)), 1)

    return AgentResult(
        agent="Trend",
        verdict=verdict,
        score=score,
        confidence=confidence,
        summary=summary,
        evidence=evidence[:4],
        invalidation_price=round(max(0.0001, invalidation), 4 if price < 10 else 2),
    )
