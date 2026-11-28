"""Broker-Style Indian Market Data & Terminal REST API Routes."""
import asyncio
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Query

from app.core.cache import TTL_INDICES_CLOSED, TTL_INDICES_OPEN, cache
from app.models.schemas import (
    CandlesResponse,
    HeatmapTile,
    InstrumentImportRequest,
    InstrumentItem,
    InstrumentListResponse,
    MarketBreadth,
    MarketHeatmapResponse,
    MarketIndicesResponse,
    MarketQuote,
    MarketStockAnalysisResponse,
    MoversResponse,
    QuotesListResponse,
)
from app.routes.api import run_full_analysis_pipeline
from app.services.data_fetcher import normalize_symbol
from app.services.indicators import compute_indicators, dataframe_to_candles
from app.services.instrument_master import instrument_master
from app.services.mtf_analysis import compute_multi_timeframe_analysis
from app.services.providers.base import ProviderQuote
from app.services.providers.yfinance_provider import (
    DEFAULT_RANGE_FOR_INTERVAL,
    INTRADAY_INTERVALS,
    SUPPORTED_INTERVALS,
    market_provider,
)

router = APIRouter(prefix="/api/market", tags=["Indian Market Data"])

IST = ZoneInfo("Asia/Kolkata")


def _to_market_quote(pq: ProviderQuote, meta: Optional[Dict[str, Any]] = None) -> MarketQuote:
    short_sym = (meta or {}).get("short_symbol") or pq.symbol.replace(".NS", "").replace(".BO", "")
    company_name = (meta or {}).get("name") or pq.company_name or short_sym
    exchange = (meta or {}).get("exchange") or pq.exchange
    sector = (meta or {}).get("sector") or "General"
    return MarketQuote(
        symbol=pq.symbol,
        short_symbol=short_sym,
        company_name=company_name,
        exchange=exchange,
        sector=sector,
        ltp=pq.ltp,
        change=pq.change,
        change_pct=pq.change_pct,
        open=pq.open,
        high=pq.high,
        low=pq.low,
        prev_close=pq.prev_close,
        volume=pq.volume,
        turnover=pq.turnover,
        last_updated=pq.last_updated,
        timestamp_unix=pq.timestamp_unix,
        data_status=pq.data_status,
        market_status=pq.market_status,
        source=pq.source,
    )


async def _get_universe_quotes(
    exchange: str = "NSE", force_refresh: bool = False
) -> List[MarketQuote]:
    """Fetch batched, cached quotes for the requested instrument master subset."""
    if exchange == "INDEX":
        insts = instrument_master.get_indices()
    elif exchange == "ALL":
        insts, _ = instrument_master.list_instruments(exchange="ALL", page=1, page_size=500)
    elif exchange == "EQUITY":
        insts = instrument_master.get_equities()
    else:
        insts = instrument_master.get_equities(exchange=exchange)

    meta_map = {i["symbol"]: i for i in insts}
    raw_quotes = await market_provider.fetch_batch_quotes(insts, force_refresh=force_refresh)

    out: List[MarketQuote] = []
    for inst in insts:
        pq = raw_quotes.get(inst["symbol"])
        if pq is not None:
            out.append(_to_market_quote(pq, meta_map.get(inst["symbol"])))
    return out


@router.get("/indices", response_model=MarketIndicesResponse)
async def get_market_indices(refresh: bool = Query(default=False)) -> MarketIndicesResponse:
    """
    Fetch NIFTY 50, BANK NIFTY, SENSEX, sectoral indices, market status (OPEN/CLOSED),
    and market breadth (advancing, declining, unchanged across NSE equities).
    """
    market_status = market_provider.get_market_status()
    cache_key = "market:indices_overview"
    if not refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    indices_quotes, nse_quotes = await asyncio.gather(
        _get_universe_quotes("INDEX", force_refresh=refresh),
        _get_universe_quotes("NSE", force_refresh=refresh),
    )

    advancing = sum(1 for q in nse_quotes if q.change > 0)
    declining = sum(1 for q in nse_quotes if q.change < 0)
    unchanged = sum(1 for q in nse_quotes if q.change == 0)

    data_status = "HISTORICAL"
    if indices_quotes:
        statuses = {q.data_status for q in indices_quotes}
        if "STALE" in statuses:
            data_status = "STALE"
        elif "DELAYED" in statuses:
            data_status = "DELAYED"

    last_updated = (
        indices_quotes[0].last_updated
        if indices_quotes
        else datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST")
    )

    resp = MarketIndicesResponse(
        indices=indices_quotes,
        breadth=MarketBreadth(
            advancing=advancing,
            declining=declining,
            unchanged=unchanged,
            total_tracked=len(nse_quotes),
            universe_label="NSE Tracked Universe",
        ),
        market_status=market_status,
        data_status=data_status,
        last_updated=last_updated,
        timezone="Asia/Kolkata",
        source=market_provider.name,
    )
    ttl = TTL_INDICES_OPEN if market_status == "OPEN" else TTL_INDICES_CLOSED
    cache.set(cache_key, resp, ttl)
    return resp


