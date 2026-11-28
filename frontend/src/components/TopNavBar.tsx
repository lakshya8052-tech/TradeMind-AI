'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import {
  Activity,
  Bell,
  CheckCheck,
  Database,
  Menu,
  Moon,
  Radio,
  Search,
  Sun,
  User,
} from 'lucide-react'
import {
  AppNotification,
  InstrumentItem,
  MarketStatusType,
  NavSectionId,
} from '@/types/trademind'
import { searchInstruments } from '@/lib/api'
import { useTheme } from '@/components/ThemeProvider'
import { MarketStatusBadge } from '@/components/DataStatusBadge'

interface TopNavBarProps {
  selectedMarket: 'NSE' | 'BSE' | 'INDEX'
  marketStatus: MarketStatusType
  autoPoll: boolean
  userName: string
  notifications: AppNotification[]
  onSelectMarket: (m: 'NSE' | 'BSE' | 'INDEX') => void
  onSelectSymbol: (symbol: string) => void
  onTogglePoll: () => void
  onOpenMobileSidebar: () => void
  onOpenImportModal: () => void
  onMarkAllRead: () => void
  onNavigate: (section: NavSectionId) => void
}

export function TopNavBar({
  selectedMarket,
  marketStatus,
  autoPoll,
  userName,
  notifications,
  onSelectMarket,
  onSelectSymbol,
  onTogglePoll,
  onOpenMobileSidebar,
  onOpenImportModal,
  onMarkAllRead,
  onNavigate,
}: TopNavBarProps) {
  const { theme, toggleTheme } = useTheme()
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<InstrumentItem[]>([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

  const searchRef = useRef<HTMLDivElement | null>(null)
  const notifRef = useRef<HTMLDivElement | null>(null)
  const profileRef = useRef<HTMLDivElement | null>(null)

  const unreadCount = notifications.filter((n) => !n.read).length

  useEffect(() => {
    const q = searchQuery.trim()
    const t = setTimeout(() => {
      searchInstruments(q, 14)
        .then(setSearchResults)
        .catch(() => {})
    }, 150)
    return () => clearTimeout(t)
  }, [searchQuery])

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false)
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false)
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const q = searchQuery.trim()
    if (!q) return
    if (searchResults.length > 0) {
      const exact = searchResults.find(
        (r) =>
          r.short_symbol.toUpperCase() === q.toUpperCase() ||
          r.symbol.toUpperCase() === q.toUpperCase()
      )
      onSelectSymbol((exact || searchResults[0]).symbol)
    } else {
      onSelectSymbol(q.toUpperCase())
    }
    setSearchOpen(false)
    setSearchQuery('')
  }

  return (
    <header className="sticky top-0 z-40 h-12 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-colors duration-150">
      <div className="flex h-full items-center justify-between gap-3 px-3 sm:px-4">
        {/* Left: Mobile Trigger + Brand + Market Selector + Status */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="rounded p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
            title="Open Navigation"
          >
            <Menu className="h-4 w-4 stroke-[1.75]" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="flex items-center gap-2 text-left"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-fg)]">
              <Activity className="h-4 w-4 stroke-[2]" />
            </div>
            <div className="hidden items-center gap-1.5 sm:flex">
              <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                TradeMind AI
              </span>
              <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--accent)]">
                TERMINAL
              </span>
            </div>
          </button>

          {/* Selected Market Switcher (Teal Active) */}
          <div className="hidden items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 md:flex">
            {(['NSE', 'BSE', 'INDEX'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onSelectMarket(m)}
                className={`rounded px-2.5 py-0.5 text-[11px] font-semibold transition-colors duration-150 ${
                  selectedMarket === m
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m === 'INDEX' ? 'INDICES' : m}
              </button>
            ))}
          </div>

          <div className="hidden xl:block">
            <MarketStatusBadge status={marketStatus} />
          </div>
        </div>

        {/* Center: Prominent Global Stock Search */}
        <div ref={searchRef} className="relative max-w-lg flex-1">
          <form onSubmit={handleSubmit}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--accent)]" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setSearchOpen(true)
              }}
              placeholder="Search Indian stocks, indices, or company names (RELIANCE, TCS, NIFTY)..."
              className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-input)] py-1.5 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
            />
          </form>

          {searchOpen && searchResults.length > 0 && (
            <div className="absolute left-0 right-0 z-50 mt-1 max-h-80 overflow-y-auto rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-sm">
              {searchResults.map((item) => (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => {
                    onSelectSymbol(item.symbol)
                    setSearchOpen(false)
                    setSearchQuery('')
                  }}
                  className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left transition hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {item.short_symbol}{' '}
                      <span className="font-mono text-[10px] font-normal text-[var(--text-muted)]">
                        {item.symbol}
                      </span>
                    </p>
                    <p className="truncate text-[10px] text-[var(--text-secondary)]">
                      {item.name}
                    </p>
                  </div>
                  <span className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                    {item.exchange}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Poll + Instruments + Notifications + Theme Toggle + User Profile */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePoll}
            title="Toggle 30s controlled market polling"
            className={`hidden items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition sm:inline-flex ${
              autoPoll
                ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Radio className="h-3 w-3 stroke-[1.75]" />
            {autoPoll ? 'Poll 30s' : 'Poll'}
          </button>

          <button
            type="button"
            onClick={onOpenImportModal}
            title="Import / Update Instrument Master"
            className="hidden items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:inline-flex"
          >
            <Database className="h-3 w-3 stroke-[1.75] text-[var(--accent-secondary)]" />
            Instruments
          </button>

          {/* Notifications */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              title="Notifications"
              className="relative rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Bell className="h-3.5 w-3.5 stroke-[1.75]" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--accent)] text-[9px] font-bold text-[var(--accent-fg)]">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 z-50 mt-1.5 w-80 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 shadow-sm">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    Market &amp; Terminal Alerts
                  </span>
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent)] hover:underline"
                  >
                    <CheckCheck className="h-3 w-3" />
                    Mark read
                  </button>
                </div>
                <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                      No alerts yet.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded border p-2 text-xs ${
                          n.read
                            ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] opacity-75'
                            : 'border-[var(--accent)]/35 bg-[var(--accent-soft)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">{n.title}</span>
                          <span className="text-[10px] text-[var(--text-muted)]">{n.time}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{n.detail}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--accent)]"
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 stroke-[1.75]" />
            ) : (
              <Moon className="h-3.5 w-3.5 stroke-[1.75]" />
            )}
          </button>

          {/* Profile Menu */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
            >
              <User className="h-3.5 w-3.5 stroke-[1.75] text-[var(--accent)]" />
              <span className="hidden md:inline">{userName}</span>
            </button>
            {profileOpen && (
              <div className="absolute right-0 z-50 mt-1.5 w-48 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-sm">
                {(
                  [
                    ['my-watchlists', 'My Watchlists'],
                    ['saved-charts', 'Saved Chart Layouts'],
                    ['trade-journal', 'Trade Journal'],
                    ['settings', 'Terminal Settings'],
                  ] as const
                ).map(([sec, label]) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      onNavigate(sec)
                      setProfileOpen(false)
                    }}
                    className="block w-full rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
