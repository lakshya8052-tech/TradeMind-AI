"""
Global Market, Crypto & High-Value Companies Live Intelligence Feed.
Concurrently fetches Cointelegraph, Yahoo Finance Top News, and Google News RSS
with a 3-minute TTL cache, deterministic sentiment scoring, category tagging,
and related ticker matching for one-click Strategy Council analysis.
"""
import asyncio
import email.utils
import logging
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional, Tuple

import httpx

from app.core.cache import TTL_NEWS, cache
from app.models.schemas import MarketFeedItem, MarketFeedResponse
from app.services.news_reality_service import RSS_HEADERS, score_headline_text

logger = logging.getLogger(__name__)

TICKER_KEYWORDS: List[Tuple[Tuple[str, ...], str]] = [
    (("bitcoin", "btc"), "BTC-USD"),
    (("ethereum", "eth", "ether"), "ETH-USD"),
    (("solana", "sol"), "SOL-USD"),
    (("nvidia", "nvda"), "NVDA"),
    (("apple", "aapl", "iphone"), "AAPL"),
    (("microsoft", "msft"), "MSFT"),
    (("tesla", "tsla"), "TSLA"),
    (("google", "alphabet", "googl"), "GOOGL"),
    (("reliance",), "RELIANCE.NS"),
    (("nifty", "sensex"), "NIFTYBEES.NS"),
]

FEED_SOURCES: List[Tuple[str, str, Literal["CRYPTO", "STOCKS", "MACRO", "MEGA-CAP"]]] = [
    ("https://cointelegraph.com/rss", "Cointelegraph", "CRYPTO"),
    (
        "https://news.google.com/rss/search?q=Bitcoin+OR+Ethereum+crypto&hl=en-US&gl=US&ceid=US:en",
        "Google News Crypto",
        "CRYPTO",
    ),
    ("https://finance.yahoo.com/news/rssindex", "Yahoo Finance", "STOCKS"),
    (
        "https://news.google.com/rss/search?q=stock+market+OR+federal+reserve+OR+nifty+50&hl=en-US&gl=US&ceid=US:en",
        "Google News Macro",
        "MACRO",
    ),
    (
        "https://news.google.com/rss/search?q=NVIDIA+OR+Apple+OR+Microsoft+OR+Tesla+OR+Google+stock&hl=en-US&gl=US&ceid=US:en",
        "Google News Mega-Cap",
        "MEGA-CAP",
    ),
]


def _detect_related_ticker(title: str) -> Optional[str]:
    low = (title or "").lower()
    for keywords, ticker in TICKER_KEYWORDS:
        if any(k in low for k in keywords):
            return ticker
    return None


def _relative_time(dt_utc: datetime) -> str:
    diff = max(0, int((datetime.now(timezone.utc) - dt_utc).total_seconds()))
    if diff < 60:
        return "Just now"
    if diff < 3600:
        return f"{diff // 60}m ago"
    if diff < 86400:
        return f"{diff // 3600}h ago"
    return f"{diff // 86400}d ago"


async def _fetch_feed_source(
    client: httpx.AsyncClient,
    url: str,
    default_source: str,
    category: Literal["CRYPTO", "STOCKS", "MACRO", "MEGA-CAP"],
) -> List[Tuple[MarketFeedItem, float]]:
    try:
        resp = await client.get(url)
        if resp.status_code != 200 or not resp.text:
            return []
        root = ET.fromstring(resp.text)
        out: List[Tuple[MarketFeedItem, float]] = []
        for el in root.findall(".//item")[:10]:
            title = (el.findtext("title") or "").strip()
            link = (el.findtext("link") or "").strip()
            pub_raw = (el.findtext("pubDate") or "").strip()
            src_el = el.find("source")
            source_name = (
                src_el.text.strip() if src_el is not None and src_el.text else ""
            ) or default_source

            if " - " in title and source_name == default_source:
                parts = title.rsplit(" - ", 1)
                if len(parts[1]) <= 40:
                    title, source_name = parts[0].strip(), parts[1].strip()

            if not title or not link:
                continue

            try:
                dt = email.utils.parsedate_to_datetime(pub_raw) if pub_raw else datetime.now(timezone.utc)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                dt_utc = dt.astimezone(timezone.utc)
            except Exception:
                dt_utc = datetime.now(timezone.utc)

            _, sentiment = score_headline_text(title)
            related = _detect_related_ticker(title)

            # Refine category if Yahoo Finance item is clearly macro or mega-cap
            item_cat = category
            low = title.lower()
            if category == "STOCKS" and any(k in low for k in ("fed ", "federal reserve", "inflation", "cpi", "gdp", "treasury", "rbi")):
                item_cat = "MACRO"
            elif category == "STOCKS" and related in ("NVDA", "AAPL", "MSFT", "TSLA", "GOOGL"):
                item_cat = "MEGA-CAP"

            out.append(
                (
                    MarketFeedItem(
                        title=title,
                        link=link,
                        source=source_name,
                        published_at=dt_utc.strftime("%Y-%m-%d %H:%M UTC"),
                        relative_time=_relative_time(dt_utc),
                        category=item_cat,
                        sentiment=sentiment,
                        related_ticker=related,
                    ),
                    dt_utc.timestamp(),
                )
            )
        return out
    except Exception as exc:
        logger.debug(f"Global market feed error ({url}): {exc}")
        return []


async def fetch_global_market_feed(category: str = "all") -> MarketFeedResponse:
    norm_cat = category.lower().strip()
    cache_key = "global_market_feed:all"
    all_items: Optional[List[MarketFeedItem]] = cache.get(cache_key)

    if all_items is None:
        async with httpx.AsyncClient(timeout=8.0, headers=RSS_HEADERS, follow_redirects=True) as client:
            results = await asyncio.gather(
                *[_fetch_feed_source(client, u, src, cat) for u, src, cat in FEED_SOURCES],
                return_exceptions=True,
            )

        merged: List[Tuple[MarketFeedItem, float]] = []
        seen = set()
        for res in results:
            if isinstance(res, Exception):
                continue
            for item, ts in res:
                key = item.title.lower()[:80]
                if key not in seen:
                    seen.add(key)
                    merged.append((item, ts))

        merged.sort(key=lambda pair: pair[1], reverse=True)
        all_items = [pair[0] for pair in merged[:36]]
        cache.set(cache_key, all_items, TTL_NEWS)

    cat_map: Dict[str, str] = {
        "crypto": "CRYPTO",
        "stocks": "STOCKS",
        "macro": "MACRO",
        "mega_caps": "MEGA-CAP",
        "mega-cap": "MEGA-CAP",
    }
    if norm_cat in cat_map:
        target = cat_map[norm_cat]
        filtered = [i for i in all_items if i.category == target][:18]
    else:
        filtered = all_items[:18]

    return MarketFeedResponse(
        category=norm_cat,
        fetched_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%SZ"),
        items=filtered,
    )
