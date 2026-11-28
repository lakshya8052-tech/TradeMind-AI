export type VerdictType = 'BULLISH' | 'BEARISH' | 'CAUTION'
export type DataFreshnessType = 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'STALE'
export type MarketStatusType = 'OPEN' | 'CLOSED'

export type ChartInterval =
  | '1m'
  | '3m'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '1d'
  | '1wk'
  | '1mo'

export type ChartRange = '1d' | '5d' | '1mo' | '3mo' | '6mo' | '1y' | '5y' | 'max'

export type ChartType =
  | 'candlestick'
  | 'hollow'
  | 'ohlc'
  | 'line'
  | 'area'
  | 'baseline'
  | 'heikin_ashi'
  | 'histogram'

export type NavSectionId =
  | 'overview'
  | 'market-watch'
  | 'explore-stocks'
  | 'indices'
  | 'advanced-chart'
  | 'technical-analysis'
  | 'mtf-analysis'
  | 'heatmap'
  | 'ai-council'
  | 'strategy-conflicts'
  | 'historical-patterns'
  | 'bull-bear-battle'
  | 'ai-reports'
  | 'my-watchlists'
  | 'saved-charts'
  | 'trade-journal'
  | 'settings'

export type DrawingToolId =
  | 'cursor'
  | 'crosshair'
  | 'eraser'
  | 'trend_line'
  | 'horizontal_line'
  | 'vertical_line'
  | 'ray'
  | 'extended_line'
  | 'trend_angle'
  | 'parallel_channel'
  | 'regression_trend'
  | 'price_channel'
  | 'fib_retracement'
  | 'fib_extension'
  | 'fib_trend_extension'
  | 'rectangle'
  | 'circle'
  | 'triangle'
  | 'brush'
  | 'arrow'
  | 'text'
  | 'price_range'
  | 'date_range'
  | 'price_date_range'

export type LineStyleType = 'solid' | 'dashed' | 'dotted'

export interface DrawingAnchor {
  time: number
  barOffset: number // Fractional offset from nearest bar if extrapolated outside bars
  price: number
}

export interface DrawingObject {
  id: string
  tool: Exclude<DrawingToolId, 'cursor' | 'crosshair' | 'eraser'>
  anchors: DrawingAnchor[]
  color: string
  lineWidth: number
  lineStyle: LineStyleType
  locked: boolean
  visible: boolean
  text?: string
  fillOpacity?: number
}

export type IndicatorId =
  | 'ema'
  | 'sma'
  | 'vwap'
  | 'supertrend'
  | 'ichimoku'
  | 'rsi'
  | 'macd'
  | 'stoch_rsi'
  | 'cci'
  | 'bb'
  | 'atr'
  | 'keltner'
  | 'volume'
  | 'volume_sma'
  | 'obv'
  | 'mfi'

export interface IndicatorInstance {
  uid: string
  id: IndicatorId
  name: string
  category: 'TREND' | 'MOMENTUM' | 'VOLATILITY' | 'VOLUME'
  pane: 'overlay' | 'separate'
  color: string
  secondaryColor?: string
  params: Record<string, number>
  visible: boolean
}

export interface ChartSettings {
  bullColor: string | null
  bearColor: string | null
  customBgColor: string | null
  showGrid: boolean
  showPriceScale: boolean
  showTimeScale: boolean
  crosshairMode: 'normal' | 'magnet'
  barSpacing: number
  autoScale: boolean
  scaleMode: 'normal' | 'logarithmic' | 'percentage'
  showVolume: boolean
}

export interface SavedChartLayout {
  id: string
  name: string
  symbol: string
  interval: ChartInterval
  range: ChartRange
  chartType: ChartType
  indicators: IndicatorInstance[]
  settings: ChartSettings
  savedAt: string
}

export interface UserWatchlist {
  id: string
  name: string
  symbols: string[]
}

export interface TradeJournalEntry {
  id: string
  symbol: string
  side: 'LONG' | 'SHORT'
  entryPrice: number
  exitPrice: number | null
  quantity: number
  timeframe: string
  setupTag: string
  notes: string
  entryDate: string
  status: 'OPEN' | 'CLOSED'
}

export interface AppNotification {
  id: string
  title: string
  detail: string
  time: string
  type: 'info' | 'warning' | 'success'
  read: boolean
}

export interface CandleBar {
  time: number
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
  ema9: number | null
  ema20: number | null
  ema50: number | null
  ema200: number | null
  bb_upper: number | null
  bb_middle: number | null
  bb_lower: number | null
  rsi14: number | null
  macd: number | null
  macd_signal: number | null
  macd_histogram: number | null
  vwap: number | null
}

