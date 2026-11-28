'use client'

import { useCallback, useEffect, useRef } from 'react'
import { IChartApi, ISeriesApi, Logical, UTCTimestamp } from 'lightweight-charts'
import {
  CandleBar,
  ChartAnnotationCategory,
  ChartAnnotationItem,
} from '@/types/trademind'
import { useTheme } from '@/components/ThemeProvider'

interface AIChartOverlayProps {
  chart: IChartApi | null
  series: ISeriesApi<'Candlestick' | 'Bar' | 'Line' | 'Area' | 'Baseline' | 'Histogram'> | null
  candles: CandleBar[]
  annotations: ChartAnnotationItem[]
  visible: boolean
  enabledCategories: Record<ChartAnnotationCategory, boolean>
  selectedId: string | null
  hoveredId: string | null
  canvasRefOut?: React.MutableRefObject<HTMLCanvasElement | null>
  onHoverAnnotation: (ann: ChartAnnotationItem | null, pos?: { x: number; y: number }) => void
  onSelectAnnotation: (ann: ChartAnnotationItem | null) => void
}

function findClosestBarIndex(candles: CandleBar[], targetTime: number): number {
  if (candles.length === 0) return 0
  let lo = 0
  let hi = candles.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (candles[mid].time === targetTime) return mid
    if (candles[mid].time < targetTime) lo = mid + 1
    else hi = mid - 1
  }
  if (lo >= candles.length) return candles.length - 1
  if (hi < 0) return 0
  return Math.abs(candles[lo].time - targetTime) < Math.abs(candles[hi].time - targetTime) ? lo : hi
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  if (h.length !== 6) return `rgba(0, 214, 178, ${alpha})`
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

interface HitRegion {
  ann: ChartAnnotationItem
  kind: 'line' | 'point' | 'box'
  x1: number
  y1: number
  x2: number
  y2: number
}

/**
 * Layer 3 & 4 Canvas Renderer for Deterministic AI Chart Annotations.
 * - Uses Lightweight Charts timeToCoordinate / logicalToCoordinate & priceToCoordinate APIs.
 * - Non-blocking (`pointer-events-none`) so chart interactions & user DrawingOverlay stay intact.
 * - Redraws automatically on zoom, pan, resize, and data/theme changes.
 */
