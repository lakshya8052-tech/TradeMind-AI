'use client'

import { useState } from 'react'
import {
  ArrowUpRight,
  Brush,
  ChevronRight,
  Circle,
  Crosshair,
  Eraser,
  Eye,
  EyeOff,
  GitBranch,
  Lock,
  Minus,
  MousePointer,
  MoveHorizontal,
  Redo2,
  Ruler,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingUp,
  Triangle,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react'
import { DrawingToolId } from '@/types/trademind'

interface ToolOption {
  id: DrawingToolId
  label: string
  icon: typeof TrendingUp
}

interface ToolGroup {
  id: string
  label: string
  icon: typeof TrendingUp
  tools: ToolOption[]
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'trend',
    label: 'Trend Line Tools',
    icon: TrendingUp,
    tools: [
      { id: 'trend_line', label: 'Trend Line', icon: TrendingUp },
      { id: 'horizontal_line', label: 'Horizontal Line', icon: Minus },
      { id: 'vertical_line', label: 'Vertical Line', icon: SlidersHorizontal },
      { id: 'ray', label: 'Ray', icon: ArrowUpRight },
      { id: 'extended_line', label: 'Extended Line', icon: MoveHorizontal },
      { id: 'trend_angle', label: 'Trend Angle', icon: TrendingUp },
    ],
  },
  {
    id: 'channels',
    label: 'Channel Tools',
    icon: SlidersHorizontal,
    tools: [
      { id: 'parallel_channel', label: 'Parallel Channel', icon: SlidersHorizontal },
      { id: 'regression_trend', label: 'Regression Trend', icon: TrendingUp },
      { id: 'price_channel', label: 'Price Channel', icon: Minus },
    ],
  },
  {
    id: 'fib',
    label: 'Fibonacci Tools',
    icon: GitBranch,
    tools: [
      { id: 'fib_retracement', label: 'Fibonacci Retracement', icon: GitBranch },
      { id: 'fib_extension', label: 'Fibonacci Extension', icon: GitBranch },
      { id: 'fib_trend_extension', label: 'Trend-Based Fib Extension', icon: GitBranch },
    ],
  },
  {
    id: 'shapes',
    label: 'Shapes & Annotations',
    icon: Square,
    tools: [
      { id: 'rectangle', label: 'Rectangle', icon: Square },
      { id: 'circle', label: 'Circle / Ellipse', icon: Circle },
      { id: 'triangle', label: 'Triangle', icon: Triangle },
      { id: 'brush', label: 'Freehand Brush', icon: Brush },
      { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
      { id: 'text', label: 'Text Annotation', icon: Type },
    ],
  },
  {
    id: 'measure',
    label: 'Measurement Tools',
    icon: Ruler,
    tools: [
      { id: 'price_range', label: 'Price Range', icon: Ruler },
      { id: 'date_range', label: 'Date Range', icon: Ruler },
      { id: 'price_date_range', label: 'Price & Date Range', icon: Ruler },
    ],
  },
]

interface DrawingToolbarProps {
  activeTool: DrawingToolId
  drawingsHidden: boolean
  hasSelected: boolean
  selectedLocked: boolean
  canUndo: boolean
  canRedo: boolean
  drawingCount: number
  onSelectTool: (tool: DrawingToolId) => void
  onToggleHideAll: () => void
  onToggleLockSelected: () => void
  onRemoveSelected: () => void
  onClearAll: () => void
  onUndo: () => void
  onRedo: () => void
}

export function DrawingToolbar({
  activeTool,
  drawingsHidden,
  hasSelected,
  selectedLocked,
  canUndo,
  canRedo,
  drawingCount,
  onSelectTool,
  onToggleHideAll,
  onToggleLockSelected,
  onRemoveSelected,
  onClearAll,
  onUndo,
  onRedo,
}: DrawingToolbarProps) {
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const [lastSelectedPerGroup, setLastSelectedPerGroup] = useState<Record<string, ToolOption>>({
    trend: TOOL_GROUPS[0].tools[0],
    channels: TOOL_GROUPS[1].tools[0],
    fib: TOOL_GROUPS[2].tools[0],
    shapes: TOOL_GROUPS[3].tools[0],
    measure: TOOL_GROUPS[4].tools[0],
  })

  const btnClass = (active: boolean) =>
    `relative flex h-8 w-8 items-center justify-center rounded transition ${
      active
        ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
    }`

  return (
    <div className="relative z-20 flex w-10 shrink-0 flex-col items-center gap-1 border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 select-none">
      {/* Interaction: Cursor & Crosshair */}
      <button
        type="button"
        title="Cursor (Select / Move / Resize)"
        onClick={() => {
          onSelectTool('cursor')
          setOpenGroup(null)
        }}
        className={btnClass(activeTool === 'cursor')}
      >
        <MousePointer className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title="Crosshair (Pan & Inspect)"
        onClick={() => {
          onSelectTool('crosshair')
          setOpenGroup(null)
        }}
        className={btnClass(activeTool === 'crosshair')}
      >
        <Crosshair className="h-3.5 w-3.5" />
      </button>

      <div className="my-0.5 h-px w-6 bg-[var(--border-subtle)]" />

      {/* Tool Groups with Flyout Submenus */}
      {TOOL_GROUPS.map((group) => {
        const activeInGroup = group.tools.find((t) => t.id === activeTool)
        const currentTool = activeInGroup || lastSelectedPerGroup[group.id] || group.tools[0]
        const Icon = currentTool.icon
        const isGroupOpen = openGroup === group.id

        return (
          <div key={group.id} className="relative">
            <button
              type="button"
              title={`${group.label} (${currentTool.label})`}
              onClick={() => {
                if (activeTool === currentTool.id) {
                  setOpenGroup(isGroupOpen ? null : group.id)
                } else {
                  onSelectTool(currentTool.id)
                  setOpenGroup(group.id)
                }
              }}
              className={btnClass(Boolean(activeInGroup))}
            >
              <Icon className="h-3.5 w-3.5" />
              <ChevronRight className="absolute bottom-0.5 right-0.5 h-2 w-2 opacity-70" />
            </button>

            {isGroupOpen && (
              <div className="absolute left-full top-0 z-50 ml-1.5 w-52 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-sm">
                <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {group.label}
                </p>
                {group.tools.map((t) => {
                  const TIcon = t.icon
                  const isSel = activeTool === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setLastSelectedPerGroup((prev) => ({ ...prev, [group.id]: t }))
                        onSelectTool(t.id)
                        setOpenGroup(null)
                      }}
                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition ${
                        isSel
                          ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <TIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>{t.label}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      <div className="my-0.5 h-px w-6 bg-[var(--border-subtle)]" />

      {/* Undo / Redo */}
      <button
        type="button"
        title="Undo Drawing"
        disabled={!canUndo}
        onClick={onUndo}
        className={`${btnClass(false)} disabled:opacity-35`}
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title="Redo Drawing"
        disabled={!canRedo}
        onClick={onRedo}
        className={`${btnClass(false)} disabled:opacity-35`}
      >
        <Redo2 className="h-3.5 w-3.5" />
      </button>

      {/* Eraser / Lock / Hide / Delete / Clear */}
      <button
        type="button"
        title="Eraser (Click drawing to erase)"
        onClick={() => {
          onSelectTool('eraser')
          setOpenGroup(null)
        }}
        className={btnClass(activeTool === 'eraser')}
      >
        <Eraser className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title={selectedLocked ? 'Unlock Selected Drawing' : 'Lock Selected Drawing'}
        disabled={!hasSelected}
        onClick={onToggleLockSelected}
        className={`${btnClass(selectedLocked && hasSelected)} disabled:opacity-35`}
      >
        {selectedLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
      </button>

      <button
        type="button"
        title={drawingsHidden ? 'Show All Drawings' : 'Hide All Drawings'}
        onClick={onToggleHideAll}
        className={btnClass(drawingsHidden)}
      >
        {drawingsHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>

      <button
        type="button"
        title="Remove Selected Drawing"
        disabled={!hasSelected}
        onClick={onRemoveSelected}
        className={`${btnClass(false)} text-[var(--bear)] disabled:opacity-35`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title={`Clear All Drawings (${drawingCount})`}
        disabled={drawingCount === 0}
        onClick={onClearAll}
        className="mt-auto rounded px-1 py-0.5 text-[9px] font-bold text-[var(--bear)] transition hover:bg-[var(--bear-bg)] disabled:opacity-30"
      >
        CLR
      </button>
    </div>
  )
}
