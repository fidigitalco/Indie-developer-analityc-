"""Adapters for each supported platform. Live API clients are intentionally not implemented."""

from app.integrations.base import CredentialField, NotYetImplementedAdapter


class AppStoreConnectAdapter(NotYetImplementedAdapter):
    provider_id = "app_store_connect"
    display_name = "App Store Connect"
    description = "Sales, proceeds, subscriptions and downloads for your iOS and macOS apps."
    capabilities = ("revenue", "subscriptions", "app_analytics")
    reports_stores = ("app_store",)
    docs_url = "https://developer.apple.com/documentation/appstoreconnectapi"
    credential_fields = (
        CredentialField("issuer_id", "Issuer ID", False, "Found under Users and Access → Integrations."),
        CredentialField("key_id", "Key ID", False, "ID of an App Store Connect API key with Sales access."),
        CredentialField("private_key", "Private key (.p8)", True, "Stored encrypted on the server only."),
    )


class GooglePlayConsoleAdapter(NotYetImplementedAdapter):
    provider_id = "google_play_console"
    display_name = "Google Play Console"
    description = "Earnings, subscriptions and install statistics for your Android apps."
    capabilities = ("revenue", "subscriptions", "app_analytics")
    reports_stores = ("google_play",)
    docs_url = "https://developers.google.com/play/developer/reporting"
    credential_fields = (
        CredentialField(
            "service_account_json",
            "Service account JSON",
            True,
            "Service account with access to financial reports.",
        ),
        CredentialField("bucket_id", "Reports bucket ID", False, "The pubsite_prod_… Cloud Storage bucket."),
    )


class AdMobAdapter(NotYetImplementedAdapter):
    provider_id = "admob"
    display_name = "AdMob"
    description = "Impressions, clicks, eCPM and estimated earnings from in-app advertising."
    capabilities = ("advertising",)
    reports_stores = ()
    docs_url = "https://developers.google.com/admob/api"
    credential_fields = (
        CredentialField("oauth", "Google account (OAuth)", True, "Read-only AdMob reporting scope."),
        CredentialField("publisher_id", "Publisher ID", False, "pub-XXXXXXXXXXXXXXXX"),
    )


class RevenueCatAdapter(NotYetImplementedAdapter):
    provider_id = "revenuecat"
    display_name = "RevenueCat"
    description = "Cross-platform subscription events. Overlapping store transactions are de-duplicated."
    capabilities = ("revenue", "subscriptions")
    reports_stores = ("app_store", "google_play", "stripe")
    docs_url = "https://www.revenuecat.com/docs/api-v2"
    credential_fields = (
        CredentialField("secret_api_key", "Secret API key (v2)", True, "Read-only project key."),
        CredentialField("project_id", "Project ID", False, "Shown in the RevenueCat project settings."),
    )


class StripeAdapter(NotYetImplementedAdapter):
    provider_id = "stripe"
    display_name = "Stripe"
    description = "Charges, refunds, fees and subscriptions for web and desktop products."
    capabilities = ("revenue", "subscriptions")
    reports_stores = ("stripe",)
    docs_url = "https://docs.stripe.com/api"
    credential_fields = (
        CredentialField(
            "restricted_key", "Restricted API key", True, "Read-only key; never a secret live key."
        ),
    )
