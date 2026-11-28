'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  BrainCircuit,
  CandlestickChart as CandleIcon,
  Grid,
  LayoutDashboard,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Star,
} from 'lucide-react'
import {
  AppNotification,
  CandlesResponse,
  ChartAnalysisPayload,
  ChartInterval,
  ChartRange,
  ChartSettings,
  IndicatorInstance,
  MarketIndicesResponse,
  MarketQuote,
  MarketStockAnalysisResponse,
  NavSectionId,
  SavedChartLayout,
  TradeJournalEntry,
  UserWatchlist,
} from '@/types/trademind'
import {
  fetchCandles,
  fetchChartAnalysis,
  fetchMarketAnalysis,
  fetchMarketIndices,
  fetchQuotes,
  fetchWorkspaceState,
  saveWorkspaceState,
} from '@/lib/api'
import { createIndicatorInstance } from '@/lib/indicators'
import { LeftSidebar } from '@/components/LeftSidebar'
import { TopNavBar } from '@/components/TopNavBar'
import { MarketOverviewHeader } from '@/components/MarketOverviewHeader'
import { MarketExplorerView } from '@/components/MarketExplorerView'
import { MarketHeatmapView } from '@/components/MarketHeatmapView'
import { WatchlistManagerPanel } from '@/components/WatchlistManagerPanel'
import { StockOverviewCard } from '@/components/StockOverviewCard'
import { MultiTimeframeTable } from '@/components/MultiTimeframeTable'
import { StrategyCouncilPanel } from '@/components/StrategyCouncilPanel'
import { IntelligenceReportPanel } from '@/components/IntelligenceReportPanel'
import { AIWorkspaceViews } from '@/components/AIWorkspaceViews'
import { SavedChartsView, SettingsView, TradeJournalView } from '@/components/PersonalViews'
import { InstrumentImportModal } from '@/components/InstrumentImportModal'
import { GlobalMarketFeed } from '@/components/GlobalMarketFeed'
import { AdvancedChartEditor } from '@/components/chart/AdvancedChartEditor'
import { DEFAULT_CHART_SETTINGS } from '@/components/chart/ChartSettingsModal'

const DEFAULT_WATCHLISTS: UserWatchlist[] = [
  {
    id: 'wl_nifty_core',
    name: 'Core Watchlist',
    symbols: ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'SBIN.NS', '^NSEI', '^NSEBANK'],
  },
  {
    id: 'wl_it_banking',
    name: 'IT & Banks',
    symbols: ['TCS.NS', 'INFY.NS', 'HCLTECH.NS', 'ICICIBANK.NS', 'AXISBANK.NS', 'KOTAKBANK.NS'],
  },
]

const DEFAULT_RANGE_BY_INTERVAL: Record<ChartInterval, ChartRange> = {
  '1m': '1d',
  '3m': '5d',
  '5m': '5d',
  '15m': '1mo',
  '30m': '1mo',
  '1h': '3mo',
  '2h': '6mo',
  '4h': '6mo',
  '1d': '1y',
  '1wk': '5y',
  '1mo': 'max',
}

const DEFAULT_INDICATORS: IndicatorInstance[] = [
  createIndicatorInstance('ema', '#F59E0B'),
  { ...createIndicatorInstance('ema', '#38BDF8'), params: { period: 50 } },
]

