'use client'

import { AlertTriangle, CheckCircle2, Compass, Gauge, Layers, Zap } from 'lucide-react'
import { AgentResult, ConflictAnalysis, VerdictType } from '@/types/trademind'
import { formatPrice } from '@/lib/api'

interface StrategyCouncilPanelProps {
  agents: AgentResult[]
  conflict: ConflictAnalysis
}

const VERDICT_STYLES: Record<VerdictType, string> = {
  BULLISH: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  BEARISH: 'bg-rose-50 text-rose-700 border-rose-200',
  CAUTION: 'bg-amber-50 text-amber-700 border-amber-200',
}

const AGENT_ICONS: Record<string, typeof Compass> = {
  Trend: Compass,
  Momentum: Zap,
  'Price Action': Layers,
  SMC: AlertTriangle,
}

export function StrategyCouncilPanel({ agents, conflict }: StrategyCouncilPanelProps) {
  const score = conflict.disagreement_score
  const meterColor =
    score >= 65 ? 'bg-rose-500' : score >= 35 ? 'bg-amber-500' : 'bg-emerald-500'
  const meterLabel =
    score >= 65 ? 'High Strategy Conflict' : score >= 35 ? 'Moderate Divergence' : 'Strong Consensus'

  return (
    <section className="rounded-2xl border border-[#E7E2D8] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2EDE3] pb-4">
        <div>
          <span className="rounded-md bg-stone-900 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            02 Strategy Council
          </span>
          <h2 className="mt-2 text-lg font-bold text-stone-900">
            Four Independent Deterministic Agents
          </h2>
          <p className="text-xs text-stone-500">
            No blind signal averaging — conflicts are surfaced directly
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
            {conflict.bullish_count} Bullish
          </span>
          <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">
            {conflict.bearish_count} Bearish
          </span>
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">
            {conflict.caution_count} Caution
          </span>
        </div>
      </div>

      {/* Disagreement Score Gauge */}
      <div className="mt-4 rounded-xl border border-[#EDE8DE] bg-[#FAF8F4] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-stone-700" />
            <span className="text-xs font-bold uppercase tracking-wider text-stone-700">
              Disagreement Score
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-stone-600">{meterLabel}</span>
            <span className="text-lg font-extrabold text-stone-900">{score.toFixed(1)}%</span>
          </div>
        </div>
        <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-stone-200">
          <div
            className={`h-full rounded-full transition-all duration-500 ${meterColor}`}
            style={{ width: `${Math.min(100, Math.max(4, score))}%` }}
          />
        </div>
      </div>

      {/* 4 Strategy Agent Cards */}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        {agents.map((agent) => {
          const Icon = AGENT_ICONS[agent.agent] || CheckCircle2
          return (
            <div
              key={agent.agent}
              className="flex flex-col justify-between rounded-xl border border-[#EAE4D9] bg-white p-4 transition hover:border-amber-300"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-100 text-stone-700">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-stone-900">{agent.agent} Agent</h3>
                      <p className="text-[11px] font-medium text-stone-500">
                        Score {agent.score > 0 ? `+${agent.score}` : agent.score} · Conf {agent.confidence.toFixed(0)}%
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide ${VERDICT_STYLES[agent.verdict]}`}
                  >
                    {agent.verdict}
                  </span>
                </div>

                <p className="mt-3 text-xs font-semibold text-stone-800">{agent.summary}</p>

                <ul className="mt-2.5 space-y-1.5">
                  {agent.evidence.map((ev, idx) => (
                    <li key={idx} className="flex items-start gap-1.5 text-xs text-stone-600">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-stone-400" />
                      <span>{ev}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-3 border-t border-[#F4EFE6] pt-2 text-[11px] font-medium text-stone-500">
                Agent Invalidation: <span className="font-bold text-stone-800">{formatPrice(agent.invalidation_price)}</span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
