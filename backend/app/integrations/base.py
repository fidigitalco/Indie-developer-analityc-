"""Provider adapter contract.

Every external platform gets one adapter class. An adapter turns a provider's API
responses into the normalized records below; the ingestion service
(``app.services.ingestion``) is the only place that writes them to the database, and it
is responsible for de-duplication.

No adapter talks to a real API in the MVP. ``live_supported`` is ``False`` for all of
them and their fetch methods raise ``LiveIntegrationUnavailable``. Implementing a
provider later means filling in ``validate_credentials`` and the ``fetch_*`` methods,
storing credentials server-side (never in the frontend), and flipping the flag.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

Capability = Literal["revenue", "subscriptions", "advertising", "app_analytics"]


class LiveIntegrationUnavailable(NotImplementedError):
    """Raised when a live API call is attempted on an adapter that is not implemented yet."""


@dataclass(frozen=True)
class CredentialField:
    key: str
    label: str
    secret: bool
    help: str


@dataclass(frozen=True)
class NormalizedRevenue:
    application_ref: str
    store: str
    kind: Literal["subscription", "purchase", "refund"]
    transaction_ref: str  # canonical store transaction id, used for de-duplication
    occurred_on: date
    amount_minor: int
    fee_minor: int
    currency: str


@dataclass(frozen=True)
class NormalizedSubscriptionDay:
    application_ref: str
    day: date
    active: int
    new: int
    cancellations: int
    mrr_minor: int
    currency: str


@dataclass(frozen=True)
class NormalizedAdDay:
    application_ref: str
    day: date
    impressions: int
    clicks: int
    earnings_minor: int
    currency: str


@dataclass(frozen=True)
class FetchResult:
    revenue: list[NormalizedRevenue] = field(default_factory=list)
    subscriptions: list[NormalizedSubscriptionDay] = field(default_factory=list)
    ads: list[NormalizedAdDay] = field(default_factory=list)


class ProviderAdapter(ABC):
    provider_id: str
    display_name: str
    description: str
    capabilities: tuple[Capability, ...]
    credential_fields: tuple[CredentialField, ...]
    docs_url: str
    # Stores whose transactions this provider reports. Used to explain overlap between
    # providers (RevenueCat re-reports App Store / Google Play / Stripe transactions).
    reports_stores: tuple[str, ...] = ()
    live_supported: bool = False

    @abstractmethod
    def validate_credentials(self, credentials: dict[str, str]) -> None: ...

    @abstractmethod
    def fetch(self, credentials: dict[str, str], start: date, end: date) -> FetchResult: ...


class NotYetImplementedAdapter(ProviderAdapter):
    """Base for adapters whose live API client has not been written yet."""

    def validate_credentials(self, credentials: dict[str, str]) -> None:
        raise LiveIntegrationUnavailable(f"{self.display_name} live connection is not implemented yet.")

    def fetch(self, credentials: dict[str, str], start: date, end: date) -> FetchResult:
        raise LiveIntegrationUnavailable(f"{self.display_name} live sync is not implemented yet.")
