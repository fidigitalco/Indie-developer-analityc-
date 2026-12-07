"""Demo "sync" for an integration in demo mode.

Re-generates the most recent demo window for one provider and pushes it through the
normal ingestion path. Because the records already exist, this demonstrates that
syncing is idempotent: overlapping records are skipped rather than double counted.
No network calls are made.
"""

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.demo.generator import generate_app
from app.models import AdMetric, Application, Integration
from app.services.ingestion import IngestStats, ingest_revenue, record_sync_run

SYNC_WINDOW_DAYS = 7


def run_demo_sync(db: Session, integration: Integration, today: date | None = None):
    today = today or date.today()
    started = datetime.now()
    apps = db.scalars(
        select(Application).where(
            Application.workspace_id == integration.workspace_id, Application.demo_profile.is_not(None)
        )
    ).all()
    revenue: list[dict] = []
    ads: list[dict] = []
    for app in apps:
        data = generate_app(app.id, app.demo_profile, today)
        cutoff = today - timedelta(days=SYNC_WINDOW_DAYS - 1)
        revenue += [r for r in data.revenue.get(integration.provider, []) if r["occurred_on"] >= cutoff]
        if integration.provider == "admob":
            ads += [r for r in data.ads if r["day"] >= cutoff]

    stats = ingest_revenue(db, integration.workspace_id, integration.provider, revenue, is_demo=True)
    for row in ads:
        stats.received += 1
        existing = db.scalar(
            select(AdMetric).where(
                AdMetric.application_id == row["application_id"],
                AdMetric.provider == "admob",
                AdMetric.day == row["day"],
            )
        )
        if existing:
            stats.duplicates += 1  # identical daily snapshot already stored
        else:
            db.add(AdMetric(workspace_id=integration.workspace_id, **row))
            stats.inserted += 1
    run = record_sync_run(
        db, integration, IngestStats(stats.received, stats.inserted, stats.duplicates), started, is_demo=True
    )
    db.commit()
    return run
