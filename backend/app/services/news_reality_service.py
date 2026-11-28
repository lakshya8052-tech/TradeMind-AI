"""
News vs. Chart Reality Check Service.
Fetches real-time RSS headlines (Yahoo Finance RSS, Cointelegraph RSS, Google News RSS)
with 3-minute TTL caching, scores headlines deterministically via financial lexicons,
and cross-checks headline sentiment against Price Action & SMC chart structure.
"""
import asyncio
import email.utils
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional, Tuple
from urllib.parse import quote_plus

import httpx

from app.core.cache import TTL_NEWS, cache
from app.models.schemas import AgentResult, NewsHeadlineItem, NewsRealityResult

logger = logging.getLogger(__name__)

BULLISH_LEXICON: Dict[str, int] = {
    "surge": 1,
    "surges": 1,
    "rally": 1,
    "rallies": 1,
    "breakout": 1,
    "beat": 1,
    "beats": 1,
    "approval": 1,
    "approved": 1,
    "accumulation": 1,
    "soar": 1,
    "soars": 1,
    "jump": 1,
    "jumps": 1,
    "gain": 1,
    "gains": 1,
    "bullish": 1,
    "upgrade": 1,
    "upgraded": 1,
    "record": 1,
    "boom": 1,
    "outperform": 1,
    "buying": 1,
    "inflow": 1,
    "inflows": 1,
}

BEARISH_LEXICON: Dict[str, int] = {
    "crash": -1,
    "crashes": -1,
    "plunge": -1,
    "plunges": -1,
    "sec": -1,
    "lawsuit": -1,
    "sued": -1,
    "rejection": -1,
    "rejected": -1,
    "dump": -1,
    "dumps": -1,
    "miss": -1,
    "misses": -1,
    "drop": -1,
    "drops": -1,
    "fall": -1,
    "falls": -1,
    "bearish": -1,
    "downgrade": -1,
    "downgraded": -1,
    "selloff": -1,
    "sell-off": -1,
    "warning": -1,
    "fraud": -1,
    "hack": -1,
    "outflow": -1,
    "slump": -1,
}

RSS_HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; TradeMindAI/1.0; +https://trademind.local)"
}


def score_headline_text(text: str) -> Tuple[int, Literal["BULLISH", "BEARISH", "NEUTRAL"]]:
    tokens = re.findall(r"[a-zA-Z0-9\-]+", (text or "").lower())
    score = 0
    for tok in tokens:
        if tok in BULLISH_LEXICON:
            score += BULLISH_LEXICON[tok]
        if tok in BEARISH_LEXICON:
            score += BEARISH_LEXICON[tok]
    if score > 0:
        return score, "BULLISH"
    if score < 0:
        return score, "BEARISH"
    return 0, "NEUTRAL"


def _parse_pub_date(raw_date: str) -> Tuple[str, float]:
    if not raw_date:
        now = datetime.now(timezone.utc)
        return now.strftime("%Y-%m-%d %H:%M UTC"), now.timestamp()
    try:
        dt = email.utils.parsedate_to_datetime(raw_date)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt_utc = dt.astimezone(timezone.utc)
        return dt_utc.strftime("%Y-%m-%d %H:%M UTC"), dt_utc.timestamp()
    except Exception:
        now = datetime.now(timezone.utc)
        return raw_date[:25], now.timestamp()


async def _fetch_rss_items(
    client: httpx.AsyncClient, url: str, fallback_publisher: str
) -> List[Tuple[NewsHeadlineItem, float]]:
    try:
        resp = await client.get(url)
        if resp.status_code != 200 or not resp.text:
            return []
        root = ET.fromstring(resp.text)
        items: List[Tuple[NewsHeadlineItem, float]] = []
        for item_el in root.findall(".//item")[:10]:
            title = (item_el.findtext("title") or "").strip()
            link = (item_el.findtext("link") or "").strip()
            pub_raw = (item_el.findtext("pubDate") or "").strip()
            src_el = item_el.find("source")
            publisher = (src_el.text.strip() if src_el is not None and src_el.text else "") or fallback_publisher
            # Google News appends " - Publisher" to titles; strip cleanly if present
            if " - " in title and publisher == fallback_publisher:
                parts = title.rsplit(" - ", 1)
                if len(parts[1]) <= 40:
                    title, publisher = parts[0].strip(), parts[1].strip()
            if not title or not link:
                continue
            pub_str, ts = _parse_pub_date(pub_raw)
            sc, sent = score_headline_text(title)
            items.append(
                (
                    NewsHeadlineItem(
                        title=title,
                        link=link,
                        publisher=publisher,
                        published_at=pub_str,
                        sentiment=sent,
                        score=sc,
                    ),
                    ts,
                )
            )
        return items
    except Exception as exc:
        logger.debug(f"RSS fetch error ({url}): {exc}")
        return []


