"""
LLM Explanation & Anti-Hallucination Guardrail Layer.
Rules:
1. Only runs when deterministic engines ALREADY returned status == VALID_SETUP.
2. Never creates BUY/SELL signals or overrides NO_VALID_SETUP.
3. If LLM is unavailable or fails -> returns (None, None) (never fabricates AI text).
4. Verifies every numeric price/indicator mentioned in LLM reasoning against verified numbers;
   if the LLM hallucinates prices or tries to override/flip the setup -> rejects LLM output.
"""
import json
import logging
import re
from typing import Iterable, List, Optional, Set, Tuple

from app.core.llm_client import generate_structured_json
from app.models.schemas import SetupIndicators, ValidSetupReport

logger = logging.getLogger(__name__)

_NUMBER_RE = re.compile(r"(?<![A-Za-z0-9_.])(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?![A-Za-z0-9_])")

# Benign period/parameter/rule numbers commonly cited legitimately in prose
_BENIGN_CONSTANTS: Set[float] = {
    0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 9.0, 10.0, 12.0, 14.0, 15.0, 20.0,
    24.0, 26.0, 30.0, 45.0, 50.0, 60.0, 70.0, 100.0, 200.0,
}


def collect_verified_numbers(report: ValidSetupReport, extra_numbers: Iterable[float] = ()) -> List[float]:
    """Collect all legitimate verified numbers that the LLM is allowed to cite."""
    ind: SetupIndicators = report.indicators
    nums: List[float] = [
        report.entry_zone.min,
        report.entry_zone.max,
        report.stop_loss,
        report.risk_per_share,
        report.reward_per_share,
        report.risk_reward,
        report.invalidation_level,
        report.quality_score,
        *report.targets,
        *extra_numbers,
    ]
    for attr in ("rsi", "ema20", "ema50", "ema200", "sma20", "macd", "macd_signal", "macd_histogram", "stoch_rsi_k", "stoch_rsi_d", "atr"):
        val = getattr(ind, attr, None)
        if val is not None:
            nums.append(float(val))
    return [float(x) for x in nums if x is not None]


def verify_llm_reasoning(
    reasoning: str,
    report: ValidSetupReport,
    extra_numbers: Iterable[float] = (),
) -> Tuple[bool, Optional[str]]:
    """
    Validate that LLM explanation:
    - Does not attempt to override directional bias or issue forbidden guarantees
    - Does not invent prices, indicators, or unverified win probabilities
    """
    if not reasoning or not reasoning.strip():
        return False, "Empty LLM explanation."

    lowered = reasoning.lower()
    # Reject claims of guaranteed profit / risk-free / win-probability confusion
    forbidden_phrases = (
        "guaranteed profit",
        "risk-free",
        "100% certain",
        "chance of winning",
        "probability of success",
        "win rate is",
    )
    for phrase in forbidden_phrases:
        if phrase in lowered:
            return False, f"Forbidden claim '{phrase}' detected in LLM output."

    # Reject direction override attempts (e.g. setup is BULLISH but LLM advocates SHORT/SELL/BEARISH override)
    if report.direction == "BULLISH" and re.search(r"\b(sell now|short now|enter short|force sell|override)\b", lowered):
        return False, "LLM attempted to contradict deterministic BULLISH direction."
    if report.direction == "BEARISH" and re.search(r"\b(buy now|long now|enter long|force buy|override)\b", lowered):
        return False, "LLM attempted to contradict deterministic BEARISH direction."

    verified_vals = collect_verified_numbers(report, extra_numbers=extra_numbers)

    # Extract all numbers from LLM output text and verify each against verified_vals or benign indicator periods
    for match in _NUMBER_RE.finditer(reasoning):
        token = match.group(1).replace(",", "")
        try:
            num = float(token)
        except ValueError:
            continue

        abs_num = abs(num)
        if abs_num in _BENIGN_CONSTANTS:
            continue

        # Check closeness against any verified metric (within 1.5% relative or 0.05 absolute rounding tolerance)
        matched = any(
            abs(num - v) <= max(0.05, abs(v) * 0.015) or abs(abs_num - abs(v)) <= max(0.05, abs(v) * 0.015)
            for v in verified_vals
        )
        if not matched:
            return False, f"Hallucinated or unverified numeric value '{token}' detected in LLM output."

    return True, None


async def generate_verified_setup_explanation(
    report: ValidSetupReport,
    extra_verified_numbers: Iterable[float] = (),
) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """
    Generate explanation ONLY for an already-validated VALID_SETUP.
    Returns (reasoning_or_none, provider_name_or_none, guardrail_warning_or_none).
    If LLM is unavailable -> returns (None, None, None) without synthesizing fake AI commentary.
    """
    if report.status != "VALID_SETUP":
        return None, None, "Blocked: LLM cannot explain a rejected NO_VALID_SETUP."

    payload = {
        "symbol": report.symbol,
        "exchange": report.exchange,
        "timeframe": report.timeframe,
        "data_status": report.data_status,
        "market_status": report.market_status,
        "strategy": report.strategy,
        "direction": report.direction,
        "entry_zone": report.entry_zone.model_dump(),
        "stop_loss": report.stop_loss,
        "targets": report.targets,
        "risk_reward": report.risk_reward,
        "indicators": report.indicators.model_dump(),
        "validation": report.validation.model_dump(),
        "supporting_evidence": report.supporting_evidence,
        "contradicting_evidence": report.contradicting_evidence,
        "invalidation_conditions": report.invalidation_conditions,
    }

    system_prompt = (
        "You are TradeMind AI's Evidence Explainer. "
        "STRICT RULES: "
        "1. Explain ONLY the already-validated quantitative setup provided in VERIFIED_SETUP. "
        "2. Use ONLY numbers, levels, and indicators verbatim from VERIFIED_SETUP. NEVER invent prices, percentages, or win rates. "
        "3. Explain why the setup passed, note any contradicting evidence, and clearly state invalidation risk. "
        "4. NEVER promise profits or describe any trade as risk-free. "
        "Return ONLY valid JSON: {\"reasoning\": \"2-3 concise factual sentences.\"}."
    )
    user_prompt = f"VERIFIED_SETUP: {json.dumps(payload, separators=(',', ':'))}"

    parsed, provider = await generate_structured_json(system_prompt, user_prompt, temperature=0.1, max_tokens=350)
    if parsed is None:
        # LLM unavailable: leave reasoning=None (Section 12: do not generate AI explanation when unavailable)
        return None, None, None

    # Guard against LLM attempting to smuggle status/override fields in JSON
    raw_status = str(parsed.get("status", "")).upper()
    if raw_status and raw_status != "VALID_SETUP":
        logger.warning(f"LLM attempted status override ({raw_status}); rejecting LLM output.")
        return None, provider, "LLM status override blocked."

    reasoning = parsed.get("reasoning")
    if not isinstance(reasoning, str) or not reasoning.strip():
        return None, provider, "LLM returned empty reasoning."

    ok, err = verify_llm_reasoning(reasoning, report, extra_numbers=extra_verified_numbers)
    if not ok:
        logger.warning(f"LLM reasoning rejected by anti-hallucination guardrail: {err}")
        return None, provider, err

    return reasoning.strip(), provider, None
