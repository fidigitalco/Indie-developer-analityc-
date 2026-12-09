"""Google Play Console: monthly earnings, sales and install reports from Cloud Storage.

Play Console exports reports to a Cloud Storage bucket (``pubsite_prod_…``; Download reports →
Financial → "Copy Cloud Storage URI"). Give a service account the *View financial data* and
*View app information* permissions in Play Console (Users and permissions) and paste its JSON key.

* ``earnings/earnings_YYYYMM_*.zip``: final figures per order (*Description* is the order id,
  GPA.…). "Charge" rows are gross, "Google fee" rows the commission; taxes are excluded.
  Refunds are "Charge refund" / "Google fee refund". Published after the month closes.
* ``sales/salesreport_YYYYMM.zip``: updated daily but without fees. Used for months whose
  earnings report is not published yet; those orders are stored as provisional
  (``gpsales:`` refs, fee estimated at Google's 15% service fee) and replaced by the earnings
  report once it appears.
* ``stats/installs/installs_<package>_YYYYMM_overview.csv`` (UTF-16): daily user installs.

Subscriber counts are not part of these exports; connect RevenueCat for subscription metrics.
"""

import csv
import io
import zipfile
from datetime import date, datetime, timedelta
from urllib.parse import quote

import httpx

from app.currency import minor_unit
from app.integrations.base import (
    AppInfo,
    CredentialField,
    FetchResult,
    InvalidCredentials,
    NormalizedAnalyticsDay,
    NormalizedRevenue,
    ProviderAdapter,
    raise_for_provider,
)
from app.integrations.google_auth import parse_service_account, service_account_token

STORAGE = "https://storage.googleapis.com/storage/v1/b"
SCOPE = "https://www.googleapis.com/auth/devstorage.read_only"
ESTIMATED_FEE = 0.15


