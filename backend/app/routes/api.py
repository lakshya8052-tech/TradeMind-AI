"""FastAPI core analysis, simulation, market feed & backtest routes for TradeMind AI."""
import asyncio
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query

from app.core.cache import TTL_ANALYSIS, cache
from app.core.llm_client import get_available_providers
from app.models.schemas import (
    AnalysisResponse,
    BacktestResponse,
    ChartAnalysisPayload,
    MarketFeedResponse,
    MultiTimeframeAlignment,
    SimulateRequest,
    SimulateResponse,
    TradeSetupResult,
)
from app.services.agents import (
    run_momentum_agent,
    run_price_action_agent,
    run_smc_agent,
    run_trend_agent,
)
from app.services.ai_council import generate_intelligence_report
from app.services.backtest_service import run_backtest
from app.services.conflict_engine import (
    analyze_strategy_conflicts,
    evaluate_multi_timeframe_alignment,
)
from app.services.data_fetcher import fetch_market_ohlcv
from app.services.historical_matcher import find_historical_patterns
from app.services.indicators import compute_indicators, dataframe_to_candles
from app.services.instrument_master import instrument_master
from app.services.market_feed_service import fetch_global_market_feed
from app.services.news_reality_service import evaluate_news_reality
from app.services.providers.yfinance_provider import INTRADAY_INTERVALS, SUPPORTED_INTERVALS
from app.services.setup_engine.agent_orchestrator import evaluate_evidence_based_setup
from app.services.setup_engine.chart_annotator import generate_chart_annotations
from app.services.setup_engine.setup_validator import ValidationConfig

router = APIRouter(prefix="/api", tags=["TradeMind"])


def _evaluate_pipeline_sync(df, is_intraday: bool):
    enriched_df, indicators = compute_indicators(df, is_intraday=is_intraday)
    agents = [
        run_trend_agent(enriched_df, indicators),
        run_momentum_agent(enriched_df, indicators),
        run_price_action_agent(enriched_df, indicators),
        run_smc_agent(enriched_df, indicators),
    ]
    conflict = analyze_strategy_conflicts(agents, indicators)
    return enriched_df, indicators, agents, conflict


