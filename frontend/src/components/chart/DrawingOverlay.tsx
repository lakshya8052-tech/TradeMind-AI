'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { IChartApi, ISeriesApi, Logical } from 'lightweight-charts'
import { Lock, Trash2, Type, Unlock } from 'lucide-react'
import {
  CandleBar,
  DrawingAnchor,
  DrawingObject,
  DrawingToolId,
  LineStyleType,
} from '@/types/trademind'
import { computeLinearRegressionChannel } from '@/lib/indicators'
import { useTheme } from '@/components/ThemeProvider'

interface PixelPoint {
  x: number
  y: number
}

interface DrawingOverlayProps {
  chart: IChartApi | null
  series: ISeriesApi<'Candlestick' | 'Bar' | 'Line' | 'Area' | 'Baseline' | 'Histogram'> | null
  candles: CandleBar[]
  symbol: string
  activeTool: DrawingToolId
  drawings: DrawingObject[]
  selectedId: string | null
  drawingsHidden: boolean
  canvasRefOut: React.MutableRefObject<HTMLCanvasElement | null>
  onSelectDrawing: (id: string | null) => void
  onChangeDrawings: (next: DrawingObject[]) => void
  onToolUsed: () => void
}

const PRESET_COLORS = ['#00D6B2', '#38BDF8', '#22C55E', '#F43F5E', '#F59E0B', '#A78BFA', '#64748B']

const THREE_POINT_TOOLS = new Set<DrawingToolId>([
  'parallel_channel',
  'fib_trend_extension',
  'triangle',
])

const ONE_CLICK_TOOLS = new Set<DrawingToolId>(['horizontal_line', 'vertical_line', 'text'])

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