def _months(start: date, end: date) -> list[str]:
    out, y, m = [], start.year, start.month
    while (y, m) <= (end.year, end.month):
        out.append(f"{y}{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _parse_date(v: str) -> date | None:
    v = (v or "").strip()
    for fmt in ("%b %d, %Y", "%Y-%m-%d", "%d %b %Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(v, fmt).date()
        except ValueError:
            continue
    return None


def _num(v: str | None) -> float:
    try:
        return float((v or "0").replace(",", ""))
    except ValueError:
        return 0.0


def _read_csv(raw: bytes) -> list[dict[str, str]]:
    if raw[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            name = next(n for n in z.namelist() if n.lower().endswith(".csv"))
            raw = z.read(name)
    text = raw.decode("utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else raw.decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text)))


class GooglePlayConsoleAdapter(ProviderAdapter):
    provider_id = "google_play_console"
    display_name = "Google Play Console"
    description = "Earnings, fees, refunds and installs for your Android apps."
    capabilities = ("revenue", "app_analytics")
    reports_stores = ("google_play",)
    docs_url = "https://support.google.com/googleplay/android-developer/answer/6135870"
    credential_fields = (
        CredentialField(
            "service_account_json",
            "Service account JSON key",
            True,
            "Service account invited in Play Console with 'View financial data' permission.",
            True,
        ),
        CredentialField(
            "bucket_id",
            "Reports bucket ID",
            False,
            "From the Cloud Storage URI: gs://pubsite_prod_…/ → pubsite_prod_…",
        ),
    )

    def clean_credentials(self, credentials: dict[str, str]) -> dict[str, str]:
        creds = super().clean_credentials(credentials)
        creds["bucket_id"] = creds["bucket_id"].removeprefix("gs://").strip("/").split("/")[0]
        parse_service_account(creds["service_account_json"])
        return creds

    def _auth(self, http, creds) -> dict[str, str]:
        token = service_account_token(http, creds["service_account_json"], SCOPE, "Google Play")
        return {"Authorization": f"Bearer {token}"}

    def _list(self, http, headers, bucket: str, prefix: str) -> list[str]:
        names, page = [], None
        while True:
            params = {"prefix": prefix, "fields": "items(name),nextPageToken"}
            if page:
                params["pageToken"] = page
            resp = http.get(f"{STORAGE}/{bucket}/o", params=params, headers=headers)
            if resp.status_code == 404:
                raise InvalidCredentials(f"Bucket {bucket} was not found.")
            raise_for_provider(resp, "Google Cloud Storage")
            body = resp.json()
            names += [i["name"] for i in body.get("items", [])]
            page = body.get("nextPageToken")
            if not page:
                return names

    def _download(self, http, headers, bucket: str, name: str) -> bytes:
        resp = http.get(
            f"{STORAGE}/{bucket}/o/{quote(name, safe='')}", params={"alt": "media"}, headers=headers
        )
        raise_for_provider(resp, "Google Cloud Storage")
        return resp.content

    def validate_credentials(self, credentials: dict[str, str], http: httpx.Client) -> None:
        headers = self._auth(http, credentials)
        resp = http.get(
            f"{STORAGE}/{credentials['bucket_id']}/o",
            params={"maxResults": 1, "prefix": "earnings/"},
            headers=headers,
        )
        if resp.status_code == 404:
            raise InvalidCredentials(f"Bucket {credentials['bucket_id']} was not found.")
        raise_for_provider(resp, "Google Cloud Storage")

    def fetch(self, credentials, start: date, end: date, http: httpx.Client, fx=None) -> FetchResult:
        headers = self._auth(http, credentials)
        bucket = credentials["bucket_id"]
        result = FetchResult()
        install_files = self._list(http, headers, bucket, "stats/installs/installs_")
        for month in _months(start, end):
            earnings = self._list(http, headers, bucket, f"earnings/earnings_{month}")
            if earnings:
                for name in earnings:
                    self._earnings(_read_csv(self._download(http, headers, bucket, name)), start, end, result)
                y, m = int(month[:4]), int(month[4:])
                first = date(y, m, 1)
                last = (date(y + (m == 12), m % 12 + 1, 1)) - timedelta(days=1)
                result.supersede.append(("gpsales:", first, last))
            else:
                for name in self._list(http, headers, bucket, f"sales/salesreport_{month}"):
                    self._sales(_read_csv(self._download(http, headers, bucket, name)), start, end, result)
            for name in install_files:
                if name.endswith(f"_{month}_overview.csv"):
                    self._installs(_read_csv(self._download(http, headers, bucket, name)), start, end, result)
        return result

    def _app(self, result: FetchResult, package: str, title: str | None) -> str:
        ref = f"gp:{package}"
        if ref not in result.apps or (title and result.apps[ref].name == package):
            result.apps[ref] = AppInfo(title or package, ("android",), package)
        return ref

    def _earnings(self, rows, start, end, result: FetchResult) -> None:
        orders: dict[tuple[str, bool], dict] = {}
        for r in rows:
            day = _parse_date(r.get("Transaction Date", ""))
            if day is None or not (start <= day <= end):
                continue
            ttype = (r.get("Transaction Type") or "").strip().lower()
            refund = "refund" in ttype
            order = (r.get("Description") or "").strip()
            o = orders.setdefault(
                (order, refund),
                {
                    "day": day,
                    "pkg": (r.get("Product id") or "").strip(),
                    "title": (r.get("Product Title") or "").strip(),
                    "cur": (r.get("Merchant Currency") or "USD").strip().upper(),
                    "sub": bool((r.get("Base Plan ID") or "").strip())
                    or (r.get("Product Type") or "") == "2",
                    "charge": 0.0,
                    "fee": 0.0,
                },
            )
            amount = _num(r.get("Amount (Merchant Currency)"))
            if ttype.startswith("charge"):
                o["charge"] += amount
            elif ttype.startswith("google fee"):
                o["fee"] += amount
        for (order, refund), o in orders.items():
            if not o["charge"] and not o["fee"]:
                continue
            mu = 10 ** minor_unit(o["cur"])
            ref = self._app(result, o["pkg"], o["title"])
            kind = "refund" if refund else ("subscription" if o["sub"] else "purchase")
            result.revenue.append(
                NormalizedRevenue(
                    application_ref=ref,
                    store="google_play",
                    kind=kind,
                    transaction_ref=f"{order}:refund" if refund else order,
                    occurred_on=o["day"],
                    amount_minor=round(abs(o["charge"]) * mu),
                    # Google fee rows are negative on charges and positive on refunds.
                    fee_minor=round(-o["fee"] * mu) if not refund else -round(abs(o["fee"]) * mu),
                    currency=o["cur"],
                )
            )

    def _sales(self, rows, start, end, result: FetchResult) -> None:
        for r in rows:
            day = _parse_date(r.get("Order Charged Date", ""))
            if day is None or not (start <= day <= end):
                continue
            status = (r.get("Financial Status") or "").strip().lower()
            if status not in ("charged", "refund", "refunded", "partial refund"):
                continue
            cur = (r.get("Currency of Sale") or "USD").strip().upper()
            mu = 10 ** minor_unit(cur)
            gross = abs(_num(r.get("Item Price")))
            refund = status != "charged"
            ref = self._app(
                result, (r.get("Product ID") or "").strip(), (r.get("Product Title") or "").strip()
            )
            order = (r.get("Order Number") or "").strip()
            fee = round(gross * ESTIMATED_FEE * mu)
            sub = (
                bool((r.get("Base Plan ID") or "").strip()) or (r.get("Product Type") or "") == "subscription"
            )
            result.revenue.append(
                NormalizedRevenue(
                    application_ref=ref,
                    store="google_play",
                    kind="refund" if refund else ("subscription" if sub else "purchase"),
                    transaction_ref=f"gpsales:{order}{':refund' if refund else ''}",
                    occurred_on=day,
                    amount_minor=round(gross * mu),
                    fee_minor=-fee if refund else fee,
                    currency=cur,
                )
            )
        if rows:
            result.notes.append(
                "Google Play sales reports have no fees; a 15% fee is estimated until earnings arrive."
            )

    def _installs(self, rows, start, end, result: FetchResult) -> None:
        for r in rows:
            day = _parse_date(r.get("Date", ""))
            if day is None or not (start <= day <= end):
                continue
            ref = self._app(result, (r.get("Package Name") or "").strip(), None)
            installs = r.get("Daily User Installs") or r.get("Install events") or "0"
            result.analytics.append(NormalizedAnalyticsDay(ref, day, downloads=int(_num(installs))))
