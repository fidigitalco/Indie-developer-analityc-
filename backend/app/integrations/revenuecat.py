"""RevenueCat (API v2): current subscription metrics for a project.

RevenueCat's overview endpoint returns *current* values (active subscriptions, MRR, new
customers in the last 28 days). DevPulse stores one snapshot per sync, so subscription
history builds up from the day the integration is connected; earlier history is not
available through the public API.

Revenue is not imported from RevenueCat: the stores (App Store Connect, Google Play, Stripe)
report the same transactions with their exact fees. For an application that has RevenueCat
snapshots, store-native subscription snapshots are ignored so subscribers are not counted twice
(link the RevenueCat project to the same application on the Integrations page).
"""

from datetime import date

import httpx

from app.integrations.base import (
    AppInfo,
    CredentialField,
    FetchResult,
    NormalizedSubscriptionDay,
    ProviderAdapter,
    ProviderError,
    raise_for_provider,
)

API = "https://api.revenuecat.com/v2"


class RevenueCatAdapter(ProviderAdapter):
    provider_id = "revenuecat"
    display_name = "RevenueCat"
    description = "Cross-platform subscription metrics: active subscriptions and MRR."
    capabilities = ("subscriptions",)
    reports_stores = ("app_store", "google_play", "stripe")
    docs_url = "https://www.revenuecat.com/docs/api-v2"
    credential_fields = (
        CredentialField(
            "secret_api_key",
            "Secret API key (v2, sk_…)",
            True,
            "Project settings → API keys → v2 key with read-only access.",
        ),
        CredentialField(
            "project_id", "Project ID", False, "Shown in the RevenueCat project settings (proj…)."
        ),
    )

    def _get(self, http: httpx.Client, creds: dict[str, str], path: str, params: dict | None = None) -> dict:
        resp = http.get(
            f"{API}/projects/{creds['project_id']}{path}",
            params=params or {},
            headers={"Authorization": f"Bearer {creds['secret_api_key']}"},
        )
        raise_for_provider(resp, "RevenueCat")
        return resp.json()

    def validate_credentials(self, credentials: dict[str, str], http: httpx.Client) -> None:
        self._get(http, credentials, "/metrics/overview", {"currency": "USD"})

    def _project_name(self, http: httpx.Client, creds: dict[str, str]) -> str:
        resp = http.get(f"{API}/projects", headers={"Authorization": f"Bearer {creds['secret_api_key']}"})
        if resp.status_code < 400:
            for p in resp.json().get("items", []):
                if p.get("id") == creds["project_id"]:
                    return p.get("name") or creds["project_id"]
        return creds["project_id"]

    def fetch(self, credentials, start: date, end: date, http: httpx.Client, fx=None) -> FetchResult:
        data = self._get(http, credentials, "/metrics/overview", {"currency": "USD"})
        metrics = {m.get("id"): m for m in data.get("metrics", [])}
        if "active_subscriptions" not in metrics:
            raise ProviderError("RevenueCat did not return active subscription metrics for this project.")
        ref = f"revenuecat:{credentials['project_id']}"
        active = int(metrics["active_subscriptions"].get("value") or 0)
        mrr = float((metrics.get("mrr") or {}).get("value") or 0)
        today = date.today()
        return FetchResult(
            apps={ref: AppInfo(self._project_name(http, credentials))},
            subscriptions=[
                NormalizedSubscriptionDay(
                    application_ref=ref,
                    day=min(today, end),
                    active=active,
                    new=0,
                    cancellations=0,
                    mrr_minor=round(mrr * 100),
                    currency="USD",
                )
            ],
            notes=["RevenueCat provides current values only; history accumulates with each daily sync."],
        )