function distToSegment(p: PixelPoint, a: PixelPoint, b: PixelPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx === 0 && dy === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function setDash(ctx: CanvasRenderingContext2D, style: LineStyleType, width: number) {
  if (style === 'dashed') ctx.setLineDash([6 + width, 4])
  else if (style === 'dotted') ctx.setLineDash([2, 3])
  else ctx.setLineDash([])
}

function formatDuration(secDiff: number): string {
  const abs = Math.abs(Math.round(secDiff))
  const days = Math.floor(abs / 86400)
  const hrs = Math.floor((abs % 86400) / 3600)
  const mins = Math.floor((abs % 3600) / 60)
  if (days > 0) return `${days}d ${hrs}h`
  if (hrs > 0) return `${hrs}h ${mins}m`
  return `${mins}m`
}

export function DrawingOverlay({
  chart,
  series,
  candles,
  symbol,
  activeTool,
  drawings,
  selectedId,
  drawingsHidden,
  canvasRefOut,
  onSelectDrawing,
  onChangeDrawings,
  onToolUsed,
}: DrawingOverlayProps) {
  const { theme } = useTheme()
  const defaultStrokeColor = theme === 'dark' ? '#00D6B2' : '#009F87'
  const labelBgColor = theme === 'dark' ? 'rgba(13, 20, 33, 0.92)' : 'rgba(255, 255, 255, 0.95)'
  const labelTextColor = theme === 'dark' ? '#F1F5F9' : '#0F172A'
  const anchorFillColor = theme === 'dark' ? '#111C2D' : '#FFFFFF'

  const localCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const [draft, setDraft] = useState<DrawingObject | null>(null)
  const [threePtStage, setThreePtStage] = useState<0 | 1 | 2>(0)
  const [textModal, setTextModal] = useState<{
    x: number
    y: number
    anchor: DrawingAnchor
    editingId?: string
    value: string
  } | null>(null)

  const dragStateRef = useRef<{
    mode: 'create' | 'move' | 'resize'
    drawingId: string
    anchorIdx?: number
    startLogical: number
    startPrice: number
    origAnchors: DrawingAnchor[]
  } | null>(null)

  const toAnchor = useCallback(
    (x: number, y: number): DrawingAnchor | null => {
      if (!chart || !series || candles.length === 0) return null
      const logical = chart.timeScale().coordinateToLogical(x)
      const price = series.coordinateToPrice(y)
      if (logical === null || price === null) return null
      const idx = Math.max(0, Math.min(candles.length - 1, Math.round(logical)))
      return {
        time: candles[idx].time,
        barOffset: Number((logical - idx).toFixed(4)),
        price: Number(price),
      }
    },
    [chart, series, candles]
  )

  const anchorToLogical = useCallback(
    (anchor: DrawingAnchor): number => {
      if (candles.length === 0) return 0
      const idx = findClosestBarIndex(candles, anchor.time)
      return idx + (anchor.barOffset || 0)
    },
    [candles]
  )

  const toPixel = useCallback(
    (anchor: DrawingAnchor): PixelPoint | null => {
      if (!chart || !series || candles.length === 0) return null
      const logical = anchorToLogical(anchor)
      const x = chart.timeScale().logicalToCoordinate(logical as Logical)
      const y = series.priceToCoordinate(anchor.price)
      if (x === null || y === null) return null
      return { x, y }
    },
    [chart, series, candles, anchorToLogical]
  )

  const renderDrawing = useCallback(
    (ctx: CanvasRenderingContext2D, d: DrawingObject, w: number, h: number, isSelected: boolean) => {
      if (!d.visible) return
      const pts = d.anchors.map(toPixel)
      if (pts.some((p) => p === null)) return
      const p = pts as PixelPoint[]
      if (p.length === 0) return

      ctx.save()
      ctx.strokeStyle = d.color
      ctx.fillStyle = d.color
      ctx.lineWidth = d.lineWidth
      setDash(ctx, d.lineStyle, d.lineWidth)

      const drawLabel = (text: string, x: number, y: number, bg = labelBgColor) => {
        ctx.save()
        ctx.setLineDash([])
        ctx.font = '600 11px Inter, system-ui, sans-serif'
        const padX = 5
        const metrics = ctx.measureText(text)
        const boxW = metrics.width + padX * 2
        const boxH = 18
        ctx.fillStyle = bg
        ctx.strokeStyle = d.color
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(x, y - boxH / 2, boxW, boxH, 3)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = labelTextColor
        ctx.fillText(text, x + padX, y + 4)
        ctx.restore()
      }

      switch (d.tool) {
        case 'horizontal_line': {
          const y = p[0].y
          ctx.beginPath()
          ctx.moveTo(0, y)
          ctx.lineTo(w, y)
          ctx.stroke()
          drawLabel(d.anchors[0].price.toFixed(2), w - 68, y)
          break
        }
        case 'vertical_line': {
          const x = p[0].x
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.lineTo(x, h)
          ctx.stroke()
          break
        }
        case 'trend_line': {
          if (p.length < 2) break
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          ctx.stroke()
          break
        }
        case 'ray': {
          if (p.length < 2) break
          const dx = p[1].x - p[0].x
          const dy = p[1].y - p[0].y
          const len = Math.hypot(dx, dy) || 1
          const scale = Math.max(w, h) * 2
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[0].x + (dx / len) * scale, p[0].y + (dy / len) * scale)
          ctx.stroke()
          break
        }
        case 'extended_line': {
          if (p.length < 2) break
          const dx = p[1].x - p[0].x
          const dy = p[1].y - p[0].y
          const len = Math.hypot(dx, dy) || 1
          const scale = Math.max(w, h) * 2
          ctx.beginPath()
          ctx.moveTo(p[0].x - (dx / len) * scale, p[0].y - (dy / len) * scale)
          ctx.lineTo(p[0].x + (dx / len) * scale, p[0].y + (dy / len) * scale)
          ctx.stroke()
          break
        }
        case 'trend_angle': {
          if (p.length < 2) break
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          ctx.stroke()
          // Horizontal baseline + angle arc
          ctx.save()
          ctx.setLineDash([3, 3])
          ctx.globalAlpha = 0.6
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[0].y)
          ctx.stroke()
          ctx.restore()
          const angleRad = Math.atan2(-(p[1].y - p[0].y), p[1].x - p[0].x)
          const angleDeg = (angleRad * 180) / Math.PI
          const dPrice = d.anchors[1].price - d.anchors[0].price
          drawLabel(`${angleDeg.toFixed(1)}° (${dPrice >= 0 ? '+' : ''}${dPrice.toFixed(2)})`, p[1].x + 6, p[1].y)
          break
        }
        case 'arrow': {
          if (p.length < 2) break
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          ctx.stroke()
          const angle = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x)
          const headLen = 11 + d.lineWidth * 2
          ctx.setLineDash([])
          ctx.beginPath()
          ctx.moveTo(p[1].x, p[1].y)
          ctx.lineTo(p[1].x - headLen * Math.cos(angle - Math.PI / 6), p[1].y - headLen * Math.sin(angle - Math.PI / 6))
          ctx.moveTo(p[1].x, p[1].y)
          ctx.lineTo(p[1].x - headLen * Math.cos(angle + Math.PI / 6), p[1].y - headLen * Math.sin(angle + Math.PI / 6))
          ctx.stroke()
          break
        }
        case 'parallel_channel': {
          if (p.length < 2) break
          const off = p[2] ? { x: p[2].x - p[0].x, y: p[2].y - p[0].y } : { x: 0, y: -40 }
          const p2 = { x: p[0].x + off.x, y: p[0].y + off.y }
          const p3 = { x: p[1].x + off.x, y: p[1].y + off.y }
          ctx.save()
          ctx.globalAlpha = 0.1
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          ctx.lineTo(p3.x, p3.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          ctx.moveTo(p2.x, p2.y)
          ctx.lineTo(p3.x, p3.y)
          ctx.stroke()
          ctx.save()
          ctx.setLineDash([4, 4])
          ctx.globalAlpha = 0.65
          ctx.beginPath()
          ctx.moveTo((p[0].x + p2.x) / 2, (p[0].y + p2.y) / 2)
          ctx.lineTo((p[1].x + p3.x) / 2, (p[1].y + p3.y) / 2)
          ctx.stroke()
          ctx.restore()
          break
        }
        case 'regression_trend': {
          if (p.length < 2 || !series) break
          const i0 = Math.max(0, Math.min(candles.length - 1, Math.round(anchorToLogical(d.anchors[0]))))
          const i1 = Math.max(0, Math.min(candles.length - 1, Math.round(anchorToLogical(d.anchors[1]))))
          const start = Math.min(i0, i1)
          const end = Math.max(i0, i1)
          const slice = candles.slice(start, end + 1).map((c) => c.close)
          const reg = computeLinearRegressionChannel(slice)
          const yStartMid = series.priceToCoordinate(reg.intercept)
          const yEndMid = series.priceToCoordinate(reg.intercept + reg.slope * Math.max(0, slice.length - 1))
          const yStartUp = series.priceToCoordinate(reg.intercept + 2 * reg.stdDev)
          const yEndUp = series.priceToCoordinate(reg.intercept + reg.slope * Math.max(0, slice.length - 1) + 2 * reg.stdDev)
          const yStartLo = series.priceToCoordinate(reg.intercept - 2 * reg.stdDev)
          const yEndLo = series.priceToCoordinate(reg.intercept + reg.slope * Math.max(0, slice.length - 1) - 2 * reg.stdDev)
          const xStart = chart?.timeScale().logicalToCoordinate(start as Logical)
          const xEnd = chart?.timeScale().logicalToCoordinate(end as Logical)
          if (
            xStart !== null &&
            xStart !== undefined &&
            xEnd !== null &&
            xEnd !== undefined &&
            yStartMid !== null &&
            yEndMid !== null &&
            yStartUp !== null &&
            yEndUp !== null &&
            yStartLo !== null &&
            yEndLo !== null
          ) {
            ctx.save()
            ctx.globalAlpha = 0.1
            ctx.beginPath()
            ctx.moveTo(xStart, yStartUp)
            ctx.lineTo(xEnd, yEndUp)
            ctx.lineTo(xEnd, yEndLo)
            ctx.lineTo(xStart, yStartLo)
            ctx.closePath()
            ctx.fill()
            ctx.restore()

            ctx.beginPath()
            ctx.moveTo(xStart, yStartMid)
            ctx.lineTo(xEnd, yEndMid)
            ctx.stroke()

            ctx.save()
            ctx.setLineDash([4, 4])
            ctx.beginPath()
            ctx.moveTo(xStart, yStartUp)
            ctx.lineTo(xEnd, yEndUp)
            ctx.moveTo(xStart, yStartLo)
            ctx.lineTo(xEnd, yEndLo)
            ctx.stroke()
            ctx.restore()
          }
          break
        }
        case 'price_channel': {
          if (p.length < 2) break
          const minX = Math.min(p[0].x, p[1].x)
          const maxX = Math.max(p[0].x, p[1].x)
          const minY = Math.min(p[0].y, p[1].y)
          const maxY = Math.max(p[0].y, p[1].y)
          ctx.save()
          ctx.globalAlpha = 0.1
          ctx.fillRect(minX, minY, maxX - minX, maxY - minY)
          ctx.restore()
          ctx.beginPath()
          ctx.moveTo(minX, minY)
          ctx.lineTo(maxX, minY)
          ctx.moveTo(minX, maxY)
          ctx.lineTo(maxX, maxY)
          ctx.stroke()
          ctx.save()
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(minX, (minY + maxY) / 2)
          ctx.lineTo(maxX, (minY + maxY) / 2)
          ctx.stroke()
          ctx.restore()
          break
        }
        case 'fib_retracement':
        case 'fib_extension':
        case 'fib_trend_extension': {
          if (p.length < 2 || !series) break
          const minX = Math.min(...p.map((pt) => pt.x))
          const maxX = Math.max(minX + 120, Math.max(...p.map((pt) => pt.x)))
          const levels =
            d.tool === 'fib_retracement'
              ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]
              : [0, 0.618, 1, 1.272, 1.618, 2.618]
          const pA = d.anchors[0].price
          const pB = d.anchors[1].price
          const pC = d.tool === 'fib_trend_extension' && d.anchors[2] ? d.anchors[2].price : pA
          const diff = pB - pA

          // Guide line A->B
          ctx.save()
          ctx.setLineDash([3, 3])
          ctx.globalAlpha = 0.55
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          if (p[2]) ctx.lineTo(p[2].x, p[2].y)
          ctx.stroke()
          ctx.restore()

          levels.forEach((lvl) => {
            const levelPrice =
              d.tool === 'fib_retracement'
                ? pB - diff * lvl
                : d.tool === 'fib_trend_extension'
                  ? pC + diff * lvl
                  : pA + diff * lvl
            const yLvl = series.priceToCoordinate(levelPrice)
            if (yLvl === null) return
            ctx.beginPath()
            ctx.moveTo(minX, yLvl)
            ctx.lineTo(maxX, yLvl)
            ctx.stroke()
            ctx.save()
            ctx.setLineDash([])
            ctx.font = '600 10px Inter, system-ui, sans-serif'
            ctx.fillText(`${lvl.toFixed(3)} (${levelPrice.toFixed(2)})`, minX + 4, yLvl - 3)
            ctx.restore()
          })
          break
        }
        case 'rectangle': {
          if (p.length < 2) break
          const x = Math.min(p[0].x, p[1].x)
          const y = Math.min(p[0].y, p[1].y)
          const rw = Math.abs(p[1].x - p[0].x)
          const rh = Math.abs(p[1].y - p[0].y)
          ctx.save()
          ctx.globalAlpha = d.fillOpacity ?? 0.12
          ctx.fillRect(x, y, rw, rh)
          ctx.restore()
          ctx.strokeRect(x, y, rw, rh)
          break
        }
        case 'circle': {
          if (p.length < 2) break
          const cx = (p[0].x + p[1].x) / 2
          const cy = (p[0].y + p[1].y) / 2
          const rx = Math.max(4, Math.abs(p[1].x - p[0].x) / 2)
          const ry = Math.max(4, Math.abs(p[1].y - p[0].y) / 2)
          ctx.save()
          ctx.globalAlpha = d.fillOpacity ?? 0.1
          ctx.beginPath()
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
          ctx.beginPath()
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
          ctx.stroke()
          break
        }
        case 'triangle': {
          if (p.length < 2) break
          const third = p[2] || { x: (p[0].x + p[1].x) / 2, y: p[0].y - 50 }
          ctx.save()
          ctx.globalAlpha = d.fillOpacity ?? 0.12
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          ctx.lineTo(third.x, third.y)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          ctx.lineTo(p[1].x, p[1].y)
          ctx.lineTo(third.x, third.y)
          ctx.closePath()
          ctx.stroke()
          break
        }
        case 'brush': {
          if (p.length < 2) break
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.beginPath()
          ctx.moveTo(p[0].x, p[0].y)
          for (let i = 1; i < p.length; i++) {
            ctx.lineTo(p[i].x, p[i].y)
          }
          ctx.stroke()
          break
        }
        case 'text': {
          const label = d.text || 'Note'
          drawLabel(label, p[0].x, p[0].y)
          break
        }
        case 'price_range':
        case 'date_range':
        case 'price_date_range': {
          if (p.length < 2) break
          const x = Math.min(p[0].x, p[1].x)
          const y = Math.min(p[0].y, p[1].y)
          const rw = Math.abs(p[1].x - p[0].x)
          const rh = Math.abs(p[1].y - p[0].y)
          ctx.save()
          ctx.globalAlpha = 0.14
          ctx.fillRect(x, y, rw, rh)
          ctx.restore()
          ctx.strokeRect(x, y, rw, rh)

          const dp = d.anchors[1].price - d.anchors[0].price
          const pct = d.anchors[0].price !== 0 ? (dp / d.anchors[0].price) * 100 : 0
          const bars = Math.abs(Math.round(anchorToLogical(d.anchors[1]) - anchorToLogical(d.anchors[0])))
          const dur = formatDuration(d.anchors[1].time - d.anchors[0].time)

          let text = ''
          if (d.tool === 'price_range') {
            text = `${dp >= 0 ? '+' : ''}${dp.toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`
          } else if (d.tool === 'date_range') {
            text = `${bars} bars · ${dur}`
          } else {
            text = `${dp >= 0 ? '+' : ''}${dp.toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) | ${bars} bars (${dur})`
          }
          drawLabel(text, x + 4, y - 12)
          break
        }
      }

      // Draw anchor handles when selected
      if (isSelected) {
        ctx.setLineDash([])
        const handleAnchors = d.tool === 'brush' ? [p[0], p[p.length - 1]] : p
        handleAnchors.forEach((pt) => {
          ctx.fillStyle = anchorFillColor
          ctx.strokeStyle = d.color
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        })
      }

      ctx.restore()
    },
    [toPixel, anchorToLogical, candles, series, chart, labelBgColor, labelTextColor, anchorFillColor]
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

    if (drawingsHidden) return
    drawings.forEach((d) => renderDrawing(ctx, d, w, h, d.id === selectedId))
    if (draft) renderDrawing(ctx, draft, w, h, true)
  }, [drawings, draft, selectedId, drawingsHidden, renderDrawing])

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
    return () => {
      cancelAnimationFrame(raf)
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(scheduleRedraw)
      } catch {
        // ignore if chart already disposed
      }
      window.removeEventListener('resize', scheduleRedraw)
    }
  }, [chart, redraw])

  // Hit-testing in pixel space
  const hitTest = useCallback(
    (x: number, y: number): { drawing: DrawingObject; anchorIdx?: number } | null => {
      const pClick = { x, y }
      const canvas = localCanvasRef.current
      const w = canvas?.clientWidth || 800
      const h = canvas?.clientHeight || 400

      for (let i = drawings.length - 1; i >= 0; i--) {
        const d = drawings[i]
        if (!d.visible) continue
        const pts = d.anchors.map(toPixel)
        if (pts.some((pt) => pt === null)) continue
        const p = pts as PixelPoint[]

        // Check anchors first
        if (d.tool !== 'brush') {
          for (let aIdx = 0; aIdx < p.length; aIdx++) {
            if (Math.hypot(x - p[aIdx].x, y - p[aIdx].y) <= 9) {
              return { drawing: d, anchorIdx: aIdx }
            }
          }
        }

        if (d.tool === 'horizontal_line' && Math.abs(y - p[0].y) <= 7) return { drawing: d }
        if (d.tool === 'vertical_line' && Math.abs(x - p[0].x) <= 7) return { drawing: d }
        if (d.tool === 'text' && Math.abs(x - p[0].x) <= 60 && Math.abs(y - p[0].y) <= 16) {
          return { drawing: d }
        }
        if (d.tool === 'brush') {
          for (let j = 1; j < p.length; j++) {
            if (distToSegment(pClick, p[j - 1], p[j]) <= 7) return { drawing: d }
          }
          continue
        }
        if (
          d.tool === 'rectangle' ||
          d.tool === 'price_range' ||
          d.tool === 'date_range' ||
          d.tool === 'price_date_range' ||
          d.tool === 'price_channel'
        ) {
          if (p.length >= 2) {
            const minX = Math.min(p[0].x, p[1].x) - 6
            const maxX = Math.max(p[0].x, p[1].x) + 6
            const minY = Math.min(p[0].y, p[1].y) - 6
            const maxY = Math.max(p[0].y, p[1].y) + 6
            if (x >= minX && x <= maxX && y >= minY && y <= maxY) return { drawing: d }
          }
        }
        if (p.length >= 2) {
          if (d.tool === 'extended_line' || d.tool === 'ray') {
            const dx = p[1].x - p[0].x
            const dy = p[1].y - p[0].y
            const len = Math.hypot(dx, dy) || 1
            const farA =
              d.tool === 'ray' ? p[0] : { x: p[0].x - (dx / len) * w, y: p[0].y - (dy / len) * h }
            const farB = { x: p[0].x + (dx / len) * w, y: p[0].y + (dy / len) * h }
            if (distToSegment(pClick, farA, farB) <= 7) return { drawing: d }
          } else if (distToSegment(pClick, p[0], p[1]) <= 8) {
            return { drawing: d }
          }
          if (p[2] && (distToSegment(pClick, p[1], p[2]) <= 8 || distToSegment(pClick, p[0], p[2]) <= 8)) {
            return { drawing: d }
          }
          if (d.tool.startsWith('fib_')) {
            const minX = Math.min(...p.map((pt) => pt.x))
            const maxX = Math.max(minX + 120, Math.max(...p.map((pt) => pt.x)))
            const minY = Math.min(...p.map((pt) => pt.y)) - 8
            const maxY = Math.max(...p.map((pt) => pt.y)) + 8
            if (x >= minX && x <= maxX && y >= minY && y <= maxY) return { drawing: d }
          }
        }
      }
      return null
    },
    [drawings, toPixel]
  )

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const anchor = toAnchor(x, y)
    if (!anchor) return

    if (activeTool === 'eraser') {
      const hit = hitTest(x, y)
      if (hit) {
        onChangeDrawings(drawings.filter((d) => d.id !== hit.drawing.id))
        if (selectedId === hit.drawing.id) onSelectDrawing(null)
      }
      return
    }

    if (activeTool === 'cursor') {
      const hit = hitTest(x, y)
      if (!hit) {
        onSelectDrawing(null)
        return
      }
      onSelectDrawing(hit.drawing.id)
      if (hit.drawing.locked) return

      const logical = chart?.timeScale().coordinateToLogical(x) ?? 0
      const price = series?.coordinateToPrice(y) ?? anchor.price
      dragStateRef.current = {
        mode: hit.anchorIdx !== undefined ? 'resize' : 'move',
        drawingId: hit.drawing.id,
        anchorIdx: hit.anchorIdx,
        startLogical: logical,
        startPrice: Number(price),
        origAnchors: hit.drawing.anchors.map((a) => ({ ...a })),
      }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    if (activeTool === 'crosshair') return

    // 3-point tool stage 2 commit
    if (THREE_POINT_TOOLS.has(activeTool) && threePtStage === 2 && draft) {
      const finalObj: DrawingObject = { ...draft, anchors: [draft.anchors[0], draft.anchors[1], anchor] }
      onChangeDrawings([...drawings, finalObj])
      onSelectDrawing(finalObj.id)
      setDraft(null)
      setThreePtStage(0)
      onToolUsed()
      return
    }

    // 1-click tools
    if (ONE_CLICK_TOOLS.has(activeTool)) {
      if (activeTool === 'text') {
        setTextModal({ x, y, anchor, value: '' })
        return
      }
      const newObj: DrawingObject = {
        id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tool: activeTool as DrawingObject['tool'],
        anchors: [anchor],
        color: defaultStrokeColor,
        lineWidth: 2,
        lineStyle: activeTool === 'vertical_line' ? 'dashed' : 'solid',
        locked: false,
        visible: true,
      }
      onChangeDrawings([...drawings, newObj])
      onSelectDrawing(newObj.id)
      onToolUsed()
      return
    }

    // Start 2-point / brush / 3-point draft
    const newDraft: DrawingObject = {
      id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool: activeTool as DrawingObject['tool'],
      anchors: activeTool === 'brush' ? [anchor] : [anchor, anchor],
      color: defaultStrokeColor,
      lineWidth: 2,
      lineStyle: 'solid',
      locked: false,
      visible: true,
    }
    setDraft(newDraft)
    if (THREE_POINT_TOOLS.has(activeTool)) setThreePtStage(1)
    dragStateRef.current = {
      mode: 'create',
      drawingId: newDraft.id,
      startLogical: 0,
      startPrice: 0,
      origAnchors: [],
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const anchor = toAnchor(x, y)
    if (!anchor) return

    if (THREE_POINT_TOOLS.has(activeTool) && threePtStage === 2 && draft) {
      setDraft({ ...draft, anchors: [draft.anchors[0], draft.anchors[1], anchor] })
      return
    }

    const drag = dragStateRef.current
    if (!drag) return

    if (drag.mode === 'create' && draft) {
      if (draft.tool === 'brush') {
        const last = draft.anchors[draft.anchors.length - 1]
        const lastPx = toPixel(last)
        if (!lastPx || Math.hypot(x - lastPx.x, y - lastPx.y) >= 4) {
          setDraft({ ...draft, anchors: [...draft.anchors, anchor] })
        }
      } else {
        setDraft({ ...draft, anchors: [draft.anchors[0], anchor] })
      }
      return
    }

    if (drag.mode === 'resize' && drag.anchorIdx !== undefined) {
      const next = drawings.map((d) => {
        if (d.id !== drag.drawingId) return d
        const updated = [...d.anchors]
        updated[drag.anchorIdx!] = anchor
        return { ...d, anchors: updated }
      })
      onChangeDrawings(next)
      return
    }

    if (drag.mode === 'move') {
      const currLogical = chart?.timeScale().coordinateToLogical(x) ?? drag.startLogical
      const currPrice = Number(series?.coordinateToPrice(y) ?? drag.startPrice)
      const dLogical = currLogical - drag.startLogical
      const dPrice = currPrice - drag.startPrice

      const next = drawings.map((d) => {
        if (d.id !== drag.drawingId) return d
        const moved = drag.origAnchors.map((orig) => {
          const origLogical = anchorToLogical(orig)
          const targetLogical = origLogical + dLogical
          const idx = Math.max(0, Math.min(candles.length - 1, Math.round(targetLogical)))
          return {
            time: candles[idx].time,
            barOffset: Number((targetLogical - idx).toFixed(4)),
            price: orig.price + dPrice,
          }
        })
        return { ...d, anchors: moved }
      })
      onChangeDrawings(next)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current
    if (!drag) return
    dragStateRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }

    if (drag.mode === 'create' && draft) {
      if (THREE_POINT_TOOLS.has(draft.tool) && threePtStage === 1) {
        setThreePtStage(2)
        return
      }
      onChangeDrawings([...drawings, draft])
      onSelectDrawing(draft.id)
      setDraft(null)
      setThreePtStage(0)
      onToolUsed()
    }
  }

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const hit = hitTest(x, y)
    if (hit && hit.drawing.tool === 'text') {
      setTextModal({
        x,
        y,
        anchor: hit.drawing.anchors[0],
        editingId: hit.drawing.id,
        value: hit.drawing.text || '',
      })
    }
  }

  const commitTextModal = () => {
    if (!textModal) return
    const clean = textModal.value.trim()
    if (clean) {
      if (textModal.editingId) {
        onChangeDrawings(
          drawings.map((d) => (d.id === textModal.editingId ? { ...d, text: clean } : d))
        )
      } else {
        const newObj: DrawingObject = {
          id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: 'text',
          anchors: [textModal.anchor],
          color: defaultStrokeColor,
          lineWidth: 2,
          lineStyle: 'solid',
          locked: false,
          visible: true,
          text: clean,
        }
        onChangeDrawings([...drawings, newObj])
        onSelectDrawing(newObj.id)
      }
      onToolUsed()
    }
    setTextModal(null)
  }

  const selectedDrawing = drawings.find((d) => d.id === selectedId) || null
  const interactive = activeTool !== 'crosshair'

  return (
    <>
      <canvas
        ref={(el) => {
          localCanvasRef.current = el
          canvasRefOut.current = el
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        className={`absolute inset-0 z-10 ${
          interactive ? 'pointer-events-auto' : 'pointer-events-none'
        } ${
          activeTool === 'cursor'
            ? 'cursor-default'
            : activeTool === 'eraser'
              ? 'cursor-not-allowed'
              : 'cursor-crosshair'
        }`}
        aria-label={`Chart Drawing Overlay for ${symbol}`}
      />

      {/* 3-point helper hint */}
      {threePtStage === 2 && (
        <div className="pointer-events-none absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded border border-[var(--accent)]/40 bg-[var(--bg-surface)]/95 px-3 py-1 text-[11px] font-semibold text-[var(--accent)] shadow">
          Click 3rd point to complete {activeTool.replace(/_/g, ' ')}
        </div>
      )}

      {/* Text Annotation Inline Popover */}
      {textModal && (
        <div
          style={{ left: Math.min(textModal.x, 360), top: Math.max(8, textModal.y - 20) }}
          className="absolute z-30 flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-sm"
        >
          <Type className="h-3.5 w-3.5 text-[var(--accent)]" />
          <input
            type="text"
            autoFocus
            value={textModal.value}
            onChange={(e) => setTextModal({ ...textModal, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTextModal()
              if (e.key === 'Escape') setTextModal(null)
            }}
            placeholder="Annotation text..."
            className="w-44 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            onClick={commitTextModal}
            className="rounded bg-[var(--accent)] px-2 py-1 text-[11px] font-bold text-[var(--accent-fg)]"
          >
            Save
          </button>
        </div>
      )}

      {/* Selected Drawing Floating Properties Toolbar */}
      {selectedDrawing && !drawingsHidden && (
        <div className="absolute right-16 top-2 z-20 flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 px-2.5 py-1.5 shadow-sm backdrop-blur">
          <span className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
            {selectedDrawing.tool.replace(/_/g, ' ')}
          </span>
          <div className="h-3.5 w-px bg-[var(--border-subtle)]" />
          <div className="flex items-center gap-1">
            {PRESET_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() =>
                  onChangeDrawings(
                    drawings.map((d) => (d.id === selectedDrawing.id ? { ...d, color: col } : d))
                  )
                }
                style={{ backgroundColor: col }}
                className={`h-3.5 w-3.5 rounded-full border ${
                  selectedDrawing.color === col ? 'border-white ring-1 ring-[var(--accent)]' : 'border-slate-500/40'
                }`}
              />
            ))}
          </div>
          <div className="h-3.5 w-px bg-[var(--border-subtle)]" />
          {/* Line Width */}
          {[1, 2, 3, 4].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() =>
                onChangeDrawings(
                  drawings.map((d) => (d.id === selectedDrawing.id ? { ...d, lineWidth: w } : d))
                )
              }
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                selectedDrawing.lineWidth === w
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {w}px
            </button>
          ))}
          <div className="h-3.5 w-px bg-[var(--border-subtle)]" />
          {/* Line Style */}
          {(['solid', 'dashed', 'dotted'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() =>
                onChangeDrawings(
                  drawings.map((d) => (d.id === selectedDrawing.id ? { ...d, lineStyle: st } : d))
                )
              }
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                selectedDrawing.lineStyle === st
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {st}
            </button>
          ))}
          <div className="h-3.5 w-px bg-[var(--border-subtle)]" />
          <button
            type="button"
            title={selectedDrawing.locked ? 'Unlock' : 'Lock'}
            onClick={() =>
              onChangeDrawings(
                drawings.map((d) => (d.id === selectedDrawing.id ? { ...d, locked: !d.locked } : d))
              )
            }
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            {selectedDrawing.locked ? (
              <Lock className="h-3 w-3 text-[var(--warn)]" />
            ) : (
              <Unlock className="h-3 w-3" />
            )}
          </button>
          <button
            type="button"
            title="Delete Drawing"
            onClick={() => {
              onChangeDrawings(drawings.filter((d) => d.id !== selectedDrawing.id))
              onSelectDrawing(null)
            }}
            className="rounded p-1 text-[var(--bear)] hover:bg-[var(--bear-bg)]"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}
    </>
  )
}
