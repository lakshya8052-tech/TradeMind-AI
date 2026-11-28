'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  ArrowDownUp,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import {
  MarketIndicesResponse,
  MarketQuote,
  MoversResponse,
  QuotesListResponse,
} from '@/types/trademind'
import { fetchMovers, fetchQuotes, formatPrice, formatVolume } from '@/lib/api'
import { DataStatusBadge } from '@/components/DataStatusBadge'

interface MarketExplorerViewProps {
  overview: MarketIndicesResponse | null
  watchlist: string[]
  selectedSymbol?: string
  mode?: 'all' | 'indices-only' | 'stocks-only'
  initialExchange?: 'NSE' | 'BSE' | 'INDEX' | 'ALL'
  onSelectSymbol: (symbol: string) => void
  onToggleWatchlist: (symbol: string) => void
  onRefreshOverview: () => void
}

export function MarketExplorerView({
  overview,
  watchlist,
  selectedSymbol,
  mode = 'all',
  initialExchange = 'NSE',
  onSelectSymbol,
  onToggleWatchlist,
  onRefreshOverview,
}: MarketExplorerViewProps) {
  const [gainers, setGainers] = useState<MoversResponse | null>(null)
  const [losers, setLosers] = useState<MoversResponse | null>(null)
  const [active, setActive] = useState<MoversResponse | null>(null)
  const [moversLoading, setMoversLoading] = useState(true)

  const [quotesResp, setQuotesResp] = useState<QuotesListResponse | null>(null)
  const [quotesLoading, setQuotesLoading] = useState(true)
  const [exchange, setExchange] = useState<'NSE' | 'BSE' | 'INDEX' | 'ALL'>(initialExchange)
  const [filterType, setFilterType] = useState<'all' | 'gainers' | 'losers'>('all')
  const [sortBy, setSortBy] = useState<'symbol' | 'ltp' | 'change_pct' | 'volume'>('volume')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [searchQ, setSearchQ] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 20

  useEffect(() => {
    setExchange(initialExchange)
    setPage(1)
  }, [initialExchange])

  const watchlistSet = new Set(watchlist)

  const loadMovers = useCallback(async (refresh = false) => {
    setMoversLoading(true)
    try {
      const [g, l, a] = await Promise.all([
        fetchMovers('gainers', 'NSE', 6, refresh),
        fetchMovers('losers', 'NSE', 6, refresh),
        fetchMovers('active', 'NSE', 6, refresh),
      ])
      setGainers(g)
      setLosers(l)
      setActive(a)
    } catch {
      // keep previous
    } finally {
      setMoversLoading(false)
    }
  }, [])

  const loadQuotes = useCallback(
    async (refresh = false) => {
      setQuotesLoading(true)
      try {
        const res = await fetchQuotes({
          exchange,
          filter: filterType,
          sort_by: sortBy,
          sort_dir: sortDir,
          q: searchQ.trim() || undefined,
          page,
          page_size: pageSize,
          refresh,
        })
        setQuotesResp(res)
      } catch {
        // keep previous
      } finally {
        setQuotesLoading(false)
      }
    },
    [exchange, filterType, sortBy, sortDir, searchQ, page]
  )

  useEffect(() => {
    if (mode !== 'stocks-only') loadMovers()
  }, [loadMovers, mode])

  useEffect(() => {
    if (mode === 'indices-only') return
    const timer = setTimeout(() => {
      loadQuotes()
    }, 150)
    return () => clearTimeout(timer)
  }, [loadQuotes, mode])

  const handleSort = (col: 'symbol' | 'ltp' | 'change_pct' | 'volume') => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortBy(col)
      setSortDir(col === 'symbol' ? 'asc' : 'desc')
    }
    setPage(1)
  }

  const totalPages = quotesResp ? Math.max(1, Math.ceil(quotesResp.total / pageSize)) : 1

  const MoverCard = ({
    title,
    icon: Icon,
    accentClass,
    data,
  }: {
    title: string
    icon: typeof TrendingUp
    accentClass: string
    data: MoversResponse | null
  }) => (
    <div className="tm-panel rounded-lg p-3.5">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
        <div className="flex items-center gap-1.5">
          <Icon className={`h-4 w-4 ${accentClass}`} />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {title}
          </h3>
        </div>
        {data && <DataStatusBadge status={data.data_status} />}
      </div>

      {moversLoading && !data ? (
        <div className="flex h-36 items-center justify-center text-xs text-[var(--text-secondary)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
          Loading...
        </div>
      ) : !data || data.items.length === 0 ? (
        <p className="py-8 text-center text-xs text-[var(--text-muted)]">No movers available.</p>
      ) : (
        <div className="mt-1.5 divide-y divide-[var(--border-subtle)]">
          {data.items.map((item) => {
            const isPos = item.change_pct >= 0
            return (
              <button
                key={item.symbol}
                type="button"
                onClick={() => onSelectSymbol(item.symbol)}
                className="flex w-full items-center justify-between rounded px-1.5 py-2 text-left transition hover:bg-[var(--bg-hover)]"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {item.short_symbol}
                  </p>
                  <p className="truncate text-[10px] text-[var(--text-secondary)]">
                    {item.company_name}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {formatPrice(item.ltp, item.symbol)}
                  </p>
                  <p
                    className={`text-[11px] font-semibold ${
                      isPos ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                    }`}
                  >
                    {isPos ? '+' : ''}
                    {item.change_pct.toFixed(2)}%
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )

  return (
    <div className="space-y-4">
      {mode !== 'stocks-only' && (
        <section className="tm-panel rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Indian Market Indices &amp; Breadth
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Click any index to open its interactive chart and technical analysis
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onRefreshOverview()
                loadMovers(true)
                if (mode !== 'indices-only') loadQuotes(true)
              }}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Market
            </button>
          </div>

          {overview?.breadth && (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="tm-subpanel rounded-md p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                  Advancing
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[var(--bull)]">
                  {overview.breadth.advancing}
                </p>
              </div>
              <div className="tm-subpanel rounded-md p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                  Declining
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[var(--bear)]">
                  {overview.breadth.declining}
                </p>
              </div>
              <div className="tm-subpanel rounded-md p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                  Unchanged
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {overview.breadth.unchanged}
                </p>
              </div>
              <div className="tm-subpanel rounded-md p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                  Tracked Universe
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[var(--accent-secondary)]">
                  {overview.breadth.total_tracked} NSE
                </p>
              </div>
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {(overview?.indices || []).map((idx) => {
              const isPos = idx.change_pct >= 0
              const isSelected = idx.symbol === selectedSymbol
              return (
                <button
                  key={idx.symbol}
                  type="button"
                  onClick={() => onSelectSymbol(idx.symbol)}
                  className={`tm-subpanel rounded-md p-3 text-left transition ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'hover:border-[var(--accent)]'
                  }`}
                >
                  <p className="truncate text-[11px] font-bold text-[var(--text-secondary)]">
                    {idx.short_symbol}
                  </p>
                  <p className="mt-1 text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {formatPrice(idx.ltp, idx.symbol)}
                  </p>
                  <p
                    className={`mt-0.5 text-[11px] font-semibold tabular-nums ${
                      isPos ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                    }`}
                  >
                    {isPos ? '+' : ''}
                    {idx.change.toFixed(2)} ({isPos ? '+' : ''}
                    {idx.change_pct.toFixed(2)}%)
                  </p>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {mode === 'all' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <MoverCard
            title="Top Gainers (NSE)"
            icon={TrendingUp}
            accentClass="text-[var(--bull)]"
            data={gainers}
          />
          <MoverCard
            title="Top Losers (NSE)"
            icon={TrendingDown}
            accentClass="text-[var(--bear)]"
            data={losers}
          />
          <MoverCard
            title="Most Active Volume"
            icon={Activity}
            accentClass="text-[var(--accent)]"
            data={active}
          />
        </div>
      )}

      {mode !== 'indices-only' && (
        <section className="tm-panel rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Explore Indian Equities &amp; Market Watch
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Click any stock to open its TradingView-style chart editor and AI Strategy Council
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => {
                    setSearchQ(e.target.value)
                    setPage(1)
                  }}
                  placeholder="Search stock or symbol..."
                  className="w-48 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="flex rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
                {(['NSE', 'BSE', 'INDEX', 'ALL'] as const).map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      setExchange(ex)
                      setPage(1)
                    }}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                      exchange === ex
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {ex}
                  </button>
                ))}
              </div>

              <div className="flex rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
                {(['all', 'gainers', 'losers'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setFilterType(f)
                      setPage(1)
                    }}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                      filterType === f
                        ? f === 'gainers'
                          ? 'bg-[var(--bull-bg)] text-[var(--bull)]'
                          : f === 'losers'
                            ? 'bg-[var(--bear-bg)] text-[var(--bear)]'
                            : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                  <th className="py-2 pl-2 pr-2">★</th>
                  <th className="py-2 pr-3">
                    <button
                      type="button"
                      onClick={() => handleSort('symbol')}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      Symbol <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2 pr-3">Company</th>
                  <th className="py-2 pr-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('ltp')}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      LTP <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2 pr-3 text-right">Change</th>
                  <th className="py-2 pr-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('change_pct')}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      Change % <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2 pr-3 text-right">Open</th>
                  <th className="py-2 pr-3 text-right">High</th>
                  <th className="py-2 pr-3 text-right">Low</th>
                  <th className="py-2 pr-3 text-right">Prev Close</th>
                  <th className="py-2 pr-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('volume')}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      Volume <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2 pr-3 text-right">Turnover</th>
                  <th className="py-2 pr-2 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {quotesLoading && (!quotesResp || quotesResp.quotes.length === 0) ? (
                  <tr>
                    <td colSpan={13} className="py-10 text-center text-[var(--text-secondary)]">
                      <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-[var(--accent)]" />
                      Loading market quotes...
                    </td>
                  </tr>
                ) : !quotesResp || quotesResp.quotes.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-10 text-center text-[var(--text-muted)]">
                      No matching stocks found.
                    </td>
                  </tr>
                ) : (
                  quotesResp.quotes.map((q: MarketQuote) => {
                    const isPos = q.change_pct >= 0
                    const isStarred = watchlistSet.has(q.symbol)
                    const isSel = q.symbol === selectedSymbol
                    return (
                      <tr
                        key={q.symbol}
                        onClick={() => onSelectSymbol(q.symbol)}
                        className={`cursor-pointer transition ${
                          isSel ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <td className="py-2 pl-2 pr-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onToggleWatchlist(q.symbol)
                            }}
                            className="text-[var(--text-muted)] hover:text-[var(--accent)]"
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                isStarred
                                  ? 'fill-[var(--accent)] text-[var(--accent)]'
                                  : ''
                              }`}
                            />
                          </button>
                        </td>
                        <td className="py-2 pr-3 font-bold text-[var(--text-primary)]">
                          <span className={isSel ? 'text-[var(--accent)]' : ''}>
                            {q.short_symbol}
                          </span>
                          <span className="ml-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)]">
                            {q.exchange}
                          </span>
                        </td>
                        <td className="max-w-[190px] truncate py-2 pr-3 text-[var(--text-secondary)]">
                          {q.company_name}
                        </td>
                        <td className="py-2 pr-3 text-right font-bold text-[var(--text-primary)]">
                          {formatPrice(q.ltp, q.symbol)}
                        </td>
                        <td
                          className={`py-2 pr-3 text-right font-semibold ${
                            isPos ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                          }`}
                        >
                          {isPos ? '+' : ''}
                          {q.change.toFixed(2)}
                        </td>
                        <td
                          className={`py-2 pr-3 text-right font-bold ${
                            isPos ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                          }`}
                        >
                          {isPos ? '+' : ''}
                          {q.change_pct.toFixed(2)}%
                        </td>
                        <td className="py-2 pr-3 text-right text-[var(--text-secondary)]">
                          {formatPrice(q.open, q.symbol)}
                        </td>
                        <td className="py-2 pr-3 text-right text-[var(--bull)]">
                          {formatPrice(q.high, q.symbol)}
                        </td>
                        <td className="py-2 pr-3 text-right text-[var(--bear)]">
                          {formatPrice(q.low, q.symbol)}
                        </td>
                        <td className="py-2 pr-3 text-right text-[var(--text-muted)]">
                          {formatPrice(q.prev_close, q.symbol)}
                        </td>
                        <td className="py-2 pr-3 text-right text-[var(--text-secondary)]">
                          {formatVolume(q.volume)}
                        </td>
                        <td className="py-2 pr-3 text-right text-[var(--text-muted)]">
                          {q.turnover !== null ? formatVolume(q.turnover) : '—'}
                        </td>
                        <td className="py-2 pr-2 text-right text-[10px] text-[var(--text-muted)]">
                          {q.last_updated}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {quotesResp && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
              <span>
                Page <strong className="text-[var(--text-primary)]">{quotesResp.page}</strong> of{' '}
                <strong className="text-[var(--text-primary)]">{totalPages}</strong> (
                {quotesResp.total} instruments)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--text-primary)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--text-primary)] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
