"""
Risk Management & Position Guardrail Engine.
Validates stop-loss placement, objective S/R or measured targets, risk per share,
reward per share, and minimum Risk:Reward ratio (default 1:2).
Rejects any setup missing a logical stop-loss, valid targets, or meeting min R:R.
"""
from dataclasses import dataclass
from typing import List, Optional

from app.services.setup_engine.setup_detector import CandidateSetup


@dataclass
class RiskValidationResult:
    passed: bool
    reason_code: Optional[str] = None
    reason_detail: Optional[str] = None
    stop_loss: float = 0.0
    targets: List[float] = None  # type: ignore[assignment]
    risk_per_share: float = 0.0
    reward_per_share: float = 0.0
    risk_reward: float = 0.0
    invalidation_level: float = 0.0

    def __post_init__(self):
        if self.targets is None:
            self.targets = []


def evaluate_setup_risk(
    candidate: CandidateSetup,
    min_risk_reward: float = 2.0,
) -> RiskValidationResult:
    """Validate stop-loss, targets, and Risk:Reward strictly from candidate prices."""
    entry = float(candidate.entry_reference)
    sl = candidate.raw_stop_loss
    raw_targets = list(candidate.raw_targets or [])
    digits = 4 if entry < 10 else 2

    if sl is None or sl <= 0:
        return RiskValidationResult(
            passed=False,
            reason_code="MISSING_STOP_LOSS",
            reason_detail="No logically derived structural or volatility stop-loss could be established.",
        )

    if not raw_targets:
        return RiskValidationResult(
            passed=False,
            reason_code="MISSING_TARGET",
            reason_detail="No objective support/resistance or structural target could be established.",
        )

    if candidate.direction == "BULLISH":
        if sl >= entry:
            return RiskValidationResult(
                passed=False,
                reason_code="INVALID_STOP_LOSS",
                reason_detail=f"Bullish stop-loss ({sl}) must sit strictly below entry ({entry}).",
            )
        valid_targets = sorted(t for t in raw_targets if t > entry)
        if not valid_targets:
            return RiskValidationResult(
                passed=False,
                reason_code="MISSING_TARGET",
                reason_detail="No valid bullish target exists above entry price.",
            )
        risk_per_share = entry - sl
        best_target = valid_targets[-1]
        # Primary target for R:R must be Target 1 if it achieves min_rr, else pick earliest target achieving >= min_rr
        chosen_targets = [t for t in valid_targets if (t - entry) / risk_per_share >= min_risk_reward]
        if chosen_targets:
            t1 = chosen_targets[0]
            ordered_targets = [round(t, digits) for t in valid_targets if t >= t1][:2]
            reward_per_share = ordered_targets[0] - entry
        else:
            t1 = valid_targets[0]
            reward_per_share = t1 - entry
            ordered_targets = [round(t, digits) for t in valid_targets][:2]
    else:
        if sl <= entry:
            return RiskValidationResult(
                passed=False,
                reason_code="INVALID_STOP_LOSS",
                reason_detail=f"Bearish stop-loss ({sl}) must sit strictly above entry ({entry}).",
            )
        valid_targets = sorted((t for t in raw_targets if 0 < t < entry), reverse=True)
        if not valid_targets:
            return RiskValidationResult(
                passed=False,
                reason_code="MISSING_TARGET",
                reason_detail="No valid bearish target exists below entry price.",
            )
        risk_per_share = sl - entry
        chosen_targets = [t for t in valid_targets if (entry - t) / risk_per_share >= min_risk_reward]
        if chosen_targets:
            t1 = chosen_targets[0]
            ordered_targets = [round(t, digits) for t in valid_targets if t <= t1][:2]
            reward_per_share = entry - ordered_targets[0]
        else:
            t1 = valid_targets[0]
            reward_per_share = entry - t1
            ordered_targets = [round(t, digits) for t in valid_targets][:2]

    if risk_per_share <= 0:
        return RiskValidationResult(
            passed=False,
            reason_code="INVALID_STOP_LOSS",
            reason_detail="Computed risk per share is non-positive.",
        )

    rr = round(reward_per_share / risk_per_share, 2)
    if rr < min_risk_reward:
        return RiskValidationResult(
            passed=False,
            reason_code="POOR_RISK_REWARD",
            reason_detail=f"Risk/Reward ratio 1:{rr:.2f} falls below minimum threshold 1:{min_risk_reward:.2f}.",
            stop_loss=round(sl, digits),
            targets=ordered_targets,
            risk_per_share=round(risk_per_share, digits),
            reward_per_share=round(reward_per_share, digits),
            risk_reward=rr,
        )

    inv_level = candidate.invalidation_level if candidate.invalidation_level else sl
    return RiskValidationResult(
        passed=True,
        stop_loss=round(sl, digits),
        targets=ordered_targets,
        risk_per_share=round(risk_per_share, digits),
        reward_per_share=round(reward_per_share, digits),
        risk_reward=rr,
        invalidation_level=round(inv_level, digits),
    )