export default function TradeMindPlatformPage() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('advanced-chart')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)
  const [selectedMarket, setSelectedMarket] = useState<'NSE' | 'BSE' | 'INDEX'>('NSE')

  const [selectedSymbol, setSelectedSymbol] = useState<string>('RELIANCE.NS')
  const [interval, setInterval] = useState<ChartInterval>('1d')
  const [range, setRange] = useState<ChartRange>('1y')

  // Expandable AI side panel inside Advanced Chart workspace
  const [aiDrawerOpen, setAiDrawerOpen] = useState(true)

  // Market data state
  const [overview, setOverview] = useState<MarketIndicesResponse | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [nseQuotes, setNseQuotes] = useState<MarketQuote[]>([])

  const [candleData, setCandleData] = useState<CandlesResponse | null>(null)
  const [chartLoading, setChartLoading] = useState(true)
  const [chartError, setChartError] = useState<string | null>(null)

  const [stockAnalysis, setStockAnalysis] = useState<MarketStockAnalysisResponse | null>(null)
  const [analysisLoading, setAnalysisLoading] = useState(true)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [chartAnalysis, setChartAnalysis] = useState<ChartAnalysisPayload | null>(null)
  const [chartAnalysisLoading, setChartAnalysisLoading] = useState(true)

  // Persisted Workspace State
  const [watchlists, setWatchlists] = useState<UserWatchlist[]>(DEFAULT_WATCHLISTS)
  const [activeWatchlistId, setActiveWatchlistId] = useState<string>('wl_nifty_core')
  const [savedLayouts, setSavedLayouts] = useState<SavedChartLayout[]>([])
  const [activeIndicators, setActiveIndicators] = useState<IndicatorInstance[]>(DEFAULT_INDICATORS)
  const [chartSettings, setChartSettings] = useState<ChartSettings>(DEFAULT_CHART_SETTINGS)
  const [journalEntries, setJournalEntries] = useState<TradeJournalEntry[]>([])
  const [userName, setUserName] = useState('Quant Trader')

  const [autoPoll, setAutoPoll] = useState(false)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [activeProviderLabel, setActiveProviderLabel] = useState('Checking...')
  const [notifications, setNotifications] = useState<AppNotification[]>([
    {
      id: 'init_1',
      title: 'Market Data Feed Active',
      detail: 'Connected to Yahoo Finance (yfinance) with Asia/Kolkata timezone normalization.',
      time: 'Now',
      type: 'info',
      read: false,
    },
  ])

  const pushNotification = useCallback(
    (title: string, detail: string, type: AppNotification['type'] = 'info') => {
      setNotifications((prev) => [
        {
          id: `n_${Date.now()}`,
          title,
          detail,
          time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          type,
          read: false,
        },
        ...prev.slice(0, 14),
      ])
    },
    []
  )

  // Restore persisted state from localStorage + backend
  useEffect(() => {
    try {
      const wl = localStorage.getItem('trademind_watchlists_v2')
      if (wl) {
        const parsed = JSON.parse(wl)
        if (Array.isArray(parsed) && parsed.length > 0) setWatchlists(parsed)
      }
      const lay = localStorage.getItem('trademind_layouts_v1')
      if (lay) setSavedLayouts(JSON.parse(lay))
      const inds = localStorage.getItem('trademind_indicators_v1')
      if (inds) setActiveIndicators(JSON.parse(inds))
      const sets = localStorage.getItem('trademind_chart_settings_v1')
      if (sets) {
        const parsedSets = JSON.parse(sets)
        if (parsedSets.bullColor === '#10B981') parsedSets.bullColor = null
        if (parsedSets.bearColor === '#EF4444') parsedSets.bearColor = null
        setChartSettings({ ...DEFAULT_CHART_SETTINGS, ...parsedSets })
      }
      const jr = localStorage.getItem('trademind_journal_v1')
      if (jr) setJournalEntries(JSON.parse(jr))
      const un = localStorage.getItem('trademind_username_v1')
      if (un) setUserName(un)
    } catch {
      // ignore parse failures
    }

    fetchWorkspaceState()
      .then((remote) => {
        if (Array.isArray(remote?.watchlists) && remote.watchlists.length > 0) {
          setWatchlists(remote.watchlists as UserWatchlist[])
        }
        if (Array.isArray(remote?.savedLayouts)) {
          setSavedLayouts(remote.savedLayouts as SavedChartLayout[])
        }
        if (Array.isArray(remote?.journalEntries)) {
          setJournalEntries(remote.journalEntries as TradeJournalEntry[])
        }
      })
      .catch(() => {})
  }, [])

  // Persist changes to localStorage & backend
  const persistWorkspace = useCallback((patch: Record<string, unknown>) => {
    try {
      if (patch.watchlists) localStorage.setItem('trademind_watchlists_v2', JSON.stringify(patch.watchlists))
      if (patch.savedLayouts) localStorage.setItem('trademind_layouts_v1', JSON.stringify(patch.savedLayouts))
      if (patch.activeIndicators) localStorage.setItem('trademind_indicators_v1', JSON.stringify(patch.activeIndicators))
      if (patch.chartSettings) localStorage.setItem('trademind_chart_settings_v1', JSON.stringify(patch.chartSettings))
      if (patch.journalEntries) localStorage.setItem('trademind_journal_v1', JSON.stringify(patch.journalEntries))
      if (patch.userName) localStorage.setItem('trademind_username_v1', String(patch.userName))
    } catch {
      // ignore
    }
    saveWorkspaceState(patch)
  }, [])

  // Health & LLM provider check
  useEffect(() => {
    const base = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')
    fetch(`${base}/health`)
      .then((r) => r.json())
      .then((d) => setActiveProviderLabel(d?.active_provider || 'deterministic-fallback'))
      .catch(() => setActiveProviderLabel('offline'))
  }, [])

  // Market summary + NSE quotes
  const loadMarketSummary = useCallback(async (refresh = false) => {
    setOverviewLoading(true)
    try {
      const [idxResp, nseResp] = await Promise.all([
        fetchMarketIndices(refresh),
        fetchQuotes({ exchange: 'NSE', page: 1, page_size: 100, sort_by: 'symbol', sort_dir: 'asc', refresh }),
      ])
      setOverview(idxResp)
      setNseQuotes(nseResp.quotes)
    } catch {
      // preserve prior state
    } finally {
      setOverviewLoading(false)
    }
  }, [])

  useEffect(() => {
    loadMarketSummary(false)
  }, [loadMarketSummary])

  // Candles
  const loadChartCandles = useCallback(
    async (sym: string, tf: ChartInterval, r: ChartRange, refresh = false) => {
      setChartLoading(true)
      setChartError(null)
      try {
        const res = await fetchCandles(sym, tf, r, refresh)
        setCandleData(res)
      } catch (err) {
        setChartError(err instanceof Error ? err.message : 'Failed to load OHLCV candles')
      } finally {
        setChartLoading(false)
      }
    },
    []
  )

  // AI Council + MTF
  const loadStockAnalysis = useCallback(
    async (sym: string, tf: ChartInterval, refresh = false) => {
      setAnalysisLoading(true)
      setAnalysisError(null)
      try {
        const res = await fetchMarketAnalysis(sym, tf, refresh)
        setStockAnalysis(res)
      } catch (err) {
        setAnalysisError(err instanceof Error ? err.message : 'Failed to run AI analysis')
      } finally {
        setAnalysisLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    loadChartCandles(selectedSymbol, interval, range, false)
  }, [selectedSymbol, interval, range, loadChartCandles])

  useEffect(() => {
    loadStockAnalysis(selectedSymbol, interval, false)
  }, [selectedSymbol, interval, loadStockAnalysis])

  const loadVisualChartAnalysis = useCallback(
    async (sym: string, tf: ChartInterval, rng: ChartRange, refresh = false) => {
      setChartAnalysisLoading(true)
      try {
        const res = await fetchChartAnalysis(sym, tf, rng, refresh)
        setChartAnalysis(res)
      } catch {
        // leave current or fallback to null cleanly
      } finally {
        setChartAnalysisLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    setChartAnalysis(null)
    loadVisualChartAnalysis(selectedSymbol, interval, range, false)
  }, [selectedSymbol, interval, range, loadVisualChartAnalysis])

  // Controlled polling
  useEffect(() => {
    if (!autoPoll) return
    const id = window.setInterval(() => {
      loadMarketSummary(true)
      loadChartCandles(selectedSymbol, interval, range, true)
    }, 30000)
    return () => window.clearInterval(id)
  }, [autoPoll, selectedSymbol, interval, range, loadMarketSummary, loadChartCandles])

  const handleSelectSymbol = useCallback(
    (sym: string, targetSection: NavSectionId = 'advanced-chart') => {
      const clean = sym.trim().toUpperCase()
      if (!clean) return
      setSelectedSymbol(clean)
      if (
        activeSection === 'overview' ||
        activeSection === 'explore-stocks' ||
        activeSection === 'indices' ||
        activeSection === 'heatmap' ||
        activeSection === 'saved-charts' ||
        activeSection === 'trade-journal'
      ) {
        setActiveSection(targetSection)
      }
    },
    [activeSection]
  )

  const handleIntervalChange = useCallback((newTf: ChartInterval) => {
    setInterval(newTf)
    setRange(DEFAULT_RANGE_BY_INTERVAL[newTf] || '1y')
  }, [])

  const primaryWatchlist = watchlists.find((w) => w.id === activeWatchlistId) || watchlists[0]
  const allWatchlistSymbols = useMemo(
    () => Array.from(new Set(watchlists.flatMap((w) => w.symbols))),
    [watchlists]
  )

  const toggleSymbolInWatchlist = useCallback(
    (watchlistId: string, sym: string) => {
      const next = watchlists.map((w) => {
        if (w.id !== watchlistId) return w
        const exists = w.symbols.includes(sym)
        return {
          ...w,
          symbols: exists ? w.symbols.filter((s) => s !== sym) : [sym, ...w.symbols],
        }
      })
      setWatchlists(next)
      persistWorkspace({ watchlists: next })
    },
    [watchlists, persistWorkspace]
  )

  const togglePrimaryWatchlist = useCallback(
    (sym: string) => {
      if (!primaryWatchlist) return
      toggleSymbolInWatchlist(primaryWatchlist.id, sym)
    },
    [primaryWatchlist, toggleSymbolInWatchlist]
  )

  const activeQuote = useMemo(() => {
    if (stockAnalysis?.quote && stockAnalysis.quote.symbol === selectedSymbol) {
      return stockAnalysis.quote
    }
    return (
      nseQuotes.find((q) => q.symbol === selectedSymbol) ||
      overview?.indices.find((q) => q.symbol === selectedSymbol) ||
      null
    )
  }, [stockAnalysis, nseQuotes, overview, selectedSymbol])

  const isAIView =
    activeSection === 'ai-council' ||
    activeSection === 'strategy-conflicts' ||
    activeSection === 'historical-patterns' ||
    activeSection === 'bull-bear-battle' ||
    activeSection === 'ai-reports'

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* FIXED TOP NAVIGATION */}
      <TopNavBar
        selectedMarket={selectedMarket}
        marketStatus={overview?.market_status || 'CLOSED'}
        autoPoll={autoPoll}
        userName={userName}
        notifications={notifications}
        onSelectMarket={(m) => {
          setSelectedMarket(m)
          setActiveSection(m === 'INDEX' ? 'indices' : 'explore-stocks')
        }}
        onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
        onTogglePoll={() => setAutoPoll((v) => !v)}
        onOpenMobileSidebar={() => setMobileDrawerOpen(true)}
        onOpenImportModal={() => setImportModalOpen(true)}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onNavigate={setActiveSection}
      />

      {/* MARKET OVERVIEW TICKER STRIP */}
      <MarketOverviewHeader
        overview={overview}
        loading={overviewLoading}
        onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
      />

      {/* BODY: COLLAPSIBLE LEFT SIDEBAR + MAIN WORKSPACE */}
      <div className="flex flex-1">
        <LeftSidebar
          activeSection={activeSection}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileDrawerOpen}
          userName={userName}
          activeProvider={activeProviderLabel}
          onSelectSection={setActiveSection}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />

        <main className="min-w-0 flex-1 p-3 pb-16 sm:p-4 lg:pb-6">
          {/* MAIN: OVERVIEW */}
          {activeSection === 'overview' && (
            <div className="space-y-4">
              <MarketExplorerView
                overview={overview}
                watchlist={allWatchlistSymbols}
                selectedSymbol={selectedSymbol}
                mode="all"
                initialExchange={selectedMarket}
                onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
                onToggleWatchlist={togglePrimaryWatchlist}
                onRefreshOverview={() => loadMarketSummary(true)}
              />
              <GlobalMarketFeed
                onAnalyzeTicker={(ticker) => {
                  setSelectedSymbol(ticker)
                  setActiveSection('advanced-chart')
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              />
            </div>
          )}

          {/* MAIN: EXPLORE STOCKS */}
          {activeSection === 'explore-stocks' && (
            <MarketExplorerView
              overview={overview}
              watchlist={allWatchlistSymbols}
              selectedSymbol={selectedSymbol}
              mode="stocks-only"
              initialExchange={selectedMarket === 'INDEX' ? 'NSE' : selectedMarket}
              onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
              onToggleWatchlist={togglePrimaryWatchlist}
              onRefreshOverview={() => loadMarketSummary(true)}
            />
          )}

          {/* MAIN: INDICES */}
          {activeSection === 'indices' && (
            <MarketExplorerView
              overview={overview}
              watchlist={allWatchlistSymbols}
              selectedSymbol={selectedSymbol}
              mode="indices-only"
              initialExchange="INDEX"
              onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
              onToggleWatchlist={togglePrimaryWatchlist}
              onRefreshOverview={() => loadMarketSummary(true)}
            />
          )}

          {/* MAIN: MARKET WATCH (Watchlist + Live Chart) */}
          {activeSection === 'market-watch' && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div className="xl:col-span-4">
                <WatchlistManagerPanel
                  watchlists={watchlists}
                  activeWatchlistId={activeWatchlistId}
                  selectedSymbol={selectedSymbol}
                  compact
                  onSelectWatchlist={setActiveWatchlistId}
                  onCreateWatchlist={(name) => {
                    const wl = { id: `wl_${Date.now()}`, name, symbols: ['RELIANCE.NS', 'TCS.NS'] }
                    const next = [...watchlists, wl]
                    setWatchlists(next)
                    setActiveWatchlistId(wl.id)
                    persistWorkspace({ watchlists: next })
                  }}
                  onDeleteWatchlist={(id) => {
                    const next = watchlists.filter((w) => w.id !== id)
                    setWatchlists(next)
                    if (activeWatchlistId === id && next[0]) setActiveWatchlistId(next[0].id)
                    persistWorkspace({ watchlists: next })
                  }}
                  onToggleSymbolInWatchlist={toggleSymbolInWatchlist}
                  onSelectSymbol={(sym) => setSelectedSymbol(sym)}
                />
              </div>
              <div className="space-y-4 xl:col-span-8">
                <StockOverviewCard
                  symbol={selectedSymbol}
                  quote={activeQuote}
                  candleData={candleData}
                  analysis={stockAnalysis?.analysis || null}
                  isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                  onToggleWatchlist={togglePrimaryWatchlist}
                />
                <AdvancedChartEditor
                  symbol={selectedSymbol}
                  candleData={candleData}
                  interval={interval}
                  range={range}
                  loading={chartLoading}
                  error={chartError}
                  isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                  invalidationPrice={stockAnalysis?.analysis?.conflict.invalidation_price}
                  resistancePrice={stockAnalysis?.analysis?.indicators.recent_swing_high}
                  savedLayouts={savedLayouts}
                  activeIndicators={activeIndicators}
                  chartSettings={chartSettings}
                  onChangeIndicators={(next) => {
                    setActiveIndicators(next)
                    persistWorkspace({ activeIndicators: next })
                  }}
                  onChangeSettings={(next) => {
                    setChartSettings(next)
                    persistWorkspace({ chartSettings: next })
                  }}
                  onIntervalChange={handleIntervalChange}
                  onRangeChange={setRange}
                  onRefresh={() => loadChartCandles(selectedSymbol, interval, range, true)}
                  onToggleWatchlist={togglePrimaryWatchlist}
                  onSaveLayout={(lay) => {
                    const next = [lay, ...savedLayouts]
                    setSavedLayouts(next)
                    persistWorkspace({ savedLayouts: next })
                    pushNotification('Layout Saved', `Saved chart layout "${lay.name}"`, 'success')
                  }}
                  onLoadLayout={(lay) => {
                    setSelectedSymbol(lay.symbol)
                    setInterval(lay.interval)
                    setRange(lay.range)
                    setActiveIndicators(lay.indicators)
                    setChartSettings(lay.settings)
                  }}
                />
              </div>
            </div>
          )}

          {/* TRADING: ADVANCED CHART WORKSPACE */}
          {activeSection === 'advanced-chart' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StockOverviewCard
                  symbol={selectedSymbol}
                  quote={activeQuote}
                  candleData={candleData}
                  analysis={stockAnalysis?.analysis || null}
                  isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                  onToggleWatchlist={togglePrimaryWatchlist}
                />
              </div>

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setAiDrawerOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  {aiDrawerOpen ? (
                    <>
                      <PanelRightClose className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Collapse AI Panel
                    </>
                  ) : (
                    <>
                      <PanelRightOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Expand AI Panel
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className={aiDrawerOpen ? 'space-y-4 xl:col-span-8' : 'space-y-4 xl:col-span-12'}>
                  <AdvancedChartEditor
                    symbol={selectedSymbol}
                    candleData={candleData}
                    interval={interval}
                    range={range}
                    loading={chartLoading}
                    error={chartError}
                    isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                    invalidationPrice={stockAnalysis?.analysis?.conflict.invalidation_price}
                    resistancePrice={stockAnalysis?.analysis?.indicators.recent_swing_high}
                    chartAnalysis={
                      chartAnalysis?.symbol === selectedSymbol
                        ? chartAnalysis
                        : stockAnalysis?.analysis?.symbol === selectedSymbol
                          ? (stockAnalysis.analysis.chart_analysis ?? null)
                          : null
                    }
                    aiAnalysisLoading={chartAnalysisLoading}
                    savedLayouts={savedLayouts}
                    activeIndicators={activeIndicators}
                    chartSettings={chartSettings}
                    onChangeIndicators={(next) => {
                      setActiveIndicators(next)
                      persistWorkspace({ activeIndicators: next })
                    }}
                    onChangeSettings={(next) => {
                      setChartSettings(next)
                      persistWorkspace({ chartSettings: next })
                    }}
                    onIntervalChange={handleIntervalChange}
                    onRangeChange={setRange}
                    onRefresh={() => loadChartCandles(selectedSymbol, interval, range, true)}
                    onRefreshAIAnalysis={() =>
                      loadVisualChartAnalysis(selectedSymbol, interval, range, true)
                    }
                    onClearAIAnnotations={() => setChartAnalysis(null)}
                    onToggleWatchlist={togglePrimaryWatchlist}
                    onSaveLayout={(lay) => {
                      const next = [lay, ...savedLayouts]
                      setSavedLayouts(next)
                      persistWorkspace({ savedLayouts: next })
                      pushNotification('Layout Saved', `Saved chart layout "${lay.name}"`, 'success')
                    }}
                    onLoadLayout={(lay) => {
                      setSelectedSymbol(lay.symbol)
                      setInterval(lay.interval)
                      setRange(lay.range)
                      setActiveIndicators(lay.indicators)
                      setChartSettings(lay.settings)
                    }}
                  />

                  {stockAnalysis?.mtf && (
                    <MultiTimeframeTable
                      rows={stockAnalysis.mtf}
                      symbol={selectedSymbol}
                      activeTimeframe={interval}
                      onSelectTimeframe={(tf) => handleIntervalChange(tf as ChartInterval)}
                    />
                  )}
                </div>

                {aiDrawerOpen && (
                  <div className="space-y-4 xl:col-span-4">
                    {analysisError && (
                      <div className="rounded border border-[var(--bear)]/30 bg-[var(--bear-bg)] px-3 py-2 text-xs text-[var(--bear)]">
                        {analysisError}
                      </div>
                    )}
                    {analysisLoading && !stockAnalysis ? (
                      <div className="tm-panel flex h-80 flex-col items-center justify-center rounded-lg p-6 text-center">
                        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
                        <p className="mt-2 text-xs font-bold text-[var(--text-primary)]">
                          Analyzing {selectedSymbol} ({interval})...
                        </p>
                      </div>
                    ) : (
                      stockAnalysis?.analysis && (
                        <div className={`space-y-4 ${analysisLoading ? 'opacity-65' : ''}`}>
                          <StrategyCouncilPanel
                            agents={stockAnalysis.analysis.agents}
                            conflict={stockAnalysis.analysis.conflict}
                            symbol={stockAnalysis.analysis.symbol}
                            timeframe={stockAnalysis.analysis.timeframe}
                            currentPrice={stockAnalysis.analysis.indicators.price}
                            multiTimeframe={stockAnalysis.analysis.multi_timeframe}
                            tradeSetup={stockAnalysis.analysis.trade_setup}
                          />
                          <IntelligenceReportPanel
                            report={stockAnalysis.analysis.report}
                            conflict={stockAnalysis.analysis.conflict}
                            historical={stockAnalysis.analysis.historical}
                            symbol={stockAnalysis.analysis.symbol}
                            currentPrice={stockAnalysis.analysis.indicators.price}
                            newsReality={stockAnalysis.analysis.news_reality}
                          />
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              <GlobalMarketFeed
                onAnalyzeTicker={(ticker) => {
                  setSelectedSymbol(ticker)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              />
            </div>
          )}

          {/* TRADING: TECHNICAL ANALYSIS */}
          {activeSection === 'technical-analysis' && (
            <div className="space-y-4">
              <StockOverviewCard
                symbol={selectedSymbol}
                quote={activeQuote}
                candleData={candleData}
                analysis={stockAnalysis?.analysis || null}
                isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                onToggleWatchlist={togglePrimaryWatchlist}
              />
              <AdvancedChartEditor
                symbol={selectedSymbol}
                candleData={candleData}
                interval={interval}
                range={range}
                loading={chartLoading}
                error={chartError}
                isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                invalidationPrice={stockAnalysis?.analysis?.conflict.invalidation_price}
                resistancePrice={stockAnalysis?.analysis?.indicators.recent_swing_high}
                chartAnalysis={
                  chartAnalysis?.symbol === selectedSymbol
                    ? chartAnalysis
                    : stockAnalysis?.analysis?.symbol === selectedSymbol
                      ? (stockAnalysis.analysis.chart_analysis ?? null)
                      : null
                }
                aiAnalysisLoading={chartAnalysisLoading}
                savedLayouts={savedLayouts}
                activeIndicators={activeIndicators}
                chartSettings={chartSettings}
                onChangeIndicators={(next) => {
                  setActiveIndicators(next)
                  persistWorkspace({ activeIndicators: next })
                }}
                onChangeSettings={(next) => {
                  setChartSettings(next)
                  persistWorkspace({ chartSettings: next })
                }}
                onIntervalChange={handleIntervalChange}
                onRangeChange={setRange}
                onRefresh={() => loadChartCandles(selectedSymbol, interval, range, true)}
                onRefreshAIAnalysis={() =>
                  loadVisualChartAnalysis(selectedSymbol, interval, range, true)
                }
                onClearAIAnnotations={() => setChartAnalysis(null)}
                onToggleWatchlist={togglePrimaryWatchlist}
                onSaveLayout={(lay) => {
                  const next = [lay, ...savedLayouts]
                  setSavedLayouts(next)
                  persistWorkspace({ savedLayouts: next })
                }}
                onLoadLayout={(lay) => {
                  setSelectedSymbol(lay.symbol)
                  setInterval(lay.interval)
                  setRange(lay.range)
                  setActiveIndicators(lay.indicators)
                  setChartSettings(lay.settings)
                }}
              />
              {stockAnalysis?.mtf && (
                <MultiTimeframeTable
                  rows={stockAnalysis.mtf}
                  symbol={selectedSymbol}
                  activeTimeframe={interval}
                  onSelectTimeframe={(tf) => handleIntervalChange(tf as ChartInterval)}
                />
              )}
            </div>
          )}

          {/* TRADING: MULTI-TIMEFRAME ANALYSIS */}
          {activeSection === 'mtf-analysis' && (
            <div className="space-y-4">
              <StockOverviewCard
                symbol={selectedSymbol}
                quote={activeQuote}
                candleData={candleData}
                analysis={stockAnalysis?.analysis || null}
                isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                onToggleWatchlist={togglePrimaryWatchlist}
              />
              {stockAnalysis?.mtf ? (
                <MultiTimeframeTable
                  rows={stockAnalysis.mtf}
                  symbol={selectedSymbol}
                  activeTimeframe={interval}
                  onSelectTimeframe={(tf) => {
                    handleIntervalChange(tf as ChartInterval)
                    setActiveSection('advanced-chart')
                  }}
                />
              ) : (
                <div className="tm-panel flex h-48 items-center justify-center rounded-lg text-xs text-[var(--text-muted)]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
                  Computing Multi-Timeframe Analysis...
                </div>
              )}
            </div>
          )}

          {/* TRADING: MARKET HEATMAP */}
          {activeSection === 'heatmap' && (
            <MarketHeatmapView
              onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
            />
          )}

          {/* AI INTELLIGENCE SECTIONS */}
          {isAIView && (
            <div className="space-y-4">
              <StockOverviewCard
                symbol={selectedSymbol}
                quote={activeQuote}
                candleData={candleData}
                analysis={stockAnalysis?.analysis || null}
                isStarred={allWatchlistSymbols.includes(selectedSymbol)}
                onToggleWatchlist={togglePrimaryWatchlist}
              />
              {analysisLoading && !stockAnalysis ? (
                <div className="tm-panel flex h-64 items-center justify-center rounded-lg text-xs text-[var(--text-muted)]">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin text-[var(--accent)]" />
                  Running AI Strategy Council for {selectedSymbol} ({interval})...
                </div>
              ) : stockAnalysis?.analysis ? (
                <AIWorkspaceViews
                  section={activeSection}
                  analysis={stockAnalysis.analysis}
                />
              ) : (
                <div className="tm-panel rounded-lg p-6 text-center text-xs text-[var(--bear)]">
                  {analysisError || 'AI analysis unavailable.'}
                </div>
              )}
            </div>
          )}

          {/* PERSONAL: MY WATCHLISTS */}
          {activeSection === 'my-watchlists' && (
            <WatchlistManagerPanel
              watchlists={watchlists}
              activeWatchlistId={activeWatchlistId}
              selectedSymbol={selectedSymbol}
              onSelectWatchlist={setActiveWatchlistId}
              onCreateWatchlist={(name) => {
                const wl = { id: `wl_${Date.now()}`, name, symbols: ['RELIANCE.NS', 'TCS.NS'] }
                const next = [...watchlists, wl]
                setWatchlists(next)
                setActiveWatchlistId(wl.id)
                persistWorkspace({ watchlists: next })
              }}
              onDeleteWatchlist={(id) => {
                const next = watchlists.filter((w) => w.id !== id)
                setWatchlists(next)
                if (activeWatchlistId === id && next[0]) setActiveWatchlistId(next[0].id)
                persistWorkspace({ watchlists: next })
              }}
              onToggleSymbolInWatchlist={toggleSymbolInWatchlist}
              onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
            />
          )}

          {/* PERSONAL: SAVED CHARTS */}
          {activeSection === 'saved-charts' && (
            <SavedChartsView
              layouts={savedLayouts}
              onLoadLayout={(lay) => {
                setSelectedSymbol(lay.symbol)
                setInterval(lay.interval)
                setRange(lay.range)
                setActiveIndicators(lay.indicators)
                setChartSettings(lay.settings)
                setActiveSection('advanced-chart')
              }}
              onDeleteLayout={(id) => {
                const next = savedLayouts.filter((l) => l.id !== id)
                setSavedLayouts(next)
                persistWorkspace({ savedLayouts: next })
              }}
            />
          )}

          {/* PERSONAL: TRADE JOURNAL */}
          {activeSection === 'trade-journal' && (
            <TradeJournalView
              entries={journalEntries}
              selectedSymbol={selectedSymbol}
              currentPrice={activeQuote?.ltp ?? candleData?.ltp ?? null}
              onAddEntry={(entry) => {
                const next = [entry, ...journalEntries]
                setJournalEntries(next)
                persistWorkspace({ journalEntries: next })
              }}
              onDeleteEntry={(id) => {
                const next = journalEntries.filter((e) => e.id !== id)
                setJournalEntries(next)
                persistWorkspace({ journalEntries: next })
              }}
              onSelectSymbol={(sym) => handleSelectSymbol(sym, 'advanced-chart')}
            />
          )}

          {/* PERSONAL: SETTINGS */}
          {activeSection === 'settings' && (
            <SettingsView
              userName={userName}
              autoPoll={autoPoll}
              onChangeUserName={(name) => {
                setUserName(name)
                persistWorkspace({ userName: name })
              }}
              onTogglePoll={() => setAutoPoll((v) => !v)}
              onOpenImportModal={() => setImportModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 lg:hidden">
        {[
          { id: 'overview' as const, label: 'Overview', icon: LayoutDashboard },
          { id: 'advanced-chart' as const, label: 'Chart', icon: CandleIcon },
          { id: 'market-watch' as const, label: 'Watch', icon: Star },
          { id: 'heatmap' as const, label: 'Heatmap', icon: Grid },
          { id: 'ai-council' as const, label: 'AI', icon: BrainCircuit },
        ].map((item) => {
          const Icon = item.icon
          const active = activeSection === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>

      <InstrumentImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={() => {
          loadMarketSummary(true)
          pushNotification('Instruments Updated', 'Indian Instrument Master refreshed.', 'success')
        }}
      />
    </div>
  )
}
