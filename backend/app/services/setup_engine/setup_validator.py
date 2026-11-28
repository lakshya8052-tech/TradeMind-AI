"""
Setup Validation & Deterministic Quality Filter Engine.
All mandatory gates must pass (optional factors never override a failed mandatory check).
Quality score methodology is explicit, deterministic, and NEVER represents win probability.
"""
from dataclasses import dataclass, field
from typing import List, Literal, Optional

from app.models.schemas import AgentResult, ConflictAnalysis, IndicatorSnapshot, SetupValidationMatrix
from app.services.setup_engine.data_validator import StrictDataValidationReport
from app.services.setup_engine.mtf_validator import MTFValidationResult
from app.services.setup_engine.risk_manager import RiskValidationResult
from app.services.setup_engine.setup_detector import CandidateSetup
from app.services.setup_engine.structure_analyzer import MarketStructure


@dataclass
class ValidationConfig:
    min_risk_reward: float = 2.0
    max_disagreement_pct: float = 70.0
    require_volume_for_breakout: bool = True
    require_mtf_alignment: bool = True
    min_bars: int = 50


@dataclass
class SetupValidationDecision:
    passed: bool
    reason_code: Optional[str] = None
    failures: List[str] = field(default_factory=list)
    matrix: Optional[SetupValidationMatrix] = None
    quality_score: float = 0.0
    quality_factors: List[str] = field(default_factory=list)


