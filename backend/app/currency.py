"""Currency registry.

Only USD is supported in the MVP. Amounts are stored in minor units; adding a currency
means registering it here *and* providing an FX conversion step during ingestion
(not implemented yet — every demo record is USD).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Currency:
    code: str
    name: str
    symbol: str
    minor_unit: int  # number of decimal places
    supported: bool


CURRENCIES: dict[str, Currency] = {
    "USD": Currency("USD", "US Dollar", "$", 2, True),
    "EUR": Currency("EUR", "Euro", "€", 2, False),
    "GBP": Currency("GBP", "British Pound", "£", 2, False),
    "JPY": Currency("JPY", "Japanese Yen", "¥", 0, False),
}


def is_supported(code: str) -> bool:
    c = CURRENCIES.get(code)
    return bool(c and c.supported)
