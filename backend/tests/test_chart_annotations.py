"""
Automated Acceptance Test Suite for AI Visual Market Analysis on Advanced Chart.
Covers all 10 mandatory acceptance scenarios:
  1. Genuine uptrend (ascending trendline + HH/HL + AI DETECTED UPTREND)
  2. Genuine downtrend (descending trendline + LH/LL + AI DETECTED DOWNTREND)
  3. Sideways market (consolidation box + support/resistance)
  4. Support/Resistance breakout
  5. False breakout (REJECTED, no BUY/SL/Targets)
  6. Breakout retest
  7. Developing bullish formation (DEVELOPING, zero ENTRY/SL/Target lines)
  8. No valid trading setup (NO_SETUP, zero SETUP_LEVELs)
  9. Insufficient historical candles (INSUFFICIENT_DATA, annotations=[])
 10. Switching between stocks and timeframes via FastAPI endpoint
"""
import os
import sys
import unittest
from unittest.mock import AsyncMock, patch

import pandas as pd

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.models.schemas import DataValidationResult, NoValidSetupResponse
from app.services.indicators import compute_indicators
from app.services.setup_engine.agent_orchestrator import evaluate_evidence_based_setup
from app.services.setup_engine.chart_annotator import generate_chart_annotations
from tests.test_setup_agent import (
    BASE_TS,
    _build_bearish_pullback_df,
    _build_bullish_pullback_df,
    _build_flat_no_trend_df,
    _build_resistance_box_df,
    _make_df,
)


def _build_breakout_retest_df() -> pd.DataFrame:
    """
    Create 75 bars consolidating below 120.0, then breakout bars closing > 121.0,
    followed by a clean pullback low near 120.0 holding and closing bullish at 121.2.
    """
    closes, opens, highs, lows, vols = [], [], [], [], []
    # Base zone below 120.0 (bars 0..71)
    for i in range(72):
        base = 112.0 + (i / 71.0) * 5.5
        osc = 1.4 if i % 6 in (0, 1, 2) else -1.2
        c = min(119.3, base + osc)
        o = min(119.0, c - 0.3)
        h = 120.0 if i in (20, 42, 60) else min(119.8, max(o, c) + 0.4)
        l = min(o, c) - 0.4
        opens.append(round(o, 2))
        closes.append(round(c, 2))
        highs.append(round(h, 2))
        lows.append(round(l, 2))
        vols.append(100000.0)

    # Bars 72..74: confirmed breakout above 120.0
    for o, h, l, c, v in [
        (119.2, 122.4, 119.0, 122.1, 210000.0),
        (122.1, 123.5, 121.6, 123.0, 170000.0),
        (123.0, 123.2, 120.9, 121.2, 120000.0),
    ]:
        opens.append(o)
        highs.append(h)
        lows.append(l)
        closes.append(c)
        vols.append(v)

    # Final bar (bar 75): revisits 120.0 zone (low 119.9) and closes bullish at 121.8
    opens.append(120.6)
    highs.append(122.0)
    lows.append(119.9)
    closes.append(121.8)
    vols.append(165000.0)
    return _make_df(closes, opens=opens, highs=highs, lows=lows, volumes=vols)


