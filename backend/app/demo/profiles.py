"""Demo applications and the parameters used to synthesize their metrics.

Everything here is fictional demo data. Figures are tuned to look like a small,
healthy indie portfolio; they do not come from any real account.
"""

DEMO_APPS: list[dict] = [
    {
        "name": "Save & Do",
        "icon": "check-square",
        "color": "#10b981",
        "platforms": ["ios", "android"],
        "category": "Productivity",
        "bundle_id": "com.demo.saveanddo",
        "profile": {
            "slug": "save-and-do",
            "stores": {
                "app_store": {
                    "subs_now": 2300,
                    "price": 499,
                    "dau": 14000,
                    "downloads": 520,
                    "purchases_per_day": 3.0,
                    "purchase_price": 2999,
                },
                "google_play": {
                    "subs_now": 1150,
                    "price": 449,
                    "dau": 9500,
                    "downloads": 610,
                    "purchases_per_day": 1.8,
                    "purchase_price": 2999,
                },
            },
            "monthly_growth": 0.045,
            "monthly_churn": 0.055,
            # Cancellations rise in the last 30 days (feeds the "cancellations increased" insight).
            "recent_churn_multiplier": 1.45,
            "ads": {"impressions_per_user": 0.9, "ecpm": 260, "ctr": 0.009},
            "featured_days_ago": 74,
            "revenuecat": True,
        },
    },
    {
        "name": "Vyntro",
        "icon": "clapperboard",
        "color": "#3b82f6",
        "platforms": ["ios", "android"],
        "category": "Photo & Video",
        "bundle_id": "com.demo.vyntro",
        "profile": {
            "slug": "vyntro",
            "stores": {
                "app_store": {
                    "subs_now": 1250,
                    "price": 799,
                    "dau": 21000,
                    "downloads": 880,
                    "purchases_per_day": 6.0,
                    "purchase_price": 399,
                },
                "google_play": {
                    "subs_now": 640,
                    "price": 699,
                    "dau": 26000,
                    "downloads": 1300,
                    "purchases_per_day": 4.0,
                    "purchase_price": 399,
                },
            },
            "monthly_growth": 0.03,
            "monthly_churn": 0.07,
            "recent_churn_multiplier": 1.0,
            # eCPM drops by ~25% over the last 3 weeks (feeds the "ad revenue decreased" insight).
            "ads": {
                "impressions_per_user": 2.2,
                "ecpm": 320,
                "ctr": 0.013,
                "recent_decline": 0.72,
                "decline_days": 21,
            },
            "featured_days_ago": None,
            "revenuecat": True,
        },
    },
    {
        "name": "Pocket Ledger",
        "icon": "wallet",
        "color": "#f59e0b",
        "platforms": ["android"],
        "category": "Finance",
        "bundle_id": "com.demo.pocketledger",
        "profile": {
            "slug": "pocket-ledger",
            "stores": {
                "google_play": {
                    "subs_now": 0,
                    "price": 0,
                    "dau": 7800,
                    "downloads": 340,
                    "purchases_per_day": 9.0,
                    "purchase_price": 399,
                },
            },
            "monthly_growth": 0.02,
            "monthly_churn": 0.0,
            "recent_churn_multiplier": 1.0,
            "ads": {"impressions_per_user": 3.1, "ecpm": 330, "ctr": 0.011},
            "featured_days_ago": None,
            "revenuecat": False,
        },
    },
    {
        "name": "Lumen Notes",
        "icon": "notebook-pen",
        "color": "#8b5cf6",
        "platforms": ["web"],
        "category": "Productivity",
        "bundle_id": None,
        "profile": {
            "slug": "lumen-notes",
            "stores": {
                "stripe": {
                    "subs_now": 410,
                    "price": 900,
                    "dau": 1600,
                    "downloads": 45,
                    "purchases_per_day": 0.0,
                    "purchase_price": 0,
                },
            },
            "monthly_growth": 0.06,
            "monthly_churn": 0.035,
            "recent_churn_multiplier": 1.0,
            "ads": None,
            "featured_days_ago": None,
            "revenuecat": True,
        },
    },
]

STORE_PROVIDER = {
    "app_store": "app_store_connect",
    "google_play": "google_play_console",
    "stripe": "stripe",
}

# Commission assumptions (documented in docs/ANALYTICS.md):
#  - App Store / Google Play: 15% (small business programs).
#  - Stripe: 2.9% + 30¢ per charge, approximated as 3.4% of daily volume for daily batches.
COMMISSION_RATE = {"app_store": 0.15, "google_play": 0.15, "stripe": 0.034}
