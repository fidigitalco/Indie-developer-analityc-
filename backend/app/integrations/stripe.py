"""Stripe: balance transactions (charges, refunds, fees) and subscriptions.

Read-only access is enough. Create a *restricted* key with read permission for Balance,
Charges, Subscriptions and Prices — never paste a full secret key.

* Revenue comes from ``/v1/balance_transactions``: amounts are already in the account's
  settlement currency and ``fee`` is Stripe's processing fee. Charges with an invoice are
  counted as subscriptions, other charges as purchases.
* Subscription metrics are rebuilt from ``/v1/subscriptions?status=all``: a subscription
  counts as active between its start and its end; MRR uses each subscription's current
  prices, so historical MRR after a price change is an approximation.
* Every transaction belongs to one application, "Stripe", unless the charge metadata has a
  ``devpulse_app`` key (e.g. ``devpulse_app=com.example.notes``), which then names the app.
"""

from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta

import httpx

from app.integrations.base import (
    AppInfo,
    CredentialField,
    FetchResult,
    InvalidCredentials,
    NormalizedRevenue,
    NormalizedSubscriptionDay,
    ProviderAdapter,
    raise_for_provider,
)

API = "https://api.stripe.com/v1"
DEFAULT_APP = "stripe:account"
REVENUE_TYPES = {"charge", "payment"}
REFUND_TYPES = {"refund", "payment_refund"}
# Length of each billing interval in months.
INTERVAL_MONTHS = {"day": 12 / 365, "week": 12 / 52, "month": 1, "year": 12}


def _ts(d: date) -> int:
    return int(datetime.combine(d, time.min, tzinfo=UTC).timestamp())


def _day(ts: int | None) -> date | None:
    return datetime.fromtimestamp(ts, tz=UTC).date() if ts else None


