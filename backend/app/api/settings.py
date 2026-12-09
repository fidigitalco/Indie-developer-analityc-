from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlalchemy import delete, func, select, update

from app.api.deps import DB, WS, CurrentUser, OwnerMembership
from app.config import get_settings
from app.currency import CURRENCIES, is_supported
from app.demo.seed import _create_demo_apps, refresh_demo_metrics
from app.models import Application, Integration, Notification, User
from app.schemas import (
    CurrencyOut,
    NotificationOut,
    SettingsOut,
    UserOut,
    UserUpdate,
    WorkspaceOut,
    WorkspaceUpdate,
)

router = APIRouter(prefix="/api", tags=["settings"])


def _settings(user: User, ws) -> SettingsOut:
    return SettingsOut(
        user=UserOut.model_validate(user),
        workspace=WorkspaceOut.model_validate(ws),
        currencies=[CurrencyOut(**c.__dict__) for c in CURRENCIES.values()],
    )


@router.get("/health", tags=["meta"])
def health():
    return {"status": "ok", "insights_provider": get_settings().insights_provider}


@router.get("/settings", response_model=SettingsOut)
def read_settings(user: CurrentUser, ws: WS):
    return _settings(user, ws)


@router.patch("/me", response_model=UserOut)
def update_me(db: DB, user: CurrentUser, body: UserUpdate):
    data = body.model_dump(exclude_unset=True)
    if "name" in data:
        data["name"] = data["name"].strip()
        if not data["name"]:
            raise HTTPException(422, "Name must not be blank")
    if "email" in data:
        data["email"] = data["email"].strip().lower()
        taken = db.scalar(select(User.id).where(func.lower(User.email) == data["email"], User.id != user.id))
        if taken:
            raise HTTPException(409, "An account with this email already exists.")
    for k, v in data.items():
        setattr(user, k, v)
    db.commit()
    return UserOut.model_validate(user)


@router.patch("/workspace", response_model=WorkspaceOut)
def update_workspace(db: DB, ws: WS, body: WorkspaceUpdate):
    data = body.model_dump(exclude_unset=True)
    if "currency" in data:
        data["currency"] = data["currency"].upper()
        if not is_supported(data["currency"]):
            raise HTTPException(422, f"Currency {data['currency']} is not supported yet.")
    if "name" in data:
        data["name"] = data["name"].strip()
        if not data["name"]:
            raise HTTPException(422, "Name must not be blank")
    for k, v in data.items():
        setattr(ws, k, v)
    db.commit()
    return WorkspaceOut.model_validate(ws)


# ------------------------------------------------------------- notifications
@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(db: DB, ws: WS):
    return db.scalars(
        select(Notification)
        .where(Notification.workspace_id == ws.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
    ).all()


@router.post("/notifications/{notification_id}/read", response_model=NotificationOut)
def mark_read(db: DB, ws: WS, notification_id: int):
    n = db.get(Notification, notification_id)
    if n is None or n.workspace_id != ws.id:
        raise HTTPException(404, "Notification not found")
    n.read_at = n.read_at or datetime.now()
    db.commit()
    return n


@router.post("/notifications/read-all", status_code=204)
def mark_all_read(db: DB, ws: WS):
    db.execute(
        update(Notification)
        .where(Notification.workspace_id == ws.id, Notification.read_at.is_(None))
        .values(read_at=datetime.now())
    )
    db.commit()


# ---------------------------------------------------------------- demo data
@router.post("/demo/reset", status_code=204)
def reset_demo(db: DB, owner: OwnerMembership):
    """Restore the workspace to its initial demo state (apps, integrations, notifications, metrics).

    Owner only: this deletes every application in the workspace, including user-created ones.
    """
    ws = owner.workspace
    db.execute(delete(Application).where(Application.workspace_id == ws.id))
    db.execute(delete(Notification).where(Notification.workspace_id == ws.id))
    db.execute(
        update(Integration)
        .where(Integration.workspace_id == ws.id)
        .values(status="demo", last_synced_at=None, last_error=None)
    )
    _create_demo_apps(db, ws)
    db.commit()
    refresh_demo_metrics(db, ws)


@router.post("/demo/clear", status_code=204)
def clear_demo(db: DB, owner: OwnerMembership):
    """Remove all demo applications and data and disconnect demo integrations. Owner only."""
    ws = owner.workspace
    db.execute(delete(Application).where(Application.workspace_id == ws.id, Application.is_demo.is_(True)))
    db.execute(
        update(Integration)
        .where(Integration.workspace_id == ws.id, Integration.status == "demo")
        .values(status="not_connected", last_synced_at=None)
    )
    db.commit()
