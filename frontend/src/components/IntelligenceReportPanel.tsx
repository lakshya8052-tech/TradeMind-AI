'use client'

import {
  AlertOctagon,
  Bot,
  CheckCircle2,
  ExternalLink,
  Gavel,
  HelpCircle,
  History,
  Newspaper,
  ShieldAlert,
  Swords,
  XCircle,
} from 'lucide-react'
import {
  ConflictAnalysis,
  HistoricalSummary,
  IntelligenceReport,
  NewsRealityResult,
} from '@/types/trademind'
import { RiskGuardrailCard } from '@/components/RiskGuardrailCard'

interface IntelligenceReportPanelProps {
  report: IntelligenceReport
  conflict: ConflictAnalysis
  historical: HistoricalSummary
  symbol?: string
  currentPrice?: number
  newsReality?: NewsRealityResult | null
}

export function IntelligenceReportPanel({
  report,
  conflict,
  historical,
  symbol = '',
  currentPrice = 0,
  newsReality,
}: IntelligenceReportPanelProps) {
  const biasBorder =
    conflict.primary_direction === 'BULLISH'
      ? 'border-[var(--bull)]/30'
      : conflict.primary_direction === 'BEARISH'
        ? 'border-[var(--bear)]/30'
        : 'border-[var(--warn)]/30'

  const biasAccent =
    conflict.primary_direction === 'BULLISH'
      ? 'text-[var(--bull)]'
      : conflict.primary_direction === 'BEARISH'
        ? 'text-[var(--bear)]'
        : 'text-[var(--warn)]'

  // Build Bear/Risk Case items including news divergence warning if triggered
  const bearCaseItems = [...report.opposes]
  if (
    newsReality &&
    (newsReality.divergence_alert === 'HYPE_TRAP_WARNING' ||
      newsReality.divergence_alert === 'PANIC_SELL_WARNING')
  ) {
    bearCaseItems.push(`News Check: ${newsReality.summary}`)
  }

  const newsDivergenceStyle =
    newsReality?.divergence_alert === 'HYPE_TRAP_WARNING'
      ? 'border-[var(--bear)]/40 bg-[var(--bear-bg)] text-[var(--bear)]'
      : newsReality?.divergence_alert === 'PANIC_SELL_WARNING'
        ? 'border-[var(--warn)]/40 bg-[var(--warn-bg)] text-[var(--warn)]'
        : newsReality?.divergence_alert === 'CONSISTENT'
          ? 'border-[var(--bull)]/35 bg-[var(--bull-bg)] text-[var(--bull)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'

  return (
    <section className="space-y-4">
      {/* Bull vs. Bear Courtroom Debate + AI Critic Referee */}
      <div className="tm-panel rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
              <Swords className="h-3 w-3" />
              Bull vs. Bear Courtroom Debate
            </span>
            <h2 className="mt-1 text-sm font-bold text-[var(--text-primary)]">
              Evidence-Linked AI Critic Verdict
            </h2>
          </div>

          <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[10px] font-semibold text-[var(--text-secondary)]">
            <Bot className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{report.llm_provider}</span>
            {report.critic_reviewed && (
              <span className="ml-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--accent)]">
                AI Critic ✓
              </span>
            )}
          </div>
        </div>

        {/* 2-Column Split Debate: Bull Case vs Bear/Risk Case */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--bull)] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--bull)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              The Bull Case
            </div>
            <ul className="mt-2 space-y-1.5">
              {report.supports.map((item, idx) => (
                <li key={idx} className="text-xs leading-relaxed text-[var(--text-primary)]">
                  • {item}
                </li>
              ))}
              {historical.historical_bias === 'BULLISH' && (
                <li className="text-xs font-semibold text-[var(--bull)]">
                  • Historical analogs: {historical.win_rate_10_bar_pct.toFixed(1)}% 10-bar win rate (avg{' '}
                  {historical.avg_move_10_bar_pct >= 0 ? '+' : ''}
                  {historical.avg_move_10_bar_pct.toFixed(2)}%)
                </li>
              )}
            </ul>
          </div>

          <div className="tm-subpanel rounded-md border-l-2 border-l-[var(--bear)] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--bear)]">
              <XCircle className="h-3.5 w-3.5" />
              The Bear / Risk Case
            </div>
            <ul className="mt-2 space-y-1.5">
              {bearCaseItems.map((item, idx) => (
                <li key={idx} className="text-xs leading-relaxed text-[var(--text-primary)]">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* AI Critic Referee Verdict Box */}
        <div className={`tm-subpanel mt-3 rounded-md border p-3 ${biasBorder}`}>
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
            <Gavel className="h-3.5 w-3.5" />
            AI Critic Referee Verdict
          </div>
          <p className={`mt-1 text-base font-bold tracking-tight ${biasAccent}`}>
            {report.market_bias}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {report.executive_summary}
          </p>

          <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-[var(--border-subtle)] pt-2.5">
            <div>
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[var(--warn)]">
                <HelpCircle className="h-3 w-3" />
                Missing Confirmation
              </div>
              <ul className="mt-1 space-y-0.5">
                {report.missing_confirmation.map((item, idx) => (
                  <li key={idx} className="text-[11px] text-[var(--text-secondary)]">
                    • {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded border border-[var(--bear)]/25 bg-[var(--bg-surface)] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[var(--bear)]">
                <AlertOctagon className="h-3 w-3" />
                Invalid If
              </div>
              <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                {report.invalid_if}
              </p>
            </div>
          </div>
        </div>

        {report.critic_notes.length > 0 && (
          <div className="tm-subpanel mt-2.5 rounded-md p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[var(--accent)]">
              <ShieldAlert className="h-3.5 w-3.5" />
              AI Critic Audit Notes
            </div>
            <ul className="mt-1 space-y-1">
              {report.critic_notes.map((note, idx) => (
                <li key={idx} className="text-[11px] text-[var(--text-secondary)]">
                  • {note}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Feature 2: News vs. Chart Reality Check */}
      {newsReality && (
        <div className="tm-panel rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-[var(--accent)]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                News vs. Chart Reality Check
              </h3>
            </div>
            <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
              News: {newsReality.news_sentiment}
            </span>
          </div>

          <div className={`mt-2.5 rounded border px-3 py-2 text-xs font-semibold ${newsDivergenceStyle}`}>
            <span className="mr-1.5 font-extrabold uppercase">
              [{newsReality.divergence_alert.replace(/_/g, ' ')}]
            </span>
            {newsReality.summary}
          </div>

          {newsReality.headlines.length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              {newsReality.headlines.map((h, i) => {
                const pillStyle =
                  h.sentiment === 'BULLISH'
                    ? 'bg-[var(--bull-bg)] text-[var(--bull)]'
                    : h.sentiment === 'BEARISH'
                      ? 'bg-[var(--bear-bg)] text-[var(--bear)]'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                return (
                  <a
                    key={`${h.link}-${i}`}
                    href={h.link}
                    target="_blank"
                    rel="noreferrer"
                    className="tm-subpanel flex items-start justify-between gap-2 rounded p-2 text-left transition hover:border-[var(--accent)]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[11px] font-medium text-[var(--text-primary)]">
                        {h.title}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                        {h.publisher} · {h.published_at}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${pillStyle}`}>
                        {h.sentiment}
                      </span>
                      <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" />
                    </div>
                  </a>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Feature 5: Position Size & Risk Guardrail Calculator */}
      {symbol && currentPrice > 0 && (
        <RiskGuardrailCard
          symbol={symbol}
          entryPrice={currentPrice}
          stopPrice={conflict.invalidation_price}
        />
      )}

      {/* Historical Pattern Intelligence */}
      <div className="tm-panel rounded-lg p-4">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-xs font-bold text-[var(--text-primary)]">
              Historical Pattern Matches ({historical.sample_size} Setups)
            </h3>
          </div>
          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
            Bias: {historical.historical_bias}
          </span>
        </div>

        <p className="mt-2 text-xs text-[var(--text-secondary)]">{report.historical_context}</p>

        <div className="mt-2.5 grid grid-cols-2 gap-2.5 tabular-nums">
          <div className="tm-subpanel rounded-md p-2.5">
            <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">5-Bar Outcome</p>
            <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
              {historical.win_rate_5_bar_pct.toFixed(1)}% Win
            </p>
            <p
              className={`text-xs font-semibold ${
                historical.avg_move_5_bar_pct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
              }`}
            >
              Avg {historical.avg_move_5_bar_pct >= 0 ? '+' : ''}
              {historical.avg_move_5_bar_pct.toFixed(2)}%
            </p>
          </div>
          <div className="tm-subpanel rounded-md p-2.5">
            <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">10-Bar Outcome</p>
            <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
              {historical.win_rate_10_bar_pct.toFixed(1)}% Win
            </p>
            <p
              className={`text-xs font-semibold ${
                historical.avg_move_10_bar_pct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
              }`}
            >
              Avg {historical.avg_move_10_bar_pct >= 0 ? '+' : ''}
              {historical.avg_move_10_bar_pct.toFixed(2)}%
            </p>
          </div>
        </div>

        {historical.matches.length > 0 && (
          <div className="mt-2.5 overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase text-[var(--text-muted)]">
                  <th className="py-1.5 pr-2">Date</th>
                  <th className="py-1.5 pr-2">Match</th>
                  <th className="py-1.5 pr-2">RSI</th>
                  <th className="py-1.5 pr-2">+5 Bars</th>
                  <th className="py-1.5">+10 Bars</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {historical.matches.map((m, idx) => (
                  <tr key={`${m.date}-${idx}`}>
                    <td className="py-1.5 pr-2 font-medium text-[var(--text-secondary)]">
                      {m.date}
                    </td>
                    <td className="py-1.5 pr-2 font-bold text-[var(--accent)]">
                      {m.similarity_pct.toFixed(1)}%
                    </td>
                    <td className="py-1.5 pr-2 text-[var(--text-secondary)]">
                      {m.rsi14.toFixed(1)}
                    </td>
                    <td
                      className={`py-1.5 pr-2 font-semibold ${
                        m.forward_5_return_pct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                      }`}
                    >
                      {m.forward_5_return_pct >= 0 ? '+' : ''}
                      {m.forward_5_return_pct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-1.5 font-semibold ${
                        m.forward_10_return_pct >= 0 ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
                      }`}
                    >
                      {m.forward_10_return_pct >= 0 ? '+' : ''}
                      {m.forward_10_return_pct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
