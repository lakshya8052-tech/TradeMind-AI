'use client'

import { FormEvent, useState } from 'react'
import { BookOpen, FolderOpen, Plus, Save, Settings, Trash2 } from 'lucide-react'
import { SavedChartLayout, TradeJournalEntry } from '@/types/trademind'
import { formatPrice } from '@/lib/api'
import { useTheme } from '@/components/ThemeProvider'

interface SavedChartsViewProps {
  layouts: SavedChartLayout[]
  onLoadLayout: (layout: SavedChartLayout) => void
  onDeleteLayout: (id: string) => void
}

export function SavedChartsView({
  layouts,
  onLoadLayout,
  onDeleteLayout,
}: SavedChartsViewProps) {
  return (
    <section className="tm-panel rounded-lg p-5">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        <Save className="h-4 w-4 text-[var(--accent)]" />
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Saved Chart Layouts</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Restore indicator stacks, chart types, timeframes, and appearance settings in one click.
          </p>
        </div>
      </div>

      {layouts.length === 0 ? (
        <p className="py-12 text-center text-xs text-[var(--text-muted)]">
          No saved chart layouts yet. Open Advanced Chart and use the &quot;Layouts&quot; toolbar menu to save one.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {layouts.map((lay) => (
            <div key={lay.id} className="tm-subpanel rounded-md p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{lay.name}</h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {lay.symbol} · {lay.interval} ({lay.range}) · {lay.chartType}
                  </p>
                  <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                    {lay.indicators.length} indicators · Saved {lay.savedAt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteLayout(lay.id)}
                  className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--bear)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onLoadLayout(lay)}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded bg-[var(--accent)] py-1.5 text-xs font-bold text-[var(--accent-fg)]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Open in Chart Editor
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

interface TradeJournalViewProps {
  entries: TradeJournalEntry[]
  selectedSymbol: string
  currentPrice: number | null
  onAddEntry: (entry: TradeJournalEntry) => void
  onDeleteEntry: (id: string) => void
  onSelectSymbol: (sym: string) => void
}

export function TradeJournalView({
  entries,
  selectedSymbol,
  currentPrice,
  onAddEntry,
  onDeleteEntry,
  onSelectSymbol,
}: TradeJournalViewProps) {
  const [symbol, setSymbol] = useState(selectedSymbol)
  const [side, setSide] = useState<'LONG' | 'SHORT'>('LONG')
  const [entryPrice, setEntryPrice] = useState(currentPrice ? String(currentPrice) : '')
  const [exitPrice, setExitPrice] = useState('')
  const [quantity, setQuantity] = useState('10')
  const [timeframe, setTimeframe] = useState('15m')
  const [setupTag, setSetupTag] = useState('Trend Pullback')
  const [notes, setNotes] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const ep = Number(entryPrice)
    const qty = Number(quantity)
    const xp = exitPrice.trim() ? Number(exitPrice) : null
    if (!symbol.trim() || !Number.isFinite(ep) || ep <= 0 || !Number.isFinite(qty) || qty <= 0) return

    onAddEntry({
      id: `tj_${Date.now()}`,
      symbol: symbol.trim().toUpperCase(),
      side,
      entryPrice: ep,
      exitPrice: xp !== null && Number.isFinite(xp) ? xp : null,
      quantity: qty,
      timeframe,
      setupTag: setupTag.trim() || 'Discretionary',
      notes: notes.trim(),
      entryDate: new Date().toLocaleDateString('en-IN'),
      status: xp !== null && Number.isFinite(xp) ? 'CLOSED' : 'OPEN',
    })
    setNotes('')
    setExitPrice('')
  }

  return (
    <section className="tm-panel space-y-4 rounded-lg p-5">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        <BookOpen className="h-4 w-4 text-[var(--accent)]" />
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Trade Journal</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Log entries, setups, and realized P&amp;L across your Indian market trades.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="tm-subpanel grid grid-cols-2 gap-2.5 rounded-md p-3.5 sm:grid-cols-4 lg:grid-cols-8">
        <input
          type="text"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value.toUpperCase())}
          placeholder="RELIANCE.NS"
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs font-bold text-[var(--text-primary)]"
        />
        <select
          value={side}
          onChange={(e) => setSide(e.target.value as 'LONG' | 'SHORT')}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1.5 text-xs font-bold text-[var(--text-primary)]"
        >
          <option value="LONG">LONG</option>
          <option value="SHORT">SHORT</option>
        </select>
        <input
          type="number"
          step="0.05"
          value={entryPrice}
          onChange={(e) => setEntryPrice(e.target.value)}
          placeholder="Entry ₹"
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
        />
        <input
          type="number"
          step="0.05"
          value={exitPrice}
          onChange={(e) => setExitPrice(e.target.value)}
          placeholder="Exit ₹ (opt)"
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
        />
        <input
          type="number"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          placeholder="Qty"
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
        />
        <input
          type="text"
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
          placeholder="TF (15m)"
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
        />
        <input
          type="text"
          value={setupTag}
          onChange={(e) => setSetupTag(e.target.value)}
          placeholder="Setup / Tag"
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent-fg)]"
        >
          <Plus className="h-3.5 w-3.5" /> Log Trade
        </button>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Execution notes / AI Council alignment..."
          className="col-span-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:col-span-4 lg:col-span-8"
        />
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[10px] font-bold uppercase text-[var(--text-muted)]">
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Symbol</th>
              <th className="py-2 pr-3">Side</th>
              <th className="py-2 pr-3 text-right">Qty</th>
              <th className="py-2 pr-3 text-right">Entry</th>
              <th className="py-2 pr-3 text-right">Exit</th>
              <th className="py-2 pr-3 text-right">Realized P&amp;L</th>
              <th className="py-2 pr-3">Setup &amp; Notes</th>
              <th className="py-2 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No trades logged yet.
                </td>
              </tr>
            ) : (
              entries.map((t) => {
                const pnl =
                  t.exitPrice !== null
                    ? (t.side === 'LONG' ? t.exitPrice - t.entryPrice : t.entryPrice - t.exitPrice) *
                      t.quantity
                    : null
                return (
                  <tr key={t.id} className="hover:bg-[var(--bg-hover)]">
                    <td className="py-2 pr-3 text-[var(--text-muted)]">{t.entryDate}</td>
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onSelectSymbol(t.symbol)}
                        className="font-bold text-[var(--accent)] hover:underline"
                      >
                        {t.symbol}
                      </button>{' '}
                      <span className="text-[10px] text-[var(--text-muted)]">{t.timeframe}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          t.side === 'LONG'
                            ? 'bg-[var(--bull-bg)] text-[var(--bull)]'
                            : 'bg-[var(--bear-bg)] text-[var(--bear)]'
                        }`}
                      >
                        {t.side}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right">{t.quantity}</td>
                    <td className="py-2 pr-3 text-right">{formatPrice(t.entryPrice, t.symbol)}</td>
                    <td className="py-2 pr-3 text-right">
                      {t.exitPrice !== null ? formatPrice(t.exitPrice, t.symbol) : 'OPEN'}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right font-bold ${
                        pnl === null
                          ? 'text-[var(--text-muted)]'
                          : pnl >= 0
                            ? 'text-[var(--bull)]'
                            : 'text-[var(--bear)]'
                      }`}
                    >
                      {pnl === null ? '—' : `${pnl >= 0 ? '+' : ''}₹${pnl.toFixed(2)}`}
                    </td>
                    <td className="py-2 pr-3 text-[var(--text-secondary)]">
                      <span className="font-semibold">{t.setupTag}</span>
                      {t.notes ? ` — ${t.notes}` : ''}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(t.id)}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--bear)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

