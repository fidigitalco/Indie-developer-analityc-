"""Re-exports of the provider adapters (one module per platform)."""

from app.integrations.admob import AdMobAdapter
from app.integrations.app_store import AppStoreConnectAdapter
from app.integrations.google_play import GooglePlayConsoleAdapter
from app.integrations.revenuecat import RevenueCatAdapter
from app.integrations.stripe import StripeAdapter

__all__ = [
    "AdMobAdapter",
    "AppStoreConnectAdapter",
    "GooglePlayConsoleAdapter",
    "RevenueCatAdapter",
    "StripeAdapter",
]