async def run_full_analysis_pipeline(
    symbol: str,
    timeframe: str = "1d",
    range_str: Optional[str] = None,
    refresh: bool = False,
) -> tuple[AnalysisResponse, Optional[str]]:
    """
    Shared TradeMind AI pipeline:
    Live OHLCV Ingestion -> 1H vs 1D MTF Alignment -> Indicators -> 4 Strategy Agents
    -> Conflict Engine -> Historical Matcher -> News Reality Check -> AI Council + AI Critic.
    """
    clean_sym = symbol.strip().upper()
    if not clean_sym or len(clean_sym) > 30:
        raise HTTPException(status_code=400, detail="Invalid ticker symbol")

    tf = timeframe if timeframe in SUPPORTED_INTERVALS else "1d"
    cache_key = f"analysis:v4:{clean_sym}:{tf}:{range_str or 'default'}"
    if not refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached, None

    # Determine MTF pair (always comparing 1h vs 1d)
    primary_mtf_tf: Literal["1h", "1d"] = "1d" if tf in ("1d", "1wk", "1mo") else "1h"
    secondary_mtf_tf: Literal["1d", "1h"] = "1h" if primary_mtf_tf == "1d" else "1d"

    tasks = [fetch_market_ohlcv(clean_sym, tf, range_str=range_str, force_refresh=refresh)]
    need_1h = tf != "1h"
    need_1d = tf != "1d"
    if need_1h:
        tasks.append(fetch_market_ohlcv(clean_sym, "1h", force_refresh=refresh))
    if need_1d:
        tasks.append(fetch_market_ohlcv(clean_sym, "1d", force_refresh=refresh))

    results = await asyncio.gather(*tasks, return_exceptions=True)

    main_res = results[0]
    if isinstance(main_res, Exception):
        raise HTTPException(status_code=500, detail=str(main_res))

    (
        norm_symbol,
        asset_name,
        asset_type,
        df,
        validation,
        data_status,
        market_status,
        notice,
    ) = main_res

    if not validation.is_valid:
        raise HTTPException(
            status_code=404,
            detail=notice or f"Market data unavailable or insufficient for '{clean_sym}' ({tf}).",
        )

    is_intraday = tf in INTRADAY_INTERVALS
    enriched_df, indicators, agents, conflict = _evaluate_pipeline_sync(df, is_intraday=is_intraday)
    candles = dataframe_to_candles(enriched_df, max_bars=500)

    # Extract 1h and 1d results for Multi-Timeframe Alignment Engine
    res_1h = main_res if tf == "1h" else (results[1] if need_1h else None)
    res_1d = main_res if tf == "1d" else (results[-1] if need_1d else None)

    multi_timeframe: Optional[MultiTimeframeAlignment] = None
    try:
        if (
            res_1h is not None
            and not isinstance(res_1h, Exception)
            and res_1h[4].is_valid
            and res_1d is not None
            and not isinstance(res_1d, Exception)
            and res_1d[4].is_valid
        ):
            _, _, _, conflict_1h = (
                (enriched_df, indicators, agents, conflict)
                if tf == "1h"
                else _evaluate_pipeline_sync(res_1h[3], is_intraday=True)
            )
            _, _, _, conflict_1d = (
                (enriched_df, indicators, agents, conflict)
                if tf == "1d"
                else _evaluate_pipeline_sync(res_1d[3], is_intraday=False)
            )
            p_conf = conflict_1d if primary_mtf_tf == "1d" else conflict_1h
            s_conf = conflict_1h if primary_mtf_tf == "1d" else conflict_1d
            multi_timeframe = evaluate_multi_timeframe_alignment(
                primary_tf=primary_mtf_tf,
                secondary_tf=secondary_mtf_tf,
                primary_conflict=p_conf,
                secondary_conflict=s_conf,
            )
    except Exception:
        multi_timeframe = None

    # Build MTF DataFrame dictionary without inventing missing timeframes
    mtf_frames = {}
    if res_1h is not None and not isinstance(res_1h, Exception) and res_1h[4].is_valid and not res_1h[3].empty:
        mtf_frames["1h"] = res_1h[3]
    if res_1d is not None and not isinstance(res_1d, Exception) and res_1d[4].is_valid and not res_1d[3].empty:
        mtf_frames["1d"] = res_1d[3]

    inst = instrument_master.get_by_symbol(norm_symbol)
    exchange = (
        inst["exchange"]
        if inst
        else ("CRYPTO" if asset_type == "crypto" else ("INDEX" if asset_type == "index" else ("BSE" if norm_symbol.endswith(".BO") else "NSE")))
    )
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    latest_date_str = str(df["date"].iloc[-1]) if not df.empty and "date" in df.columns else now_iso

    # Historical Pattern Matcher (deterministic)
    historical = find_historical_patterns(enriched_df, top_k=8)

    # News vs Chart Reality Check + AI Council + Evidence-Based Setup Agent concurrently
    news_task = evaluate_news_reality(
        symbol=norm_symbol,
        asset_name=asset_name,
        asset_type=asset_type,
        agents=agents,
    )
    report_task = generate_intelligence_report(
        symbol=norm_symbol,
        timeframe=tf,
        validation=validation,
        indicators=indicators,
        agents=agents,
        conflict=conflict,
        historical=historical,
    )
    setup_task = evaluate_evidence_based_setup(
        symbol=norm_symbol,
        exchange=exchange,
        timeframe=tf,
        df=df,
        current_price=indicators.price,
        data_status=data_status,
        market_status=market_status,
        data_source=validation.source,
        last_updated=latest_date_str,
        asset_type=asset_type,
        mtf_dataframes=mtf_frames,
    )
    news_reality, report, trade_setup = await asyncio.gather(news_task, report_task, setup_task)

    chart_analysis = generate_chart_annotations(
        symbol=norm_symbol,
        exchange=exchange,
        timeframe=tf,
        df=enriched_df,
        snap=indicators,
        data_status=data_status,
        market_status=market_status,
        data_source=validation.source,
        last_updated=latest_date_str,
        asset_type=asset_type,
        trade_setup=trade_setup,
    )

    response = AnalysisResponse(
        symbol=norm_symbol,
        asset_name=asset_name,
        asset_type=asset_type,
        timeframe=tf,
        timestamp=now_iso,
        fetched_at=now_iso,
        data_source=validation.source,
        data_status=data_status,
        market_status=market_status,
        validation=validation,
        indicators=indicators,
        candles=candles,
        agents=agents,
        conflict=conflict,
        historical=historical,
        report=report,
        multi_timeframe=multi_timeframe,
        news_reality=news_reality,
        trade_setup=trade_setup,
        chart_analysis=chart_analysis,
    )
    cache.set(cache_key, response, TTL_ANALYSIS)
    return response, notice


