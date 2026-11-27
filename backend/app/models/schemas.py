"""Strict Pydantic schemas for TradeMind AI pipeline."""
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


VerdictType = Literal["BULLISH", "BEARISH", "CAUTION"]


class CandleBar(BaseModel):
    time: int  # Unix timestamp in seconds for TradingView Lightweight Charts
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float
    ema20: Optional[float] = None
    ema50: Optional[float] = None


class IndicatorSnapshot(BaseModel):
    price: float
    prev_close: float
    change_pct: float
    rsi14: float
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
    volume: float
    volume_sma20: float
    volume_ratio: float
    recent_swing_high: float
    recent_swing_low: float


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


class AnalysisResponse(BaseModel):
    symbol: str
    asset_name: str
    asset_type: Literal["crypto", "equity"]
    timeframe: Literal["1h", "1d"]
    timestamp: str
    validation: DataValidationResult
    indicators: IndicatorSnapshot
    candles: List[CandleBar]
    agents: List[AgentResult]
    conflict: ConflictAnalysis
    historical: HistoricalSummary
    report: IntelligenceReport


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
