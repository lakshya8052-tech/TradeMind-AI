"""Price Action Agent — Support/Resistance proximity + candlestick wick rejections."""
import pandas as pd

from app.models.schemas import AgentResult, IndicatorSnapshot, VerdictType


def _fmt_price(val: float) -> str:
    return f"{val:,.4f}" if val < 10 else f"{val:,.2f}"


def run_price_action_agent(df: pd.DataFrame, snap: IndicatorSnapshot) -> AgentResult:
    score = 0.0
    evidence = []

    price = snap.price
    atr = max(snap.atr14, price * 0.002)

    lookback = df.tail(50)
    swing_highs = lookback[lookback["is_swing_high"]]["high"].tolist()
    swing_lows = lookback[lookback["is_swing_low"]]["low"].tolist()

    resistance = max(swing_highs) if swing_highs else float(lookback["high"].max())
    support = min(swing_lows) if swing_lows else float(lookback["low"].min())

    # Nearest swing levels above/below current price
    above_levels = [h for h in swing_highs if h >= price * 0.995]
    below_levels = [l for l in swing_lows if l <= price * 1.005]
    nearest_res = min(above_levels) if above_levels else resistance
    nearest_sup = max(below_levels) if below_levels else support

    dist_to_res_atr = (nearest_res - price) / atr
    dist_to_sup_atr = (price - nearest_sup) / atr

    if dist_to_res_atr <= 0.8:
        score -= 30
        evidence.append(
            f"Testing resistance near {_fmt_price(nearest_res)} ({dist_to_res_atr:.2f}x ATR away)"
        )
    elif dist_to_sup_atr <= 0.8:
        score += 30
        evidence.append(
            f"Testing support near {_fmt_price(nearest_sup)} ({dist_to_sup_atr:.2f}x ATR away)"
        )
    else:
        evidence.append(
            f"Mid-range between support {_fmt_price(nearest_sup)} and resistance {_fmt_price(nearest_res)}"
        )

    # Candle wick rejection check on last 2 bars
    recent_bars = df.tail(2)
    upper_rejections = 0
    lower_rejections = 0
    for _, bar in recent_bars.iterrows():
        o, h, l, c = float(bar["open"]), float(bar["high"]), float(bar["low"]), float(bar["close"])
        body = max(abs(c - o), price * 0.0005)
        upper_wick = h - max(o, c)
        lower_wick = min(o, c) - l
        if upper_wick >= 1.5 * body and upper_wick > 0.35 * atr:
            upper_rejections += 1
        if lower_wick >= 1.5 * body and lower_wick > 0.35 * atr:
            lower_rejections += 1

    if upper_rejections > 0:
        score -= 30
        evidence.append("Upper-wick rejection candle detected (supply absorbing buyers)")
    if lower_rejections > 0:
        score += 30
        evidence.append("Lower-wick rejection / pin bar detected (demand stepping in)")

    # Bollinger stretch + volume context
    if price >= snap.bb_upper * 0.995:
        score -= 15
        evidence.append(f"Price extended at upper Bollinger Band ({_fmt_price(snap.bb_upper)})")
    elif price <= snap.bb_lower * 1.005:
        score += 15
        evidence.append(f"Price reacting at lower Bollinger Band ({_fmt_price(snap.bb_lower)})")

    if snap.volume_ratio >= 1.3:
        evidence.append(f"Elevated volume ({snap.volume_ratio:.2f}x 20-bar avg) validating level reaction")
    elif snap.volume_ratio < 0.75:
        score *= 0.75
        evidence.append(f"Low volume ({snap.volume_ratio:.2f}x avg) weakens breakout/reversal conviction")

    score = max(-100.0, min(100.0, round(score, 1)))
    if score >= 25:
        verdict: VerdictType = "BULLISH"
        summary = "Price action holding key support with buyer rejection."
        invalidation = nearest_sup - 0.75 * atr
    elif score <= -25:
        verdict = "BEARISH"
        summary = "Resistance rejection and supply pressure capping upside."
        invalidation = nearest_res + 0.75 * atr
    else:
        verdict = "CAUTION"
        summary = "Price approaching reaction zone without decisive breakout or rejection."
        invalidation = nearest_sup - 0.5 * atr

    confidence = round(min(90.0, max(35.0, abs(score) * 0.85 + 15.0)), 1)

    return AgentResult(
        agent="Price Action",
        verdict=verdict,
        score=score,
        confidence=confidence,
        summary=summary,
        evidence=evidence[:4],
        invalidation_price=round(max(0.0001, invalidation), 4 if price < 10 else 2),
    )
