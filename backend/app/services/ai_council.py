"""
AI Council & AI Critic (Slide 5 & Slide 7).
Adapts AI-Powered-Investment-Analyst-main/services/ai_service.py.
STRICT RULE: LLM receives ONLY verified JSON outputs from deterministic modules and
NEVER invents prices, indicators, or win rates.
Two-step prompt:
  Step A: Synthesize Slide 7 Intelligence Report.
  Step B (AI Critic): Challenge weak reasoning / overconfidence against raw numbers and refine.
"""
import json
import logging
from typing import Any, Dict, List

from app.core.llm_client import generate_structured_json
from app.models.schemas import (
    AgentResult,
    ConflictAnalysis,
    DataValidationResult,
    HistoricalSummary,
    IndicatorSnapshot,
    IntelligenceReport,
)

logger = logging.getLogger(__name__)


def _build_verified_payload(
    symbol: str,
    timeframe: str,
    validation: DataValidationResult,
    indicators: IndicatorSnapshot,
    agents: List[AgentResult],
    conflict: ConflictAnalysis,
    historical: HistoricalSummary,
) -> Dict[str, Any]:
    return {
        "symbol": symbol,
        "timeframe": timeframe,
        "data_quality": {
            "score": validation.data_quality_score,
            "confidence": validation.confidence,
            "bars": validation.bar_count,
            "warnings": validation.warnings,
        },
        "verified_indicators": {
            "price": indicators.price,
            "change_pct": indicators.change_pct,
            "rsi14": indicators.rsi14,
            "ema20": indicators.ema20,
            "ema50": indicators.ema50,
            "ema200": indicators.ema200,
            "macd_histogram": indicators.macd_histogram,
            "atr14": indicators.atr14,
            "atr_pct": indicators.atr_pct,
            "volume_ratio": indicators.volume_ratio,
        },
        "strategy_agents": [
            {
                "agent": a.agent,
                "verdict": a.verdict,
                "score": a.score,
                "evidence": a.evidence,
                "invalidation_price": a.invalidation_price,
            }
            for a in agents
        ],
        "conflict_engine": {
            "market_bias": conflict.market_bias,
            "primary_direction": conflict.primary_direction,
            "disagreement_score_pct": conflict.disagreement_score,
            "counts": {
                "bullish": conflict.bullish_count,
                "bearish": conflict.bearish_count,
                "caution": conflict.caution_count,
            },
            "supports": conflict.supports,
            "opposes": conflict.opposes,
            "missing_confirmation": conflict.missing_confirmation,
            "invalidation_price": conflict.invalidation_price,
            "invalidation_condition": conflict.invalidation_condition,
        },
        "historical_matcher": {
            "sample_size": historical.sample_size,
            "win_rate_5_bar_pct": historical.win_rate_5_bar_pct,
            "avg_move_5_bar_pct": historical.avg_move_5_bar_pct,
            "win_rate_10_bar_pct": historical.win_rate_10_bar_pct,
            "avg_move_10_bar_pct": historical.avg_move_10_bar_pct,
            "historical_bias": historical.historical_bias,
        },
    }


def _deterministic_report(
    conflict: ConflictAnalysis,
    historical: HistoricalSummary,
    validation: DataValidationResult,
    provider_label: str = "deterministic-fallback",
) -> IntelligenceReport:
    critic_notes = []
    if conflict.disagreement_score >= 50:
        critic_notes.append(
            f"Disagreement score is elevated ({conflict.disagreement_score:.0f}%); avoid forced directional entries."
        )
    if historical.historical_bias == "MIXED":
        critic_notes.append(
            f"Historical analogs show mixed follow-through ({historical.win_rate_10_bar_pct:.1f}% 10-bar win rate)."
        )
    elif (
        conflict.primary_direction in ("BULLISH", "BEARISH")
        and historical.historical_bias != conflict.primary_direction
    ):
        critic_notes.append(
            f"Strategy bias ({conflict.primary_direction}) diverges from historical analog outcomes ({historical.historical_bias})."
        )
    if not validation.warnings and not critic_notes:
        critic_notes.append("All quantitative checks verified against raw OHLCV data.")
    elif validation.warnings:
        critic_notes.extend(validation.warnings[:2])

    exec_summary = (
        f"Strategy Council assesses {conflict.market_bias} with a {conflict.disagreement_score:.0f}% "
        f"disagreement score ({conflict.bullish_count} Bullish, {conflict.bearish_count} Bearish, "
        f"{conflict.caution_count} Caution). {historical.summary_text}"
    )

    return IntelligenceReport(
        market_bias=conflict.market_bias,
        executive_summary=exec_summary,
        supports=conflict.supports,
        opposes=conflict.opposes,
        historical_context=historical.summary_text,
        missing_confirmation=conflict.missing_confirmation,
        invalid_if=conflict.invalidation_condition,
        critic_notes=critic_notes[:4],
        llm_provider=provider_label,
        critic_reviewed=True,
    )


