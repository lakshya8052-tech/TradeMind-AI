"""
Evidence-Based Market Analysis Agent Orchestrator.
Enforces the strict quantitative-first pipeline:
  Market Data -> Strict Data Validation -> Indicators -> Market Structure
  -> MTF Validation -> Setup Detection -> Risk Management -> Quality Filter
  -> (if VALID_SETUP) Guarded LLM Explanation Layer.

CORE RULE: NO VALID SETUP = NO TRADE SIGNAL.
"""
import logging
from datetime import datetime, timezone
from typing import Dict, Literal, Optional, Union

import pandas as pd

from app.models.schemas import (
    IndicatorSnapshot,
    NoValidSetupResponse,
    SetupIndicators,
    ValidSetupReport,
)
from app.services.agents import (
    run_momentum_agent,
    run_price_action_agent,
    run_smc_agent,
    run_trend_agent,
)
from app.services.conflict_engine import analyze_strategy_conflicts
from app.services.indicators import compute_indicators
from app.services.providers.yfinance_provider import INTRADAY_INTERVALS
from app.services.setup_engine.data_validator import (
    DataValidationConfig,
    validate_market_data,
)
from app.services.setup_engine.llm_explainer import generate_verified_setup_explanation
from app.services.setup_engine.mtf_validator import validate_multi_timeframe
from app.services.setup_engine.risk_manager import evaluate_setup_risk
from app.services.setup_engine.setup_detector import detect_candidate_setups
from app.services.setup_engine.setup_validator import (
    ValidationConfig,
    validate_candidate_setup,
)
from app.services.setup_engine.structure_analyzer import analyze_market_structure

logger = logging.getLogger(__name__)


def _build_no_setup(
    symbol: str,
    timeframe: str,
    reason_code: str,
    internal_details: Optional[list[str]] = None,
) -> NoValidSetupResponse:
    logger.info(
        f"[SetupAgent] NO_VALID_SETUP | symbol={symbol} tf={timeframe} reason={reason_code} details={internal_details or []}"
    )
    return NoValidSetupResponse(
        status="NO_VALID_SETUP",
        symbol=symbol,
        timeframe=timeframe,
        reason_code=reason_code,
    )


def _to_setup_indicators(snap: IndicatorSnapshot) -> SetupIndicators:
    return SetupIndicators(
        rsi=snap.rsi14,
        ema20=snap.ema20,
        ema50=snap.ema50,
        ema200=snap.ema200,
        sma20=snap.sma20,
        macd=snap.macd,
        macd_signal=snap.macd_signal,
        macd_histogram=snap.macd_histogram,
        stoch_rsi_k=snap.stoch_rsi_k,
        stoch_rsi_d=snap.stoch_rsi_d,
        atr=snap.atr14,
    )


