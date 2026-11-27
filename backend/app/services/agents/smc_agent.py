"""Smart Money Concepts (SMC) Agent — Liquidity Sweep, Fair Value Gap (FVG), and Structure Shift."""
import pandas as pd

from app.models.schemas import AgentResult, IndicatorSnapshot, VerdictType


def _fmt_price(val: float) -> str:
    return f"{val:,.4f}" if val < 10 else f"{val:,.2f}"


def run_smc_agent(df: pd.DataFrame, snap: IndicatorSnapshot) -> AgentResult:
    score = 0.0
    evidence = []

    price = snap.price
    atr = max(snap.atr14, price * 0.002)

    # Prior swings (exclude last 5 bars so we test sweeps against established liquidity pools)
    prior_df = df.iloc[:-5] if len(df) > 15 else df
    prior_highs = prior_df[prior_df["is_swing_high"]]["high"].tail(4).tolist()
    prior_lows = prior_df[prior_df["is_swing_low"]]["low"].tail(4).tolist()

    recent = df.tail(5)
    buy_side_swept = False
    sell_side_swept = False
    swept_level = None

    # 1. Liquidity Sweep Detection (wick pierces prior swing level and closes back inside)
    for _, bar in recent.iterrows():
        h, l, c = float(bar["high"]), float(bar["low"]), float(bar["close"])
        for sh in prior_highs:
            if h > sh and c < sh:
                buy_side_swept = True
                swept_level = sh
        for sl in prior_lows:
            if l < sl and c > sl:
                sell_side_swept = True
                swept_level = sl

    if buy_side_swept and not sell_side_swept:
        score -= 40
        evidence.append(f"Buy-side liquidity sweep above {_fmt_price(swept_level)} (stop-hunt reversal risk)")
    elif sell_side_swept and not buy_side_swept:
        score += 40
        evidence.append(f"Sell-side liquidity sweep below {_fmt_price(swept_level)} (institutional demand reclaim)")
    elif buy_side_swept and sell_side_swept:
        evidence.append("Both buy-side and sell-side liquidity swept in last 5 bars (choppy stop-run)")
    else:
        evidence.append("No clean swing liquidity sweep in last 5 bars")

    # 2. Fair Value Gap (FVG) check in last 12 bars
    fvg_window = df.tail(12).reset_index(drop=True)
    bull_fvg = False
    bear_fvg = False
    for i in range(2, len(fvg_window)):
        c0_high = float(fvg_window.loc[i - 2, "high"])
        c0_low = float(fvg_window.loc[i - 2, "low"])
        c2_high = float(fvg_window.loc[i, "high"])
        c2_low = float(fvg_window.loc[i, "low"])
        if c2_low > c0_high + 0.1 * atr:
            bull_fvg = True
        if c2_high < c0_low - 0.1 * atr:
            bear_fvg = True

    if bull_fvg and not bear_fvg:
        score += 25
        evidence.append("Active bullish Fair Value Gap (FVG) imbalance below price")
    elif bear_fvg and not bull_fvg:
        score -= 25
        evidence.append("Active bearish Fair Value Gap (FVG) supply imbalance overhead")
    elif bull_fvg and bear_fvg:
        evidence.append("Conflicting bullish and bearish FVGs present")

    # 3. Break of Structure (BOS) / Market Structure Shift
    if prior_highs and price > prior_highs[-1]:
        score += 25
        evidence.append(f"Bullish Break of Structure (close above {_fmt_price(prior_highs[-1])})")
    elif prior_lows and price < prior_lows[-1]:
        score -= 25
        evidence.append(f"Bearish Break of Structure (close below {_fmt_price(prior_lows[-1])})")

    score = max(-100.0, min(100.0, round(score, 1)))
    if score >= 25:
        verdict: VerdictType = "BULLISH"
        summary = "Institutional liquidity sweep / bullish structure shift detected."
        invalidation = snap.recent_swing_low - 0.5 * atr
    elif score <= -25:
        verdict = "BEARISH"
        summary = "Buy-side liquidity sweep or bearish structure shift detected."
        invalidation = snap.recent_swing_high + 0.5 * atr
    else:
        verdict = "CAUTION"
        summary = "Possible liquidity trap or unconfirmed institutional structure."
        invalidation = snap.recent_swing_low - 0.5 * atr

    confidence = round(min(90.0, max(35.0, abs(score) * 0.8 + 20.0)), 1)

    return AgentResult(
        agent="SMC",
        verdict=verdict,
        score=score,
        confidence=confidence,
        summary=summary,
        evidence=evidence[:4],
        invalidation_price=round(max(0.0001, invalidation), 4 if price < 10 else 2),
    )
