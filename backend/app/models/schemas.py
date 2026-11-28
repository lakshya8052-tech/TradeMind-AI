"""Strict Pydantic schemas for TradeMind AI pipeline and Indian Market Terminal."""
from typing import List, Literal, Optional, Union
from pydantic import BaseModel, Field


VerdictType = Literal["BULLISH", "BEARISH", "CAUTION"]
DataFreshnessType = Literal["LIVE", "DELAYED", "HISTORICAL", "STALE"]
MarketStatusType = Literal["OPEN", "CLOSED"]


class CandleBar(BaseModel):
    time: int  # Unix timestamp in seconds for TradingView Lightweight Charts
    date: str  # IST formatted date/time string
    open: float
    high: float
    low: float
    close: float
    volume: float
    ema9: Optional[float] = None
    ema20: Optional[float] = None
    ema50: Optional[float] = None
    ema200: Optional[float] = None
    bb_upper: Optional[float] = None
    bb_middle: Optional[float] = None
    bb_lower: Optional[float] = None
    rsi14: Optional[float] = None
    macd: Optional[float] = None
    macd_signal: Optional[float] = None
    macd_histogram: Optional[float] = None
    vwap: Optional[float] = None


class IndicatorSnapshot(BaseModel):
    price: float
    prev_close: float
    change_pct: float
    rsi14: float
    ema9: Optional[float] = None
    ema20: float
    ema50: float
    ema200: Optional[float] = None
    macd: float
    macd_signal: float
    macd_histogram: float
    atr14: float
    atr_pct: float
    bb_upper: float
    bb_middle: float
    bb_lower: float
    vwap: Optional[float] = None
    volume: float
    volume_sma20: float
    volume_ratio: float
    recent_swing_high: float
    recent_swing_low: float
    sma20: Optional[float] = None
    stoch_rsi_k: Optional[float] = None
    stoch_rsi_d: Optional[float] = None
    avg_candle_range: Optional[float] = None
    volatility_regime: Optional[Literal["EXPANDING", "CONTRACTING", "NORMAL"]] = None
    buying_pressure_proxy_pct: Optional[float] = None
    selling_pressure_proxy_pct: Optional[float] = None


class DataValidationResult(BaseModel):
    data_quality_score: float = Field(..., ge=0, le=100)
    confidence: Literal["High", "Medium", "Low"]
    bar_count: int
    source: str
    warnings: List[str] = []
    is_valid: bool


class AgentResult(BaseModel):
    agent: str
    verdict: VerdictType
    score: float = Field(..., ge=-100, le=100)
    confidence: float = Field(..., ge=0, le=100)
    summary: str
    evidence: List[str]
    invalidation_price: float


class ConflictAnalysis(BaseModel):
    market_bias: str
    primary_direction: VerdictType
    disagreement_score: float = Field(..., ge=0, le=100)
    bullish_count: int
    bearish_count: int
    caution_count: int
    supports: List[str]
    opposes: List[str]
    missing_confirmation: List[str]
    invalidation_price: float
    invalidation_condition: str


class HistoricalMatch(BaseModel):
    date: str
    similarity_pct: float
    rsi14: float
    atr_pct: float
    forward_5_return_pct: float
    forward_10_return_pct: float


class HistoricalSummary(BaseModel):
    sample_size: int
    lookback_bars: int
    matches: List[HistoricalMatch]
    win_rate_5_bar_pct: float
    avg_move_5_bar_pct: float
    win_rate_10_bar_pct: float
    avg_move_10_bar_pct: float
    historical_bias: Literal["BULLISH", "BEARISH", "MIXED"]
    summary_text: str


class IntelligenceReport(BaseModel):
    market_bias: str
    executive_summary: str
    supports: List[str]
    opposes: List[str]
    historical_context: str
    missing_confirmation: List[str]
    invalid_if: str
    critic_notes: List[str]
    llm_provider: str
    critic_reviewed: bool


class MultiTimeframeAlignment(BaseModel):
    primary_timeframe: Literal["1h", "1d"]
    secondary_timeframe: Literal["1d", "1h"]
    primary_bias: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    secondary_bias: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    alignment_status: Literal["ALIGNED", "COUNTER_TREND_TRAP", "MIXED"]
    summary: str


class NewsHeadlineItem(BaseModel):
    title: str
    link: str
    publisher: str
    published_at: str
    sentiment: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    score: int


class NewsRealityResult(BaseModel):
    news_sentiment: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    divergence_alert: Literal[
        "HYPE_TRAP_WARNING",
        "PANIC_SELL_WARNING",
        "CONSISTENT",
        "NEUTRAL_FLOW",
    ]
    summary: str
    headlines: List[NewsHeadlineItem] = []


class SimulateRequest(BaseModel):
    timeframe: str = "1d"
    hypothetical_price: float = Field(..., gt=0)


class SimulateResponse(BaseModel):
    symbol: str
    timeframe: str
    baseline_price: float
    simulated_price: float
    pct_change: float
    agents: List[AgentResult]
    disagreement_score: float
    market_bias: str
    invalidation_price: float
    invalidation_triggered: bool


