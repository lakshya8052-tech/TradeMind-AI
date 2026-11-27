'use client'

import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Loader2, RefreshCw, Search, Sparkles } from 'lucide-react'
import { fetchAnalysis } from '@/lib/api'
import { AnalysisResponse } from '@/types/trademind'
import { MarketOverviewPanel } from '@/components/MarketOverviewPanel'
import { StrategyCouncilPanel } from '@/components/StrategyCouncilPanel'
import { IntelligenceReportPanel } from '@/components/IntelligenceReportPanel'

const PRESET_TICKERS = ['BTC-USD', 'ETH-USD', 'AAPL', 'NVDA', 'NIFTYBEES.NS']

export default function HomePage() {
  const [symbol, setSymbol] = useState('BTC-USD')
  const [inputSymbol, setInputSymbol] = useState('BTC-USD')
  const [timeframe, setTimeframe] = useState<'1h' | '1d'>('1d')
  const [data, setData] = useState<AnalysisResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const runAnalysis = useCallback(
    async (targetSymbol: string, targetTimeframe: '1h' | '1d', refresh = false) => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetchAnalysis(targetSymbol, targetTimeframe, refresh)
        setData(res)
        setSymbol(res.symbol)
        setInputSymbol(res.symbol)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to analyze market')
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    runAnalysis('BTC-USD', '1d')
  }, [runAnalysis])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!inputSymbol.trim()) return
    runAnalysis(inputSymbol.trim(), timeframe)
  }

  const handlePresetClick = (preset: string) => {
    setInputSymbol(preset)
    runAnalysis(preset, timeframe)
  }

  const handleTimeframeChange = (tf: '1h' | '1d') => {
    setTimeframe(tf)
    runAnalysis(symbol, tf)
  }

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-stone-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E7E2D8] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-900 text-amber-300 shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-stone-900">
                TradeMind AI
              </h1>
              <p className="text-xs font-medium text-stone-500">
                Don&apos;t Follow the Signal. Understand the Strategy.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2.5">
            {/* Quick-Click Presets */}
            <div className="hidden items-center gap-1.5 xl:flex">
              {PRESET_TICKERS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    symbol === preset
                      ? 'bg-stone-900 text-amber-300'
                      : 'border border-[#E7E2D8] bg-[#FAF8F4] text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {/* Custom Ticker Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={inputSymbol}
                onChange={(e) => setInputSymbol(e.target.value.toUpperCase())}
                placeholder="BTC-USD, AAPL, RELIANCE.NS"
                className="w-48 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] py-2 pl-9 pr-3 text-xs font-bold uppercase text-stone-900 outline-none focus:border-amber-500 focus:bg-white sm:w-56"
              />
            </div>

            {/* Timeframe Toggle */}
            <div className="flex rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] p-0.5">
              {(['1h', '1d'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => handleTimeframeChange(tf)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition ${
                    timeframe === tf
                      ? 'bg-stone-900 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Analyze
            </button>
          </form>
        </div>

        {/* Mobile/Tablet Preset Strip */}
        <div className="mx-auto flex max-w-[1440px] gap-1.5 overflow-x-auto px-4 pb-2.5 xl:hidden">
          {PRESET_TICKERS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handlePresetClick(preset)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                symbol === preset
                  ? 'bg-stone-900 text-amber-300'
                  : 'border border-[#E7E2D8] bg-[#FAF8F4] text-stone-600'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </header>

      {/* Main 3-Panel Dashboard */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </div>
        )}

        {loading && !data && (
          <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[#E7E2D8] bg-white p-10 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-amber-600" />
            <p className="mt-3 text-sm font-bold text-stone-800">
              Running Strategy Council & Historical Pattern Matcher...
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Validating OHLCV data, evaluating 4 strategy agents, and auditing via AI Critic
            </p>
          </div>
        )}

        {data && (
          <div className={`grid grid-cols-1 gap-6 xl:grid-cols-12 ${loading ? 'opacity-65 transition-opacity' : ''}`}>
            {/* Left / Center 7 cols: Panel 01 + Panel 02 */}
            <div className="space-y-6 xl:col-span-7">
              <MarketOverviewPanel data={data} />
              <StrategyCouncilPanel agents={data.agents} conflict={data.conflict} />
            </div>

            {/* Right 5 cols: Panel 03 (AI Report + Historical Context) */}
            <div className="xl:col-span-5">
              <IntelligenceReportPanel
                report={data.report}
                conflict={data.conflict}
                historical={data.historical}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