class TestVisualChartAnnotations(unittest.IsolatedAsyncioTestCase):
    async def test_01_genuine_uptrend_visuals(self):
        df = _build_bullish_pullback_df()
        enriched, snap = compute_indicators(df, is_intraday=False)
        setup = await evaluate_evidence_based_setup(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=snap.price,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        payload = generate_chart_annotations(
            symbol="RELIANCE.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            trade_setup=setup,
        )
        self.assertEqual(payload.analysis_status, "COMPLETED")
        self.assertEqual(payload.market_structure, "BULLISH")
        types = {a.type for a in payload.annotations}
        labels = {a.label for a in payload.annotations}
        self.assertIn("TRENDLINE", types)
        self.assertIn("TREND_ZONE", types)
        self.assertIn("AI DETECTED UPTREND", labels)
        self.assertIn("Ascending Trendline", labels)
        swing_labels = {a.label for a in payload.annotations if a.type == "SWING_POINT"}
        self.assertTrue("HH" in swing_labels or "HL" in swing_labels)
        # Confirmed setup draws ENTRY / STOP LOSS / TARGET 1
        self.assertEqual(payload.setup_status, "CONFIRMED")
        setup_labels = {a.label for a in payload.annotations if a.type == "SETUP_LEVEL"}
        self.assertIn("ENTRY", setup_labels)
        self.assertIn("STOP LOSS", setup_labels)
        self.assertIn("TARGET 1", setup_labels)

    async def test_02_genuine_downtrend_visuals(self):
        df = _build_bearish_pullback_df()
        enriched, snap = compute_indicators(df, is_intraday=False)
        setup = await evaluate_evidence_based_setup(
            symbol="INFY.NS",
            exchange="NSE",
            timeframe="1d",
            df=df,
            current_price=snap.price,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            enable_llm_explanation=False,
        )
        payload = generate_chart_annotations(
            symbol="INFY.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            trade_setup=setup,
        )
        self.assertEqual(payload.market_structure, "BEARISH")
        labels = {a.label for a in payload.annotations}
        self.assertIn("AI DETECTED DOWNTREND", labels)
        self.assertIn("Descending Trendline", labels)
        swing_labels = {a.label for a in payload.annotations if a.type == "SWING_POINT"}
        self.assertTrue("LH" in swing_labels or "LL" in swing_labels)

    async def test_03_sideways_market_consolidation(self):
        df = _build_flat_no_trend_df()
        enriched, snap = compute_indicators(df, is_intraday=False)
        payload = generate_chart_annotations(
            symbol="TCS.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            trade_setup=None,
        )
        self.assertEqual(payload.market_structure, "SIDEWAYS")
        types = {a.type for a in payload.annotations}
        labels = {a.label for a in payload.annotations}
        self.assertIn("CONSOLIDATION_BOX", types)
        self.assertIn("CONSOLIDATION RANGE", labels)
        self.assertIn("SUPPORT_ZONE", types)
        self.assertIn("RESISTANCE_ZONE", types)

    async def test_04_confirmed_breakout_pattern(self):
        df = _build_resistance_box_df(
            last_open=119.2,
            last_high=122.4,
            last_low=119.0,
            last_close=122.1,
            last_volume=210000.0,
        )
        enriched, snap = compute_indicators(df, is_intraday=False)
        payload = generate_chart_annotations(
            symbol="ICICIBANK.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
        )
        bo = [f for f in payload.insights.formations if "Breakout" in f.name]
        self.assertTrue(len(bo) >= 1)
        self.assertEqual(bo[0].status, "CONFIRMED")

    async def test_05_false_breakout_rejected_no_entry_levels(self):
        df = _build_resistance_box_df(
            last_open=118.8,
            last_high=122.0,
            last_low=118.5,
            last_close=119.3,
            last_volume=200000.0,
        )
        enriched, snap = compute_indicators(df, is_intraday=False)
        payload = generate_chart_annotations(
            symbol="ICICIBANK.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            trade_setup=NoValidSetupResponse(
                status="NO_VALID_SETUP",
                symbol="ICICIBANK.NS",
                timeframe="1d",
                reason_code="INSUFFICIENT_CONFIRMATION",
            ),
        )
        rejected = [f for f in payload.insights.formations if f.name == "False Breakout"]
        self.assertEqual(len(rejected), 1)
        self.assertEqual(rejected[0].status, "REJECTED")
        setup_levels = [a for a in payload.annotations if a.type == "SETUP_LEVEL"]
        self.assertEqual(setup_levels, [])

    async def test_06_breakout_retest_visual(self):
        df = _build_breakout_retest_df()
        enriched, snap = compute_indicators(df, is_intraday=False)
        payload = generate_chart_annotations(
            symbol="SBIN.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
        )
        retests = [f for f in payload.insights.formations if f.name == "Breakout Retest"]
        self.assertEqual(len(retests), 1)
        self.assertEqual(retests[0].status, "CONFIRMED")

    async def test_07_developing_formation_never_shows_buy_or_targets(self):
        # Price sits tightly below resistance (119.7 vs 120.0) without closed breakout -> DEVELOPING!
        df = _build_resistance_box_df(
            last_open=119.1,
            last_high=119.8,
            last_low=118.9,
            last_close=119.65,
            last_volume=105000.0,
        )
        enriched, snap = compute_indicators(df, is_intraday=False)
        payload = generate_chart_annotations(
            symbol="HDFCBANK.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            trade_setup=NoValidSetupResponse(
                status="NO_VALID_SETUP",
                symbol="HDFCBANK.NS",
                timeframe="1d",
                reason_code="INSUFFICIENT_CONFIRMATION",
            ),
        )
        self.assertEqual(payload.setup_status, "DEVELOPING")
        dev = [f for f in payload.insights.formations if f.status == "DEVELOPING"]
        self.assertTrue(len(dev) >= 1)
        # Never labeled BUY NOW and never emits actionable entry/SL/targets
        for a in payload.annotations:
            self.assertNotIn("BUY NOW", a.label.upper())
            self.assertNotEqual(a.type, "SETUP_LEVEL")
            self.assertNotEqual(a.type, "RISK_REWARD_ZONE")

    async def test_08_no_valid_setup_keeps_setup_levels_empty(self):
        df = _build_flat_no_trend_df()
        enriched, snap = compute_indicators(df, is_intraday=False)
        payload = generate_chart_annotations(
            symbol="AXISBANK.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
            trade_setup=NoValidSetupResponse(
                status="NO_VALID_SETUP",
                symbol="AXISBANK.NS",
                timeframe="1d",
                reason_code="INSUFFICIENT_CONFIRMATION",
            ),
        )
        self.assertEqual(payload.setup_status, "NO_SETUP")
        self.assertEqual([a for a in payload.annotations if a.category == "SETUP"], [])

    async def test_09_insufficient_historical_candles_returns_empty_annotations(self):
        df = _make_df([100.0 + i * 0.3 for i in range(22)])
        enriched, snap = compute_indicators(df, is_intraday=False)
        payload = generate_chart_annotations(
            symbol="TCS.NS",
            exchange="NSE",
            timeframe="1d",
            df=enriched,
            snap=snap,
            data_status="HISTORICAL",
            market_status="CLOSED",
            data_source="Yahoo Finance v8",
            last_updated="2026-11-28",
        )
        self.assertEqual(payload.analysis_status, "INSUFFICIENT_DATA")
        self.assertEqual(payload.annotations, [])
        self.assertIsNone(payload.insights)

    async def test_10_switching_stocks_and_timeframes_via_api(self):
        from fastapi.testclient import TestClient
        from main import app

        client = TestClient(app)
        bull_1d = _build_bullish_pullback_df()
        bear_1h = _build_bearish_pullback_df()
        bear_1h["time"] = [BASE_TS + i * 3600 for i in range(len(bear_1h))]
        bear_1h["date"] = pd.to_datetime(bear_1h["time"], unit="s", utc=True).dt.strftime("%Y-%m-%d %H:%M")

        async def _mock_fetch(raw_symbol: str, timeframe: str = "1d", range_str=None, force_refresh=False):
            sym = raw_symbol.upper()
            df_use = bear_1h if sym.startswith("INFY") else bull_1d
            val = DataValidationResult(
                data_quality_score=95.0,
                confidence="High",
                bar_count=len(df_use),
                source="Mock Test Feed",
                warnings=[],
                is_valid=True,
            )
            return sym, sym, "equity", df_use, val, "HISTORICAL", "CLOSED", None

        with patch("app.routes.api.fetch_market_ohlcv", side_effect=_mock_fetch):
            r1 = client.get("/api/chart-analysis/RELIANCE.NS?timeframe=1d&range=1y")
            self.assertEqual(r1.status_code, 200)
            p1 = r1.json()
            self.assertEqual(p1["symbol"], "RELIANCE.NS")
            self.assertEqual(p1["timeframe"], "1d")
            self.assertEqual(p1["market_structure"], "BULLISH")

            # Switch stock & timeframe -> must clear/replace with INFY.NS BEARISH 1h coordinates cleanly
            r2 = client.get("/api/chart-analysis/INFY.NS?timeframe=1h&range=3mo")
            self.assertEqual(r2.status_code, 200)
            p2 = r2.json()
            self.assertEqual(p2["symbol"], "INFY.NS")
            self.assertEqual(p2["timeframe"], "1h")
            self.assertEqual(p2["market_structure"], "BEARISH")
            self.assertNotEqual(p1["annotations"][0]["label"], p2["annotations"][0].get("explanation"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
