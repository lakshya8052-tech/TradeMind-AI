'use client'

import {
  AlertOctagon,
  Bot,
  CheckCircle2,
  HelpCircle,
  History,
  ShieldAlert,
  XCircle,
} from 'lucide-react'
import { ConflictAnalysis, HistoricalSummary, IntelligenceReport } from '@/types/trademind'

interface IntelligenceReportPanelProps {
  report: IntelligenceReport
  conflict: ConflictAnalysis
  historical: HistoricalSummary
}

export function IntelligenceReportPanel({
  report,
  conflict,
  historical,
}: IntelligenceReportPanelProps) {
  const biasStyles =
    conflict.primary_direction === 'BULLISH'
      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
      : conflict.primary_direction === 'BEARISH'
        ? 'border-rose-200 bg-rose-50/70 text-rose-950'
        : 'border-amber-200 bg-amber-50/70 text-amber-950'

  return (
    <section className="space-y-5">
      {/* Slide 7 Intelligence Report Card */}
      <div className="rounded-2xl border border-[#E7E2D8] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2EDE3] pb-4">
          <div>
            <span className="rounded-md bg-stone-900 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              03 AI Intelligence Report
            </span>
            <h2 className="mt-2 text-lg font-bold text-stone-900">
              Evidence-Linked Synthesis
            </h2>
          </div>

          <div className="flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-stone-700">
            <Bot className="h-3.5 w-3.5 text-amber-600" />
            <span>{report.llm_provider}</span>
            {report.critic_reviewed && (
              <span className="ml-1 rounded bg-stone-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                AI Critic ✓
              </span>
            )}
          </div>
        </div>

        {/* Market Bias Banner */}
        <div className={`mt-4 rounded-xl border p-4 ${biasStyles}`}>
          <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">Market Bias</p>
          <p className="mt-1 text-xl font-extrabold tracking-tight">{report.market_bias}</p>
          <p className="mt-2 text-xs leading-relaxed opacity-90">{report.executive_summary}</p>
        </div>

        {/* Supports vs Opposes */}
        <div className="mt-4 grid grid-cols-1 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Supports
            </div>
            <ul className="mt-2 space-y-1.5">
              {report.supports.map((item, idx) => (
                <li key={idx} className="text-xs leading-relaxed text-emerald-950">
                  • {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-800">
              <XCircle className="h-4 w-4" />
              Opposes
            </div>
            <ul className="mt-2 space-y-1.5">
              {report.opposes.map((item, idx) => (
                <li key={idx} className="text-xs leading-relaxed text-rose-950">
                  • {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800">
              <HelpCircle className="h-4 w-4" />
              Missing Confirmation
            </div>
            <ul className="mt-2 space-y-1.5">
              {report.missing_confirmation.map((item, idx) => (
                <li key={idx} className="text-xs leading-relaxed text-amber-950">
                  • {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Invalid If */}
          <div className="rounded-xl border border-stone-300 bg-stone-900 p-3.5 text-stone-100">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
              <AlertOctagon className="h-4 w-4" />
              Invalid If
            </div>
            <p className="mt-1.5 text-xs font-medium leading-relaxed text-stone-100">
              {report.invalid_if}
            </p>
          </div>
        </div>

        {/* AI Critic Audit Notes */}
        {report.critic_notes.length > 0 && (
          <div className="mt-4 rounded-xl border border-[#EDE8DE] bg-[#FAF8F4] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-600">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              AI Critic Audit Notes
            </div>
            <ul className="mt-1.5 space-y-1">
              {report.critic_notes.map((note, idx) => (
                <li key={idx} className="text-xs text-stone-600">
                  • {note}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Historical Pattern Intelligence Card */}
      <div className="rounded-2xl border border-[#E7E2D8] bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#F2EDE3] pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-bold text-stone-900">
              Historical Pattern Matches ({historical.sample_size} Setups)
            </h3>
          </div>
          <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold text-stone-700">
            Bias: {historical.historical_bias}
          </span>
        </div>

        <p className="mt-2.5 text-xs text-stone-600">{report.historical_context}</p>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#EDE8DE] bg-[#FAF8F4] p-3">
            <p className="text-[11px] font-bold uppercase text-stone-500">5-Bar Outcome</p>
            <p className="mt-1 text-base font-extrabold text-stone-900">
              {historical.win_rate_5_bar_pct.toFixed(1)}% Win
            </p>
            <p
              className={`text-xs font-semibold ${
                historical.avg_move_5_bar_pct >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              Avg {historical.avg_move_5_bar_pct >= 0 ? '+' : ''}
              {historical.avg_move_5_bar_pct.toFixed(2)}%
            </p>
          </div>
          <div className="rounded-xl border border-[#EDE8DE] bg-[#FAF8F4] p-3">
            <p className="text-[11px] font-bold uppercase text-stone-500">10-Bar Outcome</p>
            <p className="mt-1 text-base font-extrabold text-stone-900">
              {historical.win_rate_10_bar_pct.toFixed(1)}% Win
            </p>
            <p
              className={`text-xs font-semibold ${
                historical.avg_move_10_bar_pct >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              Avg {historical.avg_move_10_bar_pct >= 0 ? '+' : ''}
              {historical.avg_move_10_bar_pct.toFixed(2)}%
            </p>
          </div>
        </div>

        {historical.matches.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EFEAE0] text-[11px] uppercase text-stone-500">
                  <th className="py-2 pr-2">Date</th>
                  <th className="py-2 pr-2">Match</th>
                  <th className="py-2 pr-2">RSI</th>
                  <th className="py-2 pr-2">+5 Bars</th>
                  <th className="py-2">+10 Bars</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5F1E8]">
                {historical.matches.map((m, idx) => (
                  <tr key={`${m.date}-${idx}`} className="text-stone-700">
                    <td className="py-1.5 pr-2 font-medium">{m.date}</td>
                    <td className="py-1.5 pr-2 font-semibold">{m.similarity_pct.toFixed(1)}%</td>
                    <td className="py-1.5 pr-2">{m.rsi14.toFixed(1)}</td>
                    <td
                      className={`py-1.5 pr-2 font-semibold ${
                        m.forward_5_return_pct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {m.forward_5_return_pct >= 0 ? '+' : ''}
                      {m.forward_5_return_pct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-1.5 font-semibold ${
                        m.forward_10_return_pct >= 0 ? 'text-emerald-700' : 'text-rose-700'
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