async def evaluate_evidence_based_setup(
    *,
    symbol: str,
    exchange: str,
    timeframe: str,
    df: Optional[pd.DataFrame],
    current_price: Optional[float],
    data_status: str,
    market_status: str,
    data_source: str,
    last_updated: str,
    asset_type: Literal["crypto", "equity", "index"] = "equity",
    mtf_dataframes: Optional[Dict[str, pd.DataFrame]] = None,
    mandatory_timeframes: Optional[list[str]] = None,
    validation_config: Optional[ValidationConfig] = None,
    now_ts: Optional[int] = None,
    enable_llm_explanation: bool = True,
) -> Union[ValidSetupReport, NoValidSetupResponse]:
    """
    Execute the complete fail-closed quantitative analysis and setup validation pipeline.
    Returns ValidSetupReport ONLY when every mandatory check and R:R passes; otherwise NO_VALID_SETUP.
    """
    cfg = validation_config or ValidationConfig()

    # 1. Strict First-Priority Data Validation
    data_report = validate_market_data(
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
        config=DataValidationConfig(min_candles=cfg.min_bars),
    )
    if not data_report.is_valid:
        return _build_no_setup(
            symbol=symbol,
            timeframe=timeframe,
            reason_code=data_report.reason_code or "MARKET_DATA_INVALID",
            internal_details=data_report.failures,
        )

    assert df is not None
    is_intraday = timeframe in INTRADAY_INTERVALS

    # 2. Deterministic Technical Indicators & 4-Agent Conflict Context
    enriched_df, indicators = compute_indicators(df, is_intraday=is_intraday)
    agents = [
        run_trend_agent(enriched_df, indicators),
        run_momentum_agent(enriched_df, indicators),
        run_price_action_agent(enriched_df, indicators),
        run_smc_agent(enriched_df, indicators),
    ]
    conflict = analyze_strategy_conflicts(agents, indicators)

    # 3. Deterministic Market Structure Analyzer
    struct = analyze_market_structure(enriched_df, indicators)

    # 4. Candidate Setup Identification (Setups A-E)
    candidates, detector_diags = detect_candidate_setups(
        enriched_df,
        indicators,
        struct,
        volume_reliable=data_report.volume_reliable,
    )
    if not candidates:
        return _build_no_setup(
            symbol=symbol,
            timeframe=timeframe,
            reason_code="INSUFFICIENT_CONFIRMATION",
            internal_details=detector_diags,
        )

    # 5. Evaluate each candidate through MTF, Risk Management, and Quality Filter
    mtf_frames = mtf_dataframes or {}
    best_report: Optional[ValidSetupReport] = None
    best_quality = -1.0
    rejection_reasons: list[str] = list(detector_diags)
    primary_failure_code: Optional[str] = None

    for candidate in candidates:
        mtf_res = validate_multi_timeframe(
            base_timeframe=timeframe,
            setup_direction=candidate.direction,
            mtf_dataframes=mtf_frames,
            mandatory_timeframes=mandatory_timeframes,
            min_bars_per_tf=min(35, cfg.min_bars),
            require_strict_htf_alignment=cfg.require_mtf_alignment,
        )
        risk_res = evaluate_setup_risk(candidate, min_risk_reward=cfg.min_risk_reward)
        decision = validate_candidate_setup(
            candidate=candidate,
            data_report=data_report,
            indicators=indicators,
            struct=struct,
            mtf_result=mtf_res,
            risk_result=risk_res,
            agents=agents,
            conflict=conflict,
            config=cfg,
        )
        if not decision.passed or decision.matrix is None:
            rejection_reasons.append(f"{candidate.strategy}: {decision.reason_code} -> {decision.failures}")
            if primary_failure_code is None and decision.reason_code:
                primary_failure_code = decision.reason_code
            continue

        # Merge verified MTF supporting notes & any non-blocking conflict warnings
        sup_ev = list(candidate.supporting_evidence) + mtf_res.supporting_notes
        contra_ev = list(candidate.contradicting_evidence) + mtf_res.conflict_notes + data_report.warnings

        # Strictly guard market status awareness inside invalidation conditions
        inv_conds = list(candidate.invalidation_conditions)
        if data_report.effective_data_status == "HISTORICAL":
            inv_conds.append(f"Market {market_status}: evaluated on HISTORICAL session close ({data_report.latest_date}), not a live order stream.")

        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        report = ValidSetupReport(
            status="VALID_SETUP",
            symbol=symbol,
            exchange=exchange,
            timeframe=timeframe,
            data_status=data_report.effective_data_status,
            market_status="OPEN" if str(market_status).upper() == "OPEN" else "CLOSED",
            data_source=data_source,
            strategy=candidate.strategy,
            direction=candidate.direction,
            entry_zone=candidate.entry_zone,
            stop_loss=risk_res.stop_loss,
            targets=risk_res.targets,
            risk_per_share=risk_res.risk_per_share,
            reward_per_share=risk_res.reward_per_share,
            risk_reward=risk_res.risk_reward,
            invalidation_level=risk_res.invalidation_level,
            indicators=_to_setup_indicators(indicators),
            validation=decision.matrix,
            supporting_evidence=sup_ev[:6],
            contradicting_evidence=contra_ev[:4],
            invalidation_conditions=inv_conds[:4],
            quality_score=decision.quality_score,
            quality_factors=decision.quality_factors,
            reasoning=None,
            llm_provider=None,
            generated_at=now_iso,
        )
        if decision.quality_score > best_quality:
            best_quality = decision.quality_score
            best_report = report

    if best_report is None:
        return _build_no_setup(
            symbol=symbol,
            timeframe=timeframe,
            reason_code=primary_failure_code or "INSUFFICIENT_CONFIRMATION",
            internal_details=rejection_reasons,
        )

    # 6. Guarded LLM Explanation Layer (ONLY runs after VALID_SETUP confirmed!)
    if enable_llm_explanation:
        extra_nums = [
            indicators.price,
            indicators.prev_close,
            indicators.volume_ratio,
            indicators.atr_pct,
            struct.nearest_support,
            struct.nearest_resistance,
            struct.prior_support,
            struct.prior_resistance,
            struct.range_high,
            struct.range_low,
            struct.breakout_level,
        ]
        reasoning, provider, _ = await generate_verified_setup_explanation(
            best_report, extra_verified_numbers=extra_nums
        )
        best_report.reasoning = reasoning
        best_report.llm_provider = provider

    return best_report


def enforce_no_override_guard(
    deterministic_result: Union[ValidSetupReport, NoValidSetupResponse],
    llm_candidate_payload: Optional[dict] = None,
) -> Union[ValidSetupReport, NoValidSetupResponse]:
    """
    Hard invariant: an LLM response must NEVER turn NO_VALID_SETUP into VALID_SETUP,
    override deterministic stop/target/direction, or inject BUY/SELL signals.
    """
    if isinstance(deterministic_result, NoValidSetupResponse) or deterministic_result.status != "VALID_SETUP":
        return deterministic_result
    return deterministic_result
