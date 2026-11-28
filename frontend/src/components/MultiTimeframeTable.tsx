'use client'

import { Layers } from 'lucide-react'
import { MTFTimeframeRow } from '@/types/trademind'
import { formatPrice } from '@/lib/api'

interface MultiTimeframeTableProps {
  rows: MTFTimeframeRow[]
  symbol: string
  activeTimeframe: string
  onSelectTimeframe: (tf: string) => void
}

export function MultiTimeframeTable({
  rows,
  symbol,
  activeTimeframe,
  onSelectTimeframe,
}: MultiTimeframeTableProps) {
  const trendStyle = (t: MTFTimeframeRow['trend']) => {
    if (t === 'Bullish') return 'border-[var(--bull)]/30 bg-[var(--bull-bg)] text-[var(--bull)]'
    if (t === 'Bearish') return 'border-[var(--bear)]/30 bg-[var(--bear-bg)] text-[var(--bear)]'
    if (t === 'Neutral') return 'border-[var(--warn)]/30 bg-[var(--warn-bg)] text-[var(--warn)]'
    return 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
  }

  const momentumStyle = (m: MTFTimeframeRow['momentum']) => {
    if (m === 'Strong') return 'text-[var(--accent)] font-bold'
    if (m === 'Weak') return 'text-[var(--warn)] font-semibold'
    return 'text-[var(--text-secondary)]'
  }

  return (
    <section className="tm-panel rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[var(--accent-secondary)]" />
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Multi-Timeframe Deterministic Analysis
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Python-computed Trend &amp; Momentum across 6 timeframes (click a row to switch chart)
            </p>
          </div>
        </div>
      </div>

      <div className="mt-2.5 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[10px] font-bold uppercase text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Timeframe</th>
              <th className="py-2 pr-3">Trend</th>
              <th className="py-2 pr-3">Momentum</th>
              <th className="py-2 pr-3 text-right">RSI (14)</th>
              <th className="py-2 pr-3 text-right">EMA 20 / 50</th>
              <th className="py-2">Signal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {rows.map((row) => {
              const isActive = row.timeframe === activeTimeframe
              return (
                <tr
                  key={row.timeframe}
                  onClick={() => onSelectTimeframe(row.timeframe)}
                  className={`cursor-pointer transition ${
                    isActive ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <td className="py-2 pr-3 font-bold">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[11px] ${
                        isActive
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      {row.label}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${trendStyle(
                        row.trend
                      )}`}
                    >
                      {row.trend}
                    </span>
                  </td>
                  <td className={`py-2 pr-3 ${momentumStyle(row.momentum)}`}>{row.momentum}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-[var(--text-primary)]">
                    {row.rsi14 !== null ? row.rsi14.toFixed(1) : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums text-[var(--text-secondary)]">
                    {row.ema20 !== null && row.ema50 !== null
                      ? `${formatPrice(row.ema20, symbol)} / ${formatPrice(row.ema50, symbol)}`
                      : '—'}
                  </td>
                  <td className="py-2 text-[var(--text-secondary)]">{row.signal}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
