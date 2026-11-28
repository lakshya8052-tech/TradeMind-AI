"""
Automated Test Suite for the Evidence-Based Market Analysis Agent
Tests all 17 mandatory validation, setup, risk, MTF, and LLM anti-hallucination rules,
ensuring NO VALID SETUP = NO TRADE SIGNAL and zero unconfirmed BUY/SELL signals reach the frontend.
"""
import os
import sys
import unittest
from unittest.mock import AsyncMock, patch

import numpy as np
import pandas as pd

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.models.schemas import EntryZone, NoValidSetupResponse, ValidSetupReport
from app.services.setup_engine.agent_orchestrator import (
    enforce_no_override_guard,
    evaluate_evidence_based_setup,
)
from app.services.setup_engine.llm_explainer import (
    generate_verified_setup_explanation,
    verify_llm_reasoning,
)
from app.services.setup_engine.risk_manager import evaluate_setup_risk
from app.services.setup_engine.setup_detector import CandidateSetup
from app.services.setup_engine.setup_validator import ValidationConfig

BASE_TS = 1764300000  # Anchor synthetic unix timestamp (aligned cleanly with step spacing)


def _make_df(
    closes: list[float],
    *,
    step_sec: int = 86400,
    base_ts: int = BASE_TS,
    volumes: list[float] | None = None,
    opens: list[float] | None = None,
    highs: list[float] | None = None,
    lows: list[float] | None = None,
) -> pd.DataFrame:
    n = len(closes)
    times = [base_ts + i * step_sec for i in range(n)]
    dates = pd.to_datetime(times, unit="s", utc=True).strftime("%Y-%m-%d %H:%M").tolist()
    op = opens if opens is not None else [closes[i - 1] if i > 0 else closes[0] * 0.998 for i in range(n)]
    hi = highs if highs is not None else [max(op[i], closes[i]) * 1.003 for i in range(n)]
    lo = lows if lows is not None else [min(op[i], closes[i]) * 0.997 for i in range(n)]
    vo = volumes if volumes is not None else [100000.0] * n
    return pd.DataFrame(
        {
            "time": times,
            "date": dates,
            "open": op,
            "high": hi,
            "low": lo,
            "close": closes,
            "volume": vo,
        }
    )


def _build_bullish_pullback_df() -> pd.DataFrame:
    """
    Construct a deterministic, realistic HH/HL uptrend with a clean final-bar pullback
    to EMA20 + lower-wick rejection + bullish close and room above to deliver >= 1:2 R:R.
    """
    closes: list[float] = []
    opens: list[float] = []
    highs: list[float] = []
    lows: list[float] = []
    volumes: list[float] = []

    price = 100.0
    # Steady alternating HH/HL swings up from 100 -> ~136 over 78 bars
    for i in range(78):
        cycle = i % 10
        if cycle in (0, 1, 2, 3, 4, 5, 6):
            delta = 0.72
        else:
            delta = -0.35
        o = price
        c = o + delta
        h = max(o, c) + 0.35
        l = min(o, c) - 0.35
        opens.append(round(o, 2))
        closes.append(round(c, 2))
        highs.append(round(h, 2))
        lows.append(round(l, 2))
        volumes.append(120000.0)
        price = c

    # 3-bar pullback hugging EMA20 gently, followed by a confirmation bounce bar turning MACD hist up
    for k in range(3):
        s = pd.Series(closes)
        ema20_k = float(s.ewm(span=20, adjust=False).mean().iloc[-1])
        ok = closes[-1]
        ck = round(ok - (ok - (ema20_k + 0.35)) * 0.55, 2)
        opens.append(round(ok, 2))
        closes.append(ck)
        highs.append(round(max(ok, ck) + 0.25, 2))
        lows.append(round(min(ok, ck) - 0.25, 2))
        volumes.append(110000.0)

    # Bar -2: small test of EMA20
    ema20_a = float(pd.Series(closes).ewm(span=20, adjust=False).mean().iloc[-1])
    o_a = closes[-1]
    c_a = round(ema20_a + 0.20, 2)
    opens.append(round(o_a, 2))
    closes.append(c_a)
    highs.append(round(max(o_a, c_a) + 0.20, 2))
    lows.append(round(ema20_a - 0.50, 2))
    volumes.append(115000.0)

    # Final bar: tests EMA20 with long lower rejection wick and closes strongly above prior bar
    ema20_prev = float(pd.Series(closes).ewm(span=20, adjust=False).mean().iloc[-1])
    o_last = ema20_prev + 0.25
    c_last = ema20_prev + 1.85
    l_last = ema20_prev - 1.95
    h_last = c_last + 0.20
    opens.append(round(o_last, 2))
    closes.append(round(c_last, 2))
    highs.append(round(h_last, 2))
    lows.append(round(l_last, 2))
    volumes.append(175000.0)

    return _make_df(closes, step_sec=86400, opens=opens, highs=highs, lows=lows, volumes=volumes)


