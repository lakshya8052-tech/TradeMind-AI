import { CandleBar, IndicatorId, IndicatorInstance } from '@/types/trademind'

export interface IndicatorCatalogEntry {
  id: IndicatorId
  name: string
  shortName: string
  category: 'TREND' | 'MOMENTUM' | 'VOLATILITY' | 'VOLUME'
  pane: 'overlay' | 'separate'
  description: string
  defaultColor: string
  secondaryColor?: string
  defaultParams: Record<string, number>
  paramLabels: Record<string, string>
}

export const INDICATOR_CATALOG: IndicatorCatalogEntry[] = [
  // TREND
  {
    id: 'ema',
    name: 'Exponential Moving Average',
    shortName: 'EMA',
    category: 'TREND',
    pane: 'overlay',
    description: 'Weighted moving average emphasizing recent closes.',
    defaultColor: '#F59E0B',
    defaultParams: { period: 20 },
    paramLabels: { period: 'Period' },
  },
  {
    id: 'sma',
    name: 'Simple Moving Average',
    shortName: 'SMA',
    category: 'TREND',
    pane: 'overlay',
    description: 'Arithmetic mean of closing prices over N bars.',
    defaultColor: '#38BDF8',
    defaultParams: { period: 50 },
    paramLabels: { period: 'Period' },
  },
  {
    id: 'vwap',
    name: 'VWAP (Session Anchored)',
    shortName: 'VWAP',
    category: 'TREND',
    pane: 'overlay',
    description: 'Volume Weighted Average Price anchored to IST trading session (intraday only).',
    defaultColor: '#00D6B2',
    defaultParams: {},
    paramLabels: {},
  },
  {
    id: 'supertrend',
    name: 'Supertrend',
    shortName: 'Supertrend',
    category: 'TREND',
    pane: 'overlay',
    description: 'ATR-based trend-following stop & reversal overlay.',
    defaultColor: '#22C55E',
    secondaryColor: '#F43F5E',
    defaultParams: { period: 10, multiplier: 3 },
    paramLabels: { period: 'ATR Period', multiplier: 'Multiplier' },
  },
  {
    id: 'ichimoku',
    name: 'Ichimoku Cloud',
    shortName: 'Ichimoku',
    category: 'TREND',
    pane: 'overlay',
    description: 'Tenkan-sen, Kijun-sen, and Senkou Span A/B equilibrium bands.',
    defaultColor: '#38BDF8',
    secondaryColor: '#F43F5E',
    defaultParams: { tenkan: 9, kijun: 26, senkouB: 52 },
    paramLabels: { tenkan: 'Tenkan', kijun: 'Kijun', senkouB: 'Senkou B' },
  },

  // MOMENTUM
  {
    id: 'rsi',
    name: 'Relative Strength Index',
    shortName: 'RSI',
    category: 'MOMENTUM',
    pane: 'separate',
    description: "Wilder's momentum oscillator (0-100) with 70/30 thresholds.",
    defaultColor: '#A78BFA',
    defaultParams: { period: 14 },
    paramLabels: { period: 'Period' },
  },
  {
    id: 'macd',
    name: 'MACD',
    shortName: 'MACD',
    category: 'MOMENTUM',
    pane: 'separate',
    description: 'Moving Average Convergence Divergence line, signal, and histogram.',
    defaultColor: '#38BDF8',
    secondaryColor: '#F59E0B',
    defaultParams: { fast: 12, slow: 26, signal: 9 },
    paramLabels: { fast: 'Fast', slow: 'Slow', signal: 'Signal' },
  },
  {
    id: 'stoch_rsi',
    name: 'Stochastic RSI',
    shortName: 'StochRSI',
    category: 'MOMENTUM',
    pane: 'separate',
    description: 'Stochastic oscillator applied to RSI values (%K and %D).',
    defaultColor: '#22D3EE',
    secondaryColor: '#FB923C',
    defaultParams: { rsiPeriod: 14, stochPeriod: 14, kSmooth: 3, dSmooth: 3 },
    paramLabels: {
      rsiPeriod: 'RSI Len',
      stochPeriod: 'Stoch Len',
      kSmooth: '%K Smooth',
      dSmooth: '%D Smooth',
    },
  },
  {
    id: 'cci',
    name: 'Commodity Channel Index',
    shortName: 'CCI',
    category: 'MOMENTUM',
    pane: 'separate',
    description: 'Measures typical price deviation from statistical mean (+100/-100).',
    defaultColor: '#FBBF24',
    defaultParams: { period: 20 },
    paramLabels: { period: 'Period' },
  },

  // VOLATILITY
  {
    id: 'bb',
    name: 'Bollinger Bands',
    shortName: 'BB',
    category: 'VOLATILITY',
    pane: 'overlay',
    description: 'SMA middle band with ±k standard deviation envelope.',
    defaultColor: '#94A3B8',
    defaultParams: { period: 20, stdDev: 2 },
    paramLabels: { period: 'Period', stdDev: 'Std Dev' },
  },
  {
    id: 'atr',
    name: 'Average True Range',
    shortName: 'ATR',
    category: 'VOLATILITY',
    pane: 'separate',
    description: "Wilder's volatility measure across high-low and gap ranges.",
    defaultColor: '#F97316',
    defaultParams: { period: 14 },
    paramLabels: { period: 'Period' },
  },
  {
    id: 'keltner',
    name: 'Keltner Channels',
    shortName: 'Keltner',
    category: 'VOLATILITY',
    pane: 'overlay',
    description: 'EMA center band with ATR-multiplied upper and lower channels.',
    defaultColor: '#60A5FA',
    defaultParams: { period: 20, multiplier: 2 },
    paramLabels: { period: 'Period', multiplier: 'ATR Mult' },
  },

  // VOLUME
  {
    id: 'volume',
    name: 'Volume',
    shortName: 'Vol',
    category: 'VOLUME',
    pane: 'overlay',
    description: 'Traded volume histogram scaled at the bottom of the main chart.',
    defaultColor: '#10B981',
    defaultParams: {},
    paramLabels: {},
  },
  {
    id: 'volume_sma',
    name: 'Volume SMA',
    shortName: 'Vol SMA',
    category: 'VOLUME',
    pane: 'separate',
    description: 'Traded volume bars with moving average baseline in a separate pane.',
    defaultColor: '#38BDF8',
    secondaryColor: '#F59E0B',
    defaultParams: { period: 20 },
    paramLabels: { period: 'SMA Period' },
  },
  {
    id: 'obv',
    name: 'On-Balance Volume',
    shortName: 'OBV',
    category: 'VOLUME',
    pane: 'separate',
    description: 'Cumulative volume flow tracking buying vs selling pressure.',
    defaultColor: '#34D399',
    defaultParams: {},
    paramLabels: {},
  },
  {
    id: 'mfi',
    name: 'Money Flow Index',
    shortName: 'MFI',
    category: 'VOLUME',
    pane: 'separate',
    description: 'Volume-weighted RSI oscillator (0-100) with 80/20 thresholds.',
    defaultColor: '#EC4899',
    defaultParams: { period: 14 },
    paramLabels: { period: 'Period' },
  },
]

