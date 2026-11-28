'use client'

import { Activity, Clock, TrendingDown, TrendingUp } from 'lucide-react'
import { MarketIndicesResponse } from '@/types/trademind'
import { formatPrice } from '@/lib/api'
import { DataStatusBadge, MarketStatusBadge } from '@/components/DataStatusBadge'

interface MarketOverviewHeaderProps {
  overview: MarketIndicesResponse | null
  loading: boolean
  onSelectSymbol: (symbol: string) => void
}

const KEY_INDEX_SYMBOLS = ['^NSEI', '^NSEBANK', '^BSESN', '^INDIAVIX']

export function MarketOverviewHeader({
  overview,
  loading,
  onSelectSymbol,
}: MarketOverviewHeaderProps) {
  const keyIndices = (overview?.indices || []).filter((idx) =>
    KEY_INDEX_SYMBOLS.includes(idx.symbol)
  )
  const breadth = overview?.breadth
  const totalBreadth = breadth
    ? Math.max(1, breadth.advancing + breadth.declining + breadth.unchanged)
    : 1
  const advPct = breadth ? (breadth.advancing / totalBreadth) * 100 : 50
  const decPct = breadth ? (breadth.declining / totalBreadth) * 100 : 50

  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-colors duration-150">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          {loading && keyIndices.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
              Loading NIFTY 50, BANK NIFTY &amp; SENSEX...
            </div>
          ) : (
            keyIndices.map((idx) => {
              const isPos = idx.change_pct >= 0
              return (
                <button
                  key={idx.symbol}
                  type="button"
                  onClick={() => onSelectSymbol(idx.symbol)}
                  className="tm-subpanel flex items-center gap-2.5 rounded-md px-2.5 py-1 text-left transition hover:border-[var(--accent)]"
                >
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      {idx.short_symbol}
                    </p>
                    <p className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
                      {formatPrice(idx.ltp, idx.symbol)}
                    </p>
                  </div>
                  <div
                    className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      isPos
                        ? 'bg-[var(--bull-bg)] text-[var(--bull)]'
                        : 'bg-[var(--bear-bg)] text-[var(--bear)]'
                    }`}
                  >
                    {isPos ? (
                      <TrendingUp className="h-2.5 w-2.5" />
                    ) : (
                      <TrendingDown className="h-2.5 w-2.5" />
                    )}
                    {isPos ? '+' : ''}
                    {idx.change.toFixed(2)} ({isPos ? '+' : ''}
                    {idx.change_pct.toFixed(2)}%)
                  </div>
                </button>
              )
            })
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {breadth && (
            <div className="tm-subpanel hidden items-center gap-2 rounded-md px-2.5 py-1 lg:flex">
              <span className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                Breadth
              </span>
              <span className="text-[11px] font-bold tabular-nums text-[var(--bull)]">
                {breadth.advancing} Adv
              </span>
              <div className="flex h-1.5 w-16 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                <div className="bg-[var(--bull)]" style={{ width: `${advPct}%` }} />
                <div className="bg-[var(--bear)]" style={{ width: `${decPct}%` }} />
              </div>
              <span className="text-[11px] font-bold tabular-nums text-[var(--bear)]">
                {breadth.declining} Dec
              </span>
            </div>
          )}

          {overview && (
            <div className="flex items-center gap-2">
              <MarketStatusBadge status={overview.market_status} />
              <DataStatusBadge status={overview.data_status} />
              <span className="hidden items-center gap-1 text-[10px] tabular-nums text-[var(--text-secondary)] xl:inline-flex">
                <Clock className="h-3 w-3 text-[var(--text-muted)]" />
                {overview.last_updated}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
