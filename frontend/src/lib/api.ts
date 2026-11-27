import { AnalysisResponse } from '@/types/trademind'

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

export async function fetchAnalysis(
  symbol: string,
  timeframe: '1h' | '1d',
  refresh = false
): Promise<AnalysisResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30000)

  try {
    const encoded = encodeURIComponent(symbol.trim().toUpperCase())
    const url = `${API_BASE}/api/analyze/${encoded}?timeframe=${timeframe}&refresh=${refresh}`
    const res = await fetch(url, { signal: controller.signal })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.detail || data?.message || `Backend returned ${res.status}`)
    }
    return data as AnalysisResponse
  } finally {
    clearTimeout(timer)
  }
}

export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US', {
    minimumFractionDigits: value < 10 ? 4 : 2,
    maximumFractionDigits: value < 10 ? 4 : 2,
  })
}
