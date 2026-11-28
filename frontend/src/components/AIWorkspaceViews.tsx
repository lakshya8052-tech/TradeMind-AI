'use client'

import {
  AlertOctagon,
  CheckCircle2,
  GitCompare,
  HelpCircle,
  History,
  ShieldAlert,
  Swords,
  XCircle,
} from 'lucide-react'
import { AnalysisResponse, NavSectionId } from '@/types/trademind'
import { formatPrice } from '@/lib/api'
import { StrategyCouncilPanel } from '@/components/StrategyCouncilPanel'
import { IntelligenceReportPanel } from '@/components/IntelligenceReportPanel'

interface AIWorkspaceViewsProps {
  section: Extract<
    NavSectionId,
    | 'ai-council'
    | 'strategy-conflicts'
    | 'historical-patterns'
    | 'bull-bear-battle'
    | 'ai-reports'
  >
  analysis: AnalysisResponse
}

export function AIWorkspaceViews({ section, analysis }: AIWorkspaceViewsProps) {
  const {
    agents,
    conflict,
    historical,
    report,
    symbol,
    timeframe,
    indicators,
    multi_timeframe,
    news_reality,
    trade_setup,
  } = analysis

  if (section === 'ai-council') {
    return (
      <StrategyCouncilPanel
        agents={agents}
        conflict={conflict}
        symbol={symbol}
        timeframe={timeframe}
        currentPrice={indicators.price}
        multiTimeframe={multi_timeframe}
        tradeSetup={trade_setup}
      />
    )
  }

  if (section === 'ai-reports') {
    return (
      <IntelligenceReportPanel
        report={report}
        conflict={conflict}
        historical={historical}
        symbol={symbol}
        currentPrice={indicators.price}
        newsReality={news_reality}
      />
    )
  }

  if (section === 'strategy-conflicts') {
    const sevColor =
      conflict.disagreement_score >= 65
        ? 'text-[var(--bear)] border-[var(--bear)]/35 bg-[var(--bear-bg)]'
        : conflict.disagreement_score >= 35
          ? 'text-[var(--warn)] border-[var(--warn)]/35 bg-[var(--warn-bg)]'
          : 'text-[var(--bull)] border-[var(--bull)]/35 bg-[var(--bull-bg)]'

    return (
      <section className="tm-panel space-y-4 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Strategy Conflict Engine — {symbol} ({timeframe})
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Direct bull vs bear disagreement scoring, missing confirmations &amp; ATR-anchored invalidation
              </p>
            </div>
          </div>
          <span className={`rounded border px-3 py-1 text-xs font-bold tabular-nums ${sevColor}`}>
            Disagreement: {conflict.disagreement_score.toFixed(1)}%
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--bull)] p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--bull)]">
              <CheckCircle2 className="h-4 w-4" />
              Technical Confirmations &amp; Supports ({conflict.bullish_count} Bullish Agents)
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--text-secondary)]">
              {conflict.supports.map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>

          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--bear)] p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--bear)]">
              <XCircle className="h-4 w-4" />
              Conflicting &amp; Opposing Evidence ({conflict.bearish_count} Bearish Agents)
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--text-secondary)]">
              {conflict.opposes.map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--warn)] p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--warn)]">
              <HelpCircle className="h-4 w-4" />
              Missing Confirmations
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
              {conflict.missing_confirmation.map((m, i) => (
                <li key={i}>• {m}</li>
              ))}
            </ul>
          </div>

          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--accent)] p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--accent)]">
              <AlertOctagon className="h-4 w-4" />
              Risk &amp; Invalidation Condition
            </h3>
            <p className="mt-2 text-sm font-bold tabular-nums text-[var(--text-primary)]">
              Invalidation Price: {formatPrice(conflict.invalidation_price, symbol)}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {conflict.invalidation_condition}
            </p>
          </div>
        </div>
      </section>
    )
  }

  if (section === 'bull-bear-battle') {
    const bullScore = agents.filter((a) => a.score > 0).reduce((s, a) => s + a.score, 0)
    const bearScore = Math.abs(
      agents.filter((a) => a.score < 0).reduce((s, a) => s + a.score, 0)
    )
    const total = Math.max(1, bullScore + bearScore)
    const bullPct = (bullScore / total) * 100

    return (
      <section className="tm-panel space-y-4 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Bull vs Bear Battle — {symbol} ({timeframe})
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Deterministic evidence balance across Trend, Momentum, Price Action, SMC &amp; AI Critic
              </p>
            </div>
          </div>
          <span className="rounded bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent)]">
            {report.market_bias}
          </span>
        </div>

        <div className="tm-subpanel rounded-md p-4">
          <div className="flex justify-between text-xs font-bold tabular-nums">
            <span className="text-[var(--bull)]">BULL POWER: {bullScore.toFixed(0)}</span>
            <span className="text-[var(--bear)]">BEAR POWER: {bearScore.toFixed(0)}</span>
          </div>
          <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
            <div className="bg-[var(--bull)] transition-all" style={{ width: `${bullPct}%` }} />
            <div className="bg-[var(--bear)] transition-all" style={{ width: `${100 - bullPct}%` }} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--bull)] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--bull)]">
              Bullish Case
            </h3>
            <ul className="mt-2 space-y-2 text-xs text-[var(--text-secondary)]">
              {report.supports.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <span className="font-bold text-[var(--bull)]">+</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--bear)] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--bear)]">
              Bearish Case
            </h3>
            <ul className="mt-2 space-y-2 text-xs text-[var(--text-secondary)]">
              {report.opposes.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <span className="font-bold text-[var(--bear)]">−</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="tm-subpanel rounded-md p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--accent)]">
            <ShieldAlert className="h-4 w-4" />
            AI Critic Arbitration &amp; Risk Thresholds
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
            {report.critic_notes.map((n, i) => (
              <li key={i}>• {n}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">{report.invalid_if}</p>
        </div>
      </section>
    )
  }

  return (
    <section className="tm-panel space-y-4 rounded-lg p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[var(--accent)]" />
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Historical Pattern Intelligence — {symbol} ({timeframe})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">{historical.summary_text}</p>
          </div>
        </div>
        <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)]">
          Bias: {historical.historical_bias}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
        <div className="tm-subpanel rounded-md p-3">
          <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Lookback Bars</p>
          <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{historical.lookback_bars}</p>
        </div>
        <div className="tm-subpanel rounded-md p-3">
          <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">5-Bar Win Rate</p>
          <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
            {historical.win_rate_5_bar_pct.toFixed(1)}%
          </p>
        </div>
        <div className="tm-subpanel rounded-md p-3">
          <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">10-Bar Win Rate</p>
          <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
            {historical.win_rate_10_bar_pct.toFixed(1)}%
          </p>
        </div>
        <div className="tm-subpanel rounded-md p-3">
          <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">10-Bar Avg Move</p>
          <p
            className={`mt-1 text-lg font-bold ${
              historical.avg_move_10_bar_pct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
            }`}
          >
            {historical.avg_move_10_bar_pct >= 0 ? '+' : ''}
            {historical.avg_move_10_bar_pct.toFixed(2)}%
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[10px] font-bold uppercase text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Analog Date</th>
              <th className="py-2 pr-3">Similarity</th>
              <th className="py-2 pr-3">RSI(14)</th>
              <th className="py-2 pr-3">ATR %</th>
              <th className="py-2 pr-3">+5 Bar Move</th>
              <th className="py-2">+10 Bar Move</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {historical.matches.map((m, i) => (
              <tr key={`${m.date}-${i}`}>
                <td className="py-2 pr-3 font-semibold text-[var(--text-primary)]">{m.date}</td>
                <td className="py-2 pr-3 font-bold text-[var(--accent)]">{m.similarity_pct.toFixed(1)}%</td>
                <td className="py-2 pr-3 text-[var(--text-secondary)]">{m.rsi14.toFixed(1)}</td>
                <td className="py-2 pr-3 text-[var(--text-secondary)]">{m.atr_pct.toFixed(2)}%</td>
                <td className={`py-2 pr-3 font-bold ${m.forward_5_return_pct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'}`}>
                  {m.forward_5_return_pct >= 0 ? '+' : ''}
                  {m.forward_5_return_pct.toFixed(2)}%
                </td>
                <td className={`py-2 font-bold ${m.forward_10_return_pct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'}`}>
                  {m.forward_10_return_pct >= 0 ? '+' : ''}
                  {m.forward_10_return_pct.toFixed(2)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
