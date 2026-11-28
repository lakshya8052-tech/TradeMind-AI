'use client'

import { useState } from 'react'
import {
  FlaskConical,
  Loader2,
  ShieldCheck,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import {
  AnalysisResponse,
  BacktestResponse,
  CandlesResponse,
  MarketQuote,
} from '@/types/trademind'
import { fetchBacktest, formatPrice, formatVolume } from '@/lib/api'
import { DataStatusBadge } from '@/components/DataStatusBadge'

interface StockOverviewCardProps {
  symbol: string
  quote: MarketQuote | null
  candleData: CandlesResponse | null
  analysis: AnalysisResponse | null
  isStarred: boolean
  onToggleWatchlist: (symbol: string) => void
}

export function StockOverviewCard({
  symbol,
  quote,
  candleData,
  analysis,
  isStarred,
  onToggleWatchlist,
}: StockOverviewCardProps) {
  const [btLoading, setBtLoading] = useState(false)
  const [backtest, setBacktest] = useState<BacktestResponse | null>(null)
  const [btError, setBtError] = useState<string | null>(null)

  const price = quote?.ltp ?? candleData?.ltp ?? analysis?.indicators.price ?? null
  const prevClose = quote?.prev_close ?? candleData?.prev_close ?? analysis?.indicators.prev_close ?? null
  const change = quote?.change ?? candleData?.change ?? (price !== null && prevClose !== null ? price - prevClose : 0)
  const changePct = quote?.change_pct ?? candleData?.change_pct ?? analysis?.indicators.change_pct ?? 0
  const isPos = changePct >= 0

  const displayName = quote?.company_name || candleData?.asset_name || analysis?.asset_name || symbol
  const shortSym = quote?.short_symbol || candleData?.short_symbol || symbol
  const exchange = quote?.exchange || candleData?.exchange || (symbol.startsWith('^') ? 'INDEX' : 'NSE')
  const dataStatus = candleData?.data_status || quote?.data_status || analysis?.data_status || 'HISTORICAL'

  const latestBar = candleData?.candles?.length ? candleData.candles[candleData.candles.length - 1] : null
  const dayOpen = quote?.open ?? latestBar?.open ?? null
  const dayHigh = quote?.high ?? latestBar?.high ?? null
  const dayLow = quote?.low ?? latestBar?.low ?? null
  const volume = quote?.volume ?? latestBar?.volume ?? analysis?.indicators.volume ?? null

  const runQuickBacktest = async () => {
    setBtLoading(true)
    setBtError(null)
    try {
      const tf = analysis?.timeframe || candleData?.interval || '1d'
      const res = await fetchBacktest(symbol, tf)
      setBacktest(res)
    } catch (err) {
      setBtError(err instanceof Error ? err.message : 'Backtest unavailable')
    } finally {
      setBtLoading(false)
    }
  }

  return (
    <section className="tm-panel w-full rounded-lg p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleWatchlist(symbol)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                isStarred
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
              }`}
            >
              <Star className={`h-3 w-3 ${isStarred ? 'fill-[var(--accent)] text-[var(--accent)]' : ''}`} />
              {isStarred ? 'Saved' : 'Watchlist'}
            </button>
            <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--accent)]">
              {exchange}
            </span>
            {quote?.sector && (
              <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                {quote.sector}
              </span>
            )}
            <DataStatusBadge status={dataStatus} />
            {analysis?.validation && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-secondary)]">
                <ShieldCheck className="h-3 w-3" />
                Quality {analysis.validation.data_quality_score}/100
              </span>
            )}
          </div>

          <h2 className="mt-1.5 text-lg font-bold tracking-tight text-[var(--text-primary)]">
            {shortSym}{' '}
            <span className="text-xs font-medium text-[var(--text-secondary)]">· {displayName}</span>
          </h2>
          <p className="text-[10px] text-[var(--text-muted)]">
            <span className="font-mono text-[var(--text-secondary)]">{symbol}</span> ·{' '}
            {candleData?.source || quote?.source || 'Yahoo Finance (yfinance)'} · Updated:{' '}
            {candleData?.last_updated || quote?.last_updated || '—'}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <div className="text-2xl font-bold tabular-nums tracking-tight text-[var(--text-primary)]">
            {formatPrice(price, symbol)}
          </div>
          <div
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold tabular-nums ${
              isPos
                ? 'bg-[var(--bull-bg)] text-[var(--bull)]'
                : 'bg-[var(--bear-bg)] text-[var(--bear)]'
            }`}
          >
            {isPos ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {isPos ? '+' : ''}
            {change.toFixed(2)} ({isPos ? '+' : ''}
            {changePct.toFixed(2)}%)
          </div>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className="tm-subpanel rounded px-2.5 py-1.5">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Open</p>
          <p className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
            {formatPrice(dayOpen, symbol)}
          </p>
        </div>
        <div className="tm-subpanel rounded px-2.5 py-1.5">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Day High</p>
          <p className="text-xs font-bold tabular-nums text-[var(--bull)]">
            {formatPrice(dayHigh, symbol)}
          </p>
        </div>
        <div className="tm-subpanel rounded px-2.5 py-1.5">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Day Low</p>
          <p className="text-xs font-bold tabular-nums text-[var(--bear)]">
            {formatPrice(dayLow, symbol)}
          </p>
        </div>
        <div className="tm-subpanel rounded px-2.5 py-1.5">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Prev Close</p>
          <p className="text-xs font-bold tabular-nums text-[var(--text-secondary)]">
            {formatPrice(prevClose, symbol)}
          </p>
        </div>
        <div className="tm-subpanel rounded px-2.5 py-1.5">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Volume</p>
          <p className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
            {formatVolume(volume)}
          </p>
        </div>
        <div className="tm-subpanel rounded px-2.5 py-1.5">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">10-Bar Analog</p>
          <p
            className={`text-xs font-bold tabular-nums ${
              (analysis?.historical.avg_move_10_bar_pct ?? 0) >= 0
                ? 'text-[var(--bull)]'
                : 'text-[var(--bear)]'
            }`}
          >
            {analysis
              ? `${analysis.historical.avg_move_10_bar_pct >= 0 ? '+' : ''}${analysis.historical.avg_move_10_bar_pct.toFixed(2)}% (${analysis.historical.win_rate_10_bar_pct.toFixed(0)}% W)`
              : '—'}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        {analysis?.indicators ? (
          <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums text-[var(--text-secondary)]">
            <span>
              RSI(14):{' '}
              <strong className="text-[var(--text-primary)]">
                {analysis.indicators.rsi14.toFixed(1)}
              </strong>
            </span>
            <span>
              ATR(14):{' '}
              <strong className="text-[var(--text-primary)]">
                {formatPrice(analysis.indicators.atr14, symbol)} (
                {analysis.indicators.atr_pct.toFixed(2)}%)
              </strong>
            </span>
            <span>
              Swing:{' '}
              <strong className="text-[var(--text-primary)]">
                {formatPrice(analysis.indicators.recent_swing_low, symbol)} –{' '}
                {formatPrice(analysis.indicators.recent_swing_high, symbol)}
              </strong>
            </span>
            <span>
              Vol Ratio:{' '}
              <strong className="text-[var(--text-primary)]">
                {analysis.indicators.volume_ratio.toFixed(2)}x
              </strong>
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-[var(--text-muted)]">
            Calculating technical indicators...
          </span>
        )}

        <button
          type="button"
          onClick={runQuickBacktest}
          disabled={btLoading}
          className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
        >
          {btLoading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <FlaskConical className="h-3 w-3 text-[var(--accent)]" />
          )}
          Run Strategy Backtest
        </button>
      </div>

      {btError && (
        <p className="mt-2 rounded border border-[var(--bear)]/30 bg-[var(--bear-bg)] px-3 py-1.5 text-xs text-[var(--bear)]">
          {btError}
        </p>
      )}
      {backtest && backtest.symbol === symbol && (
        <div className="tm-subpanel mt-2 flex flex-wrap items-center gap-4 rounded px-3 py-1.5 text-xs tabular-nums text-[var(--text-secondary)]">
          <span className="font-bold text-[var(--accent)]">
            Backtest ({backtest.timeframe}, {backtest.bars_tested} bars):
          </span>
          <span>
            Return:{' '}
            <strong className={backtest.return_percent >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'}>
              {backtest.return_percent >= 0 ? '+' : ''}
              {backtest.return_percent.toFixed(2)}%
            </strong>
          </span>
          <span>
            Trades: <strong>{backtest.total_trades}</strong> ({backtest.wins}W / {backtest.losses}L)
          </span>
          <span>
            Win Rate: <strong>{backtest.win_rate.toFixed(1)}%</strong>
          </span>
          <span>
            Fees: <strong>{formatPrice(backtest.fees_paid, symbol)}</strong>
          </span>
        </div>
      )}
    </section>
  )
}