@router.get("/chart-analysis/{symbol}", response_model=ChartAnalysisPayload)
async def get_chart_analysis(
    symbol: str,
    timeframe: str = Query(default="1d"),
    range: Optional[str] = Query(default=None),
    refresh: bool = Query(default=False),
) -> ChartAnalysisPayload:
    """
    Deterministic AI Visual Market Analysis for the interactive Advanced Chart.
    Evaluates the active symbol, exchange, timeframe, and visible range without look-ahead bias.
    """
    clean_sym = symbol.strip().upper()
    if not clean_sym or len(clean_sym) > 30:
        raise HTTPException(status_code=400, detail="Invalid ticker symbol")

    tf = timeframe if timeframe in SUPPORTED_INTERVALS else "1d"
    tasks = [fetch_market_ohlcv(clean_sym, tf, range_str=range, force_refresh=refresh)]
    if tf != "1h":
        tasks.append(fetch_market_ohlcv(clean_sym, "1h", force_refresh=refresh))
    if tf != "1d":
        tasks.append(fetch_market_ohlcv(clean_sym, "1d", force_refresh=refresh))

    results = await asyncio.gather(*tasks, return_exceptions=True)
    main_res = results[0]
    if isinstance(main_res, Exception):
        return generate_chart_annotations(
            symbol=clean_sym,
            exchange="NSE",
            timeframe=tf,
            df=None,
            snap=None,
            data_status="STALE",
            market_status="CLOSED",
            data_source="unavailable",
            last_updated="",
        )

    norm_sym, _, asset_type, df, validation, data_status, market_status, _ = main_res
    inst = instrument_master.get_by_symbol(norm_sym)
    exchange = (
        inst["exchange"]
        if inst
        else ("CRYPTO" if asset_type == "crypto" else ("INDEX" if asset_type == "index" else ("BSE" if norm_sym.endswith(".BO") else "NSE")))
    )
    latest_dt = str(df["date"].iloc[-1]) if not df.empty and "date" in df.columns else ""

    if not validation.is_valid or df.empty:
        return generate_chart_annotations(
            symbol=norm_sym,
            exchange=exchange,
            timeframe=tf,
            df=df,
            snap=None,
            data_status=data_status,
            market_status=market_status,
            data_source=validation.source,
            last_updated=latest_dt,
            asset_type=asset_type,
        )

    mtf_frames = {}
    idx = 1
    if tf != "1h":
        r1h = results[idx]
        idx += 1
        if not isinstance(r1h, Exception) and r1h[4].is_valid and not r1h[3].empty:
            mtf_frames["1h"] = r1h[3]
    else:
        mtf_frames["1h"] = df
    if tf != "1d":
        r1d = results[idx]
        if not isinstance(r1d, Exception) and r1d[4].is_valid and not r1d[3].empty:
            mtf_frames["1d"] = r1d[3]
    else:
        mtf_frames["1d"] = df

    is_intraday = tf in INTRADAY_INTERVALS
    enriched_df, indicators = compute_indicators(df, is_intraday=is_intraday)
    trade_setup = await evaluate_evidence_based_setup(
        symbol=norm_sym,
        exchange=exchange,
        timeframe=tf,
        df=df,
        current_price=indicators.price,
        data_status=data_status,
        market_status=market_status,
        data_source=validation.source,
        last_updated=latest_dt,
        asset_type=asset_type,
        mtf_dataframes=mtf_frames,
        enable_llm_explanation=False,
    )

    return generate_chart_annotations(
        symbol=norm_sym,
        exchange=exchange,
        timeframe=tf,
        df=enriched_df,
        snap=indicators,
        data_status=data_status,
        market_status=market_status,
        data_source=validation.source,
        last_updated=latest_dt,
        asset_type=asset_type,
        trade_setup=trade_setup,
    )


