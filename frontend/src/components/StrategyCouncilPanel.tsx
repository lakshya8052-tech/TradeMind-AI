'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Gauge,
  Layers,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Zap,
} from 'lucide-react'
import {
  AgentResult,
  ConflictAnalysis,
  MultiTimeframeAlignment,
  SimulateResponse,
  TradeSetupResult,
  VerdictType,
} from '@/types/trademind'
import { formatPrice, simulatePrice } from '@/lib/api'
import { VerifiedTradeSetupCard } from '@/components/VerifiedTradeSetupCard'

interface StrategyCouncilPanelProps {
  agents: AgentResult[]
  conflict: ConflictAnalysis
  symbol?: string
  timeframe?: string
  currentPrice?: number
  multiTimeframe?: MultiTimeframeAlignment | null
  tradeSetup?: TradeSetupResult | null
}

const VERDICT_STYLES: Record<VerdictType, string> = {
  BULLISH: 'border-[var(--bull)]/35 bg-[var(--bull-bg)] text-[var(--bull)]',
  BEARISH: 'border-[var(--bear)]/35 bg-[var(--bear-bg)] text-[var(--bear)]',
  CAUTION: 'border-[var(--warn)]/35 bg-[var(--warn-bg)] text-[var(--warn)]',
}

const AGENT_ICONS: Record<string, typeof Compass> = {
  Trend: Compass,
  Momentum: Zap,
  'Price Action': Layers,
  SMC: AlertTriangle,
}

