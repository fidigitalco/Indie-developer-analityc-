"""App Store Connect: daily Sales and Subscription reports.

Authentication uses an App Store Connect API key (Users and Access → Integrations → Team keys)
with the *Sales* or *Finance* role: issuer ID, key ID and the .p8 private key. Requests are
signed with a short-lived ES256 JWT. The vendor number is shown in Payments and Financial Reports.

* ``SALES/SUMMARY`` (daily, version 1_1): one gzip TSV per day. In-app purchases and
  subscriptions are attributed to their parent app via *Parent Identifier*. Gross is
  ``units × customer price`` (customer currency), proceeds ``units × developer proceeds``
  (proceeds currency); the fee is their difference, converted to the proceeds currency when the
  two currencies differ. Negative units are refunds. First-time downloads come from the app
  product types (1, 1F, 1T, F1).
* ``SUBSCRIPTION/SUMMARY`` (daily, version 1_4): active paid subscriptions per app and an MRR
  estimate from customer price and subscription duration.

Apple publishes a day's report the following day; days without a report (404) are skipped.
"""

import csv
import gzip
import hashlib
import io
import time
from collections import defaultdict
from datetime import date, timedelta

import httpx
import jwt

from app.currency import minor_unit
from app.integrations.base import (
    AppInfo,
    CredentialField,
    FetchResult,
    InvalidCredentials,
    NormalizedAnalyticsDay,
    NormalizedRevenue,
    NormalizedSubscriptionDay,
    ProviderAdapter,
    raise_for_provider,
)

API = "https://api.appstoreconnect.apple.com/v1/salesReports"
DOWNLOAD_TYPES = {"1", "1F", "1T", "F1", "1E", "1EP", "1EU"}
IAP_TYPES = {"IA1", "IA9", "IAY", "IAC", "FI1", "IA1-M", "IA9-M", "IAY-M", "IAC-M"}
SUBSCRIPTION_TYPES = {"IAY", "IA9", "IAC", "IAY-M", "IA9-M", "IAC-M"}
PLATFORM_BY_TYPE = {"1": "ios", "1F": "ios", "1T": "ios", "F1": "macos"}
DURATION_MONTHS = {
    "1 Week": 12 / 52,
    "1 Month": 1,
    "2 Months": 2,
    "3 Months": 3,
    "6 Months": 6,
    "1 Year": 12,
}


def _num(v: str | None) -> float:
    try:
        return float((v or "0").replace(",", ""))
    except ValueError:
        return 0.0


def _minor(amount: float, currency: str) -> int:
    return round(amount * 10 ** minor_unit(currency))


def parse_tsv(raw: bytes) -> list[dict[str, str]]:
    data = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
    text = data.decode("utf-8-sig")
    return [r for r in csv.DictReader(io.StringIO(text), delimiter="\t") if any(r.values())]


