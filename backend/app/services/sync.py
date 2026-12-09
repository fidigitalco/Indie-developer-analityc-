"""Live sync: credentials → provider API → normalized records → database.

``connect`` validates and encrypts credentials; ``run_live_sync`` decrypts them, calls the adapter
for a date window and writes the result:

* revenue through ``ingestion.ingest_revenue`` (de-duplicated by canonical transaction id);
* subscription / ad / analytics days upserted per (application, provider, day);
* provider app identifiers mapped to applications through ``AppLink`` (bundle id / package
  name match, otherwise a new application is created; users can re-link on the Integrations page).

Window: the first sync backfills ``INITIAL_BACKFILL_DAYS``; later syncs re-read the last three
days before the previous sync, because stores revise recent days.
"""

import logging
import threading
from collections import defaultdict
from contextlib import contextmanager
from datetime import date, datetime, timedelta

import httpx
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.currency import Converter
from app.integrations import REGISTRY, make_http_client
from app.integrations.base import AppInfo, FetchResult, InvalidCredentials, ProviderError
from app.models import (
    AdMetric,
    Application,
    AppLink,
    DailyAnalytics,
    Integration,
    IntegrationCredential,
    Notification,
    RevenueRecord,
    SubscriptionSnapshot,
    SyncRun,
)
from app.security import CredentialDecryptError, decrypt_credentials, encrypt_credentials
from app.services.ingestion import IngestStats, ingest_revenue

log = logging.getLogger(__name__)
REVISION_DAYS = 3
DAILY_FIELDS = (
    "downloads",
    "active_users",
    "sessions",
    "new_customers",
    "impressions",
    "page_views",
    "redownloads",
)
PALETTE = ["#10b981", "#6366f1", "#f59e0b", "#ec4899", "#0ea5e9", "#8b5cf6", "#ef4444", "#14b8a6"]


class SyncError(RuntimeError):
    pass


# ---------------------------------------------------------------- credentials
def store_credentials(db: Session, integration: Integration, creds: dict[str, str]) -> None:
    adapter = REGISTRY[integration.provider]
    public = {f.key: creds[f.key] for f in adapter.credential_fields if not f.secret and f.key in creds}
    row = integration.credential
    if row is None:
        row = IntegrationCredential(integration_id=integration.id)
        db.add(row)
        integration.credential = row
    row.ciphertext = encrypt_credentials(creds)
    row.public = public
    row.updated_at = datetime.now()


def load_credentials(integration: Integration) -> dict[str, str]:
    if integration.credential is None:
        raise SyncError("No credentials are stored for this integration.")
    return decrypt_credentials(integration.credential.ciphertext)


def purge_demo_data(db: Session, workspace_id: int, provider: str) -> None:
    """A live connection replaces the provider's demo records."""
    for model in (RevenueRecord, SubscriptionSnapshot, AdMetric, DailyAnalytics):
        db.execute(
            delete(model).where(
                model.workspace_id == workspace_id, model.provider == provider, model.is_demo.is_(True)
            )
        )


def connect(
    db: Session, integration: Integration, raw: dict[str, str], http: httpx.Client | None = None
) -> None:
    """Validate credentials against the provider and store them encrypted. Raises InvalidCredentials."""
    adapter = REGISTRY[integration.provider]
    creds = adapter.clean_credentials(raw)
    own = http is None
    http = http or make_http_client()
    try:
        adapter.validate_credentials(creds, http)
    except httpx.HTTPError as e:
        raise ProviderError(f"Could not reach {adapter.display_name}: {type(e).__name__}") from e
    finally:
        if own:
            http.close()
    store_credentials(db, integration, creds)
    purge_demo_data(db, integration.workspace_id, integration.provider)
    integration.status = "connected"
    integration.last_error = None
    integration.last_synced_at = None


def disconnect(db: Session, integration: Integration) -> None:
    """Forget credentials. Stored records stay but are excluded from reports while disconnected."""
    if integration.credential is not None:
        db.delete(integration.credential)
        integration.credential = None
    integration.status = "not_connected"
    integration.last_error = None


# ------------------------------------------------------------------- app links
def _resolve_app(
    db: Session, integration: Integration, ref: str, info: AppInfo, cache: dict[str, int]
) -> int:
    if ref in cache:
        return cache[ref]
    link = db.scalar(
        select(AppLink).where(AppLink.integration_id == integration.id, AppLink.external_ref == ref)
    )
    if link is None:
        try:
            with db.begin_nested():
                link = _create_link(db, integration, ref, info)
        except IntegrityError:
            # Another sync (e.g. the CLI next to the server) linked the same app first: use its link.
            link = db.scalar(
                select(AppLink).where(AppLink.integration_id == integration.id, AppLink.external_ref == ref)
            )
            if link is None:
                raise
    cache[ref] = link.application_id
    return link.application_id


