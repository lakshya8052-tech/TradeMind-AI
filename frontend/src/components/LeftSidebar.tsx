'use client'

import {
  Activity,
  BarChart3,
  Bookmark,
  BookOpen,
  BrainCircuit,
  CandlestickChart as CandleIcon,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  GitCompare,
  Globe,
  Grid,
  History,
  Layers,
  LayoutDashboard,
  Save,
  Settings,
  Swords,
  User,
  X,
} from 'lucide-react'
import { NavSectionId } from '@/types/trademind'

interface NavItem {
  id: NavSectionId
  label: string
  icon: typeof LayoutDashboard
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'MAIN',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'market-watch', label: 'Market Watch', icon: Activity },
      { id: 'explore-stocks', label: 'Explore Stocks', icon: Compass },
      { id: 'indices', label: 'Indices', icon: Globe },
    ],
  },
  {
    title: 'TRADING',
    items: [
      { id: 'advanced-chart', label: 'Advanced Chart', icon: CandleIcon },
      { id: 'technical-analysis', label: 'Technical Analysis', icon: BarChart3 },
      { id: 'mtf-analysis', label: 'Multi-Timeframe', icon: Layers },
      { id: 'heatmap', label: 'Market Heatmap', icon: Grid },
    ],
  },
  {
    title: 'AI INTELLIGENCE',
    items: [
      { id: 'ai-council', label: 'AI Strategy Council', icon: BrainCircuit },
      { id: 'strategy-conflicts', label: 'Strategy Conflicts', icon: GitCompare },
      { id: 'historical-patterns', label: 'Historical Patterns', icon: History },
      { id: 'bull-bear-battle', label: 'Bull vs Bear Battle', icon: Swords },
      { id: 'ai-reports', label: 'AI Intelligence Reports', icon: FileText },
    ],
  },
  {
    title: 'PERSONAL',
    items: [
      { id: 'my-watchlists', label: 'My Watchlists', icon: Bookmark },
      { id: 'saved-charts', label: 'Saved Charts', icon: Save },
      { id: 'trade-journal', label: 'Trade Journal', icon: BookOpen },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
]

interface LeftSidebarProps {
  activeSection: NavSectionId
  collapsed: boolean
  mobileOpen: boolean
  userName: string
  activeProvider: string
  onSelectSection: (id: NavSectionId) => void
  onToggleCollapse: () => void
  onCloseMobile: () => void
}

export function LeftSidebar({
  activeSection,
  collapsed,
  mobileOpen,
  userName,
  activeProvider,
  onSelectSection,
  onToggleCollapse,
  onCloseMobile,
}: LeftSidebarProps) {
  const renderSidebarBody = (isMobile: boolean) => {
    const isCompact = !isMobile && collapsed
    return (
      <div className="flex h-full flex-col justify-between bg-[var(--bg-sidebar)] text-[var(--text-primary)] transition-colors duration-150">
        {/* Sidebar Header / Collapse Toggle */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2.5">
          {!isCompact && (
            <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
              Workspace
            </span>
          )}
          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="ml-auto rounded p-1 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4 stroke-[1.75]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              className={`${
                isCompact ? 'mx-auto' : 'ml-auto'
              } rounded p-1 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]`}
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4 stroke-[1.75]" />
              ) : (
                <ChevronLeft className="h-4 w-4 stroke-[1.75]" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        <div className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              {!isCompact ? (
                <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
                  {group.title}
                </p>
              ) : (
                <div className="mx-auto my-1.5 h-px w-6 bg-[var(--border-subtle)]" />
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon
                  const isActive = activeSection === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={isCompact ? item.label : undefined}
                      onClick={() => {
                        onSelectSection(item.id)
                        if (isMobile) onCloseMobile()
                      }}
                      className={`group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs transition-colors duration-150 ${
                        isCompact ? 'justify-center px-0' : ''
                      } ${
                        isActive
                          ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                          : 'font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute bottom-1 left-0 top-1 w-0.5 rounded-r bg-[var(--accent)]" />
                      )}
                      <Icon className="h-4 w-4 shrink-0 stroke-[1.75]" />
                      {!isCompact && <span className="truncate">{item.label}</span>}

                      {isCompact && (
                        <span className="pointer-events-none absolute left-full z-50 ml-2 hidden whitespace-nowrap rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] shadow-md group-hover:block">
                          {item.label}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        {/* User Profile Section at Bottom */}
        <div className="border-t border-[var(--border-subtle)] p-2.5">
          <button
            type="button"
            onClick={() => {
              onSelectSection('settings')
              if (isMobile) onCloseMobile()
            }}
            title={isCompact ? `${userName} · AI: ${activeProvider}` : undefined}
            className={`flex w-full items-center gap-2.5 rounded-md p-1.5 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)] ${
              isCompact ? 'justify-center' : ''
            }`}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent)]">
              <User className="h-3.5 w-3.5 stroke-[1.75]" />
            </div>
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {userName}
                </p>
                <p className="truncate text-[10px] text-[var(--text-secondary)]">
                  Engine: {activeProvider}
                </p>
              </div>
            )}
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <aside
        className={`hidden shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 lg:block ${
          collapsed ? 'w-14' : 'w-56'
        }`}
      >
        <div className="sticky top-12 h-[calc(100vh-3rem)]">{renderSidebarBody(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full w-64 border-r border-[var(--border-subtle)] shadow-md">
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  )
}
