from datetime import date
from typing import Annotated

from fastapi import Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Application, User, Workspace
from app.periods import Granularity, Period, PeriodError, resolve_period
from app.repositories.metrics import Scope, active_providers

DB = Annotated[Session, Depends(get_db)]


def get_workspace(db: DB) -> Workspace:
    """MVP has a single workspace and no authentication. Replace with the session user's workspace."""
    ws = db.scalar(select(Workspace).order_by(Workspace.id))
    if ws is None:
        raise HTTPException(503, "Workspace not initialised")
    return ws


WS = Annotated[Workspace, Depends(get_workspace)]


def get_user(db: DB, ws: WS) -> User:
    user = db.get(User, ws.owner_id)
    if user is None:
        raise HTTPException(503, "User not initialised")
    return user


class PeriodParams:
    def __init__(
        self,
        preset: Annotated[str, Query(pattern="^(today|7d|30d|this_month|last_month|custom)$")] = "30d",
        start: date | None = None,
        end: date | None = None,
        granularity: Annotated[Granularity, Query()] = "day",
    ):
        try:
            self.period: Period = resolve_period(preset, start, end)
        except PeriodError as e:
            raise HTTPException(422, str(e)) from e
        self.preset = preset
        self.granularity: Granularity = granularity


def build_scope(db: Session, ws: Workspace, app_id: int | None) -> Scope:
    if app_id is not None:
        app = db.get(Application, app_id)
        if app is None or app.workspace_id != ws.id:
            raise HTTPException(404, "Application not found")
    return Scope(workspace_id=ws.id, providers=active_providers(db, ws.id), app_id=app_id)
