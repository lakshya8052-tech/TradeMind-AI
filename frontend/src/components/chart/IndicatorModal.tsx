'use client'

import { useMemo, useState } from 'react'
import { Eye, EyeOff, Plus, Search, Sliders, Trash2, X } from 'lucide-react'
import { IndicatorId, IndicatorInstance } from '@/types/trademind'
import {
  INDICATOR_CATALOG,
  createIndicatorInstance,
  formatIndicatorLabel,
} from '@/lib/indicators'

interface IndicatorModalProps {
  open: boolean
  activeIndicators: IndicatorInstance[]
  onClose: () => void
  onChangeIndicators: (next: IndicatorInstance[]) => void
}

export function IndicatorModal({
  open,
  activeIndicators,
  onClose,
  onChangeIndicators,
}: IndicatorModalProps) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<'ALL' | 'TREND' | 'MOMENTUM' | 'VOLATILITY' | 'VOLUME'>('ALL')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return INDICATOR_CATALOG.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      )
    })
  }, [search, category])

  if (!open) return null

  const handleAdd = (id: IndicatorId) => {
    const inst = createIndicatorInstance(id)
    onChangeIndicators([...activeIndicators, inst])
  }

  const handleParamChange = (uid: string, key: string, val: number) => {
    if (!Number.isFinite(val)) return
    onChangeIndicators(
      activeIndicators.map((ind) =>
        ind.uid === uid ? { ...ind, params: { ...ind.params, [key]: val } } : ind
      )
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-md">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Technical Indicators Library
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
          {/* Left: Searchable Indicator Catalog */}
          <div className="flex flex-col border-b border-[var(--border-subtle)] p-4 md:col-span-7 md:border-b-0 md:border-r">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search EMA, Supertrend, Ichimoku, RSI, OBV..."
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1">
              {(['ALL', 'TREND', 'MOMENTUM', 'VOLATILITY', 'VOLUME'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded px-2 py-1 text-[10px] font-bold transition ${
                    category === cat
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--text-primary)]">
                        {item.name}
                      </span>
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--text-secondary)]">
                        {item.category}
                      </span>
                      <span className="rounded bg-[var(--accent-secondary-soft)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--accent-secondary)]">
                        {item.pane === 'overlay' ? 'Overlay' : 'Sub-Pane'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{item.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAdd(item.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-fg)] hover:opacity-90"
                  >
                    <Plus className="h-3 w-3" />
                    Add
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Active Indicators + Parameters + Color Configuration */}
          <div className="flex flex-col p-4 md:col-span-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Active on Chart ({activeIndicators.length})
            </h4>
            <div className="mt-2.5 flex-1 space-y-2.5 overflow-y-auto pr-1">
              {activeIndicators.length === 0 ? (
                <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No indicators added. Select indicators from the catalog on the left.
                </p>
              ) : (
                activeIndicators.map((ind) => {
                  const def = INDICATOR_CATALOG.find((c) => c.id === ind.id)
                  return (
                    <div
                      key={ind.uid}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={ind.color}
                            onChange={(e) =>
                              onChangeIndicators(
                                activeIndicators.map((x) =>
                                  x.uid === ind.uid ? { ...x, color: e.target.value } : x
                                )
                              )
                            }
                            title="Primary Color"
                            className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                          <span className="text-xs font-bold text-[var(--text-primary)]">
                            {formatIndicatorLabel(ind)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeIndicators(
                                activeIndicators.map((x) =>
                                  x.uid === ind.uid ? { ...x, visible: !x.visible } : x
                                )
                              )
                            }
                            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                          >
                            {ind.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeIndicators(activeIndicators.filter((x) => x.uid !== ind.uid))
                            }
                            className="rounded p-1 text-[var(--bear)] hover:bg-[var(--bear-bg)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {Object.keys(ind.params).length > 0 && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          {Object.entries(ind.params).map(([k, v]) => (
                            <label key={k} className="block text-[10px] text-[var(--text-muted)]">
                              <span className="font-semibold">{def?.paramLabels[k] || k}</span>
                              <input
                                type="number"
                                step={k === 'multiplier' || k === 'stdDev' ? '0.5' : '1'}
                                min={1}
                                value={v}
                                onChange={(e) => handleParamChange(ind.uid, k, Number(e.target.value))}
                                className="mt-0.5 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                              />
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
