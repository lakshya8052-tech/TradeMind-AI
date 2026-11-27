'use client'

import { useEffect, useRef } from 'react'
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts'
import { Activity, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react'
import { AnalysisResponse } from '@/types/trademind'
import { formatPrice } from '@/lib/api'

interface MarketOverviewPanelProps {
  data: AnalysisResponse
}

export function MarketOverviewPanel({ data }: MarketOverviewPanelProps) {
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const { indicators, candles, validation } = data
  const isPositive = indicators.change_pct >= 0

  useEffect(() => {
    const container = chartContainerRef.current
    if (!container || candles.length === 0) return

    const chart: IChartApi = createChart(container, {
      width: container.clientWidth,
      height: 330,
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#57534E',
      },
      grid: {
        vertLines: { color: '#F5F2EB' },
        horzLines: { color: '#F5F2EB' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: '#E7E2D8',
      },
      timeScale: {
        borderColor: '#E7E2D8',
        timeVisible: data.timeframe === '1h',
        secondsVisible: false,
      },
    })

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#16A34A',
      downColor: '#DC2626',
      borderVisible: false,
      wickUpColor: '#16A34A',
      wickDownColor: '#DC2626',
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

    const ema20Series = chart.addLineSeries({
      color: '#D97706',
      lineWidth: 2,
      title: 'EMA 20',
      priceLineVisible: false,
    })
    ema20Series.setData(
      candles
        .filter((c) => c.ema20 !== null)
        .map((c) => ({ time: c.time as UTCTimestamp, value: c.ema20 as number }))
    )

    const ema50Series = chart.addLineSeries({
      color: '#2563EB',
      lineWidth: 2,
      title: 'EMA 50',
      priceLineVisible: false,
    })
    ema50Series.setData(
      candles
        .filter((c) => c.ema50 !== null)
        .map((c) => ({ time: c.time as UTCTimestamp, value: c.ema50 as number }))
    )

    const volumeSeries = chart.addHistogramSeries({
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
        color: c.close >= c.open ? 'rgba(22, 163, 74, 0.25)' : 'rgba(220, 38, 38, 0.25)',
      }))
    )

    chart.timeScale().fitContent()

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width })
        }
      }
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      chart.remove()
    }
  }, [candles, data.timeframe])

  const indicatorPills = [
    {
      label: 'RSI (14)',
      value: indicators.rsi14.toFixed(1),
      sub: indicators.rsi14 > 70 ? 'Overbought' : indicators.rsi14 < 30 ? 'Oversold' : 'Neutral',
    },
    {
      label: 'EMA 20 / 50',
      value: `${formatPrice(indicators.ema20)} / ${formatPrice(indicators.ema50)}`,
      sub: indicators.ema20 > indicators.ema50 ? 'Bullish Stack' : 'Bearish Stack',
    },
    {
      label: 'MACD Hist',
      value: `${indicators.macd_histogram >= 0 ? '+' : ''}${indicators.macd_histogram.toFixed(4)}`,
      sub: indicators.macd > indicators.macd_signal ? 'Above Signal' : 'Below Signal',
    },
    {
      label: 'ATR (14)',
      value: `${formatPrice(indicators.atr14)} (${indicators.atr_pct.toFixed(2)}%)`,
      sub: `Vol Ratio ${indicators.volume_ratio.toFixed(2)}x`,
    },
  ]

  return (
    <section className="rounded-2xl border border-[#E7E2D8] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F2EDE3] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-stone-900 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              01 Market Overview
            </span>
            <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-600">
              {data.asset_type.toUpperCase()} · {data.timeframe.toUpperCase()}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Data {validation.data_quality_score}/100 ({validation.confidence})
            </span>
          </div>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-stone-900">
            {data.asset_name}{' '}
            <span className="text-sm font-medium text-stone-500">({data.symbol})</span>
          </h2>
          <p className="text-xs text-stone-500">
            Source: {validation.source} · {validation.bar_count} validated OHLCV bars
          </p>
        </div>

        <div className="text-right">
          <div className="text-2xl font-extrabold tracking-tight text-stone-900">
            {formatPrice(indicators.price)}
          </div>
          <div
            className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
              isPositive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
            }`}
          >
            {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {isPositive ? '+' : ''}
            {indicators.change_pct.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* TradingView Lightweight Chart */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between text-xs text-stone-500">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Activity className="h-3.5 w-3.5 text-amber-600" />
            Candlesticks · <span className="text-amber-600 font-semibold">EMA 20</span> ·{' '}
            <span className="text-blue-600 font-semibold">EMA 50</span> · Volume
          </span>
          <span>
            Swing Range: {formatPrice(indicators.recent_swing_low)} – {formatPrice(indicators.recent_swing_high)}
          </span>
        </div>
        <div ref={chartContainerRef} className="w-full overflow-hidden rounded-xl border border-[#EFEAE0]" />
      </div>

      {/* Indicator Pills */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {indicatorPills.map((pill) => (
          <div
            key={pill.label}
            className="rounded-xl border border-[#EDE8DE] bg-[#FAF8F4] px-3.5 py-2.5"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              {pill.label}
            </p>
            <p className="mt-1 text-sm font-bold text-stone-900">{pill.value}</p>
            <p className="mt-0.5 text-[11px] font-medium text-stone-500">{pill.sub}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