async def evaluate_news_reality(
    symbol: str,
    asset_name: str,
    asset_type: str,
    agents: List[AgentResult],
) -> NewsRealityResult:
    """Fetch symbol RSS headlines (3-min TTL) and cross-check sentiment against chart agents."""
    clean_sym = symbol.strip().upper()
    cache_key = f"news_headlines:{clean_sym}"
    cached_headlines: Optional[List[NewsHeadlineItem]] = cache.get(cache_key)

    if cached_headlines is None:
        urls: List[Tuple[str, str]] = []
        if asset_type == "crypto":
            coin = clean_sym.split("-")[0]
            coin_name_map = {"BTC": "Bitcoin", "ETH": "Ethereum", "SOL": "Solana"}
            query = quote_plus(coin_name_map.get(coin, coin))
            urls = [
                ("https://cointelegraph.com/rss", "Cointelegraph"),
                (
                    f"https://news.google.com/rss/search?q={query}+crypto&hl=en-US&gl=US&ceid=US:en",
                    "Google News",
                ),
            ]
        else:
            short_name = asset_name.replace("Limited", "").replace("Ltd", "").strip()
            base_sym = clean_sym.replace(".NS", "").replace(".BO", "").replace("^", "")
            query = quote_plus(short_name or base_sym)
            urls = [
                (
                    f"https://feeds.finance.yahoo.com/rss/2.0/headline?s={quote_plus(clean_sym)}&region=US&lang=en-US",
                    "Yahoo Finance",
                ),
                (
                    f"https://news.google.com/rss/search?q={query}+stock+market&hl=en-US&gl=US&ceid=US:en",
                    "Google News",
                ),
            ]

        async with httpx.AsyncClient(timeout=8.0, headers=RSS_HEADERS, follow_redirects=True) as client:
            batches = await asyncio.gather(
                *[_fetch_rss_items(client, u, pub) for u, pub in urls],
                return_exceptions=True,
            )

        merged: List[Tuple[NewsHeadlineItem, float]] = []
        seen_titles = set()
        for batch in batches:
            if isinstance(batch, Exception):
                continue
            for item, ts in batch:
                key = item.title.lower()[:80]
                if key not in seen_titles:
                    seen_titles.add(key)
                    merged.append((item, ts))

        # For crypto Cointelegraph general feed, prioritize headlines mentioning coin name/ticker
        if asset_type == "crypto" and merged:
            coin_tok = clean_sym.split("-")[0].lower()
            coin_full = {"btc": "bitcoin", "eth": "ethereum", "sol": "solana"}.get(coin_tok, coin_tok)
            merged.sort(
                key=lambda pair: (
                    1 if (coin_tok in pair[0].title.lower() or coin_full in pair[0].title.lower()) else 0,
                    pair[1],
                ),
                reverse=True,
            )
        else:
            merged.sort(key=lambda pair: pair[1], reverse=True)

        cached_headlines = [pair[0] for pair in merged[:8]]
        cache.set(cache_key, cached_headlines, TTL_NEWS)

    total_score = sum(h.score for h in cached_headlines)
    if total_score >= 2:
        news_sentiment: Literal["BULLISH", "BEARISH", "NEUTRAL"] = "BULLISH"
    elif total_score <= -2:
        news_sentiment = "BEARISH"
    else:
        # Check directional count if scores are modest
        b_cnt = sum(1 for h in cached_headlines if h.sentiment == "BULLISH")
        s_cnt = sum(1 for h in cached_headlines if h.sentiment == "BEARISH")
        if b_cnt > s_cnt and total_score > 0:
            news_sentiment = "BULLISH"
        elif s_cnt > b_cnt and total_score < 0:
            news_sentiment = "BEARISH"
        else:
            news_sentiment = "NEUTRAL"

    by_name = {a.agent: a for a in agents}
    pa = by_name.get("Price Action")
    smc = by_name.get("SMC")
    trend = by_name.get("Trend")

    pa_or_smc_caution_bear = any(
        a is not None and a.verdict in ("CAUTION", "BEARISH") for a in (pa, smc)
    )
    trend_or_smc_bull = any(a is not None and a.verdict == "BULLISH" for a in (trend, smc))

    if not cached_headlines:
        divergence_alert: Literal[
            "HYPE_TRAP_WARNING", "PANIC_SELL_WARNING", "CONSISTENT", "NEUTRAL_FLOW"
        ] = "NEUTRAL_FLOW"
        summary = "No live RSS headlines available for this ticker right now."
    elif news_sentiment == "BULLISH" and pa_or_smc_caution_bear:
        divergence_alert = "HYPE_TRAP_WARNING"
        summary = (
            "Bullish headlines detected, but chart structure shows resistance rejection / "
            "liquidity sweep — potential retail FOMO trap."
        )
    elif news_sentiment == "BEARISH" and trend_or_smc_bull:
        divergence_alert = "PANIC_SELL_WARNING"
        summary = (
            "Bearish news flow contradicts bullish chart support — watch for bear trap / accumulation."
        )
    elif news_sentiment == "NEUTRAL":
        divergence_alert = "NEUTRAL_FLOW"
        summary = "Headline sentiment is balanced/neutral with no hype or panic divergence."
    else:
        divergence_alert = "CONSISTENT"
        summary = f"Headline sentiment ({news_sentiment}) aligns with prevailing chart structure."

    return NewsRealityResult(
        news_sentiment=news_sentiment,
        divergence_alert=divergence_alert,
        summary=summary,
        headlines=cached_headlines[:4],
    )