export function AIChartOverlay({
  chart,
  series,
  candles,
  annotations,
  visible,
  enabledCategories,
  selectedId,
  hoveredId,
  canvasRefOut,
  onHoverAnnotation,
  onSelectAnnotation,
}: AIChartOverlayProps) {
  const { theme } = useTheme()
  const localCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const hitRegionsRef = useRef<HitRegion[]>([])

  const resolveColor = useCallback(
    (rawHex: string) => {
      if (theme === 'light') {
        if (rawHex.toUpperCase() === '#22C55E') return '#16A34A'
        if (rawHex.toUpperCase() === '#F43F5E') return '#E11D48'
        if (rawHex.toUpperCase() === '#00D6B2') return '#009F87'
        if (rawHex.toUpperCase() === '#38BDF8') return '#0284C7'
        if (rawHex.toUpperCase() === '#F59E0B') return '#D97706'
      }
      return rawHex
    },
    [theme]
  )

  const timeToX = useCallback(
    (ts: number): number | null => {
      if (!chart || candles.length === 0) return null
      const tsScale = chart.timeScale()
      const direct = tsScale.timeToCoordinate(ts as UTCTimestamp)
      if (direct !== null && Number.isFinite(direct)) return direct
      const idx = findClosestBarIndex(candles, ts)
      const logicalCoord = tsScale.logicalToCoordinate(idx as Logical)
      return logicalCoord !== null && Number.isFinite(logicalCoord) ? logicalCoord : null
    },
    [chart, candles]
  )

  const priceToY = useCallback(
    (price: number): number | null => {
      if (!series || !Number.isFinite(price)) return null
      const y = series.priceToCoordinate(price)
      return y !== null && Number.isFinite(y) ? y : null
    },
    [series]
  )

  const redraw = useCallback(() => {
    const canvas = localCanvasRef.current
    if (!canvas) return
    const parent = canvas.parentElement
    if (!parent) return

    const dpr = window.devicePixelRatio || 1
    const w = parent.clientWidth
    const h = parent.clientHeight
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    hitRegionsRef.current = []

    if (!visible || !chart || !series || candles.length === 0) return

    const filtered = annotations.filter((a) => enabledCategories[a.category])
    const labelBg = theme === 'dark' ? 'rgba(13, 20, 33, 0.90)' : 'rgba(255, 255, 255, 0.94)'
    const labelText = theme === 'dark' ? '#F1F5F9' : '#0F172A'

    const drawPill = (text: string, x: number, y: number, strokeCol: string, highlighted = false) => {
      ctx.save()
      ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif'
      const padX = 5
      const tw = ctx.measureText(text).width
      const boxW = tw + padX * 2
      const boxH = 16
      const clampedX = Math.max(4, Math.min(w - boxW - 58, x))
      const clampedY = Math.max(4, Math.min(h - boxH - 4, y))
      ctx.fillStyle = labelBg
      ctx.strokeStyle = highlighted ? strokeCol : hexToRgba(strokeCol, 0.55)
      ctx.lineWidth = highlighted ? 1.5 : 1
      ctx.beginPath()
      ctx.roundRect(clampedX, clampedY, boxW, boxH, 3)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = strokeCol
      ctx.fillText(text, clampedX + padX, clampedY + 11.5)
      ctx.restore()
    }

    // 1. Background zones first (TREND_ZONE, CONSOLIDATION_BOX, SUPPORT_ZONE, RESISTANCE_ZONE, RISK_REWARD_ZONE)
    filtered.forEach((ann) => {
      const col = resolveColor(ann.color)
      const isHighlight = ann.id === selectedId || ann.id === hoveredId

      if (
        (ann.type === 'TREND_ZONE' ||
          ann.type === 'CONSOLIDATION_BOX' ||
          ann.type === 'SUPPORT_ZONE' ||
          ann.type === 'RESISTANCE_ZONE' ||
          ann.type === 'RISK_REWARD_ZONE' ||
          ann.type === 'PATTERN') &&
        ann.start_time &&
        ann.end_time &&
        ann.price_low !== undefined &&
        ann.price_low !== null &&
        ann.price_high !== undefined &&
        ann.price_high !== null
      ) {
        const x1Raw = timeToX(ann.start_time)
        const x2Raw = timeToX(ann.end_time)
        const yTop = priceToY(ann.price_high)
        const yBot = priceToY(ann.price_low)
        if (x1Raw === null || x2Raw === null || yTop === null || yBot === null) return

        const x1 = Math.min(x1Raw, x2Raw)
        const x2 = Math.max(x1Raw, x2Raw) + (ann.type === 'SUPPORT_ZONE' || ann.type === 'RESISTANCE_ZONE' ? 28 : 0)
        const y1 = Math.min(yTop, yBot)
        const y2 = Math.max(yTop, yBot)
        const boxH = Math.max(4, y2 - y1)
        const boxW = Math.max(12, x2 - x1)

        ctx.save()
        const baseAlpha =
          ann.type === 'RISK_REWARD_ZONE'
            ? 0.14
            : ann.type === 'SUPPORT_ZONE' || ann.type === 'RESISTANCE_ZONE'
              ? 0.1
              : ann.type === 'PATTERN'
                ? 0.08
                : 0.06
        ctx.fillStyle = hexToRgba(col, isHighlight ? baseAlpha + 0.08 : baseAlpha)
        ctx.fillRect(x1, y1, boxW, boxH)

        ctx.strokeStyle = hexToRgba(col, isHighlight ? 0.95 : 0.45)
        ctx.lineWidth = isHighlight ? 1.8 : 1
        if (ann.type === 'PATTERN' && ann.status === 'DEVELOPING') {
          ctx.setLineDash([5, 4])
        } else if (ann.type === 'CONSOLIDATION_BOX') {
          ctx.setLineDash([4, 3])
        } else {
          ctx.setLineDash([])
        }
        ctx.strokeRect(x1, y1, boxW, boxH)

        // Draw crisp level line for major S/R center
        if ((ann.type === 'SUPPORT_ZONE' || ann.type === 'RESISTANCE_ZONE') && ann.price) {
          const ym = priceToY(ann.price)
          if (ym !== null) {
            ctx.beginPath()
            ctx.setLineDash(ann.is_major ? [] : [4, 4])
            ctx.strokeStyle = hexToRgba(col, isHighlight ? 1 : 0.75)
            ctx.lineWidth = ann.is_major ? 1.5 : 1
            ctx.moveTo(x1, ym)
            ctx.lineTo(Math.min(w - 56, x2 + 24), ym)
            ctx.stroke()
            drawPill(ann.label, Math.min(w - 170, Math.max(8, x1 + 4)), ym - 18, col, isHighlight)
          }
        } else if (ann.type === 'TREND_ZONE' || ann.type === 'CONSOLIDATION_BOX') {
          drawPill(ann.label, x1 + 6, y1 + 4, col, isHighlight)
        } else if (ann.type === 'RISK_REWARD_ZONE') {
          drawPill(ann.label, x1 + 6, y1 + boxH / 2 - 8, col, isHighlight)
        } else if (ann.type === 'PATTERN') {
          drawPill(ann.label, x1 + 6, Math.max(4, y1 - 18), col, isHighlight)
        }
        ctx.restore()

        hitRegionsRef.current.push({ ann, kind: 'box', x1, y1, x2: x1 + boxW, y2: y1 + boxH })
      }
    })

    // 2. Trendlines & Swing Point Markers
    filtered.forEach((ann) => {
      const col = resolveColor(ann.color)
      const isHighlight = ann.id === selectedId || ann.id === hoveredId

      if (ann.type === 'TRENDLINE' && ann.start && ann.end) {
        const x1 = timeToX(ann.start.time)
        const y1 = priceToY(ann.start.price)
        const x2 = timeToX(ann.end.time)
        const y2 = priceToY(ann.end.price)
        if (x1 === null || y1 === null || x2 === null || y2 === null) return

        // Project ray slightly right to latest candle bar for readability
        const maxX = timeToX(candles[candles.length - 1].time) ?? x2
        let endX = x2
        let endY = y2
        if (Math.abs(x2 - x1) > 4 && maxX > x2) {
          const slope = (y2 - y1) / (x2 - x1)
          endX = Math.min(w - 54, maxX)
          endY = y1 + slope * (endX - x1)
        }

        ctx.save()
        ctx.strokeStyle = col
        ctx.lineWidth = isHighlight ? 2.6 : 2
        ctx.setLineDash([])
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(endX, endY)
        ctx.stroke()

        // Pivot anchor dots
        ;[
          [x1, y1],
          [x2, y2],
        ].forEach(([px, py]) => {
          ctx.fillStyle = labelBg
          ctx.beginPath()
          ctx.arc(px, py, 3.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        })

        drawPill(ann.label, (x1 + x2) / 2 - 36, (y1 + y2) / 2 - 20, col, isHighlight)
        ctx.restore()

        hitRegionsRef.current.push({ ann, kind: 'line', x1, y1, x2: endX, y2: endY })
      } else if (ann.type === 'SWING_POINT' && ann.start_time && ann.price) {
        const x = timeToX(ann.start_time)
        const y = priceToY(ann.price)
        if (x === null || y === null) return
        const isHigh = ann.label === 'HH' || ann.label === 'LH' || ann.label === 'SH'
        const yOff = isHigh ? -20 : 6

        ctx.save()
        ctx.font = '700 9px ui-sans-serif, system-ui, sans-serif'
        const tw = ctx.measureText(ann.label).width
        const bw = tw + 8
        const bh = 14
        const bx = x - bw / 2
        const by = y + yOff
        ctx.fillStyle = isHighlight ? col : labelBg
        ctx.strokeStyle = col
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(bx, by, bw, bh, 3)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = isHighlight ? labelText : col
        ctx.fillText(ann.label, bx + 4, by + 10)
        ctx.restore()

        hitRegionsRef.current.push({ ann, kind: 'point', x1: bx, y1: by, x2: bx + bw, y2: by + bh })
      }
    })
  }, [
    visible,
    chart,
    series,
    candles,
    annotations,
    enabledCategories,
    selectedId,
    hoveredId,
    theme,
    resolveColor,
    timeToX,
    priceToY,
  ])

  useEffect(() => {
    if (canvasRefOut) {
      canvasRefOut.current = localCanvasRef.current
    }
  }, [canvasRefOut])

  // Synchronize redraw cleanly with Lightweight Charts zoom, pan, resize, and crosshair hover/click
  useEffect(() => {
    let raf = 0
    const scheduleRedraw = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(redraw)
    }
    scheduleRedraw()

    if (!chart) return () => cancelAnimationFrame(raf)
    chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleRedraw)
    window.addEventListener('resize', scheduleRedraw)

    const findHit = (x: number, y: number): ChartAnnotationItem | null => {
      // Check swing points & trendlines before larger zone boxes
      const ordered = [...hitRegionsRef.current].sort((a, b) => {
        const wA = a.kind === 'point' ? 0 : a.kind === 'line' ? 1 : 2
        const wB = b.kind === 'point' ? 0 : b.kind === 'line' ? 1 : 2
        return wA - wB
      })
      for (const reg of ordered) {
        if (reg.kind === 'point' || reg.kind === 'box') {
          if (x >= reg.x1 - 4 && x <= reg.x2 + 4 && y >= reg.y1 - 4 && y <= reg.y2 + 4) {
            return reg.ann
          }
        } else if (reg.kind === 'line') {
          if (distToSegment(x, y, reg.x1, reg.y1, reg.x2, reg.y2) <= 7) {
            return reg.ann
          }
        }
      }
      return null
    }

    const onCrosshair = (param: { point?: { x: number; y: number } }) => {
      if (!param.point || !visible) {
        onHoverAnnotation(null)
        return
      }
      const hit = findHit(param.point.x, param.point.y)
      onHoverAnnotation(hit, hit ? { x: param.point.x, y: param.point.y } : undefined)
    }

    const onClick = (param: { point?: { x: number; y: number } }) => {
      if (!param.point || !visible) return
      const hit = findHit(param.point.x, param.point.y)
      if (hit) onSelectAnnotation(hit)
    }

    chart.subscribeCrosshairMove(onCrosshair)
    chart.subscribeClick(onClick)

    return () => {
      cancelAnimationFrame(raf)
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(scheduleRedraw)
        chart.unsubscribeCrosshairMove(onCrosshair)
        chart.unsubscribeClick(onClick)
      } catch {
        // ignore if disposed
      }
      window.removeEventListener('resize', scheduleRedraw)
    }
  }, [chart, redraw, visible, onHoverAnnotation, onSelectAnnotation])

  return (
    <canvas
      ref={localCanvasRef}
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
    />
  )
}