def _create_link(db: Session, integration: Integration, ref: str, info: AppInfo) -> AppLink:
    app = None
    if info.bundle_id:
        app = db.scalar(
            select(Application).where(
                Application.workspace_id == integration.workspace_id,
                Application.bundle_id == info.bundle_id,
                Application.is_demo.is_(False),
            )
        )
    if app is None:
        app = db.scalar(
            select(Application).where(
                Application.workspace_id == integration.workspace_id,
                Application.name == info.name[:80],
                Application.is_demo.is_(False),
            )
        )
    if app is None:
        count = len(
            db.scalars(
                select(Application.id).where(Application.workspace_id == integration.workspace_id)
            ).all()
        )
        app = Application(
            workspace_id=integration.workspace_id,
            name=info.name[:80] or ref,
            icon="box",
            color=PALETTE[count % len(PALETTE)],
            platforms=list(info.platforms) or ["web"],
            category="Uncategorized",
            bundle_id=info.bundle_id,
            is_demo=False,
        )
        db.add(app)
        db.flush()
    link = AppLink(
        integration_id=integration.id,
        external_ref=ref,
        external_name=info.name[:160],
        application_id=app.id,
    )
    db.add(link)
    db.flush()
    return link


# ------------------------------------------------------------------ write path
def _merge_subscriptions(db: Session, rows, app_of) -> list[dict]:
    """One snapshot per (app, day); MRR in the currency with the most subscribers."""
    groups = defaultdict(list)
    for s in rows:
        groups[(app_of(s.application_ref), s.day)].append(s)
    fx_cache: dict[str, Converter] = {}
    out = []
    for (app_id, day), items in groups.items():
        by_cur: dict[str, int] = defaultdict(int)
        for s in items:
            by_cur[s.currency] += s.active or 1
        cur = max(by_cur, key=by_cur.get)
        fx = fx_cache.setdefault(cur, Converter(db, cur))
        out.append(
            dict(
                application_id=app_id,
                day=day,
                active=sum(s.active for s in items),
                new=sum(s.new for s in items),
                cancellations=sum(s.cancellations for s in items),
                mrr_minor=sum(fx.convert(s.mrr_minor, s.currency, day) for s in items),
                currency=cur,
            )
        )
    return out


def _upsert_days(db: Session, model, ws_id: int, provider: str, rows: list[dict]) -> None:
    if not rows:
        return
    by_app = defaultdict(set)
    for r in rows:
        by_app[r["application_id"]].add(r["day"])
    for app_id, days in by_app.items():
        db.execute(
            delete(model).where(
                model.application_id == app_id, model.provider == provider, model.day.in_(days)
            )
        )
    db.execute(
        model.__table__.insert(),
        [{**r, "workspace_id": ws_id, "provider": provider, "is_demo": False} for r in rows],
    )


def write_result(db: Session, integration: Integration, result: FetchResult) -> IngestStats:
    ws_id, provider = integration.workspace_id, integration.provider
    cache: dict[str, int] = {}

    def app_of(ref: str) -> int:
        return _resolve_app(db, integration, ref, result.apps.get(ref) or AppInfo(ref), cache)

    for prefix, first, last in result.supersede:
        db.execute(
            delete(RevenueRecord).where(
                RevenueRecord.workspace_id == ws_id,
                RevenueRecord.provider == provider,
                RevenueRecord.transaction_ref.like(f"{prefix}%"),
                RevenueRecord.occurred_on >= first,
                RevenueRecord.occurred_on <= last,
            )
        )
    stats = ingest_revenue(
        db,
        ws_id,
        provider,
        [
            dict(
                application_id=app_of(r.application_ref),
                store=r.store,
                kind=r.kind,
                transaction_ref=r.transaction_ref,
                occurred_on=r.occurred_on,
                amount_minor=r.amount_minor,
                fee_minor=r.fee_minor,
                currency=r.currency,
            )
            for r in result.revenue
        ],
        is_demo=False,
    )
    _upsert_days(
        db, SubscriptionSnapshot, ws_id, provider, _merge_subscriptions(db, result.subscriptions, app_of)
    )
    ads: dict[tuple, dict] = {}
    for a in result.ads:
        key = (app_of(a.application_ref), a.day)
        row = ads.setdefault(
            key,
            dict(
                application_id=key[0],
                day=a.day,
                impressions=0,
                clicks=0,
                earnings_minor=0,
                currency=a.currency,
            ),
        )
        row["impressions"] += a.impressions
        row["clicks"] += a.clicks
        row["earnings_minor"] += a.earnings_minor
    _upsert_days(db, AdMetric, ws_id, provider, list(ads.values()))
    daily: dict[tuple, dict] = {}
    for d in result.analytics:
        key = (app_of(d.application_ref), d.day)
        row = daily.setdefault(
            key,
            dict(application_id=key[0], day=d.day, **dict.fromkeys(DAILY_FIELDS, 0)),
        )
        for f in DAILY_FIELDS:
            row[f] += getattr(d, f)
    _upsert_days(db, DailyAnalytics, ws_id, provider, list(daily.values()))
    for ref in result.apps:
        app_of(ref)  # make apps without data in this window visible too
    received = len(result.revenue) + len(result.subscriptions) + len(result.ads) + len(result.analytics)
    stats.received = received
    stats.inserted += len(result.subscriptions) + len(result.ads) + len(result.analytics)
    return stats


