"""
Multi-Timeframe Validation Engine.
Evaluates actual market structure across higher/lower timeframes without ever inventing missing data.
If a mandatory timeframe is missing or fails data validation, rejects setup validation explicitly.
"""
from dataclasses import dataclass, field
from typing import Dict, List, Literal, Optional

import pandas as pd

from app.services.indicators import compute_indicators
from app.services.providers.yfinance_provider import INTRADAY_INTERVALS
from app.services.setup_engine.structure_analyzer import analyze_market_structure


@dataclass
class MTFTimeframeBias:
    timeframe: str
    trend_direction: Literal["BULLISH", "BEARISH", "SIDEWAYS"]
    trend_strength: float
    ema_alignment: Literal["BULLISH", "BEARISH", "MIXED"]
    available: bool = True
    error: Optional[str] = None


@dataclass
class MTFValidationResult:
    passed: bool
    reason_code: Optional[str] = None
    has_conflict: bool = False
    details: Dict[str, MTFTimeframeBias] = field(default_factory=dict)
    supporting_notes: List[str] = field(default_factory=list)
    conflict_notes: List[str] = field(default_factory=list)
    missing_mandatory: List[str] = field(default_factory=list)


def default_mandatory_timeframes(base_timeframe: str) -> List[str]:
    """Higher timeframes required before confirming lower-timeframe entries."""
    if base_timeframe in ("1m", "3m", "5m", "15m", "30m"):
        return ["1h", "1d"]
    if base_timeframe in ("1h", "2h", "4h"):
        return ["1d"]
    return []


def validate_multi_timeframe(
    *,
    base_timeframe: str,
    setup_direction: Literal["BULLISH", "BEARISH"],
    mtf_dataframes: Dict[str, pd.DataFrame],
    mandatory_timeframes: Optional[List[str]] = None,
    min_bars_per_tf: int = 35,
    require_strict_htf_alignment: bool = True,
) -> MTFValidationResult:
    """
    Validate setup direction against higher/secondary timeframes.
    Rules:
    - Never invent missing timeframe data.
    - Fail explicitly if any mandatory timeframe is missing or has insufficient bars.
    - Prevent lower-timeframe setups from overriding conflicting higher-timeframe structure.
    """
    req_tfs = (
        list(mandatory_timeframes)
        if mandatory_timeframes is not None
        else default_mandatory_timeframes(base_timeframe)
    )
    # Remove self-timeframe if present
    req_tfs = [tf for tf in req_tfs if tf != base_timeframe]

    details: Dict[str, MTFTimeframeBias] = {}
    missing_mandatory: List[str] = []
    supporting_notes: List[str] = []
    conflict_notes: List[str] = []

    for tf in sorted(set(req_tfs) | set(mtf_dataframes.keys())):
        if tf == base_timeframe:
            continue
        frame = mtf_dataframes.get(tf)
        if frame is None or not isinstance(frame, pd.DataFrame) or frame.empty or len(frame) < min_bars_per_tf:
            reason = (
                "missing"
                if frame is None or not isinstance(frame, pd.DataFrame) or frame.empty
                else f"insufficient bars ({len(frame)} < {min_bars_per_tf})"
            )
            details[tf] = MTFTimeframeBias(
                timeframe=tf,
                trend_direction="SIDEWAYS",
                trend_strength=0.0,
                ema_alignment="MIXED",
                available=False,
                error=reason,
            )
            if tf in req_tfs:
                missing_mandatory.append(tf)
                conflict_notes.append(f"Mandatory timeframe '{tf}' is unavailable ({reason}).")
            continue

        # Ensure candle geometry on MTF frame is sane
        bad_geom = (
            frame[["open", "high", "low", "close"]].isna().any().any()
            or (frame["high"] < frame["low"]).any()
            or (frame["close"] <= 0).any()
        )
        if bad_geom:
            details[tf] = MTFTimeframeBias(
                timeframe=tf,
                trend_direction="SIDEWAYS",
                trend_strength=0.0,
                ema_alignment="MIXED",
                available=False,
                error="malformed OHLCV bars",
            )
            if tf in req_tfs:
                missing_mandatory.append(tf)
                conflict_notes.append(f"Mandatory timeframe '{tf}' has invalid/missing OHLCV data.")
            continue

        is_intraday = tf in INTRADAY_INTERVALS
        enriched, snap = compute_indicators(frame, is_intraday=is_intraday)
        struct = analyze_market_structure(enriched, snap)
        details[tf] = MTFTimeframeBias(
            timeframe=tf,
            trend_direction=struct.trend_direction,
            trend_strength=struct.trend_strength,
            ema_alignment=struct.ema_alignment,
            available=True,
        )

        # Evaluate alignment vs direct opposition
        if struct.trend_direction == setup_direction:
            supporting_notes.append(
                f"{tf.upper()} confirms {setup_direction} structure (strength {struct.trend_strength:.0f})."
            )
        elif struct.trend_direction != "SIDEWAYS" and struct.trend_direction != setup_direction:
            conflict_notes.append(
                f"{tf.upper()} higher-timeframe trend is {struct.trend_direction} (opposes {setup_direction} setup on {base_timeframe})."
            )
        else:
            # Sideways higher timeframe: flag neutral structure without hard directional conflict unless momentum clashes
            if tf in req_tfs and require_strict_htf_alignment:
                supporting_notes.append(
                    f"{tf.upper()} structure is sideways/neutral (no active higher-timeframe headwind)."
                )

    if missing_mandatory:
        return MTFValidationResult(
            passed=False,
            reason_code="MISSING_MANDATORY_TIMEFRAME",
            has_conflict=True,
            details=details,
            supporting_notes=supporting_notes,
            conflict_notes=conflict_notes,
            missing_mandatory=missing_mandatory,
        )

    opposing_htf = [
        tf
        for tf, b in details.items()
        if b.available and b.trend_direction in ("BULLISH", "BEARISH") and b.trend_direction != setup_direction
    ]
    if opposing_htf and require_strict_htf_alignment:
        return MTFValidationResult(
            passed=False,
            reason_code="MTF_STRUCTURE_CONFLICT",
            has_conflict=True,
            details=details,
            supporting_notes=supporting_notes,
            conflict_notes=conflict_notes,
            missing_mandatory=[],
        )

    return MTFValidationResult(
        passed=True,
        reason_code=None,
        has_conflict=bool(opposing_htf),
        details=details,
        supporting_notes=supporting_notes,
        conflict_notes=conflict_notes,
        missing_mandatory=[],
    )