export interface IndicatorSnapshot {
  price: number
  prev_close: number
  change_pct: number
  rsi14: number
  ema9: number | null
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
  vwap: number | null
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

export interface MultiTimeframeAlignment {
  primary_timeframe: '1h' | '1d'
  secondary_timeframe: '1d' | '1h'
  primary_bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  secondary_bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  alignment_status: 'ALIGNED' | 'COUNTER_TREND_TRAP' | 'MIXED'
  summary: string
}

export interface NewsHeadlineItem {
  title: string
  link: string
  publisher: string
  published_at: string
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  score: number
}

export interface NewsRealityResult {
  news_sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  divergence_alert: 'HYPE_TRAP_WARNING' | 'PANIC_SELL_WARNING' | 'CONSISTENT' | 'NEUTRAL_FLOW'
  summary: string
  headlines: NewsHeadlineItem[]
}

export interface SimulateResponse {
  symbol: string
  timeframe: string
  baseline_price: number
  simulated_price: number
  pct_change: floatOrNumber
  agents: AgentResult[]
  disagreement_score: number
  market_bias: string
  invalidation_price: number
  invalidation_triggered: boolean
}

type floatOrNumber = number

export interface MarketFeedItem {
  title: string
  link: string
  source: string
  published_at: string
  relative_time: string
  category: 'CRYPTO' | 'STOCKS' | 'MACRO' | 'MEGA-CAP'
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  related_ticker: string | null
}

export interface MarketFeedResponse {
  category: string
  fetched_at: string
  items: MarketFeedItem[]
}

export interface ValidSetupReport {
  status: 'VALID_SETUP'
  symbol: string
  exchange: string
  timeframe: string
  data_status: DataFreshnessType
  market_status: MarketStatusType
  data_source: string
  strategy: string
  direction: 'BULLISH' | 'BEARISH'
  entry_zone: { min: number; max: number }
  stop_loss: number
  targets: number[]
  risk_per_share: number
  reward_per_share: number
  risk_reward: number
  invalidation_level: number
  indicators: {
    rsi: number | null
    ema20: number | null
    ema50: number | null
    ema200: number | null
    sma20?: number | null
    macd?: number | null
    macd_signal?: number | null
    macd_histogram?: number | null
    stoch_rsi_k?: number | null
    stoch_rsi_d?: number | null
    atr: number | null
  }
  validation: {
    trend: 'PASS' | 'FAIL'
    momentum: 'PASS' | 'FAIL'
    price_action: 'PASS' | 'FAIL'
    volume: 'PASS' | 'FAIL' | 'N/A'
    risk_reward: 'PASS' | 'FAIL'
    multi_timeframe?: 'PASS' | 'FAIL'
  }
  supporting_evidence: string[]
  contradicting_evidence: string[]
  invalidation_conditions: string[]
  quality_score: number
  quality_factors: string[]
  reasoning?: string | null
  llm_provider?: string | null
  generated_at: string
}

export interface NoValidSetupResponse {
  status: 'NO_VALID_SETUP'
  symbol: string
  timeframe: string
  reason_code: string
}

export type TradeSetupResult = ValidSetupReport | NoValidSetupResponse

export type ChartAnnotationCategory = 'TREND' | 'LEVELS' | 'PATTERNS' | 'SETUP'

export interface ChartCoordPoint {
  time: number
  price: number
}

export interface ChartAnnotationItem {
  id: string
  category: ChartAnnotationCategory
  type:
    | 'TRENDLINE'
    | 'SWING_POINT'
    | 'TREND_ZONE'
    | 'CONSOLIDATION_BOX'
    | 'SUPPORT_ZONE'
    | 'RESISTANCE_ZONE'
    | 'PATTERN'
    | 'SETUP_LEVEL'
    | 'RISK_REWARD_ZONE'
  label: string
  status: 'DEVELOPING' | 'CONFIRMED' | 'INVALIDATED' | 'REJECTED' | 'INFO'
  color: string
  side?: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | null
  start?: ChartCoordPoint | null
  end?: ChartCoordPoint | null
  start_time?: number | null
  end_time?: number | null
  price?: number | null
  price_low?: number | null
  price_high?: number | null
  timeframe?: string | null
  interactions?: number | null
  is_major?: boolean | null
  explanation: string
}

export interface ChartFormationSummary {
  id: string
  name: string
  status: 'DEVELOPING' | 'CONFIRMED' | 'INVALIDATED' | 'REJECTED'
  side: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  price_low: number
  price_high: number
  start_time: number
  end_time: number
  explanation: string
}

export interface ChartKeyLevelSummary {
  id: string
  kind: 'SUPPORT' | 'RESISTANCE' | 'BREAKOUT'
  label: string
  price_low: number
  price_high: number
  price: number
  timeframe: string
  interactions: number
  is_major: boolean
}

export interface ChartInsightsSummary {
  trend_direction: 'BULLISH' | 'BEARISH' | 'SIDEWAYS'
  trend_strength: number
  swing_structure: 'HH_HL' | 'LH_LL' | 'RANGE' | 'MIXED'
  setup_status: 'NO_SETUP' | 'DEVELOPING' | 'CONFIRMED' | 'INVALIDATED'
  nearest_support?: number | null
  nearest_resistance?: number | null
  breakout_level?: number | null
  formations: ChartFormationSummary[]
  key_levels: ChartKeyLevelSummary[]
}

export interface ChartAnalysisPayload {
  symbol: string
  exchange: string
  timeframe: string
  analysis_status: 'COMPLETED' | 'INSUFFICIENT_DATA'
  market_structure: 'BULLISH' | 'BEARISH' | 'SIDEWAYS'
  setup_status: 'NO_SETUP' | 'DEVELOPING' | 'CONFIRMED' | 'INVALIDATED'
  data_status: DataFreshnessType
  generated_at: string
  insights?: ChartInsightsSummary | null
  annotations: ChartAnnotationItem[]
}

export interface AnalysisResponse {
  symbol: string
  asset_name: string
  asset_type: 'crypto' | 'equity' | 'index'
  timeframe: string
  timestamp: string
  fetched_at?: string
  data_source?: string
  data_status: DataFreshnessType
  market_status: MarketStatusType
  validation: DataValidationResult
  indicators: IndicatorSnapshot
  candles: CandleBar[]
  agents: AgentResult[]
  conflict: ConflictAnalysis
  historical: HistoricalSummary
  report: IntelligenceReport
  multi_timeframe?: MultiTimeframeAlignment | null
  news_reality?: NewsRealityResult | null
  trade_setup?: TradeSetupResult | null
  chart_analysis?: ChartAnalysisPayload | null
}

export interface BacktestResponse {
  symbol: string
  timeframe: string
  bars_tested: number
  starting_balance: number
  ending_balance: number
  return_percent: number
  total_trades: number
  wins: number
  losses: number
  win_rate: number
  fees_paid: number
}

export interface InstrumentItem {
  symbol: string
  short_symbol: string
  name: string
  exchange: string
  segment: string
  sector: string
  is_nifty50: boolean
}

export interface InstrumentListResponse {
  items: InstrumentItem[]
  total: number
  page: number
  page_size: number
  sectors: string[]
}

export interface MarketQuote {
  symbol: string
  short_symbol: string
  company_name: string
  exchange: string
  sector: string
  ltp: number
  change: number
  change_pct: number
  open: number
  high: number
  low: number
  prev_close: number
  volume: number
  turnover: number | null
  last_updated: string
  timestamp_unix: number
  data_status: DataFreshnessType
  market_status: MarketStatusType
  source: string
}

export interface MarketBreadth {
  advancing: number
  declining: number
  unchanged: number
  total_tracked: number
  universe_label: string
}

export interface MarketIndicesResponse {
  indices: MarketQuote[]
  breadth: MarketBreadth
  market_status: MarketStatusType
  data_status: DataFreshnessType
  last_updated: string
  timezone: string
  source: string
}

export interface QuotesListResponse {
  quotes: MarketQuote[]
  total: number
  page: number
  page_size: number
  market_status: MarketStatusType
  data_status: DataFreshnessType
  last_updated: string
}

export interface MoversResponse {
  type: 'gainers' | 'losers' | 'active'
  items: MarketQuote[]
  universe_count: number
  market_status: MarketStatusType
  data_status: DataFreshnessType
  last_updated: string
}

export interface CandlesResponse {
  symbol: string
  short_symbol: string
  asset_name: string
  exchange: string
  interval: string
  range: string
  timezone: string
  data_status: DataFreshnessType
  market_status: MarketStatusType
  last_updated: string
  source: string
  prev_close: number | null
  ltp: number | null
  change: number | null
  change_pct: number | null
  notice: string | null
  warnings: string[]
  candles: CandleBar[]
  indicators: IndicatorSnapshot | null
}

export interface MTFTimeframeRow {
  timeframe: string
  label: string
  trend: 'Bullish' | 'Bearish' | 'Neutral' | 'Unavailable'
  momentum: 'Strong' | 'Weak' | 'Neutral' | 'Unavailable'
  signal: string
  rsi14: number | null
  price: number | null
  ema20: number | null
  ema50: number | null
  data_status: DataFreshnessType
}

export interface MarketStockAnalysisResponse {
  quote: MarketQuote | null
  analysis: AnalysisResponse
  mtf: MTFTimeframeRow[]
  notice: string | null
}

export interface HeatmapTile {
  symbol: string
  short_symbol: string
  company_name: string
  sector: string
  ltp: number
  change: number
  change_pct: number
  volume: number
  market_cap: number | null
  data_status: DataFreshnessType
}

export interface MarketHeatmapResponse {
  tiles: HeatmapTile[]
  sectors: string[]
  market_status: MarketStatusType
  data_status: DataFreshnessType
  last_updated: string
}
