"""
Historical Pattern Matcher (Slide 4 & Slide 5).
Vectorizes normalized indicator state (RSI, EMA20_dist_pct, MACD_hist_norm, ATR_pct, volume_ratio)
using NumPy/Pandas and retrieves the top 8 most structurally similar historical setups
to compute actual forward 5-bar and 10-bar return outcomes.
"""
from typing import List

import numpy as np
import pandas as pd

from app.models.schemas import HistoricalMatch, HistoricalSummary


FEATURE_COLS = ["rsi14", "ema20_dist_pct", "macd_hist_norm", "atr_pct", "volume_ratio"]


def find_historical_patterns(df: pd.DataFrame, top_k: int = 8) -> HistoricalSummary:
    """Scan historical OHLCV bars for structurally similar indicator setups."""
    if len(df) < 50:
        return HistoricalSummary(
            sample_size=0,
            lookback_bars=len(df),
            matches=[],
            win_rate_5_bar_pct=50.0,
            avg_move_5_bar_pct=0.0,
            win_rate_10_bar_pct=50.0,
            avg_move_10_bar_pct=0.0,
            historical_bias="MIXED",
            summary_text="Insufficient historical bars (<50) for pattern matching.",
        )

    work = df.copy().reset_index(drop=True)
    # Exclude warm-up (first 25 bars) and last 10 bars (need forward 10-bar outcome)
    start_idx = 25
    end_idx = len(work) - 10
    if end_idx - start_idx < top_k:
        return HistoricalSummary(
            sample_size=0,
            lookback_bars=len(df),
            matches=[],
            win_rate_5_bar_pct=50.0,
            avg_move_5_bar_pct=0.0,
            win_rate_10_bar_pct=50.0,
            avg_move_10_bar_pct=0.0,
            historical_bias="MIXED",
            summary_text="Insufficient lookback window for forward outcome validation.",
        )

    feat_df = work[FEATURE_COLS].astype(float).ffill().bfill().fillna(0.0)
    matrix = feat_df.to_numpy(dtype=np.float64)

    # Z-score standardization across available history so features are equally scaled
    hist_matrix = matrix[start_idx:end_idx]
    mean = hist_matrix.mean(axis=0)
    std = hist_matrix.std(axis=0)
    std = np.where(std < 1e-6, 1.0, std)

    norm_hist = (hist_matrix - mean) / std
    norm_curr = (matrix[-1] - mean) / std

    # Euclidean distance -> bounded similarity % (100 * exp(-dist / sqrt(D)))
    dists = np.linalg.norm(norm_hist - norm_curr, axis=1)
    # Cosine similarity blend for directional state alignment
    curr_norm = np.linalg.norm(norm_curr)
    hist_norms = np.linalg.norm(norm_hist, axis=1)
    denom = np.where((hist_norms * curr_norm) < 1e-8, 1.0, hist_norms * curr_norm)
    cos_sim = np.clip((norm_hist @ norm_curr) / denom, -1.0, 1.0)

    dim_scale = np.sqrt(len(FEATURE_COLS))
    dist_sim = np.exp(-dists / (1.8 * dim_scale))
    combined_sim = 0.65 * dist_sim + 0.35 * ((cos_sim + 1.0) / 2.0)

    # Non-overlapping top-k selection (at least 5 bars apart so we don't pick adjacent candles)
    order = np.argsort(-combined_sim)
    selected_indices: List[int] = []
    for rel_idx in order:
        abs_idx = start_idx + int(rel_idx)
        if all(abs(abs_idx - s) >= 5 for s in selected_indices):
            selected_indices.append(abs_idx)
        if len(selected_indices) >= top_k:
            break

    matches: List[HistoricalMatch] = []
    fwd5_list: List[float] = []
    fwd10_list: List[float] = []

    for abs_idx in selected_indices:
        rel_idx = abs_idx - start_idx
        sim_pct = round(float(np.clip(combined_sim[rel_idx] * 100.0, 0.0, 99.9)), 1)
        entry_close = float(work.loc[abs_idx, "close"])
        c5 = float(work.loc[abs_idx + 5, "close"])
        c10 = float(work.loc[abs_idx + 10, "close"])
        ret5 = ((c5 - entry_close) / entry_close) * 100.0 if entry_close > 0 else 0.0
        ret10 = ((c10 - entry_close) / entry_close) * 100.0 if entry_close > 0 else 0.0

        fwd5_list.append(ret5)
        fwd10_list.append(ret10)
        matches.append(
            HistoricalMatch(
                date=str(work.loc[abs_idx, "date"]),
                similarity_pct=sim_pct,
                rsi14=round(float(work.loc[abs_idx, "rsi14"]), 1),
                atr_pct=round(float(work.loc[abs_idx, "atr_pct"]), 2),
                forward_5_return_pct=round(ret5, 2),
                forward_10_return_pct=round(ret10, 2),
            )
        )

    n = len(matches)
    win5 = round((sum(1 for r in fwd5_list if r > 0) / n) * 100.0, 1) if n else 50.0
    win10 = round((sum(1 for r in fwd10_list if r > 0) / n) * 100.0, 1) if n else 50.0
    avg5 = round(float(np.mean(fwd5_list)), 2) if n else 0.0
    avg10 = round(float(np.mean(fwd10_list)), 2) if n else 0.0

    if win10 >= 62.5 and avg10 > 0.5:
        hist_bias = "BULLISH"
    elif win10 <= 37.5 and avg10 < -0.5:
        hist_bias = "BEARISH"
    else:
        hist_bias = "MIXED"

    summary_text = (
        f"Across {n} structurally similar setups in {len(df)} bars, "
        f"5-bar win rate was {win5:.1f}% (avg {avg5:+.2f}%) and "
        f"10-bar win rate was {win10:.1f}% (avg {avg10:+.2f}%)."
    )

    return HistoricalSummary(
        sample_size=n,
        lookback_bars=len(df),
        matches=matches,
        win_rate_5_bar_pct=win5,
        avg_move_5_bar_pct=avg5,
        win_rate_10_bar_pct=win10,
        avg_move_10_bar_pct=avg10,
        historical_bias=hist_bias,
        summary_text=summary_text,
    )
