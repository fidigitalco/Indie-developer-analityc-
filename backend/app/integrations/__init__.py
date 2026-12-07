from app.integrations.base import LiveIntegrationUnavailable, ProviderAdapter
from app.integrations.providers import (
    AdMobAdapter,
    AppStoreConnectAdapter,
    GooglePlayConsoleAdapter,
    RevenueCatAdapter,
    StripeAdapter,
)

# Display order on the Integrations page. Register new providers here.
REGISTRY: dict[str, ProviderAdapter] = {
    a.provider_id: a
    for a in (
        AppStoreConnectAdapter(),
        GooglePlayConsoleAdapter(),
        AdMobAdapter(),
        RevenueCatAdapter(),
        StripeAdapter(),
    )
}


def get_adapter(provider_id: str) -> ProviderAdapter | None:
    return REGISTRY.get(provider_id)


__all__ = ["REGISTRY", "get_adapter", "LiveIntegrationUnavailable", "ProviderAdapter"]
