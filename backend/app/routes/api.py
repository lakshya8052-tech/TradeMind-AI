"""FastAPI routes for TradeMind AI."""
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from app.core.cache import TTL_ANALYSIS, cache
from app.core.llm_client import get_available_providers
from app.models.schemas import AnalysisResponse, BacktestResponse
from app.services.agents import (
    run_momentum_agent,
    run_price_action_agent,
    run_smc_agent,
    run_trend_agent,
)
from app.services.ai_council import generate_intelligence_report
from app.services.backtest_service import run_backtest
from app.services.conflict_engine import analyze_strategy_conflicts
from app.services.data_fetcher import fetch_market_ohlcv
from app.services.historical_matcher import find_historical_patterns
from app.services.indicators import compute_indicators, dataframe_to_candles

router = APIRouter(prefix="/api", tags=["TradeMind"])


@router.get("/analyze/{symbol}", response_model=AnalysisResponse)
async def analyze_symbol(
    symbol: str,
    timeframe: Literal["1h", "1d"] = Query(default="1d"),
    refresh: bool = Query(default=False),
) -> AnalysisResponse:
    """
    Full TradeMind AI pipeline:
    OHLCV Ingestion -> Validation -> Indicators -> 4 Strategy Agents
    -> Conflict Engine -> Historical Matcher -> AI Council + AI Critic.
    """
    clean_sym = symbol.strip().upper()
    if not clean_sym or len(clean_sym) > 20:
        raise HTTPException(status_code=400, detail="Invalid ticker symbol")

    cache_key = f"analysis:{clean_sym}:{timeframe}"
    if not refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    norm_symbol, asset_name, asset_type, df, validation = await fetch_market_ohlcv(
        clean_sym, timeframe
    )
    if not validation.is_valid:
        raise HTTPException(
            status_code=404,
            detail=f"Market data unavailable or insufficient for '{clean_sym}' ({timeframe}).",
        )

    enriched_df, indicators = compute_indicators(df)
    candles = dataframe_to_candles(enriched_df, max_bars=180)

    # 4 Independent Deterministic Strategy Agents
    agents = [
        run_trend_agent(enriched_df, indicators),
        run_momentum_agent(enriched_df, indicators),
        run_price_action_agent(enriched_df, indicators),
        run_smc_agent(enriched_df, indicators),
    ]

    # Strategy Conflict Engine (no blind averaging)
    conflict = analyze_strategy_conflicts(agents, indicators)

    # Historical Pattern Matcher
    historical = find_historical_patterns(enriched_df, top_k=8)

    # Two-step AI Council + AI Critic
    report = await generate_intelligence_report(
        symbol=norm_symbol,
        timeframe=timeframe,
        validation=validation,
        indicators=indicators,
        agents=agents,
        conflict=conflict,
        historical=historical,
    )

    response = AnalysisResponse(
        symbol=norm_symbol,
        asset_name=asset_name,
        asset_type=asset_type,
        timeframe=timeframe,
        timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        validation=validation,
        indicators=indicators,
        candles=candles,
        agents=agents,
        conflict=conflict,
        historical=historical,
        report=report,
    )
    cache.set(cache_key, response, TTL_ANALYSIS)
    return response


@router.get("/backtest/{symbol}", response_model=BacktestResponse)
async def backtest_symbol(
    symbol: str,
    timeframe: Literal["1h", "1d"] = Query(default="1d"),
) -> BacktestResponse:
    """Async backtest endpoint (fixes the unawaited coroutine bug from the legacy repo)."""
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