def validate_candidate_setup(
    *,
    candidate: CandidateSetup,
    data_report: StrictDataValidationReport,
    indicators: IndicatorSnapshot,
    struct: MarketStructure,
    mtf_result: MTFValidationResult,
    risk_result: RiskValidationResult,
    agents: List[AgentResult],
    conflict: ConflictAnalysis,
    config: Optional[ValidationConfig] = None,
) -> SetupValidationDecision:
    """
    Evaluate all mandatory & optional setup conditions.
    Mandatory conditions:
      1. Data quality valid
      2. Trend / structure condition valid
      3. Momentum confirmation valid
      4. Price action confirmation valid
      5. Volume confirmation (mandatory when volume_required & volume_reliable)
      6. Multi-timeframe alignment valid
      7. Risk/Reward & Stop/Target valid
      8. Conflict / contradicting agent threshold not breached
    """
    cfg = config or ValidationConfig()
    failures: List[str] = []

    if not data_report.is_valid:
        failures.append(data_report.reason_code or "DATA_VALIDATION_FAILED")
        return SetupValidationDecision(
            passed=False,
            reason_code=data_report.reason_code or "DATA_VALIDATION_FAILED",
            failures=failures,
        )

    trend_status: Literal["PASS", "FAIL"] = "PASS" if candidate.trend_ok else "FAIL"
    mom_status: Literal["PASS", "FAIL"] = "PASS" if candidate.momentum_ok else "FAIL"
    pa_status: Literal["PASS", "FAIL"] = "PASS" if candidate.price_action_ok else "FAIL"

    if candidate.volume_required and cfg.require_volume_for_breakout and data_report.volume_reliable:
        vol_status: Literal["PASS", "FAIL", "N/A"] = "PASS" if candidate.volume_ok else "FAIL"
    elif not data_report.volume_reliable and candidate.volume_required:
        # Provider does not report reliable volume (e.g. indices)
        vol_status = "N/A"
    else:
        vol_status = "PASS" if candidate.volume_ok else "FAIL"

    mtf_status: Literal["PASS", "FAIL"] = "PASS" if mtf_result.passed else "FAIL"
    rr_status: Literal["PASS", "FAIL"] = "PASS" if risk_result.passed else "FAIL"

    # Collect specific gate failure code in priority order (mandatory MTF availability first)
    reason_code: Optional[str] = None
    if mtf_status == "FAIL" and mtf_result.reason_code == "MISSING_MANDATORY_TIMEFRAME":
        reason_code = "MISSING_MANDATORY_TIMEFRAME"
    if trend_status == "FAIL":
        failures.append("Mandatory trend/structure confirmation failed.")
        reason_code = reason_code or "NO_TREND_CONFIRMATION"
    if mom_status == "FAIL":
        failures.append("Mandatory momentum confirmation failed or indicators conflict.")
        reason_code = reason_code or "CONFLICTING_INDICATORS"
    if pa_status == "FAIL":
        failures.append("Mandatory price action confirmation failed.")
        reason_code = reason_code or "NO_PRICE_ACTION_CONFIRMATION"
    if vol_status == "FAIL":
        failures.append("Mandatory breakout volume expansion failed.")
        reason_code = reason_code or "UNCONFIRMED_VOLUME_BREAKOUT"
    if mtf_status == "FAIL":
        failures.extend(mtf_result.conflict_notes or ["Multi-timeframe check failed."])
        reason_code = reason_code or mtf_result.reason_code or "MTF_CONFLICT"
    if rr_status == "FAIL":
        failures.append(risk_result.reason_detail or "Risk/Reward gate failed.")
        reason_code = reason_code or risk_result.reason_code or "POOR_RISK_REWARD"

    # Conflict check against opposing strategy agents
    opposing_dir = "BEARISH" if candidate.direction == "BULLISH" else "BULLISH"
    opposing_agents = [a for a in agents if a.verdict == opposing_dir]
    if conflict.disagreement_score > cfg.max_disagreement_pct or len(opposing_agents) >= 2:
        failures.append(
            f"Strategy Conflict Engine shows high conflict ({conflict.disagreement_score:.1f}% disagreement, {len(opposing_agents)} opposing agents)."
        )
        reason_code = reason_code or "CONFLICTING_SIGNALS"

    # Contradicting evidence flagged directly inside detector
    if candidate.contradicting_evidence:
        failures.extend(candidate.contradicting_evidence)
        reason_code = reason_code or "CONFLICTING_INDICATORS"

    matrix = SetupValidationMatrix(
        trend=trend_status,
        momentum=mom_status,
        price_action=pa_status,
        volume=vol_status,
        risk_reward=rr_status,
        multi_timeframe=mtf_status,
    )

    if failures:
        return SetupValidationDecision(
            passed=False,
            reason_code=reason_code or "INSUFFICIENT_CONFIRMATION",
            failures=failures,
            matrix=matrix,
            quality_score=0.0,
            quality_factors=[],
        )

    # Deterministic structural quality score (0..100) — strictly a checklist completeness score, NOT win probability!
    score = 0.0
    factors: List[str] = []

    score += 20.0
    factors.append("Data quality & completeness verified (+20)")

    score += 20.0
    factors.append(f"Structure & EMA alignment confirmed ({struct.trend_strength:.0f}/100 strength) (+20)")

    score += 15.0
    factors.append("Momentum & price action conditions satisfied (+15)")

    if mtf_result.passed and mtf_result.details:
        score += 15.0
        factors.append("Multi-timeframe higher-timeframe structure aligned (+15)")
    else:
        score += 5.0
        factors.append("Single-timeframe higher-context baseline (+5)")

    if risk_result.risk_reward >= 2.5:
        score += 15.0
        factors.append(f"Favorable Risk:Reward ratio 1:{risk_result.risk_reward:.2f} >= 2.5 (+15)")
    else:
        score += 10.0
        factors.append(f"Minimum Risk:Reward threshold met 1:{risk_result.risk_reward:.2f} (+10)")

    # Optional quality enhancers (contribute only after ALL mandatory checks passed)
    if indicators.volume_ratio >= 1.25 and data_report.volume_reliable:
        score += 10.0
        factors.append(f"Optional enhancer: relative volume {indicators.volume_ratio:.2f}x >= 1.25x (+10)")
    if indicators.ema200 is not None and (
        (candidate.direction == "BULLISH" and indicators.price > indicators.ema200)
        or (candidate.direction == "BEARISH" and indicators.price < indicators.ema200)
    ):
        score += 5.0
        factors.append("Optional enhancer: macro EMA200 alignment (+5)")

    return SetupValidationDecision(
        passed=True,
        reason_code=None,
        failures=[],
        matrix=matrix,
        quality_score=round(min(100.0, score), 1),
        quality_factors=factors,
    )
