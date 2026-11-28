'use client'

import { RotateCcw, Settings2, X } from 'lucide-react'
import { ChartSettings } from '@/types/trademind'
import { useTheme } from '@/components/ThemeProvider'

export const DEFAULT_CHART_SETTINGS: ChartSettings = {
  bullColor: null,
  bearColor: null,
  customBgColor: null,
  showGrid: true,
  showPriceScale: true,
  showTimeScale: true,
  crosshairMode: 'normal',
  barSpacing: 7,
  autoScale: true,
  scaleMode: 'normal',
  showVolume: true,
}

interface ChartSettingsModalProps {
  open: boolean
  settings: ChartSettings
  onClose: () => void
  onChange: (next: ChartSettings) => void
  onReset: () => void
}

export function ChartSettingsModal({
  open,
  settings,
  onClose,
  onChange,
  onReset,
}: ChartSettingsModalProps) {
  const { theme } = useTheme()
  if (!open) return null

  const themeBull = theme === 'dark' ? '#22C55E' : '#16A34A'
  const themeBear = theme === 'dark' ? '#F43F5E' : '#E11D48'
  const themeBg = theme === 'dark' ? '#111C2D' : '#FFFFFF'

  const update = <K extends keyof ChartSettings>(key: K, value: ChartSettings[K]) => {
    onChange({ ...settings, [key]: value })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-md">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Chart Appearance &amp; Scales
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5 text-xs">
          <div className="grid grid-cols-3 gap-2.5">
            <label className="block">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Bull Candle
              </span>
              <div className="mt-1 flex items-center justify-between gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1">
                <input
                  type="color"
                  value={settings.bullColor || themeBull}
                  onChange={(e) => update('bullColor', e.target.value)}
                  className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                />
                <button
                  type="button"
                  onClick={() => update('bullColor', null)}
                  className="text-[10px] font-semibold text-[var(--accent)] hover:underline"
                >
                  Auto
                </button>
              </div>
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Bear Candle
              </span>
              <div className="mt-1 flex items-center justify-between gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1">
                <input
                  type="color"
                  value={settings.bearColor || themeBear}
                  onChange={(e) => update('bearColor', e.target.value)}
                  className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                />
                <button
                  type="button"
                  onClick={() => update('bearColor', null)}
                  className="text-[10px] font-semibold text-[var(--accent)] hover:underline"
                >
                  Auto
                </button>
              </div>
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Background
              </span>
              <div className="mt-1 flex items-center justify-between gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1">
                <input
                  type="color"
                  value={settings.customBgColor || themeBg}
                  onChange={(e) => update('customBgColor', e.target.value)}
                  className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                />
                <button
                  type="button"
                  onClick={() => update('customBgColor', null)}
                  className="text-[10px] font-semibold text-[var(--accent)] hover:underline"
                >
                  Auto
                </button>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['showGrid', 'Grid Lines'],
                ['showPriceScale', 'Price Scale'],
                ['showTimeScale', 'Time Scale'],
                ['autoScale', 'Auto-Scale Price'],
                ['showVolume', 'Volume Histogram'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex cursor-pointer items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2"
              >
                <span className="font-semibold text-[var(--text-primary)]">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings[key])}
                  onChange={(e) => update(key, e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Crosshair Style
              </span>
              <select
                value={settings.crosshairMode}
                onChange={(e) => update('crosshairMode', e.target.value as 'normal' | 'magnet')}
                className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="normal">Normal Free Crosshair</option>
                <option value="magnet">OHLC Magnet</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Price Scale Mode
              </span>
              <select
                value={settings.scaleMode}
                onChange={(e) =>
                  update('scaleMode', e.target.value as 'normal' | 'logarithmic' | 'percentage')
                }
                className="mt-1 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="normal">Normal</option>
                <option value="logarithmic">Logarithmic</option>
                <option value="percentage">Percentage (%)</option>
              </select>
            </label>
          </div>

          <label className="block">
            <div className="flex justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
              <span>Candle Spacing</span>
              <span className="tabular-nums text-[var(--text-primary)]">
                {settings.barSpacing}px
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={20}
              value={settings.barSpacing}
              onChange={(e) => update('barSpacing', Number(e.target.value))}
              className="mt-1 w-full accent-[var(--accent)]"
            />
          </label>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-bold text-[var(--accent-fg)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
