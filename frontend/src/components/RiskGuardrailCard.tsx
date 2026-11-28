'use client'

import { useState } from 'react'
import { Shield } from 'lucide-react'

interface RiskGuardrailCardProps {
  symbol: string
  entryPrice: number
  stopPrice: number
}

export function RiskGuardrailCard({
  symbol,
  entryPrice,
  stopPrice,
}: RiskGuardrailCardProps) {
  const defaultCurrency =
    symbol.endsWith('.NS') || symbol.endsWith('.BO') || symbol.startsWith('^') ? '₹' : '$'
  const [currency, setCurrency] = useState<'₹' | '$'>(defaultCurrency)
  const [capital, setCapital] = useState<number>(10000)
  const [riskPct, setRiskPct] = useState<number>(1.0)

  const safeCapital = Number.isFinite(capital) && capital > 0 ? capital : 0
  const safeRiskPct = Number.isFinite(riskPct) && riskPct > 0 ? riskPct : 0
  const riskAmount = safeCapital * (safeRiskPct / 100)

  const stopDistancePct =
    entryPrice > 0 ? (Math.abs(entryPrice - stopPrice) / entryPrice) * 100 : 0
  const rawPositionValue =
    stopDistancePct > 0 ? riskAmount / (stopDistancePct / 100) : safeCapital
  const isCapped = rawPositionValue > safeCapital
  const positionValue = Math.min(safeCapital, rawPositionValue)
  const unitsToBuy = entryPrice > 0 ? positionValue / entryPrice : 0

  const fmtMoney = (val: number) =>
    `${currency}${val.toLocaleString(currency === '₹' ? 'en-IN' : 'en-US', {
      maximumFractionDigits: 2,
    })}`

  return (
    <div className="tm-panel rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[var(--accent)]" />
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Position Size &amp; Risk Guardrail
            </h3>
            <p className="text-[10px] text-[var(--text-secondary)]">
              Anchored to Conflict Engine invalidation stop ({fmtMoney(stopPrice)})
            </p>
          </div>
        </div>

        <div className="flex rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[10px] font-bold">
          {(['₹', '$'] as const).map((cur) => (
            <button
              key={cur}
              type="button"
              onClick={() => setCurrency(cur)}
              className={`rounded px-2 py-0.5 ${
                currency === cur
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {cur}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-[11px]">
          <span className="font-semibold text-[var(--text-secondary)]">
            Account Capital ({currency})
          </span>
          <input
            type="number"
            min={100}
            step={500}
            value={capital}
            onChange={(e) => setCapital(Number(e.target.value))}
            className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs font-bold tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </label>

        <div className="text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-secondary)]">Max Risk / Trade</span>
            <span className="font-bold tabular-nums text-[var(--accent)]">{riskPct}%</span>
          </div>
          <div className="mt-1 flex items-center gap-1">
            {[0.5, 1.0, 2.0].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setRiskPct(pct)}
                className={`flex-1 rounded border py-1.5 text-[11px] font-bold tabular-nums transition ${
                  riskPct === pct
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
        <div className="tm-subpanel rounded p-2">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Max Loss</p>
          <p className="mt-0.5 text-xs font-bold text-[var(--bear)]">{fmtMoney(riskAmount)}</p>
        </div>
        <div className="tm-subpanel rounded p-2">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Stop Distance</p>
          <p className="mt-0.5 text-xs font-bold text-[var(--warn)]">
            {stopDistancePct.toFixed(2)}%
          </p>
        </div>
        <div className="tm-subpanel rounded p-2">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Safe Allocation</p>
          <p className="mt-0.5 text-xs font-bold text-[var(--bull)]">
            {fmtMoney(positionValue)}
          </p>
        </div>
        <div className="tm-subpanel rounded p-2">
          <p className="text-[9px] font-bold uppercase text-[var(--text-muted)]">Est. Units</p>
          <p className="mt-0.5 text-xs font-bold text-[var(--text-primary)]">
            {unitsToBuy < 1 ? unitsToBuy.toFixed(4) : unitsToBuy.toFixed(2)}
          </p>
        </div>
      </div>

      {isCapped && (
        <div className="mt-2 inline-block rounded border border-[var(--warn)]/30 bg-[var(--warn-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--warn)]">
          Capped at 1x Spot Capital (tight invalidation stop)
        </div>
      )}

      <p className="mt-2 text-[10px] text-[var(--text-muted)]">
        Decision-support risk sizing only — not financial advice.
      </p>
    </div>
  )
}
