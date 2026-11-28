'use client'

import { useMemo, useState } from 'react'
import { Loader2, Search, Star } from 'lucide-react'
import { MarketQuote } from '@/types/trademind'
import { formatPrice, formatVolume } from '@/lib/api'

interface WatchlistSidebarProps {
  quotes: MarketQuote[]
  indices: MarketQuote[]
  watchlist: string[]
  selectedSymbol: string
  loading: boolean
  onSelectSymbol: (symbol: string) => void
  onToggleWatchlist: (symbol: string) => void
}

export function WatchlistSidebar({
  quotes,
  indices,
  watchlist,
  selectedSymbol,
  loading,
  onSelectSymbol,
  onToggleWatchlist,
}: WatchlistSidebarProps) {
  const [tab, setTab] = useState<'watchlist' | 'nse' | 'indices'>('nse')
  const [filterText, setFilterText] = useState('')

  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist])

  const combinedPool = useMemo(() => {
    const map = new Map<string, MarketQuote>()
    indices.forEach((q) => map.set(q.symbol, q))
    quotes.forEach((q) => map.set(q.symbol, q))
    return map
  }, [indices, quotes])

  const displayedRows = useMemo(() => {
    let base: MarketQuote[] = []
    if (tab === 'watchlist') {
      base = watchlist
        .map((sym) => combinedPool.get(sym))
        .filter((x): x is MarketQuote => Boolean(x))
    } else if (tab === 'indices') {
      base = indices
    } else {
      base = quotes
    }

    const q = filterText.trim().toLowerCase()
    if (!q) return base
    return base.filter(
      (item) =>
        item.short_symbol.toLowerCase().includes(q) ||
        item.symbol.toLowerCase().includes(q) ||
        item.company_name.toLowerCase().includes(q)
    )
  }, [tab, watchlist, combinedPool, indices, quotes, filterText])

  return (
    <aside className="tm-panel flex h-full flex-col rounded-lg">
      {/* Header + Tabs */}
      <div className="border-b border-[var(--border-subtle)] p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Market Watch
          </h3>
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />}
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
          <button
            type="button"
            onClick={() => setTab('nse')}
            className={`rounded py-1 text-[11px] font-bold transition ${
              tab === 'nse'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            NSE ({quotes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('watchlist')}
            className={`rounded py-1 text-[11px] font-bold transition ${
              tab === 'watchlist'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            ★ Saved ({watchlist.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('indices')}
            className={`rounded py-1 text-[11px] font-bold transition ${
              tab === 'indices'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Indices ({indices.length})
          </button>
        </div>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter symbol or name..."
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Compact Scrollable List */}
      <div className="max-h-[680px] flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
        {displayedRows.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--text-muted)]">
            {tab === 'watchlist'
              ? 'No stocks in your watchlist yet. Click ★ on any stock to pin it here.'
              : loading
                ? 'Loading market quotes...'
                : 'No matching instruments found.'}
          </div>
        ) : (
          displayedRows.map((item) => {
            const isSelected = item.symbol === selectedSymbol
            const isPos = item.change_pct >= 0
            const isStarred = watchlistSet.has(item.symbol)

            return (
              <div
                key={item.symbol}
                onClick={() => onSelectSymbol(item.symbol)}
                className={`group flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 transition ${
                  isSelected
                    ? 'border-l-2 border-l-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleWatchlist(item.symbol)
                      }}
                      title={isStarred ? 'Remove from watchlist' : 'Add to watchlist'}
                      className="text-[var(--text-muted)] transition hover:text-[var(--accent)]"
                    >
                      <Star
                        className={`h-3 w-3 ${isStarred ? 'fill-[var(--accent)] text-[var(--accent)]' : ''}`}
                      />
                    </button>
                    <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                      {item.short_symbol}
                    </span>
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)]">
                      {item.exchange}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate pl-4 text-[10px] text-[var(--text-secondary)]">
                    {item.company_name}
                  </p>
                </div>

                <div className="text-right tabular-nums">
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
                  {item.volume > 0 && (
                    <p className="text-[9px] text-[var(--text-muted)]">V {formatVolume(item.volume)}</p>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}