def _build_bearish_pullback_df() -> pd.DataFrame:
    """
    Construct a deterministic LH/LL downtrend with a clean rally back to falling EMA20
    + upper-wick rejection + bearish close delivering >= 1:2 R:R.
    """
    closes: list[float] = []
    opens: list[float] = []
    highs: list[float] = []
    lows: list[float] = []
    volumes: list[float] = []

    price = 200.0
    for i in range(78):
        cycle = i % 10
        delta = -0.85 if cycle in (0, 1, 2, 3, 4, 5, 6) else 0.32
        o = price
        c = o + delta
        h = max(o, c) + 0.40
        l = min(o, c) - 0.40
        opens.append(round(o, 2))
        closes.append(round(c, 2))
        highs.append(round(h, 2))
        lows.append(round(l, 2))
        volumes.append(120000.0)
        price = c

    # Natural 3-bar pullback up toward EMA20 supply, then confirmation bearish rejection turning MACD hist down
    for k in range(3):
        s = pd.Series(closes)
        ema20_k = float(s.ewm(span=20, adjust=False).mean().iloc[-1])
        ok = closes[-1]
        ck = round(ok + ((ema20_k - 0.35) - ok) * 0.55, 2)
        opens.append(round(ok, 2))
        closes.append(ck)
        highs.append(round(max(ok, ck) + 0.25, 2))
        lows.append(round(min(ok, ck) - 0.25, 2))
        volumes.append(110000.0)

    # Bar -2: small test of EMA20 supply
    ema20_a = float(pd.Series(closes).ewm(span=20, adjust=False).mean().iloc[-1])
    o_a = closes[-1]
    c_a = round(ema20_a - 0.20, 2)
    opens.append(round(o_a, 2))
    closes.append(c_a)
    highs.append(round(ema20_a + 0.50, 2))
    lows.append(round(min(o_a, c_a) - 0.20, 2))
    volumes.append(115000.0)

    # Final bar: pokes EMA20 with long upper rejection wick and closes strongly below prior bar
    ema20_prev = float(pd.Series(closes).ewm(span=20, adjust=False).mean().iloc[-1])
    o_last = ema20_prev - 0.25
    c_last = ema20_prev - 1.95
    h_last = ema20_prev + 2.10
    l_last = c_last - 0.20
    opens.append(round(o_last, 2))
    closes.append(round(c_last, 2))
    highs.append(round(h_last, 2))
    lows.append(round(l_last, 2))
    volumes.append(175000.0)

    return _make_df(closes, step_sec=86400, opens=opens, highs=highs, lows=lows, volumes=volumes)


def _build_flat_no_trend_df() -> pd.DataFrame:
    """Choppy tight sideways drift around 100 with small doji candles (no breakout, no rejection)."""
    closes = [100.0 + (0.15 if i % 2 == 0 else -0.15) for i in range(80)]
    opens = [100.0 for _ in range(80)]
    highs = [100.3 for _ in range(80)]
    lows = [99.7 for _ in range(80)]
    return _make_df(closes, opens=opens, highs=highs, lows=lows, volumes=[90000.0] * 80)


def _build_resistance_box_df(
    *,
    last_open: float,
    last_high: float,
    last_low: float,
    last_close: float,
    last_volume: float,
    step_sec: int = 86400,
) -> pd.DataFrame:
    """
    Build 79 bars in a clean bullish-leaning base below 120.0 resistance,
    plus customizable final bar to test confirmed breakout vs false breakout vs low-volume breakout.
    """
    closes, opens, highs, lows, vols = [], [], [], [], []
    # Gradual rise from 108 to 118.8 capping at resistance 120.0
    for i in range(79):
        base = 108.0 + (i / 78.0) * 10.5
        wobble = 0.6 if i % 4 in (0, 1) else -0.4
        c = min(119.3, base + wobble)
        o = min(119.1, c - 0.25)
        h = 120.0 if i in (25, 45, 65) else min(119.7, max(o, c) + 0.35)
        l = min(o, c) - 0.40
        opens.append(round(o, 2))
        closes.append(round(c, 2))
        highs.append(round(h, 2))
        lows.append(round(l, 2))
        vols.append(100000.0)

    opens.append(last_open)
    highs.append(last_high)
    lows.append(last_low)
    closes.append(last_close)
    vols.append(last_volume)
    return _make_df(closes, step_sec=step_sec, opens=opens, highs=highs, lows=lows, volumes=vols)


