'use client'

import { useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Layers,
  Loader2,
  Radar,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { ChartAnalysisPayload } from '@/types/trademind'
import { formatPrice } from '@/lib/api'

interface AIChartInsightsPanelProps {
  symbol: string
  analysis: ChartAnalysisPayload | null
  loading?: boolean
  selectedAnnotationId: string | null
  onFocusAnnotation: (target: {
    id: string
    startTime?: number | null
    endTime?: number | null
    price?: number | null
  }) => void
}

const SETUP_STATUS_LABELS: Record<ChartAnalysisPayload['setup_status'], string> = {
  NO_SETUP: 'No setup',
  DEVELOPING: 'Developing setup',
  CONFIRMED: 'Confirmed setup',
  INVALIDATED: 'Invalidated setup',
}

export function AIChartInsightsPanel({
  symbol,
  analysis,
  loading = false,
  selectedAnnotationId,
  onFocusAnnotation,
}: AIChartInsightsPanelProps) {
  const [expanded, setExpanded] = useState(true)

  const insights = analysis?.symbol === symbol ? analysis.insights : null
  const status = analysis?.symbol === symbol ? analysis.setup_status : 'NO_SETUP'

  const statusBadgeClass =
    status === 'CONFIRMED'
      ? 'border-[var(--bull)]/35 bg-[var(--bull-bg)] text-[var(--bull)]'
      : status === 'DEVELOPING'
        ? 'border-[var(--warn)]/35 bg-[var(--warn-bg)] text-[var(--warn)]'
        : status === 'INVALIDATED'
          ? 'border-[var(--bear)]/35 bg-[var(--bear-bg)] text-[var(--bear)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'

  const trendBadgeClass =
    insights?.trend_direction === 'BULLISH'
      ? 'text-[var(--bull)]'
      : insights?.trend_direction === 'BEARISH'
        ? 'text-[var(--bear)]'
        : 'text-[var(--accent-secondary)]'

  return (
    <section className="tm-panel rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Radar className="h-4 w-4 text-[var(--accent)]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            AI Chart Insights
          </h3>
          {analysis && analysis.symbol === symbol && (
            <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
              {analysis.timeframe}
            </span>
          )}
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />}
        </div>

        <div className="flex items-center gap-2">
          <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass}`}>
            {SETUP_STATUS_LABELS[status]}
          </span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title={expanded ? 'Collapse AI Chart Insights' : 'Expand AI Chart Insights'}
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4">
          {!analysis || analysis.symbol !== symbol ? (
            <p className="text-xs text-[var(--text-muted)]">
              Synchronizing visual market analysis for {symbol}...
            </p>
          ) : analysis.analysis_status === 'INSUFFICIENT_DATA' || !insights ? (
            <div className="tm-subpanel flex items-center gap-2 rounded-md p-3 text-xs text-[var(--text-secondary)]">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--warn)]" />
              <span>
                Insufficient or invalid candle history on {symbol} ({analysis.timeframe}) to plot verified chart structure.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              {/* 1. Current Market Structure */}
              <div className="tm-subpanel rounded-md p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Current Market Structure
                </p>
                <div className="mt-2 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Trend Direction</span>
                    <span className={`inline-flex items-center gap-1 font-bold ${trendBadgeClass}`}>
                      {insights.trend_direction === 'BULLISH' && <TrendingUp className="h-3.5 w-3.5" />}
                      {insights.trend_direction === 'BEARISH' && <TrendingDown className="h-3.5 w-3.5" />}
                      {insights.trend_direction}
                    </span>
                  </div>
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="text-[var(--text-secondary)]">Trend Strength</span>
                    <span className="font-bold text-[var(--text-primary)]">
                      {insights.trend_strength.toFixed(0)} / 100
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${Math.min(100, Math.max(8, insights.trend_strength))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Swing Structure</span>
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
                      {insights.swing_structure.replace('_', ' / ')}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Detected Formations (Clickable -> focus chart) */}
              <div className="tm-subpanel rounded-md p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Detected Formations ({insights.formations.length})
                </p>
                <div className="mt-2 space-y-1.5">
                  {insights.formations.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      No verified pattern formation on visible bars.
                    </p>
                  ) : (
                    insights.formations.map((f) => {
                      const isSel = selectedAnnotationId === f.id
                      const fBadge =
                        f.status === 'CONFIRMED'
                          ? 'bg-[var(--bull-bg)] text-[var(--bull)]'
                          : f.status === 'DEVELOPING'
                            ? 'bg-[var(--warn-bg)] text-[var(--warn)]'
                            : 'bg-[var(--bear-bg)] text-[var(--bear)]'
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() =>
                            onFocusAnnotation({
                              id: f.id,
                              startTime: f.start_time,
                              endTime: f.end_time,
                              price: (f.price_low + f.price_high) / 2,
                            })
                          }
                          className={`flex w-full items-start justify-between gap-2 rounded border px-2.5 py-1.5 text-left transition ${
                            isSel
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="flex items-center gap-1 truncate text-[11px] font-bold text-[var(--text-primary)]">
                              <Crosshair className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                              <span className="truncate">{f.name}</span>
                            </p>
                            <p className="mt-0.5 text-[10px] tabular-nums text-[var(--text-muted)]">
                              Zone: {formatPrice(f.price_low, symbol)} – {formatPrice(f.price_high, symbol)}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${fBadge}`}>
                            {f.status}
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>

              {/* 3. Key Levels (Clickable -> focus chart) */}
              <div className="tm-subpanel rounded-md p-3">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <Layers className="h-3 w-3" />
                  Key Levels ({insights.key_levels.length})
                </p>
                <div className="mt-2 space-y-1.5 tabular-nums">
                  {insights.key_levels.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">No clustered levels detected.</p>
                  ) : (
                    insights.key_levels.map((lvl) => {
                      const isSel = selectedAnnotationId === lvl.id
                      const col =
                        lvl.kind === 'SUPPORT'
                          ? 'text-[var(--bull)]'
                          : lvl.kind === 'RESISTANCE'
                            ? 'text-[var(--bear)]'
                            : 'text-[var(--accent)]'
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() =>
                            onFocusAnnotation({
                              id: lvl.id,
                              price: lvl.price,
                            })
                          }
                          className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-left transition ${
                            isSel
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className={`truncate text-[11px] font-bold ${col}`}>{lvl.kind}</p>
                            <p className="truncate text-[10px] text-[var(--text-muted)]">
                              {lvl.timeframe} · {lvl.interactions} touches
                              {lvl.is_major ? ' · Major' : ' · Minor'}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              {formatPrice(lvl.price, symbol)}
                            </p>
                            {Math.abs(lvl.price_high - lvl.price_low) > 0.01 && (
                              <p className="text-[9px] text-[var(--text-muted)]">
                                {formatPrice(lvl.price_low, symbol)}–{formatPrice(lvl.price_high, symbol)}
                              </p>
                            )}
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
