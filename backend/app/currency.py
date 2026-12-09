"""Currencies and exchange rates.

Amounts are stored in the currency they were reported in (minor units). Reports convert to
the workspace currency at query time using daily reference rates:

* European Central Bank euro reference rates (free, no key), refreshed daily by the scheduler;
* AZN is pegged by the Central Bank of Azerbaijan at 1.70 AZN per USD, derived from the USD rate.

A rate for a day without one (weekends, holidays, history older than the stored rates) falls back
to the nearest earlier date, or the earliest stored date. USD is always available so demo data
(which is generated in USD) works offline; other currencies become selectable once rates exist.
"""

import bisect
import logging
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import FxRate

log = logging.getLogger(__name__)

ECB_90D_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml"
AZN_PER_USD = 1.70


@dataclass(frozen=True)
class Currency:
    code: str
    name: str
    symbol: str
    minor_unit: int  # number of decimal places
    supported: bool = False


_DEFS = [
    ("USD", "US Dollar", "$", 2),
    ("EUR", "Euro", "€", 2),
    ("GBP", "British Pound", "£", 2),
    ("TRY", "Turkish Lira", "₺", 2),
    ("AZN", "Azerbaijani Manat", "₼", 2),
    ("JPY", "Japanese Yen", "¥", 0),
    ("CNY", "Chinese Yuan", "¥", 2),
    ("INR", "Indian Rupee", "₹", 2),
    ("BRL", "Brazilian Real", "R$", 2),
    ("CAD", "Canadian Dollar", "CA$", 2),
    ("AUD", "Australian Dollar", "A$", 2),
    ("CHF", "Swiss Franc", "CHF", 2),
    ("KRW", "South Korean Won", "₩", 0),
    ("MXN", "Mexican Peso", "MX$", 2),
    ("PLN", "Polish Złoty", "zł", 2),
    ("SEK", "Swedish Krona", "kr", 2),
    ("NOK", "Norwegian Krone", "kr", 2),
    ("DKK", "Danish Krone", "kr", 2),
    ("CZK", "Czech Koruna", "Kč", 2),
    ("HUF", "Hungarian Forint", "Ft", 2),
    ("RON", "Romanian Leu", "lei", 2),
    ("ILS", "Israeli New Shekel", "₪", 2),
    ("IDR", "Indonesian Rupiah", "Rp", 2),
    ("SGD", "Singapore Dollar", "S$", 2),
    ("HKD", "Hong Kong Dollar", "HK$", 2),
    ("NZD", "New Zealand Dollar", "NZ$", 2),
    ("ZAR", "South African Rand", "R", 2),
    ("THB", "Thai Baht", "฿", 2),
    ("MYR", "Malaysian Ringgit", "RM", 2),
    ("PHP", "Philippine Peso", "₱", 2),
    ("ISK", "Icelandic Króna", "kr", 0),
]
CURRENCIES: dict[str, Currency] = {c: Currency(c, n, s, m) for c, n, s, m in _DEFS}
BASE = "USD"


def minor_unit(code: str) -> int:
    c = CURRENCIES.get(code.upper())
    return c.minor_unit if c else 2


def available_codes(db: Session) -> set[str]:
    """Currencies that can be reported in: USD plus every currency with a stored rate."""
    codes = set(db.scalars(select(FxRate.currency).distinct()))
    return ({BASE, "EUR"} | codes) & set(CURRENCIES) if codes else {BASE}


def currency_list(db: Session) -> list[Currency]:
    avail = available_codes(db)
    return [Currency(c.code, c.name, c.symbol, c.minor_unit, c.code in avail) for c in CURRENCIES.values()]


def is_supported(db: Session, code: str) -> bool:
    return code.upper() in available_codes(db)


class FxUnavailable(LookupError):
    pass


class Converter:
    """Converts minor-unit amounts between currencies with day-specific rates (loaded once)."""

    def __init__(self, db: Session | None, target: str):
        self.target = target.upper()
        self._days: dict[str, list[date]] = {}
        self._rates: dict[str, list[float]] = {}
        self.missing: set[str] = set()
        if db is not None:
            grouped: dict[str, list[tuple[date, float]]] = defaultdict(list)
            for d, cur, rate in db.execute(
                select(FxRate.day, FxRate.currency, FxRate.per_eur).order_by(FxRate.day)
            ):
                grouped[cur].append((d, rate))
            for cur, rows in grouped.items():
                self._days[cur] = [d for d, _ in rows]
                self._rates[cur] = [r for _, r in rows]

    def _per_eur(self, cur: str, day: date) -> float:
        if cur == "EUR":
            return 1.0
        days = self._days.get(cur)
        if not days:
            raise FxUnavailable(cur)
        i = bisect.bisect_right(days, day) - 1
        return self._rates[cur][max(i, 0)]

    def rate(self, src: str, day: date) -> float:
        """Multiplier from a *major* unit of ``src`` to a major unit of the target currency."""
        src = src.upper()
        if src == self.target:
            return 1.0
        return self._per_eur(self.target, day) / self._per_eur(src, day)

    def between(self, amount_major: float, src: str, dst: str, day: date) -> float | None:
        """Convert a major-unit amount between any two currencies; None when a rate is missing."""
        src, dst = src.upper(), dst.upper()
        if src == dst:
            return amount_major
        try:
            return amount_major * self._per_eur(dst, day) / self._per_eur(src, day)
        except FxUnavailable:
            return None

    def convert(self, amount_minor: int | float, src: str, day: date) -> int:
        """Convert; returns 0 and records the currency in ``missing`` when no rate is known."""
        src = (src or BASE).upper()
        if src == self.target:
            return int(amount_minor)
        try:
            r = self.rate(src, day)
        except FxUnavailable as e:
            self.missing.add(str(e.args[0]))
            return 0
        major = amount_minor / 10 ** minor_unit(src)
        return round(major * r * 10 ** minor_unit(self.target))


# ---------------------------------------------------------------------- ECB
_NS = {"g": "http://www.ecb.int/vocabulary/2002-08-01/eurofxref"}


def parse_ecb_xml(xml: bytes) -> dict[date, dict[str, float]]:
    root = ET.fromstring(xml)
    out: dict[date, dict[str, float]] = {}
    for day_el in root.iterfind(".//g:Cube[@time]", _NS):
        d = date.fromisoformat(day_el.attrib["time"])
        out[d] = {c.attrib["currency"]: float(c.attrib["rate"]) for c in day_el.iterfind("g:Cube", _NS)}
    return out


def store_rates(db: Session, rates: dict[date, dict[str, float]]) -> int:
    """Upsert parsed rates (adds derived AZN). Returns the number of days stored."""
    for d, by_cur in rates.items():
        by_cur = dict(by_cur)
        if "USD" in by_cur:
            by_cur["AZN"] = by_cur["USD"] * AZN_PER_USD
        existing = {r.currency: r for r in db.scalars(select(FxRate).where(FxRate.day == d))}
        for cur, rate in by_cur.items():
            if cur not in CURRENCIES:
                continue
            if cur in existing:
                existing[cur].per_eur = rate
            else:
                db.add(FxRate(day=d, currency=cur, per_eur=rate))
    db.commit()
    return len(rates)


def refresh_rates(db: Session, client: httpx.Client | None = None) -> int:
    own = client is None
    client = client or httpx.Client(timeout=30)
    try:
        resp = client.get(ECB_90D_URL)
        resp.raise_for_status()
        return store_rates(db, parse_ecb_xml(resp.content))
    finally:
        if own:
            client.close()


def latest_rate_day(db: Session) -> date | None:
    return db.scalar(select(func.max(FxRate.day)))