class StripeAdapter(ProviderAdapter):
    provider_id = "stripe"
    display_name = "Stripe"
    description = "Charges, refunds, fees and subscriptions for web and desktop products."
    capabilities = ("revenue", "subscriptions")
    reports_stores = ("stripe",)
    docs_url = "https://docs.stripe.com/keys#create-restricted-api-secret-key"
    credential_fields = (
        CredentialField(
            "restricted_key",
            "Restricted API key (rk_…)",
            True,
            "Read-only restricted key with Balance, Charges, Subscriptions and Prices read access.",
        ),
    )

    def _get(self, http: httpx.Client, key: str, path: str, params: dict) -> dict:
        resp = http.get(f"{API}{path}", params=params, headers={"Authorization": f"Bearer {key}"})
        raise_for_provider(resp, "Stripe")
        return resp.json()

    def _list(self, http: httpx.Client, key: str, path: str, params: dict):
        params = {**params, "limit": 100}
        while True:
            page = self._get(http, key, path, params)
            data = page.get("data", [])
            yield from data
            if not page.get("has_more") or not data:
                return
            params["starting_after"] = data[-1]["id"]

    def clean_credentials(self, credentials: dict[str, str]) -> dict[str, str]:
        creds = super().clean_credentials(credentials)
        key = creds["restricted_key"]
        if key.startswith(("pk_", "sk_")):
            raise InvalidCredentials(
                "Use a restricted key (rk_live_… or rk_test_…). "
                "Publishable and full secret keys are not accepted."
            )
        if not key.startswith("rk_"):
            raise InvalidCredentials("A Stripe restricted key starts with rk_live_ or rk_test_.")
        return creds

    def validate_credentials(self, credentials: dict[str, str], http: httpx.Client) -> None:
        self._get(http, credentials["restricted_key"], "/balance_transactions", {"limit": 1})

    def fetch(self, credentials, start: date, end: date, http: httpx.Client, fx=None) -> FetchResult:
        key = credentials["restricted_key"]
        result = FetchResult(apps={DEFAULT_APP: AppInfo("Stripe", ("web",))})
        self._fetch_revenue(http, key, start, end, result)
        self._fetch_subscriptions(http, key, start, end, result)
        return result

    # ------------------------------------------------------------------ revenue
    def _fetch_revenue(self, http, key, start: date, end: date, result: FetchResult) -> None:
        params = {
            "created[gte]": _ts(start),
            "created[lt]": _ts(end + timedelta(days=1)),
            "expand[]": "data.source",
        }
        for bt in self._list(http, key, "/balance_transactions", params):
            typ = bt.get("type")
            if typ not in REVENUE_TYPES | REFUND_TYPES:
                continue  # payouts, adjustments, Stripe fees billed separately, …
            source = bt.get("source") if isinstance(bt.get("source"), dict) else {}
            source_id = source.get("id") or bt.get("source") or bt["id"]
            meta = source.get("metadata") or {}
            app_ref = DEFAULT_APP
            if meta.get("devpulse_app"):
                app_ref = f"stripe:app:{meta['devpulse_app']}"
                result.apps.setdefault(app_ref, AppInfo(meta["devpulse_app"], ("web",), meta["devpulse_app"]))
            amount, fee = int(bt.get("amount") or 0), int(bt.get("fee") or 0)
            if typ in REFUND_TYPES:
                kind, amount_minor, fee_minor = "refund", abs(amount), -abs(fee) if fee < 0 else 0
            else:
                kind = "subscription" if source.get("invoice") else "purchase"
                amount_minor, fee_minor = amount, fee
            result.revenue.append(
                NormalizedRevenue(
                    application_ref=app_ref,
                    store="stripe",
                    kind=kind,
                    transaction_ref=f"stripe:{source_id}",
                    occurred_on=_day(bt["created"]),
                    amount_minor=amount_minor,
                    fee_minor=fee_minor,
                    currency=str(bt.get("currency", "usd")).upper(),
                )
            )

    # ------------------------------------------------------------ subscriptions
    def _fetch_subscriptions(self, http, key, start: date, end: date, result: FetchResult) -> None:
        subs = list(
            self._list(
                http, key, "/subscriptions", {"status": "all", "created[lt]": _ts(end + timedelta(days=1))}
            )
        )
        if not subs:
            return
        subs_by_cur: dict[str, int] = defaultdict(int)
        parsed = []
        for s in subs:
            mrr, cur = 0.0, str(s.get("currency") or "usd").upper()
            for item in (s.get("items") or {}).get("data", []):
                price = item.get("price") or item.get("plan") or {}
                rec = price.get("recurring") or {
                    "interval": price.get("interval"),
                    "interval_count": price.get("interval_count"),
                }
                interval = rec.get("interval") or "month"
                count = rec.get("interval_count") or 1
                unit = (
                    price.get("unit_amount")
                    if price.get("unit_amount") is not None
                    else price.get("amount") or 0
                )
                mrr += unit * (item.get("quantity") or 1) / (INTERVAL_MONTHS.get(interval, 1) * count)
            began = _day(s.get("start_date") or s.get("created"))
            if s.get("status") in ("trialing", "incomplete", "incomplete_expired"):
                began = _day(s.get("trial_end")) if s.get("status") == "trialing" else None
            ended = _day(s.get("ended_at"))
            if began is None:
                continue
            subs_by_cur[cur] += 1
            parsed.append((began, ended, round(mrr), cur))
        d = start
        while d <= end:
            for cur in subs_by_cur:
                rows = [p for p in parsed if p[3] == cur]
                active = [p for p in rows if p[0] <= d and (p[1] is None or p[1] > d)]
                result.subscriptions.append(
                    NormalizedSubscriptionDay(
                        application_ref=DEFAULT_APP,
                        day=d,
                        active=len(active),
                        new=sum(1 for p in rows if p[0] == d),
                        cancellations=sum(1 for p in rows if p[1] == d),
                        mrr_minor=sum(p[2] for p in active),
                        currency=cur,
                    )
                )
            d += timedelta(days=1)
