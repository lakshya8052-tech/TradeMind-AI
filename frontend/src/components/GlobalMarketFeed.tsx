'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, ExternalLink, Globe, Loader2, RefreshCw } from 'lucide-react'
import { MarketFeedItem, MarketFeedResponse } from '@/types/trademind'
import { fetchGlobalMarketFeed } from '@/lib/api'

type FeedCategory = 'all' | 'crypto' | 'stocks' | 'mega_caps' | 'macro'

const CATEGORY_TABS: { id: FeedCategory; label: string }[] = [
  { id: 'all', label: 'All News' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'stocks', label: 'Stock Market' },
  { id: 'mega_caps', label: 'Mega-Cap Companies' },
  { id: 'macro', label: 'Macro & Finance' },
]

interface GlobalMarketFeedProps {
  onAnalyzeTicker: (ticker: string) => void
}

export function GlobalMarketFeed({ onAnalyzeTicker }: GlobalMarketFeedProps) {
  const [category, setCategory] = useState<FeedCategory>('all')
  const [feed, setFeed] = useState<MarketFeedResponse | null>(null)
  const [loading, setLoading] = useState(true)

  const loadFeed = useCallback(async (cat: FeedCategory) => {
    setLoading(true)
    try {
      const res = await fetchGlobalMarketFeed(cat)
      setFeed(res)
    } catch {
      // keep previous feed on transient failure
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadFeed(category)
  }, [category, loadFeed])

  const sentimentBadge = (s: MarketFeedItem['sentiment']) => {
    if (s === 'BULLISH') return 'bg-[var(--bull-bg)] text-[var(--bull)] border-[var(--bull)]/30'
    if (s === 'BEARISH') return 'bg-[var(--bear-bg)] text-[var(--bear)] border-[var(--bear)]/30'
    return 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-subtle)]'
  }

  const categoryBadge = (c: MarketFeedItem['category']) => {
    if (c === 'CRYPTO') return 'text-[var(--warn)] border-[var(--warn)]/30 bg-[var(--warn-bg)]'
    if (c === 'MEGA-CAP')
      return 'text-[var(--accent)] border-[var(--accent)]/30 bg-[var(--accent-soft)]'
    if (c === 'MACRO')
      return 'text-[var(--accent-secondary)] border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)]'
    return 'text-[var(--text-secondary)] border-[var(--border-subtle)] bg-[var(--bg-surface)]'
  }

  return (
    <section className="tm-panel rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-[var(--accent)]" />
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Live Market, Crypto &amp; Mega-Cap Intelligence Feed
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Real-time RSS pulse with deterministic sentiment &amp; one-click Strategy Council loading
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                  category === tab.id
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadFeed(category)}
            disabled={loading}
            title="Refresh Live Feed"
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading && (!feed || feed.items.length === 0) ? (
        <div className="flex h-40 items-center justify-center text-xs text-[var(--text-secondary)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
          Fetching live Crypto, Stock Market &amp; Mega-Cap headlines...
        </div>
      ) : !feed || feed.items.length === 0 ? (
        <p className="py-10 text-center text-xs text-[var(--text-muted)]">
          No live RSS headlines available right now.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {feed.items.map((item, idx) => (
            <div
              key={`${item.link}-${idx}`}
              className="tm-subpanel flex flex-col justify-between rounded-md p-3 transition hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${categoryBadge(
                        item.category
                      )}`}
                    >
                      {item.category}
                    </span>
                    <span className="text-[10px] font-medium text-[var(--text-muted)]">
                      {item.source} · {item.relative_time}
                    </span>
                  </div>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${sentimentBadge(
                      item.sentiment
                    )}`}
                  >
                    {item.sentiment}
                  </span>
                </div>

                <a
                  href={item.link}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 block text-xs font-semibold leading-snug text-[var(--text-primary)] hover:text-[var(--accent)]"
                >
                  {item.title}
                </a>
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2">
                <a
                  href={item.link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Read Source <ExternalLink className="h-2.5 w-2.5" />
                </a>

                {item.related_ticker && (
                  <button
                    type="button"
                    onClick={() => onAnalyzeTicker(item.related_ticker!)}
                    className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)] transition hover:opacity-85"
                  >
                    Analyze {item.related_ticker}
                    <ArrowRight className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
