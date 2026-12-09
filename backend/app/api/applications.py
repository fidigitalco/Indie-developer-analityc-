from datetime import date, timedelta

from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import select

from app.api.deps import DB, WS
from app.demo.profiles import STORE_PROVIDER
from app.models import Application, AppLink, Integration
from app.periods import Period
from app.repositories.metrics import Scope, active_providers, demo_providers
from app.schemas import ApplicationCreate, ApplicationOut, ApplicationUpdate
from app.services.analytics import load_revenue, load_subscriptions

router = APIRouter(prefix="/api/applications", tags=["applications"])


def _live_status(db, app: Application) -> str:
    statuses = set(
        db.scalars(
            select(Integration.status)
            .join(AppLink, AppLink.integration_id == Integration.id)
            .where(AppLink.application_id == app.id)
        )
    )
    if "connected" in statuses:
        return "connected"
    return "error" if "error" in statuses else "not_connected"


def _to_out(
    db, ws, app: Application, providers: frozenset[str], demo: frozenset[str] = frozenset()
) -> ApplicationOut:
    if app.demo_profile:
        used = {STORE_PROVIDER[s] for s in app.demo_profile.get("stores", {})}
        status = "demo" if used & providers else "not_connected"
    else:
        status = _live_status(db, app)
    p = Period(date.today() - timedelta(days=29), date.today())
    scope = Scope(
        workspace_id=ws.id, providers=providers, app_id=app.id, currency=ws.currency, demo_providers=demo
    )
    revenue = load_revenue(db, scope, p).total.gross if status != "not_connected" else 0
    subs = load_subscriptions(db, scope, Period(p.end, p.end)).active_end if status != "not_connected" else 0
    return ApplicationOut(
        id=app.id,
        name=app.name,
        icon=app.icon,
        color=app.color,
        platforms=app.platforms,
        category=app.category,
        bundle_id=app.bundle_id,
        is_demo=app.is_demo,
        connection_status=status,
        revenue_30d_minor=revenue,
        active_subscriptions=subs,
        currency=ws.currency,
        created_at=app.created_at,
    )


def _get(db, ws, app_id: int) -> Application:
    app = db.get(Application, app_id)
    if app is None or app.workspace_id != ws.id:
        raise HTTPException(404, "Application not found")
    return app


@router.get("", response_model=list[ApplicationOut])
def list_applications(db: DB, ws: WS):
    providers, demo = active_providers(db, ws.id), demo_providers(db, ws.id)
    apps = db.scalars(select(Application).where(Application.workspace_id == ws.id).order_by(Application.id))
    return [_to_out(db, ws, a, providers, demo) for a in apps]


@router.post("", response_model=ApplicationOut, status_code=201)
def create_application(db: DB, ws: WS, body: ApplicationCreate):
    _ensure_unique_name(db, ws.id, body.name)
    app = Application(workspace_id=ws.id, is_demo=False, demo_profile=None, **body.model_dump())
    db.add(app)
    db.commit()
    db.refresh(app)
    return _to_out(db, ws, app, active_providers(db, ws.id))


@router.get("/{app_id}", response_model=ApplicationOut)
def get_application(db: DB, ws: WS, app_id: int):
    return _to_out(db, ws, _get(db, ws, app_id), active_providers(db, ws.id))


@router.patch("/{app_id}", response_model=ApplicationOut)
def update_application(db: DB, ws: WS, app_id: int, body: ApplicationUpdate):
    app = _get(db, ws, app_id)
    data = body.model_dump(exclude_unset=True)
    if "name" in data:
        data["name"] = data["name"].strip()
        if not data["name"]:
            raise HTTPException(422, "Name must not be blank")
        _ensure_unique_name(db, ws.id, data["name"], exclude_id=app.id)
    if "platforms" in data:
        data["platforms"] = list(dict.fromkeys(data["platforms"]))
    for k, v in data.items():
        setattr(app, k, v)
    db.commit()
    db.refresh(app)
    return _to_out(db, ws, app, active_providers(db, ws.id))


@router.delete("/{app_id}", status_code=204)
def delete_application(db: DB, ws: WS, app_id: int):
    app = _get(db, ws, app_id)
    db.delete(app)  # metric rows cascade via foreign keys
    db.commit()
    return Response(status_code=204)


def _ensure_unique_name(db, ws_id: int, name: str, exclude_id: int | None = None) -> None:
    # Escape LIKE wildcards so a name such as "100%" only matches itself (case-insensitively).
    pattern = name.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    stmt = select(Application.id).where(
        Application.workspace_id == ws_id, Application.name.ilike(pattern, escape="\\")
    )
    if exclude_id:
        stmt = stmt.where(Application.id != exclude_id)
    if db.scalar(stmt):
        raise HTTPException(409, f'An application named "{name}" already exists.')