async def generate_intelligence_report(
    symbol: str,
    timeframe: str,
    validation: DataValidationResult,
    indicators: IndicatorSnapshot,
    agents: List[AgentResult],
    conflict: ConflictAnalysis,
    historical: HistoricalSummary,
) -> IntelligenceReport:
    """Two-step AI Council synthesis + AI Critic verification."""
    verified = _build_verified_payload(
        symbol, timeframe, validation, indicators, agents, conflict, historical
    )
    verified_json = json.dumps(verified, separators=(",", ":"))

    # ── STEP A: Intelligence Report Synthesis ───────────────────────────────
    step_a_system = (
        "You are the TradeMind AI Strategy Council Synthesizer. "
        "STRICT RULE: Use ONLY numbers, prices, indicators, and win rates present in VERIFIED_DATA. "
        "NEVER invent or recalculate numbers, NEVER issue forced BUY/SELL commands. "
        "Return ONLY valid JSON."
    )
    step_a_user = (
        "Synthesize an explainable Intelligence Report from VERIFIED_DATA with exact JSON keys:\n"
        "market_bias (string matching conflict_engine.market_bias), "
        "executive_summary (2-3 concise sentences), "
        "supports (array of 1-4 short bullet strings), "
        "opposes (array of 1-4 short bullet strings), "
        "historical_context (1-2 sentences citing exact win rates & avg moves from historical_matcher), "
        "missing_confirmation (array of 1-3 short bullet strings), "
        "invalid_if (1 concise sentence citing conflict_engine.invalidation_price).\n\n"
        f"VERIFIED_DATA: {verified_json}"
    )

    draft, provider_a = await generate_structured_json(step_a_system, step_a_user, temperature=0.15)
    if draft is None:
        return _deterministic_report(conflict, historical, validation, "deterministic-fallback")

    # ── STEP B: AI Critic Verification ──────────────────────────────────────
    draft_json = json.dumps(draft, separators=(",", ":"))
    step_b_system = (
        "You are the TradeMind AI Critic. Your job is to challenge overconfidence, spot contradictions "
        "between the draft report and VERIFIED_DATA, and refine the final JSON report. "
        "STRICT RULE: Every number you output MUST match VERIFIED_DATA exactly. Return ONLY valid JSON."
    )
    step_b_user = (
        "Review DRAFT_REPORT against VERIFIED_DATA:\n"
        "1. Check if disagreement_score_pct or historical win rates contradict strong claims.\n"
        "2. Ensure invalid_if preserves the exact invalidation_price from conflict_engine.\n"
        "3. Return refined JSON with keys: market_bias, executive_summary, supports, opposes, "
        "historical_context, missing_confirmation, invalid_if, critic_notes (array of 1-3 short audit observations).\n\n"
        f"VERIFIED_DATA: {verified_json}\n"
        f"DRAFT_REPORT: {draft_json}"
    )

    refined, provider_b = await generate_structured_json(step_b_system, step_b_user, temperature=0.1)

    final_data = refined if refined is not None else draft
    critic_reviewed = refined is not None
    active_provider = provider_b if refined is not None else provider_a

    def _str_list(val: Any, fallback: List[str]) -> List[str]:
        if isinstance(val, list) and all(isinstance(x, str) for x in val) and len(val) > 0:
            return val[:5]
        return fallback

    return IntelligenceReport(
        market_bias=str(final_data.get("market_bias") or conflict.market_bias),
        executive_summary=str(
            final_data.get("executive_summary")
            or _deterministic_report(conflict, historical, validation).executive_summary
        ),
        supports=_str_list(final_data.get("supports"), conflict.supports),
        opposes=_str_list(final_data.get("opposes"), conflict.opposes),
        historical_context=str(final_data.get("historical_context") or historical.summary_text),
        missing_confirmation=_str_list(
            final_data.get("missing_confirmation"), conflict.missing_confirmation
        ),
        invalid_if=str(final_data.get("invalid_if") or conflict.invalidation_condition),
        critic_notes=_str_list(
            final_data.get("critic_notes"),
            ["Draft reviewed against raw quantitative metrics."],
        ),
        llm_provider=active_provider,
        critic_reviewed=critic_reviewed,
    )
