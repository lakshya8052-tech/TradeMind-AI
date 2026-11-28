'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  LogicalRange,
  PriceScaleMode,
  Time,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts'
import {
  AlertTriangle,
  Camera,
  Eraser,
  Eye,
  EyeOff,
  FolderOpen,
  GitCompare,
  Loader2,
  Maximize2,
  Minimize2,
  Radar,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  Sliders,
  Star,
  X,
} from 'lucide-react'
import {
  CandleBar,
  CandlesResponse,
  ChartAnalysisPayload,
  ChartAnnotationCategory,
  ChartAnnotationItem,
  ChartInterval,
  ChartRange,
  ChartSettings,
  ChartType,
  DrawingObject,
  DrawingToolId,
  IndicatorInstance,
  SavedChartLayout,
} from '@/types/trademind'
import { fetchCandles, formatPrice, formatVolume } from '@/lib/api'
import {
  calcATR,
  calcBollinger,
  calcCCI,
  calcEMA,
  calcIchimoku,
  calcKeltner,
  calcMACD,
  calcMFI,
  calcOBV,
  calcRSI,
  calcSMA,
  calcStochRSI,
  calcSupertrend,
  computeHeikinAshi,
  computeSessionVWAP,
  createIndicatorInstance,
  formatIndicatorLabel,
} from '@/lib/indicators'
import { useTheme } from '@/components/ThemeProvider'
import { DataStatusBadge } from '@/components/DataStatusBadge'
import { DrawingToolbar } from '@/components/chart/DrawingToolbar'
import { DrawingOverlay } from '@/components/chart/DrawingOverlay'
import { AIChartOverlay } from '@/components/chart/AIChartOverlay'
import { AIChartInsightsPanel } from '@/components/chart/AIChartInsightsPanel'
import { IndicatorModal } from '@/components/chart/IndicatorModal'
import {
  ChartSettingsModal,
  DEFAULT_CHART_SETTINGS,
} from '@/components/chart/ChartSettingsModal'

const TIMEFRAMES: { value: ChartInterval; label: string }[] = [
  { value: '1m', label: '1m' },
  { value: '3m', label: '3m' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1H' },
  { value: '2h', label: '2H' },
  { value: '4h', label: '4H' },
  { value: '1d', label: '1D' },
  { value: '1wk', label: '1W' },
  { value: '1mo', label: '1M' },
]

const RANGES: { value: ChartRange; label: string }[] = [
  { value: '1d', label: '1D' },
  { value: '5d', label: '5D' },
  { value: '1mo', label: '1M' },
  { value: '3mo', label: '3M' },
  { value: '6mo', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: '5y', label: '5Y' },
  { value: 'max', label: 'MAX' },
]

const CHART_TYPES: { value: ChartType; label: string }[] = [
  { value: 'candlestick', label: 'Candlestick' },
  { value: 'hollow', label: 'Hollow Candles' },
  { value: 'ohlc', label: 'OHLC Bars' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'baseline', label: 'Baseline' },
  { value: 'heikin_ashi', label: 'Heikin Ashi' },
  { value: 'histogram', label: 'Histogram' },
]

const INTRADAY_SET = new Set<ChartInterval>(['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h'])

function formatISTTime(timeVal: Time, isIntraday: boolean): string {
  const unixSec = typeof timeVal === 'number' ? timeVal : 0
  if (!unixSec) return ''
  const dt = new Date(unixSec * 1000)
  if (isIntraday) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt)
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  }).format(dt)
}

interface AdvancedChartEditorProps {
  symbol: string
  candleData: CandlesResponse | null
  interval: ChartInterval
  range: ChartRange
  loading: boolean
  error: string | null
  isStarred: boolean
  invalidationPrice?: number | null
  resistancePrice?: number | null
  chartAnalysis?: ChartAnalysisPayload | null
  aiAnalysisLoading?: boolean
  savedLayouts: SavedChartLayout[]
  activeIndicators: IndicatorInstance[]
  chartSettings: ChartSettings
  onChangeIndicators: (next: IndicatorInstance[]) => void
  onChangeSettings: (next: ChartSettings) => void
  onIntervalChange: (tf: ChartInterval) => void
  onRangeChange: (r: ChartRange) => void
  onRefresh: () => void
  onRefreshAIAnalysis?: () => void
  onClearAIAnnotations?: () => void
  onToggleWatchlist: (sym: string) => void
  onSaveLayout: (layout: SavedChartLayout) => void
  onLoadLayout: (layout: SavedChartLayout) => void
}