interface SettingsViewProps {
  userName: string
  autoPoll: boolean
  onChangeUserName: (name: string) => void
  onTogglePoll: () => void
  onOpenImportModal: () => void
}

export function SettingsView({
  userName,
  autoPoll,
  onChangeUserName,
  onTogglePoll,
  onOpenImportModal,
}: SettingsViewProps) {
  const { theme, setTheme } = useTheme()

  return (
    <section className="tm-panel max-w-2xl space-y-5 rounded-lg p-5">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
        <Settings className="h-4 w-4 text-[var(--accent)]" />
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Terminal Settings &amp; Preferences</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Preferences, watchlists, saved charts, and drawings are persisted automatically.
          </p>
        </div>
      </div>

      <div className="space-y-4 text-xs">
        <div>
          <label className="block font-bold text-[var(--text-secondary)]">Display Name</label>
          <input
            type="text"
            value={userName}
            onChange={(e) => onChangeUserName(e.target.value)}
            className="mt-1 w-full max-w-xs rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
          />
        </div>

        <div>
          <span className="block font-bold text-[var(--text-secondary)]">Interface Theme</span>
          <div className="mt-1.5 flex gap-2">
            {(['dark', 'light'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                className={`rounded border px-4 py-1.5 text-xs font-bold capitalize ${
                  theme === mode
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {mode} Mode
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div>
            <p className="font-bold text-[var(--text-primary)]">Controlled 30-Second Market Polling</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Polls delayed Yahoo Finance quotes &amp; active chart candles every 30s.
            </p>
          </div>
          <button
            type="button"
            onClick={onTogglePoll}
            className={`rounded px-3 py-1.5 text-xs font-bold ${
              autoPoll
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border border-[var(--border-strong)] text-[var(--text-secondary)]'
            }`}
          >
            {autoPoll ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <div className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div>
            <p className="font-bold text-[var(--text-primary)]">Instrument Master Database</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Import or update NSE/BSE stock symbols via CSV or JSON.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenImportModal}
            className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            Import Instruments
          </button>
        </div>
      </div>
    </section>
  )
}
