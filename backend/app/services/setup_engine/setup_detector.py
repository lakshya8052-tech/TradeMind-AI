"""
Deterministic Setup Identification Engine.
Supports 5 rule-bound setups:
  Setup A: EMA Trend Pullback
  Setup B: Support / Resistance Breakout
  Setup C: Breakout Retest
  Setup D: Range Reversal
  Setup E: Momentum Continuation

Each setup produces structured candidate parameters & explicit check pass/fail evidence.
"""
from dataclasses import dataclass, field
from typing import List, Literal, Optional

import pandas as pd

from app.models.schemas import EntryZone, IndicatorSnapshot
from app.services.setup_engine.structure_analyzer import MarketStructure


@dataclass
class CandidateSetup:
    strategy: str
    direction: Literal["BULLISH", "BEARISH"]
    entry_zone: EntryZone
    entry_reference: float
    raw_stop_loss: Optional[float]
    raw_targets: List[float]
    invalidation_level: Optional[float]
    invalidation_conditions: List[str] = field(default_factory=list)
    supporting_evidence: List[str] = field(default_factory=list)
    contradicting_evidence: List[str] = field(default_factory=list)
    trend_ok: bool = False
    momentum_ok: bool = False
    price_action_ok: bool = False
    volume_ok: bool = True
    volume_required: bool = False
    is_range_strategy: bool = False


def _fmt(val: float) -> str:
    return f"{val:,.4f}" if val < 10 else f"{val:,.2f}"


def _r(val: float, price: float) -> float:
    return round(float(val), 4 if price < 10 else 2)


def _select_bullish_targets(price: float, atr: float, struct: MarketStructure, extra_ref: Optional[float] = None) -> List[float]:
    candidates = [
        lvl
        for lvl in [struct.nearest_resistance, struct.prior_resistance, struct.range_high, extra_ref]
        if lvl is not None and lvl > price + 0.5 * atr
    ]
    unique = sorted({round(c, 4 if price < 10 else 2) for c in candidates})
    return unique[:2]


def _select_bearish_targets(price: float, atr: float, struct: MarketStructure, extra_ref: Optional[float] = None) -> List[float]:
    candidates = [
        lvl
        for lvl in [struct.nearest_support, struct.prior_support, struct.range_low, extra_ref]
        if lvl is not None and lvl < price - 0.5 * atr
    ]
    unique = sorted({round(c, 4 if price < 10 else 2) for c in candidates}, reverse=True)
    return unique[:2]