export function createIndicatorInstance(id: IndicatorId, customColor?: string): IndicatorInstance {
  const def = INDICATOR_CATALOG.find((c) => c.id === id)!
  return {
    uid: `${id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    id: def.id,
    name: def.shortName,
    category: def.category,
    pane: def.pane,
    color: customColor || def.defaultColor,
    secondaryColor: def.secondaryColor,
    params: { ...def.defaultParams },
    visible: true,
  }
}

export function formatIndicatorLabel(inst: IndicatorInstance): string {
  const vals = Object.values(inst.params)
  if (vals.length === 0) return inst.name
  return `${inst.name}(${vals.join(',')})`
}

// ── Deterministic Math Helpers ──────────────────────────────────────────────

export function calcSMA(values: number[], period: number): (number | null)[] {
  const p = Math.max(1, Math.round(period))
  const out: (number | null)[] = new Array(values.length).fill(null)
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= p) sum -= values[i - p]
    if (i >= p - 1) out[i] = sum / p
  }
  return out
}

export function calcEMA(values: number[], period: number): (number | null)[] {
  const p = Math.max(1, Math.round(period))
  const out: (number | null)[] = new Array(values.length).fill(null)
  if (values.length === 0) return out
  const k = 2 / (p + 1)
  let ema = values[0]
  out[0] = ema
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k)
    out[i] = ema
  }
  return out
}

export function calcATR(candles: CandleBar[], period: number): (number | null)[] {
  const p = Math.max(1, Math.round(period))
  const n = candles.length
  const out: (number | null)[] = new Array(n).fill(null)
  if (n === 0) return out

  const tr: number[] = new Array(n).fill(0)
  for (let i = 0; i < n; i++) {
    const h = candles[i].high
    const l = candles[i].low
    const prevC = i > 0 ? candles[i - 1].close : candles[i].open
    tr[i] = Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC))
  }

  let atr = tr[0]
  out[0] = atr
  const alpha = 1 / p
  for (let i = 1; i < n; i++) {
    atr = tr[i] * alpha + atr * (1 - alpha)
    out[i] = atr
  }
  return out
}

export function calcRSI(closes: number[], period: number): (number | null)[] {
  const p = Math.max(2, Math.round(period))
  const n = closes.length
  const out: (number | null)[] = new Array(n).fill(null)
  if (n < 2) return out

  let avgGain = 0
  let avgLoss = 0
  const alpha = 1 / p

  for (let i = 1; i < n; i++) {
    const diff = closes[i] - closes[i - 1]
    const gain = diff > 0 ? diff : 0
    const loss = diff < 0 ? -diff : 0
    if (i <= p) {
      avgGain += gain / p
      avgLoss += loss / p
      if (i === p) {
        const rs = avgLoss === 0 ? 100 : avgGain / avgLoss
        out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + rs)
      }
    } else {
      avgGain = gain * alpha + avgGain * (1 - alpha)
      avgLoss = loss * alpha + avgLoss * (1 - alpha)
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + rs)
    }
  }
  return out
}

export function calcMACD(
  closes: number[],
  fast: number,
  slow: number,
  signalPeriod: number
): {
  macd: (number | null)[]
  signal: (number | null)[]
  hist: (number | null)[]
} {
  const emaFast = calcEMA(closes, fast)
  const emaSlow = calcEMA(closes, slow)
  const macdRaw = closes.map((_, i) => (emaFast[i] ?? 0) - (emaSlow[i] ?? 0))
  const signalArr = calcEMA(macdRaw, signalPeriod)
  const histArr = macdRaw.map((m, i) => m - (signalArr[i] ?? 0))
  return { macd: macdRaw, signal: signalArr, hist: histArr }
}

export function calcBollinger(
  closes: number[],
  period: number,
  stdDevMult: number
): { upper: (number | null)[]; middle: (number | null)[]; lower: (number | null)[] } {
  const p = Math.max(2, Math.round(period))
  const upper: (number | null)[] = new Array(closes.length).fill(null)
  const middle: (number | null)[] = new Array(closes.length).fill(null)
  const lower: (number | null)[] = new Array(closes.length).fill(null)

  for (let i = p - 1; i < closes.length; i++) {
    let sum = 0
    for (let j = i - p + 1; j <= i; j++) sum += closes[j]
    const mean = sum / p
    let sq = 0
    for (let j = i - p + 1; j <= i; j++) sq += (closes[j] - mean) ** 2
    const sd = Math.sqrt(sq / p)
    middle[i] = mean
    upper[i] = mean + stdDevMult * sd
    lower[i] = mean - stdDevMult * sd
  }
  return { upper, middle, lower }
}

export function calcKeltner(
  candles: CandleBar[],
  period: number,
  multiplier: number
): { upper: (number | null)[]; middle: (number | null)[]; lower: (number | null)[] } {
  const closes = candles.map((c) => c.close)
  const mid = calcEMA(closes, period)
  const atr = calcATR(candles, period)
  const upper = mid.map((m, i) => (m !== null && atr[i] !== null ? m + multiplier * (atr[i] as number) : null))
  const lower = mid.map((m, i) => (m !== null && atr[i] !== null ? m - multiplier * (atr[i] as number) : null))
  return { upper, middle: mid, lower }
}

export function calcSupertrend(
  candles: CandleBar[],
  period: number,
  multiplier: number
): { value: (number | null)[]; direction: (1 | -1)[] } {
  const n = candles.length
  const atr = calcATR(candles, period)
  const value: (number | null)[] = new Array(n).fill(null)
  const direction: (1 | -1)[] = new Array(n).fill(1)
  if (n === 0) return { value, direction }

  const finalUpper: number[] = new Array(n).fill(0)
  const finalLower: number[] = new Array(n).fill(0)

  for (let i = 0; i < n; i++) {
    const hl2 = (candles[i].high + candles[i].low) / 2
    const a = atr[i] ?? candles[i].high - candles[i].low
    const basicUpper = hl2 + multiplier * a
    const basicLower = hl2 - multiplier * a

    if (i === 0) {
      finalUpper[i] = basicUpper
      finalLower[i] = basicLower
      direction[i] = 1
      value[i] = finalLower[i]
      continue
    }

    finalUpper[i] =
      basicUpper < finalUpper[i - 1] || candles[i - 1].close > finalUpper[i - 1]
        ? basicUpper
        : finalUpper[i - 1]
    finalLower[i] =
      basicLower > finalLower[i - 1] || candles[i - 1].close < finalLower[i - 1]
        ? basicLower
        : finalLower[i - 1]

    if (direction[i - 1] === 1) {
      if (candles[i].close < finalLower[i]) {
        direction[i] = -1
        value[i] = finalUpper[i]
      } else {
        direction[i] = 1
        value[i] = finalLower[i]
      }
    } else {
      if (candles[i].close > finalUpper[i]) {
        direction[i] = 1
        value[i] = finalLower[i]
      } else {
        direction[i] = -1
        value[i] = finalUpper[i]
      }
    }
  }
  return { value, direction }
}

export function calcIchimoku(
  candles: CandleBar[],
  tenkanP: number,
  kijunP: number,
  senkouBP: number
): {
  tenkan: (number | null)[]
  kijun: (number | null)[]
  spanA: (number | null)[]
  spanB: (number | null)[]
} {
  const midpoint = (idx: number, len: number): number | null => {
    if (idx < len - 1) return null
    let hi = -Infinity
    let lo = Infinity
    for (let j = idx - len + 1; j <= idx; j++) {
      if (candles[j].high > hi) hi = candles[j].high
      if (candles[j].low < lo) lo = candles[j].low
    }
    return (hi + lo) / 2
  }

  const tenkan = candles.map((_, i) => midpoint(i, tenkanP))
  const kijun = candles.map((_, i) => midpoint(i, kijunP))
  const spanA = candles.map((_, i) =>
    tenkan[i] !== null && kijun[i] !== null ? ((tenkan[i] as number) + (kijun[i] as number)) / 2 : null
  )
  const spanB = candles.map((_, i) => midpoint(i, senkouBP))
  return { tenkan, kijun, spanA, spanB }
}

export function calcStochRSI(
  closes: number[],
  rsiPeriod: number,
  stochPeriod: number,
  kSmooth: number,
  dSmooth: number
): { k: (number | null)[]; d: (number | null)[] } {
  const rsi = calcRSI(closes, rsiPeriod)
  const n = closes.length
  const rawK: (number | null)[] = new Array(n).fill(null)
  const p = Math.max(2, Math.round(stochPeriod))

  for (let i = 0; i < n; i++) {
    if (i < p - 1 || rsi[i] === null) continue
    let minR = Infinity
    let maxR = -Infinity
    let valid = true
    for (let j = i - p + 1; j <= i; j++) {
      if (rsi[j] === null) {
        valid = false
        break
      }
      const v = rsi[j] as number
      if (v < minR) minR = v
      if (v > maxR) maxR = v
    }
    if (!valid) continue
    rawK[i] = maxR === minR ? 50 : (((rsi[i] as number) - minR) / (maxR - minR)) * 100
  }

  // Smooth %K and %D over non-null entries
  const smoothSeries = (arr: (number | null)[], len: number): (number | null)[] => {
    const out: (number | null)[] = new Array(n).fill(null)
    const s = Math.max(1, Math.round(len))
    for (let i = 0; i < n; i++) {
      if (i < s - 1) continue
      let sum = 0
      let ok = true
      for (let j = i - s + 1; j <= i; j++) {
        if (arr[j] === null) {
          ok = false
          break
        }
        sum += arr[j] as number
      }
      if (ok) out[i] = sum / s
    }
    return out
  }

  const k = smoothSeries(rawK, kSmooth)
  const d = smoothSeries(k, dSmooth)
  return { k, d }
}

export function calcCCI(candles: CandleBar[], period: number): (number | null)[] {
  const p = Math.max(2, Math.round(period))
  const n = candles.length
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3)
  const sma = calcSMA(tp, p)
  const out: (number | null)[] = new Array(n).fill(null)

  for (let i = p - 1; i < n; i++) {
    const m = sma[i]
    if (m === null) continue
    let meanDev = 0
    for (let j = i - p + 1; j <= i; j++) meanDev += Math.abs(tp[j] - m)
    meanDev /= p
    out[i] = meanDev === 0 ? 0 : (tp[i] - m) / (0.015 * meanDev)
  }
  return out
}

export function calcOBV(candles: CandleBar[]): number[] {
  const out: number[] = new Array(candles.length).fill(0)
  for (let i = 1; i < candles.length; i++) {
    if (candles[i].close > candles[i - 1].close) {
      out[i] = out[i - 1] + candles[i].volume
    } else if (candles[i].close < candles[i - 1].close) {
      out[i] = out[i - 1] - candles[i].volume
    } else {
      out[i] = out[i - 1]
    }
  }
  return out
}

export function calcMFI(candles: CandleBar[], period: number): (number | null)[] {
  const p = Math.max(2, Math.round(period))
  const n = candles.length
  const out: (number | null)[] = new Array(n).fill(null)
  if (n < p + 1) return out

  const tp = candles.map((c) => (c.high + c.low + c.close) / 3)
  const mf = candles.map((c, i) => tp[i] * c.volume)

  for (let i = p; i < n; i++) {
    let pos = 0
    let neg = 0
    for (let j = i - p + 1; j <= i; j++) {
      if (tp[j] > tp[j - 1]) pos += mf[j]
      else if (tp[j] < tp[j - 1]) neg += mf[j]
    }
    if (pos + neg === 0) {
      out[i] = 50
    } else if (neg === 0) {
      out[i] = 100
    } else {
      const ratio = pos / neg
      out[i] = 100 - 100 / (1 + ratio)
    }
  }
  return out
}

export function computeSessionVWAP(candles: CandleBar[], isIntraday: boolean): (number | null)[] {
  const totalVol = candles.reduce((acc, c) => acc + c.volume, 0)
  if (!isIntraday || totalVol <= 0) {
    return candles.map(() => null)
  }
  let cumTPV = 0
  let cumVol = 0
  let currentDay = ''
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })

  return candles.map((c) => {
    const day = fmt.format(new Date(c.time * 1000))
    if (day !== currentDay) {
      currentDay = day
      cumTPV = 0
      cumVol = 0
    }
    const tp = (c.high + c.low + c.close) / 3
    cumTPV += tp * c.volume
    cumVol += c.volume
    return cumVol > 0 ? cumTPV / cumVol : null
  })
}

export function computeHeikinAshi(candles: CandleBar[]): CandleBar[] {
  if (candles.length === 0) return []
  const result: CandleBar[] = []
  let prevOpen = candles[0].open
  let prevClose = candles[0].close

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]
    const haClose = (c.open + c.high + c.low + c.close) / 4
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (prevOpen + prevClose) / 2
    const haHigh = Math.max(c.high, haOpen, haClose)
    const haLow = Math.min(c.low, haOpen, haClose)
    result.push({
      ...c,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
    })
    prevOpen = haOpen
    prevClose = haClose
  }
  return result
}

export function computeLinearRegressionChannel(
  prices: number[]
): { slope: number; intercept: number; stdDev: number } {
  const n = prices.length
  if (n < 2) return { slope: 0, intercept: prices[0] ?? 0, stdDev: 0 }
  let sumX = 0
  let sumY = 0
  let sumXY = 0
  let sumXX = 0
  for (let i = 0; i < n; i++) {
    sumX += i
    sumY += prices[i]
    sumXY += i * prices[i]
    sumXX += i * i
  }
  const denom = n * sumXX - sumX * sumX
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom
  const intercept = (sumY - slope * sumX) / n
  let sq = 0
  for (let i = 0; i < n; i++) {
    const err = prices[i] - (intercept + slope * i)
    sq += err * err
  }
  return { slope, intercept, stdDev: Math.sqrt(sq / n) }
}
