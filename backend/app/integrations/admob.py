"""AdMob: daily impressions, clicks and estimated earnings per app (AdMob API v1).

AdMob reporting needs OAuth 2.0 user consent (service accounts are not supported). Create an
OAuth client ID ("Desktop app") in a Google Cloud project with the AdMob API enabled, authorise
it once with the scope ``https://www.googleapis.com/auth/admob.readonly`` (for example with the
OAuth 2.0 Playground or ``gcloud``), and paste the client ID, client secret and refresh token.
DevPulse only stores them encrypted and exchanges the refresh token for short-lived access tokens.
"""

from datetime import date, datetime

import httpx

from app.currency import minor_unit
from app.integrations.base import (
    AppInfo,
    CredentialField,
    FetchResult,
    InvalidCredentials,
    NormalizedAdDay,
    ProviderAdapter,
    raise_for_provider,
)
from app.integrations.google_auth import refresh_token_access

API = "https://admob.googleapis.com/v1"


def _d(d: date) -> dict:
    return {"year": d.year, "month": d.month, "day": d.day}


class AdMobAdapter(ProviderAdapter):
    provider_id = "admob"
    display_name = "AdMob"
    description = "Impressions, clicks, eCPM and estimated earnings from in-app advertising."
    capabilities = ("advertising",)
    reports_stores = ()
    docs_url = "https://developers.google.com/admob/api/v1/getting-started"
    credential_fields = (
        CredentialField(
            "publisher_id", "Publisher ID", False, "pub-XXXXXXXXXXXXXXXX (AdMob → Settings → Account)."
        ),
        CredentialField(
            "client_id", "OAuth client ID", False, "Google Cloud → APIs & Services → Credentials."
        ),
        CredentialField("client_secret", "OAuth client secret", True, "Of the same OAuth client."),
        CredentialField(
            "refresh_token", "Refresh token", True, "Authorised once with the admob.readonly scope."
        ),
    )

    def clean_credentials(self, credentials: dict[str, str]) -> dict[str, str]:
        creds = super().clean_credentials(credentials)
        pub = creds["publisher_id"].removeprefix("accounts/")
        if not pub.startswith("pub-"):
            raise InvalidCredentials("The publisher ID looks like pub-1234567890123456.")
        creds["publisher_id"] = pub
        return creds

    def _headers(self, http, creds) -> dict[str, str]:
        token = refresh_token_access(
            http, creds["client_id"], creds["client_secret"], creds["refresh_token"], "AdMob"
        )
        return {"Authorization": f"Bearer {token}"}

    def validate_credentials(self, credentials: dict[str, str], http: httpx.Client) -> None:
        resp = http.get(
            f"{API}/accounts/{credentials['publisher_id']}", headers=self._headers(http, credentials)
        )
        raise_for_provider(resp, "AdMob")

    def fetch(self, credentials, start: date, end: date, http: httpx.Client, fx=None) -> FetchResult:
        body = {
            "reportSpec": {
                "dateRange": {"startDate": _d(start), "endDate": _d(end)},
                "dimensions": ["DATE", "APP"],
                "metrics": ["IMPRESSIONS", "CLICKS", "ESTIMATED_EARNINGS"],
            }
        }
        resp = http.post(
            f"{API}/accounts/{credentials['publisher_id']}/networkReport:generate",
            json=body,
            headers=self._headers(http, credentials),
        )
        raise_for_provider(resp, "AdMob")
        return parse_report(resp.json())


def parse_report(items: list[dict]) -> FetchResult:
    result = FetchResult()
    currency = "USD"
    for item in items:
        if "header" in item:
            currency = (item["header"].get("localizationSettings") or {}).get("currencyCode", currency)
        row = item.get("row")
        if not row:
            continue
        dims, mets = row.get("dimensionValues", {}), row.get("metricValues", {})
        day = datetime.strptime(dims["DATE"]["value"], "%Y%m%d").date()
        app_id = dims.get("APP", {}).get("value", "unknown")
        ref = f"admob:{app_id}"
        result.apps.setdefault(ref, AppInfo(dims.get("APP", {}).get("displayLabel") or app_id))
        micros = int(mets.get("ESTIMATED_EARNINGS", {}).get("microsValue") or 0)
        result.ads.append(
            NormalizedAdDay(
                application_ref=ref,
                day=day,
                impressions=int(mets.get("IMPRESSIONS", {}).get("integerValue") or 0),
                clicks=int(mets.get("CLICKS", {}).get("integerValue") or 0),
                earnings_minor=round(micros / 10 ** (6 - minor_unit(currency))),
                currency=currency,
            )
        )
    return result
