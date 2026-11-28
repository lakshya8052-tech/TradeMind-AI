"""
Modular Yahoo Finance (yfinance) Market Data Provider.
Handles Indian equities (.NS / .BO), Indian indices (^NSEI, ^NSEBANK, ^BSESN, etc.),
and backward-compatible global/crypto tickers with:
- Thread-safe serialized yfinance execution (avoids Windows SQLite tz-cache lock)
- Rate-limit backoff & retries
- Deterministic OHLCV aggregation (3m from 1m, 4h from 1h)
- Asia/Kolkata timezone normalization
- Honest data freshness labeling (DELAYED / HISTORICAL / STALE — never fake LIVE)
"""
import asyncio
import logging
import os
import tempfile
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import pandas as pd
import yfinance as yf

from app.core.cache import (
    TTL_PRICE_1D,
    TTL_PRICE_1H,
    TTL_PRICE_INTRADAY,
    TTL_QUOTE_CLOSED,
    TTL_QUOTE_OPEN,
    cache,
)
from app.services.providers.base import (
    DataFreshness,
    MarketDataProvider,
    MarketSessionStatus,
    ProviderCandleResult,
    ProviderQuote,
)

logger = logging.getLogger(__name__)

IST = ZoneInfo("Asia/Kolkata")

# Isolate yfinance timezone cache in a dedicated writable temp path
try:
    _tz_cache_dir = os.path.join(tempfile.gettempdir(), "trademind_yf_tz_cache")
    os.makedirs(_tz_cache_dir, exist_ok=True)
    yf.set_tz_cache_location(_tz_cache_dir)
except Exception:
    pass

_yf_lock = threading.Lock()

SUPPORTED_INTERVALS = ("1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1wk", "1mo")
SUPPORTED_RANGES = ("1d", "5d", "1mo", "3mo", "6mo", "1y", "5y", "max")

# Yahoo Finance maximum historical lookback constraints per base interval
INTERVAL_RANGE_LIMITS: Dict[str, List[str]] = {
    "1m": ["1d", "5d"],
    "3m": ["1d", "5d"],
    "5m": ["1d", "5d", "1mo"],
    "15m": ["1d", "5d", "1mo"],
    "30m": ["1d", "5d", "1mo"],
    "1h": ["1d", "5d", "1mo", "3mo", "6mo", "1y"],
    "2h": ["5d", "1mo", "3mo", "6mo", "1y"],
    "4h": ["5d", "1mo", "3mo", "6mo", "1y"],
    "1d": ["5d", "1mo", "3mo", "6mo", "1y", "5y", "max"],
    "1wk": ["1mo", "3mo", "6mo", "1y", "5y", "max"],
    "1mo": ["6mo", "1y", "5y", "max"],
}

DEFAULT_RANGE_FOR_INTERVAL: Dict[str, str] = {
    "1m": "1d",
    "3m": "5d",
    "5m": "5d",
    "15m": "1mo",
    "30m": "1mo",
    "1h": "3mo",
    "2h": "6mo",
    "4h": "6mo",
    "1d": "1y",
    "1wk": "5y",
    "1mo": "max",
}

INTRADAY_INTERVALS = {"1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h"}


def _now_ist() -> datetime:
    return datetime.now(IST)


def _format_ist_timestamp(ts_unix: Optional[int] = None) -> str:
    if ts_unix:
        dt = datetime.fromtimestamp(ts_unix, tz=IST)
    else:
        dt = _now_ist()
    return dt.strftime("%Y-%m-%d %H:%M:%S IST")


def is_indian_market_open(now_ist: Optional[datetime] = None) -> bool:
    """NSE/BSE regular cash market hours: Mon-Fri 09:15 to 15:30 IST."""
    dt = now_ist or _now_ist()
    if dt.weekday() >= 5:
        return False
    mins = dt.hour * 60 + dt.minute
    return (9 * 60 + 15) <= mins <= (15 * 60 + 30)