class AppStoreConnectAdapter(ProviderAdapter):
    provider_id = "app_store_connect"
    display_name = "App Store Connect"
    description = "Sales, proceeds, subscriptions and downloads for your iOS and macOS apps."
    capabilities = ("revenue", "subscriptions", "app_analytics")
    reports_stores = ("app_store",)
    docs_url = "https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api"
    credential_fields = (
        CredentialField(
            "issuer_id", "Issuer ID", False, "Users and Access → Integrations → App Store Connect API."
        ),
        CredentialField("key_id", "Key ID", False, "ID of a team API key with the Sales or Finance role."),
        CredentialField(
            "private_key",
            "Private key (.p8 contents)",
            True,
            "Paste the whole .p8 file, including the BEGIN/END lines.",
            True,
        ),
        CredentialField(
            "vendor_number", "Vendor number", False, "Payments and Financial Reports, top left (8 digits)."
        ),
    )

    # ------------------------------------------------------------------- auth
    def _token(self, creds: dict[str, str]) -> str:
        now = int(time.time())
        try:
            return jwt.encode(
                {"iss": creds["issuer_id"], "iat": now, "exp": now + 1200, "aud": "appstoreconnect-v1"},
                creds["private_key"],
                algorithm="ES256",
                headers={"kid": creds["key_id"], "typ": "JWT"},
            )
        except (ValueError, TypeError) as e:
            raise InvalidCredentials(
                "The .p8 private key could not be read. Paste the whole file contents."
            ) from e

    def clean_credentials(self, credentials: dict[str, str]) -> dict[str, str]:
        creds = super().clean_credentials(credentials)
        if "BEGIN PRIVATE KEY" not in creds["private_key"]:
            raise InvalidCredentials(
                "The private key must be the contents of the .p8 file (-----BEGIN PRIVATE KEY-----)."
            )
        self._token(creds)  # fail early on malformed keys
        return creds

    def _report(
        self, http, token: str, creds, report_type: str, sub: str, version: str, day: date
    ) -> list[dict]:
        resp = http.get(
            API,
            params={
                "filter[frequency]": "DAILY",
                "filter[reportType]": report_type,
                "filter[reportSubType]": sub,
                "filter[vendorNumber]": creds["vendor_number"],
                "filter[reportDate]": day.isoformat(),
                "filter[version]": version,
            },
            headers={"Authorization": f"Bearer {token}", "Accept": "application/a-gzip"},
        )
        if resp.status_code == 404:
            return []  # no sales that day, or the report is not published yet
        raise_for_provider(resp, "App Store Connect")
        return parse_tsv(resp.content)

    def validate_credentials(self, credentials: dict[str, str], http: httpx.Client) -> None:
        token = self._token(credentials)
        # A 404 for yesterday still proves the key and vendor number are accepted.
        self._report(http, token, credentials, "SALES", "SUMMARY", "1_1", date.today() - timedelta(days=2))

    # ------------------------------------------------------------------ fetch
    def fetch(self, credentials, start: date, end: date, http: httpx.Client, fx=None) -> FetchResult:
        token, issued = self._token(credentials), time.monotonic()
        result = FetchResult()
        downloads: dict[tuple[str, date], int] = defaultdict(int)
        sku_names: dict[str, str] = {}
        sku_platforms: dict[str, set[str]] = defaultdict(set)
        d = start
        while d <= min(end, date.today() - timedelta(days=1)):
            if time.monotonic() - issued > 900:  # tokens live 20 minutes
                token, issued = self._token(credentials), time.monotonic()
            for i, row in enumerate(self._report(http, token, credentials, "SALES", "SUMMARY", "1_1", d)):
                self._sales_row(row, i, d, result, downloads, sku_names, sku_platforms, fx)
            for row in self._report(http, token, credentials, "SUBSCRIPTION", "SUMMARY", "1_4", d):
                self._subscription_row(row, d, result, sku_names)
            d += timedelta(days=1)
        for (ref, day), n in downloads.items():
            result.analytics.append(NormalizedAnalyticsDay(ref, day, downloads=n))
        refs = {r.application_ref for r in result.revenue} | set(
            downloads_ref for downloads_ref, _ in downloads
        )
        refs |= {s.application_ref for s in result.subscriptions}
        for ref in refs:
            sku = ref.split(":", 1)[1]
            result.apps[ref] = AppInfo(
                sku_names.get(sku, sku), tuple(sorted(sku_platforms.get(sku, {"ios"})))
            )
        return result

    def _sales_row(self, row, index, day, result, downloads, sku_names, sku_platforms, fx) -> None:
        ptype = (row.get("Product Type Identifier") or "").strip()
        sku = (row.get("SKU") or "").strip()
        parent = (row.get("Parent Identifier") or "").strip()
        units = int(_num(row.get("Units")))
        if ptype in DOWNLOAD_TYPES:
            sku_names[sku] = row.get("Title") or sku
            sku_platforms[sku].add(PLATFORM_BY_TYPE.get(ptype, "ios"))
            if units > 0:
                downloads[(f"asc:{sku}", day)] += units
        app_sku = parent if ptype in IAP_TYPES and parent else sku
        price = _num(row.get("Customer Price"))
        proceeds = _num(row.get("Developer Proceeds"))
        if not units or (price == 0 and proceeds == 0):
            return  # free downloads, updates, re-downloads
        cust_cur = (row.get("Customer Currency") or "USD").strip().upper()
        proc_cur = (row.get("Currency of Proceeds") or cust_cur).strip().upper()
        gross, net = abs(units) * price, abs(units) * proceeds
        if cust_cur != proc_cur:
            converted = fx.between(gross, cust_cur, proc_cur, day) if fx else None
            if converted is None:
                result.notes.append(
                    f"No {cust_cur}->{proc_cur} rate for {day}; gross shown equal to proceeds."
                )
            gross = net if converted is None else converted
        fee = max(gross - net, 0.0)
        kind = "refund" if units < 0 else ("subscription" if ptype in SUBSCRIPTION_TYPES else "purchase")
        line = "\t".join(f"{k}={v}" for k, v in sorted(row.items()))
        digest = hashlib.sha1(f"{day}|{index}|{line}".encode()).hexdigest()[:20]
        result.revenue.append(
            NormalizedRevenue(
                application_ref=f"asc:{app_sku}",
                store="app_store",
                kind=kind,
                transaction_ref=f"asc:{day.isoformat()}:{digest}",
                occurred_on=day,
                amount_minor=_minor(gross, proc_cur),
                fee_minor=-_minor(fee, proc_cur) if kind == "refund" else _minor(fee, proc_cur),
                currency=proc_cur,
            )
        )

    def _subscription_row(self, row, day, result, sku_names) -> None:
        name = (row.get("App Name") or "").strip()
        apple_id = (row.get("App Apple ID") or "").strip()
        # Match the app to its SKU (from the sales report) by name; fall back to the Apple ID.
        sku = next((s for s, n in sku_names.items() if n == name), None)
        ref = f"asc:{sku}" if sku else f"asc:{apple_id or name}"
        if not sku:
            sku_names.setdefault(ref.split(":", 1)[1], name or apple_id)
        active = int(
            _num(row.get("Active Standard Price Subscriptions"))
            + _num(row.get("Active Pay Up Front Introductory Offer Subscriptions"))
            + _num(row.get("Active Pay As You Go Introductory Offer Subscriptions"))
            + _num(row.get("Active Pay Up Front Promotional Offer Subscriptions"))
            + _num(row.get("Active Pay As You Go Promotional Offer Subscriptions"))
        )
        if not active:
            return
        months = DURATION_MONTHS.get((row.get("Standard Subscription Duration") or "").strip(), 1)
        cur = (row.get("Proceeds Currency") or row.get("Customer Currency") or "USD").strip().upper()
        price = _num(row.get("Developer Proceeds")) or _num(row.get("Customer Price"))
        result.subscriptions.append(
            NormalizedSubscriptionDay(ref, day, active, 0, 0, _minor(active * price / months, cur), cur)
        )