export function AdvancedChartEditor({
  symbol,
  candleData,
  interval,
  range,
  loading,
  error,
  isStarred,
  invalidationPrice,
  resistancePrice,
  chartAnalysis = null,
  aiAnalysisLoading = false,
  savedLayouts,
  activeIndicators,
  chartSettings,
  onChangeIndicators,
  onChangeSettings,
  onIntervalChange,
  onRangeChange,
  onRefresh,
  onRefreshAIAnalysis,
  onClearAIAnnotations,
  onToggleWatchlist,
  onSaveLayout,
  onLoadLayout,
}: AdvancedChartEditorProps) {
  const { theme } = useTheme()
  const mainContainerRef = useRef<HTMLDivElement | null>(null)
  const subPaneRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const mainChartApiRef = useRef<IChartApi | null>(null)
  const drawingCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const aiCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const priceLinesRef = useRef<IPriceLine[]>([])
  const aiSetupLinesRef = useRef<IPriceLine[]>([])

  // Layer 3 & 4 AI Annotations State (isolated cleanly from User Drawings)
  const [aiVisible, setAiVisible] = useState(true)
  const [aiCategories, setAiCategories] = useState<Record<ChartAnnotationCategory, boolean>>({
    TREND: true,
    LEVELS: true,
    PATTERNS: true,
    SETUP: true,
  })
  const [aiMenuOpen, setAiMenuOpen] = useState(false)
  const [aiCleared, setAiCleared] = useState(false)
  const [selectedAiId, setSelectedAiId] = useState<string | null>(null)
  const [hoveredAi, setHoveredAi] = useState<{
    ann: ChartAnnotationItem
    pos: { x: number; y: number }
  } | null>(null)

  const [chartType, setChartType] = useState<ChartType>('candlestick')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [indicatorModalOpen, setIndicatorModalOpen] = useState(false)
  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false)
  const [saveLayoutName, setSaveLayoutName] = useState('')

  // Compare stocks
  const [compareInput, setCompareInput] = useState('')
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareSymbol, setCompareSymbol] = useState<string | null>(null)
  const [compareBars, setCompareBars] = useState<CandleBar[]>([])

  // Drawings + Undo/Redo per symbol
  const [activeTool, setActiveTool] = useState<DrawingToolId>('crosshair')
  const [drawings, setDrawings] = useState<DrawingObject[]>([])
  const [undoStack, setUndoStack] = useState<DrawingObject[][]>([])
  const [redoStack, setRedoStack] = useState<DrawingObject[][]>([])
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null)
  const [drawingsHidden, setDrawingsHidden] = useState(false)

  // Chart refs passed to DrawingOverlay
  const [chartState, setChartState] = useState<{
    chart: IChartApi | null
    series: ISeriesApi<'Candlestick' | 'Bar' | 'Line' | 'Area' | 'Baseline' | 'Histogram'> | null
  }>({ chart: null, series: null })

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const candles = useMemo(() => candleData?.candles ?? [], [candleData])
  const isIntraday = INTRADAY_SET.has(interval)

  // Load saved drawings whenever symbol changes
  useEffect(() => {
    setSelectedDrawingId(null)
    setUndoStack([])
    setRedoStack([])
    try {
      const raw = localStorage.getItem(`trademind_drawings_v1:${symbol}`)
      setDrawings(raw ? JSON.parse(raw) : [])
    } catch {
      setDrawings([])
    }
  }, [symbol])

  const commitDrawings = useCallback(
    (next: DrawingObject[]) => {
      setUndoStack((prev) => [...prev.slice(-24), drawings])
      setRedoStack([])
      setDrawings(next)
      try {
        localStorage.setItem(`trademind_drawings_v1:${symbol}`, JSON.stringify(next))
      } catch {
        // ignore
      }
    },
    [drawings, symbol]
  )

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return
    const previous = undoStack[undoStack.length - 1]
    setRedoStack((r) => [...r, drawings])
    setUndoStack((u) => u.slice(0, -1))
    setDrawings(previous)
    try {
      localStorage.setItem(`trademind_drawings_v1:${symbol}`, JSON.stringify(previous))
    } catch {
      // ignore
    }
  }, [undoStack, drawings, symbol])

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    setUndoStack((u) => [...u, drawings])
    setRedoStack((r) => r.slice(0, -1))
    setDrawings(next)
    try {
      localStorage.setItem(`trademind_drawings_v1:${symbol}`, JSON.stringify(next))
    } catch {
      // ignore
    }
  }, [redoStack, drawings, symbol])

  // Fetch compare symbol candles if active
  useEffect(() => {
    if (!compareSymbol) {
      setCompareBars([])
      return
    }
    fetchCandles(compareSymbol, interval, range, false)
      .then((res) => setCompareBars(res.candles))
      .catch(() => setCompareBars([]))
  }, [compareSymbol, interval, range])

  // Escape key exits fullscreen
  useEffect(() => {
    if (!isFullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isFullscreen])

  // Precompute all active indicator arrays deterministically
  const computedIndicators = useMemo(() => {
    const closes = candles.map((c) => c.close)
    const map: Record<string, Record<string, (number | null)[]>> = {}

    activeIndicators.forEach((ind) => {
      if (!ind.visible) return
      switch (ind.id) {
        case 'ema':
          map[ind.uid] = { val: calcEMA(closes, ind.params.period ?? 20) }
          break
        case 'sma':
          map[ind.uid] = { val: calcSMA(closes, ind.params.period ?? 50) }
          break
        case 'vwap':
          map[ind.uid] = { val: computeSessionVWAP(candles, isIntraday) }
          break
        case 'supertrend': {
          const st = calcSupertrend(candles, ind.params.period ?? 10, ind.params.multiplier ?? 3)
          map[ind.uid] = { val: st.value, dir: st.direction }
          break
        }
        case 'ichimoku': {
          const ich = calcIchimoku(
            candles,
            ind.params.tenkan ?? 9,
            ind.params.kijun ?? 26,
            ind.params.senkouB ?? 52
          )
          map[ind.uid] = {
            tenkan: ich.tenkan,
            kijun: ich.kijun,
            spanA: ich.spanA,
            spanB: ich.spanB,
          }
          break
        }
        case 'bb': {
          const b = calcBollinger(closes, ind.params.period ?? 20, ind.params.stdDev ?? 2)
          map[ind.uid] = { upper: b.upper, middle: b.middle, lower: b.lower }
          break
        }
        case 'keltner': {
          const k = calcKeltner(candles, ind.params.period ?? 20, ind.params.multiplier ?? 2)
          map[ind.uid] = { upper: k.upper, middle: k.middle, lower: k.lower }
          break
        }
        case 'rsi':
          map[ind.uid] = { val: calcRSI(closes, ind.params.period ?? 14) }
          break
        case 'macd': {
          const m = calcMACD(
            closes,
            ind.params.fast ?? 12,
            ind.params.slow ?? 26,
            ind.params.signal ?? 9
          )
          map[ind.uid] = { macd: m.macd, signal: m.signal, hist: m.hist }
          break
        }
        case 'stoch_rsi': {
          const sr = calcStochRSI(
            closes,
            ind.params.rsiPeriod ?? 14,
            ind.params.stochPeriod ?? 14,
            ind.params.kSmooth ?? 3,
            ind.params.dSmooth ?? 3
          )
          map[ind.uid] = { k: sr.k, d: sr.d }
          break
        }
        case 'cci':
          map[ind.uid] = { val: calcCCI(candles, ind.params.period ?? 20) }
          break
        case 'atr':
          map[ind.uid] = { val: calcATR(candles, ind.params.period ?? 14) }
          break
        case 'volume_sma': {
          const vols = candles.map((c) => c.volume)
          map[ind.uid] = { vol: vols, sma: calcSMA(vols, ind.params.period ?? 20) }
          break
        }
        case 'obv':
          map[ind.uid] = { val: calcOBV(candles) }
          break
        case 'mfi':
          map[ind.uid] = { val: calcMFI(candles, ind.params.period ?? 14) }
          break
      }
    })
    return map
  }, [candles, activeIndicators, isIntraday])

  const separatePaneIndicators = useMemo(
    () => activeIndicators.filter((i) => i.visible && i.pane === 'separate'),
    [activeIndicators]
  )

  // Build & sync Lightweight Charts instances
  useEffect(() => {
    const mainEl = mainContainerRef.current
    if (!mainEl || candles.length === 0) return

    const bgColor =
      chartSettings.customBgColor || (theme === 'dark' ? '#111C2D' : '#FFFFFF')
    const gridColor = theme === 'dark' ? '#26364A' : '#E2E8F0'
    const textColor = theme === 'dark' ? '#94A3B8' : '#64748B'
    const borderColor = theme === 'dark' ? '#26364A' : '#E2E8F0'
    const crosshairColor = theme === 'dark' ? '#64748B' : '#94A3B8'
    const crosshairLabelBg = theme === 'dark' ? '#172438' : '#0F172A'
    const bullColor = chartSettings.bullColor || (theme === 'dark' ? '#22C55E' : '#16A34A')
    const bearColor = chartSettings.bearColor || (theme === 'dark' ? '#F43F5E' : '#E11D48')
    const priceLineColor = theme === 'dark' ? '#00D6B2' : '#009F87'
    const skyAccent = theme === 'dark' ? '#38BDF8' : '#0284C7'

    const paneCount = separatePaneIndicators.length
    const mainHeight = isFullscreen
      ? Math.max(300, window.innerHeight - 190 - paneCount * 115)
      : Math.max(380, 460 - Math.min(2, paneCount) * 30)

    const priceScaleMode =
      chartSettings.scaleMode === 'logarithmic'
        ? PriceScaleMode.Logarithmic
        : chartSettings.scaleMode === 'percentage'
          ? PriceScaleMode.Percentage
          : PriceScaleMode.Normal

    const baseOpts = {
      layout: {
        background: { type: ColorType.Solid, color: bgColor },
        textColor,
        fontSize: 11,
      },
      grid: {
        vertLines: { color: gridColor, visible: chartSettings.showGrid },
        horzLines: { color: gridColor, visible: chartSettings.showGrid },
      },
      crosshair: {
        mode:
          chartSettings.crosshairMode === 'magnet'
            ? CrosshairMode.Magnet
            : CrosshairMode.Normal,
        vertLine: { color: crosshairColor, labelBackgroundColor: crosshairLabelBg },
        horzLine: { color: crosshairColor, labelBackgroundColor: crosshairLabelBg },
      },
      rightPriceScale: {
        visible: chartSettings.showPriceScale,
        borderColor,
        autoScale: chartSettings.autoScale,
        mode: priceScaleMode,
      },
      localization: {
        timeFormatter: (timeVal: Time) => formatISTTime(timeVal, isIntraday),
      },
      timeScale: {
        visible: chartSettings.showTimeScale,
        borderColor,
        barSpacing: chartSettings.barSpacing,
        timeVisible: isIntraday,
        secondsVisible: false,
        tickMarkFormatter: (timeVal: Time) => formatISTTime(timeVal, isIntraday),
      },
    }

    const mainChart = createChart(mainEl, {
      ...baseOpts,
      width: mainEl.clientWidth,
      height: mainHeight,
    })
    mainChartApiRef.current = mainChart

    const displayBars = chartType === 'heikin_ashi' ? computeHeikinAshi(candles) : candles
    const timeToIdx = new Map<number, number>()
    candles.forEach((c, idx) => timeToIdx.set(c.time, idx))

    let mainSeries: ISeriesApi<'Candlestick' | 'Bar' | 'Line' | 'Area' | 'Baseline' | 'Histogram'>

    if (chartType === 'candlestick' || chartType === 'heikin_ashi') {
      const s = mainChart.addCandlestickSeries({
        upColor: bullColor,
        downColor: bearColor,
        borderUpColor: bullColor,
        borderDownColor: bearColor,
        wickUpColor: bullColor,
        wickDownColor: bearColor,
        priceLineColor,
      })
      s.setData(
        displayBars.map((b) => ({
          time: b.time as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      )
      mainSeries = s
    } else if (chartType === 'hollow') {
      const s = mainChart.addCandlestickSeries({
        upColor: 'transparent',
        downColor: bearColor,
        borderUpColor: bullColor,
        borderDownColor: bearColor,
        wickUpColor: bullColor,
        wickDownColor: bearColor,
        priceLineColor,
      })
      s.setData(
        displayBars.map((b) => ({
          time: b.time as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      )
      mainSeries = s
    } else if (chartType === 'ohlc') {
      const s = mainChart.addBarSeries({
        upColor: bullColor,
        downColor: bearColor,
        priceLineColor,
      })
      s.setData(
        displayBars.map((b) => ({
          time: b.time as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      )
      mainSeries = s
    } else if (chartType === 'line') {
      const s = mainChart.addLineSeries({
        color: skyAccent,
        lineWidth: 2,
        priceLineColor,
      })
      s.setData(displayBars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close })))
      mainSeries = s
    } else if (chartType === 'area') {
      const s = mainChart.addAreaSeries({
        lineColor: skyAccent,
        topColor: theme === 'dark' ? 'rgba(56, 189, 248, 0.28)' : 'rgba(2, 132, 199, 0.22)',
        bottomColor: theme === 'dark' ? 'rgba(56, 189, 248, 0.02)' : 'rgba(2, 132, 199, 0.02)',
        lineWidth: 2,
        priceLineColor,
      })
      s.setData(displayBars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close })))
      mainSeries = s
    } else if (chartType === 'baseline') {
      const baseVal = candleData?.prev_close || displayBars[0].open
      const s = mainChart.addBaselineSeries({
        baseValue: { type: 'price', price: baseVal },
        topLineColor: bullColor,
        topFillColor1: 'rgba(34, 197, 94, 0.24)',
        topFillColor2: 'rgba(34, 197, 94, 0.02)',
        bottomLineColor: bearColor,
        bottomFillColor1: 'rgba(244, 63, 94, 0.02)',
        bottomFillColor2: 'rgba(244, 63, 94, 0.24)',
        priceLineColor,
      })
      s.setData(displayBars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close })))
      mainSeries = s
    } else {
      const s = mainChart.addHistogramSeries({
        priceFormat: { type: 'price' },
        priceLineColor,
      })
      s.setData(
        displayBars.map((b) => ({
          time: b.time as UTCTimestamp,
          value: b.close,
          color: b.close >= b.open ? bullColor : bearColor,
        }))
      )
      mainSeries = s
    }

    // Main-chart volume histogram (enabled via chartSettings.showVolume or 'volume' indicator)
    const hasVolumeIndicator = activeIndicators.some((i) => i.id === 'volume' && i.visible)
    if (chartSettings.showVolume || hasVolumeIndicator) {
      const volSeries = mainChart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      })
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.84, bottom: 0 },
      })
      volSeries.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? `${bullColor}40` : `${bearColor}40`,
        }))
      )
    }

    // Compare Stock Overlay (normalized on left price scale)
    if (compareSymbol && compareBars.length > 0) {
      mainChart.applyOptions({
        leftPriceScale: { visible: true, borderColor, mode: PriceScaleMode.Percentage },
      })
      const cmpSeries = mainChart.addLineSeries({
        color: '#A78BFA',
        lineWidth: 2,
        priceScaleId: 'left',
        title: compareSymbol,
      })
      cmpSeries.setData(
        compareBars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close }))
      )
    }

    // Plot Overlay Indicators
    const plotArr = (
      arr: (number | null)[] | undefined,
      color: string,
      title: string,
      lineStyle = LineStyle.Solid,
      lineWidth: 1 | 2 = 2
    ) => {
      if (!arr) return
      const pts = candles
        .map((c, i) => (arr[i] !== null && arr[i] !== undefined ? { time: c.time as UTCTimestamp, value: arr[i] as number } : null))
        .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
      if (pts.length === 0) return
      const ls = mainChart.addLineSeries({
        color,
        lineWidth,
        lineStyle,
        title,
        priceLineVisible: false,
        lastValueVisible: false,
      })
      ls.setData(pts)
    }

    activeIndicators.forEach((ind) => {
      if (!ind.visible || ind.pane !== 'overlay' || ind.id === 'volume') return
      const data = computedIndicators[ind.uid]
      if (!data) return

      if (ind.id === 'ema' || ind.id === 'sma' || ind.id === 'vwap') {
        plotArr(data.val, ind.color, formatIndicatorLabel(ind))
      } else if (ind.id === 'bb' || ind.id === 'keltner') {
        plotArr(data.upper, ind.color, `${ind.name} Up`, LineStyle.Dashed, 1)
        plotArr(data.middle, ind.color, `${ind.name} Mid`, LineStyle.Dotted, 1)
        plotArr(data.lower, ind.color, `${ind.name} Lo`, LineStyle.Dashed, 1)
      } else if (ind.id === 'ichimoku') {
        plotArr(data.tenkan, ind.color, 'Tenkan', LineStyle.Solid, 1)
        plotArr(data.kijun, ind.secondaryColor || '#F43F5E', 'Kijun', LineStyle.Solid, 1)
        plotArr(data.spanA, 'rgba(16,185,129,0.65)', 'Span A', LineStyle.Dotted, 1)
        plotArr(data.spanB, 'rgba(239,68,68,0.65)', 'Span B', LineStyle.Dotted, 1)
      } else if (ind.id === 'supertrend') {
        const upPts: { time: UTCTimestamp; value: number }[] = []
        const dnPts: { time: UTCTimestamp; value: number }[] = []
        const vals = data.val
        const dirs = data.dir
        candles.forEach((c, i) => {
          if (vals[i] === null) return
          if ((dirs[i] ?? 1) === 1) upPts.push({ time: c.time as UTCTimestamp, value: vals[i] as number })
          else dnPts.push({ time: c.time as UTCTimestamp, value: vals[i] as number })
        })
        if (upPts.length) {
          mainChart
            .addLineSeries({
              color: ind.color,
              lineWidth: 2,
              lineStyle: LineStyle.Solid,
              priceLineVisible: false,
              lastValueVisible: false,
            })
            .setData(upPts)
        }
        if (dnPts.length) {
          mainChart
            .addLineSeries({
              color: ind.secondaryColor || bearColor,
              lineWidth: 2,
              lineStyle: LineStyle.Solid,
              priceLineVisible: false,
              lastValueVisible: false,
            })
            .setData(dnPts)
        }
      }
    })

    // Crosshair hover index tracking
    mainChart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoveredIdx(null)
        return
      }
      const idx = timeToIdx.get(param.time)
      setHoveredIdx(idx !== undefined ? idx : null)
    })

    // Create synchronized separate sub-panes
    const subCharts: IChartApi[] = []
    separatePaneIndicators.forEach((ind) => {
      const el = subPaneRefs.current[ind.uid]
      const data = computedIndicators[ind.uid]
      if (!el || !data) return

      const sc = createChart(el, {
        ...baseOpts,
        width: el.clientWidth,
        height: 112,
      })

      const addSubLine = (arr: (number | null)[], color: string, title: string) => {
        const pts = candles
          .map((c, i) => (arr[i] !== null && arr[i] !== undefined ? { time: c.time as UTCTimestamp, value: arr[i] as number } : null))
          .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
        const s = sc.addLineSeries({ color, lineWidth: 2, title })
        s.setData(pts)
        return s
      }

      if (ind.id === 'rsi') {
        const s = addSubLine(data.val, ind.color, formatIndicatorLabel(ind))
        s.createPriceLine({ price: 70, color: `${bearColor}77`, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '70' })
        s.createPriceLine({ price: 30, color: `${bullColor}77`, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '30' })
      } else if (ind.id === 'mfi') {
        const s = addSubLine(data.val, ind.color, formatIndicatorLabel(ind))
        s.createPriceLine({ price: 80, color: `${bearColor}77`, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '80' })
        s.createPriceLine({ price: 20, color: `${bullColor}77`, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '20' })
      } else if (ind.id === 'cci') {
        const s = addSubLine(data.val, ind.color, formatIndicatorLabel(ind))
        s.createPriceLine({ price: 100, color: `${bearColor}77`, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '+100' })
        s.createPriceLine({ price: -100, color: `${bullColor}77`, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '-100' })
      } else if (ind.id === 'atr' || ind.id === 'obv') {
        addSubLine(data.val, ind.color, formatIndicatorLabel(ind))
      } else if (ind.id === 'macd') {
        const hs = sc.addHistogramSeries({ title: 'Hist' })
        hs.setData(
          candles
            .map((c, i) =>
              data.hist[i] !== null
                ? {
                    time: c.time as UTCTimestamp,
                    value: data.hist[i] as number,
                    color: (data.hist[i] || 0) >= 0 ? `${bullColor}88` : `${bearColor}88`,
                  }
                : null
            )
            .filter((x): x is { time: UTCTimestamp; value: number; color: string } => x !== null)
        )
        addSubLine(data.macd, ind.color, 'MACD')
        addSubLine(data.signal, ind.secondaryColor || '#F59E0B', 'Signal')
      } else if (ind.id === 'stoch_rsi') {
        addSubLine(data.k, ind.color, '%K')
        addSubLine(data.d, ind.secondaryColor || '#F59E0B', '%D')
      } else if (ind.id === 'volume_sma') {
        const hs = sc.addHistogramSeries({ priceFormat: { type: 'volume' }, title: 'Vol' })
        hs.setData(
          candles.map((c, i) => ({
            time: c.time as UTCTimestamp,
            value: (data.vol[i] ?? 0) as number,
            color: c.close >= c.open ? `${bullColor}70` : `${bearColor}70`,
          }))
        )
        addSubLine(data.sma, ind.secondaryColor || '#F59E0B', formatIndicatorLabel(ind))
      }

      subCharts.push(sc)
    })

    mainChart.timeScale().fitContent()
    subCharts.forEach((sc) => sc.timeScale().fitContent())

    // Sync visible logical range across main and sub-panes
    let syncing = false
    const wireSync = (src: IChartApi, targets: IChartApi[]) => {
      src.timeScale().subscribeVisibleLogicalRangeChange((lr: LogicalRange | null) => {
        if (syncing || !lr) return
        syncing = true
        targets.forEach((t) => {
          try {
            t.timeScale().setVisibleLogicalRange(lr)
          } catch {
            // ignore
          }
        })
        syncing = false
      })
    }
    if (subCharts.length > 0) {
      wireSync(mainChart, subCharts)
      subCharts.forEach((sc) =>
        wireSync(sc, [mainChart, ...subCharts.filter((other) => other !== sc)])
      )
    }

    setChartState({ chart: mainChart, series: mainSeries })

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          mainChart.applyOptions({ width: entry.contentRect.width })
          subCharts.forEach((sc) => sc.applyOptions({ width: entry.contentRect.width }))
        }
      }
    })
    observer.observe(mainEl)

    return () => {
      observer.disconnect()
      priceLinesRef.current = []
      setChartState({ chart: null, series: null })
      mainChartApiRef.current = null
      mainChart.remove()
      subCharts.forEach((sc) => sc.remove())
    }
  }, [
    candles,
    chartType,
    chartSettings,
    theme,
    isIntraday,
    isFullscreen,
    activeIndicators,
    separatePaneIndicators,
    computedIndicators,
    compareSymbol,
    compareBars,
  ])

  // Manage dynamic chart price lines (Prev Close, INVALID IF, KEY RESISTANCE) without duplicate lines
  useEffect(() => {
    const s = chartState.series
    if (!s) return

    priceLinesRef.current.forEach((line) => {
      try {
        s.removePriceLine(line)
      } catch {
        // ignore if already removed
      }
    })
    priceLinesRef.current = []

    const nextLines: IPriceLine[] = []
    if (candleData?.prev_close) {
      nextLines.push(
        s.createPriceLine({
          price: candleData.prev_close,
          color: theme === 'dark' ? '#64748B' : '#94A3B8',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'PREV CLOSE',
        })
      )
    }
    if (invalidationPrice && invalidationPrice > 0) {
      nextLines.push(
        s.createPriceLine({
          price: invalidationPrice,
          color: theme === 'dark' ? '#F43F5E' : '#E11D48',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'INVALID IF',
        })
      )
    }
    if (resistancePrice && resistancePrice > 0) {
      nextLines.push(
        s.createPriceLine({
          price: resistancePrice,
          color: theme === 'dark' ? '#22C55E' : '#16A34A',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'KEY RESISTANCE',
        })
      )
    }
    priceLinesRef.current = nextLines
  }, [chartState.series, candleData?.prev_close, invalidationPrice, resistancePrice, theme])

  // Clear obsolete AI annotations immediately whenever symbol / timeframe changes
  useEffect(() => {
    setSelectedAiId(null)
    setHoveredAi(null)
    setAiCleared(false)
  }, [symbol, interval])

  useEffect(() => {
    if (chartAnalysis && chartAnalysis.symbol === symbol) {
      setAiCleared(false)
    }
  }, [chartAnalysis, symbol])

  const activeChartAnalysis = useMemo(() => {
    if (aiCleared || !chartAnalysis || chartAnalysis.symbol !== symbol) return null
    return chartAnalysis
  }, [aiCleared, chartAnalysis, symbol])

  const currencySymbol =
    symbol.endsWith('.NS') || symbol.endsWith('.BO') || symbol.startsWith('^') ? '₹' : '$'

  // Layer 4: Draw ENTRY / STOP LOSS / TARGET 1 / TARGET 2 horizontal price lines ONLY when CONFIRMED
  useEffect(() => {
    const s = chartState.series
    if (!s) return

    aiSetupLinesRef.current.forEach((line) => {
      try {
        s.removePriceLine(line)
      } catch {
        // ignore if disposed
      }
    })
    aiSetupLinesRef.current = []

    if (
      !aiVisible ||
      !aiCategories.SETUP ||
      !activeChartAnalysis ||
      activeChartAnalysis.setup_status !== 'CONFIRMED'
    ) {
      return
    }

    const setupLevels = activeChartAnalysis.annotations.filter(
      (a) => a.type === 'SETUP_LEVEL' && a.price && a.price > 0
    )
    const nextSetupLines: IPriceLine[] = []
    setupLevels.forEach((lvl) => {
      const col =
        lvl.label === 'ENTRY'
          ? theme === 'dark'
            ? '#00D6B2'
            : '#009F87'
          : lvl.label === 'STOP LOSS'
            ? theme === 'dark'
              ? '#F43F5E'
              : '#E11D48'
            : theme === 'dark'
              ? '#22C55E'
              : '#16A34A'
      nextSetupLines.push(
        s.createPriceLine({
          price: lvl.price!,
          color: col,
          lineWidth: 2,
          lineStyle: lvl.label === 'ENTRY' ? LineStyle.Solid : LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${lvl.label}: ${currencySymbol}${formatPrice(lvl.price!, symbol)}`,
        })
      )
    })
    aiSetupLinesRef.current = nextSetupLines
  }, [
    chartState.series,
    aiVisible,
    aiCategories.SETUP,
    activeChartAnalysis,
    currencySymbol,
    symbol,
    theme,
  ])

  const handleFocusAnnotation = useCallback(
    (target: { id: string; startTime?: number | null; endTime?: number | null; price?: number | null }) => {
      setSelectedAiId(target.id)
      setAiVisible(true)
      const ch = mainChartApiRef.current
      if (!ch || candles.length === 0) return

      if (target.startTime) {
        const idxOf = (ts: number) => {
          let best = 0
          let bestDiff = Infinity
          candles.forEach((c, i) => {
            const d = Math.abs(c.time - ts)
            if (d < bestDiff) {
              bestDiff = d
              best = i
            }
          })
          return best
        }
        const iStart = idxOf(target.startTime)
        const iEnd = target.endTime ? idxOf(target.endTime) : candles.length - 1
        ch.timeScale().setVisibleLogicalRange({
          from: Math.max(0, iStart - 8),
          to: Math.min(candles.length - 1, iEnd + 6),
        })
      }
    },
    [candles]
  )

  const handleExportScreenshot = () => {
    const chart = mainChartApiRef.current
    if (!chart) return
    const chartCanvas = chart.takeScreenshot()
    const out = document.createElement('canvas')
    out.width = chartCanvas.width
    out.height = chartCanvas.height
    const ctx = out.getContext('2d')
    if (!ctx) return
    ctx.drawImage(chartCanvas, 0, 0)
    if (aiCanvasRef.current && aiVisible) {
      ctx.drawImage(aiCanvasRef.current, 0, 0, out.width, out.height)
    }
    if (drawingCanvasRef.current && !drawingsHidden) {
      ctx.drawImage(drawingCanvasRef.current, 0, 0, out.width, out.height)
    }
    const link = document.createElement('a')
    link.download = `${symbol}_${interval}_trademind.png`
    link.href = out.toDataURL('image/png')
    link.click()
  }

  const handleResetChart = () => {
    setChartType('candlestick')
    onChangeSettings(DEFAULT_CHART_SETTINGS)
    onChangeIndicators([
      createIndicatorInstance('ema', '#F59E0B'),
      { ...createIndicatorInstance('ema', '#38BDF8'), params: { period: 50 } },
    ])
    setCompareSymbol(null)
    mainChartApiRef.current?.timeScale().fitContent()
  }

  const activeIdx = hoveredIdx !== null ? hoveredIdx : candles.length - 1
  const activeBar = candles[activeIdx] || null

  const selectedAiAnn = useMemo(
    () =>
      selectedAiId && activeChartAnalysis
        ? activeChartAnalysis.annotations.find((a) => a.id === selectedAiId) || null
        : null,
    [selectedAiId, activeChartAnalysis]
  )

  return (
    <div className={isFullscreen ? '' : 'space-y-3'}>
      <div
        className={
          isFullscreen
            ? 'fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] p-3'
            : 'tm-panel overflow-hidden rounded-lg'
        }
      >
      {/* Top Chart Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        {/* Timeframes */}
        <div className="flex flex-wrap items-center gap-0.5 overflow-x-auto">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.value}
              type="button"
              onClick={() => onIntervalChange(tf.value)}
              className={`rounded px-2 py-1 text-[11px] font-bold transition ${
                interval === tf.value
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        {/* Chart Type + Indicators + Compare + Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={chartType}
            onChange={(e) => setChartType(e.target.value as ChartType)}
            title="Chart Type"
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          >
            {CHART_TYPES.map((ct) => (
              <option key={ct.value} value={ct.value}>
                {ct.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setIndicatorModalOpen(true)}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <Sliders className="h-3 w-3 text-[var(--accent)]" />
            Indicators ({activeIndicators.filter((i) => i.visible).length})
          </button>

          {/* AI Annotations Layer Controls */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setAiMenuOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition ${
                aiVisible && activeChartAnalysis && activeChartAnalysis.annotations.length > 0
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Radar className="h-3 w-3" />
              AI Overlay ({aiVisible && activeChartAnalysis ? activeChartAnalysis.annotations.length : 0})
            </button>
            {aiMenuOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-60 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 shadow-sm">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    AI Annotation Layers
                  </span>
                  <button
                    type="button"
                    onClick={() => setAiVisible((v) => !v)}
                    className="inline-flex items-center gap-1 rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]"
                  >
                    {aiVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    {aiVisible ? 'Visible' : 'Hidden'}
                  </button>
                </div>

                <div className="mt-2 space-y-1">
                  {(
                    [
                      ['TREND', 'Trendlines & Swings'],
                      ['LEVELS', 'Support & Resistance'],
                      ['PATTERNS', 'Detected Formations'],
                      ['SETUP', 'Entry / SL / Targets'],
                    ] as const
                  ).map(([cat, label]) => (
                    <label
                      key={cat}
                      className="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs hover:bg-[var(--bg-hover)]"
                    >
                      <span className="text-[var(--text-primary)]">{label}</span>
                      <input
                        type="checkbox"
                        checked={aiCategories[cat]}
                        onChange={(e) =>
                          setAiCategories((prev) => ({ ...prev, [cat]: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 accent-[var(--accent)]"
                      />
                    </label>
                  ))}
                </div>

                <div className="mt-2.5 flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAiCleared(false)
                      setAiVisible(true)
                      onRefreshAIAnalysis?.()
                      setAiMenuOpen(false)
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[var(--accent)] px-2 py-1 text-[10px] font-bold text-[var(--accent-fg)]"
                  >
                    <RefreshCw className={`h-3 w-3 ${aiAnalysisLoading ? 'animate-spin' : ''}`} />
                    Refresh AI
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAiCleared(true)
                      setSelectedAiId(null)
                      setHoveredAi(null)
                      onClearAIAnnotations?.()
                      setAiMenuOpen(false)
                    }}
                    title="Clear AI annotations without deleting your user drawings"
                    className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[10px] font-semibold text-[var(--bear)] hover:border-[var(--bear)]"
                  >
                    <Eraser className="h-3 w-3" />
                    Clear AI
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Compare Stocks */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setCompareOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                compareSymbol
                  ? 'border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GitCompare className="h-3 w-3" />
              {compareSymbol ? `vs ${compareSymbol}` : 'Compare'}
            </button>
            {compareOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-60 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 shadow-sm">
                <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
                  Compare Ticker (% Scale)
                </p>
                <div className="mt-1.5 flex gap-1">
                  <input
                    type="text"
                    value={compareInput}
                    onChange={(e) => setCompareInput(e.target.value.toUpperCase())}
                    placeholder="TCS.NS, ^NSEI..."
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (compareInput.trim()) setCompareSymbol(compareInput.trim().toUpperCase())
                      setCompareOpen(false)
                    }}
                    className="rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-fg)]"
                  >
                    Add
                  </button>
                </div>
                {compareSymbol && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompareSymbol(null)
                      setCompareOpen(false)
                    }}
                    className="mt-2 flex items-center gap-1 text-[11px] text-[var(--bear)] hover:underline"
                  >
                    <X className="h-3 w-3" /> Remove {compareSymbol}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Save / Load Layouts */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLayoutMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <FolderOpen className="h-3 w-3 text-[var(--accent-secondary)]" />
              Layouts
            </button>
            {layoutMenuOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-64 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 shadow-sm">
                <p className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
                  Save Current Layout
                </p>
                <div className="mt-1.5 flex gap-1">
                  <input
                    type="text"
                    value={saveLayoutName}
                    onChange={(e) => setSaveLayoutName(e.target.value)}
                    placeholder="e.g. Intraday EMA+VWAP"
                    className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const name = saveLayoutName.trim() || `${symbol} ${interval}`
                      onSaveLayout({
                        id: `lay_${Date.now()}`,
                        name,
                        symbol,
                        interval,
                        range,
                        chartType,
                        indicators: activeIndicators,
                        settings: chartSettings,
                        savedAt: new Date().toLocaleString('en-IN'),
                      })
                      setSaveLayoutName('')
                      setLayoutMenuOpen(false)
                    }}
                    className="rounded bg-[var(--accent)] px-2 py-1 text-[11px] font-bold text-[var(--accent-fg)]"
                  >
                    <Save className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p className="mt-3 text-[10px] font-bold uppercase text-[var(--text-muted)]">
                  Saved Layouts ({savedLayouts.length})
                </p>
                <div className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                  {savedLayouts.length === 0 ? (
                    <p className="py-2 text-[11px] text-[var(--text-muted)]">No saved layouts yet.</p>
                  ) : (
                    savedLayouts.map((lay) => (
                      <button
                        key={lay.id}
                        type="button"
                        onClick={() => {
                          setChartType(lay.chartType)
                          onLoadLayout(lay)
                          setLayoutMenuOpen(false)
                        }}
                        className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--bg-hover)]"
                      >
                        <span className="truncate font-semibold text-[var(--text-primary)]">{lay.name}</span>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {lay.symbol} · {lay.interval}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onToggleWatchlist(symbol)}
            title={isStarred ? 'Remove from Watchlist' : 'Add to Watchlist'}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--accent)]"
          >
            <Star
              className={`h-3.5 w-3.5 ${
                isStarred ? 'fill-[var(--accent)] text-[var(--accent)]' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={handleExportScreenshot}
            title="Export Chart PNG Screenshot"
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Camera className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleResetChart}
            title="Reset Chart Indicators & Scales"
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            title="Chart Settings"
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh Candles"
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen'}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Sub-bar: Date Ranges + Active Indicator Crosshair Values */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[10px] font-bold uppercase text-[var(--text-muted)]">Range</span>
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => onRangeChange(r.value)}
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                range === r.value
                  ? 'bg-[var(--text-primary)] text-[var(--bg-surface)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {candleData && <DataStatusBadge status={candleData.data_status} />}
          <span className="text-[10px] text-[var(--text-muted)]">
            IST · {candles.length} bars · {drawings.length} drawings
          </span>
        </div>
      </div>

      {/* Provider Lookback Notice */}
      {candleData?.notice && (
        <div className="flex items-center gap-2 border-b border-[var(--warn)]/30 bg-[var(--warn-bg)] px-3 py-1.5 text-xs text-[var(--warn)]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{candleData.notice}</span>
        </div>
      )}

      {/* OHLCV + Indicator Live Crosshair Readout */}
      {activeBar && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] tabular-nums">
          <span className="font-semibold text-[var(--text-muted)]">{activeBar.date} IST</span>
          <span>
            O <strong className="text-[var(--text-primary)]">{formatPrice(activeBar.open, symbol)}</strong>
          </span>
          <span>
            H <strong className="text-[var(--bull)]">{formatPrice(activeBar.high, symbol)}</strong>
          </span>
          <span>
            L <strong className="text-[var(--bear)]">{formatPrice(activeBar.low, symbol)}</strong>
          </span>
          <span>
            C{' '}
            <strong className={activeBar.close >= activeBar.open ? 'text-[var(--bull)]' : 'text-[var(--bear)]'}>
              {formatPrice(activeBar.close, symbol)}
            </strong>
          </span>
          <span>
            Vol <strong className="text-[var(--text-secondary)]">{formatVolume(activeBar.volume)}</strong>
          </span>

          {activeIndicators
            .filter((i) => i.visible && i.id !== 'volume')
            .map((ind) => {
              const d = computedIndicators[ind.uid]
              if (!d) return null
              const val = d.val?.[activeIdx] ?? d.middle?.[activeIdx] ?? d.macd?.[activeIdx] ?? d.k?.[activeIdx] ?? d.tenkan?.[activeIdx]
              if (val === null || val === undefined) return null
              return (
                <span key={ind.uid} style={{ color: ind.color }} className="font-semibold">
                  {formatIndicatorLabel(ind)} {Number(val).toFixed(2)}
                </span>
              )
            })}
        </div>
      )}

      {/* Main Editor Body: Left Drawing Toolbar + Chart Canvas + Sub-Panes */}
      <div className="flex flex-1 overflow-hidden">
        <DrawingToolbar
          activeTool={activeTool}
          drawingsHidden={drawingsHidden}
          hasSelected={Boolean(selectedDrawingId)}
          selectedLocked={Boolean(drawings.find((d) => d.id === selectedDrawingId)?.locked)}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          drawingCount={drawings.length}
          onSelectTool={setActiveTool}
          onToggleHideAll={() => setDrawingsHidden((v) => !v)}
          onToggleLockSelected={() => {
            if (!selectedDrawingId) return
            commitDrawings(
              drawings.map((d) => (d.id === selectedDrawingId ? { ...d, locked: !d.locked } : d))
            )
          }}
          onRemoveSelected={() => {
            if (!selectedDrawingId) return
            commitDrawings(drawings.filter((d) => d.id !== selectedDrawingId))
            setSelectedDrawingId(null)
          }}
          onClearAll={() => {
            commitDrawings([])
            setSelectedDrawingId(null)
          }}
          onUndo={handleUndo}
          onRedo={handleRedo}
        />

        <div className="relative flex-1 overflow-hidden">
          {loading && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 backdrop-blur-[1px]">
              <div className="flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                Loading {interval} OHLCV candles...
              </div>
            </div>
          )}

          {error && !loading && candles.length === 0 ? (
            <div className="flex h-[420px] flex-col items-center justify-center p-6 text-center">
              <AlertTriangle className="h-7 w-7 text-[var(--bear)]" />
              <p className="mt-2 text-sm font-bold text-[var(--bear)]">Chart Data Unavailable</p>
              <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">{error}</p>
            </div>
          ) : (
            <div>
              <div className="relative w-full">
                <div ref={mainContainerRef} className="w-full" />
                <AIChartOverlay
                  chart={chartState.chart}
                  series={chartState.series}
                  candles={candles}
                  annotations={activeChartAnalysis?.annotations ?? []}
                  visible={aiVisible && !aiCleared}
                  enabledCategories={aiCategories}
                  selectedId={selectedAiId}
                  hoveredId={hoveredAi?.ann.id ?? null}
                  canvasRefOut={aiCanvasRef}
                  onHoverAnnotation={(ann, pos) =>
                    setHoveredAi(ann && pos ? { ann, pos } : null)
                  }
                  onSelectAnnotation={(ann) => setSelectedAiId(ann ? ann.id : null)}
                />
                <DrawingOverlay
                  chart={chartState.chart}
                  series={chartState.series}
                  candles={candles}
                  symbol={symbol}
                  activeTool={activeTool}
                  drawings={drawings}
                  selectedId={selectedDrawingId}
                  drawingsHidden={drawingsHidden}
                  canvasRefOut={drawingCanvasRef}
                  onSelectDrawing={setSelectedDrawingId}
                  onChangeDrawings={commitDrawings}
                  onToolUsed={() => setActiveTool('cursor')}
                />

                {hoveredAi && (
                  <div
                    style={{
                      left: Math.min(Math.max(10, hoveredAi.pos.x + 12), 420),
                      top: Math.max(10, hoveredAi.pos.y - 44),
                    }}
                    className="pointer-events-none absolute z-30 max-w-xs rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 px-2.5 py-1.5 text-[11px] shadow-sm"
                  >
                    <p className="font-bold text-[var(--accent)]">
                      {hoveredAi.ann.label} · {hoveredAi.ann.status}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-snug text-[var(--text-secondary)]">
                      {hoveredAi.ann.explanation}
                    </p>
                  </div>
                )}
              </div>

              {selectedAiAnn && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                      {selectedAiAnn.category} · {selectedAiAnn.status}
                    </span>
                    <strong className="text-[var(--text-primary)]">{selectedAiAnn.label}</strong>
                    <span className="text-[var(--text-secondary)]">{selectedAiAnn.explanation}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedAiId(null)}
                    className="text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Separate Indicator Sub-Panes */}
              {separatePaneIndicators.map((ind) => (
                <div key={ind.uid} className="border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between bg-[var(--bg-elevated)] px-3 py-1 text-[10px] font-bold">
                    <span style={{ color: ind.color }}>{formatIndicatorLabel(ind)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeIndicators(activeIndicators.filter((x) => x.uid !== ind.uid))
                      }
                      className="text-[var(--text-muted)] hover:text-[var(--bear)]"
                    >
                      Remove
                    </button>
                  </div>
                  <div
                    ref={(el) => {
                      subPaneRefs.current[ind.uid] = el
                    }}
                    className="w-full"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <IndicatorModal
        open={indicatorModalOpen}
        activeIndicators={activeIndicators}
        onClose={() => setIndicatorModalOpen(false)}
        onChangeIndicators={onChangeIndicators}
      />

      <ChartSettingsModal
        open={settingsModalOpen}
        settings={chartSettings}
        onClose={() => setSettingsModalOpen(false)}
        onChange={onChangeSettings}
        onReset={() => onChangeSettings(DEFAULT_CHART_SETTINGS)}
      />
    </div>

      {!isFullscreen && (
        <AIChartInsightsPanel
          symbol={symbol}
          analysis={activeChartAnalysis}
          loading={aiAnalysisLoading}
          selectedAnnotationId={selectedAiId}
          onFocusAnnotation={handleFocusAnnotation}
        />
      )}
    </div>
  )
}