def detect_candidate_setups(
    df: pd.DataFrame,
    snap: IndicatorSnapshot,
    struct: MarketStructure,
    volume_reliable: bool = True,
) -> tuple[List[CandidateSetup], List[str]]:
    """
    Evaluate all 5 setup definitions against actual OHLCV & structure data.
    Returns (passing_or_near_candidates, rejection_diagnostics).
    """
    work = df.reset_index(drop=True)
    last = work.iloc[-1]
    prev = work.iloc[-2] if len(work) >= 2 else last

    o1, h1, l1, c1 = float(last["open"]), float(last["high"]), float(last["low"]), float(last["close"])
    price = float(snap.price)
    ema20 = float(snap.ema20)
    ema50 = float(snap.ema50)
    ema200 = float(snap.ema200) if snap.ema200 is not None else None
    rsi = float(snap.rsi14)
    macd = float(snap.macd)
    macd_sig = float(snap.macd_signal)
    hist = float(snap.macd_histogram)
    atr = max(float(snap.atr14), price * 0.002)
    vol_ratio = float(snap.volume_ratio)
    stoch_k = snap.stoch_rsi_k
    stoch_d = snap.stoch_rsi_d

    candidates: List[CandidateSetup] = []
    diagnostics: List[str] = []

    # Check explicitly for false breakouts so we record clear diagnostics
    if struct.false_breakout_up:
        diagnostics.append(
            f"Rejected Breakout: Intrabar high ({_fmt(h1)}) poked above resistance ({_fmt(struct.prior_resistance)}), but candle closed back inside ({_fmt(c1)})."
        )
    if struct.false_breakdown_down:
        diagnostics.append(
            f"Rejected Breakdown: Intrabar low ({_fmt(l1)}) poked below support ({_fmt(struct.prior_support)}), but candle closed back inside ({_fmt(c1)})."
        )

    # ── SETUP A: EMA Trend Pullback ──────────────────────────────────────────
    prev_hist_pull = float(prev.get("macd_histogram", hist))
    for direction in ("BULLISH", "BEARISH"):
        if direction == "BULLISH" and struct.trend_direction == "BULLISH" and struct.ema_alignment == "BULLISH":
            pulled_back = (l1 <= ema20 + 0.35 * atr) and (c1 >= ema50 - 0.35 * atr) and (c1 <= ema20 + 1.5 * atr)
            rejection_or_cont = (c1 > o1) and (struct.bullish_rejection or c1 >= ema20)
            mom_ok = (42.0 <= rsi <= 68.0) and (
                macd >= macd_sig or (macd > 0 and hist >= prev_hist_pull)
            )
            contra: List[str] = []
            if not pulled_back:
                contra.append(f"Price has not pulled back into EMA20/EMA50 value zone ({_fmt(ema20)}/{_fmt(ema50)}).")
            if not rejection_or_cont:
                contra.append("No bullish pullback rejection or EMA20 reclaim close on latest candle.")
            if not mom_ok:
                contra.append(f"Momentum contradicts bullish pullback (RSI {rsi:.1f}, MACD hist {hist:+.4f}).")
            if rsi > 70:
                contra.append(f"RSI overbought at {rsi:.1f} (>70).")

            if pulled_back and rejection_or_cont:
                sl = min(l1, ema50) - 0.5 * atr
                t_ext = price + max(2.2 * abs(price - sl), struct.range_high - struct.range_low)
                targets = _select_bullish_targets(price, atr, struct, extra_ref=t_ext)
                sup_ev = [
                    f"Bullish HH/HL trend with EMA20 ({_fmt(ema20)}) > EMA50 ({_fmt(ema50)})",
                    f"Pullback low ({_fmt(l1)}) tested EMA20 zone and closed bullish at {_fmt(c1)}",
                    f"RSI(14) at {rsi:.1f}, MACD histogram {hist:+.4f}",
                ]
                if ema200 is not None:
                    sup_ev.append(f"Trading above EMA200 ({_fmt(ema200)})")
                if struct.detected_patterns:
                    sup_ev.extend(struct.detected_patterns[:2])
                candidates.append(
                    CandidateSetup(
                        strategy="EMA Trend Pullback",
                        direction="BULLISH",
                        entry_zone=EntryZone(min=_r(min(price, ema20), price), max=_r(max(price, ema20 + 0.25 * atr), price)),
                        entry_reference=price,
                        raw_stop_loss=_r(sl, price),
                        raw_targets=targets,
                        invalidation_level=_r(sl, price),
                        invalidation_conditions=[
                            f"Close below pullback stop {_fmt(_r(sl, price))} breaks EMA50 support.",
                            "Lower low formation below prior swing low.",
                        ],
                        supporting_evidence=sup_ev,
                        contradicting_evidence=contra,
                        trend_ok=True,
                        momentum_ok=mom_ok,
                        price_action_ok=True,
                        volume_ok=True,
                        volume_required=False,
                    )
                )
            else:
                diagnostics.append(f"Setup A (Bullish EMA Pullback): {'; '.join(contra) if contra else 'Pullback criteria not met.'}")

        elif direction == "BEARISH" and struct.trend_direction == "BEARISH" and struct.ema_alignment == "BEARISH":
            pulled_back = (h1 >= ema20 - 0.35 * atr) and (c1 <= ema50 + 0.35 * atr) and (c1 >= ema20 - 1.5 * atr)
            rejection_or_cont = (c1 < o1) and (struct.bearish_rejection or c1 <= ema20)
            mom_ok = (32.0 <= rsi <= 58.0) and (
                macd <= macd_sig or (macd < 0 and hist <= prev_hist_pull)
            )
            contra = []
            if not pulled_back:
                contra.append(f"Price has not rallied back into EMA20/EMA50 supply zone ({_fmt(ema20)}/{_fmt(ema50)}).")
            if not rejection_or_cont:
                contra.append("No bearish rejection or EMA20 breakdown close on latest candle.")
            if not mom_ok:
                contra.append(f"Momentum contradicts bearish pullback (RSI {rsi:.1f}, MACD hist {hist:+.4f}).")
            if rsi < 30:
                contra.append(f"RSI oversold at {rsi:.1f} (<30).")

            if pulled_back and rejection_or_cont:
                sl = max(h1, ema50) + 0.5 * atr
                t_ext = max(price * 0.5, price - max(2.2 * abs(sl - price), struct.range_high - struct.range_low))
                targets = _select_bearish_targets(price, atr, struct, extra_ref=t_ext)
                sup_ev = [
                    f"Bearish LH/LL trend with EMA20 ({_fmt(ema20)}) < EMA50 ({_fmt(ema50)})",
                    f"Pullback high ({_fmt(h1)}) tested EMA20 supply and closed bearish at {_fmt(c1)}",
                    f"RSI(14) at {rsi:.1f}, MACD histogram {hist:+.4f}",
                ]
                if ema200 is not None:
                    sup_ev.append(f"Trading below EMA200 ({_fmt(ema200)})")
                if struct.detected_patterns:
                    sup_ev.extend(struct.detected_patterns[:2])
                candidates.append(
                    CandidateSetup(
                        strategy="EMA Trend Pullback",
                        direction="BEARISH",
                        entry_zone=EntryZone(min=_r(min(price, ema20 - 0.25 * atr), price), max=_r(max(price, ema20), price)),
                        entry_reference=price,
                        raw_stop_loss=_r(sl, price),
                        raw_targets=targets,
                        invalidation_level=_r(sl, price),
                        invalidation_conditions=[
                            f"Close above pullback supply stop {_fmt(_r(sl, price))} invalidates bearish structure.",
                        ],
                        supporting_evidence=sup_ev,
                        contradicting_evidence=contra,
                        trend_ok=True,
                        momentum_ok=mom_ok,
                        price_action_ok=True,
                        volume_ok=True,
                        volume_required=False,
                    )
                )

    # ── SETUP B: Support / Resistance Breakout ───────────────────────────────
    if struct.confirmed_breakout_up and not struct.false_breakout_up:
        lvl = struct.prior_resistance
        vol_ok = (not volume_reliable) or (vol_ratio >= 1.25)
        mom_ok = (rsi >= 52.0 and rsi <= 74.0) and (macd >= macd_sig or hist > 0)
        trend_ok = struct.trend_direction == "BULLISH" or struct.ema_alignment == "BULLISH"
        contra: List[str] = []
        if not vol_ok:
            contra.append(f"Breakout lacks volume confirmation ({vol_ratio:.2f}x 20-bar avg < 1.25x required).")
        if not mom_ok:
            contra.append(f"Momentum does not confirm breakout (RSI {rsi:.1f}, MACD hist {hist:+.4f}).")
        if not trend_ok:
            contra.append("Broader EMA/swing structure does not yet confirm bullish breakout.")

        sl = min(l1, lvl - 0.6 * atr)
        measured = max(2.2 * abs(price - sl), (struct.range_high - struct.range_low) * 0.85)
        targets = _select_bullish_targets(price, atr, struct, extra_ref=price + measured)
        candidates.append(
            CandidateSetup(
                strategy="Support / Resistance Breakout",
                direction="BULLISH",
                entry_zone=EntryZone(min=_r(lvl, price), max=_r(price + 0.2 * atr, price)),
                entry_reference=price,
                raw_stop_loss=_r(sl, price),
                raw_targets=targets,
                invalidation_level=_r(lvl - 0.3 * atr, price),
                invalidation_conditions=[
                    f"Close back below broken resistance {_fmt(lvl)} negates breakout."
                ],
                supporting_evidence=[
                    f"Candle closed cleanly above resistance {_fmt(lvl)} at {_fmt(c1)}",
                    f"Relative volume: {vol_ratio:.2f}x 20-bar SMA",
                    f"RSI(14) at {rsi:.1f}, MACD histogram {hist:+.4f}",
                ],
                contradicting_evidence=contra,
                trend_ok=trend_ok,
                momentum_ok=mom_ok,
                price_action_ok=True,
                volume_ok=vol_ok,
                volume_required=volume_reliable,
            )
        )

    if struct.confirmed_breakdown_down and not struct.false_breakdown_down:
        lvl = struct.prior_support
        vol_ok = (not volume_reliable) or (vol_ratio >= 1.25)
        mom_ok = (rsi <= 48.0 and rsi >= 26.0) and (macd <= macd_sig or hist < 0)
        trend_ok = struct.trend_direction == "BEARISH" or struct.ema_alignment == "BEARISH"
        contra = []
        if not vol_ok:
            contra.append(f"Breakdown lacks volume confirmation ({vol_ratio:.2f}x < 1.25x required).")
        if not mom_ok:
            contra.append(f"Momentum does not confirm breakdown (RSI {rsi:.1f}, MACD hist {hist:+.4f}).")
        if not trend_ok:
            contra.append("Broader EMA/swing structure does not confirm bearish breakdown.")

        sl = max(h1, lvl + 0.6 * atr)
        measured = max(2.2 * abs(sl - price), (struct.range_high - struct.range_low) * 0.85)
        targets = _select_bearish_targets(price, atr, struct, extra_ref=max(price * 0.5, price - measured))
        candidates.append(
            CandidateSetup(
                strategy="Support / Resistance Breakout",
                direction="BEARISH",
                entry_zone=EntryZone(min=_r(price - 0.2 * atr, price), max=_r(lvl, price)),
                entry_reference=price,
                raw_stop_loss=_r(sl, price),
                raw_targets=targets,
                invalidation_level=_r(lvl + 0.3 * atr, price),
                invalidation_conditions=[
                    f"Close back above broken support {_fmt(lvl)} invalidates breakdown."
                ],
                supporting_evidence=[
                    f"Candle closed cleanly below support {_fmt(lvl)} at {_fmt(c1)}",
                    f"Relative volume: {vol_ratio:.2f}x 20-bar SMA",
                    f"RSI(14) at {rsi:.1f}, MACD histogram {hist:+.4f}",
                ],
                contradicting_evidence=contra,
                trend_ok=trend_ok,
                momentum_ok=mom_ok,
                price_action_ok=True,
                volume_ok=vol_ok,
                volume_required=volume_reliable,
            )
        )

    # ── SETUP C: Breakout Retest ─────────────────────────────────────────────
    if struct.retest_bullish:
        lvl = struct.breakout_level
        mom_ok = (45.0 <= rsi <= 68.0) and (hist >= -0.05 * atr)
        trend_ok = struct.trend_direction == "BULLISH" or struct.ema_alignment == "BULLISH"
        contra = []
        if not mom_ok:
            contra.append(f"Momentum weakens on retest (RSI {rsi:.1f}, MACD hist {hist:+.4f}).")
        if not trend_ok:
            contra.append("Trend alignment not established above EMA50.")
        sl = min(l1, lvl) - 0.5 * atr
        targets = _select_bullish_targets(price, atr, struct, extra_ref=price + 2.4 * abs(price - sl))
        candidates.append(
            CandidateSetup(
                strategy="Breakout Retest",
                direction="BULLISH",
                entry_zone=EntryZone(min=_r(lvl, price), max=_r(price, price)),
                entry_reference=price,
                raw_stop_loss=_r(sl, price),
                raw_targets=targets,
                invalidation_level=_r(sl, price),
                invalidation_conditions=[f"Close below retest low {_fmt(_r(sl, price))} signals failed retest."],
                supporting_evidence=[
                    f"Breakout zone {_fmt(lvl)} successfully retested (low {_fmt(l1)}) and closed bullish ({_fmt(c1)})",
                    f"RSI(14) at {rsi:.1f}, EMA20 {_fmt(ema20)}",
                ],
                contradicting_evidence=contra,
                trend_ok=trend_ok,
                momentum_ok=mom_ok,
                price_action_ok=True,
                volume_ok=True,
                volume_required=False,
            )
        )

    if struct.retest_bearish:
        lvl = struct.breakout_level
        mom_ok = (32.0 <= rsi <= 55.0) and (hist <= 0.05 * atr)
        trend_ok = struct.trend_direction == "BEARISH" or struct.ema_alignment == "BEARISH"
        contra = []
        if not mom_ok:
            contra.append(f"Momentum fails to confirm bearish retest (RSI {rsi:.1f}, MACD hist {hist:+.4f}).")
        if not trend_ok:
            contra.append("Bearish EMA alignment not established below EMA50.")
        sl = max(h1, lvl) + 0.5 * atr
        targets = _select_bearish_targets(price, atr, struct, extra_ref=max(price * 0.5, price - 2.4 * abs(sl - price)))
        candidates.append(
            CandidateSetup(
                strategy="Breakout Retest",
                direction="BEARISH",
                entry_zone=EntryZone(min=_r(price, price), max=_r(lvl, price)),
                entry_reference=price,
                raw_stop_loss=_r(sl, price),
                raw_targets=targets,
                invalidation_level=_r(sl, price),
                invalidation_conditions=[f"Close above retest high {_fmt(_r(sl, price))} invalidates breakdown."],
                supporting_evidence=[
                    f"Breakdown zone {_fmt(lvl)} retested cleanly (high {_fmt(h1)}) and closed bearish ({_fmt(c1)})",
                    f"RSI(14) at {rsi:.1f}, EMA20 {_fmt(ema20)}",
                ],
                contradicting_evidence=contra,
                trend_ok=trend_ok,
                momentum_ok=mom_ok,
                price_action_ok=True,
                volume_ok=True,
                volume_required=False,
            )
        )

    # ── SETUP D: Range Reversal ──────────────────────────────────────────────
    range_span = struct.range_high - struct.range_low
    if range_span >= 1.8 * atr and struct.trend_strength < 55.0:
        near_low = l1 <= struct.range_low + 0.7 * atr and c1 > struct.range_low - 0.1 * atr
        near_high = h1 >= struct.range_high - 0.7 * atr and c1 < struct.range_high + 0.1 * atr

        if near_low and struct.bullish_rejection and c1 > o1:
            stoch_bull = (stoch_k is not None and stoch_d is not None and stoch_k >= stoch_d)
            mom_ok = (rsi <= 48.0 or stoch_bull) and hist >= -0.2 * atr
            sl = min(l1, struct.range_low) - 0.45 * atr
            targets = _select_bullish_targets(
                price,
                atr,
                struct,
                extra_ref=(struct.range_low + struct.range_high) / 2.0,
            )
            if struct.range_high > price + 1.5 * abs(price - sl):
                targets = sorted({*targets, _r(struct.range_high - 0.2 * atr, price)})[:2]
            contra = [] if mom_ok else [f"Momentum lacks reversal turn (RSI {rsi:.1f})."]
            candidates.append(
                CandidateSetup(
                    strategy="Range Reversal",
                    direction="BULLISH",
                    entry_zone=EntryZone(min=_r(struct.range_low, price), max=_r(price, price)),
                    entry_reference=price,
                    raw_stop_loss=_r(sl, price),
                    raw_targets=targets,
                    invalidation_level=_r(sl, price),
                    invalidation_conditions=[f"Break and close below range floor {_fmt(struct.range_low)} cancels range long."],
                    supporting_evidence=[
                        f"Range support {_fmt(struct.range_low)} defended with rejection candle (close {_fmt(c1)})",
                        f"RSI(14) at {rsi:.1f}; target toward range upper half ({_fmt(struct.range_high)})",
                    ],
                    contradicting_evidence=contra,
                    trend_ok=True,
                    momentum_ok=mom_ok,
                    price_action_ok=True,
                    volume_ok=True,
                    is_range_strategy=True,
                )
            )

        if near_high and struct.bearish_rejection and c1 < o1:
            stoch_bear = (stoch_k is not None and stoch_d is not None and stoch_k <= stoch_d)
            mom_ok = (rsi >= 52.0 or stoch_bear) and hist <= 0.2 * atr
            sl = max(h1, struct.range_high) + 0.45 * atr
            targets = sorted(
                {*_select_bearish_targets(price, atr, struct), _r(struct.range_low + 0.2 * atr, price)},
                reverse=True,
            )[:2]
            contra = [] if mom_ok else [f"Momentum lacks bearish turn (RSI {rsi:.1f})."]
            candidates.append(
                CandidateSetup(
                    strategy="Range Reversal",
                    direction="BEARISH",
                    entry_zone=EntryZone(min=_r(price, price), max=_r(struct.range_high, price)),
                    entry_reference=price,
                    raw_stop_loss=_r(sl, price),
                    raw_targets=targets,
                    invalidation_level=_r(sl, price),
                    invalidation_conditions=[f"Break and close above range ceiling {_fmt(struct.range_high)} cancels range short."],
                    supporting_evidence=[
                        f"Range ceiling {_fmt(struct.range_high)} rejected with upper supply wick (close {_fmt(c1)})",
                        f"RSI(14) at {rsi:.1f}; target toward range lower boundary ({_fmt(struct.range_low)})",
                    ],
                    contradicting_evidence=contra,
                    trend_ok=True,
                    momentum_ok=mom_ok,
                    price_action_ok=True,
                    volume_ok=True,
                    is_range_strategy=True,
                )
            )

    # ── SETUP E: Momentum Continuation ───────────────────────────────────────
    prev_hist = float(prev.get("macd_histogram", hist))
    if struct.trend_direction == "BULLISH" and struct.trend_strength >= 60.0 and price > ema20 > ema50:
        mom_ok = (52.0 <= rsi <= 68.0) and (macd > macd_sig) and (hist > 0) and (hist >= prev_hist * 0.9)
        vol_regime_ok = float(snap.atr_pct) <= 6.0 and snap.volatility_regime != "CONTRACTING"
        room_to_run = (struct.nearest_resistance - price) > 1.8 * atr or struct.confirmed_breakout_up
        if mom_ok and vol_regime_ok and room_to_run and c1 > o1:
            sl = min(l1, ema20) - 0.6 * atr
            targets = _select_bullish_targets(price, atr, struct, extra_ref=price + 2.3 * abs(price - sl))
            candidates.append(
                CandidateSetup(
                    strategy="Momentum Continuation",
                    direction="BULLISH",
                    entry_zone=EntryZone(min=_r(ema20, price), max=_r(price, price)),
                    entry_reference=price,
                    raw_stop_loss=_r(sl, price),
                    raw_targets=targets,
                    invalidation_level=_r(sl, price),
                    invalidation_conditions=[f"Close below EMA20 trailing buffer {_fmt(_r(sl, price))} stops momentum leg."],
                    supporting_evidence=[
                        f"Strong bullish trend (strength {struct.trend_strength:.0f}): price > EMA20 > EMA50",
                        f"MACD ({macd:.3f}) > Signal ({macd_sig:.3f}), RSI {rsi:.1f}, ATR {snap.atr_pct:.2f}%",
                    ],
                    contradicting_evidence=[],
                    trend_ok=True,
                    momentum_ok=True,
                    price_action_ok=True,
                    volume_ok=True,
                )
            )

    if struct.trend_direction == "BEARISH" and struct.trend_strength >= 60.0 and price < ema20 < ema50:
        mom_ok = (32.0 <= rsi <= 48.0) and (macd < macd_sig) and (hist < 0) and (hist <= prev_hist * 0.9)
        vol_regime_ok = float(snap.atr_pct) <= 6.0 and snap.volatility_regime != "CONTRACTING"
        room_to_run = (price - struct.nearest_support) > 1.8 * atr or struct.confirmed_breakdown_down
        if mom_ok and vol_regime_ok and room_to_run and c1 < o1:
            sl = max(h1, ema20) + 0.6 * atr
            targets = _select_bearish_targets(price, atr, struct, extra_ref=max(price * 0.5, price - 2.3 * abs(sl - price)))
            candidates.append(
                CandidateSetup(
                    strategy="Momentum Continuation",
                    direction="BEARISH",
                    entry_zone=EntryZone(min=_r(price, price), max=_r(ema20, price)),
                    entry_reference=price,
                    raw_stop_loss=_r(sl, price),
                    raw_targets=targets,
                    invalidation_level=_r(sl, price),
                    invalidation_conditions=[f"Close above EMA20 supply stop {_fmt(_r(sl, price))} cancels momentum leg."],
                    supporting_evidence=[
                        f"Strong bearish trend (strength {struct.trend_strength:.0f}): price < EMA20 < EMA50",
                        f"MACD ({macd:.3f}) < Signal ({macd_sig:.3f}), RSI {rsi:.1f}, ATR {snap.atr_pct:.2f}%",
                    ],
                    contradicting_evidence=[],
                    trend_ok=True,
                    momentum_ok=True,
                    price_action_ok=True,
                    volume_ok=True,
                )
            )

    if not candidates and not diagnostics:
        diagnostics.append(
            f"No confirmed pattern among Setups A–E matched current {struct.trend_direction} structure (RSI {rsi:.1f})."
        )

    return candidates, diagnostics
