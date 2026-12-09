from datetime import date, timedelta

from sqlalchemy import func, select, update

import app.services.workspaces as workspaces
from app.db import SessionLocal
from app.models import DailyAnalytics, Workspace


def _ws_id(c) -> int:
    return c.get("/api/auth/me").json()["workspaces"][0]["id"]


def _set_refreshed(ws_id: int, day: date) -> None:
    with SessionLocal() as db:
        db.execute(update(Workspace).where(Workspace.id == ws_id).values(demo_refreshed_on=day))
        db.commit()


def test_stale_demo_data_is_regenerated_once(client, monkeypatch):
    ws_id = _ws_id(client)
    calls = []
    real = workspaces.refresh_demo_metrics
    monkeypatch.setattr(workspaces, "refresh_demo_metrics", lambda *a, **k: (calls.append(1), real(*a, **k)))

    _set_refreshed(ws_id, date.today() - timedelta(days=1))
    assert client.get("/api/settings").status_code == 200
    assert client.get("/api/analytics/dashboard?preset=30d").status_code == 200
    assert len(calls) == 1  # first request of the day only

    with SessionLocal() as db:
        ws = db.get(Workspace, ws_id)
        assert ws.demo_refreshed_on == date.today()
        latest = db.scalar(select(func.max(DailyAnalytics.day)).where(DailyAnalytics.workspace_id == ws_id))
        assert latest == date.today()


def test_refresh_is_claimed_by_a_single_caller(client, monkeypatch):
    ws_id = _ws_id(client)
    calls = []

    def fake_refresh(db, ws, today=None):  # the real one commits, releasing the write lock
        calls.append(1)
        db.commit()

    monkeypatch.setattr(workspaces, "refresh_demo_metrics", fake_refresh)
    _set_refreshed(ws_id, date.today() - timedelta(days=1))
    with SessionLocal() as first, SessionLocal() as second:
        ws_a = first.get(Workspace, ws_id)
        ws_b = second.get(Workspace, ws_id)  # both loaded while the data was stale
        workspaces.ensure_demo_fresh(first, ws_a)
        workspaces.ensure_demo_fresh(second, ws_b)
    assert len(calls) == 1
