import {
  AnalysisResponse,
  BacktestResponse,
  CandlesResponse,
  ChartAnalysisPayload,
  ChartInterval,
  ChartRange,
  InstrumentItem,
  InstrumentListResponse,
  MarketFeedResponse,
  MarketHeatmapResponse,
  MarketIndicesResponse,
  MarketQuote,
  MarketStockAnalysisResponse,
  MoversResponse,
  QuotesListResponse,
  SimulateResponse,
  TradeSetupResult,
} from '@/types/trademind'

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

async function apiGet<T>(path: string, timeoutMs = 45000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE}${path}`, { signal: controller.signal })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.detail || data?.message || `Backend returned ${res.status}`)
    }
    return data as T
  } finally {
    clearTimeout(timer)
  }
}

async function apiPost<T>(path: string, body: unknown, timeoutMs = 30000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.detail || data?.message || `Backend returned ${res.status}`)
    }
    return data as T
  } finally {
    clearTimeout(timer)
  }
}

export function fetchAnalysis(
  symbol: string,
  timeframe: string,
  refresh = false
): Promise<AnalysisResponse> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  return apiGet<AnalysisResponse>(
    `/api/analyze/${encoded}?timeframe=${encodeURIComponent(timeframe)}&refresh=${refresh}`
  )
}

export function fetchMarketAnalysis(
  symbol: string,
  timeframe: ChartInterval | string,
  refresh = false
): Promise<MarketStockAnalysisResponse> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  return apiGet<MarketStockAnalysisResponse>(
    `/api/market/analysis/${encoded}?timeframe=${encodeURIComponent(timeframe)}&refresh=${refresh}`,
    90000
  )
}

export function fetchCandles(
  symbol: string,
  interval: ChartInterval,
  range: ChartRange,
  refresh = false
): Promise<CandlesResponse> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  return apiGet<CandlesResponse>(
    `/api/market/candles/${encoded}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&refresh=${refresh}`
  )
}

export function fetchMarketIndices(refresh = false): Promise<MarketIndicesResponse> {
  return apiGet<MarketIndicesResponse>(`/api/market/indices?refresh=${refresh}`, 90000)
}

export function fetchQuote(symbol: string): Promise<MarketQuote> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  return apiGet<MarketQuote>(`/api/market/quote/${encoded}`)
}

export function fetchQuotes(params: {
  symbols?: string[]
  exchange?: string
  sector?: string
  q?: string
  filter?: 'all' | 'gainers' | 'losers'
  sort_by?: 'symbol' | 'ltp' | 'change_pct' | 'volume'
  sort_dir?: 'asc' | 'desc'
  page?: number
  page_size?: number
  refresh?: boolean
}): Promise<QuotesListResponse> {
  const qs = new URLSearchParams()
  if (params.symbols && params.symbols.length > 0) {
    qs.set('symbols', params.symbols.join(','))
  }
  if (params.exchange) qs.set('exchange', params.exchange)
  if (params.sector) qs.set('sector', params.sector)
  if (params.q) qs.set('q', params.q)
  if (params.filter) qs.set('filter', params.filter)
  if (params.sort_by) qs.set('sort_by', params.sort_by)
  if (params.sort_dir) qs.set('sort_dir', params.sort_dir)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  if (params.refresh) qs.set('refresh', 'true')
  return apiGet<QuotesListResponse>(`/api/market/quotes?${qs.toString()}`, 60000)
}

export function fetchMovers(
  type: 'gainers' | 'losers' | 'active',
  exchange: 'NSE' | 'BSE' = 'NSE',
  limit = 10,
  refresh = false
): Promise<MoversResponse> {
  return apiGet<MoversResponse>(
    `/api/market/movers?type=${type}&exchange=${exchange}&limit=${limit}&refresh=${refresh}`,
    60000
  )
}

export function fetchInstruments(params: {
  exchange?: string
  sector?: string
  q?: string
  page?: number
  page_size?: number
}): Promise<InstrumentListResponse> {
  const qs = new URLSearchParams()
  if (params.exchange) qs.set('exchange', params.exchange)
  if (params.sector) qs.set('sector', params.sector)
  if (params.q) qs.set('q', params.q)
  if (params.page) qs.set('page', String(params.page))
  if (params.page_size) qs.set('page_size', String(params.page_size))
  return apiGet<InstrumentListResponse>(`/api/market/instruments?${qs.toString()}`)
}

export function searchInstruments(query: string, limit = 15): Promise<InstrumentItem[]> {
  return apiGet<InstrumentItem[]>(
    `/api/market/instruments/search?q=${encodeURIComponent(query)}&limit=${limit}`
  )
}

export function importInstruments(payload: {
  format: 'json' | 'csv'
  items?: InstrumentItem[]
  csv_text?: string
  default_exchange?: string
  replace?: boolean
}): Promise<{ status: string; added: number; updated: number; total: number }> {
  return apiPost('/api/market/instruments/import', payload)
}

export function fetchBacktest(symbol: string, timeframe: string): Promise<BacktestResponse> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  return apiGet<BacktestResponse>(
    `/api/backtest/${encoded}?timeframe=${encodeURIComponent(timeframe)}`
  )
}

export function fetchHeatmap(refresh = false): Promise<MarketHeatmapResponse> {
  return apiGet<MarketHeatmapResponse>(`/api/market/heatmap?refresh=${refresh}`, 90000)
}

export function simulatePrice(
  symbol: string,
  timeframe: string,
  hypotheticalPrice: number
): Promise<SimulateResponse> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  return apiPost<SimulateResponse>(`/api/simulate/${encoded}`, {
    timeframe,
    hypothetical_price: hypotheticalPrice,
  })
}

export function fetchGlobalMarketFeed(
  category: 'all' | 'crypto' | 'stocks' | 'macro' | 'mega_caps' = 'all'
): Promise<MarketFeedResponse> {
  return apiGet<MarketFeedResponse>(`/api/market-feed?category=${encodeURIComponent(category)}`, 20000)
}

export function fetchSetupAgent(
  symbol: string,
  timeframe = '15m',
  minRr = 2.0,
  refresh = false
): Promise<TradeSetupResult> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  return apiGet<TradeSetupResult>(
    `/api/setup-agent/${encoded}?timeframe=${encodeURIComponent(timeframe)}&min_rr=${minRr}&refresh=${refresh}`,
    45000
  )
}

export function fetchChartAnalysis(
  symbol: string,
  interval: ChartInterval | string,
  range?: ChartRange | string,
  refresh = false
): Promise<ChartAnalysisPayload> {
  const encoded = encodeURIComponent(symbol.trim().toUpperCase())
  const rParam = range ? `&range=${encodeURIComponent(range)}` : ''
  return apiGet<ChartAnalysisPayload>(
    `/api/chart-analysis/${encoded}?timeframe=${encodeURIComponent(interval)}${rParam}&refresh=${refresh}`,
    45000
  )
}

export function fetchWorkspaceState(): Promise<Record<string, unknown>> {
  return apiGet<Record<string, unknown>>('/api/market/workspace/state', 10000)
}

export async function saveWorkspaceState(payload: Record<string, unknown>): Promise<void> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    await fetch(`${API_BASE}/api/market/workspace/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
  } catch {
    // non-fatal if backend offline; localStorage remains primary immediate store
  } finally {
    clearTimeout(timer)
  }
}

export function formatPrice(value: number | null | undefined, symbol?: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const useIndianLocale =
    !symbol || symbol.endsWith('.NS') || symbol.endsWith('.BO') || symbol.startsWith('^')
  return value.toLocaleString(useIndianLocale ? 'en-IN' : 'en-US', {
    minimumFractionDigits: value < 10 ? 4 : 2,
    maximumFractionDigits: value < 10 ? 4 : 2,
  })
}

export function formatVolume(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return '—'
  if (value >= 1e7) return `${(value / 1e7).toFixed(2)} Cr`
  if (value >= 1e5) return `${(value / 1e5).toFixed(2)} L`
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)} K`
  return value.toLocaleString('en-IN')
}