class MarketFeedItem(BaseModel):
    title: str
    link: str
    source: str
    published_at: str
    relative_time: str
    category: Literal["CRYPTO", "STOCKS", "MACRO", "MEGA-CAP"]
    sentiment: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    related_ticker: Optional[str] = None


class MarketFeedResponse(BaseModel):
    category: str
    fetched_at: str
    items: List[MarketFeedItem] = []


class EntryZone(BaseModel):
    min: float
    max: float


class SetupIndicators(BaseModel):
    rsi: Optional[float] = None
    ema20: Optional[float] = None
    ema50: Optional[float] = None
    ema200: Optional[float] = None
    sma20: Optional[float] = None
    macd: Optional[float] = None
    macd_signal: Optional[float] = None
    macd_histogram: Optional[float] = None
    stoch_rsi_k: Optional[float] = None
    stoch_rsi_d: Optional[float] = None
    atr: Optional[float] = None


class SetupValidationMatrix(BaseModel):
    trend: Literal["PASS", "FAIL"]
    momentum: Literal["PASS", "FAIL"]
    price_action: Literal["PASS", "FAIL"]
    volume: Literal["PASS", "FAIL", "N/A"]
    risk_reward: Literal["PASS", "FAIL"]
    multi_timeframe: Literal["PASS", "FAIL"] = "PASS"


class ValidSetupReport(BaseModel):
    status: Literal["VALID_SETUP"] = "VALID_SETUP"
    symbol: str
    exchange: str
    timeframe: str
    data_status: DataFreshnessType
    market_status: MarketStatusType = "CLOSED"
    data_source: str = ""
    strategy: str
    direction: Literal["BULLISH", "BEARISH"]
    entry_zone: EntryZone
    stop_loss: float
    targets: List[float]
    risk_per_share: float
    reward_per_share: float
    risk_reward: float
    invalidation_level: float
    indicators: SetupIndicators
    validation: SetupValidationMatrix
    supporting_evidence: List[str]
    contradicting_evidence: List[str]
    invalidation_conditions: List[str]
    quality_score: float = Field(..., ge=0, le=100)
    quality_factors: List[str] = []
    reasoning: Optional[str] = None
    llm_provider: Optional[str] = None
    generated_at: str


class NoValidSetupResponse(BaseModel):
    status: Literal["NO_VALID_SETUP"] = "NO_VALID_SETUP"
    symbol: str
    timeframe: str
    reason_code: str


TradeSetupResult = Union[ValidSetupReport, NoValidSetupResponse]


# ── AI Visual Chart Annotations ─────────────────────────────────────────────


class ChartCoordPoint(BaseModel):
    time: int
    price: float


class ChartAnnotationItem(BaseModel):
    id: str
    category: Literal["TREND", "LEVELS", "PATTERNS", "SETUP"]
    type: Literal[
        "TRENDLINE",
        "SWING_POINT",
        "TREND_ZONE",
        "CONSOLIDATION_BOX",
        "SUPPORT_ZONE",
        "RESISTANCE_ZONE",
        "PATTERN",
        "SETUP_LEVEL",
        "RISK_REWARD_ZONE",
    ]
    label: str
    status: Literal["DEVELOPING", "CONFIRMED", "INVALIDATED", "REJECTED", "INFO"]
    color: str
    side: Optional[Literal["BULLISH", "BEARISH", "NEUTRAL"]] = None
    start: Optional[ChartCoordPoint] = None
    end: Optional[ChartCoordPoint] = None
    start_time: Optional[int] = None
    end_time: Optional[int] = None
    price: Optional[float] = None
    price_low: Optional[float] = None
    price_high: Optional[float] = None
    timeframe: Optional[str] = None
    interactions: Optional[int] = None
    is_major: Optional[bool] = None
    explanation: str = ""


class ChartFormationSummary(BaseModel):
    id: str
    name: str
    status: Literal["DEVELOPING", "CONFIRMED", "INVALIDATED", "REJECTED"]
    side: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    price_low: float
    price_high: float
    start_time: int
    end_time: int
    explanation: str


class ChartKeyLevelSummary(BaseModel):
    id: str
    kind: Literal["SUPPORT", "RESISTANCE", "BREAKOUT"]
    label: str
    price_low: float
    price_high: float
    price: float
    timeframe: str
    interactions: int
    is_major: bool


class ChartInsightsSummary(BaseModel):
    trend_direction: Literal["BULLISH", "BEARISH", "SIDEWAYS"]
    trend_strength: float
    swing_structure: Literal["HH_HL", "LH_LL", "RANGE", "MIXED"]
    setup_status: Literal["NO_SETUP", "DEVELOPING", "CONFIRMED", "INVALIDATED"]
    nearest_support: Optional[float] = None
    nearest_resistance: Optional[float] = None
    breakout_level: Optional[float] = None
    formations: List[ChartFormationSummary] = []
    key_levels: List[ChartKeyLevelSummary] = []


