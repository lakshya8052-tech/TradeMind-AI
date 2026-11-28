'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Grid, Loader2, RefreshCw } from 'lucide-react'
import { HeatmapTile, MarketHeatmapResponse } from '@/types/trademind'
import { fetchHeatmap, formatPrice, formatVolume } from '@/lib/api'
import { DataStatusBadge } from '@/components/DataStatusBadge'
import { ThemeMode, useTheme } from '@/components/ThemeProvider'

interface MarketHeatmapViewProps {
  onSelectSymbol: (symbol: string) => void
}

function getTileColor(pct: number, theme: ThemeMode): { bg: string; border: string } {
  const bullRgb = theme === 'dark' ? '34, 197, 94' : '22, 163, 74'
  const bearRgb = theme === 'dark' ? '244, 63, 94' : '225, 29, 72'
  if (pct >= 3) return { bg: `rgba(${bullRgb}, 0.28)`, border: `rgba(${bullRgb}, 0.62)` }
  if (pct >= 1.5) return { bg: `rgba(${bullRgb}, 0.19)`, border: `rgba(${bullRgb}, 0.45)` }
  if (pct > 0) return { bg: `rgba(${bullRgb}, 0.10)`, border: `rgba(${bullRgb}, 0.30)` }
  if (pct === 0) return { bg: 'var(--bg-elevated)', border: 'var(--border-subtle)' }
  if (pct > -1.5) return { bg: `rgba(${bearRgb}, 0.10)`, border: `rgba(${bearRgb}, 0.30)` }
  if (pct > -3) return { bg: `rgba(${bearRgb}, 0.19)`, border: `rgba(${bearRgb}, 0.45)` }
  return { bg: `rgba(${bearRgb}, 0.28)`, border: `rgba(${bearRgb}, 0.62)` }
}

export function MarketHeatmapView({ onSelectSymbol }: MarketHeatmapViewProps) {
  const { theme } = useTheme()
  const [data, setData] = useState<MarketHeatmapResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedSector, setSelectedSector] = useState<string>('ALL')

  const load = useCallback(async (refresh = false) => {
    setLoading(true)
    try {
      const res = await fetchHeatmap(refresh)
      setData(res)
    } catch {
      // keep existing state if transient error
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(false)
  }, [load])

  const groupedBySector = useMemo(() => {
    const map = new Map<string, HeatmapTile[]>()
    const tiles = data?.tiles || []
    tiles.forEach((t) => {
      if (selectedSector !== 'ALL' && t.sector !== selectedSector) return
      const arr = map.get(t.sector) || []
      arr.push(t)
      map.set(t.sector, arr)
    })
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length)
  }, [data, selectedSector])

  return (
    <section className="tm-panel rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2">
          <Grid className="h-4 w-4 text-[var(--accent)]" />
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              NIFTY 50 Sector Market Heatmap
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Color intensity reflects actual session % change. Click any tile to open its interactive chart.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && <DataStatusBadge status={data.data_status} />}
          <select
            value={selectedSector}
            onChange={(e) => setSelectedSector(e.target.value)}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
          >
            <option value="ALL">All Sectors ({data?.tiles.length || 0})</option>
            {(data?.sectors || []).map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => load(true)}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex h-64 items-center justify-center text-xs text-[var(--text-muted)]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-[var(--accent)]" />
          Building NIFTY 50 sector heatmap...
        </div>
      ) : groupedBySector.length === 0 ? (
        <p className="py-12 text-center text-xs text-[var(--text-muted)]">
          No heatmap tiles available.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {groupedBySector.map(([sector, tiles]) => {
            const avgPct = tiles.reduce((acc, t) => acc + t.change_pct, 0) / tiles.length
            return (
              <div key={sector} className="tm-subpanel rounded-md p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    {sector} ({tiles.length})
                  </span>
                  <span
                    className={`text-xs font-bold tabular-nums ${
                      avgPct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                    }`}
                  >
                    Avg {avgPct >= 0 ? '+' : ''}
                    {avgPct.toFixed(2)}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {tiles.map((t) => {
                    const st = getTileColor(t.change_pct, theme)
                    const isPos = t.change_pct >= 0
                    return (
                      <button
                        key={t.symbol}
                        type="button"
                        onClick={() => onSelectSymbol(t.symbol)}
                        style={{ backgroundColor: st.bg, borderColor: st.border }}
                        className="rounded border p-2 text-left transition hover:brightness-110"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-extrabold text-[var(--text-primary)]">
                            {t.short_symbol}
                          </span>
                          <span
                            className={`text-[11px] font-extrabold tabular-nums ${
                              isPos ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                            }`}
                          >
                            {isPos ? '+' : ''}
                            {t.change_pct.toFixed(2)}%
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] tabular-nums text-[var(--text-secondary)]">
                          <span>₹{formatPrice(t.ltp, t.symbol)}</span>
                          <span>V {formatVolume(t.volume)}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
