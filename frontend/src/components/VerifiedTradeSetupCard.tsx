'use client'

import { AlertOctagon, CheckCircle2, Clock, ShieldCheck, Target, XCircle } from 'lucide-react'
import { TradeSetupResult } from '@/types/trademind'
import { formatPrice } from '@/lib/api'
import { DataStatusBadge } from '@/components/DataStatusBadge'

interface VerifiedTradeSetupCardProps {
  setup?: TradeSetupResult | null
}

/**
 * Strict NO VALID SETUP = NO TRADE SIGNAL renderer.
 * Displays nothing when status is NO_VALID_SETUP or missing — never renders forced BUY/SELL
 * buttons, empty recommendation placeholders, fake probabilities, or generic filler text.
 */
export function VerifiedTradeSetupCard({ setup }: VerifiedTradeSetupCardProps) {
  if (!setup || setup.status !== 'VALID_SETUP') {
    return null
  }

  const isBull = setup.direction === 'BULLISH'
  const dirColor = isBull ? 'text-[var(--bull)]' : 'text-[var(--bear)]'
  const dirBadge = isBull
    ? 'border-[var(--bull)]/35 bg-[var(--bull-bg)] text-[var(--bull)]'
    : 'border-[var(--bear)]/35 bg-[var(--bear-bg)] text-[var(--bear)]'

  const gates = [
    ['Trend', setup.validation.trend],
    ['Momentum', setup.validation.momentum],
    ['Price Action', setup.validation.price_action],
    ['Volume', setup.validation.volume],
    ['MTF', setup.validation.multi_timeframe ?? 'PASS'],
    ['Risk/Reward', setup.validation.risk_reward],
  ] as const

  return (
    <div className="tm-subpanel mt-3 rounded-md border-l-2 border-l-[var(--accent)] p-3.5">
      {/* Header: Strategy + Direction + Freshness */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
              <ShieldCheck className="h-3 w-3" />
              Verified Setup
            </span>
            <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${dirBadge}`}>
              {setup.direction}
            </span>
            <DataStatusBadge status={setup.data_status} />
          </div>
          <h3 className={`mt-1.5 text-sm font-bold ${dirColor}`}>{setup.strategy}</h3>
          <p className="text-[10px] text-[var(--text-secondary)]">
            {setup.symbol} ({setup.exchange}) · {setup.timeframe} · {setup.data_source}
          </p>
        </div>

        <div className="text-right tabular-nums">
          <div className="rounded border border-[var(--accent)]/35 bg-[var(--bg-surface)] px-2.5 py-1">
            <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Risk / Reward</p>
            <p className="text-sm font-extrabold text-[var(--accent)]">1 : {setup.risk_reward.toFixed(2)}</p>
          </div>
          <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[var(--text-muted)]">
            <Clock className="h-2.5 w-2.5" />
            {setup.generated_at}
          </p>
        </div>
      </div>

      {/* Trade Parameters: Entry Zone / Stop-Loss / Targets / Invalidation */}
      <div className="mt-2.5 grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Entry Zone</p>
          <p className="mt-0.5 text-xs font-bold text-[var(--text-primary)]">
            {formatPrice(setup.entry_zone.min, setup.symbol)} – {formatPrice(setup.entry_zone.max, setup.symbol)}
          </p>
        </div>
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
          <p className="text-[9px] font-bold uppercase text-[var(--bear)]">Stop-Loss</p>
          <p className="mt-0.5 text-xs font-bold text-[var(--bear)]">
            {formatPrice(setup.stop_loss, setup.symbol)}
          </p>
        </div>
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
          <p className="flex items-center gap-1 text-[9px] font-bold uppercase text-[var(--bull)]">
            <Target className="h-2.5 w-2.5" />
            Targets
          </p>
          <p className="mt-0.5 text-xs font-bold text-[var(--bull)]">
            {setup.targets.map((t) => formatPrice(t, setup.symbol)).join(' · ')}
          </p>
        </div>
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Checklist Score</p>
          <p
            title="Deterministic rule-pass score only — NOT a win probability."
            className="mt-0.5 text-xs font-bold text-[var(--accent-secondary)]"
          >
            {setup.quality_score.toFixed(0)}/100 (Rules)
          </p>
        </div>
      </div>

      {/* Deterministic Validation Gates */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {gates.map(([label, st]) => (
          <span
            key={label}
            className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
              st === 'PASS'
                ? 'border-[var(--bull)]/30 bg-[var(--bull-bg)] text-[var(--bull)]'
                : st === 'N/A'
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  : 'border-[var(--bear)]/30 bg-[var(--bear-bg)] text-[var(--bear)]'
            }`}
          >
            {label}: {st}
          </span>
        ))}
      </div>

      {/* Verified AI Explanation (ONLY shown if LLM returned verified non-hallucinated reasoning) */}
      {setup.reasoning && (
        <div className="mt-2.5 rounded border border-[var(--accent)]/25 bg-[var(--bg-surface)] p-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
            Verified Setup Interpretation ({setup.llm_provider})
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{setup.reasoning}</p>
        </div>
      )}

      {/* Supporting, Conflicting & Invalidation Evidence */}
      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[var(--bull)]">
            <CheckCircle2 className="h-3 w-3" />
            Supporting Evidence
          </div>
          <ul className="mt-1 space-y-1">
            {setup.supporting_evidence.map((item, i) => (
              <li key={i} className="text-[11px] text-[var(--text-secondary)]">
                • {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[var(--bear)]">
            <AlertOctagon className="h-3 w-3" />
            Invalidation &amp; Conflicting Evidence
          </div>
          <ul className="mt-1 space-y-1">
            {setup.invalidation_conditions.map((item, i) => (
              <li key={`inv-${i}`} className="text-[11px] font-medium text-[var(--text-primary)]">
                • {item}
              </li>
            ))}
            {setup.contradicting_evidence.map((item, i) => (
              <li key={`con-${i}`} className="flex items-start gap-1 text-[11px] text-[var(--warn)]">
                <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