class ChartAnalysisPayload(BaseModel):
    symbol: str
    exchange: str
    timeframe: str
    analysis_status: Literal["COMPLETED", "INSUFFICIENT_DATA"]
    market_structure: Literal["BULLISH", "BEARISH", "SIDEWAYS"]
    setup_status: Literal["NO_SETUP", "DEVELOPING", "CONFIRMED", "INVALIDATED"]
    data_status: DataFreshnessType = "HISTORICAL"
    generated_at: str
    insights: Optional[ChartInsightsSummary] = None
    annotations: List[ChartAnnotationItem] = []


class AnalysisResponse(BaseModel):
    symbol: str
    asset_name: str
    asset_type: Literal["crypto", "equity", "index"]
    timeframe: str
    timestamp: str
    fetched_at: str = ""
    data_source: str = ""
    data_status: DataFreshnessType = "HISTORICAL"
    market_status: MarketStatusType = "CLOSED"
    validation: DataValidationResult
    indicators: IndicatorSnapshot
    candles: List[CandleBar]
    agents: List[AgentResult]
    conflict: ConflictAnalysis
    historical: HistoricalSummary
    report: IntelligenceReport
    multi_timeframe: Optional[MultiTimeframeAlignment] = None
    news_reality: Optional[NewsRealityResult] = None
    trade_setup: Optional[TradeSetupResult] = None
    chart_analysis: Optional[ChartAnalysisPayload] = None


class BacktestResponse(BaseModel):
    symbol: str
    timeframe: str
    bars_tested: int
    starting_balance: float
    ending_balance: float
    return_percent: float
    total_trades: int
    wins: int
    losses: int
    win_rate: float
    fees_paid: float


# ── Broker Terminal / Market Data Schemas ───────────────────────────────────


class InstrumentItem(BaseModel):
    symbol: str
    short_symbol: str
    name: str
    exchange: str
    segment: str
    sector: str
    is_nifty50: bool = False


class InstrumentListResponse(BaseModel):
    items: List[InstrumentItem]
    total: int
    page: int
    page_size: int
    sectors: List[str]


class InstrumentImportRequest(BaseModel):
    format: Literal["json", "csv"] = "json"
    items: Optional[List[InstrumentItem]] = None
    csv_text: Optional[str] = None
    default_exchange: str = "NSE"
    replace: bool = False


class MarketQuote(BaseModel):
    symbol: str
    short_symbol: str
    company_name: str
    exchange: str
    sector: str
    ltp: float
    change: float
    change_pct: float
    open: float
    high: float
    low: float
    prev_close: float
    volume: float
    turnover: Optional[float] = None
    last_updated: str
    timestamp_unix: int
    data_status: DataFreshnessType
    market_status: MarketStatusType
    source: str


class MarketBreadth(BaseModel):
    advancing: int
    declining: int
    unchanged: int
    total_tracked: int
    universe_label: str


class MarketIndicesResponse(BaseModel):
    indices: List[MarketQuote]
    breadth: MarketBreadth
    market_status: MarketStatusType
    data_status: DataFreshnessType
    last_updated: str
    timezone: str = "Asia/Kolkata"
    source: str


class QuotesListResponse(BaseModel):
    quotes: List[MarketQuote]
    total: int
    page: int
    page_size: int
    market_status: MarketStatusType
    data_status: DataFreshnessType
    last_updated: str


class MoversResponse(BaseModel):
    type: Literal["gainers", "losers", "active"]
    items: List[MarketQuote]
    universe_count: int
    market_status: MarketStatusType
    data_status: DataFreshnessType
    last_updated: str


class CandlesResponse(BaseModel):
    symbol: str
    short_symbol: str
    asset_name: str
    exchange: str
    interval: str
    range: str
    timezone: str = "Asia/Kolkata"
    data_status: DataFreshnessType
    market_status: MarketStatusType
    last_updated: str
    source: str
    prev_close: Optional[float] = None
    ltp: Optional[float] = None
    change: Optional[float] = None
    change_pct: Optional[float] = None
    notice: Optional[str] = None
    warnings: List[str] = []
    candles: List[CandleBar]
    indicators: Optional[IndicatorSnapshot] = None


class MTFTimeframeRow(BaseModel):
    timeframe: str
    label: str
    trend: Literal["Bullish", "Bearish", "Neutral", "Unavailable"]
    momentum: Literal["Strong", "Weak", "Neutral", "Unavailable"]
    signal: str
    rsi14: Optional[float] = None
    price: Optional[float] = None
    ema20: Optional[float] = None
    ema50: Optional[float] = None
    data_status: DataFreshnessType = "HISTORICAL"


class MarketStockAnalysisResponse(BaseModel):
    quote: Optional[MarketQuote] = None
    analysis: AnalysisResponse
    mtf: List[MTFTimeframeRow]
    notice: Optional[str] = None


class HeatmapTile(BaseModel):
    symbol: str
    short_symbol: str
    company_name: str
    sector: str
    ltp: float
    change: float
    change_pct: float
    volume: float
    market_cap: Optional[float] = None
    data_status: DataFreshnessType


class MarketHeatmapResponse(BaseModel):
    tiles: List[HeatmapTile]
    sectors: List[str]
    market_status: MarketStatusType
    data_status: DataFreshnessType
    last_updated: str