@router.get("/instruments", response_model=InstrumentListResponse)
async def list_instruments(
    exchange: str = Query(default="ALL"),
    sector: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
) -> InstrumentListResponse:
    items, total = instrument_master.list_instruments(
        exchange=exchange, sector=sector, q=q, page=page, page_size=page_size
    )
    return InstrumentListResponse(
        items=[InstrumentItem(**i) for i in items],
        total=total,
        page=page,
        page_size=page_size,
        sectors=instrument_master.get_sectors(),
    )


@router.get("/instruments/search", response_model=List[InstrumentItem])
async def search_instruments(
    q: str = Query(default="", min_length=0),
    limit: int = Query(default=20, ge=1, le=50),
) -> List[InstrumentItem]:
    items = instrument_master.search(q, limit=limit)
    return [InstrumentItem(**i) for i in items]


@router.post("/instruments/import")
async def import_instruments(payload: InstrumentImportRequest):
    """Import or update instruments in the Indian Instrument Master via JSON or CSV."""
    try:
        if payload.format == "csv":
            if not payload.csv_text or not payload.csv_text.strip():
                raise HTTPException(status_code=400, detail="csv_text is required for CSV import")
            stats = instrument_master.import_csv(
                payload.csv_text, default_exchange=payload.default_exchange
            )
        else:
            if not payload.items:
                raise HTTPException(status_code=400, detail="items array is required for JSON import")
            stats = instrument_master.import_items(
                [item.model_dump() for item in payload.items], replace=payload.replace
            )
        cache.delete("market:indices_overview")
        return {"status": "ok", **stats}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/quote/{symbol}", response_model=MarketQuote)
async def get_single_quote(symbol: str) -> MarketQuote:
    norm_sym, asset_type = normalize_symbol(symbol)
    inst = instrument_master.get_by_symbol(norm_sym)
    company_name = inst["name"] if inst else norm_sym
    exchange = inst["exchange"] if inst else ("INDEX" if asset_type == "index" else "NSE")

    pq = await market_provider.fetch_quote(norm_sym, company_name=company_name, exchange=exchange)
    if pq is None:
        raise HTTPException(status_code=404, detail=f"Quote unavailable for '{norm_sym}'.")
    return _to_market_quote(pq, inst)