def _effective_range(interval: str, requested_range: str) -> Tuple[str, Optional[str]]:
    """Clamp requested_range to Yahoo Finance's supported window for the interval, with a clear notice."""
    req = requested_range if requested_range in SUPPORTED_RANGES else DEFAULT_RANGE_FOR_INTERVAL.get(interval, "1y")
    allowed = INTERVAL_RANGE_LIMITS.get(interval, list(SUPPORTED_RANGES))
    if req in allowed:
        return req, None

    # Pick closest supported range: if requested is larger than max allowed, pick max allowed;
    # if smaller than min allowed (e.g., 1d for 1wk), pick min allowed.
    req_idx = SUPPORTED_RANGES.index(req)
    allowed_indices = [SUPPORTED_RANGES.index(r) for r in allowed]
    if req_idx > max(allowed_indices):
        chosen = SUPPORTED_RANGES[max(allowed_indices)]
        return (
            chosen,
            f"Yahoo Finance limits '{interval}' history to {chosen}. Displaying maximum available '{chosen}' window instead of '{req}'.",
        )
    chosen = SUPPORTED_RANGES[min(allowed_indices)]
    return (
        chosen,
        f"'{interval}' candles require at least '{chosen}' range to form complete bars. Displaying '{chosen}' window.",
    )


def _normalize_yf_dataframe(df: pd.DataFrame, interval: str) -> pd.DataFrame:
    """Convert raw yfinance OHLCV DataFrame into normalized Asia/Kolkata DataFrame."""
    if df is None or df.empty:
        return pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"])

    work = df.copy()
    if isinstance(work.columns, pd.MultiIndex):
        work.columns = work.columns.get_level_values(0)

    # Ensure standard column names exist
    col_map = {c.lower(): c for c in work.columns}
    required = ["open", "high", "low", "close"]
    if not all(k in col_map for k in required):
        return pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"])

    work = work.rename(
        columns={
            col_map["open"]: "open",
            col_map["high"]: "high",
            col_map["low"]: "low",
            col_map["close"]: "close",
            **({col_map["volume"]: "volume"} if "volume" in col_map else {}),
        }
    )
    if "volume" not in work.columns:
        work["volume"] = 0.0

    work = work[["open", "high", "low", "close", "volume"]].dropna(subset=["open", "high", "low", "close"])
    work = work[(work["close"] > 0) & (work["open"] > 0) & (work["high"] > 0) & (work["low"] > 0)]
    if work.empty:
        return pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"])

    idx = pd.to_datetime(work.index)
    if idx.tz is None:
        # Daily/weekly/monthly dates from yfinance are tz-naive exchange dates; localize to IST market open
        idx = idx.tz_localize(IST)
    else:
        idx = idx.tz_convert(IST)

    work.index = idx
    work = work[~work.index.duplicated(keep="last")].sort_index()
    work["volume"] = work["volume"].fillna(0.0).astype(float)

    is_intraday = interval in INTRADAY_INTERVALS
    date_fmt = "%Y-%m-%d %H:%M" if is_intraday else "%Y-%m-%d"

    out = pd.DataFrame(
        {
            "time": [int(ts.timestamp()) for ts in work.index],
            "date": work.index.strftime(date_fmt),
            "open": work["open"].astype(float).values,
            "high": work["high"].astype(float).values,
            "low": work["low"].astype(float).values,
            "close": work["close"].astype(float).values,
            "volume": work["volume"].astype(float).values,
        },
        index=work.index,
    )
    return out.reset_index(drop=True)


