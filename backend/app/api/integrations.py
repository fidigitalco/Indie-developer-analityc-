import contextlib
from datetime import datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import DB, WS, OwnerMembership
from app.config import get_settings
from app.db import SessionLocal
from app.integrations import REGISTRY, InvalidCredentials, ProviderError, get_adapter
from app.models import Application, AppLink, Integration, Notification
from app.schemas import AppLinkOut, AppLinkUpdate, ConnectBody, CredentialFieldOut, IntegrationOut, SyncRunOut
from app.services import sync as live
from app.services.demo_sync import run_demo_sync

router = APIRouter(prefix="/api/integrations", tags=["integrations"])


def _out(db, i: Integration) -> IntegrationOut:
    a = REGISTRY[i.provider]
    last = i.sync_runs[0] if i.sync_runs else None
    names = {}
    if i.app_links:
        ids = {link.application_id for link in i.app_links}
        names = dict(
            db.execute(select(Application.id, Application.name).where(Application.id.in_(ids))).all()
        )
    next_sync = None
    if i.status in ("connected", "error") and i.credential is not None and get_settings().scheduler_enabled:
        base = i.last_synced_at or (last.started_at if last else None)
        next_sync = base + timedelta(hours=get_settings().sync_interval_hours) if base else datetime.now()
    return IntegrationOut(
        provider=i.provider,
        display_name=a.display_name,
        description=a.description,
        capabilities=list(a.capabilities),
        docs_url=a.docs_url,
        status=i.status,
        live_supported=a.live_supported,
        credential_fields=[CredentialFieldOut(**f.__dict__) for f in a.credential_fields],
        last_synced_at=i.last_synced_at if i.status != "not_connected" else None,
        last_error=i.last_error,
        last_sync=SyncRunOut.model_validate(last) if last and i.status != "not_connected" else None,
        has_credentials=i.credential is not None,
        public_credentials=dict(i.credential.public) if i.credential is not None else {},
        app_links=[
            AppLinkOut(
                id=link.id,
                external_ref=link.external_ref,
                external_name=link.external_name,
                application_id=link.application_id,
                application_name=names.get(link.application_id, ""),
            )
            for link in i.app_links
        ],
        next_sync_at=next_sync,
    )


def _get(db, ws, provider: str) -> Integration:
    if get_adapter(provider) is None:
        raise HTTPException(404, "Unknown provider")
    i = db.scalar(
        select(Integration).where(Integration.workspace_id == ws.id, Integration.provider == provider)
    )
    if i is None:
        i = Integration(workspace_id=ws.id, provider=provider, status="not_connected")
        db.add(i)
        db.flush()
    return i


def _background_sync(integration_id: int) -> None:
    with SessionLocal() as db:
        i = db.get(Integration, integration_id)
        if i is not None and i.status in ("connected", "error"):
            with contextlib.suppress(live.SyncInProgress):  # "Sync now" got there first
                live.run_live_sync(db, i)


@router.get("", response_model=list[IntegrationOut])
def list_integrations(db: DB, ws: WS):
    rows = {i.provider: i for i in db.scalars(select(Integration).where(Integration.workspace_id == ws.id))}
    out = [_out(db, rows[p] if p in rows else _get(db, ws, p)) for p in REGISTRY]
    db.commit()
    return out


@router.post("/{provider}/demo", response_model=IntegrationOut)
def enable_demo(db: DB, ws: WS, provider: str):
    """Switch an integration to demo mode. No credentials are requested or stored."""
    i = _get(db, ws, provider)
    if i.status in ("connected", "error") and i.credential is not None:
        raise HTTPException(409, "Integration is connected to a live account. Disconnect it first.")
    i.status = "demo"
    run = run_demo_sync(db, i)
    db.add(
        Notification(
            workspace_id=ws.id,
            kind="sync",
            template="demo_enabled",
            params={
                "provider": REGISTRY[provider].display_name,
                "inserted": run.records_inserted,
                "dupes": run.duplicates_skipped,
            },
            title=f"{REGISTRY[provider].display_name} demo enabled",
            body=f"Demo sync finished: {run.records_inserted:,} new, "
            f"{run.duplicates_skipped:,} already stored.",
            link="/integrations",
            created_at=run.finished_at,
        )
    )
    db.commit()
    db.refresh(i)
    return _out(db, i)


