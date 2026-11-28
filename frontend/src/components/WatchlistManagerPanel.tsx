'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownUp,
  BookmarkPlus,
  Loader2,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react'
import { InstrumentItem, MarketQuote, UserWatchlist } from '@/types/trademind'
import { fetchQuotes, formatPrice, formatVolume, searchInstruments } from '@/lib/api'

interface WatchlistManagerPanelProps {
  watchlists: UserWatchlist[]
  activeWatchlistId: string
  selectedSymbol: string
  compact?: boolean
  onSelectWatchlist: (id: string) => void
  onCreateWatchlist: (name: string) => void
  onDeleteWatchlist: (id: string) => void
  onToggleSymbolInWatchlist: (watchlistId: string, symbol: string) => void
  onSelectSymbol: (symbol: string) => void
}

export function WatchlistManagerPanel({
  watchlists,
  activeWatchlistId,
  selectedSymbol,
  compact = false,
  onSelectWatchlist,
  onCreateWatchlist,
  onDeleteWatchlist,
  onToggleSymbolInWatchlist,
  onSelectSymbol,
}: WatchlistManagerPanelProps) {
  const activeList =
    watchlists.find((w) => w.id === activeWatchlistId) || watchlists[0]

  const [quotes, setQuotes] = useState<MarketQuote[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'gainers' | 'losers'>('all')
  const [sortBy, setSortBy] = useState<'symbol' | 'ltp' | 'change_pct' | 'volume'>('symbol')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  // Add stock search
  const [addQuery, setAddQuery] = useState('')
  const [addResults, setAddResults] = useState<InstrumentItem[]>([])
  const [newListName, setNewListName] = useState('')
  const [creatingList, setCreatingList] = useState(false)

  useEffect(() => {
    if (!activeList || activeList.symbols.length === 0) {
      setQuotes([])
      return
    }
    setLoading(true)
    fetchQuotes({ symbols: activeList.symbols, page: 1, page_size: 100 })
      .then((res) => setQuotes(res.quotes))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [activeList])

  useEffect(() => {
    const q = addQuery.trim()
    if (!q) {
      setAddResults([])
      return
    }
    const t = setTimeout(() => {
      searchInstruments(q, 8).then(setAddResults).catch(() => {})
    }, 150)
    return () => clearTimeout(t)
  }, [addQuery])

  const filteredSorted = useMemo(() => {
    let rows = [...quotes]
    if (filterMode === 'gainers') rows = rows.filter((r) => r.change_pct > 0)
    if (filterMode === 'losers') rows = rows.filter((r) => r.change_pct < 0)
    const q = search.trim().toLowerCase()
    if (q) {
      rows = rows.filter(
        (r) =>
          r.short_symbol.toLowerCase().includes(q) ||
          r.symbol.toLowerCase().includes(q) ||
          r.company_name.toLowerCase().includes(q)
      )
    }
    const mult = sortDir === 'desc' ? -1 : 1
    rows.sort((a, b) => {
      if (sortBy === 'ltp') return (a.ltp - b.ltp) * mult
      if (sortBy === 'change_pct') return (a.change_pct - b.change_pct) * mult
      if (sortBy === 'volume') return (a.volume - b.volume) * mult
      return a.short_symbol.localeCompare(b.short_symbol) * mult
    })
    return rows
  }, [quotes, filterMode, search, sortBy, sortDir])

  const toggleSort = (col: 'symbol' | 'ltp' | 'change_pct' | 'volume') => {
    if (sortBy === col) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    else {
      setSortBy(col)
      setSortDir(col === 'symbol' ? 'asc' : 'desc')
    }
  }

  return (
    <section className="tm-panel flex h-full flex-col rounded-lg p-3">
      {/* Watchlist Tabs + Create */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {watchlists.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => onSelectWatchlist(w.id)}
              className={`rounded px-2.5 py-1 text-[11px] font-bold transition ${
                w.id === activeList?.id
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {w.name} ({w.symbols.length})
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCreatingList((v) => !v)}
            title="New Watchlist"
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-[var(--text-secondary)] hover:text-[var(--accent)]"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
          </button>
        </div>

        {watchlists.length > 1 && activeList && (
          <button
            type="button"
            onClick={() => onDeleteWatchlist(activeList.id)}
            title="Delete current watchlist"
            className="text-[11px] font-semibold text-[var(--bear)] hover:underline"
          >
            Delete List
          </button>
        )}
      </div>

      {creatingList && (
        <div className="mt-2 flex gap-1.5">
          <input
            type="text"
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="New watchlist name..."
            className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (newListName.trim()) {
                onCreateWatchlist(newListName.trim())
                setNewListName('')
                setCreatingList(false)
              }
            }}
            className="rounded bg-[var(--accent)] px-3 py-1 text-xs font-bold text-[var(--accent-fg)]"
          >
            Create
          </button>
        </div>
      )}

      {/* Search & Add Stock + Filter */}
      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="relative">
          <Plus className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--accent)]" />
          <input
            type="text"
            value={addQuery}
            onChange={(e) => setAddQuery(e.target.value)}
            placeholder="Add stock to watchlist..."
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          {addResults.length > 0 && (
            <div className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-sm">
              {addResults.map((item) => {
                const exists = activeList?.symbols.includes(item.symbol)
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => {
                      if (activeList && !exists) {
                        onToggleSymbolInWatchlist(activeList.id, item.symbol)
                      }
                      setAddQuery('')
                      setAddResults([])
                    }}
                    className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--bg-hover)]"
                  >
                    <span className="font-bold text-[var(--text-primary)]">
                      {item.short_symbol}{' '}
                      <span className="font-normal text-[var(--text-muted)]">{item.name}</span>
                    </span>
                    <span className="text-[10px] font-bold text-[var(--accent)]">
                      {exists ? 'Added' : '+ Add'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter list..."
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pl-8 pr-2 text-xs text-[var(--text-primary)] outline-none"
            />
          </div>
          <div className="flex rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
            {(['all', 'gainers', 'losers'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterMode(f)}
                className={`rounded px-2 py-1 text-[10px] font-bold capitalize ${
                  filterMode === f
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Columns: Symbol, LTP, Change, Change %, Volume */}
      <div className="mt-2.5 flex-1 overflow-x-auto">
        {loading && quotes.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-xs text-[var(--text-muted)]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
            Loading watchlist quotes...
          </div>
        ) : (
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[10px] font-bold uppercase text-[var(--text-muted)]">
                <th className="py-2 pr-2">
                  <button type="button" onClick={() => toggleSort('symbol')} className="inline-flex items-center gap-1">
                    Symbol <ArrowDownUp className="h-2.5 w-2.5" />
                  </button>
                </th>
                <th className="py-2 pr-2 text-right">
                  <button type="button" onClick={() => toggleSort('ltp')} className="inline-flex items-center gap-1">
                    LTP <ArrowDownUp className="h-2.5 w-2.5" />
                  </button>
                </th>
                {!compact && <th className="py-2 pr-2 text-right">Change</th>}
                <th className="py-2 pr-2 text-right">
                  <button type="button" onClick={() => toggleSort('change_pct')} className="inline-flex items-center gap-1">
                    Chg % <ArrowDownUp className="h-2.5 w-2.5" />
                  </button>
                </th>
                <th className="py-2 pr-2 text-right">
                  <button type="button" onClick={() => toggleSort('volume')} className="inline-flex items-center gap-1">
                    Vol <ArrowDownUp className="h-2.5 w-2.5" />
                  </button>
                </th>
                <th className="py-2 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filteredSorted.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[var(--text-muted)]">
                    No matching symbols in this watchlist.
                  </td>
                </tr>
              ) : (
                filteredSorted.map((q) => {
                  const isPos = q.change_pct >= 0
                  const isSel = q.symbol === selectedSymbol
                  return (
                    <tr
                      key={q.symbol}
                      onClick={() => onSelectSymbol(q.symbol)}
                      className={`cursor-pointer transition ${
                        isSel ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-1.5">
                          <Star className="h-3 w-3 shrink-0 fill-[var(--accent)] text-[var(--accent)]" />
                          <div>
                            <p className={`font-bold ${isSel ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                              {q.short_symbol}
                            </p>
                            {!compact && (
                              <p className="max-w-[180px] truncate text-[10px] text-[var(--text-muted)]">
                                {q.company_name}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 pr-2 text-right font-bold text-[var(--text-primary)]">
                        {formatPrice(q.ltp, q.symbol)}
                      </td>
                      {!compact && (
                        <td
                          className={`py-2 pr-2 text-right font-semibold ${
                            isPos ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                          }`}
                        >
                          {isPos ? '+' : ''}
                          {q.change.toFixed(2)}
                        </td>
                      )}
                      <td
                        className={`py-2 pr-2 text-right font-bold ${
                          isPos ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {q.change_pct.toFixed(2)}%
                      </td>
                      <td className="py-2 pr-2 text-right text-[var(--text-muted)]">
                        {formatVolume(q.volume)}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (activeList) onToggleSymbolInWatchlist(activeList.id, q.symbol)
                          }}
                          title="Remove from watchlist"
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--bear)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