export function StrategyCouncilPanel({
  agents,
  conflict,
  symbol = '',
  timeframe = '1d',
  currentPrice,
  multiTimeframe,
  tradeSetup,
}: StrategyCouncilPanelProps) {
  const basePrice = currentPrice ?? 0
  const [simPct, setSimPct] = useState<number>(0)
  const [simResult, setSimResult] = useState<SimulateResponse | null>(null)
  const [simLoading, setSimLoading] = useState(false)
  const [simError, setSimError] = useState<string | null>(null)
  const debounceRef = useRef<number | null>(null)

  // Reset simulation whenever live symbol/timeframe/price changes
  useEffect(() => {
    setSimPct(0)
    setSimResult(null)
    setSimError(null)
  }, [symbol, timeframe, currentPrice])

  const triggerSimulation = (targetPct: number, explicitPrice?: number) => {
    if (!symbol || basePrice <= 0) return
    const clampedPct = Math.max(-15, Math.min(15, targetPct))
    setSimPct(clampedPct)

    if (Math.abs(clampedPct) < 0.01 && explicitPrice === undefined) {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
      setSimResult(null)
      setSimError(null)
      return
    }

    const targetPrice =
      explicitPrice !== undefined ? explicitPrice : basePrice * (1 + clampedPct / 100)

    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(async () => {
      setSimLoading(true)
      setSimError(null)
      try {
        const res = await simulatePrice(symbol, timeframe, targetPrice)
        setSimResult(res)
      } catch (err) {
        setSimError(err instanceof Error ? err.message : 'Simulation failed')
      } finally {
        setSimLoading(false)
      }
    }, 200)
  }

  const activeAgents = simResult ? simResult.agents : agents
  const score = simResult ? simResult.disagreement_score : conflict.disagreement_score
  const displayBias = simResult ? simResult.market_bias : conflict.market_bias

  const bullishCount = activeAgents.filter((a) => a.verdict === 'BULLISH').length
  const bearishCount = activeAgents.filter((a) => a.verdict === 'BEARISH').length
  const cautionCount = activeAgents.filter((a) => a.verdict === 'CAUTION').length

  const severityColor =
    score >= 65 ? 'var(--bear)' : score >= 35 ? 'var(--warn)' : 'var(--bull)'
  const meterLabel =
    score >= 65 ? 'High Conflict' : score >= 35 ? 'Moderate Divergence' : 'Strong Consensus'

  const mtfStatus = multiTimeframe?.alignment_status
  const mtfBadgeClass =
    mtfStatus === 'ALIGNED'
      ? 'border-[var(--bull)]/35 bg-[var(--bull-bg)] text-[var(--bull)]'
      : mtfStatus === 'COUNTER_TREND_TRAP'
        ? 'border-[var(--bear)]/40 bg-[var(--bear-bg)] text-[var(--bear)]'
        : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'

  return (
    <section className="tm-panel rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
            AI Strategy Council {symbol ? `· ${symbol}` : ''} {timeframe ? `(${timeframe})` : ''}
          </span>
          <h2 className="mt-1 text-sm font-bold text-[var(--text-primary)]">
            Four Independent Deterministic Agents
          </h2>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {displayBias} · Conflict Engine surfaces disagreements without blind averaging
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-bold tabular-nums">
          <span className="rounded border border-[var(--bull)]/30 bg-[var(--bull-bg)] px-2 py-0.5 text-[var(--bull)]">
            {bullishCount} Bullish
          </span>
          <span className="rounded border border-[var(--bear)]/30 bg-[var(--bear-bg)] px-2 py-0.5 text-[var(--bear)]">
            {bearishCount} Bearish
          </span>
          <span className="rounded border border-[var(--warn)]/30 bg-[var(--warn-bg)] px-2 py-0.5 text-[var(--warn)]">
            {cautionCount} Caution
          </span>
        </div>
      </div>

      {/* Evidence-Based Setup Agent Output (renders nothing when NO_VALID_SETUP) */}
      <VerifiedTradeSetupCard setup={tradeSetup} />

      {/* Interactive "What-If" Price Simulator */}
      {symbol && basePrice > 0 && (
        <div className="tm-subpanel mt-3 rounded-md p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
                What-If Price Simulator
              </span>
              {simLoading && <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => triggerSimulation(-5)}
                className="rounded border border-[var(--bear)]/30 bg-[var(--bear-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--bear)] hover:opacity-85"
              >
                -5% Crash
              </button>
              <button
                type="button"
                onClick={() => {
                  const inv = conflict.invalidation_price
                  const pct = ((inv - basePrice) / basePrice) * 100
                  triggerSimulation(pct, inv)
                }}
                className="rounded border border-[var(--warn)]/35 bg-[var(--warn-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--warn)] hover:opacity-85"
              >
                Test Invalidation
              </button>
              <button
                type="button"
                onClick={() => triggerSimulation(0)}
                className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset Live
              </button>
              <button
                type="button"
                onClick={() => triggerSimulation(5)}
                className="rounded border border-[var(--bull)]/30 bg-[var(--bull-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--bull)] hover:opacity-85"
              >
                +5% Breakout
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <input
              type="range"
              min={-10}
              max={10}
              step={0.5}
              value={Math.max(-10, Math.min(10, simPct))}
              onChange={(e) => triggerSimulation(Number(e.target.value))}
              className="flex-1 accent-[var(--accent)]"
            />
            <div className="shrink-0 text-right text-xs font-bold tabular-nums">
              <span className="text-[var(--text-primary)]">
                {simResult
                  ? formatPrice(simResult.simulated_price, symbol)
                  : formatPrice(basePrice, symbol)}
              </span>{' '}
              <span
                className={
                  simPct > 0
                    ? 'text-[var(--bull)]'
                    : simPct < 0
                      ? 'text-[var(--bear)]'
                      : 'text-[var(--text-muted)]'
                }
              >
                ({simPct >= 0 ? '+' : ''}
                {simPct.toFixed(1)}%)
              </span>
            </div>
          </div>

          {simError && (
            <p className="mt-1.5 text-[11px] text-[var(--bear)]">{simError}</p>
          )}

          {simResult?.invalidation_triggered && (
            <div className="mt-2 flex items-center gap-1.5 rounded border border-[var(--bear)]/50 bg-[var(--bear-bg)] px-2.5 py-1.5 text-xs font-extrabold text-[var(--bear)]">
              <AlertOctagon className="h-4 w-4 shrink-0" />
              <span>
                INVALIDATION TRIGGERED — Simulated price breached stop level (
                {formatPrice(simResult.invalidation_price, symbol)})
              </span>
            </div>
          )}
        </div>
      )}

      {/* Disagreement Score Gauge + MTF Sync Badge */}
      <div className="tm-subpanel mt-3 rounded-md p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-[var(--text-secondary)]" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Disagreement Score
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {multiTimeframe && (
              <span
                title={multiTimeframe.summary}
                className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${mtfBadgeClass}`}
              >
                MTF {multiTimeframe.primary_timeframe.toUpperCase()} vs{' '}
                {multiTimeframe.secondary_timeframe.toUpperCase()}:{' '}
                {multiTimeframe.alignment_status === 'COUNTER_TREND_TRAP'
                  ? 'COUNTER-TREND TRAP'
                  : multiTimeframe.alignment_status}
              </span>
            )}
            <span className="text-[11px] font-semibold" style={{ color: severityColor }}>
              {meterLabel}
            </span>
            <span
              className="text-sm font-extrabold tabular-nums"
              style={{ color: severityColor }}
            >
              {score.toFixed(1)}%
            </span>
          </div>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.max(4, score))}%`,
              backgroundColor: severityColor,
            }}
          />
        </div>

        {multiTimeframe && (
          <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
            {multiTimeframe.summary}
          </p>
        )}
      </div>

      {/* 4 Strategy Agent Evidence Cards */}
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        {activeAgents.map((agent) => {
          const Icon = AGENT_ICONS[agent.agent] || CheckCircle2
          const verdictColor =
            agent.verdict === 'BULLISH'
              ? 'text-[var(--bull)]'
              : agent.verdict === 'BEARISH'
                ? 'text-[var(--bear)]'
                : 'text-[var(--warn)]'

          return (
            <div
              key={agent.agent}
              className="tm-subpanel flex flex-col justify-between rounded-md p-3.5 transition hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${verdictColor}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-xs font-bold text-[var(--text-primary)]">
                          {agent.agent} Agent
                        </h3>
                        {agent.agent === 'SMC' && (
                          <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-0.5 text-[9px] font-semibold uppercase text-[var(--text-muted)]">
                            Heuristic
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] font-semibold tabular-nums text-[var(--text-secondary)]">
                        Score{' '}
                        <span className="text-[var(--text-primary)]">
                          {agent.score > 0 ? `+${agent.score}` : agent.score}
                        </span>{' '}
                        · Conf{' '}
                        <span className="text-[var(--text-primary)]">
                          {agent.confidence.toFixed(0)}%
                        </span>
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-bold tracking-wide ${VERDICT_STYLES[agent.verdict]}`}
                  >
                    {agent.verdict}
                  </span>
                </div>

                <p className="mt-2.5 text-xs font-medium text-[var(--text-primary)]">
                  {agent.summary}
                </p>

                <ul className="mt-2 space-y-1">
                  {agent.evidence.map((ev, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-1.5 text-[11px] text-[var(--text-secondary)]"
                    >
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--text-muted)]" />
                      <span>{ev}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2 text-[10px] font-medium tabular-nums text-[var(--text-secondary)]">
                Invalidation:{' '}
                <span className="font-bold text-[var(--text-primary)]">
                  {formatPrice(agent.invalidation_price, symbol)}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