def sync_window(integration: Integration, today: date | None = None) -> tuple[date, date]:
    today = today or date.today()
    last_ok = next((r for r in integration.sync_runs if r.status == "succeeded" and not r.is_demo), None)
    if last_ok is None:
        return today - timedelta(days=get_settings().initial_backfill_days - 1), today
    return min(last_ok.started_at.date(), today) - timedelta(days=REVISION_DAYS), today


class SyncInProgress(Exception):
    """A sync of this integration is already running in this process."""


_running: set[int] = set()
_running_lock = threading.Lock()


@contextmanager
def _exclusive(integration_id: int):
    """Allow one sync per integration at a time (first sync after connecting, "Sync now", scheduler)."""
    with _running_lock:
        if integration_id in _running:
            raise SyncInProgress
        _running.add(integration_id)
    try:
        yield
    finally:
        with _running_lock:
            _running.discard(integration_id)


def run_live_sync(db: Session, integration: Integration, http: httpx.Client | None = None) -> SyncRun:
    """Sync one connected integration. Never raises for provider errors: they are recorded on the run.

    Raises SyncInProgress if the same integration is already being synced.
    """
    with _exclusive(integration.id):
        return _run_live_sync(db, integration, http)


def _run_live_sync(db: Session, integration: Integration, http: httpx.Client | None) -> SyncRun:
    adapter = REGISTRY[integration.provider]
    started = datetime.now()
    start, end = sync_window(integration)
    run = SyncRun(integration_id=integration.id, started_at=started, status="failed", is_demo=False)
    own = http is None
    http = http or make_http_client()
    try:
        creds = load_credentials(integration)
        result = adapter.fetch(creds, start, end, http, fx=Converter(db, "USD"))
        stats = write_result(db, integration, result)
        run.status = "succeeded"
        run.records_received, run.records_inserted, run.duplicates_skipped = (
            stats.received,
            stats.inserted,
            stats.duplicates,
        )
        integration.status = "connected"
        integration.last_error = None
        integration.last_synced_at = datetime.now()
    except (ProviderError, SyncError, CredentialDecryptError) as e:
        db.rollback()
        run.error = str(e)[:1000]
    except httpx.HTTPError as e:
        db.rollback()
        run.error = f"Could not reach {adapter.display_name}: {type(e).__name__}"
    except Exception as e:  # noqa: BLE001 - recorded for the user, details in the server log
        db.rollback()
        log.exception("sync failed for %s", integration.provider)
        run.error = f"Unexpected error while syncing {adapter.display_name} ({type(e).__name__})."
    finally:
        if own:
            http.close()
    run.finished_at = datetime.now()
    db.add(run)
    if run.status == "failed":
        was_ok = integration.status != "error"
        integration.status = "error"
        integration.last_error = run.error
        if isinstance(run.error, str) and was_ok:
            _failure_notification(db, integration, run.error)
    db.commit()
    db.refresh(integration)
    return run


def _failure_notification(db: Session, integration: Integration, error: str) -> None:
    name = REGISTRY[integration.provider].display_name
    db.add(
        Notification(
            workspace_id=integration.workspace_id,
            kind="sync",
            template="sync_failed",
            params={"provider": name, "error": error[:300]},
            title=f"{name} sync failed",
            body=error[:500],
            link="/integrations",
            created_at=datetime.now(),
        )
    )
    from app.services.notify import send_integration_error  # local import: avoids a cycle

    send_integration_error(db, integration.workspace_id, name, error)


def due_integrations(db: Session, now: datetime | None = None) -> list[Integration]:
    now = now or datetime.now()
    interval = timedelta(hours=get_settings().sync_interval_hours)
    rows = db.scalars(select(Integration).where(Integration.status.in_(("connected", "error")))).all()
    return [
        i
        for i in rows
        if i.credential is not None and (i.last_synced_at is None or now - i.last_synced_at >= interval)
    ]


def sync_all_due(db: Session) -> list[SyncRun]:
    runs = []
    for integration in due_integrations(db):
        # Retry failing integrations at most once per interval: use the last run time, not last success.
        last = integration.sync_runs[0] if integration.sync_runs else None
        if (
            integration.status == "error"
            and last
            and datetime.now() - last.started_at < timedelta(hours=get_settings().sync_interval_hours)
        ):
            continue
        try:
            runs.append(run_live_sync(db, integration))
        except SyncInProgress:
            continue
    return runs


__all__ = [
    "InvalidCredentials",
    "SyncInProgress",
    "connect",
    "disconnect",
    "due_integrations",
    "run_live_sync",
    "sync_all_due",
]