def aggregate_candles(df: pd.DataFrame, target_interval: str) -> pd.DataFrame:
    """
    Deterministically aggregate smaller-interval OHLCV candles into 3m (from 1m) or 4h (from 1h):
      Open = First candle's open
      High = Maximum high
      Low = Minimum low
      Close = Last candle's close
      Volume = Sum of volumes
    Aligned to Asia/Kolkata trading session (09:15 IST).
    """
    if df is None or df.empty:
        return pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"])

    work = df.copy()
    dt_index = pd.to_datetime(work["time"], unit="s", utc=True).dt.tz_convert(IST)
    work["dt_ist"] = dt_index

    if target_interval == "3m":
        # Anchor 3-minute buckets to 09:15 IST each trading day (or 00:00 if non-IST hours)
        # Shift by -15 minutes so 09:15 aligns with 09:00 boundary, floor to 3min, then shift +15 minutes.
        shifted = work["dt_ist"] - pd.Timedelta(minutes=15)
        bucket = shifted.dt.floor("3min") + pd.Timedelta(minutes=15)
        work["bucket"] = bucket
    elif target_interval in ("2h", "4h"):
        # Anchor 2h/4h buckets to 09:15 IST per day for Indian equities,
        # or standard UTC buckets for 24h markets.
        bucket_hours = 2 if target_interval == "2h" else 4
        hours = work["dt_ist"].dt.hour
        is_ist_session = bool(((hours >= 9) & (hours <= 16)).mean() > 0.85)
        if is_ist_session:
            day_open = work["dt_ist"].dt.normalize() + pd.Timedelta(hours=9, minutes=15)
            elapsed_hours = (work["dt_ist"] - day_open).dt.total_seconds() / 3600.0
            slot = (elapsed_hours.clip(lower=0) // bucket_hours).astype(int)
            work["bucket"] = day_open + pd.to_timedelta(slot * bucket_hours, unit="h")
        else:
            work["bucket"] = work["dt_ist"].dt.floor(f"{bucket_hours}h")
    else:
        return df

    grouped = (
        work.sort_values("time")
        .groupby("bucket", sort=True)
        .agg(
            open=("open", "first"),
            high=("high", "max"),
            low=("low", "min"),
            close=("close", "last"),
            volume=("volume", "sum"),
        )
        .dropna(subset=["open", "high", "low", "close"])
    )

    if grouped.empty:
        return pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"])

    out = pd.DataFrame(
        {
            "time": [int(ts.timestamp()) for ts in grouped.index],
            "date": grouped.index.strftime("%Y-%m-%d %H:%M"),
            "open": grouped["open"].astype(float).values,
            "high": grouped["high"].astype(float).values,
            "low": grouped["low"].astype(float).values,
            "close": grouped["close"].astype(float).values,
            "volume": grouped["volume"].astype(float).values,
        }
    )
    return out.reset_index(drop=True)


def _retry_yf(fn, retries: int = 3, base_delay: float = 0.8):
    """Execute a synchronous yfinance call under a lock with exponential backoff on transient/rate-limit errors."""
    last_err: Optional[Exception] = None
    for attempt in range(retries):
        try:
            with _yf_lock:
                return fn()
        except Exception as exc:
            last_err = exc
            msg = str(exc).lower()
            is_rate_limit = "429" in msg or "too many requests" in msg or "rate" in msg
            delay = base_delay * (2**attempt) * (1.8 if is_rate_limit else 1.0)
            logger.warning(f"yfinance attempt {attempt + 1}/{retries} failed: {exc}")
            if attempt < retries - 1:
                time.sleep(delay)
    if last_err:
        raise last_err
    return None


class YFinanceProvider(MarketDataProvider):
    name = "Yahoo Finance (yfinance)"

    def get_market_status(self) -> MarketSessionStatus:
        return "OPEN" if is_indian_market_open() else "CLOSED"

    def _determine_data_status(
        self, symbol: str, interval: str, last_ts_unix: Optional[int], is_stale_cache: bool = False
    ) -> DataFreshness:
        if is_stale_cache:
            return "STALE"
        market_open = is_indian_market_open()
        if interval in ("1d", "1wk", "1mo") and not market_open:
            return "HISTORICAL"
        if last_ts_unix:
            age_seconds = time.time() - last_ts_unix
            if not market_open and (symbol.endswith(".NS") or symbol.endswith(".BO") or symbol.startswith("^")):
                return "HISTORICAL"
            if market_open and age_seconds <= 1800:
                return "DELAYED"
        return "DELAYED" if market_open else "HISTORICAL"

    def _fetch_history_sync(
        self, symbol: str, yf_interval: str, yf_range: str
    ) -> Tuple[pd.DataFrame, str, Optional[float]]:
        def _run():
            ticker = yf.Ticker(symbol)
            hist = ticker.history(period=yf_range, interval=yf_interval, auto_adjust=False, prepost=False)
            asset_name = symbol
            prev_close: Optional[float] = None
            try:
                fi = ticker.fast_info
                prev_close = float(fi.get("previousClose")) if fi and fi.get("previousClose") else None
            except Exception:
                prev_close = None
            try:
                info = ticker.get_info() if hist is not None and not hist.empty else {}
                if isinstance(info, dict):
                    asset_name = info.get("shortName") or info.get("longName") or symbol
                    if prev_close is None and info.get("previousClose"):
                        prev_close = float(info["previousClose"])
            except Exception:
                pass
            return hist, str(asset_name), prev_close

        hist, asset_name, prev_close = _retry_yf(_run, retries=3)
        norm = _normalize_yf_dataframe(hist, yf_interval)
        return norm, asset_name, prev_close

    def _fetch_history_fast_sync(self, symbol: str, yf_interval: str, yf_range: str) -> pd.DataFrame:
        """Fast OHLCV-only fetch via yf.Ticker.history without extra info HTTP round-trip."""
        def _run():
            ticker = yf.Ticker(symbol)
            return ticker.history(period=yf_range, interval=yf_interval, auto_adjust=False, prepost=False)

        hist = _retry_yf(_run, retries=3)
        return _normalize_yf_dataframe(hist, yf_interval)

    async def fetch_candles(
        self,
        symbol: str,
        interval: str,
        range_str: str = "1y",
        force_refresh: bool = False,
    ) -> ProviderCandleResult:
        clean_sym = symbol.strip().upper()
        req_interval = interval if interval in SUPPORTED_INTERVALS else "1d"
        eff_range, notice = _effective_range(req_interval, range_str)

        cache_key = f"yf:candles:{clean_sym}:{req_interval}:{eff_range}"
        cached_val, is_fresh, _ = cache.get_with_meta(cache_key)
        if not force_refresh and cached_val is not None and is_fresh:
            return cached_val

        loop = asyncio.get_running_loop()
        source_interval = (
            "1m" if req_interval == "3m" else ("1h" if req_interval in ("2h", "4h") else req_interval)
        )
        warnings: List[str] = []

        try:
            df, asset_name, prev_close = await loop.run_in_executor(
                None, self._fetch_history_sync, clean_sym, source_interval, eff_range
            )
            if req_interval in ("3m", "2h", "4h") and not df.empty:
                df = aggregate_candles(df, req_interval)
                warnings.append(
                    f"Aggregated {req_interval} OHLCV candles deterministically from {source_interval} source bars."
                )

            if len(df) >= 2:
                if req_interval in ("1d", "1wk", "1mo"):
                    prev_close = float(df["close"].iloc[-2])
                else:
                    dt_dates = pd.to_datetime(df["time"], unit="s", utc=True).dt.tz_convert(IST).dt.date
                    latest_date = dt_dates.iloc[-1]
                    prior_bars = df[dt_dates < latest_date]
                    if not prior_bars.empty:
                        prev_close = float(prior_bars["close"].iloc[-1])
                    elif prev_close is None:
                        prev_close = float(df["open"].iloc[0])

            last_ts = int(df["time"].iloc[-1]) if not df.empty else None
            market_status = self.get_market_status()
            data_status = self._determine_data_status(clean_sym, req_interval, last_ts, is_stale_cache=False)

            result = ProviderCandleResult(
                symbol=clean_sym,
                asset_name=asset_name,
                interval=req_interval,
                requested_range=eff_range,
                df=df,
                prev_close=round(prev_close, 4) if prev_close is not None else None,
                last_updated=_format_ist_timestamp(last_ts),
                data_status=data_status,
                market_status=market_status,
                source=self.name,
                timezone="Asia/Kolkata",
                notice=notice,
                warnings=warnings,
            )

            if not df.empty:
                ttl = (
                    TTL_PRICE_INTRADAY
                    if req_interval in ("1m", "3m", "5m", "15m", "30m")
                    else (TTL_PRICE_1H if req_interval in ("1h", "2h", "4h") else TTL_PRICE_1D)
                )
                cache.set(cache_key, result, ttl)
            return result
        except Exception as exc:
            logger.error(f"Candle fetch failed for {clean_sym} ({req_interval}/{eff_range}): {exc}")
            if cached_val is not None:
                stale_result = ProviderCandleResult(
                    symbol=cached_val.symbol,
                    asset_name=cached_val.asset_name,
                    interval=cached_val.interval,
                    requested_range=cached_val.requested_range,
                    df=cached_val.df,
                    prev_close=cached_val.prev_close,
                    last_updated=cached_val.last_updated,
                    data_status="STALE",
                    market_status=self.get_market_status(),
                    source=cached_val.source,
                    timezone="Asia/Kolkata",
                    notice=f"Showing cached data (provider error: {exc}).",
                    warnings=cached_val.warnings + ["Upstream fetch failed; serving stale cached candles."],
                )
                return stale_result

            return ProviderCandleResult(
                symbol=clean_sym,
                asset_name=clean_sym,
                interval=req_interval,
                requested_range=eff_range,
                df=pd.DataFrame(columns=["time", "date", "open", "high", "low", "close", "volume"]),
                prev_close=None,
                last_updated=_format_ist_timestamp(),
                data_status="STALE",
                market_status=self.get_market_status(),
                source=self.name,
                timezone="Asia/Kolkata",
                notice=f"Market data temporarily unavailable for {clean_sym} ({req_interval}).",
                warnings=[str(exc)],
            )

    def _download_batch_sync(self, symbols: List[str]) -> pd.DataFrame:
        def _run():
            return yf.download(
                tickers=symbols,
                period="5d",
                interval="1d",
                group_by="ticker",
                auto_adjust=False,
                threads=False,
                progress=False,
            )

        return _retry_yf(_run, retries=3, base_delay=1.0)

    def _parse_quote_from_ohlcv(
        self,
        sym: str,
        sub_df: pd.DataFrame,
        company_name: str,
        exchange: str,
        market_status: MarketSessionStatus,
        is_stale: bool = False,
    ) -> Optional[ProviderQuote]:
        if sub_df is None or sub_df.empty:
            return None

        work = sub_df.dropna(subset=["Close"]).copy()
        if work.empty:
            return None

        # Ensure chronological sort
        work = work.sort_index()
        last_row = work.iloc[-1]
        ltp = float(last_row["Close"])
        if pd.isna(ltp) or ltp <= 0:
            return None

        open_px = float(last_row["Open"]) if pd.notna(last_row.get("Open")) and float(last_row["Open"]) > 0 else ltp
        high_px = float(last_row["High"]) if pd.notna(last_row.get("High")) and float(last_row["High"]) > 0 else ltp
        low_px = float(last_row["Low"]) if pd.notna(last_row.get("Low")) and float(last_row["Low"]) > 0 else ltp
        vol = float(last_row["Volume"]) if pd.notna(last_row.get("Volume")) else 0.0

        prev_close = float(work.iloc[-2]["Close"]) if len(work) >= 2 and pd.notna(work.iloc[-2]["Close"]) else open_px
        change = ltp - prev_close
        change_pct = (change / prev_close * 100.0) if prev_close > 0 else 0.0

        last_idx = pd.to_datetime(work.index[-1])
        if last_idx.tzinfo is None:
            last_idx = last_idx.tz_localize(IST)
        else:
            last_idx = last_idx.tz_convert(IST)
        ts_unix = int(last_idx.timestamp())

        data_status = self._determine_data_status(sym, "1d", ts_unix, is_stale_cache=is_stale)
        digits = 4 if ltp < 10 else 2

        return ProviderQuote(
            symbol=sym,
            company_name=company_name or sym,
            exchange=exchange,
            ltp=round(ltp, digits),
            change=round(change, digits),
            change_pct=round(change_pct, 2),
            open=round(open_px, digits),
            high=round(high_px, digits),
            low=round(low_px, digits),
            prev_close=round(prev_close, digits),
            volume=round(vol, 2),
            turnover=None,  # Free Yahoo Finance OHLCV feed does not publish exchange turnover separately
            last_updated=_format_ist_timestamp(ts_unix),
            timestamp_unix=ts_unix,
            data_status=data_status,
            market_status=market_status,
            source=self.name,
        )

    async def fetch_quote(
        self, symbol: str, company_name: str = "", exchange: str = "NSE"
    ) -> Optional[ProviderQuote]:
        clean_sym = symbol.strip().upper()
        cache_key = f"yf:quote:{clean_sym}"
        cached_val, is_fresh, _ = cache.get_with_meta(cache_key)
        if cached_val is not None and is_fresh:
            return cached_val

        res = await self.fetch_batch_quotes(
            [{"symbol": clean_sym, "name": company_name or clean_sym, "exchange": exchange}]
        )
        return res.get(clean_sym) or cached_val

    async def fetch_batch_quotes(
        self,
        instruments: List[Dict[str, str]],
        force_refresh: bool = False,
    ) -> Dict[str, ProviderQuote]:
        if not instruments:
            return {}

        market_status = self.get_market_status()
        ttl = TTL_QUOTE_OPEN if market_status == "OPEN" else TTL_QUOTE_CLOSED
        results: Dict[str, ProviderQuote] = {}
        to_fetch: List[Dict[str, str]] = []

        for inst in instruments:
            sym = inst["symbol"].strip().upper()
            cache_key = f"yf:quote:{sym}"
            cached_val, is_fresh, _ = cache.get_with_meta(cache_key)
            if not force_refresh and cached_val is not None and is_fresh:
                results[sym] = cached_val
            else:
                to_fetch.append(
                    {
                        "symbol": sym,
                        "name": inst.get("name", sym),
                        "exchange": inst.get("exchange", "NSE"),
                    }
                )

        if not to_fetch:
            return results

        loop = asyncio.get_running_loop()
        chunk_size = 40
        for i in range(0, len(to_fetch), chunk_size):
            chunk = to_fetch[i : i + chunk_size]
            symbols = [c["symbol"] for c in chunk]
            meta_map = {c["symbol"]: c for c in chunk}

            try:
                raw_df = await loop.run_in_executor(None, self._download_batch_sync, symbols)
                if raw_df is None or raw_df.empty:
                    raise ValueError("Empty batch dataframe from yfinance")

                for sym in symbols:
                    try:
                        if len(symbols) == 1 and not isinstance(raw_df.columns, pd.MultiIndex):
                            sub = raw_df
                        elif isinstance(raw_df.columns, pd.MultiIndex):
                            lvl0 = raw_df.columns.get_level_values(0)
                            if sym not in lvl0:
                                continue
                            sub = raw_df[sym]
                        else:
                            continue

                        meta = meta_map[sym]
                        quote = self._parse_quote_from_ohlcv(
                            sym=sym,
                            sub_df=sub,
                            company_name=meta["name"],
                            exchange=meta["exchange"],
                            market_status=market_status,
                        )
                        if quote is not None:
                            results[sym] = quote
                            cache.set(f"yf:quote:{sym}", quote, ttl)
                    except Exception as sym_err:
                        logger.debug(f"Failed parsing batch quote for {sym}: {sym_err}")
            except Exception as exc:
                logger.warning(f"Batch quote download failed for chunk ({len(symbols)} syms): {exc}")
                # Serve stale cached entries if available
                for sym in symbols:
                    cached_val, _, _ = cache.get_with_meta(f"yf:quote:{sym}")
                    if cached_val is not None and sym not in results:
                        results[sym] = ProviderQuote(
                            **{
                                **cached_val.__dict__,
                                "data_status": "STALE",
                                "market_status": market_status,
                            }
                        )

        return results


market_provider = YFinanceProvider()
