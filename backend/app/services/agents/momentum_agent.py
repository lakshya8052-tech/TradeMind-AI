"""Momentum Strategy Agent — RSI zones, MACD histogram slope, and divergence checks."""
import pandas as pd

from app.models.schemas import AgentResult, IndicatorSnapshot, VerdictType


def run_momentum_agent(df: pd.DataFrame, snap: IndicatorSnapshot) -> AgentResult:
    score = 0.0
    evidence = []

    rsi = snap.rsi14
    macd = snap.macd
    macd_sig = snap.macd_signal
    hist = snap.macd_histogram
    price = snap.price
    atr = snap.atr14

    # 1. RSI Regime
    if rsi >= 70:
        score -= 25
        evidence.append(f"RSI(14) overbought at {rsi:.1f} (>70 exhaustion risk)")
    elif rsi >= 55:
        score += 25
        evidence.append(f"RSI(14) in bullish momentum zone at {rsi:.1f}")
    elif rsi <= 30:
        score += 20
        evidence.append(f"RSI(14) oversold at {rsi:.1f} (<30 bounce potential)")
    elif rsi <= 45:
        score -= 25
        evidence.append(f"RSI(14) in bearish momentum zone at {rsi:.1f}")
    else:
        evidence.append(f"RSI(14) neutral at {rsi:.1f} (45–55 band)")

    # 2. MACD Crossover & Histogram Slope
    if len(df) >= 4:
        h_prev1 = float(df["macd_histogram"].iloc[-2])
        h_prev2 = float(df["macd_histogram"].iloc[-3])
        if macd > macd_sig and hist > h_prev1:
            score += 35
            evidence.append(f"MACD ({macd:.3f}) > Signal ({macd_sig:.3f}) with expanding histogram")
        elif macd > macd_sig and hist < h_prev1 < h_prev2:
            score -= 10
            evidence.append(f"MACD above signal, but histogram fading ({h_prev2:.3f} -> {hist:.3f})")
        elif macd < macd_sig and hist < h_prev1:
            score -= 35
            evidence.append(f"MACD ({macd:.3f}) < Signal ({macd_sig:.3f}) with accelerating negative histogram")
        elif macd < macd_sig and hist > h_prev1 > h_prev2:
            score += 10
            evidence.append(f"MACD below signal, but bearish histogram recovering ({h_prev2:.3f} -> {hist:.3f})")
        else:
            evidence.append(f"MACD histogram flat ({hist:+.3f})")

    # 3. RSI / Price Divergence check over recent window
    if len(df) >= 25:
        recent = df.tail(25)
        mid = len(recent) // 2
        first_half = recent.iloc[:mid]
        second_half = recent.iloc[mid:]

        p_high_1, p_high_2 = float(first_half["high"].max()), float(second_half["high"].max())
        r_high_1, r_high_2 = float(first_half["rsi14"].max()), float(second_half["rsi14"].max())

        p_low_1, p_low_2 = float(first_half["low"].min()), float(second_half["low"].min())
        r_low_1, r_low_2 = float(first_half["rsi14"].min()), float(second_half["rsi14"].min())

        if p_high_2 > p_high_1 * 1.003 and r_high_2 < r_high_1 - 3.0:
            score -= 35
            evidence.append(
                f"Bearish RSI divergence: price made higher high while RSI peaked lower ({r_high_1:.1f} -> {r_high_2:.1f})"
            )
        elif p_low_2 < p_low_1 * 0.997 and r_low_2 > r_low_1 + 3.0:
            score += 35
            evidence.append(
                f"Bullish RSI divergence: price made lower low while RSI held higher ({r_low_1:.1f} -> {r_low_2:.1f})"
            )

    score = max(-100.0, min(100.0, round(score, 1)))
    if score >= 25:
        verdict: VerdictType = "BULLISH"
        summary = "Positive momentum expansion supports continuation."
        invalidation = price - 1.5 * atr
    elif score <= -25:
        verdict = "BEARISH"
        summary = "Momentum weakening or bearish divergence detected."
        invalidation = price + 1.5 * atr
    else:
        verdict = "CAUTION"
        summary = "Momentum signals are mixed or near exhaustion."
        invalidation = price - 1.2 * atr

    confidence = round(min(92.0, max(35.0, abs(score) * 0.85 + 15.0)), 1)

    return AgentResult(
        agent="Momentum",
        verdict=verdict,
        score=score,
        confidence=confidence,
        summary=summary,
        evidence=evidence[:4],
        invalidation_price=round(max(0.0001, invalidation), 4 if price < 10 else 2),
    )
