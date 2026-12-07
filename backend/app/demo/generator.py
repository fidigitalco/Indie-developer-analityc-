"""Deterministic demo data generator.

Produces normalized records for the demo applications. The output depends only on the
app profile and the date window, so re-running it yields identical numbers. Revenue is
emitted as one settlement batch per app / store / kind / day; ``transaction_ref``
values are canonical, so the RevenueCat copy of a store batch carries the same ref and is
rejected by the ingestion de-duplication step.
"""

import math
import random
import zlib
from dataclasses import dataclass, field
from datetime import date, timedelta

from app.demo.profiles import COMMISSION_RATE, STORE_PROVIDER

HISTORY_DAYS = 430
WEEKDAY_FACTOR = [0.94, 0.96, 0.98, 1.0, 1.03, 1.08, 1.06]  # Mon..Sun


@dataclass
class GeneratedData:
    # provider -> list of revenue dicts (without workspace/provider/is_demo)
    revenue: dict[str, list[dict]] = field(default_factory=dict)
    subscriptions: list[dict] = field(default_factory=list)
    ads: list[dict] = field(default_factory=list)
    daily: list[dict] = field(default_factory=list)


def _rng(*parts: object) -> random.Random:
    return random.Random(zlib.crc32(":".join(map(str, parts)).encode()))


def _poisson(rng: random.Random, lam: float) -> int:
    if lam <= 0:
        return 0
    if lam > 30:  # normal approximation
        return max(0, round(rng.gauss(lam, math.sqrt(lam))))
    threshold, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= threshold:
            return k
        k += 1


def generate_app(app_id: int, profile: dict, end: date, days: int = HISTORY_DAYS) -> GeneratedData:
    out = GeneratedData()
    slug = profile["slug"]
    start = end - timedelta(days=days - 1)
    growth = profile["monthly_growth"]
    daily_churn = profile["monthly_churn"] / 30
    featured = profile.get("featured_days_ago")
    ads_cfg = profile.get("ads")

    for store, cfg in profile["stores"].items():
        provider = STORE_PROVIDER[store]
        rng = _rng(slug, store)
        fee_rate = COMMISSION_RATE[store]
        # Back-solve the starting subscriber count so the *current* value lands near subs_start.
        # Start the series so the subscriber count today lands near ``subs_now``.
        active = round(cfg["subs_now"] / ((1 + growth) ** (days / 30))) if cfg["subs_now"] else 0
        for i in range(days):
            day = start + timedelta(days=i)
            days_ago = (end - day).days
            g = (1 + growth) ** (i / 30)
            wk = WEEKDAY_FACTOR[day.weekday()]
            boost = 1.0
            if featured is not None and featured - 4 <= days_ago <= featured:
                boost = 2.6 - 0.3 * (featured - days_ago)

            # --- app analytics
            downloads = max(0, round(cfg["downloads"] * g * wk * boost * rng.uniform(0.88, 1.12)))
            dau = max(0, round(cfg["dau"] * g * wk * rng.uniform(0.95, 1.05) * (1 + (boost - 1) * 0.25)))
            sessions = round(dau * rng.uniform(2.1, 2.6))

            # --- subscriptions
            new = cancels = 0
            if cfg["subs_now"]:
                # New subscribers replace baseline churn plus the profile's growth rate.
                target = cfg["subs_now"] * (1 + growth) ** ((i - days) / 30)
                new = _poisson(rng, target * (daily_churn + math.log(1 + growth) / 30) * wk * boost)
                churn_mult = profile["recent_churn_multiplier"] if days_ago < 30 else 1.0
                cancels = _poisson(rng, active * daily_churn * churn_mult)
                active = max(0, active + new - cancels)
                out.subscriptions.append(
                    dict(
                        application_id=app_id,
                        provider=provider,
                        day=day,
                        active=active,
                        new=new,
                        cancellations=cancels,
                        mrr_minor=active * cfg["price"],
                        currency="USD",
                        is_demo=True,
                    )
                )

            # --- revenue batches
            batches: list[dict] = []
            if cfg["subs_now"]:
                gross = round(active * cfg["price"] / 30 * rng.uniform(0.9, 1.1))
                batches.append(_batch(app_id, slug, store, "subscription", day, gross, fee_rate))
            purchases = _poisson(rng, cfg["purchases_per_day"] * g * wk * boost)
            if purchases:
                batches.append(
                    _batch(app_id, slug, store, "purchase", day, purchases * cfg["purchase_price"], fee_rate)
                )
            day_gross = sum(b["amount_minor"] for b in batches)
            if day_gross and rng.random() < 0.4:
                refund = round(day_gross * rng.uniform(0.02, 0.06))
                batches.append(
                    dict(
                        application_id=app_id,
                        store=store,
                        kind="refund",
                        transaction_ref=f"demo:{store}:{slug}:{day.isoformat()}:refund",
                        occurred_on=day,
                        amount_minor=refund,
                        fee_minor=-round(refund * fee_rate),
                        currency="USD",
                    )
                )
            out.revenue.setdefault(provider, []).extend(batches)
            if profile.get("revenuecat") and cfg["subs_now"]:
                # RevenueCat re-reports the same subscription batch: same canonical ref.
                out.revenue.setdefault("revenuecat", []).extend(
                    b for b in batches if b["kind"] == "subscription"
                )

            out.daily.append(
                dict(
                    application_id=app_id,
                    provider=provider,
                    day=day,
                    downloads=downloads,
                    active_users=dau,
                    sessions=sessions,
                    new_customers=new + purchases,
                    is_demo=True,
                )
            )

            # --- advertising (AdMob), aggregated across stores per app below
            if ads_cfg:
                ecpm = ads_cfg["ecpm"] * rng.uniform(0.9, 1.1)
                if ads_cfg.get("recent_decline") and days_ago < ads_cfg["decline_days"]:
                    ecpm *= ads_cfg["recent_decline"]
                impressions = round(dau * ads_cfg["impressions_per_user"] * rng.uniform(0.92, 1.08))
                clicks = round(impressions * ads_cfg["ctr"] * rng.uniform(0.85, 1.15))
                earnings = round(impressions / 1000 * ecpm)
                out.ads.append(
                    dict(
                        application_id=app_id,
                        provider="admob",
                        day=day,
                        impressions=impressions,
                        clicks=clicks,
                        earnings_minor=earnings,
                        currency="USD",
                        is_demo=True,
                    )
                )

    out.ads = _merge_ads(out.ads)
    return out


def _batch(app_id: int, slug: str, store: str, kind: str, day: date, gross: int, fee_rate: float) -> dict:
    return dict(
        application_id=app_id,
        store=store,
        kind=kind,
        transaction_ref=f"demo:{store}:{slug}:{day.isoformat()}:{kind}",
        occurred_on=day,
        amount_minor=gross,
        fee_minor=round(gross * fee_rate),
        currency="USD",
    )


def _merge_ads(rows: list[dict]) -> list[dict]:
    merged: dict[tuple, dict] = {}
    for r in rows:
        key = (r["application_id"], r["day"])
        if key in merged:
            m = merged[key]
            for k in ("impressions", "clicks", "earnings_minor"):
                m[k] += r[k]
        else:
            merged[key] = dict(r)
    return list(merged.values())