@router.post("/{provider}/connect", response_model=IntegrationOut)
def connect_live(db: DB, owner: OwnerMembership, provider: str, body: ConnectBody, tasks: BackgroundTasks):
    """Validate credentials with the provider, store them encrypted and start the first sync. Owner only.

    Credentials are never returned by any endpoint; only non-secret fields (IDs) are echoed back.
    """
    ws = owner.workspace
    i = _get(db, ws, provider)
    try:
        live.connect(db, i, body.credentials)
    except InvalidCredentials as e:
        db.rollback()
        raise HTTPException(422, str(e)) from e
    except ProviderError as e:
        db.rollback()
        raise HTTPException(502, str(e)) from e
    db.add(
        Notification(
            workspace_id=ws.id,
            kind="sync",
            template="live_connected",
            params={"provider": REGISTRY[provider].display_name},
            title=f"{REGISTRY[provider].display_name} connected",
            body="Credentials verified and stored encrypted. The first sync is running.",
            link="/integrations",
            created_at=datetime.now(),
        )
    )
    db.commit()
    tasks.add_task(_background_sync, i.id)
    db.refresh(i)
    return _out(db, i)


@router.post("/{provider}/disconnect", response_model=IntegrationOut)
def disconnect(db: DB, owner: OwnerMembership, provider: str):
    """Disconnect and delete stored credentials. Records are kept but excluded from reports. Owner only."""
    ws = owner.workspace
    i = _get(db, ws, provider)
    live.disconnect(db, i)
    db.commit()
    db.refresh(i)
    return _out(db, i)


@router.post("/{provider}/sync", response_model=IntegrationOut)
def sync(db: DB, ws: WS, provider: str):
    """Sync now. Demo integrations regenerate demo data; live ones call the provider API."""
    i = _get(db, ws, provider)
    if i.status == "demo":
        run_demo_sync(db, i)
    elif i.status in ("connected", "error") and i.credential is not None:
        try:
            live.run_live_sync(db, i)
        except live.SyncInProgress:
            raise HTTPException(409, "A sync of this integration is already running.") from None
    else:
        raise HTTPException(409, "Connect the integration or enable demo mode first.")
    db.refresh(i)
    return _out(db, i)


@router.patch("/{provider}/links/{link_id}", response_model=IntegrationOut)
def relink(db: DB, owner: OwnerMembership, provider: str, link_id: int, body: AppLinkUpdate):
    """Attach a provider app (SKU, package, AdMob app…) to another application; moves its records.

    Owner only.
    """
    ws = owner.workspace
    from app.models import AdMetric, DailyAnalytics, RevenueRecord, SubscriptionSnapshot

    i = _get(db, ws, provider)
    link = db.get(AppLink, link_id)
    target = db.get(Application, body.application_id)
    if link is None or link.integration_id != i.id:
        raise HTTPException(404, "Link not found")
    if target is None or target.workspace_id != ws.id or target.is_demo:
        raise HTTPException(422, "Choose one of your own (non-demo) applications.")
    old = link.application_id
    if old != target.id:
        others = db.scalar(
            select(AppLink.id).where(
                AppLink.integration_id == i.id, AppLink.application_id == old, AppLink.id != link.id
            )
        )
        if others is None:
            # The only provider app on that application: move its records too.
            for model in (RevenueRecord, SubscriptionSnapshot, AdMetric, DailyAnalytics):
                rows = db.scalars(
                    select(model).where(model.application_id == old, model.provider == provider)
                ).all()
                for r in rows:
                    r.application_id = target.id
            db.flush()
        # Otherwise records stay where they are and new syncs use the new application.
        link.application_id = target.id
        try:
            db.commit()
        except IntegrityError as e:
            db.rollback()
            raise HTTPException(
                409, "The target application already has data from this provider for those days."
            ) from e
    db.refresh(i)
    return _out(db, i)