@router.get("/quotes", response_model=QuotesListResponse)
async def get_quotes(
    symbols: Optional[str] = Query(default=None, description="Comma-separated list of symbols"),
    exchange: str = Query(default="NSE"),
    sector: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    filter: Literal["all", "gainers", "losers"] = Query(default="all"),
    sort_by: Literal["symbol", "ltp", "change_pct", "volume"] = Query(default="symbol"),
    sort_dir: Literal["asc", "desc"] = Query(default="asc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    refresh: bool = Query(default=False),
) -> QuotesListResponse:
    """Batched, cached, paginated Market Watch quotes with search, filter, and sorting."""
    market_status = market_provider.get_market_status()

    if symbols:
        req_syms = [s.strip().upper() for s in symbols.split(",") if s.strip()]
        insts: List[Dict[str, Any]] = []
        for s in req_syms[:100]:
            norm_s, _ = normalize_symbol(s)
            meta = instrument_master.get_by_symbol(norm_s) or {
                "symbol": norm_s,
                "short_symbol": norm_s.replace(".NS", "").replace(".BO", ""),
                "name": norm_s,
                "exchange": "INDEX" if norm_s.startswith("^") else ("BSE" if norm_s.endswith(".BO") else "NSE"),
                "sector": "Custom",
            }
            insts.append(meta)
        meta_map = {i["symbol"]: i for i in insts}
        raw_map = await market_provider.fetch_batch_quotes(insts, force_refresh=refresh)
        quotes = [_to_market_quote(raw_map[i["symbol"]], meta_map[i["symbol"]]) for i in insts if i["symbol"] in raw_map]
    else:
        filtered_insts, _ = instrument_master.list_instruments(
            exchange=exchange, sector=sector, q=q, page=1, page_size=500
        )
        meta_map = {i["symbol"]: i for i in filtered_insts}
        raw_map = await market_provider.fetch_batch_quotes(filtered_insts, force_refresh=refresh)
        quotes = [
            _to_market_quote(raw_map[i["symbol"]], meta_map[i["symbol"]])
            for i in filtered_insts
            if i["symbol"] in raw_map
        ]

    if filter == "gainers":
        quotes = [item for item in quotes if item.change_pct > 0]
    elif filter == "losers":
        quotes = [item for item in quotes if item.change_pct < 0]

    reverse = sort_dir == "desc"
    if sort_by == "ltp":
        quotes.sort(key=lambda x: x.ltp, reverse=reverse)
    elif sort_by == "change_pct":
        quotes.sort(key=lambda x: x.change_pct, reverse=reverse)
    elif sort_by == "volume":
        quotes.sort(key=lambda x: x.volume, reverse=reverse)
    else:
        quotes.sort(key=lambda x: x.short_symbol, reverse=reverse)

    total = len(quotes)
    start = (page - 1) * page_size
    paged = quotes[start : start + page_size]

    data_status = "HISTORICAL"
    if paged:
        statuses = {item.data_status for item in paged}
        if "STALE" in statuses:
            data_status = "STALE"
        elif "DELAYED" in statuses:
            data_status = "DELAYED"

    last_updated = (
        paged[0].last_updated
        if paged
        else datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST")
    )

    return QuotesListResponse(
        quotes=paged,
        total=total,
        page=page,
        page_size=page_size,
        market_status=market_status,
        data_status=data_status,
        last_updated=last_updated,
    )


@router.get("/movers", response_model=MoversResponse)
async def get_market_movers(
    type: Literal["gainers", "losers", "active"] = Query(default="gainers"),
    exchange: Literal["NSE", "BSE"] = Query(default="NSE"),
    limit: int = Query(default=10, ge=1, le=50),
    refresh: bool = Query(default=False),
) -> MoversResponse:
    """Compute Top Gainers, Top Losers, and Most Active stocks from actual batched quotes."""
    quotes = await _get_universe_quotes(exchange, force_refresh=refresh)
    market_status = market_provider.get_market_status()

    if type == "gainers":
        ranked = sorted([q for q in quotes if q.change_pct > 0], key=lambda x: x.change_pct, reverse=True)
    elif type == "losers":
        ranked = sorted([q for q in quotes if q.change_pct < 0], key=lambda x: x.change_pct)
    else:
        ranked = sorted(quotes, key=lambda x: x.volume, reverse=True)

    items = ranked[:limit]
    data_status = items[0].data_status if items else ("DELAYED" if market_status == "OPEN" else "HISTORICAL")
    last_updated = (
        items[0].last_updated
        if items
        else datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST")
    )

    return MoversResponse(
        type=type,
        items=items,
        universe_count=len(quotes),
        market_status=market_status,
        data_status=data_status,
        last_updated=last_updated,
    )


@router.get("/candles/{symbol}", response_model=CandlesResponse)
async def get_candles(
    symbol: str,
    interval: str = Query(default="1d"),
    range: Optional[str] = Query(default=None),
    refresh: bool = Query(default=False),
) -> CandlesResponse:
    """
    Fetch multi-timeframe OHLCV candles + deterministic technical indicators
    (EMA 9/20/50/200, BB, RSI 14, MACD, intraday VWAP) in Asia/Kolkata timezone.
    """
    req_interval = interval if interval in SUPPORTED_INTERVALS else "1d"
    req_range = range or DEFAULT_RANGE_FOR_INTERVAL.get(req_interval, "1y")
    norm_sym, _ = normalize_symbol(symbol)
    inst = instrument_master.get_by_symbol(norm_sym)

    candle_res = await market_provider.fetch_candles(
        symbol=norm_sym,
        interval=req_interval,
        range_str=req_range,
        force_refresh=refresh,
    )

    if candle_res.df.empty:
        raise HTTPException(
            status_code=404,
            detail=candle_res.notice or f"No candle data available for '{norm_sym}' ({req_interval}/{req_range}).",
        )

    is_intraday = req_interval in INTRADAY_INTERVALS
    enriched_df, indicators = compute_indicators(candle_res.df, is_intraday=is_intraday)
    candles = dataframe_to_candles(enriched_df, max_bars=1200)

    ltp = indicators.price
    prev_close = candle_res.prev_close or indicators.prev_close
    change = round(ltp - prev_close, 4 if ltp < 10 else 2) if prev_close else 0.0
    change_pct = round((change / prev_close) * 100.0, 2) if prev_close and prev_close > 0 else 0.0

    return CandlesResponse(
        symbol=norm_sym,
        short_symbol=inst["short_symbol"] if inst else norm_sym.replace(".NS", "").replace(".BO", ""),
        asset_name=inst["name"] if inst else candle_res.asset_name,
        exchange=inst["exchange"] if inst else ("INDEX" if norm_sym.startswith("^") else "NSE"),
        interval=candle_res.interval,
        range=candle_res.requested_range,
        timezone=candle_res.timezone,
        data_status=candle_res.data_status,
        market_status=candle_res.market_status,
        last_updated=candle_res.last_updated,
        source=candle_res.source,
        prev_close=prev_close,
        ltp=ltp,
        change=change,
        change_pct=change_pct,
        notice=candle_res.notice,
        warnings=candle_res.warnings,
        candles=candles,
        indicators=indicators,
    )


@router.get("/analysis/{symbol}", response_model=MarketStockAnalysisResponse)
async def get_market_stock_analysis(
    symbol: str,
    timeframe: str = Query(default="15m"),
    range: Optional[str] = Query(default=None),
    refresh: bool = Query(default=False),
) -> MarketStockAnalysisResponse:
    """
    Unified Stock Detail endpoint:
    Combines live/delayed quote, multi-timeframe deterministic analysis (5m..1W),
    and the TradeMind AI Strategy Council + Conflict Engine + Historical Matcher + AI Critic.
    """
    norm_sym, asset_type = normalize_symbol(symbol)
    inst = instrument_master.get_by_symbol(norm_sym)
    company_name = inst["name"] if inst else norm_sym
    exchange = inst["exchange"] if inst else ("INDEX" if asset_type == "index" else "NSE")

    quote_task = market_provider.fetch_quote(norm_sym, company_name=company_name, exchange=exchange)
    analysis_task = run_full_analysis_pipeline(
        symbol=norm_sym, timeframe=timeframe, range_str=range, refresh=refresh
    )
    mtf_task = compute_multi_timeframe_analysis(norm_sym, force_refresh=refresh)

    pq, (analysis_resp, notice), mtf_rows = await asyncio.gather(
        quote_task, analysis_task, mtf_task
    )

    quote_model = _to_market_quote(pq, inst) if pq is not None else None
    return MarketStockAnalysisResponse(
        quote=quote_model,
        analysis=analysis_resp,
        mtf=mtf_rows,
        notice=notice,
    )


@router.get("/heatmap", response_model=MarketHeatmapResponse)
async def get_nifty50_heatmap(refresh: bool = Query(default=False)) -> MarketHeatmapResponse:
    """Return NIFTY 50 constituents grouped by sector with real batched price movements."""
    all_nse = instrument_master.get_equities("NSE")
    nifty50_insts = [i for i in all_nse if i.get("is_nifty50")]
    if not nifty50_insts:
        nifty50_insts = all_nse[:50]

    meta_map = {i["symbol"]: i for i in nifty50_insts}
    raw_quotes = await market_provider.fetch_batch_quotes(nifty50_insts, force_refresh=refresh)
    market_status = market_provider.get_market_status()

    tiles: List[HeatmapTile] = []
    for inst in nifty50_insts:
        pq = raw_quotes.get(inst["symbol"])
        if pq is None:
            continue
        tiles.append(
            HeatmapTile(
                symbol=pq.symbol,
                short_symbol=inst["short_symbol"],
                company_name=inst["name"],
                sector=inst.get("sector") or "General",
                ltp=pq.ltp,
                change=pq.change,
                change_pct=pq.change_pct,
                volume=pq.volume,
                market_cap=None,
                data_status=pq.data_status,
            )
        )

    sectors = sorted({t.sector for t in tiles})
    data_status = tiles[0].data_status if tiles else ("DELAYED" if market_status == "OPEN" else "HISTORICAL")
    last_updated = (
        raw_quotes[next(iter(raw_quotes))].last_updated
        if raw_quotes
        else datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST")
    )
    return MarketHeatmapResponse(
        tiles=tiles,
        sectors=sectors,
        market_status=market_status,
        data_status=data_status,
        last_updated=last_updated,
    )


import json
import os
from fastapi import Body

_WORKSPACE_FILE = os.path.join(
    os.path.dirname(os.path.dirname(__file__)), "data", "workspace_state.json"
)


@router.get("/workspace/state")
async def get_workspace_state():
    """Retrieve persisted user workspace (watchlists, layouts, drawings, journal, settings)."""
    if not os.path.exists(_WORKSPACE_FILE):
        return {}
    try:
        with open(_WORKSPACE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


@router.put("/workspace/state")
async def save_workspace_state(payload: Dict[str, Any] = Body(...)):
    """Persist user workspace preferences, layouts, drawings, watchlists, and trade journal."""
    os.makedirs(os.path.dirname(_WORKSPACE_FILE), exist_ok=True)
    current: Dict[str, Any] = {}
    if os.path.exists(_WORKSPACE_FILE):
        try:
            with open(_WORKSPACE_FILE, "r", encoding="utf-8") as f:
                current = json.load(f)
        except Exception:
            current = {}
    current.update(payload)
    with open(_WORKSPACE_FILE, "w", encoding="utf-8") as f:
        json.dump(current, f, indent=2)
    return {"status": "saved", "keys": list(current.keys())}

