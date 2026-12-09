from dataclasses import dataclass
from typing import Protocol

from app.periods import Period
from app.services.analytics import AdsData, RevenueData, SubsData


@dataclass(frozen=True)
class InsightContext:
    """Aggregated metrics an insight provider may reason over. Contains no personal data."""

    period: Period
    revenue: RevenueData
    revenue_prev: RevenueData
    subs: SubsData
    subs_prev: SubsData
    ads: AdsData
    ads_prev: AdsData
    app_names: dict[int, str]
    currency: str
    lang: str = "en"  # language for providers that write free text (AI)


class InsightProvider(Protocol):
    name: str
    description: str

    def generate(self, ctx: InsightContext) -> list: ...
