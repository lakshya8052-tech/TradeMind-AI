'use client'

import { useState } from 'react'
import { CheckCircle2, Database, Loader2, Upload, X } from 'lucide-react'
import { importInstruments } from '@/lib/api'

interface InstrumentImportModalProps {
  open: boolean
  onClose: () => void
  onImported: () => void
}

const SAMPLE_CSV = `symbol,name,exchange,sector
KPITTECH.NS,KPIT Technologies Limited,NSE,IT Services
TATAELXSI.NS,Tata Elxsi Limited,NSE,IT Services`

export function InstrumentImportModal({
  open,
  onClose,
  onImported,
}: InstrumentImportModalProps) {
  const [csvText, setCsvText] = useState(SAMPLE_CSV)
  const [defaultExchange, setDefaultExchange] = useState<'NSE' | 'BSE'>('NSE')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultMsg, setResultMsg] = useState<string | null>(null)

  if (!open) return null

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result)
    }
    reader.readAsText(file)
  }

  const handleImport = async () => {
    setLoading(true)
    setError(null)
    setResultMsg(null)
    try {
      const res = await importInstruments({
        format: 'csv',
        csv_text: csvText,
        default_exchange: defaultExchange,
      })
      setResultMsg(
        `Imported successfully: ${res.added} added, ${res.updated} updated (${res.total} total instruments).`
      )
      onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import instruments')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-xl rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-md">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Import / Update Indian Instrument Master
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs text-[var(--text-muted)]">
          Paste CSV rows or upload an NSE <code className="text-[var(--accent)]">EQUITY_L.csv</code> file.
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">Default Suffix:</span>
            {(['NSE', 'BSE'] as const).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setDefaultExchange(ex)}
                className={`rounded px-2.5 py-1 text-xs font-bold ${
                  defaultExchange === ex
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                }`}
              >
                {ex} ({ex === 'NSE' ? '.NS' : '.BO'})
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]">
            <Upload className="h-3.5 w-3.5" />
            Upload CSV
            <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        <textarea
          rows={7}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="mt-3 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />

        {error && (
          <p className="mt-2 rounded border border-[var(--bear)]/30 bg-[var(--bear-bg)] px-3 py-1.5 text-xs text-[var(--bear)]">
            {error}
          </p>
        )}
        {resultMsg && (
          <p className="mt-2 flex items-center gap-1.5 rounded border border-[var(--bull)]/30 bg-[var(--bull-bg)] px-3 py-1.5 text-xs text-[var(--bull)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {resultMsg}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)]"
          >
            Close
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleImport}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-bold text-[var(--accent-fg)] disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Import Instruments
          </button>
        </div>
      </div>
    </div>
  )
}