class TestEvidenceBasedSetupAgent(unittest.IsolatedAsyncioTestCase):
    async def test_01_valid_bullish_setup(self):
        df = _build_bullish_pullback_df()
        latest_ts = int(df["time"].iloc[-1])
        res = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=float(df["close"].iloc[-1]),
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            asset_type="equity",
            now_ts=latest_ts + 3600,
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, ValidSetupReport)
        self.assertEqual(res.status, "VALID_SETUP")
        self.assertEqual(res.direction, "BULLISH")
        self.assertLess(res.stop_loss, res.entry_zone.max)
        self.assertTrue(len(res.targets) >= 1 and res.targets[0] > res.entry_zone.min)
        self.assertGreaterEqual(res.risk_reward, 2.0)
        self.assertEqual(res.validation.trend, "PASS")
        self.assertEqual(res.validation.momentum, "PASS")
        self.assertEqual(res.validation.risk_reward, "PASS")
        # LLM was unavailable/disabled -> reasoning must remain None (never fabricated)
        self.assertIsNone(res.reasoning)

    async def test_02_valid_bearish_setup(self):
        df = _build_bearish_pullback_df()
        latest_ts = int(df["time"].iloc[-1])
        res = await evaluate_evidence_based_setup(
            symbol="INFY.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=float(df["close"].iloc[-1]),
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            asset_type="equity",
            now_ts=latest_ts + 3600,
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, ValidSetupReport)
        self.assertEqual(res.status, "VALID_SETUP")
        self.assertEqual(res.direction, "BEARISH")
        self.assertGreater(res.stop_loss, res.entry_zone.min)
        self.assertTrue(len(res.targets) >= 1 and res.targets[0] < res.entry_zone.max)
        self.assertGreaterEqual(res.risk_reward, 2.0)

    async def test_03_no_trend_confirmation(self):
        df = _build_flat_no_trend_df()
        res = await evaluate_evidence_based_setup(
            symbol="TCS.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=100.0,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")

    async def test_04_conflicting_indicators(self):
        # Bullish EMA structure, but final bar collapses into oversold/negative MACD crash + upper/bearish rejection
        df = _build_bullish_pullback_df()
        # Overwrite final 6 bars with sharp contradiction (falling RSI/MACD against bullish EMA50)
        for idx in range(-6, 0):
            o = float(df.loc[df.index[idx - 1], "close"])
            c = o - 2.6
            df.loc[df.index[idx], "open"] = o
            df.loc[df.index[idx], "close"] = c
            df.loc[df.index[idx], "high"] = o + 0.1
            df.loc[df.index[idx], "low"] = c - 0.1
        res = await evaluate_evidence_based_setup(
            symbol="SBIN.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=float(df["close"].iloc[-1]),
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")

    async def test_05_insufficient_candles(self):
        df = _make_df([100.0 + i * 0.2 for i in range(25)])
        res = await evaluate_evidence_based_setup(
            symbol="HDFCBANK.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=104.8,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")
        self.assertEqual(res.reason_code, "INSUFFICIENT_CANDLES")

    async def test_06_stale_market_data(self):
        df = _build_bullish_pullback_df()
        latest_ts = int(df["time"].iloc[-1])
        # Intraday market OPEN, but latest candle is 4 hours old -> STALE
        res = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="15m",
            df=df,
            current_price=float(df["close"].iloc[-1]),
            data_status="DELAYED",
            market_status="OPEN",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28 09:15",
            now_ts=latest_ts + 4 * 3600,
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")
        self.assertEqual(res.reason_code, "STALE_MARKET_DATA")

    async def test_07_missing_ohlcv_values(self):
        df = _build_bullish_pullback_df()
        df.loc[df.index[-5], "close"] = np.nan
        res = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=133.0,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")
        self.assertEqual(res.reason_code, "MISSING_OHLCV_VALUES")

    async def test_08_invalid_candle_structure(self):
        df = _build_bullish_pullback_df()
        # Violate high >= open/close/low
        df.loc[df.index[-3], "high"] = float(df.loc[df.index[-3], "low"]) - 1.0
        res = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=float(df["close"].iloc[-1]),
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")
        self.assertEqual(res.reason_code, "INVALID_CANDLE_STRUCTURE")

    async def test_09_false_breakout(self):
        # Intrabar wick pokes well above 120.0 resistance (122.0), but candle closes back inside at 119.3
        df = _build_resistance_box_df(
            last_open=118.8,
            last_high=122.0,
            last_low=118.5,
            last_close=119.3,
            last_volume=200000.0,
        )
        res = await evaluate_evidence_based_setup(
            symbol="ICICIBANK.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=119.3,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")

    async def test_10_breakout_without_volume_confirmation(self):
        # Closed candle cleanly above 120.0 resistance, BUT volume is starved (0.4x avg vs 1.25x required)
        df = _build_resistance_box_df(
            last_open=119.2,
            last_high=122.2,
            last_low=119.0,
            last_close=121.8,
            last_volume=40000.0,
        )
        res = await evaluate_evidence_based_setup(
            symbol="ICICIBANK.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=121.8,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")

    async def test_11_poor_risk_reward(self):
        cand = CandidateSetup(
            strategy="EMA Trend Pullback",
            direction="BULLISH",
            entry_zone=EntryZone(min=99.5, max=100.0),
            entry_reference=100.0,
            raw_stop_loss=95.0,  # Risk = 5.0
            raw_targets=[104.0],  # Reward = 4.0 -> R:R = 0.8 (< 2.0)
            invalidation_level=95.0,
            trend_ok=True,
            momentum_ok=True,
            price_action_ok=True,
        )
        risk = evaluate_setup_risk(cand, min_risk_reward=2.0)
        self.assertFalse(risk.passed)
        self.assertEqual(risk.reason_code, "POOR_RISK_REWARD")

    async def test_12_missing_stop_loss(self):
        cand = CandidateSetup(
            strategy="EMA Trend Pullback",
            direction="BULLISH",
            entry_zone=EntryZone(min=99.5, max=100.0),
            entry_reference=100.0,
            raw_stop_loss=None,
            raw_targets=[110.0],
            invalidation_level=None,
        )
        risk = evaluate_setup_risk(cand, min_risk_reward=2.0)
        self.assertFalse(risk.passed)
        self.assertEqual(risk.reason_code, "MISSING_STOP_LOSS")

    async def test_13_missing_target(self):
        cand = CandidateSetup(
            strategy="EMA Trend Pullback",
            direction="BULLISH",
            entry_zone=EntryZone(min=99.5, max=100.0),
            entry_reference=100.0,
            raw_stop_loss=95.0,
            raw_targets=[],
            invalidation_level=95.0,
        )
        risk = evaluate_setup_risk(cand, min_risk_reward=2.0)
        self.assertFalse(risk.passed)
        self.assertEqual(risk.reason_code, "MISSING_TARGET")

    async def test_14_llm_hallucinated_price_rejected(self):
        df = _build_bullish_pullback_df()
        report = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=float(df["close"].iloc[-1]),
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(report, ValidSetupReport)
        # Verify unverified price 9876.50 fails anti-hallucination verifier
        ok, err = verify_llm_reasoning(
            "Price broke out to 9876.50 with guaranteed profits.", report
        )
        self.assertFalse(ok)
        self.assertIsNotNone(err)

        # Mock generate_structured_json returning hallucinated target 9876.50 -> reasoning stripped to None!
        with patch(
            "app.services.setup_engine.llm_explainer.generate_structured_json",
            new=AsyncMock(return_value=({"reasoning": "Enter near 9876.50 targeting 9999.00."}, "gemini")),
        ):
            reasoning, provider, warn = await generate_verified_setup_explanation(report)
            self.assertIsNone(reasoning)
            self.assertIsNotNone(warn)

        # Positive control: exact verified prices (e.g. 4-digit unformatted entry/stop) must be accepted cleanly
        valid_text = (
            f"EMA Trend Pullback validated near {report.entry_zone.min} with stop-loss at {report.stop_loss} "
            f"and target {report.targets[0]} (RSI {report.indicators.rsi})."
        )
        ok_valid, err_valid = verify_llm_reasoning(valid_text, report)
        self.assertTrue(ok_valid, msg=err_valid)

    async def test_15_llm_cannot_override_rejected_setup(self):
        rejected = NoValidSetupResponse(
            status="NO_VALID_SETUP",
            symbol="RELIANCE.NS",
            timeframe="15m",
            reason_code="INSUFFICIENT_CONFIRMATION",
        )
        # Attempt override directly
        guarded = enforce_no_override_guard(
            rejected,
            llm_candidate_payload={"status": "VALID_SETUP", "signal": "BUY", "targets": [3000.0]},
        )
        self.assertIsInstance(guarded, NoValidSetupResponse)
        self.assertEqual(guarded.status, "NO_VALID_SETUP")
        # Ensure serialized payload emits zero BUY/SELL signals, targets, stops, or fake commentary
        dumped = guarded.model_dump()
        self.assertEqual(set(dumped.keys()), {"status", "symbol", "timeframe", "reason_code"})

    async def test_16_historical_data_incorrectly_labelled_live(self):
        df = _build_bullish_pullback_df()
        res = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=float(df["close"].iloc[-1]),
            data_status="LIVE",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            asset_type="equity",
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")
        self.assertEqual(res.reason_code, "MISLABELED_LIVE_DATA")

    async def test_17_missing_mandatory_timeframe(self):
        df_15m = _build_bullish_pullback_df()
        df_15m["time"] = [BASE_TS + i * 900 for i in range(len(df_15m))]
        df_15m["date"] = pd.to_datetime(df_15m["time"], unit="s", utc=True).dt.strftime("%Y-%m-%d %H:%M")

        # Require ["1h", "1d"], provide only "1h", leave "1d" missing
        df_1h = _build_bullish_pullback_df()
        res = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="15m",
            df=df_15m,
            current_price=float(df_15m["close"].iloc[-1]),
            data_status="DELAYED",
            market_status="OPEN",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28 11:30",
            now_ts=int(df_15m["time"].iloc[-1]) + 300,
            mtf_dataframes={"1h": df_1h},
            mandatory_timeframes=["1h", "1d"],
            validation_config=ValidationConfig(min_risk_reward=2.0),
            enable_llm_explanation=False,
        )
        self.assertIsInstance(res, NoValidSetupResponse)
        self.assertEqual(res.status, "NO_VALID_SETUP")
        self.assertEqual(res.reason_code, "MISSING_MANDATORY_TIMEFRAME")

    async def test_18_fastapi_setup_agent_route_serialization(self):
        from fastapi.testclient import TestClient
        from main import app
        from app.models.schemas import DataValidationResult

        client = TestClient(app)

        # Case A: Rejected setup returns strictly Case 2 schema (NO BUY/SELL signal, NO targets/stops)
        flat_df = _build_flat_no_trend_df()
        val_ok = DataValidationResult(
            data_quality_score=90.0,
            confidence="High",
            bar_count=len(flat_df),
            source="Unit Test Feed",
            warnings=[],
            is_valid=True,
        )
        with patch(
            "app.routes.api.fetch_market_ohlcv",
            new=AsyncMock(
                return_value=(
                    "RELIANCE.NS",
                    "Reliance Industries",
                    "equity",
                    flat_df,
                    val_ok,
                    "HISTORICAL",
                    "CLOSED",
                    None,
                )
            ),
        ):
            r = client.get("/api/setup-agent/RELIANCE.NS?timeframe=1d")
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertEqual(body["status"], "NO_VALID_SETUP")
            self.assertNotIn("targets", body)
            self.assertNotIn("stop_loss", body)
            self.assertNotIn("signal", body)

        # Case B: Valid setup passes full /api/analyze route serialization cleanly
        bull_df = _build_bullish_pullback_df()
        val_bull = DataValidationResult(
            data_quality_score=90.0,
            confidence="High",
            bar_count=len(bull_df),
            source="Unit Test Feed",
            warnings=[],
            is_valid=True,
        )
        with (
            patch(
                "app.routes.api.fetch_market_ohlcv",
                new=AsyncMock(
                    return_value=(
                        "RELIANCE.NS",
                        "Reliance Industries",
                        "equity",
                        bull_df,
                        val_bull,
                        "HISTORICAL",
                        "CLOSED",
                        None,
                    )
                ),
            ),
            patch(
                "app.routes.api.generate_intelligence_report",
                new=AsyncMock(
                    side_effect=lambda **kwargs: __import__(
                        "app.services.ai_council", fromlist=["_deterministic_report"]
                    )._deterministic_report(kwargs["conflict"], kwargs["historical"], kwargs["validation"])
                ),
            ),
            patch(
                "app.routes.api.evaluate_news_reality",
                new=AsyncMock(return_value=None),
            ),
            patch(
                "app.services.setup_engine.llm_explainer.generate_structured_json",
                new=AsyncMock(return_value=(None, "deterministic-fallback")),
            ),
        ):
            r2 = client.get("/api/analyze/RELIANCE.NS?timeframe=1d&refresh=true")
            self.assertEqual(r2.status_code, 200)
            payload = r2.json()
            setup = payload.get("trade_setup")
            self.assertIsNotNone(setup)
            self.assertEqual(setup["status"], "VALID_SETUP")
            self.assertEqual(setup["direction"], "BULLISH")
            self.assertGreaterEqual(setup["risk_reward"], 2.0)
            self.assertIsNone(setup["reasoning"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
