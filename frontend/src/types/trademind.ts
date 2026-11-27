export type VerdictType = 'BULLISH' | 'BEARISH' | 'CAUTION'

export interface CandleBar {
  time: number
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
  ema20: number | null
  ema50: number | null
}

export interface IndicatorSnapshot {
  price: number
  prev_close: number
  change_pct: number
  rsi14: number
  ema20: number
  ema50: number
  ema200: number | null
  macd: number
  macd_signal: number
  macd_histogram: number
  atr14: number
  atr_pct: number
  bb_upper: number
  bb_middle: number
  bb_lower: number
  volume: number
  volume_sma20: number
  volume_ratio: number
  recent_swing_high: number
  recent_swing_low: number
}

export interface DataValidationResult {
  data_quality_score: number
  confidence: 'High' | 'Medium' | 'Low'
  bar_count: number
  source: string
  warnings: string[]
  is_valid: boolean
}

export interface AgentResult {
  agent: string
  verdict: VerdictType
  score: number
  confidence: number
  summary: string
  evidence: string[]
  invalidation_price: number
}

export interface ConflictAnalysis {
  market_bias: string
  primary_direction: VerdictType
  disagreement_score: number
  bullish_count: number
  bearish_count: number
  caution_count: number
  supports: string[]
  opposes: string[]
  missing_confirmation: string[]
  invalidation_price: number
  invalidation_condition: string
}

export interface HistoricalMatch {
  date: string
  similarity_pct: number
  rsi14: number
  atr_pct: number
  forward_5_return_pct: number
  forward_10_return_pct: number
}

export interface HistoricalSummary {
  sample_size: number
  lookback_bars: number
  matches: HistoricalMatch[]
  win_rate_5_bar_pct: number
  avg_move_5_bar_pct: number
  win_rate_10_bar_pct: number
  avg_move_10_bar_pct: number
  historical_bias: 'BULLISH' | 'BEARISH' | 'MIXED'
  summary_text: string
}

export interface IntelligenceReport {
  market_bias: string
  executive_summary: string
  supports: string[]
  opposes: string[]
  historical_context: string
  missing_confirmation: string[]
  invalid_if: string
  critic_notes: string[]
  llm_provider: string
  critic_reviewed: boolean
}

export interface AnalysisResponse {
  symbol: string
  asset_name: string
  asset_type: 'crypto' | 'equity'
  timeframe: '1h' | '1d'
  timestamp: string
  validation: DataValidationResult
  indicators: IndicatorSnapshot
  candles: CandleBar[]
  agents: AgentResult[]
  conflict: ConflictAnalysis
  historical: HistoricalSummary
  report: IntelligenceReport
}