@router.get("/setup-agent/{symbol}", response_model=TradeSetupResult)
async def get_trade_setup_agent(
    symbol: str,
    timeframe: str = Query(default="15m"),
    min_rr: float = Query(default=2.0, ge=1.0, le=10.0),
    refresh: bool = Query(default=False),
) -> TradeSetupResult:
    """
    Standalone Evidence-Based Market Analysis Agent endpoint.
    Strictly returns VALID_SETUP only when all validation/MTF/risk gates pass;
    otherwise returns NO_VALID_SETUP.
    """
    clean_sym = symbol.strip().upper()
    if not clean_sym or len(clean_sym) > 30:
        raise HTTPException(status_code=400, detail="Invalid ticker symbol")

    tf = timeframe if timeframe in SUPPORTED_INTERVALS else "1d"
    tasks = [fetch_market_ohlcv(clean_sym, tf, force_refresh=refresh)]
    if tf != "1h":
        tasks.append(fetch_market_ohlcv(clean_sym, "1h", force_refresh=refresh))
    if tf != "1d":
        tasks.append(fetch_market_ohlcv(clean_sym, "1d", force_refresh=refresh))

    results = await asyncio.gather(*tasks, return_exceptions=True)
    main_res = results[0]
    if isinstance(main_res, Exception):
        return await evaluate_evidence_based_setup(
            symbol=clean_sym,
            exchange="NSE",
            timeframe=tf,
            df=None,
            current_price=None,
            data_status="STALE",
            market_status="CLOSED",
            data_source="unavailable",
            last_updated="",
        )

    norm_sym, _, asset_type, df, validation, data_status, market_status, _ = main_res
    mtf_frames = {}
    idx = 1
    if tf != "1h":
        r1h = results[idx]
        idx += 1
        if not isinstance(r1h, Exception) and not r1h[3].empty:
            mtf_frames["1h"] = r1h[3]
    else:
        mtf_frames["1h"] = df
    if tf != "1d":
        r1d = results[idx]
        if not isinstance(r1d, Exception) and not r1d[3].empty:
            mtf_frames["1d"] = r1d[3]
    else:
        mtf_frames["1d"] = df

    inst = instrument_master.get_by_symbol(norm_sym)
    exchange = (
        inst["exchange"]
        if inst
        else ("CRYPTO" if asset_type == "crypto" else ("INDEX" if asset_type == "index" else ("BSE" if norm_sym.endswith(".BO") else "NSE")))
    )
    latest_px = float(df["close"].iloc[-1]) if not df.empty else None
    latest_dt = str(df["date"].iloc[-1]) if not df.empty and "date" in df.columns else ""

    return await evaluate_evidence_based_setup(
        symbol=norm_sym,
        exchange=exchange,
        timeframe=tf,
        df=df,
        current_price=latest_px,
        data_status=data_status,
        market_status=market_status,
        data_source=validation.source,
        last_updated=latest_dt,
        asset_type=asset_type,
        mtf_dataframes=mtf_frames,
        validation_config=ValidationConfig(min_risk_reward=min_rr),
    )


