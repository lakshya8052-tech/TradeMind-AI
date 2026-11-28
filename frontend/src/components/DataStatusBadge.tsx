'use client'

import { DataFreshnessType, MarketStatusType } from '@/types/trademind'

export function DataStatusBadge({ status }: { status: DataFreshnessType }) {
  const styles: Record<DataFreshnessType, string> = {
    LIVE: 'border-[var(--bull)]/30 bg-[var(--bull-bg)] text-[var(--bull)]',
    DELAYED: 'border-[var(--warn)]/30 bg-[var(--warn-bg)] text-[var(--warn)]',
    HISTORICAL:
      'border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]',
    STALE: 'border-[var(--bear)]/30 bg-[var(--bear-bg)] text-[var(--bear)]',
  }

  const dotStyles: Record<DataFreshnessType, string> = {
    LIVE: 'bg-[var(--bull)]',
    DELAYED: 'bg-[var(--warn)]',
    HISTORICAL: 'bg-[var(--accent-secondary)]',
    STALE: 'bg-[var(--bear)]',
  }

  return (
    <span
      title={
        status === 'DELAYED'
          ? 'Yahoo Finance free feed is delayed (not an exchange tick stream)'
          : status === 'HISTORICAL'
            ? 'Historical session OHLCV data'
            : status === 'STALE'
              ? 'Showing cached data after upstream fetch warning'
              : 'Live feed'
      }
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${styles[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotStyles[status]}`} />
      {status}
    </span>
  )
}

export function MarketStatusBadge({ status }: { status: MarketStatusType }) {
  const isOpen = status === 'OPEN'
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
        isOpen
          ? 'border-[var(--bull)]/30 bg-[var(--bull-bg)] text-[var(--bull)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isOpen ? 'bg-[var(--bull)]' : 'bg-[var(--text-muted)]'
        }`}
      />
      NSE/BSE {status}
    </span>
  )
}
