'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  LineStyle,
  LogicalRange,
  Time,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts'
import {
  AlertTriangle,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react'
import {
  CandleBar,
  CandlesResponse,
  ChartInterval,
  ChartRange,
} from '@/types/trademind'
import { formatPrice, formatVolume } from '@/lib/api'
import { DataStatusBadge } from '@/components/DataStatusBadge'

const TIMEFRAMES: { value: ChartInterval; label: string }[] = [
  { value: '1m', label: '1m' },
  { value: '3m', label: '3m' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1h' },
  { value: '4h', label: '4h' },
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

const INTRADAY_SET = new Set<ChartInterval>(['1m', '3m', '5m', '15m', '30m', '1h', '4h'])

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

interface CandlestickChartProps {
  symbol: string
  candleData: CandlesResponse | null
  interval: ChartInterval
  range: ChartRange
  loading: boolean
  error: string | null
  onIntervalChange: (tf: ChartInterval) => void
  onRangeChange: (r: ChartRange) => void
  onRefresh: () => void
}

export function CandlestickChart({
  symbol,
  candleData,
  interval,
  range,
  loading,
  error,
  onIntervalChange,
  onRangeChange,
  onRefresh,
}: CandlestickChartProps) {
  const mainContainerRef = useRef<HTMLDivElement | null>(null)
  const rsiContainerRef = useRef<HTMLDivElement | null>(null)
  const macdContainerRef = useRef<HTMLDivElement | null>(null)

  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showEma9, setShowEma9] = useState(false)
  const [showEma20, setShowEma20] = useState(true)
  const [showEma50, setShowEma50] = useState(true)
  const [showEma200, setShowEma200] = useState(false)
  const [showBB, setShowBB] = useState(false)
  const [showVwap, setShowVwap] = useState(true)
  const [showVolume, setShowVolume] = useState(true)
  const [showRsi, setShowRsi] = useState(false)
  const [showMacd, setShowMacd] = useState(false)

  const [hoveredBar, setHoveredBar] = useState<CandleBar | null>(null)

  const candles = useMemo(() => candleData?.candles ?? [], [candleData])
  const isIntraday = INTRADAY_SET.has(interval)
  const vwapAvailable = useMemo(
    () => candles.some((c) => c.vwap !== null && c.vwap !== undefined),
    [candles]
  )

  const activeBar = hoveredBar ?? (candles.length > 0 ? candles[candles.length - 1] : null)

  // Handle Escape key in fullscreen
  useEffect(() => {
    if (!isFullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isFullscreen])

  useEffect(() => {
    const mainEl = mainContainerRef.current
    if (!mainEl || candles.length === 0) return

    const barMap = new Map<number, CandleBar>()
    candles.forEach((c) => barMap.set(c.time, c))

    const mainHeight = isFullscreen
      ? showRsi || showMacd
        ? Math.max(360, window.innerHeight - 340)
        : Math.max(440, window.innerHeight - 210)
      : 420

    const commonChartOptions = {
      layout: {
        background: { type: ColorType.Solid, color: '#0F141E' },
        textColor: '#94A3B8',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1A2232' },
        horzLines: { color: '#1A2232' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#475569', labelBackgroundColor: '#1E293B' },
        horzLine: { color: '#475569', labelBackgroundColor: '#1E293B' },
      },
      rightPriceScale: {
        borderColor: '#1E293B',
      },
      localization: {
        timeFormatter: (timeVal: Time) => formatISTTime(timeVal, isIntraday),
      },
      timeScale: {
        borderColor: '#1E293B',
        timeVisible: isIntraday,
        secondsVisible: false,
        tickMarkFormatter: (timeVal: Time) => formatISTTime(timeVal, isIntraday),
      },
    }

    const mainChart: IChartApi = createChart(mainEl, {
      ...commonChartOptions,
      width: mainEl.clientWidth,
      height: mainHeight,
    })

    const candleSeries: ISeriesApi<'Candlestick'> = mainChart.addCandlestickSeries({
      upColor: '#10B981',
      downColor: '#EF4444',
      borderUpColor: '#10B981',
      borderDownColor: '#EF4444',
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
    })

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    )

    // Previous Close reference line
    if (candleData?.prev_close) {
      candleSeries.createPriceLine({
        price: candleData.prev_close,
        color: '#64748B',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Prev Close',
      })
    }

    // Overlay helper
    const addLineOverlay = (
      enabled: boolean,
      accessor: (c: CandleBar) => number | null,
      color: string,
      title: string,
      lineStyle = LineStyle.Solid,
      lineWidth: 1 | 2 = 2
    ) => {
      if (!enabled) return
      const pts = candles
        .filter((c) => accessor(c) !== null && accessor(c) !== undefined)
        .map((c) => ({ time: c.time as UTCTimestamp, value: accessor(c) as number }))
      if (pts.length === 0) return
      const s = mainChart.addLineSeries({
        color,
        lineWidth,
        lineStyle,
        title,
        priceLineVisible: false,
        lastValueVisible: false,
      })
      s.setData(pts)
    }

    addLineOverlay(showEma9, (c) => c.ema9, '#A855F7', 'EMA 9', LineStyle.Solid, 1)
    addLineOverlay(showEma20, (c) => c.ema20, '#F59E0B', 'EMA 20', LineStyle.Solid, 2)
    addLineOverlay(showEma50, (c) => c.ema50, '#38BDF8', 'EMA 50', LineStyle.Solid, 2)
    addLineOverlay(showEma200, (c) => c.ema200, '#EC4899', 'EMA 200', LineStyle.Solid, 2)
    addLineOverlay(showVwap && vwapAvailable, (c) => c.vwap, '#2DD4BF', 'VWAP', LineStyle.Dotted, 2)
    addLineOverlay(showBB, (c) => c.bb_upper, 'rgba(148, 163, 184, 0.7)', 'BB Upper', LineStyle.Dashed, 1)
    addLineOverlay(showBB, (c) => c.bb_middle, 'rgba(148, 163, 184, 0.45)', 'BB Mid', LineStyle.Dotted, 1)
    addLineOverlay(showBB, (c) => c.bb_lower, 'rgba(148, 163, 184, 0.7)', 'BB Lower', LineStyle.Dashed, 1)

    if (showVolume) {
      const volumeSeries = mainChart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      })
      volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      })
      volumeSeries.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)',
        }))
      )
    }

    mainChart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoveredBar(null)
        return
      }
      const t = typeof param.time === 'number' ? param.time : null
      if (t !== null && barMap.has(t)) {
        setHoveredBar(barMap.get(t) || null)
      }
    })

    const subCharts: IChartApi[] = []

    // Optional RSI Sub-Pane
    if (showRsi && rsiContainerRef.current) {
      const rsiEl = rsiContainerRef.current
      const rsiChart = createChart(rsiEl, {
        ...commonChartOptions,
        width: rsiEl.clientWidth,
        height: 115,
      })
      const rsiSeries = rsiChart.addLineSeries({
        color: '#C084FC',
        lineWidth: 2,
        title: 'RSI(14)',
      })
      rsiSeries.setData(
        candles
          .filter((c) => c.rsi14 !== null)
          .map((c) => ({ time: c.time as UTCTimestamp, value: c.rsi14 as number }))
      )
      rsiSeries.createPriceLine({
        price: 70,
        color: 'rgba(239, 68, 68, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '70',
      })
      rsiSeries.createPriceLine({
        price: 30,
        color: 'rgba(16, 185, 129, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '30',
      })
      subCharts.push(rsiChart)
    }

    // Optional MACD Sub-Pane
    if (showMacd && macdContainerRef.current) {
      const macdEl = macdContainerRef.current
      const macdChart = createChart(macdEl, {
        ...commonChartOptions,
        width: macdEl.clientWidth,
        height: 120,
      })
      const histSeries = macdChart.addHistogramSeries({
        title: 'MACD Hist',
      })
      histSeries.setData(
        candles
          .filter((c) => c.macd_histogram !== null)
          .map((c) => ({
            time: c.time as UTCTimestamp,
            value: c.macd_histogram as number,
            color: (c.macd_histogram || 0) >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)',
          }))
      )
      const macdLine = macdChart.addLineSeries({
        color: '#38BDF8',
        lineWidth: 1,
        title: 'MACD',
      })
      macdLine.setData(
        candles
          .filter((c) => c.macd !== null)
          .map((c) => ({ time: c.time as UTCTimestamp, value: c.macd as number }))
      )
      const sigLine = macdChart.addLineSeries({
        color: '#F59E0B',
        lineWidth: 1,
        title: 'Signal',
      })
      sigLine.setData(
        candles
          .filter((c) => c.macd_signal !== null)
          .map((c) => ({ time: c.time as UTCTimestamp, value: c.macd_signal as number }))
      )
      subCharts.push(macdChart)
    }

    mainChart.timeScale().fitContent()
    subCharts.forEach((sc) => sc.timeScale().fitContent())

    // Synchronize horizontal zoom/pan across main + sub-panes
    let syncing = false
    const syncRange = (source: IChartApi, targets: IChartApi[]) => {
      source.timeScale().subscribeVisibleLogicalRangeChange((lr: LogicalRange | null) => {
        if (syncing || !lr) return
        syncing = true
        targets.forEach((t) => {
          try {
            t.timeScale().setVisibleLogicalRange(lr)
          } catch {
            // ignore during teardown
          }
        })
        syncing = false
      })
    }

    if (subCharts.length > 0) {
      syncRange(mainChart, subCharts)
      subCharts.forEach((sc) =>
        syncRange(sc, [mainChart, ...subCharts.filter((other) => other !== sc)])
      )
    }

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
      mainChart.remove()
      subCharts.forEach((sc) => sc.remove())
    }
  }, [
    candles,
    candleData?.prev_close,
    isIntraday,
    isFullscreen,
    showEma9,
    showEma20,
    showEma50,
    showEma200,
    showBB,
    showVwap,
    vwapAvailable,
    showVolume,
    showRsi,
    showMacd,
  ])

  const toggleBtnClass = (active: boolean, activeColor = 'border-sky-500/50 bg-sky-500/15 text-sky-300') =>
    `rounded px-2 py-1 text-[11px] font-semibold border transition ${
      active
        ? activeColor
        : 'border-slate-800 bg-[#141B26] text-slate-400 hover:border-slate-700 hover:text-slate-200'
    }`

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-[#0B0E14] p-4'
          : 'rounded-xl border border-[#1E293B] bg-[#121722] p-4'
      }
    >
      {/* Top Toolbar: Timeframes + Date Ranges + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
        {/* Timeframes */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            TF
          </span>
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.value}
              type="button"
              onClick={() => onIntervalChange(tf.value)}
              className={`rounded px-2 py-1 text-xs font-bold transition ${
                interval === tf.value
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-[#171E2C] text-slate-400 hover:bg-[#1E293B] hover:text-slate-100'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        {/* Date Ranges + Fullscreen + Refresh */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Range
          </span>
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => onRangeChange(r.value)}
              className={`rounded px-2 py-1 text-[11px] font-bold transition ${
                range === r.value
                  ? 'bg-slate-200 text-slate-950'
                  : 'bg-[#171E2C] text-slate-400 hover:bg-[#1E293B] hover:text-slate-100'
              }`}
            >
              {r.label}
            </button>
          ))}

          {candleData && <DataStatusBadge status={candleData.data_status} />}

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh chart candles"
            className="rounded border border-slate-700 bg-[#171E2C] p-1.5 text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Chart'}
            className="rounded border border-slate-700 bg-[#171E2C] p-1.5 text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Indicator Controls Bar */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Indicators
          </span>
          <button type="button" onClick={() => setShowEma9((v) => !v)} className={toggleBtnClass(showEma9, 'border-purple-500/50 bg-purple-500/15 text-purple-300')}>
            EMA 9
          </button>
          <button type="button" onClick={() => setShowEma20((v) => !v)} className={toggleBtnClass(showEma20, 'border-amber-500/50 bg-amber-500/15 text-amber-300')}>
            EMA 20
          </button>
          <button type="button" onClick={() => setShowEma50((v) => !v)} className={toggleBtnClass(showEma50, 'border-sky-500/50 bg-sky-500/15 text-sky-300')}>
            EMA 50
          </button>
          <button type="button" onClick={() => setShowEma200((v) => !v)} className={toggleBtnClass(showEma200, 'border-pink-500/50 bg-pink-500/15 text-pink-300')}>
            EMA 200
          </button>
          <button type="button" onClick={() => setShowBB((v) => !v)} className={toggleBtnClass(showBB)}>
            Bollinger
          </button>
          <button
            type="button"
            onClick={() => vwapAvailable && setShowVwap((v) => !v)}
            disabled={!vwapAvailable}
            title={
              vwapAvailable
                ? 'Intraday session-anchored VWAP'
                : 'VWAP only available on intraday intervals with volume'
            }
            className={`${toggleBtnClass(showVwap && vwapAvailable, 'border-teal-500/50 bg-teal-500/15 text-teal-300')} disabled:cursor-not-allowed disabled:opacity-40`}
          >
            VWAP
          </button>
          <button type="button" onClick={() => setShowVolume((v) => !v)} className={toggleBtnClass(showVolume)}>
            Volume
          </button>
          <button type="button" onClick={() => setShowRsi((v) => !v)} className={toggleBtnClass(showRsi, 'border-purple-500/50 bg-purple-500/15 text-purple-300')}>
            RSI (14)
          </button>
          <button type="button" onClick={() => setShowMacd((v) => !v)} className={toggleBtnClass(showMacd)}>
            MACD
          </button>
        </div>

        <span className="text-[11px] text-slate-500">
          TZ: <span className="font-semibold text-slate-300">Asia/Kolkata (IST)</span>
          {candleData ? ` · ${candleData.candles.length} bars` : ''}
        </span>
      </div>

      {/* Provider Lookback / Aggregation Notice */}
      {candleData?.notice && (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{candleData.notice}</span>
        </div>
      )}

      {/* OHLCV + Indicator Crosshair Tooltip Strip */}
      {activeBar && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-[#1E293B] bg-[#0F141E] px-3 py-1.5 text-xs tabular-nums">
          <span className="font-semibold text-slate-400">{activeBar.date} IST</span>
          <span>
            O <strong className="text-slate-100">{formatPrice(activeBar.open, symbol)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-400">{formatPrice(activeBar.high, symbol)}</strong>
          </span>
          <span>
            L <strong className="text-rose-400">{formatPrice(activeBar.low, symbol)}</strong>
          </span>
          <span>
            C{' '}
            <strong className={activeBar.close >= activeBar.open ? 'text-emerald-400' : 'text-rose-400'}>
              {formatPrice(activeBar.close, symbol)}
            </strong>
          </span>
          <span>
            Vol <strong className="text-slate-300">{formatVolume(activeBar.volume)}</strong>
          </span>
          {showEma20 && activeBar.ema20 !== null && (
            <span className="text-amber-400">EMA20 {formatPrice(activeBar.ema20, symbol)}</span>
          )}
          {showEma50 && activeBar.ema50 !== null && (
            <span className="text-sky-400">EMA50 {formatPrice(activeBar.ema50, symbol)}</span>
          )}
          {showVwap && vwapAvailable && activeBar.vwap !== null && (
            <span className="text-teal-400">VWAP {formatPrice(activeBar.vwap, symbol)}</span>
          )}
          {showRsi && activeBar.rsi14 !== null && (
            <span className="text-purple-400">RSI {activeBar.rsi14.toFixed(1)}</span>
          )}
        </div>
      )}

      {/* Main Chart + Loading/Error States */}
      <div className="relative mt-2.5 flex-1">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-[#0B0E14]/70 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#121722] px-4 py-2 text-xs font-semibold text-slate-200">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              Loading {interval} OHLCV candles...
            </div>
          </div>
        )}

        {error && !loading && candles.length === 0 ? (
          <div className="flex h-[420px] flex-col items-center justify-center rounded-lg border border-rose-500/30 bg-[#0F141E] p-6 text-center">
            <AlertTriangle className="h-7 w-7 text-rose-400" />
            <p className="mt-2 text-sm font-bold text-rose-300">Chart Data Unavailable</p>
            <p className="mt-1 max-w-md text-xs text-slate-400">{error}</p>
          </div>
        ) : (
          <div className="space-y-2">
            <div
              ref={mainContainerRef}
              className="w-full overflow-hidden rounded-lg border border-[#1E293B]"
            />
            {showRsi && (
              <div>
                <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-purple-300">
                  <span>RSI (14)</span>
                  <span className="text-slate-500">Overbought 70 · Oversold 30</span>
                </div>
                <div ref={rsiContainerRef} className="w-full overflow-hidden rounded-lg border border-[#1E293B]" />
              </div>
            )}
            {showMacd && (
              <div>
                <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  <span>MACD (12, 26, 9)</span>
                  <span className="text-slate-500">Histogram · MACD · Signal</span>
                </div>
                <div ref={macdContainerRef} className="w-full overflow-hidden rounded-lg border border-[#1E293B]" />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