@router.get("/analyze/{symbol}", response_model=AnalysisResponse)
async def analyze_symbol(
    symbol: str,
    timeframe: str = Query(default="1d"),
    range: Optional[str] = Query(default=None),
    refresh: bool = Query(default=False),
) -> AnalysisResponse:
    """Full TradeMind AI analysis endpoint (supports all broker timeframes)."""
    response, _ = await run_full_analysis_pipeline(
        symbol=symbol,
        timeframe=timeframe,
        range_str=range,
        refresh=refresh,
    )
    return response


@router.post("/simulate/{symbol}", response_model=SimulateResponse)
async def simulate_price(symbol: str, payload: SimulateRequest) -> SimulateResponse:
    """
    Interactive "What-If" Price Simulator:
    Injects hypothetical_price into the latest OHLCV candle and re-evaluates
    deterministic indicators, 4 Strategy Agents, and Conflict Engine in <30ms (no LLM call).
    """
    clean_sym = symbol.strip().upper()
    tf = payload.timeframe if payload.timeframe in SUPPORTED_INTERVALS else "1d"
    norm_symbol, _, _, df, validation, _, _, notice = await fetch_market_ohlcv(clean_sym, tf)
    if not validation.is_valid or df.empty:
        raise HTTPException(
            status_code=404,
            detail=notice or f"Market data unavailable for simulating '{clean_sym}' ({tf}).",
        )

    is_intraday = tf in INTRADAY_INTERVALS
    # Baseline evaluation for baseline_price & invalidation threshold
    _, base_indicators, _, base_conflict = _evaluate_pipeline_sync(df, is_intraday=is_intraday)
    baseline_price = float(base_indicators.price)
    baseline_inv = float(base_conflict.invalidation_price)

    # Deep-copy OHLCV DataFrame and inject hypothetical_price into latest candle
    sim_df = df.copy(deep=True)
    hyp = float(payload.hypothetical_price)
    last_idx = sim_df.index[-1]
    sim_df.loc[last_idx, "close"] = hyp
    sim_df.loc[last_idx, "high"] = max(float(sim_df.loc[last_idx, "high"]), hyp)
    sim_df.loc[last_idx, "low"] = min(float(sim_df.loc[last_idx, "low"]), hyp)

    _, _, sim_agents, sim_conflict = _evaluate_pipeline_sync(sim_df, is_intraday=is_intraday)
    pct_change = ((hyp - baseline_price) / baseline_price * 100.0) if baseline_price > 0 else 0.0

    if base_conflict.primary_direction == "BULLISH":
        inv_triggered = hyp <= baseline_inv
    elif base_conflict.primary_direction == "BEARISH":
        inv_triggered = hyp >= baseline_inv
    else:
        inv_triggered = hyp <= baseline_inv

    return SimulateResponse(
        symbol=norm_symbol,
        timeframe=tf,
        baseline_price=round(baseline_price, 4 if baseline_price < 10 else 2),
        simulated_price=round(hyp, 4 if hyp < 10 else 2),
        pct_change=round(pct_change, 2),
        agents=sim_agents,
        disagreement_score=sim_conflict.disagreement_score,
        market_bias=sim_conflict.market_bias,
        invalidation_price=baseline_inv,
        invalidation_triggered=inv_triggered,
    )


@router.get("/market-feed", response_model=MarketFeedResponse)
async def get_global_market_feed(
    category: Literal["all", "crypto", "stocks", "macro", "mega_caps"] = Query(default="all"),
) -> MarketFeedResponse:
    """Live global crypto, stocks, macro & mega-cap intelligence feed (3-minute TTL cache)."""
    return await fetch_global_market_feed(category=category)


@router.get("/backtest/{symbol}", response_model=BacktestResponse)
async def backtest_symbol(
    symbol: str,
    timeframe: str = Query(default="1d"),
) -> BacktestResponse:
    """Async backtest endpoint using real OHLCV history."""
    try:
        return await run_backtest(symbol, timeframe)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/providers")
async def providers_status():
    return {
        "configured_providers": get_available_providers(),
        "priority": ["gemini", "groq", "openai", "deterministic-fallback"],
    }
