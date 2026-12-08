from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.api.deps import DB, WS
from app.integrations import REGISTRY, get_adapter
from app.models import Integration, Notification
from app.schemas import CredentialFieldOut, IntegrationOut, SyncRunOut
from app.services.demo_sync import run_demo_sync

router = APIRouter(prefix="/api/integrations", tags=["integrations"])


def _out(i: Integration) -> IntegrationOut:
    a = REGISTRY[i.provider]
    last = i.sync_runs[0] if i.sync_runs else None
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


@router.get("", response_model=list[IntegrationOut])
def list_integrations(db: DB, ws: WS):
    rows = {i.provider: i for i in db.scalars(select(Integration).where(Integration.workspace_id == ws.id))}
    return [_out(rows[p] if p in rows else _get(db, ws, p)) for p in REGISTRY]


@router.post("/{provider}/demo", response_model=IntegrationOut)
def enable_demo(db: DB, ws: WS, provider: str):
    """Switch an integration to demo mode. No credentials are requested or stored."""
    i = _get(db, ws, provider)
    if i.status == "connected":
        raise HTTPException(409, "Integration is connected to a live account.")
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
    return _out(i)


@router.post("/{provider}/disconnect", response_model=IntegrationOut)
def disconnect(db: DB, ws: WS, provider: str):
    """Disconnect. Stored records are kept but excluded from every report until reconnected."""
    i = _get(db, ws, provider)
    i.status = "not_connected"
    db.commit()
    db.refresh(i)
    return _out(i)


@router.post("/{provider}/sync", response_model=IntegrationOut)
def sync(db: DB, ws: WS, provider: str):
    i = _get(db, ws, provider)
    if i.status != "demo":
        raise HTTPException(409, "Only integrations in demo mode can be synced in this version.")
    run_demo_sync(db, i)
    db.refresh(i)
    return _out(i)


@router.post("/{provider}/connect", status_code=501)
def connect_live(db: DB, ws: WS, provider: str):
    """Live connections are not implemented. Kept explicit so clients get an honest answer."""
    adapter = get_adapter(provider)
    if adapter is None:
        raise HTTPException(404, "Unknown provider")
    raise HTTPException(501, f"Live {adapter.display_name} connections are not available yet.")
