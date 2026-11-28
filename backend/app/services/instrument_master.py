"""
Indian Stock Market Instrument Master Service.
Manages NSE equities (.NS), BSE equities (.BO), ETFs, and Indian indices (^NSEI, ^NSEBANK, ^BSESN, etc.).
Supports fast search, pagination, filtering, and dynamic CSV/JSON import & persistence.
"""
import csv
import io
import json
import logging
import os
import threading
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

_DATA_FILE = os.path.join(
    os.path.dirname(os.path.dirname(__file__)), "data", "indian_instruments.json"
)


class InstrumentMaster:
    def __init__(self, data_path: str = _DATA_FILE) -> None:
        self._data_path = data_path
        self._lock = threading.Lock()
        self._instruments: List[Dict[str, Any]] = []
        self._by_symbol: Dict[str, Dict[str, Any]] = {}
        self.reload()

    def reload(self) -> None:
        with self._lock:
            try:
                with open(self._data_path, "r", encoding="utf-8") as f:
                    items = json.load(f)
                self._instruments = [self._normalize_item(item) for item in items if item.get("symbol")]
            except Exception as exc:
                logger.error(f"Failed loading instrument master from {self._data_path}: {exc}")
                self._instruments = []
            self._rebuild_index()

    def _normalize_item(self, item: Dict[str, Any]) -> Dict[str, Any]:
        sym = str(item["symbol"]).strip().upper()
        exchange = str(item.get("exchange") or "").strip().upper()
        if not exchange:
            if sym.startswith("^"):
                exchange = "INDEX"
            elif sym.endswith(".BO"):
                exchange = "BSE"
            else:
                exchange = "NSE"
        short_sym = str(item.get("short_symbol") or "").strip().upper()
        if not short_sym:
            short_sym = sym.replace(".NS", "").replace(".BO", "")
        return {
            "symbol": sym,
            "short_symbol": short_sym,
            "name": str(item.get("name") or short_sym).strip(),
            "exchange": exchange,
            "segment": str(item.get("segment") or ("INDEX" if exchange == "INDEX" else "EQUITY")).upper(),
            "sector": str(item.get("sector") or "General").strip(),
            "is_nifty50": bool(item.get("is_nifty50", False)),
        }

    def _rebuild_index(self) -> None:
        self._by_symbol = {item["symbol"]: item for item in self._instruments}

    def _save(self) -> None:
        os.makedirs(os.path.dirname(self._data_path), exist_ok=True)
        with open(self._data_path, "w", encoding="utf-8") as f:
            json.dump(self._instruments, f, indent=2)

    def get_by_symbol(self, symbol: str) -> Optional[Dict[str, Any]]:
        clean = symbol.strip().upper()
        with self._lock:
            if clean in self._by_symbol:
                return dict(self._by_symbol[clean])
            # Also match bare NSE symbol e.g. RELIANCE -> RELIANCE.NS
            if not clean.endswith((".NS", ".BO")) and not clean.startswith("^"):
                ns_match = self._by_symbol.get(f"{clean}.NS")
                if ns_match:
                    return dict(ns_match)
                bo_match = self._by_symbol.get(f"{clean}.BO")
                if bo_match:
                    return dict(bo_match)
        return None

    def get_indices(self) -> List[Dict[str, Any]]:
        with self._lock:
            return [dict(i) for i in self._instruments if i["exchange"] == "INDEX"]

    def get_equities(self, exchange: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = [i for i in self._instruments if i["exchange"] != "INDEX"]
            if exchange and exchange.upper() in ("NSE", "BSE"):
                ex = exchange.upper()
                items = [i for i in items if i["exchange"] == ex]
            return [dict(i) for i in items]

    def get_sectors(self) -> List[str]:
        with self._lock:
            return sorted({i["sector"] for i in self._instruments if i.get("sector")})

    def list_instruments(
        self,
        exchange: str = "ALL",
        sector: Optional[str] = None,
        q: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Tuple[List[Dict[str, Any]], int]:
        with self._lock:
            items = list(self._instruments)

        ex = (exchange or "ALL").strip().upper()
        if ex != "ALL":
            if ex == "EQUITY":
                items = [i for i in items if i["exchange"] in ("NSE", "BSE")]
            else:
                items = [i for i in items if i["exchange"] == ex]

        if sector and sector.upper() != "ALL":
            sec = sector.strip().lower()
            items = [i for i in items if i["sector"].lower() == sec]

        if q and q.strip():
            query = q.strip().lower()
            scored: List[Tuple[int, Dict[str, Any]]] = []
            for item in items:
                sym_l = item["symbol"].lower()
                short_l = item["short_symbol"].lower()
                name_l = item["name"].lower()
                if short_l == query or sym_l == query:
                    scored.append((0, item))
                elif short_l.startswith(query) or sym_l.startswith(query):
                    scored.append((1, item))
                elif query in short_l or query in sym_l:
                    scored.append((2, item))
                elif name_l.startswith(query):
                    scored.append((3, item))
                elif query in name_l or query in item["sector"].lower():
                    scored.append((4, item))
            scored.sort(key=lambda pair: (pair[0], pair[1]["short_symbol"]))
            items = [pair[1] for pair in scored]

        total = len(items)
        start = max(0, (page - 1) * page_size)
        end = start + page_size
        return [dict(i) for i in items[start:end]], total

    def search(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        results, _ = self.list_instruments(exchange="ALL", q=query, page=1, page_size=limit)
        return results

    def import_items(self, raw_items: List[Dict[str, Any]], replace: bool = False) -> Dict[str, int]:
        """Merge or replace instruments in the master list and persist to disk."""
        added = 0
        updated = 0
        with self._lock:
            if replace:
                self._instruments = []
                self._by_symbol = {}

            for raw in raw_items:
                if not raw.get("symbol"):
                    continue
                norm = self._normalize_item(raw)
                sym = norm["symbol"]
                if sym in self._by_symbol:
                    idx = next(i for i, x in enumerate(self._instruments) if x["symbol"] == sym)
                    self._instruments[idx] = norm
                    self._by_symbol[sym] = norm
                    updated += 1
                else:
                    self._instruments.append(norm)
                    self._by_symbol[sym] = norm
                    added += 1
            self._save()
            total = len(self._instruments)
        return {"added": added, "updated": updated, "total": total}

    def import_csv(self, csv_text: str, default_exchange: str = "NSE") -> Dict[str, int]:
        """
        Parse CSV text (supports NSE EQUITY_L.csv headers 'SYMBOL, NAME OF COMPANY'
        or generic 'symbol,name,exchange,sector') and merge into the instrument master.
        """
        reader = csv.DictReader(io.StringIO(csv_text.strip()))
        if not reader.fieldnames:
            raise ValueError("CSV must contain header columns (e.g., symbol,name,exchange,sector).")

        parsed: List[Dict[str, Any]] = []
        suffix = ".BO" if default_exchange.upper() == "BSE" else ".NS"

        for row in reader:
            norm_row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            raw_sym = norm_row.get("symbol") or norm_row.get("ticker") or ""
            if not raw_sym:
                continue
            sym = raw_sym.upper()
            ex = (norm_row.get("exchange") or default_exchange).upper()
            if not sym.startswith("^") and not sym.endswith((".NS", ".BO")):
                sym = f"{sym}{'.BO' if ex == 'BSE' else suffix}"
            name = (
                norm_row.get("name")
                or norm_row.get("name of company")
                or norm_row.get("company")
                or raw_sym
            )
            sector = norm_row.get("sector") or norm_row.get("industry") or "Equity"
            segment = norm_row.get("segment") or ("INDEX" if sym.startswith("^") else "EQUITY")
            parsed.append(
                {
                    "symbol": sym,
                    "short_symbol": raw_sym.upper().replace(".NS", "").replace(".BO", ""),
                    "name": name,
                    "exchange": ex,
                    "segment": segment,
                    "sector": sector,
                    "is_nifty50": norm_row.get("is_nifty50", "").lower() in ("true", "1", "yes"),
                }
            )

        if not parsed:
            raise ValueError("No valid instrument rows found in CSV.")
        return self.import_items(parsed, replace=False)


instrument_master = InstrumentMaster()
