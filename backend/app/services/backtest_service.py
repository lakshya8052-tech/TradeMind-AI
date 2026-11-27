"""Fixed async backtest engine using real OHLCV history and deterministic strategy agents."""
from typing import Literal

from app.models.schemas import BacktestResponse
from app.services.agents import run_momentum_agent, run_trend_agent
from app.services.data_fetcher import fetch_market_ohlcv
from app.services.indicators import compute_indicators


async def run_backtest(
    symbol: str, timeframe: Literal["1h", "1d"] = "1d"
) -> BacktestResponse:
    norm_symbol, _, _, df, validation = await fetch_market_ohlcv(symbol, timeframe)
    if not validation.is_valid or len(df) < 50:
        raise ValueError(f"Insufficient valid market data for backtesting {norm_symbol}")

    enriched, _ = compute_indicators(df)
    starting_balance = 10000.0
    balance = starting_balance
    position = 0.0
    entry_price = 0.0
    fee_rate = 0.001
    fees_paid = 0.0
    wins = 0
    losses = 0
    total_trades = 0

    for i in range(40, len(enriched)):
        window = enriched.iloc[: i + 1]
        close = float(window["close"].iloc[-1])
        rsi = float(window["rsi14"].iloc[-1])
        ema20 = float(window["ema20"].iloc[-1])
        ema50 = float(window["ema50"].iloc[-1])
        macd_hist = float(window["macd_histogram"].iloc[-1])

        bullish = close > ema20 > ema50 and rsi < 70 and macd_hist > 0
        bearish = close < ema20 or rsi > 75 or macd_hist < 0

        if bullish and position == 0.0:
            fee = balance * fee_rate
            fees_paid += fee
            position = (balance - fee) / close
            entry_price = close
            balance = 0.0
            total_trades += 1
        elif bearish and position > 0.0:
            proceeds = position * close
            fee = proceeds * fee_rate
            fees_paid += fee
            balance = proceeds - fee
            if close > entry_price:
                wins += 1
            else:
                losses += 1
            position = 0.0

    if position > 0.0:
        last_close = float(enriched["close"].iloc[-1])
        proceeds = position * last_close
        fee = proceeds * fee_rate
        fees_paid += fee
        balance = proceeds - fee
        if last_close > entry_price:
            wins += 1
        else:
            losses += 1

    ret_pct = ((balance - starting_balance) / starting_balance) * 100.0
    win_rate = (wins / total_trades * 100.0) if total_trades > 0 else 0.0

    return BacktestResponse(
        symbol=norm_symbol,
        timeframe=timeframe,
        bars_tested=len(enriched) - 40,
        starting_balance=round(starting_balance, 2),
        ending_balance=round(balance, 2),
        return_percent=round(ret_pct, 2),
        total_trades=total_trades,
        wins=wins,
        losses=losses,
        win_rate=round(win_rate, 2),
        fees_paid=round(fees_paid, 2),
    )
